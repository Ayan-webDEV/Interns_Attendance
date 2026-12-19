import { useCallback, useEffect, useState } from "react";

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Server,
  Sparkles,
} from "lucide-react";

import { Link, useNavigate } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";

import {
  createSessionMailApi,
  describeSessionMailError,
  fetchSessionMailAddContext,
} from "../../services/sessionMailApi";

import styles from "./SessionMailAddApis.module.css";

const INITIAL_FORM = {
  displayName: "",
  apiKey: "",
  senderEmail: "",
  replyTo: "",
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

function validateForm(form) {
  const errors = {};

  const apiKey = form.apiKey.trim();
  const senderEmail = form.senderEmail.trim();
  const replyTo = form.replyTo.trim();

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!apiKey) {
    errors.apiKey = "Brevo API key is required.";
  } else if (apiKey.length < 20 || apiKey.length > 512) {
    errors.apiKey = "API key must contain 20–512 characters.";
  }

  if (!senderEmail) {
    errors.senderEmail = "Sender email is required.";
  } else if (!emailPattern.test(senderEmail)) {
    errors.senderEmail = "Enter a valid sender email address.";
  }

  if (!replyTo) {
    errors.replyTo = "Reply-to email is required.";
  } else if (!emailPattern.test(replyTo)) {
    errors.replyTo = "Enter a valid reply-to email address.";
  }

  if (form.displayName.trim().length > 80) {
    errors.displayName = "Display name cannot exceed 80 characters.";
  }

  return errors;
}

function FieldError({ message }) {
  if (!message) return null;

  return (
    <span className={styles.fieldError} role="alert">
      <CircleAlert size={12} />
      {message}
    </span>
  );
}

export default function SessionMailAddApis() {
  const toast = useToast();
  const navigate = useNavigate();

  const [overview, setOverview] = useState(null);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState("");

  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [showApiKey, setShowApiKey] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [createdApi, setCreatedApi] = useState(null);

  const loadContext = useCallback(async () => {
    setContextLoading(true);
    setContextError("");

    try {
      const result = await fetchSessionMailAddContext();
      setOverview(result);
    } catch (error) {
      const message = describeSessionMailError(
        error,
        "Unable to check API registration permissions",
      );

      setContextError(message);
      toast(message, "error");
    } finally {
      setContextLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const isCEO = overview?.isCEO === true;

  const addGrant = (overview?.permissions || []).find(
    (grant) => grant.permissionType === "add_api",
  );

  const grantExpiryValid =
    addGrant && new Date(addGrant.expiresAt).getTime() > Date.now();

  const canAdd = isCEO || Boolean(grantExpiryValid);

  const apiCount = Number(overview?.totalApis || 0);
  const activeCount = Number(overview?.activeApis || 0);

  const senderName = overview?.senderName || "VELoop CO.";

  const setField = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => {
      if (!previous[field]) return previous;

      const next = { ...previous };
      delete next[field];

      return next;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitting) return;

    if (!canAdd) {
      toast(
        "Your Add APIs permission is missing or expired. Ask the CEO to grant add_api access for 180 minutes.",
        "error",
      );
      return;
    }

    const validationErrors = validateForm(form);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      toast(
        "Please correct the highlighted fields before submitting.",
        "error",
      );

      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        displayName: form.displayName.trim(),
        apiKey: form.apiKey.trim(),
        senderEmail: form.senderEmail.trim().toLowerCase(),
        replyTo: form.replyTo.trim().toLowerCase(),
      };

      const result = await createSessionMailApi(payload);

      if (!result?.success || !result?.api?.apiNumber) {
        throw new Error(
          result?.message || "The server did not confirm API registration.",
        );
      }

      setCreatedApi(result.api);
      setForm(INITIAL_FORM);
      setErrors({});
      setShowApiKey(false);

      toast(
        result.message ||
          `Brevo API #${result.api.apiNumber} added successfully.`,
        "success",
      );

      try {
        const refreshed = await fetchSessionMailAddContext();
        setOverview(refreshed);
      } catch {
        toast(
          "The API was saved, but the overview could not be refreshed. Use Refresh to reload the latest count.",
          "info",
        );
      }
    } catch (error) {
      const message = describeSessionMailError(
        error,
        "Failed to add Brevo API",
      );

      toast(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setErrors({});
    setShowApiKey(false);
    setCreatedApi(null);

    toast("The Add API form has been cleared.", "info");
  };

  if (contextLoading) {
    return (
      <div className={styles.loadingState}>
        <RefreshCw size={25} className={styles.spin} />
        <strong>Checking API registration access</strong>
        <p>Verifying your account permissions securely.</p>
      </div>
    );
  }

  if (contextError) {
    return (
      <div className={styles.page}>
        <div className={styles.errorCard} role="alert">
          <ShieldAlert size={24} />

          <div>
            <h2>Unable to open API registration</h2>
            <p>{contextError}</p>
            <button
              type="button"
              onClick={loadContext}
              className={styles.primaryButton}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      {/* HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>API CONFIGURATION</span>

          <h1>Add Brevo API</h1>

          <p>
            Connect another Brevo account to the VELoop session email
            infrastructure.
          </p>
        </div>

        <Link to="/admin/session-mails/apis/view" className={styles.backLink}>
          <ArrowLeft size={15} />
          View APIs
        </Link>
      </header>

      {/* CONFIGURATION SUMMARY */}
      <section className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryIcon}>
            <Server size={19} />
          </span>

          <div>
            <span>Configured APIs</span>
            <strong>{apiCount}</strong>
          </div>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryIconGreen}>
            <CheckCircle2 size={19} />
          </span>

          <div>
            <span>Enabled APIs</span>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryIconPurple}>
            <Mail size={19} />
          </span>

          <div>
            <span>Common sender name</span>
            <strong>{senderName}</strong>
          </div>
        </div>
      </section>

      {/* PERMISSION WARNING */}
      {!canAdd && (
        <section className={styles.permissionCard}>
          <span className={styles.permissionIcon}>
            <LockKeyhole size={21} />
          </span>

          <div>
            <h2>CEO permission required</h2>

            <p>
              Your account does not currently have an active
              <strong> Add APIs </strong>
              permission. Ask the CEO to grant this access. The grant duration
              is 180 minutes.
            </p>

            <span className={styles.permissionMeta}>
              {isCEO ? "CEO account" : "No active add_api permission detected"}
            </span>
          </div>
        </section>
      )}

      {/* SUCCESS RESULT */}
      {createdApi && (
        <section className={styles.successCard}>
          <span className={styles.successIcon}>
            <CheckCircle2 size={23} />
          </span>

          <div className={styles.successContent}>
            <span className={styles.successEyebrow}>
              REGISTRATION COMPLETED
            </span>

            <h2>Brevo API #{createdApi.apiNumber} added</h2>

            <p>
              Your credentials have been saved in the session-mail database and
              the API key is encrypted.
            </p>

            <div className={styles.createdDetails}>
              <span>API number</span>
              <strong>#{createdApi.apiNumber}</strong>

              <span>Masked key</span>
              <code>{createdApi.apiKeyMasked}</code>

              <span>Sender email</span>
              <strong>{createdApi.senderEmail}</strong>

              <span>Status</span>
              <strong>Enabled in configuration</strong>
            </div>

            <div className={styles.successActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => navigate("/admin/session-mails/apis/view")}
              >
                View APIs
                <ArrowRight size={15} />
              </button>

              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setCreatedApi(null)}
              >
                Add another API
              </button>
            </div>
          </div>
        </section>
      )}

      {/* FORM */}
      {canAdd && !createdApi && (
        <div className={styles.formLayout}>
          <section className={styles.formPanel}>
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.panelEyebrow}>NEW CONNECTION</span>

                <h2>API credentials</h2>

                <p>
                  Enter the Brevo API key and the sender addresses associated
                  with this account.
                </p>
              </div>

              <span className={styles.panelIcon}>
                <KeyRound size={22} />
              </span>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              {/* DISPLAY NAME */}
              <div className={styles.formGroup}>
                <label htmlFor="api-display-name">
                  API display name
                  <span className={styles.optional}>Optional</span>
                </label>

                <input
                  id="api-display-name"
                  type="text"
                  value={form.displayName}
                  onChange={(event) =>
                    setField("displayName", event.target.value)
                  }
                  placeholder="Example: Primary Session Mail"
                  maxLength={80}
                  disabled={submitting}
                />

                <div className={styles.fieldHint}>
                  A descriptive label for administrators. API numbering is
                  assigned automatically by the server.
                </div>

                <FieldError message={errors.displayName} />
              </div>

              {/* API KEY */}
              <div className={styles.formGroup}>
                <label htmlFor="api-key">
                  Brevo API v3 key
                  <span className={styles.required}>Required</span>
                </label>

                <div className={styles.keyInputWrap}>
                  <KeyRound size={17} />

                  <input
                    id="api-key"
                    type={showApiKey ? "text" : "password"}
                    autoComplete="new-password"
                    spellCheck={false}
                    value={form.apiKey}
                    onChange={(event) => setField("apiKey", event.target.value)}
                    placeholder="Paste your Brevo API key"
                    disabled={submitting}
                    maxLength={512}
                  />

                  <button
                    type="button"
                    onClick={() => setShowApiKey((previous) => !previous)}
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                    disabled={submitting}
                  >
                    {showApiKey ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>

                <div className={styles.fieldHint}>
                  Use a Brevo REST API v3 key, not an SMTP key. The actual key
                  is never returned by the API list.
                </div>

                <FieldError message={errors.apiKey} />
              </div>

              <div className={styles.divider} />

              <div className={styles.formSectionTitle}>
                <Mail size={17} />
                Sender configuration
              </div>

              {/* SENDER NAME */}
              <div className={styles.commonSender}>
                <div>
                  <span>Common sender name</span>
                  <strong>{senderName}</strong>
                </div>

                <span className={styles.commonSenderBadge}>Shared setting</span>
              </div>

              {/* SENDER EMAIL */}
              <div className={styles.formGroup}>
                <label htmlFor="sender-email">
                  Sender email
                  <span className={styles.required}>Required</span>
                </label>

                <input
                  id="sender-email"
                  type="email"
                  autoComplete="email"
                  value={form.senderEmail}
                  onChange={(event) =>
                    setField("senderEmail", event.target.value)
                  }
                  placeholder="verified-sender@example.com"
                  disabled={submitting}
                  maxLength={254}
                />

                <div className={styles.fieldHint}>
                  Use an email address verified in the corresponding Brevo
                  account for transactional sending.
                </div>

                <FieldError message={errors.senderEmail} />
              </div>

              {/* REPLY TO */}
              <div className={styles.formGroup}>
                <label htmlFor="reply-to">
                  Reply-to email
                  <span className={styles.required}>Required</span>
                </label>

                <input
                  id="reply-to"
                  type="email"
                  autoComplete="email"
                  value={form.replyTo}
                  onChange={(event) => setField("replyTo", event.target.value)}
                  placeholder="support@example.com"
                  disabled={submitting}
                  maxLength={254}
                />

                <div className={styles.fieldHint}>
                  Replies to outgoing emails will be directed to this address.
                </div>

                <FieldError message={errors.replyTo} />
              </div>

              {/* ACTIONS */}
              <div className={styles.formActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleReset}
                  disabled={submitting}
                >
                  Reset
                </button>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={15} className={styles.spin} />
                      Saving API...
                    </>
                  ) : (
                    <>
                      <KeyRound size={15} />
                      Save Brevo API
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* INFORMATION PANEL */}
          <aside className={styles.infoPanel}>
            <div className={styles.infoHeading}>
              <Sparkles size={18} />
              <h3>Before you add an API</h3>
            </div>

            <div className={styles.infoItem}>
              <span>01</span>

              <div>
                <strong>Use the correct API key</strong>
                <p>
                  Generate a REST API v3 key from the Brevo account you intend
                  to connect.
                </p>
              </div>
            </div>

            <div className={styles.infoItem}>
              <span>02</span>

              <div>
                <strong>Verify the sender address</strong>
                <p>
                  The sender email must be verified and authorized in the same
                  Brevo account.
                </p>
              </div>
            </div>

            <div className={styles.infoItem}>
              <span>03</span>

              <div>
                <strong>Keep the credentials private</strong>
                <p>
                  Never share the key in chat, screenshots, source code or
                  public repositories.
                </p>
              </div>
            </div>

            <div className={styles.infoItem}>
              <span>04</span>

              <div>
                <strong>Automatic API numbering</strong>
                <p>
                  The backend assigns the next sequential number. Deleted
                  numbers are never reused or renumbered.
                </p>
              </div>
            </div>

            <div className={styles.securityBox}>
              <ShieldCheck size={18} />

              <div>
                <strong>Credential protection</strong>

                <p>
                  The server encrypts the API key using AES-256-GCM. The saved
                  API response contains only a masked key.
                </p>
              </div>
            </div>

            <div className={styles.cautionBox}>
              <ShieldAlert size={17} />

              <p>
                Saving checks the key's format and encrypts it. It does not
                independently verify the key against Brevo or send a test email.
                Provider access and sender authorization must be confirmed
                before relying on this API for live delivery.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* PERMISSION DETAILS */}
      {canAdd && (
        <footer className={styles.permissionFooter}>
          <LockKeyhole size={15} />

          <span>
            {isCEO
              ? "CEO authorization: direct API registration access."
              : `Temporary Add APIs access granted by ${addGrant?.grantedByEmail || "CEO"} until ${formatDate(addGrant?.expiresAt)}.`}
          </span>
        </footer>
      )}
    </div>
  );
}
