import { Router } from "express";
import mongoose from "mongoose";

import Attendance from "../models/Attendance.js";
import AttendanceSession from "../models/AttendanceSession.js";
import InternshipGroup from "../models/InternshipGroup.js";
import User from "../models/User.js";
import WalletTransaction from "../models/WalletTransaction.js";
import AppSettings from "../models/AppSettings.js";
import Notification from "../models/Notification.js";

import {
  requireAuth,
  requireRegisteredIntern,
  requireAdmin,
} from "../middleware/auth.js";

import { asyncHandler } from "../utils/asyncHandler.js";
import { HttpError } from "../utils/httpError.js";

import { syncMissedAttendanceForIntern } from "../services/attendanceMissedTracker.js";
import {
  handleAttendanceSubmitted,
  handleAttendanceMissed,
} from "../services/sessionMail/attendanceEvent.service.js";

const router = Router();

/**
 * Keep one private reminder per intern. If the intern already read it but
 * still has no gender selected, make the existing reminder unread again.
 */
async function ensureGenderAttendanceReminder(user) {
  const code = "gender-required-for-attendance";
  const existing = await Notification.findOne({
    targetUser: user._id,
    code,
  });

  if (existing) {
    await Notification.updateOne(
      { _id: existing._id },
      { $pull: { readBy: user._id } },
    );
    return;
  }

  await Notification.create({
    title: "Complete your profile before marking attendance",
    message:
      "Attendance requires a gender selection in your profile. Open My Account → Profile preferences → Gender, choose an option (Female, Male, Non-binary, or Prefer not to say), and select Save preference. Then return to Attendance and start your session again.",
    link: "",
    targetGroup: user.group || null,
    targetUser: user._id,
    code,
    createdBy: user._id,
  });
}

/* -------------------------------------------------------------------------- */
/* Constants and date/time helpers                                            */
/* -------------------------------------------------------------------------- */

const IST = "Asia/Kolkata";

const dateKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const isSunday = (key) => {
  const date = new Date(`${key}T12:00:00+05:30`);

  return !Number.isNaN(date.getTime()) && date.getDay() === 0;
};

const istSeconds = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, Number(part.value)]),
  );

  return (
    (values.hour || 0) * 3600 + (values.minute || 0) * 60 + (values.second || 0)
  );
};

// const defaultSchedule = {
//   firstStart: "09:30",
//   firstEnd: "12:30",
//   secondStart: "13:00",
//   secondEnd: "15:30",
//   minimumSeconds: Number(process.env.ATTENDANCE_MIN_SECONDS || 50),
// };
const DEFAULT_MINIMUM_SECONDS = Number(
  process.env.ATTENDANCE_MIN_SECONDS || 50,
);

const toMinutes = (value) => {
  const match = String(value || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);

  if (!match) return NaN;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) return NaN;

  return hours * 60 + minutes;
};

const prettyTime = (value) => {
  const minutes = toMinutes(value);

  if (!Number.isFinite(minutes)) {
    return "Time unavailable";
  }

  const hours = Math.floor(minutes / 60);
  const minute = minutes % 60;

  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;

  return `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
};

// const getSchedule = async () => {
//   const saved = await AppSettings.findOne({
//     key: "attendance-schedule",
//   }).lean();

//   return {
//     ...defaultSchedule,
//     ...(saved?.value || {}),
//   };
// };
const getSchedule = async () => {
  const saved = await AppSettings.findOne({
    key: "attendance-schedule",
  }).lean();

  const value = saved?.value;

  const requiredTimes = [
    value?.firstStart,
    value?.firstEnd,
    value?.secondStart,
    value?.secondEnd,
  ];

  if (!value || requiredTimes.some((item) => !String(item || "").trim())) {
    throw new HttpError(
      503,
      "Attendance timings are not saved. Open Admin > Attendance timings and save both sessions first.",
    );
  }

  return {
    firstStart: String(value.firstStart).trim(),
    firstEnd: String(value.firstEnd).trim(),
    secondStart: String(value.secondStart).trim(),
    secondEnd: String(value.secondEnd).trim(),
    minimumSeconds: Number(
      value.minimumSeconds || DEFAULT_MINIMUM_SECONDS || 50,
    ),
  };
};

// const getMinimumSeconds = (schedule) => {
//   const seconds = Number(
//     schedule?.minimumSeconds ||
//       process.env.ATTENDANCE_MIN_SECONDS ||
//       defaultSchedule.minimumSeconds,
//   );

//   return Number.isFinite(seconds) && seconds > 0 ? seconds : 50;
// };
const getMinimumSeconds = (schedule) => {
  const seconds = Number(
    schedule?.minimumSeconds ||
      process.env.ATTENDANCE_MIN_SECONDS ||
      DEFAULT_MINIMUM_SECONDS,
  );

  return Number.isFinite(seconds) && seconds > 0 ? seconds : 50;
};

const validateSchedule = (schedule) => {
  const values = [
    toMinutes(schedule.firstStart),
    toMinutes(schedule.firstEnd),
    toMinutes(schedule.secondStart),
    toMinutes(schedule.secondEnd),
  ];

  const [firstStart, firstEnd, secondStart, secondEnd] = values;

  if (
    values.some((value) => !Number.isFinite(value)) ||
    firstStart >= firstEnd ||
    secondStart >= secondEnd ||
    firstEnd > secondStart
  ) {
    throw new HttpError(
      500,
      "The attendance schedule is invalid. Please contact the administrator.",
    );
  }

  return {
    firstStart,
    firstEnd,
    secondStart,
    secondEnd,
  };
};

const buildWindows = (schedule, secondsNow) => {
  const validated = validateSchedule(schedule);
  const minimumSeconds = getMinimumSeconds(schedule);

  // const makeWindow = (start, end) => {
  //   const startTime = `${Math.floor(start / 60)}:${String(start % 60).padStart(2, "0")}`;

  //   const endTime = `${Math.floor(end / 60)}:${String(end % 60).padStart(2, "0")}`;

  //   return {
  //     start,
  //     end,
  //     label: `${prettyTime(startTime)} – ${prettyTime(endTime)}`,
  //     open: secondsNow >= start * 60 && secondsNow + minimumSeconds <= end * 60,
  //   };
  // };
  const makeWindow = (start, end) => {
    const startTime = `${Math.floor(start / 60)}:${String(start % 60).padStart(2, "0")}`;
    const endTime = `${Math.floor(end / 60)}:${String(end % 60).padStart(2, "0")}`;

    const inClockWindow = secondsNow >= start * 60 && secondsNow < end * 60;

    const enoughTimeToComplete =
      secondsNow >= start * 60 && secondsNow + minimumSeconds <= end * 60;

    return {
      start,
      end,
      label: `${prettyTime(startTime)} – ${prettyTime(endTime)}`,
      open: inClockWindow,
      canStart: enoughTimeToComplete,
      closingSoon: inClockWindow && !enoughTimeToComplete,
    };
  };

  return {
    1: makeWindow(validated.firstStart, validated.firstEnd),

    2: makeWindow(validated.secondStart, validated.secondEnd),
  };
};

// const isAutoGeneratedReviewRecord = (record) => {
//   if (!record) return false;

//   if (record.autoGenerated === true) return true;

//   if (record.autoGenerated === false) return false;

//   // Backward compatibility for older generated placeholders.
//   return (
//     Array.isArray(record.approvalHistory) &&
//     record.approvalHistory.some((entry) =>
//       String(entry?.note || "").includes("AUTO-GENERATED REVIEW ENTRY"),
//     )
//   );
// };

// const getWorkingEndDateKey = (startDate, durationDays) => {
//   if (!startDate) return null;

//   const duration = Number(durationDays || 28);

//   if (!Number.isInteger(duration) || duration < 1) {
//     return null;
//   }

//   const startKey = dateKey(new Date(startDate));
//   const [year, month, day] = startKey.split("-").map(Number);

//   const cursor = new Date(Date.UTC(year, month - 1, day));

//   let workingDays = 0;
//   let endKey = null;

//   while (workingDays < duration) {
//     const currentKey = [
//       cursor.getUTCFullYear(),
//       String(cursor.getUTCMonth() + 1).padStart(2, "0"),
//       String(cursor.getUTCDate()).padStart(2, "0"),
//     ].join("-");

//     if (cursor.getUTCDay() !== 0) {
//       workingDays += 1;
//       endKey = currentKey;
//     }

//     cursor.setUTCDate(cursor.getUTCDate() + 1);
//   }

//   return endKey;
// };

// const activeDate = (group, key) => {
//   if (!group?.actualStartDate || !key) return false;

//   const startKey = dateKey(new Date(group.actualStartDate));

//   const calculatedEndKey = getWorkingEndDateKey(
//     group.actualStartDate,
//     group.durationDays,
//   );

//   const storedEndKey = group.actualEndDate
//     ? dateKey(new Date(group.actualEndDate))
//     : null;

//   const endKey =
//     calculatedEndKey && storedEndKey
//       ? calculatedEndKey > storedEndKey
//         ? calculatedEndKey
//         : storedEndKey
//       : calculatedEndKey || storedEndKey;

//   return key >= startKey && (!endKey || key <= endKey);
// };

const getWorkingEndDateKey = (startDate, durationDays) => {
  if (!startDate) return null;

  const duration = Number(durationDays || 28);

  if (!Number.isInteger(duration) || duration < 1) {
    return null;
  }

  const startKey = dateKey(new Date(startDate));

  const [year, month, day] = startKey.split("-").map(Number);

  const cursor = new Date(Date.UTC(year, month - 1, day));

  let workingDays = 0;
  let endKey = null;

  while (workingDays < duration) {
    const currentKey = [
      cursor.getUTCFullYear(),
      String(cursor.getUTCMonth() + 1).padStart(2, "0"),
      String(cursor.getUTCDate()).padStart(2, "0"),
    ].join("-");

    if (cursor.getUTCDay() !== 0) {
      workingDays += 1;
      endKey = currentKey;
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return endKey;
};

const activeDate = (group, key) => {
  if (!group?.actualStartDate || !key) {
    return false;
  }

  const startKey = dateKey(new Date(group.actualStartDate));

  const calculatedEndKey = getWorkingEndDateKey(
    group.actualStartDate,
    group.durationDays,
  );

  const storedEndKey = group.actualEndDate
    ? dateKey(new Date(group.actualEndDate))
    : null;

  const endKey =
    calculatedEndKey && storedEndKey
      ? calculatedEndKey > storedEndKey
        ? calculatedEndKey
        : storedEndKey
      : calculatedEndKey || storedEndKey;

  return key >= startKey && (!endKey || key <= endKey);
};
const eligibleStatus = ["approved", "admin_corrected_present"];

const isAutoGeneratedReviewRecord = (record) => {
  if (!record || record.status !== "pending") {
    return false;
  }

  if (record.autoGenerated === true) {
    return true;
  }

  if (record.autoGenerated === false) {
    return false;
  }

  // Backward compatibility for placeholders created before
  // the autoGenerated schema field was added.
  return (
    Array.isArray(record.approvalHistory) &&
    record.approvalHistory.some((entry) =>
      String(entry?.note || "").includes("AUTO-GENERATED REVIEW ENTRY"),
    )
  );
};

/* -------------------------------------------------------------------------- */
/* Attendance summary                                                         */
/* -------------------------------------------------------------------------- */

const recordSummary = (records) => {
  const safeRecords = Array.isArray(records) ? records : [];

  const approved = safeRecords.filter((record) =>
    eligibleStatus.includes(record.status),
  );

  return {
    approvedSessions: approved.length,

    approvedDays: new Set(approved.map((record) => record.dateKey)).size,

    pending: safeRecords.filter((record) => record.status === "pending").length,

    rejected: safeRecords.filter((record) => record.status === "rejected")
      .length,

    missed: safeRecords.filter((record) => record.status === "missed").length,

    adminCorrectedAbsent: safeRecords.filter(
      (record) => record.status === "admin_corrected_absent",
    ).length,
  };
};

/* -------------------------------------------------------------------------- */
/* Missed attendance reconciliation                                           */
/* -------------------------------------------------------------------------- */

/**
 * Reconcile the current day's sessions before returning attendance data.
 *
 * The background tracker is the primary missed-session mechanism.
 * This request-time check handles the small gap between a session window
 * closing and the next background scan.
 *
 * A reconciliation failure is logged but does not make the existing
 * attendance history inaccessible.
 */

const reconcileCurrentIntern = async (req) => {
  if (!req.user?.group) {
    return {
      synced: false,
      created: 0,
    };
  }

  try {
    const group = await InternshipGroup.findById(req.user.group).lean();

    if (!group) {
      return {
        synced: false,
        created: 0,
      };
    }

    const result = await syncMissedAttendanceForIntern({
      internId: req.user._id,
      group,
      now: new Date(),
    });

    return {
      synced: true,
      created: result.created || 0,
    };
  } catch (error) {
    console.error("[Attendance] Current-user missed reconciliation failed:", {
      internId: String(req.user._id),
      message: error?.message || String(error),
    });

    return {
      synced: false,
      created: 0,
    };
  }
};

/**
 * Read the latest count because req.user was loaded before the
 * reconciliation updated its missedAttendanceCount.
 */

const getLatestMissedCount = async (internId) => {
  const user = await User.findById(internId)
    .select("missedAttendanceCount")
    .lean();

  return Number(user?.missedAttendanceCount || 0);
};

/* -------------------------------------------------------------------------- */
/* Intern: today's attendance                                                 */
/* -------------------------------------------------------------------------- */

router.get(
  "/today",
  requireAuth,
  requireRegisteredIntern,
  asyncHandler(async (req, res) => {
    const key = dateKey();

    const reconciliation = await reconcileCurrentIntern(req);

    const group = await InternshipGroup.findById(req.user.group).lean();

    const records = await Attendance.find({
      intern: req.user._id,
      dateKey: key,
    })
      .sort({ sessionNumber: 1 })
      .lean();

    const schedule = await getSchedule();

    const minimumSeconds = getMinimumSeconds(schedule);

    // const windows = buildWindows(schedule, istSeconds());

    // const summary = recordSummary(records);
    const windows = buildWindows(schedule, istSeconds());

    const groupEligibleToday = Boolean(
      group &&
      group.status === "active" &&
      activeDate(group, key) &&
      !isSunday(key),
    );

    const getSessionAvailability = (sessionNumber) => {
      const window = windows[sessionNumber];
      const record = records.find(
        (item) => Number(item.sessionNumber) === sessionNumber,
      );

      let reason = "";

      if (!group) {
        reason = "You are not assigned to an internship group.";
      } else if (group.status !== "active") {
        reason = "Your internship group is not active.";
      } else if (!groupEligibleToday) {
        reason = isSunday(key)
          ? "Sunday is a scheduled holiday."
          : "Your internship period has ended or has not started.";
        // } else if (record && !["rejected"].includes(record.status)) {
        //   reason = `Session already has a ${record.status.replaceAll("_", " ")} record.`;
      } else if (
        record &&
        record.status !== "rejected" &&
        !isAutoGeneratedReviewRecord(record)
      ) {
        reason = `Session already has a ${record.status.replaceAll("_", " ")} record.`;
      } else if (!window.open) {
        reason = "This session's clock-time window is closed.";
      } else if (!window.canStart) {
        reason =
          "The session is closing. There is not enough time to complete the attendance wait.";
      }

      return {
        ...window,
        canStart: Boolean(
          groupEligibleToday &&
          window.canStart &&
          (!record ||
            record.status === "rejected" ||
            isAutoGeneratedReviewRecord(record)),
        ),
        availabilityReason: reason,
      };
    };

    const sessionAvailability = {
      first: getSessionAvailability(1),
      second: getSessionAvailability(2),
    };

    const summary = recordSummary(records);

    const missedAttendanceCount = await getLatestMissedCount(req.user._id);

    res.json({
      dateKey: key,

      isSunday: isSunday(key),

      groupStatus: group?.status || "registration",

      group: group
        ? {
            _id: group._id,
            name: group.name,
            description: group.description,
            status: group.status,
            actualStartDate: group.actualStartDate,
            actualEndDate: group.actualEndDate,
            durationDays: group.durationDays,
          }
        : null,

      records,

      summary,

      missedAttendanceCount,

      missedTrackingSynced: reconciliation.synced,

      minimumSeconds,

      // windows: {
      //   first: windows[1],
      //   second: windows[2],
      // },
      windows: sessionAvailability,

      serverTimeIST: new Intl.DateTimeFormat("en-IN", {
        timeZone: IST,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date()),
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Intern: start an individual attendance session                              */
/* -------------------------------------------------------------------------- */

router.post(
  "/session/start",
  requireAuth,
  requireRegisteredIntern,
  asyncHandler(async (req, res) => {
    const sessionNumber = Number(req.body.sessionNumber || 1);

    if (![1, 2].includes(sessionNumber)) {
      throw new HttpError(400, "Choose a valid attendance session.");
    }

    if (!req.user.gender) {
      await ensureGenderAttendanceReminder(req.user);

      throw new HttpError(
        403,
        "Please select your gender in My Account → Profile preferences → Gender, then select Save preference. We have also sent you a notification with the steps.",
        "GENDER_REQUIRED",
      );
    }

    const group = await InternshipGroup.findById(req.user.group);

    if (!group || group.status !== "active" || !group.actualStartDate) {
      throw new HttpError(
        403,
        "Your internship has not started yet. Please contact your group admin.",
      );
    }

    const now = new Date();
    const key = dateKey(now);

    if (!activeDate(group, key)) {
      throw new HttpError(
        403,
        "Attendance is available only during your group internship dates.",
      );
    }

    if (isSunday(key)) {
      throw new HttpError(
        403,
        "Sunday is a holiday. Please come back tomorrow.",
      );
    }

    const schedule = await getSchedule();

    const minimumSeconds = getMinimumSeconds(schedule);

    const secondsNow = istSeconds(now);

    const windows = buildWindows(schedule, secondsNow);

    const window = windows[sessionNumber];

    if (
      secondsNow < window.start * 60 ||
      secondsNow + minimumSeconds > window.end * 60
    ) {
      throw new HttpError(
        403,
        `Session ${sessionNumber} is available ${window.label} IST, with enough time to complete the wait.`,
      );
    }

    /*
     * IMPORTANT:
     *
     * Session 1 and Session 2 are completely independent.
     *
     * There is deliberately NO query checking whether Session 1
     * has been approved before allowing Session 2 to start.
     *
     * Each session has its own time window and attendance record.
     */

    const existing = await Attendance.findOne({
      intern: req.user._id,
      dateKey: key,
      sessionNumber,
    });

    /*
     * Only a rejected record may be resubmitted.
     *
     * A missed record is not eligible for a new submission after
     * its attendance window has closed.
     */

    // if (existing && existing.status !== "rejected") {
    if (
      existing &&
      existing.status !== "rejected" &&
      !isAutoGeneratedReviewRecord(existing)
    ) {
      if (existing.status === "pending") {
        throw new HttpError(
          409,
          "Your attendance request is waiting for admin approval.",
        );
      }

      if (existing.status === "missed") {
        throw new HttpError(
          409,
          "This attendance window has already been recorded as missed.",
        );
      }

      throw new HttpError(
        409,
        "This attendance session has already been recorded.",
      );
    }

    const session = await AttendanceSession.create({
      intern: req.user._id,
      group: group._id,
      dateKey: key,
      sessionNumber,
      startedAt: now,
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    });

    res.status(201).json({
      sessionId: session._id,
      sessionNumber,
      startedAt: session.startedAt,
      minimumSeconds,

      message:
        "Keep this page open until the timer completes, then submit your attendance request.",
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Intern: submit an individual attendance session                             */
/* -------------------------------------------------------------------------- */

router.post(
  "/session/:id/mark",
  requireAuth,
  requireRegisteredIntern,
  asyncHandler(async (req, res) => {
    const session = await AttendanceSession.findOne({
      _id: req.params.id,
      intern: req.user._id,
      consumedAt: null,
      expiresAt: {
        $gt: new Date(),
      },
    });

    if (!session) {
      throw new HttpError(
        404,
        "Attendance session expired or not found. Start again.",
      );
    }

    const schedule = await getSchedule();

    const minimumSeconds = getMinimumSeconds(schedule);

    const minimumMs = minimumSeconds * 1000;

    const elapsed = Date.now() - session.startedAt.getTime();

    if (elapsed < minimumMs) {
      throw new HttpError(
        400,
        `Please wait ${Math.ceil(
          (minimumMs - elapsed) / 1000,
        )} more seconds before submitting.`,
      );
    }

    if (String(session.group) !== String(req.user.group)) {
      throw new HttpError(
        403,
        "This attendance session belongs to a different group.",
      );
    }

    const group = await InternshipGroup.findById(session.group);

    if (
      !group ||
      group.status !== "active" ||
      !activeDate(group, session.dateKey)
    ) {
      throw new HttpError(
        403,
        "This internship group is not active for this date.",
      );
    }

    if (isSunday(session.dateKey)) {
      throw new HttpError(403, "Sunday is a holiday.");
    }

    const currentSeconds = istSeconds();

    const currentWindow = buildWindows(schedule, currentSeconds)[
      session.sessionNumber
    ];

    if (
      currentSeconds < currentWindow.start * 60 ||
      currentSeconds > currentWindow.end * 60
    ) {
      throw new HttpError(
        403,
        `The attendance window has closed. Requests must be submitted ${currentWindow.label} IST.`,
      );
    }

    /*
     * No first-session approval prerequisite.
     * Either session can be submitted independently.
     */

    session.consumedAt = new Date();

    await session.save();

    let attendance;

    try {
      const existing = await Attendance.findOne({
        intern: req.user._id,
        dateKey: session.dateKey,
        sessionNumber: session.sessionNumber,
      });

      if (
        existing &&
        (existing.status === "rejected" ||
          isAutoGeneratedReviewRecord(existing))
      ) {
        const replacingGeneratedPlaceholder =
          isAutoGeneratedReviewRecord(existing);

        existing.approvalHistory.push({
          action: "submitted",
          actor: req.user._id,
          at: new Date(),
          note: replacingGeneratedPlaceholder
            ? "Real intern attendance submitted during the session window; the auto-generated review placeholder was replaced."
            : "Resubmitted after rejection",
        });

        existing.status = "pending";
        existing.autoGenerated = false;

        existing.sessionStartedAt = session.startedAt;
        existing.markedAt = new Date();

        existing.rejectedAt = undefined;
        existing.rejectedBy = undefined;
        existing.rejectionReason = undefined;

        existing.rewardIssued = false;
        existing.rewardAmount = 0;

        existing.missedAt = undefined;
        existing.missedReason = undefined;
        existing.missedSource = undefined;

        attendance = await existing.save();
      } else if (existing) {
        throw new HttpError(
          409,
          "This attendance session has already been recorded.",
        );
      } else {
        attendance = await Attendance.create({
          intern: req.user._id,
          group: group._id,
          autoGenerated: false,
          dateKey: session.dateKey,
          sessionNumber: session.sessionNumber,

          status: "pending",

          sessionStartedAt: session.startedAt,
          markedAt: new Date(),

          rewardIssued: false,
          rewardAmount: 0,

          approvalHistory: [
            {
              action: "submitted",
              actor: req.user._id,
              at: new Date(),
              note: "Attendance submitted",
            },
          ],
        });
      }
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }

      if (error?.code === 11000) {
        throw new HttpError(
          409,
          "This attendance request has already been submitted.",
        );
      }

      throw error;
    }

    // Queue attendance milestone emails after a real submission.
    // Mail failures must never prevent attendance from being saved.
    try {
      const mailResult = await handleAttendanceSubmitted({
        internId: req.user._id,
        attendanceId: attendance._id,
      });

      if (mailResult.queued?.length) {
        console.info("[SessionMail] Attendance milestone queued:", {
          internId: String(req.user._id),
          templates: mailResult.queued,
        });
      }
    } catch (mailError) {
      console.error(
        "[SessionMail] Attendance submission event failed:",
        mailError?.message || mailError,
      );
    }

    res.status(201).json({
      message: `Session ${session.sessionNumber} attendance request sent. It will count only after admin approval.`,

      attendance,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Intern: all attendance records                                             */
/* -------------------------------------------------------------------------- */

router.get(
  "/mine",
  requireAuth,
  requireRegisteredIntern,
  asyncHandler(async (req, res) => {
    const reconciliation = await reconcileCurrentIntern(req);

    const from = String(req.query.from || "").slice(0, 10);

    const to = String(req.query.to || "").slice(0, 10);

    const filter = {
      intern: req.user._id,
    };

    if (from || to) {
      filter.dateKey = {
        ...(from ? { $gte: from } : {}),
        ...(to ? { $lte: to } : {}),
      };
    }

    const records = await Attendance.find(filter)
      .sort({
        dateKey: 1,
        sessionNumber: 1,
      })
      .lean();

    const missedAttendanceCount = await getLatestMissedCount(req.user._id);

    res.json({
      records,

      summary: recordSummary(records),

      missedAttendanceCount,

      missedTrackingSynced: reconciliation.synced,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Intern: attendance history                                                 */
/* -------------------------------------------------------------------------- */

router.get(
  "/history",
  requireAuth,
  requireRegisteredIntern,
  asyncHandler(async (req, res) => {
    const reconciliation = await reconcileCurrentIntern(req);

    const filter = {
      intern: req.user._id,
    };

    if (req.query.from || req.query.to) {
      filter.dateKey = {
        ...(req.query.from
          ? {
              $gte: String(req.query.from).slice(0, 10),
            }
          : {}),

        ...(req.query.to
          ? {
              $lte: String(req.query.to).slice(0, 10),
            }
          : {}),
      };
    }

    const records = await Attendance.find(filter)
      .sort({
        dateKey: -1,
        sessionNumber: 1,
      })
      .limit(500)
      .lean();

    const missedAttendanceCount = await getLatestMissedCount(req.user._id);

    res.json({
      records,

      summary: recordSummary(records),

      missedAttendanceCount,

      missedTrackingSynced: reconciliation.synced,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin: attendance report                                                   */
/* -------------------------------------------------------------------------- */

router.get(
  "/admin/report",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};

    if (req.query.groupId) {
      filter.group = req.query.groupId;
    }

    if (req.query.from || req.query.to) {
      filter.dateKey = {
        ...(req.query.from
          ? {
              $gte: String(req.query.from).slice(0, 10),
            }
          : {}),

        ...(req.query.to
          ? {
              $lte: String(req.query.to).slice(0, 10),
            }
          : {}),
      };
    }

    if (req.query.status) {
      filter.status = req.query.status;
    }

    if (req.query.sessionNumber) {
      const sessionNumber = Number(req.query.sessionNumber);

      if (![1, 2].includes(sessionNumber)) {
        throw new HttpError(400, "Choose a valid attendance session.");
      }

      filter.sessionNumber = sessionNumber;
    }

    const search = String(req.query.q || "").trim();
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escapedSearch, "i");
      const matchingInterns = await User.find({
        role: "intern",
        $or: [
          { name: searchRegex },
          { email: searchRegex },
          { internId: searchRegex },
        ],
      })
        .select("_id")
        .lean();

      filter.intern = { $in: matchingInterns.map((intern) => intern._id) };
    }

    const paginationRequested =
      req.query.page !== undefined || req.query.limit !== undefined;
    const pageValue = Number.parseInt(req.query.page, 10);
    const limitValue = Number.parseInt(req.query.limit, 10);
    const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
    const limit =
      Number.isFinite(limitValue) && limitValue > 0
        ? Math.min(limitValue, 100)
        : 10;

    const attendanceQuery = Attendance.find(filter)
      .populate({
        path: "intern",
        select:
          "name email internId domain group missedAttendanceCount offerSentStatus badge",
        populate: {
          path: "group",
          select: "name",
        },
      })
      .populate("approvedBy rejectedBy correctedBy", "name email")
      .sort({
        dateKey: -1,
        sessionNumber: 1,
      });

    let records;
    let pagination;

    if (paginationRequested) {
      const [total, pageRecords] = await Promise.all([
        Attendance.countDocuments(filter),
        attendanceQuery.skip((page - 1) * limit).limit(limit).lean(),
      ]);

      records = pageRecords;
      pagination = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      };
    } else {
      // Preserve the existing report response for dashboard and export callers.
      records = await attendanceQuery.limit(5000).lean();
    }

    res.json({
      records,
      ...(pagination ? { pagination } : {}),
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin: pending approvals                                                   */
/* -------------------------------------------------------------------------- */

router.get(
  "/admin/approvals",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {
      status: "pending",
    };

    if (req.query.groupId) {
      filter.group = req.query.groupId;
    }

    if (req.query.sessionNumber) {
      const sessionNumber = Number(req.query.sessionNumber);

      if (![1, 2].includes(sessionNumber)) {
        throw new HttpError(400, "Choose a valid attendance session.");
      }

      filter.sessionNumber = sessionNumber;
    }

    const records = await Attendance.find(filter)
      .populate(
        "intern",
        "name email internId domain whatsappNumber offerSentStatus badge",
      )
      .populate("group", "name status")
      .sort({
        dateKey: 1,
        sessionNumber: 1,
        markedAt: 1,
      })
      .limit(3000)
      .lean();

    res.json({
      records,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin: approve attendance and credit rewards                               */
/* -------------------------------------------------------------------------- */

router.post(
  "/admin/approvals/approve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      attendanceIds = [],
      groupId,
      sessionNumber,
      approveAll = false,
      confirmAutoGeneratedVerification = false,
      verificationNote: submittedVerificationNote = "",
    } = req.body;

    const verificationNote = String(submittedVerificationNote || "")
      .trim()
      .slice(0, 400);

    const filter = {
      status: "pending",
    };

    if (approveAll) {
      if (!groupId) {
        throw new HttpError(
          400,
          "Choose a group to approve all pending requests.",
        );
      }

      filter.group = groupId;

      // Approve-all intentionally includes every pending row in this group,
      // including system-generated review placeholders for manually added
      // interns. Those placeholders are still pending after their session
      // window closes and can be approved later by an administrator, but only
      // after the administrator supplies a verification/evidence note below.

      if (sessionNumber) {
        const parsedSession = Number(sessionNumber);

        if (![1, 2].includes(parsedSession)) {
          throw new HttpError(400, "Choose a valid attendance session.");
        }

        filter.sessionNumber = parsedSession;
      }
    } else {
      if (
        !Array.isArray(attendanceIds) ||
        !attendanceIds.length ||
        attendanceIds.length > 3000
      ) {
        throw new HttpError(
          400,
          "Select between 1 and 3000 attendance requests.",
        );
      }

      filter._id = {
        $in: attendanceIds,
      };
    }

    // Selected approval is intentionally independent of intern type. A record
    // is eligible when its ID was selected and its status is still pending.
    // Process one attendance record per transaction so one malformed/legacy
    // record cannot roll back every other selected record.
    const pendingRows = await Attendance.find(filter)
      .select("_id autoGenerated approvalHistory status")
      .lean();
    const attendanceRecordIds = pendingRows.map((record) => record._id);
    const generatedReviewCount = pendingRows.filter(
      isAutoGeneratedReviewRecord,
    ).length;

    if (
      generatedReviewCount > 0 &&
      (!confirmAutoGeneratedVerification || verificationNote.length < 10)
    ) {
      throw new HttpError(
        400,
        `${generatedReviewCount} system-generated review entr${generatedReviewCount === 1 ? "y requires" : "ies require"} verification. Confirm that you checked actual participation and provide an evidence note of at least 10 characters.`,
      );
    }

    let approvedCount = 0;
    const approvedIds = [];
    const failedRecords = [];
    const skippedIds = [];

    const approveOneAttendance = async (attendanceId) => {
      const txSession = await mongoose.startSession();
      let didApprove = false;

      try {
        await txSession.withTransaction(async () => {
          // Reset for a possible withTransaction callback retry.
          didApprove = false;

          const record = await Attendance.findOne({
            _id: attendanceId,
            status: "pending",
          })
            .session(txSession)
            .lean();

          // It may have been approved by another administrator after the
          // initial selection query. This is not an approval failure.
          if (!record) return;

          const internId = record.intern?._id || record.intern;
          if (!internId || !mongoose.isValidObjectId(internId)) {
            throw new Error(
              "This attendance request has no valid linked intern account.",
            );
          }

          const intern = await User.findById(internId)
            .select("_id internCashBalance")
            .session(txSession)
            .lean();

          if (!intern) {
            throw new Error("The linked intern account no longer exists.");
          }

          const isAutoGenerated = isAutoGeneratedReviewRecord(record);

          // The session window may already be closed. A pending request is
          // still eligible for an administrator's later decision. Generated
          // review placeholders additionally require an evidence note.
          if (
            isAutoGenerated &&
            (!confirmAutoGeneratedVerification || verificationNote.length < 10)
          ) {
            throw new Error(
              "This system-generated attendance entry requires an admin verification note of at least 10 characters.",
            );
          }

          const expectedReward = record.sessionNumber === 1 ? 1 : 3;
          const reference = `attendance:${record._id}`;

          // A previous interrupted/manual repair may already have created the
          // ledger row. Respect the unique (intern, reference) key and never
          // credit the same attendance twice.
          const existingWalletEntry = await WalletTransaction.findOne({
            intern: internId,
            reference,
          })
            .session(txSession)
            .lean();

          let reward = expectedReward;

          if (existingWalletEntry) {
            reward = Number(existingWalletEntry.amount || expectedReward);
          } else {
            // Normalize legacy null/missing balances before applying $inc.
            await User.updateOne(
              {
                _id: internId,
                $or: [
                  { internCashBalance: null },
                  { internCashBalance: { $exists: false } },
                ],
              },
              { $set: { internCashBalance: 0 } },
              { session: txSession },
            );

            const updatedIntern = await User.findByIdAndUpdate(
              internId,
              { $inc: { internCashBalance: reward } },
              { new: true, session: txSession, runValidators: true },
            );

            if (!updatedIntern) {
              throw new Error("The linked intern wallet could not be updated.");
            }

            await WalletTransaction.create(
              [
                {
                  intern: updatedIntern._id,
                  group: record.group,
                  amount: reward,
                  type:
                    record.sessionNumber === 1
                      ? "attendance_reward"
                      : "reattendance_reward",
                  reference,
                  description: `Session ${record.sessionNumber} attendance approved for ${record.dateKey}`,
                  balanceAfter: Number(updatedIntern.internCashBalance || 0),
                  createdBy: req.user._id,
                },
              ],
              { session: txSession },
            );
          }

          const approvedAt = new Date();
          const changed = await Attendance.findOneAndUpdate(
            {
              _id: record._id,
              status: "pending",
            },
            {
              $set: {
                status: "approved",
                autoGenerated: false,
                approvedAt,
                approvedBy: req.user._id,
                rewardIssued: true,
                rewardAmount: reward,
              },
              $push: {
                approvalHistory: {
                  action: "approved",
                  actor: req.user._id,
                  at: approvedAt,
                  note: isAutoGenerated
                    ? `Auto-generated attendance entry approved after admin verification. Evidence: ${verificationNote}`
                    : "Approved by admin",
                },
              },
            },
            { new: true, session: txSession },
          );

          if (!changed) {
            throw new Error(
              "The attendance request changed while it was being approved.",
            );
          }

          didApprove = true;
        });

        return didApprove;
      } finally {
        await txSession.endSession();
      }
    };

    // A small worker pool keeps 3000-record selections practical while
    // bounding concurrent MongoDB transactions and wallet writes.
    const MAX_CONCURRENT_APPROVALS = 4;
    let nextIndex = 0;

    const workers = Array.from(
      {
        length: Math.min(MAX_CONCURRENT_APPROVALS, attendanceRecordIds.length),
      },
      async () => {
        while (true) {
          const currentIndex = nextIndex++;
          if (currentIndex >= attendanceRecordIds.length) return;

          const attendanceId = attendanceRecordIds[currentIndex];

          try {
            const didApprove = await approveOneAttendance(attendanceId);
            if (didApprove) {
              approvedCount += 1;
              approvedIds.push(String(attendanceId));
            } else {
              skippedIds.push(String(attendanceId));
            }
          } catch (error) {
            const message = error?.message || String(error);
            failedRecords.push({
              id: String(attendanceId),
              message,
            });
            console.error("[Attendance] Individual approval failed:", {
              attendanceId: String(attendanceId),
              message,
              code: error?.code,
            });
          }
        }
      },
    );

    await Promise.all(workers);

    const remainingCount = await Attendance.countDocuments(filter);
    const complete = remainingCount === 0 && failedRecords.length === 0;
    const failedIds = failedRecords.map((record) => record.id);
    const firstFailure = failedRecords[0]?.message;

    res.json({
      complete,
      approvedCount,
      remainingCount,
      approvedIds,
      failedIds,
      skippedIds,
      failureDetails: failedRecords.slice(0, 10),
      message: failedRecords.length
        ? `${approvedCount} request(s) approved. ${remainingCount} request(s) remain pending. First error: ${firstFailure}`
        : remainingCount
          ? `${approvedCount} request(s) approved. ${remainingCount} request(s) are no longer pending or need a refresh.`
          : `${approvedCount} attendance request(s) approved and rewards credited.`,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin: reject pending attendance                                           */
/* -------------------------------------------------------------------------- */

router.post(
  "/admin/approvals/reject",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const ids = req.body.attendanceIds;

    const reason = String(req.body.reason || "").trim();

    if (!Array.isArray(ids) || !ids.length || !reason) {
      throw new HttpError(
        400,
        "Select attendance requests and provide a reason.",
      );
    }

    // const result = await Attendance.updateMany(
    //   {
    //     _id: {
    //       $in: ids,
    //     },
    //     status: "pending",
    //   },
    //   {
    //     $set: {
    //       status: "rejected",
    //       rejectedAt: new Date(),
    //       rejectedBy: req.user._id,
    //       rejectionReason: reason.slice(0, 500),
    //     },

    //     $push: {
    //       approvalHistory: {
    //         action: "rejected",
    //         actor: req.user._id,
    //         at: new Date(),
    //         note: reason.slice(0, 500),
    //       },
    //     },
    //   },
    // );
    const rejectionAt = new Date();

    const result = await Attendance.updateMany(
      {
        _id: {
          $in: ids,
        },
        status: "pending",
      },
      {
        $set: {
          status: "rejected",
          rejectedAt: rejectionAt,
          rejectedBy: req.user._id,
          rejectionReason: reason.slice(0, 500),
        },
        $push: {
          approvalHistory: {
            action: "rejected",
            actor: req.user._id,
            at: rejectionAt,
            note: reason.slice(0, 500),
          },
        },
      },
    );

    // Only process rows actually rejected by this operation.
    const rejectedRecords = await Attendance.find({
      _id: { $in: ids },
      status: "rejected",
      rejectedBy: req.user._id,
      rejectedAt: rejectionAt,
    })
      .select("_id intern")
      .lean();

    // A mail error must not roll back or interrupt bulk rejection.
    for (const record of rejectedRecords) {
      try {
        await handleAttendanceMissed({
          internId: record.intern,
          attendanceId: record._id,
        });
      } catch (mailError) {
        console.error("[SessionMail] Rejection event failed:", {
          attendanceId: String(record._id),
          message: mailError?.message || String(mailError),
        });
      }
    }

    res.json({
      message: `${result.modifiedCount} request(s) rejected. Interns can submit a new request during the same session window.`,

      rejectedCount: result.modifiedCount,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin: correct an existing attendance record                               */
/* -------------------------------------------------------------------------- */

router.post(
  "/admin/correct",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { internId, date, status, reason, sessionNumber = 1 } = req.body;

    if (
      ![
        "approved",
        "rejected",
        "admin_corrected_present",
        "admin_corrected_absent",
      ].includes(status) ||
      !reason
    ) {
      throw new HttpError(
        400,
        "Choose a valid status and provide a correction reason.",
      );
    }

    const parsedSession = Number(sessionNumber);

    if (![1, 2].includes(parsedSession)) {
      throw new HttpError(400, "Choose a valid attendance session.");
    }

    const lookup = String(internId || "")
      .trim()
      .toUpperCase();

    const criteria = mongoose.Types.ObjectId.isValid(String(internId || ""))
      ? {
          _id: internId,
          role: "intern",
        }
      : {
          internId: lookup,
          role: "intern",
        };

    const intern = await User.findOne(criteria);

    if (!intern) {
      throw new HttpError(404, "Intern not found.");
    }

    const recordId = await Attendance.findOne({
      intern: intern._id,
      dateKey: String(date || "").slice(0, 10),
      sessionNumber: parsedSession,
    }).select("_id");

    if (!recordId) {
      throw new HttpError(404, "Attendance record not found.");
    }

    const txSession = await mongoose.startSession();

    let updatedRecord;

    try {
      await txSession.withTransaction(async () => {
        const record = await Attendance.findById(recordId._id).session(
          txSession,
        );

        const user = await User.findById(intern._id).session(txSession);

        if (!record || !user) {
          throw new HttpError(404, "Attendance or intern record not found.");
        }

        const wasMissed = record.status === "missed";

        const wantsPresent = ["approved", "admin_corrected_present"].includes(
          status,
        );

        const reward = record.sessionNumber === 1 ? 1 : 3;

        /* ------------------------------------------------------------------ */
        /* Reward credit                                                       */
        /* ------------------------------------------------------------------ */

        if (wantsPresent && !record.rewardIssued) {
          user.internCashBalance += reward;

          await user.save({
            session: txSession,
          });

          await WalletTransaction.create(
            [
              {
                intern: user._id,
                group: record.group,
                amount: reward,

                type:
                  record.sessionNumber === 1
                    ? "attendance_reward"
                    : "reattendance_reward",

                reference: `attendance-correction-credit:${record._id}:${Date.now()}`,

                description: `Admin correction credit: session ${record.sessionNumber}, ${record.dateKey}`,

                balanceAfter: user.internCashBalance,
                createdBy: req.user._id,
              },
            ],
            {
              session: txSession,
            },
          );

          record.rewardIssued = true;
          record.rewardAmount = reward;
        }

        /* ------------------------------------------------------------------ */
        /* Reward reversal                                                     */
        /* ------------------------------------------------------------------ */

        if (!wantsPresent && record.rewardIssued) {
          const amount = Number(record.rewardAmount || reward);

          if (user.internCashBalance < amount) {
            throw new HttpError(
              409,
              "This reward cannot be reversed because the intern balance is lower than the credited amount. Review the wallet ledger before correcting.",
            );
          }

          user.internCashBalance -= amount;

          await user.save({
            session: txSession,
          });

          await WalletTransaction.create(
            [
              {
                intern: user._id,
                group: record.group,
                amount: -amount,
                type: "admin_adjustment",

                reference: `attendance-correction-debit:${record._id}:${Date.now()}`,

                description: `Admin correction reversal: session ${record.sessionNumber}, ${record.dateKey}`,

                balanceAfter: user.internCashBalance,
                createdBy: req.user._id,
              },
            ],
            {
              session: txSession,
            },
          );

          record.rewardIssued = false;
          record.rewardAmount = 0;
        }

        /* ------------------------------------------------------------------ */
        /* Remove missed reference after administrator correction            */
        /* ------------------------------------------------------------------ */

        if (wasMissed) {
          const missedRefs = Array.isArray(user.missedAttendanceRecords)
            ? user.missedAttendanceRecords
            : [];

          const hadReference = missedRefs.some(
            (id) => String(id) === String(record._id),
          );

          if (hadReference) {
            user.missedAttendanceRecords = missedRefs.filter(
              (id) => String(id) !== String(record._id),
            );

            user.missedAttendanceCount = Math.max(
              0,
              Number(user.missedAttendanceCount || 0) - 1,
            );

            await user.save({
              session: txSession,
            });
          }
        }

        /* ------------------------------------------------------------------ */
        /* Save correction                                                     */
        /* ------------------------------------------------------------------ */

        record.status = wantsPresent ? "admin_corrected_present" : status;

        record.correctedBy = req.user._id;

        record.correctionReason = String(reason).slice(0, 500);

        if (status === "rejected" || status === "admin_corrected_absent") {
          record.rejectedAt = new Date();
          record.rejectedBy = req.user._id;

          record.rejectionReason = String(reason).slice(0, 500);
        } else {
          record.rejectedAt = undefined;
          record.rejectedBy = undefined;
          record.rejectionReason = undefined;
        }

        record.approvalHistory.push({
          action: "corrected",
          actor: req.user._id,
          at: new Date(),
          note: String(reason).slice(0, 500),
        });

        if (wantsPresent) {
          record.approvedAt = new Date();
          record.approvedBy = req.user._id;
        } else {
          record.approvedAt = undefined;
          record.approvedBy = undefined;
        }

        if (wasMissed) {
          record.missedAt = undefined;
          record.missedReason = undefined;
          record.missedSource = undefined;
        }

        await record.save({
          session: txSession,
        });

        updatedRecord = record.toObject();
      });
    } finally {
      await txSession.endSession();
    }

    res.json({
      message:
        "Attendance correction saved with a wallet ledger adjustment where required.",

      record: updatedRecord,
    });
  }),
);

export default router;
