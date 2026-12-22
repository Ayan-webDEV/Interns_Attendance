import { randomUUID } from "node:crypto";

import { getSessionMailModels } from "../../../models/sessionMail/index.js";

import { ensureSessionMailTemplates } from "../template.service.js";
import { renderSessionMail } from "../provider.service.js";
import { enqueueSessionMail } from "../queue.service.js";

import session1Missed from "./scenarios/session1Missed.js";
import session2Missed from "./scenarios/session2Missed.js";
import continuousMissed from "./scenarios/continuousMissed.js";
import attendance4 from "./scenarios/attendance4.js";
import attendance15 from "./scenarios/attendance15.js";
import attendance32 from "./scenarios/attendance32.js";
import attendance47 from "./scenarios/attendance47.js";
import internshipHalfway from "./scenarios/internshipHalfway.js";
import internshipCompleted from "./scenarios/internshipCompleted.js";

import { ensureCompletionTemplate } from "../groupCompletion.service.js";

/* =========================================================
   TEST SCENARIOS
========================================================= */

const SCENARIOS = [
  session1Missed,
  session2Missed,
  continuousMissed,
  attendance4,
  attendance15,
  attendance32,
  attendance47,
  internshipHalfway,
  internshipCompleted,
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* =========================================================
   COMMON HELPERS
========================================================= */

function createError(message, status = 400, code = "TEST_MAIL_ERROR") {
  const error = new Error(message);

  error.status = status;
  error.code = code;

  return error;
}

function getScenario(templateKey) {
  const scenario = SCENARIOS.find(
    (item) => item.templateKey === String(templateKey || "").trim(),
  );

  if (!scenario) {
    throw createError(
      "Unknown test template. Select one of the nine supported scenarios.",
      400,
      "UNKNOWN_TEST_SCENARIO",
    );
  }

  return scenario;
}

function getTestRecipient() {
  const email = String(process.env.SESSION_MAIL_TEST_RECIPIENT || "")
    .trim()
    .toLowerCase();

  if (!email || !EMAIL_PATTERN.test(email)) {
    throw createError(
      "Configure a valid SESSION_MAIL_TEST_RECIPIENT on the backend before sending test emails.",
      503,
      "TEST_RECIPIENT_NOT_CONFIGURED",
    );
  }

  return email;
}

function maskEmail(email) {
  const [local, domain] = String(email).split("@");

  if (!local || !domain) {
    return "***";
  }

  const visible =
    local.length > 2 ? `${local.slice(0, 2)}***` : `${local[0]}***`;

  return `${visible}@${domain}`;
}

const TEST_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

/**
 * Parse a date value without allowing malformed scenario fixture data
 * to crash the Test Center preview/send endpoints.
 *
 * Supported values:
 * - Date objects / timestamps
 * - YYYY-MM-DD and YYYY/MM/DD (including ISO datetime strings)
 * - DD-MM-YYYY and DD/MM/YYYY (Indian date notation)
 * - Other date strings understood by the JavaScript Date parser
 */
function parseTestDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  if (typeof value !== "string") {
    return null;
  }

  const raw = value.trim();
  if (!raw) return null;

  // Preserve the calendar date for dateKey values instead of applying
  // timezone conversion to midnight and accidentally changing the day.
  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[T\s])/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12));

    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return parsed;
    }

    return null;
  }

  // The application is India-based; interpret slash/dash dates as DD/MM/YYYY.
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12));

    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return parsed;
    }

    return null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDate(value, fallback = "Date unavailable") {
  const parsed = parseTestDate(value);
  return parsed ? TEST_DATE_FORMATTER.format(parsed) : fallback;
}

/* =========================================================
   TEST ATTENDANCE SUMMARY

   This function calculates statistics only from the
   synthetic attendance records belonging to the test
   scenario.

   It does not read real intern attendance records.
========================================================= */

function calculateTestAttendanceSummary(records = []) {
  const attendedStatuses = new Set(["approved", "admin_corrected_present"]);

  const missedStatuses = new Set([
    "missed",
    "admin_corrected_absent",
    "rejected",
  ]);

  const pendingStatuses = new Set(["pending"]);

  // One attendance record per intern/date/session slot.
  const slots = new Map();

  for (const record of Array.isArray(records) ? records : []) {
    const dateKey = String(record?.dateKey || "").trim();

    const sessionNumber = Number(
      record?.sessionNumber ?? record?.session ?? record?.sessionNo,
    );

    const status = String(record?.status || "")
      .trim()
      .toLowerCase();

    if (!dateKey || ![1, 2].includes(sessionNumber)) {
      continue;
    }

    if (
      !attendedStatuses.has(status) &&
      !missedStatuses.has(status) &&
      !pendingStatuses.has(status)
    ) {
      continue;
    }

    // If duplicate test data exists for one slot,
    // the last record wins.
    slots.set(`${dateKey}-${sessionNumber}`, {
      dateKey,
      sessionNumber,
      status,
    });
  }

  let attended = 0;
  let missed = 0;
  let pending = 0;
  const missedSessionDetails = [];

  for (const slot of slots.values()) {
    if (attendedStatuses.has(slot.status)) {
      attended += 1;
    } else if (missedStatuses.has(slot.status)) {
      missed += 1;
      const rawDateKey = String(slot.dateKey || "").trim();
      const parsedMissedDate = parseTestDate(rawDateKey);

      if (!parsedMissedDate) {
        console.warn(
          "[SessionMailTest] Invalid missed-session dateKey; preserving raw value:",
          { dateKey: rawDateKey, sessionNumber: slot.sessionNumber },
        );
      }

      const dateLabel = parsedMissedDate
        ? TEST_DATE_FORMATTER.format(parsedMissedDate)
        : rawDateKey || "Date unavailable";

      missedSessionDetails.push(`${dateLabel} - Session ${slot.sessionNumber}`);
    } else if (pendingStatuses.has(slot.status)) {
      pending += 1;
    }
  }

  const total = slots.size;

  return {
    totalAttendedSessions: attended,
    totalMissedSessions: missed,
    totalPendingSessions: pending,
    totalSessionsConducted: total,
    overallAttendancePercentage: total
      ? Number(((attended / total) * 100).toFixed(2))
      : 0,
    missedSessionDetails: missedSessionDetails.length
      ? missedSessionDetails.join("; ")
      : "No missed sessions recorded",
  };
}

/* =========================================================
   BUILD TEST SCENARIO DATA

   IMPORTANT:
   - scenarioData is declared here.
   - testAttendanceSummary is declared here.
   - Test attendance fixture records are removed from
     the final email template payload.
========================================================= */

function buildScenarioData(scenario, recipient) {
  /*
   * Combine scenario data safely.
   *
   * Both properties are supported:
   * scenario.data
   * scenario.templateData
   */

  const rawScenarioData = {
    ...(scenario?.data &&
    typeof scenario.data === "object" &&
    !Array.isArray(scenario.data)
      ? scenario.data
      : {}),

    ...(scenario?.templateData &&
    typeof scenario.templateData === "object" &&
    !Array.isArray(scenario.templateData)
      ? scenario.templateData
      : {}),
  };

  /*
   * Extract synthetic attendance records.
   *
   * These records are used for calculating the test
   * email's attendance summary, not sent as template data.
   */

  const { testAttendanceRecords = [], ...scenarioData } = rawScenarioData;

  /*
   * Calculate attendance statistics only for
   * the internship completion scenario.
   */

  const testAttendanceSummary =
    scenario?.templateKey === "internship_completed"
      ? calculateTestAttendanceSummary(testAttendanceRecords)
      : {};

  /* =====================================================
     COMMON TEST DATA
  ===================================================== */

  const now = new Date();

  const internshipStart = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);

  const halfwayDate = now;

  const internshipEnd = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);

  /* =====================================================
     URLS

     These values are used only by the test email.
     Keep the URL configuration consistent with your
     existing backend setup.
  ===================================================== */

  // CLIENT_ORIGIN is a comma-separated CORS list, not one clickable URL.
  const configuredDashboardUrl = String(
    process.env.SESSION_MAIL_DASHBOARD_URL ||
      "https://veloop-attendance.vercel.app/intern/dashboard",
  ).trim();

  const dashboardUrl =
    configuredDashboardUrl && !configuredDashboardUrl.includes(",")
      ? configuredDashboardUrl
      : "https://veloop-attendance.vercel.app/intern/dashboard";

  const supportUrl = String(
    process.env.SESSION_MAIL_SUPPORT_URL || dashboardUrl,
  ).trim();

  /* =====================================================
     FINAL TEMPLATE DATA
  ===================================================== */

  return {
    // Synthetic intern.
    // Never read from the real User collection.

    internName: "Jordan Test Intern",

    fullName: "Jordan Test Intern",

    firstName: "Jordan",

    name: "Jordan Test Intern",

    // Synthetic intern ID.

    internId: "VLR-TEST-0001",

    recipientEmail: recipient,

    internEmail: recipient,

    // Internship details.

    domain: "Web Development",

    department: "Web Development",

    groupName: "QA Test Group",

    whatsappGroupName: "QA Test Group",

    whatsappGroupCode: "QA-TEST-2026",

    groupCode: "QA-TEST-2026",

    workMode: "Remote",

    missedSessionDetails: "No missed sessions recorded",

    // Session details.

    sessionDate: formatDate(now),

    date: formatDate(now),

    sessionNumber: 8,

    // Missed-session test fields.

    missedCount: 0,

    missedSessions: 0,

    consecutiveMissedCount: 0,

    attendanceStreak: 0,

    attendanceCount: 0,

    milestone: 0,

    // Reason fields.

    rejectionReason: "",

    missedReason: "",

    // Internship dates.

    internshipStartDate: formatDate(internshipStart),

    internshipHalfwayDate: formatDate(halfwayDate),

    internshipEndDate: formatDate(internshipEnd),

    startDate: formatDate(internshipStart),

    midpointDate: formatDate(halfwayDate),

    endDate: formatDate(internshipEnd),

    // Internship duration.

    durationDays: 90,

    durationLabel: "3 months",

    internshipDuration: "3 months",

    // Halfway test details.

    daysCompleted: 45,

    daysRemaining: 45,

    halfwayPercentage: 50,

    // Account status.

    accountStatus: "active",

    // URLs.

    dashboardUrl,

    progressUrl: dashboardUrl,

    progressDashboardUrl: dashboardUrl,

    trackProgressUrl: dashboardUrl,

    ctaUrl: dashboardUrl,

    supportUrl,

    // Company.

    companyName: "VELoop Rewards",

    // Test mode indicator.

    testMode: true,

    testLabel: "TEST EMAIL — NOT AN OFFICIAL ATTENDANCE NOTICE",

    /*
     * Scenario-specific fields override common defaults.
     */

    ...scenarioData,

    /*
     * Calculated attendance statistics go last.
     *
     * This prevents synthetic fixture fields from
     * accidentally overriding the calculated values.
     */

    ...testAttendanceSummary,
  };
}

/* =========================================================
   GET READY TEMPLATE

   Loads the appropriate template and validates its status.
========================================================= */

async function getReadyTemplate(templateKey) {
  if (templateKey === "internship_completed") {
    await ensureCompletionTemplate();
  }

  const scenario = getScenario(templateKey);

  const { EmailTemplate } = getSessionMailModels();

  const templates = await ensureSessionMailTemplates(EmailTemplate);

  const template =
    templates.find((item) => item.templateKey === scenario.templateKey) ||
    (await EmailTemplate.findOne({
      templateKey: scenario.templateKey,
    }).lean());

  if (!template) {
    throw createError(
      `Template "${scenario.templateKey}" was not found.`,
      404,
      "TEST_TEMPLATE_NOT_FOUND",
    );
  }

  if (!template.isActive) {
    throw createError(
      `Template "${scenario.templateKey}" is inactive. Activate it before sending a test.`,
      409,
      "TEST_TEMPLATE_INACTIVE",
    );
  }

  return {
    scenario,
    template,
  };
}

/* =========================================================
   TEST SCENARIO CATALOG

   GET /api/session-mails/tests/scenarios
========================================================= */

export async function getSessionMailTestScenarioCatalog() {
  const recipient = getTestRecipient();

  const { EmailTemplate, BrevoApi } = getSessionMailModels();

  const templates = await ensureSessionMailTemplates(EmailTemplate);

  const completionTemplate = await ensureCompletionTemplate();

  const activeApiCount = await BrevoApi.countDocuments({
    isActive: true,
  });

  const templateMap = new Map(
    templates.map((item) => [item.templateKey, item]),
  );

  templateMap.set(completionTemplate.templateKey, completionTemplate);

  return {
    testRecipientConfigured: true,

    testRecipientMasked: maskEmail(recipient),

    activeApiCount,

    scenarios: SCENARIOS.map((scenario) => {
      const template = templateMap.get(scenario.templateKey);

      return {
        templateKey: scenario.templateKey,

        eventType: scenario.eventType,

        label: scenario.label,

        description: scenario.description,

        templateExists: Boolean(template),

        isActive: Boolean(template?.isActive),

        subject: template?.subject || "",
      };
    }),
  };
}

/* =========================================================
   PREVIEW TEST EMAIL

   POST /api/session-mails/tests/preview
========================================================= */

export async function previewSessionMailTest(templateKey) {
  const recipient = getTestRecipient();

  const { scenario, template } = await getReadyTemplate(templateKey);

  const templateData = buildScenarioData(scenario, recipient);

  const rendered = renderSessionMail(template, templateData);

  return {
    templateKey: scenario.templateKey,

    label: scenario.label,

    recipientMasked: maskEmail(recipient),

    subject: rendered.subject,

    htmlContent: rendered.htmlContent,

    sampleData: templateData,
  };
}

/* =========================================================
   ENQUEUE SINGLE TEST EMAIL

   POST /api/session-mails/tests/send

   All tests use the configured test recipient.
   No real intern is selected or modified.
========================================================= */

export async function enqueueSessionMailTest(templateKey) {
  const recipient = getTestRecipient();

  const { BrevoApi } = getSessionMailModels();

  /*
   * At least one active API is required.
   */

  const activeApiCount = await BrevoApi.countDocuments({
    isActive: true,
  });

  if (!activeApiCount) {
    throw createError(
      "No active Brevo API is configured. Activate an API before sending tests.",
      409,
      "NO_ACTIVE_BREVO_API",
    );
  }

  /*
   * Load scenario and template.
   */

  const { scenario, template } = await getReadyTemplate(templateKey);

  /*
   * Build the scenario-specific template data.
   */

  const templateData = buildScenarioData(scenario, recipient);

  /*
   * Unique ID allows intentional repeated template tests.
   */

  const testRunId = randomUUID();

  /*
   * Enqueue through the normal session-mail queue.
   */

  const result = await enqueueSessionMail({
    dedupeKey: `session-mail-test:${scenario.templateKey}:${testRunId}`,

    eventType: `test_${scenario.eventType}`,

    templateKey: scenario.templateKey,

    internId: null,

    recipientEmail: recipient,

    recipientName: "VELoop Test Inbox",

    templateData,

    source: "test",
  });

  return {
    testRunId,

    queueId: String(result.queueItem._id),

    templateKey: scenario.templateKey,

    label: scenario.label,

    recipientMasked: maskEmail(recipient),

    status: result.queueItem.status,

    created: result.created,

    message:
      "Test email added to the normal delivery queue. It will be sent by the next available Worker cycle when API quota is available.",

    templateSubject: template.subject,
  };
}

/* =========================================================
   ENQUEUE ALL TEST EMAILS

   Sends all nine scenarios to the configured test inbox.
========================================================= */

export async function enqueueAllSessionMailTests() {
  const results = [];

  for (const scenario of SCENARIOS) {
    try {
      const result = await enqueueSessionMailTest(scenario.templateKey);

      results.push({
        success: true,

        ...result,
      });
    } catch (error) {
      results.push({
        success: false,

        templateKey: scenario.templateKey,

        label: scenario.label,

        code: error.code || "TEST_SEND_FAILED",

        message: error.message,
      });
    }
  }

  return {
    total: results.length,

    queued: results.filter((item) => item.success).length,

    failed: results.filter((item) => !item.success).length,

    results,
  };
}

/* =========================================================
   GET TEST DELIVERY STATUS

   GET /api/session-mails/tests/queue/:queueId
========================================================= */

export async function getSessionMailTestDelivery(queueId) {
  const { MailQueue } = getSessionMailModels();

  const item = await MailQueue.findOne({
    _id: queueId,

    source: "test",
  })
    .select(
      [
        "_id",
        "eventType",
        "templateKey",
        "recipientEmail",
        "status",
        "attempts",
        "providerApiNumber",
        "providerMessageId",
        "lastError",
        "sentAt",
        "createdAt",
        "updatedAt",
      ].join(" "),
    )
    .lean();

  if (!item) {
    throw createError(
      "Test delivery record was not found.",
      404,
      "TEST_QUEUE_RECORD_NOT_FOUND",
    );
  }

  return {
    queueId: String(item._id),

    eventType: item.eventType,

    templateKey: item.templateKey,

    recipientMasked: maskEmail(item.recipientEmail),

    status: item.status,

    attempts: item.attempts,

    providerApiNumber: item.providerApiNumber,

    providerMessageId: item.providerMessageId,

    lastError: item.lastError || "",

    sentAt: item.sentAt || null,

    createdAt: item.createdAt,

    updatedAt: item.updatedAt,
  };
}
