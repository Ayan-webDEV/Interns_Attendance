import { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock3,
  Edit3,
  Eye,
  FileText,
  Mail,
  Palette,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  LockKeyhole,
  Type,
  X,
} from "lucide-react";

import { Link } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";

import {
  describeSessionMailError,
  fetchSessionMailTemplatesPage,
  updateSessionMailTemplate,
} from "../../services/sessionMailApi";

import SessionMailPageSkeleton from "../shared/SessionMailSkeleton.jsx";

import styles from "./SessionMailEditTemplates.module.css";

const CATEGORY_LABELS = {
  missed: "Missed session",
  positive: "Positive milestone",
  milestone: "Internship milestone",
};

const TEMPLATE_FIELDS = [
  {
    key: "eyebrow",
    label: "Eyebrow",
    type: "text",
    hint: "Small label above the main email heading.",
  },
  {
    key: "heading",
    label: "Main heading",
    type: "text",
    hint: "The primary headline of the email.",
  },
  {
    key: "subheading",
    label: "Subheading",
    type: "text",
    hint: "Supporting headline below the main heading.",
  },
  {
    key: "paragraph",
    label: "Main paragraph",
    type: "textarea",
    hint: "The main email message.",
  },
  {
    key: "secondaryParagraph",
    label: "Secondary paragraph",
    type: "textarea",
    hint: "Additional information or instructions.",
  },
  {
    key: "ctaLabel",
    label: "CTA button text",
    type: "text",
    hint: "Text displayed on the email action button.",
  },
  {
    key: "ctaUrl",
    label: "CTA destination",
    type: "text",
    hint: "Use HTTPS, a relative URL, or a supported placeholder.",
  },
  {
    key: "footer",
    label: "Email footer",
    type: "textarea",
    hint: "Closing text and company identity.",
  },
];

const DESIGN_FIELDS = [
  {
    key: "accentColor",
    label: "Accent colour",
    type: "color",
    hint: "Used for decorative accents.",
  },
  {
    key: "backgroundColor",
    label: "Background colour",
    type: "color",
    hint: "Outer email background.",
  },
  {
    key: "surfaceColor",
    label: "Content surface colour",
    type: "color",
    hint: "Main content panel background.",
  },
  {
    key: "buttonColor",
    label: "Button colour",
    type: "color",
    hint: "CTA button background.",
  },
  {
    key: "buttonTextColor",
    label: "Button text colour",
    type: "color",
    hint: "Text colour used on the CTA button.",
  },
  {
    key: "fontFamily",
    label: "Email font",
    type: "select",
    options: ["Nunito", "Poppins", "Arial", "Georgia", "Verdana", "Trebuchet MS", "Tahoma"],
    hint: "Font used by the email body.",
  },
];

function formatDate(value) {
  if (!value) return "Not updated yet";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function hasTemplatePermission(overview) {
  if (overview?.isCEO) return true;

  return (overview?.permissions || []).some((grant) => {
    if (grant.permissionType !== "edit_templates") return false;

    const expiresAt = new Date(grant.expiresAt).getTime();

    return (
      Number.isFinite(expiresAt) &&
      expiresAt > Date.now() &&
      (grant.allApis === true || !grant.apiNumbers?.length)
    );
  });
}

function replacePreviewVariables(value) {
  const sampleValues = {
    "{{internName}}": "Alex Morgan",
    "{{internId}}": "VLRINT202601234",
    "{{internBadge}}": "4:36",
    "{{sessionNumber}}": "4",
    "{{markedSessions}}": "15",
    "{{offerDuration}}": "3 months",
    "{{halfwayDate}}": "15 January 2027",
    "{{dashboardUrl}}": "https://example.com/intern/dashboard",
    "{{supportUrl}}": "https://example.com/support",
    "{{companyName}}": "VELoop Rewards",
    "{{projectTitle}}": "Responsive Rewards Dashboard",
    "{{projectId}}": "FEDI001",
    "{{projectDomain}}": "Frontend Development",
    "{{projectDuration}}": "14 days",
    "{{assignedDate}}": "30 December 2026",
    "{{deadline}}": "13 January 2027",
    "{{projectLink}}": "https://example.com/project-brief",
    "{{groupName}}": "Frontend Group A",
    "{{groupCode}}": "FG-01",
    "{{attendancePercentage}}": "92%",
  };

  return Object.entries(sampleValues).reduce(
    (text, [placeholder, sample]) => text.replaceAll(placeholder, sample),
    String(value || ""),
  );
}

function TemplateStatus({ active }) {
  return (
    <span className={active ? styles.activeStatus : styles.inactiveStatus}>
      {active ? <CheckCircle2 size={11} /> : <X size={11} />}
      {active ? "Active" : "Inactive"}
    </span>
  );
}

function EditableField({
  group,
  field,
  value,
  isEditing,
  editorValue,
  setEditorValue,
  saving,
  canEdit,
  onStart,
  onCancel,
  onSave,
}) {
  const inputId = `${group}-${field.key}`;

  return (
    <div className={styles.fieldCard}>
      <div className={styles.fieldMain}>
        <div className={styles.fieldHeading}>
          <label htmlFor={isEditing ? inputId : undefined}>{field.label}</label>

          {field.hint && <span className={styles.fieldHint}>{field.hint}</span>}
        </div>

        {isEditing ? (
          <>
            {field.type === "textarea" ? (
              <textarea
                id={inputId}
                className={styles.fieldTextarea}
                rows={4}
                value={editorValue}
                onChange={(event) => setEditorValue(event.target.value)}
                disabled={saving}
                autoFocus
              />
            ) : field.type === "color" ? (
              <div className={styles.colorEditor}>
                <input
                  id={inputId}
                  type="color"
                  value={editorValue}
                  onChange={(event) => setEditorValue(event.target.value)}
                  disabled={saving}
                />

                <code>{editorValue}</code>
              </div>
            ) : field.type === "select" ? (
              <select
                id={inputId}
                className={styles.fieldInput}
                value={editorValue}
                onChange={(event) => setEditorValue(event.target.value)}
                disabled={saving}
              >
                {field.options.map((option) => (
                  <option value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={inputId}
                className={styles.fieldInput}
                type="text"
                value={editorValue}
                onChange={(event) => setEditorValue(event.target.value)}
                disabled={saving}
                maxLength={field.key === "ctaUrl" ? 500 : 3000}
                autoFocus
              />
            )}

            <div className={styles.fieldActions}>
              <button
                type="button"
                className={styles.saveButton}
                onClick={onSave}
                disabled={saving}
              >
                {saving ? (
                  <RefreshCw size={13} className={styles.spin} />
                ) : (
                  <Save size={13} />
                )}
                Save
              </button>

              <button
                type="button"
                className={styles.cancelButton}
                onClick={onCancel}
                disabled={saving}
              >
                <X size={13} />
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className={styles.readOnlyValue}>
            {field.type === "color" ? (
              <span className={styles.colorValue}>
                <span style={{ backgroundColor: value || "#ffffff" }} />
                {value || "#ffffff"}
              </span>
            ) : (
              <span
                className={
                  field.type === "textarea"
                    ? styles.readOnlyParagraph
                    : styles.readOnlyText
                }
              >
                {value || "Not configured"}
              </span>
            )}
          </div>
        )}
      </div>

      {!isEditing &&
        (canEdit ? (
          <button
            type="button"
            className={styles.editButton}
            onClick={() => onStart()}
            title={`Edit ${field.label}`}
            aria-label={`Edit ${field.label}`}
          >
            <Edit3 size={14} />
            Edit
          </button>
        ) : (
          <span className={styles.lockedField}>
            <LockKeyhole size={12} />
            Read only
          </span>
        ))}
    </div>
  );
}

function EmailPreview({ template }) {
  const fields = template?.fields || {};
  const design = template?.design || {};

  const previewStyle = {
    backgroundColor: design.backgroundColor || "#f4f6fb",
    fontFamily: design.fontFamily || "Arial, sans-serif",
  };

  return (
    <section className={styles.previewPanel}>
      <div className={styles.previewTop}>
        <div>
          <span>LIVE CONTENT PREVIEW</span>
          <strong>Rendered email sample</strong>
        </div>

        <Eye size={17} />
      </div>

      <div className={styles.emailCanvas} style={previewStyle}>
        <div
          className={styles.emailSurface}
          style={{
            backgroundColor: design.surfaceColor || "#ffffff",
            borderTop: `5px solid ${design.accentColor || "#3478a8"}`,
            fontFamily: design.fontFamily || "Arial, sans-serif",
          }}
        >
          <div className={styles.previewBrand}>
            <span
              className={styles.previewBrandMark}
              style={{
                backgroundColor: design.accentColor || "#3478a8",
              }}
            >
              V
            </span>

            <strong>VELoop CO.</strong>
          </div>

          <div
            className={styles.previewEyebrow}
            style={{ color: design.accentColor || "#3478a8" }}
          >
            {replacePreviewVariables(fields.eyebrow)}
          </div>

          <h2>{replacePreviewVariables(fields.heading)}</h2>

          <h3>{replacePreviewVariables(fields.subheading)}</h3>

          <p>{replacePreviewVariables(fields.paragraph)}</p>

          {fields.secondaryParagraph && (
            <p>{replacePreviewVariables(fields.secondaryParagraph)}</p>
          )}

          {fields.ctaLabel && (
            <span
              className={styles.previewCta}
              style={{
                backgroundColor: design.buttonColor || "#3478a8",
                color: design.buttonTextColor || "#ffffff",
              }}
            >
              {replacePreviewVariables(fields.ctaLabel)}
            </span>
          )}

          <div className={styles.previewFooter}>
            {replacePreviewVariables(fields.footer)}
          </div>
        </div>
      </div>

      <div className={styles.previewDisclaimer}>
        <ShieldCheck size={14} />
        Preview only. No email will be sent from this screen.
      </div>
    </section>
  );
}

export default function SessionMailEditTemplates() {
  const toast = useToast();

  const [templates, setTemplates] = useState([]);
  const [overview, setOverview] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedKey, setSelectedKey] = useState("");

  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const isCEO = overview?.isCEO === true;
  const canEdit = hasTemplatePermission(overview);

  const loadTemplates = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      else setLoading(true);

      try {
        const result = await fetchSessionMailTemplatesPage();
        const attendanceTemplates = (result.templates || []).filter(
          (item) => !["project_assignment", "project_resend", "project_reminder"].includes(item.category),
        );

        setTemplates(attendanceTemplates);
        setOverview(result.overview || null);
        setPageError("");

        setSelectedKey((previous) => {
          if (
            previous &&
            attendanceTemplates.some((item) => item.templateKey === previous)
          ) {
            return previous;
          }

          return attendanceTemplates[0]?.templateKey || "";
        });

        if (manual) {
          toast("Email templates refreshed successfully.", "success");
        }
      } catch (error) {
        console.error("[SessionMailEditTemplates]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load email templates",
        );

        setPageError(message);
        toast(message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    loadTemplates(false);
  }, [loadTemplates]);

  const filteredTemplates = useMemo(() => {
    const term = search.trim().toLowerCase();

    return templates.filter((template) => {
      const matchesSearch =
        !term ||
        [
          template.displayName,
          template.templateKey,
          template.subject,
          template.fields?.heading,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));

      const matchesCategory =
        categoryFilter === "all" || template.category === categoryFilter;

      return matchesSearch && matchesCategory;
    });
  }, [templates, search, categoryFilter]);

  const selectedTemplate =
    templates.find((template) => template.templateKey === selectedKey) || null;
  const selectedCanEdit = canEdit;

  const activeCount = templates.filter((template) => template.isActive).length;

  const startEditing = (group, fieldKey, value) => {
    if (!selectedCanEdit) {
      toast(
        "You need active Edit Mail Templates permission from the CEO.",
        "error",
      );
      return;
    }

    setEditing({
      templateKey: selectedKey,
      group,
      field: fieldKey,
      value: value ?? "",
    });
  };

  const setEditingValue = (value) => {
    setEditing((previous) => (previous ? { ...previous, value } : previous));
  };

  const cancelEditing = () => {
    setEditing(null);
    toast("Unsaved template changes were discarded.", "info");
  };

  const saveField = async () => {
    if (!editing || !selectedTemplate || saving) return;

    if (!selectedCanEdit) {
      toast(
        "Your Edit Mail Templates permission is missing or has expired.",
        "error",
      );
      return;
    }

    const value = String(editing.value ?? "").trim();

    if (!value) {
      toast("This template field cannot be empty.", "error");
      return;
    }

    let payload;

    if (editing.group === "subject") {
      if (value.length > 180) {
        toast("Email subject cannot exceed 180 characters.", "error");
        return;
      }

      payload = { subject: value };
    } else {
      payload = {
        [editing.group]: {
          [editing.field]: value,
        },
      };
    }

    setSaving(true);

    try {
      const result = await updateSessionMailTemplate(
        editing.templateKey,
        payload,
      );

      if (!result?.success || !result?.template) {
        throw new Error(
          result?.message || "The server did not confirm the template update.",
        );
      }

      setTemplates((previous) =>
        previous.map((template) =>
          template.templateKey === editing.templateKey
            ? result.template
            : template,
        ),
      );

      setEditing(null);

      toast(
        result.message || "Email template field saved successfully.",
        "success",
      );
    } catch (error) {
      console.error("[SessionMailTemplateSave]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to save ${editing.field || "subject"}`,
        ),
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const getEditorProps = (group, fieldKey, value) => {
    const isEditing =
      editing?.templateKey === selectedKey &&
      editing?.group === group &&
      editing?.field === fieldKey;

    return {
      isEditing,
      editorValue: isEditing ? editing.value : "",
      setEditorValue: setEditingValue,
      saving,
      canEdit: selectedCanEdit,
      onStart: () => startEditing(group, fieldKey, value),
      onCancel: cancelEditing,
      onSave: saveField,
    };
  };

  if (loading && templates.length === 0) {
    return <SessionMailPageSkeleton variant="templates" />;
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      {/* PAGE HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>EMAIL CONTENT MANAGEMENT</span>

          <h1>Edit Mail Body</h1>

          <p>
            Manage attendance and internship onboarding email content, calls to action and visual themes. Project communications have their own dedicated template library.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            onClick={() => loadTemplates(true)}
            className={styles.refreshButton}
            disabled={refreshing}
          >
          <RefreshCw size={14} className={refreshing ? styles.spin : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {/* ACCESS NOTICE */}
      <section className={styles.accessBanner}>
        <span>
          {canEdit ? <ShieldCheck size={20} /> : <LockKeyhole size={20} />}
        </span>

        <div>
          <strong>
            {isCEO
              ? "CEO template editing access"
              : canEdit
                ? "Temporary template editing access"
                : "Read-only template access"}
          </strong>

          <p>
            {isCEO
              ? "You can edit all email templates directly."
              : canEdit
                ? "Your attendance and onboarding template editing permission is active."
                : "You can preview templates. Editing requires an active Edit Mail Templates permission from the CEO."}
          </p>
        </div>

        {!isCEO && canEdit && <span className={styles.permissionBadge}>Granted</span>}
      </section>

      {pageError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />
          <div>
            <strong>Template library request failed</strong>
            <p>{pageError}</p>
          </div>
          <button type="button" onClick={() => loadTemplates(true)}>
            Retry
          </button>
        </div>
      )}

      {/* SUMMARY */}
      <section className={styles.summaryGrid}>
        <div>
          <FileText size={19} />
          <span>Templates</span>
          <strong>{templates.length}</strong>
        </div>

        <div>
          <CheckCircle2 size={19} />
          <span>Active templates</span>
          <strong>{activeCount}</strong>
        </div>

        <div>
          <Clock3 size={19} />
          <span>Editing permission</span>
          <strong>{isCEO ? "CEO" : canEdit ? "Granted" : "Read only"}</strong>
        </div>
      </section>

      {/* TEMPLATE WORKSPACE */}
      <div className={styles.workspace}>
        {/* TEMPLATE LIBRARY */}
        <aside className={styles.libraryPanel}>
          <div className={styles.panelHeading}>
            <div>
              <h2>Template library</h2>
              <p>Select a template to edit or preview.</p>
            </div>

            <span>{filteredTemplates.length}</span>
          </div>

          <div className={styles.filters}>
            <div className={styles.searchBox}>
              <Search size={15} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search templates..."
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className={styles.categorySelect}
            >
              <option value="all">All categories</option>
              <option value="missed">Missed sessions</option>
              <option value="positive">Positive milestones</option>
              <option value="milestone">Internship milestones</option>
            </select>
          </div>

          <div className={styles.templateList}>
            {filteredTemplates.map((template) => (
              <button
                type="button"
                key={template.templateKey}
                className={`${styles.templateItem} ${
                  selectedKey === template.templateKey
                    ? styles.templateItemSelected
                    : ""
                }`}
                onClick={() => {
                  setSelectedKey(template.templateKey);
                  setEditing(null);
                }}
              >
                <span
                  className={styles.templateAccent}
                  style={{
                    backgroundColor: template.design?.accentColor || "#6f9277",
                  }}
                />

                <span className={styles.templateItemContent}>
                  <strong>{template.displayName}</strong>
                  <small>{template.subject}</small>

                  <span className={styles.templateMeta}>
                    {CATEGORY_LABELS[template.category] || template.category}
                    <TemplateStatus active={template.isActive} />
                  </span>
                </span>
              </button>
            ))}

            {filteredTemplates.length === 0 && (
              <div className={styles.emptyLibrary}>
                <Search size={22} />
                <strong>No templates found</strong>
                <p>Try another search or category.</p>
              </div>
            )}
          </div>
        </aside>

        {/* EDITOR */}
        <section className={styles.editorPanel}>
          {selectedTemplate ? (
            <>
              <div className={styles.editorHeader}>
                <div>
                  <span className={styles.templateCategory}>
                    {CATEGORY_LABELS[selectedTemplate.category] ||
                      selectedTemplate.category}
                  </span>

                  <h2>{selectedTemplate.displayName}</h2>

                  <p>
                    Template key: <code>{selectedTemplate.templateKey}</code>
                  </p>
                </div>

                <TemplateStatus active={selectedTemplate.isActive} />
              </div>

              {/* SUBJECT */}
              <section className={styles.editorSection}>
                <div className={styles.sectionHeading}>
                  <span>
                    <Mail size={16} />
                  </span>
                  <div>
                    <h3>Email subject</h3>
                    <p>Subject line displayed in the recipient inbox.</p>
                  </div>
                </div>

                <EditableField
                  group="subject"
                  field={{ key: "subject", label: "Subject", type: "text" }}
                  value={selectedTemplate.subject}
                  {...getEditorProps(
                    "subject",
                    "subject",
                    selectedTemplate.subject,
                  )}
                />
              </section>

              {/* CONTENT */}
              <section className={styles.editorSection}>
                <div className={styles.sectionHeading}>
                  <span>
                    <Type size={16} />
                  </span>
                  <div>
                    <h3>Email body content</h3>
                    <p>
                      Edit each block independently. Other fields remain
                      unchanged.
                    </p>
                  </div>
                </div>

                <div className={styles.fieldsList}>
                  {TEMPLATE_FIELDS.map((field) => (
                    <EditableField
                      key={field.key}
                      group="fields"
                      field={field}
                      value={selectedTemplate.fields?.[field.key] || ""}
                      {...getEditorProps(
                        "fields",
                        field.key,
                        selectedTemplate.fields?.[field.key] || "",
                      )}
                    />
                  ))}
                </div>
              </section>

              {/* DESIGN */}
              <section className={styles.editorSection}>
                <div className={styles.sectionHeading}>
                  <span>
                    <Palette size={16} />
                  </span>
                  <div>
                    <h3>Email design</h3>
                    <p>Adjust the appearance of this template independently.</p>
                  </div>
                </div>

                <div className={styles.fieldsList}>
                  {DESIGN_FIELDS.map((field) => (
                    <EditableField
                      key={field.key}
                      group="design"
                      field={field}
                      value={selectedTemplate.design?.[field.key] || ""}
                      {...getEditorProps(
                        "design",
                        field.key,
                        selectedTemplate.design?.[field.key] || "",
                      )}
                    />
                  ))}
                </div>
              </section>

              <div className={styles.lastUpdated}>
                <Clock3 size={13} />
                Last updated: {formatDate(selectedTemplate.updatedAt)}
              </div>
            </>
          ) : (
            <div className={styles.noTemplateSelected}>
              <FileText size={29} />
              <h2>Select an email template</h2>
              <p>Choose a template from the library to inspect its content.</p>
            </div>
          )}
        </section>

        {/* PREVIEW */}
        <EmailPreview template={selectedTemplate} />
      </div>


      <footer className={styles.pageFooter}>
        <ShieldCheck size={15} />
        <p>
          Attendance and onboarding templates are managed here. Project assignment, resend and four-hour reminder templates are managed separately in Project Mail Templates.
        </p>
        <Link to="/admin/session-mails/queue">
          Queue & Activity <ArrowUpRight size={13} />
        </Link>
      </footer>
    </div>
  );
}
