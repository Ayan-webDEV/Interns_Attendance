const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

const escapeHtml = (value = "") =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });

const buildEmailHtml = ({
  internName,
  referenceNumber,
  downloadUrl,
}) => {
  const safeName = escapeHtml(internName);
  const safeReference = escapeHtml(referenceNumber);
  const safeUrl = escapeHtml(downloadUrl);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your Letter of Recommendation is Ready</title>
</head>
<body style="margin:0;padding:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#182033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
    style="background:#f3f5f9;padding:36px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
          style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:32px 36px;background:#171b2d;color:#ffffff;">
              <div style="font-size:13px;letter-spacing:2px;font-weight:bold;color:#bfc8e8;">
                VELOOP
              </div>
              <h1 style="margin:18px 0 8px;font-size:25px;line-height:1.3;">
                Your Letter of Recommendation is Ready
              </h1>
              <p style="margin:0;color:#d8def0;font-size:14px;line-height:1.6;">
                Your individual LOR has been prepared by the VELOOP team.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:34px 36px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">
                Hello <strong>${safeName}</strong>,
              </p>

              <p style="margin:0 0 22px;font-size:14px;line-height:1.8;color:#4b5568;">
                Your Letter of Recommendation is ready. Use the secure link below
                to access the download page. You will need your reference number
                to generate and download your PDF.
              </p>

              <div style="padding:18px 20px;background:#f4f6fb;border:1px solid #e3e8f2;border-radius:12px;margin-bottom:24px;">
                <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#68738a;">
                  Your LOR reference number
                </div>
                <div style="margin-top:9px;font-size:21px;font-weight:bold;letter-spacing:1px;color:#18213a;">
                  ${safeReference}
                </div>
              </div>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px;">
                <tr>
                  <td align="center" bgcolor="#273a75" style="border-radius:9px;">
                    <a href="${safeUrl}"
                      style="display:inline-block;padding:15px 28px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;">
                      Open Secure LOR Download
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 14px;font-size:12px;line-height:1.7;color:#68738a;">
                If the button does not work, copy and paste this link into your browser:
              </p>

              <p style="margin:0 0 24px;word-break:break-all;font-size:12px;line-height:1.7;">
                <a href="${safeUrl}" style="color:#273a75;">${safeUrl}</a>
              </p>

              <div style="padding:16px;border-left:3px solid #d5a64a;background:#fffaf0;">
                <p style="margin:0;font-size:12px;line-height:1.7;color:#6b5a37;">
                  <strong>Security notice:</strong> This is a private download link.
                  Please do not share it with anyone. The link expires automatically.
                  Your reference number is also required to generate the PDF.
                </p>
              </div>

              <p style="margin:26px 0 0;font-size:14px;line-height:1.7;color:#4b5568;">
                Congratulations on completing your internship journey with VELOOP.
              </p>

              <p style="margin:18px 0 0;font-size:14px;line-height:1.7;color:#182033;">
                Regards,<br />
                <strong>VELOOP Team</strong>
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 30px;background:#f7f8fb;text-align:center;">
              <p style="margin:0;font-size:11px;line-height:1.7;color:#8a93a5;">
                This is an automated notification from VELOOP.<br />
                Please contact the official VELOOP team if you need assistance.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Send an individual LOR notification using Brevo.
 *
 * The PDF is intentionally NOT attached.
 * The intern receives a secure link and must enter their reference number.
 */
export const sendIndividualLorEmail = async ({
  internName,
  recipientEmail,
  referenceNumber,
  downloadUrl,
}) => {
  if (!internName || !recipientEmail || !referenceNumber || !downloadUrl) {
    throw new Error("Missing required individual LOR email details.");
  }

  const apiKey = getRequiredEnv("BREVO_API_KEY");
  const senderName = getRequiredEnv("BREVO_SENDER_NAME");
  const senderEmail = getRequiredEnv("BREVO_SENDER_EMAIL");

  let parsedUrl;

  try {
    parsedUrl = new URL(downloadUrl);
  } catch {
    throw new Error("The individual LOR download URL is invalid.");
  }

  if (parsedUrl.protocol !== "https:") {
    throw new Error("The individual LOR download URL must use HTTPS.");
  }

  const replyToEmail = process.env.BREVO_REPLY_TO?.trim();

  const payload = {
    sender: {
      name: senderName,
      email: senderEmail,
    },

    to: [
      {
        email: recipientEmail,
        name: internName,
      },
    ],

    subject: `Your VELOOP Letter of Recommendation is Ready | ${referenceNumber}`,

    htmlContent: buildEmailHtml({
      internName,
      referenceNumber,
      downloadUrl,
    }),

    textContent: [
      `Hello ${internName},`,
      "",
      "Your VELOOP Letter of Recommendation is ready.",
      "",
      `Reference Number: ${referenceNumber}`,
      "",
      `Secure Download Link: ${downloadUrl}`,
      "",
      "Open the secure link and enter your reference number to generate and download your PDF.",
      "The link expires automatically. Please do not share it.",
      "",
      "Regards,",
      "VELOOP Team",
    ].join("\n"),
  };

  if (replyToEmail) {
    payload.replyTo = {
      email: replyToEmail,
      name: senderName,
    };
  }

  const response = await fetch(BREVO_API_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });

  const responseText = await response.text();

  let responseData = {};

  try {
    responseData = responseText ? JSON.parse(responseText) : {};
  } catch {
    responseData = {
      message: responseText,
    };
  }

  if (!response.ok) {
    const message =
      responseData?.message ||
      responseData?.code ||
      `Brevo email request failed with status ${response.status}.`;

    throw new Error(String(message).slice(0, 1000));
  }

  return {
    success: true,
    messageId: responseData.messageId || null,
    recipientEmail,
    referenceNumber,
  };
};