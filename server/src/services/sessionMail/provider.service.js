import { decryptSecret } from "./crypto.service.js";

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

export function renderSessionMail(template, templateData = {}) {
  if (!template || !template.isActive) {
    throw new Error("The selected email template is missing or inactive.");
  }

  const fields = template.fields || {};
  const design = template.design || {};

  const subject = interpolate(template.subject, templateData).trim();

  if (!subject) {
    throw new Error(
      `The subject is empty for template "${template.templateKey}".`,
    );
  }

  const backgroundColor = safeColor(
    design.backgroundColor || design.surfaceColor,
    "#f4f6fb",
  );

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
  const footer = renderText(fields.footer, templateData);

  const ctaLabel = interpolate(fields.ctaLabel, templateData).trim();
  const ctaUrl = safeHttpUrl(fields.ctaUrl, templateData);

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
              padding:13px 22px;
              border-radius:8px;
              background:${buttonColor};
              color:${buttonTextColor};
              font-size:14px;
              font-weight:700;
              text-decoration:none;
            "
          >
            ${escapeHtml(ctaLabel)}
          </a>
        </div>
      `
      : "";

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

  const htmlContent = `
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${escapeHtml(subject)}</title>
      </head>

      <body style="
        margin:0;
        padding:24px 10px;
        background:${backgroundColor};
        font-family:${fontFamily};
        color:#182230;
      ">
        ${preheader}

        <table
          role="presentation"
          width="100%"
          cellspacing="0"
          cellpadding="0"
          style="max-width:640px;margin:0 auto;"
        >
          <tr>
            <td style="
              padding:32px 30px;
              background:#ffffff;
              border-radius:14px;
              border-top:5px solid ${accentColor};
            ">
              ${
                eyebrow
                  ? `<div style="
                      margin-bottom:14px;
                      color:${accentColor};
                      font-size:11px;
                      font-weight:800;
                      letter-spacing:1.5px;
                      text-transform:uppercase;
                    ">${eyebrow}</div>`
                  : ""
              }

              ${
                heading
                  ? `<h1 style="
                      margin:0 0 12px;
                      font-size:27px;
                      line-height:1.3;
                      color:#172033;
                    ">${heading}</h1>`
                  : ""
              }

              ${
                subheading
                  ? `<div style="
                      margin:0 0 20px;
                      color:#536174;
                      font-size:16px;
                      line-height:1.6;
                    ">${subheading}</div>`
                  : ""
              }

              ${
                paragraph
                  ? `<div style="
                      margin:0 0 17px;
                      color:#344054;
                      font-size:15px;
                      line-height:1.8;
                    ">${paragraph}</div>`
                  : ""
              }

              ${
                secondaryParagraph
                  ? `<div style="
                      margin:0 0 17px;
                      color:#536174;
                      font-size:14px;
                      line-height:1.8;
                    ">${secondaryParagraph}</div>`
                  : ""
              }

              ${ctaHtml}

              ${
                footer
                  ? `<div style="
                      margin-top:28px;
                      padding-top:18px;
                      border-top:1px solid #e8edf3;
                      color:#788496;
                      font-size:12px;
                      line-height:1.7;
                    ">${footer}</div>`
                  : ""
              }
            </td>
          </tr>

          <tr>
            <td style="
              padding:18px 10px 0;
              color:#8993a2;
              font-size:11px;
              text-align:center;
              line-height:1.6;
            ">
              VELoop Rewards · Official Internship Communication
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

  const rendered = renderSessionMail(template, queueItem.templateData || {});

  const senderName = String(
    process.env.SESSION_MAIL_SENDER_NAME || "VELoop CO.",
  ).trim();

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
