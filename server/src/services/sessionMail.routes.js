import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getSessionMailModels } from "../models/sessionMail/index.js";

import {
  encryptSecret,
  decryptSecret,
} from "../services/sessionMail/crypto.service.js";

import {
  isSessionMailCEO,
  requireSessionMailAdmin,
  requireSessionMailCEO,
  requireSessionMailPermission,
} from "../middleware/sessionMailAccess.js";

import {
  ensureSessionMailTemplates,
  validateTemplatePatch,
} from "../services/sessionMail/template.service.js";

import { timingSafeEqual } from "node:crypto";

import { runSessionMailQueueProcessor } from "../services/sessionMail/queue.service.js";
import { runInternshipHalfwayMailSweep } from "../services/sessionMail/internshipMilestone.service.js";

import {
  getSessionMailTestScenarioCatalog,
  previewSessionMailTest,
  enqueueSessionMailTest,
  enqueueAllSessionMailTests,
  getSessionMailTestDelivery,
} from "../services/sessionMail/tests/testMail.service.js";

import { ensureCompletionTemplate } from "../services/sessionMail/groupCompletion.service.js";
import { ensureProjectMailTemplates } from "../services/projectAssigner.service.js";
import { findActivePermission } from "../middleware/sessionMailAccess.js";

const router = Router();
let workerTemplatesInitialized = false;

function verifySessionMailWorker(req, res, next) {
  const expected = String(process.env.SESSION_MAIL_WORKER_SECRET || "");

  const received = String(req.get("x-session-mail-worker-secret") || "");

  if (!expected) {
    return res.status(503).json({
      message: "SESSION_MAIL_WORKER_SECRET is not configured on the backend.",
    });
  }

  if (!received) {
    return res.status(401).json({
      message: "Worker authentication is required.",
    });
  }

  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    return res.status(401).json({
      message: "Invalid Worker authentication.",
    });
  }

  next();
}

router.post(
  "/worker/tick",
  verifySessionMailWorker,
  asyncHandler(async (req, res) => {
    const maxMessages = Math.min(
      25,
      Math.max(1, Number(req.body?.maxMessages) || 12),
    );

    const { EmailTemplate, Counter } = getSessionMailModels();

    // Seed the defaults once per backend process before processing mail.
    if (!workerTemplatesInitialized) {
      await ensureSessionMailTemplates(EmailTemplate);
      workerTemplatesInitialized = true;
    }

    // A halfway sweep failure must not interrupt normal queue delivery.
    let halfwaySweep;

    try {
      halfwaySweep = await runInternshipHalfwayMailSweep();
    } catch (error) {
      halfwaySweep = {
        skipped: false,
        errors: 1,
        message: error?.message || "Halfway sweep failed.",
      };

      console.error(
        "[SessionMail] Halfway sweep failed:",
        error?.message || error,
      );
    }

    // Process older queued emails and any newly created halfway messages.
    const result = await runSessionMailQueueProcessor({
      maxMessages,
    });

    const heartbeatAt = new Date();

    // This timestamp is used by the admin dashboard to determine
    // whether Cloudflare has successfully reached this backend recently.
    try {
      await Counter.updateOne(
        {
          _id: "session-mail-worker-heartbeat",
        },
        {
          $set: {
            value: heartbeatAt.getTime(),
          },
        },
        {
          upsert: true,
        },
      );
    } catch (error) {
      console.error(
        "[SessionMail] Could not record worker heartbeat:",
        error?.message || error,
      );
    }

    res.json({
      success: true,
      message: "Session mail queue cycle completed.",
      worker: "cloudflare-session-mail",
      processedAt: heartbeatAt,
      halfwaySweep,
      result,
    });
  }),
);

router.use(requireAuth, requireSessionMailAdmin);

/* =========================================================
   SESSION MAIL TEST CENTER
   CEO ONLY
========================================================= */

// GET /api/session-mails/tests/scenarios
router.get(
  "/tests/scenarios",
  requireSessionMailCEO,
  asyncHandler(async (req, res) => {
    const result = await getSessionMailTestScenarioCatalog();

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      ...result,
    });
  }),
);

// POST /api/session-mails/tests/preview
router.post(
  "/tests/preview",
  requireSessionMailCEO,
  asyncHandler(async (req, res) => {
    const templateKey = String(req.body?.templateKey || "").trim();

    const preview = await previewSessionMailTest(templateKey);

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      preview,
    });
  }),
);

// POST /api/session-mails/tests/send
router.post(
  "/tests/send",
  requireSessionMailCEO,
  asyncHandler(async (req, res) => {
    const templateKey = String(req.body?.templateKey || "").trim();

    const result = await enqueueSessionMailTest(templateKey);

    await writeAudit(
      req,
      "SESSION_MAIL_TEST_QUEUED",
      "MailQueue",
      result.queueId,
      {
        testRunId: result.testRunId,
        templateKey: result.templateKey,
        recipientMasked: result.recipientMasked,
      },
    );

    res.status(201).json({
      success: true,
      message: result.message,
      result,
    });
  }),
);

// POST /api/session-mails/tests/send-all
router.post(
  "/tests/send-all",
  requireSessionMailCEO,
  asyncHandler(async (req, res) => {
    const result = await enqueueAllSessionMailTests();

    await writeAudit(
      req,
      "SESSION_MAIL_ALL_TESTS_QUEUED",
      "MailQueue",
      "all-templates",
      {
        total: result.total,
        queued: result.queued,
        failed: result.failed,
      },
    );

    res.status(201).json({
      success: result.failed === 0,
      message: `${result.queued} of ${result.total} test emails queued.`,
      result,
    });
  }),
);

// GET /api/session-mails/tests/queue/:queueId
router.get(
  "/tests/queue/:queueId",
  requireSessionMailCEO,
  asyncHandler(async (req, res) => {
    const queueId = String(req.params.queueId || "");

    if (!mongoose.isValidObjectId(queueId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid test queue ID.",
      });
    }

    const result = await getSessionMailTestDelivery(queueId);

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      result,
    });
  }),
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* =========================================================
   COMMON HELPERS
========================================================= */

const cleanEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

function createHttpError(message, status = 500, code = "") {
  const error = new Error(message);

  error.status = status;

  if (code) {
    error.code = code;
  }

  return error;
}

function validateEmail(value, label) {
  const email = cleanEmail(value);

  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw createHttpError(
      `${label} must be a valid email address.`,
      400,
      "INVALID_EMAIL",
    );
  }

  return email;
}

function validateApiKey(value) {
  const key = String(value || "").trim();

  if (key.length < 20 || key.length > 512) {
    throw createHttpError(
      "Brevo API key must be between 20 and 512 characters.",
      400,
      "INVALID_API_KEY_FORMAT",
    );
  }

  return key;
}

function validateApiNumber(value) {
  const apiNumber = Number(value);

  if (!Number.isSafeInteger(apiNumber) || apiNumber < 1) {
    throw createHttpError("Invalid API number.", 400, "INVALID_API_NUMBER");
  }

  return apiNumber;
}

function getActor(req) {
  return {
    actorId: req.user?._id || null,
    actorEmail: cleanEmail(req.user?.email),
    ipAddress: String(req.ip || "").slice(0, 80),
  };
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getPagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);

  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(query.limit, 10) || 20),
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

function sanitizeAuditMetadata(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) {
    return value ?? null;
  }

  const blockedKey =
    /api.?key|secret|password|token|authorization|ciphertext|auth.?tag|private.?key/i;

  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((item) => sanitizeAuditMetadata(item, depth + 1));
  }

  if (typeof value === "object") {
    const output = {};

    for (const [key, item] of Object.entries(value)) {
      if (blockedKey.test(key)) {
        output[key] = "[REDACTED]";
        continue;
      }

      output[key] = sanitizeAuditMetadata(item, depth + 1);
    }

    return output;
  }

  if (typeof value === "string") {
    return value.slice(0, 1500);
  }

  return value;
}

async function writeAudit(req, action, targetType, targetId, metadata = {}) {
  const { AuditLog } = getSessionMailModels();

  await AuditLog.create({
    ...getActor(req),
    action,
    targetType,
    targetId: String(targetId || ""),
    metadata,
  });
}

/**
 * Safe API response summary.
 * Never includes encryptedApiKey.
 */
function apiSummary(api) {
  return {
    apiNumber: api.apiNumber,
    displayName: api.displayName || "",

    apiKeyMasked: api.keyLast4 ? `••••••••${api.keyLast4}` : "••••••••",

    senderName: String(process.env.SESSION_MAIL_SENDER_NAME || "VELoop CO."),

    senderEmail: api.senderEmail,
    replyTo: api.replyTo,

    isActive: Boolean(api.isActive),

    dailyUsage: {
      dateKey: api.dailyUsage?.dateKey || "",
      count: Number(api.dailyUsage?.count || 0),
    },

    lastUsedAt: api.lastUsedAt || null,
    createdAt: api.createdAt,
    updatedAt: api.updatedAt,
  };
}

/**
 * Atomic counter.
 * Deleted API numbers are never reused.
 */
async function getNextApiNumber(Counter) {
  const counter = await Counter.findOneAndUpdate(
    { _id: "session-mail-brevo-api-number" },
    { $inc: { value: 1 } },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  if (!counter || !Number.isSafeInteger(counter.value)) {
    throw createHttpError(
      "Unable to allocate the next API number.",
      500,
      "API_COUNTER_FAILED",
    );
  }

  return counter.value;
}

/**
 * Verifies the separate CEO password.
 * This is independent from the normal login password.
 */
async function verifyCeoViewPassword(password) {
  const passwordHash = String(
    process.env.SESSION_MAIL_CEO_VIEW_PASSWORD_HASH || "",
  ).trim();

  if (!passwordHash) {
    throw createHttpError(
      "CEO API-view password is not configured.",
      503,
      "CEO_VIEW_PASSWORD_NOT_CONFIGURED",
    );
  }

  const supplied = String(password || "");

  if (!supplied || supplied.length > 256) {
    throw createHttpError(
      "CEO password is required.",
      401,
      "CEO_PASSWORD_REQUIRED",
    );
  }

  const matches = await bcrypt.compare(supplied, passwordHash);

  if (!matches) {
    throw createHttpError(
      "CEO password is incorrect.",
      401,
      "CEO_PASSWORD_INVALID",
    );
  }
}

/**
 * Converts the encrypted Mongoose subdocument into a plain
 * object before passing it to the crypto service.
 */
function getEncryptedCredentialObject(api) {
  const credential = api?.encryptedApiKey;

  if (!credential) {
    throw createHttpError(
      "Encrypted API credential is missing from the database query. Confirm that +encryptedApiKey was selected.",
      500,
      "ENCRYPTED_CREDENTIAL_NOT_SELECTED",
    );
  }

  if (typeof credential.toObject === "function") {
    return credential.toObject({
      getters: false,
      virtuals: false,
      depopulate: true,
      minimize: false,
    });
  }

  return credential;
}

/* =========================================================
   OVERVIEW
   GET /api/session-mails/overview
========================================================= */

router.get(
  "/overview",
  asyncHandler(async (req, res) => {
    const { BrevoApi, PermissionGrant, MailQueue, AuditLog, Counter } =
      getSessionMailModels();

    const now = new Date();

    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      totalApis,
      activeApis,
      myGrants,
      queuedEmails,
      sendingEmails,
      failedEmails,
      sentLast24Hours,
      recentActivity,
      workerHeartbeat,
    ] = await Promise.all([
      BrevoApi.countDocuments({}),

      BrevoApi.countDocuments({
        isActive: true,
      }),

      PermissionGrant.find({
        userId: req.user._id,
        revokedAt: null,
        expiresAt: { $gt: now },
      })
        .sort({ expiresAt: 1 })
        .lean(),

      MailQueue.countDocuments({
        status: "queued",
      }),

      MailQueue.countDocuments({
        status: "sending",
      }),

      MailQueue.countDocuments({
        status: "failed",
      }),

      MailQueue.countDocuments({
        status: "sent",
        sentAt: { $gte: last24Hours },
      }),

      AuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(6)
        .select("action actorEmail targetType targetId createdAt")
        .lean(),

      Counter.findById("session-mail-worker-heartbeat").lean(),
    ]);

    res.json({
      success: true,

      isCEO: isSessionMailCEO(req.user),

      totalApis,
      activeApis,

      worker: {
        lastSeenAt: workerHeartbeat?.value
          ? new Date(Number(workerHeartbeat.value))
          : null,

        connected: Boolean(
          workerHeartbeat?.value &&
          Date.now() - Number(workerHeartbeat.value) <= 3 * 60 * 1000,
        ),
      },

      senderName: String(process.env.SESSION_MAIL_SENDER_NAME || "VELoop CO."),

      queue: {
        queued: queuedEmails,
        sending: sendingEmails,
        failed: failedEmails,
        sentLast24Hours,
      },

      permissions: myGrants.map((grant) => ({
        permissionType: grant.permissionType,
        apiNumbers: grant.apiNumbers || [],
        allApis: !grant.apiNumbers?.length,
        grantedByEmail: grant.grantedByEmail,
        expiresAt: grant.expiresAt,
      })),

      recentActivity: recentActivity.map((item) => ({
        id: String(item._id),
        action: item.action,
        actorEmail: item.actorEmail || "",
        targetType: item.targetType || "",
        targetId: item.targetId || "",
        createdAt: item.createdAt,
      })),
    });
  }),
);

/* =========================================================
   LIST APIs
   GET /api/session-mails/apis
========================================================= */

router.get(
  "/apis",
  asyncHandler(async (req, res) => {
    const { BrevoApi } = getSessionMailModels();

    const apis = await BrevoApi.find({})
      .sort({ apiNumber: 1 })
      .select("-encryptedApiKey")
      .lean();

    res.json({
      success: true,
      total: apis.length,
      activeCount: apis.filter((item) => item.isActive).length,
      apis: apis.map(apiSummary),
    });
  }),
);

/* =========================================================
   ADD API
   POST /api/session-mails/apis
========================================================= */

router.post(
  "/apis",
  requireSessionMailPermission("add_api"),

  asyncHandler(async (req, res) => {
    const { BrevoApi, Counter } = getSessionMailModels();

    const apiKey = validateApiKey(req.body?.apiKey);

    const senderEmail = validateEmail(req.body?.senderEmail, "Sender email");

    const replyTo = validateEmail(req.body?.replyTo, "Reply-to email");

    const displayName = String(req.body?.displayName || "")
      .trim()
      .slice(0, 80);

    const apiNumber = await getNextApiNumber(Counter);

    const encryptedApiKey = encryptSecret(apiKey);

    const api = await BrevoApi.create({
      apiNumber,
      displayName,

      encryptedApiKey,
      keyLast4: apiKey.slice(-4),

      senderEmail,
      replyTo,

      isActive: true,

      dailyUsage: {
        dateKey: "",
        count: 0,
      },

      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await writeAudit(req, "SESSION_MAIL_API_CREATED", "BrevoApi", apiNumber, {
      apiNumber,
      senderEmail,
    });

    res.status(201).json({
      success: true,
      message: `Brevo API ${apiNumber} added successfully.`,
      api: apiSummary(api),
    });
  }),
);

/* =========================================================
   EDIT API
   PATCH /api/session-mails/apis/:apiNumber
========================================================= */

router.patch(
  "/apis/:apiNumber",

  requireSessionMailPermission("edit_api", (req) =>
    Number(req.params.apiNumber),
  ),

  asyncHandler(async (req, res) => {
    const { BrevoApi } = getSessionMailModels();

    const apiNumber = validateApiNumber(req.params.apiNumber);

    /*
     * Selecting encryptedApiKey preserves the existing
     * encrypted value when editing another field.
     */
    const api = await BrevoApi.findOne({
      apiNumber,
    }).select("+encryptedApiKey");

    if (!api) {
      return res.status(404).json({
        success: false,
        code: "SESSION_MAIL_API_NOT_FOUND",
        message: "Brevo API not found.",
      });
    }

    const changedFields = [];

    if (req.body?.displayName !== undefined) {
      const displayName = String(req.body.displayName || "").trim();

      if (displayName.length > 80) {
        return res.status(400).json({
          success: false,
          code: "INVALID_DISPLAY_NAME",
          message: "Display name cannot exceed 80 characters.",
        });
      }

      api.displayName = displayName;
      changedFields.push("displayName");
    }

    if (req.body?.senderEmail !== undefined) {
      api.senderEmail = validateEmail(req.body.senderEmail, "Sender email");

      changedFields.push("senderEmail");
    }

    if (req.body?.replyTo !== undefined) {
      api.replyTo = validateEmail(req.body.replyTo, "Reply-to email");

      changedFields.push("replyTo");
    }

    if (req.body?.apiKey !== undefined) {
      const apiKey = validateApiKey(req.body.apiKey);

      api.encryptedApiKey = encryptSecret(apiKey);
      api.keyLast4 = apiKey.slice(-4);

      changedFields.push("apiKey");
    }

    if (req.body?.isActive !== undefined) {
      if (typeof req.body.isActive !== "boolean") {
        return res.status(400).json({
          success: false,
          code: "INVALID_ACTIVE_FLAG",
          message: "isActive must be true or false.",
        });
      }

      api.isActive = req.body.isActive;
      changedFields.push("isActive");
    }

    if (!changedFields.length) {
      return res.status(400).json({
        success: false,
        code: "NO_EDITABLE_FIELDS",
        message: "No supported API fields were provided.",
      });
    }

    api.updatedBy = req.user._id;

    await api.save();

    await writeAudit(req, "SESSION_MAIL_API_UPDATED", "BrevoApi", apiNumber, {
      apiNumber,
      changedFields,
    });

    res.json({
      success: true,
      message: `Brevo API ${apiNumber} updated successfully.`,
      api: apiSummary(api),
    });
  }),
);

/* =========================================================
   DELETE API
   DELETE /api/session-mails/apis/:apiNumber
   CEO ONLY
========================================================= */

router.delete(
  "/apis/:apiNumber",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const { BrevoApi } = getSessionMailModels();

    const apiNumber = validateApiNumber(req.params.apiNumber);

    const deleted = await BrevoApi.findOneAndDelete({
      apiNumber,
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        code: "SESSION_MAIL_API_NOT_FOUND",
        message: "Brevo API not found.",
      });
    }

    await writeAudit(req, "SESSION_MAIL_API_DELETED", "BrevoApi", apiNumber, {
      apiNumber,
    });

    res.json({
      success: true,
      message:
        `Brevo API ${apiNumber} deleted. ` +
        "Other API numbers remain unchanged.",
    });
  }),
);

/* =========================================================
   REVEAL API KEY
   POST /api/session-mails/apis/:apiNumber/reveal

   CEO:
   - Must provide separate CEO view password every time.

   Team admin:
   - Must have active CEO-issued view_api permission
     for this API number.
========================================================= */

router.post(
  "/apis/:apiNumber/reveal",

  requireSessionMailPermission("view_api", (req) =>
    Number(req.params.apiNumber),
  ),

  asyncHandler(async (req, res) => {
    const { BrevoApi } = getSessionMailModels();

    const apiNumber = validateApiNumber(req.params.apiNumber);

    /*
     * CEO must verify their separate password every time.
     * Team admins are authorized by the permission middleware.
     */
    if (isSessionMailCEO(req.user)) {
      await verifyCeoViewPassword(req.body?.ceoPassword);
    }

    /*
     * IMPORTANT:
     * This is the only API document query in the reveal flow.
     *
     * The schema hides encryptedApiKey by default.
     * Explicitly select it here.
     *
     * The nested ciphertext, iv and authTag fields must not
     * individually have select:false in the child schema.
     */
    const api = await BrevoApi.findOne({
      apiNumber,
    }).select("+encryptedApiKey");

    if (!api) {
      return res.status(404).json({
        success: false,
        code: "SESSION_MAIL_API_NOT_FOUND",
        message: "Brevo API not found.",
      });
    }

    /*
     * Convert the Mongoose subdocument to a plain object.
     * decryptSecret also supports Mongoose subdocuments directly.
     */
    const encryptedCredential = getEncryptedCredentialObject(api);

    let apiKey;

    try {
      apiKey = decryptSecret(encryptedCredential);
    } catch (decryptionError) {
      /*
       * Do not log or return the API key.
       * Log only the error code/message for server diagnostics.
       */
      console.error(
        `[SessionMail] API #${apiNumber} credential decryption failed:`,
        {
          code: decryptionError?.code || "UNKNOWN_DECRYPTION_ERROR",
          message: decryptionError?.message || "Unknown error",
        },
      );

      throw createHttpError(
        "The saved API credential could not be decrypted. Verify that SESSION_MAIL_ENCRYPTION_KEY is unchanged and that the encrypted credential fields are present in MongoDB.",
        500,
        decryptionError?.code || "SESSION_MAIL_CREDENTIAL_DECRYPTION_FAILED",
      );
    }

    if (typeof apiKey !== "string" || !apiKey.length) {
      throw createHttpError(
        "The decrypted API credential is empty.",
        500,
        "EMPTY_DECRYPTED_CREDENTIAL",
      );
    }

    /*
     * Record the successful reveal.
     * The audit metadata never contains the actual key.
     */
    await writeAudit(
      req,
      "SESSION_MAIL_API_SECRET_VIEWED",
      "BrevoApi",
      apiNumber,
      { apiNumber },
    );

    /*
     * Prevent browsers and intermediary caches from storing
     * the secret-bearing response.
     */
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
      Expires: "0",
    });

    res.json({
      success: true,

      api: {
        apiNumber: api.apiNumber,
        displayName: api.displayName || "",
        apiKey,

        senderName: String(
          process.env.SESSION_MAIL_SENDER_NAME || "VELoop CO.",
        ),

        senderEmail: api.senderEmail,
        replyTo: api.replyTo,
      },
    });
  }),
);

/* =========================================================
   QUEUE SUMMARY AND EMAIL RECORDS
   GET /api/session-mails/queue

   Available to authenticated session-mail administrators.
   Does not expose templateData or credential fields.
========================================================= */

router.get(
  "/queue",
  asyncHandler(async (req, res) => {
    const { MailQueue } = getSessionMailModels();

    const { page, limit, skip } = getPagination(req.query);

    const allowedStatuses = ["queued", "sending", "sent", "failed"];

    const status = String(req.query.status || "all").trim();

    if (status !== "all" && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_QUEUE_STATUS",
        message: "Unsupported queue status filter.",
      });
    }

    const search = String(req.query.search || "")
      .trim()
      .slice(0, 120);

    const query = {};

    if (status !== "all") {
      query.status = status;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");

      query.$or = [
        { recipientEmail: regex },
        { recipientName: regex },
        { recipientBadge: regex },
        { eventType: regex },
        { templateKey: regex },
        { providerMessageId: regex },
      ];
    }

    const now = new Date();

    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [total, queued, sending, sent, failed, sentLast24Hours, records] =
      await Promise.all([
        MailQueue.countDocuments(query),

        MailQueue.countDocuments({ status: "queued" }),

        MailQueue.countDocuments({ status: "sending" }),

        MailQueue.countDocuments({ status: "sent" }),

        MailQueue.countDocuments({ status: "failed" }),

        MailQueue.countDocuments({
          status: "sent",
          sentAt: { $gte: last24Hours },
        }),

        MailQueue.find(query)
          .select(
            [
              "_id",
              "eventType",
              "templateKey",
              "internId",
              "recipientEmail",
              "recipientName",
              "recipientBadge",
              "status",
              "attempts",
              "availableAt",
              "lockedAt",
              "sentAt",
              "providerApiNumber",
              "providerMessageId",
              "lastError",
              "source",
              "createdAt",
              "updatedAt",
            ].join(" "),
          )
          .sort({
            createdAt: -1,
            _id: -1,
          })
          .skip(skip)
          .limit(limit)
          .lean(),
      ]);

    const totalPages = Math.ceil(total / limit);

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    });

    res.json({
      success: true,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },

      summary: {
        queued,
        sending,
        sent,
        failed,
        sentLast24Hours,
      },

      records: records.map((item) => ({
        id: String(item._id),
        eventType: item.eventType,
        templateKey: item.templateKey,
        internId: item.internId ? String(item.internId) : null,
        recipientEmail: item.recipientEmail,
        recipientName: item.recipientName || "",
        recipientBadge: item.recipientBadge || "",
        status: item.status,
        attempts: Number(item.attempts || 0),
        availableAt: item.availableAt || null,
        lockedAt: item.lockedAt || null,
        sentAt: item.sentAt || null,
        providerApiNumber: item.providerApiNumber || null,
        providerMessageId: item.providerMessageId || "",
        lastError: String(item.lastError || "").slice(0, 3000),
        source: item.source || "automatic",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    });
  }),
);

/* =========================================================
   SESSION MAIL ACTIVITY HISTORY
   GET /api/session-mails/activity

   Available to authenticated session-mail administrators.
========================================================= */

router.get(
  "/activity",
  asyncHandler(async (req, res) => {
    const { AuditLog } = getSessionMailModels();

    const { page, limit, skip } = getPagination(req.query);

    const search = String(req.query.search || "")
      .trim()
      .slice(0, 120);

    const action = String(req.query.action || "")
      .trim()
      .slice(0, 120);

    const query = {};

    if (action) {
      query.action = action;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");

      query.$or = [
        { action: regex },
        { actorEmail: regex },
        { targetType: regex },
        { targetId: regex },
      ];
    }

    const [total, records] = await Promise.all([
      AuditLog.countDocuments(query),

      AuditLog.find(query)
        .select(
          "actorId actorEmail action targetType targetId metadata ipAddress createdAt",
        )
        .sort({
          createdAt: -1,
          _id: -1,
        })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    });

    res.json({
      success: true,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },

      records: records.map((item) => ({
        id: String(item._id),
        actorId: item.actorId ? String(item.actorId) : null,
        actorEmail: item.actorEmail || "",
        action: item.action,
        targetType: item.targetType || "",
        targetId: item.targetId || "",
        metadata: sanitizeAuditMetadata(item.metadata || {}),
        ipAddress: item.ipAddress || "",
        createdAt: item.createdAt,
      })),
    });
  }),
);

/* =========================================================
   MANUALLY REQUEUE FAILED EMAIL
   POST /api/session-mails/queue/:queueId/retry

   CEO ONLY.

   This changes a failed record back to queued.
   It does NOT send the email directly.
========================================================= */

router.post(
  "/queue/:queueId/retry",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const { MailQueue } = getSessionMailModels();

    const queueId = String(req.params.queueId || "");

    if (!mongoose.isValidObjectId(queueId)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_QUEUE_ID",
        message: "Invalid queue record ID.",
      });
    }

    /*
     * Atomic status check:
     * Only a failed record can be manually requeued.
     *
     * Reset attempts so the worker can apply its retry policy
     * from the beginning. Previous attempts are retained in audit
     * metadata.
     */
    const updated = await MailQueue.findOneAndUpdate(
      {
        _id: queueId,
        status: "failed",
      },
      {
        $set: {
          status: "queued",
          attempts: 0,
          availableAt: new Date(),
          lockedAt: null,
          sentAt: null,
          providerApiNumber: null,
          providerMessageId: "",
          lastError: "",
        },
      },
      {
        new: true,
        runValidators: true,
      },
    )
      .select(
        "_id eventType templateKey recipientEmail status attempts availableAt createdAt",
      )
      .lean();

    if (!updated) {
      const existing = await MailQueue.findById(queueId)
        .select("_id status")
        .lean();

      if (!existing) {
        return res.status(404).json({
          success: false,
          code: "QUEUE_RECORD_NOT_FOUND",
          message: "The requested queue record was not found.",
        });
      }

      return res.status(409).json({
        success: false,
        code: "QUEUE_RECORD_NOT_FAILED",
        message: `Only failed records can be manually requeued. Current status: ${existing.status}.`,
      });
    }

    await writeAudit(
      req,
      "SESSION_MAIL_QUEUE_MANUALLY_REQUEUED",
      "MailQueue",
      queueId,
      {
        queueId,
        eventType: updated.eventType,
        templateKey: updated.templateKey,
        previousStatus: "failed",
        newStatus: "queued",
      },
    );

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      message:
        "Email record has been returned to the queue. It will be processed when the delivery worker is running.",
      record: {
        id: String(updated._id),
        eventType: updated.eventType,
        templateKey: updated.templateKey,
        recipientEmail: updated.recipientEmail,
        status: updated.status,
        attempts: updated.attempts,
        availableAt: updated.availableAt,
      },
      deliveryStarted: false,
    });
  }),
);

/* =========================================================
   LIST TEAM PERMISSIONS
   GET /api/session-mails/permissions
   CEO ONLY

   Returns active, expired and revoked grants for active
   team-admin accounts. Never returns credentials.
========================================================= */

// router.get(
//   "/permissions",
//   requireSessionMailCEO,

//   asyncHandler(async (req, res) => {
//     const { PermissionGrant } = getSessionMailModels();

//     const now = new Date();

//     const admins = await User.find({
//       role: "admin",
//       status: "active",
//     })
//       .select("_id name email")
//       .sort({ name: 1, email: 1 })
//       .lean();

//     const teamAdmins = admins.filter(
//       (admin) =>
//         cleanEmail(admin.email) !== cleanEmail(process.env.SEED_ADMIN_EMAIL),
//     );

//     const adminIds = teamAdmins.map((admin) => admin._id);

//     const grants = adminIds.length
//       ? await PermissionGrant.find({
//           userId: { $in: adminIds },
//         })
//           .sort({ createdAt: -1 })
//           .limit(1000)
//           .lean()
//       : [];

//     const grantsByUser = new Map();

//     for (const grant of grants) {
//       const userId = String(grant.userId);

//       if (!grantsByUser.has(userId)) {
//         grantsByUser.set(userId, []);
//       }

//       grantsByUser.get(userId).push({
//         id: String(grant._id),

//         permissionType: grant.permissionType,

//         apiNumbers: (grant.apiNumbers || []).map(Number),

//         allApis: !grant.apiNumbers?.length,

//         grantedByEmail: grant.grantedByEmail || "",

//         grantedAt: grant.createdAt || null,

//         expiresAt: grant.expiresAt,

//         revokedAt: grant.revokedAt || null,

//         status: grant.revokedAt
//           ? "revoked"
//           : new Date(grant.expiresAt).getTime() > now.getTime()
//             ? "active"
//             : "expired",
//       });
//     }

//     res.set("Cache-Control", "no-store");

//     res.json({
//       success: true,

//       admins: teamAdmins.map((admin) => ({
//         id: String(admin._id),
//         name: admin.name || "",
//         email: cleanEmail(admin.email),
//         permissions: grantsByUser.get(String(admin._id)) || [],
//       })),

//       totalAdmins: teamAdmins.length,

//       generatedAt: now,
//     });
//   }),
// );

/* =========================================================
   LIST TEAM PERMISSIONS
   GET /api/session-mails/permissions
   CEO ONLY
========================================================= */

router.get(
  "/permissions",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const { PermissionGrant } = getSessionMailModels();

    const now = new Date();

    // Only active team administrator accounts.
    const admins = await User.find({
      role: "admin",
      status: "active",
    })
      .select("_id name email")
      .sort({ name: 1, email: 1 })
      .lean();

    // Exclude the CEO account from the team directory.
    const teamAdmins = admins.filter(
      (admin) =>
        cleanEmail(admin.email) !== cleanEmail(process.env.SEED_ADMIN_EMAIL),
    );

    const adminIds = teamAdmins.map((admin) => admin._id);

    // Retrieve historical grants for the selected team.
    // This includes active, expired and revoked records.
    const grants = adminIds.length
      ? await PermissionGrant.find({
          userId: { $in: adminIds },
        })
          .sort({ createdAt: -1 })
          .limit(1000)
          .lean()
      : [];

    const grantsByUser = new Map();

    for (const grant of grants) {
      const userId = String(grant.userId);

      if (!grantsByUser.has(userId)) {
        grantsByUser.set(userId, []);
      }

      const revoked = Boolean(grant.revokedAt);

      const expired =
        !revoked && new Date(grant.expiresAt).getTime() <= now.getTime();

      grantsByUser.get(userId).push({
        id: String(grant._id),

        permissionType: grant.permissionType,

        apiNumbers: (grant.apiNumbers || []).map(Number),

        // An empty array means access to all APIs.
        allApis: !grant.apiNumbers?.length,

        grantedByEmail: grant.grantedByEmail || "",

        grantedAt: grant.createdAt || null,

        expiresAt: grant.expiresAt,

        revokedAt: grant.revokedAt || null,

        status: revoked ? "revoked" : expired ? "expired" : "active",
      });
    }

    // Sensitive administrative information should not be cached.
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    });

    res.json({
      success: true,

      admins: teamAdmins.map((admin) => ({
        id: String(admin._id),
        name: admin.name || "",
        email: cleanEmail(admin.email),

        permissions: grantsByUser.get(String(admin._id)) || [],
      })),

      totalAdmins: teamAdmins.length,

      generatedAt: now,
    });
  }),
);

/* =========================================================
   LIST EMAIL TEMPLATES
   GET /api/session-mails/templates
   All session-mail administrators can view.
========================================================= */

router.get(
  "/templates",
  asyncHandler(async (req, res) => {
    const { EmailTemplate } = getSessionMailModels();

    // const templates = await ensureSessionMailTemplates(EmailTemplate);
    const templates = await ensureSessionMailTemplates(EmailTemplate);
    await ensureProjectMailTemplates();

    // Include the separate group-completion template in the editable library.
    const completionTemplate = await ensureCompletionTemplate();

    const allTemplates = [
      ...templates.filter(
        (item) => item.templateKey !== completionTemplate.templateKey,
      ),
      completionTemplate,
    ];

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    });

    res.json({
      success: true,
      // total: templates.length,
      total: allTemplates.length,
      // templates: templates.map((template) => ({
      templates: allTemplates.map((template) => ({
        id: String(template._id),
        templateKey: template.templateKey,
        category: template.category,
        displayName: template.displayName,
        subject: template.subject,
        fields: template.fields || {},
        design: template.design || {},
        isActive: Boolean(template.isActive),
        updatedAt: template.updatedAt || null,
      })),
    });
  }),
);

/* =========================================================
   UPDATE EMAIL TEMPLATE
   PATCH /api/session-mails/templates/:templateKey

   CEO:
   - Direct access.

   Team admin:
   - Active edit_templates permission required.
   - Permission expires after 60 minutes.
========================================================= */

router.patch(
  "/templates/:templateKey",
  asyncHandler(async (req, res) => {
    const { EmailTemplate } = getSessionMailModels();

    const templateKey = String(req.params.templateKey || "").trim();

    if (!/^[a-z0-9_]{3,100}$/.test(templateKey)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_TEMPLATE_KEY",
        message: "Invalid email template key.",
      });
    }

    const template = await EmailTemplate.findOne({
      templateKey,
    });

    if (!template) {
      return res.status(404).json({
        success: false,
        code: "EMAIL_TEMPLATE_NOT_FOUND",
        message: "The requested email template was not found.",
      });
    }

    const isProjectTemplate = ["project_assignment", "project_resend", "project_reminder"].includes(template.category);
    const requiredPermission = isProjectTemplate ? "edit_project_templates" : "edit_templates";
    if (!isSessionMailCEO(req.user)) {
      const grant = await findActivePermission({ userId: req.user._id, permissionType: requiredPermission });
      if (!grant) {
        return res.status(403).json({
          success: false,
          code: "SESSION_MAIL_PERMISSION_REQUIRED",
          message: `You need active ${requiredPermission.replaceAll("_", " ")} permission to edit this template.`,
          details: { permissionType: requiredPermission },
        });
      }
    }

    const { values, changedFields } = validateTemplatePatch(req.body || {});

    for (const [path, value] of Object.entries(values)) {
      template.set(path, value);
    }

    template.updatedBy = req.user._id;

    await template.save();

    await writeAudit(
      req,
      "SESSION_MAIL_TEMPLATE_UPDATED",
      "EmailTemplate",
      templateKey,
      {
        templateKey,
        changedFields,
      },
    );

    res.set("Cache-Control", "no-store");

    res.json({
      success: true,
      message: `${template.displayName} updated successfully.`,
      template: {
        id: String(template._id),
        templateKey: template.templateKey,
        category: template.category,
        displayName: template.displayName,
        subject: template.subject,
        fields: template.fields || {},
        design: template.design || {},
        isActive: Boolean(template.isActive),
        updatedAt: template.updatedAt || null,
      },
    });
  }),
);

/* =========================================================
   CREATE A PROJECT MAIL TEMPLATE
   CEO or active 120-minute edit_project_templates grant
========================================================= */
router.post(
  "/templates/project",
  asyncHandler(async (req, res) => {
    const { EmailTemplate } = getSessionMailModels();
    if (!isSessionMailCEO(req.user)) {
      const grant = await findActivePermission({ userId: req.user._id, permissionType: "edit_project_templates" });
      if (!grant) return res.status(403).json({ success: false, code: "SESSION_MAIL_PERMISSION_REQUIRED", message: "You need active edit_project_templates permission to create project mail templates." });
    }
    const category = String(req.body?.category || "").trim();
    if (!["project_assignment", "project_resend", "project_reminder"].includes(category)) {
      return res.status(400).json({ success: false, message: "Choose a valid project email category." });
    }
    const displayName = String(req.body?.displayName || "").trim();
    const subject = String(req.body?.subject || "").trim();
    const templateKey = String(req.body?.templateKey || `${category}_custom_${Date.now()}`).trim().toLowerCase();
    if (!/^[a-z0-9_]{3,100}$/.test(templateKey) || displayName.length < 3 || displayName.length > 120 || !subject || subject.length > 180) {
      return res.status(400).json({ success: false, message: "Enter a valid template key, display name and subject." });
    }
    const fields = req.body?.fields && typeof req.body.fields === "object" ? req.body.fields : {};
    const design = req.body?.design && typeof req.body.design === "object" ? req.body.design : {};
    const normalizeColor = (value, fallback) => /^#[0-9a-fA-F]{6}$/.test(String(value || "")) ? String(value) : fallback;
    const selectedFont = String(design.fontFamily || "Nunito").trim();
    const allowedProjectFonts = ["Nunito", "Poppins", "Arial"];
    if (!allowedProjectFonts.includes(selectedFont)) {
      return res.status(400).json({ success: false, message: "Choose Nunito, Poppins or Arial for the project email font." });
    }
    const template = {
      templateKey,
      category,
      displayName,
      subject,
      fields: {
        eyebrow: String(fields.eyebrow || "VELOOP REWARDS · PROJECT OPERATIONS"),
        heading: String(fields.heading || "Your project assignment is ready"),
        subheading: String(fields.subheading || "Review the project brief and deadline."),
        paragraph: String(fields.paragraph || "Your project details are included below."),
        secondaryParagraph: String(fields.secondaryParagraph || "Contact the VELoop Rewards team if you need assistance."),
        ctaLabel: String(fields.ctaLabel || "Open Project Brief"),
        ctaUrl: String(fields.ctaUrl || "{{projectLink}}").slice(0, 500),
        footer: String(fields.footer || "VELoop Rewards · Internship Operations"),
      },
      design: {
        layout: "project",
        accentColor: normalizeColor(design.accentColor, "#176847"),
        backgroundColor: normalizeColor(design.backgroundColor, "#f3f8f4"),
        surfaceColor: normalizeColor(design.surfaceColor, "#ffffff"),
        buttonColor: normalizeColor(design.buttonColor, "#176847"),
        buttonTextColor: normalizeColor(design.buttonTextColor, "#ffffff"),
        fontFamily: selectedFont,
      },
      isActive: true,
      updatedBy: req.user._id,
    };
    try {
      const created = await EmailTemplate.create(template);
      await writeAudit(req, "PROJECT_MAIL_TEMPLATE_CREATED", "EmailTemplate", templateKey, { category, displayName });
      return res.status(201).json({ success: true, template: {
        id: String(created._id), templateKey: created.templateKey, category: created.category,
        displayName: created.displayName, subject: created.subject, fields: created.fields,
        design: created.design, isActive: created.isActive, updatedAt: created.updatedAt,
      }, message: "Project email template created." });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, message: "That template key already exists." });
      throw error;
    }
  }),
);

/* =========================================================
   LIST ADMIN ACCOUNTS
   GET /api/session-mails/permissions/admins
   CEO ONLY
========================================================= */

router.get(
  "/permissions/admins",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const admins = await User.find({
      role: "admin",
      status: "active",
    })
      .select("_id name email")
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,

      admins: admins
        .filter(
          (admin) =>
            cleanEmail(admin.email) !==
            cleanEmail(process.env.SEED_ADMIN_EMAIL),
        )
        .map((admin) => ({
          id: String(admin._id),
          name: admin.name || "",
          email: cleanEmail(admin.email),
        })),
    });
  }),
);

/* =========================================================
   GRANT PERMISSION
   POST /api/session-mails/permissions
   CEO ONLY

   Durations:
   view_api = 60 minutes
   edit_api = 60 minutes
   add_api = 180 minutes

   apiNumbers: [] means ALL APIs.
========================================================= */

router.post(
  "/permissions",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const { PermissionGrant, BrevoApi } = getSessionMailModels();
    const { userId, permissionType } = req.body || {};

    const apiNumbers = req.body?.apiNumbers ?? [];

    const durations = {
      view_api: 60,
      edit_api: 60,
      add_api: 180,
      edit_templates: 60,
      add_project: 120,
      edit_project: 120,
      assign_project: 120,
      edit_project_templates: 120,
    };

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_USER_ID",
        message: "A valid admin user is required.",
      });
    }

    if (!Object.prototype.hasOwnProperty.call(durations, permissionType)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_PERMISSION_TYPE",
        message: "Unsupported permission type.",
      });
    }

    if (
      !Array.isArray(apiNumbers) ||
      apiNumbers.some(
        (number) => !Number.isSafeInteger(Number(number)) || Number(number) < 1,
      )
    ) {
      return res.status(400).json({
        success: false,
        code: "INVALID_API_NUMBERS",
        message: "API numbers must be positive integers.",
      });
    }

    const targetUser = await User.findOne({
      _id: userId,
      role: "admin",
      status: "active",
    }).select("_id email");

    if (
      !targetUser ||
      cleanEmail(targetUser.email) === cleanEmail(process.env.SEED_ADMIN_EMAIL)
    ) {
      return res.status(404).json({
        success: false,
        code: "TARGET_ADMIN_NOT_FOUND",
        message: "The selected team admin was not found.",
      });
    }

    const now = new Date();

    const expiresAt = new Date(
      now.getTime() + durations[permissionType] * 60 * 1000,
    );

    const normalizedApiNumbers = [...new Set(apiNumbers.map(Number))];

    // Add API permission is always global.
    // API-specific scope only applies to viewing and editing.
    if (
      ["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType) &&
      normalizedApiNumbers.length > 0
    ) {
      return res.status(400).json({
        success: false,
        code: "GLOBAL_PERMISSION_REQUIRED",
        message: `${permissionType} permission must apply globally. Do not select individual API numbers.`,
      });
    }

    // Check that every selected API exists.
    if (normalizedApiNumbers.length > 0) {
      const existingApis = await BrevoApi.find({
        apiNumber: { $in: normalizedApiNumbers },
      })
        .select("apiNumber")
        .lean();

      const existingNumbers = new Set(
        existingApis.map((item) => Number(item.apiNumber)),
      );

      const missingNumbers = normalizedApiNumbers.filter(
        (number) => !existingNumbers.has(number),
      );

      if (missingNumbers.length > 0) {
        return res.status(400).json({
          success: false,
          code: "API_NUMBERS_NOT_FOUND",
          message: `These API numbers do not exist: ${missingNumbers.join(", ")}.`,
          errors: missingNumbers.map((number) => ({
            field: "apiNumbers",
            message: `API #${number} was not found.`,
          })),
        });
      }
    }

    const activeGrants = await PermissionGrant.find({
      userId: targetUser._id,
      permissionType,
      revokedAt: null,
      expiresAt: { $gt: now },
    }).sort({ expiresAt: -1 });

    let grant;

    if (normalizedApiNumbers.length === 0) {
      // Empty list means ALL APIs.
      await PermissionGrant.updateMany(
        {
          userId: targetUser._id,
          permissionType,
          revokedAt: null,
        },
        {
          $set: { revokedAt: now },
        },
      );

      grant = await PermissionGrant.create({
        userId: targetUser._id,
        permissionType,
        apiNumbers: [],
        grantedBy: req.user._id,
        grantedByEmail: cleanEmail(req.user.email),
        expiresAt,
      });
    } else {
      const allApisGrant = activeGrants.find(
        (item) => !item.apiNumbers?.length,
      );

      if (allApisGrant) {
        grant = allApisGrant;
        grant.expiresAt = expiresAt;
        grant.grantedBy = req.user._id;
        grant.grantedByEmail = cleanEmail(req.user.email);

        await grant.save();
      } else {
        const existingGrant = activeGrants.find(
          (item) => item.apiNumbers?.length,
        );

        if (existingGrant) {
          const merged = new Set([
            ...existingGrant.apiNumbers.map(Number),
            ...normalizedApiNumbers,
          ]);

          existingGrant.apiNumbers = [...merged];
          existingGrant.expiresAt = expiresAt;
          existingGrant.grantedBy = req.user._id;
          existingGrant.grantedByEmail = cleanEmail(req.user.email);

          await existingGrant.save();

          grant = existingGrant;
        } else {
          grant = await PermissionGrant.create({
            userId: targetUser._id,
            permissionType,
            apiNumbers: normalizedApiNumbers,
            grantedBy: req.user._id,
            grantedByEmail: cleanEmail(req.user.email),
            expiresAt,
          });
        }
      }

      const duplicateIds = activeGrants
        .filter((item) => String(item._id) !== String(grant._id))
        .map((item) => item._id);

      if (duplicateIds.length) {
        await PermissionGrant.updateMany(
          { _id: { $in: duplicateIds } },
          { $set: { revokedAt: now } },
        );
      }
    }

    await writeAudit(
      req,
      "SESSION_MAIL_PERMISSION_GRANTED",
      "PermissionGrant",
      grant._id,
      {
        targetUserId: String(targetUser._id),
        targetEmail: cleanEmail(targetUser.email),
        permissionType,
        apiNumbers: grant.apiNumbers,
        expiresAt,
      },
    );

    res.status(201).json({
      success: true,

      message:
        `${permissionType} permission granted for ` +
        `${durations[permissionType]} minutes.`,

      permission: {
        userId: String(targetUser._id),
        userEmail: cleanEmail(targetUser.email),
        permissionType,
        apiNumbers: grant.apiNumbers,
        allApis: grant.apiNumbers.length === 0,
        expiresAt: grant.expiresAt,
      },
    });
  }),
);

/* =========================================================
   REVOKE PERMISSION
   DELETE /api/session-mails/permissions/:userId/:permissionType
   CEO ONLY

   Optional body:
   { "apiNumber": 1 }

   No apiNumber means revoke the complete permission.
========================================================= */

router.delete(
  "/permissions/:userId/:permissionType",
  requireSessionMailCEO,

  asyncHandler(async (req, res) => {
    const { PermissionGrant } = getSessionMailModels();

    const { userId, permissionType } = req.params;

    if (
      !mongoose.isValidObjectId(userId) ||
      !["view_api", "add_api", "edit_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(
        permissionType,
      )
    ) {
      return res.status(400).json({
        success: false,
        code: "INVALID_PERMISSION_REQUEST",
        message: "Invalid user or permission type.",
      });
    }

    const apiNumber =
      req.body?.apiNumber === undefined ? null : Number(req.body.apiNumber);

    if (
      apiNumber !== null &&
      (!Number.isSafeInteger(apiNumber) || apiNumber < 1)
    ) {
      return res.status(400).json({
        success: false,
        code: "INVALID_API_NUMBER",
        message: "API number must be a positive integer.",
      });
    }

    const now = new Date();
    let revokedCount = 0;

    const grants = await PermissionGrant.find({
      userId,
      permissionType,
      revokedAt: null,
    });

    for (const grant of grants) {
      /*
       * No API number means revoke everything.
       *
       * An empty apiNumbers array represents ALL APIs,
       * so revoking one API from an all-APIs grant
       * must revoke the entire grant.
       */
      if (apiNumber === null || !grant.apiNumbers?.length) {
        grant.revokedAt = now;

        await grant.save();

        revokedCount++;

        continue;
      }

      const before = grant.apiNumbers.length;

      grant.apiNumbers = grant.apiNumbers.filter(
        (number) => Number(number) !== apiNumber,
      );

      if (grant.apiNumbers.length !== before) {
        if (grant.apiNumbers.length === 0) {
          grant.revokedAt = now;
        }

        await grant.save();

        revokedCount++;
      }
    }

    await writeAudit(
      req,
      "SESSION_MAIL_PERMISSION_REVOKED",
      "PermissionGrant",
      userId,
      {
        userId,
        permissionType,
        apiNumber,
      },
    );

    res.json({
      success: true,
      revokedCount,

      message:
        apiNumber === null
          ? "Permission revoked."
          : `Permission for API ${apiNumber} revoked.`,
    });
  }),
);

export default router;
