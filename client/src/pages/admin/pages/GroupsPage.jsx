import { useEffect, useState } from "react";
import {
  Archive,
  CalendarClock,
  CalendarCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  UserPlus,
  UserX,
  X,
  Play,
  CheckCircle2,
  ShieldCheck,
  FolderKanban,
} from "lucide-react";

import { Field } from "../../../components/ui/Primitives.jsx";
import FullscreenModal from "../components/FullscreenModal.jsx";
import InternName from "../../../components/ui/InternName.jsx";
import GroupSummaryBar from "../components/GroupSummaryBar.jsx";
import AdminPageHeader from "../components/AdminPageHeader.jsx";
import LORManagement from "./LORManagement.jsx";
import { api } from "../../../lib/api.js";
import styles from "./GroupsPage.module.css";

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const inputDate = (value) =>
  value ? new Date(value).toISOString().slice(0, 10) : "";

const EMPTY_INTERN = {
  name: "",
  email: "",
  internId: "",
  password: "",
  domain: "",
  whatsappNumber: "",
  gender: "",
  internshipStartDate: "",
};

export default function GroupsPage(props) {
  const {
    session,
    groups = [],
    groupForm,
    setGroupForm,
    createGroup,
    createdInvite,
    setCreatedInvite,
    inviteGroup,
    setInviteGroup,
    resetInvite,
    getInvite,
    refresh,
    notify,
    selectedDetail,
    setSelectedDetail,
    groupMembers = [],
    showDetails,
    editGroup,
    setEditGroup,
    saveGroup,
    startGroup,
    setCompletionGroup,
    setCompletionPassword,
    setApprovePassword,
    deleteGroup,
    busyLabel,
    csvDownload,
  } = props;

  const [addGroup, setAddGroup] = useState(null);
  const [newIntern, setNewIntern] = useState(EMPTY_INTERN);
  const [terminationTarget, setTerminationTarget] = useState(null);
  const [terminationReason, setTerminationReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [projectAssignGroup, setProjectAssignGroup] = useState(null);
  const [projectEligibleInterns, setProjectEligibleInterns] = useState([]);
  const [projectEligibleLoading, setProjectEligibleLoading] = useState(false);
  const [projectAssignMode, setProjectAssignMode] = useState("all");
  const [projectSelectedInternIds, setProjectSelectedInternIds] = useState([]);
  const [projectAssignedDate, setProjectAssignedDate] = useState(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  });
  const [projectDurationDays, setProjectDurationDays] = useState("");
  const [projectAssignResult, setProjectAssignResult] = useState(null);
  const [canAssignProjects, setCanAssignProjects] = useState(false);

  useEffect(() => {
    let active = true;
    if (!session?.token) {
      setCanAssignProjects(false);
      return undefined;
    }

    api("/session-mails/overview", { token: session.token })
      .then((overview) => {
        if (!active) return;
        const granted = (overview?.permissions || []).some((item) =>
          item.permissionType === "assign_project" &&
          new Date(item.expiresAt).getTime() > Date.now() &&
          (item.allApis === true || !item.apiNumbers?.length),
        );
        setCanAssignProjects(Boolean(overview?.isCEO || granted));
      })
      .catch(() => {
        if (active) setCanAssignProjects(false);
      });

    return () => { active = false; };
  }, [session?.token]);

  const updateForm = (key, value) =>
    setGroupForm((previous) => ({ ...previous, [key]: value }));

  const updateIntern = (key, value) =>
    setNewIntern((previous) => ({ ...previous, [key]: value }));

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(createdInvite);
      notify("Invitation link copied.");
    } catch {
      notify("Could not copy the invitation link. Copy it manually.");
    }
  };

  const downloadArchive = async (group) => {
    try {
      await csvDownload(`/groups/${group._id}/archive`, session.token, "POST");
      notify("Updated cumulative archive downloaded.");
      refresh(true);
    } catch (error) {
      notify(error.message);
    }
  };

  const downloadAll = async () => {
    try {
      await csvDownload("/groups/admin/archive/download", session.token);
      notify("Cumulative archive downloaded.");
    } catch (error) {
      notify(error.message);
    }
  };

  const exportAttendance = async (group) => {
    try {
      await csvDownload(
        `/groups/${group._id}/attendance-export`,
        session.token,
      );
      notify(`Attendance workbook for ${group.name} downloaded.`);
    } catch (error) {
      notify(error.message);
    }
  };

  const openAddIntern = (group) => {
    setAddGroup(group);
    setNewIntern({
      ...EMPTY_INTERN,
      internshipStartDate: inputDate(
        group.actualStartDate || group.plannedStartDate,
      ),
    });
  };

  const submitAddIntern = async (event) => {
    event.preventDefault();
    if (!addGroup) return;

    setActionBusy(true);

    try {
      await api(`/groups/${addGroup._id}/interns`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify(newIntern),
      });

      notify(
        "Intern added successfully. No offer-letter verification was required.",
      );
      setAddGroup(null);
      setNewIntern(EMPTY_INTERN);

      await refresh(true);

      if (selectedDetail === addGroup._id) {
        await showDetails(addGroup);
      }
    } catch (error) {
      notify(error.message);
    } finally {
      setActionBusy(false);
    }
  };

  const openProjectAssignment = async (group) => {
    setProjectAssignGroup(group);
    setProjectEligibleInterns([]);
    setProjectSelectedInternIds([]);
    setProjectAssignMode("all");
    setProjectAssignResult(null);
    setProjectDurationDays("");
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    setProjectAssignedDate(`${values.year}-${values.month}-${values.day}`);
    setProjectEligibleLoading(true);
    try {
      const response = await api(`/projects/assignments/eligible/${group._id}`, {
        token: session.token,
      });
      setProjectEligibleInterns(response.interns || []);
    } catch (error) {
      notify(error.message || "Could not load registered interns for project assignment.");
      setProjectAssignGroup(null);
    } finally {
      setProjectEligibleLoading(false);
    }
  };

  const submitGroupProjectAssignment = async () => {
    if (!projectAssignGroup || actionBusy) return;
    if (projectAssignMode === "selected" && !projectSelectedInternIds.length) {
      notify("Select at least one registered intern.");
      return;
    }
    setActionBusy(true);
    try {
      const response = await api(`/projects/assignments/group/${projectAssignGroup._id}`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({
          mode: projectAssignMode,
          userIds: projectAssignMode === "selected" ? projectSelectedInternIds : [],
          assignedDate: projectAssignedDate,
          ...(projectDurationDays ? { durationDays: Number(projectDurationDays) } : {}),
        }),
      });
      setProjectAssignResult(response.result || response);
      notify(`${response.result?.queued ?? response.queued ?? 0} project emails queued; ${response.result?.skipped ?? response.skipped ?? 0} skipped; ${response.result?.failed ?? response.failed ?? 0} failed.`);
      await refresh(true);
    } catch (error) {
      notify(error.message || "Group project assignment could not be completed.");
    } finally {
      setActionBusy(false);
    }
  };

  const submitTermination = async (event) => {
    event.preventDefault();
    if (!terminationTarget) return;

    setActionBusy(true);

    try {
      await api(
        `/groups/${terminationTarget.groupId}/interns/${terminationTarget._id}/terminate`,
        {
          token: session.token,
          method: "POST",
          body: JSON.stringify({ reason: terminationReason }),
        },
      );

      notify(`${terminationTarget.name}'s access has been revoked.`);
      setTerminationTarget(null);
      setTerminationReason("");

      await refresh(true);

      const group = groups.find((item) => item._id === selectedDetail);
      if (group) await showDetails(group);
    } catch (error) {
      notify(error.message);
    } finally {
      setActionBusy(false);
    }
  };

  const reinstateIntern = async (group, intern) => {
    const note = window.prompt(
      `Optional reinstatement note for ${intern.name}:`,
      "",
    );

    if (note === null) return;

    if (
      !window.confirm(`Restore internship dashboard access for ${intern.name}?`)
    ) {
      return;
    }

    setActionBusy(true);

    try {
      await api(`/groups/${group._id}/interns/${intern._id}/reinstate`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ note }),
      });

      notify(`${intern.name}'s access has been restored.`);
      await refresh(true);
      await showDetails(group);
    } catch (error) {
      notify(error.message);
    } finally {
      setActionBusy(false);
    }
  };

  const copyInviteUrl = async () => {
    try {
      await navigator.clipboard.writeText(createdInvite);
      notify("Invitation link copied.");
    } catch {
      notify("Could not copy the invitation link.");
    }
  };

  return (
    <div className={`${styles.page} admin-page space-y-6`}>
      <AdminPageHeader
        eyebrow="COHORT OPERATIONS"
        title="Groups & invitations"
        description="Manage cohort identity, dates, access links, membership, attendance and completion approvals."
        icon={Users}
        accent="purple"
        actions={
          <button
            type="button"
            className="btn btn-secondary inline-flex items-center gap-2"
            onClick={downloadAll}
          >
            <Download size={15} />
            Download archive
          </button>
        }
      />

      <section className={styles.createPanel}>
        <div className={styles.createIntro}>
          <span className={styles.createIcon}>
            <Users size={21} />
          </span>
          <div>
            <p className={styles.panelEyebrow}>BUILD A COHORT</p>
            <h2>Create a new group</h2>
            <p>
              Set the group identity and planned duration. You can update
              details later.
            </p>
          </div>
        </div>

        <form
          onSubmit={createGroup}
          className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2"
        >
          <Field label="Group name">
            <input
              className="input w-full"
              required
              minLength={3}
              value={groupForm.name}
              onChange={(event) => updateForm("name", event.target.value)}
              placeholder="VELOop Internship · Cohort 04"
            />
          </Field>

          <Field label="WhatsApp group code">
            <input
              className="input w-full"
              required
              value={groupForm.whatsappGroupCode}
              onChange={(event) =>
                updateForm("whatsappGroupCode", event.target.value)
              }
              placeholder="Enter the group code"
            />
          </Field>

          <div className="lg:col-span-2">
            <Field label="Description (optional)">
              <textarea
                className="textarea w-full"
                rows={2}
                value={groupForm.description}
                onChange={(event) =>
                  updateForm("description", event.target.value)
                }
                placeholder="Add a short description for this cohort…"
              />
            </Field>
          </div>

          <Field label="Planned start date">
            <input
              className="input w-full"
              type="date"
              value={groupForm.plannedStartDate}
              onChange={(event) =>
                updateForm("plannedStartDate", event.target.value)
              }
            />
          </Field>

          <Field label="Duration (working days, Sundays excluded)">
            <input
              className="input w-full"
              type="number"
              min="1"
              max="365"
              required
              value={groupForm.durationDays}
              onChange={(event) =>
                updateForm("durationDays", event.target.value)
              }
            />
          </Field>

          <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-3">
            <p className={styles.helper}>
              <ShieldCheck size={15} />
              Invite links are generated securely after group creation.
            </p>

            <button
              type="submit"
              className="btn btn-primary inline-flex items-center justify-center gap-2"
              disabled={Boolean(busyLabel)}
            >
              <Users size={16} />
              {busyLabel || "Create group & invitation"}
            </button>
          </div>
        </form>

        {createdInvite ? (
          <div className={styles.inviteBanner}>
            <div className="min-w-0">
              <strong>Invitation link ready</strong>
              <p>{createdInvite}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={copyInviteUrl}
              >
                <Link2 size={14} />
                Copy link
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => {
                  const group = groups.find((item) => item._id === inviteGroup);
                  if (group) resetInvite(group);
                }}
              >
                Reset link
              </button>

              <button
                type="button"
                className="icon-button"
                aria-label="Dismiss link"
                onClick={() => {
                  setCreatedInvite("");
                  setInviteGroup("");
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="min-w-0 space-y-3">
        <div className={styles.listHeading}>
          <div>
            <p className={styles.panelEyebrow}>COHORT DIRECTORY</p>
            <h2>
              All internship groups <span>{groups.length}</span>
            </h2>
          </div>

          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => refresh(true)}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {groups.length ? (
          groups.map((group) => (
            <GroupSummaryBar
              key={group._id}
              group={group}
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={["completed", "completion_pending"].includes(
                      group.status,
                    )}
                    onClick={() => openAddIntern(group)}
                  >
                    <UserPlus size={13} />
                    Add intern
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={!canAssignProjects || actionBusy || projectEligibleLoading || group.status === "completed"}
                    title={canAssignProjects ? "Assign domain-matched projects to registered interns" : "CEO access or an active 120-minute Assign & Resend Projects permission is required"}
                    onClick={() => openProjectAssignment(group)}
                  >
                    <FolderKanban size={13} />
                    Assign project
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => exportAttendance(group)}
                  >
                    <FileSpreadsheet size={13} />
                    Export attendance
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={group.status === "completed"}
                    onClick={() => getInvite(group)}
                  >
                    <Link2 size={13} />
                    Get link
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={group.status === "completed"}
                    onClick={() => resetInvite(group)}
                  >
                    <RefreshCw size={13} />
                    Reset
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => showDetails(group)}
                  >
                    <Users size={13} />
                    Members
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() =>
                      setEditGroup({
                        ...group,
                        plannedStartDate: inputDate(group.plannedStartDate),
                        actualStartDate: inputDate(group.actualStartDate),
                        durationDays: group.durationDays || 28,
                      })
                    }
                  >
                    <Edit3 size={13} />
                    Edit
                  </button>

                  {group.status === "registration" ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      onClick={() => startGroup(group)}
                    >
                      <Play size={13} />
                      Start group
                    </button>
                  ) : null}

                  {group.status === "active" ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-small"
                      onClick={() => {
                        setCompletionGroup(group);
                        setCompletionPassword("");
                      }}
                    >
                      Complete…
                    </button>
                  ) : null}

                  {group.status === "completion_pending" ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      onClick={() => {
                        setCompletionGroup(group);
                        setApprovePassword("");
                      }}
                    >
                      <CheckCircle2 size={13} />
                      Second approval
                    </button>
                  ) : null}

                  {group.status === "completed" ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => downloadArchive(group)}
                    >
                      <Archive size={13} />
                      Update archive
                    </button>
                  ) : null}

                  {group.status === "completed" && group.archivedAt ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-small"
                      onClick={() => deleteGroup(group)}
                    >
                      <Trash2 size={13} />
                      Delete live data
                    </button>
                  ) : null}
                </>
              }
            />
          ))
        ) : (
          <div className="empty">
            No groups yet. Create your first internship cohort above.
          </div>
        )}
      </section>

      {selectedDetail ? (
        <section className={styles.membersPanel}>
          <div className={styles.listHeading}>
            <div>
              <p className={styles.panelEyebrow}>GROUP MEMBERS</p>
              <h2>
                {groups.find((group) => group._id === selectedDetail)?.name ||
                  "Selected group"}
              </h2>
              <p className={styles.attendancePolicy}>
                <ShieldCheck size={14} />
                Minimum mandatory attendance: 75%
              </p>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setSelectedDetail("")}
            >
              <X size={14} />
              Close
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {groupMembers.map((intern) => {
              const summary = intern.attendanceSummary || {};
              const terminated =
                intern.status === "terminated" ||
                intern.termination?.isTerminated;

              return (
                <article key={intern._id} className={styles.memberCard}>
                  <div className={styles.memberAvatar}>
                    {(intern.name || "I").charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0 flex-1">
                    <strong>{intern.name || "Unnamed intern"}</strong>
                    <span>{intern.internId || "—"}</span>
                    <small>{intern.email || "—"}</small>
                    <small>{intern.domain || "Domain not set"}</small>

                    <div className={styles.memberAttendance}>
                      <span>
                        <CalendarCheck size={13} />
                        {summary.attended ?? 0}/{summary.total ?? 0} sessions
                      </span>
                      <b>{summary.attendancePercentage ?? 0}%</b>
                    </div>

                    <span
                      className={`${styles.memberStatus} ${
                        terminated ? styles.terminated : styles.active
                      }`}
                    >
                      {terminated ? "Terminated" : "Active"}
                    </span>
                  </div>

                  <div className={styles.memberActions}>
                    {terminated ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={actionBusy}
                        onClick={() =>
                          reinstateIntern(
                            groups.find(
                              (group) => group._id === selectedDetail,
                            ),
                            intern,
                          )
                        }
                      >
                        <RotateCcw size={13} />
                        Reinstate
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-danger btn-small"
                        disabled={actionBusy}
                        onClick={() => {
                          setTerminationTarget({
                            ...intern,
                            groupId: selectedDetail,
                          });
                          setTerminationReason("");
                        }}
                      >
                        <UserX size={13} />
                        Terminate
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {!groupMembers.length ? (
            <div className="empty">No interns have joined this group yet.</div>
          ) : null}

          <LORManagement
            group={groups.find((group) => group._id === selectedDetail)}
            groupMembers={groupMembers}
            session={session}
            notify={notify}
          />
        </section>
      ) : null}

      <FullscreenModal
        open={Boolean(projectAssignGroup)}
        title={`Assign projects · ${projectAssignGroup?.name || "Group"}`}
        description="Only registered interns with a completed account are eligible. Manually added placeholder records are excluded. Project domains are matched automatically."
        size="large"
        onClose={() => !actionBusy && !projectEligibleLoading && setProjectAssignGroup(null)}
        footer={
          projectAssignResult ? (
            <button type="button" className="btn btn-primary" onClick={() => setProjectAssignGroup(null)}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setProjectAssignGroup(null)} disabled={actionBusy || projectEligibleLoading}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={submitGroupProjectAssignment} disabled={actionBusy || projectEligibleLoading || !projectEligibleInterns.length || (projectAssignMode === "selected" && !projectSelectedInternIds.length)}>
                <FolderKanban size={15} /> {actionBusy ? "Queueing projects…" : "Confirm assignment"}
              </button>
            </>
          )
        }
      >
        {projectAssignGroup ? (
          projectAssignResult ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <strong className="text-emerald-900">Group assignment processed</strong>
                <p className="mt-1 text-sm text-emerald-800">{projectAssignResult.queued || 0} queued · {projectAssignResult.skipped || 0} skipped · {projectAssignResult.failed || 0} failed from {projectAssignResult.total || 0} eligible interns.</p>
              </div>
              {Array.isArray(projectAssignResult.results) && projectAssignResult.results.some((item) => item.skipped || item.error) ? (
                <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                  {projectAssignResult.results.filter((item) => item.skipped || item.error).map((item, index) => (
                    <div key={`${item.email || item.internId || index}`} className="border-b border-slate-100 px-3 py-2 text-xs last:border-b-0">
                      <strong>{item.internId || item.email || "Intern"}</strong>
                      <span className="ml-2 text-rose-700">{item.reason || item.error || "Not queued"}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${projectAssignMode === "all" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                  <input type="radio" name="projectAssignMode" value="all" checked={projectAssignMode === "all"} onChange={() => setProjectAssignMode("all")} />
                  <span><strong className="block text-sm text-slate-900">Assign ALL</strong><small className="mt-1 block text-xs text-slate-500">Assign each eligible registered intern in this group.</small></span>
                </label>
                <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${projectAssignMode === "selected" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                  <input type="radio" name="projectAssignMode" value="selected" checked={projectAssignMode === "selected"} onChange={() => setProjectAssignMode("selected")} />
                  <span><strong className="block text-sm text-slate-900">Assign selected</strong><small className="mt-1 block text-xs text-slate-500">Choose only the registered interns who should receive a project.</small></span>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Assigned date">
                  <input type="date" className="input w-full" value={projectAssignedDate} onChange={(event) => setProjectAssignedDate(event.target.value)} required />
                </Field>
                <Field label="Override duration (days) · optional">
                  <input type="number" min="1" max="3650" className="input w-full" value={projectDurationDays} onChange={(event) => setProjectDurationDays(event.target.value)} placeholder="Use each project's default duration" />
                </Field>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-600">Eligible registered interns</span>
                <strong className="text-slate-900">{projectEligibleInterns.length}</strong>
              </div>

              {projectEligibleLoading ? (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" role="status" aria-label="Loading registered interns">
                  <div className="mb-2 h-4 w-48 animate-pulse rounded bg-slate-200" />
                  {Array.from({ length: 5 }, (_, index) => (
                    <div key={index} className="flex items-center gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                      <span className="h-4 w-4 animate-pulse rounded bg-slate-200" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-3 w-40 max-w-full animate-pulse rounded bg-slate-200" />
                        <div className="h-2.5 w-56 max-w-full animate-pulse rounded bg-slate-100" />
                      </div>
                      <span className="h-6 w-24 animate-pulse rounded-full bg-emerald-50" />
                    </div>
                  ))}
                </div>
              ) : projectAssignMode === "selected" ? (
                <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                  {projectEligibleInterns.map((intern) => (
                    <label key={intern._id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-3 last:border-b-0 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={projectSelectedInternIds.includes(String(intern._id))}
                        onChange={(event) => setProjectSelectedInternIds((previous) => event.target.checked ? [...previous, String(intern._id)] : previous.filter((id) => id !== String(intern._id)))}
                      />
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-xs text-slate-900"><InternName name={intern.name || "Unnamed intern"} badge={intern.badge} /></strong>
                        <small className="block text-xs text-slate-500">{intern.internId || "—"} · {intern.email}</small>
                      </span>
                      <span className="max-w-36 truncate rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">{intern.domain || "Domain not set"}</span>
                    </label>
                  ))}
                  {!projectEligibleInterns.length ? <p className="p-4 text-sm text-slate-500">No registered interns are eligible in this group.</p> : null}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900">
                  <strong>{projectEligibleInterns.length} registered intern(s)</strong> will be considered. Each intern receives a project matching their own domain. Manually added placeholder records and incomplete registrations are excluded automatically.
                </div>
              )}
              <p className="text-xs leading-5 text-slate-500">Template variants rotate sequentially. Each initial project email is queued first; its four-hour reminder is scheduled only after the assignment email is successfully sent.</p>
            </div>
          )
        ) : null}
      </FullscreenModal>

      <FullscreenModal
        open={Boolean(addGroup)}
        title="Add intern manually"
        description={
          addGroup
            ? `Add an intern directly to ${addGroup.name}. Offer-letter verification is not required for this admin action.`
            : ""
        }
        size="large"
        onClose={() => !actionBusy && setAddGroup(null)}
      >
        {addGroup ? (
          <form onSubmit={submitAddIntern} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name">
                <input
                  className="input w-full"
                  required
                  minLength={2}
                  value={newIntern.name}
                  onChange={(event) => updateIntern("name", event.target.value)}
                  placeholder="Intern's full name"
                />
              </Field>

              <Field label="Email address">
                <input
                  className="input w-full"
                  required
                  type="email"
                  value={newIntern.email}
                  onChange={(event) =>
                    updateIntern("email", event.target.value)
                  }
                  placeholder="intern@example.com"
                />
              </Field>

              <Field label="Intern ID">
                <input
                  className="input w-full uppercase"
                  required
                  minLength={5}
                  maxLength={30}
                  value={newIntern.internId}
                  onChange={(event) =>
                    updateIntern("internId", event.target.value.toUpperCase())
                  }
                  placeholder="VLRINT2026..."
                />
              </Field>

              <Field label="Initial password">
                <input
                  className="input w-full"
                  required
                  minLength={8}
                  type="password"
                  value={newIntern.password}
                  onChange={(event) =>
                    updateIntern("password", event.target.value)
                  }
                  placeholder="Minimum 8 characters"
                />
              </Field>

              <Field label="Internship domain">
                <input
                  className="input w-full"
                  required
                  value={newIntern.domain}
                  onChange={(event) =>
                    updateIntern("domain", event.target.value)
                  }
                  placeholder="Frontend Development"
                />
              </Field>

              <Field label="WhatsApp number">
                <input
                  className="input w-full"
                  value={newIntern.whatsappNumber}
                  onChange={(event) =>
                    updateIntern("whatsappNumber", event.target.value)
                  }
                  placeholder="+91..."
                />
              </Field>

              <Field label="Gender (optional)">
                <select
                  className="select w-full"
                  value={newIntern.gender}
                  onChange={(event) =>
                    updateIntern("gender", event.target.value)
                  }
                >
                  <option value="">Not specified</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </Field>

              <Field label="Internship start date">
                <input
                  className="input w-full"
                  type="date"
                  value={newIntern.internshipStartDate}
                  onChange={(event) =>
                    updateIntern("internshipStartDate", event.target.value)
                  }
                />
              </Field>
            </div>

            <div className={styles.manualNotice}>
              <ShieldCheck size={17} />
              <p>
                This creates an active intern account directly in this group.
                The intern can sign in using the Intern ID and initial password.
                No offer letter or offer verification is performed.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={actionBusy}
                onClick={() => setAddGroup(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={actionBusy}
              >
                <UserPlus size={15} />
                {actionBusy ? "Adding intern…" : "Add intern to group"}
              </button>
            </div>
          </form>
        ) : null}
      </FullscreenModal>

      <FullscreenModal
        open={Boolean(terminationTarget)}
        title="Terminate internship access"
        description={
          terminationTarget
            ? `This will revoke dashboard access for ${terminationTarget.name}. Their account and attendance history will be retained.`
            : ""
        }
        size="medium"
        onClose={() => !actionBusy && setTerminationTarget(null)}
      >
        {terminationTarget ? (
          <form onSubmit={submitTermination} className="space-y-4">
            <div className={styles.terminationNotice}>
              <UserX size={19} />
              <p>
                The intern will no longer be able to access the dashboard.
                Admins may reinstate them within the permitted window.
              </p>
            </div>

            <Field label="Termination reason">
              <textarea
                className="textarea w-full"
                rows={4}
                required
                minLength={5}
                maxLength={1000}
                value={terminationReason}
                onChange={(event) => setTerminationReason(event.target.value)}
                placeholder="Explain why this internship access is being revoked..."
              />
            </Field>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={actionBusy}
                onClick={() => setTerminationTarget(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="btn btn-danger"
                disabled={actionBusy}
              >
                <UserX size={15} />
                {actionBusy ? "Revoking access…" : "Confirm termination"}
              </button>
            </div>
          </form>
        ) : null}
      </FullscreenModal>

      <FullscreenModal
        open={Boolean(editGroup)}
        title="Edit group details"
        description="Update this cohort without recreating it."
        size="medium"
        onClose={() => setEditGroup(null)}
      >
        {editGroup ? (
          <form onSubmit={saveGroup} className="space-y-4">
            <Field label="Group name">
              <input
                className="input w-full"
                required
                value={editGroup.name || ""}
                onChange={(event) =>
                  setEditGroup({ ...editGroup, name: event.target.value })
                }
              />
            </Field>

            <Field label="WhatsApp group code">
              <input
                className="input w-full"
                required
                value={editGroup.whatsappGroupCode || ""}
                onChange={(event) =>
                  setEditGroup({
                    ...editGroup,
                    whatsappGroupCode: event.target.value,
                  })
                }
              />
            </Field>

            <Field label="Description">
              <textarea
                className="textarea w-full"
                rows={3}
                value={editGroup.description || ""}
                onChange={(event) =>
                  setEditGroup({
                    ...editGroup,
                    description: event.target.value,
                  })
                }
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={
                  editGroup.status === "registration"
                    ? "Planned start date"
                    : "Actual start date"
                }
              >
                <input
                  className="input w-full"
                  type="date"
                  required={editGroup.status !== "registration"}
                  disabled={editGroup.status === "completed"}
                  value={
                    editGroup.status === "registration"
                      ? editGroup.plannedStartDate
                      : editGroup.actualStartDate
                  }
                  onChange={(event) =>
                    setEditGroup({
                      ...editGroup,
                      [editGroup.status === "registration"
                        ? "plannedStartDate"
                        : "actualStartDate"]: event.target.value,
                    })
                  }
                />
              </Field>

              <Field label="Duration (working days)">
                <input
                  className="input w-full"
                  type="number"
                  min="1"
                  max="365"
                  value={editGroup.durationDays || 28}
                  onChange={(event) =>
                    setEditGroup({
                      ...editGroup,
                      durationDays: event.target.value,
                    })
                  }
                />
              </Field>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditGroup(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={Boolean(busyLabel)}
              >
                <CheckCircle2 size={15} />
                Save changes
              </button>
            </div>
          </form>
        ) : null}
      </FullscreenModal>
    </div>
  );
}
