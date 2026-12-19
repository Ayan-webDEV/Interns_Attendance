import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Activity,
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

import { Link } from "react-router-dom";

import { useToast } from "../../../../components/Toast/Toast";

import {
  deleteSessionMailApi,
  describeSessionMailError,
  fetchSessionMailApisPage,
  updateSessionMailApi,
} from "../../services/sessionMailApi";

import styles from "./SessionMailEditApis.module.css";

const DAILY_API_THRESHOLD = 280;

const FIELD_LABELS = {
  displayName: "Display name",
  senderEmail: "Sender email",
  replyTo: "Reply-to email",
  apiKey: "Replace API key",
  isActive: "API status",
};

function formatDate(value) {
  if (!value) return "Never used";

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

function usageCount(item) {
  return Math.max(0, Number(item.dailyUsage?.count || 0));
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function hasEditPermission(overview, apiNumber) {
  if (overview?.isCEO) return true;

  const permissions = overview?.permissions || [];

  return permissions.some((grant) => {
    if (grant.permissionType !== "edit_api") return false;

    const expiresAt = new Date(grant.expiresAt).getTime();

    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      return false;
    }

    const numbers = Array.isArray(grant.apiNumbers)
      ? grant.apiNumbers.map(Number)
      : [];

    return (
      grant.allApis === true ||
      numbers.length === 0 ||
      numbers.includes(Number(apiNumber))
    );
  });
}

function FieldValue({ value, field }) {
  if (field === "isActive") {
    return (
      <span className={value ? styles.activeValue : styles.inactiveValue}>
        {value ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
        {value ? "Active" : "Inactive"}
      </span>
    );
  }

  return (
    <span className={styles.fieldValue}>
      {value ||
        (field === "displayName" ? "No display name" : "Not configured")}
    </span>
  );
}

function EditField({
  item,
  field,
  editing,
  value,
  setValue,
  canEdit,
  saving,
  startEditing,
  cancelEditing,
  saveField,
}) {
  const [showSecret, setShowSecret] = useState(false);

  const currentValue = item[field];

  return (
    <div className={styles.fieldRow}>
      <div className={styles.fieldInformation}>
        <span className={styles.fieldLabel}>{FIELD_LABELS[field]}</span>

        {editing ? (
          <div className={styles.editorArea}>
            {field === "isActive" ? (
              <select
                className={styles.fieldInput}
                value={String(value)}
                onChange={(event) => setValue(event.target.value === "true")}
                disabled={saving}
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            ) : (
              <div className={styles.inputWithAction}>
                <input
                  className={styles.fieldInput}
                  type={
                    field === "apiKey" && !showSecret
                      ? "password"
                      : field === "senderEmail" || field === "replyTo"
                        ? "email"
                        : "text"
                  }
                  value={value}
                  placeholder={
                    field === "apiKey"
                      ? "Enter replacement Brevo API key"
                      : `Enter ${FIELD_LABELS[field].toLowerCase()}`
                  }
                  onChange={(event) => setValue(event.target.value)}
                  disabled={saving}
                  autoComplete="off"
                  spellCheck={field !== "apiKey"}
                  maxLength={field === "apiKey" ? 512 : 254}
                />

                {field === "apiKey" && (
                  <button
                    type="button"
                    className={styles.inputAction}
                    onClick={() => setShowSecret((previous) => !previous)}
                    aria-label={showSecret ? "Hide new key" : "Show new key"}
                  >
                    {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                )}
              </div>
            )}

            <div className={styles.editorActions}>
              <button
                type="button"
                className={styles.saveFieldButton}
                onClick={() => saveField(item.apiNumber, field)}
                disabled={saving}
              >
                {saving ? (
                  <RefreshCw size={13} className={styles.spin} />
                ) : (
                  <Save size={13} />
                )}
                Save
              </button>

              <button
                type="button"
                className={styles.cancelFieldButton}
                onClick={cancelEditing}
                disabled={saving}
              >
                <X size={13} />
                Cancel
              </button>
            </div>

            {field === "apiKey" && (
              <span className={styles.secretHint}>
                Existing credentials are never displayed. Saving replaces the
                stored key with a newly encrypted key.
              </span>
            )}
          </div>
        ) : (
          <FieldValue
            field={field}
            value={
              field === "apiKey"
                ? item.apiKeyMasked || "••••••••"
                : currentValue
            }
          />
        )}
      </div>

      {!editing &&
        (canEdit ? (
          <button
            type="button"
            className={styles.editFieldButton}
            onClick={() => {
              setShowSecret(false);
              startEditing(item, field);
            }}
            aria-label={`Edit ${FIELD_LABELS[field]}`}
            title={`Edit ${FIELD_LABELS[field]}`}
          >
            <Edit3 size={14} />
            Edit
          </button>
        ) : (
          <span className={styles.lockedField}>
            <LockKeyhole size={12} />
            Locked
          </span>
        ))}
    </div>
  );
}

function DeleteModal({ item, loading, onCancel, onConfirm }) {
  if (!item) return null;

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <section
        className={styles.deleteModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-api-heading"
      >
        <span className={styles.deleteIcon}>
          <Trash2 size={23} />
        </span>

        <button
          type="button"
          className={styles.modalClose}
          onClick={onCancel}
          disabled={loading}
          aria-label="Close deletion confirmation"
        >
          <X size={17} />
        </button>

        <h2 id="delete-api-heading">Delete this API?</h2>

        <p>
          You are about to permanently delete
          <strong>
            {" "}
            API #{item.apiNumber}
            {item.displayName ? ` · ${item.displayName}` : ""}
          </strong>
          .
        </p>

        <div className={styles.deleteWarning}>
          <AlertCircle size={16} />
          <span>
            This cannot be undone. API number {item.apiNumber}
            will not be reused. Any automation referring to this API must be
            updated.
          </span>
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.cancelFieldButton}
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>

          <button
            type="button"
            className={styles.deleteConfirmButton}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? (
              <RefreshCw size={14} className={styles.spin} />
            ) : (
              <Trash2 size={14} />
            )}
            {loading ? "Deleting..." : "Delete API permanently"}
          </button>
        </div>
      </section>
    </div>
  );
}

export default function SessionMailEditApis() {
  const toast = useToast();

  const [apis, setApis] = useState([]);
  const [overview, setOverview] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [editingField, setEditingField] = useState(null);
  const [savingField, setSavingField] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const isCEO = overview?.isCEO === true;

  const loadApis = useCallback(
    async (manual = false) => {
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await fetchSessionMailApisPage();

        setApis(result.apis);
        setOverview(result.overview || null);
        setPageError("");

        if (manual) {
          toast("API configuration list refreshed.", "success");
        }
      } catch (error) {
        console.error("[SessionMailEditApis]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load editable API configurations",
        );

        setPageError(message);
        toast(message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    loadApis(false);
  }, [loadApis]);

  const filteredApis = useMemo(() => {
    const term = search.trim().toLowerCase();

    return apis.filter((item) => {
      const matchesSearch =
        !term ||
        [
          item.apiNumber,
          item.displayName,
          item.senderEmail,
          item.replyTo,
          item.apiKeyMasked,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && item.isActive) ||
        (statusFilter === "inactive" && !item.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [apis, search, statusFilter]);

  const editableCount = apis.filter((item) =>
    hasEditPermission(overview, item.apiNumber),
  ).length;

  const totalUsage = apis.reduce((sum, item) => sum + usageCount(item), 0);

  const startEditing = (item, field) => {
    if (!hasEditPermission(overview, item.apiNumber)) {
      toast(
        `You do not have active edit_api permission for API #${item.apiNumber}.`,
        "error",
      );
      return;
    }

    let value = item[field];

    if (field === "apiKey") {
      // Never prefill or retrieve the existing secret.
      value = "";
    } else if (field === "displayName") {
      value = item.displayName || "";
    } else if (field === "isActive") {
      value = Boolean(item.isActive);
    } else {
      value = item[field] || "";
    }

    setEditingField({
      apiNumber: item.apiNumber,
      field,
      value,
    });
  };

  const setEditingValue = (value) => {
    setEditingField((previous) =>
      previous ? { ...previous, value } : previous,
    );
  };

  const cancelEditing = () => {
    setEditingField(null);
    toast("Unsaved field changes were discarded.", "info");
  };

  const validateEditedField = (field, value) => {
    if (field === "displayName") {
      if (String(value).trim().length > 80) {
        return "Display name cannot exceed 80 characters.";
      }
    }

    if (field === "senderEmail" || field === "replyTo") {
      if (!validEmail(value)) {
        return `Enter a valid ${FIELD_LABELS[field].toLowerCase()}.`;
      }
    }

    if (field === "apiKey") {
      const key = String(value || "").trim();

      if (key.length < 20 || key.length > 512) {
        return "Replacement API key must contain 20–512 characters.";
      }
    }

    if (field === "isActive" && typeof value !== "boolean") {
      return "Select a valid API status.";
    }

    return "";
  };

  const saveField = async (apiNumber, field) => {
    if (
      !editingField ||
      editingField.apiNumber !== apiNumber ||
      editingField.field !== field
    ) {
      return;
    }

    if (!hasEditPermission(overview, apiNumber)) {
      toast(
        `Your edit_api permission for API #${apiNumber} is missing or expired.`,
        "error",
      );
      return;
    }

    const validationError = validateEditedField(field, editingField.value);

    if (validationError) {
      toast(validationError, "error");
      return;
    }

    const payload = {
      [field]:
        field === "apiKey" ||
        field === "senderEmail" ||
        field === "replyTo" ||
        field === "displayName"
          ? String(editingField.value).trim()
          : editingField.value,
    };

    setSavingField(`${apiNumber}:${field}`);

    try {
      const result = await updateSessionMailApi(apiNumber, payload);

      if (!result?.success || !result?.api) {
        throw new Error(
          result?.message || "The server did not confirm the update.",
        );
      }

      setApis((previous) =>
        previous.map((item) =>
          item.apiNumber === apiNumber ? { ...item, ...result.api } : item,
        ),
      );

      setEditingField(null);

      const fieldName = FIELD_LABELS[field];

      toast(
        result.message || `${fieldName} updated for API #${apiNumber}.`,
        "success",
      );

      if (field === "apiKey") {
        toast(
          "The replacement API key is encrypted. It is not displayed or returned after saving.",
          "info",
        );
      }
    } catch (error) {
      console.error("[SessionMailEditApis:save]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to save ${FIELD_LABELS[field]} for API #${apiNumber}`,
        ),
        "error",
      );
    } finally {
      setSavingField(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    if (!isCEO) {
      toast("Only the CEO can delete a session-mail API.", "error");
      return;
    }

    const apiNumber = deleteTarget.apiNumber;

    setDeleting(true);

    try {
      const result = await deleteSessionMailApi(apiNumber);

      if (!result?.success) {
        throw new Error(
          result?.message || "The server did not confirm deletion.",
        );
      }

      setApis((previous) =>
        previous.filter((item) => item.apiNumber !== apiNumber),
      );

      setDeleteTarget(null);
      setEditingField(null);

      toast(result.message || `API #${apiNumber} was deleted.`, "success");

      // Refresh the authoritative API count and grants.
      try {
        const refreshed = await fetchSessionMailApisPage();
        setApis(refreshed.apis);
        setOverview(refreshed.overview || null);
      } catch {
        toast(
          "The API was deleted, but the page summary could not refresh.",
          "info",
        );
      }
    } catch (error) {
      console.error("[SessionMailEditApis:delete]", error);

      toast(
        describeSessionMailError(error, `Unable to delete API #${apiNumber}`),
        "error",
      );
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.loadingState}>
        <RefreshCw size={25} className={styles.spin} />
        <strong>Loading API configurations</strong>
        <p>Checking active API records and edit permissions.</p>
      </div>
    );
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      {/* HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>API CONFIGURATION</span>

          <h1>Edit APIs</h1>

          <p>
            Update individual API fields, change account status and manage
            connected Brevo credentials.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            onClick={() => loadApis(true)}
            className={styles.secondaryButton}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? styles.spin : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>

          <Link
            to="/admin/session-mails/apis/add"
            className={styles.primaryButton}
          >
            <Plus size={15} />
            Add API
          </Link>
        </div>
      </header>

      {/* ERROR */}
      {pageError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />

          <div>
            <strong>API configuration could not be loaded</strong>
            <p>{pageError}</p>
          </div>

          <button type="button" onClick={() => loadApis(true)}>
            Retry
          </button>
        </div>
      )}

      {/* PERMISSION SUMMARY */}
      <section className={styles.permissionBanner}>
        <span>
          {isCEO ? <ShieldCheck size={20} /> : <LockKeyhole size={20} />}
        </span>

        <div>
          <strong>
            {isCEO ? "CEO editing access" : "Permission-controlled editing"}
          </strong>

          <p>
            {isCEO
              ? "You can edit all configured API fields and delete APIs."
              : `${editableCount} of ${apis.length} APIs are currently editable under your active CEO-issued edit_api permissions. API deletion is CEO-only.`}
          </p>
        </div>
      </section>

      {/* METRICS */}
      <section className={styles.metricsGrid}>
        <div className={styles.metric}>
          <KeyRound size={18} />
          <span>Configured APIs</span>
          <strong>{apis.length}</strong>
        </div>

        <div className={styles.metric}>
          <CheckCircle2 size={18} />
          <span>Editable APIs</span>
          <strong>{editableCount}</strong>
        </div>

        <div className={styles.metric}>
          <Activity size={18} />
          <span>Recorded usage</span>
          <strong>{totalUsage}</strong>
        </div>

        <div className={styles.metric}>
          <ShieldAlert size={18} />
          <span>Deletion access</span>
          <strong>{isCEO ? "CEO" : "Restricted"}</strong>
        </div>
      </section>

      {/* SEARCH */}
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>API configuration records</h2>
            <p>
              Each pencil unlocks one field. Save or cancel that field before
              editing another.
            </p>
          </div>

          <span className={styles.countBadge}>{filteredApis.length} shown</span>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.searchBox}>
            <Search size={16} />

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search API number, display name or sender..."
              aria-label="Search API configurations"
            />
          </div>

          <select
            className={styles.statusSelect}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter API status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {apis.length === 0 ? (
          <div className={styles.emptyState}>
            <KeyRound size={27} />
            <h3>No APIs configured</h3>
            <p>Add a Brevo API before editing configuration.</p>

            <Link
              to="/admin/session-mails/apis/add"
              className={styles.primaryButton}
            >
              <Plus size={15} />
              Add first API
            </Link>
          </div>
        ) : filteredApis.length === 0 ? (
          <div className={styles.emptyState}>
            <Search size={25} />
            <h3>No matching APIs</h3>
            <p>Try another search or status filter.</p>

            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className={styles.apiList}>
            {filteredApis.map((item) => {
              const canEdit = hasEditPermission(overview, item.apiNumber);

              const isEditingThisApi =
                editingField?.apiNumber === item.apiNumber;

              const usage = usageCount(item);

              return (
                <article className={styles.apiCard} key={item.apiNumber}>
                  <div className={styles.apiCardHeader}>
                    <div className={styles.apiIdentity}>
                      <span className={styles.apiIcon}>
                        <KeyRound size={19} />
                      </span>

                      <div>
                        <div className={styles.titleLine}>
                          <h3>
                            {item.displayName ||
                              `Session Mail Brevo ${item.apiNumber}`}
                          </h3>

                          <span
                            className={
                              item.isActive
                                ? styles.activeBadge
                                : styles.inactiveBadge
                            }
                          >
                            {item.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>

                        <span className={styles.apiNumber}>
                          API #{item.apiNumber} · {item.apiKeyMasked}
                        </span>
                      </div>
                    </div>

                    <div className={styles.cardActions}>
                      {isCEO && (
                        <button
                          type="button"
                          className={styles.deleteButton}
                          onClick={() => setDeleteTarget(item)}
                          disabled={Boolean(savingField) || deleting}
                        >
                          <Trash2 size={14} />
                          Delete
                        </button>
                      )}

                      {canEdit ? (
                        <span className={styles.editableBadge}>
                          <Check size={12} />
                          Editable
                        </span>
                      ) : (
                        <span className={styles.readOnlyBadge}>
                          <LockKeyhole size={12} />
                          View only
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.fieldsGrid}>
                    {[
                      "displayName",
                      "senderEmail",
                      "replyTo",
                      "isActive",
                      "apiKey",
                    ].map((field) => {
                      const isEditing =
                        editingField?.apiNumber === item.apiNumber &&
                        editingField?.field === field;

                      const saving =
                        savingField === `${item.apiNumber}:${field}`;

                      return (
                        <EditField
                          key={field}
                          item={item}
                          field={field}
                          editing={isEditing}
                          value={isEditing ? editingField.value : ""}
                          setValue={setEditingValue}
                          canEdit={canEdit && (!editingField || isEditing)}
                          saving={saving}
                          startEditing={startEditing}
                          cancelEditing={cancelEditing}
                          saveField={saveField}
                        />
                      );
                    })}
                  </div>

                  <div className={styles.apiFooter}>
                    <span>
                      <Activity size={13} />
                      Last used: {formatDate(item.lastUsedAt)}
                    </span>

                    <span>
                      <CalendarDays size={13} />
                      Added: {formatDate(item.createdAt)}
                    </span>

                    <span>
                      {usage} / {DAILY_API_THRESHOLD} operating threshold
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className={styles.panelFooter}>
          <span>
            <ShieldCheck size={14} />
            Existing API keys are never loaded into edit fields.
          </span>

          <Link to="/admin/session-mails/apis/view">Open View APIs</Link>
        </div>
      </section>

      {/* CEO-ONLY DELETE CONFIRMATION */}
      <DeleteModal
        item={isCEO ? deleteTarget : null}
        loading={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
