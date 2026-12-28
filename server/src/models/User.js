// // import mongoose from "mongoose";

// // const userSchema = new mongoose.Schema(
// //   {
// //     role: {
// //       type: String,
// //       enum: ["intern", "admin"],
// //       default: "intern",
// //       required: true,
// //     },

// //     internId: {
// //       type: String,
// //       uppercase: true,
// //       trim: true,
// //       sparse: true,
// //       unique: true,
// //       index: true,
// //     },

// //     name: {
// //       type: String,
// //       trim: true,
// //       required: true,
// //     },

// //     email: {
// //       type: String,
// //       lowercase: true,
// //       trim: true,
// //       required: true,
// //       unique: true,
// //       index: true,
// //     },

// //     googleSub: {
// //       type: String,
// //       sparse: true,
// //       unique: true,
// //       index: true,
// //     },

// //     passwordHash: {
// //       type: String,
// //       select: false,
// //     },

// //     whatsappNumber: {
// //       type: String,
// //       trim: true,
// //     },

// //     gender: {
// //       type: String,
// //       enum: ["Female", "Male", "Non-binary", "Prefer not to say"],
// //       default: undefined,
// //     },

// //     termsAccepted: {
// //       type: Boolean,
// //       default: false,
// //     },

// //     termsAcceptedAt: {
// //       type: Date,
// //       default: null,
// //     },

// //     termsVersion: {
// //       type: String,
// //       trim: true,
// //       default: "",
// //     },

// //     whatsappGroupName: {
// //       type: String,
// //       trim: true,
// //     },

// //     whatsappGroupCode: {
// //       type: String,
// //       trim: true,
// //     },

// //     internshipStartDate: {
// //       type: Date,
// //     },

// //     offerIssueDate: {
// //       type: Date,
// //     },

// //     offerDuration: {
// //       type: mongoose.Schema.Types.Mixed,
// //     },

// //     workMode: {
// //       type: String,
// //       trim: true,
// //     },

// //     stipend: {
// //       type: mongoose.Schema.Types.Mixed,
// //     },

// //     offerSent: {
// //       type: Boolean,
// //       default: false,
// //     },

// //     offerSentStatus: {
// //       type: String,
// //       trim: true,
// //     },

// //     offerSentAt: {
// //       type: Date,
// //     },

// //     domain: {
// //       type: String,
// //       trim: true,
// //     },

// //     group: {
// //       type: mongoose.Schema.Types.ObjectId,
// //       ref: "InternshipGroup",
// //       default: null,
// //       index: true,
// //     },

// //     registrationComplete: {
// //       type: Boolean,
// //       default: false,
// //     },

// //     internCashBalance: {
// //       type: Number,
// //       default: 0,
// //       min: 0,
// //     },

// //     missedAttendanceRecords: [
// //       {
// //         type: mongoose.Schema.Types.ObjectId,
// //         ref: "Attendance",
// //       },
// //     ],

// //     missedAttendanceCount: {
// //       type: Number,
// //       default: 0,
// //       min: 0,
// //     },

// //     /*
// //      * Account status:
// //      * active      -> normal access
// //      * suspended   -> temporarily blocked
// //      * terminated -> internship access revoked by an administrator
// //      */
// //     status: {
// //       type: String,
// //       enum: ["active", "suspended", "terminated"],
// //       default: "active",
// //       index: true,
// //     },

// //     /*
// //      * Termination is retained as history.
// //      * Do not delete this information when an intern is reinstated.
// //      */
// //     termination: {
// //       isTerminated: {
// //         type: Boolean,
// //         default: false,
// //       },
// //       reason: {
// //         type: String,
// //         trim: true,
// //         maxlength: 1000,
// //         default: "",
// //       },
// //       terminatedAt: {
// //         type: Date,
// //         default: null,
// //       },
// //       terminatedBy: {
// //         type: mongoose.Schema.Types.ObjectId,
// //         ref: "User",
// //         default: null,
// //       },
// //       groupAtTermination: {
// //         type: mongoose.Schema.Types.ObjectId,
// //         ref: "InternshipGroup",
// //         default: null,
// //       },
// //       reinstatedAt: {
// //         type: Date,
// //         default: null,
// //       },
// //       reinstatedBy: {
// //         type: mongoose.Schema.Types.ObjectId,
// //         ref: "User",
// //         default: null,
// //       },
// //       reinstatementNote: {
// //         type: String,
// //         trim: true,
// //         maxlength: 1000,
// //         default: "",
// //       },
// //     },

// //     // lastLoginAt: Date,

// //     /*
// //      * Individual Letter of Recommendation tracking.
// //      *
// //      * This is separate from the existing LOR List PDF generator.
// //      * Selection is updated when an administrator generates or
// //      * confirms the group's LOR selection list.
// //      */
// //     lorListSelection: {
// //       selected: {
// //         type: Boolean,
// //         default: false,
// //         index: true,
// //       },

// //       group: {
// //         type: mongoose.Schema.Types.ObjectId,
// //         ref: "InternshipGroup",
// //         default: null,
// //       },

// //       selectedAt: {
// //         type: Date,
// //         default: null,
// //       },
// //     },

// //     /*
// //      * Latest individual LOR reference.
// //      *
// //      * Only the suffix is stored here.
// //      * Example:
// //      * lorReferenceYear   = "2026"
// //      * lorReferenceSuffix = "03456"
// //      *
// //      * Full reference:
// //      * VLR-LOR-2026-03456
// //      */
// //     lorReferenceSuffix: {
// //       type: String,
// //       trim: true,
// //       match: /^\d{5}$/,
// //       default: null,
// //     },

// //     lorReferenceYear: {
// //       type: String,
// //       trim: true,
// //       match: /^\d{4}$/,
// //       default: null,
// //     },

// //     lorStatus: {
// //       type: String,
// //       enum: ["not_issued", "issued", "revoked"],
// //       default: "not_issued",
// //       index: true,
// //     },

// //     lorIssuedAt: {
// //       type: Date,
// //       default: null,
// //     },

// //     lastLoginAt: Date,

// //   },
// //   {
// //     timestamps: true,
// //   },
// // );

// // userSchema.index({
// //   group: 1,
// //   role: 1,
// // });

// // userSchema.index({
// //   status: 1,
// //   "termination.isTerminated": 1,
// // });

// // userSchema.index({
// //   group: 1,
// //   "lorListSelection.selected": 1,
// // });

// // export default mongoose.model("User", userSchema);


// import mongoose from "mongoose";

// const userSchema = new mongoose.Schema(
//   {
//     role: {
//       type: String,
//       enum: ["intern", "admin"],
//       default: "intern",
//       required: true,
//     },

//     internId: {
//       type: String,
//       uppercase: true,
//       trim: true,
//       sparse: true,
//       unique: true,
//       index: true,
//     },

//     name: {
//       type: String,
//       trim: true,
//       required: true,
//     },

//     email: {
//       type: String,
//       lowercase: true,
//       trim: true,
//       required: true,
//       unique: true,
//       index: true,
//     },

//     googleSub: {
//       type: String,
//       sparse: true,
//       unique: true,
//       index: true,
//     },

//     passwordHash: {
//       type: String,
//       select: false,
//     },

//     whatsappNumber: {
//       type: String,
//       trim: true,
//     },

//     gender: {
//       type: String,
//       enum: ["Female", "Male", "Non-binary", "Prefer not to say"],
//       default: undefined,
//     },

//     termsAccepted: {
//       type: Boolean,
//       default: false,
//     },

//     termsAcceptedAt: {
//       type: Date,
//       default: null,
//     },

//     termsVersion: {
//       type: String,
//       trim: true,
//       default: "",
//     },

//     whatsappGroupName: {
//       type: String,
//       trim: true,
//     },

//     whatsappGroupCode: {
//       type: String,
//       trim: true,
//     },

//     internshipStartDate: {
//       type: Date,
//     },

//     offerIssueDate: {
//       type: Date,
//     },

//     offerDuration: {
//       type: mongoose.Schema.Types.Mixed,
//     },

//     workMode: {
//       type: String,
//       trim: true,
//     },

//     stipend: {
//       type: mongoose.Schema.Types.Mixed,
//     },

//     offerSent: {
//       type: Boolean,
//       default: false,
//     },

//     offerSentStatus: {
//       type: String,
//       trim: true,
//     },

//     offerSentAt: {
//       type: Date,
//     },

//     domain: {
//       type: String,
//       trim: true,
//     },

//     group: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "InternshipGroup",
//       default: null,
//       index: true,
//     },

//     registrationComplete: {
//       type: Boolean,
//       default: false,
//     },

//     internCashBalance: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     missedAttendanceRecords: [
//       {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "Attendance",
//       },
//     ],

//     missedAttendanceCount: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     /*
//      * Individual LOR selection.
//      *
//      * This is separate from the existing group LOR PDF.
//      * The group field ensures selection belongs to the
//      * correct internship group.
//      */
//     lorListSelection: {
//       selected: {
//         type: Boolean,
//         default: false,
//         index: true,
//       },

//       group: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "InternshipGroup",
//         default: null,
//       },

//       selectedAt: {
//         type: Date,
//         default: null,
//       },
//     },

//     /*
//      * Individual LOR reference information.
//      *
//      * Example:
//      * VLR-LOR-2026-03456
//      *
//      * The year and suffix are stored separately.
//      */
//     lorReferenceSuffix: {
//       type: String,
//       trim: true,
//       match: /^\d{5}$/,
//       default: null,
//     },

//     lorReferenceYear: {
//       type: String,
//       trim: true,
//       match: /^\d{4}$/,
//       default: null,
//     },

//     lorStatus: {
//       type: String,
//       enum: ["not_issued", "issued", "revoked"],
//       default: "not_issued",
//       index: true,
//     },

//     lorIssuedAt: {
//       type: Date,
//       default: null,
//     },

//     /*
//      * Account status:
//      * active      -> normal access
//      * suspended   -> temporarily blocked
//      * terminated -> internship access revoked by an administrator
//      */
//     status: {
//       type: String,
//       enum: ["active", "suspended", "terminated"],
//       default: "active",
//       index: true,
//     },

//     /*
//      * Termination is retained as history.
//      * Do not delete this information when an intern is reinstated.
//      */
//     termination: {
//       isTerminated: {
//         type: Boolean,
//         default: false,
//       },
//       reason: {
//         type: String,
//         trim: true,
//         maxlength: 1000,
//         default: "",
//       },
//       terminatedAt: {
//         type: Date,
//         default: null,
//       },
//       terminatedBy: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "User",
//         default: null,
//       },
//       groupAtTermination: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "InternshipGroup",
//         default: null,
//       },
//       reinstatedAt: {
//         type: Date,
//         default: null,
//       },
//       reinstatedBy: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "User",
//         default: null,
//       },
//       reinstatementNote: {
//         type: String,
//         trim: true,
//         maxlength: 1000,
//         default: "",
//       },
//     },

//     lastLoginAt: Date,
//   },
//   {
//     timestamps: true,
//   },
// );

// /* Existing indexes */

// userSchema.index({
//   group: 1,
//   role: 1,
// });

// userSchema.index({
//   status: 1,
//   "termination.isTerminated": 1,
// });

// /* Individual LOR indexes */

// userSchema.index({
//   group: 1,
//   "lorListSelection.selected": 1,
// });

// userSchema.index({
//   lorReferenceYear: 1,
//   lorReferenceSuffix: 1,
// });

// userSchema.index({
//   lorStatus: 1,
// });

// export default mongoose.models.User ||
//   mongoose.model("User", userSchema);



import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    /* ---------------------------------------------------------------------- */
    /* ACCOUNT & AUTHENTICATION                                               */
    /* ---------------------------------------------------------------------- */

    role: {
      type: String,
      enum: ["intern", "admin"],
      default: "intern",
      required: true,
    },

    internId: {
      type: String,
      uppercase: true,
      trim: true,
      sparse: true,
      unique: true,
      index: true,
    },

    name: {
      type: String,
      trim: true,
      required: true,
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
      required: true,
      unique: true,
      index: true,
    },

    googleSub: {
      type: String,
      sparse: true,
      unique: true,
      index: true,
    },

    passwordHash: {
      type: String,
      select: false,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },

    /* ---------------------------------------------------------------------- */
    /* PERSONAL & REGISTRATION DETAILS                                       */
    /* ---------------------------------------------------------------------- */

    whatsappNumber: {
      type: String,
      trim: true,
    },

    gender: {
      type: String,
      enum: ["Female", "Male", "Non-binary", "Prefer not to say"],
      default: undefined,
    },

    termsAccepted: {
      type: Boolean,
      default: false,
    },

    termsAcceptedAt: {
      type: Date,
      default: null,
    },

    termsVersion: {
      type: String,
      trim: true,
      default: "",
    },

    registrationComplete: {
      type: Boolean,
      default: false,
    },

    /* ---------------------------------------------------------------------- */
    /* WHATSAPP GROUP                                                         */
    /* ---------------------------------------------------------------------- */

    whatsappGroupName: {
      type: String,
      trim: true,
    },

    whatsappGroupCode: {
      type: String,
      trim: true,
    },

    /* ---------------------------------------------------------------------- */
    /* INTERNSHIP & OFFER DETAILS                                             */
    /* ---------------------------------------------------------------------- */

    internshipStartDate: {
      type: Date,
    },

    offerIssueDate: {
      type: Date,
    },

    offerDuration: {
      type: mongoose.Schema.Types.Mixed,
    },

    // Small group-reference badge supplied with new Offer Letter records.
    // Legacy users keep an empty value and are not backfilled.
    badge: {
      type: String,
      trim: true,
      maxlength: 7,
      default: "",
    },

    workMode: {
      type: String,
      trim: true,
    },

    stipend: {
      type: mongoose.Schema.Types.Mixed,
    },

    offerSent: {
      type: Boolean,
      default: false,
    },

    offerSentStatus: {
      type: String,
      trim: true,
    },

    offerSentAt: {
      type: Date,
    },

    domain: {
      type: String,
      trim: true,
    },

    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InternshipGroup",
      default: null,
      index: true,
    },

    /* ---------------------------------------------------------------------- */
    /* INTERN BALANCE & ATTENDANCE                                            */
    /* ---------------------------------------------------------------------- */

    internCashBalance: {
      type: Number,
      default: 0,
      min: 0,
    },

    missedAttendanceRecords: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Attendance",
      },
    ],

    missedAttendanceCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /* ---------------------------------------------------------------------- */
    /* ACCOUNT STATUS                                                         */
    /* ---------------------------------------------------------------------- */

    status: {
      type: String,
      enum: ["active", "suspended", "terminated"],
      default: "active",
      index: true,
    },

    /* ---------------------------------------------------------------------- */
    /* TERMINATION & REINSTATEMENT HISTORY                                    */
    /* ---------------------------------------------------------------------- */

    termination: {
      isTerminated: {
        type: Boolean,
        default: false,
      },

      reason: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: "",
      },

      terminatedAt: {
        type: Date,
        default: null,
      },

      terminatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      groupAtTermination: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "InternshipGroup",
        default: null,
      },

      reinstatedAt: {
        type: Date,
        default: null,
      },

      reinstatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      reinstatementNote: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: "",
      },
    },

    /* ---------------------------------------------------------------------- */
    /* INDIVIDUAL LOR: GROUP SELECTION                                        */
    /* ---------------------------------------------------------------------- */

    lorListSelection: {
      selected: {
        type: Boolean,
        default: false,
      },

      group: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "InternshipGroup",
        default: null,
      },

      selectedAt: {
        type: Date,
        default: null,
      },
    },

    /* ---------------------------------------------------------------------- */
    /* INDIVIDUAL LOR: REFERENCE INFORMATION                                  */
    /* ---------------------------------------------------------------------- */

    // Example: VLR-LOR-2026-03456

    lorReferenceSuffix: {
      type: String,
      trim: true,
      match: /^\d{5}$/,
      default: null,
    },

    lorReferenceYear: {
      type: String,
      trim: true,
      match: /^\d{4}$/,
      default: null,
    },

    /* ---------------------------------------------------------------------- */
    /* INDIVIDUAL LOR: ISSUANCE STATUS                                        */
    /* ---------------------------------------------------------------------- */

    lorStatus: {
      type: String,
      enum: ["not_issued", "issued", "revoked"],
      default: "not_issued",
      index: true,
    },

    lorIssuedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

/* -------------------------------------------------------------------------- */
/* INDEXES                                                                    */
/* -------------------------------------------------------------------------- */

// Existing group and role lookup.
userSchema.index({
  group: 1,
  role: 1,
});

// Existing account termination lookup.
userSchema.index({
  status: 1,
  "termination.isTerminated": 1,
});

// Individual LOR selection within a group.
userSchema.index({
  group: 1,
  "lorListSelection.selected": 1,
});

// Individual LOR reference lookup.
userSchema.index({
  lorReferenceYear: 1,
  lorReferenceSuffix: 1,
});

// Individual LOR status lookup.
userSchema.index({
  lorStatus: 1,
});

/* -------------------------------------------------------------------------- */
/* MODEL                                                                      */
/* -------------------------------------------------------------------------- */

const User =
  mongoose.models.User || mongoose.model("User", userSchema);

export default User;
