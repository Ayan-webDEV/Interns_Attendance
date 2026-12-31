import mongoose from "mongoose";
import { getSessionMailConnection } from "../../config/sessionMailDb.js";

let cachedModels = null;

function buildModels(connection) {
  const { Schema } = mongoose;

  /*
   * IMPORTANT:
   * Do not put select:false on ciphertext, iv or authTag individually.
   * The parent encryptedApiKey field is already select:false.
   *
   * When a protected route explicitly selects +encryptedApiKey,
   * Mongoose must be able to retrieve all three nested values.
   */
  const encryptedSecretSchema = new Schema(
    {
      ciphertext: {
        type: String,
        required: true,
      },
      iv: {
        type: String,
        required: true,
      },
      authTag: {
        type: String,
        required: true,
      },
      algorithm: {
        type: String,
        default: "aes-256-gcm",
      },
      keyVersion: {
        type: Number,
        default: 1,
      },
    },
    {
      _id: false,
    },
  );

  const brevoApiSchema = new Schema(
    {
      apiNumber: {
        type: Number,
        required: true,
        min: 1,
        unique: true,
        index: true,
      },

      displayName: {
        type: String,
        trim: true,
        maxlength: 80,
        default: "",
      },

      // Secret remains hidden from normal queries.
      encryptedApiKey: {
        type: encryptedSecretSchema,
        required: true,
        select: false,
      },

      keyLast4: {
        type: String,
        default: "",
      },

      senderEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        maxlength: 254,
      },

      replyTo: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        maxlength: 254,
      },

      isActive: {
        type: Boolean,
        default: true,
        index: true,
      },

      dailyUsage: {
        dateKey: {
          type: String,
          default: "",
        },
        count: {
          type: Number,
          default: 0,
          min: 0,
        },
      },

      lastUsedAt: {
        type: Date,
        default: null,
      },

      createdBy: {
        type: Schema.Types.ObjectId,
        default: null,
      },

      updatedBy: {
        type: Schema.Types.ObjectId,
        default: null,
      },
    },
    {
      timestamps: true,
      minimize: false,
    },
  );

  brevoApiSchema.index({ isActive: 1, apiNumber: 1 });

  const emailTemplateSchema = new Schema(
    {
      templateKey: {
        type: String,
        required: true,
        unique: true,
        index: true,
      },

      category: {
        type: String,
        // enum: ["missed", "positive", "milestone"],
        enum: ["missed", "positive", "milestone", "onboarding", "project_assignment", "project_resend", "project_reminder", "custom", "custom_resend"],
        required: true,
        index: true,
      },

      displayName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },

      subject: {
        type: String,
        required: true,
        trim: true,
        maxlength: 180,
      },

      fields: {
        eyebrow: { type: String, default: "" },
        heading: { type: String, default: "" },
        subheading: { type: String, default: "" },
        paragraph: { type: String, default: "" },
        secondaryParagraph: { type: String, default: "" },
        paragraphs: { type: [String], default: [] },
        ctaLabel: { type: String, default: "" },
        ctaUrl: { type: String, default: "" },
        footer: { type: String, default: "" },
      },

      design: {
        layout: {
          type: String,
          default: "minimal",
        },
        accentColor: {
          type: String,
          default: "#2563eb",
        },
        backgroundColor: {
          type: String,
          default: "#f4f6fb",
        },
        surfaceColor: {
          type: String,
          default: "#ffffff",
        },
        buttonColor: {
          type: String,
          default: "#2563eb",
        },
        buttonTextColor: {
          type: String,
          default: "#ffffff",
        },
        fontFamily: {
          type: String,
          default: "Arial",
        },
      },

      isActive: {
        type: Boolean,
        default: true,
      },

      updatedBy: {
        type: Schema.Types.ObjectId,
        default: null,
      },
    },
    {
      timestamps: true,
      minimize: false,
    },
  );

  const mailQueueSchema = new Schema(
    {
      dedupeKey: {
        type: String,
        required: true,
        unique: true,
        index: true,
      },

      eventType: {
        type: String,
        required: true,
        index: true,
      },

      templateKey: {
        type: String,
        required: true,
      },

      campaignId: {
        type: String,
        default: "",
        index: true,
      },

      internId: {
        type: Schema.Types.ObjectId,
        default: null,
        index: true,
      },

      recipientEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
      },

      recipientName: {
        type: String,
        default: "",
      },

      // Optional display-only group reference badge; never merged into email content.
      recipientBadge: {
        type: String,
        trim: true,
        maxlength: 7,
        default: "",
      },

      templateData: {
        type: Schema.Types.Mixed,
        default: {},
      },

      status: {
        type: String,
        enum: ["queued", "sending", "sent", "failed"],
        default: "queued",
        index: true,
      },

      attempts: {
        type: Number,
        default: 0,
        min: 0,
      },

      availableAt: {
        type: Date,
        default: Date.now,
        index: true,
      },

      lockedAt: {
        type: Date,
        default: null,
      },

      sentAt: {
        type: Date,
        default: null,
      },

      providerApiNumber: {
        type: Number,
        default: null,
      },

      providerMessageId: {
        type: String,
        default: "",
      },

      reminderQueueId: { type: String, default: "" },
      reminderScheduledAt: { type: Date, default: null },

      lastError: {
        type: String,
        default: "",
      },

      source: {
        type: String,
        enum: ["automatic", "test", "admin"],
        default: "automatic",
      },
    },
    {
      timestamps: true,
      minimize: false,
    },
  );

  mailQueueSchema.index({
    status: 1,
    availableAt: 1,
    createdAt: 1,
  });

  const permissionGrantSchema = new Schema(
    {
      userId: {
        type: Schema.Types.ObjectId,
        required: true,
        index: true,
      },

      permissionType: {
        type: String,
        enum: ["view_api", "add_api", "edit_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"],
        required: true,
        index: true,
      },

      apiNumbers: {
        type: [Number],
        default: [],
      },

      grantedBy: {
        type: Schema.Types.ObjectId,
        required: true,
      },

      grantedByEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
      },

      expiresAt: {
        type: Date,
        required: true,
        index: true,
      },

      revokedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  );

  permissionGrantSchema.index({
    userId: 1,
    permissionType: 1,
    expiresAt: 1,
    revokedAt: 1,
  });

  const counterSchema = new Schema(
    {
      _id: {
        type: String,
        required: true,
      },

      value: {
        type: Number,
        default: 0,
      },
    },
    {
      versionKey: false,
    },
  );

  const auditSchema = new Schema(
    {
      actorId: {
        type: Schema.Types.ObjectId,
        default: null,
        index: true,
      },

      actorEmail: {
        type: String,
        default: "",
        lowercase: true,
      },

      action: {
        type: String,
        required: true,
        index: true,
      },

      targetType: {
        type: String,
        default: "",
      },

      targetId: {
        type: String,
        default: "",
      },

      metadata: {
        type: Schema.Types.Mixed,
        default: {},
      },

      ipAddress: {
        type: String,
        default: "",
      },
    },
    {
      timestamps: true,
    },
  );

  return {
    BrevoApi: connection.model("SessionMailBrevoApi", brevoApiSchema),

    EmailTemplate: connection.model("SessionMailTemplate", emailTemplateSchema),

    MailQueue: connection.model("SessionMailQueue", mailQueueSchema),

    PermissionGrant: connection.model(
      "SessionMailPermissionGrant",
      permissionGrantSchema,
    ),

    Counter: connection.model("SessionMailCounter", counterSchema),

    AuditLog: connection.model("SessionMailAuditLog", auditSchema),
  };
}

export function getSessionMailModels() {
  const connection = getSessionMailConnection();

  if (!connection) {
    throw new Error("Session mail database connection is not available.");
  }

  if (!cachedModels || cachedModels.BrevoApi.db !== connection) {
    cachedModels = buildModels(connection);
  }

  return cachedModels;
}
