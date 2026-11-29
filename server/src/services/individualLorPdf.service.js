import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

import fontkit from "@pdf-lib/fontkit";

/* ==========================================================================
   PATHS AND PAGE CONFIGURATION
========================================================================== */

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);

// individualLorPdf.service.js is in backend/src/services/
const serverDirectory = path.resolve(currentDirectory, "../../");

const fontDirectory = path.join(serverDirectory, "fonts");
const assetDirectory = path.join(serverDirectory, "assets", "lor");

const PAGE_WIDTH = 595.32;
const PAGE_HEIGHT = 841.92;

/* ==========================================================================
   VELoop BRAND COLORS
========================================================================== */

const COLORS = {
  navy: rgb(12 / 255, 30 / 255, 62 / 255),
  navyDark: rgb(7 / 255, 19 / 255, 43 / 255),
  navyLight: rgb(27 / 255, 48 / 255, 84 / 255),

  gold: rgb(213 / 255, 160 / 255, 48 / 255),
  goldLight: rgb(247 / 255, 216 / 255, 146 / 255),
  goldPale: rgb(255 / 255, 239 / 255, 197 / 255),
  goldPill: rgb(251 / 255, 229 / 255, 180 / 255),

  heading: rgb(15 / 255, 31 / 255, 62 / 255),
  body: rgb(33 / 255, 43 / 255, 61 / 255),
  muted: rgb(102 / 255, 112 / 255, 130 / 255),

  border: rgb(183 / 255, 190 / 255, 203 / 255),
  borderLight: rgb(224 / 255, 229 / 255, 237 / 255),

  white: rgb(1, 1, 1),
  paleBlue: rgb(237 / 255, 242 / 255, 250 / 255),
  paleBlue2: rgb(226 / 255, 234 / 255, 246 / 255),
};

/* ==========================================================================
   FONT LOADING
========================================================================== */

const readRequiredAsset = async (filename, description) => {
  const fullPath = path.join(assetDirectory, filename);

  try {
    return await fs.readFile(fullPath);
  } catch {
    throw new Error(`${description} is missing. Expected file: ${fullPath}`);
  }
};

const embedFonts = async (pdfDoc) => {
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes] = await Promise.all([
    fs.readFile(path.join(fontDirectory, "Fallback-Regular.ttf")),
    fs.readFile(path.join(fontDirectory, "Fallback-Bold.ttf")),
  ]);

  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(regularBytes, { subset: true }),
    pdfDoc.embedFont(boldBytes, { subset: true }),
  ]);

  // A built-in serif font for the main certificate heading.
  const titleFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

  return {
    regular,
    bold,
    titleFont,
  };
};

/* ==========================================================================
   TEXT NORMALIZATION AND DATE FORMATTING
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

const getDateParts = (value) => {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(date);

  const part = (type) => parts.find((item) => item.type === type)?.value || "";

  return {
    day: part("day"),
    month: part("month"),
    year: part("year"),
  };
};

const formatIssueDate = (value) => {
  const parts = getDateParts(value);

  return parts
    ? `${parts.day} ${parts.month} ${parts.year}`
    : "Date unavailable";
};

const formatDate = (value) => {
  const parts = getDateParts(value);

  return parts ? `${parts.day} ${parts.month} ${parts.year}` : "Not specified";
};

const getInternshipPeriod = (details) => {
  const start = formatDate(details.internshipStartDate);
  const end = formatDate(details.internshipEndDate);

  if (start === "Not specified" && end === "Not specified") {
    return "Not specified";
  }

  return `${start} - ${end}`;
};

const getDuration = (details) => {
  const value = details.internshipDuration ?? details.duration ?? "";

  if (value && typeof value === "object") {
    const amount = value.amount ?? value.value;
    const unit = value.unit ?? value.type;

    if (amount && unit) {
      return `${amount} ${unit}`;
    }

    const days = value.days ?? value.durationDays;

    if (days) {
      return `${days} days`;
    }
  }

  return normalizePdfText(value || "Not specified");
};

/* ==========================================================================
   REFERENCE NUMBERS
========================================================================== */

const getReferenceNumber = (record) => {
  const existing = normalizePdfText(record.referenceNumber);

  if (/^VLR-LOR-\d{4}-\d+$/i.test(existing)) {
    return existing.toUpperCase();
  }

  const year = normalizePdfText(record.referenceYear);
  const suffix = normalizePdfText(record.referenceSuffix);

  if (!year || !suffix) {
    throw new Error("The LOR record is missing its reference number.");
  }

  return `VLR-LOR-${year}-${suffix}`;
};

const getVerificationNumber = (record, referenceNumber) => {
  const existing = normalizePdfText(
    record.verificationNumber || record.verificationReferenceNumber || "",
  );

  if (existing) {
    return existing.toUpperCase();
  }

  return referenceNumber.replace(/^VLR-LOR-/i, "VLR-VER-");
};

/* ==========================================================================
   PDF DRAWING HELPERS
   All vertical positions use top-based coordinates.
========================================================================== */

const drawRectTop = (
  page,
  { x, top, width, height, color = COLORS.white, borderColor, borderWidth = 0 },
) => {
  page.drawRectangle({
    x,
    y: PAGE_HEIGHT - top - height,
    width,
    height,
    color,
    ...(borderColor
      ? {
          borderColor,
          borderWidth,
        }
      : {}),
  });
};

const drawLineTop = (
  page,
  x1,
  top1,
  x2,
  top2,
  color = COLORS.border,
  thickness = 1,
) => {
  page.drawLine({
    start: {
      x: x1,
      y: PAGE_HEIGHT - top1,
    },
    end: {
      x: x2,
      y: PAGE_HEIGHT - top2,
    },
    color,
    thickness,
  });
};

const drawCircleTop = (
  page,
  { x, top, radius, color = COLORS.white, borderColor, borderWidth = 0 },
) => {
  page.drawCircle({
    x,
    y: PAGE_HEIGHT - top,
    size: radius,
    color,
    ...(borderColor
      ? {
          borderColor,
          borderWidth,
        }
      : {}),
  });
};

const drawPolylineTop = (page, points, color, thickness = 1) => {
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];

    drawLineTop(
      page,
      current.x,
      current.top,
      next.x,
      next.top,
      color,
      thickness,
    );
  }
};

const drawWave = (
  page,
  topFunction,
  color,
  thickness,
  startX = 0,
  endX = PAGE_WIDTH,
  segments = 48,
) => {
  const points = [];

  for (let index = 0; index <= segments; index += 1) {
    const ratio = index / segments;
    const x = startX + (endX - startX) * ratio;

    points.push({
      x,
      top: topFunction(ratio),
    });
  }

  drawPolylineTop(page, points, color, thickness);
};

const fillHeaderWave = (page, topFunction) => {
  const segments = 140;
  const baseTop = 59;
  const sliceWidth = PAGE_WIDTH / segments;

  for (let index = 0; index < segments; index += 1) {
    const ratio = (index + 0.5) / segments;
    const curveTop = topFunction(ratio);

    if (curveTop > baseTop) {
      drawRectTop(page, {
        x: index * sliceWidth,
        top: baseTop,
        width: sliceWidth + 0.5,
        height: curveTop - baseTop,
        color: COLORS.navyDark,
      });
    }
  }
};

const fillFooterWave = (page, topFunction) => {
  const segments = 140;
  const sliceWidth = PAGE_WIDTH / segments;

  for (let index = 0; index < segments; index += 1) {
    const ratio = (index + 0.5) / segments;
    const curveTop = topFunction(ratio);

    drawRectTop(page, {
      x: index * sliceWidth,
      top: curveTop,
      width: sliceWidth + 0.5,
      height: PAGE_HEIGHT - curveTop,
      color: COLORS.navyDark,
    });
  }
};

/* ==========================================================================
   TEXT DRAWING HELPERS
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
    minSize = 6,
    color = COLORS.body,
    align = "left",
  },
) => {
  const safeText = normalizePdfText(text);

  if (!safeText) return 0;

  let fittedSize = size;

  while (
    fittedSize > minSize &&
    font.widthOfTextAtSize(safeText, fittedSize) > width
  ) {
    fittedSize = Math.max(minSize, fittedSize - 0.2);
  }

  const textWidth = font.widthOfTextAtSize(safeText, fittedSize);

  if (textWidth > width + 0.1) {
    throw new Error(
      `PDF text does not fit its assigned area: "${safeText}". ` +
        "Increase the text area or shorten this value.",
    );
  }

  let drawX = x;

  if (align === "center") {
    drawX = x + (width - textWidth) / 2;
  } else if (align === "right") {
    drawX = x + width - textWidth;
  }

  page.drawText(safeText, {
    x: drawX,
    y: PAGE_HEIGHT - top - fittedSize,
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

/*
 * Draws rich text while preserving bold words inside paragraphs.
 * Every line is measured before it is painted. Text that cannot fit
 * generates a clear error instead of silently disappearing.
 */

const drawRichParagraph = (
  page,
  runs,
  {
    x,
    top,
    width,
    regular,
    bold,
    size = 9,
    minSize = 8,
    lineHeight = 13,
    maxLines = 3,
    color = COLORS.body,
  },
) => {
  const tokens = [];

  for (const run of runs) {
    const safeText = normalizePdfText(run.text);

    if (!safeText) continue;

    const font = run.bold ? bold : regular;

    for (const word of safeText.split(" ")) {
      if (!word) continue;

      tokens.push({
        text: word,
        font,
      });
    }
  }

  const layoutLines = (fontSize) => {
    const lines = [];
    let currentLine = [];
    let currentWidth = 0;

    const spaceWidth = regular.widthOfTextAtSize(" ", fontSize);

    for (const token of tokens) {
      const tokenWidth = token.font.widthOfTextAtSize(token.text, fontSize);

      const requiredWidth = currentLine.length
        ? spaceWidth + tokenWidth
        : tokenWidth;

      if (currentLine.length && currentWidth + requiredWidth > width) {
        lines.push(currentLine);

        currentLine = [token];
        currentWidth = tokenWidth;
      } else {
        currentLine.push(token);
        currentWidth += requiredWidth;
      }
    }

    if (currentLine.length) {
      lines.push(currentLine);
    }

    return lines;
  };

  let fittedSize = size;
  let lines = layoutLines(fittedSize);

  while (lines.length > maxLines && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.2);
    lines = layoutLines(fittedSize);
  }

  if (lines.length > maxLines) {
    throw new Error(
      `An LOR paragraph needs ${lines.length} lines, ` +
        `but its layout allows only ${maxLines}. ` +
        "The generated PDF was stopped to prevent missing text.",
    );
  }

  const spaceWidth = regular.widthOfTextAtSize(" ", fittedSize);

  lines.forEach((line, lineIndex) => {
    let currentX = x;

    const currentTop = top + lineIndex * lineHeight;

    for (let index = 0; index < line.length; index += 1) {
      const token = line[index];

      page.drawText(token.text, {
        x: currentX,
        y: PAGE_HEIGHT - currentTop - fittedSize,
        size: fittedSize,
        font: token.font,
        color,
      });

      currentX += token.font.widthOfTextAtSize(token.text, fittedSize);

      if (index < line.length - 1) {
        currentX += spaceWidth;
      }
    }
  });

  return {
    lines: lines.length,
    height: lines.length * lineHeight,
    fontSize: fittedSize,
  };
};

/*
 * Intern detail cards support one or two lines.
 * Long values are reduced slightly before an error is thrown.
 */

const drawInfoValue = (
  page,
  value,
  { x, top, width, regular, bold, size = 8.5, maxLines = 2 },
) => {
  const safeValue = normalizePdfText(value || "Not specified");

  let fittedSize = size;
  let lines = wrapText(safeValue, bold, fittedSize, width - 12);

  while (lines.length > maxLines && fittedSize > 6.5) {
    fittedSize = Math.max(6.5, fittedSize - 0.2);

    lines = wrapText(safeValue, bold, fittedSize, width - 12);
  }

  if (lines.length > maxLines) {
    throw new Error(`Intern information cannot fit its card: "${safeValue}".`);
  }

  const lineHeight = 9.6;
  const totalHeight = lines.length * lineHeight;

  const firstTop = top + (26 - totalHeight) / 2 + 1;

  lines.forEach((line, index) => {
    drawTextFit(page, line, {
      x: x + 6,
      top: firstTop + index * lineHeight,
      width: width - 12,
      font: bold,
      size: fittedSize,
      minSize: 6.5,
      color: COLORS.heading,
      align: "center",
    });
  });
};

/* ==========================================================================
   VECTOR BRAND ELEMENTS
========================================================================== */

const drawBrandV = (page, x, top, size, color = COLORS.gold) => {
  drawLineTop(page, x, top, x + size * 0.48, top + size, color, 5);

  drawLineTop(page, x + size * 0.48, top + size, x + size, top, color, 5);

  drawLineTop(
    page,
    x + size * 0.18,
    top + 1,
    x + size * 0.48,
    top + size * 0.65,
    COLORS.goldLight,
    1,
  );
};

const drawStar = (page, centerX, centerTop, radius, color = COLORS.gold) => {
  const points = [];

  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;

    const currentRadius = index % 2 === 0 ? radius : radius * 0.43;

    points.push({
      x: centerX + Math.cos(angle) * currentRadius,
      top: centerTop + Math.sin(angle) * currentRadius,
    });
  }

  points.push(points[0]);

  drawPolylineTop(page, points, color, 0.9);
};

const drawLaurelBranch = (page, centerX, top, direction = 1) => {
  const stemPoints = [];

  for (let index = 0; index <= 8; index += 1) {
    const ratio = index / 8;

    stemPoints.push({
      x: centerX + direction * ratio * 17,
      top: top + 35 - ratio * 34,
    });
  }

  drawPolylineTop(page, stemPoints, COLORS.gold, 1.1);

  for (let index = 0; index < 7; index += 1) {
    const ratio = index / 7;

    const stemX = centerX + direction * ratio * 15;

    const stemTop = top + 33 - ratio * 30;

    const leafDirection = index % 2 === 0 ? -1 : 1;

    drawLineTop(
      page,
      stemX,
      stemTop,
      stemX + direction * leafDirection * 5,
      stemTop - 5,
      COLORS.gold,
      1.8,
    );

    drawLineTop(
      page,
      stemX,
      stemTop,
      stemX + direction * leafDirection * 5,
      stemTop - 1,
      COLORS.goldLight,
      0.8,
    );
  }
};

const drawMiniCodeIcon = (page, x, top, bold) => {
  drawRectTop(page, {
    x,
    top,
    width: 22,
    height: 20,
    color: COLORS.navy,
    borderColor: COLORS.white,
    borderWidth: 1,
  });

  drawTextFit(page, "</>", {
    x: x + 2,
    top: top + 5,
    width: 18,
    font: bold,
    size: 7,
    minSize: 6,
    color: COLORS.white,
    align: "center",
  });
};

const drawMiniLayersIcon = (page, x, top) => {
  drawPolylineTop(
    page,
    [
      { x: x + 10, top: top + 1 },
      { x: x + 21, top: top + 7 },
      { x: x + 10, top: top + 13 },
      { x: x, top: top + 7 },
      { x: x + 10, top: top + 1 },
    ],
    COLORS.white,
    1.2,
  );

  drawPolylineTop(
    page,
    [
      { x: x + 1, top: top + 12 },
      { x: x + 10, top: top + 18 },
      { x: x + 20, top: top + 12 },
    ],
    COLORS.white,
    1.2,
  );
};

const drawMiniPeopleIcon = (page, x, top) => {
  drawCircleTop(page, {
    x: x + 7,
    top: top + 6,
    radius: 4,
    color: COLORS.navy,
    borderColor: COLORS.white,
    borderWidth: 1,
  });

  drawCircleTop(page, {
    x: x + 17,
    top: top + 7,
    radius: 3.5,
    color: COLORS.navy,
    borderColor: COLORS.white,
    borderWidth: 1,
  });

  drawLineTop(page, x + 1, top + 19, x + 13, top + 19, COLORS.white, 1.5);

  drawLineTop(page, x + 11, top + 19, x + 23, top + 19, COLORS.white, 1.5);

  drawLineTop(page, x + 2, top + 19, x + 4, top + 14, COLORS.white, 1);

  drawLineTop(page, x + 22, top + 19, x + 20, top + 15, COLORS.white, 1);
};

/* ==========================================================================
   HEADER
========================================================================== */

const drawHeader = (page, fonts) => {
  const { regular, bold } = fonts;

  // Navy header base.
  drawRectTop(page, {
    x: 0,
    top: 0,
    width: PAGE_WIDTH,
    height: 59,
    color: COLORS.navyDark,
  });

  // Fill the lower header area following the curved edge.
  fillHeaderWave(page, (t) => 84 - 27 * t + 7 * Math.sin(Math.PI * t));

  // Two gold curves below the header.
  drawWave(
    page,
    (t) => 84 - 27 * t + 7 * Math.sin(Math.PI * t),
    COLORS.gold,
    4.2,
  );

  drawWave(
    page,
    (t) => 88 - 27 * t + 7 * Math.sin(Math.PI * t),
    COLORS.goldLight,
    0.9,
  );

  // Brand logo drawn as vector strokes.
  drawBrandV(page, 31, 12, 32);

  drawTextFit(page, "VELOOP REWARDS", {
    x: 72,
    top: 12,
    width: 174,
    font: bold,
    size: 16,
    minSize: 13,
    color: COLORS.white,
  });

  drawTextFit(page, "Learn. Build. Contribute. Grow.", {
    x: 73,
    top: 34,
    width: 174,
    font: regular,
    size: 8.2,
    minSize: 7,
    color: COLORS.white,
  });

  // Header divider.
  drawLineTop(page, 267, 12, 267, 45, COLORS.white, 0.8);

  // Feature 1: Internship Program.
  // drawMiniCodeIcon(page, 286, 17);
  drawMiniCodeIcon(page, 286, 17, bold);

  drawTextFit(page, "Internship", {
    x: 314,
    top: 17,
    width: 70,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });

  drawTextFit(page, "Program", {
    x: 314,
    top: 29,
    width: 70,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });

  // Feature 2: Product Development.
  drawMiniLayersIcon(page, 397, 17);

  drawTextFit(page, "Product", {
    x: 425,
    top: 17,
    width: 66,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });

  drawTextFit(page, "Development", {
    x: 425,
    top: 29,
    width: 72,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });

  // Feature 3: Talent Acceleration.
  drawMiniPeopleIcon(page, 500, 17);

  drawTextFit(page, "Talent", {
    x: 528,
    top: 17,
    width: 63,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });

  drawTextFit(page, "Acceleration", {
    x: 528,
    top: 29,
    width: 64,
    font: regular,
    size: 8,
    minSize: 7,
    color: COLORS.white,
  });
};

/* ==========================================================================
   TITLE AND DOCUMENT METADATA
========================================================================== */

const drawTitleAndMetadata = (
  page,
  fonts,
  referenceNumber,
  verificationNumber,
  issueDate,
) => {
  const { regular, bold, titleFont } = fonts;

  // Gold laurel branches.
  drawLaurelBranch(page, 79, 86, -1);
  drawLaurelBranch(page, 516, 86, 1);

  drawTextFit(page, "LETTER OF RECOMMENDATION", {
    x: 88,
    top: 78,
    width: 420,
    font: titleFont,
    size: 23,
    minSize: 19,
    color: COLORS.heading,
    align: "center",
  });

  // Decorative stars and separator lines.
  drawLineTop(page, 193, 122, 266, 122, COLORS.gold, 0.9);
  drawLineTop(page, 329, 122, 402, 122, COLORS.gold, 0.9);

  drawStar(page, 280, 122, 5);
  drawStar(page, 297, 122, 7);
  drawStar(page, 314, 122, 5);

  // Metadata capsules.
  const metadata = [
    {
      x: 36,
      width: 174,
      text: `LOR Ref. No.: ${referenceNumber}`,
    },
    {
      x: 220,
      width: 174,
      text: `Verification No.: ${verificationNumber}`,
    },
    {
      x: 404,
      width: 155,
      text: `Issue Date: ${issueDate}`,
    },
  ];

  for (const item of metadata) {
    drawRectTop(page, {
      x: item.x,
      top: 136,
      width: item.width,
      height: 22,
      color: COLORS.white,
      borderColor: COLORS.gold,
      borderWidth: 0.9,
    });

    drawTextFit(page, item.text, {
      x: item.x + 5,
      top: 142,
      width: item.width - 10,
      font: bold,
      size: 7.4,
      minSize: 6.1,
      color: COLORS.heading,
      align: "center",
    });
  }
};

/* ==========================================================================
   INFORMATION PANEL ICONS
========================================================================== */

const drawPersonIcon = (page, centerX, top) => {
  drawCircleTop(page, {
    x: centerX,
    top: top + 5,
    radius: 5,
    color: COLORS.white,
    borderColor: COLORS.navy,
    borderWidth: 1.8,
  });

  drawLineTop(
    page,
    centerX - 9,
    top + 23,
    centerX - 7,
    top + 14,
    COLORS.navy,
    1.8,
  );

  drawLineTop(
    page,
    centerX - 7,
    top + 14,
    centerX + 7,
    top + 14,
    COLORS.navy,
    1.8,
  );

  drawLineTop(
    page,
    centerX + 7,
    top + 14,
    centerX + 9,
    top + 23,
    COLORS.navy,
    1.8,
  );

  drawLineTop(
    page,
    centerX - 9,
    top + 23,
    centerX + 9,
    top + 23,
    COLORS.navy,
    1.8,
  );
};

const drawLayersFieldIcon = (page, centerX, top) => {
  drawPolylineTop(
    page,
    [
      { x: centerX, top: top + 1 },
      { x: centerX + 12, top: top + 8 },
      { x: centerX, top: top + 15 },
      { x: centerX - 12, top: top + 8 },
      { x: centerX, top: top + 1 },
    ],
    COLORS.navy,
    1.6,
  );

  drawPolylineTop(
    page,
    [
      { x: centerX - 10, top: top + 14 },
      { x: centerX, top: top + 20 },
      { x: centerX + 10, top: top + 14 },
    ],
    COLORS.navy,
    1.6,
  );

  drawPolylineTop(
    page,
    [
      { x: centerX - 10, top: top + 19 },
      { x: centerX, top: top + 25 },
      { x: centerX + 10, top: top + 19 },
    ],
    COLORS.navy,
    1.6,
  );
};

const drawCalendarIcon = (page, centerX, top) => {
  drawRectTop(page, {
    x: centerX - 10,
    top: top + 4,
    width: 20,
    height: 18,
    color: COLORS.white,
    borderColor: COLORS.navy,
    borderWidth: 1.6,
  });

  drawLineTop(
    page,
    centerX - 10,
    top + 10,
    centerX + 10,
    top + 10,
    COLORS.navy,
    1.3,
  );

  drawLineTop(page, centerX - 5, top + 1, centerX - 5, top + 7, COLORS.navy, 2);

  drawLineTop(page, centerX + 5, top + 1, centerX + 5, top + 7, COLORS.navy, 2);

  drawCircleTop(page, {
    x: centerX - 4,
    top: top + 15,
    radius: 1.1,
    color: COLORS.gold,
  });

  drawCircleTop(page, {
    x: centerX + 3,
    top: top + 15,
    radius: 1.1,
    color: COLORS.gold,
  });
};

const drawClockIcon = (page, centerX, top) => {
  drawCircleTop(page, {
    x: centerX,
    top: top + 12,
    radius: 11,
    color: COLORS.white,
    borderColor: COLORS.navy,
    borderWidth: 1.8,
  });

  drawLineTop(page, centerX, top + 12, centerX, top + 5, COLORS.navy, 1.6);

  drawLineTop(page, centerX, top + 12, centerX + 5, top + 15, COLORS.navy, 1.6);
};

/* ==========================================================================
   INTERN INFORMATION PANEL
========================================================================== */

const drawInformationPanel = (page, fonts, details) => {
  const { regular, bold } = fonts;

  const panelX = 27;
  const panelTop = 228;
  const panelWidth = 541;
  const panelHeight = 91;
  const columnWidth = panelWidth / 4;

  drawRectTop(page, {
    x: panelX,
    top: panelTop,
    width: panelWidth,
    height: panelHeight,
    color: rgb(252 / 255, 253 / 255, 255 / 255),
    borderColor: COLORS.border,
    borderWidth: 0.85,
  });

  const fields = [
    {
      label: "Intern ID",
      value: details.internId,
      icon: drawPersonIcon,
      size: 8.6,
    },
    {
      label: "Domain",
      value: details.domain,
      icon: drawLayersFieldIcon,
      size: 8.4,
    },
    {
      label: "Internship Period",
      value: getInternshipPeriod(details),
      icon: drawCalendarIcon,
      size: 7.9,
    },
    {
      label: "Duration",
      value: getDuration(details),
      icon: drawClockIcon,
      size: 8.6,
    },
  ];

  fields.forEach((field, index) => {
    const columnX = panelX + index * columnWidth;
    const centerX = columnX + columnWidth / 2;

    if (index > 0) {
      drawLineTop(
        page,
        columnX,
        panelTop + 15,
        columnX,
        panelTop + 77,
        COLORS.border,
        0.75,
      );
    }

    field.icon(page, centerX, panelTop + 9);

    drawTextFit(page, field.label, {
      x: columnX + 5,
      top: panelTop + 38,
      width: columnWidth - 10,
      font: bold,
      size: 8.3,
      minSize: 7.2,
      color: COLORS.heading,
      align: "center",
    });

    drawRectTop(page, {
      x: columnX + 8,
      top: panelTop + 57,
      width: columnWidth - 16,
      height: 26,
      color: COLORS.goldPill,
    });

    let value = field.value;

    // The period gets a natural two-line break for the A4 card.
    if (index === 2) {
      const parts = String(value || "").split(" - ");

      if (
        parts.length === 2 &&
        parts[0] !== "Not specified" &&
        parts[1] !== "Not specified"
      ) {
        value = `${parts[0]} - ${parts[1]}`;
      }
    }

    drawInfoValue(page, value, {
      x: columnX + 8,
      top: panelTop + 57,
      width: columnWidth - 16,
      regular,
      bold,
      size: field.size,
      maxLines: 2,
    });
  });
};

/* ==========================================================================
   KEY STRENGTHS PANEL
========================================================================== */

const drawCheckMark = (page, centerX, centerTop) => {
  drawCircleTop(page, {
    x: centerX,
    top: centerTop,
    radius: 5.8,
    color: COLORS.gold,
  });

  drawLineTop(
    page,
    centerX - 2.7,
    centerTop,
    centerX - 0.5,
    centerTop + 2.2,
    COLORS.white,
    1.2,
  );

  drawLineTop(
    page,
    centerX - 0.5,
    centerTop + 2.2,
    centerX + 3.2,
    centerTop - 2.2,
    COLORS.white,
    1.2,
  );
};

const drawStrengthsPanel = (page, fonts) => {
  const { regular, bold } = fonts;

  const panelX = 27;
  const panelTop = 423;
  const panelWidth = 541;
  const panelHeight = 105;

  drawRectTop(page, {
    x: panelX,
    top: panelTop,
    width: panelWidth,
    height: panelHeight,
    color: COLORS.white,
    borderColor: COLORS.gold,
    borderWidth: 0.85,
  });

  // Navy title tab.
  drawRectTop(page, {
    x: 27,
    top: 411,
    width: 232,
    height: 29,
    color: COLORS.navy,
  });

  drawLineTop(page, 27, 411, 259, 411, COLORS.gold, 1.5);

  drawLineTop(page, 254, 411, 263, 440, COLORS.gold, 3);

  drawTextFit(page, "Key Strengths & Contributions", {
    x: 48,
    top: 420,
    width: 200,
    font: bold,
    size: 10.6,
    minSize: 9,
    color: COLORS.white,
  });

  const strengths = [
    {
      label: "Technical Skills:",
      text: "Applied and strengthened domain-specific skills through practical development work.",
    },
    {
      label: "Problem Solving:",
      text: "Approached tasks with logical thinking and effective solutions.",
    },
    {
      label: "Collaboration:",
      text: "Worked well with the team and maintained clear communication.",
    },
    {
      label: "Work Ethic:",
      text: "Consistent, punctual, and committed to assigned responsibilities.",
    },
    {
      label: "Learning Mindset:",
      text: "Showed a strong intent to learn, take feedback, and improve continuously.",
    },
  ];

  strengths.forEach((item, index) => {
    const rowTop = 451 + index * 14;

    drawCheckMark(page, 49, rowTop + 4);

    drawRichParagraph(
      page,
      [
        {
          text: item.label,
          bold: true,
        },
        {
          text: item.text,
          bold: false,
        },
      ],
      {
        x: 63,
        top: rowTop,
        width: 493,
        regular,
        bold,
        size: 8.1,
        minSize: 7.4,
        lineHeight: 10,
        maxLines: 1,
      },
    );
  });
};

/* ==========================================================================
   SEAL - RECREATED AS VECTOR GRAPHICS
========================================================================== */

const drawOfficialSeal = (page, fonts) => {
  const { regular, bold } = fonts;

  const centerX = 298;
  const centerTop = 681;

  drawCircleTop(page, {
    x: centerX,
    top: centerTop,
    radius: 39,
    color: COLORS.white,
    borderColor: COLORS.navy,
    borderWidth: 1.3,
  });

  drawCircleTop(page, {
    x: centerX,
    top: centerTop,
    radius: 33,
    color: COLORS.white,
    borderColor: COLORS.navy,
    borderWidth: 0.7,
  });

  // drawTextFit(page, "VELOOP REWARDS", {
  //   x: centerX - 30,
  //   top: 652,
  //   width: 60,
  //   font: bold,
  //   size: 7.1,
  //   minSize: 6.2,
  //   color: COLORS.navy,
  //   align: "center",
  // });
  drawTextFit(page, "VELOOP REWARDS", {
    x: centerX - 37,
    top: 652,
    width: 74,
    font: bold,
    size: 7.1,
    minSize: 6.2,
    color: COLORS.navy,
    align: "center",
  });

  // Central V monogram.
  drawBrandV(page, centerX - 17, 666, 34, COLORS.navy);

  // Side laurel-like detail.
  drawLaurelBranch(page, centerX - 22, 676, -1);
  drawLaurelBranch(page, centerX + 22, 676, 1);

  drawTextFit(page, "OFFICIAL SEAL", {
    x: centerX - 31,
    top: 706,
    width: 62,
    font: bold,
    size: 7,
    minSize: 6,
    color: COLORS.navy,
    align: "center",
  });
};

/* ==========================================================================
   SIGNATURE AND QR AREA
========================================================================== */

const drawSignatureAndQr = (page, fonts, signatureImage, qrImage) => {
  const { regular, bold } = fonts;

  // ---------------------------
  // SIGNATURE
  // ---------------------------

  page.drawImage(signatureImage, {
    x: 39,
    y: PAGE_HEIGHT - 640 - 37,
    width: 133,
    height: 37,
  });

  drawLineTop(page, 37, 681, 174, 681, COLORS.gold, 1.1);

  drawTextFit(page, "Ayan Alam", {
    x: 38,
    top: 690,
    width: 135,
    font: bold,
    size: 12,
    minSize: 10,
    color: COLORS.heading,
  });

  drawTextFit(page, "Chief Executive Officer", {
    x: 38,
    top: 706,
    width: 140,
    font: regular,
    size: 9.1,
    minSize: 8,
    color: COLORS.body,
  });

  drawTextFit(page, "VELOOP Rewards", {
    x: 38,
    top: 720,
    width: 140,
    font: regular,
    size: 9.1,
    minSize: 8,
    color: COLORS.body,
  });

  // ---------------------------
  // VELoop VECTOR SEAL
  // ---------------------------

  drawOfficialSeal(page, fonts);

  // ---------------------------
  // UDYAM QR CODE
  // ---------------------------

  const qrBoxX = 395;
  const qrBoxTop = 642;
  const qrBoxSize = 69;

  drawRectTop(page, {
    x: qrBoxX,
    top: qrBoxTop,
    width: qrBoxSize,
    height: qrBoxSize,
    color: COLORS.white,
    borderColor: COLORS.gold,
    borderWidth: 1.1,
  });

  page.drawImage(qrImage, {
    x: qrBoxX + 5,
    y: PAGE_HEIGHT - qrBoxTop - 64,
    width: 59,
    height: 59,
  });

  drawTextFit(page, "Udyam Registration", {
    x: 471,
    top: 647,
    width: 116,
    font: bold,
    size: 8.5,
    minSize: 7.5,
    color: COLORS.heading,
  });

  drawRichParagraph(
    page,
    [
      {
        text: "Scan the QR code to view our Udyam (MSME) Registration details.",
      },
    ],
    {
      x: 471,
      top: 664,
      width: 116,
      regular,
      bold,
      size: 7.7,
      minSize: 7,
      lineHeight: 10,
      maxLines: 4,
    },
  );
};

/* ==========================================================================
   FOOTER
========================================================================== */

const drawFooter = (page, fonts) => {
  const { regular, bold } = fonts;

  // Navy footer base.
  drawRectTop(page, {
    x: 0,
    top: 780,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT - 780,
    color: COLORS.navyDark,
  });

  // Fill the footer following its curved upper edge.
  fillFooterWave(page, (t) => 753 + 27 * t - 5 * Math.sin(Math.PI * t));

  // Curved gold upper edge.
  drawWave(
    page,
    (t) => 753 + 27 * t - 5 * Math.sin(Math.PI * t),
    COLORS.gold,
    4.5,
  );

  drawWave(
    page,
    (t) => 757 + 27 * t - 5 * Math.sin(Math.PI * t),
    COLORS.goldLight,
    1,
  );

  // Company policy area.
  drawCircleTop(page, {
    x: 39,
    top: 807,
    radius: 8,
    color: COLORS.navy,
    borderColor: COLORS.white,
    borderWidth: 1,
  });

  drawTextFit(page, "↗", {
    x: 33,
    top: 801,
    width: 12,
    font: bold,
    size: 9,
    minSize: 8,
    color: COLORS.white,
    align: "center",
  });

  drawTextFit(page, "Company Policy:", {
    x: 57,
    top: 798,
    width: 115,
    font: bold,
    size: 8.5,
    minSize: 7.5,
    color: COLORS.white,
  });

  drawTextFit(page, "https://veloopconsultancy.com/policies/", {
    x: 57,
    top: 815,
    width: 195,
    font: regular,
    size: 7.1,
    minSize: 6.2,
    color: COLORS.white,
  });

  // Footer divider.
  drawLineTop(page, 273, 795, 273, 829, COLORS.goldLight, 0.8);

  // LinkedIn icon.
  drawRectTop(page, {
    x: 294,
    top: 800,
    width: 19,
    height: 19,
    color: COLORS.white,
  });

  drawTextFit(page, "in", {
    x: 296,
    top: 804,
    width: 15,
    font: bold,
    size: 9,
    minSize: 8,
    color: COLORS.navy,
    align: "center",
  });

  drawTextFit(page, "Official LinkedIn:", {
    x: 321,
    top: 798,
    width: 125,
    font: bold,
    size: 8.5,
    minSize: 7.5,
    color: COLORS.white,
  });

  drawTextFit(page, "https://www.linkedin.com/company/veloop-rewards/", {
    x: 321,
    top: 815,
    width: 255,
    font: regular,
    size: 7,
    minSize: 6,
    color: COLORS.white,
  });
};

/* ==========================================================================
   SUBTLE BACKGROUND DECORATION
========================================================================== */

const drawBackgroundDetails = (page) => {
  // Fine pale-blue waves on the lower right, matching the reference artwork.
  for (let index = 0; index < 5; index += 1) {
    const baseTop = 690 + index * 11;

    drawWave(
      page,
      (t) => baseTop + 12 * Math.sin(Math.PI * t) - 15 * t,
      COLORS.paleBlue,
      0.65,
      405,
      PAGE_WIDTH,
      30,
    );
  }

  // Very subtle top-right lines.
  for (let index = 0; index < 3; index += 1) {
    drawLineTop(
      page,
      500,
      166 + index * 6,
      595,
      150 + index * 6,
      COLORS.paleBlue,
      0.45,
    );
  }
};

/* ==========================================================================
   COMPLETE VECTOR PAGE
========================================================================== */

const drawVectorLorPage = async ({ record, issueDate }) => {
  const details = record.internDetails;

  const pdfDoc = await PDFDocument.create();

  pdfDoc.setTitle("VELOOP Rewards - Letter of Recommendation");
  pdfDoc.setAuthor("VELOOP Rewards");
  pdfDoc.setSubject("Official Letter of Recommendation");
  pdfDoc.setCreator("VELOOP Rewards LOR Generator");

  pdfDoc.setProducer("VELOOP Rewards Vector PDF Generator");

  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  const fonts = await embedFonts(pdfDoc);

  // These two are the only raster assets used in the new template.
  const [qrBytes, signatureBytes] = await Promise.all([
    readRequiredAsset("udyam-qr.png", "Udyam QR code"),
    readRequiredAsset("ceo-signature.jpeg", "CEO signature"),
  ]);

  let qrImage;
  let signatureImage;

  try {
    qrImage = await pdfDoc.embedPng(qrBytes);
  } catch {
    throw new Error(
      "The Udyam QR file is not a valid PNG image. " +
        "Use the original udyam-qr.png asset.",
    );
  }

  try {
    signatureImage = await pdfDoc.embedJpg(signatureBytes);
  } catch {
    throw new Error(
      "The CEO signature file is not a valid JPEG image. " +
        "Use the original ceo-signature.jpg asset.",
    );
  }

  const referenceNumber = getReferenceNumber(record);

  const verificationNumber = getVerificationNumber(record, referenceNumber);

  const displayDate = formatIssueDate(issueDate);

  const internName = normalizePdfText(details.name);
  const domain = normalizePdfText(details.domain);

  if (!internName || !domain || !details.internId) {
    throw new Error(
      "The LOR record is missing the intern name, intern ID or domain.",
    );
  }

  // White page background.
  drawRectTop(page, {
    x: 0,
    top: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    color: COLORS.white,
  });

  // Decorative details behind body content.
  drawBackgroundDetails(page);

  // Header and title.
  drawHeader(page, fonts);

  drawTitleAndMetadata(
    page,
    fonts,
    referenceNumber,
    verificationNumber,
    displayDate,
  );

  const { regular, bold } = fonts;

  /* ----------------------------------------------------------------------
     GREETING
  ---------------------------------------------------------------------- */

  drawTextFit(page, "To Whom It May Concern,", {
    x: 38,
    top: 170,
    width: 520,
    font: bold,
    size: 12.5,
    minSize: 11,
    color: COLORS.heading,
  });

  /* ----------------------------------------------------------------------
     OPENING PARAGRAPH
     Dynamic: name
  ---------------------------------------------------------------------- */

  drawRichParagraph(
    page,
    [
      {
        text: "This is to sincerely recommend Mr./Ms.",
      },
      {
        text: internName,
        bold: true,
      },
      {
        text:
          " for their commendable performance and valuable " +
          "contribution during their internship with",
      },
      {
        text: " VELOOP Rewards.",
        bold: true,
      },
    ],
    {
      x: 38,
      top: 190,
      width: 520,
      regular,
      bold,
      size: 9.7,
      minSize: 8.6,
      lineHeight: 12.5,
      maxLines: 3,
    },
  );

  /* ----------------------------------------------------------------------
     FOUR-COLUMN INTERN INFORMATION PANEL
     Dynamic: ID, domain, dates and duration
  ---------------------------------------------------------------------- */

  drawInformationPanel(page, fonts, details);

  /* ----------------------------------------------------------------------
     CONTRIBUTION PARAGRAPH
     Dynamic: intern name and domain
  ---------------------------------------------------------------------- */

  drawRichParagraph(
    page,
    [
      {
        text: "During the internship,",
      },
      {
        text: ` ${internName}`,
        bold: true,
      },
      {
        text: " actively worked on assigned tasks and projects in the domain of",
      },
      {
        text: ` ${domain}`,
        bold: true,
      },
      {
        text:
          ", demonstrating a strong understanding of relevant concepts, " +
          "a problem-solving mindset, and the ability to apply their " +
          "knowledge in practical scenarios.",
      },
    ],
    {
      x: 38,
      top: 327,
      width: 520,
      regular,
      bold,
      size: 9.1,
      minSize: 8.2,
      lineHeight: 12.5,
      maxLines: 3,
    },
  );

  /* ----------------------------------------------------------------------
     DEDICATION / PROFESSIONALISM PARAGRAPH
     Fixed text from the supplied reference design
  ---------------------------------------------------------------------- */

  drawRichParagraph(
    page,
    [
      {
        text:
          "They consistently showed dedication, responsibility, and " +
          "professionalism throughout the internship. Their contributions " +
          "to project development, task execution, and team collaboration " +
          "reflected good technical skills, initiative, and a continuous " +
          "willingness to learn and improve.",
      },
    ],
    {
      x: 38,
      top: 369,
      width: 520,
      regular,
      bold,
      size: 9.1,
      minSize: 8.2,
      lineHeight: 12.5,
      maxLines: 3,
    },
  );

  /* ----------------------------------------------------------------------
     KEY STRENGTHS & CONTRIBUTIONS
     All five descriptions are actual PDF text.
  ---------------------------------------------------------------------- */

  drawStrengthsPanel(page, fonts);

  /* ----------------------------------------------------------------------
     RECOMMENDATION / CLOSING PARAGRAPH
     Dynamic: intern name
  ---------------------------------------------------------------------- */

  drawRichParagraph(
    page,
    [
      {
        text:
          "Based on their overall performance and contribution, I confidently " +
          "recommend",
      },
      {
        text: ` ${internName}`,
        bold: true,
      },
      {
        text:
          " for future opportunities in roles aligned with their skills " +
          "and interests. I am assured that they will be a valuable asset " +
          "to any team or organization they choose to work with.",
      },
    ],
    {
      x: 38,
      top: 541,
      width: 520,
      regular,
      bold,
      size: 9.1,
      minSize: 8.2,
      lineHeight: 12.5,
      maxLines: 3,
    },
  );

  /* ----------------------------------------------------------------------
     FINAL WISH
     Fixed text
  ---------------------------------------------------------------------- */

  drawTextFit(
    page,
    "We wish them continued success in their academic and professional journey ahead.",
    {
      x: 38,
      top: 584,
      width: 520,
      font: regular,
      size: 9.1,
      minSize: 8,
      color: COLORS.body,
    },
  );

  /* ----------------------------------------------------------------------
     SIGN-OFF
  ---------------------------------------------------------------------- */

  drawTextFit(page, "Sincerely,", {
    x: 38,
    top: 613,
    width: 120,
    font: regular,
    size: 9.5,
    minSize: 8.5,
    color: COLORS.body,
  });

  /* ----------------------------------------------------------------------
     SIGNATURE, VECTOR SEAL AND UDYAM QR
  ---------------------------------------------------------------------- */

  drawSignatureAndQr(page, fonts, signatureImage, qrImage);

  /* ----------------------------------------------------------------------
     FOOTER
  ---------------------------------------------------------------------- */

  drawFooter(page, fonts);

  return {
    pdfDoc,
    referenceNumber,
    verificationNumber,
    displayDate,
  };
};

/* ==========================================================================
   PUBLIC SERVICE FUNCTION
   The function name and return shape are retained for existing callers.
========================================================================== */

export const generateIndividualLorPdf = async ({
  record,
  issueDate = new Date(),
}) => {
  if (!record) {
    throw new Error("An LOR record is required to generate the PDF.");
  }

  const details = record.internDetails;

  if (!details?.name || !details?.internId || !details?.domain) {
    throw new Error("The LOR record is missing required intern details.");
  }

  const { pdfDoc, referenceNumber } = await drawVectorLorPage({
    record,
    issueDate,
  });

  const pdfBytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  const fileName = `${referenceNumber}.pdf`;

  return {
    pdfBytes: Buffer.from(pdfBytes),
    fileName,
    referenceNumber,
    issueDate,
    // Keep the selected template name as record metadata.
    // The page itself is now generated from the vector master design.
    templateName:
      normalizePdfText(record.templateName) || "VELOOP_Vector_LOR_2026",
    internDetails: details,
  };
};
