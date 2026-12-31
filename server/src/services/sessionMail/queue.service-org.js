import { getSessionMailModels } from "../../models/sessionMail/index.js";

import {
  SESSION_MAIL_DAILY_LIMIT,
  SESSION_MAIL_TIME_ZONE,
  SESSION_MAIL_MAX_ATTEMPTS,
  SESSION_MAIL_LOCK_TIMEOUT_MS,
  SESSION_MAIL_DEFAULT_BATCH_SIZE,
  SESSION_MAIL_ROTATION_COUNTER_ID,
  SESSION_MAIL_WORKER_AUDIT_EMAIL,
} from "./constants.js";

import { sendBrevoEmail } from "./provider.service.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function getISTDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SESSION_MAIL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * The quota day begins at 05:35 IST, not at midnight.
 * Shifting the timestamp by 5h35m before making the date key
 * gives the correct period before and after the reset.
 */
export function getSessionMailQuotaDateKey(now = new Date()) {
  const resetOffsetMs = (5 * 60 + 35) * 60 * 1000;

  return getISTDateKey(new Date(now.getTime() - resetOffsetMs));
}

export async function enqueueSessionMail({
  dedupeKey,
  eventType,
  templateKey,
  internId = null,
  recipientEmail,
  recipientName = "",
  recipientBadge = "",
  templateData = {},
  source = "automatic",
  availableAt = new Date(),
}) {
  const { MailQueue } = getSessionMailModels();

  const key = String(dedupeKey || "").trim();
  const normalizedEmail = cleanEmail(recipientEmail);

  if (!EMAIL_RE.test(normalizedEmail)) {
    throw new Error("The queued email recipient is not valid.");
  }

  if (!key || !eventType || !templateKey) {
    throw new Error("dedupeKey, eventType and templateKey are required.");
  }

  if (key.length > 300) {
    throw new Error("The email deduplication key is too long.");
  }

  const existing = await MailQueue.findOne({
    dedupeKey: key,
  });

  if (existing) {
    return {
      created: false,
      queueItem: existing,
    };
  }

  try {
    const queueItem = await MailQueue.create({
      dedupeKey: key,
      eventType: String(eventType),
      templateKey: String(templateKey),
      internId,
      recipientEmail: normalizedEmail,
      recipientName: String(recipientName || "").slice(0, 160),
      recipientBadge: String(recipientBadge || "").trim().slice(0, 7),
      templateData:
        templateData && typeof templateData === "object" ? templateData : {},
      status: "queued",
      attempts: 0,
      availableAt,
      source,
    });

    return {
      created: true,
      queueItem,
    };
  } catch (error) {
    if (error?.code === 11000) {
      const concurrentItem = await MailQueue.findOne({
        dedupeKey: key,
      });

      return {
        created: false,
        queueItem: concurrentItem,
      };
    }

    throw error;
  }
}

async function writeWorkerAudit({ action, queueItem, metadata = {} }) {
  try {
    const { AuditLog } = getSessionMailModels();

    await AuditLog.create({
      actorId: null,
      actorEmail: SESSION_MAIL_WORKER_AUDIT_EMAIL,
      action,
      targetType: "queue",
      targetId: String(queueItem?._id || ""),
      metadata,
      ipAddress: "cloudflare-worker",
    });
  } catch (error) {
    // Audit failure must not turn a successfully sent email into a retry.
    console.error(
      "[SessionMailQueue] Audit write failed:",
      error?.message || error,
    );
  }
}


async function syncProjectAssignmentState(queueItem, status, details = {}) {
  const assignmentId = queueItem?.templateData?.assignmentId;
  if (!assignmentId) return;
  try {
    const mongoose = (await import("mongoose")).default;
    if (!mongoose.isValidObjectId(String(assignmentId))) return;
    const { getProjectModels } = await import("../../models/sessionMail/project.models.js");
    const { ProjectAssignment } = getProjectModels();
    if (queueItem.eventType === "project_reminder") {
      await ProjectAssignment.updateOne(
        { _id: assignmentId },
        { $set: { reminderStatus: status === "sent" ? "sent" : status === "failed" ? "failed" : "queued", ...(details.error ? { lastError: String(details.error).slice(0, 1000) } : {}) } },
      );
    } else if (queueItem.eventType === "project_assignment") {
      await ProjectAssignment.updateOne(
        { _id: assignmentId },
        { $set: { status, ...(status === "sent" ? { sentAt: details.sentAt || new Date(), lastError: "" } : {}), ...(details.error ? { lastError: String(details.error).slice(0, 1000) } : {}) } },
      );
    }
  } catch (error) {
    console.error("[ProjectAssignment] Could not synchronize queue state:", error?.message || error);
  }
}

async function claimNextQueueItem(now) {
  const { MailQueue } = getSessionMailModels();

  const staleLockBefore = new Date(
    now.getTime() - SESSION_MAIL_LOCK_TIMEOUT_MS,
  );

  return MailQueue.findOneAndUpdate(
    {
      $or: [
        {
          status: "queued",
          availableAt: { $lte: now },
        },
        {
          status: "sending",
          lockedAt: { $lt: staleLockBefore },
        },
      ],
    },

    {
      $set: {
        status: "sending",
        lockedAt: now,
        lastError: "",
      },

      $inc: {
        attempts: 1,
      },
    },

    {
      new: true,
      sort: {
        availableAt: 1,
        createdAt: 1,
      },
    },
  );
}

async function reserveApiSlot(apiNumber, quotaDateKey, now) {
  const { BrevoApi } = getSessionMailModels();

  const selectCredentials = (query) => query.select("+encryptedApiKey");

  // First reserve one of the remaining slots in the current quota period.
  let api = await selectCredentials(
    BrevoApi.findOneAndUpdate(
      {
        apiNumber,
        isActive: true,
        "dailyUsage.dateKey": quotaDateKey,
        "dailyUsage.count": {
          $lt: SESSION_MAIL_DAILY_LIMIT,
        },
      },

      {
        $inc: {
          "dailyUsage.count": 1,
        },

        $set: {
          lastUsedAt: now,
        },
      },

      {
        new: true,
      },
    ),
  );

  if (api) return api;

  // If this API still has yesterday's quota date, start the new period at 1.
  api = await selectCredentials(
    BrevoApi.findOneAndUpdate(
      {
        apiNumber,
        isActive: true,
        "dailyUsage.dateKey": {
          $ne: quotaDateKey,
        },
      },

      {
        $set: {
          "dailyUsage.dateKey": quotaDateKey,
          "dailyUsage.count": 1,
          lastUsedAt: now,
        },
      },

      {
        new: true,
      },
    ),
  );

  if (api) return api;

  // Another request may have reset the period a moment earlier.
  return selectCredentials(
    BrevoApi.findOneAndUpdate(
      {
        apiNumber,
        isActive: true,
        "dailyUsage.dateKey": quotaDateKey,
        "dailyUsage.count": {
          $lt: SESSION_MAIL_DAILY_LIMIT,
        },
      },

      {
        $inc: {
          "dailyUsage.count": 1,
        },

        $set: {
          lastUsedAt: now,
        },
      },

      {
        new: true,
      },
    ),
  );
}

async function reserveNextAvailableApi(now) {
  const { BrevoApi } = getSessionMailModels();

  const activeApis = await BrevoApi.find({
    isActive: true,
  })
    .select("apiNumber")
    .sort({ apiNumber: 1 })
    .lean();

  if (!activeApis.length) {
    return {
      api: null,
      reason: "NO_ACTIVE_API",
    };
  }

  const quotaDateKey = getSessionMailQuotaDateKey(now);

  // Fill API 1 first, then API 2, API 3, etc.
  // The first API with an available slot receives the message.
  for (const item of activeApis) {
    const api = await reserveApiSlot(item.apiNumber, quotaDateKey, now);

    if (api) {
      return {
        api,
        reason: "",
        quotaDateKey,
      };
    }
  }

  return {
    api: null,
    reason: "ALL_APIS_AT_DAILY_LIMIT",
    quotaDateKey,
  };
}

async function releaseApiSlot(apiNumber, quotaDateKey) {
  const { BrevoApi } = getSessionMailModels();

  await BrevoApi.updateOne(
    {
      apiNumber,
      "dailyUsage.dateKey": quotaDateKey,
      "dailyUsage.count": { $gt: 0 },
    },

    {
      $inc: {
        "dailyUsage.count": -1,
      },
    },
  );
}

async function requeueItem(queueItem, { errorMessage, availableAt }) {
  const { MailQueue } = getSessionMailModels();

  await MailQueue.updateOne(
    {
      _id: queueItem._id,
      status: "sending",
    },

    {
      $set: {
        status: "queued",
        lockedAt: null,
        availableAt: availableAt || new Date(),
        lastError: String(errorMessage || "Delivery is waiting.").slice(
          0,
          3000,
        ),
      },
    },
  );
}

async function failItem(queueItem, errorMessage) {
  const { MailQueue } = getSessionMailModels();

  await MailQueue.updateOne(
    {
      _id: queueItem._id,
      status: "sending",
    },

    {
      $set: {
        status: "failed",
        lockedAt: null,
        lastError: String(errorMessage || "Email delivery failed.").slice(
          0,
          3000,
        ),
      },
    },
  );

  await syncProjectAssignmentState(queueItem, "failed", { error: errorMessage });

  await writeWorkerAudit({
    action: "SESSION_MAIL_DELIVERY_FAILED",
    queueItem,
    metadata: {
      templateKey: queueItem.templateKey,
      recipientEmail: queueItem.recipientEmail,
      attempts: queueItem.attempts,
      error: String(errorMessage || "").slice(0, 500),
    },
  });
}

function isPermanentProviderError(error) {
  return [400, 401, 403, 404, 422].includes(Number(error?.statusCode || 0));
}

async function processOneQueueItem(queueItem, now) {
  const { EmailTemplate, MailQueue } = getSessionMailModels();

  const isCustomMailQueueItem = [
    "custom_mail",
    "custom_mail_test",
    "custom_mail_reminder",
  ].includes(queueItem.eventType);
  const customTemplateSnapshot = queueItem.templateData?.customTemplateSnapshot;
  const template = isCustomMailQueueItem &&
    customTemplateSnapshot?.templateKey === queueItem.templateKey &&
    customTemplateSnapshot?.isActive !== false
      ? { ...customTemplateSnapshot, isActive: true }
      : await EmailTemplate.findOne({
          templateKey: queueItem.templateKey,
          isActive: true,
        }).lean();

  if (!template) {
    await failItem(
      queueItem,
      `Template "${queueItem.templateKey}" is missing or inactive.`,
    );

    return {
      outcome: "failed",
    };
  }

  const reservation = await reserveNextAvailableApi(now);

  if (!reservation.api) {
    await requeueItem(queueItem, {
      errorMessage:
        reservation.reason === "NO_ACTIVE_API"
          ? "No active Brevo API is configured. This email is waiting in the queue."
          : "All active Brevo APIs have reached the 280-message operating threshold. Waiting for the 05:35 IST reset.",
      availableAt: now,
    });

    return {
      outcome: "waiting",
      reason: reservation.reason,
    };
  }

  const api = reservation.api;

  try {
    const delivery = await sendBrevoEmail({
      api,
      queueItem,
      template,
    });

    const updated = await MailQueue.findOneAndUpdate(
      {
        _id: queueItem._id,
        status: "sending",
      },

      {
        $set: {
          status: "sent",
          lockedAt: null,
          sentAt: new Date(),
          providerApiNumber: api.apiNumber,
          providerMessageId: delivery.messageId,
          lastError: "",
        },
      },

      {
        new: true,
      },
    );

    await writeWorkerAudit({
      action: "SESSION_MAIL_SENT",
      queueItem,
      metadata: {
        templateKey: queueItem.templateKey,
        recipientEmail: queueItem.recipientEmail,
        providerApiNumber: api.apiNumber,
        providerMessageId: delivery.messageId,
      },
    });

    await syncProjectAssignmentState(queueItem, "sent", { sentAt: updated?.sentAt || new Date() });

    // A custom-mail follow-up is created only after Brevo accepted the first
    // message. Its schedule is anchored to the successful delivery time.
    if (queueItem.eventType === "custom_mail") {
      const reminderTemplateKey = String(queueItem.templateData?.reminderTemplateKey || "").trim();
      if (reminderTemplateKey) {
        try {
          const sentAt = updated?.sentAt || new Date();
          const campaignId = String(queueItem.campaignId || queueItem.templateData?.campaignId || "");
          const reminder = await enqueueSessionMail({
            dedupeKey: `custom-mail-reminder:${campaignId}:${String(queueItem._id)}`,
            eventType: "custom_mail_reminder",
            templateKey: reminderTemplateKey,
            campaignId,
            internId: queueItem.internId || null,
            recipientEmail: queueItem.recipientEmail,
            recipientName: queueItem.recipientName || "Applicant",
            recipientBadge: queueItem.recipientBadge || "",
            source: "admin",
            availableAt: new Date(sentAt.getTime() + 90 * 60 * 1000),
            templateData: {
              internName: queueItem.templateData?.internName || queueItem.recipientName || "Applicant",
              internId: queueItem.templateData?.internId || "",
              domain: queueItem.templateData?.domain || "",
              groupName: queueItem.templateData?.groupName || "",
              badge: queueItem.templateData?.badge || queueItem.recipientBadge || "",
              startDate: queueItem.templateData?.startDate || "",
              duration: queueItem.templateData?.duration || "",
              mode: queueItem.templateData?.mode || "",
              stipend: queueItem.templateData?.stipend || "",
              campaignId,
              originalSubject: queueItem.templateData?.customEmailSubject || "",
              senderName: queueItem.templateData?.senderName || "",
              isCustomMailReminder: true,
              recipientMatchedOffer: queueItem.templateData?.recipientMatchedOffer === true,
              customTemplateSnapshot: queueItem.templateData?.reminderTemplateSnapshot || null,
            },
          });
          await MailQueue.updateOne(
            { _id: queueItem._id },
            { $set: { reminderQueueId: String(reminder.queueItem?._id || ""), reminderScheduledAt: sentAt } },
          );
        } catch (reminderError) {
          console.error("[CustomMail] Could not schedule 90-minute reminder:", reminderError?.message || reminderError);
        }
      }
    }

    // Schedule the four-hour project reminder only after the initial assignment
    // email has been accepted by Brevo. Resend/reminder events never recurse.
    if (queueItem.eventType === "project_assignment") {
      try {
        const { scheduleProjectReminderAfterSend } = await import("../projectAssigner.service.js");
        await scheduleProjectReminderAfterSend(queueItem, updated?.sentAt || new Date());
      } catch (error) {
        console.error("[ProjectAssignment] Reminder scheduling failed:", error?.message || error);
      }
    }

    return {
      outcome: updated ? "sent" : "sent_update_missing",
      apiNumber: api.apiNumber,
    };
  } catch (error) {
    const statusCode = Number(error?.statusCode || 0);
    const errorMessage = error?.message || "Unknown Brevo delivery error.";

    // A provider 429 response did not accept this message, so release the
    // reserved local slot and let the next Worker tick rotate to another API.
    if (statusCode === 429 && reservation.quotaDateKey) {
      await releaseApiSlot(api.apiNumber, reservation.quotaDateKey);
    }

    const permanent =
      isPermanentProviderError(error) || error?.code === "BREVO_TIMEOUT";
    const attemptsExhausted =
      Number(queueItem.attempts || 0) >= SESSION_MAIL_MAX_ATTEMPTS;

    if (permanent || attemptsExhausted) {
      await failItem(queueItem, errorMessage);

      return {
        outcome: "failed",
        apiNumber: api.apiNumber,
      };
    }

    const delayMinutes =
      statusCode === 429
        ? 2
        : Math.min(30, 2 ** Math.max(0, Number(queueItem.attempts || 1)));

    await requeueItem(queueItem, {
      errorMessage,
      availableAt: new Date(now.getTime() + delayMinutes * 60 * 1000),
    });

    return {
      outcome: "retry",
      apiNumber: api.apiNumber,
    };
  }
}

async function recoverCustomMailReminders({ limit = 25 } = {}) {
  const { MailQueue } = getSessionMailModels();
  const pending = await MailQueue.find({
    eventType: "custom_mail",
    status: "sent",
    "templateData.reminderTemplateKey": { $exists: true, $ne: "" },
    $or: [{ reminderQueueId: "" }, { reminderQueueId: { $exists: false } }],
  })
    .sort({ sentAt: 1 })
    .limit(Math.min(100, Math.max(1, Number(limit) || 25)))
    .lean();

  let scheduled = 0;
  for (const queueItem of pending) {
    try {
      const reminderTemplateKey = String(queueItem.templateData?.reminderTemplateKey || "").trim();
      if (!reminderTemplateKey || !queueItem.sentAt) continue;
      const campaignId = String(queueItem.campaignId || queueItem.templateData?.campaignId || "");
      const reminder = await enqueueSessionMail({
        dedupeKey: `custom-mail-reminder:${campaignId}:${String(queueItem._id)}`,
        eventType: "custom_mail_reminder",
        templateKey: reminderTemplateKey,
        campaignId,
        internId: queueItem.internId || null,
        recipientEmail: queueItem.recipientEmail,
        recipientName: queueItem.recipientName || "Applicant",
        recipientBadge: queueItem.recipientBadge || "",
        source: "admin",
        availableAt: new Date(new Date(queueItem.sentAt).getTime() + 90 * 60 * 1000),
        templateData: {
          internName: queueItem.templateData?.internName || queueItem.recipientName || "Applicant",
          internId: queueItem.templateData?.internId || "",
          domain: queueItem.templateData?.domain || "",
          groupName: queueItem.templateData?.groupName || "",
          badge: queueItem.templateData?.badge || queueItem.recipientBadge || "",
          startDate: queueItem.templateData?.startDate || "",
          duration: queueItem.templateData?.duration || "",
          mode: queueItem.templateData?.mode || "",
          stipend: queueItem.templateData?.stipend || "",
          campaignId,
          originalSubject: queueItem.templateData?.customEmailSubject || "",
          senderName: queueItem.templateData?.senderName || "",
          isCustomMailReminder: true,
          recipientMatchedOffer: queueItem.templateData?.recipientMatchedOffer === true,
          customTemplateSnapshot: queueItem.templateData?.reminderTemplateSnapshot || null,
        },
      });
      await MailQueue.updateOne(
        { _id: queueItem._id, $or: [{ reminderQueueId: "" }, { reminderQueueId: { $exists: false } }] },
        { $set: { reminderQueueId: String(reminder.queueItem?._id || ""), reminderScheduledAt: queueItem.sentAt } },
      );
      scheduled += 1;
    } catch (error) {
      console.error("[CustomMail] Reminder recovery failed:", error?.message || error);
    }
  }
  return { scanned: pending.length, scheduled };
}

/**
 * Processes the oldest due messages first.
 *
 * The queue processor stops when all APIs are at the daily threshold.
 * The oldest queued item remains queued and is selected first after reset.
 */
export async function runSessionMailQueueProcessor({
  now = new Date(),
  maxMessages = SESSION_MAIL_DEFAULT_BATCH_SIZE,
} = {}) {
  const batchSize = Math.min(
    25,
    Math.max(1, Number(maxMessages) || SESSION_MAIL_DEFAULT_BATCH_SIZE),
  );

  const summary = {
    scanned: 0,
    sent: 0,
    failed: 0,
    retried: 0,
    waiting: 0,
    stoppedForQuota: false,
    stoppedForNoApi: false,
    projectRemindersRecovered: 0,
    customMailRemindersRecovered: 0,
  };

  try {
    const recoveredCustom = await recoverCustomMailReminders({ limit: 25 });
    summary.customMailRemindersRecovered = recoveredCustom.scheduled;
  } catch (error) {
    console.error("[CustomMail] Reminder recovery sweep failed:", error?.message || error);
  }

  // Recover four-hour reminders if the original send succeeded but a transient
  // database/queue issue prevented its reminder from being enqueued.
  try {
    const { ensurePendingProjectReminders } = await import("../projectAssigner.service.js");
    const recovered = await ensurePendingProjectReminders({ limit: 25 });
    summary.projectRemindersRecovered = recovered.scheduled;
  } catch (error) {
    console.error("[ProjectAssignment] Pending reminder recovery failed:", error?.message || error);
  }

  for (let index = 0; index < batchSize; index += 1) {
    const queueItem = await claimNextQueueItem(now);

    if (!queueItem) break;

    summary.scanned += 1;

    try {
      const result = await processOneQueueItem(queueItem, now);

      if (result.outcome === "sent") {
        summary.sent += 1;
      } else if (result.outcome === "failed") {
        summary.failed += 1;
      } else if (result.outcome === "retry") {
        summary.retried += 1;
      } else if (result.outcome === "waiting") {
        summary.waiting += 1;

        if (result.reason === "NO_ACTIVE_API") {
          summary.stoppedForNoApi = true;
        } else {
          summary.stoppedForQuota = true;
        }

        // Do not repeatedly claim the same oldest queue item during this run.
        break;
      }
    } catch (error) {
      console.error("[SessionMailQueue] Queue item processing failed:", {
        queueId: String(queueItem._id),
        message: error?.message || String(error),
      });

      const attemptsExhausted =
        Number(queueItem.attempts || 0) >= SESSION_MAIL_MAX_ATTEMPTS;

      if (attemptsExhausted) {
        await failItem(
          queueItem,
          error?.message || "Unexpected queue processing error.",
        );

        summary.failed += 1;
      } else {
        const delayMinutes = Math.min(
          30,
          2 ** Math.max(0, Number(queueItem.attempts || 1)),
        );

        await requeueItem(queueItem, {
          errorMessage: error?.message || "Unexpected queue processing error.",
          availableAt: new Date(now.getTime() + delayMinutes * 60 * 1000),
        });

        summary.retried += 1;
      }
    }
  }

  if (summary.scanned || summary.waiting) {
    console.info("[SessionMailQueue] Worker cycle completed:", summary);
  }

  return summary;
}
