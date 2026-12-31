import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  isSessionMailCEO,
  requireSessionMailPermission,
} from "../middleware/sessionMailAccess.js";
import { getProjectModels, ensureProjectIndexes } from "../models/sessionMail/project.models.js";
import { getSessionMailModels } from "../models/sessionMail/index.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  ensureDefaultProjectDomains,
  ensureProjectMailTemplates,
  normalizeProjectDomain,
  toDateOnly,
  calculateProjectDeadline,
  createProjectAssignment,
  assignProjectsToGroup,
  findEligibleGroupInterns,
  calculateAttendancePercentages,
  resendProjectAssignment,
} from "../services/projectAssigner.service.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const clean = (value) => String(value ?? "").trim();
const idIsValid = (value) => mongoose.isValidObjectId(String(value || ""));

function requireCEOOrPermission(permissionType) {
  return (req, res, next) => {
    if (isSessionMailCEO(req.user)) return next();
    return requireSessionMailPermission(permissionType)(req, res, next);
  };
}

function projectSummary(project) {
  return {
    ...project,
    domainId: String(project.domainId),
  };
}

// Initial view data. All catalogue data is read from SESSION_MONGODB_URI.
router.get(
  "/bootstrap",
  asyncHandler(async (req, res) => {
    await ensureDefaultProjectDomains();
    await ensureProjectMailTemplates();
    const { ProjectDomain, Project } = getProjectModels();
    const [domains, projects, assignmentCount, templates] = await Promise.all([
      ProjectDomain.find({ isActive: true }).sort({ name: 1 }).lean(),
      Project.find({}).sort({ createdAt: -1 }).lean(),
      getProjectModels().ProjectAssignment.countDocuments({}),
      getSessionMailModels().EmailTemplate.find({
        category: { $in: ["project_assignment", "project_resend", "project_reminder"] },
      }).select("templateKey category displayName subject isActive").sort({ category: 1, templateKey: 1 }).lean(),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({
      success: true,
      isCEO: isSessionMailCEO(req.user),
      domains,
      projects: projects.map(projectSummary),
      stats: {
        projectCount: projects.length,
        activeProjectCount: projects.filter((item) => item.isActive).length,
        assignmentCount,
        domainCount: domains.length,
      },
      templates,
    });
  }),
);

router.get(
  "/domains",
  asyncHandler(async (_req, res) => {
    await ensureDefaultProjectDomains();
    const { ProjectDomain } = getProjectModels();
    const domains = await ProjectDomain.find({}).sort({ name: 1 }).lean();
    res.json({ success: true, domains });
  }),
);

router.post(
  "/domains",
  requireCEOOrPermission("add_project"),
  asyncHandler(async (req, res) => {
    await ensureProjectIndexes();
    const { ProjectDomain } = getProjectModels();
    const name = clean(req.body?.name).replace(/\s+/g, " ");
    const prefix = clean(req.body?.prefix).toUpperCase();
    const themeColor = clean(req.body?.themeColor || "#176847");
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ success: false, message: "Domain name must contain 2–100 characters." });
    }
    if (!/^[A-Z]{2,6}$/.test(prefix)) {
      return res.status(400).json({ success: false, message: "Domain prefix must contain 2–6 uppercase letters." });
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(themeColor)) {
      return res.status(400).json({ success: false, message: "Choose a valid six-digit theme colour." });
    }
    try {
      const domain = await ProjectDomain.create({
        name,
        normalizedName: normalizeProjectDomain(name),
        prefix,
        themeColor,
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
      res.status(201).json({ success: true, domain, message: "Project domain created." });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, message: "That domain name or prefix is already in use." });
      throw error;
    }
  }),
);

router.patch(
  "/domains/:domainId",
  requireCEOOrPermission("edit_project"),
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.domainId)) return res.status(400).json({ success: false, message: "Invalid domain ID." });
    const { ProjectDomain } = getProjectModels();
    const domain = await ProjectDomain.findById(req.params.domainId);
    if (!domain) return res.status(404).json({ success: false, message: "Domain not found." });
    if (req.body?.name !== undefined) {
      const name = clean(req.body.name).replace(/\s+/g, " ");
      if (name.length < 2 || name.length > 100) return res.status(400).json({ success: false, message: "Invalid domain name." });
      domain.name = name;
      domain.normalizedName = normalizeProjectDomain(name);
    }
    if (req.body?.prefix !== undefined) {
      const prefix = clean(req.body.prefix).toUpperCase();
      if (!/^[A-Z]{2,6}$/.test(prefix)) return res.status(400).json({ success: false, message: "Domain prefix must contain 2–6 uppercase letters." });
      domain.prefix = prefix;
    }
    if (req.body?.themeColor !== undefined) {
      const color = clean(req.body.themeColor);
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return res.status(400).json({ success: false, message: "Invalid theme colour." });
      domain.themeColor = color;
    }
    if (req.body?.isActive !== undefined) domain.isActive = Boolean(req.body.isActive);
    domain.updatedBy = req.user._id;
    try {
      await domain.save();
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, message: "That domain name or prefix is already in use." });
      throw error;
    }
    res.json({ success: true, domain, message: "Domain updated." });
  }),
);

router.get(
  "/next-project-id",
  asyncHandler(async (req, res) => {
    const domainId = clean(req.query.domainId);
    if (!idIsValid(domainId)) return res.status(400).json({ success: false, message: "Select a valid domain." });
    const { ProjectDomain, Project } = getProjectModels();
    const domain = await ProjectDomain.findById(domainId).lean();
    if (!domain) return res.status(404).json({ success: false, message: "Domain not found." });
    const existing = await Project.find({ domainId }).select("projectId").lean();
    let max = 0;
    const pattern = new RegExp(`^${domain.prefix}(\\d+)$`, "i");
    for (const item of existing) {
      const match = item.projectId.match(pattern);
      if (match) max = Math.max(max, Number(match[1]) || 0);
    }
    res.json({ success: true, prefix: domain.prefix, projectId: `${domain.prefix}${String(max + 1).padStart(3, "0")}` });
  }),
);

router.post(
  "/projects",
  requireCEOOrPermission("add_project"),
  asyncHandler(async (req, res) => {
    await ensureProjectIndexes();
    const { Project, ProjectDomain } = getProjectModels();
    const title = clean(req.body?.title);
    const description = clean(req.body?.description);
    const domain = await ProjectDomain.findById(req.body?.domainId).lean();
    const projectId = clean(req.body?.projectId).toUpperCase();
    const projectLink = clean(req.body?.projectLink);
    const durationDays = Number(req.body?.durationDays);
    const assignedDate = toDateOnly(req.body?.assignedDate || new Date());
    if (!domain || !domain.isActive) return res.status(400).json({ success: false, message: "Select an active project domain." });
    if (title.length < 3 || title.length > 180) return res.status(400).json({ success: false, message: "Project title must contain 3–180 characters." });
    if (description.length < 10 || description.length > 12000) return res.status(400).json({ success: false, message: "Project description must contain 10–12,000 characters." });
    if (!new RegExp(`^${domain.prefix}\\d{3,8}$`).test(projectId)) return res.status(400).json({ success: false, message: `Project ID must begin with ${domain.prefix} followed by at least three digits.` });
    try {
      const parsed = new URL(projectLink);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error("bad protocol");
    } catch {
      return res.status(400).json({ success: false, message: "Enter a valid HTTP or HTTPS project link." });
    }
    const deadline = calculateProjectDeadline(assignedDate, durationDays);
    try {
      const project = await Project.create({
        projectId,
        title,
        description,
        domainId: domain._id,
        domainName: domain.name,
        domainPrefix: domain.prefix,
        projectLink,
        durationDays,
        assignedDate,
        createdBy: req.user._id,
      });
      return res.status(201).json({ success: true, project, deadline, message: "Project added successfully." });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, message: "This Project ID is already in use. Choose another unique ID." });
      throw error;
    }
  }),
);

router.patch(
  "/projects/:projectId",
  requireCEOOrPermission("edit_project"),
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project record ID." });
    const { Project, ProjectDomain } = getProjectModels();
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const body = req.body || {};
    if (body.title !== undefined) project.title = clean(body.title);
    if (body.description !== undefined) project.description = clean(body.description);
    if (body.projectLink !== undefined) project.projectLink = clean(body.projectLink);
    if (body.durationDays !== undefined) project.durationDays = Number(body.durationDays);
    if (body.assignedDate !== undefined) project.assignedDate = toDateOnly(body.assignedDate);
    if (body.isActive !== undefined) project.isActive = Boolean(body.isActive);
    if (body.domainId !== undefined && String(body.domainId) !== String(project.domainId)) {
      const domain = await ProjectDomain.findById(body.domainId).lean();
      if (!domain) return res.status(400).json({ success: false, message: "Select a valid domain." });
      const suffix = project.projectId.replace(new RegExp(`^${project.domainPrefix}`, "i"), "");
      project.domainId = domain._id;
      project.domainName = domain.name;
      project.domainPrefix = domain.prefix;
      project.projectId = `${domain.prefix}${suffix}`;
    }
    if (body.projectId !== undefined) project.projectId = clean(body.projectId).toUpperCase();
    if (project.title.length < 3 || project.description.length < 10 || project.durationDays < 1 || project.durationDays > 3650) {
      return res.status(400).json({ success: false, message: "Review the project title, description and duration." });
    }
    if (!new RegExp(`^${project.domainPrefix}\\d{3,8}$`).test(project.projectId)) return res.status(400).json({ success: false, message: `Project ID must begin with ${project.domainPrefix}.` });
    try {
      await project.save();
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, message: "That Project ID is already in use." });
      throw error;
    }
    res.json({ success: true, project, message: "Project updated successfully." });
  }),
);

router.get(
  "/projects",
  asyncHandler(async (req, res) => {
    const { Project } = getProjectModels();
    const query = {};
    if (req.query.domainId && idIsValid(req.query.domainId)) query.domainId = req.query.domainId;
    if (req.query.active === "true") query.isActive = true;
    const projects = await Project.find(query).sort({ domainName: 1, projectId: 1 }).lean();
    res.json({ success: true, projects: projects.map(projectSummary) });
  }),
);

router.get(
  "/assignments/eligible/:groupId",
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.groupId)) return res.status(400).json({ success: false, message: "Invalid group ID." });
    const interns = await findEligibleGroupInterns(req.params.groupId);
    res.json({ success: true, interns, total: interns.length });
  }),
);

router.post(
  "/assignments/manual",
  requireCEOOrPermission("assign_project"),
  asyncHandler(async (req, res) => {
    const email = clean(req.body?.email).toLowerCase();
    const intern = await User.findOne({ email, role: "intern", registrationComplete: true, status: "active", offerSentStatus: { $ne: "manual_admin_addition" } }).select("name email internId badge domain group whatsappGroupCode").lean();
    if (!intern) return res.status(404).json({ success: false, message: "No eligible registered intern was found for this email address. Added-tag/manual accounts are excluded." });
    if (!idIsValid(req.body?.projectId)) return res.status(400).json({ success: false, message: "Select a valid project." });
    const { Project } = getProjectModels();
    const project = await Project.findById(req.body.projectId).lean();
    if (!project || !project.isActive) return res.status(404).json({ success: false, message: "Active project not found." });
    const result = await createProjectAssignment({ intern, project, assignedDate: req.body?.assignedDate || new Date(), durationDays: req.body?.durationDays || project.durationDays, source: "manual", actorId: req.user._id });
    res.status(201).json({ success: true, assignment: result.assignment, queue: result.queued, message: "Project assignment added to the Session Mail queue." });
  }),
);

router.post(
  "/assignments/group/:groupId",
  requireCEOOrPermission("assign_project"),
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.groupId)) return res.status(400).json({ success: false, message: "Invalid group ID." });
    const result = await assignProjectsToGroup({
      groupId: req.params.groupId,
      mode: req.body?.mode,
      userIds: Array.isArray(req.body?.userIds) ? req.body.userIds : [],
      assignedDate: req.body?.assignedDate || new Date(),
      durationDays: req.body?.durationDays,
      actorId: req.user._id,
    });
    res.status(201).json({ success: true, result, message: `${result.queued} project email(s) queued; ${result.skipped} skipped; ${result.failed} failed.` });
  }),
);

router.post(
  "/assignments/:assignmentId/resend",
  requireCEOOrPermission("assign_project"),
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.assignmentId)) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
    const result = await resendProjectAssignment(req.params.assignmentId);
    res.json({ success: true, assignment: result.assignment, queue: result.result, message: "The same project assignment has been queued again." });
  }),
);

router.get(
  "/assignments",
  asyncHandler(async (req, res) => {
    const { ProjectAssignment } = getProjectModels();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(req.query.limit, 10) || 15));
    const search = clean(req.query.search).slice(0, 100);
    const query = {};
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [
        { internName: regex },
        { internEmail: regex },
        { internId: regex },
        { projectTitle: regex },
        { projectId: regex },
      ];
    }
    const [assignments, total] = await Promise.all([
      ProjectAssignment.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      ProjectAssignment.countDocuments(query),
    ]);
    const userIds = assignments.map((item) => item.internObjectId).filter(Boolean);
    const users = userIds.length ? await User.find({ _id: { $in: userIds } }).select("name email internId badge domain group whatsappGroupCode").populate("group", "name whatsappGroupCode").lean() : [];
    const userMap = new Map(users.map((user) => [String(user._id), user]));
    const percentages = await calculateAttendancePercentages(userIds);
    const items = assignments.map((assignment) => {
      const current = assignment.internObjectId ? userMap.get(String(assignment.internObjectId)) : null;
      return {
        ...assignment,
        internName: current?.name || assignment.internName,
        internEmail: current?.email || assignment.internEmail,
        internId: current?.internId || assignment.internId,
        badge: current?.badge || assignment.badge,
        internDomain: current?.domain || assignment.internDomain,
        groupName: current?.group?.name || assignment.groupName,
        groupCode: current?.group?.whatsappGroupCode || assignment.groupCode,
        attendancePercentage: current ? percentages.get(String(current._id)) ?? assignment.attendancePercentage : assignment.attendancePercentage,
      };
    });
    res.set("Cache-Control", "no-store");
    res.json({ success: true, assignments: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  }),
);

router.get(
  "/assignments/:assignmentId",
  asyncHandler(async (req, res) => {
    if (!idIsValid(req.params.assignmentId)) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
    const { ProjectAssignment } = getProjectModels();
    const assignment = await ProjectAssignment.findById(req.params.assignmentId).lean();
    if (!assignment) return res.status(404).json({ success: false, message: "Project assignment not found." });
    let intern = null;
    if (assignment.internObjectId) {
      intern = await User.findById(assignment.internObjectId).select("name email internId badge domain group whatsappGroupCode").populate("group", "name whatsappGroupCode").lean();
    }
    const percentages = intern ? await calculateAttendancePercentages([intern._id]) : new Map();
    res.json({ success: true, assignment: {
      ...assignment,
      internName: intern?.name || assignment.internName,
      internEmail: intern?.email || assignment.internEmail,
      internId: intern?.internId || assignment.internId,
      badge: intern?.badge || assignment.badge,
      internDomain: intern?.domain || assignment.internDomain,
      groupName: intern?.group?.name || assignment.groupName,
      groupCode: intern?.group?.whatsappGroupCode || assignment.groupCode,
      attendancePercentage: intern ? percentages.get(String(intern._id)) ?? assignment.attendancePercentage : assignment.attendancePercentage,
    } });
  }),
);

export default router;
