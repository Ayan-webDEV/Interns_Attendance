import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  CalendarCheck,
  Check,
  CheckCheck,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  Download,
  Edit3,
  ExternalLink,
  Gift,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Users,
  Wallet,
  X,
  AlertTriangle,
  Clock3,
  Send,
  UserRoundCog,
  Archive,
  CalendarClock,
  Menu,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import styles from "./AdminApp.module.css";
import { LegalFooter } from "../../components/legal/LegalPages.jsx";
import { api, apiUrl } from "../../lib/api.js";
import { dateToday } from "../../lib/session.js";
import { Field, Stat } from "../../components/ui/Primitives.jsx";
import { ActionOverlay, PageSkeleton } from "../../components/ui/Loading.jsx";
import WalletAdmin from "./WalletAdmin.jsx";
import AdminSidebar from "./components/AdminSidebar.jsx";

const NAV = [
  ["overview", "Overview", LayoutDashboard],
  ["groups", "Groups & invites", Users],
  ["interns", "Intern directory", ClipboardList],
  ["approvals", "Attendance approvals", ClipboardCheck],
  ["attendance", "Attendance reports", CalendarCheck],
  ["wallet", "InternCash ledger", Wallet],
  ["promos", "Promo codes", Gift],
  ["notifications", "Notifications", Bell],
  ["settings", "Attendance timings", CalendarClock],
];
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
const csvDownload = async (path, token, method = "GET") => {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const d = await response.json().catch(() => ({}));
    throw new Error(d.message || `Export failed (${response.status})`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const filename =
    disposition.match(/filename="?([^";]+)"?/i)?.[1] ||
    `VELOop-Archive-Latest-${dateToday()}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
function AdminApp({
  session,
  tab,
  setTab,
  notify,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const [overview, setOverview] = useState(null),
    [groups, setGroups] = useState([]),
    [interns, setInterns] = useState([]),
    [codes, setCodes] = useState([]),
    [attendance, setAttendance] = useState([]),
    [approvals, setApprovals] = useState([]),
    [notifications, setNotifications] = useState([]);
  const [query, setQuery] = useState(""),
    [selectedGroup, setSelectedGroup] = useState(""),
    [selectedDetail, setSelectedDetail] = useState(""),
    [groupMembers, setGroupMembers] = useState([]),
    [createdInvite, setCreatedInvite] = useState(""),
    [inviteGroup, setInviteGroup] = useState(""),
    [editGroup, setEditGroup] = useState(null),
    [groupForm, setGroupForm] = useState({
      name: "",
      description: "",
      whatsappGroupCode: "",
      plannedStartDate: "",
      durationDays: 28,
    });
  const [promoForm, setPromoForm] = useState({
    groupId: "",
    code: "",
    minReward: 5,
    maxReward: 20,
    maxRedemptions: 30,
    expiresAt: "",
  });
  const [noticeForm, setNoticeForm] = useState({
    title: "",
    message: "",
    targetGroupId: "all",
    link: "",
  });
  const [completionPassword, setCompletionPassword] = useState(""),
    [approvePassword, setApprovePassword] = useState(""),
    [completionGroup, setCompletionGroup] = useState(null);
  const [dateFrom, setDateFrom] = useState(""),
    [dateTo, setDateTo] = useState(""),
    [reportStatus, setReportStatus] = useState(""),
    [reportGroup, setReportGroup] = useState(""),
    [reportSession, setReportSession] = useState("");
  const [correction, setCorrection] = useState({
    internId: "",
    date: dateToday(),
    sessionNumber: 1,
    status: "approved",
    reason: "",
  });
  const [transfer, setTransfer] = useState({ internId: "", targetGroupId: "" });
  const [selectedApprovals, setSelectedApprovals] = useState([]),
    [approvalGroup, setApprovalGroup] = useState(""),
    [approvalSession, setApprovalSession] = useState("");
  const [scheduleForm, setScheduleForm] = useState({
    firstStart: "09:30",
    firstEnd: "12:30",
    secondStart: "13:00",
    secondEnd: "15:30",
    minimumSeconds: 50,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true),
    [refreshing, setRefreshing] = useState(false),
    [busyLabel, setBusyLabel] = useState(""),
    [error, setError] = useState("");
  const refresh = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const [o, g, i, p, a, n, w] = await Promise.all([
          api("/admin/overview", { token: session.token }),
          api("/groups", { token: session.token }),
          api("/admin/interns", { token: session.token }),
          api("/promo-codes", { token: session.token }),
          api("/attendance/admin/report", { token: session.token }),
          api("/notifications", { token: session.token }),
          api("/wallet/admin/transactions", { token: session.token }),
        ]);
        setOverview(o);
        setGroups(g.groups || []);
        setInterns(i.interns || []);
        setCodes(p.codes || []);
        setAttendance(a.records || []);
        setNotifications(n.notifications || []);
        setError("");
      } catch (e) {
        setError(e.message);
        notify(e.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session.token, notify],
  );
  useEffect(() => {
    refresh();
  }, [refresh]);
  const run = async (label, fn) => {
    setBusyLabel(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      notify(e.message || "Something went wrong.");
      setError(e.message);
    } finally {
      setBusyLabel("");
    }
  };
  const loadSchedule = useCallback(async () => {
    try {
      const d = await api("/admin/settings/attendance", {
        token: session.token,
      });
      setScheduleForm(d.settings);
    } catch (e) {
      notify(e.message);
    }
  }, [session.token, notify]);
  useEffect(() => {
    if (tab === "settings") loadSchedule();
  }, [tab, loadSchedule]);
  const saveSchedule = async (e) => {
    e.preventDefault();
    await run("Updating attendance timings…", async () => {
      const d = await api("/admin/settings/attendance", {
        token: session.token,
        method: "PATCH",
        body: JSON.stringify({
          ...scheduleForm,
          minimumSeconds: Number(scheduleForm.minimumSeconds),
        }),
      });
      setScheduleForm(d.settings);
      notify(d.message);
    });
  };
  const loadInterns = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await api(
        `/admin/interns?q=${encodeURIComponent(query)}${selectedGroup ? `&groupId=${selectedGroup}` : ""}`,
        { token: session.token },
      );
      setInterns(d.interns || []);
    } catch (e) {
      notify(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [query, selectedGroup, session.token, notify]);
  useEffect(() => {
    if (tab !== "interns") return;
    const t = setTimeout(loadInterns, 280);
    return () => clearTimeout(t);
  }, [tab, query, selectedGroup, loadInterns]);
  const loadReport = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (reportGroup) params.set("groupId", reportGroup);
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
      if (reportStatus) params.set("status", reportStatus);
      if (reportSession) params.set("sessionNumber", reportSession);
      const d = await api(`/attendance/admin/report?${params.toString()}`, {
        token: session.token,
      });
      setAttendance(d.records || []);
    } catch (e) {
      notify(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [
    reportGroup,
    dateFrom,
    dateTo,
    reportStatus,
    reportSession,
    session.token,
    notify,
  ]);
  useEffect(() => {
    if (tab !== "attendance") return;
    const t = setTimeout(loadReport, 250);
    return () => clearTimeout(t);
  }, [tab, loadReport]);
  const loadApprovals = useCallback(async () => {
    setRefreshing(true);
    try {
      const p = new URLSearchParams();
      if (approvalGroup) p.set("groupId", approvalGroup);
      if (approvalSession) p.set("sessionNumber", approvalSession);
      const d = await api(`/attendance/admin/approvals?${p}`, {
        token: session.token,
      });
      setApprovals(d.records || []);
      setSelectedApprovals([]);
    } catch (e) {
      notify(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [approvalGroup, approvalSession, session.token, notify]);
  useEffect(() => {
    if (tab !== "approvals") return;
    loadApprovals();
  }, [tab, loadApprovals]);
  const createGroup = async (e) => {
    e.preventDefault();
    await run("Creating secure group…", async () => {
      const d = await api("/groups", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({
          ...groupForm,
          durationDays: Number(groupForm.durationDays),
        }),
      });
      const invite = `${window.location.origin}/?invite=${d.inviteToken}`;
      setCreatedInvite(invite);
      setInviteGroup(d.group._id);
      setGroupForm({
        name: "",
        description: "",
        whatsappGroupCode: "",
        plannedStartDate: "",
        durationDays: 28,
      });
      notify(
        "Group created. Invitation link is saved securely and can be retrieved any time.",
      );
      await refresh(true);
    });
  };
  const getInvite = async (g) =>
    run("Retrieving invitation link…", async () => {
      const d = await api(`/groups/${g._id}/invite`, { token: session.token });
      setCreatedInvite(`${window.location.origin}/?invite=${d.inviteToken}`);
      setInviteGroup(g._id);
      notify("Current invitation link retrieved.");
    });
  const resetInvite = async (g) => {
    if (
      !window.confirm(
        `Reset the invitation for “${g.name}”? The previous link will stop working immediately.`,
      )
    )
      return;
    await run("Resetting invitation link…", async () => {
      const d = await api(`/groups/${g._id}/regenerate-invite`, {
        token: session.token,
        method: "POST",
        body: "{}",
      });
      setCreatedInvite(`${window.location.origin}/?invite=${d.inviteToken}`);
      setInviteGroup(g._id);
      notify("Invitation reset. The previous link is now invalid.");
      await refresh(true);
    });
  };
  const startGroup = async (g) => {
    const startDate = g.plannedStartDate
      ? inputDate(g.plannedStartDate)
      : dateToday();
    if (
      !window.confirm(
        `Start ${g.name} from ${fmtDate(startDate)} for ${g.durationDays || 28} days?`,
      )
    )
      return;
    await run("Starting internship group…", async () => {
      await api(`/groups/${g._id}/start`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ actualStartDate: startDate }),
      });
      notify(
        "Group started. Intern attendance is now enabled according to the schedule.",
      );
      await refresh(true);
    });
  };
  const saveGroup = async (e) => {
    e.preventDefault();
    if (!editGroup) return;
    await run("Saving group details…", async () => {
      await api(`/groups/${editGroup._id}`, {
        token: session.token,
        method: "PATCH",
        body: JSON.stringify({
          ...editGroup,
          durationDays: Number(editGroup.durationDays),
          plannedStartDate: editGroup.plannedStartDate || null,
          actualStartDate: editGroup.actualStartDate || null,
        }),
      });
      setEditGroup(null);
      notify("Group details updated.");
      await refresh(true);
    });
  };
  const requestCompletion = async (e) => {
    e.preventDefault();
    if (!completionGroup) return;
    await run("Submitting completion approval…", async () => {
      await api(`/groups/${completionGroup._id}/request-completion`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ password: completionPassword }),
      });
      setCompletionGroup(null);
      setCompletionPassword("");
      notify(
        "First approval saved. A different admin must approve completion.",
      );
      await refresh(true);
    });
  };
  const approveCompletion = async (e) => {
    e.preventDefault();
    if (!completionGroup) return;
    await run("Completing group and archiving records…", async () => {
      await api(`/groups/${completionGroup._id}/approve-completion`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ password: approvePassword }),
      });
      setCompletionGroup(null);
      setApprovePassword("");
      notify("Group completed. Preparing the updated archive download…");
      try {
        await csvDownload(
          `/groups/${completionGroup._id}/archive`,
          session.token,
          "POST",
        );
        notify(
          "Cumulative archive downloaded. The completed group is now archived and can be safely deleted when you choose.",
        );
      } catch (e) {
        notify(
          `Group completed, but archive download needs retry: ${e.message}`,
        );
      }
      await refresh(true);
    });
  };
  const deleteGroup = async (g) => {
    if (!g.archivedAt) {
      notify("Archive and download this group before deleting it.");
      return;
    }
    if (
      !window.confirm(
        `Permanently delete live records for “${g.name}”? The archive snapshot will be retained.`,
      )
    )
      return;
    await run("Deleting archived group records…", async () => {
      await api(`/groups/${g._id}`, { token: session.token, method: "DELETE" });
      notify("Live group records deleted. The archive remains available.");
      setSelectedDetail("");
      await refresh(true);
    });
  };
  const showDetails = async (g) => {
    await run("Loading group details…", async () => {
      const d = await api(`/groups/${g._id}/interns`, { token: session.token });
      setSelectedDetail(g._id);
      setGroupMembers(d.interns || []);
      setTab("groups");
    });
  };
  const createPromo = async (e) => {
    e.preventDefault();
    await run("Creating promo code…", async () => {
      await api("/promo-codes", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({
          ...promoForm,
          expiresAt: promoForm.expiresAt || undefined,
        }),
      });
      setPromoForm({
        groupId: "",
        code: "",
        minReward: 5,
        maxReward: 20,
        maxRedemptions: 30,
        expiresAt: "",
      });
      notify("Promo code created.");
      await refresh(true);
    });
  };
  const expirePromo = async (c) => {
    if (
      !window.confirm(
        `Expire ${c.code} now? No further redemptions will be accepted.`,
      )
    )
      return;
    await run("Expiring promo code…", async () => {
      await api(`/promo-codes/${c._id}/expire`, {
        token: session.token,
        method: "POST",
        body: "{}",
      });
      notify(`${c.code} has been expired.`);
      await refresh(true);
    });
  };
  const sendNotification = async (e) => {
    e.preventDefault();
    await run("Sending notification…", async () => {
      await api("/notifications", {
        token: session.token,
        method: "POST",
        body: JSON.stringify(noticeForm),
      });
      setNoticeForm({ title: "", message: "", targetGroupId: "all", link: "" });
      notify("Notification sent to the selected audience.");
      await refresh(true);
    });
  };
  const approveSelected = async (all = false) => {
    if (!all && !selectedApprovals.length) {
      notify("Select at least one attendance request.");
      return;
    }
    if (all && !approvalGroup) {
      notify("Choose a group before approving all requests.");
      return;
    }
    await run("Approving attendance and crediting InternCash…", async () => {
      const body = all
        ? {
            approveAll: true,
            groupId: approvalGroup,
            sessionNumber: approvalSession || undefined,
          }
        : { attendanceIds: selectedApprovals };
      const d = await api("/attendance/admin/approvals/approve", {
        token: session.token,
        method: "POST",
        body: JSON.stringify(body),
      });
      notify(d.message);
      await Promise.all([loadApprovals(), refresh(true)]);
    });
  };
  const rejectSelected = async () => {
    if (!selectedApprovals.length) {
      notify("Select at least one request to reject.");
      return;
    }
    const reason = window.prompt("Enter a short reason for rejection:");
    if (!reason?.trim()) return;
    await run("Updating attendance requests…", async () => {
      const d = await api("/attendance/admin/approvals/reject", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ attendanceIds: selectedApprovals, reason }),
      });
      notify(d.message);
      await loadApprovals();
    });
  };
  const correctAttendance = async (e) => {
    e.preventDefault();
    await run("Saving attendance correction…", async () => {
      await api("/attendance/admin/correct", {
        token: session.token,
        method: "POST",
        body: JSON.stringify({ ...correction }),
      });
      notify("Attendance correction saved.");
      await loadReport();
    });
  };
  const transferIntern = async (e) => {
    e.preventDefault();
    await run("Transferring intern…", async () => {
      const d = await api(`/groups/${transfer.targetGroupId}/transfer-intern`, {
        token: session.token,
        method: "POST",
        body: JSON.stringify(transfer),
      });
      notify(d.message);
      setTransfer({ internId: "", targetGroupId: "" });
      await refresh(true);
    });
  };
  const exportAttendance = () => {
    const rows = [
      [
        "Date",
        "Session",
        "Intern ID",
        "Name",
        "Email",
        "Group",
        "Status",
        "Marked at",
        "Approved at",
        "Reward IC",
        "Reason",
      ],
      ...attendance.map((a) =>
        [
          a.dateKey,
          a.sessionNumber,
          a.intern?.internId,
          a.intern?.name,
          a.intern?.email,
          a.intern?.group?.name,
          a.status,
          a.markedAt,
          a.approvedAt,
          a.rewardAmount,
          a.rejectionReason || a.correctionReason,
        ].map((x) => `"${String(x ?? "").replaceAll('"', '""')}"`),
      ),
    ];
    const blob = new Blob(
      ["\uFEFF" + rows.map((r) => r.join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VELOop-Attendance-Report-${dateToday()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const chartData = useMemo(() => {
    const days = {};
    for (const a of attendance) {
      const key = a.dateKey;
      days[key] ??= { date: key, approved: 0, pending: 0 };
      if (["approved", "admin_corrected_present"].includes(a.status))
        days[key].approved++;
      if (a.status === "pending") days[key].pending++;
    }
    return Object.values(days)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [attendance]);
  const nav = (
    <AdminSidebar
      activeTab={tab}
      onNavigate={(id) => { setTab(id); setMobileMenuOpen(false); }}
      pendingApprovals={approvals.length}
      className="nav-list"
    />
  );
  if (loading && !overview) return <PageSkeleton rows={6} />;
  return (
    <>
      <div className={styles.mobileTopbar}>
        <button
          type="button"
          className={styles.hamburger}
          aria-label={mobileMenuOpen ? "Close admin menu" : "Open admin menu"}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <div className={styles.mobileBrand}>
          <strong>VELOop Admin</strong>
          <span>{NAV.find(([id]) => id === tab)?.[1] || "Workspace"}</span>
        </div>
        <button type="button" className={styles.mobileRefresh} onClick={() => refresh(true)} aria-label="Refresh dashboard">
          <RefreshCw size={18} className={refreshing ? "spin" : ""} />
        </button>
      </div>
      {mobileMenuOpen && <button aria-label="Close navigation overlay" className={styles.mobileBackdrop} onClick={() => setMobileMenuOpen(false)} />}
      <div className={styles.dashboard}>
        <aside className={`${styles.sidebar} ${mobileMenuOpen ? styles.sidebarOpen : ""}`}>
          <div className="sidebar-label">WORKSPACE</div>
          {nav}
          <div className="sidebar-note">
            <ShieldCheck
              size={18}
              style={{ color: "var(--accent)", marginBottom: 8 }}
            />
            <b
              style={{
                display: "block",
                color: "var(--text)",
                marginBottom: 5,
              }}
            >
              Secure admin workspace
            </b>
            Attendance counts only after approval. Group archives must be saved
            before live records can be deleted.
          </div>
        </aside>

        <div className={styles.workspace}>
          <main className={styles.pageContent}>
            {tab === "overview" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">ADMIN WORKSPACE</div>
                    <h1>Good to see you, {session.user.name.split(" ")[0]}.</h1>
                    <p>
                      Keep cohorts, attendance approvals and rewards running
                      smoothly from one place.
                    </p>
                  </div>
                  <div className="page-actions">
                    <button
                      className="btn btn-secondary"
                      onClick={() => refresh(true)}
                    >
                      <RefreshCw
                        size={15}
                        className={refreshing ? "spin" : ""}
                      />{" "}
                      Refresh
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={onToggleTheme}
                    >
                      {theme === "dark" ? (
                        <Sun size={15} />
                      ) : (
                        <Moon size={15} />
                      )}{" "}
                      {theme === "dark" ? "Light theme" : "Dark theme"}
                    </button>
                  </div>
                </div>
                <div className="stats-grid">
                  <Stat
                    label="Total interns"
                    value={overview?.totalInterns ?? 0}
                    icon={<Users size={17} />}
                    sub="Registered intern accounts"
                  />
                  <Stat
                    label="Internship groups"
                    value={overview?.groups ?? 0}
                    icon={<Activity size={17} />}
                    sub="Across all cohorts"
                  />
                  <Stat
                    label="Active groups"
                    value={overview?.activeGroups ?? 0}
                    icon={<CalendarCheck size={17} />}
                    sub="Currently running"
                  />
                  <Stat
                    label="Pending attendance"
                    value={approvals.length}
                    icon={<ClipboardCheck size={17} />}
                    sub="Awaiting admin approval"
                  />
                </div>
                <div className="grid-2">
                  <section className="panel">
                    <div className="panel-header">
                      <div>
                        <h2>Attendance activity</h2>
                        <p>
                          Recent requests based on selected filters in reports.
                        </p>
                      </div>
                      <button
                        className="btn btn-secondary btn-small"
                        onClick={() => setTab("attendance")}
                      >
                        View reports <ChevronRight size={14} />
                      </button>
                    </div>
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                          />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 9, fill: "var(--muted)" }}
                            tickFormatter={(x) => x.slice(5)}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 10, fill: "var(--muted)" }}
                          />
                          <Tooltip />
                          <Bar
                            dataKey="approved"
                            name="Approved sessions"
                            fill="#20a57e"
                            radius={[5, 5, 0, 0]}
                          />
                          <Bar
                            dataKey="pending"
                            name="Pending requests"
                            fill="#e6b74e"
                            radius={[5, 5, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-header">
                      <div>
                        <h2>Quick actions</h2>
                        <p>Common admin tasks, one click away.</p>
                      </div>
                    </div>
                    <div className="grid-2">
                      <button
                        className="btn btn-secondary"
                        onClick={() => setTab("groups")}
                      >
                        <Users size={16} /> Manage groups
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() => setTab("approvals")}
                      >
                        <ClipboardCheck size={16} /> Review attendance
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() => setTab("notifications")}
                      >
                        <Bell size={16} /> Send notice
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() => setTab("promos")}
                      >
                        <Gift size={16} /> Create promo
                      </button>
                    </div>
                    <div className="notice" style={{ marginTop: 16 }}>
                      Two different authorized admin accounts are required to
                      complete a group. The cumulative archive is updated when a
                      group is archived.
                    </div>
                  </section>
                </div>
              </>
            )}
            {tab === "groups" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">COHORT MANAGEMENT</div>
                    <h1>Groups & invitations</h1>
                    <p>
                      Create a cohort, manage its link, choose the internship
                      duration and review every group's members.
                    </p>
                  </div>
                  <div className="page-actions">
                    <button
                      className="btn btn-secondary"
                      onClick={() =>
                        csvDownload(
                          "/groups/admin/archive/download",
                          session.token,
                        )
                          .then(() => notify("Cumulative archive downloaded."))
                          .catch((e) => notify(e.message))
                      }
                    >
                      <Download size={15} /> Download cumulative archive
                    </button>
                  </div>
                </div>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Create a group</h2>
                      <p>All fields can be corrected later from Edit group.</p>
                    </div>
                    <span className="badge">New cohort</span>
                  </div>
                  <form onSubmit={createGroup}>
                    <div className="grid-2">
                      <Field label="Group name">
                        <input
                          className="input"
                          required
                          minLength="3"
                          value={groupForm.name}
                          onChange={(e) =>
                            setGroupForm({ ...groupForm, name: e.target.value })
                          }
                          placeholder="VELoop Rewards Internship · Cohort 04"
                        />
                      </Field>
                      <Field label="WhatsApp group code">
                        <input
                          className="input"
                          required
                          value={groupForm.whatsappGroupCode}
                          onChange={(e) =>
                            setGroupForm({
                              ...groupForm,
                              whatsappGroupCode: e.target.value,
                            })
                          }
                          placeholder="Code from WhatsApp group description"
                        />
                      </Field>
                    </div>
                    <Field label="Description">
                      <textarea
                        className="textarea"
                        value={groupForm.description}
                        onChange={(e) =>
                          setGroupForm({
                            ...groupForm,
                            description: e.target.value,
                          })
                        }
                        placeholder="Short, helpful description of this cohort"
                      />
                    </Field>
                    <div className="grid-2">
                      <Field label="Planned start date">
                        <input
                          className="input"
                          type="date"
                          value={groupForm.plannedStartDate}
                          onChange={(e) =>
                            setGroupForm({
                              ...groupForm,
                              plannedStartDate: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Internship duration (days)">
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="365"
                          required
                          value={groupForm.durationDays}
                          onChange={(e) =>
                            setGroupForm({
                              ...groupForm,
                              durationDays: e.target.value,
                            })
                          }
                        />
                      </Field>
                    </div>
                    <button className="btn btn-primary" disabled={!!busyLabel}>
                      <Users size={16} /> Create group & invitation
                    </button>
                  </form>
                  {createdInvite && (
                    <div className="notice success" style={{ marginTop: 16 }}>
                      <div className="split">
                        <b>Current invitation link</b>
                        <button
                          className="icon-button"
                          onClick={() => {
                            setCreatedInvite("");
                            setInviteGroup("");
                          }}
                          aria-label="Hide link"
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <p
                        style={{ wordBreak: "break-all", color: "var(--text)" }}
                      >
                        {createdInvite}
                      </p>
                      <div className="inline-actions">
                        <button
                          className="btn btn-primary btn-small"
                          onClick={() =>
                            navigator.clipboard
                              .writeText(createdInvite)
                              .then(() => notify("Invitation link copied."))
                          }
                        >
                          <Link2 size={14} /> Copy link
                        </button>
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() => {
                            const g = groups.find((x) => x._id === inviteGroup);
                            if (g) resetInvite(g);
                          }}
                        >
                          Reset link
                        </button>
                      </div>
                      <p className="small">
                        Resetting invalidates the previous link immediately.
                        Save the latest link in your admin records.
                      </p>
                    </div>
                  )}
                </section>
                <div className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>All groups</h2>
                      <p>
                        Every group keeps its current invitation available to
                        admins.
                      </p>
                    </div>
                    <span className="badge">{groups.length} cohorts</span>
                  </div>
                  {groups.length ? (
                    <div className="group-grid">
                      {groups.map((g) => (
                        <article className="group-card" key={g._id}>
                          <div className="group-card-top">
                            <div>
                              <h3>{g.name}</h3>
                              <p>
                                {g.description || "No description added yet."}
                              </p>
                            </div>
                            <span
                              className={`badge ${g.status === "active" ? "badge-green" : g.status === "completed" ? "badge-purple" : g.status === "completion_pending" ? "badge-yellow" : ""}`}
                            >
                              {g.status.replaceAll("_", " ")}
                            </span>
                          </div>
                          <div className="group-meta">
                            <div>
                              <span>Members</span>
                              <b>{g.internCount ?? "—"} interns</b>
                            </div>
                            <div>
                              <span>Duration</span>
                              <b>{g.durationDays || 28} days</b>
                            </div>
                            <div>
                              <span>Start date</span>
                              <b>
                                {fmtDate(
                                  g.actualStartDate || g.plannedStartDate,
                                )}
                              </b>
                            </div>
                            <div>
                              <span>End date</span>
                              <b>{fmtDate(g.actualEndDate)}</b>
                            </div>
                          </div>
                          <div className="inline-actions">
                            <button
                              className="btn btn-secondary btn-small"
                              disabled={g.status === "completed"}
                              onClick={() => getInvite(g)}
                            >
                              <Link2 size={13} /> Get link
                            </button>
                            <button
                              className="btn btn-secondary btn-small"
                              disabled={g.status === "completed"}
                              onClick={() => resetInvite(g)}
                            >
                              <RefreshCw size={13} /> Reset link
                            </button>
                            <button
                              className="btn btn-secondary btn-small"
                              onClick={() => showDetails(g)}
                            >
                              <Users size={13} /> View details
                            </button>
                            <button
                              className="btn btn-secondary btn-small"
                              onClick={() =>
                                setEditGroup({
                                  ...g,
                                  plannedStartDate: inputDate(
                                    g.plannedStartDate,
                                  ),
                                  actualStartDate: inputDate(g.actualStartDate),
                                  durationDays: g.durationDays || 28,
                                })
                              }
                            >
                              <Edit3 size={13} /> Edit
                            </button>
                            {g.status === "registration" && (
                              <button
                                className="btn btn-primary btn-small"
                                onClick={() => startGroup(g)}
                              >
                                Start
                              </button>
                            )}
                            {g.status === "active" && (
                              <button
                                className="btn btn-danger btn-small"
                                onClick={() => {
                                  setCompletionGroup(g);
                                  setCompletionPassword("");
                                }}
                              >
                                Complete…
                              </button>
                            )}
                            {g.status === "completion_pending" && (
                              <button
                                className="btn btn-secondary btn-small"
                                onClick={() => {
                                  setCompletionGroup(g);
                                  setApprovePassword("");
                                }}
                              >
                                Second approval
                              </button>
                            )}
                            {g.status === "completed" && (
                              <button
                                className="btn btn-secondary btn-small"
                                onClick={() =>
                                  csvDownload(
                                    `/groups/${g._id}/archive`,
                                    session.token,
                                    "POST",
                                  )
                                    .then(() => {
                                      notify(
                                        "Updated cumulative archive downloaded.",
                                      );
                                      refresh(true);
                                    })
                                    .catch((e) => notify(e.message))
                                }
                              >
                                <Archive size={13} />{" "}
                                {g.archivedAt
                                  ? "Update archive"
                                  : "Archive & download"}
                              </button>
                            )}
                            {g.status === "completed" && g.archivedAt && (
                              <button
                                className="btn btn-danger btn-small"
                                onClick={() => deleteGroup(g)}
                              >
                                <Trash2 size={13} /> Delete live data
                              </button>
                            )}
                          </div>
                          {g.archivedAt && (
                            <p className="small" style={{ marginTop: 10 }}>
                              Archived {fmtDate(g.archivedAt)} · Live data
                              deletion is available.
                            </p>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty">
                      No groups yet. Create your first internship cohort above.
                    </div>
                  )}
                </div>
                {selectedDetail && (
                  <section className="panel">
                    <div className="panel-header">
                      <div>
                        <h2>Group details & members</h2>
                        <p>
                          {groups.find((g) => g._id === selectedDetail)?.name}
                        </p>
                      </div>
                      <button
                        className="btn btn-secondary btn-small"
                        onClick={() => setSelectedDetail("")}
                      >
                        <X size={14} /> Close details
                      </button>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Intern</th>
                            <th>Intern ID</th>
                            <th>WhatsApp</th>
                            <th>Domain</th>
                            <th>Joined</th>
                            <th>InternCash</th>
                          </tr>
                        </thead>
                        <tbody>
                          {groupMembers.map((i) => (
                            <tr key={i._id}>
                              <td>
                                <b>{i.name}</b>
                                <div className="muted small">{i.email}</div>
                              </td>
                              <td>{i.internId}</td>
                              <td>{i.whatsappNumber || "—"}</td>
                              <td>{i.domain || "—"}</td>
                              <td>{fmtDate(i.createdAt)}</td>
                              <td>{i.internCashBalance} IC</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {!groupMembers.length && (
                        <div className="empty">
                          No interns have joined this group yet.
                        </div>
                      )}
                    </div>
                  </section>
                )}
                {editGroup && (
                  <div className="legal-backdrop">
                    <section
                      className="legal-modal"
                      style={{
                        maxWidth: 620,
                        height: "auto",
                        maxHeight: "90vh",
                      }}
                    >
                      <header className="legal-header">
                        <div>
                          <b>Edit group details</b>
                          <p className="muted small">
                            Correct mistakes without recreating the cohort.
                          </p>
                        </div>
                        <button
                          className="icon-button"
                          onClick={() => setEditGroup(null)}
                        >
                          <X />
                        </button>
                      </header>
                      <form className="legal-content" onSubmit={saveGroup}>
                        <Field label="Group name">
                          <input
                            className="input"
                            required
                            value={editGroup.name || ""}
                            onChange={(e) =>
                              setEditGroup({
                                ...editGroup,
                                name: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="WhatsApp group code">
                          <input
                            className="input"
                            required
                            value={editGroup.whatsappGroupCode || ""}
                            onChange={(e) =>
                              setEditGroup({
                                ...editGroup,
                                whatsappGroupCode: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Description">
                          <textarea
                            className="textarea"
                            value={editGroup.description || ""}
                            onChange={(e) =>
                              setEditGroup({
                                ...editGroup,
                                description: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <div className="grid-2">
                          <Field
                            label={
                              editGroup.status === "registration"
                                ? "Planned start date"
                                : "Actual start date"
                            }
                          >
                            <input
                              className="input"
                              type="date"
                              required={editGroup.status !== "registration"}
                              disabled={editGroup.status === "completed"}
                              value={
                                editGroup.status === "registration"
                                  ? editGroup.plannedStartDate
                                  : editGroup.actualStartDate
                              }
                              onChange={(e) =>
                                setEditGroup({
                                  ...editGroup,
                                  [editGroup.status === "registration"
                                    ? "plannedStartDate"
                                    : "actualStartDate"]: e.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label="Duration (days)">
                            <input
                              className="input"
                              type="number"
                              min="1"
                              max="365"
                              value={editGroup.durationDays || 28}
                              onChange={(e) =>
                                setEditGroup({
                                  ...editGroup,
                                  durationDays: e.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>
                        <div className="inline-actions">
                          <button
                            className="btn btn-primary"
                            disabled={!!busyLabel}
                          >
                            Save group details
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setEditGroup(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    </section>
                  </div>
                )}
              </>
            )}
            {tab === "interns" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">PEOPLE</div>
                    <h1>Intern directory</h1>
                    <p>
                      Search is automatic and group filters update immediately.
                    </p>
                  </div>
                  <button
                    className={`btn btn-secondary ${refreshing ? "is-refreshing" : ""}`}
                    onClick={() => loadInterns()}
                  >
                    <RefreshCw size={15} /> Refresh results
                  </button>
                </div>
                <section className="panel">
                  <div className="grid-2">
                    <Field label="Search intern">
                      <div className="input-with-icon">
                        <Search size={16} />
                        <input
                          className="input"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Name, email, ID, WhatsApp or domain"
                        />
                      </div>
                    </Field>
                    <Field label="Filter by group">
                      <select
                        className="select"
                        value={selectedGroup}
                        onChange={(e) => setSelectedGroup(e.target.value)}
                      >
                        <option value="">All groups</option>
                        {groups.map((g) => (
                          <option key={g._id} value={g._id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Intern</th>
                          <th>Intern ID</th>
                          <th>WhatsApp</th>
                          <th>Start date</th>
                          <th>Domain</th>
                          <th>Group</th>
                          <th>InternCash</th>
                        </tr>
                      </thead>
                      <tbody>
                        {interns.map((i) => (
                          <tr key={i._id}>
                            <td>
                              <b>{i.name}</b>
                              <div className="muted small">{i.email}</div>
                            </td>
                            <td>{i.internId}</td>
                            <td>{i.whatsappNumber || "—"}</td>
                            <td>{fmtDate(i.internshipStartDate)}</td>
                            <td>{i.domain || "—"}</td>
                            <td>{i.group?.name || "—"}</td>
                            <td>
                              <b>{i.internCashBalance} IC</b>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!interns.length && (
                      <div className="empty">No matching interns.</div>
                    )}
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Transfer an intern</h2>
                      <p>
                        Moves the intern to a different non-completed group.
                      </p>
                    </div>
                    <UserRoundCog size={20} />
                  </div>
                  <form onSubmit={transferIntern}>
                    <div className="grid-2">
                      <Field label="Intern ID or account ID">
                        <input
                          className="input"
                          required
                          value={transfer.internId}
                          onChange={(e) =>
                            setTransfer({
                              ...transfer,
                              internId: e.target.value,
                            })
                          }
                          placeholder="VLRINT…"
                        />
                      </Field>
                      <Field label="Destination group">
                        <select
                          className="select"
                          required
                          value={transfer.targetGroupId}
                          onChange={(e) =>
                            setTransfer({
                              ...transfer,
                              targetGroupId: e.target.value,
                            })
                          }
                        >
                          <option value="">Choose destination</option>
                          {groups
                            .filter((g) => g.status !== "completed")
                            .map((g) => (
                              <option value={g._id} key={g._id}>
                                {g.name}
                              </option>
                            ))}
                        </select>
                      </Field>
                    </div>
                    <button className="btn btn-primary">Transfer intern</button>
                  </form>
                  <p className="policy-disclaimer">
                    Transfer changes the intern’s current group assignment;
                    existing attendance and wallet history remains in the
                    original records for audit purposes.
                  </p>
                </section>
              </>
            )}
            {tab === "approvals" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">ATTENDANCE CONTROL</div>
                    <h1>Attendance approvals</h1>
                    <p>
                      Only approved attendance counts. First session earns 1 IC;
                      re-attendance earns 3 IC.
                    </p>
                  </div>
                  <button
                    className={`btn btn-secondary ${refreshing ? "is-refreshing" : ""}`}
                    onClick={loadApprovals}
                  >
                    <RefreshCw size={15} /> Refresh queue
                  </button>
                </div>
                <section className="panel">
                  <div className="grid-2">
                    <Field label="Group">
                      <select
                        className="select"
                        value={approvalGroup}
                        onChange={(e) => setApprovalGroup(e.target.value)}
                      >
                        <option value="">All groups</option>
                        {groups.map((g) => (
                          <option key={g._id} value={g._id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Session">
                      <select
                        className="select"
                        value={approvalSession}
                        onChange={(e) => setApprovalSession(e.target.value)}
                      >
                        <option value="">Both sessions</option>
                        <option value="1">First attendance · 9:30–12:30</option>
                        <option value="2">Re-attendance · 1:00–3:30</option>
                      </select>
                    </Field>
                  </div>
                  <div className="split" style={{ marginBottom: 14 }}>
                    <div className="inline-actions">
                      <label className="checkbox-line">
                        <input
                          type="checkbox"
                          checked={
                            approvals.length > 0 &&
                            selectedApprovals.length === approvals.length
                          }
                          onChange={(e) =>
                            setSelectedApprovals(
                              e.target.checked
                                ? approvals.map((a) => a._id)
                                : [],
                            )
                          }
                        />{" "}
                        Select all shown
                      </label>
                      <span className="badge">{approvals.length} pending</span>
                    </div>
                    <div className="inline-actions">
                      <button
                        className="btn btn-primary btn-small"
                        onClick={() => approveSelected(false)}
                      >
                        <Check size={14} /> Approve selected
                      </button>
                      <button
                        className="btn btn-secondary btn-small"
                        onClick={() => approveSelected(true)}
                        disabled={!approvalGroup}
                      >
                        <CheckCheck size={14} /> Approve all in group
                      </button>
                      <button
                        className="btn btn-danger btn-small"
                        onClick={rejectSelected}
                      >
                        Reject selected
                      </button>
                    </div>
                  </div>
                  {approvals.map((a) => (
                    <div className="approval-row" key={a._id}>
                      <input
                        type="checkbox"
                        checked={selectedApprovals.includes(a._id)}
                        onChange={(e) =>
                          setSelectedApprovals((old) =>
                            e.target.checked
                              ? [...old, a._id]
                              : old.filter((x) => x !== a._id),
                          )
                        }
                      />
                      <div>
                        <b>{a.intern?.name || "Unknown intern"}</b>
                        <div className="muted small">
                          {a.intern?.internId} · {a.intern?.email}
                        </div>
                        <div
                          className="inline-actions"
                          style={{ marginTop: 8 }}
                        >
                          <span className="badge">
                            {a.group?.name || "Group"}
                          </span>
                          <span className="badge">
                            Session {a.sessionNumber}
                          </span>
                          <span className="badge">{a.dateKey}</span>
                          <span className="badge">
                            {new Date(a.markedAt).toLocaleTimeString("en-IN")}
                          </span>
                          <span
                            className={`badge ${a.sessionNumber === 1 ? "badge-green" : "badge-purple"}`}
                          >
                            +{a.sessionNumber === 1 ? 1 : 3} IC on approval
                          </span>
                        </div>
                      </div>
                      <div className="approval-actions">
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() =>
                            setSelectedApprovals((old) =>
                              old.includes(a._id)
                                ? old.filter((x) => x !== a._id)
                                : [...old, a._id],
                            )
                          }
                        >
                          {selectedApprovals.includes(a._id)
                            ? "Selected"
                            : "Select"}
                        </button>
                      </div>
                    </div>
                  ))}
                  {!approvals.length && (
                    <div className="empty">
                      <ClipboardCheck
                        size={28}
                        style={{ margin: "0 auto 10px", opacity: 0.4 }}
                      />
                      <b>No pending requests</b>
                      <p>
                        New attendance requests will appear here for approval.
                      </p>
                    </div>
                  )}
                </section>
              </>
            )}
            {tab === "attendance" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">REPORTING</div>
                    <h1>Attendance reports</h1>
                    <p>
                      Filter by group, date range, status and session. Changes
                      apply automatically.
                    </p>
                  </div>
                  <div className="page-actions">
                    <button
                      className="btn btn-secondary"
                      onClick={exportAttendance}
                    >
                      <Download size={15} /> Export filtered CSV
                    </button>
                  </div>
                </div>
                <section className="panel">
                  <div className="grid-3">
                    <Field label="Group">
                      <select
                        className="select"
                        value={reportGroup}
                        onChange={(e) => setReportGroup(e.target.value)}
                      >
                        <option value="">All groups</option>
                        {groups.map((g) => (
                          <option value={g._id} key={g._id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="From date">
                      <input
                        className="input"
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                      />
                    </Field>
                    <Field label="To date">
                      <input
                        className="input"
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                      />
                    </Field>
                    <Field label="Status">
                      <select
                        className="select"
                        value={reportStatus}
                        onChange={(e) => setReportStatus(e.target.value)}
                      >
                        <option value="">All statuses</option>
                        {[
                          "pending",
                          "approved",
                          "rejected",
                          "admin_corrected_present",
                          "admin_corrected_absent",
                        ].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Session">
                      <select
                        className="select"
                        value={reportSession}
                        onChange={(e) => setReportSession(e.target.value)}
                      >
                        <option value="">Both sessions</option>
                        <option value="1">First</option>
                        <option value="2">Re-attendance</option>
                      </select>
                    </Field>
                    <div className="field">
                      <label>Refresh report</label>
                      <button
                        className={`btn btn-secondary ${refreshing ? "is-refreshing" : ""}`}
                        onClick={loadReport}
                      >
                        <RefreshCw size={15} /> Refresh
                      </button>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Intern</th>
                          <th>Intern ID</th>
                          <th>Group</th>
                          <th>Session</th>
                          <th>Status</th>
                          <th>Marked</th>
                          <th>Reward</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendance.map((a) => (
                          <tr key={a._id}>
                            <td>{a.dateKey}</td>
                            <td>
                              <b>{a.intern?.name || "—"}</b>
                              <div className="muted small">
                                {a.intern?.email}
                              </div>
                            </td>
                            <td>{a.intern?.internId || "—"}</td>
                            <td>{a.intern?.group?.name || "—"}</td>
                            <td>{a.sessionNumber}</td>
                            <td>
                              <span
                                className={`badge ${a.status === "approved" || a.status === "admin_corrected_present" ? "badge-green" : a.status === "pending" ? "badge-yellow" : "badge-red"}`}
                              >
                                {a.status.replaceAll("_", " ")}
                              </span>
                            </td>
                            <td>
                              {a.markedAt
                                ? new Date(a.markedAt).toLocaleString("en-IN")
                                : "—"}
                            </td>
                            <td>
                              {a.rewardIssued
                                ? `+${a.rewardAmount || 0} IC`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!attendance.length && (
                      <div className="empty">
                        No records match these filters.
                      </div>
                    )}
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Correct an attendance record</h2>
                      <p>
                        Corrections are recorded with the admin identity and a
                        reason.
                      </p>
                    </div>
                    <AlertTriangle size={20} />
                  </div>
                  <form onSubmit={correctAttendance}>
                    <div className="grid-3">
                      <Field label="Intern ID">
                        <input
                          className="input"
                          required
                          value={correction.internId}
                          onChange={(e) =>
                            setCorrection({
                              ...correction,
                              internId: e.target.value,
                            })
                          }
                          placeholder="VLRINT…"
                        />
                      </Field>
                      <Field label="Attendance date">
                        <input
                          className="input"
                          type="date"
                          required
                          value={correction.date}
                          onChange={(e) =>
                            setCorrection({
                              ...correction,
                              date: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Session">
                        <select
                          className="select"
                          value={correction.sessionNumber}
                          onChange={(e) =>
                            setCorrection({
                              ...correction,
                              sessionNumber: Number(e.target.value),
                            })
                          }
                        >
                          <option value={1}>First</option>
                          <option value={2}>Re-attendance</option>
                        </select>
                      </Field>
                      <Field label="Correct status">
                        <select
                          className="select"
                          value={correction.status}
                          onChange={(e) =>
                            setCorrection({
                              ...correction,
                              status: e.target.value,
                            })
                          }
                        >
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                          <option value="admin_corrected_absent">
                            Corrected absent
                          </option>
                        </select>
                      </Field>
                      <div className="field" style={{ gridColumn: "span 2" }}>
                        <Field label="Reason">
                          <input
                            className="input"
                            required
                            value={correction.reason}
                            onChange={(e) =>
                              setCorrection({
                                ...correction,
                                reason: e.target.value,
                              })
                            }
                            placeholder="Explain why this correction is required"
                          />
                        </Field>
                      </div>
                    </div>
                    <button className="btn btn-primary">Save correction</button>
                  </form>
                </section>
              </>
            )}
            {tab === "wallet" && (
              <WalletAdmin session={session} groups={groups} notify={notify} />
            )}
            {tab === "promos" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">REWARD CAMPAIGNS</div>
                    <h1>Promo codes</h1>
                    <p>
                      Group-specific rewards with limits. You can expire any
                      code immediately.
                    </p>
                  </div>
                </div>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Create a promo code</h2>
                      <p>Rewards are credited as InternCash only.</p>
                    </div>
                    <Gift size={20} />
                  </div>
                  <form onSubmit={createPromo}>
                    <Field label="Target group">
                      <select
                        className="select"
                        required
                        value={promoForm.groupId}
                        onChange={(e) =>
                          setPromoForm({
                            ...promoForm,
                            groupId: e.target.value,
                          })
                        }
                      >
                        <option value="">Choose a group</option>
                        {groups
                          .filter((g) => g.status !== "completed")
                          .map((g) => (
                            <option key={g._id} value={g._id}>
                              {g.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <div className="grid-3">
                      <Field label="Minimum reward (IC)">
                        <input
                          className="input"
                          type="number"
                          min="1"
                          required
                          value={promoForm.minReward}
                          onChange={(e) =>
                            setPromoForm({
                              ...promoForm,
                              minReward: Number(e.target.value),
                            })
                          }
                        />
                      </Field>
                      <Field label="Maximum reward (IC)">
                        <input
                          className="input"
                          type="number"
                          min={promoForm.minReward}
                          required
                          value={promoForm.maxReward}
                          onChange={(e) =>
                            setPromoForm({
                              ...promoForm,
                              maxReward: Number(e.target.value),
                            })
                          }
                        />
                      </Field>
                      <Field label="Redemption cap">
                        <input
                          className="input"
                          type="number"
                          min="1"
                          required
                          value={promoForm.maxRedemptions}
                          onChange={(e) =>
                            setPromoForm({
                              ...promoForm,
                              maxRedemptions: Number(e.target.value),
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="grid-2">
                      <Field label="Custom code (optional)">
                        <input
                          className="input"
                          value={promoForm.code}
                          onChange={(e) =>
                            setPromoForm({
                              ...promoForm,
                              code: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="WELCOME-COHORT"
                        />
                      </Field>
                      <Field label="Expiry date (optional)">
                        <input
                          className="input"
                          type="datetime-local"
                          value={promoForm.expiresAt}
                          onChange={(e) =>
                            setPromoForm({
                              ...promoForm,
                              expiresAt: e.target.value
                                ? new Date(e.target.value).toISOString()
                                : "",
                            })
                          }
                        />
                      </Field>
                    </div>
                    <button className="btn btn-primary">
                      <Gift size={15} /> Create promo code
                    </button>
                  </form>
                </section>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Created promo codes</h2>
                      <p>Expired codes cannot be redeemed.</p>
                    </div>
                    <span className="badge">{codes.length} total</span>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Group</th>
                          <th>Reward range</th>
                          <th>Redemptions</th>
                          <th>Expiry</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {codes.map((c) => (
                          <tr key={c._id}>
                            <td>
                              <b>{c.code}</b>
                              <button
                                className="btn btn-ghost btn-small"
                                onClick={() =>
                                  navigator.clipboard
                                    .writeText(c.code)
                                    .then(() => notify("Promo code copied."))
                                }
                              >
                                Copy
                              </button>
                            </td>
                            <td>{c.group?.name || "—"}</td>
                            <td>
                              {c.minReward}–{c.maxReward} IC
                            </td>
                            <td>
                              {c.redemptionCount}/{c.maxRedemptions}
                            </td>
                            <td>{fmtDate(c.expiresAt)}</td>
                            <td>
                              <span
                                className={`badge ${c.active ? "badge-green" : "badge-red"}`}
                              >
                                {c.active ? "Active" : "Expired / closed"}
                              </span>
                            </td>
                            <td>
                              {c.active && (
                                <button
                                  className="btn btn-danger btn-small"
                                  onClick={() => expirePromo(c)}
                                >
                                  Expire now
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!codes.length && (
                      <div className="empty">No promo codes created.</div>
                    )}
                  </div>
                </section>
              </>
            )}
            {tab === "settings" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">GLOBAL POLICY</div>
                    <h1>Attendance timings</h1>
                    <p>
                      These server-enforced time windows apply to every group
                      and intern. Changes take effect immediately after saving.
                    </p>
                  </div>
                  <CalendarClock size={25} color="var(--accent)" />
                </div>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Daily attendance windows (IST)</h2>
                      <p>
                        Keep the first window before the re-attendance window.
                        Session 2 requires session 1 approval.
                      </p>
                    </div>
                    <span className="badge">Asia/Kolkata</span>
                  </div>
                  <form onSubmit={saveSchedule}>
                    <div className="grid-2">
                      <Field label="First attendance opens">
                        <input
                          className="input"
                          type="time"
                          required
                          value={scheduleForm.firstStart}
                          onChange={(e) =>
                            setScheduleForm({
                              ...scheduleForm,
                              firstStart: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="First attendance closes">
                        <input
                          className="input"
                          type="time"
                          required
                          value={scheduleForm.firstEnd}
                          onChange={(e) =>
                            setScheduleForm({
                              ...scheduleForm,
                              firstEnd: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Re-attendance opens">
                        <input
                          className="input"
                          type="time"
                          required
                          value={scheduleForm.secondStart}
                          onChange={(e) =>
                            setScheduleForm({
                              ...scheduleForm,
                              secondStart: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Re-attendance closes">
                        <input
                          className="input"
                          type="time"
                          required
                          value={scheduleForm.secondEnd}
                          onChange={(e) =>
                            setScheduleForm({
                              ...scheduleForm,
                              secondEnd: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Minimum wait before submitting (seconds)">
                        <input
                          className="input"
                          type="number"
                          min="10"
                          max="600"
                          required
                          value={scheduleForm.minimumSeconds}
                          onChange={(e) =>
                            setScheduleForm({
                              ...scheduleForm,
                              minimumSeconds: e.target.value,
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="notice" style={{ marginBottom: 16 }}>
                      First attendance earns 1 InternCash after approval.
                      Re-attendance earns 3 InternCash after approval and is
                      blocked until the first attendance is approved. Sundays
                      and dates outside the group's internship period remain
                      locked.
                    </div>
                    <button className="btn btn-primary">
                      <Clock3 size={15} /> Save timings for everyone
                    </button>
                  </form>
                </section>
              </>
            )}
            {tab === "notifications" && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">COMMUNICATIONS</div>
                    <h1>Notifications</h1>
                    <p>
                      Send clear updates to every intern or a selected cohort. A
                      link is optional.
                    </p>
                  </div>
                  <Bell size={24} color="var(--accent)" />
                </div>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Compose notification</h2>
                      <p>Notifications appear in the intern portal.</p>
                    </div>
                  </div>
                  <form onSubmit={sendNotification}>
                    <Field label="Audience">
                      <select
                        className="select"
                        value={noticeForm.targetGroupId}
                        onChange={(e) =>
                          setNoticeForm({
                            ...noticeForm,
                            targetGroupId: e.target.value,
                          })
                        }
                      >
                        <option value="all">All groups</option>
                        {groups
                          .filter((g) => g.status !== "completed")
                          .map((g) => (
                            <option value={g._id} key={g._id}>
                              {g.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <Field label="Title">
                      <input
                        className="input"
                        required
                        maxLength="120"
                        value={noticeForm.title}
                        onChange={(e) =>
                          setNoticeForm({
                            ...noticeForm,
                            title: e.target.value,
                          })
                        }
                        placeholder="Important attendance update"
                      />
                    </Field>
                    <Field label="Message">
                      <textarea
                        className="textarea"
                        required
                        maxLength="3000"
                        value={noticeForm.message}
                        onChange={(e) =>
                          setNoticeForm({
                            ...noticeForm,
                            message: e.target.value,
                          })
                        }
                        placeholder="Write a clear, actionable message…"
                      />
                    </Field>
                    <Field label="Optional link">
                      <input
                        className="input"
                        type="url"
                        value={noticeForm.link}
                        onChange={(e) =>
                          setNoticeForm({ ...noticeForm, link: e.target.value })
                        }
                        placeholder="https://…"
                      />
                    </Field>
                    <button className="btn btn-primary">
                      <Send size={15} /> Send notification
                    </button>
                  </form>
                </section>
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Sent notifications</h2>
                      <p>Recent notices and their audience.</p>
                    </div>
                    <span className="badge">{notifications.length}</span>
                  </div>
                  {notifications.map((n) => (
                    <article className="notice-card" key={n._id}>
                      <div className="stat-icon">
                        <Bell size={17} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <h3>{n.title}</h3>
                        <p>{n.message}</p>
                        <div
                          className="inline-actions"
                          style={{ marginTop: 9 }}
                        >
                          <span className="badge">
                            {n.targetGroup?.name || "All groups"}
                          </span>
                          <span className="muted small">
                            {fmtDate(n.createdAt)}
                          </span>
                          {n.link && (
                            <a
                              href={n.link}
                              target="_blank"
                              rel="noreferrer"
                              className="small"
                            >
                              Open link <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                  {!notifications.length && (
                    <div className="empty">No notifications sent yet.</div>
                  )}
                </section>
              </>
            )}
          </main>
        </div>
      </div>
      <nav className="mobile-nav">
        {NAV.map(([id, label, Icon]) => (
          <button
            key={id}
            className={`nav-item ${tab === id ? "active" : ""}`}
            onClick={() => { setTab(id); setMobileMenuOpen(false); }}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      {completionGroup && (
        <div className="legal-backdrop">
          <section
            className="legal-modal"
            style={{ maxWidth: 460, height: "auto" }}
          >
            <header className="legal-header">
              <div>
                <b>
                  {completionGroup.status === "completion_pending"
                    ? "Second completion approval"
                    : "Request group completion"}
                </b>
                <p className="muted small">{completionGroup.name}</p>
              </div>
              <button
                className="icon-button"
                onClick={() => {
                  setCompletionGroup(null);
                  setCompletionPassword("");
                  setApprovePassword("");
                }}
              >
                <X />
              </button>
            </header>
            <form
              className="legal-content"
              onSubmit={
                completionGroup.status === "completion_pending"
                  ? approveCompletion
                  : requestCompletion
              }
            >
              <div className="notice" style={{ marginBottom: 15 }}>
                Two different admin accounts must approve. The second approval
                closes attendance, unlocks certification status and triggers an
                updated cumulative CSV download.
              </div>
              <Field label="Confirm your admin password">
                <input
                  className="input"
                  type="password"
                  required
                  value={
                    completionGroup.status === "completion_pending"
                      ? approvePassword
                      : completionPassword
                  }
                  onChange={(e) =>
                    completionGroup.status === "completion_pending"
                      ? setApprovePassword(e.target.value)
                      : setCompletionPassword(e.target.value)
                  }
                />
              </Field>
              <button className="btn btn-primary btn-block">
                {completionGroup.status === "completion_pending"
                  ? "Approve completion & archive"
                  : "Submit first approval"}
              </button>
            </form>
          </section>
        </div>
      )}
      {busyLabel && <ActionOverlay label={busyLabel} />}
    </>
  );
}
export default AdminApp;
