import InternshipGroup from "../../models/InternshipGroup.js";
import User from "../../models/User.js";
import Attendance from "../../models/Attendance.js";

import { getSessionMailModels } from "../../models/sessionMail/index.js";
import { enqueueSessionMail } from "./queue.service.js";

const TEMPLATE_KEY = "internship_completed";

const MANUAL_ADDITION_TAG = "manual_admin_addition";

const ATTENDED_STATUSES = new Set(["approved", "admin_corrected_present"]);

const MISSED_STATUSES = new Set([
  "missed",
  "admin_corrected_absent",
  "rejected",
]);

/* =========================================================
   PUBLIC VELoop LINKS
   No environment variables required.
========================================================= */

const PROGRESS_DASHBOARD_URL = "https://velooprewards.in/intern/dashboard";

const POLICY_URLS = Object.freeze({
  certification: "https://www.veloopconsultancy.com/policies#certification",

  stipend: "https://www.veloopconsultancy.com/policies#stipend",

  mail: "https://www.veloopconsultancy.com/policies",
});

const CONTACT_EMAIL = "velooprewardsofficial@gmail.com";

function getDateKey(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));
}

function parseISTDate(key) {
  return new Date(`${key}T12:00:00+05:30`);
}

function isSunday(key) {
  return parseISTDate(key).getDay() === 0;
}

/**
 * Keep the same schedule calculation as group.routes.js.
 * The group duration is measured in working days, with Sundays excluded.
 */
function getGroupWorkingDates(startDate, durationDays) {
  if (!startDate) return [];

  const dates = [];
  const cursor = new Date(startDate);
  cursor.setHours(12, 0, 0, 0);

  const limit = Math.min(365, Math.max(0, Number(durationDays || 0)));

  while (dates.length < limit) {
    const key = getDateKey(cursor);

    if (!isSunday(key)) {
      dates.push(key);
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

function buildContactAdminUrl({ name, internId, groupName }) {
  const subject = `Internship completion query - ${internId}`;

  const body = [
    "Hello VELoop Rewards Admin,",
    "",
    "I have completed my internship and would like assistance.",
    "",
    `Name: ${name}`,
    `Intern ID: ${internId}`,
    `Group: ${groupName}`,
    "",
    "Please help me with my query.",
    "",
    "Thank you.",
  ].join("\n");

  return (
    `mailto:${CONTACT_EMAIL}` +
    `?subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(body)}`
  );
}

async function ensureCompletionTemplate() {
  const { EmailTemplate } = getSessionMailModels();

  return EmailTemplate.findOneAndUpdate(
    {
      templateKey: TEMPLATE_KEY,
    },
    {
      $setOnInsert: {
        templateKey: TEMPLATE_KEY,
        category: "milestone",
        displayName: "Internship Completion & Certification",
        subject:
          "Congratulations {{internName}}! Your VELoop internship is complete.",

        fields: {
          eyebrow: "INTERNSHIP COMPLETED",
          heading: "Congratulations, {{internName}}!",
          subheading:
            "You have successfully completed your internship with {{groupName}}.",

          paragraph:
            "Your group administrator has officially marked your internship group as completed. Thank you for being part of VELoop Rewards and for your contributions during the programme.",

          secondaryParagraph:
            "YOUR CERTIFICATION PROCESS: Your group administrator will share the certification form with you separately. Please fill in all required details carefully. Once we receive your completed response, your certificate will be processed and delivered within 24–48 hours, subject to verification.",

          ctaLabel: "Track My Overall Progress",
          ctaUrl: "{{progressUrl}}",

          footer:
            "Please retain this email for your records. For assistance, use the Contact Admin option below.",
        },

        design: {
          surfaceColor: "#F4F7F3",
          buttonColor: "#176B4B",
          buttonTextColor: "#FFFFFF",
          fontFamily: "Arial, Helvetica, sans-serif",
        },

        isActive: true,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  ).lean();
}

function calculateAttendanceSummary(records = []) {
  const attendedStatuses = new Set(["approved", "admin_corrected_present"]);

  const missedStatuses = new Set([
    "missed",
    "admin_corrected_absent",
    "rejected",
  ]);

  const pendingStatuses = new Set(["pending"]);

  const validStatuses = new Set([
    ...attendedStatuses,
    ...missedStatuses,
    ...pendingStatuses,
  ]);

  // One actual attendance record per date and session.
  // The Attendance collection also has a unique index for this slot.
  const sessionsBySlot = new Map();

  for (const record of records) {
    const dateKey = String(record.dateKey || "").trim();
    const sessionNumber = Number(record.sessionNumber);
    const status = String(record.status || "").toLowerCase();

    if (!dateKey || ![1, 2].includes(sessionNumber)) {
      continue;
    }

    if (!validStatuses.has(status)) {
      continue;
    }

    const slotKey = `${dateKey}-${sessionNumber}`;

    sessionsBySlot.set(slotKey, status);
  }

  let attended = 0;
  let missed = 0;
  let pending = 0;

  for (const status of sessionsBySlot.values()) {
    if (attendedStatuses.has(status)) {
      attended += 1;
    } else if (missedStatuses.has(status)) {
      missed += 1;
    } else if (pendingStatuses.has(status)) {
      pending += 1;
    }
  }

  // This is the number of actual session records for THIS intern,
  // not the number of sessions expected from the group duration.
  const totalConducted = sessionsBySlot.size;

  const attendancePercentage = totalConducted
    ? Number(((attended / totalConducted) * 100).toFixed(2))
    : 0;

  return {
    totalAttendedSessions: attended,
    totalMissedSessions: missed,
    totalPendingSessions: pending,
    totalSessionsConducted: totalConducted,
    overallAttendancePercentage: attendancePercentage,
  };
}

function buildTemplateData({ intern, group, summary, startDate }) {
  const internName = intern.name || "Intern";
  const internId = intern.internId || "Not available";
  const groupName = group.name || "VELoop Internship Group";

  const completionDate = formatDate(group.completedAt || new Date());

  // const policyUrls = buildPolicyUrls();

  const progressUrl = PROGRESS_DASHBOARD_URL;

  return {
    internName,
    fullName: internName,
    internId,

    domain: intern.domain || "Not specified",
    internshipDomain: intern.domain || "Not specified",

    groupName,

    internshipStartDate: formatDate(startDate),
    startDate: formatDate(startDate),
    internshipCompletionDate: completionDate,
    completionDate,

    ...summary,

    progressUrl: PROGRESS_DASHBOARD_URL,
    dashboardUrl: PROGRESS_DASHBOARD_URL,

    certificationPolicyUrl: POLICY_URLS.certification,
    stipendPolicyUrl: POLICY_URLS.stipend,
    mailPolicyUrl: POLICY_URLS.mail,

    contactAdminEmail: CONTACT_EMAIL,

    contactAdminUrl: buildContactAdminUrl({
      name: internName,
      internId,
      groupName,
    }),
  };
}

/**
 * Called only after the group has reached status "completed".
 *
 * This adds one queue item per eligible intern. It does not send directly.
 * Queue dedupe prevents the same group/intern combination being queued twice.
 */
export async function queueGroupCompletionEmails(groupId) {
  if (!groupId) {
    throw new Error("Group ID is required for completion emails.");
  }

  const group = await InternshipGroup.findById(groupId).lean();

  if (!group) {
    throw new Error("Internship group was not found.");
  }

  if (group.status !== "completed") {
    return {
      skipped: true,
      reason: "The group has not completed its approval process.",
      eligible: 0,
      queued: 0,
      alreadyQueued: 0,
      excludedManual: 0,
      failed: 0,
    };
  }

  if (!group.actualStartDate && !group.plannedStartDate) {
    throw new Error("The completed group has no valid internship start date.");
  }

  await ensureCompletionTemplate();

  const interns = await User.find({
    group: group._id,
    role: "intern",

    // Strictly exclude manually added interns.
    offerSentStatus: {
      $ne: MANUAL_ADDITION_TAG,
    },

    // Include inactive accounts, but require a deliverable email.
    email: {
      $type: "string",
      $ne: "",
    },
  })
    .select(
      "_id name email internId domain internshipStartDate offerSentStatus",
    )
    .sort({ _id: 1 })
    .lean();

  const excludedManual = await User.countDocuments({
    group: group._id,
    role: "intern",
    offerSentStatus: MANUAL_ADDITION_TAG,
  });

  const startDate = group.actualStartDate || group.plannedStartDate;

  // const workingDates = getGroupWorkingDates(startDate, group.durationDays);

  const attendanceRecords = interns.length
    ? await Attendance.find({
        group: group._id,
        intern: {
          $in: interns.map((intern) => intern._id),
        },
      })
        .select("intern dateKey sessionNumber status autoGenerated")
        .sort({
          dateKey: 1,
          sessionNumber: 1,
          createdAt: 1,
        })
        .lean()
    : [];

  const recordsByIntern = new Map();

  for (const record of attendanceRecords) {
    const internKey = String(record.intern);

    if (!recordsByIntern.has(internKey)) {
      recordsByIntern.set(internKey, []);
    }

    recordsByIntern.get(internKey).push(record);
  }

  const summary = {
    groupId: String(group._id),
    groupName: group.name || "",
    eligible: interns.length,
    excludedManual,
    queued: 0,
    alreadyQueued: 0,
    failed: 0,
    errors: [],
  };

  for (const intern of interns) {
    try {
      const internStartDate = intern.internshipStartDate || startDate;

      const attendanceSummary = calculateAttendanceSummary(
        recordsByIntern.get(String(intern._id)) || [],
      );

      const templateData = buildTemplateData({
        intern,
        group,
        summary: attendanceSummary,
        startDate: internStartDate,
      });

      const result = await enqueueSessionMail({
        dedupeKey: `group-completion:${group._id}:${intern._id}`,

        eventType: "internship_completed",
        templateKey: TEMPLATE_KEY,

        internId: intern._id,

        recipientEmail: intern.email,
        recipientName: intern.name || "",

        templateData,

        source: "automatic",
      });

      if (result.created) {
        summary.queued += 1;
      } else {
        summary.alreadyQueued += 1;
      }
    } catch (error) {
      summary.failed += 1;

      summary.errors.push({
        internId: String(intern.internId || intern._id),
        message: error?.message || "Could not queue completion email.",
      });

      console.error(
        "[SessionMail] Group completion email could not be queued:",
        {
          groupId: String(group._id),
          internId: String(intern._id),
          message: error?.message || error,
        },
      );
    }
  }

  console.info("[SessionMail] Group completion email queue summary:", summary);

  return summary;
}

export { ensureCompletionTemplate };
