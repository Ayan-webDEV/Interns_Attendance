import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import styles from "./OfferConfirmationModal.module.css";

export default function OfferConfirmationModal({
  open,
  title = "Confirm action",
  description = "Please confirm this action.",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !loading) onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, loading, onCancel]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onCancel?.();
      }}
    >
      <section className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="offer-confirm-title" aria-describedby="offer-confirm-description">
        <button type="button" className={styles.close} onClick={onCancel} disabled={loading} aria-label="Close confirmation">
          <X size={18} />
        </button>
        <div className={`${styles.iconWrap} ${tone === "danger" ? styles.dangerIcon : styles.primaryIcon}`}>
          {tone === "danger" ? <AlertTriangle size={22} /> : <CheckCircle2 size={22} />}
        </div>
        <h2 id="offer-confirm-title">{title}</h2>
        <p id="offer-confirm-description">{description}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onCancel} disabled={loading}>{cancelLabel}</button>
          <button type="button" className={`${styles.confirm} ${tone === "danger" ? styles.dangerConfirm : ""}`} onClick={onConfirm} disabled={loading}>
            {loading ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
