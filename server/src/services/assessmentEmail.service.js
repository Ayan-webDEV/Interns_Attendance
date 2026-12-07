import AppSettings from "../models/AppSettings.js";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const ROTATION_SETTINGS_KEY = "assessment-email-rotation";
const ACCOUNT_DAILY_LIMIT = 298;
const TIME_ZONE = "Asia/Kolkata";

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const getAccountConfig = (accountNumber) => {
  const prefix = `AssessmentBrevo${accountNumber}`;
  return {
    accountNumber,
    apiKey: getRequiredEnv(`${prefix}_API_KEY`),
    senderName: getRequiredEnv(`${prefix}_SENDER_NAME`),
    senderEmail: getRequiredEnv(`${prefix}_SENDER_EMAIL`),
    replyTo: process.env[`${prefix}_REPLY_TO`]?.trim() || "",
  };
};

const escapeHtml = (value = "") =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

const getIndiaDateTimeParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const dateKeyFromParts = ({ year, month, day }) =>
  `${year}-${month}-${day}`;

const previousDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}-${String(previous.getUTCDate()).padStart(2, "0")}`;
};

const nextDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
};

/**
 * A counter cycle starts at 05:31 IST and ends immediately before 05:31 IST
 * on the following calendar day.
 */
const getCurrentCycleKey = (date = new Date()) => {
  const parts = getIndiaDateTimeParts(date);
  const today = dateKeyFromParts(parts);
  const minutesSinceMidnight = Number(parts.hour) * 60 + Number(parts.minute);

  return minutesSinceMidnight >= 5 * 60 + 31 ? today : previousDateKey(today);
};

const getNextResetAt = (cycleKey) => {
  const nextDay = nextDateKey(cycleKey);
  const [year, month, day] = nextDay.split("-").map(Number);

  // 05:31 Asia/Kolkata is 00:01 UTC.
  return new Date(Date.UTC(year, month - 1, day, 0, 1, 0, 0));
};

let ensuredCycleKey = null;
let cycleEnsureQueue = Promise.resolve();

const ensureCycleState = (cycleKey) => {
  if (ensuredCycleKey === cycleKey) return Promise.resolve();

  // Serialize the one-time-per-cycle initialization within this process.
  // MongoDB's conditional update still protects against multiple instances.
  const operation = cycleEnsureQueue.catch(() => {}).then(async () => {
    if (ensuredCycleKey === cycleKey) return;

    const initialValue = {
      cycleKey,
      brevo1Count: 0,
      brevo2Count: 0,
    };

    try {
      await AppSettings.updateOne(
        { key: ROTATION_SETTINGS_KEY },
        { $setOnInsert: { value: initialValue } },
        { upsert: true },
      );
    } catch (error) {
      // A concurrent backend instance may have created this unique row first.
      if (error?.code !== 11000) throw error;
    }

    // This conditional reset is atomic. Only the first request/scheduler
    // refresh after 05:31 IST changes the stored cycle counters.
    await AppSettings.updateOne(
      {
        key: ROTATION_SETTINGS_KEY,
        "value.cycleKey": { $ne: cycleKey },
      },
      { $set: { value: initialValue } },
    );

    ensuredCycleKey = cycleKey;
  });

  cycleEnsureQueue = operation;
  return operation;
};

const reserveAccountSlot = async (accountNumber, cycleKey) => {
  const countField = `value.brevo${accountNumber}Count`;

  return AppSettings.findOneAndUpdate(
    {
      key: ROTATION_SETTINGS_KEY,
      "value.cycleKey": cycleKey,
      [countField]: { $lt: ACCOUNT_DAILY_LIMIT },
    },
    { $inc: { [countField]: 1 } },
    { new: true },
  ).lean();
};

const releaseRejectedSlot = async (accountNumber, cycleKey) => {
  const countField = `value.brevo${accountNumber}Count`;

  await AppSettings.updateOne(
    {
      key: ROTATION_SETTINGS_KEY,
      "value.cycleKey": cycleKey,
      [countField]: { $gt: 0 },
    },
    { $inc: { [countField]: -1 } },
  );
};

const reserveAssessmentSender = async () => {
  // Validate both configurations before reserving a slot, so a missing
  // fallback account cannot leave the platform half-configured.
  const accounts = {
    1: getAccountConfig(1),
    2: getAccountConfig(2),
  };
  const cycleKey = getCurrentCycleKey();

  await ensureCycleState(cycleKey);

  const firstAccountReservation = await reserveAccountSlot(1, cycleKey);
  if (firstAccountReservation) {
    return { account: accounts[1], cycleKey };
  }

  const secondAccountReservation = await reserveAccountSlot(2, cycleKey);
  if (secondAccountReservation) {
    return { account: accounts[2], cycleKey };
  }

  const state = await AppSettings.findOne({ key: ROTATION_SETTINGS_KEY })
    .select("value")
    .lean();

  const retryAt = getNextResetAt(cycleKey);
  const error = new Error(
    `Assessment emails are paused. The email window reopens at 5:31 AM IST (${retryAt.toLocaleDateString("en-IN", { timeZone: TIME_ZONE })}).`,
  );
  error.code = "ASSESSMENT_EMAIL_COOLDOWN";
  error.statusCode = 429;
  error.retryAt = retryAt.toISOString();
  error.cooldown = {
    brevo1Count: Number(state?.value?.brevo1Count || 0),
    brevo2Count: Number(state?.value?.brevo2Count || 0),
    dailyLimitPerAccount: ACCOUNT_DAILY_LIMIT,
    retryAt: retryAt.toISOString(),
    timeZone: TIME_ZONE,
  };
  throw error;
};


let rotationResetTimer = null;

/**
 * Keep the persisted counters aligned with the 05:31 IST daily boundary even
 * during periods with no incoming assessment requests. The request path also
 * calls ensureCycleState(), so cold starts and sleeping hosts remain safe.
 */
export const startAssessmentEmailRotationScheduler = () => {
  if (rotationResetTimer) return;

  const refreshCycle = async () => {
    try {
      await ensureCycleState(getCurrentCycleKey());
    } catch (error) {
      console.error("[AssessmentEmail] Daily counter refresh failed:", error?.message || error);
    }
  };

  void refreshCycle();
  rotationResetTimer = setInterval(refreshCycle, 15 * 1000);
  rotationResetTimer.unref?.();
};

export const stopAssessmentEmailRotationScheduler = () => {
  if (!rotationResetTimer) return;
  clearInterval(rotationResetTimer);
  rotationResetTimer = null;
};

const buildAssessmentEmail = ({ internName, internId, domainLabel, downloadUrl }) => {
  const safeName = escapeHtml(internName);
  const safeInternId = escapeHtml(internId);
  const safeDomain = escapeHtml(domainLabel);
  const safeUrl = escapeHtml(downloadUrl);

  const textContent = [
    `Hello ${internName},`,
    "",
    `Your VELOOP ${domainLabel} assessment is ready.`,
    `Intern ID: ${internId}`,
    `Name: ${internName}`,
    "",
    "How to complete your assessment:",
    "1. Open the assessment using the download button/link in this email.",
    "2. Read all instructions and complete the tasks for your domain.",
    "3. Submit your completed assessment in your official internship WhatsApp group as a .pdf or .docx file.",
    "",
    "Submission deadline: 5:00 PM.",
    "Please ask the admin on the official WhatsApp communication channel to confirm the applicable submission date. No date is specified in this email.",
    "",
    `Assessment download: ${downloadUrl}`,
    "",
    "Regards,",
    "VELOOP Team",
  ].join("\n");

  const htmlContent = `
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Your ${safeDomain} Assessment</title>
</head>
<body style="margin:0;padding:0;background:#f3f5fb;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5fb;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:30px 34px;background:#171b2d;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:2px;font-weight:700;color:#bfc8e8;">VELOOP REWARDS</div>
          <h1 style="margin:18px 0 8px;font-size:25px;line-height:1.3;">Your assessment is ready</h1>
          <p style="margin:0;color:#d8def0;font-size:14px;line-height:1.6;">Internship assessment · ${safeDomain}</p>
        </td></tr>
        <tr><td style="padding:32px 34px;">
          <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">Hello <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 22px;font-size:14px;line-height:1.8;color:#4b5568;">Your <strong>${safeDomain}</strong> assessment is ready. Please review the assessment carefully and complete the tasks according to the instructions provided in the file.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:#f5f7fc;border:1px solid #e5e9f2;border-radius:12px;">
            <tr><td style="padding:16px 18px;">
              <div style="font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#737f95;">Intern ID</div>
              <div style="margin:5px 0 12px;font-size:17px;font-weight:700;color:#202b46;">${safeInternId}</div>
              <div style="font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#737f95;">Domain</div>
              <div style="margin-top:5px;font-size:15px;font-weight:700;color:#202b46;">${safeDomain}</div>
            </td></tr>
          </table>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 26px;">
            <tr><td align="center" bgcolor="#3448a5" style="border-radius:10px;">
              <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:15px 28px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">Download Your Assessment</a>
            </td></tr>
          </table>
          <h2 style="margin:0 0 12px;font-size:16px;color:#202b46;">How to complete and submit</h2>
          <ol style="margin:0 0 20px;padding-left:20px;color:#4b5568;font-size:13px;line-height:1.9;">
            <li>Download and read the assessment instructions for your domain.</li>
            <li>Complete all required tasks and check your work before submission.</li>
            <li>Submit your completed assessment in your official internship WhatsApp group as a <strong>.pdf</strong> or <strong>.docx</strong> file.</li>
          </ol>
          <div style="padding:17px 18px;border-left:3px solid #d49a37;background:#fff8ea;border-radius:8px;">
            <p style="margin:0 0 7px;font-size:14px;font-weight:700;color:#604a22;">Submission deadline: 5:00 PM</p>
            <p style="margin:0;font-size:12px;line-height:1.7;color:#6d5b3d;">Please ask the admin on the official WhatsApp communication channel to confirm the applicable submission date. This email intentionally does not specify a date.</p>
          </div>
          <p style="margin:24px 0 0;font-size:14px;line-height:1.7;color:#4b5568;">Please follow the submission instructions and contact the admin through the official communication channel if you need clarification.</p>
          <p style="margin:20px 0 0;font-size:14px;line-height:1.7;color:#172033;">Regards,<br /><strong>VELOOP Team</strong></p>
        </td></tr>
        <tr><td style="padding:18px 28px;background:#f7f8fb;text-align:center;">
          <p style="margin:0;font-size:11px;line-height:1.7;color:#8a93a5;">This is an automated assessment notification from VELOOP Rewards.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { htmlContent, textContent };
};

export const sendAssessmentEmail = async ({
  internName,
  internId,
  recipientEmail,
  domainLabel,
  downloadUrl,
}) => {
  if (!internName || !internId || !recipientEmail || !domainLabel || !downloadUrl) {
    throw new Error("Missing required assessment email details.");
  }

  const { account, cycleKey } = await reserveAssessmentSender();
  const { htmlContent, textContent } = buildAssessmentEmail({
    internName,
    internId,
    domainLabel,
    downloadUrl,
  });

  const payload = {
    sender: {
      name: account.senderName,
      email: account.senderEmail,
    },
    to: [{ email: recipientEmail, name: internName }],
    subject: `Your ${domainLabel} Assessment | VELOOP Internship`,
    htmlContent,
    textContent,
  };

  if (account.replyTo) {
    payload.replyTo = { email: account.replyTo, name: account.senderName };
  }

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": account.apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    // A network timeout can happen after Brevo has accepted a message. Keep
    // the reserved slot to avoid exceeding the provider's daily send limit.
    throw new Error(`Brevo account ${account.accountNumber} could not be reached: ${error.message}`);
  }

  const responseText = await response.text();
  let responseData = {};
  try {
    responseData = responseText ? JSON.parse(responseText) : {};
  } catch {
    responseData = { message: responseText };
  }

  if (!response.ok) {
    // A clear HTTP rejection means Brevo did not accept this message. Release
    // the reserved slot so the next request can use the available capacity.
    if (response.status < 500) {
      await releaseRejectedSlot(account.accountNumber, cycleKey).catch((error) => {
        console.error("[AssessmentEmail] Could not release rejected quota slot:", error);
      });
    }

    const error = new Error(
      String(responseData?.message || responseData?.code || `Brevo returned HTTP ${response.status}.`).slice(0, 1000),
    );
    error.statusCode = 502;
    error.code = "ASSESSMENT_EMAIL_PROVIDER_ERROR";
    throw error;
  }

  return {
    success: true,
    accountNumber: account.accountNumber,
    messageId: responseData.messageId || null,
  };
};
