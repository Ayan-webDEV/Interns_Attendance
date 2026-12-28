import User from "../../models/User.js";
import Attendance from "../../models/Attendance.js";
import InternshipGroup from "../../models/InternshipGroup.js";
import { getSessionMailModels } from "../../models/sessionMail/index.js";

import { enqueueSessionMail } from "./queue.service.js";
import { ensureCompletionTemplate } from "./groupCompletion.service.js";
import {
  getInternDashboardUrl,
  COMPLETION_POLICY_LINKS,
} from "./completionLinks.js";
import {
  buildSessionMailSupportMailto,
  getSessionMailSupportEmail,
} from "./supportContact.js";

const MANUAL_ADDITION_TAG = "manual_admin_addition";
const TEMPLATE_KEY = "internship_completed";

// v2 was used for the previous incorrect messages.
// v3 is reserved for the corrected personalized messages.
const COMPLETION_EMAIL_REVISION = "v3";

// const COMPLETION_LINKS = Object.freeze({
//   progressDashboardUrl: "https://velooprewards.in/intern/dashboard",

//   certificationPolicyUrl:
//     "https://www.veloopconsultancy.com/policies#certification",

//   stipendPolicyUrl: "https://www.veloopconsultancy.com/policies#stipend",

//   policiesUrl: "https://www.veloopconsultancy.com/policies",

//   contactAdminUrl: configured through SESSION_MAIL_SUPPORT_EMAIL,
// });

const ATTENDED_STATUSES = new Set(["approved", "admin_corrected_present"]);

const MISSED_STATUSES = new Set([
  "missed",
  "admin_corrected_absent",
  "rejected",
]);

const PENDING_STATUSES = new Set(["pending"]);

function formatDate(value) {
  if (!value) return "Not recorded";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not recorded";
  }

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

function calculateAttendanceSummary(records = []) {
  const slots = new Map();

  for (const record of records) {
    const dateKey = String(record?.dateKey || "").trim();
    const sessionNumber = Number(record?.sessionNumber);

    const status = String(record?.status || "")
      .trim()
      .toLowerCase();

    if (!dateKey || ![1, 2].includes(sessionNumber)) {
      continue;
    }

    if (
      !ATTENDED_STATUSES.has(status) &&
      !MISSED_STATUSES.has(status) &&
      !PENDING_STATUSES.has(status)
    ) {
      continue;
    }

    slots.set(`${dateKey}:${sessionNumber}`, {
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
    if (ATTENDED_STATUSES.has(slot.status)) {
      attended += 1;
    } else if (MISSED_STATUSES.has(slot.status)) {
      missed += 1;

      missedSessionDetails.push(
        `${formatDate(
          `${slot.dateKey}T12:00:00+05:30`,
        )} - Session ${slot.sessionNumber}`,
      );
    } else if (PENDING_STATUSES.has(slot.status)) {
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

function getDurationLabel(value, group) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").trim();

    if (Number.isFinite(amount) && amount > 0 && unit) {
      return `${amount} ${unit}`;
    }

    const days = Number(value.days ?? value.durationDays);

    if (Number.isFinite(days) && days > 0) {
      return `${days} days`;
    }

    const candidate =
      value.label || value.durationLabel || value.duration || value.text;

    if (candidate !== undefined && candidate !== null) {
      const text = String(candidate).trim();

      if (text && text !== "[object Object]") {
        return text;
      }
    }
  }

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return `${value} days`;
  }

  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  return Number(group?.durationDays) > 0
    ? `${group.durationDays} days`
    : "Not specified";
}

function buildCompletionTemplateData({ intern, group, records }) {
  const internName = String(intern.name || "Intern").trim();
  const email = String(intern.email || "")
    .trim()
    .toLowerCase();

  const internshipStart =
    intern.internshipStartDate ||
    group.actualStartDate ||
    group.plannedStartDate;

  // Actual second-admin approval timestamp.
  const completionDate = group.completedAt || group.actualEndDate || new Date();

  const attendance = calculateAttendanceSummary(records);
  const dashboardUrl = getInternDashboardUrl();

  const groupName = String(group.name || "Internship Group");

  const whatsappGroupCode =
    String(
      group.whatsappGroupCode || intern.whatsappGroupCode || "Not provided",
    ).trim() || "Not provided";

  const duration = getDurationLabel(intern.offerDuration, group);

  return {
    // Personal information.
    internName,
    fullName: internName,
    firstName: internName.split(/\s+/)[0] || "Intern",
    name: internName,
    internId: String(intern.internId || "Not available"),
    recipientEmail: email,
    internEmail: email,

    // Internship information.
    domain: String(intern.domain || "Not specified"),
    internshipDomain: String(intern.domain || "Not specified"),
    department: String(intern.domain || "Not specified"),

    groupName,

    whatsappGroupName: String(intern.whatsappGroupName || groupName),

    whatsappGroupCode,
    groupCode: whatsappGroupCode,

    workMode: String(intern.workMode || "Not specified"),

    // Dates and duration.
    internshipStartDate: formatDate(internshipStart),
    startDate: formatDate(internshipStart),

    internshipCompletionDate: formatDate(completionDate),
    completionDate: formatDate(completionDate),
    completedAt: formatDate(completionDate),

    internshipDuration: duration,
    durationLabel: duration,
    offerDuration: duration,

    // Individual attendance information.
    ...attendance,

    attendancePercentage: attendance.overallAttendancePercentage,

    // Links.
    progressUrl: dashboardUrl,
    progressDashboardUrl: dashboardUrl,
    dashboardUrl,
    trackProgressUrl: dashboardUrl,
    ctaUrl: dashboardUrl,

    certificationPolicyUrl:
      "https://www.veloopconsultancy.com/policies#certification",

    stipendPolicyUrl: "https://www.veloopconsultancy.com/policies#stipend",

    policiesUrl: "https://www.veloopconsultancy.com/policies",

    generalPolicyUrl: "https://www.veloopconsultancy.com/policies",

    generalPoliciesUrl: "https://www.veloopconsultancy.com/policies",

    policyUrl: "https://www.veloopconsultancy.com/policies",

    contactAdminEmail: getSessionMailSupportEmail(),
    contactAdminUrl: buildSessionMailSupportMailto({
      templateKey: TEMPLATE_KEY,
      templateData: {
        internName,
        internId: String(intern.internId || "Not available"),
        domain: String(intern.domain || "Not specified"),
        groupName,
      },
      introMessage:
        "I need assistance regarding my internship completion, certification or attendance details.",
    }),
    supportUrl: buildSessionMailSupportMailto({
      templateKey: TEMPLATE_KEY,
      templateData: {
        internName,
        internId: String(intern.internId || "Not available"),
        domain: String(intern.domain || "Not specified"),
        groupName,
      },
    }),

    companyName: "VELoop Rewards",
    testMode: false,
  };
}

/**
 * Queue one personalized completion email per eligible
 * registered intern after second-admin approval.
 */
export async function queueGroupCompletionEmails(groupId) {
  const group = await InternshipGroup.findById(groupId);

  if (!group) {
    throw new Error("Cannot queue completion emails: group was not found.");
  }

  if (group.status !== "completed") {
    throw new Error(
      "Completion emails can only be queued after the group is officially completed.",
    );
  }

  const template = await ensureCompletionTemplate();

  if (!template || template.isActive === false) {
    throw new Error(
      "The internship completion email template is missing or inactive.",
    );
  }

  // Count manually added interns separately.
  const excludedManual = await User.countDocuments({
    group: group._id,
    role: "intern",
    offerSentStatus: MANUAL_ADDITION_TAG,
  });

  // Include registered interns even when inactive or suspended.
  // Exclude only manually added interns.
  const interns = await User.find({
    group: group._id,

    role: "intern",

    offerSentStatus: {
      $ne: MANUAL_ADDITION_TAG,
    },

    email: {
      $exists: true,
      $nin: [null, ""],
    },
  })
    .select(
      "_id internId name email badge domain internshipStartDate offerDuration workMode whatsappGroupName whatsappGroupCode offerSentStatus status",
    )
    .sort({
      name: 1,
      _id: 1,
    })
    .lean();

  if (!interns.length) {
    return {
      groupId: String(group._id),

      totalEligible: 0,

      excludedManual,

      queued: 0,

      alreadyQueued: 0,

      skipped: 0,

      failed: 0,

      message:
        "No eligible registered interns with email addresses were found.",
    };
  }

  const internIds = interns.map((intern) => intern._id);

  // Fetch actual attendance records for the selected group
  // and only those registered interns.
  const attendanceRecords = await Attendance.find({
    group: group._id,

    intern: {
      $in: internIds,
    },
  })
    .select("intern dateKey sessionNumber status")
    .lean();

  // Separate records by individual intern.
  const attendanceByIntern = new Map();

  for (const record of attendanceRecords) {
    const key = String(record.intern);

    if (!attendanceByIntern.has(key)) {
      attendanceByIntern.set(key, []);
    }

    attendanceByIntern.get(key).push(record);
  }

  const result = {
    groupId: String(group._id),

    totalEligible: interns.length,

    excludedManual,

    queued: 0,

    alreadyQueued: 0,

    skipped: 0,

    failed: 0,

    errors: [],
  };

  for (const intern of interns) {
    const recipientEmail = String(intern.email || "")
      .trim()
      .toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      result.skipped += 1;
      continue;
    }

    const templateData = buildCompletionTemplateData({
      intern,
      group,
      records: attendanceByIntern.get(String(intern._id)) || [],
    });

    try {
      const queued = await enqueueSessionMail({
        // v3 is different from the previously sent v2.
        dedupeKey: `group-completion:${COMPLETION_EMAIL_REVISION}:${group._id}:${intern._id}`,

        eventType: "internship_completed",

        templateKey: TEMPLATE_KEY,

        internId: intern._id,

        recipientEmail,

        recipientName: templateData.internName,
        recipientBadge: intern.badge || "",

        templateData,

        source: "automatic",
      });

      if (queued?.created) {
        result.queued += 1;
      } else {
        const existingItem = queued?.queueItem;

        // Refresh an existing queued item with the current
        // personalized data, but never alter sent messages.
        if (existingItem && existingItem.status === "queued") {
          const { MailQueue } = getSessionMailModels();

          await MailQueue.updateOne(
            {
              _id: existingItem._id,
              status: "queued",
            },
            {
              $set: {
                recipientEmail,
                recipientName: templateData.internName,
                templateData,
              },
            },
          );
        }

        result.alreadyQueued += 1;
      }
    } catch (error) {
      result.failed += 1;

      result.errors.push({
        internId: String(intern.internId || intern._id),

        message: error?.message || "Unknown queue error",
      });

      console.error(
        `[SessionMail] Completion email queue failed for intern ${intern.internId || intern._id}:`,
        error?.message || error,
      );
    }
  }

  return result;
}
