import { useEffect, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { useToast } from "../../../../components/Toast/Toast";
import SessionMailPortal from "../shared/SessionMailPortal";
import {
  createCustomMailTemplate,
  updateCustomMailTemplate,
  describeSessionMailError,
} from "../../services/sessionMailApi.js";
import styles from "./CustomMail.module.css";

const EMPTY_DRAFT = {
  category: "custom",
  displayName: "New custom email template",
  subject: "An update from VELoop Rewards",
  fields: {
    eyebrow: "VELOOP REWARDS · UPDATE",
    heading: "Hello {{internName}},",
    subheading: "We have an update to share with you.",
    paragraphs: ["Add your email content here."],
    ctaLabel: "View Details",
    ctaUrl: "",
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
  isActive: true,
};

function makeDraft(template, category) {
  if (!template) return { ...EMPTY_DRAFT, category, fields: { ...EMPTY_DRAFT.fields, paragraphs: [...EMPTY_DRAFT.fields.paragraphs] }, design: { ...EMPTY_DRAFT.design } };
  return {
    category: template.category,
    displayName: template.displayName || "Custom email template",
    subject: template.subject || "",
    fields: {
      ...EMPTY_DRAFT.fields,
      ...(template.fields || {}),
      paragraphs: Array.isArray(template.fields?.paragraphs)
        ? [...template.fields.paragraphs]
        : [template.fields?.paragraph, template.fields?.secondaryParagraph].filter(Boolean),
    },
    design: { ...EMPTY_DRAFT.design, ...(template.design || {}) },
    isActive: template.isActive !== false,
  };
}

export default function CustomMailTemplateEditor({ template = null, category = "custom", onClose, onSaved }) {
  const toast = useToast();
  const [draft, setDraft] = useState(() => makeDraft(template, category));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(makeDraft(template, category));
  }, [template, category]);

  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const updateField = (key, value) => setDraft((current) => ({
    ...current,
    fields: { ...current.fields, [key]: value },
  }));
  const updateParagraph = (index, value) => setDraft((current) => ({
    ...current,
    fields: {
      ...current.fields,
      paragraphs: current.fields.paragraphs.map((paragraph, position) => position === index ? value : paragraph),
    },
  }));
  const addParagraph = () => updateField("paragraphs", [...draft.fields.paragraphs, ""]);
  const removeParagraph = (index) => updateField("paragraphs", draft.fields.paragraphs.filter((_, position) => position !== index));

  const save = async (event) => {
    event.preventDefault();
    if (!draft.displayName.trim() || !draft.subject.trim()) {
      toast("Add a template name and email subject.", "error");
      return;
    }
    if (!draft.fields.heading.trim() && !draft.fields.paragraphs.some((item) => item.trim())) {
      toast("Add a heading or at least one body paragraph.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...draft,
        category: template?.category || category,
        fields: {
          ...draft.fields,
          paragraphs: draft.fields.paragraphs.map((item) => item.trim()).filter(Boolean),
        },
      };
      const result = template?.templateKey
        ? await updateCustomMailTemplate(template.templateKey, payload)
        : await createCustomMailTemplate(payload);
      toast(result.message || "Template saved successfully.", "success");
      onSaved?.(result.template);
      onClose?.();
    } catch (error) {
      toast(describeSessionMailError(error, "Unable to save the custom template."), "error");
    } finally {
      setSaving(false);
    }
  };

  const isResend = (template?.category || category) === "custom_resend";

  return (
    <SessionMailPortal className={styles.modalBackdrop} onClose={onClose} closeDisabled={saving}>
      <section className={styles.editorModal} role="dialog" aria-modal="true" aria-labelledby="custom-template-title">
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.eyebrow}>{isResend ? "RESEND CONTENT" : "CUSTOM MAIL TEMPLATE"}</span>
            <h2 id="custom-template-title">{template ? "Edit template" : "Create a template"}</h2>
            <p>Build the email content used by the Custom Mail queue.</p>
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} disabled={saving} aria-label="Close editor"><X size={18} /></button>
        </header>
        <form onSubmit={save} className={styles.editorForm}>
          <div className={styles.editorGrid}>
            <label className={styles.field}><span>Template name</span><input value={draft.displayName} onChange={(event) => update("displayName", event.target.value)} maxLength={120} required /></label>
            <label className={styles.field}><span>Email subject</span><input value={draft.subject} onChange={(event) => update("subject", event.target.value)} maxLength={180} required /></label>
            <label className={styles.field}><span>Eyebrow</span><input value={draft.fields.eyebrow} onChange={(event) => updateField("eyebrow", event.target.value)} maxLength={180} /></label>
            <label className={styles.field}><span>Main heading</span><input value={draft.fields.heading} onChange={(event) => updateField("heading", event.target.value)} maxLength={240} /></label>
            <label className={`${styles.field} ${styles.fullField}`}><span>Subheading</span><textarea rows={2} value={draft.fields.subheading} onChange={(event) => updateField("subheading", event.target.value)} maxLength={500} /></label>
          </div>

          <div className={styles.paragraphEditor}>
            <div className={styles.paragraphHeader}><div><b>Email body paragraphs</b><small>Add as many paragraphs as this template needs.</small></div><button type="button" className={styles.secondaryButton} onClick={addParagraph}><Plus size={14} /> Add paragraph</button></div>
            {draft.fields.paragraphs.map((paragraph, index) => (
              <div className={styles.paragraphRow} key={`paragraph-${index}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <textarea rows={3} value={paragraph} onChange={(event) => updateParagraph(index, event.target.value)} placeholder={`Email paragraph ${index + 1}`} />
                <button type="button" className={styles.removeButton} onClick={() => removeParagraph(index)} disabled={draft.fields.paragraphs.length === 1} aria-label="Remove paragraph"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>

          <div className={styles.editorGrid}>
            <label className={styles.field}><span>CTA button text</span><input value={draft.fields.ctaLabel} onChange={(event) => updateField("ctaLabel", event.target.value)} maxLength={100} /></label>
            <label className={styles.field}><span>CTA link</span><input value={draft.fields.ctaUrl} onChange={(event) => updateField("ctaUrl", event.target.value)} placeholder="https://..." maxLength={1000} /></label>
            <label className={`${styles.field} ${styles.fullField}`}><span>Email footer</span><textarea rows={2} value={draft.fields.footer} onChange={(event) => updateField("footer", event.target.value)} maxLength={1000} /></label>
          </div>

          <div className={styles.designFields}>
            <label className={styles.field}><span>Accent colour</span><input type="color" value={draft.design.accentColor} onChange={(event) => update("design", { ...draft.design, accentColor: event.target.value })} /></label>
            <label className={styles.field}><span>Button colour</span><input type="color" value={draft.design.buttonColor} onChange={(event) => update("design", { ...draft.design, buttonColor: event.target.value })} /></label>
            <label className={styles.field}><span>Font family</span><select value={draft.design.fontFamily} onChange={(event) => update("design", { ...draft.design, fontFamily: event.target.value })}><option>Nunito</option><option>Poppins</option><option>Arial</option></select></label>
          </div>
          <label className={styles.activeToggle}><input type="checkbox" checked={draft.isActive} onChange={(event) => update("isActive", event.target.checked)} /> Template is active and available for assignment</label>
          <footer className={styles.modalFooter}><button type="button" className={styles.secondaryButton} onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? <span className={styles.buttonSpinner} /> : <Check size={15} />}{saving ? "Saving template..." : "Save template"}</button></footer>
        </form>
      </section>
    </SessionMailPortal>
  );
}
