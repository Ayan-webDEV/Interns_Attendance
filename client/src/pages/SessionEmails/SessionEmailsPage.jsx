import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Construction } from "lucide-react";

import SessionMailOverview from "./components/Overview/SessionMailOverview";
import SessionMailViewApis from "./components/ViewApis/SessionMailViewApis";
import SessionMailAddApis from "./components/AddApis/SessionMailAddApis";
import SessionMailEditApis from "./components/EditApis/SessionMailEditApis";
import SessionMailTeamPermissions from "./components/TeamPermissions/SessionMailTeamPermissions";
import SessionMailEditTemplates from "./components/EditMail/SessionMailEditTemplates";
import ProjectMailTemplates from "./components/ProjectMailTemplates/ProjectMailTemplates.jsx";
import SessionMailQueueActivity from "./components/QueueActivity/SessionMailQueueActivity";
// import SessionMailQueueActivity from "./components/QueueActivity/SessionMailQueueActivity.jsx";
import SessionMailTestCenter from "./components/TestCenter/SessionMailTestCenter.jsx";
import CustomMailPage from "./components/CustomMail/CustomMailPage.jsx";
import CustomMailTemplatesPage from "./components/CustomMail/CustomMailTemplatesPage.jsx";

import styles from "./SessionEmailsPage.module.css";

const SECTION_NAMES = {
  "/admin/session-mails/apis/view": "View APIs",
  "/admin/session-mails/apis/add": "Add APIs",
  "/admin/session-mails/apis/edit": "Edit APIs",
  "/admin/session-mails/permissions": "Team Permissions",
  "/admin/session-mails/templates": "Edit Mail Body",
  "/admin/session-mails/project-templates": "Project Mail Templates",
  "/admin/session-mails/queue": "Queue & Activity",
  "/admin/session-mails/custom-mails/send": "Send Custom Mails",
  "/admin/session-mails/custom-mails/resend": "Add Resend Content",
  "/admin/session-mails/custom-mails/recipients": "Custom Mail Recipients",
  "/admin/session-mails/custom-templates": "Edit Custom Templates",
};

export default function SessionEmailsPage() {
  const location = useLocation();

  const currentPath = location.pathname.replace(/\/+$/, "");
  const overviewPath = "/admin/session-mails";

  if (currentPath === overviewPath) {
    return <SessionMailOverview />;
  }
  if (currentPath === "/admin/session-mails/apis/view") {
    return <SessionMailViewApis />;
  }
  if (currentPath === "/admin/session-mails/apis/add") {
    return <SessionMailAddApis />;
  }
  if (currentPath === "/admin/session-mails/apis/edit") {
    return <SessionMailEditApis />;
  }
  if (currentPath === "/admin/session-mails/permissions") {
    return <SessionMailTeamPermissions />;
  }
  if (currentPath === "/admin/session-mails/templates") {
    return <SessionMailEditTemplates />;
  }
  if (currentPath === "/admin/session-mails/project-templates") {
    return <ProjectMailTemplates />;
  }
  if (currentPath === "/admin/session-mails/queue/test") {
    return <SessionMailTestCenter />;
  }
  if (currentPath === "/admin/session-mails/queue") {
    return <SessionMailQueueActivity />;
  }
  if (currentPath.startsWith("/admin/session-mails/custom-mails/")) {
    return <CustomMailPage />;
  }
  if (currentPath === "/admin/session-mails/custom-templates") {
    return <CustomMailTemplatesPage />;
  }

  const currentSection = SECTION_NAMES[currentPath];

  if (!currentSection) {
    return (
      <section className={styles.notFound}>
        <h1>Session mail page not found</h1>
        <p>The requested section does not exist.</p>

        <Link to={overviewPath}>
          <ArrowLeft size={15} />
          Return to overview
        </Link>
      </section>
    );
  }

  return (
    <section className={styles.pendingPage}>
      <span className={styles.pendingIcon}>
        <Construction size={23} />
      </span>

      <span className={styles.pendingEyebrow}>SESSION MAIL MANAGEMENT</span>

      <h1>{currentSection}</h1>

      <p>
        This section is part of the Session Mail workspace. Its dedicated
        component and stylesheet will be added in its implementation step.
      </p>

      <Link to={overviewPath}>
        <ArrowLeft size={15} />
        Back to Overview
      </Link>
    </section>
  );
}

/**
 * Retrieves current access information for the Add APIs page.
 */
export async function fetchSessionMailAddContext() {
  return api("/session-mails/overview");
}

/**
 * Registers a new Brevo API.
 *
 * The backend:
 * - Verifies CEO or add_api permission.
 * - Validates API key format and email addresses.
 * - Encrypts the API key.
 * - Assigns the next API number.
 * - Writes an audit entry.
 */
export async function createSessionMailApi(payload) {
  return api("/session-mails/apis", {
    method: "POST",
    body: payload,
  });
}
