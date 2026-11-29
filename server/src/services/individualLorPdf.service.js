import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

/* ==========================================================================
   VELoop INDIVIDUAL LOR PDF SERVICE

   This renderer uses the approved one-page PDF as its master artwork.
   The original header, curves, laurels, title, icons, panels, strengths,
   signature, seal, QR code and footer remain untouched.

   Only variable text areas are masked and reprinted as embedded PDF text.

   Required master asset:
   server/templates/LOR_Master_Reference.pdf
========================================================================== */

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const serverDirectory = path.resolve(currentDirectory, "../../");

const templatePath = path.join(
  serverDirectory,
  "templates",
  "LOR_Master_Reference.pdf",
);

const fontDirectory = path.join(serverDirectory, "fonts");

const PAGE_WIDTH = 595.32;
const PAGE_HEIGHT = 841.92;

/* ==========================================================================
   COLORS
========================================================================== */

const COLORS = {
  white: rgb(1, 1, 1),
  text: rgb(32 / 255, 43 / 255, 60 / 255),
  navyText: rgb(20 / 255, 31 / 255, 57 / 255),
  infoPill: rgb(0.973, 0.886, 0.667),
};

/* ==========================================================================
   GENERAL HELPERS
========================================================================== */

const normalizePdfText = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u00a0\u202f\u2007]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const readRequiredFile = async (filePath, description) => {
  try {
    return await fs.readFile(filePath);
  } catch (error) {
    throw new Error(
      `${description} was not found at: ${filePath}. ` +
        `Place the file in the specified location. Original error: ${error.message}`,
    );
  }
};

const embedReferenceFonts = async (pdfDoc) => {
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes] = await Promise.all([
    readRequiredFile(
      path.join(fontDirectory, "Fallback-Regular.ttf"),
      "DejaVu Sans regular font",
    ),
    readRequiredFile(
      path.join(fontDirectory, "Fallback-Bold.ttf"),
      "DejaVu Sans bold font",
    ),
  ]);

  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(regularBytes, { subset: true }),
    pdfDoc.embedFont(boldBytes, { subset: true }),
  ]);

  return { regular, bold };
};

const getDateParts = (value) => {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";

  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
  };
};

const formatDate = (value) => {
  const parts = getDateParts(value);
  return parts ? `${parts.day} ${parts.month} ${parts.year}` : "Not specified";
};

const formatIssueDate = (value) => {
  const parts = getDateParts(value);
  return parts
    ? `${parts.day} ${parts.month} ${parts.year}`
    : "Date unavailable";
};

const getInternshipPeriod = (details) => ({
  start: formatDate(details.internshipStartDate),
  end: formatDate(details.internshipEndDate),
});

const getDuration = (details) => {
  const value = details.internshipDuration ?? details.duration ?? "";

  if (value && typeof value === "object") {
    const amount = value.amount ?? value.value;
    const unit = value.unit ?? value.type;

    if (amount && unit) return `${amount} ${unit}`;

    const days = value.days ?? value.durationDays;
    if (days) return `${days} days`;
  }

  return normalizePdfText(value || "Not specified");
};

const getReferenceNumber = (record) => {
  const existing = normalizePdfText(record.referenceNumber);

  if (/^VLR-LOR-\d{4}-\d+$/i.test(existing)) {
    return existing.toUpperCase();
  }

  const year = normalizePdfText(record.referenceYear);
  const suffix = normalizePdfText(record.referenceSuffix);

  if (!year || !suffix) {
    throw new Error(
      "The LOR record is missing referenceYear or referenceSuffix.",
    );
  }

  return `VLR-LOR-${year}-${suffix}`;
};

const getVerificationNumber = (record, referenceNumber) => {
  const supplied = normalizePdfText(
    record.verificationNumber ?? record.verificationReferenceNumber ?? "",
  );

  return supplied || referenceNumber.replace(/^VLR-LOR-/i, "VLR-VER-");
};

/* ==========================================================================
   COORDINATE HELPERS
========================================================================== */

const drawRectTop = (page, x, top, width, height, color) => {
  page.drawRectangle({
    x,
    y: PAGE_HEIGHT - top - height,
    width,
    height,
    color,
  });
};

const drawRoundedFillTop = (
  page,
  { x, top, width, height, radius = 5.8, color },
) => {
  const r = Math.max(0, Math.min(radius, height / 2, width / 2));
  const bottom = PAGE_HEIGHT - top - height;

  page.drawRectangle({
    x: x + r,
    y: bottom,
    width: width - 2 * r,
    height,
    color,
  });

  page.drawRectangle({
    x,
    y: bottom + r,
    width,
    height: height - 2 * r,
    color,
  });

  for (const centerX of [x + r, x + width - r]) {
    for (const y of [bottom + r, bottom + height - r]) {
      page.drawCircle({
        x: centerX,
        y,
        size: r,
        color,
      });
    }
  }

  page.drawRectangle({
    x: x + r,
    y: bottom + r,
    width: width - 2 * r,
    height: height - 2 * r,
    color,
  });
};

/* ==========================================================================
   TEXT DRAWING
========================================================================== */

const drawTextFit = (
  page,
  text,
  {
    x,
    top,
    width,
    font,
    size,
    minSize = 6.5,
    color = COLORS.text,
    align = "left",
  },
) => {
  const safeText = normalizePdfText(text);
  if (!safeText) return 0;

  let fittedSize = size;
  let measuredWidth = font.widthOfTextAtSize(safeText, fittedSize);

  while (measuredWidth > width && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.1);
    measuredWidth = font.widthOfTextAtSize(safeText, fittedSize);
  }

  if (measuredWidth > width + 0.15) {
    throw new Error(
      `PDF text does not fit its assigned area: "${safeText}". ` +
        `Measured width ${measuredWidth.toFixed(2)} pt; ` +
        `available width ${width.toFixed(2)} pt.`,
    );
  }

  let drawX = x;
  if (align === "center") drawX = x + (width - measuredWidth) / 2;
  if (align === "right") drawX = x + width - measuredWidth;

  const baselineY = PAGE_HEIGHT - top - fittedSize * 0.928;

  page.drawText(safeText, {
    x: drawX,
    y: baselineY,
    size: fittedSize,
    font,
    color,
  });

  return fittedSize;
};

const wrapText = (text, font, size, maxWidth) => {
  const words = normalizePdfText(text).split(" ").filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (current && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines;
};

const drawParagraph = (
  page,
  text,
  {
    x,
    top,
    width,
    font,
    size,
    minSize = 7.8,
    lineHeight,
    maxLines,
    color = COLORS.text,
  },
) => {
  let fittedSize = size;
  let lines = wrapText(text, font, fittedSize, width);

  while (lines.length > maxLines && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.1);
    lines = wrapText(text, font, fittedSize, width);
  }

  if (lines.length > maxLines) {
    throw new Error(
      `LOR paragraph requires ${lines.length} lines but this section ` +
        `supports ${maxLines}. Shorten the intern name/domain or enlarge ` +
        `the text area. Paragraph: "${normalizePdfText(text)}"`,
    );
  }

  lines.forEach((line, index) => {
    drawTextFit(page, line, {
      x,
      top: top + index * lineHeight,
      width,
      font,
      size: fittedSize,
      minSize,
      color,
    });
  });

  return { lines: lines.length, fontSize: fittedSize };
};

/* ==========================================================================
   VARIABLE-AREA MASKS AND INFO CAPSULES
========================================================================== */

const clearVariableAreas = (page) => {
  // Reference number and issue date.
  drawRectTop(page, 113.5, 136.65, 104.25, 16.1, COLORS.white);
  drawRectTop(page, 457.4, 136.45, 89.85, 16.1, COLORS.white);

  // Opening, contribution, and final recommendation paragraphs.
  drawRectTop(page, 34.5, 186.8, 531.75, 36.2, COLORS.white);
  drawRectTop(page, 34.5, 330.35, 531.75, 48.55, COLORS.white);
  drawRectTop(page, 34.5, 556.55, 531.75, 46.8, COLORS.white);

  // Original sample information values.
  const capsules = [
    { x: 42.9, top: 286.65, width: 118.15, height: 27.9 },
    { x: 185.95, top: 286.15, width: 111.2, height: 27.9 },
    { x: 318.6, top: 286.55, width: 122.05, height: 27.9 },
    { x: 463.3, top: 285.7, width: 95.75, height: 27.9 },
  ];

  capsules.forEach((capsule) => {
    drawRectTop(
      page,
      capsule.x,
      capsule.top,
      capsule.width,
      capsule.height,
      COLORS.white,
    );

    drawRoundedFillTop(page, {
      ...capsule,
      radius: 5.8,
      color: COLORS.infoPill,
    });
  });
};

/* ==========================================================================
   VARIABLE FIELD TEXT
========================================================================== */

const drawMetadata = (page, { regular, referenceNumber, issueDate }) => {
  drawTextFit(page, referenceNumber, {
    x: 116,
    top: 138.62,
    width: 101.0,
    font: regular,
    size: 8.7,
    minSize: 7.0,
    color: COLORS.navyText,
  });

  drawTextFit(page, issueDate, {
    x: 462,
    top: 138.6,
    width: 84.5,
    font: regular,
    size: 8.3,
    minSize: 7.0,
    color: COLORS.text,
  });
};

const drawInformationValues = (page, { details, bold }) => {
  const period = getInternshipPeriod(details);
  const duration = getDuration(details);

  // Intern ID.
  drawTextFit(page, details.internId, {
    x: 42.9,
    top: 291.62,
    width: 118.15,
    font: bold,
    size: 8.7,
    minSize: 7.0,
    color: COLORS.navyText,
    align: "center",
  });

  // Domain.
  let domainSize = 8.5;
  let domainLines = wrapText(details.domain, bold, domainSize, 99.0);

  while (domainLines.length > 2 && domainSize > 6.8) {
    domainSize = Math.max(6.8, domainSize - 0.1);
    domainLines = wrapText(details.domain, bold, domainSize, 99.0);
  }

  if (domainLines.length > 2) {
    throw new Error(
      `The internship domain is too long for the LOR information capsule: ` +
        `"${normalizePdfText(details.domain)}".`,
    );
  }

  const domainTops = domainLines.length === 1 ? [296.0] : [288.11, 298.61];

  domainLines.forEach((line, index) => {
    drawTextFit(page, line, {
      x: 185.95,
      top: domainTops[index],
      width: 111.2,
      font: bold,
      size: domainSize,
      minSize: 6.8,
      color: COLORS.navyText,
      align: "center",
    });
  });

  // Internship period.
  const startLine =
    period.start === "Not specified" ? "Not specified" : `${period.start} -`;

  drawTextFit(page, startLine, {
    x: 318.6,
    top: 288.09,
    width: 122.05,
    font: bold,
    size: 8.2,
    minSize: 6.5,
    color: COLORS.navyText,
    align: "center",
  });

  if (period.end !== "Not specified") {
    drawTextFit(page, period.end, {
      x: 318.6,
      top: 298.59,
      width: 122.05,
      font: bold,
      size: 8.2,
      minSize: 6.5,
      color: COLORS.navyText,
      align: "center",
    });
  }

  // Duration.
  drawTextFit(page, duration, {
    x: 463.3,
    top: 291.62,
    width: 95.75,
    font: bold,
    size: 8.7,
    minSize: 6.5,
    color: COLORS.navyText,
    align: "center",
  });
};

/* ==========================================================================
   VARIABLE PARAGRAPHS
========================================================================== */

const drawRecommendationText = (page, { regular, details }) => {
  const name = normalizePdfText(details.name);
  const domain = normalizePdfText(details.domain);

  // Opening paragraph.
  drawParagraph(
    page,
    `This is to sincerely recommend Mr./Ms. ${name} for their commendable ` +
      "performance and valuable contribution during their internship with " +
      "VELOOP Rewards.",
    {
      x: 38,
      top: 190.69,
      width: 520,
      font: regular,
      size: 9.6,
      minSize: 8.2,
      lineHeight: 14.2,
      maxLines: 2,
      color: COLORS.text,
    },
  );

  // Internship contribution paragraph.
  drawParagraph(
    page,
    `During the internship, ${name} actively worked on assigned tasks and ` +
      `projects in the domain of ${domain}, demonstrating a strong ` +
      "understanding of relevant concepts, a problem-solving mindset, and " +
      "the ability to apply their knowledge in practical scenarios.",
    {
      x: 37,
      top: 335.66,
      width: 520,
      font: regular,
      size: 9.2,
      minSize: 8.0,
      lineHeight: 13.1,
      maxLines: 3,
      color: COLORS.text,
    },
  );

  // Final recommendation paragraph.
  drawParagraph(
    page,
    `Based on their overall performance and contribution, I confidently ` +
      `recommend ${name} for future opportunities in roles aligned with ` +
      "their skills and interests. I am assured that they will be a valuable " +
      "asset to any team or organization they choose to work with.",
    {
      x: 37,
      top: 560.66,
      width: 520,
      font: regular,
      size: 9.2,
      minSize: 8.0,
      lineHeight: 13.1,
      maxLines: 3,
      color: COLORS.text,
    },
  );
};

/* ==========================================================================
   MAIN PAGE GENERATOR
========================================================================== */

const buildIndividualLorPdf = async ({ record, issueDate }) => {
  const masterBytes = await readRequiredFile(
    templatePath,
    "Approved VELOOP LOR master PDF",
  );

  // Load the approved PDF without recreating or rasterizing its artwork.
  const pdfDoc = await PDFDocument.load(masterBytes);

  const pages = pdfDoc.getPages();
  if (pages.length !== 1) {
    throw new Error(
      `LOR master must be a one-page PDF. Found ${pages.length} pages.`,
    );
  }

  const page = pages[0];
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();

  if (
    Math.abs(pageWidth - PAGE_WIDTH) > 1 ||
    Math.abs(pageHeight - PAGE_HEIGHT) > 1
  ) {
    throw new Error(
      `LOR master page has unexpected dimensions: ` +
        `${pageWidth.toFixed(2)} x ${pageHeight.toFixed(2)} pt. ` +
        "Expected A4 portrait (595.32 x 841.92 pt).",
    );
  }

  const details = record.internDetails;
  if (!details?.name || !details?.internId || !details?.domain) {
    throw new Error(
      "The LOR record is missing intern name, intern ID, or domain.",
    );
  }

  const fonts = await embedReferenceFonts(pdfDoc);
  const referenceNumber = getReferenceNumber(record);

  const verificationNumber = getVerificationNumber(record, referenceNumber);

  const displayIssueDate = formatIssueDate(issueDate);

  // Update PDF metadata.
  pdfDoc.setTitle(
    `VELOOP Rewards - Letter of Recommendation - ${normalizePdfText(details.name)}`,
  );

  pdfDoc.setAuthor("VELOOP Rewards");
  pdfDoc.setSubject("Official Letter of Recommendation");
  pdfDoc.setCreator("VELOOP Rewards Individual LOR Generator");
  pdfDoc.setProducer("VELOOP Rewards - PDF-Lib");

  // Clear sample values and insert the new values.
  clearVariableAreas(page);

  drawMetadata(page, {
    ...fonts,
    referenceNumber,
    issueDate: displayIssueDate,
  });

  drawInformationValues(page, {
    details,
    bold: fonts.bold,
  });

  drawRecommendationText(page, {
    regular: fonts.regular,
    details,
  });

  const pdfBytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  return {
    pdfBytes: Buffer.from(pdfBytes),
    referenceNumber,
    verificationNumber,
    displayIssueDate,
  };
};

/* ==========================================================================
   PUBLIC SERVICE FUNCTION

   Compatible with existing lorPublic.service.js:

   generateIndividualLorPdf({ record, issueDate })
========================================================================== */

export const generateIndividualLorPdf = async ({
  record,
  issueDate = new Date(),
}) => {
  if (!record) {
    throw new Error("An LOR record is required to generate the PDF.");
  }

  const result = await buildIndividualLorPdf({
    record,
    issueDate,
  });

  const details = record.internDetails;
  const fileName = `${result.referenceNumber}.pdf`;

  return {
    pdfBytes: result.pdfBytes,
    fileName,
    referenceNumber: result.referenceNumber,
    verificationNumber: result.verificationNumber,
    issueDate,
    templateName:
      normalizePdfText(record.templateName) || "LOR_Master_Reference.pdf",
    internDetails: details,
  };
};
