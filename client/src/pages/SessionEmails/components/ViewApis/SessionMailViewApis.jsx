import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Activity,
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";

import { Link } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";

import {
  describeSessionMailError,
  fetchSessionMailApisPage,
  revealSessionMailApi,
} from "../../services/sessionMailApi";

import styles from "./SessionMailViewApis.module.css";

const DAILY_API_THRESHOLD = 280;

function formatDate(value) {
  if (!value) return "Never used";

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

function getUsage(apiItem) {
  return Math.max(0, Number(apiItem.dailyUsage?.count || 0));
}

function getUsageStatus(usage) {
  if (usage >= DAILY_API_THRESHOLD) {
    return "threshold";
  }

  if (usage >= DAILY_API_THRESHOLD * 0.8) {
    return "warning";
  }

  return "normal";
}

function Metric({ label, value, icon: Icon, tone }) {
  return (
    <div className={styles.metric}>
      <span className={`${styles.metricIcon} ${styles[tone]}`}>
        <Icon size={19} />
      </span>

      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function StatusBadge({ active }) {
  return (
    <span className={active ? styles.activeBadge : styles.inactiveBadge}>
      {active ? <CheckCircle2 size={12} /> : <XCircle size={12} />}

      {active ? "Active" : "Inactive"}
    </span>
  );
}

function RevealModal({
  target,
  isCEO,
  password,
  setPassword,
  secret,
  showSecret,
  setShowSecret,
  loading,
  onSubmitPassword,
  onCopy,
  onClose,
}) {
  if (!target) return null;

  const hasSecret = Boolean(secret);

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-modal-title"
      >
        <div className={styles.modalHeader}>
          <span className={styles.modalIcon}>
            <ShieldCheck size={21} />
          </span>

          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            disabled={loading}
            aria-label="Close credential dialog"
          >
            <X size={18} />
          </button>
        </div>

        <span className={styles.modalEyebrow}>PROTECTED CREDENTIAL ACCESS</span>

        <h2 id="reveal-modal-title">
          {hasSecret ? "API key revealed" : "Verify your access"}
        </h2>

        <p className={styles.modalDescription}>
          {target.displayName || `Session Mail Brevo ${target.apiNumber}`}
          {" · "}API #{target.apiNumber}
        </p>

        {!hasSecret && isCEO && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onSubmitPassword();
            }}
          >
            <label className={styles.formLabel} htmlFor="ceo-view-password">
              CEO security password
            </label>

            <input
              id="ceo-view-password"
              type="password"
              className={styles.passwordInput}
              placeholder="Enter your CEO security password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus
              disabled={loading}
            />

            <p className={styles.securityHint}>
              Your password is verified by the backend and is not stored by this
              page. You must verify again for every API reveal.
            </p>

            <button
              type="submit"
              className={styles.primaryButton}
              disabled={loading || !password.trim()}
            >
              <ShieldCheck size={15} />
              {loading ? "Verifying..." : "Verify and reveal key"}
            </button>
          </form>
        )}

        {!hasSecret && !isCEO && (
          <div className={styles.permissionNotice}>
            {loading ? (
              <RefreshCw size={18} className={styles.spinning} />
            ) : (
              <ShieldCheck size={18} />
            )}

            <p>
              {loading
                ? "Verifying your temporary CEO-issued permission..."
                : "Your temporary CEO-issued permission is checked by the server before revealing a credential."}
            </p>
          </div>
        )}

        {hasSecret && (
          <div className={styles.revealedSection}>
            <label className={styles.formLabel}>Brevo API key</label>

            <div className={styles.secretField}>
              <code>
                {showSecret ? secret : "•".repeat(Math.min(secret.length, 36))}
              </code>

              <button
                type="button"
                className={styles.secretAction}
                onClick={() => setShowSecret((value) => !value)}
                title={showSecret ? "Hide key" : "Show key"}
              >
                {showSecret ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>

            <button
              type="button"
              onClick={onCopy}
              className={styles.copyButton}
            >
              <Copy size={15} />
              Copy API key
            </button>

            <div className={styles.auditNotice}>
              <ShieldCheck size={16} />
              This reveal was recorded in the session-mail audit log. Close this
              dialog when finished.
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function SessionMailViewApis() {
  const toast = useToast();

  const [apis, setApis] = useState([]);
  const [overview, setOverview] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [revealTarget, setRevealTarget] = useState(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealSecret, setRevealSecret] = useState("");
  const [showSecret, setShowSecret] = useState(true);
  const [ceoPassword, setCeoPassword] = useState("");

  const [revealMode, setRevealMode] = useState(null);

  const warningNotices = useRef(new Set());
  const isCEO = overview?.isCEO === true;

  const loadApis = useCallback(
    async (manualRefresh = false) => {
      if (manualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await fetchSessionMailApisPage();

        setApis(result.apis);
        setOverview(result.overview || null);
        setErrorMessage("");
        setLastUpdated(new Date());

        if (manualRefresh) {
          toast("API list refreshed successfully.", "success");
        }
      } catch (error) {
        console.error("[SessionMailViewApis]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load session-mail APIs",
        );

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
    loadApis(false);
  }, [loadApis]);

  const activeCount = apis.filter((item) => item.isActive).length;
  const inactiveCount = apis.length - activeCount;

  const filteredApis = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return apis.filter((item) => {
      const matchesSearch =
        !normalizedSearch ||
        [
          item.apiNumber,
          item.displayName,
          item.senderEmail,
          item.replyTo,
          item.apiKeyMasked,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLowerCase().includes(normalizedSearch),
          );

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && item.isActive) ||
        (statusFilter === "inactive" && !item.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [apis, search, statusFilter]);

  const totalUsage = apis.reduce((sum, item) => sum + getUsage(item), 0);

  const closeReveal = useCallback(() => {
    if (revealLoading) return;

    setRevealTarget(null);
    setRevealSecret("");
    setCeoPassword("");
    setShowSecret(true);
    setRevealMode(null);
  }, [revealLoading]);

  useEffect(() => {
    return () => {
      // Secret remains only in component memory, never browser storage.
      setRevealSecret("");
    };
  }, []);

  /*
   * Notify once per API when it reaches the 280-message
   * operating threshold. This is an advisory based on stored usage.
   */
  useEffect(() => {
    apis.forEach((item) => {
      const usage = getUsage(item);

      if (
        usage >= DAILY_API_THRESHOLD &&
        !warningNotices.current.has(item.apiNumber)
      ) {
        warningNotices.current.add(item.apiNumber);

        toast(
          `API #${item.apiNumber} has reached the ${DAILY_API_THRESHOLD}-message operating threshold. Check rotation and remaining quota.`,
          "info",
        );
      }
    });
  }, [apis, toast]);

  const handleReveal = async (item) => {
    setRevealTarget(item);
    setRevealSecret("");
    setCeoPassword("");
    setShowSecret(true);

    if (isCEO) {
      setRevealMode("password");
      return;
    }

    setRevealMode("loading");
    setRevealLoading(true);

    try {
      const result = await revealSessionMailApi(item.apiNumber);

      const key = result?.api?.apiKey;

      if (!key) {
        throw new Error(
          "The server did not return an API key. No credential was displayed.",
        );
      }

      setRevealSecret(key);
      setRevealMode("secret");

      toast(
        `API #${item.apiNumber} credential revealed. This action was recorded.`,
        "success",
      );
    } catch (error) {
      console.error("[SessionMailReveal]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to reveal API #${item.apiNumber}`,
        ),
        "error",
      );

      setRevealTarget(null);
      setRevealMode(null);
    } finally {
      setRevealLoading(false);
    }
  };

  const submitCeoPassword = async () => {
    if (!ceoPassword.trim()) {
      toast("Enter your CEO security password to continue.", "info");
      return;
    }

    if (!revealTarget) return;

    setRevealLoading(true);

    try {
      const result = await revealSessionMailApi(
        revealTarget.apiNumber,
        ceoPassword,
      );

      const key = result?.api?.apiKey;

      if (!key) {
        throw new Error(
          "The server did not return an API key. No credential was displayed.",
        );
      }

      setRevealSecret(key);
      setShowSecret(true);
      setRevealMode("secret");
      setCeoPassword("");

      toast(
        `API #${revealTarget.apiNumber} credential revealed. This action was recorded.`,
        "success",
      );
    } catch (error) {
      console.error("[SessionMailCeoReveal]", error);

      toast(
        describeSessionMailError(
          error,
          `CEO verification failed for API #${revealTarget.apiNumber}`,
        ),
        "error",
      );

      setCeoPassword("");
    } finally {
      setRevealLoading(false);
    }
  };

  const copyRevealedKey = async () => {
    if (!revealSecret) {
      toast("There is no revealed API key to copy.", "error");
      return;
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error(
          "Clipboard access is unavailable. Open the dashboard over HTTPS or localhost.",
        );
      }

      await navigator.clipboard.writeText(revealSecret);

      toast("API key copied to clipboard.", "success");
    } catch (error) {
      toast(
        `Could not copy API key: ${error.message || "Clipboard access failed."}`,
        "error",
      );
    }
  };

  if (loading && apis.length === 0 && !errorMessage) {
    return (
      <div className={styles.loadingState}>
        <div className={styles.spinner} />
        <strong>Loading configured APIs</strong>
        <p>Retrieving masked credentials and access information.</p>
      </div>
    );
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      {/* HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>API CONFIGURATION</span>

          <h1>View APIs</h1>

          <p>
            Review your connected Brevo accounts, sender details, quota usage
            and credential access.
          </p>
        </div>

        <div className={styles.headerButtons}>
          <button
            type="button"
            onClick={() => loadApis(true)}
            className={styles.secondaryButton}
            disabled={refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? styles.spinning : ""}
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>

          <Link
            to="/admin/session-mails/apis/add"
            className={styles.primaryButton}
          >
            <KeyRound size={15} />
            Add API
          </Link>
        </div>
      </header>

      {/* ERROR BANNER */}
      {errorMessage && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />

          <div>
            <strong>Could not retrieve API information</strong>
            <p>{errorMessage}</p>
          </div>

          <button type="button" onClick={() => loadApis(true)}>
            Retry
          </button>
        </div>
      )}

      {/* METRICS */}
      <section className={styles.metricsGrid}>
        <Metric
          label="Total APIs"
          value={apis.length}
          icon={KeyRound}
          tone="green"
        />

        <Metric
          label="Active APIs"
          value={activeCount}
          icon={CheckCircle2}
          tone="blue"
        />

        <Metric
          label="Inactive APIs"
          value={inactiveCount}
          icon={XCircle}
          tone="red"
        />

        <Metric
          label="Recorded daily usage"
          value={totalUsage}
          icon={Activity}
          tone="orange"
        />
      </section>

      {/* ACCESS INFORMATION */}
      <section className={styles.accessBanner}>
        <span>
          <ShieldCheck size={18} />
        </span>

        <div>
          <strong>
            {isCEO
              ? "CEO credential access"
              : "Permission-controlled credential access"}
          </strong>

          <p>
            {isCEO
              ? "Every API-key reveal requires your separate CEO security password."
              : "The server verifies your active CEO-issued view permission for each API before revealing a credential."}
          </p>
        </div>
      </section>

      {/* API LIST PANEL */}
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>Connected Brevo accounts</h2>
            <p>
              {apis.length} configured API{apis.length === 1 ? "" : "s"}. Secret
              keys remain masked until explicitly revealed.
            </p>
          </div>

          <span className={styles.totalPill}>{filteredApis.length} shown</span>
        </div>

        {/* SEARCH AND FILTER */}
        <div className={styles.toolbar}>
          <div className={styles.searchBox}>
            <Search size={16} />

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search API number, name, email..."
              aria-label="Search APIs"
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            className={styles.statusSelect}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter API status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>

        {/* EMPTY STATES */}
        {apis.length === 0 ? (
          <div className={styles.emptyState}>
            <span>
              <KeyRound size={26} />
            </span>

            <h3>No Brevo APIs configured</h3>

            <p>
              Add your first Brevo API to begin managing session-mail delivery
              accounts.
            </p>

            <Link
              to="/admin/session-mails/apis/add"
              className={styles.primaryButton}
            >
              <KeyRound size={15} />
              Add first API
            </Link>
          </div>
        ) : filteredApis.length === 0 ? (
          <div className={styles.filteredEmpty}>
            <Search size={22} />
            <strong>No matching APIs found</strong>
            <p>Change the search text or status filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className={styles.apiList}>
            {filteredApis.map((item) => {
              const usage = getUsage(item);
              const percentage = Math.min(
                (usage / DAILY_API_THRESHOLD) * 100,
                100,
              );

              const usageStatus = getUsageStatus(usage);

              return (
                <article key={item.apiNumber} className={styles.apiCard}>
                  <div className={styles.apiCardHeader}>
                    <div className={styles.apiIdentity}>
                      <span className={styles.apiIcon}>
                        <KeyRound size={19} />
                      </span>

                      <div>
                        <div className={styles.titleLine}>
                          <h3>
                            {item.displayName ||
                              `Session Mail Brevo ${item.apiNumber}`}
                          </h3>

                          <StatusBadge active={item.isActive} />
                        </div>

                        <span className={styles.apiNumber}>
                          API #{item.apiNumber}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={styles.revealButton}
                      onClick={() => handleReveal(item)}
                      disabled={revealLoading}
                    >
                      <Eye size={15} />
                      Reveal key
                    </button>
                  </div>

                  <div className={styles.apiDetails}>
                    <div className={styles.detailItem}>
                      <span>Masked API key</span>
                      <code>{item.apiKeyMasked || "••••••••"}</code>
                    </div>

                    <div className={styles.detailItem}>
                      <span>Sender email</span>
                      <strong>{item.senderEmail || "Not configured"}</strong>
                    </div>

                    <div className={styles.detailItem}>
                      <span>Reply-to email</span>
                      <strong>{item.replyTo || "Not configured"}</strong>
                    </div>

                    <div className={styles.detailItem}>
                      <span>Common sender name</span>
                      <strong>{item.senderName || "VELoop CO."}</strong>
                    </div>
                  </div>

                  <div className={styles.usageSection}>
                    <div className={styles.usageHeading}>
                      <div>
                        <strong>Daily operating usage</strong>
                        <span>
                          {usage} / {DAILY_API_THRESHOLD}
                        </span>
                      </div>

                      <span className={styles[`${usageStatus}UsageLabel`]}>
                        {usageStatus === "threshold"
                          ? "Threshold reached"
                          : usageStatus === "warning"
                            ? "Approaching threshold"
                            : "Within threshold"}
                      </span>
                    </div>

                    <div className={styles.usageTrack}>
                      <div
                        className={`${styles.usageFill} ${styles[`${usageStatus}UsageFill`]}`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <div className={styles.usageFoot}>
                      <span>
                        Usage bucket:{" "}
                        {item.dailyUsage?.dateKey || "Not recorded"}
                      </span>

                      <span>
                        {Math.max(0, DAILY_API_THRESHOLD - usage)} remaining to
                        threshold
                      </span>
                    </div>
                  </div>

                  <div className={styles.apiFooter}>
                    <span>
                      <Activity size={13} />
                      Last used: {formatDate(item.lastUsedAt)}
                    </span>

                    <span>
                      <CalendarDays size={13} />
                      Added: {formatDate(item.createdAt)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className={styles.panelFooter}>
          <span>
            <ShieldCheck size={14} />
            Real API keys are never included in the list response.
          </span>

          <Link to="/admin/session-mails/apis/edit">
            Edit API configuration
          </Link>
        </div>
      </section>

      {/* REVEAL MODAL */}
      {revealTarget && (
        <RevealModal
          target={revealTarget}
          isCEO={isCEO}
          password={ceoPassword}
          setPassword={setCeoPassword}
          secret={revealSecret}
          showSecret={showSecret}
          setShowSecret={setShowSecret}
          loading={revealLoading}
          onSubmitPassword={submitCeoPassword}
          onCopy={copyRevealedKey}
          onClose={closeReveal}
        />
      )}
    </div>
  );
}
