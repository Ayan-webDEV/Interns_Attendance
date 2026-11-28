import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ShieldCheck,
  FileCheck,
  Download,
  LoaderCircle,
  AlertCircle,
  LockKeyhole,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";

import { api, apiUrl } from "../../lib/api.js";
import styles from "./LORDownloadPage.module.css";

export default function LORDownloadPage() {
  const [searchParams] = useSearchParams();

  const token = searchParams.get("token") || "";

  const [referenceNumber, setReferenceNumber] = useState("");
  const [verified, setVerified] = useState(false);
  const [internDetails, setInternDetails] = useState(null);

  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const normalizeReference = (value) =>
    value.trim().toUpperCase().replace(/\s+/g, "");

  const handleVerify = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");
    setVerified(false);
    setInternDetails(null);

    if (!token) {
      setError(
        "The secure download link is missing. Please open the original link received from VELoop.",
      );
      return;
    }

    const normalizedReference = normalizeReference(referenceNumber);

    if (!/^VLR-LOR-\d{4}-\d{5}$/.test(normalizedReference)) {
      setError("Enter a valid reference, for example VLR-LOR-2026-03456.");
      return;
    }

    setLoading(true);

    try {
      const result = await api("/lor/public/download/validate", {
        method: "POST",
        body: JSON.stringify({
          token,
          referenceNumber: normalizedReference,
        }),
      });

      setInternDetails(result);
      setReferenceNumber(normalizedReference);
      setVerified(true);
      setSuccess("Your LOR reference has been verified.");
    } catch (err) {
      setError(
        err.message ||
          "Unable to verify your LOR. Please check your reference number.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!token || !verified || !referenceNumber) return;

    setDownloading(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${apiUrl}/lor/public/download/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
          referenceNumber,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(
          data.message || "PDF generation failed. Please try again.",
        );
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);

      const disposition = response.headers.get("Content-Disposition");

      const filenameMatch = disposition?.match(/filename="?([^"]+)"?/i);

      const filename =
        filenameMatch?.[1] || "VELoop-Letter-of-Recommendation.pdf";

      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(objectUrl);

      setSuccess("Your Letter of Recommendation has been downloaded.");
    } catch (err) {
      setError(err.message || "Unable to generate your PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  if (!token) {
    return (
      <main className={styles.lorDownloadPage}>
        <section className={styles.lorDownloadCard}>
          <div className={styles.lorDownloadBrand}>VELOOP REWARDS</div>

          <div
            className={`${styles.lorDownloadIcon} ${styles.lorDownloadIconError}`}
          >
            <AlertCircle size={30} />
          </div>

          <h1>Invalid download link</h1>

          <p>
            This page requires the secure link sent to your registered email
            address. Please open the original email link or contact the VELoop
            administration team.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.lorDownloadPage}>
      <div className={styles.lorDownloadShell}>
        <header className={styles.lorDownloadHeader}>
          <div className={styles.lorDownloadBrand}>
            <div className={styles.lorDownloadBrandMark}>V</div>

            <div>
              <strong>VELOOP</strong>
              <span>REWARDS</span>
            </div>
          </div>

          <div className={styles.lorDownloadSecure}>
            <ShieldCheck size={15} />
            Secure document portal
          </div>
        </header>

        <section className={styles.lorDownloadCard}>
          <div className={styles.lorDownloadIcon}>
            <FileCheck size={30} />
          </div>

          <p className={styles.lorDownloadEyebrow}>INTERNSHIP DOCUMENTATION</p>

          <h1>Your Letter of Recommendation</h1>

          <p className={styles.lorDownloadDescription}>
            Your individual Letter of Recommendation is ready for secure
            verification. Enter the complete reference number provided in your
            email to continue.
          </p>

          <div className={styles.lorDownloadSecurityNote}>
            <LockKeyhole size={17} />

            <span>
              Your secure link is protected. Your reference number must match
              the issued document.
            </span>
          </div>

          <form onSubmit={handleVerify} className={styles.lorDownloadForm}>
            <label htmlFor="lor-reference">LOR reference number</label>

            <input
              id="lor-reference"
              type="text"
              placeholder="VLR-LOR-2026-03456"
              value={referenceNumber}
              onChange={(event) => {
                setReferenceNumber(event.target.value);
                setVerified(false);
                setInternDetails(null);
                setError("");
                setSuccess("");
              }}
              autoComplete="off"
              spellCheck="false"
              required
            />

            <button
              type="submit"
              className={styles.lorDownloadPrimary}
              disabled={loading || downloading}
            >
              {loading ? (
                <>
                  <LoaderCircle className={styles.lorSpin} size={18} />
                  Verifying reference...
                </>
              ) : (
                <>
                  Verify reference
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          {error && (
            <div
              className={`${styles.lorDownloadMessage} ${styles.lorDownloadMessageError}`}
            >
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              className={`${styles.lorDownloadMessage} ${styles.lorDownloadMessageSuccess}`}
            >
              <CheckCircle2 size={17} />
              <span>{success}</span>
            </div>
          )}

          {verified && internDetails && (
            <section className={styles.lorDownloadVerified}>
              <div className={styles.lorDownloadVerifiedHeading}>
                <CheckCircle2 size={20} />

                <div>
                  <strong>Reference verified</strong>
                  <span>Your document details are confirmed.</span>
                </div>
              </div>

              <div className={styles.lorDownloadDetails}>
                <div>
                  <span>Intern name</span>
                  <strong>{internDetails.internName}</strong>
                </div>

                <div>
                  <span>Domain</span>
                  <strong>{internDetails.domain || "Internship"}</strong>
                </div>

                <div>
                  <span>Reference number</span>
                  <strong>{internDetails.referenceNumber}</strong>
                </div>
              </div>

              <button
                type="button"
                className={`${styles.lorDownloadPrimary} ${styles.lorDownloadGenerate}`}
                onClick={handleDownload}
                disabled={downloading}
              >
                {downloading ? (
                  <>
                    <LoaderCircle className={styles.lorSpin} size={19} />
                    Generating your document...
                  </>
                ) : (
                  <>
                    <Download size={18} />
                    Generate and download PDF
                  </>
                )}
              </button>

              {downloading && (
                <div className={styles.lorDownloadProgress}>
                  <div className={styles.lorDownloadProgressBar} />

                  <span>Preparing your personalized document securely...</span>
                </div>
              )}
            </section>
          )}

          <footer className={styles.lorDownloadFooter}>
            <ShieldCheck size={15} />
            Official VELoop Rewards document access
          </footer>
        </section>

        <p className={styles.lorDownloadCopyright}>
          © {new Date().getFullYear()} VELoop Rewards. All rights reserved.
        </p>
      </div>
    </main>
  );
}
