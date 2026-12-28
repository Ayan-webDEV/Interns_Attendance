import User from "../../models/User.js";
import Attendance from "../../models/Attendance.js";

import { getSessionMailModels } from "../../models/sessionMail/index.js";
import { enqueueSessionMail } from "./queue.service.js";
import { buildInternshipProgressSnapshot, normalizeDateKey } from "./progressSnapshot.service.js";

const HALF_WAY_SWEEP_COUNTER = "session-mail-halfway-sweep";
const HALF_WAY_SWEEP_INTERVAL_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MANUAL_ADDITION_TAG = "manual_admin_addition";

function durationUnitToDays(amount, unit = "") {
  const normalized = String(unit || "").toLowerCase();

  if (/year/.test(normalized)) return Math.round(amount * 365);
  if (/month/.test(normalized)) return Math.round(amount * 30);
  if (/week/.test(normalized)) return Math.round(amount * 7);
  if (/day/.test(normalized)) return Math.round(amount);

  // Match the existing LOR duration helper's numeric fallback.
  return Math.round(amount);
}

function parseDuration(value, fallbackDays) {
  if (value && typeof value === "object") {
    const directDays = Number(value.days ?? value.durationDays);

    if (Number.isFinite(directDays) && directDays > 0) {
      return {
        days: Math.round(directDays),
        label: `${Math.round(directDays)} days`,
      };
    }

    const amount = Number(value.amount ?? value.value);
    const unit = String(value.unit ?? value.type ?? "").trim();

    if (Number.isFinite(amount) && amount > 0) {
      const days = durationUnitToDays(amount, unit);

      return {
        days,
        label: `${amount} ${unit || "days"}`,
      };
    }

    value = value.duration ?? value.label ?? value.text ?? value.value ?? "";
  }

  //   const raw = String(value ?? "").trim();
  const raw = String(value ?? "").trim();
  const amount = Number.parseFloat(raw);

  if (Number.isFinite(amount) && amount > 0) {
    const normalized = raw.toLowerCase();

    const unit = /year/.test(normalized)
      ? "years"
      : /month/.test(normalized)
        ? "months"
        : /week/.test(normalized)
          ? "weeks"
          : "days";

    const days = durationUnitToDays(amount, unit);

    return {
      days,
      label: raw || `${amount} ${unit}`,
    };
  }

  const match = raw.match(
    /^(\d+(?:\.\d+)?)\s*(years?|months?|weeks?|days?)?$/i,
  );

  if (match) {
    const amount = Number(match[1]);
    const unit = match[2] || "days";
    const days = durationUnitToDays(amount, unit);

    if (days > 0) {
      return {
        days,
        label: `${amount} ${unit}`,
      };
    }
  }

  const fallback = Number(fallbackDays);

  if (Number.isFinite(fallback) && fallback > 0) {
    return {
      days: Math.round(fallback),
      label: `${Math.round(fallback)} days`,
    };
  }

  return null;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(value);
}

function getDashboardUrl() {
  return String(
    process.env.SESSION_MAIL_DASHBOARD_URL ||
      process.env.CLIENT_ORIGIN ||
      process.env.FRONTEND_URL ||
      "",
  ).trim();
}

/**
 * Sends halfway notifications for interns whose midpoint has passed.
 *
 * Account status is deliberately not restricted: active, suspended and
 * terminated intern accounts are all eligible when the internship dates
 * and email details are valid.
 */
export async function runInternshipHalfwayMailSweep({ now = new Date() } = {}) {
  const { Counter } = getSessionMailModels();

  const nowMs = now.getTime();

  // Ensure the sweep counter exists before attempting the atomic lock.
  await Counter.updateOne(
    { _id: HALF_WAY_SWEEP_COUNTER },
    {
      $setOnInsert: {
        value: 0,
      },
    },
    {
      upsert: true,
    },
  );

  // Only one backend instance can claim a sweep during each interval.
  const sweepLock = await Counter.findOneAndUpdate(
    {
      _id: HALF_WAY_SWEEP_COUNTER,
      value: {
        $lte: nowMs - HALF_WAY_SWEEP_INTERVAL_MS,
      },
    },
    {
      $set: {
        value: nowMs,
      },
    },
    {
      new: true,
    },
  );

  if (!sweepLock) {
    return {
      skipped: true,
      reason: "The halfway sweep already ran recently.",
      scanned: 0,
      queued: 0,
      skippedInterns: 0,
      errors: 0,
    };
  }

  const users = await User.find({
    role: "intern",
    email: {
      $type: "string",
      $ne: "",
    },
    internshipStartDate: {
      $type: "date",
    },
    offerSentStatus: {
      $ne: MANUAL_ADDITION_TAG,
    },
  })
    .select(
      "_id name email internId badge domain status offerSentStatus internshipStartDate offerDuration group",
    )
    .populate(
      "group",
      "name durationDays actualStartDate plannedStartDate actualEndDate",
    )
    .lean();

  const summary = {
    skipped: false,
    scanned: users.length,
    queued: 0,
    alreadyQueued: 0,
    skippedInterns: 0,
    errors: 0,
  };

  // Load attendance history in one query for this sweep rather than issuing
  // one query per intern. The shared snapshot helper filters each profile's
  // records to that intern's own start date and internship duration.
  const userIds = users.map((user) => user._id);
  const todayKey = normalizeDateKey(now);
  const attendanceRecords = userIds.length
    ? await Attendance.find({
        intern: { $in: userIds },
        dateKey: { $lte: todayKey },
      })
        .select("intern dateKey sessionNumber status autoGenerated")
        .lean()
    : [];

  const attendanceByIntern = new Map();
  for (const record of attendanceRecords) {
    const key = String(record.intern);
    if (!attendanceByIntern.has(key)) attendanceByIntern.set(key, []);
    attendanceByIntern.get(key).push(record);
  }

  for (const user of users) {
    try {
      if (user.offerSentStatus === MANUAL_ADDITION_TAG) {
        summary.skippedInterns += 1;
        continue;
      }

      const startDate = new Date(user.internshipStartDate);

      if (Number.isNaN(startDate.getTime())) {
        summary.skippedInterns += 1;
        continue;
      }

      const duration = parseDuration(
        user.offerDuration,
        user.group?.durationDays,
      );

      if (!duration?.days) {
        summary.skippedInterns += 1;
        continue;
      }

      const halfwayOffsetDays = Math.ceil(duration.days / 2);

      const halfwayDate = new Date(
        startDate.getTime() + halfwayOffsetDays * DAY_MS,
      );

      const endDate = new Date(startDate.getTime() + duration.days * DAY_MS);

      const progressSnapshot = buildInternshipProgressSnapshot({
        user,
        group: user.group,
        records: attendanceByIntern.get(String(user._id)) || [],
        now,
      });

      // Do not enqueue before the actual halfway point.
      if (now.getTime() < halfwayDate.getTime()) {
        summary.skippedInterns += 1;
        continue;
      }

      const startKey = startDate.toISOString().slice(0, 10);

      const dedupeKey = [
        "internship-halfway",
        String(user._id),
        startKey,
        duration.days,
      ].join(":");

      const result = await enqueueSessionMail({
        dedupeKey,
        eventType: "internship_halfway",
        templateKey: "internship_halfway",

        internId: user._id,

        recipientEmail: user.email,
        recipientName: user.name || "",
        recipientBadge: user.badge || "",

        source: "automatic",

        templateData: {
          internName: user.name || "Intern",
          internId: user.internId || "",
          domain: user.domain || "General",
          accountStatus: user.status || "unknown",

          groupName: user.group?.name || "",

          internshipStartDate: formatDate(startDate),
          internshipHalfwayDate: formatDate(halfwayDate),
          internshipEndDate: formatDate(endDate),

          durationDays: duration.days,
          durationLabel: duration.label,

          ...progressSnapshot,

          dashboardUrl: getDashboardUrl(),
        },
      });

      if (result.created) {
        summary.queued += 1;
      } else {
        summary.alreadyQueued += 1;
      }
    } catch (error) {
      summary.errors += 1;

      console.error("[SessionMail] Internship halfway event failed:", {
        internId: String(user._id),
        message: error?.message || String(error),
      });
    }
  }

  console.info("[SessionMail] Internship halfway sweep completed:", summary);

  return summary;
}
