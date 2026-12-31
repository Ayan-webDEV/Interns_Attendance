import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, FileText, Plus, RefreshCw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { useToast } from "../../../../components/Toast/Toast";
import {
  describeSessionMailError,
  fetchCustomMailTemplates,
} from "../../services/sessionMailApi.js";
import CustomMailTemplateEditor from "./CustomMailTemplateEditor.jsx";
import styles from "./CustomMail.module.css";

function TemplateSkeleton() {
  return <main className={styles.page} aria-busy="true" aria-label="Loading custom email templates"><div className={styles.skeletonHeader}><div><i /><b /><span /></div><em /></div><div className={styles.skeletonTabs}><i /><i /></div><div className={styles.templateGrid}>{Array.from({ length: 6 }, (_, index) => <div className={styles.templateSkeletonCard} key={index}><i /><b /><span /><span /><em /></div>)}</div></main>;
}

export default function CustomMailTemplatesPage() {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState("custom");
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true); else setLoading(true);
    try {
      const response = await fetchCustomMailTemplates("all");
      setTemplates(response.templates || []);
      if (manual) toast("Custom templates refreshed.", "success");
    } catch (error) {
      toast(describeSessionMailError(error, "Unable to load custom templates."), "error");
    } finally { setLoading(false); setRefreshing(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates.filter((template) => {
      const matchCategory = template.category === filter;
      const matchSearch = !term || [template.displayName, template.templateKey, template.subject, template.fields?.heading].some((value) => String(value || "").toLowerCase().includes(term));
      return matchCategory && matchSearch;
    });
  }, [templates, filter, search]);

  const customCount = templates.filter((item) => item.category === "custom").length;
  const resendCount = templates.filter((item) => item.category === "custom_resend").length;

  if (loading) return <TemplateSkeleton />;

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div><span className={styles.eyebrow}>VELOOP REWARDS / EMAIL CONTENT</span><h1>Edit custom templates</h1><p>Manage the starting email templates and sequential resend content used by Custom Mail operations.</p></div>
        <div className={styles.headerActions}><button type="button" className={styles.secondaryButton} onClick={() => load(true)} disabled={refreshing}><RefreshCw size={14} /> Refresh</button><button type="button" className={styles.primaryButton} onClick={() => { setEditing(null); setEditorOpen(true); }}><Plus size={15} /> Add {filter === "custom" ? "custom mail" : "resend"} template</button></div>
      </header>
      <div className={styles.noticeStrip}><FileText size={17} /><div><b>Template assignment</b><span>Custom Mail templates are used as starting content in the composer. Resend Custom Mail templates are assigned sequentially per campaign and wrap back to the first active template.</span></div></div>
      <div className={styles.templateTabs}>
        <button type="button" className={filter === "custom" ? styles.templateTabActive : ""} onClick={() => setFilter("custom")}>Custom mails <span>{customCount}</span></button>
        <button type="button" className={filter === "custom_resend" ? styles.templateTabActive : ""} onClick={() => setFilter("custom_resend")}>Resend custom mails <span>{resendCount}</span></button>
      </div>
      <div className={styles.templateLibraryHeader}><div><h2>{filter === "custom" ? "Custom mail templates" : "Resend custom mail templates"}</h2><p>{filter === "custom" ? "Select one of these templates in the Send Custom Mails composer and customise it for each campaign." : "Each bulk campaign starts with the first active template and moves sequentially through this list."}</p></div><label className={styles.searchField}><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search templates" /></label></div>
      <div className={styles.templateGrid}>
        {filtered.map((template, index) => <article className={`${styles.templateCard} ${!template.isActive ? styles.templateInactive : ""}`} key={template.templateKey}>
          <div className={styles.templateCardTop}><span className={styles.templateNumber}>{filter === "custom_resend" ? `STEP ${index + 1}` : "CUSTOM TEMPLATE"}</span><span className={template.isActive ? styles.activeTag : styles.inactiveTag}>{template.isActive ? "Active" : "Inactive"}</span></div>
          <h3>{template.displayName}</h3><p className={styles.templateSubject}>{template.subject}</p><div className={styles.templatePreview}><small>{template.fields?.eyebrow || "VELOOP REWARDS"}</small><b>{template.fields?.heading || "Email heading"}</b><span>{template.fields?.subheading || "Email subheading"}</span><p>{(template.fields?.paragraphs || []).slice(0, 2).join(" ") || "No body paragraphs have been added."}</p></div>
          <div className={styles.templateCardFooter}><span>{template.fields?.paragraphs?.length || 0} body paragraphs</span><button type="button" className={styles.secondaryButton} onClick={() => { setEditing(template); setEditorOpen(true); }}>Edit template</button></div>
        </article>)}
        {!filtered.length && <div className={styles.emptyState}><FileText size={22} /><b>No templates found</b><span>Try another search or create a new template.</span></div>}
      </div>
      <div className={styles.libraryFooter}><Link to="/admin/session-mails/custom-mails/send"><ArrowLeft size={13} /> Back to Custom Mail</Link><span>{filtered.length} template(s) displayed</span></div>
      {editorOpen && <CustomMailTemplateEditor template={editing} category={filter} onClose={() => setEditorOpen(false)} onSaved={() => load()} />}
    </main>
  );
}
