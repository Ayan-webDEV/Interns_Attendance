import mongoose from "mongoose";

const { Schema } = mongoose;

const generationHistorySchema = new Schema(
  {
    action: {
      type: String,
      enum: [
        "generated",
        "downloaded",
        "token_regenerated",
        "email_sent",
        "revoked",
      ],
      required: true,
    },
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    occurredAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
      default: "",
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
  },
  { _id: false },
);

const internDetailsSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    internId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    badge: {
      type: String,
      trim: true,
      maxlength: 7,
      default: "",
    },
    internshipStartDate: {
      type: Date,
      default: null,
    },
    internshipEndDate: {
      type: Date,
      default: null,
    },
    internshipDuration: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "Not specified",
    },
  },
  { _id: false },
);

const lorRecordSchema = new Schema(
  {
    intern: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    group: {
      type: Schema.Types.ObjectId,
      ref: "InternshipGroup",
      required: true,
      index: true,
    },

    entryType: {
      type: String,
      enum: ["registered", "manual"],
      required: true,
      index: true,
    },

    internDetails: {
      type: internDetailsSchema,
      required: true,
    },

    referenceYear: {
      type: String,
      required: true,
      match: /^\d{4}$/,
    },

    referenceSuffix: {
      type: String,
      required: true,
      match: /^\d{5}$/,
    },

    templateName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    // Only the SHA-256 token hash is persisted.
    downloadTokenHash: {
      type: String,
      required: true,
      select: false,
      immutable: false,
    },

    downloadTokenExpiresAt: {
      type: Date,
      required: true,
      index: true,
    },

    emailStatus: {
      type: String,
      enum: ["pending", "sent", "failed"],
      default: "pending",
      index: true,
    },

    emailRecipient: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
    },

    emailMessageId: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },

    emailSentAt: {
      type: Date,
      default: null,
    },

    emailFailedAt: {
      type: Date,
      default: null,
    },

    emailFailureReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    emailAttemptCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    status: {
      type: String,
      enum: ["pending", "issued", "revoked"],
      default: "pending",
      index: true,
    },

    issuedAt: {
      type: Date,
      default: null,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    revokedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    revocationReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    pdfGenerationCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    downloadCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    lastGeneratedAt: {
      type: Date,
      default: null,
    },

    lastDownloadedAt: {
      type: Date,
      default: null,
    },

    generationHistory: {
      type: [generationHistorySchema],
      default: [],
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    lastActionBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    minimize: false,
    optimisticConcurrency: true,
  },
);

// A reference must never identify two LOR records.
lorRecordSchema.index(
  {
    referenceYear: 1,
    referenceSuffix: 1,
  },
  {
    unique: true,
    name: "lor_reference_unique",
  },
);

// Admin group history.
lorRecordSchema.index(
  {
    group: 1,
    entryType: 1,
    createdAt: -1,
  },
  {
    name: "lor_group_history",
  },
);

// Registered intern history.
lorRecordSchema.index(
  {
    intern: 1,
    createdAt: -1,
  },
  {
    name: "lor_registered_intern_history",
    partialFilterExpression: {
      intern: { $type: "objectId" },
    },
  },
);

// Admin status filters.
lorRecordSchema.index(
  {
    status: 1,
    emailStatus: 1,
    createdAt: -1,
  },
  {
    name: "lor_admin_status_history",
  },
);

// Efficient public verification.
lorRecordSchema.index(
  {
    referenceYear: 1,
    referenceSuffix: 1,
    status: 1,
  },
  {
    name: "lor_public_verification",
  },
);

const LORRecord =
  mongoose.models.LORRecord || mongoose.model("LORRecord", lorRecordSchema);

export default LORRecord;
