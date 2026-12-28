import { enqueueSessionMail } from "./sessionMail/queue.service.js";
import { ensureSessionMailTemplates } from "./sessionMail/template.service.js";
import { getSessionMailModels } from "../models/sessionMail/index.js";

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const SEVEN_HOURS_MS = 7 * 60 * 60 * 1000;
const LEGACY_SCHEDULE_VERSION = "v1";
const CURRENT_SCHEDULE_VERSION = "v2";

function getScheduleDetails(kind, internId, sentAt) {
  if (kind === "immediate") {
    return {
      dedupeKey: `offer-onboarding:${internId}:whatsapp-join-3h:${CURRENT_SCHEDULE_VERSION}`,
      legacyDedupeKey: `offer-onboarding:${internId}:whatsapp-immediate:${LEGACY_SCHEDULE_VERSION}`,
      eventType: "offer_whatsapp_join_immediate",
      templateKey: "offer_whatsapp_join_now",
      availableAt: new Date(sentAt.getTime() + THREE_HOURS_MS),
    };
  }

  return {
    dedupeKey: `offer-onboarding:${internId}:whatsapp-last-call-7h:${CURRENT_SCHEDULE_VERSION}`,
    legacyDedupeKey: `offer-onboarding:${internId}:whatsapp-last-call-4h:${LEGACY_SCHEDULE_VERSION}`,
    eventType: "offer_whatsapp_join_last_call",
    templateKey: "offer_whatsapp_last_call",
    availableAt: new Date(sentAt.getTime() + SEVEN_HOURS_MS),
  };
}

async function queueOrReschedule(payload, legacyDedupeKey) {
  const { MailQueue } = getSessionMailModels();

  const current = await MailQueue.findOne({ dedupeKey: payload.dedupeKey });
  if (current) {
    if (current.status === "failed") {
      const requeued = await MailQueue.findOneAndUpdate(
        { _id: current._id, status: "failed" },
        {
          $set: {
            status: "queued",
            attempts: 0,
            availableAt: payload.availableAt,
            recipientEmail: payload.recipientEmail,
            recipientName: payload.recipientName,
            recipientBadge: payload.recipientBadge || "",
            templateKey: payload.templateKey,
            eventType: payload.eventType,
            templateData: payload.templateData,
            lastError: "",
            providerApiNumber: null,
            source: payload.source,
          },
          $unset: { lockedAt: "", sentAt: "", providerMessageId: "" },
        },
        { new: true },
      );
      if (requeued) {
        return { created: false, requeued: true, queueItem: requeued };
      }
    }

    return { created: false, alreadyHandled: true, queueItem: current };
  }

  // Upgrade any still-pending v1 entry rather than letting its old immediate/+4h
  // schedule race with the new +3h/+7h schedule.
  const legacy = await MailQueue.findOne({ dedupeKey: legacyDedupeKey });
  if (legacy && ["sent", "sending"].includes(legacy.status)) {
    return { created: false, alreadyHandled: true, queueItem: legacy };
  }

  if (legacy && ["queued", "failed"].includes(legacy.status)) {
    const updated = await MailQueue.findOneAndUpdate(
      { _id: legacy._id, status: { $in: ["queued", "failed"] } },
      {
        $set: {
          dedupeKey: payload.dedupeKey,
          eventType: payload.eventType,
          templateKey: payload.templateKey,
          status: "queued",
          attempts: 0,
          availableAt: payload.availableAt,
          recipientEmail: payload.recipientEmail,
          recipientName: payload.recipientName,
          recipientBadge: payload.recipientBadge || "",
          templateData: payload.templateData,
          lastError: "",
          providerApiNumber: null,
          source: payload.source,
        },
        $unset: { lockedAt: "", sentAt: "", providerMessageId: "" },
      },
      { new: true },
    );

    if (updated) {
      return { created: false, requeued: true, queueItem: updated };
    }
  }

  return enqueueSessionMail(payload);
}

/**
 * One-time/idempotent upgrade for onboarding reminders already waiting in the
 * Session Mail queue. Sent and actively-sending entries are never touched.
 */
export async function reschedulePendingOfferOnboardingReminders() {
  const { MailQueue } = getSessionMailModels();
  const legacyItems = await MailQueue.find({
    dedupeKey: /^offer-onboarding:.+:whatsapp-(?:immediate|last-call-4h):v1$/,
    status: { $in: ["queued", "failed"] },
  }).lean();

  let rescheduled = 0;
  let duplicatesRemoved = 0;

  for (const item of legacyItems) {
    const parts = String(item.dedupeKey || "").split(":");
    const internId = String(item.templateData?.internId || parts[1] || "").trim().toUpperCase();
    if (!internId) continue;

    const kind = item.dedupeKey.includes(":whatsapp-immediate:")
      ? "immediate"
      : "lastCall";
    const sentAtValue = item.templateData?.offerSentAt || item.createdAt;
    const sentAt = new Date(sentAtValue);
    if (Number.isNaN(sentAt.getTime())) continue;

    const schedule = getScheduleDetails(kind, internId, sentAt);
    const alreadyUpgraded = await MailQueue.findOne({ dedupeKey: schedule.dedupeKey }).lean();

    if (alreadyUpgraded) {
      const removed = await MailQueue.deleteOne({ _id: item._id, status: { $in: ["queued", "failed"] } });
      if (removed.deletedCount) duplicatesRemoved += 1;
      continue;
    }

    const changed = await MailQueue.updateOne(
      { _id: item._id, status: { $in: ["queued", "failed"] } },
      {
        $set: {
          dedupeKey: schedule.dedupeKey,
          eventType: schedule.eventType,
          templateKey: schedule.templateKey,
          status: "queued",
          attempts: 0,
          availableAt: schedule.availableAt,
          lastError: "",
          providerApiNumber: null,
          recipientBadge: String(item.recipientBadge || item.templateData?.badge || "").trim(),
        },
        $unset: { lockedAt: "", sentAt: "", providerMessageId: "" },
      },
    );
    if (changed.modifiedCount) rescheduled += 1;
  }

  // These two known renderer/validation failures happen before the Brevo fetch,
  // so no provider submission was accepted. Safely requeue only those failed
  // onboarding reminders after deploying the renderer fix. Other failures are
  // left untouched for administrator review.
  const preflightRetry = await MailQueue.updateMany(
    {
      templateKey: {
        $in: ["offer_whatsapp_join_now", "offer_whatsapp_last_call"],
      },
      status: "failed",
      lastError: {
        $regex:
          "isOfferOnboardingEmail is not defined|Session progress rendering failed",
        $options: "i",
      },
    },
    {
      $set: {
        status: "queued",
        attempts: 0,
        availableAt: new Date(),
        lastError: "",
        providerApiNumber: null,
      },
      $unset: { lockedAt: "", sentAt: "", providerMessageId: "" },
    },
  );

  return {
    scanned: legacyItems.length,
    rescheduled,
    duplicatesRemoved,
    requeuedPreflightFailures: Number(
      preflightRetry.modifiedCount ?? preflightRetry.nModified ?? 0,
    ),
  };
}

/**
 * Queue the first WhatsApp invitation reminder 3 hours after the successful
 * offer send, followed by the final reminder 7 hours after that same send.
 * Both timings are measured from offerSentAt, not from one another.
 */
export async function enqueueOfferOnboardingReminders({ intern, whatsappLink }) {
  const email = String(intern?.email || "").trim().toLowerCase();
  const internId = String(intern?.internId || "").trim().toUpperCase();
  const name = String(intern?.name || "").trim();
  const safeLink = String(whatsappLink || "").trim();

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error("A valid intern email is required to queue onboarding reminders.");
  }
  if (!internId || !name || !safeLink.startsWith("https://chat.whatsapp.com/")) {
    throw new Error("The sent offer is missing the intern ID, name or assigned WhatsApp group link.");
  }

  const { EmailTemplate } = getSessionMailModels();
  await ensureSessionMailTemplates(EmailTemplate);

  const sentAt = intern.offerSentAt ? new Date(intern.offerSentAt) : new Date();
  if (Number.isNaN(sentAt.getTime())) {
    throw new Error("The original offer-send timestamp is invalid.");
  }

  const templateData = {
    internName: name,
    recipientName: name,
    badge: String(intern.badge || "").trim(),
    internId,
    domain: intern.domain || intern.position || "Internship",
    whatsappLink: safeLink,
    offerSentAt: sentAt.toISOString(),
    supportContext: "offer-letter onboarding and WhatsApp group joining",
  };

  const makePayload = (kind) => {
    const schedule = getScheduleDetails(kind, internId, sentAt);
    return {
      dedupeKey: schedule.dedupeKey,
      eventType: schedule.eventType,
      templateKey: schedule.templateKey,
      internId: null,
      recipientEmail: email,
      recipientName: name,
      recipientBadge: String(intern.badge || "").trim(),
      templateData,
      source: "automatic",
      availableAt: schedule.availableAt,
    };
  };

  const firstPayload = makePayload("immediate");
  const lastPayload = makePayload("lastCall");
  const [firstReminder, lastCall] = await Promise.all([
    queueOrReschedule(
      firstPayload,
      getScheduleDetails("immediate", internId, sentAt).legacyDedupeKey,
    ),
    queueOrReschedule(
      lastPayload,
      getScheduleDetails("lastCall", internId, sentAt).legacyDedupeKey,
    ),
  ]);

  return {
    queued: true,
    schedule: {
      offerSentAt: sentAt,
      firstReminderAt: firstPayload.availableAt,
      lastCallAt: lastPayload.availableAt,
      firstDelayHours: 3,
      lastCallDelayHours: 7,
    },
    immediate: {
      created: firstReminder.created,
      requeued: Boolean(firstReminder.requeued),
      alreadyHandled: Boolean(firstReminder.alreadyHandled),
      queueId: String(firstReminder.queueItem?._id || ""),
      availableAt: firstReminder.queueItem?.availableAt || firstPayload.availableAt,
    },
    lastCall: {
      created: lastCall.created,
      requeued: Boolean(lastCall.requeued),
      alreadyHandled: Boolean(lastCall.alreadyHandled),
      queueId: String(lastCall.queueItem?._id || ""),
      availableAt: lastCall.queueItem?.availableAt || lastPayload.availableAt,
    },
  };
}
