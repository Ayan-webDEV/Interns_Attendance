import styles from "./SessionMailSkeleton.module.css";

function Bone({ className = "" }) {
  return <span className={`${styles.bone} ${className}`} aria-hidden="true" />;
}

function Metrics({ count = 4 }) {
  return (
    <div className={styles.metrics}>
      {Array.from({ length: count }, (_, index) => (
        <div className={styles.metric} key={index}>
          <Bone className={styles.metricIcon} />
          <div className={styles.metricText}>
            <Bone className={styles.metricLabel} />
            <Bone className={styles.metricValue} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ListRows({ count = 5 }) {
  return (
    <div className={styles.rows}>
      {Array.from({ length: count }, (_, index) => (
        <div className={styles.row} key={index}>
          <Bone className={styles.rowIcon} />
          <div className={styles.rowContent}>
            <Bone className={styles.rowTitle} />
            <Bone className={styles.rowSubtitle} />
          </div>
          <Bone className={styles.rowBadge} />
          <Bone className={styles.rowAction} />
        </div>
      ))}
    </div>
  );
}

function PageHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.headerContent}>
        <Bone className={styles.eyebrow} />
        <Bone className={styles.heading} />
        <Bone className={styles.description} />
      </div>
      <Bone className={styles.headerAction} />
    </header>
  );
}

function Banner() {
  return (
    <div className={styles.banner}>
      <Bone className={styles.bannerIcon} />
      <div className={styles.bannerText}>
        <Bone className={styles.bannerTitle} />
        <Bone className={styles.bannerDescription} />
      </div>
    </div>
  );
}

function QueueSkeleton() {
  return (
    <>
      <Banner />
      <Metrics count={5} />

      <section className={styles.panel}>
        <div className={styles.tabs}>
          <Bone className={styles.tab} />
          <Bone className={styles.tab} />
        </div>

        <div className={styles.toolbar}>
          <Bone className={styles.search} />
          <Bone className={styles.filter} />
          <Bone className={styles.button} />
        </div>

        <ListRows count={6} />
      </section>
    </>
  );
}

function TestCenterSkeleton() {
  return (
    <>
      <Banner />
      <Metrics count={3} />

      <section className={styles.panel}>
        <div className={styles.sectionHeading}>
          <div>
            <Bone className={styles.sectionTitle} />
            <Bone className={styles.sectionDescription} />
          </div>
          <Bone className={styles.tag} />
        </div>
        <div className={styles.projectTestSkeletonGrid}>
          {[1, 2, 3].map((item) => (
            <div className={styles.projectTestSkeletonCard} key={item}>
              <Bone className={styles.rowTitle} />
              <Bone className={styles.descriptionWide} />
              <Bone className={styles.fieldInput} />
              <div className={styles.projectTestSkeletonActions}>
                <Bone className={styles.testAction} />
                <Bone className={styles.testAction} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className={styles.sectionHeading}>
        <div>
          <Bone className={styles.sectionTitle} />
          <Bone className={styles.sectionDescription} />
        </div>
        <Bone className={styles.button} />
      </div>

      <section className={styles.testList}>
        {Array.from({ length: 8 }, (_, index) => (
          <div className={styles.testCard} key={index}>
            <Bone className={styles.number} />
            <div className={styles.rowContent}>
              <Bone className={styles.rowTitle} />
              <Bone className={styles.descriptionWide} />
              <Bone className={styles.tag} />
            </div>
            <Bone className={styles.testAction} />
            <Bone className={styles.testAction} />
          </div>
        ))}
      </section>
    </>
  );
}

function TemplateSkeleton() {
  return (
    <>
      <Banner />
      <Metrics count={3} />
      <div className={styles.templateWorkspace}>
        <section className={styles.templateLibrary}>
          <Bone className={styles.sectionTitle} />
          <Bone className={styles.search} />
          <ListRows count={6} />
        </section>
        <section className={styles.templateEditor}>
          <Bone className={styles.sectionTitle} />
          {Array.from({ length: 5 }, (_, index) => (
            <div className={styles.field} key={index}>
              <Bone className={styles.fieldLabel} />
              <Bone className={styles.fieldInput} />
            </div>
          ))}
        </section>
      </div>
    </>
  );
}

function FormSkeleton() {
  return (
    <>
      <Metrics count={3} />
      <section className={styles.formPanel}>
        <Bone className={styles.sectionTitle} />
        {Array.from({ length: 4 }, (_, index) => (
          <div className={styles.field} key={index}>
            <Bone className={styles.fieldLabel} />
            <Bone className={styles.fieldInput} />
          </div>
        ))}
        <Bone className={styles.button} />
      </section>
    </>
  );
}

export default function SessionMailPageSkeleton({ variant = "overview" }) {
  let content;

  switch (variant) {
    case "queue":
      content = <QueueSkeleton />;
      break;

    case "test-center":
      content = <TestCenterSkeleton />;
      break;

    case "templates":
      content = <TemplateSkeleton />;
      break;

    case "add-api":
      content = <FormSkeleton />;
      break;

    case "permissions":
      content = (
        <>
          <Metrics count={3} />
          <Banner />
          <div className={styles.twoColumns}>
            <div className={styles.panel}>
              <Bone className={styles.sectionTitle} />
              <ListRows count={4} />
            </div>
            <div className={styles.panel}>
              <Bone className={styles.sectionTitle} />
              <ListRows count={4} />
            </div>
          </div>
        </>
      );
      break;

    case "apis":
    case "edit-apis":
      content = (
        <>
          <Metrics count={4} />
          <section className={styles.panel}>
            <Bone className={styles.search} />
            <ListRows count={4} />
          </section>
        </>
      );
      break;

    default:
      content = (
        <>
          <Metrics count={5} />
          <div className={styles.twoColumns}>
            <div className={styles.panel}>
              <Bone className={styles.sectionTitle} />
              <ListRows count={3} />
            </div>
            <div className={styles.panel}>
              <Bone className={styles.sectionTitle} />
              <ListRows count={3} />
            </div>
          </div>
        </>
      );
  }

  return (
    <div
      className={styles.pageSkeleton}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading Session Mail page"
    >
      <PageHeader />
      {content}
      <span className={styles.srOnly}>Loading page content</span>
    </div>
  );
}

// export function SessionMailRefreshBar({
//   visible,
//   label = "Refreshing Session Mail data...",
// }) {
//   if (!visible) return null;

//   return (
//     <div className={styles.refreshBar} role="status" aria-live="polite">
//       <span className={styles.refreshDot} />
//       <span>{label}</span>
//       <span className={styles.refreshTrack}>
//         <span />
//       </span>
//     </div>
//   );
// }
