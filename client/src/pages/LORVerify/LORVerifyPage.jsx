import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  FileSearch,
  ShieldCheck,
  XCircle,
  Clock3,
  LoaderCircle,
} from "lucide-react";

import { api } from "../../lib/api.js";
import styles from "./LORVerifyPage.module.css";

export default function LORVerifyPage() {
  const [reference, setReference] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const verify = async (event) => {
    event.preventDefault();

    const value = reference.trim();

    if (!value) {
      setError("Please enter your LOR reference number.");
      setResult(null);
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await api(
        `/lor/public/verify/${encodeURIComponent(value)}`,
      );

      setResult(response);
    } catch (err) {
      setError(
        err?.message || "Unable to verify this reference. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const status = result?.status;
  const isValid = result?.valid === true && status === "issued";
  const isRevoked = status === "revoked";
  const isPending = status === "pending";

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link to="/login" className={styles.backLink}>
          <ArrowLeft size={17} />
          Back to login
        </Link>

        <div className={styles.brand}>
          <img src="/LOGO.jpeg" alt="VELOop Rewards" />
          <div>
            <strong>VELOOP REWARDS</strong>
            <span>LETTER VERIFICATION PORTAL</span>
          </div>
        </div>
      </header>

      <section className={styles.card}>
        <div className={styles.icon}>
          <ShieldCheck size={30} />
        </div>

        <p className={styles.eyebrow}>PUBLIC VERIFICATION</p>
        <h1>Verify a Letter of Recommendation</h1>

        <p className={styles.description}>
          Verify the authenticity and current status of a Letter of
          Recommendation issued by VELOop Rewards. No account or login is
          required.
        </p>

        <form onSubmit={verify} className={styles.form}>
          <label htmlFor="lor-reference">LOR reference number</label>

          <div className={styles.inputWrap}>
            <FileSearch size={19} />

            <input
              id="lor-reference"
              type="text"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Enter your reference number"
              autoComplete="off"
              required
            />
          </div>

          <button type="submit" disabled={loading}>
            {loading ? (
              <>
                <LoaderCircle className={styles.spin} size={18} />
                Verifying...
              </>
            ) : (
              <>
                <ShieldCheck size={18} />
                Verify LOR
              </>
            )}
          </button>
        </form>

        {error && (
          <div className={styles.error} role="alert">
            <XCircle size={19} />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <section className={styles.result} aria-live="polite">
            <div
              className={`${styles.status} ${
                isValid
                  ? styles.valid
                  : isRevoked
                    ? styles.revoked
                    : isPending
                      ? styles.pending
                      : styles.invalid
              }`}
            >
              {isValid ? (
                <BadgeCheck size={22} />
              ) : isPending ? (
                <Clock3 size={22} />
              ) : (
                <XCircle size={22} />
              )}

              <div>
                <strong>
                  {isValid
                    ? "Authentic LOR"
                    : isRevoked
                      ? "LOR Revoked"
                      : isPending
                        ? "LOR Pending"
                        : "Verification Failed"}
                </strong>

                <span>
                  {result.message ||
                    (isValid
                      ? "This Letter of Recommendation is valid."
                      : "This reference could not be verified.")}
                </span>
              </div>
            </div>

            <div className={styles.details}>
              <div>
                <span>Reference number</span>
                <strong>{result.referenceNumber || reference}</strong>
              </div>

              {result.intern && (
                <>
                  <div>
                    <span>Intern name</span>
                    <strong>{result.intern.name || "—"}</strong>
                  </div>

                  <div>
                    <span>Intern ID</span>
                    <strong>{result.intern.internId || "—"}</strong>
                  </div>

                  <div>
                    <span>Domain</span>
                    <strong>{result.intern.domain || "—"}</strong>
                  </div>
                </>
              )}

              {result.issuedAt && (
                <div>
                  <span>Issue date</span>
                  <strong>
                    {new Date(result.issuedAt).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    })}
                  </strong>
                </div>
              )}
            </div>

            {typeof result.totalIssued === "number" && (
              <p className={styles.total}>
                Total LORs issued: <strong>{result.totalIssued}</strong>
              </p>
            )}
          </section>
        )}

        <p className={styles.notice}>
          This portal verifies the reference number against VELOop Rewards'
          official LOR records. It does not display or provide access to the
          original PDF.
        </p>
      </section>

      <footer className={styles.footer}>
        © {new Date().getFullYear()} VELOop Rewards. All rights reserved.
      </footer>
    </main>
  );
}
