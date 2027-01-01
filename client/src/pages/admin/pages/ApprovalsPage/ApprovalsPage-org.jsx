// import { useMemo, useState } from "react";
// import {
//   Search,
//   RefreshCw,
//   CheckCircle2,
//   Check,
//   ListChecks,
//   Users,
// } from "lucide-react";
// import styles from "./ApprovalsPage.module.css";

// export default function ApprovalsPage({
//   title = "Attendance approvals",
//   data = [],
//   groups = [],
//   loading = false,
//   busy = false,
//   groupFilter = "",
//   setGroupFilter,
//   sessionFilter = "",
//   setSessionFilter,
//   selected = [],
//   setSelected,
//   onRefresh,
//   onApproveSelected,
//   onApproveAllInGroup,
//   formatDate,
// }) {
//   const [search, setSearch] = useState("");

//   const filteredRecords = useMemo(() => {
//     const query = search.trim().toLowerCase();
//     return data.filter((record) => {
//       if (
//         sessionFilter &&
//         String(record.sessionNumber) !== String(sessionFilter)
//       ) {
//         return false;
//       }

//       if (!query) return true;

//       const searchableValues = [
//         record.intern?.name,
//         record.intern?.email,
//         record.intern?.internId,
//       ];

//       return searchableValues.some((value) =>
//         String(value || "").toLowerCase().includes(query),
//       );
//     });
//   }, [data, search, sessionFilter]);

//   const visibleIds = useMemo(
//     () => filteredRecords.map((record) => record._id).filter(Boolean),
//     [filteredRecords],
//   );

//   const allVisibleSelected =
//     visibleIds.length > 0 &&
//     visibleIds.every((id) => selected.includes(id));

//   const hiddenSelectedCount = selected.filter(
//     (id) => !visibleIds.includes(id),
//   ).length;

//   const toggleSelectAll = () => {
//     if (!setSelected || !visibleIds.length) return;

//     setSelected((previous) => {
//       if (allVisibleSelected) {
//         return previous.filter((id) => !visibleIds.includes(id));
//       }

//       return [...new Set([...previous, ...visibleIds])];
//     });
//   };

//   const toggleRecord = (id, checked) => {
//     setSelected?.((previous) =>
//       checked
//         ? [...new Set([...previous, id])]
//         : previous.filter((item) => item !== id),
//     );
//   };

//   const handleGroupChange = (value) => {
//     setGroupFilter?.(value);
//   };

//   const handleSessionChange = (value) => {
//     setSessionFilter?.(value);
//   };

//   return (
//     <main className={styles.approvalsPage}>
//       <header className={styles.header}>
//         <div className={styles.headingCopy}>
//           <span className={styles.eyebrow}>VELOOP ADMINISTRATION</span>
//           <h1>{title}</h1>
//           <p>
//             Review and approve attendance requests before they count toward
//             attendance and rewards.
//           </p>
//         </div>

//         <button
//           type="button"
//           className={styles.refreshButton}
//           onClick={onRefresh}
//           disabled={loading || busy}
//         >
//           <RefreshCw size={16} className={loading ? styles.spinning : ""} />
//           Refresh
//         </button>
//       </header>

//       <section className={styles.filterPanel} aria-label="Approval filters">
//         <label className={styles.searchBox}>
//           <Search size={17} aria-hidden="true" />
//           <input
//             type="search"
//             value={search}
//             onChange={(event) => setSearch(event.target.value)}
//             placeholder="Search intern name, email or Intern ID..."
//             aria-label="Search by intern name, email or Intern ID"
//           />
//           {search && (
//             <button
//               type="button"
//               className={styles.clearSearch}
//               onClick={() => setSearch("")}
//               aria-label="Clear search"
//             >
//               ×
//             </button>
//           )}
//         </label>

//         <label className={styles.selectField}>
//           <span>Group</span>
//           <select value={groupFilter} onChange={(event) => handleGroupChange(event.target.value)}>
//             <option value="">All groups</option>
//             {groups.map((group) => (
//               <option value={group._id} key={group._id}>
//                 {group.name}
//               </option>
//             ))}
//           </select>
//         </label>

//         <label className={styles.selectField}>
//           <span>Session</span>
//           <select
//             value={sessionFilter}
//             onChange={(event) => handleSessionChange(event.target.value)}
//           >
//             <option value="">All sessions</option>
//             <option value="1">Session 1</option>
//             <option value="2">Session 2</option>
//           </select>
//         </label>

//         <div className={styles.resultCount}>
//           <strong>{filteredRecords.length}</strong>
//           <span>of {data.length} pending requests</span>
//         </div>

//         <br />

//         <button
//           type="button"
//           className={styles.selectAllButton}
//           onClick={toggleSelectAll}
//           disabled={!visibleIds.length || busy}
//         >
//           <ListChecks size={16} />
//           {allVisibleSelected ? "Deselect all shown" : "Select all shown"}
//         </button>

//         <button
//           type="button"
//           className={styles.approveAllButton}
//           disabled={!groupFilter || !data.length || busy}
//           onClick={onApproveAllInGroup}
//           title={
//             groupFilter
//               ? "Approve every pending request in the selected group"
//               : "Select a specific group to use this action"
//           }
//         >
//           <CheckCircle2 size={16} />
//           Approve all in group
//         </button>

//         <button
//             type="button"
//             className={styles.approveSelectedButton}
//             disabled={!selected.length || busy}
//             onClick={onApproveSelected}
//           >
//             <Check size={17} />
//             {busy ? "Processing..." : `Approve selected (${selected.length})`}
//           </button>
//       </section>

//       <section className={styles.tableCard}>
//         <div className={styles.tableTopline}>
//           <div>
//             <h2>Pending attendance requests</h2>
//             <p>
//               {filteredRecords.length
//                 ? "Select individual requests or use Select all shown."
//                 : "No requests match the current filters."}
//             </p>
//           </div>
//           <span className={styles.selectionPill}>
//             {selected.length} selected
//           </span>
//         </div>

//         <div className={styles.tableScroll}>
//           <table className={styles.table}>
//             <thead>
//               <tr>
//                 <th className={styles.checkboxColumn}>
//                   <input
//                     type="checkbox"
//                     checked={allVisibleSelected}
//                     ref={(element) => {
//                       if (element) {
//                         element.indeterminate =
//                           visibleIds.some((id) => selected.includes(id)) &&
//                           !allVisibleSelected;
//                       }
//                     }}
//                     onChange={toggleSelectAll}
//                     disabled={!visibleIds.length || busy}
//                     aria-label="Select all visible attendance requests"
//                   />
//                 </th>
//                 <th>Intern</th>
//                 <th>Group</th>
//                 <th>Date</th>
//                 <th>Session</th>
//                 <th>Requested at</th>
//                 <th>Status</th>
//               </tr>
//             </thead>

//             <tbody>
//               {filteredRecords.map((record) => (
//                 <tr key={record._id}>
//                   <td className={styles.checkboxColumn}>
//                     <input
//                       type="checkbox"
//                       checked={selected.includes(record._id)}
//                       onChange={(event) =>
//                         toggleRecord(record._id, event.target.checked)
//                       }
//                       disabled={busy}
//                       aria-label={`Select attendance request for ${record.intern?.name || "intern"}`}
//                     />
//                   </td>
//                   <td>
//                     <div className={styles.internCell}>
//                       <span className={styles.avatar}>
//                         {(record.intern?.name || "I").trim().charAt(0).toUpperCase()}
//                       </span>
//                       <span className={styles.internDetails}>
//                         <strong>{record.intern?.name || "Unknown intern"}</strong>
//                         <small>{record.intern?.email || "Email unavailable"}</small>
//                         <small className={styles.internId}>
//                           ID: {record.intern?.internId || "—"}
//                         </small>
//                       </span>
//                     </div>
//                   </td>
//                   <td>
//                     <span className={styles.groupName}>
//                       {record.group?.name || "—"}
//                     </span>
//                   </td>
//                   <td>{record.dateKey || "—"}</td>
//                   <td>
//                     <span className={styles.sessionTag}>
//                       Session {record.sessionNumber || "—"}
//                     </span>
//                   </td>
//                   <td>
//                     {formatDate
//                       ? formatDate(record.markedAt || record.createdAt)
//                       : "—"}
//                   </td>
//                   <td>
//                     <span className={styles.pendingBadge}>Pending</span>
//                   </td>
//                 </tr>
//               ))}
//             </tbody>
//           </table>

//           {!filteredRecords.length && (
//             <div className={styles.emptyState}>
//               <span className={styles.emptyIcon}>
//                 <Users size={21} />
//               </span>
//               <strong>
//                 {data.length ? "No matching attendance requests" : "No pending requests"}
//               </strong>
//               <p>
//                 {data.length
//                   ? "Try a different intern name, email, Intern ID or filter."
//                   : "There are no attendance requests waiting for approval with these filters."}
//               </p>
//               {search && (
//                 <button type="button" onClick={() => setSearch("")}>
//                   Clear search
//                 </button>
//               )}
//             </div>
//           )}
//         </div>
//       </section>

//       {filteredRecords.length > 0 && (
//         <footer className={styles.bottomBar}>
//           <div className={styles.selectionInfo}>
//             <strong>{selected.length}</strong>
//             <span>request{selected.length === 1 ? "" : "s"} selected</span>
//             {hiddenSelectedCount > 0 && (
//               <small>
//                 {hiddenSelectedCount} selected request
//                 {hiddenSelectedCount === 1 ? " is" : "s are"} hidden by the
//                 current filters.
//               </small>
//             )}
//           </div>

//           <button
//             type="button"
//             className={styles.approveSelectedButton}
//             disabled={!selected.length || busy}
//             onClick={onApproveSelected}
//           >
//             <Check size={17} />
//             {busy ? "Processing..." : `Approve selected (${selected.length})`}
//           </button>
//         </footer>
//       )}
//     </main>
//   );
// }

import { useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  CheckCircle2,
  Check,
  ListChecks,
  Users,
  XCircle,
  ShieldAlert,
} from "lucide-react";
import styles from "./ApprovalsPage.module.css";

// const MANUAL_ADDITION_TAG = "manual_admin_addition";
function isAutoGeneratedReviewRecord(record) {
  if (!record || record.status !== "pending") {
    return false;
  }

  if (record.autoGenerated === true) {
    return true;
  }

  if (record.autoGenerated === false) {
    return false;
  }

  return (
    Array.isArray(record.approvalHistory) &&
    record.approvalHistory.some((entry) =>
      String(entry?.note || "").includes("AUTO-GENERATED REVIEW ENTRY"),
    )
  );
}

export default function ApprovalsPage({
  approvals = [],
  approvalError = "",
  groups = [],
  approvalGroup = "",
  setApprovalGroup,
  approvalSession = "",
  setApprovalSession,
  selectedApprovals = [],
  setSelectedApprovals,
  loadApprovals,
  approveSelected,
  rejectSelected,
  refreshing = false,
  busy = false,
}) {
  const [search, setSearch] = useState("");

  const safeApprovals = Array.isArray(approvals) ? approvals : [];
  const safeSelected = Array.isArray(selectedApprovals)
    ? selectedApprovals
    : [];

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    // return safeApprovals.filter((record) => {
    //   if (
    //     approvalSession &&
    //     String(record.sessionNumber) !== String(approvalSession)
    //   ) {
    //     return false;
    //   }
    return safeApprovals.filter((record) => {
      if (approvalGroup) {
        const recordGroupId = record.group?._id || record.group || "";

        if (String(recordGroupId) !== String(approvalGroup)) {
          return false;
        }
      }

      if (
        approvalSession &&
        String(record.sessionNumber) !== String(approvalSession)
      ) {
        return false;
      }

      if (!query) return true;

      return [
        record.intern?.name,
        record.intern?.email,
        record.intern?.internId,
        record.group?.name,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query),
      );
    });
  }, [safeApprovals, search, approvalSession, approvalGroup]);

  const visibleIds = useMemo(
    () => filteredRecords.map((record) => record._id).filter(Boolean),
    [filteredRecords],
  );

  const internSubmittedIds = useMemo(
    () =>
      filteredRecords
        .filter((record) => !isAutoGeneratedReviewRecord(record))
        .map((record) => record._id)
        .filter(Boolean),
    [filteredRecords],
  );

  const autoGeneratedIds = useMemo(
    () =>
      filteredRecords
        .filter(isAutoGeneratedReviewRecord)
        .map((record) => record._id)
        .filter(Boolean),
    [filteredRecords],
  );

  const selectCategory = (ids) => {
    if (!setSelectedApprovals || !ids.length) return;

    setSelectedApprovals((previous) => {
      const current = Array.isArray(previous) ? previous : [];

      const categoryAlreadySelected = ids.every((id) => current.includes(id));

      if (categoryAlreadySelected) {
        return current.filter((id) => !ids.includes(id));
      }

      return [...new Set([...current, ...ids])];
    });
  };

  const allVisibleSelected =
    visibleIds.length > 0 &&
    visibleIds.every((id) => safeSelected.includes(id));

  const hiddenSelectedCount = safeSelected.filter(
    (id) => !visibleIds.includes(id),
  ).length;

  const toggleSelectAll = () => {
    if (!setSelectedApprovals || !visibleIds.length) return;

    setSelectedApprovals((previous) => {
      const current = Array.isArray(previous) ? previous : [];
      if (allVisibleSelected) {
        return current.filter((id) => !visibleIds.includes(id));
      }
      return [...new Set([...current, ...visibleIds])];
    });
  };

  const toggleRecord = (id, checked) => {
    setSelectedApprovals?.((previous) => {
      const current = Array.isArray(previous) ? previous : [];
      return checked
        ? [...new Set([...current, id])]
        : current.filter((item) => item !== id);
    });
  };

  // const manualAddedCount = filteredRecords.filter(
  //   (record) => record.intern?.offerSentStatus === MANUAL_ADDITION_TAG,
  // ).length;
  const manualAddedCount = filteredRecords.filter(
    isAutoGeneratedReviewRecord,
  ).length;

  return (
    <main className={styles.approvalsPage}>
      <header className={styles.header}>
        <div className={styles.headingCopy}>
          <span className={styles.eyebrow}>VELOOP ADMINISTRATION</span>
          <h1>Attendance approvals</h1>
          <p>
            Review and approve pending attendance requests. Requests can still
            be approved after their session window closes.
          </p>
        </div>

        <button
          type="button"
          className={styles.refreshButton}
          onClick={loadApprovals}
          disabled={refreshing || busy}
        >
          <RefreshCw size={16} className={refreshing ? styles.spinning : ""} />
          Refresh
        </button>
      </header>

      <section className={styles.filterPanel} aria-label="Approval filters">
        <label className={styles.searchBox}>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search intern, email, Intern ID or group..."
            aria-label="Search pending attendance requests"
          />
          {search && (
            <button
              type="button"
              className={styles.clearSearch}
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </label>

        <label className={styles.selectField}>
          <span>Group</span>
          <select
            value={approvalGroup}
            onChange={(event) => setApprovalGroup(event.target.value)}
          >
            <option value="">All groups</option>
            {groups.map((group) => (
              <option value={group._id} key={group._id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.selectField}>
          <span>Session</span>
          <select
            value={approvalSession}
            onChange={(event) => setApprovalSession(event.target.value)}
          >
            <option value="">Both sessions</option>
            <option value="1">Session 1</option>
            <option value="2">Session 2</option>
          </select>
        </label>

        <div className={styles.resultCount}>
          <strong>{filteredRecords.length}</strong>
          <span>of {safeApprovals.length} pending</span>
          {manualAddedCount > 0 && (
            <small>{manualAddedCount} auto-generated review entries</small>
          )}
        </div>

        {/* <button
          type="button"
          className={styles.selectAllButton}
          onClick={toggleSelectAll}
          disabled={!visibleIds.length || busy}
        >
          <ListChecks size={16} />
          {allVisibleSelected ? "Deselect all shown" : "Select all shown"}
        </button> */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className={styles.selectAllButton}
            onClick={() => selectCategory(internSubmittedIds)}
            disabled={!internSubmittedIds.length || busy}
          >
            <Users size={16} />
            Select all intern-submitted ({internSubmittedIds.length})
          </button>

          <button
            type="button"
            className={styles.selectAllButton}
            onClick={() => selectCategory(autoGeneratedIds)}
            disabled={!autoGeneratedIds.length || busy}
          >
            <ListChecks size={16} />
            Select all auto-generated ({autoGeneratedIds.length})
          </button>

          <button
            type="button"
            className={styles.selectAllButton}
            onClick={toggleSelectAll}
            disabled={!visibleIds.length || busy}
          >
            <ListChecks size={16} />
            {allVisibleSelected
              ? "Deselect all"
              : `Select all (${visibleIds.length})`}
          </button>
        </div>

        <div className="flex justify-between items-center gap-4">
          <button
            type="button"
            className={styles.approveSelectedButton}
            disabled={!safeSelected.length || busy}
            onClick={() => approveSelected?.(false)}
          >
            <Check size={17} />
            {busy
              ? "Processing..."
              : `Approve selected (${safeSelected.length})`}
          </button>

          <button
            type="button"
            className={styles.approveAllButton}
            disabled={!approvalGroup || !safeApprovals.length || busy}
            onClick={() => approveSelected?.(true)}
            title="Approves every pending request in this group and selected session. System-generated review entries require an evidence note."
          >
            <CheckCircle2 size={16} />
            Approve all pending in group
          </button>
        </div>
      </section>

      {manualAddedCount > 0 && (
        <div
          role="note"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: 14,
            border: "1px solid #d97706",
            borderRadius: 12,
            background: "rgba(217, 119, 6, 0.08)",
          }}
        >
          <ShieldAlert size={19} style={{ flexShrink: 0, color: "#d97706" }} />
          <div>
            {/* <strong>Auto-generated review entries need verification</strong> */}
            <p style={{ margin: "4px 0 0" }}>
              These entries are created by the system for manually added
              interns. They do not establish that the intern was present. You
              can approve them after verifying actual participation; the system
              will ask for an evidence note before approving selected entries
              or using “Approve all pending in group”.
            </p>
          </div>
        </div>
      )}

      {/* {approvalError && (
        <div
          role="alert"
          style={{
            padding: "15px 17px",
            border: "1px solid #dc6b6b",
            borderRadius: 12,
            background: "#fff1f1",
            color: "#9d2929",
          }}
        >
          <strong>Unable to load attendance approvals</strong>

          <p style={{ margin: "6px 0 0", fontSize: 12 }}>{approvalError}</p>

          <p style={{ margin: "6px 0 0", fontSize: 11 }}>
            Check the GET /attendance/admin/approvals request in your browser's
            Network tab.
          </p>
        </div>
      )} */}

      <section className={styles.tableCard}>
        <div className={styles.tableTopline}>
          <div>
            <h2>Pending attendance requests</h2>
            <p>
              {filteredRecords.length
                ? "Select individual records to approve or reject."
                : "No requests match the current filters."}
            </p>
          </div>
          <span className={styles.selectionPill}>
            {safeSelected.length} selected
          </span>
        </div>

        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.checkboxColumn}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    ref={(element) => {
                      if (element) {
                        element.indeterminate =
                          visibleIds.some((id) => safeSelected.includes(id)) &&
                          !allVisibleSelected;
                      }
                    }}
                    onChange={toggleSelectAll}
                    disabled={!visibleIds.length || busy}
                    aria-label="Select all visible requests"
                  />
                </th>
                <th>Intern</th>
                <th>Group</th>
                <th>Date</th>
                <th>Session</th>
                <th>Created / scheduled</th>
                <th>Review type</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.map((record) => {
                // const isManualAdded =
                //   record.intern?.offerSentStatus === MANUAL_ADDITION_TAG;
                const isManualAdded = isAutoGeneratedReviewRecord(record);

                return (
                  <tr key={record._id}>
                    <td className={styles.checkboxColumn}>
                      <input
                        type="checkbox"
                        checked={safeSelected.includes(record._id)}
                        onChange={(event) =>
                          toggleRecord(record._id, event.target.checked)
                        }
                        disabled={busy}
                        aria-label={`Select request for ${record.intern?.name || "intern"}`}
                      />
                    </td>
                    <td>
                      <div className={styles.internCell}>
                        <span className={styles.avatar}>
                          {(record.intern?.name || "I")
                            .trim()
                            .charAt(0)
                            .toUpperCase()}
                        </span>
                        <span className={styles.internDetails}>
                          <strong>
                            {record.intern?.name || "Unknown intern"}
                          </strong>
                          <small>
                            {record.intern?.email || "Email unavailable"}
                          </small>
                          <small className={styles.internId}>
                            ID: {record.intern?.internId || "—"}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={styles.groupName}>
                        {record.group?.name || "—"}
                      </span>
                    </td>
                    <td>{record.dateKey || "—"}</td>
                    <td>
                      <span className={styles.sessionTag}>
                        Session {record.sessionNumber || "—"}
                      </span>
                    </td>
                    <td>
                      {record.markedAt
                        ? new Date(record.markedAt).toLocaleString("en-IN")
                        : record.createdAt
                          ? new Date(record.createdAt).toLocaleString("en-IN")
                          : "—"}
                    </td>
                    <td>
                      {isManualAdded ? (
                        <span
                          className={styles.pendingBadge}
                          // title="System-generated queue entry; attendance not confirmed"
                          title="System-generated attendance entry for a manually added intern"
                        >
                          Auto-generated
                        </span>
                      ) : (
                        <span className={styles.pendingBadge}>
                          Intern submitted
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {!filteredRecords.length && (
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon}>
                <Users size={21} />
              </span>
              {/* <strong>
                {safeApprovals.length
                  ? "No matching attendance requests"
                  : "No pending requests"}
              </strong>
              <p>
                {safeApprovals.length
                  ? "Try a different intern name, email, Intern ID or filter."
                  : "New pending attendance requests will appear here."}
              </p> */}
              <strong>
                {refreshing
                  ? "Loading pending attendance requests..."
                  : approvalError
                    ? "Could not retrieve pending requests"
                    : safeApprovals.length
                      ? "No matching attendance requests"
                      : "No pending requests"}
              </strong>

              <p>
                {refreshing
                  ? "Fetching pending attendance records from the server."
                  : approvalError
                    ? "The server request failed. Refresh after checking the API response."
                    : safeApprovals.length
                      ? "Try a different intern name, email, Intern ID or filter."
                      : "New pending attendance requests will appear here."}
              </p>
              {search && (
                <button type="button" onClick={() => setSearch("")}>
                  Clear search
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {filteredRecords.length > 0 && (
        <footer className={styles.bottomBar}>
          <div className={styles.selectionInfo}>
            <strong>{safeSelected.length}</strong>
            <span>request{safeSelected.length === 1 ? "" : "s"} selected</span>
            {hiddenSelectedCount > 0 && (
              <small>
                {hiddenSelectedCount} selected request
                {hiddenSelectedCount === 1 ? " is" : "s are"} hidden by the
                current filters.
              </small>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={styles.approveSelectedButton}
              disabled={!safeSelected.length || busy}
              onClick={() => approveSelected?.(false)}
            >
              <Check size={17} />
              {busy
                ? "Processing..."
                : `Approve selected (${safeSelected.length})`}
            </button>
            <button
              type="button"
              disabled={!safeSelected.length || busy}
              onClick={rejectSelected}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                border: "1px solid #dc2626",
                borderRadius: 9,
                padding: "10px 14px",
                color: "#dc2626",
                background: "transparent",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <XCircle size={17} />
              Reject selected
            </button>
          </div>
        </footer>
      )}
    </main>
  );
}
