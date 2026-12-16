import { createHash } from "node:crypto";
import { parse as parseYaml } from "../vendor/yaml.ts";

export interface ContractIssue {
  code: string;
  severity?: "error" | "warning";
  message: string;
  path?: string;
  line?: number;
  remediation: string;
}

export function contentHash(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

export function parseDocumentMetadata(source: string): Record<string, string | string[]> {
  if (!/^---\r?\n/.test(source) || /^---\r?\n---(?:\r?\n|$)/.test(source)) return {};
  const block = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (block === undefined) throw new Error("DOCUMENT_METADATA_INVALID: frontmatter closing delimiter is missing");
  if (!block.trim()) return {};
  let metadata: unknown;
  try {
    metadata = parseYaml(block, { maxAliasCount: 0, uniqueKeys: true, prettyErrors: false });
  } catch (error) {
    throw new Error(`DOCUMENT_METADATA_INVALID: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new Error("DOCUMENT_METADATA_INVALID: frontmatter must be a mapping");
  }
  const scalar = (value: unknown): value is string | number | boolean => ["string", "number", "boolean"].includes(typeof value);
  const entries: [string, string | string[]][] = [];
  for (const [key, value] of Object.entries(metadata)) {
    if (scalar(value)) entries.push([key, String(value)]);
    else if (value === null) entries.push([key, []]);
    else if (Array.isArray(value) && value.every(scalar)) entries.push([key, value.map(String)]);
  }
  return Object.fromEntries(entries);
}
