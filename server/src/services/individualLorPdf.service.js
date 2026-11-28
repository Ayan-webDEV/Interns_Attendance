// import fs from "node:fs/promises";
// import path from "node:path";
// import { fileURLToPath } from "node:url";

// import { PDFDocument, rgb } from "pdf-lib";
// import fontkit from "@pdf-lib/fontkit";

// import {
//   getIndividualLorTemplateByName,
// } from "../config/individualLORTemplates.js";

// const currentFile = fileURLToPath(import.meta.url);
// const currentDirectory = path.dirname(currentFile);

// const serverDirectory = path.resolve(currentDirectory, "../../");
// const fontDirectory = path.join(serverDirectory, "fonts");

// const COLORS = {
//   heading: rgb(20 / 255, 31 / 255, 57 / 255),
//   body: rgb(32 / 255, 43 / 255, 60 / 255),
//   white: rgb(1, 1, 1),
// };

// const PAGE_WIDTH = 595.32;
// const PAGE_HEIGHT = 841.92;

// /* -------------------------------------------------------------------------- */
// /* FONT LOADING                                                               */
// /* -------------------------------------------------------------------------- */

// const loadFont = async (filename) => {
//   return fs.readFile(path.join(fontDirectory, filename));
// };

// const embedFonts = async (pdfDoc) => {
//   pdfDoc.registerFontkit(fontkit);

//   const regularBytes = await loadFont("Poppins-Regular-Subset.ttf");
//   const boldBytes = await loadFont("Poppins-Bold-Subset.ttf");

//   const regular = await pdfDoc.embedFont(regularBytes, {
//     subset: true,
//   });

//   const bold = await pdfDoc.embedFont(boldBytes, {
//     subset: true,
//   });

//   return {
//     regular,
//     bold,
//   };
// };

// /* -------------------------------------------------------------------------- */
// /* DATE FORMATTING                                                            */
// /* -------------------------------------------------------------------------- */

// const formatIssueDate = (date) => {
//   return new Intl.DateTimeFormat("en-GB", {
//     timeZone: "Asia/Kolkata",
//     day: "2-digit",
//     month: "long",
//     year: "numeric",
//   }).format(date);
// };

// /* -------------------------------------------------------------------------- */
// /* TEXT HELPERS                                                               */
// /* -------------------------------------------------------------------------- */

// const wrapText = (text, font, fontSize, maxWidth) => {
//   const words = String(text ?? "")
//     .trim()
//     .split(/\s+/)
//     .filter(Boolean);

//   const lines = [];
//   let currentLine = "";

//   for (const word of words) {
//     const candidate = currentLine
//       ? `${currentLine} ${word}`
//       : word;

//     if (
//       currentLine &&
//       font.widthOfTextAtSize(candidate, fontSize) > maxWidth
//     ) {
//       lines.push(currentLine);
//       currentLine = word;
//     } else {
//       currentLine = candidate;
//     }
//   }

//   if (currentLine) {
//     lines.push(currentLine);
//   }

//   return lines;
// };

// const fitFontSize = (
//   text,
//   font,
//   initialSize,
//   maxWidth,
//   minimumSize = 6,
// ) => {
//   let size = initialSize;

//   while (
//     size > minimumSize &&
//     font.widthOfTextAtSize(String(text), size) > maxWidth
//   ) {
//     size -= 0.25;
//   }

//   return size;
// };

// /**
//  * Draw using top-based coordinates.
//  */
// const drawTextAtTop = (
//   page,
//   text,
//   {
//     x,
//     top,
//     width,
//     font,
//     size,
//     color = COLORS.body,
//     align = "left",
//   },
// ) => {
//   const fittedSize = fitFontSize(
//     text,
//     font,
//     size,
//     width,
//   );

//   const textWidth = font.widthOfTextAtSize(
//     String(text),
//     fittedSize,
//   );

//   let drawX = x;

//   if (align === "center") {
//     drawX = x + (width - textWidth) / 2;
//   } else if (align === "right") {
//     drawX = x + width - textWidth;
//   }

//   page.drawText(String(text), {
//     x: drawX,
//     y: PAGE_HEIGHT - top - fittedSize,
//     size: fittedSize,
//     font,
//     color,
//   });
// };

// const drawWrappedText = (
//   page,
//   text,
//   {
//     x,
//     top,
//     width,
//     font,
//     size,
//     lineHeight,
//     maxLines,
//     color = COLORS.body,
//   },
// ) => {
//   const lines = wrapText(text, font, size, width);

//   if (lines.length > maxLines) {
//     throw new Error(
//       `LOR paragraph exceeds its available space. ` +
//         `Expected at most ${maxLines} lines, received ${lines.length}.`,
//     );
//   }

//   lines.forEach((line, index) => {
//     drawTextAtTop(page, line, {
//       x,
//       top: top + index * lineHeight,
//       width,
//       font,
//       size,
//       color,
//     });
//   });
// };

// /* -------------------------------------------------------------------------- */
// /* WHITE COVER AREAS                                                          */
// /* -------------------------------------------------------------------------- */

// const coverArea = (
//   page,
//   {
//     x,
//     top,
//     width,
//     height,
//   },
// ) => {
//   page.drawRectangle({
//     x,
//     y: PAGE_HEIGHT - top - height,
//     width,
//     height,
//     color: COLORS.white,
//     borderWidth: 0,
//   });
// };

// /* -------------------------------------------------------------------------- */
// /* INTERN DETAILS                                                             */
// /* -------------------------------------------------------------------------- */

// const formatDate = (value) => {
//   if (!value) return "Not specified";

//   const date = new Date(value);

//   if (Number.isNaN(date.getTime())) {
//     return "Not specified";
//   }

//   return new Intl.DateTimeFormat("en-GB", {
//     timeZone: "Asia/Kolkata",
//     day: "2-digit",
//     month: "short",
//     year: "numeric",
//   }).format(date);
// };

// const getInternshipPeriod = (details) => {
//   const start = formatDate(details.internshipStartDate);
//   const end = formatDate(details.internshipEndDate);

//   if (start === "Not specified" && end === "Not specified") {
//     return "Not specified";
//   }

//   return `${start} - ${end}`;
// };

// const getDuration = (details) => {
//   return details.internshipDuration || "Not specified";
// };

// const getReferenceNumber = (record) => {
//   return `VLR-LOR-${record.referenceYear}-${record.referenceSuffix}`;
// };

// /* -------------------------------------------------------------------------- */
// /* DOMAIN-SPECIFIC RECOMMENDATION CONTENT                                     */
// /* -------------------------------------------------------------------------- */

// const getRecommendationContent = (domain = "General") => {
//   const normalizedDomain = String(domain).toLowerCase();

//   if (/frontend|front-end|react|web development/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a thoughtful approach to assigned frontend development responsibilities.",

//       contribution:
//         "The intern showed an understanding of user interface development, responsive design principles, and the importance of maintainable implementation. Their approach to assigned work reflected attention to detail, willingness to learn, and responsibility.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in frontend and web development.",
//     };
//   }

//   if (/backend|node|express|api development/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a responsible approach to assigned backend development responsibilities.",

//       contribution:
//         "The intern showed an understanding of backend development concepts, application logic, and structured problem-solving. Their approach to assigned work reflected logical thinking, attention to detail, and a willingness to improve.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in backend and software development.",
//     };
//   }

//   if (/full.?stack|mern/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, approaching assigned full-stack development responsibilities with sincerity.",

//       contribution:
//         "The intern showed an understanding of frontend and backend development concepts and the relationship between application interfaces and server-side functionality. Their approach reflected adaptability, problem-solving, and responsibility.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in full-stack and software development.",
//     };
//   }

//   if (/data analys|data science|analytics/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a thoughtful approach to assigned data-related responsibilities.",

//       contribution:
//         "The intern showed an understanding of data handling, analytical thinking, and structured interpretation of information. Their approach to assigned work reflected care, logical reasoning, and a willingness to learn.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in data analysis and analytics.",
//     };
//   }

//   if (/ui.?ux|user experience|user interface/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a thoughtful approach to assigned design responsibilities.",

//       contribution:
//         "The intern showed an understanding of interface design principles, usability, and visual consistency. Their approach reflected attention to detail, consideration for users, and a willingness to refine their work.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in UI/UX and product design.",
//     };
//   }

//   if (/graphic design|visual design/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, approaching assigned visual design responsibilities with sincerity.",

//       contribution:
//         "The intern showed an understanding of visual communication, design consistency, and creative presentation. Their approach reflected attention to detail, receptiveness to feedback, and a willingness to improve.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in graphic and visual design.",
//     };
//   }

//   if (/content writ|copywrit|content creat/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a responsible approach to assigned content-related responsibilities.",

//       contribution:
//         "The intern showed an understanding of written communication, content structure, and audience-oriented presentation. Their approach reflected clarity, attention to detail, and a willingness to incorporate feedback.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in content writing and communication.",
//     };
//   }

//   if (/digital market|marketing|seo/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a thoughtful approach to assigned marketing responsibilities.",

//       contribution:
//         "The intern showed an understanding of digital communication, audience engagement, and structured marketing activities. Their approach reflected initiative, attention to detail, and a willingness to learn.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in digital marketing and related fields.",
//     };
//   }

//   if (/software test|quality assur|qa/.test(normalizedDomain)) {
//     return {
//       opening:
//         "During the internship, the intern demonstrated commitment to learning and professional development, with a careful approach to assigned software quality responsibilities.",

//       contribution:
//         "The intern showed an understanding of structured testing, issue identification, and the importance of reliable software behaviour. Their approach reflected patience, attention to detail, and responsibility.",

//       closing:
//         "We recommend the intern for suitable future learning and professional opportunities in software testing and quality assurance.",
//     };
//   }

//   return {
//     opening:
//       "During the internship, the intern demonstrated commitment to learning and professional development, approaching assigned responsibilities with sincerity and a willingness to improve.",

//     contribution:
//       `The intern developed familiarity with responsibilities in ${domain}, demonstrating a thoughtful approach to assigned tasks, attention to detail, and accountability. Their conduct reflected an interest in learning and professional growth.`,

//     closing:
//       `We recommend the intern for suitable future learning and professional opportunities in ${domain}.`,
//   };
// };

// /* -------------------------------------------------------------------------- */
// /* INDIVIDUAL PDF GENERATION                                                  */
// /* -------------------------------------------------------------------------- */

// /**
//  * Generate an individual LOR PDF.
//  *
//  * Expected record fields:
//  * - referenceYear
//  * - referenceSuffix
//  * - templateName
//  * - internDetails
//  *
//  * Returns:
//  * - pdfBytes
//  * - fileName
//  * - referenceNumber
//  * - issueDate
//  * - templateName
//  * - internDetails
//  */
// export const generateIndividualLorPdf = async ({
//   record,
//   issueDate = new Date(),
// }) => {
//   if (!record) {
//     throw new Error("An LOR record is required to generate the PDF.");
//   }

//   const details = record.internDetails;

//   if (!details?.name || !details?.internId || !details?.domain) {
//     throw new Error(
//       "The LOR record is missing required intern details.",
//     );
//   }

//   const template = getIndividualLorTemplateByName(
//     record.templateName,
//   );

//   if (!template) {
//     throw new Error(
//       `Unknown individual LOR template: ${record.templateName}`,
//     );
//   }

//   const sourceBytes = await fs.readFile(template.path);
//   const pdfDoc = await PDFDocument.load(sourceBytes);

//   const page = pdfDoc.getPage(0);

//   if (
//     Math.abs(page.getWidth() - PAGE_WIDTH) > 2 ||
//     Math.abs(page.getHeight() - PAGE_HEIGHT) > 2
//   ) {
//     throw new Error(
//       "The selected LOR template is not an A4 portrait PDF.",
//     );
//   }

//   const { regular, bold } = await embedFonts(pdfDoc);

//   const referenceNumber = getReferenceNumber(record);
//   const displayDate = formatIssueDate(issueDate);
//   const recommendation = getRecommendationContent(details.domain);

//   /* ---------------------------------------------------------------------- */
//   /* REFERENCE NUMBER                                                       */
//   /* ---------------------------------------------------------------------- */

//   coverArea(page, {
//     x: 36,
//     top: 133,
//     width: 190,
//     height: 22,
//   });

//   drawTextAtTop(page, referenceNumber, {
//     x: 48,
//     top: 138,
//     width: 165,
//     font: bold,
//     size: 10,
//     color: COLORS.heading,
//   });

//   /* ---------------------------------------------------------------------- */
//   /* ISSUE DATE                                                             */
//   /* ---------------------------------------------------------------------- */

//   coverArea(page, {
//     x: 366,
//     top: 133,
//     width: 190,
//     height: 22,
//   });

//   drawTextAtTop(page, displayDate, {
//     x: 404,
//     top: 138,
//     width: 135,
//     font: regular,
//     size: 9,
//     color: COLORS.body,
//   });

//   /* ---------------------------------------------------------------------- */
//   /* FIRST PARAGRAPH: BELOW TO WHOM IT MAY CONCERN                          */
//   /* ---------------------------------------------------------------------- */

//   coverArea(page, {
//     x: 34,
//     top: 178,
//     width: 527,
//     height: 52,
//   });

//   drawWrappedText(page, recommendation.opening, {
//     x: 37,
//     top: 181,
//     width: 520,
//     font: regular,
//     size: 9,
//     lineHeight: 13,
//     maxLines: 4,
//   });

//   /* ---------------------------------------------------------------------- */
//   /* INTERN INFORMATION PANEL                                               */
//   /* ---------------------------------------------------------------------- */

//   const infoFields = [
//     {
//       value: details.internId,
//       x: 43,
//       width: 118,
//     },
//     {
//       value: details.domain,
//       x: 183,
//       width: 118,
//     },
//     {
//       value: getInternshipPeriod(details),
//       x: 319,
//       width: 118,
//     },
//     {
//       value: getDuration(details),
//       x: 460,
//       width: 92,
//     },
//   ];

//   for (const field of infoFields) {
//     coverArea(page, {
//       x: field.x,
//       top: 286,
//       width: field.width,
//       height: 31,
//     });

//     drawTextAtTop(page, field.value, {
//       x: field.x + 3,
//       top: 296,
//       width: field.width - 6,
//       font: bold,
//       size: 9,
//       color: COLORS.heading,
//       align: "center",
//     });
//   }

//   /* ---------------------------------------------------------------------- */
//   /* SECOND PARAGRAPH: BELOW INTERN INFORMATION PANEL                      */
//   /* ---------------------------------------------------------------------- */

//   coverArea(page, {
//     x: 34,
//     top: 378,
//     width: 527,
//     height: 47,
//   });

//   drawWrappedText(page, recommendation.contribution, {
//     x: 37,
//     top: 381,
//     width: 520,
//     font: regular,
//     size: 8.7,
//     lineHeight: 12,
//     maxLines: 4,
//   });

//   /* ---------------------------------------------------------------------- */
//   /* THIRD PARAGRAPH: BELOW KEY STRENGTHS & CONTRIBUTIONS                   */
//   /* ---------------------------------------------------------------------- */

//   coverArea(page, {
//     x: 34,
//     top: 604,
//     width: 527,
//     height: 34,
//   });

//   drawWrappedText(page, recommendation.closing, {
//     x: 37,
//     top: 609,
//     width: 520,
//     font: regular,
//     size: 9,
//     lineHeight: 12,
//     maxLines: 2,
//   });

//   const pdfBytes = await pdfDoc.save({
//     useObjectStreams: true,
//   });

//   const fileName = `${referenceNumber}.pdf`;

//   return {
//     pdfBytes: Buffer.from(pdfBytes),
//     fileName,
//     referenceNumber,
//     issueDate,
//     templateName: template.fileName,
//     internDetails: details,
//   };
// };
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

import { getIndividualLorTemplateByName } from "../config/individualLORTemplates.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const serverDirectory = path.resolve(currentDirectory, "../../");
const fontDirectory = path.join(serverDirectory, "fonts");

const COLORS = {
  heading: rgb(20 / 255, 31 / 255, 57 / 255),
  body: rgb(32 / 255, 43 / 255, 60 / 255),
};

/* -------------------------------------------------------------------------- */
/* FONT LOADING                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The former Poppins subset fonts omitted common characters from the bold
 * subset, including hyphen, slash and comma.
 *
 * This caused replacement boxes in reference numbers, dates and names.
 *
 * The bundled fallback fonts provide extensive Unicode coverage and are
 * already present in server/fonts/.
 */
const embedFonts = async (pdfDoc) => {
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes] = await Promise.all([
    fs.readFile(path.join(fontDirectory, "Fallback-Regular.ttf")),
    fs.readFile(path.join(fontDirectory, "Fallback-Bold.ttf")),
  ]);

  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(regularBytes, {
      subset: true,
    }),
    pdfDoc.embedFont(boldBytes, {
      subset: true,
    }),
  ]);

  return {
    regular,
    bold,
  };
};

/* -------------------------------------------------------------------------- */
/* TEXT NORMALIZATION AND DATE FORMATTING                                     */
/* -------------------------------------------------------------------------- */

const normalizePdfText = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u00a0\u202f\u2007]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const getDateParts = (value, monthStyle = "short") => {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: monthStyle === "long" ? "numeric" : "2-digit",
    month: monthStyle,
    year: "numeric",
  }).formatToParts(date);

  const part = (type) => parts.find((item) => item.type === type)?.value || "";

  return {
    day: part("day"),
    month: part("month"),
    year: part("year"),
  };
};

/**
 * Issue date:
 * 2 November 2026
 */
const formatIssueDate = (value) => {
  const parts = getDateParts(value, "long");

  return parts
    ? `${parts.day} ${parts.month} ${parts.year}`
    : "Date unavailable";
};

/**
 * Internship date:
 * 19 October 2026
 */
const formatDate = (value) => {
  if (!value) {
    return "Not specified";
  }

  const parts = getDateParts(value, "long");

  return parts ? `${parts.day} ${parts.month} ${parts.year}` : "Not specified";
};

/* -------------------------------------------------------------------------- */
/* TEXT LAYOUT HELPERS                                                        */
/* -------------------------------------------------------------------------- */

const wrapText = (text, font, fontSize, maxWidth) => {
  const words = normalizePdfText(text).split(" ").filter(Boolean);

  const lines = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;

    if (currentLine && font.widthOfTextAtSize(candidate, fontSize) > maxWidth) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
};

const fitFontSize = (text, font, initialSize, maxWidth, minimumSize = 6) => {
  let size = initialSize;

  const safeText = normalizePdfText(text);

  while (
    size > minimumSize &&
    font.widthOfTextAtSize(safeText, size) > maxWidth
  ) {
    size = Math.max(minimumSize, size - 0.25);
  }

  return size;
};

/**
 * Draw text using top-based PDF coordinates.
 */
const drawTextAtTop = (
  page,
  text,
  {
    x,
    top,
    width,
    font,
    size,
    color = COLORS.body,
    align = "left",
    minimumSize = 6,
  },
) => {
  const safeText = normalizePdfText(text);

  const fittedSize = fitFontSize(safeText, font, size, width, minimumSize);

  const textWidth = font.widthOfTextAtSize(safeText, fittedSize);

  let drawX = x;

  if (align === "center") {
    drawX = x + (width - textWidth) / 2;
  } else if (align === "right") {
    drawX = x + width - textWidth;
  }

  page.drawText(safeText, {
    x: drawX,
    y: page.getHeight() - top - fittedSize,
    size: fittedSize,
    font,
    color,
    lineHeight: fittedSize * 1.2,
  });
};

/**
 * Draw a wrapped paragraph.
 *
 * This function does not draw a white rectangle behind the text.
 * The original PDF template artwork remains completely visible.
 */
const drawWrappedText = (
  page,
  text,
  {
    x,
    top,
    width,
    font,
    size,
    lineHeight,
    maxLines,
    minSize = 8,
    color = COLORS.body,
    align = "left",
  },
) => {
  let fittedSize = size;

  let lines = wrapText(text, font, fittedSize, width);

  while (lines.length > maxLines && fittedSize > minSize) {
    fittedSize = Math.max(minSize, fittedSize - 0.25);

    lines = wrapText(text, font, fittedSize, width);
  }

  if (lines.length > maxLines) {
    throw new Error(
      "LOR paragraph does not fit its assigned area. " +
        `Expected at most ${maxLines} lines, ` +
        `received ${lines.length}. ` +
        "Shorten the paragraph or adjust its layout area.",
    );
  }

  const fittedLineHeight = lineHeight * (fittedSize / size);

  lines.forEach((line, index) => {
    drawTextAtTop(page, line, {
      x,
      top: top + index * fittedLineHeight,
      width,
      font,
      size: fittedSize,
      color,
      align,
      minimumSize: minSize,
    });
  });

  return lines.length;
};

/* -------------------------------------------------------------------------- */
/* INTERN INFORMATION FIELDS                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Draws text directly on the original yellow information pill.
 *
 * Supports:
 * - Single-line text
 * - Two-line domains
 * - Two-line internship periods
 *
 * It does not paint a background rectangle.
 */
const drawInfoField = (
  page,
  value,
  { x, top, width, font, size = 8.7, lineHeight = 10.5 },
) => {
  const safeValue = normalizePdfText(value || "Not specified");

  let chosenSize = size;

  const periodParts = safeValue.split(" - ");

  const isDatePeriod =
    periodParts.length === 2 &&
    /\d{4}$/.test(periodParts[0]) &&
    /\d{4}$/.test(periodParts[1]);

  let lines = isDatePeriod
    ? [`${periodParts[0]} -`, periodParts[1]]
    : wrapText(safeValue, font, chosenSize, width - 8);

  const linesFit = (candidateLines, candidateSize) =>
    candidateLines.every(
      (line) => font.widthOfTextAtSize(line, candidateSize) <= width - 8,
    );

  while (
    (lines.length > 2 || !linesFit(lines, chosenSize)) &&
    chosenSize > 7.1
  ) {
    chosenSize -= 0.25;

    lines = isDatePeriod
      ? [`${periodParts[0]} -`, periodParts[1]]
      : wrapText(safeValue, font, chosenSize, width - 8);
  }

  if (lines.length > 2) {
    throw new Error(
      `The LOR information field is too long to fit: ${safeValue}`,
    );
  }

  const firstTop = lines.length === 1 ? top + 5 : top + 1.5;

  lines.forEach((line, index) => {
    drawTextAtTop(page, line, {
      x: x + 4,
      top: firstTop + index * lineHeight,
      width: width - 8,
      font,
      size: chosenSize,
      color: COLORS.heading,
      align: "center",
      minimumSize: 7,
    });
  });
};

/* -------------------------------------------------------------------------- */
/* INTERN DETAILS                                                             */
/* -------------------------------------------------------------------------- */

const getInternshipPeriod = (details) => {
  const start = formatDate(details.internshipStartDate);

  const end = formatDate(details.internshipEndDate);

  if (start === "Not specified" && end === "Not specified") {
    return "Not specified";
  }

  return `${start} - ${end}`;
};

const getDuration = (details) =>
  normalizePdfText(details.internshipDuration || "Not specified");

const getReferenceNumber = (record) => {
  const year = normalizePdfText(record.referenceYear);

  const suffix = normalizePdfText(record.referenceSuffix);

  if (!year || !suffix) {
    throw new Error("The LOR record is missing its reference number.");
  }

  return `VLR-LOR-${year}-${suffix}`;
};

/* -------------------------------------------------------------------------- */
/* PERSONALIZED RECOMMENDATION PARAGRAPHS                                     */
/* -------------------------------------------------------------------------- */

/**
 * These are the three personalized paragraphs.
 *
 * The fixed dedication paragraph, Key Strengths section and final
 * success-wish sentence are already part of the PDF background template.
 */
const getRecommendationContent = (details) => {
  const internName = normalizePdfText(details.name) || "the intern";

  const domain = normalizePdfText(details.domain) || "their assigned domain";

  return {
    opening:
      `This is to sincerely recommend Mr./Ms. ${internName} for their commendable ` +
      `performance and valuable contribution during their internship with ` +
      `VELOOP Rewards.`,

    contribution:
      `During the internship, ${internName} actively worked on assigned ` +
      `tasks and projects in the domain of ${domain}, demonstrating a ` +
      `strong understanding of relevant concepts, a problem-solving ` +
      `mindset, and the ability to apply their knowledge in practical scenarios.`,

    closing:
      `Based on their overall performance and contribution, I confidently ` +
      `recommend ${internName} for future opportunities in roles aligned ` +
      `with their skills and interests. I am assured that they will be a ` +
      `valuable asset to any team or organization they choose to work with.`,
  };
};

/* -------------------------------------------------------------------------- */
/* INDIVIDUAL PDF GENERATION                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Generates a personalized Individual LOR using the selected
 * VELoop PDF artwork.
 *
 * Important:
 * - Does not cover the original template with white rectangles.
 * - Preserves all fixed template artwork.
 * - Uses Unicode-compatible embedded fonts.
 * - Preserves the original reference number.
 * - Preserves the passed issue date.
 * - Draws all personalized paragraphs in their assigned areas.
 */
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

  const template = getIndividualLorTemplateByName(record.templateName);

  if (!template) {
    throw new Error(`Unknown individual LOR template: ${record.templateName}`);
  }

  /* ---------------------------------------------------------------------- */
  /* LOAD TEMPLATE                                                          */
  /* ---------------------------------------------------------------------- */

  const sourceBytes = await fs.readFile(template.path);

  const pdfDoc = await PDFDocument.load(sourceBytes);

  if (pdfDoc.getPageCount() !== 1) {
    throw new Error("The selected LOR template must contain exactly one page.");
  }

  const page = pdfDoc.getPage(0);

  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();

  if (Math.abs(pageWidth - 595.32) > 2 || Math.abs(pageHeight - 841.92) > 2) {
    throw new Error("The selected LOR template is not an A4 portrait PDF.");
  }

  /* ---------------------------------------------------------------------- */
  /* LOAD FONTS AND RECORD INFORMATION                                      */
  /* ---------------------------------------------------------------------- */

  const { regular, bold } = await embedFonts(pdfDoc);

  const referenceNumber = getReferenceNumber(record);

  const displayDate = formatIssueDate(issueDate);

  const recommendation = getRecommendationContent(details);

  /* ---------------------------------------------------------------------- */
  /* REFERENCE NUMBER                                                       */
  /* ---------------------------------------------------------------------- */

  drawTextAtTop(page, referenceNumber, {
    x: 116,
    top: 138,
    width: 108,
    font: regular,
    size: 8.7,
    color: COLORS.heading,
    minimumSize: 7.5,
  });

  /* ---------------------------------------------------------------------- */
  /* ISSUE DATE                                                             */
  /* ---------------------------------------------------------------------- */

  drawTextAtTop(page, displayDate, {
    x: 462,
    top: 138,
    width: 91,
    font: regular,
    size: 8.3,
    color: COLORS.body,
    minimumSize: 7.3,
  });

  /* ---------------------------------------------------------------------- */
  /* PARAGRAPH 1                                                            */
  /* ---------------------------------------------------------------------- */

  drawWrappedText(page, recommendation.opening, {
    x: 38,
    top: 190,
    width: 520,
    font: regular,
    size: 9.6,
    lineHeight: 14.2,
    maxLines: 3,
  });

  /* ---------------------------------------------------------------------- */
  /* INTERN INFORMATION                                                     */
  /* ---------------------------------------------------------------------- */

  const infoFields = [
    {
      value: details.internId,
      x: 43,
      width: 118,
      size: 8.7,
    },
    {
      value: details.domain,
      x: 183,
      width: 118,
      size: 8.5,
    },
    {
      value: getInternshipPeriod(details),
      x: 319,
      width: 118,
      size: 8.2,
    },
    {
      value: getDuration(details),
      x: 460,
      width: 92,
      size: 8.7,
    },
  ];

  for (const field of infoFields) {
    drawInfoField(page, field.value, {
      x: field.x,
      top: 286,
      width: field.width,
      font: bold,
      size: field.size,
      lineHeight: 10.5,
    });
  }

  /* ---------------------------------------------------------------------- */
  /* PARAGRAPH 2                                                            */
  /* ---------------------------------------------------------------------- */

  drawWrappedText(page, recommendation.contribution, {
    x: 37,
    top: 335,
    width: 520,
    font: regular,
    size: 9.2,
    lineHeight: 13.1,
    maxLines: 3,
  });

  /*
   * Do not redraw the fixed dedication paragraph.
   * Do not redraw the Key Strengths & Contributions section.
   *
   * Both are already present in the selected PDF artwork.
   */

  /* ---------------------------------------------------------------------- */
  /* PARAGRAPH 3                                                            */
  /* ---------------------------------------------------------------------- */

  drawWrappedText(page, recommendation.closing, {
    x: 37,
    top: 560,
    width: 520,
    font: regular,
    size: 9.2,
    lineHeight: 13.1,
    maxLines: 3,
  });

  /* ---------------------------------------------------------------------- */
  /* SAVE PDF                                                               */
  /* ---------------------------------------------------------------------- */

  const pdfBytes = await pdfDoc.save({
    useObjectStreams: true,
  });

  const fileName = `${referenceNumber}.pdf`;

  return {
    pdfBytes: Buffer.from(pdfBytes),
    fileName,
    referenceNumber,
    issueDate,
    templateName: template.fileName,
    internDetails: details,
  };
};
