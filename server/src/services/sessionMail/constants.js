export const SESSION_MAIL_TIME_ZONE = "Asia/Kolkata";

export const SESSION_MAIL_DAILY_LIMIT = 280;

// The operating counter rolls over at 05:35 IST.
export const SESSION_MAIL_RESET_HOUR = 5;
export const SESSION_MAIL_RESET_MINUTE = 35;

export const SESSION_MAIL_MAX_ATTEMPTS = 5;
export const SESSION_MAIL_LOCK_TIMEOUT_MS = 10 * 60 * 1000;
export const SESSION_MAIL_DEFAULT_BATCH_SIZE = 12;

export const SESSION_MAIL_ROTATION_COUNTER_ID = "session-mail-api-rotation";

export const SESSION_MAIL_WORKER_AUDIT_EMAIL =
  "session-mail-worker@system.local";
