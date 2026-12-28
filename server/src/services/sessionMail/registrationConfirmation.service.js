import User from "../../models/User.js";
import { getSessionMailModels } from "../../models/sessionMail/index.js";
import { enqueueSessionMail } from "./queue.service.js";
import { ensureSessionMailTemplates } from "./template.service.js";

const REGISTRATION_TEMPLATE_KEY = "internship_registration_completed";
const REGISTRATION_EMAIL_REVISION = "v1";
const SESSIONS_PER_WORKING_DAY = 2;
const MINIMUM_ATTENDANCE_PERCENTAGE = 75;
const NOTIFICATION_URL = "https://www.veloopconsultancy.com/intern/notification";
const IST_TIME_ZONE = "Asia/Kolkata";

function validDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateKeyIST(value) {
  const date = validDate(value);
  if (!date) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatDate(value) {
  const date = validDate(value);
  if (!date) return "Not available";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIME_ZONE,
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

function normalizeDuration(value, fallbackWorkingDays) {
  if (value && typeof value === "object") {
    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").trim();
    if (Number.isFinite(amount) && amount > 0 && unit) {
      return `${amount} ${unit}`;
    }

    const days = Number(value.days ?? value.durationDays);
    if (Number.isFinite(days) && days > 0) return `${days} days`;

    const nestedLabel = String(
      value.label ?? value.duration ?? value.text ?? "",
    ).trim();
    if (nestedLabel) return nestedLabel;
  }

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return `${value} days`;
  }

  const text = String(value ?? "").trim();
  if (text && text !== "[object Object]") return text;

  return Number(fallbackWorkingDays) > 0
    ? `${Number(fallbackWorkingDays)} working days`
    : "Not specified";
}

function parseDurationDays(value) {
  if (value && typeof value === "object") {
    const explicitDays = Number(value.days ?? value.durationDays);
    if (Number.isInteger(explicitDays) && explicitDays > 0) return explicitDays;

    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").toLowerCase();
    if (Number.isFinite(amount) && amount > 0) {
      if (unit.includes("year")) return Math.round(amount * 365);
      if (unit.includes("month")) return Math.round(amount * 30);
      if (unit.includes("week")) return Math.round(amount * 7);
      if (unit.includes("day")) return Math.round(amount);
    }

    value = value.label ?? value.duration ?? value.text ?? "";
  }

  const text = String(value ?? "").trim().toLowerCase();
  const match = text.match(/(\d+(?:\.\d+)?)\s*(year|month|week|day)/);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = match[2];
  if (unit === "year") return Math.round(amount * 365);
  if (unit === "month") return Math.round(amount * 30);
  if (unit === "week") return Math.round(amount * 7);
  return Math.round(amount);
}

/**
 * Match group.routes.js exactly: InternshipGroup.durationDays is the number
 * of scheduled working days (Sundays excluded by getGroupWorkingDates), and
 * the group conducts two sessions on each of those working days. The group
 * schedule is authoritative for the total sessions and 75% minimum.
 *
 * Profile offerDuration is used only as a fallback when a legacy group has no
 * usable durationDays value.
 */
function calculatePlannedSessionCount(startDate, profileDurationDays, groupWorkingDays) {
  const targetGroupWorkingDays = Number(groupWorkingDays);
  if (
    Number.isInteger(targetGroupWorkingDays) &&
    targetGroupWorkingDays >= 1 &&
    targetGroupWorkingDays <= 365
  ) {
    return {
      scheduledWorkingDays: targetGroupWorkingDays,
      totalPlannedSessions: targetGroupWorkingDays * SESSIONS_PER_WORKING_DAY,
    };
  }

  const startKey = dateKeyIST(startDate);
  if (!startKey || !Number.isInteger(profileDurationDays) || profileDurationDays < 1) {
    return { scheduledWorkingDays: 0, totalPlannedSessions: 0 };
  }

  const [year, month, day] = startKey.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day, 12));
  let scheduledWorkingDays = 0;

  // Legacy fallback: profile offerDuration is a calendar-day span; the
  // fallback schedule still excludes Sundays, matching the group scheduler.
  for (let offset = 0; offset < profileDurationDays; offset += 1) {
    if (cursor.getUTCDay() !== 0) scheduledWorkingDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return {
    scheduledWorkingDays,
    totalPlannedSessions: scheduledWorkingDays * SESSIONS_PER_WORKING_DAY,
  };
}

function groupStatusLabel(status) {
  const labels = {
    registration: "Registration",
    active: "Active",
    completion_pending: "Completion Pending",
    completed: "Completed",
  };
  return labels[String(status || "").toLowerCase()] || "Not available";
}

function buildRegistrationTemplateData(user) {
  const group = user.group && typeof user.group === "object" ? user.group : null;
  const startDate = user.internshipStartDate || group?.actualStartDate || group?.plannedStartDate;

  // The group schedule is the attendance source of truth. Profile offer duration
  // is shown separately as the intern's own programme duration.
  const groupWorkingDays = Number(group?.durationDays);
  const profileDurationDays = parseDurationDays(user.offerDuration);
  const scheduleStartDate =
    group?.actualStartDate || group?.plannedStartDate || user.internshipStartDate;
  const planned = calculatePlannedSessionCount(
    scheduleStartDate,
    profileDurationDays,
    groupWorkingDays,
  );
  const durationFallbackDays = profileDurationDays || groupWorkingDays;
  const totalPlannedSessions = planned.totalPlannedSessions;
  const minimumSessionsRequired = totalPlannedSessions > 0
    ? Math.ceil(totalPlannedSessions * (MINIMUM_ATTENDANCE_PERCENTAGE / 100))
    : 0;

  return {
    internName: String(user.name || "Intern").trim(),
    fullName: String(user.name || "Intern").trim(),
    internId: String(user.internId || "").trim(),
    domain: String(user.domain || "General").trim(),
    groupName: String(group?.name || user.whatsappGroupName || "Not available").trim(),
    groupCode: String(group?.whatsappGroupCode || user.whatsappGroupCode || "Not available").trim(),
    whatsappGroupCode: String(group?.whatsappGroupCode || user.whatsappGroupCode || "Not available").trim(),
    internshipStartDate: formatDate(startDate),
    startDate: formatDate(startDate),
    internshipDuration: normalizeDuration(user.offerDuration, durationFallbackDays),
    durationLabel: normalizeDuration(user.offerDuration, durationFallbackDays),
    scheduledWorkingDays: planned.scheduledWorkingDays,
    groupStatus: groupStatusLabel(group?.status),
    groupStatusRaw: String(group?.status || "unknown"),
    sessionsPerDay: SESSIONS_PER_WORKING_DAY,
    totalPlannedSessions,
    minimumAttendancePercentage: MINIMUM_ATTENDANCE_PERCENTAGE,
    minimumAttendanceLabel: `${MINIMUM_ATTENDANCE_PERCENTAGE}% minimum attendance required`,
    minimumSessionsRequired,
    notificationUrl: NOTIFICATION_URL,
    dashboardUrl: NOTIFICATION_URL,
    supportUrl: NOTIFICATION_URL,
    testMode: false,
  };
}

/**
 * Called only after the User document and welcome-bonus transaction have both
 * been saved. Queue failures are handled by the caller so registration itself
 * is not rolled back because the separate Session Mail database is unavailable.
 */
export async function queueInternshipRegistrationEmail(userId) {
  const user = await User.findById(userId)
    .select("_id role name email internId badge registrationComplete domain group whatsappGroupName whatsappGroupCode internshipStartDate offerDuration")
    .populate("group", "name whatsappGroupCode status durationDays plannedStartDate actualStartDate actualEndDate")
    .lean();

  if (!user || user.role !== "intern" || user.registrationComplete !== true) {
    throw new Error("A completed intern profile is required for the registration email.");
  }

  if (!String(user.email || "").trim()) {
    throw new Error("The registered intern profile has no email address.");
  }

  if (!user.group) {
    throw new Error("The registered intern profile is not linked to an internship group.");
  }

  const { EmailTemplate } = getSessionMailModels();
  await ensureSessionMailTemplates(EmailTemplate);

  const templateData = buildRegistrationTemplateData(user);
  if (!templateData.totalPlannedSessions || !templateData.minimumSessionsRequired) {
    throw new Error("Could not calculate the group's planned sessions from its duration and start date.");
  }

  const result = await enqueueSessionMail({
    dedupeKey: `intern-registration:${user._id}:${REGISTRATION_EMAIL_REVISION}`,
    eventType: "internship_registration_completed",
    templateKey: REGISTRATION_TEMPLATE_KEY,
    internId: user._id,
    recipientEmail: user.email,
    recipientName: user.name,
    recipientBadge: user.badge || "",
    templateData,
    source: "automatic",
  });

  console.info("[SessionMail] Registration confirmation queued:", {
    internId: user.internId,
    queueId: String(result.queueItem?._id || ""),
    created: result.created,
  });

  return result;
}
