import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Clock3,
  History,
  KeyRound,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";

import { Link } from "react-router-dom";
import SessionMailPageSkeleton from "../shared/SessionMailSkeleton.jsx";

import { useToast } from "../../../../components/Toast/Toast";

import {
  describeSessionMailError,
  fetchSessionMailTeamPermissions,
  grantSessionMailPermission,
  revokeSessionMailPermission,
} from "../../services/sessionMailApi";

import styles from "./SessionMailTeamPermissions.module.css";

const PERMISSION_OPTIONS = {
  view_api: {
    label: "View APIs",
    description: "Reveal API credentials for permitted APIs.",
    duration: 60,
  },
  edit_api: {
    label: "Edit APIs",
    description: "Modify configuration fields for permitted APIs.",
    duration: 60,
  },
  add_api: {
    label: "Add APIs",
    description: "Register new Brevo API accounts.",
    duration: 180,
  },
  edit_templates: {
    label: "Edit Session Mail Templates",
    description: "Change attendance, onboarding and session email content.",
    duration: 60,
  },
  add_project: {
    label: "Add Projects & Domains",
    description: "Create new project briefs and add project domains.",
    duration: 120,
  },
  edit_project: {
    label: "Edit Projects & Domains",
    description: "Modify project briefs, project details and domain settings.",
    duration: 120,
  },
  assign_project: {
    label: "Assign & Resend Projects",
    description: "Manually or automatically assign projects and resend assignment emails.",
    duration: 120,
  },
  edit_project_templates: {
    label: "Edit Project Mail Templates",
    description: "Create, edit and manage assignment, resend and reminder templates.",
    duration: 120,
  },
};

function formatDate(value) {
  if (!value) return "Not available";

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

function getRemainingTime(expiresAt, now) {
  const remaining = new Date(expiresAt).getTime() - now;

  if (!Number.isFinite(remaining) || remaining <= 0) {
    return "Expired";
  }

  const totalMinutes = Math.floor(remaining / 60000);

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m remaining`;
  }

  return `${minutes}m remaining`;
}

function permissionLabel(type) {
  return PERMISSION_OPTIONS[type]?.label || type;
}

function PermissionStatus({ status }) {
  const config = {
    active: {
      label: "Active",
      className: styles.activeStatus,
      icon: CheckCircle2,
    },
    expired: {
      label: "Expired",
      className: styles.expiredStatus,
      icon: Clock3,
    },
    revoked: {
      label: "Revoked",
      className: styles.revokedStatus,
      icon: XCircle,
    },
  };

  const selected = config[status] || config.expired;
  const Icon = selected.icon;

  return (
    <span className={selected.className}>
      <Icon size={12} />
      {selected.label}
    </span>
  );
}

function StatCard({ icon: Icon, label, value, tone }) {
  return (
    <div className={styles.statCard}>
      <span className={`${styles.statIcon} ${styles[tone]}`}>
        <Icon size={19} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function PermissionGrantCard({
  grant,
  now,
  onRevokeAll,
  onRevokeApi,
  revokingKey,
}) {
  const isActive = grant.status === "active";
  const isAllApis = grant.allApis === true;
  const permission = PERMISSION_OPTIONS[grant.permissionType];

  const permissionDuration = permission?.duration || 0;

  return (
    <article className={styles.grantCard}>
      <div className={styles.grantHeader}>
        <div className={styles.grantIdentity}>
          <span className={styles.grantIcon}>
            {grant.permissionType === "view_api" ? (
              <Shield size={17} />
            ) : grant.permissionType === "edit_api" ? (
              <KeyRound size={17} />
            ) : (
              <Plus size={17} />
            )}
          </span>

          <div>
            <strong>{permissionLabel(grant.permissionType)}</strong>

            <span>
              {isAllApis
                ? "All current and future APIs"
                : `${grant.apiNumbers?.length || 0} selected API(s)`}
            </span>
          </div>
        </div>

        <PermissionStatus status={grant.status} />
      </div>

      <div className={styles.grantScope}>
        <span>ACCESS SCOPE</span>

        {isAllApis ? (
          <div className={styles.allApisScope}>
            <CheckCircle2 size={14} />
            All APIs
          </div>
        ) : (
          <div className={styles.apiChipList}>
            {(grant.apiNumbers || []).map((number) => (
              <span className={styles.apiChip} key={number}>
                API #{number}
                {isActive && (
                  <button
                    type="button"
                    title={`Remove API ${number} access`}
                    disabled={
                      revokingKey === `${grant.permissionType}:${number}`
                    }
                    onClick={() => onRevokeApi(grant.permissionType, number)}
                  >
                    {revokingKey === `${grant.permissionType}:${number}` ? (
                      <RefreshCw size={11} className={styles.spin} />
                    ) : (
                      <XCircle size={12} />
                    )}
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={styles.grantMetadata}>
        <div>
          <span>Granted by</span>
          <strong>{grant.grantedByEmail || "Unknown"}</strong>
        </div>

        <div>
          <span>Granted at</span>
          <strong>{formatDate(grant.grantedAt)}</strong>
        </div>

        <div>
          <span>Expires at</span>
          <strong>{formatDate(grant.expiresAt)}</strong>
        </div>

        <div>
          <span>Duration</span>
          <strong>{permissionDuration || "Custom"} minutes</strong>
        </div>
      </div>

      {isActive && (
        <div
          className={`${styles.expiryNotice} ${
            new Date(grant.expiresAt).getTime() - now < 10 * 60 * 1000
              ? styles.expirySoon
              : ""
          }`}
        >
          <Timer size={14} />
          {getRemainingTime(grant.expiresAt, now)}
        </div>
      )}

      {grant.status === "revoked" && grant.revokedAt && (
        <div className={styles.historyNotice}>
          Revoked on {formatDate(grant.revokedAt)}
        </div>
      )}

      {isActive && (
        <div className={styles.grantActions}>
          <button
            type="button"
            className={styles.revokeButton}
            disabled={revokingKey === `${grant.permissionType}:all`}
            onClick={() => onRevokeAll(grant.permissionType)}
          >
            {revokingKey === `${grant.permissionType}:all` ? (
              <RefreshCw size={13} className={styles.spin} />
            ) : (
              <Trash2 size={13} />
            )}
            Revoke {permissionLabel(grant.permissionType)}
          </button>

          {isAllApis && (
            <span className={styles.revokeHint}>
              This grant includes all APIs. Revoking it removes the complete
              permission.
            </span>
          )}
        </div>
      )}
    </article>
  );
}

export default function SessionMailTeamPermissions() {
  const toast = useToast();

  const [admins, setAdmins] = useState([]);
  const [apis, setApis] = useState([]);

  const [selectedAdminId, setSelectedAdminId] = useState("");
  const [search, setSearch] = useState("");

  const [permissionType, setPermissionType] = useState("view_api");
  const [scope, setScope] = useState("all");
  const [selectedApiNumbers, setSelectedApiNumbers] = useState([]);

  const [showHistory, setShowHistory] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [granting, setGranting] = useState(false);
  const [revokingKey, setRevokingKey] = useState("");
  const [pageError, setPageError] = useState("");

  const [now, setNow] = useState(Date.now());

  const loadPermissions = useCallback(
    async (manual = false) => {
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await fetchSessionMailTeamPermissions();

        setAdmins(result.admins);
        setApis(result.apis);
        setPageError("");

        setSelectedAdminId((current) => {
          if (current && result.admins.some((admin) => admin.id === current)) {
            return current;
          }

          return result.admins[0]?.id || "";
        });

        if (manual) {
          toast("Team permissions refreshed successfully.", "success");
        }
      } catch (error) {
        console.error("[SessionMailTeamPermissions]", error);

        const message = describeSessionMailError(
          error,
          "Unable to load team permissions",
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
    loadPermissions(false);
  }, [loadPermissions]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 30000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType)) {
      setScope("all");
      setSelectedApiNumbers([]);
    }
  }, [permissionType]);

  const filteredAdmins = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return admins;

    return admins.filter((admin) =>
      `${admin.name} ${admin.email}`.toLowerCase().includes(term),
    );
  }, [admins, search]);

  const selectedAdmin = admins.find((admin) => admin.id === selectedAdminId);

  const adminPermissions = selectedAdmin?.permissions || [];

  const activePermissions = adminPermissions.filter(
    (item) =>
      item.status === "active" && new Date(item.expiresAt).getTime() > now,
  );

  const historicalPermissions = adminPermissions.filter(
    (item) =>
      item.status !== "active" || new Date(item.expiresAt).getTime() <= now,
  );

  const totalActiveGrants = admins.reduce(
    (total, admin) =>
      total +
      (admin.permissions || []).filter(
        (grant) =>
          grant.status === "active" &&
          new Date(grant.expiresAt).getTime() > now,
      ).length,
    0,
  );

  const adminsWithAccess = admins.filter((admin) =>
    (admin.permissions || []).some(
      (grant) =>
        grant.status === "active" && new Date(grant.expiresAt).getTime() > now,
    ),
  ).length;

  const selectedDuration = PERMISSION_OPTIONS[permissionType]?.duration || 60;

  const selectedPermissionActive = activePermissions.filter(
    (grant) => grant.permissionType === permissionType,
  );

  const selectedAllGrant = selectedPermissionActive.some(
    (grant) => grant.allApis,
  );

  const handleApiToggle = (apiNumber) => {
    setSelectedApiNumbers((previous) =>
      previous.includes(apiNumber)
        ? previous.filter((number) => number !== apiNumber)
        : [...previous, apiNumber].sort((a, b) => a - b),
    );
  };

  const handleGrant = async (event) => {
    event.preventDefault();

    if (!selectedAdminId) {
      toast("Select a team admin before granting permission.", "error");
      return;
    }

    if (!selectedAdmin) {
      toast(
        "The selected team admin could not be found. Refresh the page.",
        "error",
      );
      return;
    }

    if (selectedAllGrant) {
      toast(
        `This admin already has active ${permissionLabel(permissionType)} access to all APIs.`,
        "info",
      );
      return;
    }

    if (
      !["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType) &&
      scope === "selected" &&
      selectedApiNumbers.length === 0
    ) {
      toast("Select at least one API, or choose All APIs.", "error");
      return;
    }

    const apiNumbers =
      ["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType) || scope === "all"
        ? []
        : selectedApiNumbers;

    setGranting(true);

    try {
      const result = await grantSessionMailPermission({
        userId: selectedAdminId,
        permissionType,
        apiNumbers,
      });

      if (!result?.success) {
        throw new Error(
          result?.message || "The server did not confirm the permission grant.",
        );
      }

      toast(
        result.message ||
          `${permissionLabel(permissionType)} granted to ${selectedAdmin.email}.`,
        "success",
      );

      setSelectedApiNumbers([]);
      setScope("all");

      await loadPermissions(false);
    } catch (error) {
      console.error("[SessionMailPermissionGrant]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to grant ${permissionLabel(permissionType)}`,
        ),
        "error",
      );
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeAll = async (type) => {
    if (!selectedAdmin) return;

    const confirmation = window.confirm(
      `Revoke all ${permissionLabel(type)} access for ${selectedAdmin.email}?`,
    );

    if (!confirmation) return;

    const key = `${type}:all`;
    setRevokingKey(key);

    try {
      const result = await revokeSessionMailPermission(selectedAdmin.id, type);

      if (!result?.success) {
        throw new Error(
          result?.message ||
            "The server did not confirm permission revocation.",
        );
      }

      toast(
        result.message || `${permissionLabel(type)} permission revoked.`,
        "success",
      );

      await loadPermissions(false);
    } catch (error) {
      console.error("[SessionMailPermissionRevoke]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to revoke ${permissionLabel(type)}`,
        ),
        "error",
      );
    } finally {
      setRevokingKey("");
    }
  };

  const handleRevokeApi = async (type, apiNumber) => {
    if (!selectedAdmin) return;

    const confirmation = window.confirm(
      `Remove API #${apiNumber} from ${selectedAdmin.email}'s ${permissionLabel(type)} access?`,
    );

    if (!confirmation) return;

    const key = `${type}:${apiNumber}`;
    setRevokingKey(key);

    try {
      const result = await revokeSessionMailPermission(
        selectedAdmin.id,
        type,
        apiNumber,
      );

      if (!result?.success) {
        throw new Error(
          result?.message ||
            "The server did not confirm API access revocation.",
        );
      }

      toast(
        result.message ||
          `API #${apiNumber} access removed from ${selectedAdmin.email}.`,
        "success",
      );

      await loadPermissions(false);
    } catch (error) {
      console.error("[SessionMailApiPermissionRevoke]", error);

      toast(
        describeSessionMailError(
          error,
          `Unable to remove API #${apiNumber} permission`,
        ),
        "error",
      );
    } finally {
      setRevokingKey("");
    }
  };

  if (loading && admins.length === 0) {
    return <SessionMailPageSkeleton variant="permissions" />;
  }

  return (
    <div className={`${styles.page} space-y-6`}>
      {/* HEADER */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>ACCESS CONTROL</span>

          <h1>Team Permissions</h1>

          <p>
            Grant temporary access to session-mail APIs and manage team
            administrator permissions.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => loadPermissions(true)}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? styles.spin : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>
      {pageError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />

          <div>
            <strong>Permission data could not be loaded</strong>
            <p>{pageError}</p>
          </div>

          <button type="button" onClick={() => loadPermissions(true)}>
            Retry
          </button>
        </div>
      )}
      {/* METRICS */}
      <section className={styles.statsGrid}>
        <StatCard
          icon={Users}
          label="Team administrators"
          value={admins.length}
          tone="blue"
        />

        <StatCard
          icon={ShieldCheck}
          label="Admins with active access"
          value={adminsWithAccess}
          tone="green"
        />

        <StatCard
          icon={Activity}
          label="Active permission grants"
          value={totalActiveGrants}
          tone="purple"
        />

        <StatCard
          icon={KeyRound}
          label="Configured APIs"
          value={apis.length}
          tone="orange"
        />
      </section>
      {/* PERMISSION RULES */}
      <section className={styles.rulesPanel}>
        <div className={styles.rulesHeading}>
          <ShieldCheck size={18} />
          <div>
            <strong>Permission duration policy</strong>
            <span>Durations are enforced by the backend.</span>
          </div>
        </div>

        <div className={styles.rulesGrid}>
          <div>
            <span className={styles.ruleIconBlue}></span>
            <div>
              <strong>View APIs</strong>
              <span>60 minutes</span>
            </div>
          </div>

          <div>
            <span className={styles.ruleIconPurple}>
              <KeyRound size={16} />
            </span>
            <div>
              <strong>Edit APIs</strong>
              <span>60 minutes</span>
            </div>
          </div>

          <div>
            <span className={styles.ruleIconGreen}>
              <Plus size={16} />
            </span>
            <div>
              <strong>Add APIs</strong>
              <span>180 minutes</span>
            </div>
          </div>
        </div>
      </section>
      {/* MAIN TWO-COLUMN LAYOUT */}
      <div className={styles.mainLayout}>
        {/* ADMIN DIRECTORY */}
        <section className={styles.adminPanel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Team administrators</h2>
              <p>Select an admin to manage access.</p>
            </div>

            <span className={styles.countBadge}>{admins.length}</span>
          </div>

          <div className={styles.adminSearch}>
            <Search size={15} />

            <input
              type="search"
              placeholder="Search by name or email..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className={styles.adminList}>
            {filteredAdmins.map((admin) => {
              const adminActiveCount = (admin.permissions || []).filter(
                (grant) =>
                  grant.status === "active" &&
                  new Date(grant.expiresAt).getTime() > now,
              ).length;

              const selected = selectedAdminId === admin.id;

              return (
                <button
                  type="button"
                  key={admin.id}
                  className={`${styles.adminRow} ${
                    selected ? styles.adminRowSelected : ""
                  }`}
                  onClick={() => {
                    setSelectedAdminId(admin.id);
                    setSelectedApiNumbers([]);
                    // setEditingNothing();
                  }}
                >
                  <span className={styles.avatar}>
                    {String(admin.name || admin.email || "A")
                      .trim()
                      .charAt(0)
                      .toUpperCase()}
                  </span>

                  <span className={styles.adminDetails}>
                    <strong>{admin.name || "Team admin"}</strong>
                    <small>{admin.email}</small>
                    <span>{adminActiveCount} active permission(s)</span>
                  </span>

                  {selected && (
                    <CheckCircle2 size={16} className={styles.selectedCheck} />
                  )}
                </button>
              );
            })}

            {filteredAdmins.length === 0 && (
              <div className={styles.noAdmins}>
                <Users size={22} />
                <strong>No administrators found</strong>
                <p>Try a different search.</p>
              </div>
            )}
          </div>
        </section>

        {/* GRANT AND ACCESS MANAGER */}
        <section className={styles.managerColumn}>
          {selectedAdmin ? (
            <>
              <section className={styles.grantPanel}>
                <div className={styles.panelHeader}>
                  <div>
                    <span className={styles.panelEyebrow}>GRANT ACCESS</span>

                    <h2>Manage permissions</h2>

                    <p>
                      Selected admin: <strong>{selectedAdmin.email}</strong>
                    </p>
                  </div>

                  <span className={styles.selectedAdminIcon}>
                    <UserRound size={19} />
                  </span>
                </div>

                <form onSubmit={handleGrant}>
                  <div className={styles.formGroup}>
                    <label htmlFor="permission-type">Permission type</label>

                    <select
                      id="permission-type"
                      className={styles.formControl}
                      value={permissionType}
                      onChange={(event) => {
                        setPermissionType(event.target.value);
                        setSelectedApiNumbers([]);
                      }}
                      disabled={granting}
                    >
                      <option value="view_api">View APIs</option>
                      <option value="edit_api">Edit APIs</option>
                      <option value="add_api">Add APIs</option>
                      <option value="edit_templates">Edit Session Mail Templates</option>
                      <option value="add_project">Add Projects &amp; Domains</option>
                      <option value="edit_project">Edit Projects &amp; Domains</option>
                      <option value="assign_project">Assign &amp; Resend Projects</option>
                      <option value="edit_project_templates">Edit Project Mail Templates</option>
                    </select>

                    <span className={styles.formHint}>
                      {PERMISSION_OPTIONS[permissionType]?.description}
                    </span>
                  </div>

                  <div className={styles.durationPreview}>
                    <Timer size={16} />

                    <span>
                      This permission will expire automatically after
                      <strong> {selectedDuration} minutes</strong>.
                    </span>
                  </div>

                  {!["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType) && (
                    <div className={styles.formGroup}>
                      <label>API access scope</label>

                      <div className={styles.scopeOptions}>
                        <label className={styles.scopeOption}>
                          <input
                            type="radio"
                            name="api-scope"
                            checked={scope === "all"}
                            onChange={() => {
                              setScope("all");
                              setSelectedApiNumbers([]);
                            }}
                          />

                          <span>
                            <strong>All APIs</strong>
                            <small>Includes APIs added in the future.</small>
                          </span>
                        </label>

                        <label className={styles.scopeOption}>
                          <input
                            type="radio"
                            name="api-scope"
                            checked={scope === "selected"}
                            onChange={() => setScope("selected")}
                          />

                          <span>
                            <strong>Selected APIs only</strong>
                            <small>Choose specific API numbers.</small>
                          </span>
                        </label>
                      </div>

                      {scope === "selected" && (
                        <div className={styles.apiSelector}>
                          {apis.length === 0 ? (
                            <p className={styles.noApis}>
                              No APIs have been configured yet.
                            </p>
                          ) : (
                            apis.map((item) => (
                              <label
                                key={item.apiNumber}
                                className={styles.apiChoice}
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedApiNumbers.includes(
                                    item.apiNumber,
                                  )}
                                  onChange={() =>
                                    handleApiToggle(item.apiNumber)
                                  }
                                />

                                <span>
                                  <strong>API #{item.apiNumber}</strong>

                                  <small>
                                    {item.displayName || item.senderEmail}
                                  </small>
                                </span>

                                <span
                                  className={
                                    item.isActive
                                      ? styles.apiEnabled
                                      : styles.apiDisabled
                                  }
                                >
                                  {item.isActive ? "Active" : "Inactive"}
                                </span>
                              </label>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {["add_api", "edit_templates", "add_project", "edit_project", "assign_project", "edit_project_templates"].includes(permissionType) && (
                    <div className={styles.globalPermissionNote}>
                      <CheckCircle2 size={16} />
                      {permissionType === "edit_templates"
                        ? "Email-template editing applies to all session-mail templates. This permission lasts 60 minutes."
                        : "Add API permission applies globally, including future APIs. This permission lasts 180 minutes."}
                    </div>
                  )}

                  {selectedAllGrant && (
                    <div className={styles.existingGrantNotice}>
                      <ShieldCheck size={16} />
                      This admin already has active access to all APIs for this
                      permission type. Revoke it before changing the scope.
                    </div>
                  )}

                  <button
                    type="submit"
                    className={styles.grantButton}
                    disabled={
                      granting ||
                      Boolean(selectedAllGrant) ||
                      (permissionType !== "add_api" &&
                        scope === "selected" &&
                        selectedApiNumbers.length === 0)
                    }
                  >
                    {granting ? (
                      <RefreshCw size={15} className={styles.spin} />
                    ) : (
                      <ShieldCheck size={15} />
                    )}

                    {granting ? "Granting access..." : "Grant permission"}
                  </button>
                </form>
              </section>

              {/* CURRENT PERMISSIONS */}
              <section className={styles.permissionsPanel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>Active permissions</h2>
                    <p>Permissions currently held by {selectedAdmin.email}.</p>
                  </div>

                  <span className={styles.countBadge}>
                    {activePermissions.length}
                  </span>
                </div>

                {activePermissions.length === 0 ? (
                  <div className={styles.noPermissions}>
                    <LockKeyhole size={23} />
                    <strong>No active permissions</strong>
                    <p>
                      This admin currently has no active session-mail
                      permissions.
                    </p>
                  </div>
                ) : (
                  <div className={styles.grantList}>
                    {activePermissions.map((grant) => (
                      <PermissionGrantCard
                        key={grant.id}
                        grant={grant}
                        now={now}
                        onRevokeAll={handleRevokeAll}
                        onRevokeApi={handleRevokeApi}
                        revokingKey={revokingKey}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* PERMISSION HISTORY */}
              <section className={styles.historyPanel}>
                <button
                  type="button"
                  className={styles.historyToggle}
                  onClick={() => setShowHistory((previous) => !previous)}
                  aria-expanded={showHistory}
                >
                  <span>
                    <History size={17} />
                    Permission history
                    <small>{historicalPermissions.length} records</small>
                  </span>

                  <span className={styles.historyArrow}>
                    {showHistory ? "Hide" : "Show"}
                  </span>
                </button>

                {showHistory && (
                  <div className={styles.historyList}>
                    {historicalPermissions.length === 0 ? (
                      <p className={styles.noHistory}>
                        No expired or revoked permission records.
                      </p>
                    ) : (
                      historicalPermissions.map((grant) => (
                        <article key={grant.id} className={styles.historyItem}>
                          <div>
                            <strong>
                              {permissionLabel(grant.permissionType)}
                            </strong>

                            <span>
                              {grant.allApis
                                ? "All APIs"
                                : `API ${grant.apiNumbers.join(", ")}`}
                            </span>

                            <small>
                              Granted by {grant.grantedByEmail || "Unknown"} ·{" "}
                              {formatDate(grant.grantedAt)}
                            </small>
                          </div>

                          <div className={styles.historyStatus}>
                            <PermissionStatus status={grant.status} />
                            <small>
                              {grant.status === "revoked"
                                ? `Revoked ${formatDate(grant.revokedAt)}`
                                : `Expired ${formatDate(grant.expiresAt)}`}
                            </small>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                )}
              </section>
            </>
          ) : (
            <section className={styles.noAdminSelected}>
              <Users size={30} />
              <h2>No team admin selected</h2>
              <p>Select a team administrator to view or manage permissions.</p>
            </section>
          )}
        </section>
      </div>
      {/* FOOTER */}
      <footer className={styles.securityFooter}>
        <ShieldAlert size={16} />

        <p>
          Permissions are enforced by the backend on every protected request.
          Hiding a control in this interface does not replace server-side
          authorization.
        </p>

        <Link to="/admin/session-mails/apis/view">View API configuration</Link>
      </footer>
    </div>
  );
}
