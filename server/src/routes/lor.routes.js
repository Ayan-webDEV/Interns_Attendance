import { Router } from "express";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";

import User from "../models/User.js";
import LORRecord from "../models/LORRecord.js";

import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

import {
  issueAndSendIndividualLor,
  prepareIndividualLorRecord,
  prepareManualIndividualLorRecord,
  regenerateIndividualLorDownloadToken,
  sendPreparedIndividualLorEmail,
} from "../services/lorIssuance.service.js";

import {
  generateLorDownloadToken,
  hashLorDownloadToken,
} from "../utils/lorReference.js";

import {
  validatePublicLorDownload,
  generatePublicLorDownload,
  verifyPublicLorReference,
} from "../services/lorPublic.service.js";

const router = Router();

const publicLorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many LOR requests. Please try again later.",
    code: "LOR_RATE_LIMITED",
  },
});

const clean = (value) => String(value ?? "").trim();

const validObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ""));

const makeReference = (record) =>
  `VLR-LOR-${record.referenceYear}-${record.referenceSuffix}`;

function publicRecord(record) {
  return {
    id: String(record._id),
    referenceNumber: makeReference(record),

    intern: {
      name: record.internDetails?.name || "",
      email: record.internDetails?.email || "",
      internId: record.internDetails?.internId || "",
      domain: record.internDetails?.domain || "",
      badge: record.internDetails?.badge || "",
      internshipStartDate: record.internDetails?.internshipStartDate || null,
      internshipEndDate: record.internDetails?.internshipEndDate || null,
      internshipDuration: record.internDetails?.internshipDuration || "",
    },

    entryType: record.entryType,
    templateName: record.templateName,

    status: record.status,
    emailStatus: record.emailStatus,
    emailRecipient: record.emailRecipient,
    emailSentAt: record.emailSentAt,
    emailFailedAt: record.emailFailedAt,
    emailFailureReason: record.emailFailureReason,
    emailAttemptCount: record.emailAttemptCount,

    issuedAt: record.issuedAt,
    revokedAt: record.revokedAt,
    revocationReason: record.revocationReason,

    pdfGenerationCount: record.pdfGenerationCount,
    downloadCount: record.downloadCount,
    lastGeneratedAt: record.lastGeneratedAt,
    lastDownloadedAt: record.lastDownloadedAt,

    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function adminPreparedRecord(record, created) {
  return {
    _id: String(record._id),
    referenceNumber: makeReference(record),
    internDetails: record.internDetails,
    templateName: record.templateName,
    status: record.status,
    emailStatus: record.emailStatus,
    created,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* -------------------------------------------------------------------------- */
/* ADMIN: ISSUE AND EMAIL ONE LOR                                              */
/* -------------------------------------------------------------------------- */

router.post(
  "/issue",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      entryType = "registered",
      internId,
      groupId,
      manualIntern,
      templateName,
    } = req.body || {};

    if (!validObjectId(groupId)) {
      return res.status(400).json({
        message: "A valid internship group is required.",
      });
    }

    if (!["registered", "manual"].includes(entryType)) {
      return res.status(400).json({
        message: "Entry type must be registered or manual.",
      });
    }

    if (entryType === "registered" && !validObjectId(internId)) {
      return res.status(400).json({
        message: "A valid registered intern is required.",
      });
    }

    if (entryType === "manual" && !manualIntern) {
      return res.status(400).json({
        message: "Manual intern details are required.",
      });
    }

    const result = await issueAndSendIndividualLor({
      entryType,
      internId,
      groupId,
      manualIntern,
      templateName,
      adminId: req.user._id,
    });

    return res.status(200).json({
      message: result.success
        ? "Individual LOR email sent successfully."
        : "The LOR record was prepared, but email delivery failed.",
      result,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: GET REGISTERED INTERNS SELECTED IN THE GROUP'S LOR LIST              */
/* -------------------------------------------------------------------------- */

router.get(
  "/groups/:groupId/eligible-interns",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { groupId } = req.params;

    if (!validObjectId(groupId)) {
      return res.status(400).json({
        message: "A valid internship group is required.",
      });
    }

    const groupObjectId = new mongoose.Types.ObjectId(groupId);

    // Find all registered interns in this group first.
    const groupInterns = await User.find({
      role: "intern",
      group: groupObjectId,
      offerSentStatus: { $ne: "manual_admin_addition" },
    })
      .select(
        "_id name email internId domain internshipStartDate offerDuration lorStatus lorListSelection",
      )
      .sort({ name: 1 })
      .lean();

    // Only include interns selected for this exact group.
    const interns = groupInterns.filter(
      (intern) =>
        intern.lorListSelection?.selected === true &&
        String(intern.lorListSelection?.group || "") === String(groupObjectId),
    );

    const existingRecords = await LORRecord.find({
      group: groupObjectId,
      entryType: "registered",
    })
      .select(
        "intern referenceYear referenceSuffix status emailStatus templateName",
      )
      .lean();

    const recordByIntern = new Map(
      existingRecords
        .filter((record) => record.intern)
        .map((record) => [String(record.intern), record]),
    );

    // Diagnostic logging: this tells us whether the problem is group
    // membership or selection persistence.
    console.info("[LOR] Eligible intern lookup", {
      groupId: String(groupObjectId),
      groupInternCount: groupInterns.length,
      selectedInternCount: interns.length,
    });

    res.setHeader("Cache-Control", "no-store");

    return res.json({
      count: interns.length,
      totalGroupInterns: groupInterns.length,
      selectedCount: interns.length,

      interns: interns.map((intern) => {
        const record = recordByIntern.get(String(intern._id));

        return {
          id: String(intern._id),
          name: intern.name,
          email: intern.email,
          internId: intern.internId,
          domain: intern.domain,
          internshipStartDate: intern.internshipStartDate,
          offerDuration: intern.offerDuration,
          lorStatus: intern.lorStatus || "not_issued",

          existingRecord: record
            ? {
                referenceNumber: makeReference(record),
                status: record.status,
                emailStatus: record.emailStatus,
                templateName: record.templateName,
              }
            : null,
        };
      }),
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: PREPARE MULTIPLE REGISTERED LORS                                     */
/* Does not send email. Each record is sent separately afterwards.             */
/* -------------------------------------------------------------------------- */

router.post(
  "/prepare",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    // const { groupId, internIds, templateName } = req.body || {};
    const { groupId, internIds } = req.body || {};

    if (!validObjectId(groupId) || !Array.isArray(internIds)) {
      return res.status(400).json({
        message: "A valid group and an intern ID array are required.",
      });
    }

    if (internIds.length < 1 || internIds.length > 100) {
      return res.status(400).json({
        message: "Select between 1 and 100 interns.",
      });
    }

    const ids = [...new Set(internIds.map((id) => clean(id)))];

    if (ids.some((id) => !validObjectId(id))) {
      return res.status(400).json({
        message: "One or more registered intern IDs are invalid.",
      });
    }

    const records = [];
    const failures = [];

    // Sequential preparation avoids an uncontrolled burst of database writes.
    for (const internId of ids) {
      try {
        // const result = await prepareIndividualLorRecord({
        //   groupId,
        //   internId,
        //   templateName,
        //   createdBy: req.user._id,
        // });
        const result = await prepareIndividualLorRecord({
          groupId,
          internId,
          createdBy: req.user._id,
        });

        records.push(adminPreparedRecord(result.record, result.created));
      } catch (error) {
        failures.push({
          internId,
          message: error.message || "Unable to prepare this intern's LOR.",
        });
      }
    }

    return res.status(200).json({
      message: "Individual LOR preparation completed.",
      preparedCount: records.length,
      failedCount: failures.length,
      records,
      failures,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: PREPARE ONE MANUAL INTERN LOR                                        */
/* Separate from registered-intern selection. Does not send email.             */
/* -------------------------------------------------------------------------- */

router.post(
  "/prepare-manual",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { groupId, manualIntern, templateName } = req.body || {};

    if (!validObjectId(groupId) || !manualIntern) {
      return res.status(400).json({
        message: "A valid group and manual intern details are required.",
      });
    }

    const result = await prepareManualIndividualLorRecord({
      groupId,
      manualIntern,
      templateName,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      message: result.created
        ? "Manual intern LOR prepared successfully."
        : "An LOR record already exists for this manual intern.",
      record: adminPreparedRecord(result.record, result.created),
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: LIST LOR RECORDS                                                     */
/* -------------------------------------------------------------------------- */

router.get(
  "/records",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { groupId, status, emailStatus, entryType, search } = req.query;

    const pageValue = Number.parseInt(req.query.page, 10);
    const limitValue = Number.parseInt(req.query.limit, 10);

    const page = Number.isSafeInteger(pageValue)
      ? Math.max(1, Math.min(pageValue, 100000))
      : 1;

    const limit = Number.isSafeInteger(limitValue)
      ? Math.max(1, Math.min(limitValue, 100))
      : 20;

    const filter = {};

    if (groupId) {
      if (!validObjectId(groupId)) {
        return res.status(400).json({ message: "Invalid group ID." });
      }
      filter.group = groupId;
    }

    if (status) {
      if (!["pending", "issued", "revoked"].includes(status)) {
        return res.status(400).json({ message: "Invalid LOR status filter." });
      }
      filter.status = status;
    }

    if (emailStatus) {
      if (!["pending", "sent", "failed"].includes(emailStatus)) {
        return res
          .status(400)
          .json({ message: "Invalid email status filter." });
      }
      filter.emailStatus = emailStatus;
    }

    if (entryType) {
      if (!["registered", "manual"].includes(entryType)) {
        return res.status(400).json({ message: "Invalid entry type filter." });
      }
      filter.entryType = entryType;
    }

    const searchText = clean(search).slice(0, 100);

    if (searchText) {
      const safeSearch = escapeRegex(searchText);

      filter.$or = [
        { "internDetails.name": { $regex: safeSearch, $options: "i" } },
        { "internDetails.email": { $regex: safeSearch, $options: "i" } },
        { "internDetails.internId": { $regex: safeSearch, $options: "i" } },
        { referenceSuffix: { $regex: safeSearch, $options: "i" } },
      ];
    }

    const [records, total] = await Promise.all([
      LORRecord.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      LORRecord.countDocuments(filter),
    ]);

    return res.json({
      records: records.map(publicRecord),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: GET ONE LOR RECORD                                                   */
/* -------------------------------------------------------------------------- */

router.get(
  "/records/:recordId",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { recordId } = req.params;

    if (!validObjectId(recordId)) {
      return res.status(400).json({ message: "Invalid LOR record ID." });
    }

    const record = await LORRecord.findById(recordId).lean();

    if (!record) {
      return res.status(404).json({ message: "LOR record not found." });
    }

    return res.json({ record: publicRecord(record) });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: SEND OR RESEND ONE LOR                                               */
/* Each intern has a separate send action.                                    */
/* -------------------------------------------------------------------------- */

async function sendRecordEmail({ recordId, adminId }) {
  const regenerated = await regenerateIndividualLorDownloadToken({
    recordId,
    adminId,
  });

  return sendPreparedIndividualLorEmail({
    recordId,
    token: regenerated.token,
    adminId,
  });
}

router.post(
  "/records/:recordId/send",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { recordId } = req.params;

    if (!validObjectId(recordId)) {
      return res.status(400).json({ message: "Invalid LOR record ID." });
    }

    const result = await sendRecordEmail({
      recordId,
      adminId: req.user._id,
    });

    return res.json({
      message: "Individual LOR email sent successfully.",
      record: publicRecord(result.record),
      email: result.emailResult,
    });
  }),
);

router.post(
  "/records/:recordId/resend",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { recordId } = req.params;

    if (!validObjectId(recordId)) {
      return res.status(400).json({ message: "Invalid LOR record ID." });
    }

    const result = await sendRecordEmail({
      recordId,
      adminId: req.user._id,
    });

    return res.json({
      message: "A new secure LOR link was emailed successfully.",
      record: publicRecord(result.record),
      email: result.emailResult,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* ADMIN: REVOKE AN LOR                                                        */
/* -------------------------------------------------------------------------- */

router.post(
  "/records/:recordId/revoke",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { recordId } = req.params;
    const reason = clean(req.body?.reason);

    if (!validObjectId(recordId)) {
      return res.status(400).json({ message: "Invalid LOR record ID." });
    }

    if (!reason || reason.length > 1000) {
      return res.status(400).json({
        message: "A revocation reason of 1–1000 characters is required.",
      });
    }

    const record =
      await LORRecord.findById(recordId).select("+downloadTokenHash");

    if (!record) {
      return res.status(404).json({ message: "LOR record not found." });
    }

    if (record.status === "revoked") {
      return res.status(409).json({
        message: "This LOR has already been revoked.",
      });
    }

    const revokedAt = new Date();

    record.status = "revoked";
    record.revokedAt = revokedAt;
    record.revokedBy = req.user._id;
    record.revocationReason = reason;

    // Replace the old hash and expire the token. The raw token is never stored.
    record.downloadTokenHash = hashLorDownloadToken(generateLorDownloadToken());
    record.downloadTokenExpiresAt = new Date(0);

    record.lastActionBy = req.user._id;

    record.generationHistory.push({
      action: "revoked",
      actor: req.user._id,
      occurredAt: revokedAt,
      ipAddress: String(req.ip || "").slice(0, 64),
      userAgent: String(req.get("user-agent") || "").slice(0, 500),
      note: reason,
    });

    await record.save();

    if (record.intern) {
      await User.updateOne(
        { _id: record.intern },
        { $set: { lorStatus: "revoked" } },
      );
    }

    return res.json({
      message: "LOR revoked successfully.",
      record: publicRecord(record),
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* PUBLIC: VALIDATE SECURE DOWNLOAD LINK AND REFERENCE                         */
/* -------------------------------------------------------------------------- */

router.post(
  "/public/download/validate",
  publicLorLimiter,
  asyncHandler(async (req, res) => {
    const { token, referenceNumber } = req.body || {};

    const result = await validatePublicLorDownload({
      token,
      referenceNumber,
    });

    return res.json({
      message: "LOR reference verified successfully.",
      ...result,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* PUBLIC: GENERATE AND DOWNLOAD INDIVIDUAL LOR PDF                            */
/* -------------------------------------------------------------------------- */

router.post(
  "/public/download/generate",
  publicLorLimiter,
  asyncHandler(async (req, res) => {
    const { token, referenceNumber } = req.body || {};

    const result = await generatePublicLorDownload({
      token,
      referenceNumber,
    });

    const safeFilename = String(result.fileName || "VELOOP-LOR.pdf")
      .replace(/[^\w.-]/g, "_")
      .slice(0, 120);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}"`,
    );
    res.setHeader("Content-Length", result.pdfBytes.length);
    res.setHeader(
      "Cache-Control",
      "private, no-store, no-cache, must-revalidate",
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");

    return res.send(Buffer.from(result.pdfBytes));
  }),
);

/* -------------------------------------------------------------------------- */
/* PUBLIC: VERIFY LOR REFERENCE                                                */
/* -------------------------------------------------------------------------- */

router.get(
  "/public/verify/:referenceNumber",
  publicLorLimiter,
  asyncHandler(async (req, res) => {
    const result = await verifyPublicLorReference(req.params.referenceNumber);

    return res.json(result);
  }),
);

export default router;
