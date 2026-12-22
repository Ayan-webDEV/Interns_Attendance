import { NavLink } from "react-router-dom";
import { Mail, FlaskConical } from "lucide-react";

import styles from "./SessionMailQueueTabs.module.css";

const TABS = [
  {
    to: "/admin/session-mails/queue",
    label: "Email Queue",
    icon: Mail,
    end: true,
  },
  {
    to: "/admin/session-mails/queue/test",
    label: "Email Test Center",
    icon: FlaskConical,
    end: true,
  },
];

export default function SessionMailQueueTabs() {
  return (
    <div className="flex  items-center">
      <nav
        className={styles.tabs}
        aria-label="Queue and email testing navigation"
      >
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `${styles.tab} ${isActive ? styles.active : ""}`
            }
          >
            <Icon size={16} strokeWidth={1.9} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
