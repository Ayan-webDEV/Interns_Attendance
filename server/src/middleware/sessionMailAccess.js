import { getSessionMailModels } from "../models/sessionMail/index.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const cleanEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

export function isSessionMailCEO(user) {
  const ceoEmail = cleanEmail(process.env.SEED_ADMIN_EMAIL);

  return Boolean(
    user &&
    user.role === "admin" &&
    ceoEmail &&
    cleanEmail(user.email) === ceoEmail,
  );
}

export function requireSessionMailAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      success: false,
      code: "SESSION_MAIL_ADMIN_REQUIRED",
      message: "Administrator access is required.",
    });
  }

  next();
}

export function requireSessionMailCEO(req, res, next) {
  if (!isSessionMailCEO(req.user)) {
    return res.status(403).json({
      success: false,
      code: "SESSION_MAIL_CEO_ONLY",
      message: "Only the CEO can perform this action.",
    });
  }

  next();
}

/**
 * Finds a current, unrevoked permission.
 *
 * When apiNumber is provided:
 * - Exact API grant is accepted.
 * - An all-API grant is also accepted.
 *
 * When apiNumber is omitted:
 * - Only an all-API grant is accepted.
 *
 * Global permissions such as edit_templates and project permissions use the
 * second behaviour.
 */
export async function findActivePermission({
  userId,
  permissionType,
  apiNumber,
}) {
  const { PermissionGrant } = getSessionMailModels();

  const query = {
    userId,
    permissionType,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  };

  if (Number.isSafeInteger(apiNumber) && apiNumber > 0) {
    query.$or = [{ apiNumbers: apiNumber }, { apiNumbers: { $size: 0 } }];
  } else {
    query.apiNumbers = { $size: 0 };
  }

  return PermissionGrant.findOne(query).sort({ expiresAt: -1 }).lean();
}

/**
 * Server-side authorization for protected session-mail actions.
 *
 * CEO bypasses temporary grants.
 * Every other administrator must possess a current grant.
 */
export function requireSessionMailPermission(permissionType, getApiNumber) {
  return asyncHandler(async (req, res, next) => {
    if (isSessionMailCEO(req.user)) {
      return next();
    }

    let apiNumber;

    if (typeof getApiNumber === "function") {
      apiNumber = Number(getApiNumber(req));

      if (!Number.isSafeInteger(apiNumber) || apiNumber < 1) {
        return res.status(400).json({
          success: false,
          code: "INVALID_API_NUMBER",
          message: "A valid API number is required.",
        });
      }
    }

    const grant = await findActivePermission({
      userId: req.user._id,
      permissionType,
      apiNumber,
    });

    if (!grant) {
      return res.status(403).json({
        success: false,
        code: "SESSION_MAIL_PERMISSION_REQUIRED",
        message: `You do not have active ${permissionType} permission.`,
        details: {
          permissionType,
          apiNumber: apiNumber || null,
        },
      });
    }

    req.sessionMailPermission = grant;

    next();
  });
}
