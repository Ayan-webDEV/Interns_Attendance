import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FilePlus2,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useToast } from "../../../../components/Toast/Toast";
import {
  describeSessionMailError,
  fetchCustomMailRecipients,
  fetchCustomMailTemplates,
  lookupCustomMailRecipients,
  sendCustomMail,
  sendCustomMailTest,
} from "../../services/sessionMailApi.js";
import CustomMailTemplateEditor from "./CustomMailTemplateEditor.jsx";
import styles from "./CustomMail.module.css";

const PATHS = {
  send: "/admin/session-mails/custom-mails/send",
  resend: "/admin/session-mails/custom-mails/resend",
  recipients: "/admin/session-mails/custom-mails/recipients",
};

function parseEmails(value) {
  return [
    ...new Set(
      String(value || "")
        .split(/[\s,;]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

function validEmail(value) {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function SkeletonPanel({ rows = 4, label = "Loading custom mail section" }) {
  return (
    <section className={styles.page} aria-busy="true" aria-label={label}>
      <div className={styles.skeletonHeader}>
        <div>
          <i />
          <b />
          <span />
        </div>
        <em />
      </div>
      <div className={styles.skeletonMetrics}>
        <i />
        <i />
        <i />
      </div>
      <div className={styles.skeletonPanel}>
        <div />
        <div />
        {Array.from({ length: rows }, (_, index) => (
          <i key={index} />
        ))}
      </div>
    </section>
  );
}

function SectionNav({ active }) {
  return (
    <nav className={styles.sectionNav} aria-label="Custom mail sections">
      <Link
        className={active === "send" ? styles.sectionActive : ""}
        to={PATHS.send}
      >
        <Send size={15} /> Send Custom Mails
      </Link>
      <Link
        className={active === "resend" ? styles.sectionActive : ""}
        to={PATHS.resend}
      >
        <FilePlus2 size={15} /> Add Resend Content
      </Link>
      <Link
        className={active === "recipients" ? styles.sectionActive : ""}
        to={PATHS.recipients}
      >
        <Users size={15} /> Recipients
      </Link>
    </nav>
  );
}

function Header({ title, description, action }) {
  return (
    <header className={styles.pageHeader}>
      <div>
        <span className={styles.eyebrow}>
          VELOOP REWARDS / CUSTOM COMMUNICATIONS
        </span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}

function ComposePanel() {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState("");
  const [subject, setSubject] = useState("");
  const [senderName, setSenderName] = useState("VELoop Consultancy Services");
  const [recipientsText, setRecipientsText] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [fields, setFields] = useState({
    eyebrow: "",
    heading: "",
    subheading: "",
    paragraphs: [""],
    ctaLabel: "",
    ctaUrl: "",
    footer: "",
  });
  const [lookup, setLookup] = useState([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [sending, setSending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);

  const emails = useMemo(() => parseEmails(recipientsText), [recipientsText]);
  const invalidEmails = useMemo(
    () => emails.filter((email) => !validEmail(email)),
    [emails],
  );

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetchCustomMailTemplates("custom");
      const available = (response.templates || []).filter(
        (item) => item.isActive,
      );
      setTemplates(available);
      if (available.length) {
        const first = available[0];
        setSelectedKey(first.templateKey);
        setSubject(first.subject || "");
        setFields({
          eyebrow: first.fields?.eyebrow || "",
          heading: first.fields?.heading || "",
          subheading: first.fields?.subheading || "",
          paragraphs: Array.isArray(first.fields?.paragraphs)
            ? [...first.fields.paragraphs]
            : [first.fields?.paragraph || ""].filter(Boolean),
          ctaLabel: first.fields?.ctaLabel || "",
          ctaUrl: first.fields?.ctaUrl || "",
          footer: first.fields?.footer || "",
        });
      }
    } catch (error) {
      toast(
        describeSessionMailError(
          error,
          "Unable to load custom mail templates.",
        ),
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (!emails.length || invalidEmails.length) {
      setLookup([]);
      setLookupError("");
      setLookupLoading(false);
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLookupLoading(true);
      setLookupError("");
      try {
        const chunks = [];
        for (let index = 0; index < emails.length; index += 100)
          chunks.push(emails.slice(index, index + 100));
        const results = await Promise.all(
          chunks.map((chunk) => lookupCustomMailRecipients(chunk)),
        );
        if (!cancelled)
          setLookup(results.flatMap((item) => item.recipients || []));
      } catch (error) {
        if (!cancelled) {
          setLookupError(
            error?.message ||
              "Name lookup failed. You can still retry the lookup.",
          );
          setLookup([]);
        }
      } finally {
        if (!cancelled) setLookupLoading(false);
      }
    }, 550);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [emails.join("|")]);

  const chooseTemplate = (key) => {
    const selected = templates.find((item) => item.templateKey === key);
    if (!selected) return;
    setSelectedKey(key);
    setSubject(selected.subject || "");
    setFields({
      eyebrow: selected.fields?.eyebrow || "",
      heading: selected.fields?.heading || "",
      subheading: selected.fields?.subheading || "",
      paragraphs: Array.isArray(selected.fields?.paragraphs)
        ? [...selected.fields.paragraphs]
        : [selected.fields?.paragraph || ""].filter(Boolean),
      ctaLabel: selected.fields?.ctaLabel || "",
      ctaUrl: selected.fields?.ctaUrl || "",
      footer: selected.fields?.footer || "",
    });
    setResult(null);
  };

  const updateField = (key, value) =>
    setFields((current) => ({ ...current, [key]: value }));
  const updateParagraph = (index, value) =>
    setFields((current) => ({
      ...current,
      paragraphs: current.paragraphs.map((item, position) =>
        position === index ? value : item,
      ),
    }));
  const addParagraph = () =>
    updateField("paragraphs", [...fields.paragraphs, ""]);
  const removeParagraph = (index) =>
    updateField(
      "paragraphs",
      fields.paragraphs.filter((_, position) => position !== index),
    );

  const payload = () => ({
    templateKey: selectedKey,
    subject,
    senderName,
    fields: {
      ...fields,
      paragraphs: fields.paragraphs.filter((item) => item.trim()),
    },
  });

  const handleSend = async () => {
    if (!selectedKey || !subject.trim())
      return toast("Select a template and enter an email subject.", "error");
    if (!emails.length || invalidEmails.length)
      return toast("Enter valid recipient email addresses.", "error");
    if (emails.length > 500)
      return toast(
        "A campaign can contain up to 500 unique recipients.",
        "error",
      );
    if (lookupLoading)
      return toast("Wait until recipient names have finished loading.", "info");
    if (
      !fields.heading.trim() &&
      !fields.paragraphs.some((item) => item.trim())
    )
      return toast("Add a heading or at least one body paragraph.", "error");
    setSending(true);
    setResult(null);
    try {
      const response = await sendCustomMail({
        ...payload(),
        recipients: emails,
      });
      setResult(response);
      toast(
        response.message || "Custom emails were added to the queue.",
        response.failed ? "warning" : "success",
      );
    } catch (error) {
      toast(
        describeSessionMailError(error, "Unable to queue custom emails."),
        "error",
      );
    } finally {
      setSending(false);
    }
  };

  const handleTest = async () => {
    if (!validEmail(testEmail.trim()))
      return toast("Enter a valid test recipient email.", "error");
    if (!selectedKey || !subject.trim())
      return toast("Select a template and enter an email subject.", "error");
    setTesting(true);
    try {
      const response = await sendCustomMailTest({
        ...payload(),
        email: testEmail.trim(),
      });
      toast(response.message || "Test email queued.", "success");
    } catch (error) {
      toast(
        describeSessionMailError(error, "Unable to queue test email."),
        "error",
      );
    } finally {
      setTesting(false);
    }
  };

  if (loading)
    return <SkeletonPanel rows={7} label="Loading custom mail composer" />;

  return (
    <div className={styles.contentStack}>
      <div className={styles.noticeStrip}>
        <ShieldCheck size={17} />
        <div>
          <b>Queue-first delivery</b>
          <span>
            Each address receives a separate email through your configured Brevo
            sender. A reminder is scheduled 90 minutes after that recipient’s
            first email is successfully sent.
          </span>
        </div>
      </div>
      <div className={styles.composeGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.sectionEyebrow}>MESSAGE SETUP</span>
              <h2>Compose your email</h2>
              <p>
                Choose a starting template, then customise every content field.
              </p>
            </div>
            <span className={styles.countBadge}>
              {templates.length} templates
            </span>
          </div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>Starting template</span>
              <select
                value={selectedKey}
                onChange={(event) => chooseTemplate(event.target.value)}
              >
                {templates.map((template) => (
                  <option
                    key={template.templateKey}
                    value={template.templateKey}
                  >
                    {template.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span>Email subject</span>
              <input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                maxLength={180}
                placeholder="Enter subject"
              />
            </label>
            <label className={styles.field}>
              <span>Sender display name</span>
              <input
                value={senderName}
                onChange={(event) => setSenderName(event.target.value)}
                maxLength={80}
                placeholder="VELoop Rewards"
              />
            </label>
            <label className={styles.field}>
              <span>Sender email</span>
              <div className={styles.readOnlyField}>
                Uses the active verified Brevo sender <ShieldCheck size={14} />
              </div>
            </label>
            <label className={styles.field}>
              <span>Eyebrow</span>
              <input
                value={fields.eyebrow}
                onChange={(event) => updateField("eyebrow", event.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span>Main heading</span>
              <input
                value={fields.heading}
                onChange={(event) => updateField("heading", event.target.value)}
              />
            </label>
            <label className={`${styles.field} ${styles.fullField}`}>
              <span>Subheading</span>
              <textarea
                rows={2}
                value={fields.subheading}
                onChange={(event) =>
                  updateField("subheading", event.target.value)
                }
              />
            </label>
          </div>

          <div className={styles.mergeFieldNote}>
            <b>Personalisation fields</b>
            <span>
              Use these placeholders in the heading, subheading or body. When a
              sent offer is matched by email, only the name, intern ID, mode and
              duration are available for personalisation. Unmatched addresses
              are addressed as Candidate.
            </span>
            <div>
              {[
                "{{internName}}",
                "{{internId}}",
                "{{mode}}",
                "{{duration}}",
              ].map((field) => (
                <code key={field}>{field}</code>
              ))}
            </div>
          </div>
          <div className={styles.paragraphEditor}>
            <div className={styles.paragraphHeader}>
              <div>
                <b>Body content</b>
                <small>
                  Add and remove as many paragraphs as the message needs.
                </small>
              </div>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={addParagraph}
              >
                <Plus size={14} /> Add paragraph
              </button>
            </div>
            {fields.paragraphs.map((paragraph, index) => (
              <div className={styles.paragraphRow} key={`body-${index}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <textarea
                  rows={3}
                  value={paragraph}
                  onChange={(event) =>
                    updateParagraph(index, event.target.value)
                  }
                  placeholder={`Paragraph ${index + 1}`}
                />
                <button
                  type="button"
                  className={styles.removeButton}
                  onClick={() => removeParagraph(index)}
                  disabled={fields.paragraphs.length === 1}
                  aria-label="Remove paragraph"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>CTA button text</span>
              <input
                value={fields.ctaLabel}
                onChange={(event) =>
                  updateField("ctaLabel", event.target.value)
                }
                placeholder="e.g. View Details"
              />
            </label>
            <label className={styles.field}>
              <span>CTA link</span>
              <input
                value={fields.ctaUrl}
                onChange={(event) => updateField("ctaUrl", event.target.value)}
                placeholder="https://..."
              />
            </label>
            <label className={`${styles.field} ${styles.fullField}`}>
              <span>Email footer</span>
              <textarea
                rows={2}
                value={fields.footer}
                onChange={(event) => updateField("footer", event.target.value)}
              />
            </label>
          </div>
          {/* <div className={styles.formFooter}>
            <label className={styles.testInput}>
              <span>Test recipient</span>
              <input
                value={testEmail}
                onChange={(event) => setTestEmail(event.target.value)}
                placeholder="your-email@example.com"
              />
            </label>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleTest}
              disabled={testing || sending}
            >
              {testing ? (
                <span className={styles.buttonSpinner} />
              ) : (
                <Mail size={15} />
              )}
              {testing ? "Queueing test..." : "Send test mail"}
            </button>
          </div> */}
        </section>

        <aside className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.sectionEyebrow}>RECIPIENTS</span>
              <h2>Who should receive it?</h2>
              <p>
                Paste one or multiple email addresses. Commas, spaces and new
                lines are supported.
              </p>
            </div>
          </div>
          <label className={styles.field}>
            <span>Recipient email addresses</span>
            <textarea
              className={styles.recipientTextarea}
              rows={8}
              value={recipientsText}
              onChange={(event) => {
                setRecipientsText(event.target.value);
                setResult(null);
              }}
              placeholder={
                "intern1@example.com\nintern2@example.com\nintern3@example.com"
              }
            />
          </label>
          <div className={styles.recipientCount}>
            <b>{emails.length}</b> unique recipient
            {emails.length === 1 ? "" : "s"}{" "}
            <span>
              {invalidEmails.length ? `${invalidEmails.length} invalid` : ""}
            </span>
          </div>
          {invalidEmails.length > 0 && (
            <div className={styles.inlineError}>
              <AlertCircle size={14} />
              Invalid: {invalidEmails.join(", ")}
            </div>
          )}
          {lookupLoading && (
            <div className={styles.lookupLoading}>
              <span className={styles.buttonSpinner} /> Fetching names and
              internship details from Offer Letter records...
            </div>
          )}
          {lookupError && (
            <div className={styles.inlineError}>
              <AlertCircle size={14} />
              {lookupError}
            </div>
          )}
          {!!lookup.length && !lookupLoading && (
            <div className={styles.recipientPreview}>
              <div className={styles.previewHeader}>
                <b>Recipient matching</b>
                <span>
                  {lookup.filter((item) => item.found).length} records matched
                </span>
              </div>
              {lookup.slice(0, 8).map((item) => (
                <div className={styles.recipientRow} key={item.email}>
                  <div className={styles.recipientAvatar}>
                    {(item.name || "A").slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <b>{item.name || "Candidate"}</b>
                    <span>
                      {item.email}
                      {item.internId ? ` · ${item.internId}` : ""}
                      {item.mode ? ` · ${item.mode}` : ""}
                      {item.duration ? ` · ${item.duration}` : ""}
                    </span>
                  </div>
                  <em
                    className={
                      item.found ? styles.matchFound : styles.matchFallback
                    }
                  >
                    {item.found ? "Offer found" : "Candidate"}
                  </em>
                </div>
              ))}
              {lookup.length > 8 && (
                <small className={styles.moreRecipients}>
                  and {lookup.length - 8} more recipient(s)
                </small>
              )}
            </div>
          )}
          <div className={styles.reminderInfo}>
            <Clock3 size={17} />
            <div>
              <b>Sequential 90-minute reminder</b>
              <p>
                Each queued recipient is assigned the next active resend
                template. After template 5, assignment starts again at template
                1. A reminder is queued only after the primary message is sent
                successfully.
              </p>
              <Link to={PATHS.resend}>
                Manage resend content <ArrowRight size={13} />
              </Link>
            </div>
          </div>
          <button
            type="button"
            className={styles.primaryButtonWide}
            onClick={handleSend}
            disabled={
              sending ||
              testing ||
              !emails.length ||
              invalidEmails.length > 0 ||
              lookupLoading ||
              !selectedKey
            }
          >
            {sending ? (
              <span className={styles.buttonSpinner} />
            ) : (
              <Send size={16} />
            )}
            {sending
              ? "Queueing individual emails..."
              : `Send to all ${emails.length || "recipients"}`}
          </button>
          {result && (
            <div className={styles.successResult}>
              <CheckCircle2 size={17} />
              <div>
                <b>{result.queued} recipient email(s) queued</b>
                <span>
                  {result.failed
                    ? `${result.failed} failed to queue. `
                    : "All accepted recipients have their own queue record. "}
                  Campaign ID: {result.campaignId}
                </span>
                <Link to={PATHS.recipients}>
                  View recipients <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function ResendPanel() {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetchCustomMailTemplates("custom_resend");
      setTemplates(response.templates || []);
    } catch (error) {
      toast(
        describeSessionMailError(error, "Unable to load resend content."),
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);
  if (loading)
    return <SkeletonPanel rows={5} label="Loading resend content templates" />;
  const active = templates.filter((item) => item.isActive);
  return (
    <div className={styles.contentStack}>
      <div className={styles.noticeStrip}>
        <Clock3 size={17} />
        <div>
          <b>Reminder timing: 1 hour 30 minutes</b>
          <span>
            The timer starts only after the initial custom email has been
            accepted by Brevo. Failed or still-queued primary emails do not
            trigger a reminder.
          </span>
        </div>
      </div>
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <span className={styles.sectionEyebrow}>
              SEQUENTIAL CONTENT LIBRARY
            </span>
            <h2>Resend templates</h2>
            <p>
              Each bulk campaign starts from template 1 and follows this order.
              Once the last active template is used, assignment loops back to
              the first.
            </p>
          </div>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus size={15} /> Add resend content
          </button>
        </div>
        <div className={styles.sequenceFlow}>
          {active.map((template, index) => (
            <div className={styles.sequenceCard} key={template.templateKey}>
              <div className={styles.sequenceNumber}>{index + 1}</div>
              <div>
                <span className={styles.sequenceLabel}>
                  RECIPIENT {index + 1}
                  {index === 0 ? " · THEN REPEATS" : ""}
                </span>
                <b>{template.displayName}</b>
                <small>{template.subject}</small>
              </div>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setEditing(template);
                  setEditorOpen(true);
                }}
              >
                Edit
              </button>
            </div>
          ))}
        </div>
        {!active.length && (
          <div className={styles.emptyState}>
            <Mail size={22} />
            <b>No active resend templates</b>
            <span>
              Create at least one template before launching a custom mail
              campaign.
            </span>
          </div>
        )}
        <div className={styles.libraryFooter}>
          <span>
            <b>{active.length}</b> active / {templates.length} total
          </span>
          <Link to="/admin/session-mails/custom-templates">
            Open complete template library <ArrowRight size={13} />
          </Link>
        </div>
      </div>
      {editorOpen && (
        <CustomMailTemplateEditor
          template={editing}
          category="custom_resend"
          onClose={() => setEditorOpen(false)}
          onSaved={() => load()}
        />
      )}
    </div>
  );
}

function RecipientsPanel() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    queued: 0,
    sending: 0,
    sent: 0,
    failed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const load = useCallback(
    async (manual = false) => {
      setLoading(true);
      try {
        const response = await fetchCustomMailRecipients({
          page,
          limit: 20,
          search,
          status,
        });
        setItems(response.recipients || []);
        setTotal(response.total || 0);
        setTotalPages(response.totalPages || 1);
        setSummary(
          response.summary || { queued: 0, sending: 0, sent: 0, failed: 0 },
        );
        if (manual)
          toast("Custom mail recipient history refreshed.", "success");
      } catch (error) {
        toast(
          describeSessionMailError(
            error,
            "Unable to load custom mail recipients.",
          ),
          "error",
        );
      } finally {
        setLoading(false);
      }
    },
    [page, search, status, toast],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setPage(1);
  }, [search, status]);
  if (loading && !items.length)
    return (
      <SkeletonPanel rows={6} label="Loading custom mail recipient history" />
    );
  return (
    <div className={styles.contentStack}>
      <div className={styles.metricsGrid}>
        <div>
          <span className={styles.metricIcon}>
            <Clock3 size={17} />
          </span>
          <small>Queued</small>
          <b>{summary.queued}</b>
        </div>
        <div>
          <span className={styles.metricIcon}>
            <Activity size={17} />
          </span>
          <small>Sending</small>
          <b>{summary.sending}</b>
        </div>
        <div>
          <span className={styles.metricIcon}>
            <CheckCircle2 size={17} />
          </span>
          <small>Sent</small>
          <b>{summary.sent}</b>
        </div>
        <div>
          <span className={styles.metricIcon}>
            <AlertCircle size={17} />
          </span>
          <small>Failed</small>
          <b>{summary.failed}</b>
        </div>
      </div>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <span className={styles.sectionEyebrow}>DELIVERY TRACKING</span>
            <h2>Custom mail recipients</h2>
            <p>
              Every initial message and reminder has a separate record in the
              Session Mail database.
            </p>
          </div>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => load(true)}
            disabled={loading}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <div className={styles.tableFilters}>
          <label className={styles.searchField}>
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, intern ID or campaign"
            />
          </label>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="queued">Queued</option>
            <option value="sending">Sending</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
          </select>
        </div>
        {loading ? (
          <div className={styles.inlineLoading}>
            <span className={styles.buttonSpinner} /> Updating recipient list...
          </div>
        ) : null}
        <div className={styles.tableScroll}>
          <table className={styles.recipientTable}>
            <thead>
              <tr>
                <th>RECIPIENT</th>
                <th>INTERN DETAILS</th>
                <th>MAIL TYPE</th>
                <th>STATUS</th>
                <th>QUEUED / SENT</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <b>{item.name || "Candidate"}</b>
                    <span>{item.email}</span>
                  </td>
                  <td>
                    <b>{item.internId || "—"}</b>
                    <span>
                      {item.mode || ""}
                      {item.mode && item.duration ? " · " : ""}
                      {item.duration || ""}
                    </span>
                  </td>
                  <td>
                    <b>
                      {item.eventType === "custom_mail_reminder"
                        ? "Reminder"
                        : item.eventType === "custom_mail_test"
                          ? "Test mail"
                          : "Custom mail"}
                    </b>
                    <span>{item.templateKey}</span>
                    {item.reminderTemplateName &&
                      ["custom_mail", "custom_mail_test"].includes(
                        item.eventType,
                      ) && (
                        <small className={styles.reminderAssignment}>
                          Reminder: {item.reminderTemplateName}
                          {item.reminderScheduledAt
                            ? ` · scheduled ${formatDate(item.reminderScheduledAt)}`
                            : " · pending first delivery"}
                        </small>
                      )}
                  </td>
                  <td>
                    <span
                      className={`${styles.statusPill} ${styles[`status_${item.status}`] || ""}`}
                    >
                      {item.status}
                    </span>
                    {item.lastError && (
                      <small className={styles.errorText}>
                        {item.lastError}
                      </small>
                    )}
                  </td>
                  <td>
                    <b>{formatDate(item.sentAt || item.createdAt)}</b>
                    <span>
                      {item.sentAt
                        ? "Delivered"
                        : `Scheduled ${formatDate(item.availableAt)}`}
                    </span>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan="5">
                    <div className={styles.emptyState}>
                      <Mail size={22} />
                      <b>No matching recipients</b>
                      <span>
                        Recipients appear here when custom emails or test emails
                        are queued.
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className={styles.tableFooter}>
          <span>
            Showing {items.length ? (page - 1) * 20 + 1 : 0}–
            {Math.min(page * 20, total)} of {total} records
          </span>
          <div>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={page <= 1 || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </button>
            <b>
              Page {page} / {totalPages}
            </b>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={page >= totalPages || loading}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function CustomMailPage() {
  const location = useLocation();
  const active = location.pathname.endsWith("/resend")
    ? "resend"
    : location.pathname.endsWith("/recipients")
      ? "recipients"
      : "send";
  const heading =
    active === "resend"
      ? [
          "Add resend content",
          "Manage the content that is sent as the automated 90-minute follow-up.",
        ]
      : active === "recipients"
        ? [
            "Recipients",
            "Review every custom message, test delivery and scheduled reminder.",
          ]
        : [
            "Send custom mails",
            "Create a personalised email and deliver it to one or many recipients through the Session Mail queue.",
          ];
  return (
    <main className={styles.page}>
      <Header title={heading[0]} description={heading[1]} />
      <SectionNav active={active} />
      {active === "send" ? (
        <ComposePanel />
      ) : active === "resend" ? (
        <ResendPanel />
      ) : (
        <RecipientsPanel />
      )}
    </main>
  );
}
