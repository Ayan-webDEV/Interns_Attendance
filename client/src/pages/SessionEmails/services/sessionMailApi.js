import { api } from "../../../api/client";

/**
 * Loads the dashboard summary and API list in parallel.
 * The backend never returns the actual API secrets from these endpoints.
 */
export async function fetchSessionMailDashboard() {
  const [overview, apiResponse] = await Promise.all([
    api("/session-mails/overview"),
    api("/session-mails/apis"),
  ]);

  return {
    overview,
    apis: Array.isArray(apiResponse?.apis) ? apiResponse.apis : [],
  };
}

/**
 * Include the original backend message, HTTP status, error code,
 * and any field-level validation details in the user-facing toast.
 */
export function describeSessionMailError(error, context) {
  const message = error?.message || "An unexpected network error occurred.";

  const metadata = [];

  if (error?.status) {
    metadata.push(`HTTP ${error.status}`);
  }

  if (error?.code) {
    metadata.push(`Code: ${error.code}`);
  }

  const validationDetails = Array.isArray(error?.details)
    ? error.details
        .map((item) => {
          const field = item?.field ? `${item.field}: ` : "";
          return `${field}${item?.message || "Invalid value"}`;
        })
        .join("; ")
    : "";

  const metaText = metadata.length ? ` (${metadata.join(" · ")})` : "";

  const validationText = validationDetails
    ? ` Details: ${validationDetails}`
    : "";

  return `${context}: ${message}${metaText}${validationText}`;
}

/**
 * Loads the masked API list and current user's access information.
 */
export async function fetchSessionMailApisPage() {
  const [apiResponse, overview] = await Promise.all([
    api("/session-mails/apis"),
    api("/session-mails/overview"),
  ]);

  return {
    apis: Array.isArray(apiResponse?.apis) ? apiResponse.apis : [],
    total: Number(apiResponse?.total || 0),
    activeCount: Number(apiResponse?.activeCount || 0),
    overview,
  };
}

/**
 * Requests a real API key only through the protected reveal endpoint.
 * CEO supplies their separate password; an authorized team admin
 * sends an empty object and is validated by the backend permission.
 */
export async function revealSessionMailApi(apiNumber, ceoPassword) {
  return api(`/session-mails/apis/${encodeURIComponent(apiNumber)}/reveal`, {
    method: "POST",
    body: ceoPassword ? { ceoPassword } : {},
  });
}

/**
 * Retrieves current access information for the Add APIs page.
 */
export async function fetchSessionMailAddContext() {
  return api("/session-mails/overview");
}

/**
 * Registers a new Brevo API.
 */
export async function createSessionMailApi(payload) {
  return api("/session-mails/apis", {
    method: "POST",
    body: payload,
  });
}

/**
 * Updates only the fields supplied in the payload.
 * Backend checks the user's CEO or edit_api permission.
 */
export async function updateSessionMailApi(apiNumber, payload) {
  return api(`/session-mails/apis/${encodeURIComponent(apiNumber)}`, {
    method: "PATCH",
    body: payload,
  });
}

/**
 * CEO-only API deletion.
 * API numbers are never reused.
 */
export async function deleteSessionMailApi(apiNumber) {
  return api(`/session-mails/apis/${encodeURIComponent(apiNumber)}`, {
    method: "DELETE",
  });
}

/**
 * Fetch all active team admins and their permission history.
 * CEO only.
 */
export async function fetchSessionMailTeamPermissions() {
  const [permissionResponse, apiResponse] = await Promise.all([
    api("/session-mails/permissions"),
    api("/session-mails/apis"),
  ]);

  return {
    admins: Array.isArray(permissionResponse?.admins)
      ? permissionResponse.admins
      : [],

    apis: Array.isArray(apiResponse?.apis) ? apiResponse.apis : [],

    generatedAt: permissionResponse?.generatedAt || null,
  };
}

/**
 * Grant a temporary permission to a team admin.
 *
 * permissionType:
 *   view_api = 60 minutes
 *   edit_api = 60 minutes
 *   add_api  = 180 minutes
 *
 * Empty apiNumbers means all APIs.
 */
export async function grantSessionMailPermission(payload) {
  return api("/session-mails/permissions", {
    method: "POST",
    body: payload,
  });
}

/**
 * Revoke a full permission or remove access to one API.
 *
 * apiNumber omitted = revoke the entire permission type.
 * apiNumber provided = remove that API from the permission.
 */
export async function revokeSessionMailPermission(
  userId,
  permissionType,
  apiNumber,
) {
  return api(
    `/session-mails/permissions/${encodeURIComponent(userId)}/${encodeURIComponent(permissionType)}`,
    {
      method: "DELETE",
      body: apiNumber === undefined || apiNumber === null ? {} : { apiNumber },
    },
  );
}

// Fetch templates and the current administrator's permissions.
export async function fetchSessionMailTemplatesPage() {
  const [templateResponse, overview] = await Promise.all([
    api("/session-mails/templates"),
    api("/session-mails/overview"),
  ]);

  return {
    templates: Array.isArray(templateResponse?.templates)
      ? templateResponse.templates
      : [],
    overview,
  };
}

// Update one or more allowed properties of one template.
// The backend validates each field and checks edit_templates access.
export async function updateSessionMailTemplate(templateKey, payload) {
  return api(`/session-mails/templates/${encodeURIComponent(templateKey)}`, {
    method: "PATCH",
    body: payload,
  });
}

// Queue records and summary counts.
export async function fetchSessionMailQueue(params = {}) {
  const searchParams = new URLSearchParams();

  searchParams.set("page", String(params.page || 1));
  searchParams.set("limit", String(params.limit || 20));
  searchParams.set("status", params.status || "all");

  if (params.search?.trim()) {
    searchParams.set("search", params.search.trim());
  }

  return api(`/session-mails/queue?${searchParams.toString()}`);
}

// Administrative activity history.
export async function fetchSessionMailActivity(params = {}) {
  const searchParams = new URLSearchParams();

  searchParams.set("page", String(params.page || 1));
  searchParams.set("limit", String(params.limit || 20));

  if (params.search?.trim()) {
    searchParams.set("search", params.search.trim());
  }

  if (params.action?.trim()) {
    searchParams.set("action", params.action.trim());
  }

  return api(`/session-mails/activity?${searchParams.toString()}`);
}

// CEO-only manual requeue for a failed record.
export async function retrySessionMailQueueItem(queueId) {
  return api(`/session-mails/queue/${encodeURIComponent(queueId)}/retry`, {
    method: "POST",
    body: {},
  });
}

// =========================================================
// SESSION MAIL TEST CENTER
// CEO-only backend endpoints
// =========================================================

export async function fetchSessionMailTestScenarios() {
  return api("/session-mails/tests/scenarios", {
    method: "GET",
  });
}

export async function previewSessionMailTest(templateKey) {
  return api("/session-mails/tests/preview", {
    method: "POST",
    body: {
      templateKey,
    },
  });
}

export async function sendSessionMailTest(templateKey) {
  return api("/session-mails/tests/send", {
    method: "POST",
    body: {
      templateKey,
    },
  });
}

export async function sendAllSessionMailTests() {
  return api("/session-mails/tests/send-all", {
    method: "POST",
    body: {},
  });
}

export async function fetchSessionMailTestDelivery(queueId) {
  return api(`/session-mails/tests/queue/${encodeURIComponent(queueId)}`, {
    method: "GET",
  });
}

export async function fetchSessionMailOverview() {
  return api("/session-mails/overview", {
    method: "GET",
  });
}


// Creates an additional project assignment/resend/reminder email template.
export async function createSessionMailTemplate(payload) {
  return api("/session-mails/templates/project", {
    method: "POST",
    body: payload,
  });
}

// =========================================================
// CUSTOM MAILS — queue-based bulk email + sequential reminders
// =========================================================

export async function fetchCustomMailTemplates(category = "all") {
  const query = new URLSearchParams({ category });
  return api(`/session-mails/custom-mails/templates?${query.toString()}`);
}

export async function lookupCustomMailRecipients(emails = []) {
  return api("/session-mails/custom-mails/lookup", {
    method: "POST",
    body: { emails },
  });
}

export async function createCustomMailTemplate(payload) {
  return api("/session-mails/custom-mails/templates", {
    method: "POST",
    body: payload,
  });
}

export async function updateCustomMailTemplate(templateKey, payload) {
  return api(`/session-mails/custom-mails/templates/${encodeURIComponent(templateKey)}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function sendCustomMail(payload) {
  return api("/session-mails/custom-mails/send", {
    method: "POST",
    body: payload,
  });
}

export async function sendCustomMailTest(payload) {
  return api("/session-mails/custom-mails/test", {
    method: "POST",
    body: payload,
  });
}

export async function fetchCustomMailRecipients(params = {}) {
  const query = new URLSearchParams();
  query.set("page", String(params.page || 1));
  query.set("limit", String(params.limit || 20));
  query.set("status", params.status || "all");
  if (params.search?.trim()) query.set("search", params.search.trim());
  return api(`/session-mails/custom-mails/recipients?${query.toString()}`);
}
