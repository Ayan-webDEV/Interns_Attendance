import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  LockKeyhole,
  Palette,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";
import {
  createSessionMailTemplate,
  describeSessionMailError,
  fetchSessionMailTemplatesPage,
  previewSessionMailTest,
  updateSessionMailTemplate,
} from "../../services/sessionMailApi.js";
import SessionMailPageSkeleton from "../shared/SessionMailSkeleton.jsx";
import styles from "./ProjectMailTemplates.module.css";

const PROJECT_CATEGORIES = [
  { value: "project_assignment", label: "Assignment emails", shortLabel: "Assignment", description: "Initial project assignment messages." },
  { value: "project_resend", label: "Resend emails", shortLabel: "Resend", description: "Follow-up emails for the same project and original deadline." },
  { value: "project_reminder", label: "4-hour reminders", shortLabel: "Reminder", description: "Scheduled reminders sent four hours after the initial successful delivery." },
];

const CATEGORY_MAP = Object.fromEntries(PROJECT_CATEGORIES.map((item) => [item.value, item]));

const DEFAULT_DRAFT = {
  category: "project_assignment",
  displayName: "New project email template",
  subject: "Your VELoop project details are ready",
  fields: {
    eyebrow: "VELOOP REWARDS · PROJECT OPERATIONS",
    heading: "Your project assignment is ready",
    subheading: "Review the project brief and deadline.",
    paragraph: "Your project details are included below. Review the requirements, plan your work and keep the deadline in mind.",
    secondaryParagraph: "Need assistance? Contact the VELoop Rewards team using the support link below.",
    ctaLabel: "Open Project Brief",
    ctaUrl: "{{projectLink}}",
    footer: "VELoop Rewards · Internship Operations",
  },
  design: {
    accentColor: "#176847",
    backgroundColor: "#f3f8f4",
    surfaceColor: "#ffffff",
    buttonColor: "#176847",
    buttonTextColor: "#ffffff",
    fontFamily: "Nunito",
  },
};

const CONTENT_FIELDS = [
  ["eyebrow", "Eyebrow", "text"],
  ["heading", "Main heading", "text"],
  ["subheading", "Subheading", "text"],
  ["paragraph", "Main paragraph", "textarea"],
  ["secondaryParagraph", "Secondary paragraph / assistance", "textarea"],
  ["ctaLabel", "CTA button text", "text"],
  ["ctaUrl", "CTA destination", "text"],
  ["footer", "Email footer", "textarea"],
];

const DESIGN_FIELDS = [
  ["accentColor", "Accent colour"],
  ["backgroundColor", "Email background"],
  ["surfaceColor", "Content surface"],
  ["buttonColor", "CTA button colour"],
  ["buttonTextColor", "CTA text colour"],
];

function canEditProjectTemplates(overview) {
  if (overview?.isCEO) return true;
  return (overview?.permissions || []).some((grant) => {
    if (grant.permissionType !== "edit_project_templates") return false;
    const expiresAt = new Date(grant.expiresAt).getTime();
    return Number.isFinite(expiresAt) && expiresAt > Date.now();
  });
}

function formatDate(value) {
  if (!value) return "Not updated yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

function withMobilePreviewStyles(html) {
  const responsiveStyle = `<style>
    @media only screen and (max-width: 600px) {
      body, p, li { font-size: 14px !important; line-height: 1.65 !important; }
      h1 { font-size: 25px !important; line-height: 1.25 !important; }
      h2 { font-size: 21px !important; line-height: 1.3 !important; }
      h3 { font-size: 17px !important; line-height: 1.4 !important; }
      td { padding-left: 16px !important; padding-right: 16px !important; }
    }
  </style>`;
  const source = String(html || "");
  return source.includes("</head>")
    ? source.replace("</head>", `${responsiveStyle}</head>`)
    : `${responsiveStyle}${source}`;
}

function makeDraft(template = null, category = "project_assignment") {
  if (!template) {
    return {
      ...DEFAULT_DRAFT,
      category,
      fields: { ...DEFAULT_DRAFT.fields },
      design: { ...DEFAULT_DRAFT.design },
    };
  }
  return {
    templateKey: template.templateKey,
    category: template.category,
    displayName: template.displayName || "Project email template",
    subject: template.subject || "",
    fields: { ...DEFAULT_DRAFT.fields, ...(template.fields || {}) },
    design: { ...DEFAULT_DRAFT.design, ...(template.design || {}) },
  };
}

function ProjectTemplatesSkeleton() {
  return (
    <section className={styles.page} aria-busy="true" aria-label="Loading project mail templates">
      <header className={styles.skeletonHeader}>
        <div><span /><i /><b /></div><em />
      </header>
      <div className={styles.skeletonBanner} />
      <div className={styles.skeletonTabs}><i /><i /><i /><i /></div>
      <div className={styles.skeletonGrid}>
        {Array.from({ length: 6 }, (_, index) => (
          <article className={styles.skeletonCard} key={index}>
            <i /><b /><span /><span /><span /><em />
          </article>
        ))}
      </div>
    </section>
  );
}

export default function ProjectMailTemplates() {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState("edit");
  const [draft, setDraft] = useState(() => makeDraft());
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewLoadingKey, setPreviewLoadingKey] = useState("");

  const isCEO = overview?.isCEO === true;
  const canEdit = canEditProjectTemplates(overview);

  const loadTemplates = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await fetchSessionMailTemplatesPage();
      const projectTemplates = (result.templates || []).filter((item) =>
        PROJECT_CATEGORIES.some((category) => category.value === item.category),
      );
      setTemplates(projectTemplates);
      setOverview(result.overview || null);
      setPageError("");
      if (manual) toast("Project email templates refreshed.", "success");
    } catch (error) {
      const message = describeSessionMailError(error, "Unable to load project email templates.");
      setPageError(message);
      toast(message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const filteredTemplates = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates.filter((template) => {
      const matchesCategory = filter === "all" || template.category === filter;
      const matchesText = !term || [
        template.displayName,
        template.templateKey,
        template.subject,
        template.fields?.heading,
        template.fields?.paragraph,
      ].some((value) => String(value || "").toLowerCase().includes(term));
      return matchesCategory && matchesText;
    });
  }, [templates, filter, search]);

  const counts = useMemo(() => ({
    total: templates.length,
    active: templates.filter((item) => item.isActive).length,
    assignment: templates.filter((item) => item.category === "project_assignment").length,
    resend: templates.filter((item) => item.category === "project_resend").length,
    reminder: templates.filter((item) => item.category === "project_reminder").length,
  }), [templates]);

  const updateDraft = (path, value) => {
    setDraft((previous) => {
      if (path.startsWith("fields.")) {
        const key = path.slice("fields.".length);
        return { ...previous, fields: { ...previous.fields, [key]: value } };
      }
      if (path.startsWith("design.")) {
        const key = path.slice("design.".length);
        return { ...previous, design: { ...previous.design, [key]: value } };
      }
      return { ...previous, [path]: value };
    });
  };

  const openCreate = (category = "project_assignment") => {
    if (!canEdit) return toast("You need active Edit Project Mail Templates permission from the CEO.", "error");
    setEditorMode("create");
    setDraft(makeDraft(null, category));
    setEditorOpen(true);
  };

  const openEdit = (template) => {
    if (!canEdit) return toast("Project mail templates are currently read-only for your account.", "error");
    setEditorMode("edit");
    setDraft(makeDraft(template));
    setEditorOpen(true);
  };

  const saveTemplate = async (event) => {
    event.preventDefault();
    if (!canEdit || saving) return;
    if (draft.displayName.trim().length < 3 || !draft.subject.trim() || !draft.fields.heading.trim() || !draft.fields.paragraph.trim()) {
      toast("Complete the template name, subject, heading and main paragraph.", "error");
      return;
    }
    setSaving(true);
    try {
      let result;
      if (editorMode === "create") {
        result = await createSessionMailTemplate({
          category: draft.category,
          displayName: draft.displayName.trim(),
          subject: draft.subject.trim(),
          fields: draft.fields,
          design: draft.design,
        });
      } else {
        result = await updateSessionMailTemplate(draft.templateKey, {
          subject: draft.subject.trim(),
          fields: draft.fields,
          design: draft.design,
        });
      }
      if (!result?.success || !result?.template) {
        throw new Error(result?.message || "The server did not confirm the template save.");
      }
      setTemplates((previous) => editorMode === "create"
        ? [...previous, result.template]
        : previous.map((item) => item.templateKey === result.template.templateKey ? result.template : item),
      );
      setEditorOpen(false);
      toast(editorMode === "create" ? "Project email template created." : "Project email template saved.", "success");
    } catch (error) {
      toast(describeSessionMailError(error, "Unable to save project email template."), "error");
    } finally {
      setSaving(false);
    }
  };

  const openPreview = async (template) => {
    setPreviewLoadingKey(template.templateKey);
    try {
      const response = await previewSessionMailTest(template.templateKey);
      setPreview(response.preview || null);
    } catch (error) {
      toast(describeSessionMailError(error, "Unable to preview this project template."), "error");
    } finally {
      setPreviewLoadingKey("");
    }
  };

  if (loading && templates.length === 0) return <ProjectTemplatesSkeleton />;

  return (
    <main className={`${styles.page} space-y-6`}>
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>PROJECT COMMUNICATIONS</span>
          <h1>Project Mail Templates</h1>
          <p>Manage assignment, resend and four-hour reminder emails independently from attendance and onboarding templates.</p>
        </div>
        <div className={styles.headerActions}>
          {canEdit && (
            <button type="button" className={styles.addButton} onClick={() => openCreate(filter === "all" ? "project_assignment" : filter)}>
              <Plus size={15} /> Add project template
            </button>
          )}
          <button type="button" className={styles.refreshButton} onClick={() => loadTemplates(true)} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? styles.spin : ""} /> Refresh
          </button>
        </div>
      </header>

      <section className={styles.accessBanner}>
        <span className={styles.accessIcon}>{canEdit ? <ShieldCheck size={20} /> : <LockKeyhole size={20} />}</span>
        <div>
          <strong>{isCEO ? "CEO project-template access" : canEdit ? "Temporary project-template permission active" : "Project templates are read-only"}</strong>
          <p>{isCEO ? "You can create and edit all project email templates." : canEdit ? "Your project-template editing permission is active for up to 120 minutes." : "You can browse and preview project templates. Editing requires a 120-minute permission from the CEO."}</p>
        </div>
        <span className={canEdit ? styles.permissionActive : styles.permissionReadonly}>{canEdit ? "Editing enabled" : "View only"}</span>
      </section>

      {pageError && <div className={styles.errorBanner} role="alert"><strong>Template library unavailable</strong><span>{pageError}</span><button type="button" onClick={() => loadTemplates(true)}>Retry</button></div>}

      <section className={styles.metrics}>
        <div><FileText size={18} /><span>Total templates</span><strong>{counts.total}</strong></div>
        <div><CheckCircle2 size={18} /><span>Active templates</span><strong>{counts.active}</strong></div>
        <div><Clock3 size={18} /><span>Template categories</span><strong>3</strong></div>
      </section>

      <nav className={styles.categoryTabs} aria-label="Filter project mail template category">
        <button type="button" className={filter === "all" ? styles.categoryActive : ""} onClick={() => setFilter("all")}>All templates <span>{counts.total}</span></button>
        {PROJECT_CATEGORIES.map((category) => (
          <button type="button" key={category.value} className={filter === category.value ? styles.categoryActive : ""} onClick={() => setFilter(category.value)}>
            {category.label} <span>{counts[category.value === "project_assignment" ? "assignment" : category.value === "project_resend" ? "resend" : "reminder"]}</span>
          </button>
        ))}
      </nav>

      <section className={styles.libraryHeader}>
        <div><span className={styles.sectionEyebrow}>TEMPLATE LIBRARY</span><h2>{filter === "all" ? "All project email templates" : CATEGORY_MAP[filter]?.label}</h2><p>Every template is shown as a complete, readable card. Preview the rendered email or edit its content and visual theme.</p></div>
        <label className={styles.searchBox}><span>Search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Template name, subject or content" /></label>
      </section>

      <div className={styles.templateGrid}>
        {filteredTemplates.map((template) => {
          const category = CATEGORY_MAP[template.category];
          const design = template.design || {};
          return (
            <article className={styles.templateCard} key={template.templateKey}>
              <div className={styles.cardTopLine} style={{ backgroundColor: design.accentColor || "#176847" }} />
              <div className={styles.cardHeader}>
                <div><span className={styles.categoryLabel}>{category?.label || template.category}</span><h3>{template.displayName}</h3></div>
                <span className={template.isActive ? styles.activeBadge : styles.inactiveBadge}>{template.isActive ? "Active" : "Inactive"}</span>
              </div>
              <div className={styles.subjectBlock}><span>Email subject</span><strong>{template.subject || "No subject configured"}</strong></div>
              <div className={styles.copyBlock}>
                {template.fields?.eyebrow ? <span className={styles.cardEyebrow}>{template.fields.eyebrow}</span> : null}
                <h4>{template.fields?.heading || "Heading not configured"}</h4>
                {template.fields?.subheading ? <h5>{template.fields.subheading}</h5> : null}
                <p className={styles.templateParagraph}>{template.fields?.paragraph || "Main paragraph not configured."}</p>
                {template.fields?.secondaryParagraph ? <p className={styles.templateParagraph}>{template.fields.secondaryParagraph}</p> : null}
                {template.fields?.ctaLabel ? <span className={styles.ctaPreview} style={{ backgroundColor: design.buttonColor || "#176847", color: design.buttonTextColor || "#ffffff" }}>{template.fields.ctaLabel}</span> : null}
              </div>
              <dl className={styles.detailRows}>
                <div><dt>Template key</dt><dd><code>{template.templateKey}</code></dd></div>
                <div><dt>CTA destination</dt><dd>{template.fields?.ctaUrl || "Not configured"}</dd></div>
                <div><dt>Font family</dt><dd>{design.fontFamily || "Nunito"}</dd></div>
                <div><dt>Last updated</dt><dd>{formatDate(template.updatedAt)}</dd></div>
              </dl>
              <div className={styles.colorTokens} aria-label="Template color palette">
                {DESIGN_FIELDS.map(([key, label]) => <span key={key} title={`${label}: ${design[key] || "#ffffff"}`} style={{ backgroundColor: design[key] || "#ffffff" }} />)}
              </div>
              <div className={styles.cardActions}>
                <button type="button" className={styles.previewButton} onClick={() => openPreview(template)} disabled={previewLoadingKey === template.templateKey}>
                  <Eye size={15} /> {previewLoadingKey === template.templateKey ? "Preparing…" : "Preview"}
                </button>
                <button type="button" className={styles.editButton} onClick={() => openEdit(template)} disabled={!canEdit} title={!canEdit ? "Requires active project-template permission" : "Edit this template"}>
                  <Type size={15} /> Edit template
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {!filteredTemplates.length && <div className={styles.emptyState}><Sparkles size={25} /><strong>No project templates found</strong><p>Try another category or search term.</p>{canEdit && <button type="button" onClick={() => openCreate(filter === "all" ? "project_assignment" : filter)}><Plus size={14} /> Create template</button>}</div>}

      <footer className={styles.pageFooter}><ShieldCheck size={16} /><p>Assignment, resend and reminder templates are stored in the Session Mail database. Test messages use the protected Test Center and never contact real interns.</p><Link to="/admin/session-mails/queue/test">Open Test Center <ArrowUpRight size={14} /></Link></footer>

      {editorOpen && typeof document !== "undefined" && createPortal(
        <div className={styles.modalOverlay} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && setEditorOpen(false)}>
          <form className={styles.editorModal} role="dialog" aria-modal="true" aria-labelledby="project-mail-editor-title" onSubmit={saveTemplate}>
            <header className={styles.modalHeader}>
              <div><span>PROJECT EMAIL CONFIGURATION</span><h2 id="project-mail-editor-title">{editorMode === "create" ? "Add project mail template" : "Edit project mail template"}</h2><p>Update the email content, CTA, colours and font used by the selected template.</p></div>
              <button type="button" className={styles.modalClose} onClick={() => setEditorOpen(false)} disabled={saving} aria-label="Close editor"><X size={19} /></button>
            </header>
            <div className={styles.modalBody}>
              <div className={styles.formGrid}>
                {editorMode === "create" && <label className={styles.formField}><span>Template category</span><select value={draft.category} onChange={(event) => updateDraft("category", event.target.value)} disabled={saving}>{PROJECT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
                <label className={styles.formField}><span>Template name</span><input value={draft.displayName} onChange={(event) => updateDraft("displayName", event.target.value)} required minLength={3} maxLength={120} disabled={saving} /></label>
                <label className={`${styles.formField} ${styles.fullWidth}`}><span>Email subject</span><input value={draft.subject} onChange={(event) => updateDraft("subject", event.target.value)} required maxLength={180} disabled={saving} /></label>
              </div>
              <div className={styles.formSection}><div><Type size={16} /><h3>Email content</h3></div><p>Use project variables such as <code>{"{{projectTitle}}"}</code>, <code>{"{{projectId}}"}</code>, <code>{"{{deadline}}"}</code> and <code>{"{{internName}}"}</code>. These are populated when the message is sent.</p></div>
              <div className={styles.formGrid}>
                {CONTENT_FIELDS.map(([key, label, type]) => (
                  <label key={key} className={`${styles.formField} ${type === "textarea" ? styles.fullWidth : ""}`}>
                    <span>{label}</span>
                    {type === "textarea" ? (
                      <textarea rows={key === "paragraph" ? 4 : 3} value={draft.fields[key] || ""} onChange={(event) => updateDraft(`fields.${key}`, event.target.value)} disabled={saving} />
                    ) : (
                      <input value={draft.fields[key] || ""} onChange={(event) => updateDraft(`fields.${key}`, event.target.value)} disabled={saving} maxLength={key === "ctaUrl" ? 500 : 3000} />
                    )}
                  </label>
                ))}
              </div>
              <div className={styles.formSection}><div><Palette size={16} /><h3>Visual theme</h3></div><p>Choose the colour palette and email font. Poppins and Nunito are supported.</p></div>
              <div className={styles.formGrid}>
                {DESIGN_FIELDS.map(([key, label]) => (
                  <label className={styles.formField} key={key}>
                    <span>{label}</span>
                    <div className={styles.colorInput}>
                      <input type="color" value={draft.design[key] || "#ffffff"} onChange={(event) => updateDraft(`design.${key}`, event.target.value)} disabled={saving} />
                      <code>{draft.design[key]}</code>
                    </div>
                  </label>
                ))}
                <label className={styles.formField}>
                  <span>Email font</span>
                  <select value={draft.design.fontFamily || "Nunito"} onChange={(event) => updateDraft("design.fontFamily", event.target.value)} disabled={saving}>
                    <option value="Nunito">Nunito</option>
                    <option value="Poppins">Poppins</option>
                    <option value="Arial">Arial</option>
                  </select>
                </label>
              </div>
            </div>
            <footer className={styles.modalFooter}>
              <button type="button" className={styles.cancelButton} onClick={() => setEditorOpen(false)} disabled={saving}>Cancel</button>
              <button type="submit" className={styles.saveButton} disabled={saving || !canEdit}>
                {saving ? <RefreshCw size={15} className={styles.spin} /> : <Save size={15} />}
                {saving ? "Saving…" : editorMode === "create" ? "Create template" : "Save template"}
              </button>
            </footer>
          </form>
        </div>,
        document.body,
      )}

      {preview && typeof document !== "undefined" && createPortal(
        <div className={styles.modalOverlay} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setPreview(null)}>
          <section className={styles.previewModal} role="dialog" aria-modal="true" aria-labelledby="project-mail-preview-title">
            <header className={styles.modalHeader}>
              <div><span>RENDERED EMAIL PREVIEW</span><h2 id="project-mail-preview-title">{preview.label}</h2><p>Preview data is synthetic. No email is sent from this window.</p></div>
              <button type="button" className={styles.modalClose} onClick={() => setPreview(null)} aria-label="Close preview"><X size={19} /></button>
            </header>
            <div className={styles.previewMeta}>
              <div><span>Subject</span><strong>{preview.subject}</strong></div>
              <div><span>Preview recipient</span><strong>{preview.recipientMasked || "preview@example.com"}</strong></div>
            </div>
            <iframe title={`Email preview: ${preview.label}`} className={styles.previewFrame} srcDoc={withMobilePreviewStyles(preview.htmlContent)} sandbox="" />
          </section>
        </div>,
        document.body,
      )}
    </main>
  );
}
