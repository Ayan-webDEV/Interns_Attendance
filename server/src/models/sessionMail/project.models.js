import mongoose from "mongoose";
import { getSessionMailConnection } from "../../config/sessionMailDb.js";

let cached = null;

function build(connection) {
  const { Schema } = mongoose;

  const domainSchema = new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      normalizedName: { type: String, required: true, unique: true, index: true },
      prefix: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z]{2,6}$/, unique: true, index: true },
      themeColor: { type: String, default: "#176847", match: /^#[0-9a-fA-F]{6}$/ },
      // Last project allocated in this domain's assignment sequence. Updated
      // with compare-and-set so concurrent batches reserve different projects.
      lastAssignedProjectId: { type: String, default: null, trim: true },
      isActive: { type: Boolean, default: true, index: true },
      createdBy: { type: Schema.Types.ObjectId, default: null },
      updatedBy: { type: Schema.Types.ObjectId, default: null },
    },
    { timestamps: true },
  );

  const projectSchema = new Schema(
    {
      projectId: { type: String, required: true, uppercase: true, trim: true, unique: true, index: true, maxlength: 24 },
      title: { type: String, required: true, trim: true, maxlength: 180 },
      description: { type: String, required: true, trim: true, maxlength: 12000 },
      domainId: { type: Schema.Types.ObjectId, ref: "SessionProjectDomain", required: true, index: true },
      domainName: { type: String, required: true, trim: true },
      domainPrefix: { type: String, required: true, uppercase: true, trim: true },
      projectLink: { type: String, required: true, trim: true, maxlength: 1000 },
      durationDays: { type: Number, required: true, min: 1, max: 3650 },
      assignedDate: { type: Date, required: true },
      assignmentsCount: { type: Number, default: 0, min: 0 },
      isActive: { type: Boolean, default: true, index: true },
      createdBy: { type: Schema.Types.ObjectId, required: true },
      updatedBy: { type: Schema.Types.ObjectId, default: null },
    },
    { timestamps: true },
  );
  projectSchema.index({ domainId: 1, isActive: 1, projectId: 1 });

  const assignmentSchema = new Schema(
    {
      project: { type: Schema.Types.ObjectId, ref: "SessionProject", required: true, index: true },
      projectId: { type: String, required: true, index: true },
      projectTitle: { type: String, required: true },
      projectDescription: { type: String, default: "" },
      projectLink: { type: String, default: "" },
      domainId: { type: Schema.Types.ObjectId, ref: "SessionProjectDomain", required: true, index: true },
      domainName: { type: String, required: true },
      domainPrefix: { type: String, required: true },
      internObjectId: { type: Schema.Types.ObjectId, default: null, index: true },
      internId: { type: String, default: "", index: true },
      internName: { type: String, required: true, trim: true },
      internEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
      badge: { type: String, default: "", trim: true, maxlength: 7 },
      internDomain: { type: String, default: "" },
      groupId: { type: Schema.Types.ObjectId, default: null, index: true },
      groupName: { type: String, default: "" },
      groupCode: { type: String, default: "" },
      attendancePercentage: { type: Number, default: null, min: 0, max: 100 },
      assignedDate: { type: Date, required: true },
      durationDays: { type: Number, required: true, min: 1 },
      deadline: { type: Date, required: true },
      assignmentSource: { type: String, enum: ["manual", "group_all", "group_selected"], required: true },
      groupBatchId: { type: String, default: "", index: true },
      initialTemplateKey: { type: String, required: true },
      latestTemplateKey: { type: String, required: true },
      initialQueueId: { type: Schema.Types.ObjectId, default: null },
      latestQueueId: { type: Schema.Types.ObjectId, default: null },
      status: { type: String, enum: ["queued", "sent", "failed"], default: "queued", index: true },
      sentAt: { type: Date, default: null },
      lastResentAt: { type: Date, default: null },
      resendCount: { type: Number, default: 0 },
      reminderEnqueuedAt: { type: Date, default: null },
      reminderQueueId: { type: Schema.Types.ObjectId, default: null },
      reminderStatus: { type: String, enum: ["not_scheduled", "queued", "sent", "failed"], default: "not_scheduled" },
      lastError: { type: String, default: "" },
      createdBy: { type: Schema.Types.ObjectId, required: true },
    },
    { timestamps: true },
  );
  assignmentSchema.index({ createdAt: -1 });
  assignmentSchema.index({ groupId: 1, createdAt: -1 });
  assignmentSchema.index({ internId: 1, createdAt: -1 });

  return {
    ProjectDomain: connection.model("SessionProjectDomain", domainSchema),
    Project: connection.model("SessionProject", projectSchema),
    ProjectAssignment: connection.model("SessionProjectAssignment", assignmentSchema),
  };
}

export function getProjectModels() {
  const connection = getSessionMailConnection();
  if (!cached || cached.Project.db !== connection) cached = build(connection);
  return cached;
}


let indexesConnection = null;
let indexesPromise = null;

/**
 * Production disables Mongoose autoIndex. Create the uniqueness indexes used
 * for project IDs and domain prefixes explicitly on SESSION_MONGODB_URI.
 */
export async function ensureProjectIndexes() {
  const connection = getSessionMailConnection();
  if (indexesConnection === connection && indexesPromise) return indexesPromise;

  const { ProjectDomain, Project } = getProjectModels();
  indexesPromise = Promise.all([
    Project.collection.createIndex({ projectId: 1 }, { unique: true }),
    ProjectDomain.collection.createIndex({ normalizedName: 1 }, { unique: true }),
    ProjectDomain.collection.createIndex({ prefix: 1 }, { unique: true }),
  ]);

  try {
    await indexesPromise;
    indexesConnection = connection;
  } catch (error) {
    indexesPromise = null;
    indexesConnection = null;
    throw error;
  }
}
