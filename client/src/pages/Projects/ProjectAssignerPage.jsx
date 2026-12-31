import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight, BriefcaseBusiness, CalendarDays, Check, ChevronDown,
  ChevronLeft, ChevronRight, ClipboardList, Clock3, Edit3, ExternalLink,
  Filter, FolderKanban, Layers3, Mail, Plus, RefreshCw, Search, Send,
  ShieldCheck, Sparkles, Tag, Trash2, Users, X,
} from "lucide-react";
import { api } from "../../api/client.js";
import InternName from "../../components/ui/InternName.jsx";
import styles from "./ProjectAssignerPage.module.css";

const SECTIONS = [
  ["add", "Add Project", Plus],
  ["view", "View Project", FolderKanban],
  ["edit", "Edit Project", Edit3],
  ["assign", "Assign Project", Send],
  ["assigned", "View Assigned Projects", ClipboardList],
  ["domains", "Add Domain", Layers3],
];

const todayIST = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const formatDate = (value) => value
  ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value))
  : "—";

const deadlineFor = (dateValue, daysValue) => {
  if (!dateValue || !daysValue) return "";
  const date = new Date(`${dateValue}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + Number(daysValue));
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const EMPTY_PROJECT = () => ({
  title: "", description: "", assignedDate: todayIST(), domainId: "",
  projectId: "", projectLink: "", durationDays: 14,
});

const EMPTY_ASSIGNMENT = () => ({
  email: "", domainId: "", projectId: "", assignedDate: todayIST(), durationDays: "",
});

function Modal({ open, title, description, onClose, children, footer, size = "md" }) {
  useEffect(() => {
    if (!open) return undefined;
    const oldBody = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => event.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = oldBody;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className={styles.modalBackdrop} onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <section className={`${styles.modalDialog} ${styles[`modal${size.toUpperCase()}`]}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.modalHeader}>
          <div><h2>{title}</h2>{description ? <p>{description}</p> : null}</div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close modal"><X size={18} /></button>
        </header>
        <div className={styles.modalBody}>{children}</div>
        {footer ? <footer className={styles.modalFooter}>{footer}</footer> : null}
      </section>
    </div>,
    document.body,
  );
}

function Field({ label, children, hint }) {
  return <label className={styles.field}><span>{label}</span>{children}{hint ? <small>{hint}</small> : null}</label>;
}

function StatusPill({ status }) {
  const normalized = String(status || "queued").toLowerCase();
  return <span className={`${styles.statusPill} ${styles[`status_${normalized}`] || ""}`}>{normalized.replaceAll("_", " ")}</span>;
}

function SkeletonBlock({ className = "" }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl bg-slate-200/80 ${className}`} />;
}

function ProjectSectionSkeleton({ section }) {
  const field = (key) => <div key={key} className="space-y-2"><SkeletonBlock className="h-3 w-24" /><SkeletonBlock className="h-11 w-full rounded-lg bg-slate-100" /></div>;
  const rows = (count = 5) => Array.from({ length: count }, (_, index) => (
    <div key={index} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0">
      <SkeletonBlock className="h-9 w-9 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2"><SkeletonBlock className="h-3 w-44 max-w-full" /><SkeletonBlock className="h-2.5 w-64 max-w-full bg-slate-100" /></div>
      <SkeletonBlock className="h-7 w-20 rounded-full bg-slate-100" />
    </div>
  ));
  const header = (
    <header className="space-y-3">
      <SkeletonBlock className="h-3 w-36" />
      <SkeletonBlock className="h-8 w-64 max-w-full" />
      <SkeletonBlock className="h-3 w-[min(520px,85%)]" />
    </header>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-3 sm:p-6" role="status" aria-live="polite" aria-busy="true" aria-label={`Loading ${section} project section`}>
      <section className="relative overflow-hidden rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7">
        {header}
        <div className="mt-5 flex flex-wrap gap-2"><SkeletonBlock className="h-7 w-28 rounded-full" /><SkeletonBlock className="h-7 w-24 rounded-full" /><SkeletonBlock className="h-7 w-32 rounded-full" /></div>
      </section>
      {section === "add" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-6 space-y-2"><SkeletonBlock className="h-5 w-52" /><SkeletonBlock className="h-3 w-80 max-w-full" /></div>
          <div className="grid gap-5 md:grid-cols-2">{["title", "date", "domain", "project-id", "link", "duration", "description"].map(field)}</div>
          <div className="mt-6 flex justify-end"><SkeletonBlock className="h-11 w-40" /></div>
        </section>
      ) : null}
      {section === "view" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">{[1, 2, 3].map((item) => <SkeletonBlock key={item} className="h-24 rounded-2xl" />)}</div>
          <div className="flex flex-wrap gap-3"><SkeletonBlock className="h-11 w-64" /><SkeletonBlock className="h-11 w-44" /></div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><SkeletonBlock className="h-3 w-28" /><SkeletonBlock className="h-6 w-3/4" /><SkeletonBlock className="h-3 w-full bg-slate-100" /><SkeletonBlock className="h-3 w-5/6 bg-slate-100" /><div className="pt-2"><SkeletonBlock className="h-10 w-full" /></div></div>)}</div>
        </>
      ) : null}
      {section === "edit" ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(260px,.8fr)_minmax(0,1.4fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><SkeletonBlock className="mb-5 h-5 w-40" />{rows(7)}</section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><SkeletonBlock className="mb-6 h-5 w-52" /><div className="grid gap-4 md:grid-cols-2">{["title", "project-id", "domain", "date", "duration", "link", "description"].map(field)}</div><SkeletonBlock className="mt-6 h-11 w-40" /></section>
        </div>
      ) : null}
      {section === "assign" ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><SkeletonBlock className="mb-2 h-5 w-56" /><SkeletonBlock className="mb-6 h-3 w-80 max-w-full bg-slate-100" /><div className="grid gap-4 md:grid-cols-2">{["email", "domain", "project", "date", "duration"].map(field)}</div><SkeletonBlock className="mt-6 h-11 w-44" /></section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><SkeletonBlock className="mb-5 h-5 w-40" />{rows(4)}</section>
        </div>
      ) : null}
      {section === "assigned" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="mb-5 flex flex-wrap justify-between gap-3"><SkeletonBlock className="h-6 w-52" /><SkeletonBlock className="h-10 w-64" /></div><div className="space-y-1">{rows(8)}</div><div className="mt-5 flex justify-end gap-2"><SkeletonBlock className="h-9 w-24" /><SkeletonBlock className="h-9 w-24" /></div></section>
      ) : null}
      {section === "domains" ? (
        <div className="grid gap-5 lg:grid-cols-2"><section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><SkeletonBlock className="mb-6 h-5 w-48" /><div className="space-y-5">{["domain", "prefix", "theme"].map(field)}</div><SkeletonBlock className="mt-6 h-11 w-36" /></section><section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><SkeletonBlock className="mb-5 h-5 w-48" />{rows(6)}</section></div>
      ) : null}
      <span className="sr-only">Loading project section</span>
    </div>
  );
}

export default function ProjectAssignerPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const section = location.pathname.split("/").filter(Boolean).at(-1) || "add";
  const activeSection = SECTIONS.some(([key]) => key === section) ? section : "add";

  const [bootstrap, setBootstrap] = useState({ domains: [], projects: [], stats: {}, templates: [], permissions: [], isCEO: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [domainFilter, setDomainFilter] = useState("all");
  const [projectSearch, setProjectSearch] = useState("");
  const [selectedProject, setSelectedProject] = useState(null);
  const [projectForm, setProjectForm] = useState(EMPTY_PROJECT);
  const [editForm, setEditForm] = useState(null);
  const [domainForm, setDomainForm] = useState({ name: "", prefix: "", themeColor: "#2563eb" });
  const [assignmentForm, setAssignmentForm] = useState(EMPTY_ASSIGNMENT);
  const [confirmAssign, setConfirmAssign] = useState(false);
  const [resendConfirmation, setResendConfirmation] = useState(null);
  const [breakdown, setBreakdown] = useState(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [assignments, setAssignments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });

  const loadBootstrap = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const result = await api("/projects/bootstrap");
      const permissions = await api("/session-mails/overview").catch(() => ({ permissions: [] }));
      setBootstrap({ ...result, permissions: permissions.permissions || [] });
    } catch (cause) {
      setError(cause.message || "Unable to load Project Assigner.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadAssignments = useCallback(async () => {
    if (activeSection !== "assigned") return;
    try {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      if (search.trim()) params.set("search", search.trim());
      const result = await api(`/projects/assignments?${params.toString()}`);
      setAssignments(result.assignments || []);
      setPagination(result.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
    } catch (cause) {
      setError(cause.message || "Unable to load assigned projects.");
    }
  }, [activeSection, page, search]);

  useEffect(() => { loadBootstrap(); }, [loadBootstrap]);
  useEffect(() => { loadAssignments(); }, [loadAssignments]);

  const isCEO = bootstrap.isCEO === true;
  const activeGrants = (bootstrap.permissions || []).filter((item) => new Date(item.expiresAt).getTime() > Date.now());
  const hasPermission = (type) => isCEO || activeGrants.some((item) => item.permissionType === type);
  const canAdd = hasPermission("add_project");
  const canEdit = hasPermission("edit_project");
  const canAssign = hasPermission("assign_project");
  const canEditTemplates = hasPermission("edit_project_templates");

  const domains = bootstrap.domains || [];
  const projects = bootstrap.projects || [];
  const activeProjects = projects.filter((item) => item.isActive);

  const selectedProjectDomain = domains.find((item) => String(item._id) === projectForm.domainId);
  const projectIdSuffix = selectedProjectDomain && projectForm.projectId.toUpperCase().startsWith(selectedProjectDomain.prefix.toUpperCase())
    ? projectForm.projectId.slice(selectedProjectDomain.prefix.length)
    : projectForm.projectId.replace(/^[A-Z]{2,6}/i, "");
  const selectedAssignmentDomain = domains.find((item) => String(item._id) === assignmentForm.domainId);
  const compatibleProjects = activeProjects.filter((item) => String(item.domainId) === String(assignmentForm.domainId));
  const selectedAssignmentProject = compatibleProjects.find((item) => String(item._id) === assignmentForm.projectId);
  const assignmentDeadline = deadlineFor(assignmentForm.assignedDate, assignmentForm.durationDays || selectedAssignmentProject?.durationDays);

  const filteredProjects = useMemo(() => projects.filter((project) => {
    const matchesDomain = domainFilter === "all" || String(project.domainId) === domainFilter;
    const term = projectSearch.trim().toLowerCase();
    const matchesSearch = !term || [project.title, project.projectId, project.domainName, project.description].some((value) => String(value || "").toLowerCase().includes(term));
    return matchesDomain && matchesSearch;
  }), [projects, domainFilter, projectSearch]);

  const updateProjectForm = (key, value) => setProjectForm((previous) => ({ ...previous, [key]: value }));
  const updateAssignmentForm = (key, value) => setAssignmentForm((previous) => ({ ...previous, [key]: value }));

  const suggestProjectId = async (domainId) => {
    if (!domainId) {
      updateProjectForm("projectId", "");
      return;
    }
    try {
      const result = await api(`/projects/next-project-id?domainId=${encodeURIComponent(domainId)}`);
      updateProjectForm("projectId", result.projectId || "");
    } catch (cause) {
      setError(cause.message || "Could not generate a project ID.");
    }
  };

  const createProject = async (event) => {
    event.preventDefault();
    if (!canAdd) return setError("You need active Add Projects & Domains permission from the CEO.");
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await api("/projects/projects", { method: "POST", body: projectForm });
      setNotice(result.message || "Project added.");
      setProjectForm(EMPTY_PROJECT());
      await loadBootstrap(true);
    } catch (cause) { setError(cause.message || "Project could not be added."); }
    finally { setWorking(false); }
  };

  const saveProject = async (event) => {
    event.preventDefault();
    if (!editForm?._id || !canEdit) return;
    setWorking(true); setError(""); setNotice("");
    try {
      const { _id, ...payload } = editForm;
      const result = await api(`/projects/projects/${_id}`, { method: "PATCH", body: payload });
      setNotice(result.message || "Project updated.");
      setEditForm(null);
      await loadBootstrap(true);
    } catch (cause) { setError(cause.message || "Project could not be updated."); }
    finally { setWorking(false); }
  };

  const createDomain = async (event) => {
    event.preventDefault();
    if (!canAdd) return setError("You need active Add Projects & Domains permission from the CEO.");
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await api("/projects/domains", { method: "POST", body: domainForm });
      setNotice(result.message || "Domain created.");
      setDomainForm({ name: "", prefix: "", themeColor: "#2563eb" });
      await loadBootstrap(true);
    } catch (cause) { setError(cause.message || "Domain could not be created."); }
    finally { setWorking(false); }
  };

  const submitManualAssignment = async () => {
    if (!canAssign) return setError("You need active Assign & Resend Projects permission from the CEO.");
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await api("/projects/assignments/manual", { method: "POST", body: assignmentForm });
      setNotice(result.message || "Project email added to the queue.");
      setConfirmAssign(false);
      setAssignmentForm(EMPTY_ASSIGNMENT());
    } catch (cause) { setError(cause.message || "Project assignment failed."); }
    finally { setWorking(false); }
  };

  const resendAssignment = (assignment) => {
    if (!canAssign) return setError("You need active Assign & Resend Projects permission from the CEO.");
    setResendConfirmation(assignment);
  };

  const confirmResendAssignment = async () => {
    if (!resendConfirmation || !canAssign) return;
    setWorking(true); setError("");
    try {
      const result = await api(`/projects/assignments/${resendConfirmation._id}/resend`, { method: "POST", body: {} });
      setNotice(result.message || "Resend added to the queue.");
      setResendConfirmation(null);
      await loadAssignments();
    } catch (cause) { setError(cause.message || "Could not resend project."); }
    finally { setWorking(false); }
  };

  const openBreakdown = async (assignment) => {
    try {
      const result = await api(`/projects/assignments/${assignment._id}`);
      setBreakdown(result.assignment);
    } catch (cause) { setError(cause.message || "Could not load assignment details."); }
  };

  const sectionLabel = SECTIONS.find(([key]) => key === activeSection)?.[1] || "Project Assigner";

  if (loading) {
    return <ProjectSectionSkeleton section={activeSection} />;
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      <header className={styles.hero}>
        <div className="relative z-10">
          <span className={styles.heroEyebrow}><Sparkles size={13}/> VELoop · PROJECT OPERATIONS</span>
          <h1>Project <span>Assigner</span></h1>
          <p>Build project briefs, allocate domain-matched work and manage every assignment from one workspace.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className={styles.heroChip}><FolderKanban size={13}/> {bootstrap.stats?.projectCount || 0} projects</span>
            <span className={styles.heroChip}><Layers3 size={13}/> {domains.length} domains</span>
            <span className={styles.heroChip}><Users size={13}/> {bootstrap.stats?.assignmentCount || 0} assignments</span>
          </div>
        </div>
        <div className={styles.heroOrb}><BriefcaseBusiness size={48}/></div>
      </header>

      <nav className={styles.sectionNav} aria-label="Project Assigner sections">
        {SECTIONS.map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => { navigate(`/admin/projects/${key}`); setError(""); setNotice(""); }} className={`${styles.sectionTab} ${activeSection === key ? styles.sectionTabActive : ""}`}>
            <Icon size={16}/><span>{label}</span>
          </button>
        ))}
      </nav>

      {(error || notice) ? <div className={`${styles.feedback} ${error ? styles.feedbackError : styles.feedbackSuccess}`} role={error ? "alert" : "status"}>{error || notice}<button type="button" onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss"><X size={15}/></button></div> : null}

      <div className={styles.sectionHeader}>
        <div><span>PROJECT WORKSPACE</span><h2>{sectionLabel}</h2><p>{activeSection === "add" ? "Create a reusable brief with a domain-specific identifier." : activeSection === "view" ? "Browse the project catalogue and filter by domain." : activeSection === "edit" ? "Update existing briefs and control their availability." : activeSection === "assign" ? "Send a domain-matched project to a registered intern." : activeSection === "assigned" ? "Search, inspect and resend previously assigned projects." : "Configure domain prefixes and visual identity."}</p></div>
        <button type="button" className={styles.refreshButton} onClick={() => { loadBootstrap(true); loadAssignments(); }} disabled={refreshing}><RefreshCw size={14} className={refreshing ? styles.spin : ""}/> Refresh</button>
      </div>

      {activeSection === "add" ? (
        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h3>New project brief</h3><p>Project IDs are unique and start from 001 for each domain.</p></div><span className={styles.stepMark}>01 / CREATE</span></div>
          {!canAdd ? <div className={styles.permissionNotice}><ShieldCheck size={17}/> Only the CEO or an admin with an active 120-minute Add Projects & Domains permission can create a project.</div> : null}
          <form onSubmit={createProject} className="grid gap-4 md:grid-cols-2">
            <Field label="Project title"><input required maxLength={180} className={styles.input} value={projectForm.title} onChange={(e) => updateProjectForm("title", e.target.value)} placeholder="e.g. Responsive Product Landing Page"/></Field>
            <Field label="Domain"><select required className={styles.input} value={projectForm.domainId} onChange={(e) => { updateProjectForm("domainId", e.target.value); suggestProjectId(e.target.value); }}><option value="">Select project domain</option>{domains.filter((d) => d.isActive).map((d) => <option key={d._id} value={d._id}>{d.name} · {d.prefix}</option>)}</select></Field>
            <Field label="Project ID" hint="The domain prefix is locked. Edit only the numeric sequence; the full Project ID must remain unique.">
              <div className="flex min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-emerald-500 focus-within:ring-4 focus-within:ring-emerald-100">
                <span className="inline-flex min-w-16 items-center justify-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-extrabold tracking-wide text-emerald-800">{selectedProjectDomain?.prefix || "PREFIX"}</span>
                <input required inputMode="numeric" pattern="[0-9]{3,8}" className="min-w-0 flex-1 border-0 bg-transparent px-3 text-sm font-bold text-slate-900 outline-none focus:ring-0" value={projectIdSuffix} onChange={(e) => updateProjectForm("projectId", `${selectedProjectDomain?.prefix || ""}${e.target.value.replace(/\D/g, "").slice(0, 8)}`)} placeholder="001" disabled={!selectedProjectDomain} />
              </div>
            </Field>
            <Field label="Project assigned date"><input required type="date" className={styles.input} value={projectForm.assignedDate} onChange={(e) => updateProjectForm("assignedDate", e.target.value)}/></Field>
            <Field label="Project link"><input required type="url" className={styles.input} value={projectForm.projectLink} onChange={(e) => updateProjectForm("projectLink", e.target.value)} placeholder="https://..."/></Field>
            <Field label="Project duration (days)"><input required type="number" min="1" max="3650" className={styles.input} value={projectForm.durationDays} onChange={(e) => updateProjectForm("durationDays", e.target.value)}/></Field>
            <div className="md:col-span-2"><Field label="Project brief / instructions"><textarea required minLength={10} maxLength={12000} rows={6} className={styles.textarea} value={projectForm.description} onChange={(e) => updateProjectForm("description", e.target.value)} placeholder="Explain the objective, expected deliverables, key requirements and submission instructions..."/></Field></div>
            <div className={styles.formFooter}><p><ShieldCheck size={15}/> Project information is stored in the Session Mail database.</p><button className={styles.primaryButton} disabled={working || !canAdd}><Plus size={16}/>{working ? "Adding project…" : "Add project"}</button></div>
          </form>
        </section>
      ) : null}

      {activeSection === "view" ? (
        <section className="space-y-4">
          <div className={styles.filtersRow}><div className={styles.searchField}><Search size={16}/><input value={projectSearch} onChange={(e) => setProjectSearch(e.target.value)} placeholder="Search project title, ID or description"/></div><div className={styles.selectField}><Filter size={15}/><select value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)}><option value="all">All domains</option>{domains.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></div></div>
          <div className={styles.projectGrid}>
            {filteredProjects.map((project) => (
              <article key={project._id} className={styles.projectCard} style={{ "--domain-color": domains.find((item) => String(item._id) === String(project.domainId))?.themeColor || "#176847" }}>
                <div className={styles.projectCardTop}><span className={styles.domainPill}>{project.domainName}</span><StatusPill status={project.isActive ? "active" : "inactive"}/></div>
                <p className={styles.projectId}>{project.projectId}</p><h3>{project.title}</h3><p className={styles.projectDescription}>{project.description}</p>
                <div className={styles.projectMeta}><span><CalendarDays size={13}/> {formatDate(project.assignedDate)}</span><span><Clock3 size={13}/> {project.durationDays} days</span><span><Users size={13}/> {project.assignmentsCount || 0} assigned</span></div>
                <div className={styles.cardActions}><button type="button" className={styles.secondaryButton} onClick={() => setSelectedProject(project)}>View details <ArrowRight size={14}/></button>{canEdit ? <button type="button" className={styles.ghostButton} onClick={() => { setEditForm({ ...project, assignedDate: String(project.assignedDate || "").slice(0, 10) }); navigate("/admin/projects/edit"); }}>Edit</button> : null}</div>
              </article>
            ))}
          </div>
          {!filteredProjects.length ? <div className={styles.emptyState}><FolderKanban size={30}/><strong>No projects found</strong><p>Add a project or change your domain/search filter.</p></div> : null}
        </section>
      ) : null}

      {activeSection === "edit" ? (
        <div className={styles.editWorkspace}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>Choose project to edit</h3><p>Only the CEO or an admin with an active edit permission can save changes.</p></div></div>
            <div className="space-y-2">{projects.map((project) => <button key={project._id} type="button" className={`${styles.projectSelectRow} ${editForm?._id === project._id ? styles.projectSelectActive : ""}`} onClick={() => setEditForm({ ...project, assignedDate: String(project.assignedDate || "").slice(0, 10) })}><span><strong>{project.title}</strong><small>{project.projectId} · {project.domainName}</small></span><ChevronRight size={16}/></button>)}</div>
          </section>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>{editForm ? "Edit project details" : "Project editor"}</h3><p>Select a project from the list to load its details.</p></div><Edit3 size={19}/></div>
            {!canEdit ? <div className={styles.permissionNotice}><ShieldCheck size={17}/> You need CEO access or an active 120-minute Edit Projects & Domains permission.</div> : null}
            {editForm ? <form onSubmit={saveProject} className="grid gap-4 md:grid-cols-2">
              <Field label="Project title"><input className={styles.input} required value={editForm.title || ""} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}/></Field>
              <Field label="Project ID"><input className={styles.input} required value={editForm.projectId || ""} onChange={(e) => setEditForm((p) => ({ ...p, projectId: e.target.value.toUpperCase() }))}/></Field>
              <Field label="Domain"><select className={styles.input} value={editForm.domainId || ""} onChange={(e) => { const domain = domains.find((d) => String(d._id) === e.target.value); setEditForm((p) => ({ ...p, domainId: e.target.value, domainName: domain?.name || p.domainName, domainPrefix: domain?.prefix || p.domainPrefix })); }}><option value="">Select domain</option>{domains.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></Field>
              <Field label="Assigned date"><input type="date" className={styles.input} value={editForm.assignedDate || ""} onChange={(e) => setEditForm((p) => ({ ...p, assignedDate: e.target.value }))}/></Field>
              <Field label="Project duration (days)"><input type="number" min="1" max="3650" className={styles.input} value={editForm.durationDays || 1} onChange={(e) => setEditForm((p) => ({ ...p, durationDays: e.target.value }))}/></Field>
              <Field label="Project link"><input type="url" className={styles.input} value={editForm.projectLink || ""} onChange={(e) => setEditForm((p) => ({ ...p, projectLink: e.target.value }))}/></Field>
              <div className="md:col-span-2"><Field label="Project description"><textarea rows={5} className={styles.textarea} value={editForm.description || ""} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}/></Field></div>
              <label className={styles.checkboxLine}><input type="checkbox" checked={Boolean(editForm.isActive)} onChange={(e) => setEditForm((p) => ({ ...p, isActive: e.target.checked }))}/> Keep this project active and available for assignment</label>
              <div className={styles.formFooter}><span className="text-xs text-slate-500">Assigned project records retain their original details.</span><button className={styles.primaryButton} disabled={!canEdit || working}><Check size={15}/>{working ? "Saving…" : "Save changes"}</button></div>
            </form> : <div className={styles.emptyState}><Edit3 size={26}/><strong>No project selected</strong><p>Choose a project to edit its brief, link, duration or active status.</p></div>}
          </section>
        </div>
      ) : null}

      {activeSection === "assign" ? (
        <div className={styles.assignLayout}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>Manual project assignment</h3><p>Select a registered intern and a project from the matching domain.</p></div><span className={styles.stepMark}>02 / SEND</span></div>
            {!canAssign ? <div className={styles.permissionNotice}><ShieldCheck size={17}/> Manual assignment requires CEO access or an active 120-minute Assign & Resend Projects permission.</div> : null}
            <form onSubmit={(e) => { e.preventDefault(); setConfirmAssign(true); }} className="grid gap-4 md:grid-cols-2">
              <Field label="Intern email address"><input type="email" required className={styles.input} value={assignmentForm.email} onChange={(e) => updateAssignmentForm("email", e.target.value)} placeholder="intern@example.com"/></Field>
              <Field label="Intern domain"><select required className={styles.input} value={assignmentForm.domainId} onChange={(e) => setAssignmentForm((p) => ({ ...p, domainId: e.target.value, projectId: "", durationDays: "" }))}><option value="">Select intern domain</option>{domains.filter((d) => d.isActive).map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></Field>
              <div className="md:col-span-2"><Field label="Project"><select required className={styles.input} value={assignmentForm.projectId} onChange={(e) => { const project = compatibleProjects.find((p) => p._id === e.target.value); setAssignmentForm((p) => ({ ...p, projectId: e.target.value, durationDays: String(project?.durationDays || "") })); }} disabled={!assignmentForm.domainId}><option value="">{assignmentForm.domainId ? "Choose a project" : "Select the intern domain first"}</option>{compatibleProjects.map((project) => <option key={project._id} value={project._id}>{project.projectId} · {project.title}</option>)}</select></Field></div>
              <Field label="Assigned date"><input type="date" required className={styles.input} value={assignmentForm.assignedDate} onChange={(e) => updateAssignmentForm("assignedDate", e.target.value)}/></Field>
              <Field label="Duration (days)"><input type="number" required min="1" max="3650" className={styles.input} value={assignmentForm.durationDays} onChange={(e) => updateAssignmentForm("durationDays", e.target.value)} placeholder="Project duration"/></Field>
              <div className={`${styles.deadlinePreview} md:col-span-2`}><div><CalendarDays size={17}/><span>Calculated project deadline</span></div><strong>{assignmentDeadline ? formatDate(`${assignmentDeadline}T12:00:00`) : "Select date and duration"}</strong><small>Only Sunday deadlines move to Monday. All other dates remain unchanged.</small></div>
              {selectedAssignmentProject ? <div className={`${styles.selectedProjectBrief} md:col-span-2`}><span>{selectedAssignmentProject.projectId}</span><strong>{selectedAssignmentProject.title}</strong><small>{selectedAssignmentDomain?.name} · {selectedAssignmentProject.durationDays} day default duration</small></div> : null}
              <div className={styles.formFooter}><button type="button" className={styles.ghostButton} onClick={() => setAssignmentForm(EMPTY_ASSIGNMENT())}>Reset form</button><button type="submit" className={styles.primaryButton} disabled={!canAssign || working || !assignmentForm.email || !assignmentForm.projectId}><Send size={15}/> Assign project</button></div>
            </form>
          </section>
          <aside className={styles.infoPanel}><div className={styles.infoIcon}><Mail size={21}/></div><h3>Queued delivery</h3><p>Assignment emails are placed in the existing Session Mail queue. Brevo credentials remain on the backend.</p><div className={styles.infoRule}/><p><strong>Automatic follow-up</strong><br/>A separate project reminder is queued for four hours after the initial assignment email is accepted by Brevo.</p><div className={styles.infoRule}/><p><strong>Domain matching</strong><br/>The selected project must match the intern's domain. A trailing “Intern” suffix is ignored.</p></aside>
        </div>
      ) : null}

      {activeSection === "assigned" ? (
        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h3>Assigned project history</h3><p>Search by intern name, email or Intern ID.</p></div><span className={styles.countPill}>{pagination.total} records</span></div>
          <div className={styles.filtersRow}><div className={styles.searchField}><Search size={16}/><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search intern name, email or Intern ID"/></div><span className="text-xs text-slate-500">Page {pagination.page} of {Math.max(1, pagination.pages)}</span></div>
          <div className={styles.assignedTableWrap}>
            <table className={styles.assignedTable}>
              <thead>
                <tr><th>Intern</th><th>Project ID</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {assignments.map((item) => (
                  <tr key={item._id}>
                    <td>
                      <InternName name={item.internName} badge={item.badge} />
                    </td>
                    <td><strong>{item.projectId}</strong></td>
                    <td>
                      <button
                        type="button"
                        className={styles.tableAction}
                        onClick={() => openBreakdown(item)}
                      >
                        View Breakdown <ArrowRight size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!assignments.length ? <div className={styles.emptyState}><ClipboardList size={28}/><strong>No assigned projects yet</strong><p>Project assignments will appear here after they are queued.</p></div> : null}
          {pagination.pages > 1 ? <div className={styles.pagination}><button type="button" className={styles.ghostButton} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={15}/> Previous</button><span>{pagination.page} / {pagination.pages}</span><button type="button" className={styles.ghostButton} disabled={page >= pagination.pages} onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}>Next <ChevronRight size={15}/></button></div> : null}
        </section>
      ) : null}

      {activeSection === "domains" ? (
        <div className={styles.domainLayout}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>Add project domain</h3><p>Set the name, unique prefix and theme colour used in project cards.</p></div><Layers3 size={19}/></div>
            {!canAdd ? <div className={styles.permissionNotice}><ShieldCheck size={17}/> CEO or Add Projects & Domains permission is required.</div> : null}
            <form onSubmit={createDomain} className="space-y-4">
              <Field label="Domain name"><input required className={styles.input} value={domainForm.name} onChange={(e) => setDomainForm((p) => ({ ...p, name: e.target.value }))} placeholder="Frontend Development"/></Field>
              <Field label="Domain prefix" hint="2–6 letters. Numeric project suffixes are generated separately."><input required maxLength={6} minLength={2} className={styles.input} value={domainForm.prefix} onChange={(e) => setDomainForm((p) => ({ ...p, prefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") }))} placeholder="FEDI"/></Field>
              <Field label="Domain theme colour"><div className={styles.colorField}><input type="color" value={domainForm.themeColor} onChange={(e) => setDomainForm((p) => ({ ...p, themeColor: e.target.value }))}/><code>{domainForm.themeColor}</code></div></Field>
              <button className={styles.primaryButton} disabled={!canAdd || working}><Plus size={15}/> Add domain</button>
            </form>
          </section>
          <section className={styles.panel}><div className={styles.panelHeading}><div><h3>Available domains</h3><p>Domain prefixes are used when generating Project IDs.</p></div><span className={styles.countPill}>{domains.length}</span></div><div className={styles.domainList}>{domains.map((domain) => <article key={domain._id} className={styles.domainRow}><span className={styles.domainSwatch} style={{ background: domain.themeColor }}/><div><strong>{domain.name}</strong><small>{domain.prefix} · {projects.filter((p) => String(p.domainId) === String(domain._id)).length} projects</small></div><code>{domain.prefix}</code></article>)}</div></section>
        </div>
      ) : null}

      <footer className={styles.pageFooter}><ShieldCheck size={15}/><span>Project catalogue, domains, sequences, assignment history and project templates are stored in the Session Mail database.</span><button type="button" onClick={() => navigate("/admin/session-mails/project-templates")}>Project email templates <ArrowRight size={13}/></button></footer>

      <Modal open={Boolean(selectedProject)} title={selectedProject?.title || "Project details"} description="Project brief and allocation information" onClose={() => setSelectedProject(null)} size="lg">
        {selectedProject ? <div className="space-y-4"><div className={styles.detailProjectId}>{selectedProject.projectId} · {selectedProject.domainName}</div><p className={styles.detailDescription}>{selectedProject.description}</p><div className={styles.detailTable}><div><span>Assigned date</span><strong>{formatDate(selectedProject.assignedDate)}</strong></div><div><span>Duration</span><strong>{selectedProject.durationDays} days</strong></div><div><span>Assignments</span><strong>{selectedProject.assignmentsCount || 0}</strong></div><div><span>Status</span><strong>{selectedProject.isActive ? "Active" : "Inactive"}</strong></div></div><a className={styles.externalProjectLink} href={selectedProject.projectLink} target="_blank" rel="noreferrer">Open project link <ExternalLink size={15}/></a></div> : null}
      </Modal>

      <Modal open={Boolean(editForm && activeSection !== "edit")} title="Edit project" description="Project editor" onClose={() => setEditForm(null)}>
        <p>Choose the Edit Project section to edit this project.</p>
      </Modal>

      <Modal open={confirmAssign} title="Confirm project assignment" description="Review these details before the project email enters the queue." onClose={() => !working && setConfirmAssign(false)} footer={<><button type="button" className={styles.ghostButton} onClick={() => setConfirmAssign(false)} disabled={working}>Cancel assigning</button><button type="button" className={styles.primaryButton} onClick={submitManualAssignment} disabled={working}>{working ? "Queueing…" : "Confirm assign"} <ArrowRight size={15}/></button></>}>
        <div className={styles.detailTable}><div><span>Recipient</span><strong>{assignmentForm.email}</strong></div><div><span>Domain</span><strong>{selectedAssignmentDomain?.name || "—"}</strong></div><div><span>Project</span><strong>{selectedAssignmentProject?.title || "—"}</strong></div><div><span>Project ID</span><strong>{selectedAssignmentProject?.projectId || "—"}</strong></div><div><span>Assigned date</span><strong>{formatDate(assignmentForm.assignedDate)}</strong></div><div><span>Duration</span><strong>{assignmentForm.durationDays || selectedAssignmentProject?.durationDays} days</strong></div><div><span>Deadline</span><strong>{assignmentDeadline ? formatDate(`${assignmentDeadline}T12:00:00`) : "—"}</strong></div></div>
        <p className={styles.confirmNote}>The project details and deadline will be saved as an assignment snapshot. The four-hour reminder is scheduled after the initial email is successfully sent.</p>
      </Modal>

      <Modal
        open={Boolean(resendConfirmation)}
        title="Resend project assignment?"
        description="The same project and original deadline will be retained. A new resend template will be selected from the sequence."
        onClose={() => !working && setResendConfirmation(null)}
        footer={<><button type="button" className={styles.ghostButton} disabled={working} onClick={() => setResendConfirmation(null)}>Cancel</button><button type="button" className={styles.primaryButton} disabled={working} onClick={confirmResendAssignment}>{working ? "Queueing…" : "Confirm resend"} <ArrowRight size={15}/></button></>}
      >
        {resendConfirmation ? <div className={styles.detailTable}><div><span>Intern</span><strong>{resendConfirmation.internName} · {resendConfirmation.internEmail}</strong></div><div><span>Project</span><strong>{resendConfirmation.projectId} · {resendConfirmation.projectTitle}</strong></div><div><span>Original deadline</span><strong>{formatDate(resendConfirmation.deadline)}</strong></div></div> : null}
      </Modal>

      <Modal open={Boolean(breakdown)} title="Assignment breakdown" description="Project, intern and delivery details" onClose={() => setBreakdown(null)} size="lg" footer={<><button type="button" className={styles.ghostButton} onClick={() => setBreakdown(null)}>Close</button><button type="button" className={styles.primaryButton} disabled={!canAssign || working} onClick={() => { const item = breakdown; setBreakdown(null); if (item) resendAssignment(item); }}><Mail size={15}/> Resend same project</button></>}>
        {breakdown ? <div className="space-y-4"><div className={styles.detailPerson}><InternName name={breakdown.internName} badge={breakdown.badge}/><small>{breakdown.internId || breakdown.internEmail}</small></div><div className={styles.detailTable}><div><span>Email</span><strong>{breakdown.internEmail}</strong></div><div><span>Domain</span><strong>{breakdown.domainName}</strong></div><div><span>Project title</span><strong>{breakdown.projectTitle}</strong></div><div><span>Project ID</span><strong>{breakdown.projectId}</strong></div><div><span>Assigned date</span><strong>{formatDate(breakdown.assignedDate)}</strong></div><div><span>Duration</span><strong>{breakdown.durationDays} days</strong></div><div><span>Deadline</span><strong>{formatDate(breakdown.deadline)}</strong></div><div><span>Group</span><strong>{breakdown.groupName || "—"}</strong></div><div><span>Group code</span><strong>{breakdown.groupCode || "—"}</strong></div><div><span>Attendance</span><strong>{breakdown.attendancePercentage == null ? "—" : `${breakdown.attendancePercentage}%`}</strong></div><div><span>Email status</span><strong><StatusPill status={breakdown.status}/></strong></div><div><span>Reminder status</span><strong>{String(breakdown.reminderStatus || "not scheduled").replaceAll("_", " ")}</strong></div><div><span>Resend count</span><strong>{breakdown.resendCount || 0}</strong></div></div><p className={styles.detailDescription}>{breakdown.projectDescription}</p><a className={styles.externalProjectLink} href={breakdown.projectLink} target="_blank" rel="noreferrer">Open project brief <ExternalLink size={15}/></a></div> : null}
      </Modal>
    </div>
  );
}
