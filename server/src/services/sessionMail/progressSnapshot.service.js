const TIME_ZONE = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;

const ATTENDED_STATUSES = new Set(["approved", "admin_corrected_present"]);
const MISSED_STATUSES = new Set([
  "missed",
  "rejected",
  "admin_corrected_absent",
]);
const PENDING_STATUSES = new Set(["pending"]);

function dateKeyFromDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function normalizeDateKey(value) {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);

  if (match) {
    const [, year, month, day] = match;
    const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const date = new Date(`${key}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === key
      ? key
      : "";
  }

  return dateKeyFromDate(value);
}

function addDays(dateKey, amount) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + Number(amount || 0));
  return date.toISOString().slice(0, 10);
}

function dayDifference(fromKey, toKey) {
  const from = new Date(`${fromKey}T00:00:00.000Z`).getTime();
  const to = new Date(`${toKey}T00:00:00.000Z`).getTime();
  return Math.round((to - from) / DAY_MS);
}

function isSunday(dateKey) {
  return new Date(`${dateKey}T12:00:00.000Z`).getUTCDay() === 0;
}

function durationToDays(amount, unit) {
  const normalized = String(unit || "days").toLowerCase();
  if (/year/.test(normalized)) return Math.round(amount * 365);
  if (/month/.test(normalized)) return Math.round(amount * 30);
  if (/week/.test(normalized)) return Math.round(amount * 7);
  return Math.round(amount);
}

function parseProfileDuration(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").trim();

    if (Number.isFinite(amount) && amount > 0 && unit) {
      const days = durationToDays(amount, unit);
      return days > 0 ? { days, label: `${amount} ${unit}` } : null;
    }

    const directDays = Number(value.days ?? value.durationDays);
    if (Number.isFinite(directDays) && directDays > 0) {
      return {
        days: Math.round(directDays),
        label: `${Math.round(directDays)} days`,
      };
    }

    value = value.label ?? value.duration ?? value.text ?? "";
  }

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return { days: Math.round(value), label: `${Math.round(value)} days` };
  }

  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(years?|months?|weeks?|days?)?$/i);
  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2] || "days";
  const days = durationToDays(amount, unit);
  if (!Number.isFinite(days) || days < 1) return null;

  return { days, label: `${amount} ${unit}` };
}

function getPlannedDates({ startKey, profileDuration, group }) {
  if (!startKey) return { dates: [], endKey: "", durationLabel: "Not available" };

  if (profileDuration?.days > 0) {
    const dates = [];
    for (let offset = 0; offset < profileDuration.days; offset += 1) {
      const key = addDays(startKey, offset);
      if (!isSunday(key)) dates.push(key);
    }

    return {
      dates,
      endKey: addDays(startKey, profileDuration.days - 1),
      durationLabel: profileDuration.label,
    };
  }

  // InternshipGroup.durationDays is a count of working days. The group
  // scheduler excludes Sundays, so use the same rule for the mail summary.
  const groupWorkingDays = Number(group?.durationDays);
  if (Number.isInteger(groupWorkingDays) && groupWorkingDays > 0) {
    const dates = [];
    let offset = 0;

    while (dates.length < groupWorkingDays && offset < 730) {
      const key = addDays(startKey, offset);
      if (!isSunday(key)) dates.push(key);
      offset += 1;
    }

    const endKey = normalizeDateKey(group?.actualEndDate) || dates.at(-1) || "";
    return {
      dates,
      endKey,
      durationLabel: `${groupWorkingDays} working days`,
    };
  }

  const storedEndKey = normalizeDateKey(group?.actualEndDate);
  if (storedEndKey && storedEndKey >= startKey) {
    const dates = [];
    const rangeDays = Math.min(730, dayDifference(startKey, storedEndKey) + 1);
    for (let offset = 0; offset < rangeDays; offset += 1) {
      const key = addDays(startKey, offset);
      if (!isSunday(key)) dates.push(key);
    }

    return {
      dates,
      endKey: storedEndKey,
      durationLabel: `${dates.length} working days`,
    };
  }

  return { dates: [], endKey: "", durationLabel: "Not available" };
}

function formatDateKey(dateKey) {
  if (!dateKey) return "Not available";

  const date = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return "Not available";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

/**
 * Builds a point-in-time progress snapshot for an intern.
 *
 * Records are counted once per date/session slot. Auto-generated manual-review
 * placeholders are intentionally excluded: they are not attendance evidence.
 * Pass throughAttendance for attendance-triggered messages so later sessions
 * cannot leak into an earlier event's snapshot.
 */
export function buildInternshipProgressSnapshot({
  user = {},
  group = user?.group || {},
  records = [],
  now = new Date(),
  throughAttendance = null,
} = {}) {
  const startKey =
    normalizeDateKey(user?.internshipStartDate) ||
    normalizeDateKey(group?.actualStartDate) ||
    normalizeDateKey(group?.plannedStartDate);

  const profileDuration = parseProfileDuration(user?.offerDuration);
  const schedule = getPlannedDates({ startKey, profileDuration, group });
  const plannedDateSet = new Set(schedule.dates);
  const todayKey = normalizeDateKey(now);

  const anchorKey = throughAttendance
    ? normalizeDateKey(throughAttendance.dateKey)
    : todayKey;
  const anchorSession = throughAttendance
    ? Number(throughAttendance.sessionNumber || 2)
    : 2;

  const slots = new Map();

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || record.autoGenerated === true) continue;

    const dateKey = normalizeDateKey(record.dateKey);
    const sessionNumber = Number(record.sessionNumber);
    const status = String(record.status || "").trim().toLowerCase();

    if (
      !dateKey ||
      !plannedDateSet.has(dateKey) ||
      ![1, 2].includes(sessionNumber) ||
      (ATTENDED_STATUSES.has(status) === false &&
        MISSED_STATUSES.has(status) === false &&
        PENDING_STATUSES.has(status) === false)
    ) {
      continue;
    }

    if (anchorKey && dateKey > anchorKey) continue;
    if (throughAttendance && dateKey === anchorKey && sessionNumber > anchorSession) {
      continue;
    }
    if (!throughAttendance && todayKey && dateKey > todayKey) continue;

    slots.set(`${dateKey}:${sessionNumber}`, { status });
  }

  let attended = 0;
  let missed = 0;
  let pending = 0;

  for (const slot of slots.values()) {
    if (ATTENDED_STATUSES.has(slot.status)) attended += 1;
    else if (MISSED_STATUSES.has(slot.status)) missed += 1;
    else if (PENDING_STATUSES.has(slot.status)) pending += 1;
  }

  const totalConducted = attended + missed + pending;
  const totalPlanned = schedule.dates.length * 2;
  const sessionsRemaining = schedule.dates.length
    ? Math.max(0, totalPlanned - totalConducted)
    : null;
  const daysRemaining = schedule.endKey && todayKey
    ? Math.max(0, dayDifference(todayKey, schedule.endKey))
    : null;

  return {
    totalSessionsConducted: totalConducted,
    totalAttendedSessions: attended,
    totalMissedSessions: missed,
    totalPendingSessions: pending,
    overallAttendancePercentage: totalConducted
      ? Number(((attended / totalConducted) * 100).toFixed(2))
      : 0,

    totalPlannedSessions: schedule.dates.length ? totalPlanned : null,
    sessionsRemaining,
    remainingSessions: sessionsRemaining,

    internshipDuration: schedule.durationLabel,
    internshipDurationLabel: schedule.durationLabel,
    internshipStartDate: formatDateKey(startKey),
    internshipEndDate: formatDateKey(schedule.endKey),
    internshipDaysRemaining: daysRemaining,
    internshipDaysRemainingLabel:
      daysRemaining === null
        ? "Not available"
        : daysRemaining === 0
          ? "0 calendar days (end date reached)"
          : `${daysRemaining} calendar days`,
    progressAvailable: Boolean(startKey && schedule.dates.length),
  };
}

export { normalizeDateKey };
