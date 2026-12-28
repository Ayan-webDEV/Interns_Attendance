import { useCallback, useEffect, useMemo, useState } from "react";
import InternName from "../../../../components/ui/InternName.jsx";

import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Copy,
  History,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ArrowLeft,
  X,
  XCircle,
} from "lucide-react";

import { useToast } from "../../../../components/Toast/Toast";
// import SessionMailTestCenter from "../TestCenter/SessionMailTestCenter.jsx";
import SessionMailQueueTabs from "../QueueNavigation/SessionMailQueueTabs.jsx";
import SessionMailPortal from "../shared/SessionMailPortal.jsx";

import {
  describeSessionMailError,
  fetchSessionMailActivity,
  fetchSessionMailDashboard,
  fetchSessionMailQueue,
  retrySessionMailQueueItem,
} from "../../services/sessionMailApi";

import SessionMailPageSkeleton from "../shared/SessionMailSkeleton.jsx";

import styles from "./SessionMailQueueActivity.module.css";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "queued", label: "Queued" },
  { value: "sending", label: "Sending" },
  { value: "sent", label: "Sent" },
  { value: "failed", label: "Failed" },
];

const EVENT_LABELS = {
  missed_session_1: "First missed session",
  missed_session_2: "Second missed session",
  missed_consecutive_4: "Four consecutive misses",
  attendance_milestone_4: "Attendance milestone 4",
  attendance_milestone_15: "Attendance milestone 15",
  attendance_milestone_32: "Attendance milestone 32",
  attendance_milestone_47: "Attendance milestone 47",
  internship_halfway: "Internship halfway",
  attendance_first_missed: "First missed session",
  attendance_second_missed: "Second missed session",
  attendance_four_consecutive_missed: "Four consecutive misses",
  attendance_milestone: "Attendance milestone",
};

function formatDate(value) {
  if (!value) return "Not available";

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

function formatAction(action) {
  return String(action || "Activity")
    .replace(/^SESSION_MAIL_/, "")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function eventLabel(record) {
  return (
    EVENT_LABELS[record.eventType] ||
    String(record.eventType || record.templateKey || "Email event")
      .replaceAll("_", " ")
      .replace(/\b\w/g, (character) => character.toUpperCase())
  );
}

function StatusBadge({ status }) {
  const config = {
    queued: {
      label: "Queued",
      className: styles.queuedStatus,
      icon: Clock3,
    },
    sending: {
      label: "Sending",
      className: styles.sendingStatus,
      icon: Activity,
    },
    sent: {
      label: "Sent",
      className: styles.sentStatus,
      icon: CheckCircle2,
    },
    failed: {
      label: "Failed",
      className: styles.failedStatus,
      icon: XCircle,
    },
  };

  const selected = config[status] || config.queued;
  const Icon = selected.icon;

  return (
    <span className={selected.className}>
      <Icon size={12} />
      {selected.label}
    </span>
  );
}

function Metric({ label, value, icon: Icon, tone }) {
  return (
    <div className={styles.metricCard}>
      <span className={`${styles.metricIcon} ${styles[tone]}`}>
        <Icon size={19} />
      </span>

      <div>
        <span>{label}</span>
        <strong>{value ?? 0}</strong>
      </div>
    </div>
  );
}

function Pagination({ pagination, onChange, loading }) {
  if (!pagination || pagination.totalPages <= 1) return null;

  const current = pagination.page;
  const total = pagination.totalPages;

  return (
    <div className={styles.pagination}>
      <span>
        Page <strong>{current}</strong> of <strong>{total}</strong>
        {" · "}
        {pagination.total} records
      </span>

      <div>
        <button
          type="button"
          onClick={() => onChange(current - 1)}
          disabled={loading || !pagination.hasPreviousPage}
          aria-label="Previous page"
        >
          <ArrowLeft size={14} />
        </button>

        <button
          type="button"
          onClick={() => onChange(current + 1)}
          disabled={loading || !pagination.hasNextPage}
          aria-label="Next page"
        >
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

function QueueDetailsModal({ record, onClose, onCopy }) {
  if (!record) return null;

  return (
    <SessionMailPortal className={styles.modalBackdrop} onClose={onClose}>
      <section
        className={styles.detailsModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-record-title"
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>QUEUE RECORD DETAILS</span>

            <h2 id="queue-record-title">{eventLabel(record)}</h2>

            <span className={styles.recordId}>Record ID: {record.id}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={styles.closeButton}
            aria-label="Close details"
          >
            <X size={18} />
          </button>
        </header>

        <div className={styles.modalStatus}>
          <StatusBadge status={record.status} />
          <span>{record.attempts || 0} attempts recorded</span>
        </div>

        <div className={styles.detailGrid}>
          <div>
            <span>Recipient</span>
            <strong><InternName name={record.recipientName || "Intern"} badge={record.recipientBadge} fallback="Intern" /></strong>
          </div>

          <div>
            <span>Recipient email</span>

            <div className={styles.copyableValue}>
              <strong>{record.recipientEmail}</strong>

              <button
                type="button"
                onClick={() => onCopy(record.recipientEmail, "Recipient email")}
                aria-label="Copy recipient email"
              >
                <Copy size={13} />
              </button>
            </div>
          </div>

          <div>
            <span>Template</span>
            <strong>{record.templateKey}</strong>
          </div>

          <div>
            <span>Source</span>
            <strong>{record.source || "automatic"}</strong>
          </div>

          <div>
            <span>Available at</span>
            <strong>{formatDate(record.availableAt)}</strong>
          </div>

          <div>
            <span>Created at</span>
            <strong>{formatDate(record.createdAt)}</strong>
          </div>

          <div>
            <span>Last updated</span>
            <strong>{formatDate(record.updatedAt)}</strong>
          </div>

          <div>
            <span>Last sent at</span>
            <strong>{formatDate(record.sentAt)}</strong>
          </div>

          <div>
            <span>Provider API number</span>
            <strong>
              {record.providerApiNumber
                ? `API #${record.providerApiNumber}`
                : "Not assigned"}
            </strong>
          </div>

          <div>
            <span>Provider message ID</span>
            <strong>{record.providerMessageId || "Not available"}</strong>
          </div>

          <div>
            <span>Locked at</span>
            <strong>{formatDate(record.lockedAt)}</strong>
          </div>
        </div>

        {record.lastError && (
          <section className={styles.errorDetails}>
            <div>
              <AlertCircle size={16} />
              <strong>Last delivery error</strong>
            </div>

            <pre>{record.lastError}</pre>

            <button
              type="button"
              onClick={() => onCopy(record.lastError, "Delivery error")}
            >
              <Copy size={13} />
              Copy error details
            </button>
          </section>
        )}

        {!record.lastError && record.status !== "failed" && (
          <div className={styles.noErrorNotice}>
            No delivery error is recorded for this queue item.
          </div>
        )}
      </section>
    </SessionMailPortal>
  );
}

function QueueTable({
  records,
  loading,
  isCEO,
  onDetails,
  onRetry,
  retryingId,
}) {
  if (!loading && records.length === 0) {
    return (
      <div className={styles.emptyState}>
        <Mail size={28} />
        <strong>No queue records found</strong>
        <p>No matching email records are currently in the queue.</p>
      </div>
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.queueTable}>
        <thead>
          <tr>
            <th>Email event</th>
            <th>Recipient</th>
            <th>Status</th>
            <th>Attempts</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          {records.map((record) => (
            <tr key={record.id}>
              <td>
                <strong>{eventLabel(record)}</strong>
                <small>{record.templateKey}</small>
              </td>

              <td>
                <strong><InternName name={record.recipientName || "Intern"} badge={record.recipientBadge} fallback="Intern" /></strong>
                <small>{record.recipientEmail}</small>
              </td>

              <td>
                <StatusBadge status={record.status} />
              </td>

              <td>
                <span className={styles.attemptCount}>
                  {record.attempts || 0}
                </span>
              </td>

              <td>
                <span className={styles.dateValue}>
                  {formatDate(record.createdAt)}
                </span>
              </td>

              <td>
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.detailsButton}
                    onClick={() => onDetails(record)}
                  >
                    View
                  </button>

                  {isCEO && record.status === "failed" && (
                    <button
                      type="button"
                      className={styles.retryButton}
                      disabled={retryingId === record.id}
                      onClick={() => onRetry(record)}
                    >
                      {retryingId === record.id ? (
                        <RefreshCw size={13} className={styles.spin} />
                      ) : (
                        <RotateCcw size={13} />
                      )}
                      Retry
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {loading && (
        <div className={styles.tableLoading}>
          <RefreshCw size={16} className={styles.spin} />
          Updating records...
        </div>
      )}
    </div>
  );
}

function ActivityList({ records, loading }) {
  if (!loading && records.length === 0) {
    return (
      <div className={styles.emptyState}>
        <History size={28} />
        <strong>No activity records found</strong>
        <p>Administrative actions will appear here when recorded.</p>
      </div>
    );
  }

  return (
    <div className={styles.activityList}>
      {records.map((record) => (
        <article className={styles.activityItem} key={record.id}>
          <span className={styles.activityIcon}>
            <History size={16} />
          </span>

          <div className={styles.activityContent}>
            <strong>{formatAction(record.action)}</strong>

            <span>{record.actorEmail || "Unknown administrator"}</span>

            <small>
              {record.targetType || "Record"}
              {record.targetId ? ` · ${record.targetId}` : ""}
            </small>

            {record.metadata && Object.keys(record.metadata).length > 0 && (
              <details className={styles.metadataDetails}>
                <summary>View recorded details</summary>
                <pre>{JSON.stringify(record.metadata, null, 2)}</pre>
              </details>
            )}
          </div>

          <time>{formatDate(record.createdAt)}</time>
        </article>
      ))}

      {loading && (
        <div className={styles.tableLoading}>
          <RefreshCw size={16} className={styles.spin} />
          Updating activity...
        </div>
      )}
    </div>
  );
}

export default function SessionMailQueueActivity() {
  const toast = useToast();

  const [activeTab, setActiveTab] = useState("queue");

  const [queueRecords, setQueueRecords] = useState([]);
  const [activityRecords, setActivityRecords] = useState([]);

  const [summary, setSummary] = useState({
    queued: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    sentLast24Hours: 0,
  });

  const [overview, setOverview] = useState(null);

  const [queuePagination, setQueuePagination] = useState(null);
  const [activityPagination, setActivityPagination] = useState(null);

  const [queuePage, setQueuePage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);

  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [queueLoadedOnce, setQueueLoadedOnce] = useState(false);
  const [activityLoadedOnce, setActivityLoadedOnce] = useState(false);
  const [pageError, setPageError] = useState("");

  const [retryingId, setRetryingId] = useState("");
  const [selectedRecord, setSelectedRecord] = useState(null);

  const isCEO = overview?.isCEO === true;
  const workerConnected = overview?.worker?.connected === true;

  const workerLastSeen = overview?.worker?.lastSeenAt
    ? formatDate(overview.worker.lastSeenAt)
    : "";

  const loadOverview = useCallback(async () => {
    try {
      const result = await fetchSessionMailDashboard();
      setOverview(result.overview || {});
    } catch (error) {
      console.error("[SessionMailQueueActivity:overview]", error);

      toast(
        describeSessionMailError(
          error,
          "Unable to retrieve session-mail permissions",
        ),
        "error",
      );
    }
  }, [toast]);

  const loadQueue = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      else setLoading(true);

      try {
        const result = await fetchSessionMailQueue({
          page: queuePage,
          limit: 20,
          status: statusFilter,
          search: appliedSearch,
        });

        setQueueRecords(result.records || []);
        setQueuePagination(result.pagination || null);
        setSummary(
          result.summary || {
            queued: 0,
            sending: 0,
            sent: 0,
            failed: 0,
            sentLast24Hours: 0,
          },
        );

        setPageError("");

        if (manual) {
          toast("Queue records refreshed successfully.", "success");
        }
      } catch (error) {
        console.error("[SessionMailQueueActivity:queue]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load email queue",
        );

        setPageError(message);
        toast(message, "error");
      } finally {
        setQueueLoadedOnce(true);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [queuePage, statusFilter, appliedSearch, toast],
  );

  const loadActivity = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      else setLoading(true);

      try {
        const result = await fetchSessionMailActivity({
          page: activityPage,
          limit: 20,
          search: appliedSearch,
        });

        setActivityRecords(result.records || []);
        setActivityPagination(result.pagination || null);
        setPageError("");

        if (manual) {
          toast("Activity history refreshed successfully.", "success");
        }
      } catch (error) {
        console.error("[SessionMailQueueActivity:activity]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load administrative activity",
        );

        setPageError(message);
        toast(message, "error");
      } finally {
        setActivityLoadedOnce(true);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activityPage, appliedSearch, toast],
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === "queue") {
      loadQueue(false);
    } else {
      loadActivity(false);
    }
  }, [activeTab, loadQueue, loadActivity]);

  const visibleRecords = useMemo(() => queueRecords.length, [queueRecords]);

  const handleSearch = (event) => {
    event.preventDefault();

    setQueuePage(1);
    setActivityPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleCopy = async (value, label) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable.");
      }

      await navigator.clipboard.writeText(String(value || ""));

      toast(`${label} copied to clipboard.`, "success");
    } catch (error) {
      toast(`Could not copy ${label.toLowerCase()}: ${error.message}`, "error");
    }
  };

  const handleRetry = async (record) => {
    if (!isCEO) {
      toast("Only the CEO can manually requeue failed emails.", "error");
      return;
    }

    const confirmed = window.confirm(
      `Requeue this failed email for ${record.recipientEmail}?\n\nThis only changes its status to queued. It will not send until the delivery worker is running.`,
    );

    if (!confirmed) return;

    setRetryingId(record.id);

    try {
      const result = await retrySessionMailQueueItem(record.id);

      if (!result?.success) {
        throw new Error(
          result?.message || "The server did not confirm requeueing.",
        );
      }

      toast(
        result.message ||
          "Failed email returned to the queue. Delivery has not started.",
        "success",
      );

      await loadQueue(false);

      // Refresh the activity history on next visit to that tab.
    } catch (error) {
      console.error("[SessionMailQueueActivity:retry]", error);

      toast(
        describeSessionMailError(error, `Unable to requeue email ${record.id}`),
        "error",
      );
    } finally {
      setRetryingId("");
    }
  };

  const handleRefresh = async () => {
    await loadOverview();

    if (activeTab === "queue") {
      await loadQueue(true);
    } else {
      await loadActivity(true);
    }
  };

  const initialContentLoading =
    activeTab === "queue" ? !queueLoadedOnce : !activityLoadedOnce;

  if (initialContentLoading && loading) {
    return <SessionMailPageSkeleton variant="queue" />;
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      <SessionMailQueueTabs />
      {/* HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>DELIVERY OPERATIONS</span>

          <h1>Queue & Activity</h1>

          <p>
            Monitor queued email records, delivery outcomes, failed attempts and
            administrative actions.
          </p>
        </div>

        <button
          type="button"
          className={styles.refreshButton}
          onClick={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? styles.spin : ""} />
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {/* WORKER STATUS NOTICE */}
      {/* LIVE WORKER STATUS */}
      <section
        className={`${styles.workerNotice} ${
          workerConnected ? styles.workerConnectedNotice : ""
        }`}
      >
        <span>
          {workerConnected ? <CheckCircle2 size={19} /> : <Clock3 size={19} />}
        </span>

        <div>
          <strong>
            {workerConnected
              ? "Cloudflare delivery worker is connected"
              : "Cloudflare delivery worker has not checked in recently"}
          </strong>

          <p>
            {workerConnected
              ? `The backend received a successful Worker tick. Last check-in: ${workerLastSeen}.`
              : workerLastSeen
                ? `Last successful backend check-in: ${workerLastSeen}. Check the Cloudflare Cron Trigger and backend logs.`
                : "No successful Worker check-in has been recorded yet. Verify the Worker secret, backend URL and Cron Trigger."}
          </p>
        </div>

        <span
          className={
            workerConnected ? styles.workerConnected : styles.workerPending
          }
        >
          {workerConnected ? "Connected" : "Waiting for heartbeat"}
        </span>
      </section>

      {/* METRICS */}
      <section className={styles.metricsGrid}>
        <Metric
          label="Queued"
          value={summary.queued}
          icon={Clock3}
          tone="orange"
        />

        <Metric
          label="Sending"
          value={summary.sending}
          icon={Activity}
          tone="blue"
        />

        <Metric
          label="Sent"
          value={summary.sent}
          icon={CheckCircle2}
          tone="green"
        />

        <Metric
          label="Failed"
          value={summary.failed}
          icon={XCircle}
          tone="red"
        />

        <Metric
          label="Sent in last 24 hours"
          value={summary.sentLast24Hours}
          icon={Mail}
          tone="purple"
        />
      </section>

      {/* ERROR */}
      {pageError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />

          <div>
            <strong>Data request failed</strong>
            <p>{pageError}</p>
          </div>

          <button type="button" onClick={handleRefresh}>
            Retry
          </button>
        </div>
      )}

      {/* MAIN PANEL */}
      <section className={styles.panel}>
        <div className={styles.tabs}>
          <button
            type="button"
            className={activeTab === "queue" ? styles.activeTab : styles.tab}
            onClick={() => {
              setActiveTab("queue");
              setPageError("");
            }}
          >
            <Mail size={15} />
            Email Queue
            <span>{summary.queued + summary.sending + summary.failed}</span>
          </button>

          <button
            type="button"
            className={activeTab === "activity" ? styles.activeTab : styles.tab}
            onClick={() => {
              setActiveTab("activity");
              setPageError("");
            }}
          >
            <History size={15} />
            Activity History
          </button>
        </div>

        {/* FILTER TOOLBAR */}
        <form className={styles.toolbar} onSubmit={handleSearch}>
          <div className={styles.searchBox}>
            <Search size={15} />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                activeTab === "queue"
                  ? "Search recipient, event or template..."
                  : "Search action, admin or target..."
              }
            />
          </div>

          {activeTab === "queue" && (
            <select
              className={styles.statusSelect}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setQueuePage(1);
              }}
            >
              {STATUS_OPTIONS.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          <button type="submit" className={styles.searchButton}>
            Search
          </button>
        </form>

        {/* QUEUE CONTENT */}
        {activeTab === "queue" && (
          <>
            <div className={styles.listHeading}>
              <div>
                <h2>Stored email records</h2>
                <p>
                  {queuePagination?.total ?? visibleRecords} matching record(s).
                </p>
              </div>

              {isCEO && (
                <span className={styles.ceoActionLabel}>
                  <ShieldCheck size={13} />
                  CEO retry controls enabled
                </span>
              )}
            </div>

            <QueueTable
              records={queueRecords}
              loading={loading && queueRecords.length === 0}
              isCEO={isCEO}
              onDetails={setSelectedRecord}
              onRetry={handleRetry}
              retryingId={retryingId}
            />

            <Pagination
              pagination={queuePagination}
              loading={loading || refreshing}
              onChange={setQueuePage}
            />
          </>
        )}

        {/* ACTIVITY CONTENT */}
        {activeTab === "activity" && (
          <>
            <div className={styles.listHeading}>
              <div>
                <h2>Administrative audit trail</h2>
                <p>
                  {activityPagination?.total ?? activityRecords.length} matching
                  activity record(s).
                </p>
              </div>
            </div>

            <ActivityList
              records={activityRecords}
              loading={loading && activityRecords.length === 0}
            />

            <Pagination
              pagination={activityPagination}
              loading={loading || refreshing}
              onChange={setActivityPage}
            />
          </>
        )}
      </section>

      {/* SYSTEM INFORMATION */}
      <footer className={styles.securityFooter}>
        <ShieldCheck size={15} />
        <p>
          Queue and activity endpoints return operational information only. API
          secrets and encrypted credentials are not exposed. All manual retry
          actions are recorded in the audit log.
        </p>
      </footer>

      <QueueDetailsModal
        record={selectedRecord}
        onClose={() => setSelectedRecord(null)}
        onCopy={handleCopy}
      />
    </div>
  );
}
