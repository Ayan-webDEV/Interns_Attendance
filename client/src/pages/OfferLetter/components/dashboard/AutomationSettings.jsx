import React, { useEffect, useMemo, useState } from "react";
import { apiGet, apiPut } from "../../services/api.js";
import EmailUsagePanel from "./EmailUsagePanel.jsx";
import SettingsSkeleton from "../../skeletons/SettingsSkeleton.jsx";
import { Clock3, MailCheck, MessageCircle, ShieldCheck, Save } from "lucide-react";
import styles from "./AutomationSettings.module.css";

const field =
  "mt-1 w-full rounded-xl border border-line bg-white px-3.5 py-3 text-sm text-ink outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100";

function isValidInternId(value) {
  return /^VLRINT\d{9}$/.test(String(value || "").trim().toUpperCase());
}

export default function AutomationSettings() {
  const [nextInternId, setNextInternId] = useState("");
  const [nextIdReusable, setNextIdReusable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const sequence = await apiGet("/api/offer-letter/admin/offer-sequence");
        if (active) {
          setNextInternId(String(sequence.nextInternId || "").trim().toUpperCase());
          setNextIdReusable(Boolean(sequence.reusable));
        }
      } catch (err) {
        if (active) setError(err.message || "Could not load Offer Letter settings.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadSettings();
    return () => { active = false; };
  }, []);

  const updateInternId = (value) => {
    setNextInternId(String(value || "").toUpperCase().replace(/\s/g, ""));
    setNextIdReusable(false);
    setError("");
    setMessage("");
  };

  const internIdValid = isValidInternId(nextInternId);
  const sequencePreview = useMemo(
    () => internIdValid ? nextInternId : "Enter a valid 15-character Intern ID",
    [internIdValid, nextInternId],
  );

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (!internIdValid) {
        throw new Error("Enter a valid complete Intern ID, for example VLRINT202700001.");
      }
      const result = await apiPut("/api/offer-letter/admin/offer-sequence", {
        nextInternId: nextInternId.trim().toUpperCase(),
      });
      setNextIdReusable(Boolean(result?.reusable));
      setMessage(result?.message || "The next Intern ID sequence was saved successfully.");
    } catch (err) {
      setError(err.message || "Could not save the Intern ID sequence.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SettingsSkeleton />;

  return (
    <div className={styles.componentRoot}><div className="mx-auto w-full max-w-[1500px] space-y-6">
      <EmailUsagePanel />

      <section className="overflow-hidden rounded-3xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-amber-50/70 shadow-sm">
        <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-7">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-800">
              <ShieldCheck size={14} /> Automatic onboarding sequence
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Two thoughtful reminders, already connected
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-600">
              When the offer email is accepted by the provider, both follow-ups are scheduled in the existing Attendance Session Mail queue. No separate Offer Letter reminder worker is started.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:max-w-[300px] sm:justify-end">
            <span className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-800">
              <MessageCircle size={15} /> First reminder · 3 hours
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-amber-800">
              <Clock3 size={15} /> Last call · 7 hours
            </span>
          </div>
        </div>
        <div className="grid gap-0 border-t border-brand-200/80 sm:grid-cols-2">
          <div className="flex gap-3 p-5 sm:p-6">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-800"><MailCheck size={18} /></span>
            <div>
              <h3 className="text-sm font-bold text-ink">First email · Join your group</h3>
              <p className="mt-1 text-xs leading-5 text-ink-600">Scheduled for 3 hours after the offer email provider accepts the send request.</p>
            </div>
          </div>
          <div className="flex gap-3 border-t border-brand-200/80 p-5 sm:border-l sm:border-t-0 sm:p-6">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><Clock3 size={18} /></span>
            <div>
              <h3 className="text-sm font-bold text-ink">Second email · Last call</h3>
              <p className="mt-1 text-xs leading-5 text-ink-600">Scheduled for 7 hours after the original offer email was accepted. The worker sends it on its next queue poll after that time.</p>
            </div>
          </div>
        </div>
        <div className="border-t border-brand-200/80 bg-white/60 px-5 py-3 text-xs leading-5 text-ink-600 sm:px-7">
          The WhatsApp invitation link is tracked, but WhatsApp group membership is not currently verified by the integration. The last-call email therefore politely says no action is needed if the intern has already joined.
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-7">
        <div className="mb-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-700">Offer letter identity</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-ink">Intern ID sequence</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-600">
            Set the exact next Intern ID. The selected ID must be unassigned; after saving, new offers start from that ID and continue forward. Released draft IDs remain available after the configured sequence is exhausted.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold text-ink-600">
            Next Intern ID
            <input
              className={`${field} font-mono font-bold uppercase`}
              type="text"
              value={nextInternId}
              onChange={(event) => updateInternId(event.target.value)}
              placeholder="VLRINT202700001"
              maxLength={15}
              autoComplete="off"
              spellCheck={false}
            />
            <span className="mt-2 block text-[11px] font-medium text-ink-500">Format: VLRINT + 4-digit year + 5-digit sequence</span>
          </label>

          <div className="rounded-2xl border border-brand-100 bg-brand-50 p-4">
            <p className="text-xs font-bold text-brand-800">Next generated ID preview</p>
            <p className="mt-2 break-all font-mono text-lg font-bold text-ink">{sequencePreview}</p>
            <p className={`mt-2 text-[11px] font-semibold ${internIdValid ? "text-emerald-700" : "text-rose-600"}`}>
              {internIdValid ? "Valid Intern ID format" : "Invalid Intern ID format"}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
          Changing this value affects future ID allocation only. Existing sent offers and intern IDs are not changed. Ensure the selected sequence does not conflict with an existing record.
        </div>

        {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
        {message && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{message}</p>}

        <button
          type="button"
          disabled={saving || !internIdValid}
          onClick={save}
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-700 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-brand-700/20 transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Save size={16} /> {saving ? "Saving…" : "Save Intern ID sequence"}
        </button>
      </section>
    </div></div>
  );
}
