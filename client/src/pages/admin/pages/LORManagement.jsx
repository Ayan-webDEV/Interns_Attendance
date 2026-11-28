import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Check,
  CheckSquare,
  Clipboard,
  ExternalLink,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { api, apiUrl } from "../../../lib/api.js";
import styles from "./LORManagement.module.css";

const TEMPLATES = [1, 2, 3, 4].map((number) => ({
  value: `LOR_Template_${number}.pdf`,
  label: `Template ${number}`,
}));

const EMPTY_MANUAL = {
  name: "",
  email: "",
  internId: "",
  domain: "",
  internshipStartDate: "",
  internshipDuration: "",
};

const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

const statusClass = (status) => {
  if (status === "issued" || status === "sent") return styles.success;
  if (status === "revoked" || status === "failed") return styles.danger;
  return styles.pending;
};

export default function LORManagement({
  group,
  groupMembers = [],
  session,
  notify,
}) {
  const [tab, setTab] = useState("registered");
  const [templateName, setTemplateName] = useState(TEMPLATES[0].value);
  const [selectedIds, setSelectedIds] = useState([]);
  const [eligible, setEligible] = useState([]);
  const [records, setRecords] = useState([]);
  const [manual, setManual] = useState(EMPTY_MANUAL);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [emailFilter, setEmailFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [verifyReference, setVerifyReference] = useState("");
  const [verification, setVerification] = useState(null);

  const registeredMembers = useMemo(
    () =>
      groupMembers.filter(
        (intern) => intern.offerSentStatus !== "manual_admin_addition",
      ),
    [groupMembers],
  );

  const loadEligible = useCallback(async () => {
    if (!group?._id) return;
    setLoading(true);
    try {
      const data = await api(`/lor/groups/${group._id}/eligible-interns`, {
        token: session.token,
      });
      setEligible(data.interns || []);
    } catch (error) {
      notify(error.message || "Could not load eligible interns.");
    } finally {
      setLoading(false);
    }
  }, [group?._id, session.token, notify]);

  const loadRecords = useCallback(async () => {
    if (!group?._id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        groupId: group._id,
        page: "1",
        limit: "100",
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (emailFilter) params.set("emailStatus", emailFilter);
      const data = await api(`/lor/records?${params.toString()}`, {
        token: session.token,
      });
      setRecords(data.records || []);
    } catch (error) {
      notify(error.message || "Could not load LOR records.");
    } finally {
      setLoading(false);
    }
  }, [group?._id, session.token, notify, search, statusFilter, emailFilter]);

  useEffect(() => {
    setSelectedIds(
      registeredMembers
        .filter((intern) => intern.lorListSelection?.selected === true)
        .map((intern) => String(intern._id)),
    );
  }, [registeredMembers]);

  useEffect(() => {
    loadEligible();
  }, [loadEligible]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const toggleIntern = (id) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const saveSelection = async () => {
    setBusy(true);
    try {
      await api(`/groups/${group._id}/lor/selection`, {
        token: session.token,
        method: "PUT",
        body: JSON.stringify({ internIds: selectedIds }),
      });
      notify("LOR List selection saved.");
      await loadEligible();
    } catch (error) {
      notify(error.message || "Could not save LOR selection.");
    } finally {
      setBusy(false);
    }
  };

  const prepareSelected = async () => {
    if (!selectedIds.length) {
      notify("Select at least one registered intern first.");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const data = await api("/lor/prepare", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({
          groupId: group._id,
          internIds: selectedIds,
          templateName,
        }),
      });
      setResult(data);
      notify(`${data.preparedCount || 0} LOR record(s) prepared.`);
      await Promise.all([loadEligible(), loadRecords()]);
      setTab("records");
    } catch (error) {
      notify(error.message || "LOR preparation failed.");
    } finally {
      setBusy(false);
    }
  };

  const prepareManual = async (event) => {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const data = await api("/lor/prepare-manual", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({
          groupId: group._id,
          manualIntern: {
            ...manual,
            internId: manual.internId.trim().toUpperCase(),
          },
          templateName,
        }),
      });
      setResult({
        message: data.message,
        records: [data.record],
        preparedCount: 1,
        failedCount: 0,
        failures: [],
      });
      setManual(EMPTY_MANUAL);
      notify(data.message || "Manual LOR prepared.");
      await loadRecords();
      setTab("records");
    } catch (error) {
      notify(error.message || "Manual LOR preparation failed.");
    } finally {
      setBusy(false);
    }
  };

  const sendRecord = async (record) => {
    const isResend = record.emailStatus === "sent";
    if (
      !window.confirm(
        `${isResend ? "Resend" : "Send"} the LOR link to ${record.intern.email}?`,
      )
    )
      return;
    setBusy(true);
    try {
      await api(`/lor/records/${record.id}/${isResend ? "resend" : "send"}`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({}),
      });
      notify("LOR email sent successfully.");
      await loadRecords();
    } catch (error) {
      notify(error.message || "LOR email could not be sent.");
      await loadRecords();
    } finally {
      setBusy(false);
    }
  };

  const revokeRecord = async (record) => {
    const reason = window.prompt(
      `Reason for revoking ${record.referenceNumber}:`,
    );
    if (reason === null) return;
    if (!reason.trim()) {
      notify("A revocation reason is required.");
      return;
    }
    setBusy(true);
    try {
      await api(`/lor/records/${record.id}/revoke`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      notify("LOR revoked. Its secure download link is no longer valid.");
      await loadRecords();
    } catch (error) {
      notify(error.message || "Could not revoke LOR.");
    } finally {
      setBusy(false);
    }
  };

  const copyReference = async (reference) => {
    try {
      await navigator.clipboard.writeText(reference);
      notify("LOR reference copied.");
    } catch {
      notify("Clipboard access failed. Copy the reference manually.");
    }
  };

  const verify = async (event) => {
    event.preventDefault();
    if (!verifyReference.trim()) return;
    setBusy(true);
    try {
      const data = await api(
        `/lor/public/verify/${encodeURIComponent(verifyReference.trim())}`,
      );
      setVerification(data);
    } catch (error) {
      setVerification({
        valid: false,
        status: "invalid",
        message: error.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const stats = useMemo(
    () => ({
      total: records.length,
      issued: records.filter((record) => record.status === "issued").length,
      pending: records.filter((record) => record.status === "pending").length,
      revoked: records.filter((record) => record.status === "revoked").length,
      sent: records.filter((record) => record.emailStatus === "sent").length,
      failed: records.filter((record) => record.emailStatus === "failed")
        .length,
    }),
    [records],
  );

  return (
    <section className={styles.shell}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>INDIVIDUAL RECOMMENDATION LETTERS</p>
          <h3>LOR management</h3>
          <p>
            Prepare references, issue secure download links, send individual
            emails and manage group LOR records.
          </p>
        </div>
        <button
          className="btn btn-secondary btn-small"
          type="button"
          onClick={() => Promise.all([loadEligible(), loadRecords()])}
          disabled={loading || busy}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className={styles.stats}>
        {[
          ["Records", stats.total],
          ["Issued", stats.issued],
          ["Pending", stats.pending],
          ["Emails sent", stats.sent],
          ["Email failed", stats.failed],
          ["Revoked", stats.revoked],
        ].map(([label, value]) => (
          <div className={styles.stat} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>

      <div className={styles.tabs}>
        {[
          ["registered", "Registered interns"],
          ["manual", "Manual intern"],
          ["records", "LOR records"],
          ["verify", "Verify reference"],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            className={tab === value ? styles.activeTab : ""}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.templateRow}>
        <label htmlFor={`lor-template-${group._id}`}>PDF template</label>
        <select
          id={`lor-template-${group._id}`}
          value={templateName}
          onChange={(event) => setTemplateName(event.target.value)}
        >
          {TEMPLATES.map((template) => (
            <option key={template.value} value={template.value}>
              {template.label}
            </option>
          ))}
        </select>
        <span>All four supplied individual LOR designs are available.</span>
      </div>

      {tab === "registered" && (
        <div className={styles.section}>
          <div className={styles.sectionHeading}>
            <div>
              <h4>Registered intern selection</h4>
              <p>
                Select the registered interns approved in this group’s LOR List.
              </p>
            </div>
            <span>{selectedIds.length} selected</span>
          </div>
          {!registeredMembers.length ? (
            <div className={styles.empty}>
              No registered group members are available.
            </div>
          ) : (
            <div className={styles.internGrid}>
              {registeredMembers.map((intern) => {
                const checked = selectedIds.includes(String(intern._id));
                return (
                  <label
                    className={`${styles.intern} ${checked ? styles.internSelected : ""}`}
                    key={intern._id}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleIntern(String(intern._id))}
                    />
                    <span className={styles.check}>
                      {checked ? <Check size={14} /> : null}
                    </span>
                    <span className={styles.internInfo}>
                      <strong>{intern.name}</strong>
                      <small>
                        {intern.internId} · {intern.domain || "Domain not set"}
                      </small>
                      <small>{intern.email}</small>
                    </span>
                    <span className={styles.miniStatus}>
                      {intern.lorStatus || "Not issued"}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <div className={styles.actions}>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy || !selectedIds.length}
              onClick={saveSelection}
            >
              <CheckSquare size={15} /> Save LOR List selection
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy || !selectedIds.length}
              onClick={prepareSelected}
            >
              <FileText size={15} />{" "}
              {busy
                ? "Preparing…"
                : `Prepare ${selectedIds.length || "selected"} LOR(s)`}
            </button>
          </div>
          <p className={styles.note}>
            <ShieldCheck size={14} /> Preparation creates a reference and
            pending record. It does not email the intern. Email sending is a
            separate action in LOR records.
          </p>
        </div>
      )}

      {tab === "manual" && (
        <form className={styles.section} onSubmit={prepareManual}>
          <div className={styles.sectionHeading}>
            <div>
              <h4>Prepare a manual intern LOR</h4>
              <p>
                For an intern who was manually added to the group and is not in
                registered selection.
              </p>
            </div>
            <UserPlus size={19} />
          </div>
          <div className={styles.formGrid}>
            {[
              ["name", "Full name", "text"],
              ["email", "Email address", "email"],
              ["internId", "Intern ID", "text"],
              ["domain", "Internship domain", "text"],
              ["internshipStartDate", "Internship start date", "date"],
              ["internshipDuration", "Internship duration", "text"],
            ].map(([key, label, type]) => (
              <label key={key}>
                {label}
                <input
                  required={
                    key !== "internshipStartDate" &&
                    key !== "internshipDuration"
                  }
                  type={type}
                  value={manual[key]}
                  onChange={(event) =>
                    setManual((current) => ({
                      ...current,
                      [key]:
                        key === "internId"
                          ? event.target.value.toUpperCase()
                          : event.target.value,
                    }))
                  }
                  placeholder={
                    type === "date"
                      ? undefined
                      : key === "internshipDuration"
                        ? "e.g. 8 weeks"
                        : label
                  }
                />
              </label>
            ))}
          </div>
          <div className={styles.actions}>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              <Plus size={15} /> Prepare manual LOR
            </button>
          </div>
          <p className={styles.note}>
            <ShieldAlert size={14} /> This creates an official reference record.
            Do not use dummy details for testing or send an email to an
            unintended recipient.
          </p>
        </form>
      )}

      {tab === "records" && (
        <div className={styles.section}>
          <div className={styles.filters}>
            <label className={styles.search}>
              <Search size={15} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, intern ID or reference"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All LOR statuses</option>
              <option value="pending">Pending</option>
              <option value="issued">Issued</option>
              <option value="revoked">Revoked</option>
            </select>
            <select
              value={emailFilter}
              onChange={(event) => setEmailFilter(event.target.value)}
            >
              <option value="">All email statuses</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
            </select>
            <button
              className="btn btn-secondary btn-small"
              type="button"
              onClick={loadRecords}
            >
              <RefreshCw size={13} /> Apply
            </button>
          </div>
          {!records.length ? (
            <div className={styles.empty}>
              {loading
                ? "Loading LOR records…"
                : "No LOR records found for this group."}
            </div>
          ) : (
            <div className={styles.recordList}>
              {records.map((record) => (
                <article className={styles.record} key={record.id}>
                  <div className={styles.recordMain}>
                    <div className={styles.recordTitle}>
                      <strong>{record.intern.name}</strong>
                      <span
                        className={`${styles.badge} ${statusClass(record.status)}`}
                      >
                        {record.status}
                      </span>
                      <span
                        className={`${styles.badge} ${statusClass(record.emailStatus)}`}
                      >
                        Email: {record.emailStatus}
                      </span>
                    </div>
                    <p>
                      {record.intern.internId} · {record.intern.domain} ·{" "}
                      {record.entryType === "manual" ? "Manual" : "Registered"}
                    </p>
                    <p>{record.intern.email}</p>
                    <div className={styles.reference}>
                      {record.referenceNumber}
                      <button
                        type="button"
                        title="Copy reference"
                        onClick={() => copyReference(record.referenceNumber)}
                      >
                        <Clipboard size={14} />
                      </button>
                    </div>
                    <small>
                      Created {dateLabel(record.createdAt)} · Template:{" "}
                      {record.templateName}
                    </small>
                    {record.emailFailureReason ? (
                      <small className={styles.failure}>
                        {record.emailFailureReason}
                      </small>
                    ) : null}
                  </div>
                  <div className={styles.recordActions}>
                    {record.status !== "revoked" ? (
                      <button
                        className="btn btn-primary btn-small"
                        type="button"
                        disabled={busy}
                        onClick={() => sendRecord(record)}
                      >
                        <Send size={13} />{" "}
                        {record.emailStatus === "sent"
                          ? "Resend email"
                          : "Send email"}
                      </button>
                    ) : null}
                    {record.status !== "revoked" ? (
                      <button
                        className="btn btn-danger btn-small"
                        type="button"
                        disabled={busy}
                        onClick={() => revokeRecord(record)}
                      >
                        <XCircle size={13} /> Revoke
                      </button>
                    ) : null}
                    <a
                      className="btn btn-secondary btn-small"
                      href={`${window.location.origin}/lor/verify/${encodeURIComponent(record.referenceNumber)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={13} /> Verify
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "verify" && (
        <form className={styles.section} onSubmit={verify}>
          <div className={styles.sectionHeading}>
            <div>
              <h4>Public reference verification</h4>
              <p>
                Check whether a reference exists and whether it is currently
                valid or revoked.
              </p>
            </div>
            <BadgeCheck size={20} />
          </div>
          <div className={styles.verifyRow}>
            <input
              value={verifyReference}
              onChange={(event) =>
                setVerifyReference(event.target.value.toUpperCase())
              }
              placeholder="VLR-LOR-2026-00001"
              required
            />
            <button className="btn btn-primary" disabled={busy}>
              <ShieldCheck size={15} /> Verify
            </button>
          </div>
          {verification ? (
            <div className={styles.verification}>
              <strong>
                {verification.valid
                  ? "Reference verified"
                  : "Verification result"}
              </strong>
              <span>
                {verification.status ||
                  verification.message ||
                  "No status returned"}
              </span>
              <pre>{JSON.stringify(verification, null, 2)}</pre>
            </div>
          ) : null}
        </form>
      )}

      {result ? (
        <div className={styles.result}>
          <strong>{result.message || "Preparation result"}</strong>
          <span>
            Prepared: {result.preparedCount ?? 0} · Failed:{" "}
            {result.failedCount ?? 0}
          </span>
          {result.records?.map((record) => (
            <div key={record._id}>
              <b>{record.internDetails?.name || record.intern?.name}</b>
              <code>{record.referenceNumber}</code>
            </div>
          ))}
          {result.failures?.map((failure) => (
            <small key={failure.internId}>
              {failure.internId}: {failure.message}
            </small>
          ))}
        </div>
      ) : null}
    </section>
  );
}
