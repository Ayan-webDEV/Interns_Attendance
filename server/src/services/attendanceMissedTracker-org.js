// import Attendance from "../models/Attendance.js";
// import InternshipGroup from "../models/InternshipGroup.js";
// import User from "../models/User.js";
// import AppSettings from "../models/AppSettings.js";

// /* -------------------------------------------------------------------------- */
// /* Configuration                                                              */
// /* -------------------------------------------------------------------------- */

// const TRACKER_INTERVAL_MS = 60 * 1000;

// const IST_TIME_ZONE = "Asia/Kolkata";

// const DEFAULT_SCHEDULE = {
//   firstStart: "09:30",
//   firstEnd: "12:30",
//   secondStart: "13:00",
//   secondEnd: "15:30",
//   minimumSeconds: Number(process.env.ATTENDANCE_MIN_SECONDS || 50),
// };

// const MISSED_REASON =
//   "No attendance submission was recorded before the session window closed.";

// /*
//  * Prevent overlapping background scans within this server process.
//  * MongoDB's unique attendance index protects against duplicates across
//  * multiple processes or multiple backend instances.
//  */
// let trackerRunning = false;
// let trackerInterval = null;

// /* -------------------------------------------------------------------------- */
// /* Date and time helpers                                                      */
// /* -------------------------------------------------------------------------- */

// function getISTDateKey(date = new Date()) {
//   const parts = new Intl.DateTimeFormat("en-CA", {
//     timeZone: IST_TIME_ZONE,
//     year: "numeric",
//     month: "2-digit",
//     day: "2-digit",
//   }).formatToParts(date);

//   const values = Object.fromEntries(
//     parts.map((part) => [part.type, part.value]),
//   );

//   return `${values.year}-${values.month}-${values.day}`;
// }

// function getISTSeconds(date = new Date()) {
//   const parts = new Intl.DateTimeFormat("en-GB", {
//     timeZone: IST_TIME_ZONE,
//     hour: "2-digit",
//     minute: "2-digit",
//     second: "2-digit",
//     hourCycle: "h23",
//   }).formatToParts(date);

//   const values = Object.fromEntries(
//     parts.map((part) => [part.type, Number(part.value)]),
//   );

//   return values.hour * 3600 + values.minute * 60 + values.second;
// }

// function isSunday(dateKey) {
//   const date = new Date(`${dateKey}T12:00:00Z`);

//   return !Number.isNaN(date.getTime()) && date.getUTCDay() === 0;
// }

// /* -------------------------------------------------------------------------- */
// /* Schedule helpers                                                           */
// /* -------------------------------------------------------------------------- */

// function toMinutes(value) {
//   const match = String(value || "").match(/^(\d{2}):(\d{2})$/);

//   if (!match) return null;

//   const hours = Number(match[1]);
//   const minutes = Number(match[2]);

//   if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
//     return null;
//   }

//   return hours * 60 + minutes;
// }

// async function getSchedule() {
//   const saved = await AppSettings.findOne({
//     key: "attendance-schedule",
//   }).lean();

//   return {
//     ...DEFAULT_SCHEDULE,
//     ...(saved?.value || {}),
//   };
// }

// function getSessionWindows(schedule) {
//   const firstStart = toMinutes(schedule.firstStart);
//   const firstEnd = toMinutes(schedule.firstEnd);

//   const secondStart = toMinutes(schedule.secondStart);
//   const secondEnd = toMinutes(schedule.secondEnd);

//   const values = [firstStart, firstEnd, secondStart, secondEnd];

//   if (values.some((value) => value === null)) {
//     throw new Error(
//       "Invalid attendance schedule. Check the administrator attendance settings.",
//     );
//   }

//   if (
//     firstStart >= firstEnd ||
//     secondStart >= secondEnd ||
//     firstEnd > secondStart
//   ) {
//     throw new Error(
//       "Invalid attendance windows. The first session must finish before the second session starts.",
//     );
//   }

//   return {
//     1: {
//       sessionNumber: 1,
//       start: firstStart,
//       end: firstEnd,
//     },

//     2: {
//       sessionNumber: 2,
//       start: secondStart,
//       end: secondEnd,
//     },
//   };
// }

// /* -------------------------------------------------------------------------- */
// /* Group date eligibility                                                     */
// /* -------------------------------------------------------------------------- */

// /**
//  * This intentionally follows the same activeDate calculation currently
//  * used by attendance.routes.js.
//  *
//  * Keeping it consistent prevents the missed tracker from generating
//  * records for dates the existing attendance routes consider invalid.
//  */
// // function isGroupActiveOnDate(group, key) {
// //   if (!group?.actualStartDate) return false;

// //   const start = getISTDateKey(new Date(group.actualStartDate));

// //   const fallbackEnd = new Date(group.actualStartDate);

// //   fallbackEnd.setDate(fallbackEnd.getDate() + Number(group.durationDays || 28));

// //   const end = group.actualEndDate
// //     ? getISTDateKey(new Date(group.actualEndDate))
// //     : getISTDateKey(fallbackEnd);

// //   return key >= start && key <= end;
// // }
// // function isGroupActiveOnDate(group, key) {
// //   if (!group?.actualStartDate) return false;

// //   const duration = Number(group.durationDays || 28);

// //   if (!Number.isInteger(duration) || duration < 1) return false;

// //   const cursor = new Date(group.actualStartDate);
// //   cursor.setHours(12, 0, 0, 0);

// //   let workingDays = 0;

// //   while (workingDays < duration) {
// //     const currentKey = getISTDateKey(cursor);
// //     const currentDate = new Date(`${currentKey}T12:00:00+05:30`);

// //     if (currentDate.getDay() !== 0) {
// //       workingDays += 1;

// //       if (currentKey === key) return true;
// //     }

// //     if (currentKey > key) return false;

// //     cursor.setDate(cursor.getDate() + 1);
// //   }

// //   return false;
// // }

// function isGroupActiveOnDate(group, key) {
//   if (!group?.actualStartDate || !key) return false;

//   const startKey = getISTDateKey(new Date(group.actualStartDate));

//   // Use the same actual end date as the attendance API.
//   if (group.actualEndDate) {
//     const endKey = getISTDateKey(new Date(group.actualEndDate));

//     if (startKey > endKey) return false;

//     return key >= startKey && key <= endKey;
//   }

//   // Fallback for older groups.
//   const duration = Number(group.durationDays || 28);

//   if (!Number.isInteger(duration) || duration < 1) {
//     return false;
//   }

//   const cursor = new Date(`${startKey}T12:00:00+05:30`);

//   let workingDays = 0;

//   while (workingDays < duration) {
//     const currentKey = getISTDateKey(cursor);

//     const currentDate = new Date(`${currentKey}T12:00:00+05:30`);

//     if (currentDate.getDay() !== 0) {
//       workingDays++;

//       if (currentKey === key) return true;
//     }

//     if (currentKey > key) return false;

//     cursor.setDate(cursor.getDate() + 1);
//   }

//   return false;
// }

// /* -------------------------------------------------------------------------- */
// /* User reference synchronization                                              */
// /* -------------------------------------------------------------------------- */

// /**
//  * Adds the missed Attendance document reference to the User document.
//  *
//  * The query's $ne condition prevents the same missed record from
//  * incrementing missedAttendanceCount more than once.
//  *
//  * If the user update fails, the next tracker run can safely retry it.
//  */
// async function linkMissedRecordToUser(internId, attendanceId) {
//   if (!internId || !attendanceId) return false;

//   const result = await User.updateOne(
//     {
//       _id: internId,
//       missedAttendanceRecords: {
//         $ne: attendanceId,
//       },
//     },
//     {
//       $addToSet: {
//         missedAttendanceRecords: attendanceId,
//       },

//       $inc: {
//         missedAttendanceCount: 1,
//       },
//     },
//   );

//   return result.modifiedCount === 1;
// }

// /* -------------------------------------------------------------------------- */
// /* Existing attendance lookup                                                 */
// /* -------------------------------------------------------------------------- */

// async function synchronizeExistingMissedRecord(internId, attendance) {
//   if (!attendance) return false;

//   /*
//    * Never attach rejected, pending, approved or administrator-corrected
//    * attendance records to the missed-session array.
//    */
//   if (attendance.status !== "missed") {
//     return false;
//   }

//   await linkMissedRecordToUser(internId, attendance._id);

//   return true;
// }

// /* -------------------------------------------------------------------------- */
// /* Missed record creation                                                      */
// /* -------------------------------------------------------------------------- */

// async function createMissedRecord({
//   intern,
//   group,
//   dateKey,
//   sessionNumber,
//   now,
// }) {
//   const filter = {
//     intern: intern._id,
//     dateKey,
//     sessionNumber,
//   };

//   /*
//    * First check for any existing session record.
//    * Rejected records must remain rejected.
//    * Pending and approved records must remain unchanged.
//    * Administrator corrections must remain unchanged.
//    */
//   const existing = await Attendance.findOne(filter).select("_id status").lean();

//   if (existing) {
//     await synchronizeExistingMissedRecord(intern._id, existing);

//     return {
//       created: false,
//       alreadyRecorded: true,
//     };
//   }

//   /*
//    * Use an atomic upsert so simultaneous tracker executions cannot
//    * generate duplicate missed documents for the same session.
//    *
//    * The unique index is:
//    * { intern: 1, dateKey: 1, sessionNumber: 1 }
//    */
//   let result;

//   try {
//     result = await Attendance.updateOne(
//       filter,
//       {
//         $setOnInsert: {
//           intern: intern._id,
//           group: group._id,
//           dateKey,
//           sessionNumber,

//           status: "missed",

//           missedAt: now,
//           missedReason: MISSED_REASON,
//           missedSource: "automatic",

//           rewardIssued: false,
//           rewardAmount: 0,

//           approvalHistory: [
//             {
//               action: "missed",
//               at: now,
//               note: MISSED_REASON,
//             },
//           ],
//         },
//       },
//       {
//         upsert: true,
//         setDefaultsOnInsert: true,
//         runValidators: true,
//       },
//     );
//   } catch (error) {
//     /*
//      * Another request or tracker instance may have created the same
//      * attendance record between the initial lookup and this upsert.
//      *
//      * Do not treat this as a fatal tracker error. Re-read the winner.
//      */
//     if (error?.code === 11000) {
//       const concurrentRecord = await Attendance.findOne(filter)
//         .select("_id status")
//         .lean();

//       if (concurrentRecord) {
//         await synchronizeExistingMissedRecord(intern._id, concurrentRecord);
//       }

//       return {
//         created: false,
//         alreadyRecorded: true,
//       };
//     }

//     throw error;
//   }

//   const insertedId = result?.upsertedId;

//   if (!insertedId) {
//     /*
//      * No document was inserted. A matching attendance record already
//      * existed or was created concurrently.
//      */
//     const concurrentRecord = await Attendance.findOne(filter)
//       .select("_id status")
//       .lean();

//     if (concurrentRecord) {
//       await synchronizeExistingMissedRecord(intern._id, concurrentRecord);
//     }

//     return {
//       created: false,
//       alreadyRecorded: true,
//     };
//   }

//   /*
//    * A missed Attendance document was successfully created.
//    * Link it to User and increment the count exactly once.
//    */
//   await linkMissedRecordToUser(intern._id, insertedId);

//   return {
//     created: true,
//     alreadyRecorded: false,
//     attendanceId: insertedId,
//   };
// }

// /* -------------------------------------------------------------------------- */
// /* Per-intern missed attendance check                                          */
// /* -------------------------------------------------------------------------- */

// /**
//  * This function may be called by:
//  * 1. The background tracker.
//  * 2. The attendance API when today's data is requested.
//  *
//  * It checks both sessions independently.
//  */
// export async function syncMissedAttendanceForIntern({
//   internId,
//   group,
//   now = new Date(),
//   schedule: suppliedSchedule,
// } = {}) {
//   if (!internId || !group?._id) {
//     return {
//       created: 0,
//       skipped: 0,
//     };
//   }

//   if (group.status !== "active") {
//     return {
//       created: 0,
//       skipped: 0,
//     };
//   }

//   const key = getISTDateKey(now);
//   const secondsNow = getISTSeconds(now);

//   if (isSunday(key)) {
//     return {
//       created: 0,
//       skipped: 2,
//     };
//   }

//   if (!isGroupActiveOnDate(group, key)) {
//     return {
//       created: 0,
//       skipped: 2,
//     };
//   }

//   const schedule = suppliedSchedule || (await getSchedule());

//   const windows = getSessionWindows(schedule);

//   // const intern = await User.findOne({
//   //   _id: internId,
//   //   group: group._id,
//   //   role: "intern",
//   //   registrationComplete: true,
//   //   status: "active",
//   // })
//   const intern = await User.findOne({
//     _id: internId,
//     group: group._id,
//     role: "intern",
//     status: "active",

//     // Registered interns OR manually added interns.
//     $or: [
//       { registrationComplete: true },
//       { offerSentStatus: "manual_admin_addition" },
//     ],
//   })
//     .select("_id")
//     .lean();

//   if (!intern) {
//     return {
//       created: 0,
//       skipped: 2,
//     };
//   }

//   let created = 0;
//   let skipped = 0;

//   /*
//    * Each session is evaluated separately.
//    *
//    * A missed first session does not prevent the second session
//    * from being attended or tracked independently.
//    */
//   for (const sessionNumber of [1, 2]) {
//     const window = windows[sessionNumber];

//     /*
//      * The existing mark route permits submissions at the exact end
//      * second because it rejects only when currentSeconds > end.
//      *
//      * Therefore, generate the missed record strictly after the
//      * window has ended, not at the exact boundary.
//      */
//     const windowClosed = secondsNow > window.end * 60;

//     if (!windowClosed) {
//       skipped += 1;
//       continue;
//     }

//     const result = await createMissedRecord({
//       intern,
//       group,
//       dateKey: key,
//       sessionNumber,
//       now,
//     });

//     if (result.created) {
//       created += 1;
//     } else {
//       skipped += 1;
//     }
//   }

//   return {
//     created,
//     skipped,
//   };
// }

// /* -------------------------------------------------------------------------- */
// /* Background tracker                                                         */
// /* -------------------------------------------------------------------------- */

// /**
//  * Scans active groups and registered interns for the current IST date.
//  *
//  * Runs periodically. Each session is checked independently.
//  *
//  * A failed User reference update is repaired on a later scan because
//  * already-existing missed Attendance records are checked again.
//  */
// export async function runMissedAttendanceTracker({ now = new Date() } = {}) {
//   if (trackerRunning) {
//     return {
//       skipped: true,
//       reason: "A tracker scan is already running.",
//     };
//   }

//   trackerRunning = true;

//   const summary = {
//     groupsChecked: 0,
//     internsChecked: 0,
//     missedCreated: 0,
//     skipped: 0,
//     errors: 0,
//   };

//   try {
//     const key = getISTDateKey(now);

//     if (isSunday(key)) {
//       return {
//         ...summary,
//         skipped: 0,
//         holiday: true,
//       };
//     }

//     const schedule = await getSchedule();

//     // Validate the current schedule before generating any records.
//     getSessionWindows(schedule);

//     const groups = await InternshipGroup.find({
//       status: "active",
//       actualStartDate: { $ne: null },
//     }).lean();

//     for (const group of groups) {
//       summary.groupsChecked += 1;

//       if (!isGroupActiveOnDate(group, key)) {
//         continue;
//       }

//       const interns = await User.find({
//         group: group._id,
//         role: "intern",
//         status: "active",

//         // Include normally registered and manually added interns.
//         $or: [
//           { registrationComplete: true },
//           { offerSentStatus: "manual_admin_addition" },
//         ],
//       })
//         .select("_id")
//         .lean();

//       for (const intern of interns) {
//         summary.internsChecked += 1;

//         try {
//           const result = await syncMissedAttendanceForIntern({
//             internId: intern._id,
//             group,
//             now,
//             schedule,
//           });

//           summary.missedCreated += result.created || 0;
//           summary.skipped += result.skipped || 0;
//         } catch (error) {
//           summary.errors += 1;

//           console.error("[AttendanceMissedTracker] Intern processing failed:", {
//             internId: String(intern._id),
//             groupId: String(group._id),
//             dateKey: key,
//             message: error?.message || String(error),
//           });
//         }
//       }
//     }

//     if (summary.missedCreated > 0 || summary.errors > 0) {
//       console.info("[AttendanceMissedTracker] Scan completed:", summary);
//     }

//     return summary;
//   } catch (error) {
//     console.error(
//       "[AttendanceMissedTracker] Scan failed:",
//       error?.message || error,
//     );

//     throw error;
//   } finally {
//     trackerRunning = false;
//   }
// }

// /* -------------------------------------------------------------------------- */
// /* Tracker startup                                                            */
// /* -------------------------------------------------------------------------- */

// /**
//  * Start after MongoDB successfully connects.
//  *
//  * The first scan is started immediately; subsequent scans run once
//  * per minute.
//  *
//  * Returns a stop function for controlled shutdown or tests.
//  */
// export function startMissedAttendanceTracker({
//   intervalMs = TRACKER_INTERVAL_MS,
// } = {}) {
//   if (trackerInterval) {
//     console.info("[AttendanceMissedTracker] Tracker is already running.");

//     return stopMissedAttendanceTracker;
//   }

//   const safeInterval = Number(intervalMs);

//   const effectiveInterval =
//     Number.isFinite(safeInterval) && safeInterval >= 5000
//       ? safeInterval
//       : TRACKER_INTERVAL_MS;

//   console.info(
//     `[AttendanceMissedTracker] Started. Scan interval: ${effectiveInterval}ms`,
//   );

//   /*
//    * Initial scan.
//    */
//   runMissedAttendanceTracker().catch((error) => {
//     console.error(
//       "[AttendanceMissedTracker] Initial scan failed:",
//       error?.message || error,
//     );
//   });

//   /*
//    * Repeated scans.
//    */
//   trackerInterval = setInterval(() => {
//     runMissedAttendanceTracker().catch((error) => {
//       console.error(
//         "[AttendanceMissedTracker] Scheduled scan failed:",
//         error?.message || error,
//       );
//     });
//   }, effectiveInterval);

//   // The tracker should not prevent the Node.js process from exiting.
//   trackerInterval.unref?.();

//   return stopMissedAttendanceTracker;
// }

// /* -------------------------------------------------------------------------- */
// /* Tracker shutdown                                                           */
// /* -------------------------------------------------------------------------- */

// export function stopMissedAttendanceTracker() {
//   if (trackerInterval) {
//     clearInterval(trackerInterval);
//     trackerInterval = null;

//     console.info("[AttendanceMissedTracker] Tracker stopped.");
//   }
// }

import Attendance from "../models/Attendance.js";
import InternshipGroup from "../models/InternshipGroup.js";
import User from "../models/User.js";
import AppSettings from "../models/AppSettings.js";
import { handleAttendanceMissed } from "./sessionMail/attendanceEvent.service.js";

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

const TRACKER_INTERVAL_MS = 60 * 1000;

const IST_TIME_ZONE = "Asia/Kolkata";

// const DEFAULT_SCHEDULE = {
//   firstStart: "09:30",
//   firstEnd: "12:30",
//   secondStart: "13:00",
//   secondEnd: "15:30",
//   minimumSeconds: Number(process.env.ATTENDANCE_MIN_SECONDS || 50),
// };

const DEFAULT_MINIMUM_SECONDS = Number(
  process.env.ATTENDANCE_MIN_SECONDS || 50,
);

const MANUAL_ADDITION_TAG = "manual_admin_addition";

const DEFAULT_AUTO_ATTENDANCE_START_DELAY_MINUTES = 30;
const DEFAULT_AUTO_ATTENDANCE_BATCH_SIZE = 30;
const DEFAULT_AUTO_ATTENDANCE_BATCH_INTERVAL_MINUTES = 5;
const DEFAULT_AUTO_ATTENDANCE_FINAL_SWEEP_MINUTES = 15;
const MANUAL_REVIEW_BULK_WRITE_SIZE = 500;

// Per-process cursors prevent re-reading or re-writing already-processed
// interns on every 60-second tracker scan. On restart, each queue hydrates
// its processed set once from Attendance, then resumes safely.
const manualQueueProgress = new Map();
const manualQueueProcessed = new Set();
const missedSessionProcessed = new Set();

const MISSED_REASON =
  "No attendance submission was recorded before the session window closed.";

/*
 * Prevent overlapping background scans within this server process.
 * MongoDB's unique attendance index protects against duplicates across
 * multiple processes or multiple backend instances.
 */
let trackerRunning = false;
let trackerInterval = null;

/* -------------------------------------------------------------------------- */
/* Date and time helpers                                                      */
/* -------------------------------------------------------------------------- */

function getISTDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function getISTSeconds(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, Number(part.value)]),
  );

  return values.hour * 3600 + values.minute * 60 + values.second;
}

function isSunday(dateKey) {
  const date = new Date(`${dateKey}T12:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.getUTCDay() === 0;
}

/* -------------------------------------------------------------------------- */
/* Schedule helpers                                                           */
/* -------------------------------------------------------------------------- */

function toMinutes(value) {
  const match = String(value || "").match(/^(\d{2}):(\d{2})$/);

  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

// async function getSchedule() {
//   const saved = await AppSettings.findOne({
//     key: "attendance-schedule",
//   }).lean();

//   return {
//     ...DEFAULT_SCHEDULE,
//     ...(saved?.value || {}),
//   };
// }
async function getSchedule() {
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
    throw new Error(
      "Attendance timings are not saved. Open Admin > Attendance timings and save both sessions first.",
    );
  }

  const schedule = {
    firstStart: String(value.firstStart).trim(),
    firstEnd: String(value.firstEnd).trim(),
    secondStart: String(value.secondStart).trim(),
    secondEnd: String(value.secondEnd).trim(),
    minimumSeconds: Number(
      value.minimumSeconds || DEFAULT_MINIMUM_SECONDS || 50,
    ),
    autoAttendanceStartDelayMinutes: Number(
      value.autoAttendanceStartDelayMinutes ??
        DEFAULT_AUTO_ATTENDANCE_START_DELAY_MINUTES,
    ),
    autoAttendanceBatchSize: Number(
      value.autoAttendanceBatchSize ?? DEFAULT_AUTO_ATTENDANCE_BATCH_SIZE,
    ),
    autoAttendanceBatchIntervalMinutes: Number(
      value.autoAttendanceBatchIntervalMinutes ??
        DEFAULT_AUTO_ATTENDANCE_BATCH_INTERVAL_MINUTES,
    ),
    autoAttendanceFinalSweepMinutes: Number(
      value.autoAttendanceFinalSweepMinutes ??
        DEFAULT_AUTO_ATTENDANCE_FINAL_SWEEP_MINUTES,
    ),
  };

  const autoSettings = [
    schedule.autoAttendanceStartDelayMinutes,
    schedule.autoAttendanceBatchSize,
    schedule.autoAttendanceBatchIntervalMinutes,
    schedule.autoAttendanceFinalSweepMinutes,
  ];

  if (
    autoSettings.some((item) => !Number.isInteger(item)) ||
    schedule.autoAttendanceStartDelayMinutes < 0 ||
    schedule.autoAttendanceStartDelayMinutes > 180 ||
    schedule.autoAttendanceBatchSize < 1 ||
    schedule.autoAttendanceBatchSize > 1000 ||
    schedule.autoAttendanceBatchIntervalMinutes < 1 ||
    schedule.autoAttendanceBatchIntervalMinutes > 60 ||
    schedule.autoAttendanceFinalSweepMinutes < 1 ||
    schedule.autoAttendanceFinalSweepMinutes > 180
  ) {
    throw new Error(
      "Automatic attendance settings are invalid. Review Admin > Attendance settings.",
    );
  }

  return schedule;
}

function getSessionWindows(schedule) {
  const firstStart = toMinutes(schedule.firstStart);
  const firstEnd = toMinutes(schedule.firstEnd);

  const secondStart = toMinutes(schedule.secondStart);
  const secondEnd = toMinutes(schedule.secondEnd);

  const values = [firstStart, firstEnd, secondStart, secondEnd];

  if (values.some((value) => value === null)) {
    throw new Error(
      "Invalid attendance schedule. Check the administrator attendance settings.",
    );
  }

  if (
    firstStart >= firstEnd ||
    secondStart >= secondEnd ||
    firstEnd > secondStart
  ) {
    throw new Error(
      "Invalid attendance windows. The first session must finish before the second session starts.",
    );
  }

  return {
    1: {
      sessionNumber: 1,
      start: firstStart,
      end: firstEnd,
    },

    2: {
      sessionNumber: 2,
      start: secondStart,
      end: secondEnd,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Group date eligibility                                                     */
/* -------------------------------------------------------------------------- */

/**
 * This intentionally follows the same activeDate calculation currently
 * used by attendance.routes.js.
 *
 * Keeping it consistent prevents the missed tracker from generating
 * records for dates the existing attendance routes consider invalid.
 */
// function isGroupActiveOnDate(group, key) {
//   if (!group?.actualStartDate) return false;

//   const start = getISTDateKey(new Date(group.actualStartDate));

//   const fallbackEnd = new Date(group.actualStartDate);

//   fallbackEnd.setDate(fallbackEnd.getDate() + Number(group.durationDays || 28));

//   const end = group.actualEndDate
//     ? getISTDateKey(new Date(group.actualEndDate))
//     : getISTDateKey(fallbackEnd);

//   return key >= start && key <= end;
// }
// function isGroupActiveOnDate(group, key) {
//   if (!group?.actualStartDate) return false;

//   const duration = Number(group.durationDays || 28);

//   if (!Number.isInteger(duration) || duration < 1) return false;

//   const cursor = new Date(group.actualStartDate);
//   cursor.setHours(12, 0, 0, 0);

//   let workingDays = 0;

//   while (workingDays < duration) {
//     const currentKey = getISTDateKey(cursor);
//     const currentDate = new Date(`${currentKey}T12:00:00+05:30`);

//     if (currentDate.getDay() !== 0) {
//       workingDays += 1;

//       if (currentKey === key) return true;
//     }

//     if (currentKey > key) return false;

//     cursor.setDate(cursor.getDate() + 1);
//   }

//   return false;
// }

// function isGroupActiveOnDate(group, key) {
//   if (!group?.actualStartDate || !key) return false;

//   const startKey = getISTDateKey(new Date(group.actualStartDate));

//   // Use the same actual end date as the attendance API.
//   if (group.actualEndDate) {
//     const endKey = getISTDateKey(new Date(group.actualEndDate));

//     if (startKey > endKey) return false;

//     return key >= startKey && key <= endKey;
//   }

//   // Fallback for older groups.
//   const duration = Number(group.durationDays || 28);

//   if (!Number.isInteger(duration) || duration < 1) {
//     return false;
//   }

//   const cursor = new Date(`${startKey}T12:00:00+05:30`);

//   let workingDays = 0;

//   while (workingDays < duration) {
//     const currentKey = getISTDateKey(cursor);

//     const currentDate = new Date(`${currentKey}T12:00:00+05:30`);

//     if (currentDate.getDay() !== 0) {
//       workingDays++;

//       if (currentKey === key) return true;
//     }

//     if (currentKey > key) return false;

//     cursor.setDate(cursor.getDate() + 1);
//   }

//   return false;
// }

// function getWorkingEndDateKey(startDate, durationDays) {
//   if (!startDate) return null;

//   const duration = Number(durationDays || 28);

//   if (!Number.isInteger(duration) || duration < 1) {
//     return null;
//   }

//   const startKey = getISTDateKey(new Date(startDate));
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
// }

// function isGroupActiveOnDate(group, key) {
//   if (!group?.actualStartDate || !key) return false;

//   const startKey = getISTDateKey(new Date(group.actualStartDate));

//   const calculatedEndKey = getWorkingEndDateKey(
//     group.actualStartDate,
//     group.durationDays,
//   );

//   const storedEndKey = group.actualEndDate
//     ? getISTDateKey(new Date(group.actualEndDate))
//     : null;

//   // Use the duration-derived end when the stored date is too early.
//   // Preserve a later saved date if the group has been extended.
//   const endKey =
//     calculatedEndKey && storedEndKey
//       ? calculatedEndKey > storedEndKey
//         ? calculatedEndKey
//         : storedEndKey
//       : calculatedEndKey || storedEndKey;

//   return key >= startKey && (!endKey || key <= endKey);
// }

function getWorkingEndDateKey(startDate, durationDays) {
  if (!startDate) return null;

  const duration = Number(durationDays || 28);

  if (!Number.isInteger(duration) || duration < 1) {
    return null;
  }

  const startKey = getISTDateKey(new Date(startDate));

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
}

function isGroupActiveOnDate(group, key) {
  if (!group?.actualStartDate || !key) {
    return false;
  }

  const startKey = getISTDateKey(new Date(group.actualStartDate));

  const calculatedEndKey = getWorkingEndDateKey(
    group.actualStartDate,
    group.durationDays,
  );

  const storedEndKey = group.actualEndDate
    ? getISTDateKey(new Date(group.actualEndDate))
    : null;

  const endKey =
    calculatedEndKey && storedEndKey
      ? calculatedEndKey > storedEndKey
        ? calculatedEndKey
        : storedEndKey
      : calculatedEndKey || storedEndKey;

  return key >= startKey && (!endKey || key <= endKey);
}

/* -------------------------------------------------------------------------- */
/* User reference synchronization                                              */
/* -------------------------------------------------------------------------- */

/**
 * Adds the missed Attendance document reference to the User document.
 *
 * The query's $ne condition prevents the same missed record from
 * incrementing missedAttendanceCount more than once.
 *
 * If the user update fails, the next tracker run can safely retry it.
 */
async function linkMissedRecordToUser(internId, attendanceId) {
  if (!internId || !attendanceId) return false;

  const result = await User.updateOne(
    {
      _id: internId,
      missedAttendanceRecords: {
        $ne: attendanceId,
      },
    },
    {
      $addToSet: {
        missedAttendanceRecords: attendanceId,
      },

      $inc: {
        missedAttendanceCount: 1,
      },
    },
  );

  return result.modifiedCount === 1;
}

/* -------------------------------------------------------------------------- */
/* Existing attendance lookup                                                 */
/* -------------------------------------------------------------------------- */

async function synchronizeExistingMissedRecord(internId, attendance) {
  if (!attendance) return false;

  /*
   * Never attach rejected, pending, approved or administrator-corrected
   * attendance records to the missed-session array.
   */
  if (attendance.status !== "missed") {
    return false;
  }

  await linkMissedRecordToUser(internId, attendance._id);

  return true;
}

/* -------------------------------------------------------------------------- */
/* Missed record creation                                                      */
/* -------------------------------------------------------------------------- */

async function createMissedRecord({
  intern,
  group,
  dateKey,
  sessionNumber,
  now,
  scheduledTime,
}) {
  const filter = {
    intern: intern._id,
    dateKey,
    sessionNumber,
  };

  const isManualAdded = intern.offerSentStatus === "manual_admin_addition";

  // const manualAddedReviewNote =
  //   "AUTO-GENERATED REVIEW ENTRY: This intern was manually added by an administrator. Attendance has not been independently confirmed. Review supporting evidence before approving.";

  const manualAddedReviewNote = isManualAdded
    ? `AUTO-GENERATED REVIEW ENTRY: This manually-added intern has a system-generated review placeholder. ${
        scheduledTime
          ? `Assigned queue slot: ${scheduledTime} IST. `
          : "Created by the post-session recovery scan. "
      }This is not proof of presence. Administrator must verify actual participation using supporting evidence before approving.`
    : "";

  /*
   * First check for any existing session record.
   * Never overwrite a submitted, rejected, approved, missed or corrected row.
   */
  // const existing = await Attendance.findOne(filter).select("_id status").lean();
  const existing = await Attendance.findOne(filter)
    .select("_id status autoGenerated approvalHistory")
    .lean();

  if (existing) {
    // A submitted attendance request can remain pending after the session
    // window closes. Do not convert it to missed: it remains eligible for a
    // later admin approval, even when that approval happens after closing.
    // Only interns with no attendance row are auto-marked as missed below.
    await synchronizeExistingMissedRecord(intern._id, existing);

    return {
      created: false,
      alreadyRecorded: true,
    };
  }

  /*
   * Use an atomic upsert so simultaneous tracker executions cannot
   * generate duplicate missed documents for the same session.
   *
   * The unique index is:
   * { intern: 1, dateKey: 1, sessionNumber: 1 }
   */
  let result;

  try {
    result = await Attendance.updateOne(
      filter,
      {
        $setOnInsert: {
          intern: intern._id,
          group: group._id,
          dateKey,
          sessionNumber,

          // Manual additions go to the admin verification queue as pending.
          // They are NOT recorded as present or approved by this tracker.
          // A manually-added intern receives a review placeholder.
          // This is NOT proof that the intern attended.
          status: isManualAdded ? "pending" : "missed",

          autoGenerated: isManualAdded,

          // Generated placeholders must not receive a fake markedAt timestamp.
          ...(isManualAdded
            ? {}
            : {
                missedAt: now,
                missedReason: MISSED_REASON,
                missedSource: "automatic",
              }),

          rewardIssued: false,
          rewardAmount: 0,

          approvalHistory: [
            {
              // "submitted" is an existing attendance-history action.
              action: isManualAdded ? "submitted" : "missed",
              at: now,
              note: isManualAdded ? manualAddedReviewNote : MISSED_REASON,
            },
          ],
        },
      },
      {
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      },
    );
  } catch (error) {
    /*
     * Another request or tracker instance may have created the same
     * attendance record between the initial lookup and this upsert.
     *
     * Do not treat this as a fatal tracker error. Re-read the winner.
     */
    if (error?.code === 11000) {
      const concurrentRecord = await Attendance.findOne(filter)
        .select("_id status")
        .lean();

      if (concurrentRecord) {
        await synchronizeExistingMissedRecord(intern._id, concurrentRecord);
      }

      return {
        created: false,
        alreadyRecorded: true,
      };
    }

    throw error;
  }

  const insertedId = result?.upsertedId;

  if (!insertedId) {
    /*
     * No document was inserted. A matching attendance record already
     * existed or was created concurrently.
     */
    const concurrentRecord = await Attendance.findOne(filter)
      .select("_id status")
      .lean();

    if (concurrentRecord) {
      await synchronizeExistingMissedRecord(intern._id, concurrentRecord);
    }

    return {
      created: false,
      alreadyRecorded: true,
    };
  }

  /*
   * Only true missed records are linked to the user's missed-session count.
   * Manual-addition review entries are pending verification, not missed rows.
   */
  if (!isManualAdded) {
    await linkMissedRecordToUser(intern._id, insertedId);
  }

  return {
    created: true,
    alreadyRecorded: false,
    attendanceId: insertedId,
  };
}

function formatClockMinute(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;

  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

// async function createStaggeredManualReviewEntries({
//   entries,
//   dateKey,
//   now,
//   schedule,
// }) {
//   if (!Array.isArray(entries) || !entries.length) {
//     return 0;
//   }

//   const windows = getSessionWindows(schedule);
//   const currentMinute = Math.floor(getISTSeconds(now) / 60);

//   let created = 0;

//   for (const sessionNumber of [1, 2]) {
//     const window = windows[sessionNumber];

//     const queueStart = window.start + MANUAL_REVIEW_START_DELAY_MINUTES;

//     const queueMinutes = window.end - queueStart;

//     if (queueMinutes <= 0 || currentMinute < queueStart) {
//       continue;
//     }

//     const totalBatches = Math.ceil(
//       queueMinutes / MANUAL_REVIEW_BATCH_INTERVAL_MINUTES,
//     );

//     const elapsedBatches =
//       Math.floor(
//         (currentMinute - queueStart) / MANUAL_REVIEW_BATCH_INTERVAL_MINUTES,
//       ) + 1;

//     const dueBatches = Math.min(totalBatches, elapsedBatches);

//     const dueInternCount = Math.min(
//       entries.length,
//       dueBatches * MANUAL_REVIEW_BATCH_SIZE,
//     );

//     for (let index = 0; index < dueInternCount; index += 1) {
//       const entry = entries[index];

//       if (!entry?.intern || !entry?.group) {
//         continue;
//       }

//       const assignedMinute =
//         queueStart +
//         Math.floor(index / MANUAL_REVIEW_BATCH_SIZE) *
//           MANUAL_REVIEW_BATCH_INTERVAL_MINUTES;

//       const result = await createMissedRecord({
//         intern: entry.intern,
//         group: entry.group,
//         dateKey,
//         sessionNumber,
//         now,
//         scheduledTime: formatClockMinute(assignedMinute),
//       });

//       if (result.created) {
//         created += 1;
//       }
//     }

//     const capacity = totalBatches * MANUAL_REVIEW_BATCH_SIZE;

//     if (entries.length > capacity && currentMinute >= window.end) {
//       console.warn(
//         "[AttendanceMissedTracker] Global manual review queue exceeded its in-session capacity; remaining placeholders are created by the post-session safety pass.",
//         {
//           sessionNumber,
//           internCount: entries.length,
//           inSessionCapacity: capacity,
//         },
//       );
//     }
//   }

//   return created;
// }
// async function createStaggeredManualReviewEntries({
//   entries,
//   dateKey,
//   now,
//   schedule,
// }) {
//   if (!Array.isArray(entries) || entries.length === 0) {
//     return 0;
//   }

//   const windows = getSessionWindows(schedule);
//   const currentMinute = Math.floor(getISTSeconds(now) / 60);

//   let created = 0;

//   for (const sessionNumber of [1, 2]) {
//     const window = windows[sessionNumber];

//     // Session timing comes from the saved database schedule.
//     const queueStart = window.start + MANUAL_REVIEW_START_DELAY_MINUTES;

//     const queueMinutes = window.end - queueStart;

//     if (queueMinutes <= 0 || currentMinute < queueStart) {
//       continue;
//     }

//     // Calculate how many five-minute slots remain after the delay.
//     const totalBatches = Math.ceil(
//       queueMinutes / MANUAL_REVIEW_BATCH_INTERVAL_MINUTES,
//     );

//     if (totalBatches <= 0) {
//       continue;
//     }

//     /*
//      * Normal distribution:
//      * 30 interns every five minutes.
//      *
//      * If the complete roster is larger than the available capacity,
//      * increase the batch size only enough to fit everybody in the
//      * configured session window.
//      */
//     const effectiveBatchSize = Math.max(
//       MANUAL_REVIEW_BATCH_SIZE,
//       Math.ceil(entries.length / totalBatches),
//     );

//     // Determine how many scheduled batches are due at the current time.
//     const elapsedBatches =
//       Math.floor(
//         (currentMinute - queueStart) / MANUAL_REVIEW_BATCH_INTERVAL_MINUTES,
//       ) + 1;

//     const dueBatches = Math.min(totalBatches, elapsedBatches);

//     const dueInternCount = Math.min(
//       entries.length,
//       dueBatches * effectiveBatchSize,
//     );

//     for (let index = 0; index < dueInternCount; index += 1) {
//       const entry = entries[index];

//       if (!entry?.intern || !entry?.group) {
//         continue;
//       }

//       const assignedMinute =
//         queueStart +
//         Math.floor(index / effectiveBatchSize) *
//           MANUAL_REVIEW_BATCH_INTERVAL_MINUTES;

//       const result = await createMissedRecord({
//         intern: entry.intern,
//         group: entry.group,
//         dateKey,
//         sessionNumber,
//         now,
//         scheduledTime: formatClockMinute(assignedMinute),
//       });

//       if (result.created) {
//         created += 1;
//       }
//     }

//     const effectiveCapacity = totalBatches * effectiveBatchSize;

//     if (entries.length > MANUAL_REVIEW_BATCH_SIZE * totalBatches) {
//       console.warn(
//         "[AttendanceMissedTracker] Increased batch size to fit every manual-addition intern within the configured session.",
//         {
//           sessionNumber,
//           internCount: entries.length,
//           totalBatches,
//           batchSize: effectiveBatchSize,
//           capacity: effectiveCapacity,
//         },
//       );
//     }
//   }

//   return created;
// }

function manualQueueKey(dateKeyValue, sessionNumber) {
  return `${dateKeyValue}:${sessionNumber}`;
}

function manualQueueProcessedKey(dateKeyValue, sessionNumber, internId) {
  return `${dateKeyValue}:${sessionNumber}:${String(internId)}`;
}

function pruneTrackerProgress(dateKeyValue) {
  const prefix = `${dateKeyValue}:`;

  for (const key of manualQueueProgress.keys()) {
    if (!key.startsWith(prefix)) manualQueueProgress.delete(key);
  }

  for (const key of manualQueueProcessed) {
    if (!key.startsWith(prefix)) manualQueueProcessed.delete(key);
  }

  for (const key of missedSessionProcessed) {
    if (!key.startsWith(prefix)) missedSessionProcessed.delete(key);
  }
}

async function seedManualQueueExistingRecords({
  entries,
  dateKey,
  sessionNumber,
  state,
}) {
  const ids = entries
    .map((entry) => entry?.intern?._id)
    .filter(Boolean)
    .map(String);

  if (!ids.length) return;

  // Bound the $in list so large rosters do not create oversized commands.
  for (
    let start = 0;
    start < ids.length;
    start += MANUAL_REVIEW_BULK_WRITE_SIZE
  ) {
    const idChunk = ids.slice(start, start + MANUAL_REVIEW_BULK_WRITE_SIZE);
    const existingRecords = await Attendance.find({
      intern: { $in: idChunk },
      dateKey,
      sessionNumber,
    })
      .select("intern")
      .lean();

    for (const record of existingRecords) {
      const internId = String(record.intern?._id || record.intern);
      state.processedInternIds.add(internId);
      manualQueueProcessed.add(
        manualQueueProcessedKey(dateKey, sessionNumber, internId),
      );
    }
  }
}

async function getManualQueueProgress({
  entries,
  dateKey,
  sessionNumber,
  settingsFingerprint,
}) {
  const key = manualQueueKey(dateKey, sessionNumber);
  let state = manualQueueProgress.get(key);

  if (!state) {
    state = {
      knownInternIds: new Set(),
      processedInternIds: new Set(),
      nextIndex: 0,
      settingsFingerprint,
    };
    manualQueueProgress.set(key, state);

    await seedManualQueueExistingRecords({
      entries,
      dateKey,
      sessionNumber,
      state,
    });

    for (const entry of entries) {
      if (entry?.intern?._id) {
        state.knownInternIds.add(String(entry.intern._id));
      }
    }

    return state;
  }

  // Detect newly tagged/added interns. Only those new IDs are queried; the
  // previously hydrated roster is not looked up again on subsequent scans.
  if (state.settingsFingerprint !== settingsFingerprint) {
    state.settingsFingerprint = settingsFingerprint;
    state.nextIndex = 0;
  }

  const newEntries = [];
  let firstNewIndex = Number.POSITIVE_INFINITY;

  entries.forEach((entry, index) => {
    const internId = String(entry?.intern?._id || "");
    if (!internId || state.knownInternIds.has(internId)) return;

    newEntries.push(entry);
    firstNewIndex = Math.min(firstNewIndex, index);
  });

  if (newEntries.length) {
    await seedManualQueueExistingRecords({
      entries: newEntries,
      dateKey,
      sessionNumber,
      state,
    });

    for (const entry of newEntries) {
      state.knownInternIds.add(String(entry.intern._id));
    }

    // A newly added account may sort before the current cursor. Rewind only
    // the in-memory cursor; the processed-ID set prevents duplicate writes.
    state.nextIndex = Math.min(state.nextIndex, firstNewIndex);
  }

  return state;
}

async function createManualReviewBatch({
  entries,
  dateKey,
  sessionNumber,
  now,
  state,
}) {
  const validEntries = entries.filter(
    (entry) =>
      entry?.intern?._id &&
      entry?.group?._id &&
      entry.intern.offerSentStatus === MANUAL_ADDITION_TAG,
  );

  if (!validEntries.length) return 0;

  const operations = validEntries.map(({ intern, group, scheduledTime }) => {
    const internId = String(intern._id);
    const note =
      "AUTO-GENERATED REVIEW ENTRY: System-created pending attendance entry for a manually added intern." +
      (scheduledTime ? ` Queue slot: ${scheduledTime} IST.` : "");

    return {
      internId,
      operation: {
        updateOne: {
          filter: {
            intern: intern._id,
            dateKey,
            sessionNumber,
          },
          update: {
            $setOnInsert: {
              intern: intern._id,
              group: group._id,
              dateKey,
              sessionNumber,
              status: "pending",
              autoGenerated: true,
              rewardIssued: false,
              rewardAmount: 0,
              approvalHistory: [
                {
                  action: "submitted",
                  at: now,
                  note,
                },
              ],
              // timestamps:false on the operation avoids touching updatedAt
              // when an intern has already submitted a real attendance row.
              createdAt: now,
              updatedAt: now,
            },
          },
          upsert: true,
          timestamps: false,
        },
      },
    };
  });

  let created = 0;

  for (
    let start = 0;
    start < operations.length;
    start += MANUAL_REVIEW_BULK_WRITE_SIZE
  ) {
    const chunk = operations.slice(
      start,
      start + MANUAL_REVIEW_BULK_WRITE_SIZE,
    );
    const bulkOperations = chunk.map((item) => item.operation);

    try {
      const result = await Attendance.bulkWrite(bulkOperations, {
        ordered: false,
      });

      created += Number(result?.upsertedCount || 0);

      for (const item of chunk) {
        state.processedInternIds.add(item.internId);
        manualQueueProcessed.add(
          manualQueueProcessedKey(dateKey, sessionNumber, item.internId),
        );
      }
    } catch (error) {
      const writeErrors = Array.isArray(error?.writeErrors)
        ? error.writeErrors
        : Array.isArray(error?.result?.writeErrors)
          ? error.result.writeErrors
          : [];

      if (Number(error?.code) === 11000 && writeErrors.length === 0) {
        // A competing tracker instance created the unique attendance row.
        for (const item of chunk) {
          state.processedInternIds.add(item.internId);
          manualQueueProcessed.add(
            manualQueueProcessedKey(dateKey, sessionNumber, item.internId),
          );
        }
        continue;
      }

      if (writeErrors.length) {
        const retryIndexes = new Set();

        for (const writeError of writeErrors) {
          const index = Number(writeError.index);
          if (Number(writeError.code) === 11000) {
            const item = chunk[index];
            if (item) {
              state.processedInternIds.add(item.internId);
              manualQueueProcessed.add(
                manualQueueProcessedKey(dateKey, sessionNumber, item.internId),
              );
            }
          } else if (Number.isInteger(index)) {
            retryIndexes.add(index);
          }
        }

        // With ordered:false, non-error operations completed. Leave only
        // failed non-duplicate entries unprocessed so the next scan retries.
        chunk.forEach((item, index) => {
          if (retryIndexes.has(index)) return;
          state.processedInternIds.add(item.internId);
          manualQueueProcessed.add(
            manualQueueProcessedKey(dateKey, sessionNumber, item.internId),
          );
        });

        if (retryIndexes.size) throw error;
        continue;
      }

      throw error;
    }
  }

  return created;
}

async function createStaggeredManualReviewEntries({
  entries,
  dateKey,
  now,
  schedule,
}) {
  if (!Array.isArray(entries) || !entries.length) {
    return 0;
  }

  const windows = getSessionWindows(schedule);
  const currentMinute = Math.floor(getISTSeconds(now) / 60);
  const startDelay = schedule.autoAttendanceStartDelayMinutes;
  const batchSize = schedule.autoAttendanceBatchSize;
  const batchInterval = schedule.autoAttendanceBatchIntervalMinutes;
  const finalSweepMinutes = schedule.autoAttendanceFinalSweepMinutes;

  pruneTrackerProgress(dateKey);

  let created = 0;

  for (const sessionNumber of [1, 2]) {
    const window = windows[sessionNumber];
    const queueStart = window.start + startDelay;
    const finalSweepAt = window.end - finalSweepMinutes;
    const finalSweepStarted = currentMinute >= finalSweepAt;

    if (!finalSweepStarted && currentMinute < queueStart) {
      continue;
    }

    // Normal work is delivered at the configured cadence. The final sweep
    // overrides the normal batch limit and schedules every remaining account.
    const normalElapsedMinutes =
      Math.min(currentMinute, finalSweepAt - 1) - queueStart;
    const normalBatchCount =
      normalElapsedMinutes >= 0
        ? Math.floor(normalElapsedMinutes / batchInterval) + 1
        : 0;
    const normalDueCount = Math.min(
      entries.length,
      normalBatchCount * batchSize,
    );
    const dueInternCount = finalSweepStarted ? entries.length : normalDueCount;

    if (dueInternCount <= 0) continue;

    const settingsFingerprint = [
      window.start,
      window.end,
      startDelay,
      batchSize,
      batchInterval,
      finalSweepMinutes,
    ].join(":");

    const state = await getManualQueueProgress({
      entries,
      dateKey,
      sessionNumber,
      settingsFingerprint,
    });

    const startIndex = Math.min(state.nextIndex, dueInternCount);
    const dueEntries = [];

    for (let index = startIndex; index < dueInternCount; index += 1) {
      const entry = entries[index];
      const internId = String(entry?.intern?._id || "");
      if (!internId || state.processedInternIds.has(internId)) continue;

      const isFinalSweepOnly = finalSweepStarted && index >= normalDueCount;
      const scheduledMinute = isFinalSweepOnly
        ? finalSweepAt
        : queueStart + Math.floor(index / batchSize) * batchInterval;

      dueEntries.push({
        ...entry,
        scheduledTime: formatClockMinute(scheduledMinute),
      });
    }

    if (dueEntries.length) {
      const batchCreated = await createManualReviewBatch({
        entries: dueEntries,
        dateKey,
        sessionNumber,
        now,
        state,
      });
      created += batchCreated;

      if (finalSweepStarted) {
        console.info(
          "[AttendanceMissedTracker] Final manual-addition catch-up processed.",
          {
            sessionNumber,
            dateKey,
            processedInFinalSweep: dueEntries.length,
            created: batchCreated,
            finalSweepAt: formatClockMinute(finalSweepAt),
          },
        );
      }
    }

    // Advance only after every write in this due range has succeeded. If a
    // write failed, the next one-minute scan retries only unprocessed IDs.
    state.nextIndex = dueInternCount;
  }

  return created;
}

/* -------------------------------------------------------------------------- */
/* Per-intern missed attendance check                                          */
/* -------------------------------------------------------------------------- */

/**
 * This function may be called by:
 * 1. The background tracker.
 * 2. The attendance API when today's data is requested.
 *
 * It checks both sessions independently.
 */
export async function syncMissedAttendanceForIntern({
  internId,
  intern: suppliedIntern,
  group,
  now = new Date(),
  schedule: suppliedSchedule,
} = {}) {
  if (!internId || !group?._id) {
    return {
      created: 0,
      skipped: 0,
    };
  }

  if (group.status !== "active") {
    return {
      created: 0,
      skipped: 0,
    };
  }

  const key = getISTDateKey(now);
  const secondsNow = getISTSeconds(now);

  if (isSunday(key)) {
    return {
      created: 0,
      skipped: 2,
    };
  }

  if (!isGroupActiveOnDate(group, key)) {
    return {
      created: 0,
      skipped: 2,
    };
  }

  const schedule = suppliedSchedule || (await getSchedule());

  const windows = getSessionWindows(schedule);

  // The background tracker already fetched this intern in its group query.
  // Reuse that object instead of issuing one more User.findOne per intern.
  const intern =
    suppliedIntern && String(suppliedIntern._id) === String(internId)
      ? suppliedIntern
      : await User.findOne({
          _id: internId,
          group: group._id,
          role: "intern",
          status: "active",
          $or: [
            { registrationComplete: true },
            { offerSentStatus: MANUAL_ADDITION_TAG },
          ],
        })
          .select("_id offerSentStatus")
          .lean();

  if (!intern) {
    return {
      created: 0,
      skipped: 2,
    };
  }

  let created = 0;
  let missedCreated = 0;
  let manualAddedPendingCreated = 0;
  let skipped = 0;

  /*
   * Each session is evaluated separately.
   *
   * A missed first session does not prevent the second session
   * from being attended or tracked independently.
   */
  for (const sessionNumber of [1, 2]) {
    const window = windows[sessionNumber];
    const internKey = String(intern._id);
    const completionKey = `${key}:${sessionNumber}:${internKey}`;
    const manualKey = manualQueueProcessedKey(key, sessionNumber, internKey);
    const isManualAdded = intern.offerSentStatus === MANUAL_ADDITION_TAG;

    // A completed/known session row must not be queried again every minute.
    if (missedSessionProcessed.has(completionKey)) {
      skipped += 1;
      continue;
    }

    // The global manual queue has already either found or created this
    // intern's row. Do not perform a second per-intern Attendance.findOne.
    if (isManualAdded && manualQueueProcessed.has(manualKey)) {
      missedSessionProcessed.add(completionKey);
      skipped += 1;
      continue;
    }

    /*
     * The mark route permits submission at the exact end second. Generate
     * the missed/review row strictly after the configured session closes.
     */
    const windowClosed = secondsNow > window.end * 60;

    if (!windowClosed) {
      skipped += 1;
      continue;
    }

    const result = await createMissedRecord({
      intern,
      group,
      dateKey: key,
      sessionNumber,
      now,
    });

    if (result.created) {
      created += 1;

      if (isManualAdded) {
        manualAddedPendingCreated += 1;
        manualQueueProcessed.add(manualKey);
      } else {
        missedCreated += 1;

        // Only genuine automatically-missed records generate mail.
        // Manual-added review placeholders are deliberately excluded.
        try {
          if (result.attendanceId) {
            await handleAttendanceMissed({
              internId: intern._id,
              attendanceId: result.attendanceId,
            });
          }
        } catch (mailError) {
          console.error(
            "[SessionMail] Automatic missed-session event failed:",
            {
              internId: String(intern._id),
              message: mailError?.message || String(mailError),
            },
          );
        }
      }
    } else {
      skipped += 1;
    }

    // createMissedRecord returns alreadyRecorded for any existing row, so
    // both created and already-existing rows are safe to mark complete.
    if (result.created || result.alreadyRecorded) {
      missedSessionProcessed.add(completionKey);
    }
  }

  return {
    created,
    missedCreated,
    manualAddedPendingCreated,
    skipped,
  };
}

/* -------------------------------------------------------------------------- */
/* Background tracker                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Scans active groups for the current IST date. Registered interns keep the
 * existing missed tracker; manually-added interns are sent to admin review.
 *
 * Runs periodically. Each session is checked independently.
 *
 * A failed User reference update is repaired on a later scan because
 * already-existing missed Attendance records are checked again.
 */
export async function runMissedAttendanceTracker({ now = new Date() } = {}) {
  if (trackerRunning) {
    return {
      skipped: true,
      reason: "A tracker scan is already running.",
    };
  }

  trackerRunning = true;

  const summary = {
    groupsChecked: 0,
    internsChecked: 0,
    missedCreated: 0,
    manualAddedPendingCreated: 0,
    skipped: 0,
    errors: 0,
  };

  try {
    const key = getISTDateKey(now);
    pruneTrackerProgress(key);

    if (isSunday(key)) {
      return {
        ...summary,
        skipped: 0,
        holiday: true,
      };
    }

    const schedule = await getSchedule();

    // Validate the current schedule before generating any records.
    getSessionWindows(schedule);

    const groups = await InternshipGroup.find({
      status: "active",
      actualStartDate: { $ne: null },
    }).lean();

    const activeGroups = groups.filter((group) =>
      isGroupActiveOnDate(group, key),
    );

    const activeGroupById = new Map(
      activeGroups.map((group) => [String(group._id), group]),
    );

    // One shared roster: the 30-per-5-minute rate is global across
    // all active groups, not 30 interns separately for each group.
    const manualAddedUsers = activeGroups.length
      ? await User.find({
          group: {
            $in: activeGroups.map((group) => group._id),
          },
          role: "intern",
          status: "active",
          offerSentStatus: MANUAL_ADDITION_TAG,
        })
          .select("_id group offerSentStatus createdAt")
          .sort({ createdAt: 1, _id: 1 })
          .lean()
      : [];

    const manualReviewEntries = manualAddedUsers
      .map((intern) => ({
        intern,
        group: activeGroupById.get(String(intern.group)),
      }))
      .filter((entry) => Boolean(entry.group));

    try {
      summary.manualAddedPendingCreated +=
        await createStaggeredManualReviewEntries({
          entries: manualReviewEntries,
          dateKey: key,
          now,
          schedule,
        });
    } catch (error) {
      summary.errors += 1;

      console.error(
        "[AttendanceMissedTracker] Global manual review queue failed:",
        {
          dateKey: key,
          manualInternCount: manualReviewEntries.length,
          message: error?.message || String(error),
        },
      );
    }

    for (const group of groups) {
      summary.groupsChecked += 1;

      if (!isGroupActiveOnDate(group, key)) {
        continue;
      }

      const interns = await User.find({
        group: group._id,
        role: "intern",
        status: "active",

        // Include normally registered and manually added interns.
        $or: [
          { registrationComplete: true },
          { offerSentStatus: "manual_admin_addition" },
        ],
      })
        .select("_id offerSentStatus")
        .lean();

      for (const intern of interns) {
        summary.internsChecked += 1;

        try {
          const result = await syncMissedAttendanceForIntern({
            internId: intern._id,
            intern,
            group,
            now,
            schedule,
          });

          summary.missedCreated += result.missedCreated || 0;
          summary.manualAddedPendingCreated +=
            result.manualAddedPendingCreated || 0;
          summary.skipped += result.skipped || 0;
        } catch (error) {
          summary.errors += 1;

          console.error("[AttendanceMissedTracker] Intern processing failed:", {
            internId: String(intern._id),
            groupId: String(group._id),
            dateKey: key,
            message: error?.message || String(error),
          });
        }
      }
    }

    if (
      summary.missedCreated > 0 ||
      summary.manualAddedPendingCreated > 0 ||
      summary.errors > 0
    ) {
      console.info("[AttendanceMissedTracker] Scan completed:", summary);
    }

    return summary;
  } catch (error) {
    console.error(
      "[AttendanceMissedTracker] Scan failed:",
      error?.message || error,
    );

    throw error;
  } finally {
    trackerRunning = false;
  }
}

/* -------------------------------------------------------------------------- */
/* Tracker startup                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Start after MongoDB successfully connects.
 *
 * The first scan is started immediately; subsequent scans run once
 * per minute.
 *
 * Returns a stop function for controlled shutdown or tests.
 */
export function startMissedAttendanceTracker({
  intervalMs = TRACKER_INTERVAL_MS,
} = {}) {
  if (trackerInterval) {
    console.info("[AttendanceMissedTracker] Tracker is already running.");

    return stopMissedAttendanceTracker;
  }

  const safeInterval = Number(intervalMs);

  const effectiveInterval =
    Number.isFinite(safeInterval) && safeInterval >= 5000
      ? safeInterval
      : TRACKER_INTERVAL_MS;

  console.info(
    `[AttendanceMissedTracker] Started. Scan interval: ${effectiveInterval}ms`,
  );

  /*
   * Initial scan.
   */
  runMissedAttendanceTracker().catch((error) => {
    console.error(
      "[AttendanceMissedTracker] Initial scan failed:",
      error?.message || error,
    );
  });

  /*
   * Repeated scans.
   */
  trackerInterval = setInterval(() => {
    runMissedAttendanceTracker().catch((error) => {
      console.error(
        "[AttendanceMissedTracker] Scheduled scan failed:",
        error?.message || error,
      );
    });
  }, effectiveInterval);

  // The tracker should not prevent the Node.js process from exiting.
  trackerInterval.unref?.();

  return stopMissedAttendanceTracker;
}

/* -------------------------------------------------------------------------- */
/* Tracker shutdown                                                           */
/* -------------------------------------------------------------------------- */

export function stopMissedAttendanceTracker() {
  if (trackerInterval) {
    clearInterval(trackerInterval);
    trackerInterval = null;

    console.info("[AttendanceMissedTracker] Tracker stopped.");
  }
}
