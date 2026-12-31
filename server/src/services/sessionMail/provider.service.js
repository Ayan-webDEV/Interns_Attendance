import { decryptSecret } from "./crypto.service.js";
import {
  buildSessionMailSupportMailto,
  getSessionMailSupportEmail,
} from "./supportContact.js";
import User from "../../models/User.js";
import Attendance from "../../models/Attendance.js";
import {
  buildInternshipProgressSnapshot,
  normalizeDateKey,
} from "./progressSnapshot.service.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getNestedValue(source, path) {
  return String(path || "")
    .split(".")
    .filter(Boolean)
    .reduce((current, key) => {
      if (
        current &&
        typeof current === "object" &&
        Object.prototype.hasOwnProperty.call(current, key)
      ) {
        return current[key];
      }

      return undefined;
    }, source);
}

function interpolate(value, data = {}) {
  const text = String(value ?? "");

  return text.replace(
    /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}|\{\s*([a-zA-Z0-9_.-]+)\s*\}/g,
    (_match, doubleKey, singleKey) => {
      const key = doubleKey || singleKey;
      const result = getNestedValue(data, key);

      return result === undefined || result === null ? "" : String(result);
    },
  );
}

function renderText(value, data) {
  return escapeHtml(interpolate(value, data)).replace(/\r?\n/g, "<br />");
}

function safeColor(value, fallback) {
  const candidate = String(value || "").trim();

  return /^#[0-9a-fA-F]{3,8}$/.test(candidate) ? candidate : fallback;
}

function safeFontFamily(value) {
  const candidate = String(value || "").trim();

  if (candidate.length > 80 || !/^[a-zA-Z0-9 ,'"-]+$/.test(candidate)) {
    return "Arial, Helvetica, sans-serif";
  }

  return candidate || "Arial, Helvetica, sans-serif";
}

function safeHttpUrl(value, data) {
  const interpolated = interpolate(value, data).trim();

  if (!interpolated) return "";

  try {
    const parsed = new URL(interpolated);

    if (!["https:", "http:"].includes(parsed.protocol)) {
      return "";
    }

    return parsed.toString();
  } catch {
    return "";
  }
}

// function renderInternshipCompletionDetails(data = {}) {
//   const rows = [
//     ["Intern Name", data.internName],
//     ["Intern ID", data.internId],
//     ["Internship Domain", data.internshipDomain || data.domain],
//     ["Internship Group", data.groupName],
//     ["Internship Start Date", data.internshipStartDate],

//     ["Total Attended Sessions", data.totalAttendedSessions],
//     ["Total Missed Sessions", data.totalMissedSessions],

//     // Display pending records separately so the statistics remain transparent.
//     ...(Number(data.totalPendingSessions || 0) > 0
//       ? [["Pending Approval Sessions", data.totalPendingSessions]]
//       : []),

//     ["Total Sessions Conducted", data.totalSessionsConducted],

//     [
//       "Overall Attendance",
//       `${Number(data.overallAttendancePercentage || 0).toFixed(2)}%`,
//     ],
//   ];

//   const tableRows = rows
//     .map(
//       ([label, value]) => `
//     <tr>
//       <td style="
//         padding:11px 12px;
//         width:52%;
//         border-bottom:1px solid #e9eee9;
//         color:#68766d;
//         font-size:13px;
//       ">
//         ${escapeHtml(label)}
//       </td>

//       <td style="
//         padding:11px 12px;
//         border-bottom:1px solid #e9eee9;
//         color:#203d2e;
//         font-size:13px;
//         font-weight:700;
//         text-align:right;
//       ">
//         ${escapeHtml(value ?? "—")}
//       </td>
//     </tr>
//   `,
//     )
//     .join("");

//   const certificationUrl = safeHttpUrl(data.certificationPolicyUrl, {});

//   const stipendUrl = safeHttpUrl(data.stipendPolicyUrl, {});

//   const mailPolicyUrl = safeHttpUrl(data.mailPolicyUrl, {});

//   const contactUrl = safeMailtoUrl(data.contactAdminUrl);

//   const policyLink = (label, url) =>
//     url
//       ? `
//       <a
//         href="${escapeHtml(url)}"
//         target="_blank"
//         rel="noopener noreferrer"
//         style="
//           display:inline-block;
//           margin:5px 5px 5px 0;
//           padding:8px 11px;
//           border:1px solid #dce8df;
//           border-radius:7px;
//           background:#f4f8f5;
//           color:#236344;
//           font-size:11px;
//           font-weight:700;
//           text-decoration:none;
//         "
//       >
//         ${escapeHtml(label)}
//       </a>
//     `
//       : "";

//   const contactAction = contactUrl
//     ? `
//       <a
//         href="${escapeHtml(contactUrl)}"
//         style="
//           display:inline-block;
//           margin-top:12px;
//           padding:12px 19px;
//           border-radius:8px;
//           background:#ffffff;
//           border:1px solid #176b4b;
//           color:#176b4b;
//           font-size:13px;
//           font-weight:800;
//           text-decoration:none;
//         "
//       >
//         Contact Admin
//       </a>
//     `
//     : `
//       <p style="font-size:13px;color:#536174;">
//         Contact Admin:
//         ${escapeHtml(getSessionMailSupportEmail())}
//       </p>
//     `;

//   return `
//     <div style="
//       margin:24px 0;
//       padding:19px;
//       border:1px solid #e3ebe4;
//       border-radius:11px;
//       background:#fbfcfa;
//     ">
//       <h2 style="
//         margin:0 0 13px;
//         color:#1f4933;
//         font-size:17px;
//       ">
//         Your Internship Summary
//       </h2>

//       <table
//         role="presentation"
//         width="100%"
//         cellspacing="0"
//         cellpadding="0"
//         style="
//           border-collapse:collapse;
//           background:#ffffff;
//           border:1px solid #edf0ed;
//           border-radius:8px;
//         "
//       >
//         ${tableRows}
//       </table>

//       <p style="
//         margin:13px 0 0;
//         color:#87948a;
//         font-size:11px;
//         line-height:1.6;
//       ">
//         Attendance statistics are calculated from the group's scheduled
//         working sessions and the final recorded attendance statuses.
//       </p>
//     </div>

//     <div style="
//       margin:24px 0;
//       padding:17px;
//       border:1px solid #e3ebe4;
//       border-radius:11px;
//       background:#ffffff;
//     ">
//       <h3 style="
//         margin:0 0 10px;
//         color:#203d2e;
//         font-size:15px;
//       ">
//         Important Internship Policies
//       </h3>

//       <p style="
//         margin:0 0 9px;
//         color:#718075;
//         font-size:12px;
//         line-height:1.6;
//       ">
//         Please review the relevant policies before submitting your
//         certification response.
//       </p>

//       ${policyLink("Certification Policy", certificationUrl)}
//       ${policyLink("Stipend Policy", stipendUrl)}
//       ${policyLink("Email & Communication Policies", mailPolicyUrl)}

//       <div style="
//         margin-top:17px;
//         padding-top:14px;
//         border-top:1px solid #e9eee9;
//       ">
//         <h3 style="
//           margin:0 0 5px;
//           color:#203d2e;
//           font-size:14px;
//         ">
//           Need assistance?
//         </h3>

//         <p style="
//           margin:0;
//           color:#718075;
//           font-size:12px;
//           line-height:1.6;
//         ">
//           Contact the VELoop Rewards administration team if you face
//           any difficulty with the certification form or your completion
//           details.
//         </p>

//         ${contactAction}
//       </div>
//     </div>
//   `;
// }

function escapeCompletionHtml(value = "") {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeCompletionHttpUrl(value) {
  try {
    const url = new URL(String(value || "").trim());

    if (url.protocol !== "https:") {
      return "";
    }

    return url.toString();
  } catch {
    return "";
  }
}

function safeCompletionContactUrl(data = {}) {
  return buildSessionMailSupportMailto({
    templateKey: "internship_completed",
    templateData: data,
    introMessage:
      "I have completed my internship and need assistance regarding my completion, certification or attendance details.",
  });
}
// function renderInternshipCompletionDetails(data = {}) {
//   const rows = [
//     ["Intern Name", data.internName],
//     ["Intern ID", data.internId],
//     ["Internship Domain", data.internshipDomain || data.domain],
//     ["Internship Group", data.groupName],
//     ["Internship Start Date", data.internshipStartDate],

//     ["Total Attended Sessions", data.totalAttendedSessions],

//     ["Total Missed Sessions", data.totalMissedSessions],

//     ["Total Sessions Conducted", data.totalSessionsConducted],

//     [
//       "Overall Attendance",
//       `${Number(data.overallAttendancePercentage || 0).toFixed(2)}%`,
//     ],
//   ];

//   const tableRows = rows
//     .map(
//       ([label, value]) => `
//       <tr>
//         <td style="
//           padding:11px 12px;
//           width:52%;
//           border-bottom:1px solid #e9eee9;
//           color:#68766d;
//           font-size:13px;
//         ">
//           ${escapeCompletionHtml(label)}
//         </td>

//         <td style="
//           padding:11px 12px;
//           border-bottom:1px solid #e9eee9;
//           color:#203d2e;
//           font-size:13px;
//           font-weight:700;
//           text-align:right;
//         ">
//           ${escapeCompletionHtml(value ?? "—")}
//         </td>
//       </tr>
//     `,
//     )
//     .join("");

//   const certificationUrl = safeCompletionHttpUrl(data.certificationPolicyUrl);

//   const stipendUrl = safeCompletionHttpUrl(data.stipendPolicyUrl);

//   const mailPolicyUrl = safeCompletionHttpUrl(data.mailPolicyUrl);

//   const policyLink = (label, url) => {
//     if (!url) return "";

//     return `
//       <a
//         href="${escapeCompletionHtml(url)}"
//         target="_blank"
//         rel="noopener noreferrer"
//         style="
//           display:inline-block;
//           margin:5px 5px 5px 0;
//           padding:9px 12px;
//           border:1px solid #dce8df;
//           border-radius:7px;
//           background:#f4f8f5;
//           color:#236344;
//           font-size:11px;
//           font-weight:700;
//           text-decoration:none;
//         "
//       >
//         ${escapeCompletionHtml(label)}
//       </a>
//     `;
//   };

//   const contactUrl = safeCompletionContactUrl();

//   return `
//     <div style="
//       margin:24px 0;
//       padding:19px;
//       border:1px solid #e3ebe4;
//       border-radius:11px;
//       background:#fbfcfa;
//     ">

//       <h2 style="
//         margin:0 0 14px;
//         color:#1f4933;
//         font-size:17px;
//       ">
//         Your Internship Summary
//       </h2>

//       <table
//         role="presentation"
//         width="100%"
//         cellspacing="0"
//         cellpadding="0"
//         style="
//           border-collapse:collapse;
//           background:#ffffff;
//         "
//       >
//         ${tableRows}
//       </table>

//       <p style="
//         margin:13px 0 0;
//         color:#87948a;
//         font-size:11px;
//         line-height:1.6;
//       ">
//         These statistics are calculated from the group's scheduled
//         working sessions and recorded attendance statuses.
//       </p>

//     </div>

//     <div style="
//       margin:24px 0;
//       padding:18px;
//       border:1px solid #e3ebe4;
//       border-radius:11px;
//       background:#ffffff;
//     ">

//       <h3 style="
//         margin:0 0 10px;
//         color:#203d2e;
//         font-size:15px;
//       ">
//         Important Internship Policies
//       </h3>

//       <p style="
//         margin:0 0 10px;
//         color:#718075;
//         font-size:12px;
//         line-height:1.6;
//       ">
//         Please review the relevant policies before submitting
//         your certification form.
//       </p>

//       ${policyLink("Certification Policy", certificationUrl)}
//       ${policyLink("Stipend Policy", stipendUrl)}
//       ${policyLink("Email & Communication Policies", mailPolicyUrl)}

//       <div style="
//         margin-top:18px;
//         padding-top:15px;
//         border-top:1px solid #e9eee9;
//       ">

//         <h3 style="
//           margin:0 0 6px;
//           color:#203d2e;
//           font-size:14px;
//         ">
//           Need assistance?
//         </h3>

//         <p style="
//           margin:0;
//           color:#718075;
//           font-size:12px;
//           line-height:1.6;
//         ">
//           Facing any issue with your certification form,
//           internship record or completion details?
//           Contact the VELoop Rewards administration team.
//         </p>

//         <a
//           href="${escapeCompletionHtml(contactUrl)}"
//           style="
//             display:inline-block;
//             margin-top:13px;
//             padding:12px 19px;
//             border-radius:8px;
//             background:#176B4B;
//             color:#FFFFFF;
//             font-size:12px;
//             font-weight:800;
//             text-decoration:none;
//           "
//         >
//           Contact Admin
//         </a>

//         <p style="
//           margin:10px 0 0;
//           color:#87948a;
//           font-size:11px;
//         ">
//           ${getSessionMailSupportEmail()}
//         </p>

//       </div>
//     </div>
//   `;
// }

function renderInternshipCompletionDetails(data = {}) {
  const esc = (value) => escapeCompletionHtml(value ?? "Not available");

  const number = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const attended = number(data.totalAttendedSessions);
  const missed = number(data.totalMissedSessions);
  const pending = number(data.totalPendingSessions);
  const total = number(data.totalSessionsConducted);

  const percentage = number(
    data.overallAttendancePercentage ?? data.attendancePercentage,
  );

  const rows = [
    ["Intern Name", data.internName || data.fullName],
    ["Intern ID", data.internId],
    ["Internship Domain", data.domain],
    ["Internship Group", data.groupName],

    ["WhatsApp Group Name", data.whatsappGroupName || data.groupName],

    ["WhatsApp Group Code", data.whatsappGroupCode || data.groupCode],
    ["Internship Start Date", data.internshipStartDate],
    [
      "Internship Completion Date",
      data.internshipCompletionDate || data.completionDate,
    ],
    ["Internship Duration", data.internshipDuration || data.durationLabel],
    ["Total Attended Sessions", attended],
    ["Total Missed Sessions", missed],
    ["Pending Approval Sessions", pending],
    ["Total Sessions Conducted", total],
    ["Overall Attendance", `${percentage.toFixed(2)}%`],
  ];

  const tableRows = rows
    .map(
      ([label, value]) => `
        <tr>
          <td style="
            padding:11px 12px;
            border-bottom:1px solid #e8eee8;
            color:#68756c;
            font-size:13px;
          ">
            ${esc(label)}
          </td>

          <td style="
            padding:11px 12px;
            border-bottom:1px solid #e8eee8;
            text-align:right;
            color:#263c2d;
            font-size:13px;
            font-weight:700;
          ">
            ${esc(value)}
          </td>
        </tr>
      `,
    )
    .join("");

  const progressUrl =
    [
      data.progressDashboardUrl,
      data.progressUrl,
      data.dashboardUrl,
      data.trackProgressUrl,
      data.ctaUrl,
      "https://veloop-attendance.vercel.app/intern/dashboard",
    ]
      .map(safeCompletionHttpUrl)
      .find(Boolean) || "https://veloop-attendance.vercel.app/intern/dashboard";

  const policies = [
    {
      label: "Certification Policy",
      url: safeCompletionHttpUrl(
        data.certificationPolicyUrl ||
          "https://www.veloopconsultancy.com/policies#certification",
      ),
    },
    {
      label: "Stipend Policy",
      url: safeCompletionHttpUrl(
        data.stipendPolicyUrl ||
          "https://www.veloopconsultancy.com/policies#stipend",
      ),
    },
    {
      label: "General Policies",
      url: safeCompletionHttpUrl(
        data.policiesUrl ||
          data.generalPolicyUrl ||
          "https://www.veloopconsultancy.com/policies",
      ),
    },
  ];

  const policyLinks = policies
    .filter((item) => item.url)
    .map(
      (item) => `
        <a
          href="${esc(item.url)}"
          target="_blank"
          rel="noopener noreferrer"
          style="
            display:inline-block;
            margin:5px 5px 5px 0;
            padding:9px 12px;
            border:1px solid #dce7dc;
            border-radius:7px;
            color:#246044;
            background:#ffffff;
            text-decoration:none;
            font-size:12px;
            font-weight:700;
          "
        >
          ${esc(item.label)} ↗
        </a>
      `,
    )
    .join("");

  const safeContactUrl = safeCompletionContactUrl(data);

  return `
    <div style="
      margin:25px 0;
      font-family:Arial,Helvetica,sans-serif;
      color:#344338;
    ">

      <div style="
        padding:20px;
        border:1px solid #e0e8df;
        border-radius:12px;
        background:#ffffff;
      ">

        <h3 style="
          margin:0 0 15px;
          color:#24573b;
          font-size:18px;
        ">
          Your Internship Summary
        </h3>

        <table
          role="presentation"
          cellpadding="0"
          cellspacing="0"
          width="100%"
          style="border-collapse:collapse;"
        >
          ${tableRows}
        </table>

        <p style="
          margin:14px 0 0;
          color:#7b877c;
          font-size:11px;
          line-height:1.7;
        ">
          These statistics are calculated from the attendance
          sessions actually recorded for your account. Pending
          sessions are displayed separately and are not counted
          as attended or missed.
        </p>

      </div>

      <div style="
        margin-top:16px;
        padding:18px;
        border:1px solid #e0e8df;
        border-radius:12px;
        background:#f9fbf8;
      ">

        <h3 style="
          margin:0 0 9px;
          color:#244b35;
          font-size:16px;
        ">
          Track Your Overall Progress
        </h3>

        <p style="
          margin:0 0 13px;
          color:#68756c;
          font-size:12px;
          line-height:1.7;
        ">
          Visit your intern dashboard to review your
          attendance history and internship progress.
        </p>

        ${
          progressUrl
            ? `
              <a
                href="${esc(progressUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                style="
                  display:inline-block;
                  padding:12px 18px;
                  border-radius:8px;
                  background:#176847;
                  color:#ffffff;
                  text-decoration:none;
                  font-size:13px;
                  font-weight:700;
                "
              >
                Track My Overall Progress ↗
              </a>
            `
            : ""
        }

      </div>

      <div style="
        margin-top:16px;
        padding:18px;
        border:1px solid #e0e8df;
        border-radius:12px;
        background:#ffffff;
      ">

        <h3 style="
          margin:0 0 8px;
          color:#244b35;
          font-size:16px;
        ">
          Important Internship Policies
        </h3>

        <p style="
          margin:0 0 10px;
          color:#68756c;
          font-size:12px;
          line-height:1.7;
        ">
          Please review the relevant policies before
          submitting your certification form.
        </p>

        <div>
          ${policyLinks}
        </div>

        <hr style="
          margin:18px 0;
          border:0;
          border-top:1px solid #e8eee8;
        ">

        <h3 style="
          margin:0 0 8px;
          color:#244b35;
          font-size:15px;
        ">
          Need assistance?
        </h3>

        <p style="
          margin:0 0 12px;
          color:#68756c;
          font-size:12px;
          line-height:1.7;
        ">
          Facing any issue with your certification form,
          internship record or completion details? Contact
          the VELoop Rewards administration team.
        </p>

        ${
          safeContactUrl
            ? `
              <a
                href="${esc(safeContactUrl)}"
                style="
                  display:inline-block;
                  padding:11px 16px;
                  border-radius:8px;
                  background:#176847;
                  color:#ffffff;
                  text-decoration:none;
                  font-size:12px;
                  font-weight:700;
                "
              >
                Need Assistance
              </a>
            `
            : ""
        }

        <p style="
          margin:8px 0 0;
          color:#849087;
          font-size:11px;
        ">
          ${escapeCompletionHtml(getSessionMailSupportEmail())}
        </p>

      </div>

    </div>
  `;
}

function renderInternshipRegistrationDetails(data = {}) {
  const safeValue = (value) =>
    escapeHtml(
      value === undefined || value === null || String(value).trim() === ""
        ? "Not available"
        : String(value),
    );

  const cards = [
    ["Full Name", data.fullName || data.internName],
    ["Intern ID", data.internId],
    ["Internship Domain", data.domain],
    ["Group Name", data.groupName],
    ["Group Code", data.groupCode || data.whatsappGroupCode],
    ["Internship Start Date", data.internshipStartDate || data.startDate],
    ["Internship Duration", data.internshipDuration || data.durationLabel],
    ["Group Status", data.groupStatus],
    ["Scheduled Working Days", data.scheduledWorkingDays],
    ["Sessions Per Day", data.sessionsPerDay],
    ["Total Planned Sessions", data.totalPlannedSessions],
    [
      "Minimum Attendance Required",
      `${Number(data.minimumAttendancePercentage || 75)}%`,
    ],
    ["Minimum Sessions You Must Attend", data.minimumSessionsRequired],
  ];

  // Email clients do not consistently support Flexbox. Use presentation
  // tables so the two-column card layout is stable in Gmail, Outlook and mobile.
  const renderCard = ([label, value]) => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #dce8df;border-radius:10px;background:#ffffff;border-collapse:separate;">
      <tr>
        <td valign="top" style="padding:12px 12px 13px;">
          <div style="margin:0 0 7px;color:#758278;font-size:10px;line-height:1.45;font-weight:700;letter-spacing:.45px;text-transform:uppercase;">
            ${safeValue(label)}
          </div>
          <div style="color:#183e2b;font-size:14px;line-height:1.45;font-weight:800;word-break:break-word;overflow-wrap:anywhere;">
            ${safeValue(value)}
          </div>
        </td>
      </tr>
    </table>
  `;

  const cardRows = [];
  for (let index = 0; index < cards.length; index += 2) {
    const leftCard = renderCard(cards[index]);
    const rightCard = cards[index + 1] ? renderCard(cards[index + 1]) : "";

    cardRows.push(`
      <tr>
        <td class="registration-card-cell" width="50%" valign="top" style="width:50%;padding:4px;">
          ${leftCard}
        </td>
        <td class="registration-card-cell ${rightCard ? "" : "registration-card-spacer"}" width="50%" valign="top" style="width:50%;padding:4px;">
          ${rightCard || "&nbsp;"}
        </td>
      </tr>
    `);
  }

  // These policy URLs are intentionally hardcoded as requested.
  const policyLinks = [
    ["Refund Policy", "https://www.veloopconsultancy.com/policies#refund"],
    ["Privacy Policy", "https://www.veloopconsultancy.com/policies#privacy"],
    ["Terms & Conditions", "https://www.veloopconsultancy.com/policies#terms"],
    [
      "Certificate Processing Policy",
      "https://www.veloopconsultancy.com/policies#certification",
    ],
    ["Stipend Policy", "https://www.veloopconsultancy.com/policies#stipend"],
    ["Program Overview", "https://www.veloopconsultancy.com/policies#overview"],
  ];

  const policyHtml = policyLinks
    .map(
      ([label, url]) => `
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="
      display:inline-block;
      margin:5px 6px 5px 0;
      padding:9px 11px;
      border:1px solid #d5e4d8;
      border-radius:7px;
      background:#ffffff;
      color:#176847;
      font-size:11px;
      line-height:1.35;
      font-weight:700;
      text-decoration:none;
    ">${safeValue(label)} ↗</a>
  `,
    )
    .join("");

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #d9e6dc;border-radius:14px;background:#f7faf7;border-collapse:separate;">
      <tr>
        <td style="padding:19px;">
          <div style="margin:0 0 5px;color:#176847;font-size:10px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;">
            YOUR REGISTRATION PROFILE
          </div>
          <h2 class="registration-heading" style="margin:0 0 8px;color:#193f2c;font-size:19.5px;line-height:1.4;">
            Internship Details &amp; Attendance Requirements
          </h2>
          <p class="registration-copy" style="margin:0 0 11px;color:#66746a;font-size:12.5px;line-height:1.75;">
            These details are taken from your registered profile and assigned internship group. Please review them and contact an administrator in your WhatsApp group if anything appears incorrect.
          </p>

          <table class="registration-card-grid" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;">
            ${cardRows.join("")}
          </table>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin-top:11px;border:1px solid #d8e8dc;border-radius:10px;background:#eaf4ed;border-collapse:separate;">
            <tr><td style="padding:15px;">
              <h3 class="registration-participation-heading" style="margin:0 0 7px;color:#1d5638;font-size:14.5px;line-height:1.45;">Your participation matters</h3>
              <p class="registration-participation-copy" style="margin:0 0 8px;color:#385444;font-size:12.5px;line-height:1.8;">
                You are expected to regularly share your project progress, work updates and relevant outcomes. Responding in the WhatsApp group and discussing your projects with other interns is encouraged and appreciated.
              </p>
              <p class="registration-participation-copy" style="margin:0 0 8px;color:#385444;font-size:12.5px;line-height:1.8;">
                Your work schedule has already been sent to the Notifications section of your dashboard. Open the notifications, download the schedule and follow it strictly. Do not miss scheduled sessions. Missed sessions and poor participation can affect your stipend evaluation and overall performance evaluation.
              </p>
              <p class="registration-participation-copy" style="margin:0;color:#385444;font-size:12.5px;line-height:1.8;">
                If you face an issue or require project assets, tools or other resources, ask the administrators directly in your WhatsApp group so the team can guide you.
              </p>
            </td></tr>
          </table>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin-top:16px;border:1px solid #e1e8e2;border-radius:10px;background:#ffffff;border-collapse:separate;">
            <tr><td style="padding:15px;">
              <h3 style="margin:0 0 7px;color:#234b34;font-size:14.5px;">Important Policies &amp; Programme Information</h3>
              <p style="margin:0 0 8px;color:#738075;font-size:11.5px;line-height:1.65;">
                Please read these policies carefully and keep them available throughout your internship.
              </p>
              <div>${policyHtml}</div>
            </td></tr>
          </table>
        </td>
      </tr>
    </table>
  `;
}
function renderInternshipProgressDetails(data = {}) {
  const safeLabel = (value) => escapeHtml(value ?? "Not available");
  const safeCount = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0
      ? String(Math.floor(number))
      : "Not available";
  };

  const attended = safeCount(data.totalAttendedSessions);
  const missed = safeCount(data.totalMissedSessions);
  const pending = safeCount(data.totalPendingSessions);
  const conducted = safeCount(data.totalSessionsConducted);
  const percentageValue = Number(data.overallAttendancePercentage);
  const percentage =
    Number.isFinite(percentageValue) && percentageValue >= 0
      ? `${percentageValue.toFixed(2)}%`
      : "Not available";

  const remaining = data.sessionsRemaining ?? data.remainingSessions;
  const duration =
    data.internshipDurationLabel ||
    data.internshipDuration ||
    data.durationLabel ||
    "Not available";
  const daysLeft =
    data.internshipDaysRemainingLabel ||
    (Number.isFinite(Number(data.internshipDaysRemaining))
      ? `${Math.max(0, Number(data.internshipDaysRemaining))} calendar days`
      : "Not available");

  const rows = [
    ["Total Sessions Conducted", conducted],
    [
      "Total Planned Sessions",
      data.totalPlannedSessions === null ||
      data.totalPlannedSessions === undefined
        ? "Not available"
        : safeCount(data.totalPlannedSessions),
    ],
    ["Sessions Attended", attended],
    ["Sessions Missed", missed],
    ["Sessions Pending Approval", pending],
    ["Overall Attendance", percentage],
    [
      "Sessions Remaining",
      remaining === null || remaining === undefined
        ? "Not available"
        : safeCount(remaining),
    ],
    ["Internship Duration", duration],
    ["Internship Days Remaining", daysLeft],
    ["Internship End Date", data.internshipEndDate || "Not available"],
  ];

  const tableRows = rows
    .map(
      ([label, value]) => `
    <tr>
      <td style="padding:10px 11px;border-bottom:1px solid #e8eee8;color:#68756c;font-size:12px;">
        ${safeLabel(label)}
      </td>
      <td style="padding:10px 11px;border-bottom:1px solid #e8eee8;text-align:right;color:#263c2d;font-size:12px;font-weight:700;">
        ${safeLabel(value)}
      </td>
    </tr>
  `,
    )
    .join("");

  return `
    <div style="margin:22px 0;padding:17px;border:1px solid #e0e8df;border-radius:11px;background:#fbfdfb;font-family:Arial,Helvetica,sans-serif;">
      <h2 style="margin:0 0 12px;color:#24573b;font-size:16px;line-height:1.4;">
        Your Attendance &amp; Internship Progress
      </h2>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;background:#ffffff;">
        ${tableRows}
      </table>
      <p style="margin:12px 0 0;color:#7b877c;font-size:10px;line-height:1.6;">
        Attendance percentage is calculated as attended sessions divided by sessions with a recorded status. Pending approval sessions are shown separately and are not counted as attended.
      </p>
    </div>
  `;
}

function renderNeedAssistanceBlock(templateKey, templateData = {}, isCustomMail = false) {
  const supportEmail = getSessionMailSupportEmail();
  const isProjectEmail = Boolean(
    templateData.projectId || String(templateKey || "").startsWith("project_"),
  );
  const supportUrl = buildSessionMailSupportMailto({
    templateKey,
    templateData,
    introMessage: isCustomMail
      ? "I received a VELoop Rewards email and need assistance with its content or next steps."
      : isProjectEmail
        ? "I need assistance with my VELoop Rewards project assignment."
        : "I received this VELoop Rewards internship/session email and need assistance.",
    includeSessionDetails: !isCustomMail,
  });
  const assistanceCopy = isCustomMail
    ? "Have a question about this email or need help with the information shared? Contact the VELoop Rewards support team using the button below."
    : isProjectEmail
      ? "Need clarification about the project brief, requirements, project link or deadline? Contact the VELoop Rewards support team using the button below."
      : "Have a question about this session notification, attendance record or internship progress? Click below to open a pre-filled email to the VELoop Rewards support team.";

  return `
    <div style="
      margin:20px 0 8px;
      padding:17px 18px;
      border:1px solid #dfe9e1;
      border-radius:11px;
      background:#f8fbf8;
      font-family:Nunito,Arial,Helvetica,sans-serif;
    ">
      <h3 style="margin:0 0 7px;color:#244b35;font-family:Poppins,Arial,sans-serif;font-size:15px;line-height:1.4;">
        Need assistance?
      </h3>
      <p style="margin:0 0 12px;color:#68756c;font-size:12px;line-height:1.7;">
        ${escapeHtml(assistanceCopy)}
      </p>
      <a
        href="${escapeHtml(supportUrl)}"
        style="
          display:inline-block;
          padding:11px 17px;
          border-radius:8px;
          background:#176847;
          color:#ffffff;
          text-decoration:none;
          font-size:12px;
          font-weight:700;
        "
      >
        Need Assistance
      </a>
      <p style="margin:9px 0 0;color:#849087;font-size:11px;">
        ${escapeHtml(supportEmail)}
      </p>
    </div>
  `;
}


function renderProjectAssignmentDetails(data = {}) {
  const rows = [
    ["Intern ID", data.internId],
    ["Project Title", data.projectTitle],
    ["Project ID", data.projectId],
    ["Domain", data.projectDomain || data.domain],
    ["Assigned Date", data.assignedDate],
    ["Duration", data.duration],
    ["Deadline", data.deadline],
    ...(data.groupName ? [["Internship Group", data.groupName]] : []),
    ...(data.groupCode ? [["Group Code", data.groupCode]] : []),
  ];
  const tableRows = rows.map(([label, value]) => `
    <tr>
      <td style="padding:10px 12px;width:42%;border-bottom:1px solid #e4ebe5;color:#66766b;font-size:12px;">${escapeHtml(label)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e4ebe5;color:#183e2b;font-size:13px;font-weight:800;text-align:right;overflow-wrap:anywhere;">${escapeHtml(value || "—")}</td>
    </tr>
  `).join("");
  const description = String(data.projectDescription || "").trim();
  const policyLinks = [
    ["Terms & Conditions", data.termsPolicyUrl || "https://www.veloopconsultancy.com/policies#terms"],
    ["Privacy Policy", data.privacyPolicyUrl || "https://www.veloopconsultancy.com/policies#privacy"],
    ["Certification Policy", data.certificationPolicyUrl || "https://www.veloopconsultancy.com/policies#certification"],
    ["Stipend Policy", data.stipendPolicyUrl || "https://www.veloopconsultancy.com/policies#stipend"],
  ].map(([label, url]) => {
    const safe = safeHttpUrl(url, {});
    return safe ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 5px 4px 0;padding:8px 10px;border:1px solid #dce8df;border-radius:7px;background:#f6faf7;color:#176847;font-size:11px;font-weight:700;text-decoration:none;">${escapeHtml(label)} ↗</a>` : "";
  }).join("");
  return `
    <div style="margin:22px 0;padding:18px;border:1px solid #dce8df;border-radius:12px;background:#f7faf7;">
      <h2 style="margin:0 0 12px;color:#1c4a32;font-family:Poppins,Arial,sans-serif;font-size:18px;">Your Project Assignment</h2>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e4ebe5;">
        ${tableRows}
      </table>
      ${description ? `<div style="margin-top:14px;padding-top:13px;border-top:1px solid #e4ebe5;"><strong style="display:block;margin-bottom:6px;color:#234b35;font-size:12px;">Project Brief</strong><div style="color:#58675d;font-size:12px;line-height:1.75;">${escapeHtml(description).replace(/\r?\n/g,"<br />")}</div></div>` : ""}
      <div style="margin-top:16px;padding-top:13px;border-top:1px solid #e3ebe4;">
        <strong style="display:block;margin-bottom:8px;color:#294c37;font-size:12px;">Important Programme Policies</strong>
        ${policyLinks}
      </div>
    </div>
  `;
}

function renderCustomOfferDetails(templateData = {}) {
  if (templateData.recipientMatchedOffer !== true) return "";

  const details = [
    ["Name", templateData.internName],
    ["Intern ID", templateData.internId],
    ["Mode", templateData.mode],
    ["Duration", templateData.duration],
  ].filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "");

  if (!details.length) return "";

  const rows = details.map(([label, value]) => `
    <tr>
      <td style="padding:9px 12px;border-bottom:1px solid #e8eee9;color:#748176;font-size:12px;width:38%;">${escapeHtml(label)}</td>
      <td style="padding:9px 12px;border-bottom:1px solid #e8eee9;color:#263c2e;font-size:13px;font-weight:700;">${escapeHtml(value)}</td>
    </tr>
  `).join("");

  return `
    <div style="margin:20px 0;padding:16px 17px;border:1px solid #dfe9e1;border-radius:11px;background:#f8fbf8;font-family:Nunito,Arial,Helvetica,sans-serif;">
      <h3 style="margin:0 0 10px;color:#244b35;font-family:Poppins,Arial,sans-serif;font-size:15px;line-height:1.4;">Your internship details</h3>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
        ${rows}
      </table>
    </div>
  `;
}

export function renderSessionMail(template, templateData = {}) {
  if (!template || !template.isActive) {
    throw new Error("The selected email template is missing or inactive.");
  }

  const queuedTemplateKey = String(template.templateKey || "").trim();
  const isCompletionEmail = queuedTemplateKey === "internship_completed";
  const isRegistrationEmail =
    queuedTemplateKey === "internship_registration_completed";
  const isOfferOnboardingEmail =
    template.category === "onboarding" ||
    queuedTemplateKey.startsWith("offer_whatsapp_");
  const isProjectEmail =
    ["project_assignment", "project_resend", "project_reminder"].includes(template.category) ||
    queuedTemplateKey.startsWith("project_assignment_") ||
    queuedTemplateKey.startsWith("project_resend_") ||
    queuedTemplateKey.startsWith("project_reminder_");
  // Custom-mail queue items are authoritative. Some existing EmailTemplate
  // documents may have been loaded with a legacy/non-custom category, but a
  // custom_mail/custom_mail_test/custom_mail_reminder queue event must always
  // use the custom composer renderer and must never receive session progress.
  const isCustomEmail =
    ["custom", "custom_resend"].includes(template.category) ||
    templateData.isCustomMailMessage === true ||
    templateData.isCustomMailReminder === true;

  const completionDetailsHtml = isCompletionEmail
    ? renderInternshipCompletionDetails(templateData)
    : "";

  const registrationDetailsHtml = isRegistrationEmail
    ? renderInternshipRegistrationDetails(templateData)
    : "";

  // Registration confirmation has its own programme/profile card layout.
  // All other non-completion session mails receive the shared progress block.
  // const progressDetailsHtml =
  //   isCompletionEmail || isRegistrationEmail
  //     ? ""
  //     : renderInternshipProgressDetails(templateData);
  const progressDetailsHtml =
    isCompletionEmail || isRegistrationEmail || isOfferOnboardingEmail || isProjectEmail || isCustomEmail
      ? ""
      : renderInternshipProgressDetails(templateData);

  const projectDetailsHtml = isProjectEmail
    ? renderProjectAssignmentDetails(templateData)
    : "";
  const customOfferDetailsHtml = isCustomEmail
    ? renderCustomOfferDetails(templateData)
    : "";

  // Completion has its own assistance CTA; all other templates share this one.
  const needAssistanceHtml = isCompletionEmail
    ? ""
    : renderNeedAssistanceBlock(template.templateKey, templateData, isCustomEmail);

  const fields = isCustomEmail
    ? { ...(template.fields || {}), ...(templateData.customEmailFields || {}) }
    : (template.fields || {});
  const design = template.design || {};

  // const subject = interpolate(template.subject, templateData).trim();
  const isTestMessage = templateData?.testMode === true;

  const originalSubject = interpolate(
    isCustomEmail && templateData.customEmailSubject
      ? templateData.customEmailSubject
      : template.subject,
    templateData,
  ).trim();

  const subject = isTestMessage ? `[TEST] ${originalSubject}` : originalSubject;

  if (!subject) {
    throw new Error(
      `The subject is empty for template "${template.templateKey}".`,
    );
  }

  const backgroundColor = safeColor(
    design.backgroundColor || design.surfaceColor,
    "#f4f6fb",
  );
  const surfaceColor = safeColor(design.surfaceColor, "#ffffff");

  const accentColor = safeColor(design.accentColor, "#2563eb");

  const buttonColor = safeColor(
    design.buttonColor || design.accentColor,
    accentColor,
  );

  const buttonTextColor = safeColor(design.buttonTextColor, "#ffffff");

  const fontFamily = safeFontFamily(design.fontFamily);

  const eyebrow = renderText(fields.eyebrow, templateData);
  const heading = renderText(fields.heading, templateData);
  const subheading = renderText(fields.subheading, templateData);
  const paragraph = renderText(fields.paragraph, templateData);
  const secondaryParagraph = renderText(
    fields.secondaryParagraph,
    templateData,
  );
  const customParagraphsHtml = isCustomEmail
    ? (Array.isArray(fields.paragraphs) ? fields.paragraphs : [])
        .map((item) => String(item || "").trim())
        .filter(Boolean)
        .map((item) => `<div style="margin:0 0 17px;color:#344054;font-size:15px;line-height:1.8;">${renderText(item, templateData)}</div>`)
        .join("")
    : "";
  const footer = renderText(fields.footer, templateData);

  // const ctaLabel = interpolate(fields.ctaLabel, templateData).trim();
  // const ctaUrl = safeHttpUrl(fields.ctaUrl, templateData);
  const ctaLabel = isRegistrationEmail
    ? "Download Your Schedule"
    : interpolate(fields.ctaLabel, templateData).trim();

  const configuredCtaUrl = safeHttpUrl(fields.ctaUrl, templateData);

  const ctaUrl =
    configuredCtaUrl ||
    (template.templateKey === "internship_completed"
      ? safeHttpUrl(
          templateData.progressUrl || templateData.progressDashboardUrl,
          templateData,
        )
      : "");

  const ctaHtml =
    ctaLabel && ctaUrl
      ? `
        <div style="margin:28px 0 12px;">
          <a
            href="${escapeHtml(ctaUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            style="
              display:inline-block;
              padding:14px 24px;
              border-radius:8px;
              background:${buttonColor};
              color:${buttonTextColor};
              margin-bottom:17px;
              font-size:15px;
              font-weight:700;
              text-decoration:none;
            "
          >
            ${escapeHtml(ctaLabel)}
          </a>
        </div>
      `
      : "";

  // const completionDetailsHtml =
  //   template.templateKey === "internship_completed"
  //     ? renderInternshipCompletionDetails(templateData)
  //     : "";

  const preheader = templateData.preheader
    ? `
      <div style="
        display:none;
        max-height:0;
        overflow:hidden;
        opacity:0;
        color:transparent;
      ">
        ${escapeHtml(templateData.preheader)}
      </div>
    `
    : "";

  const testBannerHtml = isTestMessage
    ? `
    <div style="
      margin:0 auto 18px;
      max-width:640px;
      padding:12px 16px;
      box-sizing:border-box;
      border:1px solid #e7b64c;
      border-radius:8px;
      background:#fff8e7;
      color:#805b15;
      font-size:12px;
      font-weight:800;
      letter-spacing:.4px;
      text-align:center;
    ">
      ${isCustomEmail ? "TEST EMAIL — CUSTOM MAIL PREVIEW" : "TEST EMAIL — NOT AN OFFICIAL ATTENDANCE NOTICE"}
    </div>
  `
    : "";

  const htmlContent = `
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <title>${escapeHtml(subject)}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&family=Poppins:wght@500;600;700;800&display=swap');
          :root { color-scheme:light dark; supported-color-schemes:light dark; }
          .email-shell { width:100% !important; max-width:640px !important; }

          /* Preserve the existing system light/dark appearance. Only the two
             requested text targets change to white in dark mode. */
          @media (prefers-color-scheme: dark) {
            .email-main {
              background-color: #151c18 !important;
            }
            [data-ogsb] .email-main {
              background-color: #151c18 !important;
            }
            .registration-heading {
              color:#FFFFFF !important;
              -webkit-text-fill-color:#FFFFFF !important;
            }
            .registration-participation-copy {
              color:#FFFFFF !important;
              -webkit-text-fill-color:#FFFFFF !important;
            }
          }
          [data-ogsc] .registration-heading {
            color:#FFFFFF !important;
            -webkit-text-fill-color:#FFFFFF !important;
          }
          [data-ogsc] .registration-participation-copy {
            color:#FFFFFF !important;
            -webkit-text-fill-color:#FFFFFF !important;
          }

          @media only screen and (max-width:640px) {
            .email-shell { width:100% !important; max-width:100% !important; }
            .email-main { padding:22px 16px !important; }
            .registration-heading { font-size:20.5px !important; }
            .registration-copy { font-size:13.5px !important; }
            .registration-participation-heading { font-size:15.5px !important; }
            .registration-participation-copy { font-size:13.5px !important; }
          }

          /* One card per row on phones; retain the two-column desktop grid. */
          @media only screen and (max-width:520px) {
            .registration-card-grid { width:100% !important; table-layout:auto !important; }
            .registration-card-grid tr { display:block !important; width:100% !important; }
            .registration-card-cell {
              display:block !important;
              width:100% !important;
              box-sizing:border-box !important;
              padding:4px 0 !important;
            }
            .registration-card-spacer { display:none !important; }
          }
        </style>
      </head>

      <body style="margin:0;padding:0;background:${backgroundColor};font-family:${fontFamily};color:#182230;">
        ${preheader}
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${backgroundColor}" style="width:100%;background:${backgroundColor};border-collapse:collapse;">
          <tr>
            <td align="center" valign="top" style="padding:24px 10px;">
              <table role="presentation" class="email-shell" width="640" align="center" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:640px;margin:0 auto;border-collapse:separate;">
                ${
                  testBannerHtml
                    ? `
                  <tr>
                    <td style="padding:0 0 16px;">
                      ${testBannerHtml}
                    </td>
                  </tr>
                `
                    : ""
                }
                <tr>
                  <td class="email-main" style="padding:32px 30px;background:${surfaceColor};border-radius:14px;border-top:5px solid ${accentColor};">
                    ${
                      eyebrow
                        ? `<div style="margin-bottom:14px;color:${accentColor};font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;">${eyebrow}</div>`
                        : ""
                    }
                    ${
                      heading
                        ? `<h1 style="margin:0 0 12px;font-family:Poppins,Arial,sans-serif;font-size:27px;line-height:1.3;color:#172033;">${heading}</h1>`
                        : ""
                    }
                    ${
                      subheading
                        ? `<div style="margin:0 0 20px;color:#536174;font-size:16px;line-height:1.6;">${subheading}</div>`
                        : ""
                    }
                    ${isCustomEmail ? customParagraphsHtml : `${
                      paragraph
                        ? `<div style="margin:0 0 17px;color:#344054;font-size:15px;line-height:1.8;">${paragraph}</div>`
                        : ""
                    }${
                      secondaryParagraph
                        ? `<div style="margin:0 0 17px;color:#536174;font-size:14px;line-height:1.8;">${secondaryParagraph}</div>`
                        : ""
                    }`}
                    ${customOfferDetailsHtml}
                    ${ctaHtml}
                    ${progressDetailsHtml}
                    ${projectDetailsHtml}
                    ${completionDetailsHtml}
                    ${registrationDetailsHtml}
                    ${needAssistanceHtml}
                    ${
                      footer
                        ? `<div style="margin-top:28px;padding-top:18px;border-top:1px solid #e8edf3;color:#788496;font-size:12px;line-height:1.7;">${footer}</div>`
                        : ""
                    }
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 10px 0;color:#8993a2;font-size:11px;text-align:center;line-height:1.6;">
                    VELoop Rewards · Official Internship Communication
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  return {
    subject,
    htmlContent,
  };
}

/**
 * Older queue items may have been created before the progress snapshot was
 * added to templateData. Enrich only those legacy items at send time; new
 * queue items keep the point-in-time snapshot captured by the event service.
 */
async function ensureProgressTemplateData(queueItem, templateData) {
  const requiredKeys = [
    "totalSessionsConducted",
    "totalAttendedSessions",
    "totalMissedSessions",
    "totalPendingSessions",
    "overallAttendancePercentage",
    "sessionsRemaining",
    "internshipDurationLabel",
    "internshipDaysRemaining",
  ];

  const alreadyHasSnapshot = requiredKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(templateData, key),
  );

  if (alreadyHasSnapshot || !queueItem?.internId) return templateData;

  const user = await User.findById(queueItem.internId)
    .select(
      "_id name email internId domain group internshipStartDate offerDuration",
    )
    .populate(
      "group",
      "name durationDays actualStartDate plannedStartDate actualEndDate",
    )
    .lean();

  if (!user) return templateData;

  const todayKey = normalizeDateKey(new Date());
  const records = await Attendance.find({
    intern: user._id,
    dateKey: { $lte: todayKey },
  })
    .select("dateKey sessionNumber status autoGenerated")
    .sort({ dateKey: 1, sessionNumber: 1 })
    .lean();

  const sessionDate = normalizeDateKey(templateData.sessionDate);
  const sessionNumber = Number(templateData.sessionNumber);
  const throughAttendance =
    sessionDate && [1, 2].includes(sessionNumber)
      ? { dateKey: sessionDate, sessionNumber }
      : null;

  const progress = buildInternshipProgressSnapshot({
    user,
    group: user.group,
    records,
    throughAttendance,
    now: new Date(),
  });

  return {
    ...templateData,
    internName: templateData.internName || user.name || "Intern",
    internId: templateData.internId || user.internId || "",
    domain: templateData.domain || user.domain || "General",
    groupName: templateData.groupName || user.group?.name || "",
    ...progress,
  };
}

/**
 * Sends one queued message using the already-reserved API record.
 * The API key is decrypted only for the outgoing provider request.
 */

export async function sendBrevoEmail({ api, queueItem, template }) {
  if (!api?.encryptedApiKey) {
    throw new Error(
      `Encrypted credentials are unavailable for API ${api?.apiNumber || "unknown"}.`,
    );
  }

  const apiKey = decryptSecret(api.encryptedApiKey);

  if (!apiKey || typeof apiKey !== "string") {
    throw new Error(`Could not decrypt credentials for API ${api.apiNumber}.`);
  }

  // The queued template key determines which email layout is rendered.
  const queuedTemplateKey = String(
    queueItem?.templateKey || template?.templateKey || "",
  ).trim();

  let templateData =
    queueItem?.templateData && typeof queueItem.templateData === "object"
      ? queueItem.templateData
      : {};

  const isCustomMailPrimary = ["custom_mail", "custom_mail_test"].includes(
    String(queueItem?.eventType || ""),
  );
  const isCustomMailReminder =
    String(queueItem?.eventType || "") === "custom_mail_reminder";
  const isCustomMailQueueItem = isCustomMailPrimary || isCustomMailReminder;
  const queuedCustomSnapshot = isCustomMailQueueItem
    ? templateData.customTemplateSnapshot
    : null;

  // The queue item's event type and saved content snapshot are authoritative.
  // Do not let a legacy/mis-categorised EmailTemplate document route a custom
  // email through the attendance/session renderer. This was the cause of
  // custom emails showing the old "Attendance & Internship Progress" card
  // instead of the body paragraphs written in the composer.
  const templateForRender = {
    ...template,
    templateKey: queuedTemplateKey || template?.templateKey,
    ...(isCustomMailPrimary
      ? {
          category: "custom",
          subject:
            templateData.customEmailSubject ||
            queuedCustomSnapshot?.subject ||
            template?.subject,
          fields: {
            ...(template?.fields || {}),
            ...(queuedCustomSnapshot?.fields || {}),
            ...(templateData.customEmailFields || {}),
          },
        }
      : isCustomMailReminder
        ? {
            category: "custom_resend",
            subject: queuedCustomSnapshot?.subject || template?.subject,
            fields: {
              ...(template?.fields || {}),
              ...(queuedCustomSnapshot?.fields || {}),
            },
          }
        : {}),
  };

  if (isCustomMailQueueItem) {
    templateData = {
      ...templateData,
      isCustomMailMessage: true,
      isCustomMailReminder,
    };
  }

  const isRegistrationEmail =
    queuedTemplateKey === "internship_registration_completed";

  const isOfferOnboardingEmail =
    template?.category === "onboarding" ||
    queuedTemplateKey.startsWith("offer_whatsapp_");
  const isProjectEmail =
    ["project_assignment", "project_resend", "project_reminder"].includes(template?.category) ||
    queuedTemplateKey.startsWith("project_assignment_") ||
    queuedTemplateKey.startsWith("project_resend_") ||
    queuedTemplateKey.startsWith("project_reminder_");
  const isCustomEmail =
    isCustomMailQueueItem ||
    ["custom", "custom_resend"].includes(templateForRender?.category);

  // const isOfferOnboardingEmail = template.category === "onboarding";

  if (
    queuedTemplateKey &&
    queuedTemplateKey !== "internship_completed" &&
    !isRegistrationEmail &&
    !isOfferOnboardingEmail &&
    !isProjectEmail &&
    !isCustomEmail
  ) {
    templateData = await ensureProgressTemplateData(queueItem, templateData);
  }

  const rendered = renderSessionMail(templateForRender, templateData);

  // Fail closed if a custom email ever picks up the session attendance card
  // or if any copy entered in the composer is absent from the final HTML.
  if (isCustomMailQueueItem) {
    const forbiddenSessionSections = [
      "Your Attendance &amp; Internship Progress",
      "Total Sessions Conducted",
      "Total Planned Sessions",
      "Sessions Attended",
      "Sessions Missed",
      "Sessions Pending Approval",
      "Overall Attendance",
      "Sessions Remaining",
    ];
    const injectedSessionSections = forbiddenSessionSections.filter((section) =>
      rendered.htmlContent.includes(section),
    );
    if (injectedSessionSections.length) {
      throw new Error(
        `Custom mail rendering included session-only content (${injectedSessionSections.join(", ")}). No email was sent.`,
      );
    }

    const customFieldsForValidation = templateForRender.fields || {};
    const expectedCustomCopy = [
      customFieldsForValidation.eyebrow,
      customFieldsForValidation.heading,
      customFieldsForValidation.subheading,
      ...(Array.isArray(customFieldsForValidation.paragraphs)
        ? customFieldsForValidation.paragraphs
        : []),
      customFieldsForValidation.footer,
    ]
      .filter((value) => String(value || "").trim())
      .map((value) => renderText(value, templateData));
    const missingCustomCopy = expectedCustomCopy.filter(
      (content) => !rendered.htmlContent.includes(content),
    );
    if (missingCustomCopy.length) {
      throw new Error(
        "Custom mail rendering failed to include all saved composer text. No email was sent.",
      );
    }
  }

  if (
    queuedTemplateKey &&
    queuedTemplateKey !== "internship_completed" &&
    !isRegistrationEmail &&
    !isOfferOnboardingEmail &&
    !isProjectEmail &&
    !isCustomEmail
  ) {
    const requiredProgressSections = [
      "Your Attendance &amp; Internship Progress",
      "Total Sessions Conducted",
      "Total Planned Sessions",
      "Sessions Attended",
      "Sessions Missed",
      "Sessions Pending Approval",
      "Overall Attendance",
      "Sessions Remaining",
      "Internship Duration",
      "Internship Days Remaining",
    ];

    const missingProgressSections = requiredProgressSections.filter(
      (section) => !rendered.htmlContent.includes(section),
    );

    if (missingProgressSections.length) {
      throw new Error(
        `Session progress rendering failed; missing required sections: ${missingProgressSections.join(", ")}. No email was sent.`,
      );
    }
  }

  const assistanceRequiredSections = [
    "Need Assistance",
    getSessionMailSupportEmail(),
  ];
  const missingAssistanceSections = assistanceRequiredSections.filter(
    (section) => !rendered.htmlContent.includes(section),
  );

  if (missingAssistanceSections.length) {
    throw new Error(
      `Session email assistance rendering failed; missing: ${missingAssistanceSections.join(", ")}. No email was sent.`,
    );
  }

  if (queuedTemplateKey === "internship_completed") {
    const requiredSections = [
      "Your Internship Summary",
      "Intern ID",
      "Internship Domain",
      "Internship Group",
      "WhatsApp Group Code",
      "Internship Start Date",
      "Internship Completion Date",
      "Internship Duration",
      "Total Attended Sessions",
      "Total Missed Sessions",
      "Pending Approval Sessions",
      "Total Sessions Conducted",
      "Overall Attendance",
      "Track My Overall Progress",
      "Important Internship Policies",
      "Need Assistance",
    ];

    const missingSections = requiredSections.filter(
      (section) => !rendered.htmlContent.includes(section),
    );

    if (missingSections.length) {
      throw new Error(
        `Completion email rendering failed; missing required sections: ${missingSections.join(", ")}. No email was sent.`,
      );
    }
  }

  if (queuedTemplateKey === "internship_registration_completed") {
    const requiredRegistrationSections = [
      "Internship Details &amp; Attendance Requirements",
      "Full Name",
      "Intern ID",
      "Internship Domain",
      "Group Name",
      "Group Code",
      "Internship Start Date",
      "Internship Duration",
      "Group Status",
      "Sessions Per Day",
      "Total Planned Sessions",
      "Minimum Attendance Required",
      "Minimum Sessions You Must Attend",
      "75%",
      "download the schedule",
      "WhatsApp group",
      "stipend evaluation",
      "Refund Policy",
      "Privacy Policy",
      "Terms &amp; Conditions",
      "Certificate Processing Policy",
      "Stipend Policy",
      "Program Overview",
      "Need Assistance",
      getSessionMailSupportEmail(),
    ];

    const missingRegistrationSections = requiredRegistrationSections.filter(
      (section) =>
        !rendered.htmlContent.toLowerCase().includes(section.toLowerCase()),
    );

    if (missingRegistrationSections.length) {
      throw new Error(
        `Registration email rendering failed; missing required sections: ${missingRegistrationSections.join(", ")}. No email was sent.`,
      );
    }
  }

  const senderName = String(
    templateData.senderName || process.env.SESSION_MAIL_SENDER_NAME || "VELoop CO.",
  ).trim().slice(0, 80);

  const payload = {
    sender: {
      name: senderName,
      email: api.senderEmail,
    },

    to: [
      {
        email: queueItem.recipientEmail,
        ...(queueItem.recipientName ? { name: queueItem.recipientName } : {}),
      },
    ],

    replyTo: {
      email: api.replyTo,
      name: senderName,
    },

    subject: rendered.subject,
    htmlContent: rendered.htmlContent,
  };

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 18000);

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",

      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey,
      },

      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const responseText = await response.text();

    let responseData = {};

    try {
      responseData = responseText ? JSON.parse(responseText) : {};
    } catch {
      responseData = {
        message: responseText.slice(0, 1000),
      };
    }

    if (!response.ok) {
      const error = new Error(
        responseData?.message ||
          responseData?.code ||
          `Brevo returned HTTP ${response.status}.`,
      );

      error.statusCode = response.status;
      error.providerCode = String(responseData?.code || "");

      throw error;
    }

    return {
      messageId: String(responseData?.messageId || ""),
      response: responseData,
    };
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error(
        "Brevo request timed out. Delivery may need manual verification.",
      );

      timeoutError.code = "BREVO_TIMEOUT";
      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
