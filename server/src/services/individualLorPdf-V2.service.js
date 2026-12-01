import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

/* ========================================================================== 
   VELoop REFERENCE-MATCHED INDIVIDUAL LOR PDF SERVICE

   DESIGN SOURCE
   - Uses the original 1381 x 1949 px artwork extracted from the uploaded
     approved LOR PDF. The artwork is placed at the original PDF transform.
   - Replaces only sample-dependent text with embedded PDF text.
   - Uses the actual CEO signature image from the existing project.
   - Uses the actual distressed VELoop company stamp extracted from the
     uploaded PDF's image + soft mask. It is NOT redrawn or AI-generated.
   - Uses the existing Udyam QR PNG, alpha-trimmed to remove transparent
     padding, while preserving the QR frame and label in the background.
`
   REQUIRED ASSETS IN server/assets/lor/
     lor-master-background.jpg
     ceo-signature.jpeg                 (already exists)
     company-seal-original.png
     udyam-qr-trimmed.png

   EXISTING FONTS IN server/fonts/
     Poppins-Regular-Subset.ttf
     Poppins-Bold-Subset.ttf
     Fallback-Regular.ttf
     Fallback-Bold.ttf

   Existing API remains:
     generateIndividualLorPdf({ record, issueDate })
========================================================================== */

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const serverDirectory = path.resolve(currentDirectory, "../../");

const assetDirectory = path.join(serverDirectory, "assets", "lor");
const fontDirectory = path.join(serverDirectory, "fonts");

const PAGE_WIDTH = 595.32;
const PAGE_HEIGHT = 841.92;

const COLORS = {
  white: rgb(1, 1, 1),
  text: rgb(32 / 255, 43 / 255, 60 / 255),
  navy: rgb(20 / 255, 31 / 255, 57 / 255),
  goldPill: rgb(251 / 255, 229 / 255, 180 / 255),
  divider: rgb(184 / 255, 190 / 255, 200 / 255),
  logoGold: rgb(217 / 255, 164 / 255, 58 / 255),
  logoHighlight: rgb(247 / 255, 216 / 255, 146 / 255),
};

/* ========================================================================== 
   ASSET LOADING
========================================================================== */

const readRequiredAsset = async (filename, description) => {
  const fullPath = path.join(assetDirectory, filename);

  try {
    return await fs.readFile(fullPath);
  } catch (error) {
    throw new Error(
      `${description} is missing. Expected file: ${fullPath}. ` +
        `Original error: ${error.message}`,
    );
  }
};

const readRequiredFont = async (filename, description) => {
  const fullPath = path.join(fontDirectory, filename);

  try {
    return await fs.readFile(fullPath);
  } catch (error) {
    throw new Error(
      `${description} is missing. Expected file: ${fullPath}. ` +
        `Original error: ${error.message}`,
    );
  }
};

/* ========================================================================== 
   TEXT NORMALIZATION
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

/* ========================================================================== 
   FONT LOADING WITH CHARACTER FALLBACK

   Poppins subset fonts are used for all supported characters. A character
   missing from a subset uses the existing DejaVu fallback font. This avoids
   missing-glyph boxes while keeping the overall Poppins appearance.
========================================================================== */

const createFontFace = (primary, fallback) => {
  const primaryCharacters = new Set(primary.getCharacterSet());

  const fontForCharacter = (character) => {
    const codePoint = character.codePointAt(0);
    return primaryCharacters.has(codePoint) ? primary : fallback;
  };

  const widthOfTextAtSize = (text, size) => {
    let width = 0;

    for (const character of Array.from(String(text ?? ""))) {
      const font = fontForCharacter(character);
      width += font.widthOfTextAtSize(character, size);
    }

    return width;
  };

  return {
    fontForCharacter,
    widthOfTextAtSize,
  };
};

const embedFonts = async (pdfDoc) => {
  pdfDoc.registerFontkit(fontkit);

  const [
    poppinsRegularBytes,
    poppinsBoldBytes,
    fallbackRegularBytes,
    fallbackBoldBytes,
  ] = await Promise.all([
    readRequiredFont(
      "Poppins-Regular-Subset.ttf",
      "Poppins Regular subset font",
    ),
    readRequiredFont("Poppins-Bold-Subset.ttf", "Poppins Bold subset font"),
    readRequiredFont("Fallback-Regular.ttf", "Fallback Regular font"),
    readRequiredFont("Fallback-Bold.ttf", "Fallback Bold font"),
  ]);

  const [poppinsRegular, poppinsBold, fallbackRegular, fallbackBold] =
    await Promise.all([
      pdfDoc.embedFont(poppinsRegularBytes, { subset: true }),
      pdfDoc.embedFont(poppinsBoldBytes, { subset: true }),
      pdfDoc.embedFont(fallbackRegularBytes, { subset: true }),
      pdfDoc.embedFont(fallbackBoldBytes, { subset: true }),
    ]);

  return {
    regular: createFontFace(poppinsRegular, fallbackRegular),
    bold: createFontFace(poppinsBold, fallbackBold),
  };
};

/* ========================================================================== 
   DATE AND RECORD HELPERS
========================================================================== */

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

  const part = (type) => parts.find((item) => item.type === type)?.value ?? "";

  return {
    day: part("day"),
    month: part("month"),
    year: part("year"),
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
    throw new Error("The LOR record is missing its reference number.");
  }

  return `VLR-LOR-${year}-${suffix}`;
};

const getVerificationNumber = (record, referenceNumber) => {
  const existing = normalizePdfText(
    record.verificationNumber || record.verificationReferenceNumber || "",
  );

  return (
    existing || referenceNumber.replace(/^VLR-LOR-/i, "VLR-VER-")
  ).toUpperCase();
};

/* ========================================================================== 
   TOP-BASED COORDINATE HELPERS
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
    for (const centerY of [bottom + r, bottom + height - r]) {
      page.drawCircle({
        x: centerX,
        y: centerY,
        size: r,
        color,
      });
    }
  }
};

const drawLineTop = (
  page,
  x1,
  top1,
  x2,
  top2,
  color = COLORS.divider,
  thickness = 0.7,
) => {
  page.drawLine({
    start: { x: x1, y: PAGE_HEIGHT - top1 },
    end: { x: x2, y: PAGE_HEIGHT - top2 },
    color,
    thickness,
  });
};

const drawImageTop = (page, image, { x, top, width, height }) => {
  page.drawImage(image, {
    x,
    y: PAGE_HEIGHT - top - height,
    width,
    height,
  });
};

/* ========================================================================== 
   FONT-AWARE TEXT MEASUREMENT AND DRAWING
========================================================================== */

const drawTextWithFace = (
  page,
  text,
  { x, y, size, face, color = COLORS.text },
) => {
  const characters = Array.from(String(text ?? ""));
  let cursorX = x;
  let index = 0;

  while (index < characters.length) {
    const font = face.fontForCharacter(characters[index]);
    let segment = "";

    while (
      index < characters.length &&
      face.fontForCharacter(characters[index]) === font
    ) {
      segment += characters[index];
      index += 1;
    }

    page.drawText(segment, {
      x: cursorX,
      y,
      size,
      font,
      color,
    });

    cursorX += font.widthOfTextAtSize(segment, size);
  }

  return cursorX - x;
};

const drawTextFit = (
  page,
  text,
  {
    x,
    top,
    width,
    face,
    size,
    minSize = 6.5,
    color = COLORS.text,
    align = "left",
  },
) => {
  const safeText = normalizePdfText(text);
  if (!safeText) return 0;

  let fittedSize = size;
  let measuredWidth = face.widthOfTextAtSize(safeText, fittedSize);

  while (measuredWidth > width && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.1);
    measuredWidth = face.widthOfTextAtSize(safeText, fittedSize);
  }

  if (measuredWidth > width + 0.15) {
    throw new Error(
      `PDF text does not fit its assigned area: "${safeText}". ` +
        `Measured width ${measuredWidth.toFixed(2)} pt; ` +
        `available width ${width.toFixed(2)} pt.`,
    );
  }

  let drawX = x;
  if (align === "center") drawX += (width - measuredWidth) / 2;
  if (align === "right") drawX += width - measuredWidth;

  const baselineY = PAGE_HEIGHT - top - fittedSize * 0.928;

  drawTextWithFace(page, safeText, {
    x: drawX,
    y: baselineY,
    size: fittedSize,
    face,
    color,
  });

  return fittedSize;
};

const measureRuns = (runs, size, fonts) =>
  runs.reduce((total, run) => {
    const face = run.bold ? fonts.bold : fonts.regular;
    return total + face.widthOfTextAtSize(run.text, size);
  }, 0);

const drawRichLine = (
  page,
  runs,
  { x, top, width, fonts, size, minSize = 7.8, color = COLORS.text },
) => {
  let fittedSize = size;
  let measuredWidth = measureRuns(runs, fittedSize, fonts);

  while (measuredWidth > width && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.1);
    measuredWidth = measureRuns(runs, fittedSize, fonts);
  }

  if (measuredWidth > width + 0.15) {
    const fullText = runs.map((run) => run.text).join("");
    throw new Error(
      `A recommendation line does not fit its assigned area: "${fullText}". ` +
        "The intern name or domain is too long for this design.",
    );
  }

  let cursorX = x;
  const baselineY = PAGE_HEIGHT - top - fittedSize * 0.928;

  for (const run of runs) {
    const safeText = String(run.text ?? "");
    const face = run.bold ? fonts.bold : fonts.regular;

    cursorX += drawTextWithFace(page, safeText, {
      x: cursorX,
      y: baselineY,
      size: fittedSize,
      face,
      color,
    });
  }

  return fittedSize;
};

const drawRichLines = (
  page,
  lines,
  {
    x,
    top,
    width,
    fonts,
    size,
    minSize = 7.8,
    lineHeight = 13.1,
    color = COLORS.text,
  },
) => {
  lines.forEach((runs, index) => {
    drawRichLine(page, runs, {
      x,
      top: top + index * lineHeight,
      width,
      fonts,
      size,
      minSize,
      color,
    });
  });
};

const wrapText = (text, face, size, maxWidth) => {
  const words = normalizePdfText(text).split(" ").filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (current && face.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines;
};

const drawInfoValue = (
  page,
  value,
  { x, top, width, face, size = 8.5, maxLines = 2, oneLineTop, twoLineTops },
) => {
  const safeValue = normalizePdfText(value || "Not specified");
  let fittedSize = size;
  let lines = wrapText(safeValue, face, fittedSize, width - 10);

  while (lines.length > maxLines && fittedSize > 6.4) {
    fittedSize = Math.max(6.4, fittedSize - 0.1);
    lines = wrapText(safeValue, face, fittedSize, width - 10);
  }

  if (lines.length > maxLines) {
    throw new Error(
      `Intern information cannot fit its capsule: "${safeValue}".`,
    );
  }

  // These baselines are mapped from the approved reference image rather
  // than auto-centering the text. This preserves its exact one/two-line rhythm.
  const lineTops =
    lines.length === 1
      ? [oneLineTop ?? top + 4.95]
      : (twoLineTops ?? [top + 2.15, top + 12.25]);

  lines.forEach((line, index) => {
    drawTextFit(page, line, {
      x: x + 5,
      top: lineTops[index],
      width: width - 10,
      face,
      size: fittedSize,
      minSize: 6.4,
      color: COLORS.navy,
      align: "center",
    });
  });
};

/* ========================================================================== 
   HEADER V MARK

   The original PDF background already contains the complete wordmark,
   tagline and navigation icons. Its separate black spiral overlay is not
   used. This small gold V is drawn to match the supplied reference PNG.
========================================================================== */

const drawHeaderV = (page) => {
  drawLineTop(page, 29.3, 16.5, 42.5, 42.4, COLORS.logoGold, 5.2);
  drawLineTop(page, 42.5, 42.4, 58.7, 16.5, COLORS.logoGold, 5.2);
  drawLineTop(page, 33.2, 17.9, 42.6, 35.3, COLORS.logoHighlight, 0.85);
};

/* ========================================================================== 
   CLEAR ONLY THE VARIABLE FIELDS

   All fixed artwork and fixed copy stay in the original 1381 x 1949 artwork.
   The four gold information capsules are redrawn at the exact same bounds so
   none of the old sample values show through.
========================================================================== */

const clearVariableAreas = (page) => {
  // Reference number and issue date values; labels and capsule borders remain.
  drawRectTop(page, 113.5, 136.45, 104.25, 16.4, COLORS.white);
  drawRectTop(page, 457.2, 136.4, 90.0, 16.2, COLORS.white);

  // Dynamic recommendation paragraphs only.
  drawRectTop(page, 34.5, 186.8, 531.75, 36.2, COLORS.white);
  drawRectTop(page, 34.5, 330.35, 531.75, 48.55, COLORS.white);
  drawRectTop(page, 34.5, 556.55, 531.75, 46.8, COLORS.white);

  // Redraw original four gold pills over the sample data.
  const capsules = [
    { x: 42.9, top: 286.65, width: 118.15, height: 27.9 },
    { x: 185.95, top: 286.15, width: 111.2, height: 27.9 },
    { x: 318.6, top: 286.55, width: 122.05, height: 27.9 },
    { x: 463.3, top: 285.7, width: 95.75, height: 27.9 },
  ];

  capsules.forEach((capsule) => {
    drawRoundedFillTop(page, {
      ...capsule,
      radius: 5.8,
      color: COLORS.goldPill,
    });
  });

  // Remove only the low-resolution QR printed in the background image.
  // The original gold frame and Udyam text around it remain untouched.
  drawRectTop(page, 366.0, 666.0, 67.0, 68.0, COLORS.white);
};

/* ========================================================================== 
   METADATA
========================================================================== */

const drawMetadata = (page, fonts, referenceNumber, issueDate) => {
  drawTextFit(page, referenceNumber, {
    x: 116,
    top: 138.62,
    width: 101,
    face: fonts.regular,
    size: 8.7,
    minSize: 7.0,
    color: COLORS.navy,
  });

  drawTextFit(page, issueDate, {
    x: 462,
    top: 138.6,
    width: 84.5,
    face: fonts.regular,
    size: 8.3,
    minSize: 7.0,
    color: COLORS.text,
  });
};

/* ========================================================================== 
   FOUR INFORMATION CAPSULES
========================================================================== */

const drawInformationValues = (page, fonts, details) => {
  const period = getInternshipPeriod(details);
  const duration = getDuration(details);

  drawInfoValue(page, details.internId, {
    x: 42.9,
    top: 286.65,
    width: 118.15,
    face: fonts.bold,
    size: 8.7,
    maxLines: 1,
    oneLineTop: 291.6,
  });

  drawInfoValue(page, details.domain, {
    x: 185.95,
    top: 286.15,
    width: 111.2,
    face: fonts.bold,
    size: 8.5,
    maxLines: 2,
    oneLineTop: 296.0,
    twoLineTops: [288.3, 298.4],
  });

  const periodLines = [
    period.start === "Not specified" ? "Not specified" : `${period.start} -`,
    period.end === "Not specified" ? "" : period.end,
  ].filter(Boolean);

  if (periodLines.length > 2) {
    throw new Error("Internship period has more than two display lines.");
  }

  const periodLineHeight = 10.5;
  const periodFirstTop = periodLines.length === 1 ? 296.0 : 288.1;

  periodLines.forEach((line, index) => {
    drawTextFit(page, line, {
      x: 323.6,
      top: periodFirstTop + index * periodLineHeight,
      width: 112.05,
      face: fonts.bold,
      size: 7.9,
      minSize: 6.4,
      color: COLORS.navy,
      align: "center",
    });
  });

  drawInfoValue(page, duration, {
    x: 463.3,
    top: 285.7,
    width: 95.75,
    face: fonts.bold,
    size: 8.7,
    maxLines: 1,
    oneLineTop: 291.6,
  });
};

/* ========================================================================== 
   RECOMMENDATION PARAGRAPHS

   Explicit line breaks reproduce the line rhythm in the approved artwork.
   The intern name and domain are emphasized in bold like the reference.
========================================================================== */

const drawRecommendationText = (page, fonts, details) => {
  const name = normalizePdfText(details.name);
  const domain = normalizePdfText(details.domain);

  // Opening paragraph: two lines, same line breaks as the reference artwork.
  drawRichLines(
    page,
    [
      [
        { text: "This is to sincerely recommend Mr./Ms. " },
        { text: name, bold: true },
        { text: " for their commendable performance and" },
      ],
      [
        { text: "valuable contribution during their internship with " },
        { text: "VELOOP Rewards.", bold: true },
      ],
    ],
    {
      x: 38,
      top: 190.69,
      width: 520,
      fonts,
      size: 9.6,
      minSize: 8.1,
      lineHeight: 14.2,
    },
  );

  // Contribution paragraph: three reference-aligned lines.
  drawRichLines(
    page,
    [
      [
        { text: "During the internship, " },
        { text: name, bold: true },
        {
          text: " actively worked on assigned tasks and projects in the domain of",
        },
      ],
      [
        { text: `${domain},`, bold: true },
        {
          text: " demonstrating a strong understanding of relevant concepts, a problem-solving",
        },
      ],
      [
        {
          text: "mindset, and the ability to apply their knowledge in practical scenarios.",
        },
      ],
    ],
    {
      x: 37,
      top: 335.66,
      width: 520,
      fonts,
      size: 9.2,
      minSize: 7.9,
      lineHeight: 13.1,
    },
  );

  // Final recommendation: three reference-aligned lines.
  drawRichLines(
    page,
    [
      [
        {
          text: "Based on their overall performance and contribution, I confidently recommend ",
        },
        { text: name, bold: true },
        { text: " for future" },
      ],
      [
        {
          text: "opportunities in roles aligned with their skills and interests. I am assured that they will be a valuable asset to",
        },
      ],
      [{ text: "any team or organization they choose to work with." }],
    ],
    {
      x: 37,
      top: 560.66,
      width: 520,
      fonts,
      size: 9.2,
      minSize: 7.9,
      lineHeight: 13.1,
    },
  );
};

/* ========================================================================== 
   ORIGINAL SIGNATURE, ORIGINAL STAMP, QR AND DIVIDERS

   IMPORTANT:
   The seal is embedded as the user's real original stamp image. No circles,
   curved lettering, central V, generated logo or replacement seal are drawn.
========================================================================== */

const drawAuthenticBottomBlock = (
  page,
  { signatureImage, sealImage, qrImage },
) => {
  // Original signature extracted from the existing project asset / reference PDF.
  drawImageTop(page, signatureImage, {
    x: 18.45,
    top: 655.15,
    width: 158.6,
    height: 46.75,
  });

  // Divider after CEO signature block.
  drawLineTop(page, 190, 655, 190, 742, COLORS.divider, 0.7);

  // Real original company seal image, alpha-trimmed from the PDF's soft mask.
  // It is moved to the center column so it no longer covers the signature/name.
  drawImageTop(page, sealImage, {
    x: 220.5,
    top: 654,
    width: 86,
    height: 86,
  });

  // Divider before the QR column.
  drawLineTop(page, 335, 655, 335, 742, COLORS.divider, 0.7);

  // Original QR, cropped to its opaque area, inside the original printed frame.
  drawImageTop(page, qrImage, {
    x: 366,
    top: 666,
    width: 67,
    height: 68,
  });
};

/* ========================================================================== 
   BUILD PAGE
========================================================================== */

const buildIndividualLorPdf = async ({ record, issueDate }) => {
  const details = record.internDetails;

  if (!details?.name || !details?.internId || !details?.domain) {
    throw new Error(
      "The LOR record is missing the intern name, intern ID, or domain.",
    );
  }

  const [backgroundBytes, signatureBytes, sealBytes, qrBytes] =
    await Promise.all([
      readRequiredAsset(
        "lor-master-background.jpg",
        "Original LOR background artwork",
      ),
      readRequiredAsset("ceo-signature.jpeg", "Original CEO signature"),
      readRequiredAsset(
        "company-seal-original.png",
        "Original VELoop company seal",
      ),
      readRequiredAsset("udyam-qr-trimmed.png", "Trimmed Udyam QR code"),
    ]);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  const fonts = await embedFonts(pdfDoc);

  const [backgroundImage, signatureImage, sealImage, qrImage] =
    await Promise.all([
      pdfDoc.embedJpg(backgroundBytes),
      pdfDoc.embedJpg(signatureBytes),
      pdfDoc.embedPng(sealBytes),
      pdfDoc.embedPng(qrBytes),
    ]);

  const referenceNumber = getReferenceNumber(record);
  const verificationNumber = getVerificationNumber(record, referenceNumber);
  const displayIssueDate = formatIssueDate(issueDate);

  pdfDoc.setTitle(
    `VELOOP Rewards - Letter of Recommendation - ${normalizePdfText(details.name)}`,
  );
  pdfDoc.setAuthor("VELOOP Rewards");
  pdfDoc.setSubject("Official Letter of Recommendation");
  pdfDoc.setCreator("VELOOP Rewards Individual LOR Generator");
  pdfDoc.setProducer("VELOOP Rewards - Original Artwork / Vector Text");

  // Exact source PDF background image transform, preserving its original scale.
  // Source image rectangle was x=-0.30, top=-1.25, width=595.35, height=846.05.
  page.drawImage(backgroundImage, {
    x: -0.3,
    y: -2.88,
    width: 595.35,
    height: 846.05,
  });

  // Replace only variable text and the old low-resolution QR area.
  clearVariableAreas(page);

  // Recreate the small gold V at top-left; the master background contains
  // the complete wordmark/tagline/navigation but no V symbol in that slot.
  drawHeaderV(page);

  // Dynamic metadata and four information cards.
  drawMetadata(page, fonts, referenceNumber, displayIssueDate);
  drawInformationValues(page, fonts, details);

  // Dynamic text, using Poppins subset glyphs and the existing fallback font.
  drawRecommendationText(page, fonts, details);

  // Actual signature and actual original stamp image, not generated graphics.
  drawAuthenticBottomBlock(page, {
    signatureImage,
    sealImage,
    qrImage,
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
   PUBLIC API - KEEP THIS EXPORT SIGNATURE FOR EXISTING CALLERS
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

  return {
    pdfBytes: result.pdfBytes,
    fileName: `${result.referenceNumber}.pdf`,
    referenceNumber: result.referenceNumber,
    verificationNumber: result.verificationNumber,
    issueDate,
    templateName:
      normalizePdfText(record.templateName) || "VELOOP_Original_Master_Artwork",
    internDetails: record.internDetails,
  };
};
