import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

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
  const [scenarioFilter, setScenarioFilter] = useState("all");
  const [selectedProjectTemplates, setSelectedProjectTemplates] = useState({
    project_assignment: "",
    project_resend: "",
    project_reminder: "",
  });

  const projectCategories = [
    { value: "project_assignment", label: "Assignment emails", hint: "Test a new project assignment email." },
    { value: "project_resend", label: "Resend emails", hint: "Test a resend of an existing project." },
    { value: "project_reminder", label: "4-hour reminders", hint: "Test the project reminder message." },
  ];

  const projectTemplates = useMemo(
    () => scenarios.filter((item) => item.isProjectTemplate),
    [scenarios],
  );

  const filteredScenarios = useMemo(() => scenarios.filter((item) => {
    if (scenarioFilter === "all") return true;
    if (scenarioFilter === "core") return !item.isProjectTemplate;
    return item.category === scenarioFilter;
  }), [scenarios, scenarioFilter]);

  const readyScenarioCount = scenarios.filter(
    (item) => item.templateExists && item.isActive,
  ).length;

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

        // Then retrieve the configured test inbox and all active template scenarios.
        const response = await fetchSessionMailTestScenarios();

        const nextScenarios = response.scenarios || [];
        setScenarios(nextScenarios);
        setSelectedProjectTemplates((previous) => {
          const next = { ...previous };
          for (const category of ["project_assignment", "project_resend", "project_reminder"]) {
            const categoryTemplates = nextScenarios.filter((item) => item.category === category);
            if (!categoryTemplates.some((item) => item.templateKey === next[category])) {
              next[category] = categoryTemplates[0]?.templateKey || "";
            }
          }
          return next;
        });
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
    if (!readyScenarioCount) {
      toast("There are no active templates available for testing.", "error");
      return;
    }

    const confirmed = window.confirm(
      `Queue all ${readyScenarioCount} active template tests to ${recipient}?\n\nInactive or missing templates will be skipped. No real intern will receive these messages.`,
    );

    if (!confirmed) return;

    setSendingAll(true);

    try {
      const response = await sendAllSessionMailTests();
      const result = response.result || {};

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
          `${result.queued || 0} tests queued successfully. ${result.skipped || 0} inactive/missing templates skipped.`,
          "success",
        );
      } else {
        toast(
          `${result.queued || 0} tests queued; ${result.failed || 0} failed; ${result.skipped || 0} skipped.`,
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

  if (loading && scenarios.length === 0) {
    return <SessionMailPageSkeleton variant="test-center" />;
  }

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
              Preview and test attendance, onboarding, project assignment, resend
              and four-hour reminder templates without changing real intern records.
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
          <span>Active test templates</span>
          <strong>{readyScenarioCount}/{scenarios.length}</strong>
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
          <p>Preview each design or queue an individual test to the protected test inbox.</p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          disabled={loading || sendingAll || !isReadyToSend || readyScenarioCount === 0}
          onClick={handleSendAll}
        >
          {sendingAll ? (
            <RefreshCw size={16} className={styles.spinning} />
          ) : (
            <Send size={16} />
          )}
          {sendingAll ? "Queueing tests..." : `Send all ${readyScenarioCount} active tests`}
        </button>
      </div>

      {projectTemplates.length > 0 && (
        <section className={styles.projectTestPanel}>
          <div className={styles.projectTestHeader}>
            <div>
              <span>PROJECT COMMUNICATIONS</span>
              <h3>Test project email templates</h3>
              <p>Select a template independently for each project mail type.</p>
            </div>
            <span className={styles.projectTestCount}>{projectTemplates.length} templates</span>
          </div>
          <div className={styles.projectTestGrid}>
            {projectCategories.map((category) => {
              const categoryTemplates = projectTemplates.filter((item) => item.category === category.value);
              const selectedKey = selectedProjectTemplates[category.value] || "";
              const selectedScenario = categoryTemplates.find((item) => item.templateKey === selectedKey);
              const selectedReady = Boolean(selectedScenario?.templateExists && selectedScenario?.isActive);
              return (
                <div className={styles.projectTestType} key={category.value}>
                  <strong>{category.label}</strong>
                  <p>{category.hint}</p>
                  <label className={styles.projectTestSelectLabel}>
                    <span>Choose template</span>
                    <select
                      value={selectedKey}
                      onChange={(event) => setSelectedProjectTemplates((previous) => ({ ...previous, [category.value]: event.target.value }))}
                      disabled={!categoryTemplates.length}
                    >
                      {!categoryTemplates.length ? <option value="">No templates available</option> : null}
                      {categoryTemplates.map((item) => (
                        <option key={item.templateKey} value={item.templateKey} disabled={!item.templateExists || !item.isActive}>
                          {item.label}{!item.isActive ? " · Inactive" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className={styles.projectTestActions}>
                    <button type="button" className={styles.secondaryButton} disabled={!selectedReady || previewLoading} onClick={() => handlePreview(selectedScenario)}>
                      <Eye size={14}/> Preview
                    </button>
                    <button type="button" className={styles.sendButton} disabled={!selectedReady || !isReadyToSend || sendingAll || sendingKey === selectedKey} onClick={() => handleSend(selectedScenario)}>
                      <Send size={14}/> {sendingKey === selectedKey ? "Queueing…" : "Send test"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className={styles.scenarioToolbar}>
        <label>
          <span>Filter templates</span>
          <select value={scenarioFilter} onChange={(event) => setScenarioFilter(event.target.value)}>
            <option value="all">All testable templates</option>
            <option value="core">Attendance & onboarding tests</option>
            <option value="project_assignment">Project assignment</option>
            <option value="project_resend">Project resend</option>
            <option value="project_reminder">Project reminders</option>
          </select>
        </label>
        <span>{filteredScenarios.length} shown · {readyScenarioCount} active</span>
      </div>

      {loading ? (
        <div className={styles.emptyState}>Loading email test scenarios...</div>
      ) : (
        <div className={styles.scenarioList}>
          {filteredScenarios.map((scenario, index) => {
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

      {preview && typeof document !== "undefined" && createPortal(
        <div
          className={styles.previewModalOverlay}
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && setPreview(null)}
        >
          <section className={styles.previewModal} role="dialog" aria-modal="true" aria-label={`Email preview: ${preview.label}`}>
            <div className={styles.previewHeader}>
              <div>
                <span>EMAIL PREVIEW</span>
                <h3>{preview.label}</h3>
              </div>
              <button type="button" className={styles.iconButton} onClick={() => setPreview(null)} aria-label="Close preview"><X size={18}/></button>
            </div>
            <div className={styles.previewSubject}>
              <span>Subject</span>
              <strong>{preview.subject}</strong>
            </div>
            <div className={styles.previewRecipient}>
              <span>Test recipient</span>
              <strong>{preview.recipientMasked}</strong>
            </div>
            <iframe title={`Preview: ${preview.label}`} srcDoc={preview.htmlContent} sandbox="" className={styles.previewFrame}/>
          </section>
        </div>,
        document.body,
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
