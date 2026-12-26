import { enqueueSessionMail } from "./sessionMail/queue.service.js";
import { ensureSessionMailTemplates } from "./sessionMail/template.service.js";
import { getSessionMailModels } from "../models/sessionMail/index.js";

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

async function enqueueOrRequeueSessionMail(payload) {
  const { MailQueue } = getSessionMailModels();
  const existing = await MailQueue.findOne({ dedupeKey: payload.dedupeKey });

  if (existing?.status === "failed") {
    const retried = await MailQueue.findOneAndUpdate(
      { _id: existing._id, status: "failed" },
      {
        $set: {
          status: "queued",
          attempts: 0,
          availableAt: payload.availableAt,
          recipientEmail: payload.recipientEmail,
          recipientName: payload.recipientName,
          templateData: payload.templateData,
          lastError: "",
          providerApiNumber: null,
          source: payload.source,
        },
        $unset: { lockedAt: "", sentAt: "", providerMessageId: "" },
      },
      { new: true },
    );
    if (retried) return { created: false, requeued: true, queueItem: retried };
  }

  return enqueueSessionMail(payload);
}

/**
 * Enqueue the two post-offer WhatsApp onboarding emails in the existing
 * Session Mail queue. The Cloudflare worker already polls this queue every
 * minute and respects `availableAt`.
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
  const templateData = {
    internName: name,
    recipientName: name,
    internId,
    domain: intern.domain || intern.position || "Internship",
    whatsappLink: safeLink,
    offerSentAt: sentAt.toISOString(),
    supportContext: "offer-letter onboarding and WhatsApp group joining",
  };

  const [immediate, lastCall] = await Promise.all([
    enqueueOrRequeueSessionMail({
      dedupeKey: `offer-onboarding:${internId}:whatsapp-immediate:v1`,
      eventType: "offer_whatsapp_join_immediate",
      templateKey: "offer_whatsapp_join_now",
      internId: null,
      recipientEmail: email,
      recipientName: name,
      templateData,
      source: "automatic",
      availableAt: sentAt,
    }),
    enqueueOrRequeueSessionMail({
      dedupeKey: `offer-onboarding:${internId}:whatsapp-last-call-4h:v1`,
      eventType: "offer_whatsapp_join_last_call",
      templateKey: "offer_whatsapp_last_call",
      internId: null,
      recipientEmail: email,
      recipientName: name,
      templateData,
      source: "automatic",
      availableAt: new Date(sentAt.getTime() + FOUR_HOURS_MS),
    }),
  ]);

  return {
    queued: true,
    immediate: {
      created: immediate.created,
      queueId: String(immediate.queueItem?._id || ""),
      availableAt: immediate.queueItem?.availableAt || sentAt,
    },
    lastCall: {
      created: lastCall.created,
      queueId: String(lastCall.queueItem?._id || ""),
      availableAt: lastCall.queueItem?.availableAt || new Date(sentAt.getTime() + FOUR_HOURS_MS),
    },
  };
}
