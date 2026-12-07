// import "dotenv/config";

// import express from "express";
// import cors from "cors";
// import helmet from "helmet";
// import morgan from "morgan";
// import rateLimit from "express-rate-limit";

// import { connectDB } from "./config/db.js";

// import authRoutes from "./routes/auth.routes.js";
// import groupRoutes from "./routes/group.routes.js";
// import attendanceRoutes from "./routes/attendance.routes.js";
// import walletRoutes from "./routes/wallet.routes.js";
// import promoRoutes from "./routes/promo.routes.js";
// import adminRoutes from "./routes/admin.routes.js";
// import notificationRoutes from "./routes/notification.routes.js";

// import {
//   startMissedAttendanceTracker,
//   stopMissedAttendanceTracker,
// } from "./services/attendanceMissedTracker.js";

// import AppSettings from "./models/AppSettings.js";
// import { requireAuth } from "./middleware/auth.js";

// /* -------------------------------------------------------------------------- */
// /* Express application                                                       */
// /* -------------------------------------------------------------------------- */

// const app = express();

// app.set("trust proxy", 1);

// /* -------------------------------------------------------------------------- */
// /* Security                                                                   */
// /* -------------------------------------------------------------------------- */

// app.use(
//   helmet({
//     crossOriginOpenerPolicy: {
//       policy: "same-origin-allow-popups",
//     },
//   }),
// );

// /* -------------------------------------------------------------------------- */
// /* CORS                                                                       */
// /* -------------------------------------------------------------------------- */

// const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
//   .split(",")
//   .map((origin) => origin.trim().replace(/\/+$/, ""))
//   .filter(Boolean);

// console.log("[CORS] Allowed frontend origins:", allowedOrigins);

// const corsOptions = {
//   origin: (origin, callback) => {
//     // Allow server-to-server requests and tools without an Origin header
//     if (!origin) {
//       return callback(null, true);
//     }

//     const normalizedOrigin = origin.replace(/\/+$/, "");

//     if (allowedOrigins.includes(normalizedOrigin)) {
//       return callback(null, true);
//     }

//     console.warn("[CORS] Blocked origin:", origin);

//     return callback(new Error(`Origin ${origin} is not allowed by CORS`));
//   },

//   credentials: true,

//   methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

//   allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],

//   optionsSuccessStatus: 204,
// };

// // Register CORS before API routes so preflight requests are handled
// app.use(cors(corsOptions));

// /* -------------------------------------------------------------------------- */
// /* Request parsing and logging                                                */
// /* -------------------------------------------------------------------------- */

// app.use(express.json({ limit: "100kb" }));

// app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// /* -------------------------------------------------------------------------- */
// /* Authentication routes                                                     */
// /* -------------------------------------------------------------------------- */

// app.use(
//   "/api/auth",
//   rateLimit({
//     windowMs: 15 * 60 * 1000,
//     limit: 80,
//     standardHeaders: true,
//     legacyHeaders: false,
//   }),
//   authRoutes,
// );

// /* -------------------------------------------------------------------------- */
// /* Group routes                                                               */
// /* -------------------------------------------------------------------------- */

// app.use("/api/groups", groupRoutes);

// /* -------------------------------------------------------------------------- */
// /* Attendance routes                                                         */
// /* -------------------------------------------------------------------------- */

// // Authenticate first, then rate-limit by account ID. Interns using the same
// // college/hostel/mobile-network public IP no longer share one attendance quota.
// app.use(
//   "/api/attendance",
//   requireAuth,
//   rateLimit({
//     windowMs: 15 * 60 * 1000,
//     limit: 180,
//     keyGenerator: (req) => `user:${String(req.user._id)}`,
//     standardHeaders: true,
//     legacyHeaders: false,
//     message: {
//       message: "You have made too many attendance requests. Please wait a moment and try again.",
//       code: "ATTENDANCE_RATE_LIMITED",
//     },
//   }),
//   attendanceRoutes,
// );

// /* -------------------------------------------------------------------------- */
// /* Wallet, promotions, admin and notifications                               */
// /* -------------------------------------------------------------------------- */

// app.use("/api/wallet", walletRoutes);

// app.use("/api/promo-codes", promoRoutes);

// app.use("/api/admin", adminRoutes);

// app.use("/api/notifications", notificationRoutes);

// /* -------------------------------------------------------------------------- */
// /* Public portal configuration                                                */
// /* -------------------------------------------------------------------------- */

// app.get("/api/portal/config", async (req, res, next) => {
//   try {
//     const saved = await AppSettings.findOne({
//       key: "portal-access",
//     }).lean();

//     const envDefault =
//       String(process.env.ONLY_DESKTOP_ACCESS || "true").toLowerCase() !==
//       "false";

//     res.json({
//       settings: {
//         onlyDesktopAccess: saved?.value?.onlyDesktopAccess ?? envDefault,
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// });

// /* -------------------------------------------------------------------------- */
// /* Health check                                                               */
// /* -------------------------------------------------------------------------- */

// app.get("/api/health", (req, res) => {
//   res.json({
//     ok: true,
//     service: "veloop-intern-attendance-api",
//     time: new Date().toISOString(),
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* 404 handler                                                                */
// /* -------------------------------------------------------------------------- */

// app.use((req, res) => {
//   res.status(404).json({
//     message: "API route not found.",
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* Global error handler                                                       */
// /* -------------------------------------------------------------------------- */

// app.use((err, req, res, next) => {
//   if (err?.name === "ZodError") {
//     const issues = err.issues || [];
//     const termsMissing = issues.some((issue) =>
//       ["termsAccepted", "termsVersion"].includes(issue.path?.[0]),
//     );

//     return res.status(400).json({
//       message: termsMissing
//         ? "Please review and accept all programme terms before creating your account."
//         : "Please check the submitted fields and try again.",
//       code: termsMissing ? "TERMS_ACCEPTANCE_REQUIRED" : "VALIDATION_ERROR",
//       errors: issues.map((issue) => ({
//         field: issue.path.join("."),
//         message: issue.message,
//       })),
//     });
//   }

//   const status = err.status || 500;

//   if (status >= 500) {
//     console.error(err);
//   }

//   res.status(status).json({
//     message:
//       err?.expose === true && err.message
//         ? err.message
//         : status >= 500
//           ? "Something went wrong. Please try again."
//           : err.message,
//     ...(err?.code ? { code: err.code } : {}),
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* Server startup                                                             */
// /* -------------------------------------------------------------------------- */

// const port = process.env.PORT || 5000;

// let server;

// async function startServer() {
//   try {
//     // MongoDB must be connected before the tracker starts.
//     await connectDB();

//     console.log("[AttendanceAPI] Database connection established.");

//     // Start automatic missed-session tracking.
//     startMissedAttendanceTracker({
//       intervalMs: 60 * 1000,
//     });

//     server = app.listen(port, () => {
//       console.log(`Attendance API listening on ${port}`);
//     });
//   } catch (error) {
//     console.error("Startup failed:", error?.message || error);

//     process.exit(1);
//   }
// }

// /* -------------------------------------------------------------------------- */
// /* Graceful shutdown                                                          */
// /* -------------------------------------------------------------------------- */

// async function shutdown(signal) {
//   console.log(`[AttendanceAPI] ${signal} received. Shutting down...`);

//   stopMissedAttendanceTracker();

//   if (server) {
//     server.close(() => {
//       console.log("[AttendanceAPI] HTTP server closed.");
//       process.exit(0);
//     });

//     // Avoid hanging indefinitely if connections do not close.
//     setTimeout(() => {
//       console.error("[AttendanceAPI] Forced shutdown.");
//       process.exit(1);
//     }, 10000).unref();
//   } else {
//     process.exit(0);
//   }
// }

// process.on("SIGTERM", () => shutdown("SIGTERM"));

// process.on("SIGINT", () => shutdown("SIGINT"));

// /* -------------------------------------------------------------------------- */
// /* Launch                                                                     */
// /* -------------------------------------------------------------------------- */

// startServer();

// import "dotenv/config";

// import express from "express";
// import cors from "cors";
// import helmet from "helmet";
// import morgan from "morgan";
// import rateLimit from "express-rate-limit";

// import { connectDB } from "./config/db.js";

// import authRoutes from "./routes/auth.routes.js";
// import groupRoutes from "./routes/group.routes.js";
// import lorRoutes from "./routes/lor.routes.js";
// import attendanceRoutes from "./routes/attendance.routes.js";
// import walletRoutes from "./routes/wallet.routes.js";
// import promoRoutes from "./routes/promo.routes.js";
// import adminRoutes from "./routes/admin.routes.js";
// import notificationRoutes from "./routes/notification.routes.js";

// import {
//   startMissedAttendanceTracker,
//   stopMissedAttendanceTracker,
// } from "./services/attendanceMissedTracker.js";

// import AppSettings from "./models/AppSettings.js";
// import { requireAuth } from "./middleware/auth.js";

// /* -------------------------------------------------------------------------- */
// /* Express application                                                        */
// /* -------------------------------------------------------------------------- */

// const app = express();

// app.set("trust proxy", 1);

// /* -------------------------------------------------------------------------- */
// /* Security                                                                   */
// /* -------------------------------------------------------------------------- */

// app.use(
//   helmet({
//     crossOriginOpenerPolicy: {
//       policy: "same-origin-allow-popups",
//     },
//   }),
// );

// /* -------------------------------------------------------------------------- */
// /* CORS                                                                       */
// /* -------------------------------------------------------------------------- */

// const allowedOrigins = (
//   process.env.CLIENT_ORIGIN || "http://localhost:5173"
// )
//   .split(",")
//   .map((origin) => origin.trim().replace(/\/+$/, ""))
//   .filter(Boolean);

// console.log("[CORS] Allowed frontend origins:", allowedOrigins);

// const corsOptions = {
//   origin: (origin, callback) => {
//     // Allow server-to-server requests and tools without an Origin header.
//     if (!origin) {
//       return callback(null, true);
//     }

//     const normalizedOrigin = origin.replace(/\/+$/, "");

//     if (allowedOrigins.includes(normalizedOrigin)) {
//       return callback(null, true);
//     }

//     console.warn("[CORS] Blocked origin:", origin);

//     return callback(
//       new Error(`Origin ${origin} is not allowed by CORS`),
//     );
//   },

//   credentials: true,

//   methods: [
//     "GET",
//     "POST",
//     "PUT",
//     "PATCH",
//     "DELETE",
//     "OPTIONS",
//   ],

//   allowedHeaders: [
//     "Content-Type",
//     "Authorization",
//     "X-Requested-With",
//   ],

//   optionsSuccessStatus: 204,
// };

// // Register CORS before API routes so preflight requests are handled.
// app.use(cors(corsOptions));

// /* -------------------------------------------------------------------------- */
// /* Request parsing and logging                                                */
// /* -------------------------------------------------------------------------- */

// app.use(express.json({ limit: "100kb" }));

// app.use(
//   morgan(
//     process.env.NODE_ENV === "production"
//       ? "combined"
//       : "dev",
//   ),
// );

// /* -------------------------------------------------------------------------- */
// /* Authentication routes                                                     */
// /* -------------------------------------------------------------------------- */

// app.use(
//   "/api/auth",
//   rateLimit({
//     windowMs: 15 * 60 * 1000,
//     limit: 80,
//     standardHeaders: true,
//     legacyHeaders: false,
//   }),
//   authRoutes,
// );

// /* -------------------------------------------------------------------------- */
// /* Group routes                                                               */
// /* -------------------------------------------------------------------------- */

// app.use("/api/groups", groupRoutes);

// /* -------------------------------------------------------------------------- */
// /* Individual LOR routes                                                      */
// /* -------------------------------------------------------------------------- */

// // Admin routes enforce requireAuth and requireAdmin internally.
// // Public LOR download and verification routes remain accessible without login.
// // Public endpoints have their own rate limiter inside lor.routes.js.

// app.use("/api/lor", lorRoutes);

// /* -------------------------------------------------------------------------- */
// /* Attendance routes                                                          */
// /* -------------------------------------------------------------------------- */

// // Authenticate first, then rate-limit by account ID.
// // Interns using the same public IP do not share one attendance quota.

// app.use(
//   "/api/attendance",
//   requireAuth,
//   rateLimit({
//     windowMs: 15 * 60 * 1000,
//     limit: 180,

//     keyGenerator: (req) => `user:${String(req.user._id)}`,

//     standardHeaders: true,
//     legacyHeaders: false,

//     message: {
//       message:
//         "You have made too many attendance requests. Please wait a moment and try again.",
//       code: "ATTENDANCE_RATE_LIMITED",
//     },
//   }),
//   attendanceRoutes,
// );

// /* -------------------------------------------------------------------------- */
// /* Wallet, promotions, admin and notifications                               */
// /* -------------------------------------------------------------------------- */

// app.use("/api/wallet", walletRoutes);

// app.use("/api/promo-codes", promoRoutes);

// app.use("/api/admin", adminRoutes);

// app.use("/api/notifications", notificationRoutes);

// /* -------------------------------------------------------------------------- */
// /* Public portal configuration                                                */
// /* -------------------------------------------------------------------------- */

// app.get("/api/portal/config", async (req, res, next) => {
//   try {
//     const saved = await AppSettings.findOne({
//       key: "portal-access",
//     }).lean();

//     const envDefault =
//       String(
//         process.env.ONLY_DESKTOP_ACCESS || "true",
//       ).toLowerCase() !== "false";

//     res.json({
//       settings: {
//         onlyDesktopAccess:
//           saved?.value?.onlyDesktopAccess ?? envDefault,
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// });

// /* -------------------------------------------------------------------------- */
// /* Health check                                                               */
// /* -------------------------------------------------------------------------- */

// app.get("/api/health", (req, res) => {
//   res.json({
//     ok: true,
//     service: "veloop-intern-attendance-api",
//     time: new Date().toISOString(),
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* 404 handler                                                                */
// /* -------------------------------------------------------------------------- */

// app.use((req, res) => {
//   res.status(404).json({
//     message: "API route not found.",
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* Global error handler                                                       */
// /* -------------------------------------------------------------------------- */

// app.use((err, req, res, next) => {
//   if (err?.name === "ZodError") {
//     const issues = err.issues || [];

//     const termsMissing = issues.some((issue) =>
//       ["termsAccepted", "termsVersion"].includes(
//         issue.path?.[0],
//       ),
//     );

//     return res.status(400).json({
//       message: termsMissing
//         ? "Please review and accept all programme terms before creating your account."
//         : "Please check the submitted fields and try again.",

//       code: termsMissing
//         ? "TERMS_ACCEPTANCE_REQUIRED"
//         : "VALIDATION_ERROR",

//       errors: issues.map((issue) => ({
//         field: issue.path.join("."),
//         message: issue.message,
//       })),
//     });
//   }

//   const status = err.status || 500;

//   if (status >= 500) {
//     console.error(err);
//   }

//   res.status(status).json({
//     message:
//       err?.expose === true && err.message
//         ? err.message
//         : status >= 500
//           ? "Something went wrong. Please try again."
//           : err.message,

//     ...(err?.code ? { code: err.code } : {}),
//   });
// });

// /* -------------------------------------------------------------------------- */
// /* Server startup                                                             */
// /* -------------------------------------------------------------------------- */

// const port = process.env.PORT || 5000;

// let server;

// async function startServer() {
//   try {
//     // MongoDB must be connected before the tracker starts.
//     await connectDB();

//     console.log(
//       "[AttendanceAPI] Database connection established.",
//     );

//     // Start automatic missed-session tracking.
//     startMissedAttendanceTracker({
//       intervalMs: 60 * 1000,
//     });

//     server = app.listen(port, () => {
//       console.log(`Attendance API listening on ${port}`);
//     });
//   } catch (error) {
//     console.error(
//       "Startup failed:",
//       error?.message || error,
//     );

//     process.exit(1);
//   }
// }

// /* -------------------------------------------------------------------------- */
// /* Graceful shutdown                                                          */
// /* -------------------------------------------------------------------------- */

// async function shutdown(signal) {
//   console.log(
//     `[AttendanceAPI] ${signal} received. Shutting down...`,
//   );

//   stopMissedAttendanceTracker();

//   if (server) {
//     server.close(() => {
//       console.log(
//         "[AttendanceAPI] HTTP server closed.",
//       );

//       process.exit(0);
//     });

//     // Avoid hanging indefinitely if connections do not close.
//     setTimeout(() => {
//       console.error("[AttendanceAPI] Forced shutdown.");
//       process.exit(1);
//     }, 10000).unref();
//   } else {
//     process.exit(0);
//   }
// }

// process.on("SIGTERM", () => shutdown("SIGTERM"));

// process.on("SIGINT", () => shutdown("SIGINT"));

// /* -------------------------------------------------------------------------- */
// /* Launch                                                                     */
// /* -------------------------------------------------------------------------- */

// startServer();

import "dotenv/config";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import { connectDB } from "./config/db.js";

import authRoutes from "./routes/auth.routes.js";
import groupRoutes from "./routes/group.routes.js";
import lorRoutes from "./routes/lor.routes.js";
import assessmentRoutes from "./routes/assessment.routes.js";
import {
  startAssessmentEmailRotationScheduler,
  stopAssessmentEmailRotationScheduler,
} from "./services/assessmentEmail.service.js";
import attendanceRoutes from "./routes/attendance.routes.js";
import walletRoutes from "./routes/wallet.routes.js";
import promoRoutes from "./routes/promo.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import notificationRoutes from "./routes/notification.routes.js";

import {
  startMissedAttendanceTracker,
  stopMissedAttendanceTracker,
} from "./services/attendanceMissedTracker.js";

import AppSettings from "./models/AppSettings.js";
import { requireAuth } from "./middleware/auth.js";

/* -------------------------------------------------------------------------- */
/* Express application                                                        */
/* -------------------------------------------------------------------------- */

const app = express();

app.set("trust proxy", 1);

/* -------------------------------------------------------------------------- */
/* Security                                                                   */
/* -------------------------------------------------------------------------- */

app.use(
  helmet({
    crossOriginOpenerPolicy: {
      policy: "same-origin-allow-popups",
    },
  }),
);

/* -------------------------------------------------------------------------- */
/* CORS                                                                       */
/* -------------------------------------------------------------------------- */

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

console.log("[CORS] Allowed frontend origins:", allowedOrigins);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow server-to-server requests and tools without an Origin header.
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/+$/, "");

    if (allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, true);
    }

    console.warn("[CORS] Blocked origin:", origin);

    return callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },

  credentials: true,

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],

  optionsSuccessStatus: 204,
};

// Register CORS before API routes so preflight requests are handled.
app.use(cors(corsOptions));

/* -------------------------------------------------------------------------- */
/* Request parsing and logging                                                */
/* -------------------------------------------------------------------------- */

app.use(express.json({ limit: "100kb" }));

// Secure LOR download links carry a bearer token in the query string.
// Never write query strings to access logs; doing so would leak live tokens.
morgan.token("safe-url", (req) => {
  const requestUrl = String(req.originalUrl || req.url || "/");
  const queryIndex = requestUrl.indexOf("?");

  return queryIndex === -1 ? requestUrl : requestUrl.slice(0, queryIndex);
});

// A Referer header can also contain a copied secure download URL.
// Redact its query string for the same reason.
morgan.token("safe-referrer", (req) => {
  const referrer = String(req.headers?.referer || "-");
  const queryIndex = referrer.indexOf("?");

  return queryIndex === -1 ? referrer : referrer.slice(0, queryIndex);
});

const accessLogFormat =
  process.env.NODE_ENV === "production"
    ? ':remote-addr - :remote-user [:date[clf]] ":method :safe-url HTTP/:http-version" :status :res[content-length] ":safe-referrer" ":user-agent"'
    : ":method :safe-url :status :response-time ms - :res[content-length]";

app.use(morgan(accessLogFormat));

/* -------------------------------------------------------------------------- */
/* Authentication routes                                                     */
/* -------------------------------------------------------------------------- */

app.use(
  "/api/auth",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 80,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  authRoutes,
);

/* -------------------------------------------------------------------------- */
/* Group routes                                                               */
/* -------------------------------------------------------------------------- */

app.use("/api/groups", groupRoutes);

/* -------------------------------------------------------------------------- */
/* Individual LOR routes                                                      */
/* -------------------------------------------------------------------------- */

// Admin routes enforce requireAuth and requireAdmin internally.
// Public LOR download and verification routes remain accessible without login.
// Public endpoints have their own rate limiter inside lor.routes.js.

app.use("/api/lor", lorRoutes);

/* -------------------------------------------------------------------------- */
/* Public internship assessment requests                                      */
/* -------------------------------------------------------------------------- */

// Interns identify themselves with their Intern ID and registered full name.
// The route verifies the record server-side and sends to its saved email.
app.use("/api/assessment", assessmentRoutes);

/* -------------------------------------------------------------------------- */
/* Attendance routes                                                          */
/* -------------------------------------------------------------------------- */

// Authenticate first, then rate-limit by account ID.
// Interns using the same public IP do not share one attendance quota.

app.use(
  "/api/attendance",
  requireAuth,
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 180,

    keyGenerator: (req) => `user:${String(req.user._id)}`,

    standardHeaders: true,
    legacyHeaders: false,

    message: {
      message:
        "You have made too many attendance requests. Please wait a moment and try again.",
      code: "ATTENDANCE_RATE_LIMITED",
    },
  }),
  attendanceRoutes,
);

/* -------------------------------------------------------------------------- */
/* Wallet, promotions, admin and notifications                               */
/* -------------------------------------------------------------------------- */

app.use("/api/wallet", walletRoutes);

app.use("/api/promo-codes", promoRoutes);

app.use("/api/admin", adminRoutes);

app.use("/api/notifications", notificationRoutes);

/* -------------------------------------------------------------------------- */
/* Public portal configuration                                                */
/* -------------------------------------------------------------------------- */

app.get("/api/portal/config", async (req, res, next) => {
  try {
    const saved = await AppSettings.findOne({
      key: "portal-access",
    }).lean();

    const envDefault =
      String(process.env.ONLY_DESKTOP_ACCESS || "true").toLowerCase() !==
      "false";

    res.json({
      settings: {
        onlyDesktopAccess: saved?.value?.onlyDesktopAccess ?? envDefault,
      },
    });
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/* Health check                                                               */
/* -------------------------------------------------------------------------- */

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "veloop-intern-attendance-api",
    time: new Date().toISOString(),
  });
});

/* -------------------------------------------------------------------------- */
/* 404 handler                                                                */
/* -------------------------------------------------------------------------- */

app.use((req, res) => {
  res.status(404).json({
    message: "API route not found.",
  });
});

/* -------------------------------------------------------------------------- */
/* Global error handler                                                       */
/* -------------------------------------------------------------------------- */

app.use((err, req, res, next) => {
  if (err?.name === "ZodError") {
    const issues = err.issues || [];

    const termsMissing = issues.some((issue) =>
      ["termsAccepted", "termsVersion"].includes(issue.path?.[0]),
    );

    return res.status(400).json({
      message: termsMissing
        ? "Please review and accept all programme terms before creating your account."
        : "Please check the submitted fields and try again.",

      code: termsMissing ? "TERMS_ACCEPTANCE_REQUIRED" : "VALIDATION_ERROR",

      errors: issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const status = err.status || 500;

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({
    message:
      err?.expose === true && err.message
        ? err.message
        : status >= 500
          ? "Something went wrong. Please try again."
          : err.message,

    ...(err?.code ? { code: err.code } : {}),
  });
});

/* -------------------------------------------------------------------------- */
/* Server startup                                                             */
/* -------------------------------------------------------------------------- */

const port = process.env.PORT || 5000;

let server;

async function startServer() {
  try {
    // MongoDB must be connected before the tracker starts.
    await connectDB();

    console.log("[AttendanceAPI] Database connection established.");

    // Keep assessment email counters aligned with the daily 05:31 IST reset.
    startAssessmentEmailRotationScheduler();

    // Start automatic missed-session tracking.
    startMissedAttendanceTracker({
      intervalMs: 60 * 1000,
    });

    server = app.listen(port, () => {
      console.log(`Attendance API listening on ${port}`);
    });
  } catch (error) {
    console.error("Startup failed:", error?.message || error);

    process.exit(1);
  }
}

/* -------------------------------------------------------------------------- */
/* Graceful shutdown                                                          */
/* -------------------------------------------------------------------------- */

async function shutdown(signal) {
  console.log(`[AttendanceAPI] ${signal} received. Shutting down...`);

  stopMissedAttendanceTracker();
  stopAssessmentEmailRotationScheduler();

  if (server) {
    server.close(() => {
      console.log("[AttendanceAPI] HTTP server closed.");

      process.exit(0);
    });

    // Avoid hanging indefinitely if connections do not close.
    setTimeout(() => {
      console.error("[AttendanceAPI] Forced shutdown.");
      process.exit(1);
    }, 10000).unref();
  } else {
    process.exit(0);
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("SIGINT", () => shutdown("SIGINT"));

/* -------------------------------------------------------------------------- */
/* Launch                                                                     */
/* -------------------------------------------------------------------------- */

startServer();
