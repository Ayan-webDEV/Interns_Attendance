const DEFAULT_ASSESSMENT_DOMAINS = {
  fullStack: {
    label: "Full Stack Development",
    url: "https://drive.google.com/drive/folders/1cFiZW5hHYHivsQxAyLYPIxUjOUti83tY?usp=drive_link",
  },
  frontend: {
    label: "Frontend Development",
    url: "https://drive.google.com/drive/folders/1a9yLsO0cUumRJyyRWlfpFxqPKh7bjCra?usp=drive_link",
  },
  backend: {
    label: "Backend Development",
    url: "https://drive.google.com/drive/folders/17KqGsXinelUjqVpkfPwahyRCrkyFbbaZ?usp=drive_link",
  },
  dataAnalysis: {
    label: "Data Analysis",
    url: "https://drive.google.com/drive/folders/1emkZk34crTOWlE-mLxag7Oo1baeNVeIg?usp=drive_link",
  },
  contentWriting: {
    label: "Content Writing",
    url: "https://drive.google.com/drive/folders/1FJTl_mDnz0Y-4EpUyEhKtjOdS71tdmpy?usp=drive_link",
  },
  graphicsDesigning: {
    label: "Graphics Designing",
    url: "https://drive.google.com/drive/folders/1EhILE6XDSc_iOiVNjwGEMi8Ig_oNCdv8?usp=drive_link",
  },
  seo: {
    label: "SEO",
    url: "https://drive.google.com/drive/folders/1Smrk1RA1uw5lqD8cezJmN7XCLq978t3T?usp=drive_link",
  },
};

const isSafeAssessmentUrl = (value) => {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * ASSESSMENT_DOMAINS_JSON can add or override domains without a code change.
 * Example: {"uiUx":{"label":"UI/UX Design","url":"https://drive.google.com/drive/folders/..."}}
 */
export const getAssessmentDomains = () => {
  let configured = {};
  const raw = process.env.ASSESSMENT_DOMAINS_JSON?.trim();

  if (raw) {
    try {
      configured = JSON.parse(raw);
    } catch {
      throw new Error(
        "ASSESSMENT_DOMAINS_JSON must contain a valid JSON object.",
      );
    }

    if (!configured || typeof configured !== "object" || Array.isArray(configured)) {
      throw new Error("ASSESSMENT_DOMAINS_JSON must be a JSON object.");
    }
  }

  const merged = { ...DEFAULT_ASSESSMENT_DOMAINS, ...configured };
  const domains = {};

  for (const [key, value] of Object.entries(merged)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{1,39}$/.test(key)) continue;

    const label = String(value?.label || "").trim();
    const url = String(value?.url || "").trim();

    if (!label || label.length > 80 || !isSafeAssessmentUrl(url)) {
      throw new Error(`Assessment domain configuration is invalid for "${key}".`);
    }

    domains[key] = { key, label, url };
  }

  return domains;
};
