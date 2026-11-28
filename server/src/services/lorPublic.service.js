import LORRecord from "../models/LORRecord.js";
import User from "../models/User.js";

import {
  parseLorReference,
  hashLorDownloadToken,
  compareLorTokenHashes,
} from "../utils/lorReference.js";

import { generateIndividualLorPdf } from "./individualLorPdf.service.js";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const TOKEN_EXPIRY_ERROR =
  "This secure LOR download link has expired. Please contact the VELOOP team.";

const INVALID_LINK_ERROR =
  "This LOR download link is invalid or no longer available.";

const INVALID_REFERENCE_ERROR =
  "The reference number does not match this secure download link.";

const REVOKED_ERROR =
  "This Letter of Recommendation has been revoked. Please contact the VELOOP team.";

const MAX_TOKEN_LENGTH = 200;

/* -------------------------------------------------------------------------- */
/* CUSTOM ERROR                                                               */
/* -------------------------------------------------------------------------- */

export class LorPublicError extends Error {
  constructor(message, status = 400) {
    super(message);

    this.name = "LorPublicError";
    this.status = status;
    this.statusCode = status;
    this.expose = status < 500;
  }
}

/* -------------------------------------------------------------------------- */
/* REFERENCE HELPERS                                                          */
/* -------------------------------------------------------------------------- */

const normalizeReference = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

const getRecordReference = (record) =>
  `VLR-LOR-${record.referenceYear}-${record.referenceSuffix}`;

const sanitizeInternDetails = (details = {}) => ({
  name: details.name || "",
  internId: details.internId || "",
  domain: details.domain || "",
  internshipStartDate: details.internshipStartDate || null,
  internshipEndDate: details.internshipEndDate || null,
  internshipDuration: details.internshipDuration || "Not specified",
});

function validateReference(referenceNumber, record) {
  const parsedReference = parseLorReference(referenceNumber);

  if (!parsedReference) {
    throw new LorPublicError(INVALID_REFERENCE_ERROR, 400);
  }

  const normalizedInput = normalizeReference(referenceNumber);
  const expectedReference = getRecordReference(record);

  if (
    normalizedInput !== expectedReference ||
    String(parsedReference.referenceYear) !== String(record.referenceYear) ||
    String(parsedReference.referenceSuffix) !== String(record.referenceSuffix)
  ) {
    throw new LorPublicError(INVALID_REFERENCE_ERROR, 400);
  }

  return expectedReference;
}

/* -------------------------------------------------------------------------- */
/* SECURE TOKEN VALIDATION                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Resolve a secure download token.
 *
 * The database stores only the SHA-256 hash.
 * The plaintext token is never returned or persisted.
 */
const findValidRecord = async (token) => {
  if (
    typeof token !== "string" ||
    token.length < 32 ||
    token.length > MAX_TOKEN_LENGTH
  ) {
    throw new LorPublicError(INVALID_LINK_ERROR, 404);
  }

  const tokenHash = hashLorDownloadToken(token);

  const record = await LORRecord.findOne({
    downloadTokenHash: tokenHash,
  }).select("+downloadTokenHash");

  if (!record) {
    throw new LorPublicError(INVALID_LINK_ERROR, 404);
  }

  if (!compareLorTokenHashes(record.downloadTokenHash, tokenHash)) {
    throw new LorPublicError(INVALID_LINK_ERROR, 404);
  }

  if (record.status === "revoked") {
    throw new LorPublicError(REVOKED_ERROR, 410);
  }

  if (
    !(record.downloadTokenExpiresAt instanceof Date) ||
    Number.isNaN(record.downloadTokenExpiresAt.getTime()) ||
    record.downloadTokenExpiresAt.getTime() <= Date.now()
  ) {
    throw new LorPublicError(TOKEN_EXPIRY_ERROR, 410);
  }

  return {
    record,
    tokenHash,
  };
};

/* -------------------------------------------------------------------------- */
/* TOKEN + REFERENCE VALIDATION                                               */
/* -------------------------------------------------------------------------- */

/**
 * Validate the secure token and the reference entered by the intern.
 *
 * This endpoint does not generate a PDF or change issuance status.
 */
export const validatePublicLorDownload = async ({ token, referenceNumber }) => {
  const { record } = await findValidRecord(token);

  const expectedReference = validateReference(referenceNumber, record);

  return {
    valid: true,
    referenceNumber: expectedReference,
    internName: record.internDetails.name,
    status: record.status,
    expiresAt: record.downloadTokenExpiresAt,
  };
};

/* -------------------------------------------------------------------------- */
/* GENERATE AND DOWNLOAD INDIVIDUAL LOR PDF                                   */
/* -------------------------------------------------------------------------- */

/**
 * Generate the PDF only after successful token and reference validation.
 *
 * Critical protections:
 * 1. Validate token hash and expiry before PDF generation.
 * 2. Render from the stored LOR snapshot.
 * 3. Atomically recheck the same token hash, expiry and revocation status
 *    after PDF rendering.
 * 4. Only then mark the LOR issued and increment counters.
 *
 * If the token is rotated or the LOR is revoked during PDF rendering,
 * the atomic database update fails and the PDF is not returned.
 */
export const generatePublicLorDownload = async ({ token, referenceNumber }) => {
  const { record, tokenHash } = await findValidRecord(token);

  const expectedReference = validateReference(referenceNumber, record);

  // const issueDate = new Date();
  const issueDate = record.issuedAt || new Date();

  // Use the exact existing PDF service interface.
  const pdfResult = await generateIndividualLorPdf({
    record,
    issueDate,
  });

  if (
    !pdfResult?.pdfBytes ||
    !(
      Buffer.isBuffer(pdfResult.pdfBytes) ||
      pdfResult.pdfBytes instanceof Uint8Array
    ) ||
    pdfResult.pdfBytes.length === 0
  ) {
    throw new LorPublicError(
      "The LOR PDF could not be generated. Please contact the VELOOP team.",
      500,
    );
  }

  const now = new Date();

  const generatedEvent = {
    action: "generated",
    actor: null,
    occurredAt: now,
    ipAddress: "",
    userAgent: "",
    note: `PDF generated for ${expectedReference}.`,
  };

  const downloadedEvent = {
    action: "downloaded",
    actor: null,
    occurredAt: now,
    ipAddress: "",
    userAgent: "",
    note: `PDF download served for ${expectedReference}.`,
  };

  /*
   * Atomic final authorization.
   *
   * This filter ensures that:
   * - the record still exists;
   * - the LOR has not been revoked;
   * - the original token hash has not been replaced;
   * - the original link has not expired.
   *
   * A concurrent revoke or token regeneration makes this update fail.
   */
  const currentRecord = await LORRecord.findOneAndUpdate(
    {
      _id: record._id,
      downloadTokenHash: tokenHash,
      downloadTokenExpiresAt: {
        $gt: now,
      },
      status: {
        $ne: "revoked",
      },
    },
    [
      {
        $set: {
          status: "issued",

          issuedAt: {
            $ifNull: ["$issuedAt", now],
          },

          pdfGenerationCount: {
            $add: [
              {
                $ifNull: ["$pdfGenerationCount", 0],
              },
              1,
            ],
          },

          downloadCount: {
            $add: [
              {
                $ifNull: ["$downloadCount", 0],
              },
              1,
            ],
          },

          lastGeneratedAt: now,
          lastDownloadedAt: now,

          generationHistory: {
            $concatArrays: [
              {
                $ifNull: ["$generationHistory", []],
              },
              [generatedEvent, downloadedEvent],
            ],
          },
        },
      },
    ],
    {
      new: true,
      projection: {
        downloadTokenHash: 0,
      },
    },
  );

  if (!currentRecord) {
    // Determine the correct failure without revealing token information.
    const latest = await LORRecord.findById(record._id)
      .select("status downloadTokenExpiresAt")
      .lean();

    if (!latest) {
      throw new LorPublicError(INVALID_LINK_ERROR, 404);
    }

    if (latest.status === "revoked") {
      throw new LorPublicError(REVOKED_ERROR, 410);
    }

    if (
      !latest.downloadTokenExpiresAt ||
      latest.downloadTokenExpiresAt.getTime() <= Date.now()
    ) {
      throw new LorPublicError(TOKEN_EXPIRY_ERROR, 410);
    }

    // The link was regenerated or replaced during PDF rendering.
    throw new LorPublicError(INVALID_LINK_ERROR, 404);
  }

  /*
   * The LORRecord is the authoritative issuance record.
   * User fields are a denormalized dashboard summary.
   */
  if (currentRecord.intern) {
    await User.updateOne(
      {
        _id: currentRecord.intern,
      },
      {
        $set: {
          lorReferenceYear: currentRecord.referenceYear,
          lorReferenceSuffix: currentRecord.referenceSuffix,
          lorStatus: "issued",
          lorIssuedAt: currentRecord.issuedAt,
        },
      },
    );
  }

  const safeFilename = String(pdfResult.fileName || `${expectedReference}.pdf`)
    .replace(/[^\w.-]/g, "_")
    .slice(0, 120);

  return {
    pdfBytes: Buffer.from(pdfResult.pdfBytes),
    fileName: safeFilename,
    referenceNumber: expectedReference,
    issueDate,
    templateName: currentRecord.templateName,
    internDetails: sanitizeInternDetails(currentRecord.internDetails),
  };
};

/* -------------------------------------------------------------------------- */
/* PUBLIC REFERENCE VERIFICATION                                              */
/* -------------------------------------------------------------------------- */

/**
 * Verify an LOR reference without exposing:
 * - email address
 * - secure token
 * - token hash
 * - internal MongoDB identifiers
 * - revocation actor details
 *
 * A pending record is not a valid issued LOR.
 */
export const verifyPublicLorReference = async (referenceNumber) => {
  const normalizedInput = normalizeReference(referenceNumber);
  const parsedReference = parseLorReference(normalizedInput);

  if (!parsedReference) {
    return {
      valid: false,
      status: "invalid",
      referenceNumber: normalizedInput.slice(0, 100),
      totalIssued: await LORRecord.countDocuments({
        status: "issued",
      }),
      message: "The LOR reference number is invalid.",
    };
  }

  const record = await LORRecord.findOne({
    referenceYear: parsedReference.referenceYear,
    referenceSuffix: parsedReference.referenceSuffix,
  }).select(
    [
      "referenceYear",
      "referenceSuffix",
      "status",
      "issuedAt",
      "internDetails.name",
      "internDetails.internId",
      "internDetails.domain",
      "templateName",
    ].join(" "),
  );

  const totalIssued = await LORRecord.countDocuments({
    status: "issued",
  });

  if (!record) {
    return {
      valid: false,
      status: "invalid",
      referenceNumber:
        parsedReference.referenceNumber ||
        `VLR-LOR-${parsedReference.referenceYear}-${parsedReference.referenceSuffix}`,
      totalIssued,
      message: "No LOR record was found for this reference number.",
    };
  }

  const canonicalReference = getRecordReference(record);

  if (record.status === "revoked") {
    return {
      valid: false,
      status: "revoked",
      referenceNumber: canonicalReference,
      totalIssued,
      message: "This Letter of Recommendation has been revoked.",
    };
  }

  if (record.status !== "issued") {
    return {
      valid: false,
      status: "pending",
      referenceNumber: canonicalReference,
      totalIssued,
      message: "This LOR has not yet been issued.",
    };
  }

  return {
    valid: true,
    status: "issued",
    referenceNumber: canonicalReference,
    totalIssued,
    issuedAt: record.issuedAt,
    intern: {
      name: record.internDetails?.name || "",
      internId: record.internDetails?.internId || "",
      domain: record.internDetails?.domain || "",
    },
    message:
      "This Letter of Recommendation is valid and has been issued by VELOOP.",
  };
};
