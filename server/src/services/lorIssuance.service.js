import User from "../models/User.js";
import InternshipGroup from "../models/InternshipGroup.js";
import LORRecord from "../models/LORRecord.js";
import LORSequence from "../models/LORSequence.js";

import { HttpError } from "../utils/httpError.js";

import {
  generateLorDownloadToken,
  hashLorDownloadToken,
  compareLorTokenHashes,
  extractLorReferenceParts,
} from "../utils/lorReference.js";

import {
  getIndividualLorTemplateByName,
  getRandomIndividualLorTemplate,
} from "../config/individualLORTemplates.js";

import { sendIndividualLorEmail } from "./lorEmail.service.js";

const TOKEN_VALIDITY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const objectIdPattern = /^[a-f\d]{24}$/i;

function assertObjectId(value, label) {
  if (!objectIdPattern.test(String(value || ""))) {
    throw new HttpError(400, `A valid ${label} is required.`);
  }
}

function getReferenceYear() {
  return new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
  }).format(new Date());
}

function makeReference(record) {
  return `VLR-LOR-${record.referenceYear}-${record.referenceSuffix}`;
}

// function getPublicBaseUrl() {
//   const raw = String(process.env.LOR_PUBLIC_BASE_URL || "").trim();

//   if (!raw) {
//     throw new HttpError(503, "LOR_PUBLIC_BASE_URL is not configured.");
//   }

//   let url;

//   try {
//     url = new URL(raw);
//   } catch {
//     throw new HttpError(503, "LOR_PUBLIC_BASE_URL is invalid.");
//   }

//   if (
//     !["https:", "http:"].includes(url.protocol) ||
//     url.username ||
//     url.password ||
//     (process.env.NODE_ENV === "production" && url.protocol !== "https:")
//   ) {
//     throw new HttpError(
//       503,
//       "LOR_PUBLIC_BASE_URL must be a valid HTTPS URL in production.",
//     );
//   }

//   return url.origin;
// }

function getPublicBaseUrl() {
  const explicitBaseUrl = String(process.env.LOR_PUBLIC_BASE_URL || "").trim();

  // Prefer the dedicated LOR URL when configured.
  // Otherwise, reuse the frontend origin(s) already configured in CLIENT_ORIGIN.
  const candidates = explicitBaseUrl
    ? [explicitBaseUrl]
    : String(process.env.CLIENT_ORIGIN || "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);

  if (candidates.length === 0) {
    throw new HttpError(
      503,
      "Public LOR frontend URL is not configured. Set CLIENT_ORIGIN or LOR_PUBLIC_BASE_URL.",
    );
  }

  const production = process.env.NODE_ENV === "production";

  for (const candidate of candidates) {
    let url;

    try {
      url = new URL(candidate);
    } catch {
      continue;
    }

    const validProtocol = ["https:", "http:"].includes(url.protocol);
    const hasCredentials = Boolean(url.username || url.password);
    const secureEnough = !production || url.protocol === "https:";

    if (validProtocol && !hasCredentials && secureEnough) {
      return url.origin;
    }
  }

  throw new HttpError(
    503,
    production
      ? "No valid HTTPS frontend URL was found. Set CLIENT_ORIGIN or LOR_PUBLIC_BASE_URL to your deployed frontend URL."
      : "No valid frontend URL was found. Check CLIENT_ORIGIN or LOR_PUBLIC_BASE_URL.",
  );
}

function makeDownloadUrl(token) {
  const url = new URL("/lor/download", getPublicBaseUrl());
  url.searchParams.set("token", token);
  return url.toString();
}

function normalizeDuration(value, group) {
  if (value && typeof value === "object") {
    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").trim();

    if (Number.isFinite(amount) && amount > 0 && unit) {
      return `${amount} ${unit}`;
    }

    const days = Number(value.days ?? value.durationDays);

    if (Number.isFinite(days) && days > 0) {
      return `${days} days`;
    }
  }

  const text = String(value ?? "").trim();

  if (text && text !== "[object Object]") {
    return text;
  }

  return Number(group?.durationDays) > 0
    ? `${group.durationDays} days`
    : "Not specified";
}

function durationToDays(value, group) {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  const amount = Number.parseFloat(raw);

  if (Number.isFinite(amount) && amount > 0) {
    if (/month/.test(raw)) return Math.round(amount * 30);
    if (/week/.test(raw)) return Math.round(amount * 7);
    if (/day/.test(raw)) return Math.round(amount);
    if (/year/.test(raw)) return Math.round(amount * 365);
    return Math.round(amount);
  }

  return Number(group?.durationDays) > 0 ? Number(group.durationDays) : 0;
}

function calculateEndDate(startValue, duration, group) {
  if (!startValue) return null;

  const start = new Date(startValue);

  if (Number.isNaN(start.getTime())) return null;

  const days = durationToDays(duration, group);

  if (!days) return null;

  const end = new Date(start);
  end.setDate(end.getDate() + days);

  return end;
}

function getRegisteredReferenceParts(internId) {
  const parts = extractLorReferenceParts(internId);

  const year = parts?.referenceYear ?? parts?.year;
  const suffix = parts?.referenceSuffix ?? parts?.suffix;

  if (!year || !suffix) {
    throw new HttpError(
      400,
      "Intern ID must use the supported VLRINT year-and-sequence format.",
    );
  }

  const normalizedSuffix = String(suffix).replace(/\D/g, "");

  if (!/^\d{1,5}$/.test(normalizedSuffix)) {
    throw new HttpError(400, "The intern ID contains an invalid LOR sequence.");
  }

  return {
    referenceYear: String(year),
    referenceSuffix: normalizedSuffix.padStart(5, "0"),
  };
}

function resolveTemplateName(templateName) {
  const selected = templateName
    ? getIndividualLorTemplateByName(templateName)
    : getRandomIndividualLorTemplate();

  const resolvedName =
    selected?.name || selected?.fileName || selected?.templateName;

  if (!resolvedName) {
    throw new HttpError(500, "No valid individual LOR template is configured.");
  }

  return resolvedName;
}

function validateManualIntern(input) {
  const name = String(input?.name ?? "").trim();
  const email = String(input?.email ?? "")
    .trim()
    .toLowerCase();
  const internId = String(input?.internId ?? "")
    .trim()
    .toUpperCase();
  const domain = String(input?.domain ?? "General").trim() || "General";

  if (name.length < 2 || name.length > 120) {
    throw new HttpError(400, "Manual intern name must be 2–120 characters.");
  }

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Enter a valid manual intern email address.");
  }

  if (!/^[A-Z0-9_-]{5,60}$/.test(internId)) {
    throw new HttpError(
      400,
      "Manual intern ID must contain 5–60 letters, numbers, underscores or hyphens.",
    );
  }

  if (domain.length > 120) {
    throw new HttpError(400, "Internship domain cannot exceed 120 characters.");
  }

  return { name, email, internId, domain };
}

async function allocateManualReference() {
  const year = Number(getReferenceYear());

  // Use a conditional atomic increment so the persisted counter can never
  // exceed 99999. A missing year row is created separately; concurrent
  // first-time requests may race on the unique year index and simply retry.
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let counter = await LORSequence.findOneAndUpdate(
      { year, sequence: { $lt: 99999 } },
      { $inc: { sequence: 1 } },
      { new: true, runValidators: true },
    );

    if (!counter) {
      const existingCounter = await LORSequence.exists({ year });

      if (existingCounter) {
        throw new HttpError(
          409,
          `The LOR reference sequence for ${year} is exhausted.`,
        );
      }

      try {
        counter = await LORSequence.create({ year, sequence: 1 });
      } catch (error) {
        if (error?.code === 11000) continue;
        throw error;
      }
    }

    const reference = {
      referenceYear: String(year),
      referenceSuffix: String(counter.sequence).padStart(5, "0"),
    };

    const existing = await LORRecord.exists(reference);
    if (!existing) return reference;
  }

  throw new HttpError(
    409,
    "Unable to allocate a unique LOR reference. Please retry.",
  );
}
function safeRecord(record) {
  return {
    _id: String(record._id),
    referenceNumber: makeReference(record),
    entryType: record.entryType,
    internDetails: record.internDetails,
    templateName: record.templateName,
    status: record.status,
    emailStatus: record.emailStatus,
    emailRecipient: record.emailRecipient,
    emailSentAt: record.emailSentAt,
    emailFailedAt: record.emailFailedAt,
    emailFailureReason: record.emailFailureReason,
    emailAttemptCount: record.emailAttemptCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function createRecord({
  group,
  entryType,
  intern = null,
  details,
  templateName,
  createdBy,
  reference,
}) {
  const token = generateLorDownloadToken();
  const expiresAt = new Date(Date.now() + TOKEN_VALIDITY_DAYS * DAY_MS);

  try {
    const record = await LORRecord.create({
      intern: intern?._id || null,
      group: group._id,
      entryType,
      internDetails: details,
      referenceYear: reference.referenceYear,
      referenceSuffix: reference.referenceSuffix,
      templateName: resolveTemplateName(templateName),
      downloadTokenHash: hashLorDownloadToken(token),
      downloadTokenExpiresAt: expiresAt,
      emailStatus: "pending",
      emailRecipient: details.email,
      status: "pending",
      createdBy: createdBy || null,
      lastActionBy: createdBy || null,
    });

    return { record, token, expiresAt, created: true };
  } catch (error) {
    // A parallel request may have created this same registered LOR after our
    // initial lookup. Recover only when the reference belongs to this intern
    // and group; never return a record owned by another person.
    if (error?.code !== 11000) throw error;

    const existing = await LORRecord.findOne({
      referenceYear: reference.referenceYear,
      referenceSuffix: reference.referenceSuffix,
    });

    if (
      existing &&
      String(existing.group) === String(group._id) &&
      (entryType === "registered"
        ? String(existing.intern || "") === String(intern?._id || "")
        : existing.entryType === "manual" &&
          String(existing.internDetails?.internId || "").toUpperCase() ===
            String(details.internId || "").toUpperCase())
    ) {
      if (existing.status === "revoked") {
        throw new HttpError(
          409,
          "This LOR has been revoked and cannot be prepared again.",
        );
      }

      return { record: existing, created: false };
    }

    throw new HttpError(
      409,
      "The LOR reference was allocated by another request. Please retry.",
    );
  }
}

/**
 * Prepare a registered intern.
 * The intern must be selected in this group's LOR List.
 */
export async function prepareIndividualLorRecord({
  groupId,
  internId,
  templateName,
  createdBy,
}) {
  assertObjectId(groupId, "internship group ID");
  assertObjectId(internId, "registered intern ID");

  const [group, intern] = await Promise.all([
    InternshipGroup.findById(groupId).lean(),
    User.findOne({
      _id: internId,
      role: "intern",
      group: groupId,
    }).lean(),
  ]);

  if (!group) throw new HttpError(404, "Internship group not found.");
  if (!intern)
    throw new HttpError(404, "Registered intern not found in this group.");

  if (intern.offerSentStatus === "manual_admin_addition") {
    throw new HttpError(
      400,
      "Manually added interns must use the separate manual LOR form.",
    );
  }

  if (
    intern.lorListSelection?.selected !== true ||
    String(intern.lorListSelection?.group || "") !== String(groupId)
  ) {
    throw new HttpError(
      400,
      "This intern has not been selected in this group's LOR List.",
    );
  }

  if (!intern.name || !intern.email || !intern.internId) {
    throw new HttpError(
      400,
      "The registered intern is missing their name, email or intern ID.",
    );
  }

  const reference = getRegisteredReferenceParts(intern.internId);

  const existing = await LORRecord.findOne({
    referenceYear: reference.referenceYear,
    referenceSuffix: reference.referenceSuffix,
  });

  if (existing) {
    if (
      String(existing.intern || "") !== String(intern._id) ||
      String(existing.group) !== String(groupId)
    ) {
      throw new HttpError(
        409,
        "This LOR reference is already assigned to another record.",
      );
    }

    if (existing.status === "revoked") {
      throw new HttpError(
        409,
        "This LOR has been revoked and cannot be prepared again.",
      );
    }

    return { record: existing, created: false };
  }

  const startDate =
    intern.internshipStartDate ||
    group.actualStartDate ||
    group.plannedStartDate ||
    null;

  const duration = normalizeDuration(intern.offerDuration, group);
  const endDate = calculateEndDate(startDate, duration, group);

  return createRecord({
    group,
    entryType: "registered",
    intern,
    templateName,
    createdBy,
    reference,
    details: {
      name: String(intern.name).trim(),
      email: String(intern.email).trim().toLowerCase(),
      internId: String(intern.internId).trim(),
      domain: String(intern.domain || "General").trim(),
      badge: String(intern.badge || "").trim(),
      internshipStartDate: startDate,
      internshipEndDate: endDate,
      internshipDuration: duration,
    },
  });
}

/**
 * Prepare a manual intern. This is intentionally separate from the
 * registered-intern selection workflow.
 */
export async function prepareManualIndividualLorRecord({
  groupId,
  manualIntern,
  templateName,
  createdBy,
}) {
  assertObjectId(groupId, "internship group ID");

  const group = await InternshipGroup.findById(groupId).lean();

  if (!group) throw new HttpError(404, "Internship group not found.");

  const details = validateManualIntern(manualIntern);

  const duplicate = await LORRecord.findOne({
    group: groupId,
    entryType: "manual",
    "internDetails.internId": details.internId,
  });

  if (duplicate) {
    if (duplicate.status === "revoked") {
      throw new HttpError(
        409,
        "A revoked manual LOR cannot be prepared again.",
      );
    }

    return { record: duplicate, created: false };
  }

  const suppliedStart = manualIntern?.internshipStartDate;
  const startDate = suppliedStart
    ? new Date(suppliedStart)
    : group.actualStartDate || group.plannedStartDate || null;

  if (suppliedStart && Number.isNaN(startDate.getTime())) {
    throw new HttpError(400, "Enter a valid internship start date.");
  }

  const duration = normalizeDuration(manualIntern?.internshipDuration, group);

  const endDate = calculateEndDate(startDate, duration, group);
  const reference = await allocateManualReference();

  return createRecord({
    group,
    entryType: "manual",
    templateName,
    createdBy,
    reference,
    details: {
      ...details,
      internshipStartDate: startDate,
      internshipEndDate: endDate,
      internshipDuration: duration,
    },
  });
}
/**
 * Rotate the secure link. Only the SHA-256 hash is stored.
 */
export async function regenerateIndividualLorDownloadToken({
  recordId,
  adminId,
}) {
  assertObjectId(recordId, "LOR record ID");

  const token = generateLorDownloadToken();
  const expiresAt = new Date(Date.now() + TOKEN_VALIDITY_DAYS * DAY_MS);

  const record = await LORRecord.findOneAndUpdate(
    {
      _id: recordId,
      status: { $ne: "revoked" },
    },
    {
      $set: {
        downloadTokenHash: hashLorDownloadToken(token),
        downloadTokenExpiresAt: expiresAt,
        lastActionBy: adminId || null,
      },
      $push: {
        generationHistory: {
          action: "token_regenerated",
          actor: adminId || null,
          occurredAt: new Date(),
          note: "Secure LOR download link regenerated by an administrator.",
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!record) {
    const exists = await LORRecord.exists({ _id: recordId });

    if (!exists) throw new HttpError(404, "LOR record not found.");

    throw new HttpError(409, "A revoked LOR cannot be sent.");
  }

  return { token, expiresAt };
}

/**
 * Send the secure link and reference. Never attach the PDF.
 */
export async function sendPreparedIndividualLorEmail({
  recordId,
  token,
  adminId,
}) {
  assertObjectId(recordId, "LOR record ID");

  if (!token || String(token).length < 32) {
    throw new HttpError(400, "A valid secure download token is required.");
  }

  const record =
    await LORRecord.findById(recordId).select("+downloadTokenHash");

  if (!record) throw new HttpError(404, "LOR record not found.");

  if (record.status === "revoked") {
    throw new HttpError(409, "A revoked LOR cannot be emailed.");
  }

  if (!record.internDetails?.email) {
    throw new HttpError(400, "The intern email address is missing.");
  }

  const expectedHash = hashLorDownloadToken(token);

  if (!compareLorTokenHashes(record.downloadTokenHash, expectedHash)) {
    throw new HttpError(
      409,
      "The secure link has changed. Generate a new link.",
    );
  }

  if (
    !record.downloadTokenExpiresAt ||
    new Date(record.downloadTokenExpiresAt).getTime() <= Date.now()
  ) {
    throw new HttpError(410, "The secure download link has expired.");
  }

  record.emailStatus = "pending";
  record.emailAttemptCount = Number(record.emailAttemptCount || 0) + 1;
  record.emailRecipient = record.internDetails.email;
  record.lastActionBy = adminId || null;
  await record.save();

  try {
    const emailResult = await sendIndividualLorEmail({
      internName: record.internDetails.name,
      recipientEmail: record.internDetails.email,
      referenceNumber: makeReference(record),
      downloadUrl: makeDownloadUrl(token),
    });

    record.emailStatus = "sent";
    record.emailMessageId = emailResult?.messageId || "";
    record.emailSentAt = new Date();
    record.emailFailedAt = null;
    record.emailFailureReason = "";
    record.lastActionBy = adminId || null;

    record.generationHistory.push({
      action: "email_sent",
      actor: adminId || null,
      occurredAt: record.emailSentAt,
      note: `Secure LOR link emailed to ${record.internDetails.email}.`,
    });

    await record.save();

    return { record, emailResult };
  } catch (error) {
    record.emailStatus = "failed";
    record.emailFailedAt = new Date();
    record.emailFailureReason = String(
      error?.message || "Email delivery failed.",
    ).slice(0, 1000);
    record.lastActionBy = adminId || null;

    await record.save();

    throw new HttpError(
      502,
      `The LOR was prepared, but email delivery failed: ${record.emailFailureReason}`,
    );
  }
}

/**
 * Compatibility endpoint for a single prepare-and-send operation.
 */
export async function issueAndSendIndividualLor({
  entryType = "registered",
  internId,
  groupId,
  manualIntern,
  adminId,
  templateName,
}) {
  if (!["registered", "manual"].includes(entryType)) {
    throw new HttpError(400, "Entry type must be registered or manual.");
  }

  const prepared =
    entryType === "manual"
      ? await prepareManualIndividualLorRecord({
          groupId,
          manualIntern,
          templateName,
          createdBy: adminId,
        })
      : await prepareIndividualLorRecord({
          groupId,
          internId,
          templateName,
          createdBy: adminId,
        });

  const regenerated = await regenerateIndividualLorDownloadToken({
    recordId: prepared.record._id,
    adminId,
  });

  try {
    const sent = await sendPreparedIndividualLorEmail({
      recordId: prepared.record._id,
      token: regenerated.token,
      adminId,
    });

    return {
      success: true,
      created: prepared.created,
      record: safeRecord(sent.record),
      email: sent.emailResult,
    };
  } catch (error) {
    const latest = await LORRecord.findById(prepared.record._id);

    return {
      success: false,
      created: prepared.created,
      record: latest ? safeRecord(latest) : safeRecord(prepared.record),
      message: error.message || "Email delivery failed.",
    };
  }
}
