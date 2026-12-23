import { buildSessionMailSupportMailto } from "./supportContact.js";

const DEFAULT_INTERN_DASHBOARD_URL =
  "https://veloop-attendance.vercel.app/intern/dashboard";

export function getInternDashboardUrl() {
  const configured = String(
    process.env.SESSION_MAIL_DASHBOARD_URL || "",
  ).trim();

  // Never treat multiple CORS origins as one URL.
  if (!configured || configured.includes(",")) {
    return DEFAULT_INTERN_DASHBOARD_URL;
  }

  try {
    const url = new URL(configured);

    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return DEFAULT_INTERN_DASHBOARD_URL;
    }

    if (url.pathname === "/" || url.pathname === "") {
      url.pathname = "/intern/dashboard";
    } else if (url.pathname.replace(/\/+$/, "") !== "/intern/dashboard") {
      return DEFAULT_INTERN_DASHBOARD_URL;
    }

    url.search = "";
    url.hash = "";

    return url.toString();
  } catch {
    return DEFAULT_INTERN_DASHBOARD_URL;
  }
}

export const COMPLETION_POLICY_LINKS = Object.freeze({
  certificationPolicyUrl:
    "https://www.veloopconsultancy.com/policies#certification",

  stipendPolicyUrl: "https://www.veloopconsultancy.com/policies#stipend",

  policiesUrl: "https://www.veloopconsultancy.com/policies",

  contactAdminUrl: buildSessionMailSupportMailto({
    templateKey: "internship_completed",
    introMessage: "I need assistance regarding my internship completion or certification.",
  }),
});
