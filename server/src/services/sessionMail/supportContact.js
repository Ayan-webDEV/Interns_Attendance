export const DEFAULT_SESSION_MAIL_SUPPORT_EMAIL = "velooprewardsofficial@gmail.com";

/**
 * Central source of truth for the support email used by every session email.
 * Change SESSION_MAIL_SUPPORT_EMAIL in the backend environment to update all
 * mailto buttons and displayed support addresses after the backend restarts.
 */
export function getSessionMailSupportEmail() {
  const configured = String(
    process.env.SESSION_MAIL_SUPPORT_EMAIL || DEFAULT_SESSION_MAIL_SUPPORT_EMAIL,
  ).trim();

  // Keep malformed environment values from producing broken mailto links.
  const isValidEmail = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(configured);

  return isValidEmail ? configured : DEFAULT_SESSION_MAIL_SUPPORT_EMAIL;
}

function cleanLine(value, fallback = "Not provided") {
  const normalized = String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .trim();

  return normalized || fallback;
}

/**
 * Creates a pre-filled email-compose link for the session/internship context.
 * All user/profile values are encoded as mailto query parameters.
 */
export function buildSessionMailSupportMailto({
  templateKey = "session_update",
  templateData = {},
  introMessage = "I need assistance regarding my internship or session update.",
  includeSessionDetails = true,
} = {}) {
  const supportEmail = getSessionMailSupportEmail();
  const templateLabel = cleanLine(templateKey, "session_update").replaceAll(
    "_",
    " ",
  );
  const internName = cleanLine(
    templateData.internName || templateData.recipientName || templateData.name,
    "Intern",
  );

  const subject = `Need Assistance - ${templateLabel} | VELoop Rewards`;
  const body = [
    "Hello VELoop Rewards Team,",
    "",
    introMessage,
    "",
    `Email Type: ${templateLabel}`,
    `Recipient: ${internName}`,
    ...(templateData.internId ? [`Intern ID: ${cleanLine(templateData.internId)}`] : []),
    ...(includeSessionDetails ? [
      `Internship Domain: ${cleanLine(templateData.domain || templateData.internshipDomain)}`,
      `Internship Group: ${cleanLine(templateData.groupName)}`,
      `Session Number: ${cleanLine(templateData.sessionNumber || templateData.sessionLabel)}`,
      `Session Date: ${cleanLine(templateData.sessionDate || templateData.attendanceDate || templateData.dateKey)}`,
    ] : []),
    "",
    "My Query:",
    "Please describe your issue here.",
    "",
    "Thank you,",
    internName,
  ].join("\n");

  return `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

