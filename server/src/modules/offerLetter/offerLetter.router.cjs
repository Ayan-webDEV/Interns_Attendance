const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

const EMAIL_PROVIDER = String(process.env.OFFER_EMAIL_PROVIDER || "resend")
  .trim()
  .toLowerCase();

const MONGODB_URI = process.env.OFFER_MONGODB_URI;
const MONGODB_DB_NAME = process.env.OFFER_MONGODB_DB_NAME || "veloop_offers";

// const INTERN_ID_START_NUMBER = Math.max(
//   1,
//   Number(process.env.INTERN_ID_START_NUMBER || 1),
// );

const DASHBOARD_PASSWORD = process.env.OFFER_DASHBOARD_PASSWORD || "";

function createResendClient(apiKey) {
  if (!apiKey) return null;
  return {
    emails: {
      async send(message) {
        try {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
              ...(message.idempotencyKey
                ? { "Idempotency-Key": message.idempotencyKey }
                : {}),
            },
            body: JSON.stringify({
              from: message.from,
              to: message.to,
              subject: message.subject,
              html: message.html,
              text: message.text,
              ...(message.replyTo ? { reply_to: message.replyTo } : {}),
              ...(message.attachments
                ? { attachments: message.attachments }
                : {}),
            }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            return {
              data: null,
              error: new Error(
                payload?.message ||
                  `Resend request failed (${response.status}).`,
              ),
            };
          }
          return { data: payload, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    },
  };
}

const resend = createResendClient(process.env.OFFER_RESEND_API_KEY);
const resend2 = createResendClient(process.env.OFFER_RESEND_API_KEY_2);
const RESEND_FROM_EMAIL = process.env.OFFER_RESEND_FROM_EMAIL;
const RESEND_FROM_EMAIL_2 = process.env.OFFER_RESEND_FROM_EMAIL_2;
const RESEND_REPLY_TO = process.env.OFFER_RESEND_REPLY_TO || RESEND_FROM_EMAIL;

const BREVO_API_KEY = process.env.OFFER_BREVO_API_KEY;
const BREVO_SENDER_EMAIL = process.env.OFFER_BREVO_SENDER_EMAIL;
const BREVO_SENDER_NAME =
  process.env.OFFER_BREVO_SENDER_NAME || "Team VELoop Rewards";
const BREVO_REPLY_TO = process.env.OFFER_BREVO_REPLY_TO || BREVO_SENDER_EMAIL;
const OFFER_SUPPORT_EMAIL =
  process.env.OFFER_SUPPORT_EMAIL || "velooprewardsofficial@gmail.com";

const IST = "Asia/Kolkata";
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;

let offerConnection;
let database;
let internsCollection;
let countersCollection;
let emailEventsCollection;
let emailQuotaCollection;
let settingsCollection;
let reminderQueueCollection;
let whatsappGroupsCollection;
let offerIdReservationsCollection;
let releasedInternIdsCollection;
let offerSentHook = null;

// In-memory admin sessions. Sessions expire after 12 hours.
// Restarting the server invalidates all active sessions.
const adminSessions = new Map();

// ------------------------------------------------------------
// GENERAL HELPERS
// ------------------------------------------------------------

function sendJson(res, status, payload) {
  return res.status(status).json(payload);
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getISTParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    dateString: `${values.year}-${values.month}-${values.day}`,
  };
}

// India does not observe daylight-saving time.
// These bounds represent midnight in India, converted to UTC.
function getISTDayBounds(date = new Date()) {
  const { dateString } = getISTParts(date);

  const start = new Date(`${dateString}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end, dateString };
}

function getISTMonthBounds(date = new Date()) {
  const { year, month } = getISTParts(date);

  const startString = `${year}-${String(month).padStart(2, "0")}-01`;
  const start = new Date(`${startString}T00:00:00+05:30`);

  const nextMonth = new Date(Date.UTC(year, month, 1));
  const nextMonthString = `${nextMonth.getUTCFullYear()}-${String(
    nextMonth.getUTCMonth() + 1,
  ).padStart(2, "0")}-01`;

  const end = new Date(`${nextMonthString}T00:00:00+05:30`);

  return { start, end, year, month };
}

function getBearerToken(req) {
  const offerToken = String(req.headers["x-offer-admin-token"] || "").trim();
  if (offerToken) return offerToken;

  // Backward compatibility for direct clients during cutover.
  const authorization = req.headers.authorization || "";
  return authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
}

function requireAdmin(req, res, next) {
  const token = getBearerToken(req);
  const expiresAt = adminSessions.get(token);

  if (!token || !expiresAt || expiresAt <= Date.now()) {
    if (token) adminSessions.delete(token);

    return sendJson(res, 401, {
      message: "Admin authentication required. Please log in again.",
    });
  }

  next();
}

function requireDatabase(res) {
  if (!database) {
    sendJson(res, 503, {
      message: "MongoDB is not connected.",
    });

    return false;
  }

  return true;
}

// ------------------------------------------------------------
// MONGODB
// ------------------------------------------------------------

async function connectOfferMongoDB() {
  if (!MONGODB_URI) {
    throw new Error(
      "OFFER_MONGODB_URI is missing. It must point to the existing Offer Letter MongoDB cluster.",
    );
  }

  offerConnection = mongoose.createConnection(MONGODB_URI, {
    dbName: MONGODB_DB_NAME,
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000,
    maxPoolSize: 10,
    retryWrites: true,
  });
  await offerConnection.asPromise();

  database = offerConnection.db;

  internsCollection = database.collection("interns");
  countersCollection = database.collection("counters");
  emailEventsCollection = database.collection("emailSendEvents");
  emailQuotaCollection = database.collection("emailQuotaDaily");
  settingsCollection = database.collection("appSettings");
  reminderQueueCollection = database.collection("whatsappReminderQueue");
  whatsappGroupsCollection = database.collection("whatsappGroups");
  offerIdReservationsCollection = database.collection("offerIdReservations");
  releasedInternIdsCollection = database.collection("releasedInternIds");

  await database.command({ ping: 1 });

  await internsCollection.createIndex({ internId: 1 }, { unique: true });

  await internsCollection.createIndex({ email: 1 });
  await internsCollection.createIndex({ name: 1 });
  await internsCollection.createIndex({ offerCreatedAt: -1 });
  await internsCollection.createIndex({ offerSentAt: -1 });
  await offerIdReservationsCollection.createIndex(
    { internId: 1 },
    { unique: true },
  );
  await offerIdReservationsCollection.createIndex({ expiresAt: 1 });
  await releasedInternIdsCollection.createIndex(
    { internId: 1 },
    { unique: true },
  );

  await reminderQueueCollection.createIndex({ status: 1, dueAt: 1 });
  // Each WhatsApp group link is stored only once.
  await whatsappGroupsCollection.createIndex(
    { whatsappLink: 1 },
    { unique: true },
  );

  // Group sequence numbers must be unique.
  await whatsappGroupsCollection.createIndex(
    { sequenceNumber: 1 },
    { unique: true },
  );

  // MongoDB automatically deletes expired WhatsApp group documents.
  // TTL deletion is asynchronous and may take a little longer than 48 hours.
  await whatsappGroupsCollection.createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
  );
  await reminderQueueCollection.createIndex({ internId: 1 }, { unique: true });
  await emailEventsCollection.createIndex({ sentAt: -1 });
  await emailEventsCollection.createIndex({
    status: 1,
    sentAt: -1,
  });
  await emailEventsCollection.createIndex({
    internId: 1,
    sentAt: -1,
  });

  // await countersCollection.updateOne(
  //   // { _id: "internId", year: new Date().getFullYear() },
  //   {
  //     $setOnInsert: {
  //       lastNumber: INTERN_ID_START_NUMBER - 1,
  //     },
  //   },
  //   { upsert: true },
  // );

  // // Recover the sequence from seeded/imported records so IDs never restart
  // // from 00001 when the counter document is missing or behind existing interns.
  // const currentYear = new Date().getFullYear();
  // const existingIds = await internsCollection
  //   .find({ internId: new RegExp(`^VLRINT${currentYear}\\d{5}$`) })
  //   .project({ internId: 1 })
  //   .toArray();
  // const highestExistingSequence = existingIds.reduce((highest, record) => {
  //   const match = String(record.internId || "").match(/^VLRINT\d{4}(\d{5})$/);
  //   return match ? Math.max(highest, Number(match[1])) : highest;
  // }, 0);
  // // if (highestExistingSequence > 0) {
  // //   await countersCollection.updateOne(
  // //     { _id: "internId", year: currentYear },
  // //     { $max: { lastNumber: highestExistingSequence } },
  // //   );
  // // }

  console.log(
    `[OfferLetterDB] Connected to existing database: ${MONGODB_DB_NAME}`,
  );
  await cleanupExpiredOfferReservations();
}

// ------------------------------------------------------------
// TEMPORARY WHATSAPP GROUP REGISTRY
// ------------------------------------------------------------

const WHATSAPP_GROUP_TTL_MS = 48 * 60 * 60 * 1000;

function normalizeWhatsAppLink(value) {
  const link = String(value || "").trim();

  try {
    const url = new URL(link);

    // Accept only secure WhatsApp group invitation URLs.
    if (
      url.protocol !== "https:" ||
      url.hostname.toLowerCase() !== "chat.whatsapp.com" ||
      url.username ||
      url.password ||
      !/^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)
    ) {
      throw new Error("Invalid WhatsApp group link.");
    }

    // Keep the complete invitation URL, including query parameters.
    return link;
  } catch {
    throw Object.assign(
      new Error("Please provide a valid WhatsApp group invitation link."),
      { statusCode: 400 },
    );
  }
}

async function getOrCreateWhatsAppGroup(rawLink) {
  const whatsappLink = normalizeWhatsAppLink(rawLink);
  const now = new Date();

  // Reuse an existing non-expired group.
  const existing = await whatsappGroupsCollection.findOne({
    whatsappLink,
    expiresAt: { $gt: now },
  });

  if (existing) {
    return existing;
  }

  // Allocate a new permanent sequence number.
  const counterResult = await countersCollection.findOneAndUpdate(
    { _id: "whatsappGroupSequence" },
    {
      $inc: { lastNumber: 1 },
      $setOnInsert: { createdAt: now },
    },
    {
      upsert: true,
      returnDocument: "after",
    },
  );

  const counter = counterResult?.value ?? counterResult;

  if (!counter || !Number.isInteger(counter.lastNumber)) {
    throw new Error("Could not allocate WhatsApp group sequence number.");
  }

  const group = {
    sequenceNumber: counter.lastNumber,
    whatsappLink,
    createdAt: now,
    expiresAt: new Date(now.getTime() + WHATSAPP_GROUP_TTL_MS),
  };

  try {
    await whatsappGroupsCollection.insertOne(group);
    return group;
  } catch (error) {
    // If two admins submit the same link simultaneously,
    // the unique index prevents duplicate storage.
    if (error.code === 11000) {
      const duplicate = await whatsappGroupsCollection.findOne({
        whatsappLink,
        expiresAt: { $gt: new Date() },
      });

      if (duplicate) return duplicate;
    }

    throw error;
  }
}

async function getWhatsAppGroupBySequence(sequenceNumber) {
  if (!Number.isInteger(Number(sequenceNumber))) return null;

  return whatsappGroupsCollection.findOne({
    sequenceNumber: Number(sequenceNumber),
    expiresAt: { $gt: new Date() },
  });
}

// ------------------------------------------------------------
// INTERN ID GENERATOR
// ------------------------------------------------------------

function isDuplicateKeyError(error) {
  return error?.code === 11000 || error?.code === 11001;
}

function getInternIdLookupValues(internId) {
  const normalized = normalizeOfferInternId(internId);
  const values = new Set([normalized]);
  const match = normalized.match(/^VLRINT(\d{4})(\d{5})$/);

  // Older records may contain the former four-digit sequence format.
  // Treat that legacy value and its canonical five-digit form as the same ID.
  if (match && match[2].startsWith("0")) {
    values.add(`VLRINT${match[1]}${match[2].slice(1)}`);
  }

  return [...values];
}

async function findRegisteredUserByInternId(internId) {
  // Offer letters live on a separate MongoDB connection. Registration lives
  // on Mongoose's default connection, so the offer allocator must consult the
  // main application's users collection before releasing or assigning an ID.
  const mainConnection = mongoose.connection;
  if (mainConnection.readyState !== 1 || !mainConnection.db) {
    // Fail closed: never issue an ID when registered-account occupancy cannot
    // be checked reliably.
    throw new Error(
      "The main attendance database is unavailable; Intern ID allocation is paused to prevent duplicate registered accounts.",
    );
  }

  const userCollectionName =
    mongoose.models.User?.collection?.collectionName || "users";

  return mainConnection.db.collection(userCollectionName).findOne(
    { internId: { $in: getInternIdLookupValues(internId) } },
    { projection: { _id: 1, internId: 1 } },
  );
}

async function isInternIdOccupied(internId) {
  const lookupValues = getInternIdLookupValues(internId);
  const [existingIntern, existingReservation, registeredUser] =
    await Promise.all([
      internsCollection.findOne(
        { internId: { $in: lookupValues } },
        { projection: { _id: 1, internId: 1 } },
      ),
      offerIdReservationsCollection.findOne(
        { internId: { $in: lookupValues } },
        { projection: { _id: 1, status: 1, internId: 1 } },
      ),
      findRegisteredUserByInternId(internId),
    ]);

  if (registeredUser) {
    console.warn(
      `[OfferLetter] Keeping ${internId} unavailable because it belongs to a registered account (${registeredUser.internId}).`,
    );
  }

  return Boolean(existingIntern || existingReservation || registeredUser);
}

/**
 * Advances the monotonic sequence until it finds an ID that is neither sent
 * nor temporarily reserved. The unique reservation index remains the final
 * concurrency guard when the caller inserts the reservation.
 */
async function generateNextInternId() {
  const configId = "activeInternIdSequence";

  for (let attempt = 0; attempt < 250; attempt += 1) {
    const result = await countersCollection.findOneAndUpdate(
      {
        _id: configId,
        lastNumber: { $gte: 0, $lt: 99999 },
      },
      {
        $inc: { lastNumber: 1 },
        $set: { updatedAt: new Date() },
      },
      { returnDocument: "after" },
    );

    const counter = result?.value ?? result;

    if (
      !counter ||
      !Number.isInteger(Number(counter.year)) ||
      !Number.isInteger(Number(counter.lastNumber)) ||
      Number(counter.year) < 1000 ||
      Number(counter.year) > 9999 ||
      Number(counter.lastNumber) < 1 ||
      Number(counter.lastNumber) > 99999
    ) {
      throw new Error(
        "Intern ID sequence is not configured or has reached its limit. Please configure the starting Intern ID in Admin Settings.",
      );
    }

    const internId = `VLRINT${Number(counter.year)}${String(
      Number(counter.lastNumber),
    ).padStart(5, "0")}`;

    if (!(await isInternIdOccupied(internId))) {
      return internId;
    }

    console.warn(
      `[OfferLetter] Skipping occupied Intern ID ${internId}; checking the next sequence value.`,
    );
  }

  throw new Error(
    "Could not find an unused Intern ID after checking 250 sequence values. Review the Intern ID sequence in Email & Settings.",
  );
}

function normalizeOfferInternId(value = "") {
  const id = String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  const match = id.match(/^VLRINT(\d{4})(\d{4,5})$/);
  return match ? `VLRINT${match[1]}${match[2].padStart(5, "0")}` : id;
}

/**
 * Add an ID to the reusable pool only after confirming that no sent intern or
 * active reservation currently owns it. This prevents a duplicate-key error
 * from accidentally releasing somebody else's active draft.
 */
async function releaseInternId(internId) {
  const normalized = normalizeOfferInternId(internId);
  const match = normalized.match(/^VLRINT(\d{4})(\d{5})$/);
  if (!match) return false;

  if (await isInternIdOccupied(normalized)) {
    return false;
  }

  await releasedInternIdsCollection.updateOne(
    { internId: normalized },
    {
      $setOnInsert: {
        internId: normalized,
        year: Number(match[1]),
        sequence: Number(match[2]),
        releasedAt: new Date(),
      },
    },
    { upsert: true },
  );

  return true;
}

/**
 * Allocate AND reserve in one operation boundary. Released IDs are tried
 * first. The unique index on offerIdReservations.internId protects against
 * concurrent requests and stale sequence counters.
 */
async function allocateInternId({ tokenHash, now, expiresAt }) {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    const releasedResult = await releasedInternIdsCollection.findOneAndDelete(
      {},
      { sort: { year: 1, sequence: 1 } },
    );
    const released = releasedResult?.value ?? releasedResult;

    let internId = released?.internId
      ? normalizeOfferInternId(released.internId)
      : null;

    if (internId) {
      // A released-pool entry can be stale after a manual settings change or
      // an older interrupted request. Never reclaim a currently occupied ID.
      if (await isInternIdOccupied(internId)) {
        continue;
      }
    } else {
      internId = await generateNextInternId();
    }

    try {
      await offerIdReservationsCollection.insertOne({
        internId,
        tokenHash,
        createdAt: now,
        expiresAt,
        status: "reserved",
      });

      return internId;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // The ID is already reserved by another request. Do NOT add it back
        // to releasedInternIds; that could let a second request steal it.
        console.warn(
          `[OfferLetter] Reservation collision for ${internId}; retrying with another ID.`,
        );
        continue;
      }

      // If a released ID could not be claimed due to a transient database
      // error, put it back only if it remains genuinely unused.
      if (released?.internId) {
        await releaseInternId(internId).catch(() => {});
      }
      throw error;
    }
  }

  throw new Error(
    "Could not reserve a unique Intern ID. Please refresh the sequence and try again.",
  );
}

async function cleanupExpiredOfferReservations(now = new Date()) {
  if (!offerIdReservationsCollection || !releasedInternIdsCollection) return 0;

  const expired = await offerIdReservationsCollection
    .find({ expiresAt: { $lte: now }, status: { $ne: "sending" } })
    .project({ _id: 1, internId: 1 })
    .limit(500)
    .toArray();

  let released = 0;

  for (const reservation of expired) {
    const removed = await offerIdReservationsCollection.deleteOne({
      _id: reservation._id,
      expiresAt: { $lte: now },
      status: { $ne: "sending" },
    });

    if (removed.deletedCount) {
      const added = await releaseInternId(reservation.internId);
      if (added) released += 1;
    }
  }

  return released;
}

async function getNextAvailableInternIdPreview() {
  await cleanupExpiredOfferReservations();

  const reusableEntries = await releasedInternIdsCollection
    .find({})
    .sort({ year: 1, sequence: 1 })
    .limit(250)
    .toArray();

  for (const entry of reusableEntries) {
    const internId = normalizeOfferInternId(entry.internId);
    if (await isInternIdOccupied(internId)) {
      await releasedInternIdsCollection.deleteOne({ internId });
      continue;
    }

    return {
      configured: true,
      exhausted: false,
      nextInternId: internId,
      reusable: true,
      year: Number(entry.year),
      nextNumber: Number(entry.sequence),
    };
  }

  const config = await countersCollection.findOne({
    _id: "activeInternIdSequence",
  });

  if (!config) {
    return {
      configured: false,
      exhausted: false,
      nextInternId: "",
      reusable: false,
      message: "Please configure your starting Intern ID.",
    };
  }

  const year = Number(config.year);
  let nextNumber = Number(config.lastNumber) + 1;

  if (
    !Number.isInteger(year) ||
    year < 1000 ||
    year > 9999 ||
    !Number.isInteger(nextNumber) ||
    nextNumber < 1
  ) {
    throw new Error(
      "The saved Intern ID sequence is invalid. Please update it.",
    );
  }

  for (
    ;
    nextNumber <= 99999 && nextNumber < Number(config.lastNumber) + 251;
    nextNumber += 1
  ) {
    const candidate = `VLRINT${year}${String(nextNumber).padStart(5, "0")}`;
    if (!(await isInternIdOccupied(candidate))) {
      return {
        configured: true,
        exhausted: false,
        nextInternId: candidate,
        reusable: false,
        year,
        nextNumber,
      };
    }
  }

  if (nextNumber > 99999) {
    return {
      configured: true,
      exhausted: true,
      nextInternId: "",
      reusable: false,
      year,
      nextNumber: null,
      message: "The Intern ID sequence has reached its maximum.",
    };
  }

  throw new Error(
    "Could not find an available Intern ID preview. Review the sequence and active reservations.",
  );
}

async function createIntern(req, res) {
  const body = req.body || {};
  if (EMAIL_PROVIDER === "resend") {
    const usage = await getResendUsage();
    if (usage.exhausted)
      return sendJson(res, 429, {
        message:
          "Today's 200 Resend attempts are used. New offer sending is paused until 05:30 AM IST.",
        usage,
      });
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const position = String(body.position || "").trim();
  const startDate = String(body.startDate || "").trim();
  const duration = String(body.duration || "").trim();
  const mode = String(body.mode || "").trim();
  const issueDate = String(body.issueDate || "").trim();

  if (
    !name ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !position ||
    !startDate ||
    !duration ||
    !mode
  ) {
    return sendJson(res, 400, {
      message:
        "Complete the intern name, valid email, domain, start date, duration and mode.",
    });
  }

  try {
    await cleanupExpiredOfferReservations();
    const existingEmail = await internsCollection.findOne(
      { email, offerSent: true },
      { collation: { locale: "en", strength: 2 }, projection: { internId: 1 } },
    );
    if (existingEmail) {
      return sendJson(res, 409, {
        ok: false,
        code: "EMAIL_ALREADY_REGISTERED",
        message: `This email already has a sent offer under Intern ID ${existingEmail.internId}.`,
      });
    }

    const draftToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto
      .createHash("sha256")
      .update(draftToken)
      .digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const internId = await allocateInternId({ tokenHash, now, expiresAt });

    // No name, email, domain or other applicant details are persisted for an unsent draft.
    return sendJson(res, 201, {
      ok: true,
      message:
        "Intern ID reserved temporarily. Applicant details remain only in the browser until the offer is sent.",
      intern: { internId, draftToken, expiresAt },
    });
  } catch (error) {
    console.error("OFFER DRAFT RESERVATION ERROR:", error);
    return sendJson(res, 500, {
      message: error?.message || "Could not reserve an Intern ID.",
    });
  }
}

async function discardOfferDraft(req, res) {
  const internId = normalizeOfferInternId(req.body?.internId);
  const draftToken = String(req.body?.draftToken || "").trim();
  if (!internId || !draftToken)
    return sendJson(res, 400, {
      message: "Intern ID and draft token are required.",
    });

  const tokenHash = crypto
    .createHash("sha256")
    .update(draftToken)
    .digest("hex");
  const now = new Date();
  const reservation = await offerIdReservationsCollection.findOne({
    internId,
    tokenHash,
    status: { $ne: "sending" },
    expiresAt: { $gt: now },
  });
  if (!reservation) {
    const expiredReservation = await offerIdReservationsCollection.findOne({
      internId,
      tokenHash,
      status: { $ne: "sending" },
      expiresAt: { $lte: now },
    });
    if (expiredReservation) {
      const expiredDelete = await offerIdReservationsCollection.deleteOne({
        _id: expiredReservation._id,
        status: { $ne: "sending" },
      });
      if (expiredDelete.deletedCount) {
        await releaseInternId(internId);
        return sendJson(res, 200, {
          ok: true,
          released: true,
          expired: true,
          message:
            "The expired unsent draft was cleared and its Intern ID was released.",
        });
      }
    }
    return sendJson(res, 409, {
      message:
        "This draft reservation has expired or is no longer active. Refresh the Intern ID before continuing.",
    });
  }

  const removed = await offerIdReservationsCollection.deleteOne({
    _id: reservation._id,
    status: { $ne: "sending" },
    expiresAt: { $gt: new Date() },
  });
  if (!removed.deletedCount)
    return sendJson(res, 409, {
      message: "The draft was already completed or discarded.",
    });
  await releaseInternId(internId);
  return sendJson(res, 200, {
    ok: true,
    released: true,
    message: "Unsent draft discarded and Intern ID released.",
  });
}

// ------------------------------------------------------------
// EMAIL TEMPLATE
// ------------------------------------------------------------

function buildEmailHtml({ name, whatsappLink }) {
  const safeName = escapeHtml(name);
  const safeWhatsApp = escapeHtml(whatsappLink);

  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    Your VELoop Rewards internship offer letter is attached for your review.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
    style="background:#f3f7f3;padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
          style="max-width:680px;background:#fff;border:1px solid #e6eaf0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:#174b38;padding:28px 34px;">
              <div style="font-size:22px;font-weight:700;color:#fff;letter-spacing:.4px;">
                VELOOP <span style="color:#dff7a7;">REWARDS</span>
              </div>
              <div style="margin-top:6px;color:#cbd5e1;font-size:13px;">
                Internship Program · Official Communication
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:38px 34px 20px;">
              <div style="font-size:15px;color:#536174;margin-bottom:12px;">
                Dear ${safeName},
              </div>
              <h1 style="margin:0 0 18px;font-size:25px;color:#172033;">
                Congratulations! 🎊
              </h1>
              <p style="font-size:15px;line-height:1.75;color:#435067;">
                We are pleased to inform you that you have been shortlisted
                and selected for the <strong>VELoop Rewards Internship Program</strong>.
              </p>
              <div style="margin:24px 0;padding:20px;border:1px solid #e8edf3;border-radius:10px;background:#f8fafc;">
                <strong>Your Internship Offer Letter</strong>
                <p style="font-size:14px;line-height:1.65;color:#5b677a;">
                  Your official offer letter is attached. Please review it carefully
                  and keep it for your records.
                </p>
              </div>
              <p style="font-size:15px;line-height:1.75;color:#435067;">
                To confirm your acceptance, kindly reply to this email with
                <strong>"I Accept"</strong>.
              </p>
              <p style="font-size:15px;line-height:1.75;color:#435067;">
                After accepting the offer, join our official WhatsApp community
                for important updates and onboarding information.
              </p>
              <p style="margin:24px 0;">
                <a href="${safeWhatsApp}" target="_blank"
                  style="display:inline-block;padding:13px 22px;border-radius:8px;background:#22664b;color:#fff;text-decoration:none;font-weight:700;">
                  Join Official WhatsApp Community
                </a>
              </p>
              <div style="margin:26px 0 8px;padding:17px 18px;border:1px solid #dce9df;border-radius:10px;background:#f7faf7;">
                <h2 style="margin:0 0 7px;color:#244b35;font-size:15px;">Need assistance?</h2>
                <p style="margin:0 0 12px;color:#68756c;font-size:13px;line-height:1.7;">If you have a question about your offer letter or onboarding steps, contact the VELoop Rewards team.</p>
                <a href="mailto:${escapeHtml(OFFER_SUPPORT_EMAIL)}?subject=${encodeURIComponent("Need assistance - VELoop offer letter")}" style="display:inline-block;padding:11px 17px;border-radius:8px;background:#176847;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;">Contact VELoop Support</a>
                <p style="margin:9px 0 0;color:#849087;font-size:11px;">${escapeHtml(OFFER_SUPPORT_EMAIL)}</p>
              </div>
              <p style="font-size:14px;line-height:1.7;color:#435067;">
                Best Regards,<br><strong>Team VELoop Rewards</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 34px;background:#f8fafc;border-top:1px solid #e8edf3;">
              <div style="font-size:11px;line-height:1.6;color:#7a8698;">
                Official internship communication from VELoop Rewards.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ------------------------------------------------------------
// EMAIL EVENTS AND STATUS
// ------------------------------------------------------------

async function recordEmailEvent({
  internId,
  recipientEmail,
  recipientName,
  badge = "",
  provider,
  channel = null,
  status,
  messageId = null,
  errorMessage = null,
}) {
  const event = {
    internId,
    recipientEmail: String(recipientEmail || "").toLowerCase(),
    recipientName: recipientName || "",
    badge: String(badge || "").trim(),
    provider,
    ...(channel ? { channel } : {}),
    status,
    messageId,
    errorMessage,
    sentAt: new Date(),
  };

  if (arguments[0]?.eventId) {
    await emailEventsCollection.updateOne(
      { _id: arguments[0].eventId },
      { $set: event },
    );
    return;
  }
  await emailEventsCollection.insertOne(event);
}

async function markEmailSent(internId, provider, messageId, body = {}) {
  const now = new Date();
  const normalizedEmail = String(body.recipientEmail || "")
    .trim()
    .toLowerCase();
  const details = {
    internId,
    name: String(body.recipientName || "")
      .trim()
      .toUpperCase(),
    email: normalizedEmail,
    domain: String(body.position || body.domain || "").trim(),
    badge: String(body.badge || "").trim(),
    startDate: String(body.startDate || "").trim(),
    duration: String(body.duration || "").trim(),
    mode: String(body.mode || "").trim(),
    stipend: String(body.stipend || "").trim(),
    issueDate: String(body.issueDate || "").trim(),
    offerCreatedAt: body.offerCreatedAt || now,
    offerSent: true,
    offerSentAt: now,
    offerStatus: "sent",
    reminderEligible: true,
    groupSequenceNumber: Number(body.groupSequenceNumber) || null,
    whatsappLink: String(body.whatsappLink || "").trim(),
    emailProvider: provider,
    lastEmailError: null,
    ...(String(provider || "").startsWith("resend")
      ? { resendMessageId: messageId || null }
      : {}),
    ...(provider === "brevo" ? { brevoMessageId: messageId || null } : {}),
    updatedAt: now,
  };

  if (body.isResend) {
    // A resend records the new provider transaction but must not rewrite the
    // original offerSentAt / offerCreatedAt timestamps or the original offer
    // details. In particular, analytics continue to use the first send date.
    const resendFields = {
      emailProvider: provider,
      lastEmailError: null,
      lastResentAt: now,
      updatedAt: now,
      ...(String(provider || "").startsWith("resend")
        ? { resendMessageId: messageId || null }
        : {}),
      ...(provider === "brevo" ? { brevoMessageId: messageId || null } : {}),
    };
    const updated = await internsCollection.updateOne(
      { internId, offerSent: true, offerStatus: "sent" },
      { $set: resendFields, $inc: { emailSendCount: 1 } },
    );
    if (!updated.matchedCount) {
      throw new Error(
        "The sent offer record disappeared before the resend could be recorded.",
      );
    }
    return {
      queued: false,
      reason: "resend_does_not_repeat_onboarding_sequence",
    };
  }

  // Persist applicant details only after the email provider has accepted the
  // initial offer send. Before this point the database stores only an ID and
  // a hashed, expiring draft token in offerIdReservations.
  await internsCollection.updateOne(
    { internId },
    {
      $set: details,
      $inc: { emailSendCount: 1 },
      $setOnInsert: { firstSentAt: now },
    },
    { upsert: true },
  );

  if (body.draftToken) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(String(body.draftToken))
      .digest("hex");
    await offerIdReservationsCollection
      .deleteOne({ internId, tokenHash })
      .catch((cleanupError) => {
        console.error(
          "[OfferLetter] Sent intern was saved but draft reservation cleanup failed:",
          cleanupError.message,
        );
      });
  }

  // Reuse the existing Attendance Session Mail queue and its Cloudflare
  // worker. A queue failure must not reverse an email already accepted by
  // the provider, but it is recorded so an admin can retry the follow-ups.
  if (typeof offerSentHook === "function") {
    try {
      const queueResult = await offerSentHook({
        intern: { ...details, internId },
        whatsappLink: String(body.whatsappLink || ""),
      });
      await internsCollection.updateOne(
        { internId },
        {
          $set: {
            onboardingReminderQueue: queueResult,
            onboardingReminderQueuedAt: now,
          },
          $unset: { onboardingReminderQueueError: "" },
        },
      );
      return queueResult;
    } catch (error) {
      const message = String(
        error?.message || error || "Queue unavailable",
      ).slice(0, 500);
      console.error(
        "[OfferLetter] Could not enqueue onboarding reminders:",
        message,
      );
      await internsCollection
        .updateOne(
          { internId },
          {
            $set: {
              onboardingReminderQueueError: message,
              onboardingReminderQueueFailedAt: new Date(),
            },
          },
        )
        .catch(() => {});
      return {
        queued: false,
        error:
          "The offer was sent, but onboarding reminders could not be queued. Retry from the admin dashboard.",
      };
    }
  }

  return {
    queued: false,
    error: "Session Mail queue integration is not initialized.",
  };
}

async function markEmailFailed(internId, errorMessage, body = {}) {
  // A failed initial send is not a stored intern record. The ID-only draft
  // reservation remains available for retry or explicit discard.
  await emailEventsCollection
    .updateMany(
      { internId, status: "pending" },
      {
        $set: {
          status: "failed",
          errorMessage: String(errorMessage || "Email sending failed"),
          sentAt: new Date(),
        },
      },
    )
    .catch(() => {});
  if (body.draftToken) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(String(body.draftToken))
      .digest("hex");
    await offerIdReservationsCollection
      .updateOne(
        { internId, tokenHash, status: "sending" },
        {
          $set: {
            status: "reserved",
            lastSendError: String(errorMessage || ""),
          },
          $unset: { sendingAt: "" },
        },
      )
      .catch(() => {});
  }
}

// ------------------------------------------------------------
// DAILY RESEND CHANNEL ROTATION (IST): 100 sends per channel / 200 total
// Each attempt reserves a daily quota slot before provider I/O.
// Applicant details and email history are persisted only after provider acceptance.
// ------------------------------------------------------------

// Resend quota day starts at 05:30 AM IST.
// The quota date changes exactly at 05:30 AM IST.
function currentISTDateKey() {
  const now = new Date();

  // Shift the current time backwards by 5 hours and 30 minutes.
  const quotaDate = new Date(now.getTime() - 5.5 * 60 * 60 * 1000);

  return getISTParts(quotaDate).dateString;
}

async function reserveResendChannel({
  internId,
  recipientEmail,
  recipientName,
}) {
  const dateKey = currentISTDateKey();
  const quotaId = `resend:${dateKey}`;
  await emailQuotaCollection.updateOne(
    { _id: quotaId },
    {
      $setOnInsert: {
        date: dateKey,
        channel1: 0,
        channel2: 0,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );

  let quota = await emailQuotaCollection.findOneAndUpdate(
    { _id: quotaId, channel1: { $lt: 100 } },
    { $inc: { channel1: 1 }, $set: { updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  quota = quota?.value ?? quota;
  let channel = 1;

  if (!quota) {
    quota = await emailQuotaCollection.findOneAndUpdate(
      { _id: quotaId, channel2: { $lt: 100 } },
      { $inc: { channel2: 1 }, $set: { updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    quota = quota?.value ?? quota;
    channel = 2;
  }

  if (!quota) {
    return { exhausted: true, date: dateKey, channel1: 100, channel2: 100 };
  }

  // Quota is reserved before provider I/O, but no applicant identity or
  // email-history record is stored until the provider accepts the initial offer.
  return {
    channel,
    eventId: null,
    date: dateKey,
    channel1: Number(quota.channel1 || 0),
    channel2: Number(quota.channel2 || 0),
  };
}

async function getResendUsage() {
  const date = currentISTDateKey();
  const quota = await emailQuotaCollection.findOne({ _id: `resend:${date}` });
  return {
    date,
    channel1: Number(quota?.channel1 || 0),
    channel2: Number(quota?.channel2 || 0),
    total: Number(quota?.channel1 || 0) + Number(quota?.channel2 || 0),
    limitPerChannel: 100,
    dailyLimit: 200,
    activeChannel:
      Number(quota?.channel1 || 0) < 100
        ? 1
        : Number(quota?.channel2 || 0) < 100
          ? 2
          : null,
    exhausted:
      Number(quota?.channel1 || 0) >= 100 &&
      Number(quota?.channel2 || 0) >= 100,
  };
}

// ------------------------------------------------------------
// EMAIL REQUEST VALIDATION
// ------------------------------------------------------------

function parseOfferRequest(req) {
  const body = req.body || {};

  const recipientEmail = String(body.recipientEmail || "").trim();
  const recipientName = String(body.recipientName || "").trim();
  const subject = String(body.subject || "").trim();
  const whatsappLink = String(body.whatsappLink || "").trim();
  const internId = String(body.internId || "").trim();
  const pdfBase64 = String(body.pdfBase64 || "").trim();

  const fileName = String(
    body.fileName || "VELoop-Rewards-Offer-Letter.pdf",
  ).trim();
  const draftToken = String(body.draftToken || "").trim();
  const position = String(body.position || body.domain || "").trim();
  const badge = String(body.badge || "").trim();
  const startDate = String(body.startDate || "").trim();
  const duration = String(body.duration || "").trim();
  const mode = String(body.mode || "").trim();
  const stipend = String(body.stipend || "").trim();
  const issueDate = String(body.issueDate || "").trim();

  if (!/^\S+@\S+\.\S+$/.test(recipientEmail)) {
    throw Object.assign(
      new Error("Please provide a valid recipient email address."),
      { statusCode: 400 },
    );
  }

  if (!recipientName || !subject || !internId || !pdfBase64) {
    throw Object.assign(
      new Error("Name, subject, Intern ID and PDF attachment are required."),
      { statusCode: 400 },
    );
  }

  if (!/^https:\/\/chat\.whatsapp\.com\//i.test(whatsappLink)) {
    throw Object.assign(
      new Error("Please provide a valid WhatsApp community link."),
      { statusCode: 400 },
    );
  }

  if (Buffer.byteLength(pdfBase64, "utf8") > 8 * 1024 * 1024) {
    throw Object.assign(new Error("Offer letter attachment is too large."), {
      statusCode: 400,
    });
  }

  return {
    recipientEmail,
    recipientName,
    subject,
    whatsappLink,
    internId,
    pdfBase64,
    fileName,
    draftToken,
    position,
    badge,
    startDate,
    duration,
    mode,
    stipend,
    issueDate,
  };
}

function buildPlainTextEmail({ recipientName, whatsappLink }) {
  return `Dear ${recipientName},

Congratulations!

We are pleased to inform you that you have been shortlisted and selected for the VELoop Rewards Internship Program.

Your Offer Letter is attached to this email. Please review it carefully and keep it for your records.

To confirm your acceptance, kindly reply to this email with "I Accept".

After accepting the offer, please join our official WhatsApp community:
${whatsappLink}

Need assistance? Contact VELoop Rewards: ${OFFER_SUPPORT_EMAIL}

Best Regards,
Team VELoop Rewards`;
}

// async function scheduleWhatsAppReminder({
//   internId,
//   recipientEmail,
//   recipientName,
//   whatsappLink,
// }) {
//   try {
//     const saved = await settingsCollection.findOne({ _id: "whatsappReminder" });
//     const settings = { ...DEFAULT_REMINDER_SETTINGS, ...(saved || {}) };
//     if (!settings.enabled || !BREVO_API_KEY || !settings.senderEmail) return;
//     const dueAt = new Date(Date.now() + settings.delayMinutes * 60 * 1000);
//     await reminderQueueCollection.updateOne(
//       { internId },
//       {
//         $set: {
//           internId,
//           recipientEmail,
//           recipientName,
//           whatsappLink,
//           dueAt,
//           status: "pending",
//           scheduledAt: new Date(),
//         },
//       },
//       { upsert: true },
//     );
//   } catch (error) {
//     console.error("REMINDER SCHEDULING ERROR:", error.message);
//   }
// }
async function scheduleWhatsAppReminder({
  internId,
  recipientEmail,
  recipientName,
  groupSequenceNumber,
}) {
  try {
    const intern = await internsCollection.findOne({
      internId,
      reminderEligible: true,
    });

    // Never schedule reminders for old interns.
    if (!intern) return;

    if (!groupSequenceNumber) {
      console.warn(
        `REMINDER NOT SCHEDULED: No WhatsApp group assigned to ${internId}`,
      );
      return;
    }

    const group = await getWhatsAppGroupBySequence(Number(groupSequenceNumber));

    if (!group) {
      console.warn(
        `REMINDER NOT SCHEDULED: WhatsApp group ${groupSequenceNumber} is unavailable.`,
      );
      return;
    }

    const saved = await settingsCollection.findOne({
      _id: "whatsappReminder",
    });

    const settings = {
      ...DEFAULT_REMINDER_SETTINGS,
      ...(saved || {}),
    };

    if (!settings.enabled || !BREVO_API_KEY || !settings.senderEmail) {
      return;
    }

    const delayMinutes = Math.max(1, Number(settings.delayMinutes) || 150);

    // The link is retained for a maximum of 48 hours.
    // Do not schedule a reminder beyond its expiry.
    if (delayMinutes * 60 * 1000 >= WHATSAPP_GROUP_TTL_MS) {
      console.warn(
        `REMINDER NOT SCHEDULED: Configured delay exceeds the 48-hour group-link retention period for ${internId}.`,
      );
      return;
    }

    const dueAt = new Date(Date.now() + delayMinutes * 60 * 1000);

    await reminderQueueCollection.updateOne(
      { internId },
      {
        $set: {
          internId,
          recipientEmail,
          recipientName,
          groupSequenceNumber: group.sequenceNumber,
          dueAt,
          status: "pending",
          scheduledAt: new Date(),
        },
        $unset: {
          whatsappLink: "",
        },
      },
      { upsert: true },
    );

    console.log(
      `WhatsApp reminder scheduled for ${internId}, group ${group.sequenceNumber}`,
    );
  } catch (error) {
    console.error("REMINDER SCHEDULING ERROR:", error.message);
  }
}
// ------------------------------------------------------------
// SEND EMAIL THROUGH RESEND
// ------------------------------------------------------------

async function sendOfferWithResend(body, res) {
  const channel = Number(body.emailChannel || 1);
  const activeResend = channel === 2 ? resend2 : resend;
  const fromEmail = channel === 2 ? RESEND_FROM_EMAIL_2 : RESEND_FROM_EMAIL;
  if (!activeResend || !fromEmail) {
    const message =
      channel === 2
        ? "Offer Resend Channel 2 is not configured. Check OFFER_RESEND_API_KEY_2 and OFFER_RESEND_FROM_EMAIL_2."
        : "Offer Resend Channel 1 is not configured. Check OFFER_RESEND_API_KEY and OFFER_RESEND_FROM_EMAIL.";
    await markEmailFailed(body.internId, message, body).catch(console.error);
    return sendJson(res, 500, { message });
  }

  const {
    recipientEmail,
    recipientName,
    subject,
    whatsappLink,
    internId,
    pdfBase64,
    fileName,
  } = body;

  try {
    const { data, error } = await activeResend.emails.send({
      from: fromEmail,
      to: [recipientEmail],
      subject,
      html: buildEmailHtml({
        name: recipientName,
        whatsappLink,
      }),
      text: buildPlainTextEmail({
        recipientName,
        whatsappLink,
      }),
      ...(RESEND_REPLY_TO ? { replyTo: RESEND_REPLY_TO } : {}),
      attachments: [
        {
          content: pdfBase64,
          filename: fileName,
        },
      ],
      idempotencyKey: body.draftToken
        ? `veloop-offer-${crypto.createHash("sha256").update(String(body.draftToken)).digest("hex")}`
        : `veloop-offer-resend-${crypto.randomUUID()}`,
    });

    if (error) {
      if (body.isResend) {
        await recordEmailEvent({
          internId,
          recipientEmail,
          recipientName,
          badge: body.badge,
          provider: channel === 2 ? "resend-channel-2" : "resend-channel-1",
          channel,
          status: "failed",
          errorMessage: error.message,
        }).catch(console.error);
      }

      await markEmailFailed(internId, error.message, body).catch(console.error);

      return sendJson(res, 500, {
        message: error.message || "Resend rejected the email.",
      });
    }

    const messageId = data?.id || null;

    const onboardingReminders = await markEmailSent(
      internId,
      channel === 2 ? "resend-channel-2" : "resend-channel-1",
      messageId,
      body,
    );

    await recordEmailEvent({
      internId,
      recipientEmail,
      recipientName,
      badge: body.badge,
      provider: channel === 2 ? "resend-channel-2" : "resend-channel-1",
      channel,
      eventId: body.emailEventId,
      status: "sent",
      messageId,
    }).catch((historyError) => {
      console.error(
        "[OfferLetter] Email was accepted but history could not be written:",
        historyError.message,
      );
    });

    return sendJson(res, 200, {
      ok: true,
      provider: "resend",
      message: "The email provider accepted the offer letter.",
      messageId,
      onboardingReminders,
    });
  } catch (error) {
    console.error("RESEND SEND ERROR:", error);

    if (body.isResend) {
      await recordEmailEvent({
        internId,
        recipientEmail,
        recipientName,
        badge: body.badge,
        provider: channel === 2 ? "resend-channel-2" : "resend-channel-1",
        channel,
        status: "failed",
        errorMessage: error.message,
      }).catch(console.error);
    }

    await markEmailFailed(internId, error.message, body).catch(console.error);

    return sendJson(res, 502, {
      message: error?.message || "Could not reach Resend.",
    });
  }
}

// ------------------------------------------------------------
// SEND EMAIL THROUGH BREVO
// ------------------------------------------------------------

async function sendOfferWithBrevo(body, res) {
  if (!BREVO_API_KEY || !BREVO_SENDER_EMAIL) {
    await markEmailFailed(
      body.internId,
      "Brevo is not configured.",
      body,
    ).catch(() => {});
    return sendJson(res, 500, {
      message:
        "Brevo is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in .env.",
    });
  }

  const {
    recipientEmail,
    recipientName,
    subject,
    whatsappLink,
    internId,
    pdfBase64,
    fileName,
  } = body;

  const payload = {
    sender: {
      email: BREVO_SENDER_EMAIL,
      name: BREVO_SENDER_NAME,
    },
    replyTo: {
      email: BREVO_REPLY_TO,
      name: BREVO_SENDER_NAME,
    },
    to: [
      {
        email: recipientEmail,
        name: recipientName,
      },
    ],
    subject,
    htmlContent: buildEmailHtml({
      name: recipientName,
      whatsappLink,
    }),
    textContent: buildPlainTextEmail({
      recipientName,
      whatsappLink,
    }),
    attachment: [
      {
        content: pdfBase64,
        name: fileName,
      },
    ],
    tags: ["veloop-internship-offer"],
    headers: {
      "Idempotency-Key": body.draftToken
        ? `veloop-offer-${crypto.createHash("sha256").update(String(body.draftToken)).digest("hex")}`
        : `veloop-offer-resend-${crypto.randomUUID()}`,
    },
  };

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = result?.message || "Brevo rejected the email.";

      if (body.isResend) {
        await recordEmailEvent({
          internId,
          recipientEmail,
          recipientName,
          badge: body.badge,
          provider: "brevo",
          status: "failed",
          errorMessage: message,
        }).catch(console.error);
      }

      await markEmailFailed(internId, message, body).catch(console.error);

      return sendJson(res, response.status, { message });
    }

    const messageId = result?.messageId || null;

    const onboardingReminders = await markEmailSent(
      internId,
      "brevo",
      messageId,
      body,
    );

    await recordEmailEvent({
      internId,
      recipientEmail,
      recipientName,
      badge: body.badge,
      provider: "brevo",
      status: "sent",
      messageId,
    }).catch((historyError) => {
      console.error(
        "[OfferLetter] Email was accepted but history could not be written:",
        historyError.message,
      );
    });

    return sendJson(res, 200, {
      ok: true,
      provider: "brevo",
      message: "The email provider accepted the offer letter.",
      messageId,
      onboardingReminders,
    });
  } catch (error) {
    console.error("BREVO SEND ERROR:", error);

    if (body.isResend) {
      await recordEmailEvent({
        internId,
        recipientEmail,
        recipientName,
        badge: body.badge,
        provider: "brevo",
        status: "failed",
        errorMessage: error.message,
      }).catch(console.error);
    }

    await markEmailFailed(internId, error.message, body).catch(console.error);

    return sendJson(res, 502, {
      message: error?.message || "Could not reach Brevo.",
    });
  }
}

async function sendOffer(req, res) {
  let body;
  try {
    body = parseOfferRequest(req);
  } catch (error) {
    return sendJson(res, error.statusCode || 400, {
      message: error.message || "Invalid offer request.",
    });
  }

  try {
    const isResend = req.isOfferResend === true;
    body.isResend = isResend;

    if (isResend) {
      const existing = await internsCollection.findOne({
        internId: body.internId,
        offerSent: true,
      });
      if (!existing)
        return sendJson(res, 404, {
          message: "A previously sent offer record was not found.",
        });
      if (
        String(existing.email || "")
          .trim()
          .toLowerCase() !==
        String(body.recipientEmail || "")
          .trim()
          .toLowerCase()
      ) {
        return sendJson(res, 409, {
          message:
            "The resend recipient does not match the saved offer record.",
        });
      }
      const storedGroup = await getWhatsAppGroupBySequence(
        Number(existing.groupSequenceNumber),
      );
      const savedWhatsAppLink = String(
        existing.whatsappLink || storedGroup?.whatsappLink || "",
      ).trim();
      if (
        !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+\/?$/i.test(
          savedWhatsAppLink,
        )
      ) {
        return sendJson(res, 409, {
          message:
            "The saved WhatsApp invitation is unavailable. Update the group invitation before resending.",
        });
      }
      body.whatsappLink = savedWhatsAppLink;
      body.groupSequenceNumber =
        Number(existing.groupSequenceNumber) ||
        storedGroup?.sequenceNumber ||
        null;
      body.position = existing.domain || existing.position || body.position;
      body.startDate = existing.startDate || body.startDate;
      body.duration = existing.duration || body.duration;
      body.mode = existing.mode || body.mode;
      body.stipend = existing.stipend || body.stipend;
      body.issueDate = existing.issueDate || body.issueDate;
    } else {
      const tokenHash = crypto
        .createHash("sha256")
        .update(String(body.draftToken || ""))
        .digest("hex");
      const reservation = await offerIdReservationsCollection.findOne({
        internId: body.internId,
        tokenHash,
        expiresAt: { $gt: new Date() },
      });
      if (!reservation)
        return sendJson(res, 409, {
          message:
            "The Intern ID reservation has expired or is invalid. Reserve a new ID and generate the offer again.",
        });
      const existingEmail = await internsCollection.findOne(
        {
          email: String(body.recipientEmail || "")
            .trim()
            .toLowerCase(),
          offerSent: true,
        },
        {
          collation: { locale: "en", strength: 2 },
          projection: { internId: 1 },
        },
      );
      if (existingEmail)
        return sendJson(res, 409, {
          message: `This email already has a sent offer under Intern ID ${existingEmail.internId}.`,
        });
      if (!body.position || !body.startDate || !body.duration || !body.mode) {
        return sendJson(res, 400, {
          message:
            "Offer details are incomplete. Please generate the offer again.",
        });
      }
      if (!/^\d{1,3}:\d{1,3}$/.test(String(body.badge || "").trim())) {
        return sendJson(res, 400, {
          message:
            "A valid group reference badge is required (for example 4:36 or 10:15).",
        });
      }
      const group = await getOrCreateWhatsAppGroup(body.whatsappLink);
      const locked = await offerIdReservationsCollection.updateOne(
        { _id: reservation._id, status: { $ne: "sending" } },
        { $set: { status: "sending", sendingAt: new Date() } },
      );
      if (!locked.modifiedCount)
        return sendJson(res, 409, {
          message:
            "This offer draft is already being sent in another request. Please wait for that request to finish.",
        });
      body.whatsappLink = group.whatsappLink;
      body.groupSequenceNumber = group.sequenceNumber;
    }

    if (EMAIL_PROVIDER === "resend") {
      const reservation = await reserveResendChannel(body);
      if (reservation.exhausted) {
        await markEmailFailed(
          body.internId,
          "Today's Resend capacity is exhausted.",
          body,
        ).catch(() => {});
        return sendJson(res, 429, {
          message:
            "Today's Resend capacity is exhausted (200/200). Sending is paused until 05:30 AM IST.",
          usage: reservation,
        });
      }
      body.emailChannel = reservation.channel;
      body.emailEventId = reservation.eventId;
      return await sendOfferWithResend(body, res);
    }
    if (EMAIL_PROVIDER === "brevo") return await sendOfferWithBrevo(body, res);
    const providerError = `Unsupported OFFER_EMAIL_PROVIDER "${EMAIL_PROVIDER}". Use "resend" or "brevo".`;
    await markEmailFailed(body.internId, providerError, body).catch(() => {});
    return sendJson(res, 500, { message: providerError });
  } catch (error) {
    console.error("SEND OFFER ERROR:", error);
    if (body && !body.isResend && body.draftToken && body.internId) {
      const tokenHash = crypto
        .createHash("sha256")
        .update(String(body.draftToken))
        .digest("hex");
      await offerIdReservationsCollection
        .updateOne(
          { internId: body.internId, tokenHash, status: "sending" },
          {
            $set: {
              status: "reserved",
              lastSendError: String(error.message || "").slice(0, 500),
            },
            $unset: { sendingAt: "" },
          },
        )
        .catch(() => {});
    }
    return sendJson(res, error.statusCode || 500, {
      message: error.message || "Could not send the offer letter.",
    });
  }
}

async function resendExistingOffer(req, res) {
  try {
    const internId = normalizeOfferInternId(req.params.internId);
    const intern = await internsCollection.findOne({
      internId,
      offerSent: true,
    });
    if (!intern)
      return sendJson(res, 404, { message: "Sent offer record not found." });
    const group = await getWhatsAppGroupBySequence(
      Number(intern.groupSequenceNumber),
    );
    const savedWhatsAppLink = String(
      intern.whatsappLink || group?.whatsappLink || "",
    ).trim();
    if (
      !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+\/?$/i.test(
        savedWhatsAppLink,
      )
    ) {
      return sendJson(res, 409, {
        message:
          "The saved WhatsApp invitation is unavailable. Update the group invitation before resending.",
      });
    }
    req.body = {
      ...req.body,
      internId,
      recipientEmail: intern.email,
      recipientName: intern.name,
      badge: String(intern.badge || "").trim(),
      subject: String(
        req.body?.subject || "Your VELoop Rewards internship offer letter",
      ),
      whatsappLink: savedWhatsAppLink,
      pdfBase64: String(req.body?.pdfBase64 || ""),
      fileName: String(req.body?.fileName || `${internId}-Offer-Letter.pdf`),
      position: intern.domain || intern.position,
      startDate: intern.startDate,
      duration: intern.duration,
      mode: intern.mode,
      stipend: intern.stipend,
      issueDate: intern.issueDate,
    };
    req.isOfferResend = true;
    return sendOffer(req, res);
  } catch (error) {
    console.error("RESEND OFFER ERROR:", error);
    return sendJson(res, 500, {
      message: error.message || "Could not resend the offer.",
    });
  }
}

// ------------------------------------------------------------
// MARK OFFER SENT - COMPATIBILITY ENDPOINT
// ------------------------------------------------------------

async function markOfferAsSent(req, res) {
  const internId = String(req.body?.internId || "").trim();

  if (!internId) {
    return sendJson(res, 400, {
      message: "Intern ID is required.",
    });
  }

  try {
    const result = await internsCollection.updateOne(
      { internId },
      {
        $set: {
          offerSent: true,
          offerStatus: "sent",
          offerSentAt: new Date(),
        },
      },
    );

    if (!result.matchedCount) {
      return sendJson(res, 404, {
        message: "Intern record not found.",
      });
    }

    return sendJson(res, 200, {
      ok: true,
      message: "Offer marked as sent.",
    });
  } catch (error) {
    console.error("MARK OFFER SENT ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not update intern record.",
    });
  }
}

// ------------------------------------------------------------
// ADMIN LOGIN
// ------------------------------------------------------------

router.post("/admin/login", (req, res) => {
  if (!DASHBOARD_PASSWORD) {
    return sendJson(res, 503, {
      message:
        "Dashboard login is not configured. Add OFFER_DASHBOARD_PASSWORD to your Render environment and restart the server.",
    });
  }

  const password = String(req.body?.password || "");

  const expected = Buffer.from(DASHBOARD_PASSWORD);
  const provided = Buffer.from(password);

  const valid =
    expected.length === provided.length &&
    crypto.timingSafeEqual(expected, provided);

  if (!valid) {
    return sendJson(res, 401, {
      message: "Incorrect dashboard password.",
    });
  }

  const token = crypto.randomBytes(32).toString("hex");

  adminSessions.set(token, Date.now() + SESSION_DURATION_MS);

  return sendJson(res, 200, {
    ok: true,
    token,
    expiresIn: SESSION_DURATION_MS,
  });
});

router.post("/admin/logout", requireAdmin, (req, res) => {
  adminSessions.delete(getBearerToken(req));

  return sendJson(res, 200, {
    ok: true,
    message: "Logged out successfully.",
  });
});

// ------------------------------------------------------------
// DASHBOARD STATISTICS
// ------------------------------------------------------------

router.get("/dashboard/stats", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const now = new Date();
    const day = getISTDayBounds(now);
    const month = getISTMonthBounds(now);

    const [
      totalInterns,
      sentInterns,
      pendingInterns,
      failedInterns,
      createdToday,
      emailsSentToday,
      emailsFailedToday,
      emailsSentThisMonth,
      upcomingStarts,
      monthlyEvents,
    ] = await Promise.all([
      internsCollection.countDocuments({}),

      internsCollection.countDocuments({
        $or: [{ offerStatus: "sent" }, { offerSent: true }],
      }),

      internsCollection.countDocuments({
        offerSent: { $ne: true },
        offerStatus: { $nin: ["failed"] },
      }),

      internsCollection.countDocuments({
        offerStatus: "failed",
      }),

      internsCollection.countDocuments({
        offerCreatedAt: {
          $gte: day.start,
          $lt: day.end,
        },
      }),

      emailEventsCollection.countDocuments({
        status: "sent",
        sentAt: {
          $gte: day.start,
          $lt: day.end,
        },
      }),

      emailEventsCollection.countDocuments({
        status: "failed",
        sentAt: {
          $gte: day.start,
          $lt: day.end,
        },
      }),

      emailEventsCollection.countDocuments({
        status: "sent",
        sentAt: {
          $gte: month.start,
          $lt: month.end,
        },
      }),

      internsCollection.countDocuments({
        startDate: {
          $gte: day.dateString,
        },
        offerSent: true,
      }),

      emailEventsCollection
        .find({
          sentAt: {
            $gte: month.start,
            $lt: month.end,
          },
        })
        .project({
          status: 1,
          sentAt: 1,
        })
        .toArray(),
    ]);

    // Build a daily trend for the current IST month.
    const dailyTrend = new Map();

    for (const event of monthlyEvents) {
      const dateString = getISTParts(event.sentAt).dateString;

      if (!dailyTrend.has(dateString)) {
        dailyTrend.set(dateString, {
          date: dateString,
          sent: 0,
          failed: 0,
        });
      }

      const entry = dailyTrend.get(dateString);

      if (event.status === "sent") entry.sent += 1;
      if (event.status === "failed") entry.failed += 1;
    }

    const trend = Array.from(dailyTrend.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    const resendUsage = await getResendUsage();
    return sendJson(res, 200, {
      ok: true,
      resendUsage,
      timezone: IST,
      today: day.dateString,
      month: `${month.year}-${String(month.month).padStart(2, "0")}`,
      stats: {
        totalInterns,
        sentInterns,
        pendingInterns,
        failedInterns,
        createdToday,
        emailsSentToday,
        emailsFailedToday,
        emailsSentThisMonth,
        upcomingStarts,
      },
      dailyTrend: trend,
    });
  } catch (error) {
    console.error("DASHBOARD STATS ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not load dashboard statistics.",
    });
  }
});

// ------------------------------------------------------------
// INTERN LIST, SEARCH, FILTERS AND PAGINATION
// ------------------------------------------------------------

router.get("/interns", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const skip = (page - 1) * limit;

    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "").trim();
    const domain = String(req.query.domain || "").trim();
    const duration = String(req.query.duration || "").trim();
    const mode = String(req.query.mode || "").trim();

    const filter = {};

    if (q) {
      const expression = new RegExp(escapeRegex(q), "i");

      filter.$or = [
        { internId: expression },
        { name: expression },
        { email: expression },
      ];
    }

    if (domain) filter.domain = domain;
    if (duration) filter.duration = duration;
    if (mode) filter.mode = mode;

    if (status === "sent") {
      filter.$or = [{ offerStatus: "sent" }, { offerSent: true }];
    } else if (status === "pending") {
      filter.offerSent = { $ne: true };
      filter.offerStatus = { $nin: ["failed"] };
    } else if (status === "failed") {
      filter.offerStatus = "failed";
    }

    const [records, total] = await Promise.all([
      internsCollection
        .find(filter)
        .sort({ offerCreatedAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .project({
          _id: 0,
          internId: 1,
          name: 1,
          email: 1,
          badge: 1,
          domain: 1,
          startDate: 1,
          duration: 1,
          mode: 1,
          stipend: 1,
          issueDate: 1,
          offerCreatedAt: 1,
          offerSent: 1,
          offerSentAt: 1,
          offerStatus: 1,
          emailProvider: 1,
          emailSendCount: 1,
          lastEmailError: 1,
          resendMessageId: 1,
          brevoMessageId: 1,
        })
        .toArray(),

      internsCollection.countDocuments(filter),
    ]);

    return sendJson(res, 200, {
      ok: true,
      records,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("INTERN LIST ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not load intern records.",
    });
  }
});

// ------------------------------------------------------------
// EMAIL EVENT HISTORY — FILTERING, PAGINATION AND SUMMARY
// ------------------------------------------------------------

router.get("/email-events", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
    );
    const skip = (page - 1) * limit;
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "")
      .trim()
      .toLowerCase();
    const from = String(req.query.from || "").trim();
    const to = String(req.query.to || "").trim();
    const conditions = [];

    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      conditions.push({
        $or: [
          { internId: expression },
          { recipientName: expression },
          { recipientEmail: expression },
          { provider: expression },
          { messageId: expression },
          { errorMessage: expression },
        ],
      });
    }

    if (status) {
      if (!["sent", "failed", "pending"].includes(status)) {
        return sendJson(res, 400, { message: "Invalid email event status." });
      }
      conditions.push({ status });
    }

    if (from || to) {
      const sentAt = {};
      if (from) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
          return sendJson(res, 400, { message: "Invalid start date." });
        }
        const startDate = new Date(`${from}T00:00:00.000Z`);
        if (Number.isNaN(startDate.getTime())) {
          return sendJson(res, 400, { message: "Invalid start date." });
        }
        sentAt.$gte = startDate;
      }
      if (to) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) {
          return sendJson(res, 400, { message: "Invalid end date." });
        }
        const endDate = new Date(`${to}T23:59:59.999Z`);
        if (Number.isNaN(endDate.getTime())) {
          return sendJson(res, 400, { message: "Invalid end date." });
        }
        sentAt.$lte = endDate;
      }
      conditions.push({ sentAt });
    }

    const filter = conditions.length ? { $and: conditions } : {};
    const [events, total, sent, failed, latest] = await Promise.all([
      emailEventsCollection
        .find(filter)
        .sort({ sentAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .project({ _id: 0 })
        .toArray(),
      emailEventsCollection.countDocuments(filter),
      emailEventsCollection.countDocuments({
        $and: [filter, { status: "sent" }],
      }),
      emailEventsCollection.countDocuments({
        $and: [filter, { status: "failed" }],
      }),
      emailEventsCollection.findOne(filter, {
        sort: { sentAt: -1 },
        projection: { _id: 0, sentAt: 1 },
      }),
    ]);

    return sendJson(res, 200, {
      ok: true,
      events,
      records: events,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      summary: {
        total,
        sent,
        failed,
        pending: Math.max(0, total - sent - failed),
        latestEventAt: latest?.sentAt || null,
      },
    });
  } catch (error) {
    console.error("EMAIL EVENTS ERROR:", error);
    return sendJson(res, 500, {
      message: "Could not load email event history.",
    });
  }
});

// ------------------------------------------------------------
// CSV EXPORT DATA
// ------------------------------------------------------------

router.get("/interns/export", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "")
      .trim()
      .toLowerCase();
    const domain = String(req.query.domain || "").trim();
    const duration = String(req.query.duration || "").trim();
    const mode = String(req.query.mode || "").trim();
    const conditions = [];

    if (q) {
      const expression = new RegExp(escapeRegex(q), "i");
      conditions.push({
        $or: [
          { internId: expression },
          { name: expression },
          { email: expression },
        ],
      });
    }

    if (domain) conditions.push({ domain });
    if (duration) conditions.push({ duration });
    if (mode) conditions.push({ mode });

    if (status === "sent") {
      conditions.push({ $or: [{ offerStatus: "sent" }, { offerSent: true }] });
    } else if (status === "failed") {
      conditions.push({ offerStatus: "failed" });
    } else if (status === "pending") {
      conditions.push({
        offerSent: { $ne: true },
        offerStatus: { $nin: ["failed"] },
      });
    }

    const filter = conditions.length ? { $and: conditions } : {};

    const records = await internsCollection
      .find(filter)
      .sort({ offerCreatedAt: -1 })
      .limit(10000)
      .project({ _id: 0 })
      .toArray();

    return sendJson(res, 200, {
      ok: true,
      records,
      truncated: records.length === 10000,
    });
  } catch (error) {
    console.error("INTERN EXPORT ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not export intern records.",
    });
  }
});

// ------------------------------------------------------------
// SINGLE INTERN DETAILS AND EMAIL HISTORY
// ------------------------------------------------------------

router.get("/interns/:internId", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const internId = String(req.params.internId || "").trim();

    const intern = await internsCollection.findOne(
      { internId },
      { projection: { _id: 0 } },
    );

    if (!intern) {
      return sendJson(res, 404, {
        message: "Intern record not found.",
      });
    }

    const emailHistory = await emailEventsCollection
      .find({ internId })
      .sort({ sentAt: -1 })
      .limit(100)
      .project({ _id: 0 })
      .toArray();

    return sendJson(res, 200, {
      ok: true,
      intern,
      emailHistory,
    });
  } catch (error) {
    console.error("INTERN DETAILS ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not load intern details.",
    });
  }
});

// ------------------------------------------------------------
// ADMIN: INTERN MANAGEMENT, OFFER SEQUENCE AND EMAIL SETTINGS
// ------------------------------------------------------------
router.patch("/interns/:internId", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;
  const internId = String(req.params.internId || "").trim();
  const allowed = [
    "name",
    "email",
    "domain",
    "startDate",
    "duration",
    "mode",
    "stipend",
  ];
  const updates = {};
  for (const key of allowed)
    if (req.body?.[key] !== undefined)
      updates[key] = String(req.body[key]).trim();
  if (updates.email && !/^\S+@\S+\.\S+$/.test(updates.email))
    return sendJson(res, 400, { message: "Enter a valid email address." });
  if (updates.name) updates.name = updates.name.toUpperCase();
  updates.updatedAt = new Date();
  try {
    const result = await internsCollection.updateOne(
      { internId },
      { $set: updates },
    );
    if (!result.matchedCount)
      return sendJson(res, 404, { message: "Intern not found." });
    return sendJson(res, 200, {
      ok: true,
      message: "Intern updated successfully.",
    });
  } catch (error) {
    return sendJson(res, 500, { message: "Could not update intern." });
  }
});

// router.delete("/interns/:internId", requireAdmin, async (req, res) => {
//   if (!requireDatabase(res)) return;
//   const internId = String(req.params.internId || "").trim();
//   try {
//     const result = await internsCollection.deleteOne({ internId });
//     if (!result.deletedCount)
//       return sendJson(res, 404, { message: "Intern not found." });
//     await reminderQueueCollection.deleteMany({ internId });
//     return sendJson(res, 200, { ok: true, message: "Intern deleted." });
//   } catch (error) {
//     return sendJson(res, 500, { message: "Could not delete intern." });
//   }
// });

router.delete("/interns/:internId", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  const internId = String(req.params.internId || "").trim();

  try {
    // Find the existing record before deleting it.
    const existingIntern = await internsCollection.findOne(
      { internId },
      { projection: { _id: 1, internId: 1 } },
    );

    if (!existingIntern) {
      return sendJson(res, 404, {
        message: "Intern not found.",
      });
    }

    // Delete the intern record.
    const result = await internsCollection.deleteOne({
      _id: existingIntern._id,
    });

    if (!result.deletedCount) {
      return sendJson(res, 404, {
        message: "Intern could not be deleted.",
      });
    }

    // Remove the existing Offer Letter reminder queue entries.
    await reminderQueueCollection.deleteMany({
      internId: existingIntern.internId,
    });

    // RELEASE THE DELETED INTERN ID FOR FUTURE REUSE.
    // releaseInternId checks that no intern or active draft
    // reservation currently owns this ID.
    let idReleased = false;

    try {
      idReleased = await releaseInternId(existingIntern.internId);
    } catch (releaseError) {
      console.error(
        "[OfferLetter] Intern deleted, but ID release failed:",
        releaseError.message,
      );
    }

    if (!idReleased) {
      console.warn(
        `[OfferLetter] ${existingIntern.internId} was deleted, but its ID could not be released because it remains occupied.`,
      );

      return sendJson(res, 200, {
        ok: true,
        idReleased: false,
        message:
          "Offer record deleted, but the Intern ID was retained because it is still linked to a registered account or an active draft reservation.",
      });
    }

    console.log(
      `[OfferLetter] Deleted intern ID released: ${existingIntern.internId}`,
    );

    return sendJson(res, 200, {
      ok: true,
      idReleased: true,
      releasedInternId: existingIntern.internId,
      message:
        "Intern deleted successfully. Its Intern ID is now available for reuse.",
    });
  } catch (error) {
    console.error("[OfferLetter] DELETE INTERN ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not delete intern.",
    });
  }
});

router.get("/admin/offer-sequence", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const preview = await getNextAvailableInternIdPreview();
    return sendJson(res, 200, {
      ok: true,
      ...preview,
      format: "VLRINTYYYYNNNNN",
    });
  } catch (error) {
    console.error("GET INTERN ID SEQUENCE ERROR:", error);
    return sendJson(res, 500, {
      message: "Could not load the next available Intern ID.",
    });
  }
});

// router.put("/admin/offer-sequence", requireAdmin, async (req, res) => {
//   const year = new Date().getFullYear();
//   const nextNumber = Number(req.body?.nextNumber);
//   if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 99999)
//     return sendJson(res, 400, {
//       message: "Next sequence must be between 1 and 99999.",
//     });
//   const candidateId = `VLRINT${year}${String(nextNumber).padStart(5, "0")}`;
//   if (
//     await internsCollection.findOne(
//       { internId: candidateId },
//       { projection: { _id: 1 } },
//     )
//   ) {
//     return sendJson(res, 409, {
//       message: `The selected sequence is already assigned (${candidateId}). Choose a higher number.`,
//     });
//   }
//   await countersCollection.updateOne(
//     { _id: "internId", year },
//     {
//       $set: { lastNumber: nextNumber - 1, updatedAt: new Date() },
//       $setOnInsert: { year },
//     },
//     { upsert: true },
//   );
//   return sendJson(res, 200, {
//     ok: true,
//     nextNumber,
//     nextInternId: `VLRINT${year}${String(nextNumber).padStart(5, "0")}`,
//   });
// });

router.put("/admin/offer-sequence", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;

  try {
    const submittedId = String(
      req.body?.nextInternId || req.body?.internId || "",
    )
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");

    // Required format: VLRINT + 4-digit year + 5-digit sequence.
    const match = submittedId.match(/^VLRINT(\d{4})(\d{5})$/);

    if (!match) {
      return sendJson(res, 400, {
        message: "Enter a valid Intern ID, for example VLRINT202603826.",
      });
    }

    const year = Number(match[1]);
    const nextNumber = Number(match[2]);

    if (
      !Number.isInteger(year) ||
      year < 1000 ||
      year > 9999 ||
      !Number.isInteger(nextNumber) ||
      nextNumber < 1 ||
      nextNumber > 99999
    ) {
      return sendJson(res, 400, {
        message: "The entered Intern ID is invalid.",
      });
    }

    // Never configure an ID that is already sent or actively reserved.
    const lookupValues = getInternIdLookupValues(submittedId);
    const [alreadyExists, alreadyReserved, alreadyRegistered, releasedEntry] =
      await Promise.all([
        internsCollection.findOne(
          { internId: { $in: lookupValues } },
          { projection: { _id: 1 } },
        ),
        offerIdReservationsCollection.findOne(
          { internId: { $in: lookupValues } },
          { projection: { _id: 1 } },
        ),
        findRegisteredUserByInternId(submittedId),
        releasedInternIdsCollection.findOne(
          { internId: submittedId },
          { projection: { _id: 1 } },
        ),
      ]);

    if (alreadyExists) {
      return sendJson(res, 409, {
        message: `${submittedId} is already assigned to a sent offer. Choose another ID.`,
      });
    }

    if (alreadyReserved) {
      return sendJson(res, 409, {
        message: `${submittedId} is currently reserved by an unsent offer draft. Discard that draft or wait for its reservation to expire.`,
      });
    }

    if (alreadyRegistered) {
      return sendJson(res, 409, {
        message: `${submittedId} already belongs to a registered intern account. Registered Intern IDs cannot be reused.`,
      });
    }

    // A released ID is already in the reusable pool. Confirming it in
    // Settings must not move the monotonic sequence counter backwards.
    if (!releasedEntry) {
      const currentConfig = await countersCollection.findOne({
        _id: "activeInternIdSequence",
      });

      if (
        currentConfig &&
        Number(currentConfig.year) === year &&
        nextNumber <= Number(currentConfig.lastNumber || 0)
      ) {
        return sendJson(res, 409, {
          message:
            "This sequence value has already been passed. Only an explicitly released unsent ID can be reused; otherwise choose a higher available ID.",
        });
      }

      await countersCollection.updateOne(
        { _id: "activeInternIdSequence" },
        {
          $set: {
            year,
            lastNumber: nextNumber - 1,
            updatedAt: new Date(),
          },
          $setOnInsert: {
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
    }

    return sendJson(res, 200, {
      ok: true,
      configured: true,
      message: releasedEntry
        ? "Released Intern ID confirmed as the next available ID. The sequence counter was not moved backwards."
        : "Intern ID sequence updated successfully.",
      reusable: Boolean(releasedEntry),
      year,
      lastNumber: nextNumber - 1,
      nextNumber,
      nextInternId: submittedId,
    });
  } catch (error) {
    console.error("UPDATE INTERN ID SEQUENCE ERROR:", error);

    return sendJson(res, 500, {
      message: "Could not update Intern ID sequence.",
    });
  }
});

const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  delayMinutes: 150,
  senderName: BREVO_SENDER_NAME || "Team VELoop Rewards",
  senderEmail: BREVO_SENDER_EMAIL || "",
  replyTo: BREVO_REPLY_TO || "",
  subject: "Complete Your VELoop Rewards Onboarding – Join the WhatsApp Group",
  html: `<div style="margin:0;background:#f4f7fb;padding:36px 12px;font-family:Arial,sans-serif;color:#172554"><div style="max-width:620px;margin:auto;background:#fff;border:1px solid #e5edf7;border-radius:18px;overflow:hidden"><div style="padding:30px 34px;background:#eff6ff;border-bottom:1px solid #dbeafe"><div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#2563eb">VELOOP REWARDS</div><h1 style="margin:14px 0 0;font-size:25px;line-height:1.3;color:#0f172a">Your internship journey starts here</h1></div><div style="padding:30px 34px"><p style="font-size:15px;line-height:1.8">Hello {{name}},</p><p style="font-size:15px;line-height:1.8;color:#475569">Your offer letter has been shared successfully. To receive onboarding instructions, announcements and important updates, please join your assigned WhatsApp group.</p><p style="margin:26px 0"><a href="{{whatsappLink}}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:700">Join WhatsApp Group</a></p><p style="font-size:14px;line-height:1.8;color:#64748b">If you have already joined, you can ignore this reminder. Please keep your offer letter for your records.</p><p style="font-size:14px;color:#334155">Best regards,<br><strong>Team VELoop Rewards</strong></p></div><div style="padding:18px 34px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.7;color:#94a3b8">This is an automated onboarding reminder from VELoop Rewards. Please do not reply if you have already completed this step.</div></div></div>`,
};

router.get("/admin/reminder-settings", requireAdmin, async (req, res) => {
  const saved = await settingsCollection.findOne({ _id: "whatsappReminder" });
  const settings = { ...DEFAULT_REMINDER_SETTINGS, ...(saved || {}) };
  delete settings._id;
  return sendJson(res, 200, { ok: true, settings });
});

router.put("/admin/reminder-settings", requireAdmin, async (req, res) => {
  const input = req.body || {};
  const settings = {
    enabled: input.enabled !== false,
    delayMinutes: Math.min(
      10080,
      Math.max(1, Number(input.delayMinutes) || 150),
    ),
    senderName: String(
      input.senderName || DEFAULT_REMINDER_SETTINGS.senderName,
    ).slice(0, 120),
    senderEmail: String(input.senderEmail || "").trim(),
    replyTo: String(input.replyTo || "").trim(),
    subject: String(input.subject || DEFAULT_REMINDER_SETTINGS.subject).slice(
      0,
      250,
    ),
    html: String(input.html || DEFAULT_REMINDER_SETTINGS.html).slice(0, 50000),
    updatedAt: new Date(),
  };
  if (!/^\S+@\S+\.\S+$/.test(settings.senderEmail))
    return sendJson(res, 400, {
      message: "A verified Brevo sender email is required.",
    });
  await settingsCollection.updateOne(
    { _id: "whatsappReminder" },
    { $set: settings },
    { upsert: true },
  );
  return sendJson(res, 200, { ok: true, settings });
});

// ------------------------------------------------------------
// EXISTING APPLICATION ROUTES
// ------------------------------------------------------------

router.post("/create-intern", async (req, res) => {
  if (!requireDatabase(res)) return;
  return createIntern(req, res);
});

router.post("/drafts/discard", async (req, res) => {
  if (!requireDatabase(res)) return;
  try {
    return await discardOfferDraft(req, res);
  } catch (error) {
    console.error("DISCARD OFFER DRAFT ERROR:", error);
    return sendJson(res, 500, {
      message: "Could not discard the unsent draft.",
    });
  }
});

router.post("/interns/:internId/resend", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;
  return resendExistingOffer(req, res);
});

router.post(
  "/interns/:internId/reminders/retry",
  requireAdmin,
  async (req, res) => {
    if (!requireDatabase(res)) return;
    if (typeof offerSentHook !== "function")
      return sendJson(res, 503, {
        message: "The Attendance Session Mail queue is unavailable.",
      });
    try {
      const internId = normalizeOfferInternId(req.params.internId);
      const intern = await internsCollection.findOne({
        internId,
        offerSent: true,
        offerStatus: "sent",
      });
      if (!intern)
        return sendJson(res, 404, {
          message: "A successfully sent offer record was not found.",
        });
      const group = await getWhatsAppGroupBySequence(
        Number(intern.groupSequenceNumber),
      );
      const whatsappLink = String(
        intern.whatsappLink || group?.whatsappLink || "",
      ).trim();
      if (
        !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+\/?$/i.test(
          whatsappLink,
        )
      ) {
        return sendJson(res, 409, {
          message:
            "The assigned WhatsApp invitation link is unavailable. Update the group invitation before retrying reminders.",
        });
      }
      const result = await offerSentHook({ intern, whatsappLink });
      await internsCollection.updateOne(
        { internId },
        {
          $set: {
            onboardingReminderQueue: result,
            onboardingReminderQueuedAt: new Date(),
          },
          $unset: { onboardingReminderQueueError: "" },
        },
      );
      return sendJson(res, 200, { ok: true, onboardingReminders: result });
    } catch (error) {
      console.error("RETRY OFFER REMINDERS ERROR:", error);
      return sendJson(res, 500, {
        message: "Could not queue the onboarding reminder emails.",
      });
    }
  },
);

/**
 * Protected server-to-server offer verification.
 *
 * This endpoint is additive. It does not change the existing
 * offer-generation, PDF, email, or dashboard routes.
 */
router.post("/interns/verify", async (req, res) => {
  if (!requireDatabase(res)) return;

  // Fail closed: never expose offer verification without a shared secret.
  const expectedKey = String(
    process.env.INTERN_VERIFICATION_API_KEY || "",
  ).trim();

  if (!expectedKey) {
    return sendJson(res, 503, {
      verified: false,
      message: "Offer verification is not configured.",
    });
  }

  // Accept either integration header used by the attendance backend.
  const authorization = String(req.headers.authorization || "");
  const bearerKey = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  const providedKey = String(req.get("x-integration-key") || bearerKey).trim();

  const providedBuffer = Buffer.from(providedKey, "utf8");
  const expectedBuffer = Buffer.from(expectedKey, "utf8");

  const keyIsValid =
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer);

  if (!keyIsValid) {
    return sendJson(res, 401, {
      verified: false,
      message: "Invalid integration credentials.",
    });
  }

  // During registration autofill the attendance backend sends only internId.
  // During final account creation it also sends name and email for comparison.
  const rawInternId = String(req.body?.internId || "").trim();
  const submittedName = String(req.body?.name || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ");

  const submittedEmail = String(req.body?.email || "")
    .trim()
    .toLowerCase();

  const hasName = Boolean(submittedName);
  const hasEmail = Boolean(submittedEmail);

  if (!rawInternId || hasName !== hasEmail) {
    return sendJson(res, 400, {
      verified: false,
      message:
        "A valid Intern ID is required. Name and email must be supplied together.",
    });
  }

  // Support existing four-digit IDs and the attendance system's five-digit
  // canonical sequence. Stored IDs are not modified.
  const submittedId = rawInternId.toUpperCase().replace(/[\s_-]+/g, "");

  const idMatch = submittedId.match(/^VLRINT(\d{4})(\d{4,5})$/);

  if (!idMatch) {
    return sendJson(res, 422, {
      verified: false,
      message: "The intern details could not be verified.",
    });
  }

  const year = idMatch[1];
  const sequence = idMatch[2];

  const canonicalInternId = `VLRINT${year}${sequence.padStart(5, "0")}`;

  // Also check the legacy four-digit sequence when a canonical sequence
  // begins with zero.
  const candidateIds = new Set([submittedId, canonicalInternId]);

  if (sequence.length === 5 && sequence.startsWith("0")) {
    candidateIds.add(`VLRINT${year}${sequence.slice(1)}`);
  }

  const normalizeName = (value) =>
    String(value || "")
      .normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleUpperCase("en-US");

  const isOfferSent = (record) =>
    record.offerSent === true &&
    (!record.offerStatus || record.offerStatus === "sent");

  try {
    const records = await internsCollection
      .find({
        internId: { $in: [...candidateIds] },
      })
      .limit(3)
      .toArray();

    if (records.length === 0) {
      return sendJson(res, 404, {
        verified: false,
        message: "No offer-letter record was found for this Intern ID.",
      });
    }

    // ID-only lookup: return exactly one successfully sent offer record.
    // The attendance backend separately checks its email against the
    // authenticated Google account before allowing registration to continue.
    let matchingRecords;

    if (!hasName && !hasEmail) {
      matchingRecords = records.filter(isOfferSent);
    } else {
      // Final verification: additionally compare the submitted name and email.
      matchingRecords = records.filter((record) => {
        const storedEmail = String(record.email || "")
          .trim()
          .toLowerCase();

        return (
          normalizeName(record.name) === normalizeName(submittedName) &&
          storedEmail === submittedEmail
        );
      });
    }

    if (matchingRecords.length === 0) {
      if (
        !hasName &&
        !hasEmail &&
        records.every((record) => !isOfferSent(record))
      ) {
        return sendJson(res, 422, {
          verified: false,
          message: "A successfully sent offer letter is required.",
        });
      }

      return sendJson(res, 422, {
        verified: false,
        message: "The intern details could not be verified.",
      });
    }

    // Never choose arbitrarily if legacy and canonical IDs both resolve
    // to different matching records.
    if (matchingRecords.length !== 1) {
      return sendJson(res, 409, {
        verified: false,
        message:
          "Multiple offer records match this Intern ID. Please contact the administrator.",
      });
    }

    const intern = matchingRecords[0];

    if (!isOfferSent(intern)) {
      return sendJson(res, 422, {
        verified: false,
        message: "A successfully sent offer letter is required.",
      });
    }

    // Return only fields required by the attendance backend.
    return sendJson(res, 200, {
      verified: true,
      internId: canonicalInternId,
      name: intern.name,
      email: String(intern.email || "")
        .trim()
        .toLowerCase(),
      domain: intern.domain || intern.position || null,
      badge: String(intern.badge || "").trim(),
      startDate: intern.startDate || null,
      issueDate: intern.issueDate || null,
      duration: intern.duration ?? null,
      mode: intern.mode || null,
      stipend: intern.stipend ?? null,
      offerSent: intern.offerSent === true,
      offerStatus: intern.offerStatus || "sent",
      offerSentAt: intern.offerSentAt || null,
    });
  } catch (error) {
    console.error(
      "INTERN VERIFICATION ERROR:",
      error?.message || "Unknown database error",
    );

    return sendJson(res, 503, {
      verified: false,
      message: "Offer verification is temporarily unavailable.",
    });
  }
});

// ======================================================================================================

router.post("/send-offer", async (req, res) => {
  if (!requireDatabase(res)) return;
  return sendOffer(req, res);
});

router.post("/mark-offer-sent", requireAdmin, async (req, res) => {
  if (!requireDatabase(res)) return;
  return markOfferAsSent(req, res);
});

router.get("/email-usage", async (req, res) => {
  try {
    if (!database || !emailQuotaCollection) {
      console.error(
        "EMAIL USAGE ERROR: MongoDB or emailQuotaCollection is not initialized.",
      );

      return sendJson(res, 503, {
        ok: false,
        message:
          "MongoDB is not connected or email usage storage is unavailable.",
      });
    }

    const usage = await getResendUsage();

    return sendJson(res, 200, {
      ok: true,
      usage,
    });
  } catch (error) {
    console.error("EMAIL USAGE ROUTE ERROR:", error);

    return sendJson(res, 500, {
      ok: false,
      message: error?.message || "Could not load email usage.",
    });
  }
});

router.get("/health", (req, res) => {
  return sendJson(res, 200, {
    ok: true,
    database: Boolean(database),
    mongoConnected: Boolean(database),
    emailProvider: EMAIL_PROVIDER,
    timezone: IST,
    timestamp: new Date().toISOString(),
  });
});

// ------------------------------------------------------------

function setOfferSentHook(handler) {
  offerSentHook = typeof handler === "function" ? handler : null;
}

async function getSentOfferByInternId(rawInternId) {
  if (!internsCollection)
    throw new Error("Offer Letter database is not connected.");
  const submittedId = String(rawInternId || "")
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  const match = submittedId.match(/^VLRINT(\d{4})(\d{4,5})$/);
  if (!match) return null;
  const canonical = `VLRINT${match[1]}${match[2].padStart(5, "0")}`;
  const candidateIds = new Set([submittedId, canonical]);
  if (match[2].length === 5 && match[2].startsWith("0"))
    candidateIds.add(`VLRINT${match[1]}${match[2].slice(1)}`);
  const records = await internsCollection
    .find({ internId: { $in: [...candidateIds] } })
    .limit(3)
    .toArray();
  const sent = records.filter(
    (record) =>
      record.offerSent === true &&
      (!record.offerStatus || record.offerStatus === "sent"),
  );
  if (sent.length > 1)
    throw new Error("Multiple sent offer records match this Intern ID.");
  if (!sent.length) return null;
  const record = sent[0];
  return {
    internId: record.internId,
    name: String(record.name || "").trim(),
    email: String(record.email || "")
      .trim()
      .toLowerCase(),
    domain: record.domain || record.position || null,
    badge: String(record.badge || "").trim(),
    startDate: record.startDate || null,
    issueDate: record.issueDate || null,
    duration: record.duration ?? null,
    mode: record.mode || null,
    stipend: record.stipend ?? null,
    offerSent: true,
    offerStatus: record.offerStatus || "sent",
    offerSentAt: record.offerSentAt || null,
    groupSequenceNumber: record.groupSequenceNumber || null,
  };
}

async function getSentOffersByEmails(rawEmails) {
  if (!internsCollection) {
    throw new Error("Offer Letter database is not connected.");
  }

  const emails = [...new Set((Array.isArray(rawEmails) ? rawEmails : [rawEmails])
    .map((value) => String(value || "").trim().toLowerCase())
    .filter((value) => /^\S+@\S+\.\S+$/.test(value)))];
  if (!emails.length) return [];

  const records = await internsCollection
    .find(
      {
        email: { $in: emails },
        offerSent: true,
        $or: [{ offerStatus: "sent" }, { offerStatus: { $exists: false } }],
      },
      {
        collation: { locale: "en", strength: 2 },
        projection: {
          internId: 1, name: 1, email: 1, domain: 1, position: 1, badge: 1,
          startDate: 1, issueDate: 1, duration: 1, mode: 1, stipend: 1,
          groupSequenceNumber: 1, offerSentAt: 1, offerStatus: 1,
        },
      },
    )
    .toArray();

  const grouped = new Map();
  for (const record of records) {
    const key = String(record.email || "").trim().toLowerCase();
    const current = grouped.get(key) || [];
    current.push(record);
    grouped.set(key, current);
  }

  return emails.map((email) => {
    const matches = grouped.get(email) || [];
    if (matches.length > 1) {
      return { email, error: "Multiple sent offer records match this email address." };
    }
    if (!matches.length) return { email, offer: null };

    const record = matches[0];
    return {
      email,
      offer: {
        internId: String(record.internId || "").trim(),
        name: String(record.name || "").trim(),
        email: String(record.email || email).trim().toLowerCase(),
        domain: record.domain || record.position || null,
        badge: String(record.badge || "").trim(),
        startDate: record.startDate || null,
        issueDate: record.issueDate || null,
        duration: record.duration ?? null,
        mode: record.mode || null,
        stipend: record.stipend ?? null,
        groupSequenceNumber: record.groupSequenceNumber || null,
        offerSent: true,
        offerStatus: record.offerStatus || "sent",
        offerSentAt: record.offerSentAt || null,
      },
    };
  });
}

async function getLatestSentOffersByEmails(rawEmails) {
  if (!internsCollection) {
    throw new Error("Offer Letter database is not connected.");
  }

  const emails = [...new Set(
    (Array.isArray(rawEmails) ? rawEmails : [rawEmails])
      .map((value) => String(value || "").trim().toLowerCase())
      .filter((value) => /^\S+@\S+\.\S+$/.test(value)),
  )];
  if (!emails.length) return [];

  const sentFilter = {
    offerSent: true,
    $or: [{ offerStatus: "sent" }, { offerStatus: { $exists: false } }],
  };

  // An email can have historical sent offer records. Choose the newest
  // record deterministically instead of returning a 409 for one recipient.
  const emailMatches = await internsCollection
    .find(
      { ...sentFilter, email: { $in: emails } },
      {
        collation: { locale: "en", strength: 2 },
        projection: { internId: 1, email: 1, offerSentAt: 1, issueDate: 1, updatedAt: 1, createdAt: 1 },
      },
    )
    .sort({ offerSentAt: -1, issueDate: -1, updatedAt: -1, createdAt: -1, _id: -1 })
    .toArray();

  const latestByEmail = new Map();
  for (const record of emailMatches) {
    const key = String(record.email || "").trim().toLowerCase();
    if (key && !latestByEmail.has(key) && record.internId) latestByEmail.set(key, record);
  }

  const emailInternPairs = [...latestByEmail.entries()].map(([email, record]) => ({
    email,
    internId: String(record.internId || "").trim(),
  })).filter((pair) => pair.internId);
  const internMatches = emailInternPairs.length
    ? await internsCollection
        .find(
          {
            offerSent: true,
            $and: [
              { $or: [{ offerStatus: "sent" }, { offerStatus: { $exists: false } }] },
              { $or: emailInternPairs },
            ],
          },
          {
            collation: { locale: "en", strength: 2 },
            projection: {
              internId: 1, name: 1, email: 1, mode: 1, duration: 1,
              offerSentAt: 1, issueDate: 1, updatedAt: 1, createdAt: 1,
            },
          },
        )
        .sort({ offerSentAt: -1, issueDate: -1, updatedAt: -1, createdAt: -1, _id: -1 })
        .toArray()
    : [];

  const latestByEmailAndInternId = new Map();
  for (const record of internMatches) {
    const emailKey = String(record.email || "").trim().toLowerCase();
    const internIdKey = String(record.internId || "").trim();
    const key = `${emailKey}|${internIdKey}`;
    if (emailKey && internIdKey && !latestByEmailAndInternId.has(key)) {
      latestByEmailAndInternId.set(key, record);
    }
  }

  return emails.map((email) => {
    const emailRecord = latestByEmail.get(email);
    if (!emailRecord) return { email, offer: null };

    // Fetch only the allowed personal details using this email's resolved Intern ID.
    const internId = String(emailRecord.internId || "").trim();
    const detail = latestByEmailAndInternId.get(`${email}|${internId}`);
    if (!detail) return { email, offer: null };

    return {
      email,
      offer: {
        email: String(detail.email || email).trim().toLowerCase(),
        name: String(detail.name || "").trim(),
        internId: String(detail.internId || "").trim(),
        mode: detail.mode ?? "",
        duration: detail.duration ?? "",
        offerSent: true,
        offerStatus: "sent",
      },
    };
  });
}

async function getSentOfferByEmail(rawEmail) {
  const result = await getSentOffersByEmails([rawEmail]);
  if (!result.length) return null;
  if (result[0].error) throw new Error(result[0].error);
  return result[0].offer;
}

async function closeOfferMongoDB() {
  if (offerConnection) {
    await offerConnection.close();
    offerConnection = null;
    database = null;
  }
}

module.exports = {
  router,
  connectOfferMongoDB,
  closeOfferMongoDB,
  getSentOfferByInternId,
  getSentOfferByEmail,
  getSentOffersByEmails,
  getLatestSentOffersByEmails,
  setOfferSentHook,
};
