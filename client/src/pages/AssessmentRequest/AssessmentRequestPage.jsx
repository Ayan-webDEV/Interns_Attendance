// import { useEffect, useMemo, useState } from "react";
// import { createPortal } from "react-dom";
// import { Link } from "react-router-dom";
// import {
//   ArrowRight,
//   ArrowUpRight,
//   BadgeCheck,
//   BookOpenCheck,
//   CheckCircle2,
//   ChevronDown,
//   Clock3,
//   FileText,
//   LoaderCircle,
//   Mail,
//   ShieldCheck,
//   X,
// } from "lucide-react";

// import { api, apiUrl } from "../../lib/api.js";
// import styles from "./AssessmentRequestPage.module.css";

// const isValidEmail = (value) =>
//   value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

// const formatRetryTime = (value) => {
//   if (!value) return "5:31 AM IST";

//   const date = new Date(value);
//   if (Number.isNaN(date.getTime())) return "5:31 AM IST";

//   return (
//     date.toLocaleString("en-IN", {
//       timeZone: "Asia/Kolkata",
//       day: "2-digit",
//       month: "short",
//       year: "numeric",
//       hour: "2-digit",
//       minute: "2-digit",
//       hour12: true,
//     }) + " IST"
//   );
// };

// function PortalModal({ children, onClose, labelledBy, variant = "default" }) {
//   useEffect(() => {
//     const previousOverflow = document.body.style.overflow;
//     document.body.style.overflow = "hidden";

//     const handleKeyDown = (event) => {
//       if (event.key === "Escape") onClose?.();
//     };

//     window.addEventListener("keydown", handleKeyDown);

//     return () => {
//       document.body.style.overflow = previousOverflow;
//       window.removeEventListener("keydown", handleKeyDown);
//     };
//   }, [onClose]);

//   return createPortal(
//     <div
//       className={styles.modalOverlay}
//       onMouseDown={(event) => {
//         if (event.target === event.currentTarget) onClose?.();
//       }}
//     >
//       <section
//         className={`${styles.modalCard} ${
//           variant === "success" ? styles.successModal : ""
//         }`}
//         role="dialog"
//         aria-modal="true"
//         aria-labelledby={labelledBy}
//       >
//         {children}
//       </section>
//     </div>,
//     document.body,
//   );
// }

// export default function AssessmentRequestPage() {
//   const [internId, setInternId] = useState("");
//   const [fullName, setFullName] = useState("");
//   const [recipientEmail, setRecipientEmail] = useState("");

//   const [domains, setDomains] = useState([]);
//   const [selectedDomain, setSelectedDomain] = useState("");

//   const [domainsLoading, setDomainsLoading] = useState(true);
//   const [domainsError, setDomainsError] = useState("");

//   const [showDomainModal, setShowDomainModal] = useState(false);
//   const [showSuccessModal, setShowSuccessModal] = useState(false);

//   const [requesting, setRequesting] = useState(false);
//   const [modalError, setModalError] = useState("");
//   const [cooldownTime, setCooldownTime] = useState("");
//   const [formError, setFormError] = useState("");

//   // Fetch available assessment domains.
//   useEffect(() => {
//     let mounted = true;

//     api("/assessment/domains")
//       .then((data) => {
//         if (mounted) {
//           setDomains(Array.isArray(data.domains) ? data.domains : []);
//         }
//       })
//       .catch((error) => {
//         if (mounted) {
//           setDomainsError(
//             error.message || "Assessment domains are unavailable.",
//           );
//         }
//       })
//       .finally(() => {
//         if (mounted) setDomainsLoading(false);
//       });

//     return () => {
//       mounted = false;
//     };
//   }, []);

//   const normalizedInternId = useMemo(
//     () => internId.trim().toUpperCase(),
//     [internId],
//   );

//   const normalizedEmail = useMemo(
//     () => recipientEmail.trim(),
//     [recipientEmail],
//   );

//   const canContinue =
//     /^[A-Z0-9_-]{3,30}$/.test(normalizedInternId) &&
//     fullName.trim().length >= 2 &&
//     isValidEmail(normalizedEmail);

//   // Validate all three details before opening the domain modal.
//   const openDomainModal = (event) => {
//     event.preventDefault();

//     setFormError("");
//     setModalError("");
//     setCooldownTime("");

//     if (!/^[A-Z0-9_-]{3,30}$/.test(normalizedInternId)) {
//       setFormError("Enter a valid Intern ID (3–30 letters or numbers).");
//       return;
//     }

//     if (fullName.trim().length < 2 || fullName.trim().length > 100) {
//       setFormError("Enter your full name (2–100 characters).");
//       return;
//     }

//     if (!isValidEmail(normalizedEmail)) {
//       setFormError(
//         "Enter a valid email address where we should send your assessment.",
//       );
//       return;
//     }

//     if (!domains.length) {
//       setFormError(
//         "Assessment domains are temporarily unavailable. Please try again later.",
//       );
//       return;
//     }

//     setShowDomainModal(true);
//   };

//   const closeDomainModal = () => {
//     if (requesting) return;

//     setShowDomainModal(false);
//     setModalError("");
//     setCooldownTime("");
//   };

//   // Submit the assessment request to the backend.
//   const requestAssessment = async (event) => {
//     event.preventDefault();

//     setModalError("");
//     setCooldownTime("");

//     if (!selectedDomain) {
//       setModalError("Please select your internship domain.");
//       return;
//     }

//     if (!isValidEmail(normalizedEmail)) {
//       setModalError("Please enter a valid recipient email address.");
//       return;
//     }

//     setRequesting(true);

//     try {
//       const response = await fetch(`${apiUrl}/assessment/request`, {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//         },
//         body: JSON.stringify({
//           internId: normalizedInternId,
//           fullName: fullName.trim(),
//           recipientEmail: normalizedEmail,
//           domainKey: selectedDomain,
//         }),
//       });

//       const data = await response.json().catch(() => ({}));

//       if (!response.ok) {
//         setModalError(
//           data.message || `Unable to send the assessment (${response.status}).`,
//         );

//         if (data.retryAt) {
//           setCooldownTime(formatRetryTime(data.retryAt));
//         }

//         return;
//       }

//       setShowDomainModal(false);
//       setShowSuccessModal(true);
//     } catch {
//       setModalError(
//         "We could not reach the server. Check your connection and try again.",
//       );
//     } finally {
//       setRequesting(false);
//     }
//   };

//   return (
//     <main className={styles.page}>
//       <div className={styles.ambientOne} aria-hidden="true" />
//       <div className={styles.ambientTwo} aria-hidden="true" />

//       <header className={styles.topbar}>
//         <Link to="/login" className={styles.brand}>
//           <img src="/LOGO.jpeg" alt="VELOOP" />

//           <span>
//             <strong>VELOOP</strong>
//             <small>REWARDS</small>
//           </span>
//         </Link>

//         <span className={styles.publicBadge}>
//           <ShieldCheck size={14} />
//           Public assessment portal
//         </span>
//       </header>

//       <section className={styles.content}>
//         <div className={styles.intro}>
//           <div className={styles.eyebrow}>
//             <span className={styles.eyebrowLine} />
//             INTERNSHIP ASSESSMENT
//           </div>

//           <h1>
//             Take the next step in your <span>VELOOP journey.</span>
//           </h1>

//           <p>
//             Enter your Intern ID, full name, and the email address where you
//             want to receive your domain-specific assessment. No account login or
//             intern-profile verification is required.
//           </p>

//           <div className={styles.featureLine}>
//             <span>
//               <Mail size={15} />
//               Sent to the email you provide
//             </span>

//             <span>
//               <FileText size={15} />
//               Domain-specific assessment
//             </span>
//           </div>
//         </div>

//         <section
//           className={styles.formCard}
//           aria-labelledby="assessment-form-title"
//         >
//           <div className={styles.cardTopline}>
//             <div className={styles.cardIcon}>
//               <BookOpenCheck size={21} />
//             </div>

//             <span className={styles.secureLabel}>
//               <ShieldCheck size={13} />
//               Public request
//             </span>
//           </div>

//           <h2 id="assessment-form-title">Get your assessment</h2>

//           <p className={styles.cardDescription}>
//             Provide your details and choose your internship domain in the next
//             step.
//           </p>

//           <form onSubmit={openDomainModal} className={styles.form}>
//             <label htmlFor="assessment-intern-id">Intern ID</label>

//             <input
//               id="assessment-intern-id"
//               type="text"
//               autoComplete="off"
//               placeholder="e.g. VLRINT2026XXXXX"
//               value={internId}
//               onChange={(event) =>
//                 setInternId(event.target.value.toUpperCase())
//               }
//               maxLength={30}
//               required
//             />

//             <label htmlFor="assessment-full-name">Full name</label>

//             <input
//               id="assessment-full-name"
//               type="text"
//               autoComplete="name"
//               placeholder="Enter your full name"
//               value={fullName}
//               onChange={(event) => setFullName(event.target.value)}
//               maxLength={100}
//               required
//             />

//             <label htmlFor="assessment-recipient-email">Email address</label>

//             <input
//               id="assessment-recipient-email"
//               type="email"
//               autoComplete="email"
//               inputMode="email"
//               placeholder="Enter the email which you have used for applying"
//               value={recipientEmail}
//               onChange={(event) => setRecipientEmail(event.target.value)}
//               maxLength={254}
//               required
//             />

//             {formError && (
//               <p className={styles.inlineError} role="alert">
//                 {formError}
//               </p>
//             )}

//             {domainsError && (
//               <p className={styles.inlineError} role="alert">
//                 {domainsError}
//               </p>
//             )}

//             <button
//               className={styles.primaryButton}
//               type="submit"
//               disabled={!canContinue || domainsLoading || !domains.length}
//             >
//               {domainsLoading ? "Loading domains" : "Next"}

//               {domainsLoading ? (
//                 <LoaderCircle size={17} className={styles.spin} />
//               ) : (
//                 <ArrowRight size={17} />
//               )}
//             </button>
//           </form>

//           <div className={styles.privacyNote}>
//             <ShieldCheck size={15} />

//             <span>
//               No registration or profile lookup is performed. The assessment
//               email is sent to the address entered above.
//             </span>
//           </div>
//         </section>

//         <div className={styles.footerNote}>
//           <Clock3 size={14} />
//           Assessment submission deadline is 5:00 PM. Confirm the applicable date
//           with your admin on the official WhatsApp communication channel.
//         </div>
//       </section>

//       <footer className={styles.footer}>
//         <span>© {new Date().getFullYear()} VELOOP Rewards</span>

//         <span>Internship Assessment Portal</span>
//       </footer>

//       {/* STEP 2: DOMAIN SELECTION MODAL */}
//       {showDomainModal && (
//         <PortalModal
//           onClose={closeDomainModal}
//           labelledBy="assessment-domain-title"
//         >
//           <div className={styles.modalHeader}>
//             <div className={styles.modalIcon}>
//               <FileText size={20} />
//             </div>

//             <button
//               type="button"
//               className={styles.closeButton}
//               onClick={closeDomainModal}
//               aria-label="Close"
//               disabled={requesting}
//             >
//               <X size={19} />
//             </button>
//           </div>

//           <span className={styles.modalStep}>STEP 2 OF 2</span>

//           <h2 id="assessment-domain-title">Choose your domain</h2>

//           <p className={styles.modalDescription}>
//             Select the domain for which you are completing the internship
//             assessment.
//           </p>

//           <form onSubmit={requestAssessment}>
//             <label className={styles.selectLabel} htmlFor="assessment-domain">
//               Internship domain
//             </label>

//             <div className={styles.selectWrap}>
//               <select
//                 id="assessment-domain"
//                 value={selectedDomain}
//                 onChange={(event) => {
//                   setSelectedDomain(event.target.value);
//                   setModalError("");
//                   setCooldownTime("");
//                 }}
//                 required
//               >
//                 <option value="">Select your domain</option>

//                 {domains.map((domain) => (
//                   <option key={domain.key} value={domain.key}>
//                     {domain.label}
//                   </option>
//                 ))}
//               </select>

//               <ChevronDown size={17} />
//             </div>

//             {modalError && (
//               <div className={styles.modalError} role="alert">
//                 <span>{modalError}</span>

//                 {cooldownTime && (
//                   <strong>Next available: {cooldownTime}</strong>
//                 )}
//               </div>
//             )}

//             <div className={styles.modalIdentity}>
//               <span>Assessment recipient</span>

//               <strong>{fullName.trim()}</strong>

//               <small>{normalizedInternId}</small>

//               <small>{normalizedEmail}</small>
//             </div>

//             <button
//               type="submit"
//               className={styles.primaryButton}
//               disabled={requesting || !selectedDomain}
//             >
//               {requesting ? "Sending assessment" : "Get Assessment"}

//               {requesting ? (
//                 <LoaderCircle size={17} className={styles.spin} />
//               ) : (
//                 <ArrowUpRight size={17} />
//               )}
//             </button>
//           </form>

//           <button
//             type="button"
//             className={styles.backButton}
//             onClick={closeDomainModal}
//             disabled={requesting}
//           >
//             Back to details
//           </button>
//         </PortalModal>
//       )}

//       {/* STEP 3: SUCCESS MODAL */}
//       {showSuccessModal && (
//         <PortalModal
//           onClose={() => setShowSuccessModal(false)}
//           labelledBy="assessment-success-title"
//           variant="success"
//         >
//           <div className={styles.successIcon}>
//             <CheckCircle2 size={31} />
//           </div>

//           <span className={styles.successEyebrow}>
//             <BadgeCheck size={14} />
//             REQUEST COMPLETED
//           </span>

//           <h2 id="assessment-success-title">Assessment email accepted!</h2>

//           <p className={styles.successText}>
//             The email provider accepted your assessment email for delivery to{" "}
//             <strong>{normalizedEmail}</strong>. Check that inbox and its spam
//             folder for the message from VELOOP.
//           </p>

//           <div className={styles.successReminder}>
//             <Mail size={17} />

//             <span>
//               Use the <strong>Download Your Assessment</strong> button inside
//               the email to open your domain assessment.
//             </span>
//           </div>

//           <button
//             type="button"
//             className={styles.primaryButton}
//             onClick={() => setShowSuccessModal(false)}
//           >
//             Done <CheckCircle2 size={17} />
//           </button>
//         </PortalModal>
//       )}
//     </main>
//   );
// }

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Fingerprint,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MailCheck,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";

import { api, apiUrl } from "../../lib/api.js";
import styles from "./AssessmentRequestPage.module.css";

const isValidEmail = (value) =>
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

const formatRetryTime = (value) => {
  if (!value) return "5:31 AM IST";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "5:31 AM IST";
  }

  return (
    date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  );
};

function PortalModal({ children, onClose, labelledBy, variant = "default" }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      className={styles.modalOverlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <section
        className={`${styles.modalCard} ${
          variant === "success" ? styles.successModal : ""
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
      >
        {children}
      </section>
    </div>,
    document.body,
  );
}

export default function AssessmentRequestPage() {
  const [internId, setInternId] = useState("");
  const [fullName, setFullName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");

  const [domains, setDomains] = useState([]);
  const [selectedDomain, setSelectedDomain] = useState("");

  const [domainsLoading, setDomainsLoading] = useState(true);
  const [domainsError, setDomainsError] = useState("");

  const [showDomainModal, setShowDomainModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const [requesting, setRequesting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [cooldownTime, setCooldownTime] = useState("");
  const [formError, setFormError] = useState("");

  // Fetch assessment domains from the backend.
  useEffect(() => {
    let mounted = true;

    api("/assessment/domains")
      .then((data) => {
        if (mounted) {
          setDomains(Array.isArray(data.domains) ? data.domains : []);
        }
      })
      .catch((error) => {
        if (mounted) {
          setDomainsError(
            error.message || "Assessment domains are unavailable.",
          );
        }
      })
      .finally(() => {
        if (mounted) {
          setDomainsLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const normalizedInternId = useMemo(
    () => internId.trim().toUpperCase(),
    [internId],
  );

  const normalizedEmail = useMemo(
    () => recipientEmail.trim(),
    [recipientEmail],
  );

  const canContinue =
    /^[A-Z0-9_-]{3,30}$/.test(normalizedInternId) &&
    fullName.trim().length >= 2 &&
    fullName.trim().length <= 100 &&
    isValidEmail(normalizedEmail);

  const selectedDomainLabel = useMemo(
    () => domains.find((domain) => domain.key === selectedDomain)?.label || "",
    [domains, selectedDomain],
  );

  // Validate details before opening the domain-selection modal.
  const openDomainModal = (event) => {
    event.preventDefault();

    setFormError("");
    setModalError("");
    setCooldownTime("");

    if (!/^[A-Z0-9_-]{3,30}$/.test(normalizedInternId)) {
      setFormError("Enter a valid Intern ID (3–30 letters or numbers).");
      return;
    }

    if (fullName.trim().length < 2 || fullName.trim().length > 100) {
      setFormError("Enter your full name (2–100 characters).");
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setFormError("Enter a valid email address.");
      return;
    }

    if (!domains.length) {
      setFormError(
        "Assessment domains are temporarily unavailable. Please try again later.",
      );
      return;
    }

    setShowDomainModal(true);
  };

  const closeDomainModal = () => {
    if (requesting) return;

    setShowDomainModal(false);
    setModalError("");
    setCooldownTime("");
  };

  // Send the public assessment request.
  const requestAssessment = async (event) => {
    event.preventDefault();

    setModalError("");
    setCooldownTime("");

    if (!selectedDomain) {
      setModalError("Please select your internship domain.");
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setModalError("Please enter a valid recipient email address.");
      return;
    }

    setRequesting(true);

    try {
      const response = await fetch(`${apiUrl}/assessment/request`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          internId: normalizedInternId,
          fullName: fullName.trim(),
          recipientEmail: normalizedEmail,
          domainKey: selectedDomain,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setModalError(
          data.message || `Unable to send the assessment (${response.status}).`,
        );

        if (data.retryAt) {
          setCooldownTime(formatRetryTime(data.retryAt));
        }

        return;
      }

      setShowDomainModal(false);
      setShowSuccessModal(true);
    } catch {
      setModalError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setRequesting(false);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.backgroundGlow} aria-hidden="true" />
      <div className={styles.backgroundGrid} aria-hidden="true" />

      {/* HEADER */}
      <header className={styles.topbar}>
        <Link to="/login" className={styles.brand}>
          <span className={styles.brandLogo}>
            <img src="/LOGO.jpeg" alt="VELOOP" />
          </span>

          <span className={styles.brandText}>
            <strong>VELOOP</strong>
            <small>REWARDS</small>
          </span>
        </Link>

        <div className={styles.headerRight}>
          <span className={styles.headerStatus}>
            <span className={styles.statusDot} />
            Assessment portal
          </span>

          <span className={styles.headerDivider} />

          <span className={styles.headerSecurity}>
            <LockKeyhole size={13} />
            Public access
          </span>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <section className={styles.content}>
        <div className={styles.heroGrid}>
          {/* LEFT: INTRODUCTION */}
          <div className={styles.intro}>
            <div className={styles.eyebrow}>
              <span className={styles.eyebrowIcon}>
                <Sparkles size={13} />
              </span>
              INTERNSHIP ASSESSMENT
              <span className={styles.eyebrowLine} />
            </div>

            <h1>
              Your next opportunity
              <br />
              starts with <span>one step.</span>
            </h1>

            <p className={styles.introDescription}>
              Get your domain-specific internship assessment delivered directly
              to your inbox. Enter your details, choose your domain, and you're
              ready to begin.
            </p>

            <div className={styles.trustGrid}>
              <div className={styles.trustItem}>
                <div className={styles.trustIcon}>
                  <Fingerprint size={18} />
                </div>

                <div>
                  <strong>No login needed</strong>
                  <span>Open public access</span>
                </div>
              </div>

              <div className={styles.trustItem}>
                <div className={styles.trustIcon}>
                  <MailCheck size={18} />
                </div>

                <div>
                  <strong>Direct email delivery</strong>
                  <span>Sent to your chosen email</span>
                </div>
              </div>

              <div className={styles.trustItem}>
                <div className={styles.trustIcon}>
                  <FileText size={18} />
                </div>

                <div>
                  <strong>Domain-specific task</strong>
                  <span>Choose your internship field</span>
                </div>
              </div>
            </div>

            {/* HOW IT WORKS */}
            <div className={styles.processCard}>
              <div className={styles.processHeading}>
                <span>HOW IT WORKS</span>
                <span className={styles.processTime}>
                  <Clock3 size={12} />
                  Just 3 steps
                </span>
              </div>

              <div className={styles.processSteps}>
                <div className={styles.processStep}>
                  <span className={styles.processNumber}>01</span>
                  <div>
                    <strong>Your details</strong>
                    <small>Enter your information</small>
                  </div>
                </div>

                <span className={styles.processConnector} />

                <div className={styles.processStep}>
                  <span className={styles.processNumber}>02</span>
                  <div>
                    <strong>Select domain</strong>
                    <small>Choose your assessment</small>
                  </div>
                </div>

                <span className={styles.processConnector} />

                <div className={styles.processStep}>
                  <span className={styles.processNumber}>03</span>
                  <div>
                    <strong>Check your inbox</strong>
                    <small>Receive your assessment</small>
                  </div>
                </div>
              </div>
            </div>

            <div className={styles.deadlineNotice}>
              <span className={styles.deadlineIcon}>
                <Clock3 size={15} />
              </span>

              <span>
                <strong>Submission deadline: 5:00 PM</strong>
                <small>
                  Confirm the applicable date with your admin on the official
                  WhatsApp communication channel.
                </small>
              </span>
            </div>
          </div>

          {/* RIGHT: FORM */}
          <section
            className={styles.formCard}
            aria-labelledby="assessment-form-title"
          >
            <div className={styles.formCardGlow} aria-hidden="true" />

            <div className={styles.formCardContent}>
              <div className={styles.formTopline}>
                <div className={styles.formBadge}>
                  <BookOpenCheck size={16} />
                  <span>ASSESSMENT REQUEST</span>
                </div>

                <span className={styles.stepCount}>01 / 02</span>
              </div>

              {/* PROGRESS */}
              <div
                className={styles.progressTrack}
                aria-label="Step one of two"
              >
                <span className={styles.progressActive} />
                <span />
              </div>

              <h2 id="assessment-form-title">Let's get you started.</h2>

              <p className={styles.cardDescription}>
                Enter your information below to continue to domain selection.
              </p>

              <form onSubmit={openDomainModal} className={styles.form}>
                {/* INTERN ID */}
                <div className={styles.fieldGroup}>
                  <label htmlFor="assessment-intern-id">
                    Intern ID
                    <span className={styles.requiredMark}>*</span>
                  </label>

                  <div className={styles.inputWrap}>
                    <Fingerprint className={styles.inputIcon} size={17} />

                    <input
                      id="assessment-intern-id"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. VLRINT2026XXXXX"
                      value={internId}
                      onChange={(event) =>
                        setInternId(event.target.value.toUpperCase())
                      }
                      maxLength={30}
                      required
                    />

                    {normalizedInternId.length >= 3 && (
                      <span className={styles.inputValid}>
                        <Check size={15} />
                      </span>
                    )}
                  </div>

                  <small className={styles.fieldHint}>
                    Enter the Intern ID Mentioned In your Offer Letter.
                  </small>
                </div>

                {/* FULL NAME */}
                <div className={styles.fieldGroup}>
                  <label htmlFor="assessment-full-name">
                    Full name
                    <span className={styles.requiredMark}>*</span>
                  </label>

                  <div className={styles.inputWrap}>
                    <UserRound className={styles.inputIcon} size={17} />

                    <input
                      id="assessment-full-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Enter your full name"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      maxLength={100}
                      required
                    />

                    {fullName.trim().length >= 2 && (
                      <span className={styles.inputValid}>
                        <Check size={15} />
                      </span>
                    )}
                  </div>
                </div>

                {/* EMAIL */}
                <div className={styles.fieldGroup}>
                  <label htmlFor="assessment-recipient-email">
                    Email address
                    <span className={styles.requiredMark}>*</span>
                  </label>

                  <div className={styles.inputWrap}>
                    <Mail className={styles.inputIcon} size={17} />

                    <input
                      id="assessment-recipient-email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      placeholder="you@example.com"
                      value={recipientEmail}
                      onChange={(event) =>
                        setRecipientEmail(event.target.value)
                      }
                      maxLength={254}
                      required
                    />

                    {isValidEmail(normalizedEmail) && (
                      <span className={styles.inputValid}>
                        <Check size={15} />
                      </span>
                    )}
                  </div>

                  <small className={styles.fieldHint}>
                    Your assessment will be sent to this email address.
                  </small>
                </div>

                {formError && (
                  <div className={styles.inlineError} role="alert">
                    <span>{formError}</span>
                  </div>
                )}

                {domainsError && (
                  <div className={styles.inlineError} role="alert">
                    <span>{domainsError}</span>
                  </div>
                )}

                <button
                  className={styles.primaryButton}
                  type="submit"
                  disabled={!canContinue || domainsLoading || !domains.length}
                >
                  <span>
                    {domainsLoading
                      ? "Loading assessment domains"
                      : "Continue to domain selection"}
                  </span>

                  {domainsLoading ? (
                    <LoaderCircle size={17} className={styles.spin} />
                  ) : (
                    <span className={styles.buttonArrow}>
                      <ArrowRight size={17} />
                    </span>
                  )}
                </button>
              </form>

              <div className={styles.formTrust}>
                <div className={styles.formTrustIcon}>
                  <ShieldCheck size={17} />
                </div>

                <div>
                  <strong>Simple public access</strong>
                  <span>
                    No account login, registration, or intern-profile to request
                    an assessment.
                  </span>
                </div>
              </div>

              <div className={styles.cardFooter}>
                <span>
                  <LockKeyhole size={12} />
                  Assessment request portal
                </span>

                <span>VELoop Consultancy Services (VLCS)</span>
              </div>
            </div>
          </section>
        </div>
      </section>

      {/* FOOTER */}
      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} VELOOP Rewards</span>

        <span className={styles.footerDivider} />

        <span>Internship Assessment Portal</span>

        <span className={styles.footerRight}>
          <span className={styles.footerStatusDot} />
          Service portal
        </span>
      </footer>

      {/* STEP 2: DOMAIN SELECTION MODAL */}
      {showDomainModal && (
        <PortalModal
          onClose={closeDomainModal}
          labelledBy="assessment-domain-title"
        >
          <div className={styles.modalTopline}>
            <div className={styles.modalIcon}>
              <FileText size={20} />
            </div>

            <div className={styles.modalStepLabel}>
              <span>STEP 02</span>
              <span className={styles.modalStepLine} />
              <span>FINAL STEP</span>
            </div>

            <button
              type="button"
              className={styles.closeButton}
              onClick={closeDomainModal}
              aria-label="Close"
              disabled={requesting}
            >
              <X size={18} />
            </button>
          </div>

          <h2 id="assessment-domain-title">Choose your domain.</h2>

          <p className={styles.modalDescription}>
            Select the internship domain you applied for. We'll prepare the
            corresponding assessment email.
          </p>

          <form onSubmit={requestAssessment}>
            <label className={styles.selectLabel} htmlFor="assessment-domain">
              Internship domain
              <span className={styles.requiredMark}>*</span>
            </label>

            <div className={styles.selectWrap}>
              <BookOpenCheck size={17} className={styles.selectIcon} />

              <select
                id="assessment-domain"
                value={selectedDomain}
                onChange={(event) => {
                  setSelectedDomain(event.target.value);
                  setModalError("");
                  setCooldownTime("");
                }}
                required
              >
                <option value="">Select your domain</option>

                {domains.map((domain) => (
                  <option key={domain.key} value={domain.key}>
                    {domain.label}
                  </option>
                ))}
              </select>

              <ChevronDown size={17} className={styles.selectChevron} />
            </div>

            {selectedDomainLabel && (
              <div className={styles.selectedDomain}>
                <span className={styles.selectedDomainIcon}>
                  <CheckCircle2 size={16} />
                </span>

                <span>
                  <small>Selected assessment</small>
                  <strong>{selectedDomainLabel}</strong>
                </span>

                <BadgeCheck size={17} className={styles.selectedDomainBadge} />
              </div>
            )}

            {modalError && (
              <div className={styles.modalError} role="alert">
                <span>{modalError}</span>

                {cooldownTime && (
                  <strong>Next available: {cooldownTime}</strong>
                )}
              </div>
            )}

            {/* RECIPIENT SUMMARY */}
            <div className={styles.recipientCard}>
              <div className={styles.recipientHeader}>
                <span className={styles.recipientIcon}>
                  <Mail size={15} />
                </span>

                <span>ASSESSMENT WILL BE SENT TO</span>
              </div>

              <strong>{fullName.trim()}</strong>
              <span className={styles.recipientId}>{normalizedInternId}</span>
              <span className={styles.recipientEmail}>{normalizedEmail}</span>
            </div>

            <button
              type="submit"
              className={styles.primaryButton}
              disabled={requesting || !selectedDomain}
            >
              <span>
                {requesting ? "Sending assessment email" : "Get my assessment"}
              </span>

              {requesting ? (
                <LoaderCircle size={17} className={styles.spin} />
              ) : (
                <span className={styles.buttonArrow}>
                  <ArrowUpRight size={17} />
                </span>
              )}
            </button>
          </form>

          <button
            type="button"
            className={styles.backButton}
            onClick={closeDomainModal}
            disabled={requesting}
          >
            Go back and edit details
          </button>

          <div className={styles.modalFootnote}>
            <ShieldCheck size={14} />
            Your selected domain determines the assessment link.
          </div>
        </PortalModal>
      )}

      {/* STEP 3: SUCCESS MODAL */}
      {showSuccessModal && (
        <PortalModal
          onClose={() => setShowSuccessModal(false)}
          labelledBy="assessment-success-title"
          variant="success"
        >
          <div className={styles.successGlow} aria-hidden="true" />

          {/* Scrollable content */}
          <div className={styles.successModalBody}>
            <div className={styles.successIcon}>
              <CheckCircle2 size={31} />
            </div>

            <span className={styles.successEyebrow}>
              <BadgeCheck size={14} />
              REQUEST ACCEPTED
            </span>

            <h2 id="assessment-success-title">You're one step closer.</h2>

            <p className={styles.successText}>
              Your {selectedDomainLabel} assessment has been sent to your email!
              Check your inbox for the VELOOP Rewards email and click Download
              Your Assessment to access your task. Check your Spam or Promotions
              folder if you cannot find it.
            </p>

            <div className={styles.successEmailCard}>
              <span>
                <Mail size={15} />
                SENT TO
              </span>

              <strong>{normalizedEmail}</strong>

              <small>Also check your spam or promotions folder.</small>
            </div>

            {/* <div className={styles.successDomainCard}>
              <span className={styles.successDomainIcon}>
                <FileText size={17} />
              </span>

              <span>
                <small>YOUR SELECTED DOMAIN</small>
                <strong>{selectedDomainLabel}</strong>
              </span>

              <CheckCircle2 size={17} className={styles.successCheck} />
            </div> */}

            <div className={styles.successReminder}>
              <Clock3 size={17} />

              <span>
                Remember: your assessment submission deadline is
                <strong> 5:00 PM</strong>. Ask your admin for the applicable
                date on the official WhatsApp channel.
              </span>
            </div>

            <p className={styles.successFooter}>
              Thank you for choosing VELOOP Rewards.
            </p>
          </div>

          {/* Permanently positioned bottom button */}
          <div className={styles.finalDoneBtn}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setInternId("");
                setFullName("");
                setRecipientEmail("");
                setShowSuccessModal(false);
              }}
            >
              <span>Done</span>

              <span className={styles.buttonArrow}>
                <Check size={17} />
              </span>
            </button>
          </div>
        </PortalModal>
      )}
    </main>
  );
}
