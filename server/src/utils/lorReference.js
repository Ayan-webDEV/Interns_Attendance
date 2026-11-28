
import crypto from "node:crypto";

const INTERN_ID_PATTERN = /^VLRINT(\d{8}|\d{9})$/;
const LOR_REFERENCE_PATTERN = /^VLR-LOR-(\d{4})-(\d{5})$/;

export function normalizeInternId(value = "") {
  return String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
}

export function extractLorReferenceParts(value = "") {
  const internId = normalizeInternId(value);
  const match = internId.match(INTERN_ID_PATTERN);

  if (!match) return null;

  const digits = match[1];
  const referenceYear = digits.slice(0, 4);
  const sequence = digits.slice(4);

  if (Number(referenceYear) < 2000 || Number(referenceYear) > 9999) {
    return null;
  }

  return {
    referenceYear,
    referenceSuffix: sequence.padStart(5, "0"),
    year: referenceYear,
    suffix: sequence.padStart(5, "0"),
  };
}

export function formatLorReference({ referenceYear, referenceSuffix }) {
  const year = String(referenceYear || "");
  const suffix = String(referenceSuffix || "");

  if (!/^\d{4}$/.test(year) || !/^\d{5}$/.test(suffix)) {
    throw new TypeError("Invalid LOR reference components.");
  }

  return `VLR-LOR-${year}-${suffix}`;
}

export function generateLorReference(internId) {
  const parts = extractLorReferenceParts(internId);

  if (!parts) {
    throw new TypeError(
      "Intern ID must use the supported VLRINT year-and-sequence format.",
    );
  }

  return formatLorReference(parts);
}

export function parseLorReference(value = "") {
  const normalized = String(value)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

  const match = normalized.match(LOR_REFERENCE_PATTERN);

  if (!match) return null;

  const referenceYear = match[1];
  const referenceSuffix = match[2];

  return {
    referenceYear,
    referenceSuffix,
    year: referenceYear,
    suffix: referenceSuffix,
    referenceNumber: formatLorReference({
      referenceYear,
      referenceSuffix,
    }),
  };
}

export function generateLorDownloadToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashLorDownloadToken(token) {
  if (typeof token !== "string" || token.length < 32) {
    throw new TypeError("A valid download token is required.");
  }

  return crypto
    .createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function compareLorTokenHashes(firstHash, secondHash) {
  if (
    typeof firstHash !== "string" ||
    typeof secondHash !== "string" ||
    !/^[a-f0-9]{64}$/i.test(firstHash) ||
    !/^[a-f0-9]{64}$/i.test(secondHash)
  ) {
    return false;
  }

  const first = Buffer.from(firstHash, "hex");
  const second = Buffer.from(secondHash, "hex");

  return (
    first.length === second.length &&
    crypto.timingSafeEqual(first, second)
  );
}
