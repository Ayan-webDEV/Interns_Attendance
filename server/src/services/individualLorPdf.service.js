import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

/* ========================================================================== 
   VELOOP REWARDS - INDIVIDUAL LETTER OF RECOMMENDATION

   Design source: server/templates/Base_v1.pdf
   - The supplied blank PDF remains the page background.
   - All variable copy is embedded as selectable vector PDF text.
   - UI icons, separators, QR frame and bullets are vector drawings.
   - Logo, signature, original stamp and QR use supplied image assets.
   - No generated replacement seal is used.

   Required assets in server/assets/lor:
     logo-transparent.png
     ceo-signature-transparent.png
     company-seal.png
     udyam-qr-trimmed.png

   Existing service contract retained:
     generateIndividualLorPdf({ record, issueDate })
========================================================================== */

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const serverDirectory = path.resolve(currentDirectory, "../../");

const TEMPLATE_PATH = path.join(serverDirectory, "templates", "Base_v1.pdf");
const ASSET_DIRECTORY = path.join(serverDirectory, "assets", "lor");
const FONT_DIRECTORY = path.join(serverDirectory, "fonts");

const PAGE_WIDTH = 595.32;
const PAGE_HEIGHT = 841.92;

// Placement values are measured against the 1055 x 1491 px reference image.
const REF_WIDTH = 1055;
const REF_HEIGHT = 1491;
const X = (px) => (px * PAGE_WIDTH) / REF_WIDTH;
const Y = (px) => (px * PAGE_HEIGHT) / REF_HEIGHT;

const C = {
  navy: rgb(12 / 255, 30 / 255, 62 / 255),
  navyDark: rgb(7 / 255, 19 / 255, 43 / 255),
  gold: rgb(213 / 255, 160 / 255, 48 / 255),
  goldLight: rgb(247 / 255, 216 / 255, 146 / 255),
  goldPill: rgb(251 / 255, 229 / 255, 180 / 255),
  text: rgb(25 / 255, 36 / 255, 57 / 255),
  white: rgb(1, 1, 1),
  divider: rgb(0.72, 0.74, 0.78),
};

const REQUIRED_ASSETS = {
  logo: "logo.jpeg",
  signature: "ceo-signature.jpeg",
  seal: "company-seal.jpeg",
  qr: "udyam-qr.png",
};

/* ==========================================================================
   DATA AND FILE HELPERS
========================================================================== */

const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u00a0\u202f\u2007]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const readRequired = async (filePath, label) => {
  try {
    return await fs.readFile(filePath);
  } catch (error) {
    throw new Error(`${label} is missing: ${filePath}. ${error.message}`);
  }
};

const readAsset = (name, label) =>
  readRequired(path.join(ASSET_DIRECTORY, name), label);

const formatDateParts = (value) => {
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
  return { day: get("day"), month: get("month"), year: get("year") };
};

const formatDate = (value) => {
  const parts = formatDateParts(value);
  return parts ? `${parts.day} ${parts.month} ${parts.year}` : "Not specified";
};

const formatIssueDate = (value) => {
  const parts = formatDateParts(value);
  return parts
    ? `${parts.day} ${parts.month} ${parts.year}`
    : "Date unavailable";
};

const getReferenceNumber = (record) => {
  const existing = normalize(record.referenceNumber);
  if (/^VLR-LOR-\d{4}-\d+$/i.test(existing)) return existing.toUpperCase();

  const year = normalize(record.referenceYear);
  const suffix = normalize(record.referenceSuffix);
  if (!year || !suffix) {
    throw new Error(
      "The LOR record is missing referenceYear or referenceSuffix.",
    );
  }
  return `VLR-LOR-${year}-${suffix}`;
};

const getVerificationNumber = (record, referenceNumber) => {
  const supplied = normalize(
    record.verificationNumber ?? record.verificationReferenceNumber ?? "",
  );
  return supplied || referenceNumber.replace(/^VLR-LOR-/i, "VLR-VER-");
};

const getDuration = (details) => {
  const value =
    details.internshipDuration ?? details.duration ?? "Not specified";
  if (value && typeof value === "object") {
    const amount = value.amount ?? value.value;
    const unit = value.unit ?? value.type;
    if (amount && unit) return `${amount} ${unit}`;
    const days = value.days ?? value.durationDays;
    if (days) return `${days} days`;
  }
  return normalize(value || "Not specified");
};

const getInternshipPeriod = (details) => ({
  start: formatDate(details.internshipStartDate),
  end: formatDate(details.internshipEndDate),
});

/* ==========================================================================
   FONTS
========================================================================== */

const embedFonts = async (pdfDoc) => {
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes] = await Promise.all([
    readRequired(
      path.join(FONT_DIRECTORY, "Fallback-Regular.ttf"),
      "Fallback regular font",
    ),
    readRequired(
      path.join(FONT_DIRECTORY, "Fallback-Bold.ttf"),
      "Fallback bold font",
    ),
  ]);

  const [regular, bold, title] = await Promise.all([
    pdfDoc.embedFont(regularBytes, { subset: true }),
    pdfDoc.embedFont(boldBytes, { subset: true }),
    pdfDoc.embedFont(StandardFonts.TimesRomanBold),
  ]);

  return { regular, bold, title };
};

/* ==========================================================================
   PAGE COORDINATES AND VECTOR PRIMITIVES
========================================================================== */

const drawLinePx = (page, x1, y1, x2, y2, color = C.navy, thickness = 1) => {
  page.drawLine({
    start: { x: X(x1), y: PAGE_HEIGHT - Y(y1) },
    end: { x: X(x2), y: PAGE_HEIGHT - Y(y2) },
    color,
    thickness,
  });
};

const drawRectPx = (
  page,
  x,
  y,
  width,
  height,
  { fill = undefined, border = undefined, borderWidth = 1 } = {},
) => {
  page.drawRectangle({
    x: X(x),
    y: PAGE_HEIGHT - Y(y) - Y(height),
    width: X(width),
    height: Y(height),
    ...(fill ? { color: fill } : {}),
    ...(border ? { borderColor: border, borderWidth } : {}),
  });
};

const drawCirclePx = (
  page,
  cx,
  cy,
  radius,
  { fill = undefined, border = C.navy, borderWidth = 1 } = {},
) => {
  page.drawCircle({
    x: X(cx),
    y: PAGE_HEIGHT - Y(cy),
    size: X(radius),
    ...(fill ? { color: fill } : {}),
    ...(border ? { borderColor: border, borderWidth } : {}),
  });
};

const drawImagePx = (page, image, x, y, width, height) => {
  page.drawImage(image, {
    x: X(x),
    y: PAGE_HEIGHT - Y(y) - Y(height),
    width: X(width),
    height: Y(height),
  });
};

const drawTextPx = (
  page,
  text,
  { x, y, width, font, size, minSize = 6.5, color = C.text, align = "left" },
) => {
  const safe = normalize(text);
  if (!safe) return 0;

  let fitted = size;
  let measured = font.widthOfTextAtSize(safe, fitted);
  const available = X(width);

  while (measured > available && fitted > minSize) {
    fitted = Math.max(minSize, fitted - 0.1);
    measured = font.widthOfTextAtSize(safe, fitted);
  }

  if (measured > available + 0.2) {
    throw new Error(
      `PDF text does not fit: "${safe}"; ` +
        `width ${measured.toFixed(2)} pt, available ${available.toFixed(2)} pt.`,
    );
  }

  let px = X(x);
  if (align === "center") px += (available - measured) / 2;
  if (align === "right") px += available - measured;

  page.drawText(safe, {
    x: px,
    y: PAGE_HEIGHT - Y(y) - fitted * 0.96,
    size: fitted,
    font,
    color,
  });

  return fitted;
};

const wrapPlain = (text, font, size, maxWidthPt) => {
  const words = normalize(text).split(" ").filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && font.widthOfTextAtSize(candidate, size) > maxWidthPt) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const drawPlainParagraph = (
  page,
  text,
  {
    x,
    y,
    width,
    font,
    size,
    minSize = 7.8,
    lineHeight = 14,
    maxLines = 3,
    color = C.text,
  },
) => {
  let fitted = size;
  let lines = wrapPlain(text, font, fitted, X(width));

  while (lines.length > maxLines && fitted > minSize) {
    fitted = Math.max(minSize, fitted - 0.1);
    lines = wrapPlain(text, font, fitted, X(width));
  }

  if (lines.length > maxLines) {
    throw new Error(
      `Paragraph exceeds its assigned area (${lines.length}/${maxLines} lines): ${normalize(text)}`,
    );
  }

  lines.forEach((line, index) => {
    drawTextPx(page, line, {
      x,
      y: y + index * lineHeight,
      width,
      font,
      size: fitted,
      minSize,
      color,
    });
  });
  return { lines: lines.length, fontSize: fitted };
};

const drawRichParagraph = (
  page,
  runs,
  {
    x,
    y,
    width,
    regular,
    bold,
    size = 10,
    minSize = 7.8,
    lineHeight = 14,
    maxLines = 3,
    color = C.text,
  },
) => {
  const tokens = [];
  for (const run of runs) {
    const safe = normalize(run.text);
    if (!safe) continue;
    for (const word of safe.split(" ")) {
      if (word) tokens.push({ word, font: run.bold ? bold : regular });
    }
  }

  const available = X(width);
  const layout = (fontSize) => {
    const lines = [];
    let current = [];
    let currentWidth = 0;
    const space = regular.widthOfTextAtSize(" ", fontSize);

    for (const token of tokens) {
      const tokenWidth = token.font.widthOfTextAtSize(token.word, fontSize);
      const added = tokenWidth + (current.length ? space : 0);
      if (current.length && currentWidth + added > available) {
        lines.push(current);
        current = [token];
        currentWidth = tokenWidth;
      } else {
        current.push(token);
        currentWidth += added;
      }
    }
    if (current.length) lines.push(current);
    return lines;
  };

  let fitted = size;
  let lines = layout(fitted);
  while (lines.length > maxLines && fitted > minSize) {
    fitted = Math.max(minSize, fitted - 0.1);
    lines = layout(fitted);
  }
  if (lines.length > maxLines) {
    throw new Error(
      `Rich paragraph exceeds its assigned area (${lines.length}/${maxLines} lines).`,
    );
  }

  const spaceWidth = regular.widthOfTextAtSize(" ", fitted);
  lines.forEach((line, rowIndex) => {
    let cursor = X(x);
    const top = y + rowIndex * lineHeight;
    line.forEach((token, index) => {
      const widthPt = token.font.widthOfTextAtSize(token.word, fitted);
      page.drawText(token.word, {
        x: cursor,
        y: PAGE_HEIGHT - Y(top) - fitted * 0.96,
        size: fitted,
        font: token.font,
        color,
      });
      cursor += widthPt + (index < line.length - 1 ? spaceWidth : 0);
    });
  });
  return { lines: lines.length, fontSize: fitted };
};

/* ==========================================================================
   VECTOR ICONS - SIMPLE LINE ICONS MATCHING THE REFERENCE
========================================================================== */

const iconPerson = (page, cx, cy) => {
  drawCirclePx(page, cx, cy - 7, 8, { border: C.navy, borderWidth: 1.45 });
  drawLinePx(page, cx - 13, cy + 17, cx - 10, cy + 5, C.navy, 1.5);
  drawLinePx(page, cx - 10, cy + 5, cx + 10, cy + 5, C.navy, 1.5);
  drawLinePx(page, cx + 10, cy + 5, cx + 13, cy + 17, C.navy, 1.5);
  drawLinePx(page, cx - 13, cy + 17, cx + 13, cy + 17, C.navy, 1.5);
};

const iconLayers = (page, cx, cy) => {
  const p = [
    [cx, cy - 15],
    [cx + 17, cy - 5],
    [cx, cy + 5],
    [cx - 17, cy - 5],
    [cx, cy - 15],
  ];
  for (let i = 0; i < p.length - 1; i++) {
    drawLinePx(page, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], C.navy, 1.5);
  }
  drawLinePx(page, cx - 14, cy + 2, cx, cy + 11, C.navy, 1.4);
  drawLinePx(page, cx, cy + 11, cx + 14, cy + 2, C.navy, 1.4);
  drawLinePx(page, cx - 14, cy + 9, cx, cy + 18, C.navy, 1.4);
  drawLinePx(page, cx, cy + 18, cx + 14, cy + 9, C.navy, 1.4);
};

const iconCalendar = (page, cx, cy) => {
  drawRectPx(page, cx - 11, cy - 10, 22, 21, {
    border: C.navy,
    borderWidth: 1.5,
  });
  drawLinePx(page, cx - 11, cy - 2, cx + 11, cy - 2, C.navy, 1.3);
  drawLinePx(page, cx - 5, cy - 16, cx - 5, cy - 8, C.navy, 1.6);
  drawLinePx(page, cx + 5, cy - 16, cx + 5, cy - 8, C.navy, 1.6);
  for (const dx of [-5, 4]) {
    for (const dy of [3, 8]) {
      drawCirclePx(page, cx + dx, cy + dy, 1.2, {
        fill: C.gold,
        border: C.gold,
        borderWidth: 0.2,
      });
    }
  }
};

const iconClock = (page, cx, cy) => {
  drawCirclePx(page, cx, cy, 17, { border: C.navy, borderWidth: 1.6 });
  drawLinePx(page, cx, cy, cx, cy - 10, C.navy, 1.5);
  drawLinePx(page, cx, cy, cx + 8, cy + 4, C.navy, 1.5);
};

const iconCode = (page, x, y, fonts) => {
  drawRectPx(page, x, y, 35, 26, { border: C.white, borderWidth: 0.8 });
  drawTextPx(page, "</>", {
    x: x + 4,
    y: y + 6,
    width: 27,
    font: fonts.bold,
    size: 7,
    minSize: 6,
    color: C.white,
    align: "center",
  });
};

const iconHeaderLayers = (page, x, y) => {
  drawLinePx(page, x + 17, y, x + 35, y + 11, C.white, 1.2);
  drawLinePx(page, x + 35, y + 11, x + 17, y + 22, C.white, 1.2);
  drawLinePx(page, x + 17, y + 22, x, y + 11, C.white, 1.2);
  drawLinePx(page, x, y + 11, x + 17, y, C.white, 1.2);
  drawLinePx(page, x + 1, y + 20, x + 17, y + 31, C.white, 1.1);
  drawLinePx(page, x + 17, y + 31, x + 34, y + 20, C.white, 1.1);
};

const iconPeople = (page, x, y) => {
  drawCirclePx(page, x + 10, y + 8, 7, { border: C.white, borderWidth: 1 });
  drawCirclePx(page, x + 27, y + 9, 6, { border: C.white, borderWidth: 1 });
  drawLinePx(page, x, y + 31, x, y + 27, C.white, 1);
  drawLinePx(page, x, y + 27, x + 6, y + 19, C.white, 1);
  drawLinePx(page, x + 6, y + 19, x + 17, y + 19, C.white, 1);
  drawLinePx(page, x + 17, y + 19, x + 23, y + 27, C.white, 1);
  drawLinePx(page, x + 23, y + 27, x + 23, y + 31, C.white, 1);
  drawLinePx(page, x + 22, y + 31, x + 22, y + 27, C.white, 1);
  drawLinePx(page, x + 22, y + 27, x + 28, y + 22, C.white, 1);
  drawLinePx(page, x + 28, y + 22, x + 37, y + 27, C.white, 1);
  drawLinePx(page, x + 37, y + 27, x + 37, y + 31, C.white, 1);
};

const iconStrengthBars = (page, x, y) => {
  drawLinePx(page, x, y + 20, x + 29, y + 20, C.white, 1.1);
  for (const [bx, by, height] of [
    [1, 12, 8],
    [11, 7, 13],
    [21, 1, 19],
  ]) {
    drawLinePx(page, x + bx, y + by, x + bx, y + by + height, C.white, 1.1);
    drawLinePx(
      page,
      x + bx + 5,
      y + by,
      x + bx + 5,
      y + by + height,
      C.white,
      1.1,
    );
    drawLinePx(page, x + bx, y + by, x + bx + 5, y + by, C.white, 1.1);
  }
};

const iconCheck = (page, cx, cy) => {
  drawCirclePx(page, cx, cy, 10, {
    fill: C.gold,
    border: C.gold,
    borderWidth: 0.3,
  });
  drawLinePx(page, cx - 4, cy, cx - 1, cy + 3, C.white, 1.4);
  drawLinePx(page, cx - 1, cy + 3, cx + 5, cy - 4, C.white, 1.4);
};

const iconCalendarPill = (page, x, y) => {
  drawRectPx(page, x, y + 4, 20, 21, { border: C.navy, borderWidth: 1 });
  drawLinePx(page, x, y + 11, x + 20, y + 11, C.navy, 1);
  drawLinePx(page, x + 4, y, x + 4, y + 7, C.navy, 1.3);
  drawLinePx(page, x + 16, y, x + 16, y + 7, C.navy, 1.3);
};

/* ==========================================================================
   HEADER AND TITLE CONTENT
========================================================================== */

const drawHeader = (page, fonts, images) => {
  drawImagePx(page, images.logo, 50, 24, 50, 47);

  drawTextPx(page, "VELOOP REWARDS", {
    x: 116,
    y: 19,
    width: 305,
    font: fonts.bold,
    size: 17.2,
    minSize: 14.5,
    color: C.white,
  });
  drawTextPx(page, "Learn. Build. Contribute. Grow.", {
    x: 118,
    y: 57,
    width: 300,
    font: fonts.regular,
    size: 8.1,
    minSize: 7.2,
    color: C.white,
  });

  drawLinePx(page, 470, 25, 470, 68, rgb(0.9, 0.93, 0.98), 0.8);
  iconCode(page, 526, 34, fonts);
  drawTextPx(page, "Internship", {
    x: 572,
    y: 27,
    width: 77,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });
  drawTextPx(page, "Program", {
    x: 572,
    y: 47,
    width: 77,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });

  iconHeaderLayers(page, 672, 28);
  drawTextPx(page, "Product", {
    x: 720,
    y: 27,
    width: 80,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });
  drawTextPx(page, "Development", {
    x: 720,
    y: 47,
    width: 95,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });

  iconPeople(page, 839, 30);
  drawTextPx(page, "Talent", {
    x: 887,
    y: 27,
    width: 80,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });
  drawTextPx(page, "Acceleration", {
    x: 887,
    y: 47,
    width: 97,
    font: fonts.regular,
    size: 8,
    minSize: 7,
    color: C.white,
  });
};

const drawTitleAndMetadata = (page, fonts, referenceNumber, issueDate) => {
  const title = "LETTER OF RECOMMENDATION";
  const titleSize = 23.4;
  const titleWidth = fonts.title.widthOfTextAtSize(title, titleSize);

  page.drawText(title, {
    x: (PAGE_WIDTH - titleWidth) / 2,
    y: PAGE_HEIGHT - Y(139) - titleSize * 0.96,
    size: titleSize,
    font: fonts.title,
    color: C.navy,
  });

  drawTextPx(page, "LOR Ref. No.:", {
    x: 87,
    y: 242,
    width: 107,
    font: fonts.bold,
    size: 8.5,
    minSize: 7.6,
    color: C.navy,
  });
  drawTextPx(page, referenceNumber, {
    x: 204,
    y: 242,
    width: 181,
    font: fonts.regular,
    size: 8.4,
    minSize: 7.2,
    color: C.text,
  });

  iconCalendarPill(page, 662, 235);
  drawTextPx(page, "Issue Date:", {
    x: 696,
    y: 242,
    width: 91,
    font: fonts.bold,
    size: 8.4,
    minSize: 7.4,
    color: C.navy,
  });
  drawTextPx(page, issueDate, {
    x: 791,
    y: 242,
    width: 162,
    font: fonts.regular,
    size: 8.4,
    minSize: 7.2,
    color: C.text,
  });
};

/* ==========================================================================
   INFORMATION PANEL
========================================================================== */

const drawInformationPanel = (page, fonts, details) => {
  const centers = [170, 414, 648, 876];
  const iconTop = 442;
  iconPerson(page, centers[0], iconTop);
  iconLayers(page, centers[1], iconTop);
  iconCalendar(page, centers[2], iconTop);
  iconClock(page, centers[3], iconTop);

  const labels = ["Intern ID", "Domain", "Internship Period", "Duration"];
  labels.forEach((label, index) => {
    drawTextPx(page, label, {
      x: centers[index] - 98,
      y: 469,
      width: 196,
      font: fonts.bold,
      size: 9.1,
      minSize: 8,
      color: C.navy,
      align: "center",
    });
  });

  // The original Base_v1.pdf already contains the four gold capsules.
  drawTextPx(page, details.internId, {
    x: 74,
    y: 508,
    width: 199,
    font: fonts.bold,
    size: 9.2,
    minSize: 7,
    color: C.navy,
    align: "center",
  });

  const domainLines = wrapPlain(details.domain, fonts.bold, 9, X(192));
  if (domainLines.length > 2) {
    throw new Error(
      `Domain is too long for the information panel: ${normalize(details.domain)}`,
    );
  }
  if (domainLines.length === 1) {
    drawTextPx(page, domainLines[0], {
      x: 318,
      y: 508,
      width: 192,
      font: fonts.bold,
      size: 9,
      minSize: 7,
      color: C.navy,
      align: "center",
    });
  } else {
    drawTextPx(page, domainLines[0], {
      x: 318,
      y: 498,
      width: 192,
      font: fonts.bold,
      size: 9,
      minSize: 7,
      color: C.navy,
      align: "center",
    });
    drawTextPx(page, domainLines[1], {
      x: 318,
      y: 519,
      width: 192,
      font: fonts.bold,
      size: 9,
      minSize: 7,
      color: C.navy,
      align: "center",
    });
  }

  const period = getInternshipPeriod(details);
  const periodStart =
    period.start === "Not specified" ? period.start : `${period.start} -`;
  drawTextPx(page, periodStart, {
    x: 550,
    y: 498,
    width: 208,
    font: fonts.bold,
    size: 8.2,
    minSize: 6.5,
    color: C.navy,
    align: "center",
  });
  if (period.end !== "Not specified") {
    drawTextPx(page, period.end, {
      x: 550,
      y: 519,
      width: 208,
      font: fonts.bold,
      size: 8.2,
      minSize: 6.5,
      color: C.navy,
      align: "center",
    });
  }

  drawTextPx(page, getDuration(details), {
    x: 799,
    y: 508,
    width: 163,
    font: fonts.bold,
    size: 9.2,
    minSize: 7,
    color: C.navy,
    align: "center",
  });
};

/* ==========================================================================
   STRENGTHS PANEL
========================================================================== */

const drawStrengths = (page, fonts) => {
  // The navy title tab and gold frame are part of Base_v1.pdf.
  drawTextPx(page, "Key Strengths & Contributions", {
    x: 116,
    y: 770,
    width: 340,
    font: fonts.bold,
    size: 10.4,
    minSize: 9.8,
    color: C.white,
  });

  iconStrengthBars(page, 74, 764);

  const items = [
    [
      "Technical Skills:",
      "Applied and strengthened domain-specific skills through practical development work.",
    ],
    [
      "Problem Solving:",
      "Approached tasks with logical thinking and effective solutions.",
    ],
    [
      "Collaboration:",
      "Worked well with the team and maintained clear communication.",
    ],
    [
      "Work Ethic:",
      "Consistent, punctual, and committed to assigned responsibilities.",
    ],
    [
      "Learning Mindset:",
      "Showed a strong intent to learn, take feedback, and improve continuously.",
    ],
  ];

  items.forEach(([label, body], index) => {
    const top = 815 + index * 29;
    iconCheck(page, 88, top + 5);
    drawRichParagraph(
      page,
      [
        { text: label, bold: true },
        { text: ` ${body}`, bold: false },
      ],
      {
        x: 113,
        y: top,
        width: 835,
        regular: fonts.regular,
        bold: fonts.bold,
        size: 8.9,
        minSize: 8.0,
        lineHeight: 11,
        maxLines: 1,
        color: C.text,
      },
    );
  });
};

/* ==========================================================================
   SIGNATURE, ORIGINAL COMPANY SEAL AND QR AREA
========================================================================== */

const drawSignatureAndAssets = (page, fonts, images) => {
  // Original transparent CEO signature image.
  drawImagePx(page, images.signature, 85, 1155, 194, 68);

  drawLinePx(page, 62, 1234, 300, 1234, C.gold, 1.2);
  drawTextPx(page, "Ayan Alam", {
    x: 63,
    y: 1245,
    width: 240,
    font: fonts.bold,
    size: 12.3,
    minSize: 11,
    color: C.navy,
  });
  drawTextPx(page, "Chief Executive Officer", {
    x: 63,
    y: 1274,
    width: 245,
    font: fonts.regular,
    size: 10.4,
    minSize: 9.5,
    color: C.text,
  });
  drawTextPx(page, "VELOOP Rewards", {
    x: 63,
    y: 1302,
    width: 245,
    font: fonts.regular,
    size: 10.4,
    minSize: 9.5,
    color: C.text,
  });

  // Thin dividers separate the three identity columns.
  drawLinePx(page, 330, 1175, 330, 1301, C.divider, 0.7);
  drawLinePx(page, 576, 1175, 576, 1301, C.divider, 0.7);

  // Use the original distressed company seal extracted from the previously
  // supplied completed VELOOP LOR. This is not a generated replacement.
  drawImagePx(page, images.seal, 372, 1146, 166, 166);

  // QR frame and original Udyam QR artwork.
  drawRectPx(page, 621, 1163, 135, 135, {
    border: C.gold,
    borderWidth: 1.2,
  });
  drawImagePx(page, images.qr, 632, 1175, 113, 113);

  drawTextPx(page, "Udyam Registration", {
    x: 779,
    y: 1181,
    width: 240,
    font: fonts.bold,
    size: 10.9,
    minSize: 9.8,
    color: C.navy,
  });
  drawPlainParagraph(
    page,
    "Scan the QR code to view our Udyam (MSME) Registration details.",
    {
      x: 780,
      y: 1213,
      width: 230,
      font: fonts.regular,
      size: 9.3,
      minSize: 8.2,
      lineHeight: 13,
      maxLines: 3,
      color: C.text,
    },
  );
};

/* ==========================================================================
   FOOTER TEXT

   The original footer curve, link icon, LinkedIn icon and separator are
   already present in Base_v1.pdf. Only text is placed over the blank fields.
========================================================================== */

const drawFooterText = (page, fonts) => {
  drawTextPx(page, "Company Policy:", {
    x: 121,
    y: 1405,
    width: 230,
    font: fonts.bold,
    size: 8.4,
    minSize: 7.6,
    color: C.white,
  });
  drawTextPx(page, "https://veloopconsultancy.com/policies/", {
    x: 121,
    y: 1430,
    width: 340,
    font: fonts.regular,
    size: 7.8,
    minSize: 6.8,
    color: C.white,
  });
  drawTextPx(page, "Official LinkedIn:", {
    x: 578,
    y: 1405,
    width: 230,
    font: fonts.bold,
    size: 8.4,
    minSize: 7.6,
    color: C.white,
  });
  drawTextPx(page, "https://www.linkedin.com/company/veloop-rewards/", {
    x: 578,
    y: 1430,
    width: 440,
    font: fonts.regular,
    size: 7.3,
    minSize: 6.5,
    color: C.white,
  });
};

/* ==========================================================================
   COMPLETE PDF GENERATION
========================================================================== */

const buildIndividualLorPdf = async ({ record, issueDate }) => {
  const masterBytes = await readRequired(
    TEMPLATE_PATH,
    "Base_v1.pdf master template",
  );
  const pdfDoc = await PDFDocument.load(masterBytes);

  const pages = pdfDoc.getPages();
  if (pages.length !== 1) {
    throw new Error(
      `Base_v1.pdf must contain exactly one page. Found ${pages.length}.`,
    );
  }

  const page = pages[0];
  const actualWidth = page.getWidth();
  const actualHeight = page.getHeight();
  if (
    Math.abs(actualWidth - PAGE_WIDTH) > 1 ||
    Math.abs(actualHeight - PAGE_HEIGHT) > 1
  ) {
    throw new Error(
      `Base_v1.pdf must be A4 portrait. Found ${actualWidth.toFixed(2)} x ${actualHeight.toFixed(2)} pt.`,
    );
  }

  const details = record?.internDetails;
  if (!details?.name || !details?.internId || !details?.domain) {
    throw new Error(
      "The LOR record is missing intern name, intern ID, or domain.",
    );
  }

  const [fonts, logoBytes, signatureBytes, sealBytes, qrBytes] =
    await Promise.all([
      embedFonts(pdfDoc),
      readAsset(REQUIRED_ASSETS.logo, "Transparent VELOOP logo"),
      readAsset(REQUIRED_ASSETS.signature, "Transparent CEO signature"),
      readAsset(REQUIRED_ASSETS.seal, "Original VELOOP company seal"),
      readAsset(REQUIRED_ASSETS.qr, "Trimmed Udyam QR code"),
    ]);

  // const [logo, signature, seal, qr] = await Promise.all([
  //   pdfDoc.embedPng(logoBytes),
  //   pdfDoc.embedPng(signatureBytes),
  //   pdfDoc.embedPng(sealBytes),
  //   pdfDoc.embedPng(qrBytes),
  // ]);
  const [logo, signature, seal, qr] = await Promise.all([
    pdfDoc.embedJpg(logoBytes),
    pdfDoc.embedJpg(signatureBytes),
    pdfDoc.embedJpg(sealBytes),
    pdfDoc.embedPng(qrBytes),
  ]);

  const referenceNumber = getReferenceNumber(record);
  const verificationNumber = getVerificationNumber(record, referenceNumber);
  const displayIssueDate = formatIssueDate(issueDate);

  pdfDoc.setTitle(
    `VELOOP Rewards - Letter of Recommendation - ${normalize(details.name)}`,
  );
  pdfDoc.setAuthor("VELOOP Rewards");
  pdfDoc.setSubject("Official Letter of Recommendation");
  pdfDoc.setCreator("VELOOP Rewards Individual LOR Generator");
  pdfDoc.setProducer("VELOOP Rewards - PDF-Lib");

  const images = { logo, signature, seal, qr };

  drawHeader(page, fonts, images);
  drawTitleAndMetadata(page, fonts, referenceNumber, displayIssueDate);

  drawTextPx(page, "To Whom It May Concern,", {
    x: 66,
    y: 295,
    width: 500,
    font: fonts.bold,
    size: 12,
    minSize: 11,
    color: C.navy,
  });

  drawRichParagraph(
    page,
    [
      { text: "This is to sincerely recommend Mr./Ms. ", bold: false },
      { text: normalize(details.name), bold: true },
      {
        text: " for their commendable performance and valuable contribution during their internship with ",
        bold: false,
      },
      { text: "VELOOP Rewards.", bold: true },
    ],
    {
      x: 66,
      y: 329,
      width: 920,
      regular: fonts.regular,
      bold: fonts.bold,
      size: 10.3,
      minSize: 9.0,
      lineHeight: 14.2,
      maxLines: 2,
    },
  );

  drawInformationPanel(page, fonts, details);

  drawRichParagraph(
    page,
    [
      { text: "During the internship, ", bold: false },
      { text: normalize(details.name), bold: true },
      {
        text: " actively worked on assigned tasks and projects in the domain of ",
        bold: false,
      },
      { text: normalize(details.domain), bold: true },
      {
        text: ", demonstrating a strong understanding of relevant concepts, a problem-solving mindset, and the ability to apply their knowledge in practical scenarios.",
        bold: false,
      },
    ],
    {
      x: 65,
      y: 579,
      width: 925,
      regular: fonts.regular,
      bold: fonts.bold,
      size: 10.15,
      minSize: 8.9,
      lineHeight: 14.4,
      maxLines: 3,
    },
  );

  drawPlainParagraph(
    page,
    "They consistently showed dedication, responsibility, and professionalism throughout the internship. Their contributions to project development, task execution, and team collaboration reflected good technical skills, initiative, and a continuous willingness to learn and improve.",
    {
      x: 65,
      y: 661,
      width: 925,
      font: fonts.regular,
      size: 10.15,
      minSize: 8.9,
      lineHeight: 14.4,
      maxLines: 3,
    },
  );

  drawStrengths(page, fonts);

  drawRichParagraph(
    page,
    [
      {
        text: "Based on their overall performance and contribution, I confidently recommend ",
        bold: false,
      },
      { text: normalize(details.name), bold: true },
      {
        text: " for future opportunities in roles aligned with their skills and interests. I am assured that they will be a valuable asset to any team or organization they choose to work with.",
        bold: false,
      },
    ],
    {
      x: 65,
      y: 995,
      width: 925,
      regular: fonts.regular,
      bold: fonts.bold,
      size: 10.05,
      minSize: 8.8,
      lineHeight: 14.4,
      maxLines: 3,
    },
  );

  drawTextPx(
    page,
    "We wish them continued success in their academic and professional journey ahead.",
    {
      x: 65,
      y: 1073,
      width: 925,
      font: fonts.regular,
      size: 9.9,
      minSize: 8.8,
      color: C.text,
    },
  );

  drawTextPx(page, "Sincerely,", {
    x: 65,
    y: 1127,
    width: 180,
    font: fonts.regular,
    size: 10.1,
    minSize: 9,
    color: C.text,
  });

  drawSignatureAndAssets(page, fonts, images);
  drawFooterText(page, fonts);

  const bytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  return {
    pdfBytes: Buffer.from(bytes),
    referenceNumber,
    verificationNumber,
    displayIssueDate,
  };
};

/* ==========================================================================
   PUBLIC SERVICE - KEEP EXISTING CALLER CONTRACT
========================================================================== */

export const generateIndividualLorPdf = async ({
  record,
  issueDate = new Date(),
}) => {
  if (!record)
    throw new Error("An LOR record is required to generate the PDF.");

  const result = await buildIndividualLorPdf({ record, issueDate });
  const details = record.internDetails;

  return {
    pdfBytes: result.pdfBytes,
    fileName: `${result.referenceNumber}.pdf`,
    referenceNumber: result.referenceNumber,
    verificationNumber: result.verificationNumber,
    issueDate,
    templateName: "Base_v1.pdf",
    internDetails: details,
  };
};
