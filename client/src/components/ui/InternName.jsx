import React from "react";
import styles from "./InternName.module.css";

/**
 * Renders an intern's name with the Offer Letter group-reference badge.
 * Legacy records without a badge display the name exactly as before.
 */
export default function InternName({
  name,
  badge,
  fallback = "—",
  className = "",
}) {
  const displayName = String(name || fallback);
  const referenceBadge = String(badge || "").trim();

  return (
    <span className={`${styles.name} ${className}`.trim()}>
      {displayName}
      {referenceBadge ? (
        <sup
          className={styles.badge}
          aria-label={`Group reference ${referenceBadge}`}
          title={`Group reference: ${referenceBadge}`}
        >
          {referenceBadge}
        </sup>
      ) : null}
    </span>
  );
}
