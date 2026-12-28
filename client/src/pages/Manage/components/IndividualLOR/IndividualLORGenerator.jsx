import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCircle2,
  FileText,
  LoaderCircle,
  Mail,
  RefreshCw,
  Search,
  Send,
  CheckCheck,
  XCircle,
  Users,
  X,
} from "lucide-react";

import { api } from "../../../../api/client";
import { useToast } from "../../../../components/Toast/Toast";
import styles from "./IndividualLORGenerator.module.css";
import InternName from "../../../../components/ui/InternName.jsx";

const TEMPLATE_LABELS = {
  "LOR_Template_1.pdf": "Template 1",
  "LOR_Template_2.pdf": "Template 2",
  "LOR_Template_3.pdf": "Template 3",
  "LOR_Template_4.pdf": "Template 4",
};

function getTemplateDisplayName(templateName) {
  const name = String(templateName || "").trim();

  if (!name) return "Template not recorded";

  const label = TEMPLATE_LABELS[name];

  return label ? `${label} · ${name}` : name;
}

function getInternKey(intern) {
  return String(intern?._id || intern?.id || intern?.internId || "");
}

function getErrorMessage(error, fallback) {
  return error?.message || fallback;
}

export default function IndividualLORGenerator({ group, onClose, onSuccess }) {
  const toast = useToast();
  const [interns, setInterns] = useState([]);
  const [totalGroupInterns, setTotalGroupInterns] = useState(0);
  const [selectedIds, setSelectedIds] = useState([]);
  // const [templateName, setTemplateName] = useState(TEMPLATE_OPTIONS[0].value);
  const [search, setSearch] = useState("");

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [sendingId, setSendingId] = useState("");
  const [emailConfirmationRecord, setEmailConfirmationRecord] = useState(null);

  // const [error, setError] = useState("");
  // const [success, setSuccess] = useState("");

  const groupId = group?._id || group?.id;

  // Lock background scrolling while the modal is open.
  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyPaddingRight = document.body.style.paddingRight;

    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = previousBodyOverflow;

      document.documentElement.style.overflow = previousHtmlOverflow;

      document.body.style.paddingRight = previousBodyPaddingRight;
    };
  }, []);

  // const loadEligibleInterns = useCallback(async () => {
  //   if (!groupId) {
  //     setError("The selected internship group could not be identified.");
  //     return;
  //   }

  //   setLoading(true);
  //   setError("");

  //   try {
  //     const response = await api(`/lor/groups/${groupId}/eligible-interns`);

  //     const list = Array.isArray(response) ? response : response?.interns || [];

  //     setInterns(list);
  //     setTotalGroupInterns(Number(response?.totalGroupInterns || 0));
  //     setSelectedIds([]);
  //   } catch (err) {
  //     setError(
  //       getErrorMessage(
  //         err,
  //         "Unable to load eligible interns. Please try again.",
  //       ),
  //     );
  //   } finally {
  //     setLoading(false);
  //   }
  // }, [groupId]);

  const loadEligibleInterns = useCallback(
    async (options = {}) => {
      if (!groupId) {
        toast(
          "The selected internship group could not be identified.",
          "error",
        );
        return;
      }

      setLoading(true);

      try {
        const response = await api(`/lor/groups/${groupId}/eligible-interns`);

        const list = Array.isArray(response)
          ? response
          : response?.interns || [];

        setInterns(list);
        setSelectedIds([]);

        if (options.showSuccess) {
          toast(
            `${list.length} eligible intern(s) loaded successfully.`,
            "success",
          );
        }
      } catch (err) {
        toast(
          getErrorMessage(
            err,
            "Unable to load eligible interns. Please try again.",
          ),
          "error",
        );
      } finally {
        setLoading(false);
      }
    },
    [groupId, toast],
  );

  useEffect(() => {
    loadEligibleInterns();
  }, [loadEligibleInterns]);

  const filteredInterns = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return interns;

    return interns.filter((intern) =>
      [intern.name, intern.email, intern.internId, intern.domain].some(
        (value) =>
          String(value || "")
            .toLowerCase()
            .includes(query),
      ),
    );
  }, [interns, search]);

  const toggleIntern = (intern) => {
    const id = getInternKey(intern);

    if (!id) return;

    // setError("");
    // setSuccess("");

    setSelectedIds((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );
  };

  const selectVisibleInterns = () => {
    const visibleIds = filteredInterns.map(getInternKey).filter(Boolean);

    setSelectedIds((previous) => [...new Set([...previous, ...visibleIds])]);
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };
  const prepareSelected = async () => {
    if (!groupId) {
      toast("The selected internship group could not be identified.", "error");
      return;
    }

    if (selectedIds.length === 0) {
      toast("Select at least one eligible intern.", "error");
      return;
    }

    setPreparing(true);
    // setError("");
    // setSuccess("");

    try {
      const response = await api("/lor/prepare", {
        method: "POST",
        body: {
          groupId,
          internIds: selectedIds,
        },
      });

      const preparedRecords = Array.isArray(response?.records)
        ? response.records
        : response?.record
          ? [response.record]
          : [];

      if (preparedRecords.length === 0) {
        throw new Error("The server did not return any prepared LOR records.");
      }

      setRecords((previous) => {
        const map = new Map(previous.map((record) => [record._id, record]));

        preparedRecords.forEach((record) => {
          map.set(record._id, record);
        });

        return Array.from(map.values());
      });

      const preparedCount = preparedRecords.length;

      toast(
        `${preparedCount} individual LOR ${
          preparedCount === 1 ? "record" : "records"
        } prepared successfully. Emails have not been sent yet.`,
        "success",
      );

      setSelectedIds([]);
      onSuccess?.(preparedRecords);
    } catch (err) {
      toast(
        getErrorMessage(err, "Unable to prepare the selected LOR records."),
        "error",
      );
    } finally {
      setPreparing(false);
    }
  };

  // const sendEmail = async (recordId) => {
  //   if (!recordId) return;

  //   setSendingId(recordId);
  //   setError("");
  //   setSuccess("");

  //   try {
  //     const response = await api(`/lor/records/${recordId}/send`, {
  //       method: "POST",
  //     });

  //     setRecords((previous) =>
  //       previous.map((record) =>
  //         record._id === recordId
  //           ? {
  //               ...record,
  //               emailStatus: response?.record?.emailStatus || "sent",
  //               emailSentAt:
  //                 response?.record?.emailSentAt || new Date().toISOString(),
  //             }
  //           : record,
  //       ),
  //     );

  //     setSuccess("The LOR email was sent successfully.");
  //   } catch (err) {
  //     setError(getErrorMessage(err, "Unable to send this LOR email."));
  //   } finally {
  //     setSendingId("");
  //   }
  // };

  // const sendEmail = async (record) => {
  //   const recordId = record?._id;

  //   if (!recordId) {
  //     setError("Invalid LOR record.");
  //     return;
  //   }

  //   if (record.status === "revoked") {
  //     setError("A revoked LOR cannot be emailed.");
  //     return;
  //   }

  //   const isResend = record.emailStatus === "sent";

  //   const recipient =
  //     record.internDetails?.email || record.emailRecipient || "the intern";

  //   // Ask for confirmation before sending another email.
  //   if (
  //     isResend &&
  //     !window.confirm(
  //       `Resend the LOR email to ${recipient}? A new secure download link will be generated.`,
  //     )
  //   ) {
  //     return;
  //   }

  //   setSendingId(recordId);
  //   setError("");
  //   setSuccess("");

  //   try {
  //     const endpoint = isResend
  //       ? `/lor/records/${recordId}/resend`
  //       : `/lor/records/${recordId}/send`;

  //     const response = await api(endpoint, {
  //       method: "POST",
  //     });

  //     const updatedRecord = response?.record;

  //     setRecords((previous) =>
  //       previous.map((item) =>
  //         item._id === recordId
  //           ? {
  //               ...item,
  //               emailStatus: updatedRecord?.emailStatus || "sent",
  //               emailSentAt:
  //                 updatedRecord?.emailSentAt || new Date().toISOString(),
  //               emailFailureReason: updatedRecord?.emailFailureReason || "",
  //               emailRecipient:
  //                 updatedRecord?.emailRecipient ||
  //                 item.emailRecipient ||
  //                 recipient,
  //             }
  //           : item,
  //       ),
  //     );

  //     // setSuccess(
  //     //   isResend
  //     //     ? `The LOR email was resent successfully to ${recipient}.`
  //     //     : `The LOR email was sent successfully to ${recipient}.`,
  //     // );
  //     toast("The LOR email was sent successfully.", "success");
  //   } catch (err) {
  //     toast(
  //       getErrorMessage(err, "Unable to send or resend this LOR email."),
  //       "error",
  //     );
  //   } finally {
  //     setSendingId("");
  //   }
  // };

  const openEmailConfirmation = (record) => {
    const recordId = record?._id || record?.id;

    if (!recordId) {
      toast("Invalid LOR record.", "error");
      return;
    }

    if (record.status === "revoked") {
      toast("A revoked LOR cannot be emailed.", "error");
      return;
    }

    setEmailConfirmationRecord(record);
  };

  const sendEmail = async () => {
    const record = emailConfirmationRecord;
    const recordId = record?._id || record?.id;

    if (!recordId) {
      toast("Invalid LOR record.", "error");
      setEmailConfirmationRecord(null);
      return;
    }

    if (record.status === "revoked") {
      toast("A revoked LOR cannot be emailed.", "error");
      setEmailConfirmationRecord(null);
      return;
    }

    const isResend = record.emailStatus === "sent";

    const recipient =
      record.internDetails?.email || record.emailRecipient || "the intern";

    setSendingId(recordId);

    try {
      const endpoint = isResend
        ? `/lor/records/${recordId}/resend`
        : `/lor/records/${recordId}/send`;

      const response = await api(endpoint, {
        method: "POST",
      });

      const updatedRecord = response?.record;
      const updatedEmailStatus = updatedRecord?.emailStatus || "sent";

      setRecords((previous) =>
        previous.map((item) =>
          item._id === recordId
            ? {
                ...item,
                emailStatus: updatedEmailStatus,
                emailSentAt:
                  updatedRecord?.emailSentAt ||
                  item.emailSentAt ||
                  new Date().toISOString(),
                emailFailureReason: updatedRecord?.emailFailureReason || "",
                emailRecipient:
                  updatedRecord?.emailRecipient ||
                  item.emailRecipient ||
                  recipient,
              }
            : item,
        ),
      );

      if (updatedEmailStatus === "sent") {
        toast(
          isResend
            ? `LOR email resent successfully to ${recipient}.`
            : `LOR email sent successfully to ${recipient}.`,
          "success",
        );
      } else {
        toast(
          updatedRecord?.emailFailureReason ||
            response?.message ||
            "Email delivery failed. Please retry.",
          "error",
        );
      }
    } catch (err) {
      toast(
        getErrorMessage(
          err,
          isResend
            ? "Unable to resend the LOR email."
            : "Unable to send the LOR email.",
        ),
        "error",
      );
    } finally {
      setSendingId("");
      setEmailConfirmationRecord(null);
    }
  };

  // const sendEmail = async (record) => {
  //   const recordId = record?._id || record?.id;

  //   if (!recordId) {
  //     toast("Invalid LOR record.", "error");
  //     return;
  //   }

  //   if (record.status === "revoked") {
  //     toast("A revoked LOR cannot be emailed.", "error");
  //     return;
  //   }

  //   const isResend = record.emailStatus === "sent";

  //   const recipient =
  //     record.internDetails?.email || record.emailRecipient || "the intern";

  //   if (
  //     isResend &&
  //     !window.confirm(
  //       `Resend the LOR email to ${recipient}? A new secure download link will be generated.`,
  //     )
  //   ) {
  //     return;
  //   }

  //   setSendingId(recordId);

  //   try {
  //     const endpoint = isResend
  //       ? `/lor/records/${recordId}/resend`
  //       : `/lor/records/${recordId}/send`;

  //     const response = await api(endpoint, {
  //       method: "POST",
  //     });

  //     const updatedRecord = response?.record;
  //     const updatedEmailStatus = updatedRecord?.emailStatus || "sent";

  //     setRecords((previous) =>
  //       previous.map((item) =>
  //         item._id === recordId
  //           ? {
  //               ...item,
  //               emailStatus: updatedEmailStatus,
  //               emailSentAt:
  //                 updatedRecord?.emailSentAt ||
  //                 item.emailSentAt ||
  //                 new Date().toISOString(),
  //               emailFailureReason: updatedRecord?.emailFailureReason || "",
  //               emailRecipient:
  //                 updatedRecord?.emailRecipient ||
  //                 item.emailRecipient ||
  //                 recipient,
  //             }
  //           : item,
  //       ),
  //     );

  //     if (updatedEmailStatus === "sent") {
  //       toast(
  //         isResend
  //           ? `LOR email resent successfully to ${recipient}.`
  //           : `LOR email sent successfully to ${recipient}.`,
  //         "success",
  //       );
  //     } else {
  //       toast(
  //         updatedRecord?.emailFailureReason ||
  //           response?.message ||
  //           "Email delivery failed. Please check your Brevo configuration and retry.",
  //         "error",
  //       );
  //     }
  //   } catch (err) {
  //     toast(
  //       getErrorMessage(
  //         err,
  //         isResend
  //           ? "Unable to resend the LOR email."
  //           : "Unable to send the LOR email.",
  //       ),
  //       "error",
  //     );
  //   } finally {
  //     setSendingId("");
  //   }
  // };

  const getEmailStatus = (record) => {
    if (record.emailStatus === "sent") return "Sent";
    if (record.emailStatus === "failed") return "Failed";
    return "Not sent";
  };

  return createPortal(
    <>
      <div
        className={styles.overlay}
        role="presentation"
        onMouseDown={(event) => {
          if (
            event.target === event.currentTarget &&
            !preparing &&
            !sendingId
          ) {
            onClose?.();
          }
        }}
      >
        <section
          className={styles.modal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="individual-lor-title"
        >
          <header className={styles.header}>
            <div className={styles.headerIcon}>
              <FileText size={22} />
            </div>

            <div className={styles.headerText}>
              <h2 id="individual-lor-title">Individual LOR Generator</h2>
              <p>
                Prepare separate recommendation letters for{" "}
                <strong>{group?.name || "this group"}</strong>
              </p>
            </div>

            <button
              type="button"
              className={styles.closeButton}
              onClick={onClose}
              disabled={preparing || Boolean(sendingId)}
              aria-label="Close individual LOR generator"
            >
              <X size={19} />
            </button>
          </header>

          <div className={styles.body}>
            {/* {error && (
            <div className={styles.errorMessage} role="alert">
              <X size={17} />
              <span>{error}</span>
            </div>
          )} */}

            {/* {success && (
            <div className={styles.successMessage} role="status">
              <CheckCircle2 size={17} />
              <span>{success}</span>
            </div>
          )} */}

            <section className={styles.section}>
              <div className={styles.sectionHeading}>
                <div>
                  <h3>Select eligible interns</h3>
                  <p>
                    Only registered interns selected in this group's LOR List
                    are displayed here.
                  </p>
                </div>

                <button
                  type="button"
                  className={styles.refreshButton}
                  // onClick={loadEligibleInterns}
                  onClick={() => loadEligibleInterns({ showSuccess: true })}
                  disabled={loading}
                  title="Refresh eligible interns"
                >
                  {loading ? (
                    <LoaderCircle className={styles.spin} size={17} />
                  ) : (
                    <RefreshCw size={17} />
                  )}
                </button>
              </div>

              <div className={styles.selectionSummary}>
                <span>
                  <Users size={16} />
                  {interns.length} eligible
                </span>

                <strong>{selectedIds.length} selected</strong>
              </div>

              <div className="flex mt-2 mb-4 w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-3">
                {/* Search bar */}
                <label
                  className={`${styles.searchBox} flex w-full min-w-0 flex-1 sm:basis-0`}
                >
                  <Search size={17} className="shrink-0" />

                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name, intern ID, email or domain"
                    className="min-w-0 flex-1"
                  />
                </label>

                {/* Selection shortcuts */}
                <div className="flex w-full min-w-0 flex-row items-center gap-2 sm:w-auto sm:flex-none">
                  <button
                    type="button"
                    className={`${styles.selectionShortcut} ${styles.selectVisibleShortcut} min-w-0 flex-1 whitespace-nowrap sm:flex-none`}
                    onClick={selectVisibleInterns}
                    disabled={loading || filteredInterns.length === 0}
                    title="Select all currently visible interns"
                  >
                    <CheckCheck size={15} />
                    <span>Select visible</span>
                    <kbd className="hidden sm:inline-flex">Ctrl A</kbd>
                  </button>

                  <button
                    type="button"
                    className={`${styles.selectionShortcut} ${styles.clearSelectionShortcut} min-w-0 flex-1 whitespace-nowrap sm:flex-none`}
                    onClick={clearSelection}
                    disabled={selectedIds.length === 0}
                    title="Clear the current selection"
                  >
                    <XCircle size={15} />
                    <span>Clear selection</span>
                    <kbd className="hidden sm:inline-flex">ESC</kbd>
                  </button>
                </div>
              </div>

              <div className={styles.internList}>
                {loading ? (
                  <div className={styles.emptyState}>
                    <LoaderCircle className={styles.spin} size={24} />
                    <p>Loading eligible interns...</p>
                  </div>
                ) : filteredInterns.length === 0 ? (
                  <div className={styles.emptyState}>
                    <Users size={25} />
                    <p>
                      {interns.length === 0
                        ? totalGroupInterns > 0
                          ? `The server found ${totalGroupInterns} registered intern(s) in this batch, but none are saved as selected for this batch's LOR List. Open LOR List, save the selection, then refresh here.`
                          : "The server found no registered intern accounts assigned to this exact batch. Verify the group roster and confirm the frontend and backend are using the same deployment/database."
                        : "No interns match your search."}
                    </p>
                  </div>
                ) : (
                  filteredInterns.map((intern) => {
                    const id = getInternKey(intern);
                    const selected = selectedIds.includes(id);

                    return (
                      <button
                        type="button"
                        key={id}
                        className={`${styles.internRow} ${
                          selected ? styles.internSelected : ""
                        }`}
                        onClick={() => toggleIntern(intern)}
                      >
                        <span className={styles.checkbox}>
                          {selected && <Check size={14} />}
                        </span>

                        <span className={styles.internDetails}>
                          <strong><InternName name={intern.name} badge={intern.badge} fallback="Unnamed intern" /></strong>
                          <small>
                            {intern.internId || "No intern ID"} ·{" "}
                            {intern.domain || "Domain not available"}
                          </small>
                          <small>{intern.email || "No email address"}</small>

                          {intern.existingRecord?.templateName && (
                            <small className={styles.templateAssignment}>
                              <FileText size={12} />
                              Existing LOR:{" "}
                              {getTemplateDisplayName(
                                intern.existingRecord.templateName,
                              )}
                            </small>
                          )}
                        </span>

                        {selected && (
                          <CheckCircle2
                            className={styles.selectedIcon}
                            size={19}
                          />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <div>
                <h3>Individual PDF template</h3>
                <p>
                  The selected template will be used for each prepared intern
                  record.
                </p>
              </div>
            </div>

            <div className={styles.templateGrid}>
              {TEMPLATE_OPTIONS.map((template) => (
                <button
                  type="button"
                  key={template.value}
                  className={`${styles.templateOption} ${
                    templateName === template.value
                      ? styles.templateSelected
                      : ""
                  }`}
                  onClick={() => setTemplateName(template.value)}
                >
                  <FileText size={19} />
                  <span>{template.label}</span>
                  {templateName === template.value && (
                    <CheckCircle2 size={17} />
                  )}
                </button>
              ))}
            </div>
          </section> */}
            <section className={styles.section}>
              {/* <div className={styles.sectionHeading}>
                <div>
                  <h3>Automatic PDF template selection</h3>
                  <p>
                    No manual selection is required. The server randomly assigns
                    one of the four approved templates to each new intern LOR
                    and permanently stores that choice.
                  </p>
                </div>
              </div> */}

              <div className={styles.autoTemplateNotice}>
                <FileText size={18} />
                <span>
                  Template assignment happens when you prepare the LOR. The
                  exact template name will appear on each prepared record.
                </span>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionHeading}>
                <div>
                  <h3>Prepared individual LORs</h3>
                  <p>
                    Each intern receives a separate email action. No PDF is
                    attached to the email.
                  </p>
                </div>
              </div>

              {records.length === 0 ? (
                <div className={styles.emptyHistory}>
                  Prepared records will appear here.
                </div>
              ) : (
                <div className={styles.recordList}>
                  {records.map((record) => (
                    <article className={styles.recordCard} key={record._id}>
                      <div className={styles.recordInfo}>
                        <strong>
                          <InternName
                            name={record.internDetails?.name || record.intern?.name || "Intern"}
                            badge={record.internDetails?.badge || record.intern?.badge}
                            fallback="Intern"
                          />
                        </strong>

                        <span>
                          {record.referenceNumber ||
                            record.reference ||
                            "Reference pending"}
                        </span>

                        <small>
                          {record.internDetails?.email ||
                            record.emailRecipient ||
                            ""}
                        </small>

                        <span className={styles.templateAssignment}>
                          <FileText size={13} />
                          Template:{" "}
                          {getTemplateDisplayName(record.templateName)}
                        </span>

                        <span
                          className={`${styles.emailStatus} ${
                            record.emailStatus === "sent"
                              ? styles.emailSent
                              : record.emailStatus === "failed"
                                ? styles.emailFailed
                                : ""
                          }`}
                        >
                          {getEmailStatus(record)}
                        </span>
                      </div>

                      <button
                        type="button"
                        className={styles.sendButton}
                        // onClick={() => sendEmail(record)}
                        onClick={() => openEmailConfirmation(record)}
                        disabled={
                          sendingId === record._id ||
                          record.status === "revoked"
                        }
                      >
                        {sendingId === record._id ? (
                          <LoaderCircle className={styles.spin} size={16} />
                        ) : record.emailStatus === "sent" ? (
                          <RefreshCw size={15} />
                        ) : (
                          <Send size={15} />
                        )}

                        {sendingId === record._id
                          ? "Sending..."
                          : record.emailStatus === "sent"
                            ? "Resend email"
                            : record.emailStatus === "failed"
                              ? "Retry email"
                              : "Send email"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <footer className={styles.footer}>
            <div>
              <strong>{selectedIds.length}</strong>
              <span>intern(s) selected</span>
            </div>

            <button
              type="button"
              className={styles.prepareButton}
              onClick={prepareSelected}
              disabled={preparing || loading || selectedIds.length === 0}
            >
              {preparing ? (
                <LoaderCircle className={styles.spin} size={17} />
              ) : (
                <FileText size={17} />
              )}

              {preparing ? "Preparing..." : "Prepare individual LORs"}
            </button>
          </footer>
        </section>
      </div>

      {emailConfirmationRecord &&
        createPortal(
          <div
            className={styles.confirmOverlay}
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !sendingId) {
                setEmailConfirmationRecord(null);
              }
            }}
          >
            {(() => {
              const isResend = emailConfirmationRecord.emailStatus === "sent";

              const recipient =
                emailConfirmationRecord.internDetails?.email ||
                emailConfirmationRecord.emailRecipient ||
                "Email address unavailable";

              const internName =
                emailConfirmationRecord.internDetails?.name || "the intern";

              return (
                <section
                  className={styles.confirmModal}
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="email-confirm-title"
                  aria-describedby="email-confirm-description"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <div className={styles.confirmHeader}>
                    <div className={styles.confirmIcon}>
                      {isResend ? <RefreshCw size={22} /> : <Mail size={22} />}
                    </div>

                    <button
                      type="button"
                      className={styles.confirmClose}
                      onClick={() => setEmailConfirmationRecord(null)}
                      disabled={Boolean(sendingId)}
                      aria-label="Close confirmation"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className={styles.confirmContent}>
                    <h3 id="email-confirm-title">
                      {isResend ? "Resend LOR email?" : "Send LOR email?"}
                    </h3>

                    <p id="email-confirm-description">
                      {isResend
                        ? "A new secure download link will be generated and sent to this intern. The previous email link will be replaced."
                        : "The intern will receive an email containing their secure LOR download link and reference number."}
                    </p>

                    <div className={styles.confirmRecipient}>
                      <span>Recipient</span>
                      <strong>{internName}</strong>
                      <small>{recipient}</small>
                    </div>

                    <div className={styles.confirmInfo}>
                      <FileText size={16} />
                      <span>
                        The recommendation letter PDF will be available through
                        the secure download page. It will not be attached to the
                        email.
                      </span>
                    </div>
                  </div>

                  <div className={styles.confirmActions}>
                    <button
                      type="button"
                      className={styles.confirmCancel}
                      onClick={() => setEmailConfirmationRecord(null)}
                      disabled={Boolean(sendingId)}
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      className={styles.confirmSend}
                      onClick={sendEmail}
                      disabled={Boolean(sendingId)}
                    >
                      {sendingId ? (
                        <LoaderCircle className={styles.spin} size={16} />
                      ) : isResend ? (
                        <RefreshCw size={16} />
                      ) : (
                        <Send size={16} />
                      )}

                      {sendingId
                        ? "Sending..."
                        : isResend
                          ? "Confirm Resend"
                          : "Confirm Send"}
                    </button>
                  </div>
                </section>
              );
            })()}
          </div>,
          document.body,
        )}
    </>,
    document.body,
  );
}
