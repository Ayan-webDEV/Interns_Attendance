import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import {
  Search,
  Plus,
  RefreshCw,
  Copy,
  Play,
  CheckCircle2,
  Download,
  CalendarDays,
  Users,
  Wallet,
  TicketPercent,
  Bell,
  Settings,
  Edit3,
  Link as LinkIcon,
  Power,
  ArrowUpRight,
  Filter,
  Save,
  Trash2,
  ShieldCheck,
  UserRound,
  X,
  Clock3,
  Check,
  AlertTriangle,
  FileText,
  FolderKanban,
  Loader2,
} from "lucide-react";
import { api, saveBlob } from "../../api/client";
import { useToast } from "../../components/Toast/Toast";
import Loader from "../../components/Loader/Loader";
import StatCard from "../../components/StatCard/StatCard";
import styles from "./Manage.module.css";
import InternName from "../../components/ui/InternName.jsx";
import Account from "../Account/Account";
import Notifications from "../Notifications/Notifications";
import Promos from "../Promos/Promos";
import RewardsPage from "../RewardsPage/RewardsPage";
import CertificatePage from "../Certificate/CertificatePage";
import ApprovalsPage from "../admin/pages/ApprovalsPage/ApprovalsPage";
import LORGenerator from "./components/LORGenerator/LORGenerator";
import StipendListGenerator from "./components/StipendListGenerator/StipendListGenerator";
import IndividualLORGenerator from "./components/IndividualLOR/IndividualLORGenerator";



const blankGroup = {
  name: "",
  description: "",
  whatsappGroupCode: "",
  plannedStartDate: "",
  durationDays: 28,
};

const todayInIndia = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
export default function Manage({ user }) {
  const loc = useLocation();
  const toast = useToast();
  const rawPath = loc.pathname;
  const loadedPathRef = useRef("");
  const normalizedPath = rawPath.startsWith("/intern/")
    ? rawPath.replace("/intern", "")
    : rawPath;
  const path =
    normalizedPath === "/notification" ? "/notifications" : normalizedPath;
  const [walletInterns, setWalletInterns] = useState([]);
  const [walletInternSearch, setWalletInternSearch] = useState("");
  const [walletDetailIntern, setWalletDetailIntern] = useState(null);
  const [lorGroup, setLorGroup] = useState(null);
  const [individualLorGroup, setIndividualLorGroup] = useState(null);
  const [stipendGroup, setStipendGroup] = useState(null);
  const [projectAssignGroup, setProjectAssignGroup] = useState(null);
  const [projectEligibleInterns, setProjectEligibleInterns] = useState([]);
  const [projectEligibleLoading, setProjectEligibleLoading] = useState(false);
  const [projectEligibleError, setProjectEligibleError] = useState("");
  const [projectAssignMode, setProjectAssignMode] = useState("all");
  const [projectSelectedInternIds, setProjectSelectedInternIds] = useState([]);
  const [projectAssignedDate, setProjectAssignedDate] = useState(todayInIndia);
  const [projectDurationDays, setProjectDurationDays] = useState("");
  const [projectAssignBusy, setProjectAssignBusy] = useState(false);
  const [projectAssignResult, setProjectAssignResult] = useState(null);
  const [completionPassword, setCompletionPassword] = useState("");
  const [completionApprovalStep, setCompletionApprovalStep] = useState("first");
  const [groupCategory, setGroupCategory] = useState("active");
  const [groupSearchInput, setGroupSearchInput] = useState("");
  const [appliedGroupSearch, setAppliedGroupSearch] = useState("");
  const [approvalError, setApprovalError] = useState("");

  const applyGroupSearch = (value = groupSearchInput) => {
    setGroupSearchInput(value);
    setAppliedGroupSearch(value.trim());
  };

  const [data, setData] = useState([]),
    [groups, setGroups] = useState([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [internPage, setInternPage] = useState(1),
    [internPagination, setInternPagination] = useState({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
    }),
    [attendanceSearch, setAttendanceSearch] = useState(""),
    [attendancePage, setAttendancePage] = useState(1),
    [attendancePagination, setAttendancePagination] = useState({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
    }),
    [groupFilter, setGroupFilter] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [sessionFilter, setSessionFilter] = useState(""),
    [selected, setSelected] = useState([]),
    [form, setForm] = useState(blankGroup),
    [deletePassword, setDeletePassword] = useState(""),
    [deleteFirstApproved, setDeleteFirstApproved] = useState(false),
    [manualIntern, setManualIntern] = useState({
      name: "",
      email: "",
      internId: "",
      password: "",
      domain: "",
      whatsappNumber: "",
      gender: "",
      internshipStartDate: "",
    }),
    [editing, setEditing] = useState(null),
    [modal, setModal] = useState(""),
    [target, setTarget] = useState(null),
    [terminationReason, setTerminationReason] = useState(""),
    [reinstatementNote, setReinstatementNote] = useState(""),
    [inviteUrl, setInviteUrl] = useState(""),
    [groupInterns, setGroupInterns] = useState([]),
    [extra, setExtra] = useState({}),
    // [settings, setSettings] = useState({
    //   firstStart: "09:30",
    //   firstEnd: "12:30",
    //   secondStart: "13:00",
    //   secondEnd: "15:30",
    //   minimumSeconds: 50,
    //   onlyDesktopAccess: true,
    // }),
    [settings, setSettings] = useState({
      firstStart: "",
      firstEnd: "",
      secondStart: "",
      secondEnd: "",
      minimumSeconds: 50,
      autoAttendanceStartDelayMinutes: 30,
      autoAttendanceBatchSize: 30,
      autoAttendanceBatchIntervalMinutes: 5,
      autoAttendanceFinalSweepMinutes: 15,
      onlyDesktopAccess: true,
    }),
    [message, setMessage] = useState({
      title: "",
      message: "",
      link: "",
      targetGroupId: "all",
    }),
    [promo, setPromo] = useState({
      groupId: "",
      code: "",
      minReward: 1,
      maxReward: 10,
      maxRedemptions: 30,
      expiresAt: "",
    }),
    // [adjust, setAdjust] = useState({ internId: "", amount: 1, reason: "" }),
    [adjust, setAdjust] = useState({
      internId: "",
      amount: 1,
      mode: "credit",
      reason: "",
    }),
    [correction, setCorrection] = useState({
      internId: "",
      date: "",
      status: "admin_corrected_present",
      reason: "",
      sessionNumber: 1,
    });
  const admin = path.startsWith("/admin");
  const title = useMemo(
    () =>
      ({
        groups: "Internship groups",
        interns: "Intern directory",
        approvals: "Attendance approvals",
        attendance: "Attendance records",
        wallet: "InternCash ledger",
        promos: "Promo codes",
        notifications: "Notifications",
        settings: "Portal settings",
        account: "My account",
        policies: "Policies & help",
      })[path.split("/").filter(Boolean).pop()] || "Workspace",
    [path],
  );
  const load = useCallback(async () => {
    // Keep the current page mounted during search and pagination requests.
    // The full loader is only needed when opening a different admin section.
    if (loadedPathRef.current !== path) setLoading(true);
    try {
      const gr = await api("/groups");
      setGroups(gr.groups || []);
      let endpoint = "";
      if (path === "/admin/groups") endpoint = "/groups";
      else if (path === "/admin/interns") {
        const params = new URLSearchParams({
          q: search,
          page: String(internPage),
          limit: "10",
        });

        if (groupFilter) params.set("groupId", groupFilter);
        endpoint = `/admin/interns?${params.toString()}`;
      }
      // else if (path === "/admin/approvals")
      //   endpoint = `/attendance/admin/approvals${groupFilter ? `?groupId=${groupFilter}` : ""}`;
      else if (path === "/admin/approvals") {
        const params = new URLSearchParams();

        if (groupFilter) {
          params.set("groupId", groupFilter);
        }

        if (sessionFilter) {
          params.set("sessionNumber", sessionFilter);
        }

        endpoint = `/attendance/admin/approvals${
          params.toString() ? `?${params.toString()}` : ""
        }`;

        setApprovalError("");
      } else if (path === "/admin/attendance") {
        const params = new URLSearchParams({
          page: String(attendancePage),
          limit: "10",
        });

        if (groupFilter) params.set("groupId", groupFilter);
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        if (sessionFilter) params.set("sessionNumber", sessionFilter);
        if (attendanceSearch.trim()) params.set("q", attendanceSearch.trim());

        endpoint = `/attendance/admin/report?${params.toString()}`;
      } else if (path === "/admin/wallet")
        endpoint = `/wallet/admin/transactions${groupFilter ? `?groupId=${groupFilter}` : ""}`;
      else if (path === "/admin/promos") endpoint = "/promo-codes";
      else if (path === "/admin/notifications") endpoint = "/notifications";
      else if (path === "/admin/settings") {
        const [p, a] = await Promise.all([
          api("/admin/settings/portal-access"),
          api("/admin/settings/attendance"),
        ]);
        setSettings({ ...p.settings, ...a.settings });
        setData([]);
        return;
      } else if (path === "/wallet") endpoint = "/wallet/mine";
      else if (path === "/promos") endpoint = "/notifications/mine";
      else if (path === "/notifications") endpoint = "/notifications/mine";
      else if (path === "/account") endpoint = "/auth/me";
      else endpoint = "/wallet/mine";
      const res = await api(endpoint);
      if (path === "/admin/wallet") {
        const internParams = new URLSearchParams();

        if (groupFilter) {
          internParams.set("groupId", groupFilter);
        }

        const internResponse = await api(
          `/admin/interns${
            internParams.toString() ? `?${internParams.toString()}` : ""
          }`,
        );

        setWalletInterns(internResponse.interns || []);
      } else {
        setWalletInterns([]);
      }
      const arr =
        res.groups ||
        res.interns ||
        res.records ||
        res.transactions ||
        res.codes ||
        res.notifications ||
        [];
      setData(Array.isArray(arr) ? arr : []);
      if (path === "/admin/interns") {
        setInternPagination(
          res.pagination || {
            page: internPage,
            limit: 10,
            total: arr.length,
            totalPages: arr.length ? Math.ceil(arr.length / 10) : 0,
          },
        );
      }
      if (path === "/admin/attendance") {
        setAttendancePagination(
          res.pagination || {
            page: attendancePage,
            limit: 10,
            total: arr.length,
            totalPages: arr.length ? Math.ceil(arr.length / 10) : 0,
          },
        );
      }
      if (path === "/admin/approvals") {
        setApprovalError("");
      }
      if (path === "/wallet") setExtra(res);
      if (path === "/account") setExtra(res.user || {});
      if (path === "/promos") setExtra(res);
    } catch (e) {
      toast(e.message, "error");
      if (path === "/admin/approvals") {
        setApprovalError(
          e.message || "Unable to load pending attendance requests.",
        );
      }
      setData([]);
      if (path === "/admin/interns") {
        setInternPagination({
          page: internPage,
          limit: 10,
          total: 0,
          totalPages: 0,
        });
      }
      if (path === "/admin/attendance") {
        setAttendancePagination({
          page: attendancePage,
          limit: 10,
          total: 0,
          totalPages: 0,
        });
      }
    } finally {
      loadedPathRef.current = path;
      setLoading(false);
    }
  }, [
    path,
    search,
    internPage,
    attendanceSearch,
    attendancePage,
    groupFilter,
    from,
    to,
    sessionFilter,
  ]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (fn, success) => {
    setBusy(true);
    try {
      await fn();
      toast(success || "Changes saved.");
      setModal("");
      await load();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openTermination = (intern, groupId) => {
    setTarget({
      ...intern,
      actionGroupId: groupId,
    });
    setTerminationReason("");
    setModal("terminateIntern");
  };

  const openReinstatement = (intern, groupId) => {
    setTarget({
      ...intern,
      actionGroupId: groupId,
    });
    setReinstatementNote("");
    setModal("reinstateIntern");
  };

  const submitTermination = async (e) => {
    e.preventDefault();

    if (!target?.actionGroupId || !target?._id) {
      toast("Intern or group information is missing.", "error");
      return;
    }

    const reason = terminationReason.trim();

    if (reason.length < 5) {
      toast("Please enter a reason of at least 5 characters.", "error");
      return;
    }

    await run(
      () =>
        api(`/groups/${target.actionGroupId}/interns/${target._id}/terminate`, {
          method: "POST",
          body: { reason },
        }),
      "Intern terminated successfully.",
    );

    // Refresh the group details list if the modal was opened there.
    if (path === "/admin/groups") {
      try {
        const response = await api(`/groups/${target.actionGroupId}/interns`);
        setGroupInterns(response.interns || []);
      } catch (error) {
        toast(error.message, "error");
      }
    }
  };

  const submitReinstatement = async (e) => {
    e.preventDefault();

    if (!target?.actionGroupId || !target?._id) {
      toast("Intern or group information is missing.", "error");
      return;
    }

    await run(
      () =>
        api(`/groups/${target.actionGroupId}/interns/${target._id}/reinstate`, {
          method: "POST",
          body: {
            note: reinstatementNote.trim(),
          },
        }),
      "Intern reinstated successfully.",
    );

    if (path === "/admin/groups") {
      try {
        const response = await api(`/groups/${target.actionGroupId}/interns`);
        setGroupInterns(response.interns || []);
      } catch (error) {
        toast(error.message, "error");
      }
    }
  };

  const openGroup = (g = null) => {
    setEditing(g ? g._id : null);
    setForm(
      g
        ? {
            name: g.name || "",
            description: g.description || "",
            whatsappGroupCode: g.whatsappGroupCode || "",
            plannedStartDate: (g.plannedStartDate || "").slice(0, 10),
            actualStartDate: (g.actualStartDate || "").slice(0, 10),
            durationDays: g.durationDays || 28,
          }
        : blankGroup,
    );
    setModal("group");
  };
  const groupAction = async (action, g) => {
    if (action === "invite") {
      await run(async () => {
        const x = await api(`/groups/${g._id}/invite`);
        const url = `${location.origin}/login?invite=${encodeURIComponent(x.inviteToken)}`;
        setInviteUrl(url);
        setTarget(g);
      }, "Invitation link ready.");
      setModal("invite");
      return;
    }
    if (action === "reset") {
      if (
        !confirm(
          `Reset the invitation for ${g.name}? The previous link will stop working.`,
        )
      )
        return;
      await run(async () => {
        const x = await api(`/groups/${g._id}/regenerate-invite`, {
          method: "POST",
          body: {},
        });
        setInviteUrl(
          `${location.origin}/login?invite=${encodeURIComponent(x.inviteToken)}`,
        );
        setTarget(g);
      }, "New invitation link generated.");
      setModal("invite");
      return;
    }
    if (action === "start") {
      const date = prompt(
        "Internship start date (YYYY-MM-DD)",
        g.plannedStartDate?.slice(0, 10) ||
          new Date().toISOString().slice(0, 10),
      );
      if (!date) return;
      await run(
        () =>
          api(`/groups/${g._id}/start`, {
            method: "POST",
            body: { actualStartDate: date },
          }),
        "Internship started.",
      );
      return;
    }
    // if (action === "complete") {
    //   const password = prompt(
    //     "Enter your admin password to record the first completion approval:",
    //   );
    //   if (password === null) return;
    //   await run(
    //     () =>
    //       api(`/groups/${g._id}/request-completion`, {
    //         method: "POST",
    //         body: { password },
    //       }),
    //     "First approval recorded. A different admin must approve completion.",
    //   );
    //   return;
    // }
    // if (action === "approveComplete") {
    //   const password = prompt(
    //     "Enter your admin password to provide the second approval:",
    //   );
    //   if (password === null) return;
    //   await run(async () => {
    //     await api(`/groups/${g._id}/approve-completion`, {
    //       method: "POST",
    //       body: { password },
    //     });
    //     const blob = await api(`/groups/${g._id}/archive`, {
    //       method: "POST",
    //       body: {},
    //     });
    //     saveBlob(
    //       blob,
    //       `VELoop-Complete-Archive-Latest-${new Date().toISOString().slice(0, 10)}.csv`,
    //     );
    //   }, "Group completed and the cumulative CSV archive was downloaded.");
    //   return;
    // }

    // First and second group completion approvals
    if (action === "complete" || action === "approveComplete") {
      setTarget(g);
      setCompletionPassword("");

      setCompletionApprovalStep(action === "complete" ? "first" : "second");

      setModal("groupCompletionApproval");
      return;
    }

    if (action === "export") {
      await run(async () => {
        const blob = await api(`/groups/${g._id}/archive`, {
          method: "POST",
          body: {},
        });
        saveBlob(
          blob,
          `VELoop-Complete-Archive-Latest-${new Date().toISOString().slice(0, 10)}.csv`,
        );
      }, "Archive exported.");
      return;
    }

    // if (action === "attendanceExport") {
    //   await run(async () => {
    //     const blob = await api(`/groups/${g._id}/attendance-export`);

    //     saveBlob(
    //       blob,
    //       `VELOop-${g.name.replace(/[^a-z0-9-_]/gi, "-")}-Attendance-${new Date().toISOString().slice(0, 10)}.xlsx`,
    //     );
    //   }, "Group attendance Excel file downloaded.");

    //   return;
    // }

    if (
      ["attendanceExport", "attendanceToday", "attendanceYesterday"].includes(
        action,
      )
    ) {
      await run(async () => {
        const exportType =
          action === "attendanceToday"
            ? "today"
            : action === "attendanceYesterday"
              ? "yesterday"
              : null;

        const endpoint = exportType
          ? `/groups/${g._id}/attendance-export/${exportType}`
          : `/groups/${g._id}/attendance-export`;

        const blob = await api(endpoint);

        const today = new Date();
        const targetDate = new Date(today);

        if (exportType === "yesterday") {
          targetDate.setDate(targetDate.getDate() - 1);
        }

        const dateKey = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(targetDate);

        const label =
          exportType === "today"
            ? "Today"
            : exportType === "yesterday"
              ? "Yesterday"
              : "Full";

        saveBlob(
          blob,
          `VELOop-${g.name.replace(/[^a-z0-9-_]/gi, "-")}-${label}-Attendance-${dateKey}.xlsx`,
        );
      }, "Attendance Excel file downloaded.");

      return;
    }

    // if (action === "delete") {
    //   if (
    //     !confirm(
    //       "Permanently delete this completed group and its live records? Ensure the CSV archive has been downloaded first.",
    //     )
    //   )
    //     return;
    //   await run(
    //     () => api(`/groups/${g._id}`, { method: "DELETE" }),
    //     "Group deleted after archive verification.",
    //   );
    // }
    // if (action === "delete") {
    //   const isCompleted = g.status === "completed";
    //   const internCount = Number(g.internCount || 0);

    //   if (!isCompleted && internCount > 0) {
    //     toast(
    //       "This group has interns. Transfer or remove them before deleting the group.",
    //       "error",
    //     );
    //     return;
    //   }

    //   const message = isCompleted
    //     ? "Permanently delete this completed group and its live records? Ensure the CSV archive has been downloaded first."
    //     : "Permanently delete this empty internship group? This action cannot be undone.";

    //   if (!confirm(message)) return;

    //   await run(
    //     () => api(`/groups/${g._id}`, { method: "DELETE" }),
    //     isCompleted
    //       ? "Completed group deleted after archive verification."
    //       : "Empty group deleted successfully.",
    //   );

    //   return;
    // }
    if (action === "delete") {
      const isCompleted = g.status === "completed";
      const internCount = Number(g.internCount || 0);

      // Only empty, non-completed groups can be deleted.
      if (!isCompleted && internCount > 0) {
        toast(
          "This group has interns. Transfer or remove them before deleting the group.",
          "error",
        );
        return;
      }

      // Open the custom two-admin approval modal.
      setTarget(g);
      setDeletePassword("");
      setDeleteFirstApproved(false);
      setModal("deleteGroup");

      return;
    }
  };
  const submitGroup = (e) => {
    e.preventDefault();
    run(
      async () => {
        if (editing)
          await api(`/groups/${editing}`, { method: "PATCH", body: form });
        else await api("/groups", { method: "POST", body: form });
      },
      editing ? "Group details updated." : "Group created.",
    );
  };

  const openProjectAssignment = async (group) => {
    setProjectAssignGroup(group);
    setProjectEligibleInterns([]);
    setProjectSelectedInternIds([]);
    setProjectAssignMode("all");
    setProjectAssignResult(null);
    setProjectEligibleError("");
    setProjectAssignedDate(todayInIndia());
    setProjectDurationDays("");
    setProjectEligibleLoading(true);
    setModal("assignProjects");

    try {
      const response = await api(`/projects/assignments/eligible/${group._id}`);
      // Defensively hide manually added accounts even if an older backend
      // response or cached payload still contains them.
      setProjectEligibleInterns(
        (response.interns || []).filter(
          (intern) =>
            intern.offerSentStatus !== "manual_admin_addition" &&
            intern.isManuallyAdded !== true,
        ),
      );
    } catch (error) {
      setProjectEligibleError(error.message || "Unable to load this group's interns.");
      toast(error.message || "Unable to load this group's interns.", "error");
    } finally {
      setProjectEligibleLoading(false);
    }
  };

  const closeProjectAssignment = () => {
    if (projectAssignBusy) return;
    setModal("");
    setProjectAssignGroup(null);
    setProjectAssignResult(null);
    setProjectSelectedInternIds([]);
  };

  const submitGroupProjectAssignment = async (event) => {
    event.preventDefault();
    if (!projectAssignGroup || projectAssignBusy) return;
    if (projectAssignMode === "selected" && !projectSelectedInternIds.length) {
      toast("Select at least one intern to assign a project.", "error");
      return;
    }
    if (!projectAssignedDate) {
      toast("Choose the project assignment date.", "error");
      return;
    }

    setProjectAssignBusy(true);
    try {
      const response = await api(`/projects/assignments/group/${projectAssignGroup._id}`, {
        method: "POST",
        body: {
          mode: projectAssignMode,
          userIds: projectAssignMode === "selected" ? projectSelectedInternIds : [],
          assignedDate: projectAssignedDate,
          ...(projectDurationDays ? { durationDays: Number(projectDurationDays) } : {}),
        },
      });
      const result = response.result || response;
      setProjectAssignResult(result);
      toast(
        `${result.queued || 0} project email(s) queued · ${result.skipped || 0} skipped · ${result.failed || 0} failed.`,
        result.failed || result.skipped ? "info" : "success",
      );
      await load();
    } catch (error) {
      toast(error.message || "Automatic project assignment failed.", "error");
    } finally {
      setProjectAssignBusy(false);
    }
  };

  const toggleProjectIntern = (internId, checked) => {
    const key = String(internId);
    setProjectSelectedInternIds((previous) =>
      checked
        ? previous.includes(key) ? previous : [...previous, key]
        : previous.filter((value) => value !== key),
    );
  };

  const openManualIntern = (group) => {
    setTarget(group);
    setManualIntern({
      name: "",
      email: "",
      internId: "",
      password: "",
      domain: "",
      whatsappNumber: "",
      gender: "",
      internshipStartDate: "",
    });
    setModal("addIntern");
  };

  const submitManualIntern = async (e) => {
    e.preventDefault();

    if (!target?._id) {
      toast("Please select an internship group.", "error");
      return;
    }

    setBusy(true);

    try {
      await api(`/groups/${target._id}/interns`, {
        method: "POST",
        body: manualIntern,
      });

      toast("Intern added to the group successfully.");

      setModal("");

      // Refresh group counts and the group intern list.
      await load();

      const response = await api(`/groups/${target._id}/interns`);
      setGroupInterns(response.interns || []);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const submitDeleteGroup = async (e) => {
    e.preventDefault();

    if (!target?._id || !deletePassword) {
      toast("Enter the admin password.", "error");
      return;
    }

    setBusy(true);

    try {
      const response = await api(`/groups/${target._id}`, {
        method: "DELETE",
        body: { password: deletePassword },
      });

      if (response.approvalRequired) {
        setDeleteFirstApproved(true);
        setDeletePassword("");
        toast(
          "First approval recorded. A different admin must provide the second approval.",
        );
        return;
      }

      toast("Group deleted successfully.");
      setModal("");
      setDeletePassword("");
      setDeleteFirstApproved(false);
      setTarget(null);
      await load();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const submitGroupCompletionApproval = async (e) => {
    e.preventDefault();

    if (!target?._id) {
      toast("Group information is missing.", "error");
      return;
    }

    const password = completionPassword.trim();

    if (!password) {
      toast("Please enter your administrator password.", "error");
      return;
    }

    setBusy(true);

    try {
      let successMessage = "";
      let archiveFailed = false;

      // ==========================================
      // FIRST COMPLETION APPROVAL
      // ==========================================

      if (completionApprovalStep === "first") {
        await api(`/groups/${target._id}/request-completion`, {
          method: "POST",
          body: { password },
        });

        successMessage =
          "First approval recorded. A different administrator must provide the second approval.";
      }

      // ==========================================
      // SECOND COMPLETION APPROVAL
      // ==========================================
      else {
        await api(`/groups/${target._id}/approve-completion`, {
          method: "POST",
          body: { password },
        });

        // Generate and download the completed group archive.
        try {
          const blob = await api(`/groups/${target._id}/archive`, {
            method: "POST",
            body: {},
          });

          saveBlob(
            blob,
            `VELoop-Complete-Archive-Latest-${new Date()
              .toISOString()
              .slice(0, 10)}.csv`,
          );

          successMessage =
            "Group completed successfully. The cumulative CSV archive has been downloaded.";
        } catch (archiveError) {
          archiveFailed = true;

          successMessage = `Group completed, but the archive could not be downloaded: ${
            archiveError.message || "Please export it separately."
          }`;
        }
      }

      // Close modal and clear authentication details.
      setModal("");
      setCompletionPassword("");
      setTarget(null);

      // Refresh group statuses and counts.
      await load();

      if (archiveFailed) {
        toast(successMessage, "error");
      } else {
        toast(successMessage);
      }
    } catch (error) {
      toast(error.message || "Approval failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const approve = async (all = false) => {
    if (!all && !selected.length) {
      toast("Select at least one attendance request.", "error");
      return;
    }

    if (!all && selected.length > 3000) {
      toast(
        "You can approve up to 3000 attendance requests in one selection.",
        "error",
      );
      return;
    }

    setBusy(true);

    try {
      const result = await api("/attendance/admin/approvals/approve", {
        method: "POST",
        body: all
          ? {
              groupId: groupFilter,
              sessionNumber: sessionFilter || undefined,
              approveAll: true,
            }
          : {
              attendanceIds: selected,
            },
      });

      // Keep only failed records selected so the admin can retry those
      // specific rows without selecting the full list again.
      setSelected(
        result?.complete === false && Array.isArray(result?.failedIds)
          ? result.failedIds
          : [],
      );
      await load();

      if (result?.complete === false) {
        toast(
          result.message ||
            `${result.approvedCount || 0} approved. ${result.remainingCount || 0} remain pending.`,
          "error",
        );
      } else {
        toast(
          result?.message ||
            (all
              ? "All pending attendance requests in the selected group/session were approved."
              : "Selected attendance requests approved."),
        );
      }
    } catch (error) {
      toast(error.message || "Unable to approve attendance requests.", "error");
      // A prior transaction batch may already have committed. Refresh the
      // queue so the admin sees exactly which records remain pending.
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const rejectSelected = async () => {
    if (!selected.length) {
      toast("Select at least one attendance request.", "error");
      return;
    }

    const reason = String(
      window.prompt(
        "Enter a reason for rejecting these attendance requests:",
      ) || "",
    ).trim();

    if (!reason) return;

    return run(async () => {
      await api("/attendance/admin/approvals/reject", {
        method: "POST",
        body: {
          attendanceIds: selected,
          reason,
        },
      });

      setSelected([]);
    }, "Selected attendance requests rejected.");
  };

  const submitPromo = (e) => {
    e.preventDefault();
    run(
      () => api("/promo-codes", { method: "POST", body: promo }),
      "Promo code created.",
    );
  };
  const submitNotice = (e) => {
    e.preventDefault();
    run(
      () => api("/notifications", { method: "POST", body: message }),
      "Notification sent.",
    );
  };
  const groupName = (x) =>
    x?.group?.name || groups.find((g) => g._id === x?.group)?.name || "—";
  const date = (v) =>
    v
      ? new Date(v).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "—";
  if (loading)
    return (
      <Loader label={`Loading ${title.toLowerCase()}…`} full={false}>
        {" "}
      </Loader>
    );

  // Group category counts
  const groupCounts = {
    all: groups.length,
    active: groups.filter((g) => g.status === "active").length,
    secondApproval: groups.filter((g) => g.status === "completion_pending")
      .length,
    completed: groups.filter((g) => g.status === "completed").length,
    registered: groups.filter((g) => g.status === "registration").length,
  };

  // Apply selected category and submitted search
  const normalizedGroupSearch = appliedGroupSearch.trim().toLowerCase();

  const visibleGroups = groups.filter((g) => {
    const matchesCategory =
      groupCategory === "all" || g.status === groupCategory;

    const matchesSearch =
      !normalizedGroupSearch ||
      String(g.name || "")
        .toLowerCase()
        .includes(normalizedGroupSearch);

    return matchesCategory && matchesSearch;
  });

  if (path === "/admin/groups")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Create groups, manage invitation links, and control the internship lifecycle."
          action={
            <button className={styles.primary} onClick={() => openGroup()}>
              <Plus size={16} /> Create group
            </button>
          }
        />
        {/* <div className={styles.filters}>
          <div className={styles.search}>
            <Search size={16} />
            <input
              placeholder="Search groups"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className={styles.ghost} onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
        <div className={styles.groupGrid}>
          {groups
            .filter((g) => g.name?.toLowerCase().includes(search.toLowerCase()))
            .map((g) => ( */}

        {/* GROUP SEARCH */}
        {/* <form
          className={styles.groupSearchRow}
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedGroupSearch(groupSearchInput.trim());
          }}
        >
          <div className={styles.search}>
            <Search size={16} />

            <input
              type="text"
              placeholder="Enter group name to search..."
              value={groupSearchInput}
              onChange={(e) => setGroupSearchInput(e.target.value)}
            />
          </div>

          <button type="submit" className={styles.groupSearchButton}>
            <Search size={15} />
            Search
          </button>

          <button type="button" className={styles.ghost} onClick={load}>
            <RefreshCw size={15} />
            Refresh
          </button>
        </form> */}
        <form
          className={styles.groupSearchRow}
          onSubmit={(e) => {
            e.preventDefault();
            applyGroupSearch();
          }}
        >
          <div className={styles.search}>
            <Search size={16} />

            <input
              type="text"
              placeholder="Enter group name to search..."
              value={groupSearchInput}
              onChange={(e) => setGroupSearchInput(e.target.value)}
            />

            {(groupSearchInput || appliedGroupSearch) && (
              <button
                type="button"
                className={styles.groupSearchClear}
                onClick={() => applyGroupSearch("")}
                aria-label="Clear group search"
                title="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <button type="submit" className={styles.groupSearchButton}>
            <Search size={15} />
            Search
          </button>

          <button type="button" className={styles.ghost} onClick={load}>
            <RefreshCw size={15} />
            Refresh
          </button>
        </form>

        {/* GROUP CATEGORY FILTERS */}
        <div className={styles.groupCategoryBar}>
          {[
            {
              label: "All Groups",
              value: "all",
              count: groupCounts.all,
            },
            {
              label: "Active Groups",
              value: "active",
              count: groupCounts.active,
            },
            {
              label: "Second Approval",
              value: "completion_pending",
              count: groupCounts.secondApproval,
            },
            {
              label: "Completed Groups",
              value: "completed",
              count: groupCounts.completed,
            },
            {
              label: "Registered Groups",
              value: "registration",
              count: groupCounts.registered,
            },
          ].map((category) => (
            <button
              key={category.value}
              type="button"
              className={`${styles.groupCategoryButton} ${
                groupCategory === category.value
                  ? styles.groupCategoryButtonActive
                  : ""
              }`}
              onClick={() => setGroupCategory(category.value)}
              aria-pressed={groupCategory === category.value}
            >
              {category.label}

              <span className={styles.groupCategoryCount}>
                [{category.count}]
              </span>
            </button>
          ))}
        </div>

        {/* FILTERED GROUP CARDS */}
        <div className={styles.groupGrid}>
          {visibleGroups.map((g) => (
            <article className={styles.groupCard} key={g._id}>
              <div className={styles.groupCardTop}>
                <div className={styles.glyph}>
                  <Users size={19} />
                </div>
                <span
                  className={`${styles.status} ${g.status === "active" ? styles.statusActive : ""}`}
                >
                  {String(g.status || "registration").replace("_", " ")}
                </span>
              </div>
              <h3>{g.name}</h3>
              <p>{g.description || "No group description added yet."}</p>
              <div className={styles.groupMetrics}>
                <div>
                  <small>Interns</small>
                  <b>{g.internCount || 0}</b>
                </div>
                <div>
                  <small>Duration</small>
                  <b>{g.durationDays || 28} days</b>
                </div>
                <div>
                  <small>Start date</small>
                  <b>{date(g.actualStartDate || g.plannedStartDate)}</b>
                </div>
              </div>
              <div className={styles.cardActions}>
                {!["completed", "completion_pending"].includes(g.status) && (
                  <button onClick={() => openManualIntern(g)}>
                    <Plus size={14} /> <div>Add Intern</div>
                  </button>
                )}
                <button
                  onClick={async () => {
                    setTarget(g);
                    setGroupInterns([]);
                    setModal("details");
                    try {
                      const r = await api(`/groups/${g._id}/interns`);
                      setGroupInterns(r.interns || []);
                    } catch (e) {
                      toast(e.message, "error");
                    }
                  }}
                >
                  <Users size={14} /> Details
                </button>
                <button onClick={() => groupAction("invite", g)}>
                  <LinkIcon size={14} /> Get link
                </button>

                <button onClick={() => openGroup(g)}>
                  <Edit3 size={14} /> Edit
                </button>

                <button
                  onClick={() => groupAction("attendanceExport", g)}
                  title="Export this group's attendance to Excel"
                >
                  <Download size={14} />
                  Export Excel
                </button>

                <button
                  onClick={() => groupAction("attendanceToday", g)}
                  title="Export only today's attendance"
                >
                  <Download size={14} />
                  Export Today
                </button>

                <button
                  onClick={() => groupAction("attendanceYesterday", g)}
                  title="Export only yesterday's attendance"
                >
                  <Download size={14} />
                  Export Yesterday
                </button>

                <button onClick={() => groupAction("reset", g)}>
                  <RefreshCw size={14} /> Reset link
                </button>

                {/* {g.status === "completion_pending" && (
                    <button
                      className={styles.greenBtn}
                      onClick={() => groupAction("approveComplete", g)}
                    >
                      <ShieldCheck size={14} /> Second approval
                    </button>
                  )} */}
                {g.status === "completed" && (
                  <button onClick={() => groupAction("export", g)}>
                    <Download size={14} /> Export full CSV
                  </button>
                )}
                <button
                  onClick={() => setLorGroup(g)}
                  title="Generate Letter of Recommendation selection list"
                  className={styles.generateLORBtn}
                >
                  <FileText size={14} />
                  LOR List
                </button>
                <button
                  onClick={() => setStipendGroup(g)}
                  title="Generate the stipend approval list for this group"
                  className={styles.generateStipendBtn}
                >
                  <Wallet size={14} />
                  Stipend List
                </button>
                <button
                  onClick={() => setIndividualLorGroup(g)}
                  title="Generate and send individual Letters of Recommendation"
                  className={styles.generateLORBtn}
                >
                  <FileText size={14} />
                  Individual LOR
                </button>
                <button
                  onClick={() => openProjectAssignment(g)}
                  title="Automatically assign domain-matched projects to this group's interns"
                  className={styles.assignProjectGroupBtn}
                >
                  <FolderKanban size={14} />
                  Assign Project
                </button>
                <div
                  className={`flex gap-3 mt-1 md:w-full justify-center ${styles.actionCont} `}
                >
                  {g.status === "registration" && (
                    <button
                      className={`${styles.greenBtn} w-[60%]`}
                      onClick={() => groupAction("start", g)}
                    >
                      <Play size={14} /> Start internship
                    </button>
                  )}
                  {g.status === "active" && (
                    <button
                      className={`${styles.amberBtn} w-[60%]`}
                      onClick={() => groupAction("complete", g)}
                    >
                      <CheckCircle2 size={14} /> Complete group
                    </button>
                  )}
                  {g.status === "completion_pending" && (
                    <button
                      className={`${styles.greenBtn} w-[60%]`}
                      onClick={() => groupAction("approveComplete", g)}
                    >
                      <ShieldCheck size={14} /> Second approval
                    </button>
                  )}
                  <button
                    className={`${styles.dangerBtn} ${g.status !== "registration" && g.status !== "active" && g.status !== "completion_pending" ? "w-full" : "w-[40%]"}`}
                    onClick={() => groupAction("delete", g)}
                  >
                    <Trash2 size={14} /> Delete group
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {visibleGroups.length === 0 && (
          <div className={styles.groupEmptyState}>
            {groups.length === 0
              ? "No groups yet. Create your first group to generate a secure registration link."
              : appliedGroupSearch
                ? "No groups match your search in this category."
                : "There are no groups in this category yet."}
          </div>
        )}
        {lorGroup && (
          <LORGenerator
            group={lorGroup}
            onClose={() => setLorGroup(null)}
            onSuccess={() => setLorGroup(null)}
          />
        )}
        {individualLorGroup && (
          <IndividualLORGenerator
            group={individualLorGroup}
            onClose={() => setIndividualLorGroup(null)}
          />
        )}
        {stipendGroup && (
          <StipendListGenerator
            group={stipendGroup}
            onClose={() => setStipendGroup(null)}
            onSuccess={() => setStipendGroup(null)}
          />
        )}
        {modal === "group" && (
          <Modal
            title={editing ? "Edit group details" : "Create internship group"}
            close={() => setModal("")}
          >
            <form className={styles.formGrid} onSubmit={submitGroup}>
              <label>
                Group name
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  minLength={3}
                  placeholder="VELoop Rewards Internship — Group 01"
                />
              </label>
              <label>
                WhatsApp group code
                <input
                  value={form.whatsappGroupCode}
                  onChange={(e) =>
                    setForm({ ...form, whatsappGroupCode: e.target.value })
                  }
                  required
                  placeholder="Code from group description"
                />
              </label>
              <label>
                {editing &&
                groups.find((g) => g._id === editing)?.status === "active"
                  ? "Actual start date"
                  : "Planned start date"}
                <input
                  type="date"
                  value={
                    editing &&
                    groups.find((g) => g._id === editing)?.status === "active"
                      ? form.actualStartDate || ""
                      : form.plannedStartDate
                  }
                  onChange={(e) =>
                    setForm({
                      ...form,
                      [editing &&
                      groups.find((g) => g._id === editing)?.status === "active"
                        ? "actualStartDate"
                        : "plannedStartDate"]: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Internship duration (days)
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={form.durationDays}
                  onChange={(e) =>
                    setForm({ ...form, durationDays: Number(e.target.value) })
                  }
                  required
                />
              </label>
              <label className={styles.full}>
                Group description
                <textarea
                  rows="3"
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Internal notes or group instructions"
                />
              </label>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                >
                  Cancel
                </button>
                <button className={styles.primary} disabled={busy}>
                  <Save size={15} />
                  {busy ? "Saving…" : "Save group"}
                </button>
              </div>
            </form>
          </Modal>
        )}

        {modal === "addIntern" && (
          <Modal title="Add Intern to Group" close={() => setModal("")}>
            <p className={styles.modalSub}>
              Add an intern manually to <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>. Offer-letter
              verification is not required.
            </p>

            <form className={styles.formGrid} onSubmit={submitManualIntern}>
              <label>
                Full name
                <input
                  required
                  minLength={2}
                  value={manualIntern.name}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      name: e.target.value,
                    })
                  }
                  placeholder="Enter full name"
                />
              </label>

              <label>
                Email address
                <input
                  type="email"
                  required
                  value={manualIntern.email}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      email: e.target.value,
                    })
                  }
                  placeholder="intern@example.com"
                />
              </label>

              <label>
                Intern ID
                <input
                  required
                  value={manualIntern.internId}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      internId: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="VLRINT20269XXXX"
                />
              </label>

              <label>
                Login password
                <input
                  type="password"
                  required
                  minLength={10}
                  value={manualIntern.password}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      password: e.target.value,
                    })
                  }
                  placeholder="Minimum 10 characters"
                />
              </label>

              {/* <label>
                Internship domain
                <input
                  required
                  value={manualIntern.domain}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      domain: e.target.value,
                    })
                  }
                  placeholder="Frontend Development"
                />
              </label> */}
              <label>
                Internship domain
                <select
                  required
                  value={manualIntern.domain}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      domain: e.target.value,
                    })
                  }
                >
                  <option value="">Select internship domain</option>
                  <option value="Frontend Development">
                    Frontend Development
                  </option>
                  <option value="Backend Development">
                    Backend Development
                  </option>
                  <option value="Full Stack Development">
                    Full Stack Development
                  </option>
                  <option value="UI/UX Design">UI/UX Design</option>
                  <option value="Graphic Design">Graphic Design</option>
                  <option value="App Development">App Development</option>
                  <option value="Data Analytics">Data Analytics</option>
                  <option value="Digital Marketing">Digital Marketing</option>
                  <option value="Content Writing">Content Writing</option>
                </select>
              </label>

              <label>
                WhatsApp number
                <input
                  value={manualIntern.whatsappNumber}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      whatsappNumber: e.target.value,
                    })
                  }
                  placeholder="Enter phone number"
                />
              </label>

              <label>
                Gender
                <select
                  value={manualIntern.gender}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      gender: e.target.value,
                    })
                  }
                >
                  <option value="">Prefer not to specify</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </label>

              <label>
                Internship start date
                <input
                  type="date"
                  value={manualIntern.internshipStartDate}
                  onChange={(e) =>
                    setManualIntern({
                      ...manualIntern,
                      internshipStartDate: e.target.value,
                    })
                  }
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                  disabled={busy}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.primary}
                  disabled={busy}
                >
                  <Plus size={15} />
                  <span>{busy ? "Adding..." : "Add Intern"}</span>
                </button>
              </div>
            </form>
          </Modal>
        )}

        {modal === "assignProjects" && (
          <Modal
            title="Automatically assign projects"
            close={closeProjectAssignment}
          >
            <div className={styles.projectAssignIntro}>
              <div className={styles.projectAssignIntroIcon}><FolderKanban size={18} /></div>
              <div>
                <strong>{projectAssignGroup?.name || "Internship group"}</strong>
                <p>Projects are matched to each intern's domain and assigned sequentially within that domain.</p>
              </div>
            </div>

            {projectAssignResult ? (
              <div className={styles.projectAssignResultWrap}>
                <div className={styles.projectAssignSummary}>
                  <div><strong>{projectAssignResult.queued || 0}</strong><span>Queued</span></div>
                  <div><strong>{projectAssignResult.skipped || 0}</strong><span>Skipped</span></div>
                  <div><strong>{projectAssignResult.failed || 0}</strong><span>Failed</span></div>
                  <div><strong>{projectAssignResult.total || 0}</strong><span>Processed</span></div>
                </div>
                <p className={styles.projectAssignResultNote}>
                  Every successfully queued project email will be processed by the existing Session Mail queue. The existing project reminder is scheduled after the initial assignment email is sent successfully.
                </p>
                <div className={styles.projectAssignResultList}>
                  {(projectAssignResult.results || []).map((item, index) => (
                    <div className={styles.projectAssignResultRow} key={`${item.internId || item.email || index}-${index}`}>
                      <div className={styles.projectAssignResultIdentity}>
                        <strong>{item.name || item.internId || item.email || "Intern"}</strong>
                        <span>{item.internId || item.email || "—"} · {item.domain || "Domain not set"}</span>
                      </div>
                      {item.assignment?.projectId ? (
                        <span className={styles.projectAssignedId}>{item.assignment.projectId}</span>
                      ) : (
                        <span className={styles.projectAssignmentIssue}>{item.reason || item.error || "Skipped"}</span>
                      )}
                    </div>
                  ))}
                </div>
                <div className={styles.modalActions}>
                  <button type="button" className={styles.primary} onClick={closeProjectAssignment}>Done</button>
                </div>
              </div>
            ) : (
              <form onSubmit={submitGroupProjectAssignment} className={styles.projectAssignForm}>
                <div className={styles.projectAssignModeGrid}>
                  <label className={`${styles.projectAssignModeCard} ${projectAssignMode === "all" ? styles.projectAssignModeActive : ""}`}>
                    <input
                      type="radio"
                      name="groupProjectAssignMode"
                      value="all"
                      checked={projectAssignMode === "all"}
                      onChange={() => setProjectAssignMode("all")}
                    />
                    <span><strong>Assign ALL</strong><small>Assign a domain-matched project to every eligible registered intern in this group. Manually added accounts are excluded.</small></span>
                  </label>
                  <label className={`${styles.projectAssignModeCard} ${projectAssignMode === "selected" ? styles.projectAssignModeActive : ""}`}>
                    <input
                      type="radio"
                      name="groupProjectAssignMode"
                      value="selected"
                      checked={projectAssignMode === "selected"}
                      onChange={() => setProjectAssignMode("selected")}
                    />
                    <span><strong>Assign selected</strong><small>Select specific eligible registered interns who should receive projects. Manually added accounts are excluded.</small></span>
                  </label>
                </div>

                <div className={styles.projectAssignDateGrid}>
                  <label>
                    <span>Assigned date</span>
                    <input type="date" value={projectAssignedDate} onChange={(event) => setProjectAssignedDate(event.target.value)} required />
                  </label>
                  <label>
                    <span>Override duration (days) · optional</span>
                    <input type="number" min="1" max="3650" value={projectDurationDays} onChange={(event) => setProjectDurationDays(event.target.value)} placeholder="Use each project's default duration" />
                  </label>
                </div>

                <div className={styles.projectInternListHeader}>
                  <div><strong>Eligible interns</strong><small>Only active registered interns are listed. Manually added accounts are excluded.</small></div>
                  <span>{projectEligibleInterns.length}</span>
                </div>

                {projectEligibleLoading ? (
                  <div className={styles.projectInternSkeleton} role="status" aria-label="Loading group interns">
                    {Array.from({ length: 5 }, (_, index) => (
                      <div className={styles.projectInternSkeletonRow} key={index}>
                        <i /><span /><b />
                      </div>
                    ))}
                  </div>
                ) : projectEligibleError ? (
                  <div className={styles.projectAssignError}>{projectEligibleError}</div>
                ) : (
                  <>
                    {projectAssignMode === "all" ? (
                      <div className={styles.projectAssignAllNote}>
                        <strong>{projectEligibleInterns.length} eligible registered intern(s) will be processed.</strong>
                        <span>Manually added accounts are excluded. Interns without a configured active project domain will be reported as skipped.</span>
                      </div>
                    ) : null}
                    <div className={styles.projectInternList}>
                      {projectEligibleInterns.map((intern) => {
                        const rowContent = (
                          <>
                            {projectAssignMode === "selected" ? (
                              <input
                                type="checkbox"
                                checked={projectSelectedInternIds.includes(String(intern._id))}
                                onChange={(event) => toggleProjectIntern(intern._id, event.target.checked)}
                              />
                            ) : null}
                            <span className={styles.projectInternIdentity}>
                              <strong>{intern.name || "Unnamed intern"}</strong>
                              <small>{intern.internId || "No intern ID"} · {intern.email || "No email"}</small>
                            </span>
                            <span className={styles.projectInternMeta}>
                              <span className={styles.projectDomainTag}>{intern.domain || "Domain not set"}</span>
                            </span>
                          </>
                        );
                        return projectAssignMode === "selected" ? (
                          <label className={styles.projectInternOption} key={intern._id}>{rowContent}</label>
                        ) : (
                          <div className={styles.projectInternOption} key={intern._id}>{rowContent}</div>
                        );
                      })}
                      {!projectEligibleInterns.length ? <p className={styles.projectAssignEmpty}>No active interns were found in this group.</p> : null}
                    </div>
                  </>
                )}

                <div className={styles.projectAssignSequenceNote}>
                  <strong>Sequential domain allocation</strong>
                  <span>Within each domain, projects are assigned in Project ID order (001 → 002 → 003). The sequence restarts at the first project only after the active projects in that domain have all been used. Each domain maintains its own sequence.</span>
                </div>

                <div className={styles.modalActions}>
                  <button type="button" className={styles.ghost} onClick={closeProjectAssignment} disabled={projectAssignBusy}>Cancel</button>
                  <button type="submit" className={styles.assignProjectSubmit} disabled={projectAssignBusy || projectEligibleLoading || Boolean(projectEligibleError) || !projectEligibleInterns.length || (projectAssignMode === "selected" && !projectSelectedInternIds.length)}>
                    {projectAssignBusy ? <><Loader2 size={15} className={styles.projectAssignSpinner} /> Queueing projects…</> : <><FolderKanban size={15} /> {projectAssignMode === "all" ? `Assign all ${projectEligibleInterns.length}` : `Assign ${projectSelectedInternIds.length} selected`}</>}
                  </button>
                </div>
              </form>
            )}
          </Modal>
        )}

        {modal === "deleteGroup" && (
          <Modal
            title="Delete Internship Group"
            close={() => {
              if (busy) return;
              setModal("");
              setDeletePassword("");
              setDeleteFirstApproved(false);
            }}
          >
            <div className={styles.modalSub}>
              <p>
                You are requesting permanent deletion of <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              </p>

              <p>
                {deleteFirstApproved
                  ? "First approval completed. A different authorized admin must now enter their password."
                  : "This action requires approval from two different administrators."}
              </p>

              {target?.status !== "completed" && (
                <p>
                  Only an empty group can be deleted. Groups containing interns
                  cannot be deleted.
                </p>
              )}

              {target?.status === "completed" && (
                <p>
                  The completed group's archive must already exist before
                  deletion.
                </p>
              )}
            </div>

            <form className={styles.formGrid} onSubmit={submitDeleteGroup}>
              <label className={styles.full}>
                {deleteFirstApproved
                  ? "Second administrator password"
                  : "First administrator password"}

                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your admin password"
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setDeletePassword("");
                    setDeleteFirstApproved(false);
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.dangerBtn}
                  disabled={busy}
                >
                  <Trash2 size={15} />
                  {busy
                    ? "Processing..."
                    : deleteFirstApproved
                      ? "Confirm with second admin"
                      : "Submit first approval"}
                </button>
              </div>
            </form>
          </Modal>
        )}

        {/* =====================================================
    GROUP COMPLETION APPROVAL MODAL
===================================================== */}

        {modal === "groupCompletionApproval" && (
          <Modal
            title={
              completionApprovalStep === "first"
                ? "First Completion Approval"
                : "Second Completion Approval"
            }
            close={() => {
              if (busy) return;

              setModal("");
              setCompletionPassword("");
              setTarget(null);
            }}
          >
            <div className={styles.completionApproval}>
              {/* APPROVAL INTRODUCTION */}

              <div
                className={`${styles.completionApprovalBanner} ${
                  completionApprovalStep === "first"
                    ? styles.completionApprovalBannerFirst
                    : styles.completionApprovalBannerSecond
                }`}
              >
                <div className={styles.completionApprovalIcon}>
                  <ShieldCheck size={25} />
                </div>

                <div className={styles.completionApprovalIntro}>
                  <span className={styles.completionApprovalStep}>
                    {completionApprovalStep === "first"
                      ? "APPROVAL 01 OF 02"
                      : "APPROVAL 02 OF 02"}
                  </span>

                  <h3>
                    {completionApprovalStep === "first"
                      ? "Initiate Group Completion"
                      : "Finalize Group Completion"}
                  </h3>

                  <p>
                    {completionApprovalStep === "first"
                      ? "Authenticate your administrator account to record the first completion approval."
                      : "The first approval has already been recorded. A different administrator must authenticate to finalize this group."}
                  </p>
                </div>
              </div>

              {/* GROUP INFORMATION */}

              <div className={styles.completionApprovalMeta}>
                <div className={styles.completionApprovalMetaItem}>
                  <span>Group name</span>
                  <strong>{target?.name || "—"}</strong>
                </div>

                <div className={styles.completionApprovalMetaItem}>
                  <span>Current status</span>
                  <strong>
                    {String(target?.status || "—").replace(/_/g, " ")}
                  </strong>
                </div>

                <div className={styles.completionApprovalMetaItem}>
                  <span>Total interns</span>
                  <strong>{target?.internCount ?? 0}</strong>
                </div>

                <div className={styles.completionApprovalMetaItem}>
                  <span>Approval stage</span>
                  <strong>
                    {completionApprovalStep === "first"
                      ? "First administrator"
                      : "Second administrator"}
                  </strong>
                </div>
              </div>

              {/* IMPORTANT NOTICE */}

              <div className={styles.completionApprovalNotice} role="note">
                <AlertTriangle size={18} />

                <p>
                  {completionApprovalStep === "first"
                    ? "After your approval, another authorized administrator must provide the second approval. The same administrator cannot complete both approval stages."
                    : "Use a different authorized administrator account from the one used for the first approval. The group will be marked completed after successful verification."}
                </p>
              </div>

              {/* PASSWORD AUTHENTICATION */}

              <form
                className={styles.completionApprovalForm}
                onSubmit={submitGroupCompletionApproval}
              >
                <label className={styles.completionApprovalField}>
                  <span>
                    Administrator Password
                    <strong>*</strong>
                  </span>

                  <input
                    type="password"
                    name="completionAdminPassword"
                    autoComplete="current-password"
                    required
                    autoFocus
                    value={completionPassword}
                    onChange={(e) => setCompletionPassword(e.target.value)}
                    placeholder="Enter your administrator password"
                    disabled={busy}
                  />

                  <small>
                    Your password will be securely verified by the backend.
                  </small>
                </label>

                {/* MODAL ACTIONS */}

                <div className={styles.completionApprovalActions}>
                  <button
                    type="button"
                    className={styles.ghost}
                    disabled={busy}
                    onClick={() => {
                      setModal("");
                      setCompletionPassword("");
                      setTarget(null);
                    }}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className={`${styles.completionApprovalSubmit} ${
                      completionApprovalStep === "second"
                        ? styles.completionApprovalSubmitSecond
                        : ""
                    }`}
                    disabled={busy || !completionPassword.trim()}
                  >
                    <ShieldCheck size={16} />

                    {busy
                      ? "Verifying approval..."
                      : completionApprovalStep === "first"
                        ? "Submit First Approval"
                        : "Approve & Complete Group"}
                  </button>
                </div>
              </form>
            </div>
          </Modal>
        )}

        {modal === "invite" && (
          <Modal title="Group registration link" close={() => setModal("")}>
            <p className={styles.modalSub}>
              Share this unique link with interns in <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              Resetting the link invalidates the previous invitation.
            </p>
            <div className={styles.copyField}>
              <input readOnly value={inviteUrl} />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(inviteUrl);
                  toast("Invitation link copied.");
                }}
              >
                <Copy size={15} /> Copy
              </button>
            </div>
          </Modal>
        )}
        {modal === "details" && (
          <Modal
            title={target?.name || "Group details"}
            close={() => setModal("")}
          >
            <div className={styles.detailsGrid}>
              <div>
                <small>Current status</small>
                <b>{target?.status}</b>
              </div>
              <div>
                <small>Intern count</small>
                <b>{target?.internCount || 0}</b>
              </div>
              <div>
                <small>Duration</small>
                <b>{target?.durationDays || 28} days</b>
              </div>
              <div>
                <small>Start date</small>
                <b>
                  {date(target?.actualStartDate || target?.plannedStartDate)}
                </b>
              </div>
            </div>
            <h3 style={{ fontSize: 12, margin: "20px 0 8px" }}>
              Interns in this group ({groupInterns.length})
            </h3>
            {/* <div className={styles.tableWrap} style={{ marginBottom: 14 }}>
              <table style={{ minWidth: 420 }}>
                <thead>
                  <tr>
                    <th>Intern</th>
                    <th>Intern ID</th>
                    <th>Domain</th>
                  </tr>
                </thead>
                <tbody>
                  {groupInterns.map((i) => (
                    <tr key={i._id}>
                      <td>
                        <b><InternName name={i.name} badge={i.badge} /></b>
                        <small>{i.email}</small>
                      </td>
                      <td className={styles.code}>{i.internId}</td>
                      <td>{i.domain || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!groupInterns.length && (
                <div
                  style={{ padding: 15, fontSize: 10, color: "var(--muted)" }}
                >
                  Loading group interns or no interns have joined yet.
                </div>
              )}
            </div> */}

            <div className={styles.tableWrap} style={{ marginBottom: 14 }}>
              <table style={{ minWidth: 850 }}>
                <thead>
                  <tr>
                    <th>Intern</th>
                    <th>Intern ID</th>
                    <th>Domain</th>
                    <th>Attended</th>
                    <th>Missed</th>
                    <th>Attendance %</th>
                    <th>Missed %</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {groupInterns.map((i) => {
                    const summary = i.attendanceSummary || {};
                    const percentage = Number(
                      summary.attendancePercentage || 0,
                    );
                    const terminated =
                      i.status === "terminated" ||
                      i.termination?.isTerminated === true;

                    return (
                      <tr key={i._id}>
                        {/* <td>
                          <b><InternName name={i.name} badge={i.badge} /></b>
                          <small>{i.email}</small>
                        </td> */}
                        <td>
                          <div className={styles.internNameCell}>
                            <b><InternName name={i.name} badge={i.badge} /></b>

                            {i.offerSentStatus === "manual_admin_addition" && (
                              <span className={styles.addedTag}>Added</span>
                            )}
                          </div>

                          <small>{i.email}</small>
                        </td>

                        <td className={styles.code}>{i.internId}</td>

                        <td>{i.domain || "—"}</td>

                        <td>
                          <b style={{ color: "#16834A" }}>
                            {summary.attended ?? 0}
                          </b>
                          {" / "}
                          <span style={{ color: "#2563EB" }}>
                            {summary.total ?? 0}
                          </span>
                        </td>

                        <td>
                          <b style={{ color: "#DC3545" }}>
                            {summary.missed ?? 0}
                          </b>
                        </td>

                        <td>
                          <b
                            style={{
                              color: percentage >= 75 ? "#16834A" : "#DC3545",
                            }}
                          >
                            {percentage.toFixed(2)}%
                          </b>
                        </td>

                        <td>
                          <b style={{ color: "#DC3545" }}>
                            {Number(summary.missedPercentage || 0).toFixed(2)}%
                          </b>
                        </td>

                        {/* <td>
                          <span
                            style={{
                              color: terminated ? "#DC3545" : "#16834A",
                              fontWeight: 700,
                              textTransform: "capitalize",
                            }}
                          >
                            {terminated ? "Terminated" : "Active"}
                          </span>
                        </td> */}

                        <td>
                          <span
                            style={{
                              color: terminated ? "#DC3545" : "#16834A",
                              fontWeight: 700,
                              textTransform: "capitalize",
                            }}
                          >
                            {terminated ? "Terminated" : "Active"}
                          </span>
                        </td>

                        <td>
                          <div className={styles.internActions}>
                            {terminated ? (
                              <button
                                type="button"
                                className={styles.reinstateBtn}
                                onClick={() =>
                                  openReinstatement(i, target?._id)
                                }
                              >
                                <ShieldCheck size={13} />
                                Reinstate
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={styles.terminateBtn}
                                onClick={() => openTermination(i, target?._id)}
                              >
                                <Power size={13} />
                                Terminate
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {!groupInterns.length && (
                <div
                  style={{
                    padding: 15,
                    fontSize: 10,
                    color: "var(--muted)",
                  }}
                >
                  Loading group interns or no interns have joined yet.
                </div>
              )}
            </div>

            <button
              className={styles.primary}
              onClick={() => {
                setModal("");
                location.href = "/admin/interns?groupId=" + target?._id;
              }}
            >
              View intern directory <ArrowUpRight size={15} />
            </button>
          </Modal>
        )}
        {modal === "terminateIntern" && (
          <Modal
            title={<>Terminate <InternName name={target?.name} badge={target?.badge} fallback="intern" /></>}
            close={() => {
              if (busy) return;
              setModal("");
              setTerminationReason("");
            }}
          >
            <div className={styles.modalSub}>
              <p>
                You are about to revoke internship access for{" "}
                <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              </p>
              <p>
                This action will be recorded in the intern's termination
                history.
              </p>
            </div>

            <form className={styles.formGrid} onSubmit={submitTermination}>
              <label className={styles.full}>
                Reason for termination
                <textarea
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={4}
                  value={terminationReason}
                  onChange={(e) => setTerminationReason(e.target.value)}
                  placeholder="Explain why this intern is being terminated..."
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setTerminationReason("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.terminateBtn}
                  disabled={busy}
                >
                  <Power size={14} />
                  {busy ? "Processing..." : "Confirm termination"}
                </button>
              </div>
            </form>
          </Modal>
        )}

        {modal === "reinstateIntern" && (
          <Modal
            title={<>Reinstate <InternName name={target?.name} badge={target?.badge} fallback="intern" /></>}
            close={() => {
              if (busy) return;
              setModal("");
              setReinstatementNote("");
            }}
          >
            <div className={styles.modalSub}>
              <p>
                You are restoring internship access for <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              </p>
              <p>
                Previous termination records will remain available in the
                intern's history.
              </p>
            </div>

            <form className={styles.formGrid} onSubmit={submitReinstatement}>
              <label className={styles.full}>
                Reinstatement note (optional)
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={reinstatementNote}
                  onChange={(e) => setReinstatementNote(e.target.value)}
                  placeholder="Enter the reason for reinstating this intern..."
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setReinstatementNote("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.reinstateBtn}
                  disabled={busy}
                >
                  <ShieldCheck size={14} />
                  {busy ? "Processing..." : "Confirm reinstatement"}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  // if (path === "/admin/approvals")
  //   return (
  //     <ApprovalsPage
  //       title={title}
  //       data={data}
  //       groups={groups}
  //       loading={loading}
  //       busy={busy}
  //       groupFilter={groupFilter}
  //       setGroupFilter={(value) => {
  //         setGroupFilter(value);
  //         setSelected([]);
  //       }}
  //       sessionFilter={sessionFilter}
  //       setSessionFilter={(value) => {
  //         setSessionFilter(value);
  //         setSelected([]);
  //       }}
  //       selected={selected}
  //       setSelected={setSelected}
  //       onRefresh={load}
  //       onApproveSelected={() => approve(false)}
  //       onApproveAllInGroup={() => approve(true)}
  //       formatDate={date}
  //     />
  //   );
  if (path === "/admin/approvals") {
    return (
      <ApprovalsPage
        approvals={data}
        approvalError={approvalError}
        groups={groups}
        approvalGroup={groupFilter}
        setApprovalGroup={(value) => {
          setGroupFilter(value);
          setSelected([]);
        }}
        approvalSession={sessionFilter}
        setApprovalSession={(value) => {
          setSessionFilter(value);
          setSelected([]);
        }}
        selectedApprovals={selected}
        setSelectedApprovals={setSelected}
        loadApprovals={load}
        approveSelected={approve}
        rejectSelected={rejectSelected}
        refreshing={loading}
        busy={busy}
      />
    );
  }

  if (path === "/admin/interns")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Search registered interns and review their group assignment and contact details."
          action={
            <button className={styles.ghost} onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
          }
        />
        <div className={styles.filters}>
          <div className={styles.search}>
            <Search size={16} />
            <input
              placeholder="Search name, email, intern ID, phone or domain"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setInternPage(1);
              }}
            />
          </div>
          <Select
            label="All groups"
            value={groupFilter}
            onChange={(value) => {
              setGroupFilter(value);
              setInternPage(1);
            }}
            options={groups.map((g) => ({ label: g.name, value: g._id }))}
          />
        </div>
        <DataTable
          headers={[
            "Intern",
            "Intern ID",
            "Contact",
            "Domain",
            "Group",
            "Start date",
            "InternCash",
            "Status",
            "Actions",
          ]}
          rows={data.map((x) => (
            <tr key={x._id}>
              <td>
                <b><InternName name={x.name} badge={x.badge} /></b>
                <small>{x.email}</small>
              </td>
              <td className={styles.code}>{x.internId}</td>
              <td>{x.whatsappNumber || "—"}</td>
              <td>{x.domain || "—"}</td>
              <td>{x.group?.name || groupName(x)}</td>
              <td>{date(x.internshipStartDate)}</td>
              <td>
                <b>{x.internCashBalance ?? 0} IC</b>
                <button
                  className={styles.iconButton}
                  onClick={() => {
                    setTarget(x);
                    setExtra({
                      ...extra,
                      transferTarget:
                        groups.find(
                          (g) =>
                            g._id !== (x.group?._id || x.group) &&
                            g.status !== "completed",
                        )?._id || "",
                      transferReason: "",
                    });
                    setModal("transfer");
                  }}
                  title="Transfer intern to another group"
                >
                  <ArrowUpRight size={14} />
                </button>
              </td>

              <td>
                {x.status === "terminated" ||
                x.termination?.isTerminated === true ? (
                  <span className={styles.terminatedStatus}>Terminated</span>
                ) : (
                  <span className={styles.activeStatus}>Active</span>
                )}
              </td>

              <td>
                {x.group?._id ? (
                  x.status === "terminated" ||
                  x.termination?.isTerminated === true ? (
                    <button
                      type="button"
                      className={styles.reinstateBtn}
                      onClick={() => openReinstatement(x, x.group._id)}
                    >
                      <ShieldCheck size={13} />
                      Reinstate
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.terminateBtn}
                      onClick={() => openTermination(x, x.group._id)}
                    >
                      <Power size={13} />
                      Terminate
                    </button>
                  )
                ) : (
                  <span>—</span>
                )}
              </td>
            </tr>
          ))}
        />
        <PaginationControls pagination={internPagination} itemLabel="interns" onPageChange={setInternPage} />
        {data.length === 0 && <Empty text="No interns match this search." />}
        {modal === "transfer" && (
          <Modal
            title={`Transfer ${target?.name || "intern"} to another group`}
            close={() => setModal("")}
          >
            <form
              className={styles.formGrid}
              onSubmit={(e) => {
                e.preventDefault();
                const source =
                  target?.group?._id ||
                  target?.group ||
                  groups.find((g) => g._id === extra.transferTarget)?._id;
                run(
                  () =>
                    api(`/groups/${source || groups[0]?._id}/transfer-intern`, {
                      method: "POST",
                      body: {
                        internId: target?.internId || target?._id,
                        targetGroupId: extra.transferTarget,
                        reason: extra.transferReason || "Admin transfer",
                      },
                    }),
                  "Intern transferred successfully.",
                );
              }}
            >
              <label className={styles.full}>
                Destination group
                <select
                  required
                  value={extra.transferTarget || ""}
                  onChange={(e) =>
                    setExtra({ ...extra, transferTarget: e.target.value })
                  }
                >
                  <option value="">Choose a group</option>
                  {groups
                    .filter(
                      (g) =>
                        g.status !== "completed" &&
                        g._id !== (target?.group?._id || target?.group),
                    )
                    .map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className={styles.full}>
                Transfer reason
                <input
                  value={extra.transferReason || ""}
                  onChange={(e) =>
                    setExtra({ ...extra, transferReason: e.target.value })
                  }
                  placeholder="Optional reason for audit history"
                />
              </label>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                >
                  Cancel
                </button>
                <button className={styles.primary} disabled={busy}>
                  <ArrowUpRight size={15} /> Transfer intern
                </button>
              </div>
            </form>
          </Modal>
        )}

        {modal === "terminateIntern" && (
          <Modal
            title={<>Terminate <InternName name={target?.name} badge={target?.badge} fallback="intern" /></>}
            close={() => {
              if (busy) return;
              setModal("");
              setTerminationReason("");
            }}
          >
            <div className={styles.modalSub}>
              <p>
                You are about to revoke internship access for{" "}
                <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              </p>
              <p>
                This action will be recorded in the intern's termination
                history.
              </p>
            </div>

            <form className={styles.formGrid} onSubmit={submitTermination}>
              <label className={styles.full}>
                Reason for termination
                <textarea
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={4}
                  value={terminationReason}
                  onChange={(e) => setTerminationReason(e.target.value)}
                  placeholder="Explain why this intern is being terminated..."
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setTerminationReason("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.terminateBtn}
                  disabled={busy}
                >
                  <Power size={14} />
                  {busy ? "Processing..." : "Confirm termination"}
                </button>
              </div>
            </form>
          </Modal>
        )}

        {modal === "reinstateIntern" && (
          <Modal
            title={<>Reinstate <InternName name={target?.name} badge={target?.badge} fallback="intern" /></>}
            close={() => {
              if (busy) return;
              setModal("");
              setReinstatementNote("");
            }}
          >
            <div className={styles.modalSub}>
              <p>
                You are restoring internship access for <b><InternName name={target?.name} badge={target?.badge} fallback="intern" /></b>.
              </p>

              <p>
                Previous termination records will remain available in the
                intern's history.
              </p>
            </div>

            <form className={styles.formGrid} onSubmit={submitReinstatement}>
              <label className={styles.full}>
                Reinstatement note (optional)
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={reinstatementNote}
                  onChange={(e) => setReinstatementNote(e.target.value)}
                  placeholder="Enter the reason for reinstating this intern..."
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setReinstatementNote("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.reinstateBtn}
                  disabled={busy}
                >
                  <ShieldCheck size={14} />
                  {busy ? "Processing..." : "Confirm reinstatement"}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  if (path === "/admin/attendance")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Search attendance by intern and filter history by date range, group and session."
          action={
            <button className={styles.ghost} onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
          }
        />
        <div className={styles.filters}>
          <div className={styles.search}>
            <Search size={16} />
            <input
              type="search"
              aria-label="Search attendance by intern name, email or intern ID"
              placeholder="Search by name, email or intern ID"
              value={attendanceSearch}
              onChange={(e) => {
                setAttendanceSearch(e.target.value);
                setAttendancePage(1);
              }}
            />
          </div>
          <Select
            label="All groups"
            value={groupFilter}
            onChange={(value) => {
              setGroupFilter(value);
              setAttendancePage(1);
            }}
            options={groups.map((g) => ({ label: g.name, value: g._id }))}
          />
          <label className={styles.dateFilter}>
            From
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setAttendancePage(1);
              }}
            />
          </label>
          <label className={styles.dateFilter}>
            To
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setAttendancePage(1);
              }}
            />
          </label>
          <Select
            label="Session"
            value={sessionFilter}
            onChange={(value) => {
              setSessionFilter(value);
              setAttendancePage(1);
            }}
            options={[
              { label: "Session 1", value: "1" },
              { label: "Session 2", value: "2" },
            ]}
          />
          <button className={styles.primary} onClick={load}>
            <Filter size={14} /> Apply filters
          </button>
        </div>
        <DataTable
          headers={[
            "Intern",
            "Group",
            "Date",
            "Session",
            "Status",
            "Approved by",
            "Correction",
          ]}
          rows={data.map((r) => (
            <tr key={r._id}>
              <td>
                <b><InternName name={r.intern?.name} badge={r.intern?.badge} /></b>
                <small>{r.intern?.internId}</small>
              </td>
              <td>{r.intern?.group?.name || r.group?.name || "—"}</td>
              <td>{r.dateKey}</td>
              <td>Session {r.sessionNumber}</td>
              <td>
                <span className={styles.status}>{r.status}</span>
              </td>
              <td>{r.approvedBy?.name || "—"}</td>
              <td>
                <button
                  className={styles.ghost}
                  onClick={() => {
                    setCorrection({
                      internId: r.intern?.internId || r.intern?._id || "",
                      date: r.dateKey,
                      status: "admin_corrected_present",
                      reason: "",
                      sessionNumber: r.sessionNumber,
                    });
                    setModal("correction");
                  }}
                >
                  <Edit3 size={13} /> Correct
                </button>
              </td>
            </tr>
          ))}
        />
        <PaginationControls pagination={attendancePagination} itemLabel="records" onPageChange={setAttendancePage} />
        {data.length === 0 && (
          <Empty text="No records found for the selected filters." />
        )}
        {modal === "correction" && (
          <Modal title="Correct attendance record" close={() => setModal("")}>
            <form
              className={styles.formGrid}
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () =>
                    api("/attendance/admin/correct", {
                      method: "POST",
                      body: correction,
                    }),
                  "Attendance correction saved.",
                );
              }}
            >
              <label>
                Intern ID
                <input
                  value={correction.internId}
                  onChange={(e) =>
                    setCorrection({ ...correction, internId: e.target.value })
                  }
                  required
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={correction.date}
                  onChange={(e) =>
                    setCorrection({ ...correction, date: e.target.value })
                  }
                  required
                />
              </label>
              <label>
                Session
                <select
                  value={correction.sessionNumber}
                  onChange={(e) =>
                    setCorrection({
                      ...correction,
                      sessionNumber: Number(e.target.value),
                    })
                  }
                >
                  <option value={1}>Session 1</option>
                  <option value={2}>Session 2</option>
                </select>
              </label>
              <label>
                Corrected status
                <select
                  value={correction.status}
                  onChange={(e) =>
                    setCorrection({ ...correction, status: e.target.value })
                  }
                >
                  <option value="admin_corrected_present">Present</option>
                  <option value="admin_corrected_absent">Absent</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              <label className={styles.full}>
                Reason for correction
                <textarea
                  rows="3"
                  value={correction.reason}
                  onChange={(e) =>
                    setCorrection({ ...correction, reason: e.target.value })
                  }
                  required
                  minLength={3}
                  placeholder="Explain why this attendance record is being corrected"
                />
              </label>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                >
                  Cancel
                </button>
                <button className={styles.primary} disabled={busy}>
                  <Save size={15} /> Save correction
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );

  if (path === "/wallet") {
    return <RewardsPage user={user} />;
  }

  if (path === "/certification") {
    return <CertificatePage user={user} />;
  }

  // if (path === "/admin/wallet" || path === "/wallet")
  //   return (
  //     <div className={styles.page}>
  //       <Head
  //         title={path === "/wallet" ? "My InternCash wallet" : title}
  //         sub={
  //           path === "/wallet"
  //             ? "Your current balance and every credit or debit in one place."
  //             : "Review credit and debit logs for all interns."
  //         }
  //         action={
  //           <div style={{ display: "flex", gap: 8 }}>
  //             {admin && (
  //               <button
  //                 className={styles.primary}
  //                 onClick={() => setModal("adjust")}
  //               >
  //                 <Plus size={15} /> Adjust balance
  //               </button>
  //             )}
  //             <button className={styles.ghost} onClick={load}>
  //               <RefreshCw size={15} /> Refresh
  //             </button>
  //           </div>
  //         }
  //       />

  //       {/* {path === "/wallet" && (
  //         // <div className={styles.balance}>
  //         //   <small>Available balance</small>
  //         //   <strong>
  //         //     {extra.balance ?? user?.internCashBalance ?? 0} <span>IC</span>
  //         //   </strong>
  //         //   <p>
  //         //     1 InternCash ≈ ₹{extra.conversion ?? 0.5}. Rewards are recorded
  //         //     after approval.
  //         //   </p>
  //         // </div>
  //         // <RewardsPage data={data} />
  //       )} */}

  //       {admin && (
  //         <div className={styles.filters}>
  //           <Select
  //             label="All groups"
  //             value={groupFilter}
  //             onChange={setGroupFilter}
  //             options={groups.map((g) => ({ label: g.name, value: g._id }))}
  //           />
  //           <span className={styles.count}>{data.length} transactions</span>
  //         </div>
  //       )}

  //       {/*  */}
  //       {/* {DataTable({
  //         headers: admin
  //           ? [
  //               "Intern",
  //               "Group",
  //               "Date",
  //               "Transaction",
  //               "Amount",
  //               "Balance after",
  //             ]
  //           : ["Date", "Transaction", "Reference", "Amount", "Balance after"],
  //         rows: data.map((t) => (
  //           <tr key={t._id}>
  //             <td>
  //               {admin ? (
  //                 <>
  //                   <b>{t.intern?.name || "—"}</b>
  //                   <small>{t.intern?.internId || ""}</small>
  //                 </>
  //               ) : (
  //                 date(t.createdAt)
  //               )}
  //             </td>
  //             {admin && <td>{t.group?.name || "—"}</td>}
  //             <td>{admin ? date(t.createdAt) : t.description || t.type}</td>
  //             <td>{admin ? t.description || t.type : t.reference || "—"}</td>
  //             <td
  //               className={
  //                 Number(t.amount) >= 0 ? styles.positive : styles.negative
  //               }
  //             >
  //               {Number(t.amount) > 0 ? "+" : ""}
  //               {t.amount} IC
  //             </td>
  //             <td>{t.balanceAfter ?? "—"} IC</td>
  //           </tr>
  //         )),
  //       })}
  //       {data.length === 0 && <Empty text="No wallet transactions yet." />} */}

  //       {/*  */}
  //       {/* {modal === "adjust" && (
  //         <Modal title="Adjust intern balance" close={() => setModal("")}>
  //           <form
  //             className={styles.formGrid}
  //             onSubmit={(e) => {
  //               e.preventDefault();
  //               run(
  //                 () =>
  //                   api("/wallet/admin/adjust", {
  //                     method: "POST",
  //                     body: adjust,
  //                   }),
  //                 "Wallet balance adjusted and ledger entry recorded.",
  //               );
  //             }}
  //           >
  //             <label className={styles.full}>
  //               Intern ID
  //               <input
  //                 value={adjust.internId}
  //                 onChange={(e) =>
  //                   setAdjust({ ...adjust, internId: e.target.value })
  //                 }
  //                 required
  //                 placeholder="VLRINT202601234"
  //               />
  //             </label>
  //             <label>
  //               Amount (IC)
  //               <input
  //                 type="number"
  //                 value={adjust.amount}
  //                 onChange={(e) =>
  //                   setAdjust({ ...adjust, amount: Number(e.target.value) })
  //                 }
  //                 required
  //                 min="-100000"
  //                 max="100000"
  //               />
  //             </label>
  //             <label className={styles.full}>
  //               Reason
  //               <textarea
  //                 rows="3"
  //                 value={adjust.reason}
  //                 onChange={(e) =>
  //                   setAdjust({ ...adjust, reason: e.target.value })
  //                 }
  //                 required
  //                 placeholder="Reason for credit or debit adjustment"
  //               />
  //             </label>
  //             <div className={styles.modalActions}>
  //               <button
  //                 type="button"
  //                 className={styles.ghost}
  //                 onClick={() => setModal("")}
  //               >
  //                 Cancel
  //               </button>
  //               <button className={styles.primary} disabled={busy}>
  //                 <Save size={15} /> Record adjustment
  //               </button>
  //             </div>
  //           </form>
  //         </Modal>
  //       )} */}

  //       {modal === "adjust" && (
  //         <Modal title="Adjust intern balance" close={() => setModal("")}>
  //           <form
  //             className={styles.formGrid}
  //             onSubmit={(e) => {
  //               e.preventDefault();

  //               const amount = Number(adjust.amount);

  //               if (!Number.isSafeInteger(amount) || amount <= 0) {
  //                 toast("Enter a positive whole-number amount.", "error");
  //                 return;
  //               }

  //               if (adjust.reason.trim().length < 5) {
  //                 toast("Reason must contain at least 5 characters.", "error");
  //                 return;
  //               }

  //               run(
  //                 () =>
  //                   api("/wallet/admin/adjust", {
  //                     method: "POST",
  //                     body: {
  //                       internId: adjust.internId,
  //                       amount,
  //                       direction: adjust.direction,
  //                       reason: adjust.reason.trim(),
  //                     },
  //                   }),
  //                 "Wallet balance adjusted and ledger entry recorded.",
  //               );
  //             }}
  //           >
  //             <label className={styles.full}>
  //               Intern ID
  //               <input
  //                 value={adjust.internId}
  //                 onChange={(e) =>
  //                   setAdjust({
  //                     ...adjust,
  //                     internId: e.target.value.toUpperCase(),
  //                   })
  //                 }
  //                 required
  //                 placeholder="VLRINT202601234"
  //               />
  //             </label>

  //             <label className={styles.full}>
  //               Adjustment type
  //               <select
  //                 value={adjust.direction}
  //                 onChange={(e) =>
  //                   setAdjust({
  //                     ...adjust,
  //                     direction: e.target.value,
  //                   })
  //                 }
  //                 required
  //               >
  //                 <option value="credit">Credit · Add InternCash</option>
  //                 <option value="debit">Debit · Deduct InternCash</option>
  //               </select>
  //             </label>

  //             <label className={styles.full}>
  //               Amount (IC)
  //               <input
  //                 type="number"
  //                 min="1"
  //                 step="1"
  //                 value={adjust.amount}
  //                 onChange={(e) =>
  //                   setAdjust({
  //                     ...adjust,
  //                     amount: e.target.value,
  //                   })
  //                 }
  //                 required
  //               />
  //             </label>

  //             <label className={styles.full}>
  //               Reason
  //               <textarea
  //                 rows="3"
  //                 value={adjust.reason}
  //                 onChange={(e) =>
  //                   setAdjust({
  //                     ...adjust,
  //                     reason: e.target.value,
  //                   })
  //                 }
  //                 minLength={5}
  //                 maxLength={300}
  //                 required
  //                 placeholder="Reason for credit or debit adjustment"
  //               />
  //             </label>

  //             <div className={styles.modalActions}>
  //               <button
  //                 type="button"
  //                 className={styles.ghost}
  //                 onClick={() => setModal("")}
  //               >
  //                 Cancel
  //               </button>

  //               <button className={styles.primary} disabled={busy}>
  //                 <Save size={15} />
  //                 {busy ? "Processing..." : "Record adjustment"}
  //               </button>
  //             </div>
  //           </form>
  //         </Modal>
  //       )}
  //     </div>
  //   );

  if (path === "/admin/wallet") {
    const selectedTransactions = walletDetailIntern
      ? data.filter(
          (t) => String(t.intern?._id || "") === String(walletDetailIntern._id),
        )
      : [];

    const totalCredits = selectedTransactions
      .filter((t) => Number(t.amount) > 0)
      .reduce((sum, t) => sum + Number(t.amount), 0);

    const totalDebits = selectedTransactions
      .filter((t) => Number(t.amount) < 0)
      .reduce((sum, t) => sum + Math.abs(Number(t.amount)), 0);

    const attendance = walletDetailIntern?.attendanceSummary || {};

    return (
      <div className={styles.page}>
        <Head
          title="InternCash Wallet"
          sub="Monitor intern transactions, balances and attendance performance."
          action={
            <button className={styles.ghost} onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
          }
        />

        {/* GROUP FILTER */}
        <div className={styles.filters}>
          <Select
            label="Select internship group"
            value={groupFilter}
            onChange={setGroupFilter}
            options={groups.map((g) => ({
              label: g.name,
              value: g._id,
            }))}
          />

          <div className={styles.search}>
            <Search size={16} />
            <input
              type="text"
              placeholder="Search by name, intern ID or email..."
              value={walletInternSearch}
              onChange={(e) => setWalletInternSearch(e.target.value)}
            />
            {walletInternSearch && (
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setWalletInternSearch("")}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <span className={styles.count}>
            {walletInterns.length} interns · {data.length} transactions
          </span>

          <button
            className={styles.primary}
            onClick={() => {
              setAdjust({
                internId: "",
                amount: 1,
                mode: "credit",
                reason: "",
              });
              setModal("adjust");
            }}
          >
            <Plus size={15} /> Adjust balance
          </button>
        </div>

        {/* INTERN DIRECTORY */}
        <section>
          <Head
            title="Intern directory"
            sub="Select an intern to inspect attendance and complete wallet history."
          />

          {/* {walletInterns.length ? (
            <div className={styles.noticeList}>
              {walletInterns.map((intern) => {
                const summary = intern.attendanceSummary || {};

                const internTransactions = data.filter(
                  (t) => String(t.intern?._id || "") === String(intern._id),
                );

                return (
                  <article className={styles.noticeCard} key={intern._id}>
                    <div className={styles.noticeIcon}>
                      <UserRound size={18} />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b><InternName name={intern.name} badge={intern.badge} /></b>

                      <p>
                        {intern.internId || "No intern ID"}
                        {" · "}
                        {intern.group?.name || "No group"}
                        {" · "}
                        {intern.domain || "Domain not assigned"}
                      </p>

                      <small>
                        {intern.email}
                        {" · "}
                        Attendance: {summary.attendancePercentage ?? 0}%{" · "}
                        Transactions: {internTransactions.length}
                      </small>

                      <div style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className={styles.primary}
                          onClick={() => setWalletDetailIntern(intern)}
                        >
                          <UserRound size={14} />
                          View details
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty text="No interns found in the selected group." />
          )} */}

          {walletInterns.filter((intern) => {
            const query = walletInternSearch.trim().toLowerCase();

            if (!query) return true;

            return [intern.name, intern.internId, intern.email].some((value) =>
              String(value || "")
                .toLowerCase()
                .includes(query),
            );
          }).length ? (
            <div className={styles.noticeList}>
              {walletInterns
                .filter((intern) => {
                  const query = walletInternSearch.trim().toLowerCase();

                  if (!query) return true;

                  return [intern.name, intern.internId, intern.email].some(
                    (value) =>
                      String(value || "")
                        .toLowerCase()
                        .includes(query),
                  );
                })
                .map((intern) => {
                  const summary = intern.attendanceSummary || {};

                  const internTransactions = data.filter(
                    (t) => String(t.intern?._id || "") === String(intern._id),
                  );

                  return (
                    <article className={styles.noticeCard} key={intern._id}>
                      <div className={styles.noticeIcon}>
                        <UserRound size={18} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b><InternName name={intern.name} badge={intern.badge} /></b>

                        <p>
                          {intern.internId || "No intern ID"}
                          {" · "}
                          {intern.group?.name || "No group"}
                          {" · "}
                          {intern.domain || "Domain not assigned"}
                        </p>

                        <small>
                          {intern.email}
                          {" · "}
                          Attendance: {summary.attendancePercentage ?? 0}%
                          {" · "}
                          Transactions: {internTransactions.length}
                        </small>

                        {/* <div style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className={styles.primary}
                            onClick={() => setWalletDetailIntern(intern)}
                          >
                            <UserRound size={14} />
                            View details
                          </button>
                        </div> */}
                        <div
                          style={{
                            marginTop: 10,
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            type="button"
                            className={styles.primary}
                            onClick={() => setWalletDetailIntern(intern)}
                          >
                            <UserRound size={14} />
                            View details
                          </button>

                          <button
                            type="button"
                            className={styles.primary}
                            onClick={() => {
                              setAdjust({
                                internId: intern.internId || intern._id,
                                amount: 1,
                                mode: "credit",
                                reason: "",
                              });
                              setModal("adjust");
                            }}
                          >
                            <Plus size={14} />
                            Adjust balance
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
            </div>
          ) : (
            <Empty
              text={
                walletInternSearch.trim()
                  ? "No interns match your search."
                  : "No interns found in the selected group."
              }
            />
          )}
        </section>

        {/* ALL TRANSACTIONS */}
        <section style={{ marginTop: 24 }}>
          <Head
            title="All wallet transactions"
            sub="Complete transaction history for the selected group."
          />

          {DataTable({
            headers: [
              "Intern",
              "Intern ID",
              "Group",
              "Transaction",
              "Amount",
              "Balance after",
              "Date",
            ],

            rows: data.map((t) => (
              <tr key={t._id}>
                <td>
                  <b><InternName name={t.intern?.name} badge={t.intern?.badge} fallback="Unknown intern" /></b>
                  <small>{t.intern?.email || "—"}</small>
                </td>

                <td className={styles.code}>{t.intern?.internId || "—"}</td>

                <td>{t.group?.name || t.intern?.group?.name || "—"}</td>

                <td>
                  {t.description || String(t.type || "").replaceAll("_", " ")}
                </td>

                <td
                  className={
                    Number(t.amount) >= 0 ? styles.positive : styles.negative
                  }
                >
                  {Number(t.amount) > 0 ? "+" : ""}
                  {t.amount} IC
                </td>

                <td>{t.balanceAfter ?? "—"} IC</td>

                <td>{date(t.createdAt)}</td>
              </tr>
            )),
          })}

          {!data.length && <Empty text="No transactions found." />}
        </section>

        {/* ADJUST INTERN BALANCE MODAL */}
        {modal === "adjust" &&
          (() => {
            const adjustmentIntern = walletInterns.find(
              (intern) =>
                String(intern.internId || "").toUpperCase() ===
                  String(adjust.internId || "").toUpperCase() ||
                String(intern._id) === String(adjust.internId || ""),
            );

            const currentBalance = Number(
              adjustmentIntern?.internCashBalance ?? 0,
            );

            const enteredAmount = Number(adjust.amount);

            const previewBalance =
              adjust.mode === "credit"
                ? currentBalance + enteredAmount
                : adjust.mode === "debit"
                  ? currentBalance - enteredAmount
                  : enteredAmount;

            return (
              <Modal
                title="Adjust InternCash Balance"
                close={() => setModal("")}
              >
                <form
                  className={styles.formGrid}
                  onSubmit={(e) => {
                    e.preventDefault();

                    if (!adjust.internId.trim()) {
                      toast("Enter an intern ID.", "error");
                      return;
                    }

                    if (
                      !Number.isSafeInteger(enteredAmount) ||
                      enteredAmount < 0
                    ) {
                      toast("Enter a valid whole-number amount.", "error");
                      return;
                    }

                    if (adjust.mode !== "set" && enteredAmount <= 0) {
                      toast("Amount must be greater than zero.", "error");
                      return;
                    }

                    if (adjust.mode === "debit" && previewBalance < 0) {
                      toast(
                        "The intern does not have sufficient balance.",
                        "error",
                      );
                      return;
                    }

                    if (adjust.reason.trim().length < 5) {
                      toast(
                        "Reason must contain at least 5 characters.",
                        "error",
                      );
                      return;
                    }

                    run(
                      () =>
                        api("/wallet/admin/adjust", {
                          method: "POST",
                          body: {
                            internId: adjust.internId.trim(),
                            amount: enteredAmount,
                            mode: adjust.mode,
                            reason: adjust.reason.trim(),
                          },
                        }),
                      "InternCash balance adjusted successfully.",
                    );
                  }}
                >
                  <label className={styles.full}>
                    Intern ID
                    <input
                      value={adjust.internId}
                      onChange={(e) =>
                        setAdjust({
                          ...adjust,
                          internId: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="Enter intern ID"
                      required
                    />
                  </label>

                  {adjustmentIntern && (
                    <div
                      className={styles.full}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "rgba(120, 120, 120, 0.10)",
                      }}
                    >
                      <small>Selected intern</small>
                      <h3 style={{ margin: "5px 0" }}>
                        <InternName name={adjustmentIntern.name} badge={adjustmentIntern.badge} />
                      </h3>
                      <small>{adjustmentIntern.email}</small>
                      <p style={{ margin: "8px 0 0" }}>
                        {adjustmentIntern.group?.name || "No group assigned"}
                      </p>
                    </div>
                  )}

                  <div className={styles.full}>
                    <small>Current balance</small>
                    <h2 style={{ margin: "6px 0 14px" }}>
                      {adjustmentIntern
                        ? currentBalance.toLocaleString("en-IN")
                        : "Intern not loaded"}{" "}
                      IC
                    </h2>
                  </div>

                  <label className={styles.full}>
                    Adjustment mode
                    <select
                      value={adjust.mode}
                      onChange={(e) =>
                        setAdjust({
                          ...adjust,
                          mode: e.target.value,
                        })
                      }
                    >
                      <option value="credit">Add InternCash (+)</option>
                      <option value="debit">Deduct InternCash (-)</option>
                      <option value="set">Set exact balance (=)</option>
                    </select>
                  </label>

                  <label className={styles.full}>
                    {adjust.mode === "set"
                      ? "New exact balance (IC)"
                      : "Adjustment amount (IC)"}

                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={adjust.amount}
                      onChange={(e) =>
                        setAdjust({
                          ...adjust,
                          amount: e.target.value,
                        })
                      }
                      required
                    />
                  </label>

                  <div
                    className={styles.full}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: "rgba(120, 120, 120, 0.10)",
                    }}
                  >
                    <small>Balance after adjustment</small>
                    <h2
                      style={{
                        margin: "6px 0 0",
                        color: previewBalance < 0 ? "#ef4444" : "inherit",
                      }}
                    >
                      {Number.isFinite(previewBalance)
                        ? previewBalance.toLocaleString("en-IN")
                        : "—"}{" "}
                      IC
                    </h2>
                  </div>

                  <label className={styles.full}>
                    Reason for adjustment
                    <textarea
                      rows={3}
                      value={adjust.reason}
                      onChange={(e) =>
                        setAdjust({
                          ...adjust,
                          reason: e.target.value,
                        })
                      }
                      minLength={5}
                      maxLength={300}
                      required
                      placeholder="Explain why this balance is being adjusted..."
                    />
                  </label>

                  <div className={styles.modalActions}>
                    <button
                      type="button"
                      className={styles.ghost}
                      onClick={() => setModal("")}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className={styles.primary}
                      disabled={busy}
                    >
                      <Save size={15} />
                      {busy ? "Processing..." : "Confirm adjustment"}
                    </button>
                  </div>
                </form>
              </Modal>
            );
          })()}

        {/* INDIVIDUAL INTERN DETAILS MODAL */}
        {walletDetailIntern && (
          <Modal
            title="Intern wallet details"
            close={() => setWalletDetailIntern(null)}
          >
            <div className={styles.detailsGrid}>
              <div>
                <small>Intern ID</small>
                <b>{walletDetailIntern.internId || "—"}</b>
              </div>

              <div>
                <small>Full name</small>
                <b><InternName name={walletDetailIntern.name} badge={walletDetailIntern.badge} /></b>
              </div>

              <div>
                <small>Email address</small>
                <b>{walletDetailIntern.email || "—"}</b>
              </div>

              <div>
                <small>Internship group</small>
                <b>{walletDetailIntern.group?.name || "Unassigned"}</b>
              </div>

              <div>
                <small>Domain</small>
                <b>{walletDetailIntern.domain || "Not assigned"}</b>
              </div>

              <div>
                <small>InternCash balance</small>
                <b>
                  {Number(
                    walletDetailIntern.internCashBalance || 0,
                  ).toLocaleString("en-IN")}{" "}
                  IC
                </b>
              </div>

              <div>
                <small>Total attendance</small>
                <b>
                  {attendance.attended || 0} / {attendance.total || 0}
                </b>
              </div>

              <div>
                <small>Attendance percentage</small>
                <b>{attendance.attendancePercentage ?? 0}%</b>
              </div>

              <div>
                <small>Total transactions</small>
                <b>{selectedTransactions.length}</b>
              </div>

              <div>
                <small>Total credits</small>
                <b>{totalCredits.toLocaleString("en-IN")} IC</b>
              </div>

              <div>
                <small>Total debits</small>
                <b>{totalDebits.toLocaleString("en-IN")} IC</b>
              </div>

              <div>
                <small>Pending attendance</small>
                <b>{attendance.pending || 0}</b>
              </div>
            </div>

            <h3 style={{ margin: "22px 0 12px" }}>
              Complete transaction history
            </h3>

            {DataTable({
              headers: ["Transaction", "Amount", "Balance", "Date"],

              rows: selectedTransactions.map((t) => (
                <tr key={t._id}>
                  <td>
                    <b>{t.description || t.type}</b>
                  </td>

                  <td
                    className={
                      Number(t.amount) >= 0 ? styles.positive : styles.negative
                    }
                  >
                    {Number(t.amount) > 0 ? "+" : ""}
                    {t.amount} IC
                  </td>

                  <td>{t.balanceAfter ?? "—"} IC</td>

                  <td>{date(t.createdAt)}</td>
                </tr>
              )),
            })}

            {!selectedTransactions.length && (
              <Empty text="This intern has no wallet transactions." />
            )}
          </Modal>
        )}
      </div>
    );
  }

  if (path === "/admin/promos")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Create group-specific codes with random rewards, redemption limits and optional expiry."
          action={
            <button
              className={styles.primary}
              onClick={() => setModal("promo")}
            >
              <Plus size={15} /> Create promo code
            </button>
          }
        />
        <DataTable
          headers={[
            "Code",
            "Group",
            "Reward range",
            "Redemptions",
            "Expires",
            "Status",
            "Action",
          ]}
          rows={data.map((c) => (
            <tr key={c._id}>
              <td className={styles.code}>
                <b>{c.code}</b>
                <button
                  className={styles.iconButton}
                  onClick={() => {
                    navigator.clipboard.writeText(c.code);
                    toast("Promo code copied.");
                  }}
                >
                  <Copy size={13} />
                </button>
              </td>
              <td>{c.group?.name || "—"}</td>
              <td>
                {c.minReward}–{c.maxReward} IC
              </td>
              <td>
                {c.redemptionCount || 0} / {c.maxRedemptions}
              </td>
              <td>{date(c.expiresAt)}</td>
              <td>
                <span
                  className={
                    c.active ? styles.statusActive : styles.statusExpired
                  }
                >
                  {c.active ? "Active" : "Expired"}
                </span>
              </td>
              <td>
                {c.active && (
                  <button
                    className={styles.dangerBtn}
                    onClick={() =>
                      run(
                        () =>
                          api(`/promo-codes/${c._id}/expire`, {
                            method: "POST",
                            body: {},
                          }),
                        "Promo code expired.",
                      )
                    }
                  >
                    Expire now
                  </button>
                )}
              </td>
            </tr>
          ))}
        />
        {modal === "promo" && (
          <Modal title="Create group promo code" close={() => setModal("")}>
            <form className={styles.formGrid} onSubmit={submitPromo}>
              <label className={styles.full}>
                For which group?
                <select
                  value={promo.groupId}
                  onChange={(e) =>
                    setPromo({ ...promo, groupId: e.target.value })
                  }
                  required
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
              </label>
              <label>
                Minimum reward (IC)
                <input
                  type="number"
                  min="1"
                  value={promo.minReward}
                  onChange={(e) =>
                    setPromo({ ...promo, minReward: Number(e.target.value) })
                  }
                  required
                />
              </label>
              <label>
                Maximum reward (IC)
                <input
                  type="number"
                  min={promo.minReward}
                  value={promo.maxReward}
                  onChange={(e) =>
                    setPromo({ ...promo, maxReward: Number(e.target.value) })
                  }
                  required
                />
              </label>
              <label>
                Maximum redemptions
                <input
                  type="number"
                  min="1"
                  value={promo.maxRedemptions}
                  onChange={(e) =>
                    setPromo({
                      ...promo,
                      maxRedemptions: Number(e.target.value),
                    })
                  }
                  required
                />
              </label>
              <label>
                Expiry (optional)
                <input
                  type="datetime-local"
                  value={promo.expiresAt}
                  onChange={(e) =>
                    setPromo({ ...promo, expiresAt: e.target.value })
                  }
                />
              </label>
              <label className={styles.full}>
                Custom code (optional)
                <input
                  value={promo.code}
                  onChange={(e) =>
                    setPromo({ ...promo, code: e.target.value.toUpperCase() })
                  }
                  placeholder="Leave blank to generate automatically"
                />
              </label>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                >
                  Cancel
                </button>
                <button className={styles.primary} disabled={busy}>
                  <Plus size={15} /> Generate code
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  if (path === "/promos") return <Promos />;
  if (path === "/admin/notifications")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Send announcements to every intern or target one specific group."
          action={
            <button
              className={styles.primary}
              onClick={() => setModal("notice")}
            >
              <Plus size={15} /> New notification
            </button>
          }
        />
        <DataTable
          headers={["Notification", "Audience", "Sent", "Link", "Action"]}
          rows={data.map((n) => (
            <tr key={n._id}>
              <td>
                <b>{n.title}</b>
                <small>{n.message}</small>
              </td>
              <td>{n.targetGroup?.name || "All groups"}</td>
              <td>{date(n.createdAt)}</td>
              <td>
                {n.link ? (
                  <a href={n.link} target="_blank" rel="noreferrer">
                    Open link
                  </a>
                ) : (
                  "—"
                )}
              </td>
              <td>
                <button
                  className={styles.dangerBtn}
                  onClick={() =>
                    run(
                      () =>
                        api(`/notifications/${n._id}`, { method: "DELETE" }),
                      "Notification deleted.",
                    )
                  }
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        />
        {modal === "notice" && (
          <Modal title="Send a notification" close={() => setModal("")}>
            <form className={styles.formGrid} onSubmit={submitNotice}>
              <label className={styles.full}>
                Title
                <input
                  value={message.title}
                  onChange={(e) =>
                    setMessage({ ...message, title: e.target.value })
                  }
                  minLength={3}
                  required
                />
              </label>
              <label className={styles.full}>
                Message
                <textarea
                  rows="4"
                  value={message.message}
                  onChange={(e) =>
                    setMessage({ ...message, message: e.target.value })
                  }
                  minLength={3}
                  required
                />
              </label>
              <label className={styles.full}>
                Send to
                <select
                  value={message.targetGroupId}
                  onChange={(e) =>
                    setMessage({ ...message, targetGroupId: e.target.value })
                  }
                >
                  <option value="all">All groups</option>
                  {groups.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.full}>
                Optional link
                <input
                  type="url"
                  value={message.link}
                  onChange={(e) =>
                    setMessage({ ...message, link: e.target.value })
                  }
                  placeholder="https://…"
                />
              </label>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setModal("")}
                >
                  Cancel
                </button>
                <button className={styles.primary} disabled={busy}>
                  <Bell size={15} /> Send notification
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  if (path === "/notifications" || path === "/promos") return <Notifications />;
  if (path === "/admin/settings")
    return (
      <div className={styles.page}>
        <Head
          title={title}
          sub="Control attendance windows and intern device access."
        />
        <form
          className={styles.settingsForm}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api("/admin/settings/attendance", {
                method: "PATCH",
                body: {
                  firstStart: settings.firstStart,
                  firstEnd: settings.firstEnd,
                  secondStart: settings.secondStart,
                  secondEnd: settings.secondEnd,
                  minimumSeconds: Number(settings.minimumSeconds),
                  autoAttendanceStartDelayMinutes: Number(
                    settings.autoAttendanceStartDelayMinutes,
                  ),
                  autoAttendanceBatchSize: Number(
                    settings.autoAttendanceBatchSize,
                  ),
                  autoAttendanceBatchIntervalMinutes: Number(
                    settings.autoAttendanceBatchIntervalMinutes,
                  ),
                  autoAttendanceFinalSweepMinutes: Number(
                    settings.autoAttendanceFinalSweepMinutes,
                  ),
                },
              });
              await api("/admin/settings/portal-access", {
                method: "PATCH",
                body: { onlyDesktopAccess: !!settings.onlyDesktopAccess },
              });
            }, "Portal settings updated.");
          }}
        >
          <section>
            <div className={styles.settingsIcon}>
              <Clock3 size={19} />
            </div>
            <h2>Attendance schedule</h2>
            <p>
              Times apply across all internship groups. Use India Standard Time
              (IST).
            </p>
            <div className={styles.formGrid}>
              <label>
                Session 1 starts
                <input
                  type="time"
                  value={settings.firstStart}
                  onChange={(e) =>
                    setSettings({ ...settings, firstStart: e.target.value })
                  }
                />
              </label>
              <label>
                Session 1 ends
                <input
                  type="time"
                  value={settings.firstEnd}
                  onChange={(e) =>
                    setSettings({ ...settings, firstEnd: e.target.value })
                  }
                />
              </label>
              <label>
                Session 2 starts
                <input
                  type="time"
                  value={settings.secondStart}
                  onChange={(e) =>
                    setSettings({ ...settings, secondStart: e.target.value })
                  }
                />
              </label>
              <label>
                Session 2 ends
                <input
                  type="time"
                  value={settings.secondEnd}
                  onChange={(e) =>
                    setSettings({ ...settings, secondEnd: e.target.value })
                  }
                />
              </label>
              <label>
                Minimum time on page (seconds)
                <input
                  type="number"
                  min="10"
                  max="600"
                  value={settings.minimumSeconds}
                  onChange={(e) =>
                    setSettings({ ...settings, minimumSeconds: e.target.value })
                  }
                />
              </label>
            </div>
          </section>
          <section>
            <div className={styles.settingsIcon}>
              <Users size={19} />
            </div>
            <h2>Automatic attendance for manually added interns</h2>
            <p>
              These settings apply only to active interns tagged as
              <strong> manual_admin_addition</strong>. The tracker creates
              pending review entries; it never approves them automatically. The
              final sweep catches every remaining eligible intern before the
              configured session ends.
            </p>
            <div className={styles.formGrid}>
              <label>
                Start queue after session starts (minutes)
                <input
                  type="number"
                  min="0"
                  max="180"
                  step="1"
                  value={settings.autoAttendanceStartDelayMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoAttendanceStartDelayMinutes: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Interns per automatic batch
                <input
                  type="number"
                  min="1"
                  max="1000"
                  step="1"
                  value={settings.autoAttendanceBatchSize}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoAttendanceBatchSize: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Minutes between automatic batches
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="1"
                  value={settings.autoAttendanceBatchIntervalMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoAttendanceBatchIntervalMinutes: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Final sweep before session ends (minutes)
                <input
                  type="number"
                  min="1"
                  max="180"
                  step="1"
                  value={settings.autoAttendanceFinalSweepMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoAttendanceFinalSweepMinutes: e.target.value,
                    })
                  }
                />
              </label>
            </div>
          </section>
          <section>
            <div className={styles.settingsIcon}>
              <LockKeyholeIcon />
            </div>
            <h2>Intern attendance device access</h2>
            <p>
              Interns can explore the rest of the portal on any device.
              Attendance marking can be restricted to large screens.
            </p>
            <label className={styles.toggle}>
              <span>
                <b>Require desktop for attendance</b>
                <small>
                  Minimum viewport width: 1250px. Admin access is not
                  restricted.
                </small>
              </span>
              <input
                type="checkbox"
                checked={!!settings.onlyDesktopAccess}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    onlyDesktopAccess: e.target.checked,
                  })
                }
              />
            </label>
          </section>
          <button className={styles.primary} disabled={busy}>
            <Save size={15} /> Save settings
          </button>
        </form>
      </div>
    );
  if (path === "/account") return <Account />;
  return (
    <div className={styles.page}>
      <Head
        title={title}
        sub="Clear information about how the VELoop Rewards internship portal works."
      />
      <div className={styles.policyList}>
        <section id="privacy">
          <h2>Privacy policy</h2>
          <p>
            We collect the details needed to verify internship eligibility,
            manage attendance, communicate group updates, and maintain reward
            records: name, verified email, intern ID, WhatsApp contact, group,
            domain, attendance sessions, and wallet transactions. Offer records
            are checked against the official offer-letter generator. Access is
            role-based and administrative actions should be limited to
            authorized admins. Do not share passwords or invitation links
            publicly.
          </p>
        </section>
        <section id="terms">
          <h2>Terms & conditions</h2>
          <p>
            The portal is provided to support the internship programme. Interns
            must provide accurate information, use only their assigned account,
            follow attendance time windows, remain on the attendance page for
            the required verification period, and never attempt to falsify
            attendance or rewards. Attendance requests remain pending until an
            authorized admin approves them. The programme team may correct
            records, suspend misuse, update schedules, or close a group through
            the defined approval workflow.
          </p>
        </section>
        <section id="refund">
          <h2>Refund & certification processing charges</h2>
          <p>
            Joining the internship is separate from any optional certificate
            processing or operational charge communicated by VELoop Rewards. Any
            charge must be clearly disclosed before payment with its purpose and
            coverage. Where a certificate-processing service has already been
            initiated or a digital certificate has been issued, the processing
            charge is non-refundable, except where applicable law requires
            otherwise or the payment was collected in error. Contact the
            official programme team for payment disputes or corrections. Do not
            submit payment credentials in this portal.
          </p>
        </section>
        <section id="charges">
          <h2>Charges policy</h2>
          <p>
            Attendance, account creation and InternCash balances are recorded
            according to the programme rules and are not a cash deposit. Any
            certification processing charge is distinct from rewards and must be
            communicated separately. The portal currently does not process
            certification payments; certification workflow remains subject to
            programme admin instructions.
          </p>
        </section>
        <section id="cookies">
          <h2>Cookies & session security</h2>
          <p>
            The portal stores an authentication token in browser local storage
            to maintain your signed-in session. Sign out on shared devices, keep
            your browser updated, and never share your account. Avoid using
            public computers for sensitive account actions.
          </p>
        </section>
        <section>
          <h2>Contact & support</h2>
          <p>
            For account verification, attendance approval, group assignment, or
            policy questions, contact your internship group admin through the
            official WhatsApp group.
          </p>
        </section>
      </div>
    </div>
  );
}
function Head({ title, sub, action }) {
  return (
    <div className={styles.head}>
      <div>
        <div className={styles.eyebrow}>VELOOP REWARDS / WORKSPACE</div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action && <div className={styles.headAction}>{action}</div>}
    </div>
  );
}
function Empty({ text }) {
  return (
    <div className={styles.empty}>
      <div>
        <ShieldCheck size={20} />
      </div>
      <p>{text}</p>
    </div>
  );
}
function DataTable({ headers, rows }) {
  return (
    <div className={styles.tableWrap}>
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
function PaginationControls({ pagination, itemLabel, onPageChange }) {
  const page = Math.max(1, Number(pagination?.page) || 1);
  const limit = Math.max(1, Number(pagination?.limit) || 10);
  const total = Math.max(0, Number(pagination?.total) || 0);
  const totalPages = Math.max(
    1,
    Number(pagination?.totalPages) || Math.ceil(total / limit),
  );
  const start = total ? (page - 1) * limit + 1 : 0;
  const end = Math.min(page * limit, total);

  return (
    <div className={styles.paginationBar}>
      <span className={styles.paginationSummary}>
        Showing <b>{start}–{end}</b> of <b>{total}</b> {itemLabel}
      </span>
      <div className={styles.paginationActions}>
        <button
          type="button"
          className={styles.paginationButton}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          Previous
        </button>
        <span className={styles.paginationCurrent}>
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className={styles.paginationButton}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages || total === 0}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function Select({ label, value, onChange, options }) {
  return (
    <label className={styles.selectWrap}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}</option>
        {options.map((o) => (
          <option value={o.value} key={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function Modal({ title, close, children }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const closeHandlerRef = useRef(close);
  closeHandlerRef.current = close;

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyPaddingRight = document.body.style.paddingRight;
    const previousActiveElement = document.activeElement;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const focusableSelector = [
      "a[href]",
      "button:not([disabled])",
      'input:not([disabled]):not([type="hidden"])',
      "select:not([disabled])",
      "textarea:not([disabled])",
      '[tabindex]:not([tabindex="-1"])',
    ].join(",");

    const focusClose = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHandlerRef.current?.();
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;
      const nodes = Array.from(
        dialogRef.current.querySelectorAll(focusableSelector),
      ).filter((node) => node.getClientRects().length > 0);
      if (!nodes.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusClose);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.paddingRight = previousBodyPaddingRight;
      if (
        previousActiveElement &&
        typeof previousActiveElement.focus === "function"
      ) {
        previousActiveElement.focus({ preventScroll: true });
      }
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.modalOverlay}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        ref={dialogRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className={styles.modalHead}>
          <div className={styles.modalTitleWrap}>
            <span className={styles.modalEyebrow}>VELOOP WORKSPACE</span>
            <h2>{title}</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.modalClose}
            onClick={close}
            aria-label="Close dialog"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className={styles.modalBody}>{children}</div>
      </section>
    </div>,
    document.body,
  );
}
function LockKeyholeIcon() {
  return <ShieldCheck size={19} />;
}
