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
import internshipRegistrationCompleted from "./scenarios/internshipRegistrationCompleted.js";
import { getInternDashboardUrl } from "../completionLinks.js";
import { buildInternshipProgressSnapshot } from "../progressSnapshot.service.js";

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
  internshipRegistrationCompleted,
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

function parseTestDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value !== "string") return null;

  const raw = value.trim();
  if (!raw) return null;

  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[T\s])/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
      ? parsed
      : null;
  }

  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
      ? parsed
      : null;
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

function buildSyntheticProgressRecords(templateKey, startDate) {
  const profiles = {
    missed_session_1: { attended: 4, missed: 1, pending: 0 },
    missed_session_2: { attended: 4, missed: 2, pending: 0 },
    missed_consecutive_4: { attended: 4, missed: 4, pending: 0 },
    attendance_milestone_4: { attended: 4, missed: 0, pending: 0 },
    attendance_milestone_15: { attended: 15, missed: 0, pending: 0 },
    attendance_milestone_32: { attended: 32, missed: 0, pending: 0 },
    attendance_milestone_47: { attended: 47, missed: 0, pending: 0 },
    internship_halfway: { attended: 42, missed: 2, pending: 1 },
  };

  const counts = profiles[templateKey] || { attended: 8, missed: 1, pending: 1 };
  const startKey = new Date(startDate).toISOString().slice(0, 10);
  const [year, month, day] = startKey.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  const slots = [];
  const required = counts.attended + counts.missed + counts.pending;

  while (slots.length < required) {
    if (cursor.getUTCDay() !== 0) {
      const dateKey = cursor.toISOString().slice(0, 10);
      slots.push({ dateKey, sessionNumber: 1 });
      if (slots.length < required) {
        slots.push({ dateKey, sessionNumber: 2 });
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return slots.map((slot, index) => ({
    ...slot,
    status:
      index < counts.attended
        ? "approved"
        : index < counts.attended + counts.missed
          ? "missed"
          : "pending",
  }));
}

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
    slots.set(`${dateKey}-${sessionNumber}`, status);
  }

  let attended = 0;
  let missed = 0;
  let pending = 0;

  for (const status of slots.values()) {
    if (attendedStatuses.has(status)) {
      attended += 1;
    } else if (missedStatuses.has(status)) {
      missed += 1;
    } else if (pendingStatuses.has(status)) {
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

  const { testAttendanceRecords: suppliedTestAttendanceRecords = [], ...scenarioData } = rawScenarioData;

  /* =====================================================
     COMMON TEST DATA
  ===================================================== */

  const now = new Date();

  const internshipStart = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);

  // Every non-completion Test Center scenario gets its own synthetic
  // attendance history so the preview shows the same progress section
  // that the real delivery renderer will add to the email.
  const testAttendanceRecords =
    Array.isArray(suppliedTestAttendanceRecords) && suppliedTestAttendanceRecords.length
      ? suppliedTestAttendanceRecords
      : buildSyntheticProgressRecords(scenario?.templateKey, internshipStart);

  const testAttendanceSummary = calculateTestAttendanceSummary(testAttendanceRecords);

  const testProgressSnapshot = buildInternshipProgressSnapshot({
    user: {
      internshipStartDate: internshipStart,
      offerDuration: "3 months",
    },
    group: { durationDays: 90 },
    records: testAttendanceRecords,
    now,
  });

  const halfwayDate = now;

  const internshipEnd = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);

  /* =====================================================
     URLS

     These values are used only by the test email.
     Keep the URL configuration consistent with your
     existing backend setup.
  ===================================================== */

  const dashboardUrl = getInternDashboardUrl();
  const progressUrl = dashboardUrl;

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

    progressDashboardUrl: dashboardUrl,

    trackProgressUrl: dashboardUrl,

    progressUrl:
      dashboardUrl || "https://veloopconsultancy.com/intern/dashboard",

    supportUrl,

    // Company.

    companyName: "VELoop Rewards",

    // Test mode indicator.

    testMode: true,

    testLabel: "TEST EMAIL — NOT AN OFFICIAL ATTENDANCE NOTICE",

    /*
     * Calculated attendance/progress values are added first. Explicit
     * scenario fields are applied last so the registration preview displays
     * the exact synthetic group duration and attendance policy configured
     * by its fixture instead of unrelated common test defaults.
     */
    ...testAttendanceSummary,
    ...testProgressSnapshot,
    ...scenarioData,
  };
}

function buildProjectTestData(recipient) {
  const now = new Date();
  const assignedDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12));
  const deadline = new Date(assignedDate);
  deadline.setUTCDate(deadline.getUTCDate() + 14);
  if (deadline.getUTCDay() === 0) deadline.setUTCDate(deadline.getUTCDate() + 1);
  const format = (value) => TEST_DATE_FORMATTER.format(value);

  return {
    internName: "Jordan Test Intern",
    fullName: "Jordan Test Intern",
    firstName: "Jordan",
    internId: "VLR-TEST-0001",
    internBadge: "4:36",
    recipientEmail: recipient,
    internEmail: recipient,
    domain: "Frontend Development",
    projectDomain: "Frontend Development",
    groupName: "VELoop Test Group",
    groupCode: "TEST-04",
    attendancePercentage: "92%",
    projectTitle: "Responsive Rewards Dashboard",
    projectId: "FEDI001",
    projectDescription: "Build a responsive rewards dashboard with a clear information hierarchy, accessible navigation, reusable components and a polished mobile layout.",
    projectLink: "https://example.com/project-brief",
    duration: "14 days",
    durationDays: 14,
    assignedDate: format(assignedDate),
    deadline: format(deadline),
    termsPolicyUrl: "https://www.veloopconsultancy.com/policies#terms",
    privacyPolicyUrl: "https://www.veloopconsultancy.com/policies#privacy",
    certificationPolicyUrl: "https://www.veloopconsultancy.com/policies#certification",
    stipendPolicyUrl: "https://www.veloopconsultancy.com/policies#stipend",
    supportEmail: process.env.SESSION_MAIL_SUPPORT_EMAIL || "velooprewardsofficial@gmail.com",
    testMode: true,
    testLabel: "TEST EMAIL — NOT AN OFFICIAL PROJECT ASSIGNMENT",
  };
}

/* =========================================================
   GET READY TEMPLATE

   Supports the fixed attendance scenarios and every active or
   inactive project template saved in the Session Mail database.
========================================================= */

async function getReadyTemplate(templateKey, { allowInactive = false } = {}) {
  if (templateKey === "internship_completed") {
    await ensureCompletionTemplate();
  }

  const { EmailTemplate } = getSessionMailModels();
  const key = String(templateKey || "").trim();
  let scenario = SCENARIOS.find((item) => item.templateKey === key) || null;
  let template = null;

  if (scenario) {
    const templates = await ensureSessionMailTemplates(EmailTemplate);
    template = templates.find((item) => item.templateKey === key) ||
      await EmailTemplate.findOne({ templateKey: key }).lean();
  } else {
    // Ensure the default project templates exist even when the Test Center is
    // opened directly before the Project Assigner page has been visited.
    const { ensureProjectMailTemplates } = await import("../projectAssigner.service.js");
    await ensureProjectMailTemplates();
    template = await EmailTemplate.findOne({ templateKey: key }).lean();
    const projectCategories = new Set([
      "project_assignment",
      "project_resend",
      "project_reminder",
    ]);
    if (!template || !projectCategories.has(template.category)) {
      throw createError(
        `Template "${key}" is not available in the Test Center.`,
        404,
        "TEST_TEMPLATE_NOT_FOUND",
      );
    }
    scenario = {
      templateKey: template.templateKey,
      eventType: template.category,
      category: template.category,
      label: template.displayName || template.templateKey,
      description: template.subject || "Project email template",
      isProjectTemplate: true,
    };
  }

  if (!template) {
    throw createError(
      `Template "${key}" was not found.`,
      404,
      "TEST_TEMPLATE_NOT_FOUND",
    );
  }

  if (!template.isActive && !allowInactive) {
    throw createError(
      `Template "${key}" is inactive. Activate it before sending a test.`,
      409,
      "TEST_TEMPLATE_INACTIVE",
    );
  }

  return { scenario, template };
}

/* =========================================================
   TEST SCENARIO CATALOG

   GET /api/session-mails/tests/scenarios
========================================================= */

export async function getSessionMailTestScenarioCatalog() {
  // The catalogue and previews should remain available without a test inbox.
  // Actual queue actions still call getTestRecipient() and fail closed.
  let recipient = "";
  try {
    recipient = getTestRecipient();
  } catch (error) {
    if (error?.code !== "TEST_RECIPIENT_NOT_CONFIGURED") throw error;
  }

  const { EmailTemplate, BrevoApi } = getSessionMailModels();
  const templates = await ensureSessionMailTemplates(EmailTemplate);
  const completionTemplate = await ensureCompletionTemplate();

  // Seed the five defaults in each project category before exposing the
  // dynamic project-template catalogue to the Test Center.
  const { ensureProjectMailTemplates } = await import("../projectAssigner.service.js");
  await ensureProjectMailTemplates();

  const [activeApiCount, projectTemplates] = await Promise.all([
    BrevoApi.countDocuments({ isActive: true }),
    EmailTemplate.find({
      category: { $in: ["project_assignment", "project_resend", "project_reminder"] },
    }).sort({ category: 1, createdAt: 1, templateKey: 1 }).lean(),
  ]);

  const templateMap = new Map(templates.map((item) => [item.templateKey, item]));
  templateMap.set(completionTemplate.templateKey, completionTemplate);

  const attendanceScenarios = SCENARIOS.map((scenario) => {
    const template = templateMap.get(scenario.templateKey);
    return {
      templateKey: scenario.templateKey,
      eventType: scenario.eventType,
      category: scenario.eventType,
      label: scenario.label,
      description: scenario.description,
      templateExists: Boolean(template),
      isActive: Boolean(template?.isActive),
      subject: template?.subject || "",
      isProjectTemplate: false,
    };
  });

  const projectScenarios = projectTemplates.map((template) => ({
    templateKey: template.templateKey,
    eventType: template.category,
    category: template.category,
    label: template.displayName || template.templateKey,
    description: template.subject || "Project email template",
    templateExists: true,
    isActive: Boolean(template.isActive),
    subject: template.subject || "",
    isProjectTemplate: true,
  }));

  return {
    testRecipientConfigured: Boolean(recipient),
    testRecipientMasked: recipient ? maskEmail(recipient) : "",
    activeApiCount,
    scenarios: [...attendanceScenarios, ...projectScenarios],
    counts: {
      attendance: attendanceScenarios.length,
      projectAssignment: projectScenarios.filter((item) => item.category === "project_assignment").length,
      projectResend: projectScenarios.filter((item) => item.category === "project_resend").length,
      projectReminder: projectScenarios.filter((item) => item.category === "project_reminder").length,
      total: attendanceScenarios.length + projectScenarios.length,
    },
  };
}

/* =========================================================
   PREVIEW TEST EMAIL

   POST /api/session-mails/tests/preview
========================================================= */

export async function previewSessionMailTest(templateKey) {
  // A preview never sends an email, so it must remain available to admins
  // who can edit project templates even when the protected test inbox has
  // not been configured yet. Actual test sends still require the real inbox.
  let recipient;
  try {
    recipient = getTestRecipient();
  } catch (error) {
    if (error?.code !== "TEST_RECIPIENT_NOT_CONFIGURED") throw error;
    recipient = "preview@example.com";
  }

  const { scenario, template } = await getReadyTemplate(templateKey, { allowInactive: true });

  const templateData = scenario.isProjectTemplate
    ? buildProjectTestData(recipient)
    : buildScenarioData(scenario, recipient);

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
   * Build data that matches the template category. Project templates need
   * the complete project snapshot; attendance-only data omits those fields.
   */
  const templateData = scenario.isProjectTemplate
    ? buildProjectTestData(recipient)
    : buildScenarioData(scenario, recipient);

  /*
   * Unique ID allows intentional repeated template tests.
   */

  const testRunId = randomUUID();

  /*
   * Enqueue through the normal session-mail queue.
   */

  const result = await enqueueSessionMail({
    dedupeKey: `session-mail-test:${scenario.templateKey}:${testRunId}`,

    // Test project events deliberately use a test_ prefix so they render
    // with the project template but never synchronize a real assignment or
    // schedule a four-hour reminder.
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

   Sends all supported scenarios to the configured test inbox.
========================================================= */

export async function enqueueAllSessionMailTests() {
  // Fail once with a clear configuration error instead of returning one
  // failed item per template when the protected test inbox is not configured.
  getTestRecipient();
  const catalog = await getSessionMailTestScenarioCatalog();
  const readyScenarios = (catalog.scenarios || []).filter(
    (scenario) => scenario.templateExists && scenario.isActive,
  );
  const skipped = (catalog.scenarios || []).filter(
    (scenario) => !scenario.templateExists || !scenario.isActive,
  );
  const results = [];

  for (const scenario of readyScenarios) {
    try {
      const result = await enqueueSessionMailTest(scenario.templateKey);
      results.push({ success: true, ...result });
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
    total: catalog.scenarios.length,
    eligible: readyScenarios.length,
    queued: results.filter((item) => item.success).length,
    failed: results.filter((item) => !item.success).length,
    skipped: skipped.length,
    results,
    skippedTemplates: skipped.map((item) => ({
      templateKey: item.templateKey,
      label: item.label,
      reason: !item.templateExists ? "Template missing" : "Template inactive",
    })),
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
