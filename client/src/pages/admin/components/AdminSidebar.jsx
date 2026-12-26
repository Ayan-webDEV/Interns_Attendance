import { NAV_ITEMS } from "./navigation";
export default function AdminSidebar({ activeTab, onNavigate, pendingApprovals = 0, className = "" }) {
  return (
    <nav className={className} aria-label="Admin navigation">
      {NAV_ITEMS.map(({ id, label, Icon }) => (
        <button key={id} type="button" className={`nav-item ${activeTab === id ? "active" : ""}`}
          aria-current={activeTab === id ? "page" : undefined}
          onClick={() => onNavigate(id)}>
          <Icon size={17} />
          <span>{label}</span>
          {id === "approvals" && pendingApprovals > 0 && <span className="nav-count">{pendingApprovals}</span>}
        </button>
      ))}
    </nav>
  );
}
