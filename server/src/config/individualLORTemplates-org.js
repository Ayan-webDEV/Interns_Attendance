import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);

// server/src/config -> server/
const serverDirectory = path.resolve(currentDirectory, "../../");

export const INDIVIDUAL_LOR_TEMPLATE_DIRECTORY = path.join(
  serverDirectory,
  "templates",
);

export const INDIVIDUAL_LOR_TEMPLATES = [
  {
    id: "template-1",
    name: "LOR_Template_1.pdf",
    fileName: "LOR_Template_1.pdf",
    templateName: "LOR_Template_1.pdf",
    label: "Template 1",
    path: path.join(
      INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
      "LOR_Template_1.pdf",
    ),
  },
  {
    id: "template-2",
    name: "LOR_Template_2.pdf",
    fileName: "LOR_Template_2.pdf",
    templateName: "LOR_Template_2.pdf",
    label: "Template 2",
    path: path.join(
      INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
      "LOR_Template_2.pdf",
    ),
  },
  {
    id: "template-3",
    name: "LOR_Template_3.pdf",
    fileName: "LOR_Template_3.pdf",
    templateName: "LOR_Template_3.pdf",
    label: "Template 3",
    path: path.join(
      INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
      "LOR_Template_3.pdf",
    ),
  },
  {
    id: "template-4",
    name: "LOR_Template_4.pdf",
    fileName: "LOR_Template_4.pdf",
    templateName: "LOR_Template_4.pdf",
    label: "Template 4",
    path: path.join(
      INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
      "LOR_Template_4.pdf",
    ),
  },
];

/**
 * Find one template by its exact PDF filename.
 */
export const getIndividualLorTemplateByName = (templateName) => {
  const normalizedName = String(templateName ?? "").trim();

  return (
    INDIVIDUAL_LOR_TEMPLATES.find(
      (template) =>
        template.name === normalizedName ||
        template.fileName === normalizedName ||
        template.templateName === normalizedName,
    ) || null
  );
};

/**
 * Select a random template from the configured four templates.
 */
export const getRandomIndividualLorTemplate = () => {
  const availableTemplates = INDIVIDUAL_LOR_TEMPLATES;

  if (!availableTemplates.length) {
    throw new Error("No individual LOR templates are configured.");
  }

  const randomIndex = Math.floor(
    Math.random() * availableTemplates.length,
  );

  return availableTemplates[randomIndex];
};

/**
 * Validate that all configured PDF templates exist.
 * Call this during deployment checks or server startup if required.
 */
export const validateIndividualLorTemplates = () => {
  const missingTemplates = INDIVIDUAL_LOR_TEMPLATES.filter(
    (template) => !fs.existsSync(template.path),
  );

  if (missingTemplates.length > 0) {
    const missingNames = missingTemplates
      .map((template) => template.fileName)
      .join(", ");

    throw new Error(
      `Missing individual LOR template files: ${missingNames}. ` +
        `Expected directory: ${INDIVIDUAL_LOR_TEMPLATE_DIRECTORY}`,
    );
  }

  return {
    valid: true,
    count: INDIVIDUAL_LOR_TEMPLATES.length,
    directory: INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
    templates: INDIVIDUAL_LOR_TEMPLATES,
  };
};