import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LockKeyhole, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { useAdminAuth } from "./hooks/useAdminAuth.js";
import OverviewPage from "./pages/OverviewPage.jsx";
import GeneratorPage from "./pages/GeneratorPage.jsx";
import InternsPage from "./pages/InternsPage.jsx";
import EmailHistoryPage from "./pages/EmailHistoryPage.jsx";
import AnalyticsPage from "./pages/AnalyticsPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import styles from "./OfferLetterApp.module.css";

const ROUTES = [
  { suffix: "", label: "Overview", protected: true, Component: OverviewPage },
  {
    suffix: "/generator",
    label: "Offer Letter Generator",
    protected: false,
    Component: GeneratorPage,
  },
  {
    suffix: "/interns",
    label: "Interns",
    protected: true,
    Component: InternsPage,
  },
  {
    suffix: "/email-history",
    label: "Email History",
    protected: true,
    Component: EmailHistoryPage,
  },
  {
    suffix: "/analytics",
    label: "Analytics",
    protected: true,
    Component: AnalyticsPage,
  },
  {
    suffix: "/settings",
    label: "Email & Settings",
    protected: true,
    Component: SettingsPage,
  },
];

function OfferAdminLogin({ onLogin, error }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError("");
    try {
      await onLogin(password);
    } catch (cause) {
      setLocalError(
        cause?.message || "Unable to verify the Offer Letter admin password.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.gateWrap}>
      <form className={styles.gateCard} onSubmit={submit}>
        <div className={styles.gateIcon}>
          <LockKeyhole size={23} />
        </div>
        <span className={styles.eyebrow}>OFFER LETTER ADMIN ACCESS</span>
        <h1>Verify your access</h1>
        <p>
          This section uses the existing Offer Letter administrator password.
          Your Attendance admin session remains separate.
        </p>
        <label className={styles.passwordLabel} htmlFor="offer-admin-password">
          Administrator password
        </label>
        <div className={styles.passwordInput}>
          <input
            id="offer-admin-password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            autoFocus
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {(localError || error) && (
          <p className={styles.gateError} role="alert">
            {localError || error}
          </p>
        )}
        <button
          className={styles.gateSubmit}
          type="submit"
          disabled={submitting || !password.trim()}
        >
          {submitting ? "Verifying…" : "Continue to Offer Letter"}
        </button>
        <div className={styles.gateTrust}>
          <ShieldCheck size={15} /> Protected by the existing Offer Letter admin
          session
        </div>
      </form>
    </div>
  );
}

export default function OfferLetterApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useAdminAuth();
  const route = useMemo(
    () =>
      ROUTES.find(
        (item) =>
          item.suffix ===
          (location.pathname.replace(/^\/admin\/offer-letter/, "") || ""),
      ),
    [location.pathname],
  );

  const handleUnauthorized = useCallback(
    (event) => {
      auth.handleUnauthorized(event?.detail?.message);
    },
    [auth.handleUnauthorized],
  );

  useEffect(() => {
    window.addEventListener("veloop:admin-unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener(
        "veloop:admin-unauthorized",
        handleUnauthorized,
      );
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!route) navigate("/admin/offer-letter", { replace: true });
  }, [route, navigate]);

  if (!route) return null;
  const Page = route.Component;

  if (auth.isCheckingAuth && route.protected) {
    return (
      <div className={styles.routeLoading} role="status">
        Checking Offer Letter admin session…
      </div>
    );
  }

  if (route.protected && !auth.isAuthenticated) {
    return <OfferAdminLogin onLogin={auth.login} error={auth.authError} />;
  }

  return (
    <div className={styles.pageRoot}>
      <div className={styles.pageTopline}>
        <div>
          <span className={styles.eyebrow}>VELOOP REWARDS / OFFER LETTER</span>
          <span className={styles.pageContext}>{route.label}</span>
        </div>
        {route.protected && auth.isAuthenticated && (
          <button
            type="button"
            className={styles.lockStatus}
            onClick={auth.logout}
          >
            <ShieldCheck size={15} /> Offer admin session · Log out
          </button>
        )}
      </div>
      <Page />
    </div>
  );
}
