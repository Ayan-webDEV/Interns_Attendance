import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";

/**
 * Renders a modal backdrop directly under document.body.
 *
 * This avoids clipping from the admin outlet, transformed ancestors
 * and local stacking contexts. It also locks page scrolling while open.
 */
export default function SessionMailPortal({
  children,
  className,
  onClose,
  closeDisabled = false,
}) {
  const closeRef = useRef(onClose);
  const disabledRef = useRef(closeDisabled);

  useEffect(() => {
    closeRef.current = onClose;
    disabledRef.current = closeDisabled;
  }, [onClose, closeDisabled]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !disabledRef.current) {
        closeRef.current?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleBackdropMouseDown = (event) => {
    if (event.target === event.currentTarget && !disabledRef.current) {
      closeRef.current?.();
    }
  };

  return createPortal(
    <div
      className={className}
      role="presentation"
      onMouseDown={handleBackdropMouseDown}
      style={{ zIndex: 100000 }}
    >
      {children}
    </div>,
    document.body,
  );
}
