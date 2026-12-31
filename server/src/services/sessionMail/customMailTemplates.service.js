import { getSessionMailModels } from "../../models/sessionMail/index.js";

const CUSTOM_DESIGN = {
  layout: "custom",
  accentColor: "#176847",
  backgroundColor: "#f3f8f4",
  surfaceColor: "#ffffff",
  buttonColor: "#176847",
  buttonTextColor: "#ffffff",
  fontFamily: "Nunito",
};

const CUSTOM_DEFAULTS = [
  {
    templateKey: "custom_mail_general_update",
    category: "custom",
    displayName: "General Internship Update",
    subject: "An update from VELoop Rewards",
    fields: {
      eyebrow: "VELOOP REWARDS · INTERNSHIP UPDATE",
      heading: "Hello {{internName}},",
      subheading: "There is an update regarding your internship journey.",
      paragraphs: [
        "We are reaching out to share an important update with you.",
        "Please review the information below and take the necessary action.",
      ],
      ctaLabel: "View Details",
      ctaUrl: "",
      footer: "Thank you for being part of VELoop Rewards.",
    },
    design: CUSTOM_DESIGN,
  },
  {
    templateKey: "custom_mail_action_required",
    category: "custom",
    displayName: "Action Required",
    subject: "Action required: Please review this VELoop update",
    fields: {
      eyebrow: "ACTION REQUIRED",
      heading: "{{internName}}, your attention is needed.",
      subheading: "Please review the following information carefully.",
      paragraphs: [
        "We need you to review an important matter related to your internship.",
        "Please complete the required action as soon as possible.",
      ],
      ctaLabel: "Take Action",
      ctaUrl: "",
      footer: "VELoop Rewards · Internship Operations",
    },
    design: { ...CUSTOM_DESIGN, accentColor: "#a46a18", buttonColor: "#a46a18" },
  },
  {
    templateKey: "custom_mail_announcement",
    category: "custom",
    displayName: "Programme Announcement",
    subject: "Important announcement from VELoop Rewards",
    fields: {
      eyebrow: "PROGRAMME ANNOUNCEMENT",
      heading: "Something important to share with you, {{internName}}.",
      subheading: "Please read this announcement from the VELoop team.",
      paragraphs: [
        "We would like to share an announcement with our internship community.",
      ],
      ctaLabel: "Read Announcement",
      ctaUrl: "",
      footer: "VELoop Rewards · People & Programmes",
    },
    design: CUSTOM_DESIGN,
  },
];

const RESEND_DEFAULTS = [
  {
    templateKey: "custom_resend_01_friendly_followup",
    category: "custom_resend",
    displayName: "01 · Friendly Follow-up",
    subject: "A quick follow-up from VELoop Rewards",
    fields: {
      eyebrow: "A QUICK FOLLOW-UP",
      heading: "Just checking in, {{internName}}.",
      subheading: "We wanted to make sure you received our previous email.",
      paragraphs: [
        "This is a friendly follow-up to the message we sent earlier.",
        "Please review the previous communication and take the next step whenever you are ready.",
      ],
      ctaLabel: "Review Previous Email",
      ctaUrl: "",
      footer: "VELoop Rewards · Internship Operations",
    },
    design: CUSTOM_DESIGN,
  },
  {
    templateKey: "custom_resend_02_important_reminder",
    category: "custom_resend",
    displayName: "02 · Important Reminder",
    subject: "Reminder: Please review our previous message",
    fields: {
      eyebrow: "IMPORTANT REMINDER",
      heading: "{{internName}}, please review this update.",
      subheading: "We are following up so that you do not miss the information shared earlier.",
      paragraphs: [
        "Our earlier email contains information that may require your attention.",
        "Please open it and follow the instructions provided.",
      ],
      ctaLabel: "Open Details",
      ctaUrl: "",
      footer: "VELoop Rewards · Official Communication",
    },
    design: { ...CUSTOM_DESIGN, accentColor: "#a46a18", buttonColor: "#a46a18" },
  },
  {
    templateKey: "custom_resend_03_action_check",
    category: "custom_resend",
    displayName: "03 · Action Check",
    subject: "Follow-up: Your action may still be pending",
    fields: {
      eyebrow: "ACTION CHECK",
      heading: "A quick action check, {{internName}}.",
      subheading: "Please make sure the requested step has been completed.",
      paragraphs: [
        "We are checking in regarding the action mentioned in our previous message.",
        "If you have already completed it, you may disregard this reminder.",
      ],
      ctaLabel: "Continue Now",
      ctaUrl: "",
      footer: "VELoop Rewards · Internship Operations",
    },
    design: CUSTOM_DESIGN,
  },
  {
    templateKey: "custom_resend_04_final_followup",
    category: "custom_resend",
    displayName: "04 · Final Follow-up",
    subject: "Final follow-up regarding our previous email",
    fields: {
      eyebrow: "FINAL FOLLOW-UP",
      heading: "Please do not miss this update, {{internName}}.",
      subheading: "This is our final scheduled follow-up for the earlier message.",
      paragraphs: [
        "We have not yet recorded a response or action relating to our previous email.",
        "Please review the details and contact the team if you need any clarification.",
      ],
      ctaLabel: "Review Message",
      ctaUrl: "",
      footer: "VELoop Rewards · People & Programmes",
    },
    design: { ...CUSTOM_DESIGN, accentColor: "#9b4b43", buttonColor: "#9b4b43" },
  },
  {
    templateKey: "custom_resend_05_supportive_checkin",
    category: "custom_resend",
    displayName: "05 · Supportive Check-in",
    subject: "We are here if you need any help",
    fields: {
      eyebrow: "WE ARE HERE TO HELP",
      heading: "Need a hand with this, {{internName}}?",
      subheading: "Our team can help if you have questions about the previous email.",
      paragraphs: [
        "This is a final friendly check-in about our earlier communication.",
        "Please reach out to the VELoop Rewards team if anything is unclear.",
      ],
      ctaLabel: "Get Assistance",
      ctaUrl: "",
      footer: "Thank you · VELoop Rewards",
    },
    design: CUSTOM_DESIGN,
  },
];

export async function ensureCustomMailTemplates() {
  const { EmailTemplate } = getSessionMailModels();
  const defaults = [...CUSTOM_DEFAULTS, ...RESEND_DEFAULTS];
  for (const template of defaults) {
    await EmailTemplate.updateOne(
      { templateKey: template.templateKey },
      {
        $setOnInsert: {
          ...template,
          isActive: true,
          updatedBy: null,
        },
      },
      { upsert: true },
    );
  }
  return EmailTemplate.find({ category: { $in: ["custom", "custom_resend"] } })
    .sort({ templateKey: 1 })
    .lean();
}

export async function getActiveCustomMailTemplates(category) {
  await ensureCustomMailTemplates();
  const { EmailTemplate } = getSessionMailModels();
  return EmailTemplate.find({ category, isActive: true })
    .sort({ templateKey: 1, createdAt: 1 })
    .lean();
}
