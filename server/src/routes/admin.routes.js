import { Router } from "express";

import User from "../models/User.js";
import Attendance from "../models/Attendance.js";
import InternshipGroup from "../models/InternshipGroup.js";
import PromoCode from "../models/PromoCode.js";
import AppSettings from "../models/AppSettings.js";
import AuditLog from "../models/AuditLog.js";
import GroupArchive from "../models/GroupArchive.js";
import { HttpError } from "../utils/httpError.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const PRESENT_STATUSES = ["approved", "admin_corrected_present"];

const MISSED_STATUSES = [
  "missed",
  "rejected",
  "absent",
  "admin_corrected_absent",
];

const directoryDateKey = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));

// const directoryWorkingDays = (startDate, duration) => {
//   if (!startDate || !duration) return [];

//   const dates = [];
//   const cursor = new Date(startDate);
//   cursor.setHours(12, 0, 0, 0);

//   while (dates.length < Number(duration)) {
//     const key = directoryDateKey(cursor);
//     const date = new Date(`${key}T12:00:00+05:30`);

//     if (date.getDay() !== 0) dates.push(key);

//     cursor.setDate(cursor.getDate() + 1);
//   }

//   return dates;
// };

const directoryWorkingDays = (startDate, duration, actualEndDate) => {
  if (!startDate) return [];

  const dates = [];
  const cursor = new Date(startDate);
  cursor.setHours(12, 0, 0, 0);

  const endKey = actualEndDate ? directoryDateKey(actualEndDate) : null;

  if (!endKey && (!duration || Number(duration) < 1)) {
    return [];
  }

  while (true) {
    const key = directoryDateKey(cursor);

    if (endKey && key > endKey) break;
    if (!endKey && dates.length >= Number(duration)) break;

    const date = new Date(`${key}T12:00:00+05:30`);

    if (date.getDay() !== 0) {
      dates.push(key);
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
};

const buildDirectoryAttendance = (intern, records) => {
  const group = intern.group || {};
  // const dates = directoryWorkingDays(
  //   group.actualStartDate ||
  //     group.plannedStartDate ||
  //     intern.internshipStartDate,
  //   group.durationDays || intern.durationDays,
  // );
  const dates = directoryWorkingDays(
    group.actualStartDate ||
      group.plannedStartDate ||
      intern.internshipStartDate,
    group.durationDays || intern.durationDays,
    group.actualEndDate,
  );

  const recordMap = new Map(
    records.map((record) => [
      `${record.dateKey}:${record.sessionNumber}`,
      record,
    ]),
  );

  let attended = 0;
  let missed = 0;
  let pending = 0;

  for (const date of dates) {
    for (const session of [1, 2]) {
      const record = recordMap.get(`${date}:${session}`);

      if (
        record &&
        ["approved", "admin_corrected_present"].includes(record.status)
      ) {
        attended += 1;
      } else if (
        record &&
        ["missed", "rejected", "admin_corrected_absent"].includes(record.status)
      ) {
        missed += 1;
      } else if (record?.status === "pending") {
        pending += 1;
      }
    }
  }

  const total = dates.length * 2;

  return {
    attended,
    missed,
    pending,
    total,
    attendancePercentage: total
      ? Number(((attended / total) * 100).toFixed(2))
      : 0,
    missedPercentage: total ? Number(((missed / total) * 100).toFixed(2)) : 0,
  };
};

const PENDING_STATUS = "pending";

const defaultSchedule = {
  firstStart: "09:30",
  firstEnd: "15:15",
  secondStart: "16:00",
  secondEnd: "21:30",
  minimumSeconds: Number(process.env.ATTENDANCE_MIN_SECONDS || 50),
  autoAttendanceStartDelayMinutes: 30,
  autoAttendanceBatchSize: 30,
  autoAttendanceBatchIntervalMinutes: 5,
  autoAttendanceFinalSweepMinutes: 15,
};

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

const toMinutes = (value) => {
  const match = String(value || "").match(/^(\d{2}):(\d{2})$/);

  if (!match) return NaN;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : NaN;
};

const getTodayIST = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/* -------------------------------------------------------------------------- */
/* Portal access settings                                                     */
/* -------------------------------------------------------------------------- */

router.get(
  "/settings/portal-access",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const envDefault =
      String(process.env.ONLY_DESKTOP_ACCESS || "true").toLowerCase() !==
      "false";

    const saved = await AppSettings.findOne({
      key: "portal-access",
    }).lean();

    res.json({
      settings: {
        onlyDesktopAccess: saved?.value?.onlyDesktopAccess ?? envDefault,
      },
    });
  }),
);

router.patch(
  "/settings/portal-access",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (typeof req.body.onlyDesktopAccess !== "boolean") {
      throw new HttpError(
        400,
        "Choose whether intern access should be restricted to desktop screens.",
      );
    }

    const saved = await AppSettings.findOneAndUpdate(
      { key: "portal-access" },
      {
        $set: {
          value: {
            onlyDesktopAccess: req.body.onlyDesktopAccess,
          },
          updatedBy: req.user._id,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    );

    res.json({
      message: "Portal access settings saved.",
      settings: saved.value,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Attendance schedule settings                                               */
/* -------------------------------------------------------------------------- */

router.get(
  "/settings/attendance",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const saved = await AppSettings.findOne({
      key: "attendance-schedule",
    }).lean();

    res.json({
      settings: {
        ...defaultSchedule,
        ...(saved?.value || {}),
      },
    });
  }),
);

router.patch(
  "/settings/attendance",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    // Preserve these values when an older client submits only the original
    // session-time fields. Both schedules and auto-attendance rules live in
    // the same AppSettings document: attendance-schedule.
    const existingSettings = await AppSettings.findOne({
      key: "attendance-schedule",
    }).lean();
    const previousValue = existingSettings?.value || {};
    const body = req.body || {};

    const value = {
      firstStart: String(body.firstStart || ""),
      firstEnd: String(body.firstEnd || ""),
      secondStart: String(body.secondStart || ""),
      secondEnd: String(body.secondEnd || ""),
      minimumSeconds: Number(
        body.minimumSeconds ?? previousValue.minimumSeconds ?? 50,
      ),
      autoAttendanceStartDelayMinutes: Number(
        body.autoAttendanceStartDelayMinutes ??
          previousValue.autoAttendanceStartDelayMinutes ??
          defaultSchedule.autoAttendanceStartDelayMinutes,
      ),
      autoAttendanceBatchSize: Number(
        body.autoAttendanceBatchSize ??
          previousValue.autoAttendanceBatchSize ??
          defaultSchedule.autoAttendanceBatchSize,
      ),
      autoAttendanceBatchIntervalMinutes: Number(
        body.autoAttendanceBatchIntervalMinutes ??
          previousValue.autoAttendanceBatchIntervalMinutes ??
          defaultSchedule.autoAttendanceBatchIntervalMinutes,
      ),
      autoAttendanceFinalSweepMinutes: Number(
        body.autoAttendanceFinalSweepMinutes ??
          previousValue.autoAttendanceFinalSweepMinutes ??
          defaultSchedule.autoAttendanceFinalSweepMinutes,
      ),
    };

    const firstStart = toMinutes(value.firstStart);
    const firstEnd = toMinutes(value.firstEnd);
    const secondStart = toMinutes(value.secondStart);
    const secondEnd = toMinutes(value.secondEnd);

    if (
      [firstStart, firstEnd, secondStart, secondEnd].some(Number.isNaN) ||
      firstStart >= firstEnd ||
      secondStart >= secondEnd ||
      firstStart >= secondStart ||
      firstEnd > secondStart
    ) {
      throw new HttpError(
        400,
        "Use valid times. The first window must finish before the second window starts.",
      );
    }

    if (
      !Number.isInteger(value.minimumSeconds) ||
      value.minimumSeconds < 10 ||
      value.minimumSeconds > 600
    ) {
      throw new HttpError(
        400,
        "Minimum attendance wait must be 10–600 seconds.",
      );
    }

    const autoAttendanceValues = [
      value.autoAttendanceStartDelayMinutes,
      value.autoAttendanceBatchSize,
      value.autoAttendanceBatchIntervalMinutes,
      value.autoAttendanceFinalSweepMinutes,
    ];

    if (autoAttendanceValues.some((number) => !Number.isInteger(number))) {
      throw new HttpError(
        400,
        "Automatic attendance settings must be whole numbers.",
      );
    }

    if (
      value.autoAttendanceStartDelayMinutes < 0 ||
      value.autoAttendanceStartDelayMinutes > 180
    ) {
      throw new HttpError(
        400,
        "Automatic attendance start delay must be 0–180 minutes.",
      );
    }

    if (
      value.autoAttendanceBatchSize < 1 ||
      value.autoAttendanceBatchSize > 1000
    ) {
      throw new HttpError(
        400,
        "Automatic attendance batch size must be 1–1000 interns.",
      );
    }

    if (
      value.autoAttendanceBatchIntervalMinutes < 1 ||
      value.autoAttendanceBatchIntervalMinutes > 60
    ) {
      throw new HttpError(
        400,
        "Automatic attendance batch interval must be 1–60 minutes.",
      );
    }

    const shortestSessionMinutes = Math.min(
      firstEnd - firstStart,
      secondEnd - secondStart,
    );

    if (
      value.autoAttendanceFinalSweepMinutes < 1 ||
      value.autoAttendanceFinalSweepMinutes >= shortestSessionMinutes ||
      value.autoAttendanceFinalSweepMinutes > 180
    ) {
      throw new HttpError(
        400,
        `Final automatic attendance sweep must be 1–180 minutes and shorter than both session windows (currently at most ${shortestSessionMinutes - 1} minutes).`,
      );
    }

    const saved = await AppSettings.findOneAndUpdate(
      { key: "attendance-schedule" },
      {
        $set: {
          value,
          updatedBy: req.user._id,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    );

    res.json({
      message: "Attendance schedule updated for all groups.",
      settings: saved.value,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin overview                                                             */
/* -------------------------------------------------------------------------- */

// router.get(
//   "/overview",
//   requireAuth,
//   requireAdmin,
//   asyncHandler(async (req, res) => {
//     const today = getTodayIST();

//     const [
//       totalInterns,
//       groups,
//       activeGroups,
//       completedGroups,
//       promoCodes,
//       attendanceBySession,
//     ] = await Promise.all([
//       User.countDocuments({
//         role: "intern",
//       }),

//       InternshipGroup.countDocuments(),

//       InternshipGroup.countDocuments({
//         status: "active",
//       }),

//       InternshipGroup.countDocuments({
//         status: "completed",
//       }),

//       PromoCode.countDocuments({
//         active: true,
//       }),

//       Attendance.aggregate([
//         {
//           $match: {
//             dateKey: today,
//             sessionNumber: {
//               $in: [1, 2],
//             },
//           },
//         },
//         {
//           $group: {
//             _id: "$sessionNumber",

//             present: {
//               $sum: {
//                 $cond: [
//                   {
//                     $in: ["$status", PRESENT_STATUSES],
//                   },
//                   1,
//                   0,
//                 ],
//               },
//             },

//             missed: {
//               $sum: {
//                 $cond: [
//                   {
//                     $in: ["$status", MISSED_STATUSES],
//                   },
//                   1,
//                   0,
//                 ],
//               },
//             },

//             pending: {
//               $sum: {
//                 $cond: [
//                   {
//                     $eq: ["$status", PENDING_STATUS],
//                   },
//                   1,
//                   0,
//                 ],
//               },
//             },
//           },
//         },
//       ]),
//     ]);

//     const sessionMap = new Map(
//       attendanceBySession.map((item) => [
//         Number(item._id),
//         {
//           present: item.present || 0,
//           missed: item.missed || 0,
//           pending: item.pending || 0,
//         },
//       ]),
//     );

//     const session1 = sessionMap.get(1) || {
//       present: 0,
//       missed: 0,
//       pending: 0,
//     };

//     const session2 = sessionMap.get(2) || {
//       present: 0,
//       missed: 0,
//       pending: 0,
//     };

//     // Retain the original combined count for compatibility.
//     const presentToday = session1.present + session2.present;

//     res.json({
//       totalInterns,
//       groups,
//       activeGroups,
//       presentToday,
//       completedGroups,
//       activePromoCodes: promoCodes,

//       // New independent session statistics.
//       attendanceBySession: {
//         session1,
//         session2,
//       },

//       dateKey: today,
//     });
//   }),
// );

router.get(
  "/overview",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const today = getTodayIST();
    const MANUAL_ADDITION = "manual_admin_addition";

    // First collect the overall account and group information.
    const [
      totalInterns,
      registeredInterns,
      addedInterns,
      groups,
      activeGroups,
      completedGroups,
      completedGroupIds,
      deletedGroupLogs,
      archivedGroups,
      existingGroupIds,
      promoCodes,
      attendanceBySession,
    ] = await Promise.all([
      // Every intern account, including manually added accounts.
      User.countDocuments({
        role: "intern",
      }),

      // Every intern except manually added accounts.
      User.countDocuments({
        role: "intern",
        offerSentStatus: { $ne: MANUAL_ADDITION },
      }),

      // Accounts specifically tagged as manually added.
      User.countDocuments({
        role: "intern",
        offerSentStatus: MANUAL_ADDITION,
      }),

      // All currently existing groups.
      InternshipGroup.countDocuments(),

      InternshipGroup.countDocuments({
        status: "active",
      }),

      InternshipGroup.countDocuments({
        status: "completed",
      }),

      // Group IDs needed to identify completed-group interns.
      InternshipGroup.find({
        status: "completed",
      }).distinct("_id"),

      // Deleted groups are retained as audit records.
      // AuditLog.countDocuments({
      //   action: "group_deleted",
      // }),
      // Successful group deletion events.
      AuditLog.find({
        action: "group_deleted",
      })
        .select("details.groupId")
        .lean(),

      // Historical archive snapshots.
      GroupArchive.find({}).select("originalGroupId").lean(),

      // All groups that still exist.
      InternshipGroup.distinct("_id"),

      PromoCode.countDocuments({
        active: true,
      }),

      // Keep the existing session-wise attendance aggregation.
      Attendance.aggregate([
        {
          $match: {
            dateKey: today,
            sessionNumber: {
              $in: [1, 2],
            },
          },
        },
        {
          $group: {
            _id: "$sessionNumber",

            present: {
              $sum: {
                $cond: [
                  {
                    $in: ["$status", PRESENT_STATUSES],
                  },
                  1,
                  0,
                ],
              },
            },

            missed: {
              $sum: {
                $cond: [
                  {
                    $in: ["$status", MISSED_STATUSES],
                  },
                  1,
                  0,
                ],
              },
            },

            pending: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$status", PENDING_STATUS],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    /* -------------------------------------------------------------------------- */
    /* DELETED GROUP COUNT                                                        */
    /* -------------------------------------------------------------------------- */

    // Track deleted group IDs from successful deletion audit records.
    const deletedGroupIdSet = new Set(
      deletedGroupLogs
        .map((log) => String(log.details?.groupId || ""))
        .filter(Boolean),
    );

    // Identify groups which have an archive but no longer exist.
    const existingGroupIdSet = new Set(
      existingGroupIds.map((id) => String(id)),
    );

    for (const archivedGroup of archivedGroups) {
      const groupId = String(archivedGroup.originalGroupId || "");

      if (groupId && !existingGroupIdSet.has(groupId)) {
        deletedGroupIdSet.add(groupId);
      }
    }

    // Set prevents the same group from being counted twice.
    const deletedGroups = deletedGroupIdSet.size;

    // Calculate intern categories after obtaining completed group IDs.
    // const [activeRegisteredInterns, completedInterns, terminatedInterns] =
    //   await Promise.all([
    //     // Active accounts, excluding manual additions and interns
    //     // belonging to completed groups.
    //     User.countDocuments({
    //       role: "intern",
    //       status: "active",
    //       offerSentStatus: { $ne: MANUAL_ADDITION },
    //       group: { $nin: completedGroupIds },
    //     }),

    //     // Registered, non-terminated interns in completed groups.
    //     User.countDocuments({
    //       role: "intern",
    //       offerSentStatus: { $ne: MANUAL_ADDITION },
    //       status: { $ne: "terminated" },
    //       group: { $in: completedGroupIds },
    //     }),

    //     // Include both termination indicators for consistency.
    //     User.countDocuments({
    //       role: "intern",
    //       $or: [{ status: "terminated" }, { "termination.isTerminated": true }],
    //     }),
    //   ]);

    // const [
    //   activeRegisteredInterns,
    //   activeAddedInterns,
    //   completedInterns,
    //   terminatedInterns,
    // ] = await Promise.all([
    //   // Active registered interns, excluding manually added accounts
    //   // and completed groups.
    //   User.countDocuments({
    //     role: "intern",
    //     status: "active",
    //     offerSentStatus: { $ne: MANUAL_ADDITION },
    //     group: { $nin: completedGroupIds },
    //   }),

    //   // Active manually added interns, excluding completed groups.
    //   User.countDocuments({
    //     role: "intern",
    //     status: "active",
    //     offerSentStatus: MANUAL_ADDITION,
    //     group: { $nin: completedGroupIds },
    //   }),

    //   // Registered interns in completed groups.
    //   User.countDocuments({
    //     role: "intern",
    //     offerSentStatus: { $ne: MANUAL_ADDITION },
    //     status: { $ne: "terminated" },
    //     group: { $in: completedGroupIds },
    //   }),

    //   // Terminated interns.
    //   User.countDocuments({
    //     role: "intern",
    //     $or: [{ status: "terminated" }, { "termination.isTerminated": true }],
    //   }),
    // ]);

    const [
      activeRegisteredInternIds,
      activeRegisteredInterns,
      activeAddedInterns,
      completedInterns,
      terminatedInterns,
    ] = await Promise.all([
      // Exact IDs used for registered-only attendance statistics.
      User.distinct("_id", {
        role: "intern",
        status: "active",
        offerSentStatus: { $ne: MANUAL_ADDITION },
        group: { $nin: completedGroupIds },
      }),

      // Active registered interns only.
      User.countDocuments({
        role: "intern",
        status: "active",
        offerSentStatus: { $ne: MANUAL_ADDITION },
        group: { $nin: completedGroupIds },
      }),

      // Active manually added interns.
      User.countDocuments({
        role: "intern",
        status: "active",
        offerSentStatus: MANUAL_ADDITION,
        group: { $nin: completedGroupIds },
      }),

      // Registered interns in completed groups.
      User.countDocuments({
        role: "intern",
        offerSentStatus: { $ne: MANUAL_ADDITION },
        status: { $ne: "terminated" },
        group: { $in: completedGroupIds },
      }),

      // Terminated interns.
      User.countDocuments({
        role: "intern",
        $or: [{ status: "terminated" }, { "termination.isTerminated": true }],
      }),
    ]);

    // const activeInternsIncludingAdded =
    //   activeRegisteredInterns + activeAddedInterns;

    // Combined active registered + active manually added interns.
    const activeInternsIncludingAdded =
      activeRegisteredInterns + activeAddedInterns;

    /* -------------------------------------------------------------------------- */
    /* REGISTERED ACTIVE INTERNS ONLY — SESSION ATTENDANCE                        */
    /* -------------------------------------------------------------------------- */

    const registeredAttendanceBySession = await Attendance.aggregate([
      {
        $match: {
          dateKey: today,
          sessionNumber: {
            $in: [1, 2],
          },

          // Exclude Added, completed-group and inactive accounts.
          intern: {
            $in: activeRegisteredInternIds,
          },
        },
      },
      {
        $group: {
          _id: "$sessionNumber",

          present: {
            $sum: {
              $cond: [
                {
                  $in: ["$status", PRESENT_STATUSES],
                },
                1,
                0,
              ],
            },
          },

          missed: {
            $sum: {
              $cond: [
                {
                  $in: ["$status", MISSED_STATUSES],
                },
                1,
                0,
              ],
            },
          },

          pending: {
            $sum: {
              $cond: [
                {
                  $eq: ["$status", PENDING_STATUS],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    // Preserve the current attendance response format.
    const sessionMap = new Map(
      attendanceBySession.map((item) => [
        Number(item._id),
        {
          present: item.present || 0,
          missed: item.missed || 0,
          pending: item.pending || 0,
        },
      ]),
    );

    const session1 = sessionMap.get(1) || {
      present: 0,
      missed: 0,
      pending: 0,
    };

    const session2 = sessionMap.get(2) || {
      present: 0,
      missed: 0,
      pending: 0,
    };

    // Registered-only attendance map.
    const registeredSessionMap = new Map(
      registeredAttendanceBySession.map((item) => [
        Number(item._id),
        {
          present: item.present || 0,
          missed: item.missed || 0,
          pending: item.pending || 0,
        },
      ]),
    );

    const registeredSession1 = registeredSessionMap.get(1) || {
      present: 0,
      missed: 0,
      pending: 0,
    };

    const registeredSession2 = registeredSessionMap.get(2) || {
      present: 0,
      missed: 0,
      pending: 0,
    };

    const presentToday = session1.present + session2.present;

    res.json({
      // Existing response fields — preserved.
      totalInterns,
      groups,
      activeGroups,
      completedGroups,
      presentToday,
      activePromoCodes: promoCodes,

      // New intern statistics.
      registeredInterns,
      addedInterns,
      activeRegisteredInterns,
      activeInternsIncludingAdded,
      completedInterns,
      terminatedInterns,

      // New group statistic.
      deletedGroups,

      // Existing attendance statistics — preserved.
      attendanceBySession: {
        session1,
        session2,
      },

      attendanceBySessionRegistered: {
        session1: registeredSession1,
        session2: registeredSession2,
      },

      dateKey: today,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Admin intern directory                                                     */
/* -------------------------------------------------------------------------- */

// router.get(
//   "/interns",
//   requireAuth,
//   requireAdmin,
//   asyncHandler(async (req, res) => {
//     const query = String(req.query.q || "").trim();

//     const filter = {
//       role: "intern",
//     };

//     if (req.query.groupId) {
//       filter.group = req.query.groupId;
//     }

//     if (query) {
//       filter.$or = [
//         {
//           name: {
//             $regex: query,
//             $options: "i",
//           },
//         },
//         {
//           email: {
//             $regex: query,
//             $options: "i",
//           },
//         },
//         {
//           internId: {
//             $regex: query,
//             $options: "i",
//           },
//         },
//         {
//           whatsappNumber: {
//             $regex: query,
//             $options: "i",
//           },
//         },
//         {
//           domain: {
//             $regex: query,
//             $options: "i",
//           },
//         },
//       ];
//     }

//     const interns = await User.find(filter)
//       .select("-passwordHash -googleSub")
//       .populate("group", "name status")
//       .sort({
//         createdAt: -1,
//       })
//       .limit(1000)
//       .lean();

//     res.json({
//       interns,
//     });
//   }),
// );
router.get(
  "/interns",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const query = String(req.query.q || "").trim();

    const filter = {
      role: "intern",
    };

    if (req.query.groupId) {
      filter.group = req.query.groupId;
    }

    if (query) {
      const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const queryRegex = new RegExp(escapedQuery, "i");
      filter.$or = [
        { name: queryRegex },
        { email: queryRegex },
        { internId: queryRegex },
        { whatsappNumber: queryRegex },
        { domain: queryRegex },
      ];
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

    const internQuery = User.find(filter)
      .select("-passwordHash -googleSub")
      .populate(
        "group",
        "name status durationDays actualStartDate actualEndDate plannedStartDate completedAt",
      )
      .sort({ createdAt: -1 });

    let interns;
    let pagination;

    if (paginationRequested) {
      const [total, pageInterns] = await Promise.all([
        User.countDocuments(filter),
        internQuery.skip((page - 1) * limit).limit(limit).lean(),
      ]);

      interns = pageInterns;
      pagination = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      };
    } else {
      // Keep the existing full-list response for callers such as the wallet view.
      interns = await internQuery.limit(1000).lean();
    }

    const internIds = interns.map((intern) => intern._id);

    const attendance = await Attendance.find({
      intern: { $in: internIds },
    }).lean();

    const attendanceByIntern = new Map();

    for (const record of attendance) {
      const key = String(record.intern);

      if (!attendanceByIntern.has(key)) {
        attendanceByIntern.set(key, []);
      }

      attendanceByIntern.get(key).push(record);
    }

    const enrichedInterns = interns.map((intern) => ({
      ...intern,
      attendanceSummary: buildDirectoryAttendance(
        intern,
        attendanceByIntern.get(String(intern._id)) || [],
      ),
    }));

    res.json({
      interns: enrichedInterns,
      attendancePolicy: {
        mandatoryPercentage: 75,
        sessionsPerWorkingDay: 2,
      },
      ...(pagination ? { pagination } : {}),
    });
  }),
);

export default router;
