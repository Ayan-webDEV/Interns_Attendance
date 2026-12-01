import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const serverDirectory = path.resolve(currentDirectory, "../../");

export const INDIVIDUAL_LOR_TEMPLATE_DIRECTORY = path.join(
  serverDirectory,
  "templates",
);

// One approved individual LOR design is now used for every new record.
const BASE_TEMPLATE = {
  id: "base-v1",
  name: "Base_v1.pdf",
  fileName: "Base_v1.pdf",
  templateName: "Base_v1.pdf",
  label: "VELOOP Premium",
  path: path.join(INDIVIDUAL_LOR_TEMPLATE_DIRECTORY, "Base_v1.pdf"),
};

export const INDIVIDUAL_LOR_TEMPLATES = [BASE_TEMPLATE];

/**
 * Resolve the new Base_v1 template. Older stored template names are mapped
 * to Base_v1 to keep previously prepared LOR records downloadable.
 */
export const getIndividualLorTemplateByName = (templateName) => {
  const normalizedName = String(templateName ?? "").trim();

  if (!normalizedName || normalizedName === BASE_TEMPLATE.name) {
    return BASE_TEMPLATE;
  }

  if (/^LOR_Template_[1-4]\.pdf$/i.test(normalizedName)) {
    return BASE_TEMPLATE;
  }

  return null;
};

/** Always return the only approved individual LOR template. */
export const getRandomIndividualLorTemplate = () => BASE_TEMPLATE;

/** Validate that the approved PDF exists on the server. */
export const validateIndividualLorTemplates = () => {
  if (!fs.existsSync(BASE_TEMPLATE.path)) {
    throw new Error(
      `Missing individual LOR template: ${BASE_TEMPLATE.fileName}. ` +
        `Expected directory: ${INDIVIDUAL_LOR_TEMPLATE_DIRECTORY}`,
    );
  }

  return {
    valid: true,
    count: 1,
    directory: INDIVIDUAL_LOR_TEMPLATE_DIRECTORY,
    templates: INDIVIDUAL_LOR_TEMPLATES,
  };
};
