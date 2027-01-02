import mongoose from "mongoose";
// import User from "../../models/User.js";
import User from "../models/User.js";
import InternshipGroup from "../models/InternshipGroup.js";
import Attendance from "../models/Attendance.js";
import { getSessionMailModels } from "../models/sessionMail/index.js";
import {
  getProjectModels,
  ensureProjectIndexes,
} from "../models/sessionMail/project.models.js";
import { enqueueSessionMail } from "../services/sessionMail/queue.service.js";

const DEFAULT_DOMAINS = [
  ["Frontend Development", "FEDI", "#2563eb"],
  ["Backend Development", "BEDI", "#7c3aed"],
  ["Data Analysis", "DASI", "#0891b2"],
  ["Full Stack Development", "FSDI", "#0f766e"],
  ["UI/UX Designer", "IUXD", "#db2777"],
  ["SEO", "SOEX", "#ca8a04"],
  ["Content Writing", "WCRI", "#ea580c"],
  ["Digital Marketing", "DLMI", "#4f46e5"],
];

const clean = (value) => String(value ?? "").trim();
const emailKey = (value) => clean(value).toLowerCase();

export function normalizeProjectDomain(value) {
  const normalized = clean(value)
    .replace(/\s+intern$/i, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-IN");
  const aliases = {
    "ui/ux design": "ui/ux designer",
    "data analytics": "data analysis",
  };
  return aliases[normalized] || normalized;
}

export function toDateOnly(value) {
  const date =
    value instanceof Date ? value : new Date(`${clean(value)}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime()))
    throw Object.assign(new Error("Enter a valid date."), { status: 400 });
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12),
  );
}

export function calculateProjectDeadline(assignedDate, durationDays) {
  const days = Number(durationDays);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw Object.assign(
      new Error("Project duration must be between 1 and 3650 days."),
      { status: 400 },
    );
  }
  const deadline = toDateOnly(assignedDate);
  deadline.setUTCDate(deadline.getUTCDate() + days);
  // Sunday is the only non-working-day exception: move it to Monday.
  if (deadline.getUTCDay() === 0)
    deadline.setUTCDate(deadline.getUTCDate() + 1);
  return deadline;
}

export async function ensureDefaultProjectDomains() {
  await ensureProjectIndexes();
  const { ProjectDomain } = getProjectModels();
  for (const [name, prefix, themeColor] of DEFAULT_DOMAINS) {
    const normalizedName = normalizeProjectDomain(name);
    await ProjectDomain.updateOne(
      { normalizedName },
      {
        $setOnInsert: {
          name,
          normalizedName,
          prefix,
          themeColor,
          isActive: true,
        },
      },
      { upsert: true },
    );
  }
  return ProjectDomain.find({ isActive: true }).sort({ name: 1 }).lean();
}

export async function ensureProjectMailTemplates() {
  const { EmailTemplate } = getSessionMailModels();
  const themes = [
    ["#176847", "#f3f8f4", "#ffffff", "#176847"],
    ["#2357a5", "#f1f6ff", "#ffffff", "#2357a5"],
    ["#8752a8", "#f8f3fc", "#ffffff", "#8752a8"],
    ["#b26a24", "#fff8ef", "#ffffff", "#a85b18"],
    ["#0d7181", "#eff9fa", "#ffffff", "#0d7181"],
  ];
  const make = (category, number, name, subject, fields, themeIndex) => {
    const [accentColor, backgroundColor, surfaceColor, buttonColor] =
      themes[themeIndex % themes.length];
    return {
      templateKey: `${category}_${number}`,
      category,
      displayName: name,
      subject,
      fields: {
        eyebrow: "VELOOP REWARDS · PROJECT OPERATIONS",
        heading: fields.heading,
        subheading: fields.subheading,
        paragraph: fields.paragraph,
        secondaryParagraph: fields.secondaryParagraph,
        ctaLabel: fields.ctaLabel || "Open Project Brief",
        ctaUrl: "{{projectLink}}",
        footer:
          fields.footer ||
          "Please follow the project instructions and submit your work before the deadline. VELoop Rewards · Internship Operations",
      },
      design: {
        layout: "project",
        accentColor,
        backgroundColor,
        surfaceColor,
        buttonColor,
        buttonTextColor: "#ffffff",
        fontFamily: "Nunito",
      },
      isActive: true,
    };
  };

  const templates = [
    ...[
      [
        "Project Assignment · Professional Brief",
        "A new project has been assigned to you, {{internName}}",
        "Hello {{internName}}, your next practical assignment is ready. Review the project brief, note the deadline and plan your work in manageable milestones.",
        "Use the project link below to open the brief. Your assignment details and programme policies are included for quick reference.",
      ],
      [
        "Project Assignment · Launch Notice",
        "Your VELoop project is ready — {{projectTitle}}",
        "We are pleased to share your next project assignment. This task is designed to help you apply your domain knowledge through practical work.",
        "Read the requirements carefully, keep track of your progress and contact the administration team if you need clarification.",
      ],
      [
        "Project Assignment · Milestone Edition",
        "Your next learning milestone: {{projectTitle}}",
        "Your project assignment is now available. Treat this as an opportunity to demonstrate planning, execution and clear communication.",
        "Check the project identifier and deadline before starting. Submit your completed work using the instructions in the project brief.",
      ],
      [
        "Project Assignment · Studio Brief",
        "Project brief assigned: {{projectId}}",
        "A new project brief has been prepared for you. The scope, reference link and delivery timeline are listed below.",
        "Please work within the assigned duration and share any blockers early so the team can guide you.",
      ],
      [
        "Project Assignment · Action Required",
        "Action required: review your new project assignment",
        "Your VELoop Rewards project assignment is ready. Please open the brief and review the expected deliverables.",
        "Your deadline is included below. Keep your work organised and communicate with the team if any requirement is unclear.",
      ],
    ].map((v, i) =>
      make(
        "project_assignment",
        i + 1,
        v[0],
        v[1],
        {
          heading: v[1],
          subheading: "A practical assignment for your internship journey",
          paragraph: v[2],
          secondaryParagraph: v[3],
        },
        i,
      ),
    ),
    ...[
      [
        "Project Resend · Updated Brief",
        "Your project assignment has been sent again — {{projectId}}",
        "Hello {{internName}}, as requested, we are sharing your existing project assignment again for convenient access.",
        "The project, assigned date, duration and deadline remain unchanged. Please use the same brief and complete the work within the original timeline.",
      ],
      [
        "Project Resend · Quick Access",
        "Quick access to your assigned project: {{projectTitle}}",
        "Here is another copy of your assigned project details so you can find the brief quickly.",
        "No changes have been made to your assignment. The original deadline and requirements still apply.",
      ],
      [
        "Project Resend · Reference Copy",
        "Project reference copy — {{projectId}}",
        "We are resending your project brief as a reference copy.",
        "Please continue with the same project and submit your work by the deadline already communicated.",
      ],
      [
        "Project Resend · Team Update",
        "Your VELoop project details are here again",
        "Your project details are being shared again to make sure you have the right project reference.",
        "The assignment has not been replaced or extended. Contact the team if you need help accessing the project link.",
      ],
      [
        "Project Resend · Assignment Reminder Copy",
        "Keep your project details handy — {{projectId}}",
        "This is another copy of your current project assignment.",
        "Please review the project brief and continue working toward the original deadline.",
      ],
    ].map((v, i) =>
      make(
        "project_resend",
        i + 1,
        v[0],
        v[1],
        {
          heading: v[1],
          subheading: "Your original project assignment remains unchanged",
          paragraph: v[2],
          secondaryParagraph: v[3],
          ctaLabel: "Reopen Project Brief",
        },
        i,
      ),
    ),
    ...[
      [
        "Project Reminder · Four-hour Check-in",
        "A quick check-in on {{projectTitle}}",
        "Hello {{internName}}, this is a friendly reminder about the project assigned to you earlier.",
        "Please review the brief, organise your next steps and keep the communicated deadline in mind.",
      ],
      [
        "Project Reminder · Stay on Track",
        "Keep your project moving: {{projectId}}",
        "Your project assignment is still active. A quick review of the requirements can help you stay on track.",
        "If you have started, continue documenting your progress. If you are blocked, use the assistance option below.",
      ],
      [
        "Project Reminder · Progress Nudge",
        "Your project progress matters — {{projectTitle}}",
        "We are checking in to help you stay connected with your assigned work.",
        "Your original project deadline remains {{deadline}}. Please plan your work accordingly.",
      ],
      [
        "Project Reminder · Action Point",
        "Reminder: review your VELoop project brief",
        "This is a reminder to revisit the project brief assigned to you.",
        "Check the deliverables and timeline. The same project link and assignment details are provided below.",
      ],
      [
        "Project Reminder · Keep Momentum",
        "Keep the momentum going on {{projectTitle}}",
        "A small, consistent step today can make your project easier to complete on time.",
        "Please keep working on your current assignment and ask for help early if you need clarification.",
      ],
    ].map((v, i) =>
      make(
        "project_reminder",
        i + 1,
        v[0],
        v[1],
        {
          heading: v[1],
          subheading: "A helpful reminder about your current assignment",
          paragraph: v[2],
          secondaryParagraph: v[3],
          ctaLabel: "Continue Project",
        },
        i,
      ),
    ),
  ];

  for (const template of templates) {
    await EmailTemplate.updateOne(
      { templateKey: template.templateKey },
      { $setOnInsert: template },
      { upsert: true },
    );
  }
  return EmailTemplate.find({
    category: {
      $in: ["project_assignment", "project_resend", "project_reminder"],
    },
  })
    .sort({ category: 1, templateKey: 1 })
    .lean();
}

async function nextTemplate(category) {
  const { EmailTemplate, Counter } = getSessionMailModels();
  await ensureProjectMailTemplates();
  const templates = await EmailTemplate.find({ category, isActive: true })
    .sort({ createdAt: 1, templateKey: 1 })
    .lean();
  if (!templates.length)
    throw Object.assign(
      new Error(
        `No active ${category.replaceAll("_", " ")} templates are available.`,
      ),
      { status: 409 },
    );
  const counter = await Counter.findOneAndUpdate(
    { _id: `project-template-rotation:${category}` },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  const index =
    (Math.max(1, Number(counter?.value || 1)) - 1) % templates.length;
  return templates[index];
}

function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(date);
}

function buildProjectTemplateData({ assignment, project, intern }) {
  return {
    internName: assignment.internName,
    internId: assignment.internId,
    internBadge: assignment.badge || "",
    domain: assignment.internDomain || assignment.domainName,
    groupName: assignment.groupName,
    groupCode: assignment.groupCode,
    attendancePercentage:
      assignment.attendancePercentage == null
        ? "—"
        : `${assignment.attendancePercentage}%`,
    projectTitle: assignment.projectTitle,
    projectId: assignment.projectId,
    projectDomain: assignment.domainName,
    projectDescription: assignment.projectDescription,
    projectLink: assignment.projectLink,
    duration: `${assignment.durationDays} days`,
    durationDays: assignment.durationDays,
    assignedDate: formatDate(assignment.assignedDate),
    deadline: formatDate(assignment.deadline),
    termsPolicyUrl: "https://www.veloopconsultancy.com/policies#terms",
    privacyPolicyUrl: "https://www.veloopconsultancy.com/policies#privacy",
    certificationPolicyUrl:
      "https://www.veloopconsultancy.com/policies#certification",
    stipendPolicyUrl: "https://www.veloopconsultancy.com/policies#stipend",
    supportEmail:
      process.env.SESSION_MAIL_SUPPORT_EMAIL ||
      "velooprewardsofficial@gmail.com",
  };
}

async function enqueueAssignmentMail(
  assignment,
  category,
  availableAt = new Date(),
) {
  const { ProjectAssignment } = getProjectModels();
  const template = await nextTemplate(category);
  const templateData = buildProjectTemplateData({ assignment });
  const result = await enqueueSessionMail({
    dedupeKey: `${category}:${assignment._id}:${category === "project_assignment" ? "initial" : category === "project_resend" ? Date.now() : "reminder"}`,
    eventType: category,
    templateKey: template.templateKey,
    internId: assignment.internObjectId || null,
    recipientEmail: assignment.internEmail,
    recipientName: assignment.internName,
    recipientBadge: assignment.badge,
    templateData: { ...templateData, assignmentId: String(assignment._id) },
    source: "admin",
    availableAt,
  });
  if (category === "project_assignment") {
    assignment.initialTemplateKey = template.templateKey;
    assignment.latestTemplateKey = template.templateKey;
    assignment.initialQueueId = result.queueItem?._id || null;
    assignment.latestQueueId = result.queueItem?._id || null;
    assignment.status = result.queueItem?.status === "sent" ? "sent" : "queued";
  } else {
    assignment.latestTemplateKey = template.templateKey;
    assignment.latestQueueId = result.queueItem?._id || null;
    if (category === "project_resend") {
      assignment.lastResentAt = new Date();
      assignment.resendCount = Number(assignment.resendCount || 0) + 1;
    }
  }
  await assignment.save();
  return { ...result, templateKey: template.templateKey };
}

async function assignmentSnapshot({
  intern,
  project,
  assignedDate,
  durationDays,
  source,
  groupBatchId = "",
  trackProjectUsage = true,
}) {
  const group = intern.group?._id ? intern.group : null;
  const groupId = group?._id || intern.group || null;
  const [groupDoc, attendanceRows] = await Promise.all([
    groupId
      ? InternshipGroup.findById(groupId)
          .select("name whatsappGroupCode")
          .lean()
      : null,
    Attendance.find({ intern: intern._id }).select("status").lean(),
  ]);
  const attended = attendanceRows.filter((row) =>
    ["approved", "admin_corrected_present"].includes(row.status),
  ).length;
  const counted = attendanceRows.filter((row) =>
    [
      "approved",
      "admin_corrected_present",
      "missed",
      "admin_corrected_absent",
      "rejected",
    ].includes(row.status),
  ).length;
  const deadline = calculateProjectDeadline(assignedDate, durationDays);
  const { ProjectAssignment } = getProjectModels();
  const assignment = await ProjectAssignment.create({
    project: project._id,
    projectId: project.projectId,
    projectTitle: project.title,
    projectDescription: project.description,
    projectLink: project.projectLink,
    domainId: project.domainId,
    domainName: project.domainName,
    domainPrefix: project.domainPrefix,
    internObjectId: intern._id,
    internId: intern.internId || "",
    internName: intern.name || intern.email,
    internEmail: emailKey(intern.email),
    badge: intern.badge || "",
    internDomain: intern.domain || "",
    groupId,
    groupName: groupDoc?.name || "",
    groupCode: groupDoc?.whatsappGroupCode || intern.whatsappGroupCode || "",
    attendancePercentage: counted
      ? Number(((attended / counted) * 100).toFixed(2))
      : 0,
    assignedDate: toDateOnly(assignedDate),
    durationDays: Number(durationDays),
    deadline,
    assignmentSource: source,
    groupBatchId,
    createdBy: intern._projectAssignedBy,
    initialTemplateKey: "pending",
    latestTemplateKey: "pending",
  });
  // Manual assignments increment usage here. Automatic allocation reserves the
  // sequential domain cursor and project usage before this snapshot.
  if (trackProjectUsage) {
    await getProjectModels().Project.updateOne(
      { _id: project._id },
      { $inc: { assignmentsCount: 1 } },
    );
  }
  return assignment;
}

async function chooseNextSequentialProject(domainId) {
  const { Project, ProjectDomain, ProjectAssignment } = getProjectModels();
  const allProjects = await Project.find({ domainId }).lean();
  const sortByProjectNumber = (left, right) => {
    const leftNumber = Number(String(left.projectId || "").match(/(\d+)$/)?.[1] || 0);
    const rightNumber = Number(String(right.projectId || "").match(/(\d+)$/)?.[1] || 0);
    return leftNumber - rightNumber || String(left.projectId).localeCompare(String(right.projectId));
  };
  allProjects.sort(sortByProjectNumber);
  const activeProjects = allProjects.filter((project) => project.isActive);
  if (!activeProjects.length) return null;

  // Compare-and-set the last project pointer. This keeps the allocation
  // sequence continuous for each domain, supports wraparound, and prevents
  // parallel Assign All / Assign Selected requests from reserving the same
  // project sequence position.
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const domainState = await ProjectDomain.findById(domainId)
      .select("lastAssignedProjectId")
      .lean();
    if (!domainState) return null;

    let previousProjectId = domainState.lastAssignedProjectId || null;

    // Existing domains do not have a pointer yet. Seed it from the most recent
    // assignment so the first automatic batch continues after prior manual or
    // automatic assignments instead of unexpectedly restarting at project 001.
    if (!previousProjectId) {
      const latestAssignment = await ProjectAssignment.findOne({ domainId })
        .sort({ createdAt: -1, _id: -1 })
        .select("projectId")
        .lean();
      if (latestAssignment?.projectId) {
        await ProjectDomain.updateOne(
          { _id: domainId, lastAssignedProjectId: null },
          { $set: { lastAssignedProjectId: latestAssignment.projectId } },
        );
        // Read the pointer again; another request may have initialized it.
        continue;
      }
    }

    let nextProject = activeProjects[0];
    if (previousProjectId) {
      const previousIndex = allProjects.findIndex(
        (project) => String(project.projectId) === String(previousProjectId),
      );
      if (previousIndex >= 0) {
        for (let step = 1; step <= allProjects.length; step += 1) {
          const candidate = allProjects[(previousIndex + step) % allProjects.length];
          if (candidate?.isActive) {
            nextProject = candidate;
            break;
          }
        }
      }
    }

    const pointerFilter = previousProjectId
      ? { _id: domainId, lastAssignedProjectId: previousProjectId }
      : { _id: domainId, lastAssignedProjectId: null };
    const reserved = await ProjectDomain.findOneAndUpdate(
      pointerFilter,
      { $set: { lastAssignedProjectId: nextProject.projectId } },
      { new: true },
    )
      .select("_id")
      .lean();

    if (!reserved) continue;

    await Project.updateOne(
      { _id: nextProject._id, isActive: true },
      { $inc: { assignmentsCount: 1 } },
    );
    return nextProject;
  }

  throw Object.assign(
    new Error("Could not reserve the next project in this domain sequence. Please retry the group assignment."),
    { status: 409, code: "PROJECT_SEQUENCE_CONFLICT" },
  );
}

// Snapshot + allocation variant for auto assignment: allocate count atomically first.
async function createAutoAssignment({
  intern,
  assignedDate,
  durationDays,
  source,
  groupBatchId,
}) {
  const { ProjectDomain } = getProjectModels();
  const normalized = normalizeProjectDomain(intern.domain);
  const domain = await ProjectDomain.findOne({
    normalizedName: normalized,
    isActive: true,
  }).lean();
  if (!domain)
    return {
      skipped: true,
      reason: `No project domain configured for ${intern.domain || "this intern"}.`,
    };
  const project = await chooseNextSequentialProject(domain._id);
  if (!project)
    return {
      skipped: true,
      reason: `No active projects are available for ${domain.name}.`,
    };
  let assignment = null;
  try {
    const nextIntern = {
      ...(intern.toObject?.() || intern),
      _projectAssignedBy: intern._projectAssignedBy,
    };
    assignment = await assignmentSnapshot({
      intern: nextIntern,
      project,
      assignedDate,
      durationDays: durationDays || project.durationDays,
      source,
      groupBatchId,
      trackProjectUsage: false,
    });
    const queued = await enqueueAssignmentMail(
      assignment,
      "project_assignment",
    );
    return { assignment, queued };
  } catch (error) {
    if (assignment) {
      assignment.status = "failed";
      assignment.lastError = error.message;
      await assignment.save();
    } else {
      // The project was reserved for this intern but no assignment snapshot
      // could be created. Release the count so the next intern can use it.
      await getProjectModels().Project.updateOne(
        { _id: project._id, assignmentsCount: { $gt: 0 } },
        { $inc: { assignmentsCount: -1 } },
      );
    }
    return { assignment, error: error.message };
  }
}

export async function createProjectAssignment({
  intern,
  project,
  assignedDate,
  durationDays,
  source = "manual",
  actorId,
}) {
  const { ProjectAssignment, ProjectDomain } = getProjectModels();
  const normalizedInternDomain = normalizeProjectDomain(intern.domain);
  const normalizedProjectDomain = normalizeProjectDomain(project.domainName);
  if (
    !normalizedInternDomain ||
    normalizedInternDomain !== normalizedProjectDomain
  ) {
    throw Object.assign(
      new Error(
        "The selected project's domain does not match the intern's domain.",
      ),
      { status: 400, code: "PROJECT_DOMAIN_MISMATCH" },
    );
  }
  const assignment = await assignmentSnapshot({
    intern: { ...(intern.toObject?.() || intern), _projectAssignedBy: actorId },
    project,
    assignedDate,
    durationDays,
    source,
  });
  try {
    await ProjectDomain.updateOne(
      { _id: project.domainId },
      { $set: { lastAssignedProjectId: project.projectId } },
    );
    const queued = await enqueueAssignmentMail(
      assignment,
      "project_assignment",
    );
    return { assignment, queued };
  } catch (error) {
    assignment.status = "failed";
    assignment.lastError = error.message;
    await assignment.save();
    throw error;
  }
}

export async function assignProjectsToGroup({
  groupId,
  mode,
  userIds = [],
  assignedDate,
  durationDays,
  actorId,
}) {
  const group = await InternshipGroup.findById(groupId).lean();
  if (!group)
    throw Object.assign(new Error("Internship group not found."), {
      status: 404,
    });
  const eligibleQuery = {
    role: "intern",
    group: new mongoose.Types.ObjectId(groupId),
    registrationComplete: true,
    status: "active",
    // Manually added accounts are not eligible for automatic project assignment.
    // Keep this server-side so Assign All and stale Assign Selected requests
    // both enforce the same eligibility rule.
    offerSentStatus: { $ne: "manual_admin_addition" },
  };
  if (mode === "selected") {
    const ids = [...new Set(userIds.map(String))];
    if (!ids.length || ids.some((id) => !mongoose.isValidObjectId(id))) {
      throw Object.assign(new Error("Select at least one active intern."), {
        status: 400,
      });
    }
    eligibleQuery._id = {
      $in: ids.map((id) => new mongoose.Types.ObjectId(id)),
    };
  } else if (mode !== "all") {
    throw Object.assign(new Error("Choose Assign All or Assign Selected."), {
      status: 400,
    });
  }
  const interns = await User.find(eligibleQuery)
    .select(
      "name email internId badge domain group registrationComplete offerSentStatus whatsappGroupCode",
    )
    .sort({ domain: 1, name: 1, _id: 1 })
    .lean();
  if (!interns.length)
    throw Object.assign(
      new Error("No eligible registered interns were found in this group."),
      { status: 400 },
    );
  if (
    mode === "selected" &&
    interns.length !== new Set(userIds.map(String)).size
  ) {
    throw Object.assign(
      new Error(
        "One or more selected interns are not eligible registered members of this group. Manually added accounts cannot receive automatic project assignments.",
      ),
      { status: 400 },
    );
  }
  const groupBatchId = new mongoose.Types.ObjectId().toString();
  const results = [];
  for (const intern of interns) {
    const result = await createAutoAssignment({
      intern: { ...intern, _projectAssignedBy: actorId },
      assignedDate,
      durationDays: Number(durationDays || 0) || null,
      source: mode === "all" ? "group_all" : "group_selected",
      groupBatchId,
    });
    results.push({
      internId: intern.internId,
      email: intern.email,
      name: intern.name,
      domain: intern.domain,
      ...result,
    });
  }
  return {
    group: {
      _id: String(group._id),
      name: group.name,
      groupCode: group.whatsappGroupCode || "",
    },
    total: interns.length,
    queued: results.filter((item) => item.queued?.created || item.queued)
      .length,
    skipped: results.filter((item) => item.skipped).length,
    failed: results.filter((item) => item.error).length,
    results,
  };
}

export async function scheduleProjectReminderAfterSend(
  queueItem,
  sentAt = new Date(),
) {
  const assignmentId = queueItem?.templateData?.assignmentId;
  if (!assignmentId || !mongoose.isValidObjectId(assignmentId)) return null;
  const { ProjectAssignment } = getProjectModels();
  const assignment = await ProjectAssignment.findOneAndUpdate(
    { _id: assignmentId, reminderEnqueuedAt: null },
    {
      $set: { reminderEnqueuedAt: new Date(sentAt), reminderStatus: "queued" },
    },
    { new: true },
  );
  if (!assignment) return null;
  const availableAt = new Date(new Date(sentAt).getTime() + 4 * 60 * 60 * 1000);
  try {
    const queued = await enqueueAssignmentMail(
      assignment,
      "project_reminder",
      availableAt,
    );
    assignment.reminderQueueId = queued.queueItem?._id || null;
    await assignment.save();
    return queued;
  } catch (error) {
    // Release the scheduling claim so a later worker tick can safely retry.
    // Keep the reminder status visible to admins while preventing duplicates.
    assignment.reminderEnqueuedAt = null;
    assignment.reminderQueueId = null;
    assignment.reminderStatus = "failed";
    assignment.lastError = `Reminder enqueue failed: ${error.message}`.slice(
      0,
      1000,
    );
    await assignment.save();
    throw error;
  }
}

export async function ensurePendingProjectReminders({ limit = 25 } = {}) {
  const { ProjectAssignment } = getProjectModels();
  const pending = await ProjectAssignment.find({
    status: "sent",
    sentAt: { $ne: null },
    reminderEnqueuedAt: null,
    reminderStatus: { $in: ["not_scheduled", "failed"] },
  })
    .sort({ sentAt: 1 })
    .limit(Math.max(1, Math.min(100, Number(limit) || 25)))
    .select("_id sentAt")
    .lean();

  const summary = { scanned: pending.length, scheduled: 0, failed: 0 };
  for (const assignment of pending) {
    try {
      const queued = await scheduleProjectReminderAfterSend(
        { templateData: { assignmentId: String(assignment._id) } },
        assignment.sentAt,
      );
      if (queued) summary.scheduled += 1;
    } catch (error) {
      summary.failed += 1;
      console.error("[ProjectAssignment] Reminder recovery failed:", {
        assignmentId: String(assignment._id),
        message: error?.message || String(error),
      });
    }
  }
  return summary;
}

export async function resendProjectAssignment(assignmentId) {
  const { ProjectAssignment } = getProjectModels();
  const assignment = await ProjectAssignment.findById(assignmentId);
  if (!assignment)
    throw Object.assign(new Error("Assigned project was not found."), {
      status: 404,
    });
  const result = await enqueueAssignmentMail(assignment, "project_resend");
  await assignment.save();
  return { assignment, result };
}

export async function findEligibleGroupInterns(groupId) {
  const interns = await User.find({
    role: "intern",
    group: groupId,
    registrationComplete: true,
    status: "active",
    // Only normally registered interns can appear in the picker.
    offerSentStatus: { $ne: "manual_admin_addition" },
  })
    .select("_id name email internId badge domain")
    .sort({ domain: 1, name: 1, _id: 1 })
    .lean();

  return interns;
}

export async function calculateAttendancePercentages(internObjectIds = []) {
  const rows = await Attendance.find({ intern: { $in: internObjectIds } })
    .select("intern status")
    .lean();
  const map = new Map();
  for (const row of rows) {
    const key = String(row.intern);
    const item = map.get(key) || { attended: 0, counted: 0 };
    if (["approved", "admin_corrected_present"].includes(row.status)) {
      item.attended += 1;
      item.counted += 1;
    } else if (
      ["missed", "admin_corrected_absent", "rejected"].includes(row.status)
    ) {
      item.counted += 1;
    }
    map.set(key, item);
  }
  return new Map(
    [...map.entries()].map(([key, value]) => [
      key,
      value.counted
        ? Number(((value.attended / value.counted) * 100).toFixed(2))
        : 0,
    ]),
  );
}
