import { Router } from "express";
import rateLimit from "express-rate-limit";

import { getAssessmentDomains } from "../config/assessmentDomains.js";
import { sendAssessmentEmail } from "../services/assessmentEmail.service.js";

const router = Router();

const assessmentRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  // Shared campus/office networks may have many interns requesting together.
  // The Mongo-backed 596-message daily cap is the stricter overall boundary.
  limit: 600,

  standardHeaders: true,
  legacyHeaders: false,

  message: {
    message: "Too many assessment email requests. Please try again later.",
    code: "ASSESSMENT_REQUEST_RATE_LIMITED",
  },
});

// Public API: return all configured assessment domains.
router.get("/domains", (req, res, next) => {
  try {
    const domains = getAssessmentDomains();

    res.json({
      domains: Object.values(domains).map(({ key, label }) => ({ key, label })),
    });
  } catch (error) {
    next(error);
  }
});

/*
|--------------------------------------------------------------------------
| PUBLIC ASSESSMENT REQUEST
|--------------------------------------------------------------------------
|
| No login required.
| No registration required.
| No User model lookup.
| No Intern ID verification.
| No full-name verification.
| No registered-email retrieval.
|
| The email entered in the public form is the recipient.
|
*/

router.post("/request", assessmentRequestLimiter, async (req, res, next) => {
  try {
    const internId = String(req.body?.internId || "")
      .trim()
      .toUpperCase();

    const fullName = String(req.body?.fullName || "")
      .trim()
      .replace(/\s+/g, " ");

    // Accept recipientEmail from the updated frontend.
    // Also accept "email" for compatibility with other callers.
    const recipientEmail = String(
      req.body?.recipientEmail || req.body?.email || "",
    ).trim();

    const domainKey = String(req.body?.domainKey || "").trim();

    // Validate Intern ID format only.
    // Do not check whether it exists in MongoDB.
    if (!/^[A-Z0-9_-]{3,30}$/.test(internId)) {
      return res.status(400).json({
        message: "Enter a valid Intern ID (3–30 letters or numbers).",
      });
    }

    // Validate the submitted name only.
    // Do not compare it with a registered intern profile.
    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({
        message: "Enter your full name (2–100 characters).",
      });
    }

    // Validate the email's format only.
    // No registration lookup or email verification is performed.
    if (
      recipientEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipientEmail)
    ) {
      return res.status(400).json({
        message: "Enter a valid recipient email address.",
      });
    }

    // Find the selected domain in the server-side configuration.
    const domains = getAssessmentDomains();
    const domain = domains[domainKey];

    if (!domain) {
      return res.status(400).json({
        message: "Please select a valid assessment domain.",
      });
    }

    // Send directly to the email entered by the visitor.
    // No User.findOne(), User.findById(), or registration check.
    await sendAssessmentEmail({
      internName: fullName,
      internId,
      recipientEmail,
      domainLabel: domain.label,
      downloadUrl: domain.url,
    });

    return res.json({
      success: true,
      message: `Your assessment email has been accepted for delivery to ${recipientEmail}.`,
      recipientEmail,
    });
  } catch (error) {
    // Both Brevo accounts have reached their daily limits.
    if (error.code === "ASSESSMENT_EMAIL_COOLDOWN") {
      return res.status(429).json({
        message:
          "Both assessment email accounts have reached today's sending limit. Email delivery is paused through 5:30 AM IST and resumes at 5:31 AM IST.",

        code: error.code,
        retryAt: error.retryAt,
        cooldown: error.cooldown,
      });
    }

    // Brevo rejected the email request.
    if (error.code === "ASSESSMENT_EMAIL_PROVIDER_ERROR") {
      return res.status(502).json({
        message:
          "The email provider could not accept your assessment email. Please try again later.",
      });
    }

    // Missing environment configuration.
    if (
      String(error.message || "").startsWith(
        "Missing required environment variable:",
      ) ||
      String(error.message || "").startsWith("ASSESSMENT_DOMAINS_JSON")
    ) {
      return res.status(503).json({
        message:
          "The assessment email service is not fully configured. Please contact the admin.",
      });
    }

    return next(error);
  }
});

export default router;
