
const DOMAIN_PROFILES = {
  "frontend development": {
    label: "Frontend Development",
    focus:
      "user-interface components, responsive layouts, and client-side application development",
    knowledge: "frontend development principles",
  },
  "backend development": {
    label: "Backend Development",
    focus:
      "server-side application logic, API workflows, and data handling",
    knowledge: "backend development principles",
  },
  "full stack development": {
    label: "Full Stack Development",
    focus:
      "frontend interfaces, backend workflows, and application integration",
    knowledge: "full stack development principles",
  },
  "data analysis": {
    label: "Data Analysis",
    focus:
      "data organization, analytical tasks, and interpreting information",
    knowledge: "data analysis principles",
  },
  "data analytics": {
    label: "Data Analytics",
    focus:
      "data preparation, analytical tasks, and interpreting information",
    knowledge: "data analytics principles",
  },
  "ui/ux design": {
    label: "UI/UX Design",
    focus:
      "user-interface layouts, user experience considerations, and design workflows",
    knowledge: "UI/UX design principles",
  },
  "ui ux design": {
    label: "UI/UX Design",
    focus:
      "user-interface layouts, user experience considerations, and design workflows",
    knowledge: "UI/UX design principles",
  },
  "graphic design": {
    label: "Graphic Design",
    focus:
      "visual compositions, design assets, and visual communication tasks",
    knowledge: "graphic design principles",
  },
  "app development": {
    label: "App Development",
    focus:
      "application features, interface workflows, and mobile application concepts",
    knowledge: "application development principles",
  },
  "digital marketing": {
    label: "Digital Marketing",
    focus:
      "digital content, campaign-related activities, and online audience engagement",
    knowledge: "digital marketing principles",
  },
  "content writing": {
    label: "Content Writing",
    focus:
      "written content, information organization, and clear communication",
    knowledge: "content writing principles",
  },
  "software testing": {
    label: "Software Testing",
    focus:
      "test scenarios, application behaviour, and identifying potential issues",
    knowledge: "software testing principles",
  },
};

function cleanText(value, fallback = "") {
  if (typeof value !== "string") return fallback;

  return value
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDomain(domain) {
  return cleanText(domain)
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function getDomainProfile(domain) {
  const normalized = normalizeDomain(domain);

  if (DOMAIN_PROFILES[normalized]) {
    return DOMAIN_PROFILES[normalized];
  }

  const label = cleanText(domain, "their assigned domain");

  return {
    label,
    focus: `activities and tasks related to ${label}`,
    knowledge: `${label} fundamentals`,
  };
}

/**
 * Creates recommendation paragraphs for an individual LOR.
 *
 * The paragraphs are domain-aware but avoid inventing specific
 * achievements, technologies, projects, or performance metrics.
 *
 * @param {Object} params
 * @param {string} params.name
 * @param {string} params.domain
 * @returns {{
 *   domainLabel: string,
 *   paragraph1: string,
 *   paragraph2: string,
 *   paragraph3: string,
 *   paragraphs: string[]
 * }}
 */
export function generateLorParagraphs({
  name,
  domain,
} = {}) {
  const internName = cleanText(name, "the intern");
  const profile = getDomainProfile(domain);

  const paragraph1 =
    `I recommend ${internName} for demonstrating professionalism, ` +
    `commitment to learning, and engagement throughout their ` +
    `${profile.label} internship at VELoop Rewards.`;

  const paragraph2 =
    `During the internship, ${internName} engaged with assigned ` +
    `${profile.focus}, applied foundational knowledge of ` +
    `${profile.knowledge}, and approached tasks with thoughtfulness ` +
    `and a willingness to learn. They demonstrated an understanding ` +
    `of requirements, adaptability to new concepts, and a constructive ` +
    `approach to their assigned responsibilities.`;

  const paragraph3 =
    `Based on their demonstrated capabilities, learning attitude, ` +
    `and professional conduct, I recommend ${internName} for future ` +
    `opportunities aligned with their skills and aspirations. I believe ` +
    `they have the potential to contribute positively to a team and ` +
    `continue developing as a capable professional.`;

  return {
    domainLabel: profile.label,
    paragraph1,
    paragraph2,
    paragraph3,
    paragraphs: [
      paragraph1,
      paragraph2,
      paragraph3,
    ],
  };
}
