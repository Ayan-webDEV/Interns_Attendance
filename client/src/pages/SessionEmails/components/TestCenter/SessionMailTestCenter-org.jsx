import { useCallback, useEffect, useState } from "react";

import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  Eye,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";

import { useToast } from "../../../../components/Toast/Toast";

import {
  fetchSessionMailTestScenarios,
  previewSessionMailTest,
  sendSessionMailTest,
  fetchSessionMailOverview,
  sendAllSessionMailTests,
  fetchSessionMailTestDelivery,
} from "../../services/sessionMailApi.js";
import SessionMailQueueTabs from "../QueueNavigation/SessionMailQueueTabs.jsx";

import SessionMailPageSkeleton from "../shared/SessionMailSkeleton.jsx";

import styles from "./SessionMailTestCenter.module.css";

const STATUS_LABELS = {
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
};

function formatDate(value) {
  if (!value) return "Not yet available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function SessionMailTestCenter() {
  const toast = useToast();

  const [scenarios, setScenarios] = useState([]);
  const [recipient, setRecipient] = useState("");
  const [activeApiCount, setActiveApiCount] = useState(0);
  const [isCEO, setIsCEO] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [sendingKey, setSendingKey] = useState("");
  const [sendingAll, setSendingAll] = useState(false);

  const [jobs, setJobs] = useState([]);
  const [checkingId, setCheckingId] = useState("");

  // const loadScenarios = useCallback(
  //   async (quiet = false) => {
  //     if (quiet) {
  //       setRefreshing(true);
  //     } else {
  //       setLoading(true);
  //     }

  //     const overview = await fetchSessionMailOverview();

  //     if (overview?.isCEO !== true) {
  //       setIsCEO(false);
  //       setScenarios([]);
  //       setRecipient("");
  //       setActiveApiCount(0);
  //       return;
  //     }

  //     setIsCEO(true);

  //     try {
  //       const response = await fetchSessionMailTestScenarios();

  //       setScenarios(response.scenarios || []);
  //       setRecipient(response.testRecipientMasked || "");
  //       setActiveApiCount(Number(response.activeApiCount || 0));
  //     } catch (error) {
  //       toast(error.message || "Unable to load email test scenarios.", "error");
  //     } finally {
  //       setLoading(false);
  //       setRefreshing(false);
  //     }
  //   },
  //   [toast],
  // );

  const loadScenarios = useCallback(
    async (quiet = false) => {
      if (quiet) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        // First verify the logged-in user's CEO access.
        const overview = await fetchSessionMailOverview();

        if (overview?.isCEO !== true) {
          setIsCEO(false);
          setScenarios([]);
          setRecipient("");
          setActiveApiCount(0);

          return;
        }

        setIsCEO(true);

        // Then retrieve the test inbox and eight template scenarios.
        const response = await fetchSessionMailTestScenarios();

        setScenarios(response.scenarios || []);
        setRecipient(response.testRecipientMasked || "");
        setActiveApiCount(Number(response.activeApiCount || 0));
      } catch (error) {
        toast(error.message || "Unable to load email test scenarios.", "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    loadScenarios();
  }, [loadScenarios]);
  // useEffect(() => {
  //   if (isCEO) {
  //     loadScenarios();
  //   }
  // }, [isCEO, loadScenarios]);

  const handlePreview = async (scenario) => {
    setPreviewLoading(true);
    setPreview(null);

    try {
      const response = await previewSessionMailTest(scenario.templateKey);

      setPreview(response.preview);
      toast("Email template preview loaded.", "success");
    } catch (error) {
      toast(error.message || "Unable to preview this email.", "error");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSend = async (scenario) => {
    const confirmed = window.confirm(
      `Send a test email for "${scenario.label}" to your configured test inbox (${recipient})?\n\nThis does not send to an intern.`,
    );

    if (!confirmed) return;

    setSendingKey(scenario.templateKey);

    try {
      const response = await sendSessionMailTest(scenario.templateKey);

      const result = response.result;

      setJobs((previous) => [
        {
          queueId: result.queueId,
          templateKey: result.templateKey,
          label: result.label,
          status: result.status,
          createdAt: new Date().toISOString(),
        },
        ...previous,
      ]);

      toast(response.message || "Test email added to the queue.", "success");
    } catch (error) {
      toast(error.message || "Unable to queue this test email.", "error");
    } finally {
      setSendingKey("");
    }
  };

  const handleSendAll = async () => {
    if (scenarios.length !== 8) {
      toast(
        "All nine scenarios must be available before sending the full test set.",
        "error",
      );
      return;
    }

    const unavailable = scenarios.filter(
      (scenario) => !scenario.templateExists || !scenario.isActive,
    );

    if (unavailable.length) {
      toast(
        "Activate or restore all eight templates before sending the full test set.",
        "error",
      );
      return;
    }

    const confirmed = window.confirm(
      `Queue all eight template tests to ${recipient}?\n\nThis creates eight test messages. No real intern will receive them.`,
    );

    if (!confirmed) return;

    setSendingAll(true);

    try {
      const response = await sendAllSessionMailTests();
      const result = response.result;

      const newJobs = (result.results || [])
        .filter((item) => item.success)
        .map((item) => ({
          queueId: item.queueId,
          templateKey: item.templateKey,
          label: item.label,
          status: item.status,
          createdAt: new Date().toISOString(),
        }));

      setJobs((previous) => [...newJobs, ...previous]);

      if (result.failed === 0) {
        toast(
          `All ${result.queued} template tests have been queued.`,
          "success",
        );
      } else {
        toast(
          `${result.queued} tests queued; ${result.failed} could not be queued.`,
          "error",
        );
      }
    } catch (error) {
      toast(error.message || "Unable to queue all template tests.", "error");
    } finally {
      setSendingAll(false);
    }
  };

  const handleCheckDelivery = async (job) => {
    setCheckingId(job.queueId);

    try {
      const response = await fetchSessionMailTestDelivery(job.queueId);

      const result = response.result;

      setJobs((previous) =>
        previous.map((item) =>
          item.queueId === job.queueId
            ? {
                ...item,
                status: result.status,
                attempts: result.attempts,
                providerApiNumber: result.providerApiNumber,
                providerMessageId: result.providerMessageId,
                lastError: result.lastError,
                sentAt: result.sentAt,
              }
            : item,
        ),
      );

      toast(
        `Test delivery status: ${STATUS_LABELS[result.status] || result.status}.`,
        "info",
      );
    } catch (error) {
      toast(error.message || "Unable to check delivery status.", "error");
    } finally {
      setCheckingId("");
    }
  };

  const isReadyToSend = Boolean(recipient) && activeApiCount > 0;
  if (!isCEO) return null;

  if (!loading && !isCEO) {
    return (
      <section className={styles.testCenter}>
        <div className={styles.warning}>
          <ShieldCheck size={20} />
          <p>
            The Email Test Center is available only to the VELoop CEO account.
          </p>
        </div>
      </section>
    );
  }

  if (loading && scenarios.length === 0) {
    return <SessionMailPageSkeleton variant="test-center" />;
  }

  return (
    <section className={`${styles.testCenter} space-y-5`}>
      <SessionMailQueueTabs />

      <div className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.iconBox}>
            <Mail size={21} />
          </div>

          <div>
            <h2>Email Test Center</h2>
            <p>
              Preview and test all eight automated internship email templates
              without changing real attendance records.
            </p>
          </div>
        </div>

        <button
          type="button"
          className={styles.iconButton}
          onClick={() => loadScenarios(true)}
          disabled={loading || refreshing}
          title="Refresh test scenarios"
        >
          <RefreshCw size={17} className={refreshing ? styles.spinning : ""} />
        </button>
      </div>

      <div className={styles.safetyNotice}>
        <ShieldCheck size={20} />

        <div>
          <strong>Protected test delivery</strong>
          <p>
            Test emails use a fixed backend-configured inbox. They do not use
            real intern recipients or create attendance records.
          </p>
        </div>
      </div>

      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span>Test inbox</span>
          <strong>{recipient || "Not configured"}</strong>
        </div>

        <div className={styles.summaryCard}>
          <span>Active Brevo APIs</span>
          <strong>{activeApiCount}</strong>
        </div>

        <div className={styles.summaryCard}>
          <span>Available templates</span>
          <strong>
            {scenarios.filter((item) => item.templateExists).length}/10
          </strong>
        </div>
      </div>

      {!isReadyToSend && (
        <div className={styles.warning}>
          <CircleAlert size={18} />
          <p>
            {recipient
              ? "No active Brevo API is available. Activate an API before sending tests."
              : "Configure SESSION_MAIL_TEST_RECIPIENT on your backend before testing."}
          </p>
        </div>
      )}

      <div className={styles.actions}>
        <div>
          <h3>Template scenarios</h3>
          <p>Preview each design or queue an individual test.</p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          disabled={
            loading ||
            sendingAll ||
            !isReadyToSend ||
            scenarios.length !== 9 ||
            scenarios.some((item) => !item.templateExists || !item.isActive)
          }
          onClick={handleSendAll}
        >
          {sendingAll ? (
            <RefreshCw size={16} className={styles.spinning} />
          ) : (
            <Send size={16} />
          )}
          {sendingAll ? "Queueing tests..." : "Send all 9 tests"}
        </button>
      </div>

      {loading ? (
        <div className={styles.emptyState}>Loading email test scenarios...</div>
      ) : (
        <div className={styles.scenarioList}>
          {scenarios.map((scenario, index) => {
            const job = jobs.find(
              (item) => item.templateKey === scenario.templateKey,
            );

            const ready = scenario.templateExists && scenario.isActive;

            return (
              <article key={scenario.templateKey} className={styles.scenario}>
                <div className={styles.scenarioNumber}>
                  {String(index + 1).padStart(2, "0")}
                </div>

                <div className={styles.scenarioInfo}>
                  <h4>{scenario.label}</h4>
                  <p>{scenario.description}</p>

                  <div className={styles.scenarioMeta}>
                    <code>{scenario.templateKey}</code>

                    <span
                      className={
                        ready ? styles.activeBadge : styles.inactiveBadge
                      }
                    >
                      {ready
                        ? "Ready"
                        : !scenario.templateExists
                          ? "Missing template"
                          : "Inactive"}
                    </span>

                    {job && (
                      <span className={styles.queueBadge}>
                        {STATUS_LABELS[job.status] || job.status}
                      </span>
                    )}
                  </div>

                  {scenario.subject && (
                    <p className={styles.subject}>
                      Subject: {scenario.subject}
                    </p>
                  )}
                </div>

                <div className={styles.scenarioActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={!ready || previewLoading}
                    onClick={() => handlePreview(scenario)}
                    title="Preview email"
                  >
                    <Eye size={15} />
                    Preview
                  </button>

                  <button
                    type="button"
                    className={styles.sendButton}
                    disabled={
                      !ready ||
                      !isReadyToSend ||
                      sendingKey === scenario.templateKey ||
                      sendingAll
                    }
                    onClick={() => handleSend(scenario)}
                  >
                    {sendingKey === scenario.templateKey ? (
                      <RefreshCw size={15} className={styles.spinning} />
                    ) : (
                      <Send size={15} />
                    )}
                    Send test
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewLoading && (
        <div className={styles.emptyState}>Preparing email preview...</div>
      )}

      {preview && (
        <div className={styles.previewPanel}>
          <div className={styles.previewHeader}>
            <div>
              <span>EMAIL PREVIEW</span>
              <h3>{preview.label}</h3>
            </div>

            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setPreview(null)}
              title="Close preview"
            >
              <X size={18} />
            </button>
          </div>

          <div className={styles.previewSubject}>
            <span>Subject</span>
            <strong>{preview.subject}</strong>
          </div>

          <div className={styles.previewRecipient}>
            <span>Test recipient</span>
            <strong>{preview.recipientMasked}</strong>
          </div>

          <iframe
            title={`Preview: ${preview.label}`}
            srcDoc={preview.htmlContent}
            sandbox=""
            className={styles.previewFrame}
          />
        </div>
      )}

      {jobs.length > 0 && (
        <div className={styles.deliveryPanel}>
          <div className={styles.deliveryHeader}>
            <div>
              <h3>Test delivery results</h3>
              <p>
                Queued records are sent by the normal Cloudflare delivery Worker
                when API quota is available.
              </p>
            </div>
          </div>

          {jobs.map((job) => (
            <div key={job.queueId} className={styles.deliveryRow}>
              <div className={styles.deliveryIcon}>
                {job.status === "sent" ? (
                  <CheckCircle2 size={19} />
                ) : job.status === "failed" ? (
                  <CircleAlert size={19} />
                ) : (
                  <Clock3 size={19} />
                )}
              </div>

              <div className={styles.deliveryInfo}>
                <strong>{job.label}</strong>
                <span>Queue ID: {job.queueId}</span>

                {job.lastError && (
                  <span className={styles.deliveryError}>{job.lastError}</span>
                )}

                {job.sentAt && <span>Sent: {formatDate(job.sentAt)}</span>}

                {job.providerMessageId && (
                  <span>Brevo message: {job.providerMessageId}</span>
                )}
              </div>

              <span
                className={`${styles.statusBadge} ${
                  job.status === "sent"
                    ? styles.sentStatus
                    : job.status === "failed"
                      ? styles.failedStatus
                      : styles.waitingStatus
                }`}
              >
                {STATUS_LABELS[job.status] || job.status}
              </span>

              <button
                type="button"
                className={styles.iconButton}
                onClick={() => handleCheckDelivery(job)}
                disabled={checkingId === job.queueId}
                title="Refresh delivery status"
              >
                <RefreshCw
                  size={16}
                  className={checkingId === job.queueId ? styles.spinning : ""}
                />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.footerNote}>
        <ShieldCheck size={15} />
        Sending tests never changes an intern's attendance, streak, internship
        status or milestone history.
      </div>
    </section>
  );
}
