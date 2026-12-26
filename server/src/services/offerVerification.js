// import { HttpError } from "../utils/httpError.js";

// export const normalizeId = (value = "") => {
//   let id = String(value)
//     .trim()
//     .toUpperCase()
//     .replace(/[\s_-]+/g, "");

//   if (!id.startsWith("VLRINT")) {
//     id = `VLRINT${id}`;
//   }

//   const suffix = id.slice("VLRINT".length);

//   if (/^\d{8}$/.test(suffix)) {
//     return `VLRINT${suffix.slice(0, 4)}${suffix.slice(4).padStart(5, "0")}`;
//   }

//   return id;
// };

// const getIntegrationConfig = (lookup = false) => {
//   const url = lookup
//     ? process.env.OFFER_GENERATOR_LOOKUP_URL ||
//       process.env.OFFER_GENERATOR_VERIFY_URL
//     : process.env.OFFER_GENERATOR_VERIFY_URL;
//   const key = process.env.OFFER_GENERATOR_API_KEY;

//   if (!url || !key) {
//     throw new HttpError(
//       503,
//       "Offer-letter verification is not configured yet. Please contact the administrator.",
//     );
//   }

//   return { url, key };
// };

// async function requestOfferGenerator({ payload, lookup = false }) {
//   const { url, key } = getIntegrationConfig(lookup);
//   let response;

//   try {
//     response = await fetch(url, {
//       method: "POST",
//       headers: {
//         "Content-Type": "application/json",
//         Authorization: `Bearer ${key}`,
//         "X-Integration-Key": key,
//       },
//       body: JSON.stringify(payload),
//       signal: AbortSignal.timeout(20000),
//     });
//   } catch (error) {
//     console.error("[OfferVerification] Could not reach Offer Letter Generator:", {
//       name: error?.name || "FetchError",
//       message: error?.message || "Network request failed",
//     });

//     throw new HttpError(
//       503,
//       "We could not connect to the offer-letter service right now. Your information has not been lost. Please try again in a few minutes. If the problem continues, contact the VELoop administrator.",
//       "OFFER_SERVICE_UNAVAILABLE",
//     );
//   }

//   if (!response.ok) {
//     const responseBody = await response.text().catch(() => "");
//     let upstreamMessage = "";

//     try {
//       const parsed = JSON.parse(responseBody);
//       upstreamMessage = String(parsed.message || parsed.error || "");
//     } catch {
//       upstreamMessage = responseBody.slice(0, 300);
//     }

//     // Keep diagnostics on the server; never log the shared integration secret.
//     console.error("[OfferVerification] Generator rejected lookup:", {
//       status: response.status,
//       statusText: response.statusText,
//       message: upstreamMessage.slice(0, 300),
//       lookup,
//     });

//     if (response.status === 404) {
//       throw new HttpError(
//         404,
//         "We could not find an offer letter for this Intern ID. Check the ID printed on your offer letter and try again.",
//         "OFFER_NOT_FOUND",
//       );
//     }

//     if (response.status === 409) {
//       throw new HttpError(
//         409,
//         "This offer-letter record is already linked to an account or is not eligible for registration. Please contact the administrator.",
//         "OFFER_NOT_ELIGIBLE",
//       );
//     }

//     if (response.status === 401 || response.status === 403) {
//       throw new HttpError(
//         503,
//         "The secure connection to the offer-letter service needs administrator attention. Please contact the VELoop administrator.",
//         "OFFER_SERVICE_AUTH",
//       );
//     }

//     if (response.status === 400 || response.status === 422) {
//       throw new HttpError(
//         422,
//         "The offer-letter service could not validate this ID. Check that you entered the complete Intern ID exactly as printed and that your offer letter has been sent. If the ID is correct, contact the administrator.",
//         "OFFER_LOOKUP_REJECTED",
//       );
//     }

//     throw new HttpError(
//       503,
//       "The offer-letter service is temporarily unavailable. Please try again in a few minutes. If the problem continues, contact the VELoop administrator.",
//       "OFFER_SERVICE_ERROR",
//     );
//   }

//   try {
//     return await response.json();
//   } catch {
//     throw new HttpError(
//       503,
//       "Offer verification service returned an invalid response. Please try again later.",
//     );
//   }
// }

// function normalizeOfferResult(result, fallbackInternId) {
//   const record = result?.intern || result?.offer || result;

//   if (result?.verified !== true) {
//     throw new HttpError(
//       400,
//       "The Intern ID could not be verified against an existing offer-letter record.",
//     );
//   }

//   if (
//     record.offerSent !== true ||
//     (record.offerStatus && record.offerStatus !== "sent")
//   ) {
//     throw new HttpError(
//       400,
//       "A successfully sent offer letter is required before registration.",
//     );
//   }

//   return {
//     internId: normalizeId(record.internId || fallbackInternId),
//     name: String(record.name || "").trim(),
//     email: String(record.email || "")
//       .trim()
//       .toLowerCase(),
//     startDate: record.startDate || null,
//     domain: record.domain || record.position || null,
//     issueDate: record.issueDate || null,
//     duration: record.duration ?? null,
//     mode: record.mode || null,
//     stipend: record.stipend ?? null,
//     offerSent: record.offerSent === true,
//     offerStatus: record.offerStatus || "sent",
//     offerSentAt: record.offerSentAt || null,
//   };
// }

// export async function lookupOfferRecord({ internId }) {
//   const normalizedInternId = normalizeId(internId);

//   if (!/^VLRINT\d{9}$/.test(normalizedInternId)) {
//     throw new HttpError(400, "Enter a valid 9-digit Intern ID after VLRINT.");
//   }

//   const result = await requestOfferGenerator({
//     lookup: true,
//     payload: { internId: normalizedInternId },
//   });

//   const offer = normalizeOfferResult(result, normalizedInternId);

//   if (!offer.name || !offer.email || !offer.startDate || !offer.domain) {
//     throw new HttpError(
//       422,
//       "The offer letter is missing the intern name, email, start date, or domain. Please contact the administrator.",
//     );
//   }

//   return offer;
// }

// export async function verifyOfferRecord({ internId, name, email }) {
//   const normalizedInternId = normalizeId(internId);

//   const result = await requestOfferGenerator({
//     payload: {
//       internId: normalizedInternId,
//       name: String(name || "").trim(),
//       email: String(email || "")
//         .trim()
//         .toLowerCase(),
//     },
//   });

//   const verified = normalizeOfferResult(result, normalizedInternId);

//   if (
//     verified.email !==
//     String(email || "")
//       .trim()
//       .toLowerCase()
//   ) {
//     throw new HttpError(
//       400,
//       "The Google email must match the email on the offer letter.",
//     );
//   }

//   return verified;
// }

import offerLetterModule from "../modules/offerLetter/offerLetter.router.cjs";
import { HttpError } from "../utils/httpError.js";

const normalizeId = (value = "") => {
  let id = String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");

  if (!id.startsWith("VLRINT")) {
    id = `VLRINT${id}`;
  }

  const suffix = id.slice("VLRINT".length);

  if (/^\d{8}$/.test(suffix)) {
    id = `VLRINT${suffix.slice(0, 4)}${suffix.slice(4).padStart(5, "0")}`;
  }

  return id;
};

export { normalizeId };

async function findSentOffer(internId) {
  const normalizedInternId = normalizeId(internId);

  if (!/^VLRINT\d{9}$/.test(normalizedInternId)) {
    throw new HttpError(
      400,
      "Enter a valid 9-digit Intern ID after VLRINT.",
      "INVALID_INTERN_ID",
    );
  }

  try {
    const offer =
      await offerLetterModule.getSentOfferByInternId(normalizedInternId);

    if (!offer) {
      throw new HttpError(
        404,
        "We could not find a successfully sent offer letter for this Intern ID. Check the ID printed on your offer letter and try again.",
        "OFFER_NOT_FOUND",
      );
    }

    return offer;
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }

    console.error(
      "[OfferVerification] Direct Offer Letter database lookup failed:",
      error?.message || error,
    );

    throw new HttpError(
      503,
      "Offer-letter verification is temporarily unavailable. Please try again later.",
      "OFFER_DATABASE_UNAVAILABLE",
    );
  }
}

export async function lookupOfferRecord({ internId }) {
  const offer = await findSentOffer(internId);

  if (!offer.name || !offer.email || !offer.startDate || !offer.domain) {
    throw new HttpError(
      422,
      "The offer letter is missing required intern details. Please contact the administrator.",
      "OFFER_RECORD_INCOMPLETE",
    );
  }

  return offer;
}

export async function verifyOfferRecord({ internId, name, email }) {
  const offer = await findSentOffer(internId);

  const submittedName = String(name || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleUpperCase("en-US");

  const storedName = String(offer.name || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleUpperCase("en-US");

  const submittedEmail = String(email || "")
    .trim()
    .toLowerCase();

  const storedEmail = String(offer.email || "")
    .trim()
    .toLowerCase();

  if (
    !submittedName ||
    !submittedEmail ||
    submittedName !== storedName ||
    submittedEmail !== storedEmail
  ) {
    throw new HttpError(
      422,
      "The Intern ID, name and Google email do not match the sent offer letter.",
      "OFFER_DETAILS_MISMATCH",
    );
  }

  return offer;
}
