export const DEFAULT_SESSION_MAIL_TEMPLATES = [
  {
    templateKey: "offer_whatsapp_join_now",
    category: "onboarding",
    displayName: "Offer Sent — Join WhatsApp Group",
    subject: "One quick next step: join your VELoop WhatsApp group",
    fields: {
      eyebrow: "WELCOME TO THE VELOOP COMMUNITY",
      heading: "Your next step is just one tap away.",
      subheading:
        "Join the official WhatsApp group assigned to your internship.",
      paragraph:
        "Hello {{internName}}, your internship offer has been sent successfully. Please join your assigned WhatsApp group so you can receive onboarding information, important announcements and team updates in one place.",
      secondaryParagraph:
        "Use the official invitation button below. Keep your offer letter for your records and check your intern dashboard for further instructions.",
      ctaLabel: "Join the official WhatsApp group",
      ctaUrl: "{{whatsappLink}}",
      footer: "VELoop Rewards · Official internship communication",
    },
    design: {
      layout: "onboarding",
      accentColor: "#286747",
      backgroundColor: "#f3f7f4",
      surfaceColor: "#ffffff",
      buttonColor: "#176847",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },
  {
    templateKey: "offer_whatsapp_last_call",
    category: "onboarding",
    displayName: "Offer Sent — Seven-hour WhatsApp Last Call",
    subject:
      "Last call: join the official VELoop WhatsApp communication channel",
    fields: {
      eyebrow: "ONBOARDING FOLLOW-UP",
      heading: "Please complete this final onboarding step.",
      subheading: "Your official internship communication channel is ready.",
      paragraph:
        "Hello {{internName}}, this is a final reminder to join the official WhatsApp communication channel assigned to your internship. The channel is where important onboarding instructions and team announcements are shared.",
      secondaryParagraph:
        "If you have already joined, no further action is needed. Otherwise, please use the button below to join now. If the invitation link has expired, contact the VELoop Rewards support team for assistance.",
      ctaLabel: "Join the official WhatsApp channel",
      ctaUrl: "{{whatsappLink}}",
      footer: "VELoop Rewards · Official internship communication",
    },
    design: {
      layout: "onboarding",
      accentColor: "#95652e",
      backgroundColor: "#fbf6ed",
      surfaceColor: "#ffffff",
      buttonColor: "#8a5b25",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },
  {
    templateKey: "missed_session_1",
    category: "missed",
    displayName: "First Missed Session",
    subject: "A quick reminder about your VELoop internship session",
    fields: {
      eyebrow: "ATTENDANCE REMINDER",
      heading: "We missed you at your first session.",
      subheading: "Your internship journey starts with showing up.",
      paragraph:
        "We noticed that your attendance was not marked for your first scheduled session. This is a friendly reminder to attend your upcoming sessions and stay connected with your assigned team.",
      secondaryParagraph:
        "Please check your internship dashboard for your session schedule and attendance details.",
      ctaLabel: "Open Intern Dashboard",
      ctaUrl: "{{dashboardUrl}}",
      footer: "Need help? Contact the VELoop Rewards administration team.",
    },
    design: {
      layout: "minimal",
      accentColor: "#3478a8",
      backgroundColor: "#f1f6fa",
      surfaceColor: "#ffffff",
      buttonColor: "#3478a8",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },
  {
    templateKey: "missed_session_2",
    category: "missed",
    displayName: "Second Missed Session",
    subject: "Important: Your second missed VELoop session",
    fields: {
      eyebrow: "ATTENDANCE ALERT",
      heading: "We have noticed another missed session.",
      subheading: "Please take your internship attendance seriously.",
      paragraph:
        "Our records indicate that your attendance was not marked for a second scheduled session. Repeated absence can affect your internship progress and performance evaluation.",
      secondaryParagraph:
        "Please attend your next scheduled session. If you are facing a genuine difficulty, contact the administration team and explain your situation.",
      ctaLabel: "Review My Attendance",
      ctaUrl: "{{dashboardUrl}}",
      footer: "VELoop Rewards · Internship Administration",
    },
    design: {
      layout: "warning",
      accentColor: "#c18435",
      backgroundColor: "#fff8ee",
      surfaceColor: "#ffffff",
      buttonColor: "#b9782d",
      buttonTextColor: "#ffffff",
      fontFamily: "Georgia",
    },
    isActive: true,
  },
  {
    templateKey: "missed_consecutive_4",
    category: "missed",
    displayName: "Four Consecutive Missed Sessions",
    subject: "Urgent: Your internship continuation is at risk",
    fields: {
      eyebrow: "URGENT ATTENDANCE NOTICE",
      heading: "Your repeated absence requires immediate attention.",
      subheading: "Four consecutive scheduled sessions have been missed.",
      paragraph:
        "Our attendance records indicate that you have missed four consecutive scheduled sessions. This is a serious concern because consistent participation is an important part of your internship.",
      secondaryParagraph:
        "Your continued absence may lead to the discontinuation or termination of your internship. Contact the VELoop Rewards administration team immediately and explain your situation. Do not ignore this notice.",
      ctaLabel: "Contact Administration",
      ctaUrl: "{{supportUrl}}",
      footer:
        "This is an important internship-status notice from VELoop Rewards.",
    },
    design: {
      layout: "urgent",
      accentColor: "#b63838",
      backgroundColor: "#fff1f0",
      surfaceColor: "#ffffff",
      buttonColor: "#a72e32",
      buttonTextColor: "#ffffff",
      fontFamily: "Verdana",
    },
    isActive: true,
  },
  {
    templateKey: "attendance_milestone_4",
    category: "positive",
    displayName: "Attendance Milestone 4",
    subject: "Your first attendance milestone at VELoop!",
    fields: {
      eyebrow: "FIRST MILESTONE UNLOCKED",
      heading: "Four sessions. A great start!",
      subheading: "Consistency begins with small steps.",
      paragraph:
        "Congratulations! You have marked attendance for four internship sessions. Your participation is a positive start, and we appreciate the effort you are putting into your internship.",
      secondaryParagraph:
        "Keep attending sessions, sharing progress and completing your assigned work. Every consistent step contributes to your learning journey.",
      ctaLabel: "Continue My Journey",
      ctaUrl: "{{dashboardUrl}}",
      footer: "Keep learning and growing with VELoop Rewards.",
    },
    design: {
      layout: "celebration",
      accentColor: "#34865c",
      backgroundColor: "#eef9f1",
      surfaceColor: "#ffffff",
      buttonColor: "#24734b",
      buttonTextColor: "#ffffff",
      fontFamily: "Trebuchet MS",
    },
    isActive: true,
  },
  {
    templateKey: "attendance_milestone_15",
    category: "positive",
    displayName: "Attendance Milestone 15",
    subject: "15 internship sessions completed — keep going!",
    fields: {
      eyebrow: "CONSISTENCY MILESTONE",
      heading: "Fifteen sessions. Your consistency is showing.",
      subheading: "You are building a stronger professional habit.",
      paragraph:
        "You have now marked attendance for fifteen internship sessions. This is an encouraging milestone and shows that you are making time for your learning and development.",
      secondaryParagraph:
        "Continue joining sessions, communicating with your mentor and sharing your progress. Stay focused on the goals you set for your internship.",
      ctaLabel: "View My Progress",
      ctaUrl: "{{dashboardUrl}}",
      footer: "Your effort matters. Keep moving forward with VELoop Rewards.",
    },
    design: {
      layout: "milestone",
      accentColor: "#4268b0",
      backgroundColor: "#f0f4ff",
      surfaceColor: "#ffffff",
      buttonColor: "#355ba2",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },
  {
    templateKey: "attendance_milestone_32",
    category: "positive",
    displayName: "Attendance Milestone 32",
    subject: "32 sessions marked — an impressive achievement!",
    fields: {
      eyebrow: "PROGRESS SPOTLIGHT",
      heading: "Thirty-two sessions. Look how far you have come!",
      subheading: "Your continued participation deserves recognition.",
      paragraph:
        "You have reached thirty-two marked internship sessions. Your continued participation is an important achievement, and we encourage you to maintain the same commitment.",
      secondaryParagraph:
        "Keep learning, contributing to your assigned tasks and documenting your progress. Your consistency helps you make the most of this opportunity.",
      ctaLabel: "Explore My Progress",
      ctaUrl: "{{dashboardUrl}}",
      footer: "Recognising your progress · VELoop Rewards",
    },
    design: {
      layout: "spotlight",
      accentColor: "#7653a6",
      backgroundColor: "#f6f1fc",
      surfaceColor: "#ffffff",
      buttonColor: "#674493",
      buttonTextColor: "#ffffff",
      fontFamily: "Georgia",
    },
    isActive: true,
  },
  {
    templateKey: "attendance_milestone_47",
    category: "positive",
    displayName: "Attendance Milestone 47",
    subject: "47 sessions marked — your commitment stands out!",
    fields: {
      eyebrow: "MAJOR ATTENDANCE MILESTONE",
      heading: "Forty-seven sessions. Outstanding commitment!",
      subheading: "Your dedication has brought you a long way.",
      paragraph:
        "Congratulations on marking attendance for forty-seven internship sessions. Reaching this milestone reflects sustained participation and commitment to your professional growth.",
      secondaryParagraph:
        "Continue making the most of your internship by participating actively, sharing completed work and staying connected with your team.",
      ctaLabel: "View Internship Dashboard",
      ctaUrl: "{{dashboardUrl}}",
      footer:
        "Thank you for being part of the VELoop Rewards internship programme.",
    },
    design: {
      layout: "achievement",
      accentColor: "#a77b28",
      backgroundColor: "#fff8e8",
      surfaceColor: "#ffffff",
      buttonColor: "#91681e",
      buttonTextColor: "#ffffff",
      fontFamily: "Trebuchet MS",
    },
    isActive: true,
  },
  {
    templateKey: "internship_halfway",
    category: "milestone",
    displayName: "Internship Halfway Check-in",
    subject: "You have reached the halfway point of your internship",
    fields: {
      eyebrow: "INTERNSHIP CHECK-IN",
      heading: "You are halfway through your internship.",
      subheading: "Take a moment to reflect on your progress.",
      paragraph:
        "You have reached the halfway point of your scheduled internship duration. This is a good opportunity to review what you have learned, the work you have completed and the goals you would like to achieve in the remaining period.",
      secondaryParagraph:
        "Stay engaged with your sessions, continue submitting your assignments and share your progress with your mentor or administration team. We look forward to seeing your continued development.",
      ctaLabel: "Review My Internship Progress",
      ctaUrl: "{{dashboardUrl}}",
      footer: "Wishing you continued learning and success · VELoop Rewards",
    },
    design: {
      layout: "reflection",
      accentColor: "#397c72",
      backgroundColor: "#eff8f6",
      surfaceColor: "#ffffff",
      buttonColor: "#2d7166",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },

  {
    templateKey: "internship_registration_completed",
    category: "positive",
    displayName: "Internship Registration Completed",
    subject:
      "Welcome to VELoop Rewards, {{internName}} — your registration is confirmed",
    fields: {
      eyebrow: "REGISTRATION CONFIRMED",
      heading: "Welcome to VELoop Rewards, {{internName}}!",
      subheading:
        "Your internship registration has been completed successfully.",
      paragraph:
        "Hello {{internName}}, your registration is complete. Please review the programme details below carefully. Your group status is currently {{groupStatus}}.",
      secondaryParagraph:
        "At VELoop Rewards, you are expected to regularly share your project progress and work updates. Your work schedule has been sent to the Notifications section of your intern dashboard. Open Notifications, download the schedule and follow it strictly. Your programme includes {{sessionsPerDay}} sessions per working day and requires at least {{minimumAttendancePercentage}}% attendance (a minimum of {{minimumSessionsRequired}} sessions out of {{totalPlannedSessions}} planned sessions).",
      ctaLabel: "Download Your Schedule",
      ctaUrl: "{{notificationUrl}}",
      footer:
        "Please do not miss scheduled sessions. Attendance and participation are considered during stipend and overall performance evaluations. VELoop Rewards · People & Programmes",
    },
    design: {
      layout: "onboarding",
      accentColor: "#176847",
      backgroundColor: "#f3f7f4",
      surfaceColor: "#ffffff",
      buttonColor: "#176847",
      buttonTextColor: "#ffffff",
      fontFamily: "Arial",
    },
    isActive: true,
  },
];

const ALLOWED_FIELD_NAMES = [
  "eyebrow",
  "heading",
  "subheading",
  "paragraph",
  "secondaryParagraph",
  "ctaLabel",
  "ctaUrl",
  "footer",
];

const ALLOWED_DESIGN_NAMES = [
  "layout",
  "accentColor",
  "backgroundColor",
  "surfaceColor",
  "buttonColor",
  "buttonTextColor",
  "fontFamily",
];

export async function ensureSessionMailTemplates(EmailTemplate) {
  for (const template of DEFAULT_SESSION_MAIL_TEMPLATES) {
    await EmailTemplate.updateOne(
      { templateKey: template.templateKey },
      {
        $setOnInsert: template,
      },
      { upsert: true },
    );
  }

  return EmailTemplate.find({}).sort({ category: 1, templateKey: 1 }).lean();
}

export function validateTemplatePatch(payload = {}) {
  const result = {
    changedFields: [],
    values: {},
  };

  if (payload.subject !== undefined) {
    const subject = String(payload.subject).trim();

    if (!subject || subject.length > 180) {
      throw Object.assign(new Error("Subject must contain 1–180 characters."), {
        status: 400,
        code: "INVALID_TEMPLATE_SUBJECT",
      });
    }

    result.values.subject = subject;
    result.changedFields.push("subject");
  }

  if (payload.fields !== undefined) {
    if (
      !payload.fields ||
      typeof payload.fields !== "object" ||
      Array.isArray(payload.fields)
    ) {
      throw Object.assign(new Error("Template fields must be an object."), {
        status: 400,
        code: "INVALID_TEMPLATE_FIELDS",
      });
    }

    for (const [field, rawValue] of Object.entries(payload.fields)) {
      if (!ALLOWED_FIELD_NAMES.includes(field)) {
        throw Object.assign(
          new Error(`Template field "${field}" is not editable.`),
          { status: 400, code: "UNSUPPORTED_TEMPLATE_FIELD" },
        );
      }

      const value = String(rawValue ?? "").trim();
      const maxLength =
        field === "paragraph" || field === "secondaryParagraph"
          ? 3000
          : field === "footer"
            ? 1000
            : field === "ctaUrl"
              ? 500
              : 500;

      if (value.length > maxLength) {
        throw Object.assign(
          new Error(`${field} cannot exceed ${maxLength} characters.`),
          { status: 400, code: "TEMPLATE_FIELD_TOO_LONG" },
        );
      }

      if (
        field === "ctaUrl" &&
        value &&
        !(
          value.startsWith("https://") ||
          value.startsWith("/") ||
          /^\{\{[a-zA-Z0-9_]+\}\}$/.test(value)
        )
      ) {
        throw Object.assign(
          new Error(
            "CTA URL must use HTTPS, a relative path or a supported template variable.",
          ),
          { status: 400, code: "INVALID_TEMPLATE_CTA_URL" },
        );
      }

      result.values[`fields.${field}`] = value;
      result.changedFields.push(`fields.${field}`);
    }
  }

  if (payload.design !== undefined) {
    if (
      !payload.design ||
      typeof payload.design !== "object" ||
      Array.isArray(payload.design)
    ) {
      throw Object.assign(new Error("Template design must be an object."), {
        status: 400,
        code: "INVALID_TEMPLATE_DESIGN",
      });
    }

    const allowedFonts = [
      "Arial",
      "Georgia",
      "Verdana",
      "Trebuchet MS",
      "Tahoma",
      "Poppins",
      "Nunito",
    ];

    for (const [field, rawValue] of Object.entries(payload.design)) {
      if (!ALLOWED_DESIGN_NAMES.includes(field)) {
        throw Object.assign(
          new Error(`Design property "${field}" is not editable.`),
          { status: 400, code: "UNSUPPORTED_TEMPLATE_DESIGN" },
        );
      }

      const value = String(rawValue ?? "").trim();

      if (field.endsWith("Color")) {
        if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
          throw Object.assign(
            new Error(`${field} must be a six-digit hexadecimal colour.`),
            { status: 400, code: "INVALID_TEMPLATE_COLOR" },
          );
        }
      }

      if (field === "fontFamily" && !allowedFonts.includes(value)) {
        throw Object.assign(new Error("The selected font is not supported."), {
          status: 400,
          code: "INVALID_TEMPLATE_FONT",
        });
      }

      if (field === "layout" && value.length > 40) {
        throw Object.assign(new Error("Template layout value is too long."), {
          status: 400,
          code: "INVALID_TEMPLATE_LAYOUT",
        });
      }

      result.values[`design.${field}`] = value;
      result.changedFields.push(`design.${field}`);
    }
  }

  if (result.changedFields.length === 0) {
    throw Object.assign(
      new Error("No editable template fields were supplied."),
      { status: 400, code: "NO_TEMPLATE_CHANGES" },
    );
  }

  return result;
}
