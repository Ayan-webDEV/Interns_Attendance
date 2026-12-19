import { useCallback, useEffect, useRef, useState } from "react";

import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  History,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { Link } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";

import {
  fetchSessionMailDashboard,
  describeSessionMailError,
} from "../../services/sessionMailApi";

import styles from "./SessionMailOverview.module.css";

const DAILY_API_THRESHOLD = 280;

const formatDate = (value) => {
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
};

const formatPermissionName = (permission) => {
  const names = {
    view_api: "View API credentials",
    add_api: "Add APIs",
    edit_api: "Edit APIs",
  };

  return names[permission] || permission;
};

const formatActivityName = (action) => {
  return String(action || "Activity")
    .replace(/^SESSION_MAIL_/, "")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
};

function MetricCard({ title, value, description, icon: Icon, tone = "green" }) {
  return (
    <article className={styles.metricCard}>
      <div className={styles.metricTop}>
        <span className={`${styles.metricIcon} ${styles[tone]}`}>
          <Icon size={19} />
        </span>

        <span className={styles.metricLabel}>{title}</span>
      </div>

      <strong className={styles.metricValue}>{value}</strong>

      <span className={styles.metricDescription}>{description}</span>
    </article>
  );
}

function SectionHeader({ title, subtitle, action }) {
  return (
    <div
      className={`${styles.panelHeader} flex items-start justify-between gap-3`}
    >
      <div>
        <h2 className={styles.panelTitle}>{title}</h2>
        {subtitle && <p className={styles.panelSubtitle}>{subtitle}</p>}
      </div>

      {action}
    </div>
  );
}

function EmptyState({ icon: Icon = Mail, title, description, action }) {
  return (
    <div className={styles.emptyState}>
      <span className={styles.emptyIcon}>
        <Icon size={23} />
      </span>

      <strong>{title}</strong>
      <p>{description}</p>

      {action}
    </div>
  );
}

export default function SessionMailOverview() {
  const toast = useToast();

  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const initialLoadStarted = useRef(false);
  const notifiedWarnings = useRef(new Set());

  const loadDashboard = useCallback(
    async (manualRefresh = false) => {
      if (manualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await fetchSessionMailDashboard();

        setSnapshot(result);
        setErrorMessage("");
        setLastUpdated(new Date());

        if (manualRefresh) {
          toast("Session mail overview refreshed successfully.", "success");
        }
      } catch (error) {
        const message = describeSessionMailError(
          error,
          "Unable to load session mail dashboard",
        );

        console.error("[SessionMailOverview]", error);

        setErrorMessage(message);
        toast(message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (initialLoadStarted.current) return;

    initialLoadStarted.current = true;
    loadDashboard(false);
  }, [loadDashboard]);

  const overview = snapshot?.overview || {};
  const apis = snapshot?.apis || [];
  const queue = overview.queue || {};
  const permissions = overview.permissions || [];
  const recentActivity = overview.recentActivity || [];

  const totalApis = Number(overview.totalApis || 0);
  const activeApis = Number(overview.activeApis || 0);
  const inactiveApis = Math.max(0, totalApis - activeApis);

  const queuedEmails = Number(queue.queued || 0);
  const failedEmails = Number(queue.failed || 0);
  const sendingEmails = Number(queue.sending || 0);
  const sentLast24Hours = Number(queue.sentLast24Hours || 0);

  /*
   * Important operational warnings are toasted once per distinct
   * dashboard state, avoiding repeated notifications on refresh.
   */
  useEffect(() => {
    if (!snapshot) return;

    if (totalApis === 0 && !notifiedWarnings.current.has("no-apis")) {
      notifiedWarnings.current.add("no-apis");

      toast(
        "No session-mail APIs are configured. Add a Brevo API before enabling email delivery.",
        "info",
      );
    } else if (
      totalApis > 0 &&
      activeApis === 0 &&
      !notifiedWarnings.current.has("no-active-apis")
    ) {
      notifiedWarnings.current.add("no-active-apis");

      toast(
        "All configured session-mail APIs are inactive. Email delivery cannot use them until an API is enabled.",
        "info",
      );
    }

    if (
      failedEmails > 0 &&
      !notifiedWarnings.current.has(`failed-${failedEmails}`)
    ) {
      notifiedWarnings.current.add(`failed-${failedEmails}`);

      toast(
        `${failedEmails} session email(s) currently have failed status. Review Queue & Activity.`,
        "info",
      );
    }
  }, [snapshot, totalApis, activeApis, failedEmails, toast]);

  const metrics = [
    {
      title: "Configured APIs",
      value: totalApis,
      description: `${inactiveApis} inactive`,
      icon: KeyRound,
      tone: "green",
    },
    {
      title: "Active APIs",
      value: activeApis,
      description: "Available in configuration",
      icon: CheckCircle2,
      tone: "blue",
    },
    {
      title: "Queued emails",
      value: queuedEmails,
      description: `${sendingEmails} currently sending`,
      icon: Clock3,
      tone: "orange",
    },
    {
      title: "Failed emails",
      value: failedEmails,
      description: "All recorded failed entries",
      icon: XCircle,
      tone: "red",
    },
    {
      title: "Sent in 24 hours",
      value: sentLast24Hours,
      description: "Successfully recorded sends",
      icon: Mail,
      tone: "purple",
    },
  ];

  if (loading && !snapshot) {
    return (
      <div className={styles.loadingPage}>
        <div className={styles.loadingSpinner} />
        <strong>Loading session mail overview</strong>
        <p>Fetching API configuration and delivery information.</p>
      </div>
    );
  }

  return (
    <div className={`${styles.dashboard} space-y-6`}>
      {/* PAGE HEADER */}
      <header
        className={`${styles.pageHeader} flex flex-wrap items-end justify-between gap-4`}
      >
        <div>
          <span className={styles.eyebrow}>SESSION MAIL MANAGEMENT</span>

          <h1 className={styles.pageTitle}>Mail Overview</h1>

          <p className={styles.pageDescription}>
            Monitor Brevo configuration, email delivery, API usage and temporary
            access permissions.
          </p>
        </div>

        <div className={`${styles.headerActions} flex items-center gap-3`}>
          <span className={styles.updatedAt}>
            {lastUpdated
              ? `Updated ${formatDate(lastUpdated)}`
              : "Not refreshed yet"}
          </span>

          <button
            type="button"
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            className={`${styles.refreshButton} inline-flex items-center gap-2`}
          >
            <RefreshCw
              size={15}
              className={refreshing ? styles.spinning : ""}
            />
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </div>
      </header>

      {/* ERROR SUMMARY */}
      {errorMessage && (
        <div className={styles.errorBanner} role="alert">
          <CircleAlert size={19} />

          <div className="min-w-0 flex-1">
            <strong>Dashboard request failed</strong>
            <p>{errorMessage}</p>
          </div>

          <button type="button" onClick={() => loadDashboard(true)}>
            Retry
          </button>
        </div>
      )}

      {/* METRICS */}
      <section className={styles.metricsGrid}>
        {metrics.map((metric) => (
          <MetricCard key={metric.title} {...metric} />
        ))}
      </section>

      {/* MAIN CONTENT GRID */}
      <div className={styles.mainGrid}>
        {/* API CONFIGURATION */}
        <section className={styles.panel}>
          <SectionHeader
            title="Configured APIs"
            subtitle="Brevo accounts connected to session email delivery."
            action={
              <Link
                to="/admin/session-mails/apis/view"
                className={styles.textLink}
              >
                View all <ArrowUpRight size={14} />
              </Link>
            }
          />

          {apis.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title="No APIs added yet"
              description="Connect your first Brevo API to prepare the session mail system."
              action={
                <Link
                  to="/admin/session-mails/apis/add"
                  className={styles.primaryLink}
                >
                  <KeyRound size={15} />
                  Add first API
                </Link>
              }
            />
          ) : (
            <div className={styles.apiList}>
              {apis.map((item) => {
                const usage = Math.max(0, Number(item.dailyUsage?.count || 0));

                const percentage = Math.min(
                  (usage / DAILY_API_THRESHOLD) * 100,
                  100,
                );

                return (
                  <article key={item.apiNumber} className={styles.apiRow}>
                    <div className={styles.apiMain}>
                      <span className={styles.apiIcon}>
                        <KeyRound size={17} />
                      </span>

                      <div className={styles.apiIdentity}>
                        <div className="flex flex-wrap items-center gap-2">
                          <strong>
                            {item.displayName ||
                              `Session Mail Brevo ${item.apiNumber}`}
                          </strong>

                          <span
                            className={
                              item.isActive
                                ? styles.activeBadge
                                : styles.inactiveBadge
                            }
                          >
                            {item.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>

                        <span className={styles.apiNumber}>
                          API #{item.apiNumber} · {item.apiKeyMasked}
                        </span>
                      </div>
                    </div>

                    <div className={styles.apiDetails}>
                      <span>Sender</span>
                      <strong>{item.senderEmail}</strong>

                      <span>Reply-to</span>
                      <strong>{item.replyTo}</strong>
                    </div>

                    <div className={styles.usageBlock}>
                      <div className="flex items-center justify-between gap-2">
                        <span>Daily usage</span>
                        <strong>
                          {usage}/{DAILY_API_THRESHOLD}
                        </strong>
                      </div>

                      <div className={styles.usageTrack}>
                        <div
                          className={styles.usageFill}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>

                      <small>
                        {item.dailyUsage?.dateKey
                          ? `Usage bucket: ${item.dailyUsage.dateKey}`
                          : "No usage bucket recorded"}
                      </small>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className={styles.panelFooter}>
            <span>
              Common sender name:{" "}
              <strong>{overview.senderName || "VELoop CO."}</strong>
            </span>

            <Link to="/admin/session-mails/apis/edit">
              Manage configuration <ArrowUpRight size={13} />
            </Link>
          </div>
        </section>

        {/* ACCESS & PERMISSIONS */}
        <section className={styles.panel}>
          <SectionHeader
            title="Access & security"
            subtitle="Your current access to session mail management."
          />

          <div className={styles.securitySummary}>
            <span className={styles.securityIcon}>
              <ShieldCheck size={21} />
            </span>

            <div>
              <strong>
                {overview.isCEO ? "CEO access" : "Administrator access"}
              </strong>

              <p>
                {overview.isCEO
                  ? "You have direct CEO-level control over session mail settings."
                  : "Your temporary permissions are listed below."}
              </p>
            </div>
          </div>

          {!overview.isCEO && permissions.length === 0 && (
            <div className={styles.permissionEmpty}>
              <ShieldCheck size={19} />
              <span>No active temporary permissions assigned.</span>
            </div>
          )}

          {permissions.length > 0 && (
            <div className={styles.permissionList}>
              {permissions.map((permission, index) => (
                <article
                  key={`${permission.permissionType}-${index}`}
                  className={styles.permissionItem}
                >
                  <div className={styles.permissionTop}>
                    <strong>
                      {formatPermissionName(permission.permissionType)}
                    </strong>

                    <span className={styles.permissionActive}>Active</span>
                  </div>

                  <span>
                    Scope:{" "}
                    {permission.allApis
                      ? "All APIs"
                      : `API ${permission.apiNumbers.join(", ")}`}
                  </span>

                  <span>
                    Granted by: {permission.grantedByEmail || "Administrator"}
                  </span>

                  <span>Expires: {formatDate(permission.expiresAt)}</span>
                </article>
              ))}
            </div>
          )}

          {overview.isCEO && (
            <Link
              to="/admin/session-mails/permissions"
              className={styles.securityLink}
            >
              Manage team permissions
              <ArrowUpRight size={14} />
            </Link>
          )}
        </section>

        {/* DELIVERY QUEUE */}
        <section className={styles.panel}>
          <SectionHeader
            title="Delivery operations"
            subtitle="Current queue status and recent delivery totals."
            action={
              <Link to="/admin/session-mails/queue" className={styles.textLink}>
                Open activity <ArrowUpRight size={14} />
              </Link>
            }
          />

          <div className={styles.queueGrid}>
            <div className={styles.queueMetric}>
              <span className={styles.queueIconOrange}>
                <Clock3 size={17} />
              </span>
              <strong>{queuedEmails}</strong>
              <small>Queued</small>
            </div>

            <div className={styles.queueMetric}>
              <span className={styles.queueIconBlue}>
                <Activity size={17} />
              </span>
              <strong>{sendingEmails}</strong>
              <small>Sending</small>
            </div>

            <div className={styles.queueMetric}>
              <span className={styles.queueIconRed}>
                <CircleAlert size={17} />
              </span>
              <strong>{failedEmails}</strong>
              <small>Failed</small>
            </div>

            <div className={styles.queueMetric}>
              <span className={styles.queueIconGreen}>
                <CheckCircle2 size={17} />
              </span>
              <strong>{sentLast24Hours}</strong>
              <small>Sent · 24h</small>
            </div>
          </div>

          <div className={styles.queueFootnote}>
            These values reflect records currently stored in the session-mail
            database.
          </div>
        </section>

        {/* RECENT ACTIVITY */}
        <section className={styles.panel}>
          <SectionHeader
            title="Recent administrative activity"
            subtitle="Latest recorded actions in session mail management."
          />

          {recentActivity.length === 0 ? (
            <EmptyState
              icon={History}
              title="No activity recorded"
              description="API and permission actions will appear here when recorded."
            />
          ) : (
            <div className={styles.activityList}>
              {recentActivity.map((item) => (
                <article key={item.id} className={styles.activityItem}>
                  <span className={styles.activityIcon}>
                    <History size={15} />
                  </span>

                  <div className={styles.activityContent}>
                    <strong>{formatActivityName(item.action)}</strong>

                    <span>{item.actorEmail || "Unknown administrator"}</span>
                  </div>

                  <time>{formatDate(item.createdAt)}</time>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* SYSTEM INFORMATION */}
      <footer className={styles.systemNote}>
        <ShieldCheck size={16} />

        <p>
          API credentials are masked on this dashboard. Sensitive credentials
          can only be revealed through the protected API access flow. The
          displayed usage is based on counters stored by the session-mail
          service.
        </p>
      </footer>
    </div>
  );
}
