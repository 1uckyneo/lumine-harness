import type { HarnessProduct } from "./contracts.ts";

export const HARNESS_PRODUCTS = [
  "codex",
  "antigravity",
  "trae",
  "qoder",
  "opencode",
  "deepseek-harness"
] as const satisfies readonly HarnessProduct[];

export const HARNESS_PRODUCT_SET: ReadonlySet<string> = new Set<string>(HARNESS_PRODUCTS);

export function isHarnessProduct(value: unknown): value is HarnessProduct {
  return typeof value === "string" && HARNESS_PRODUCT_SET.has(value);
}

export interface RootAdapterEntry {
  target: string;
  asset: string;
}

/**
 * Installer-owned root files for repository-configured adapters.
 * Containing directories may also hold user settings and must never be retired recursively.
 */
export const ROOT_ADAPTER_ENTRIES: Readonly<Partial<Record<HarnessProduct, RootAdapterEntry>>> = Object.freeze({
  codex: { target: ".codex/hooks.json", asset: "codex/hooks.json" },
  antigravity: { target: ".agents/hooks.json", asset: "antigravity/hooks.json" },
  trae: { target: ".trae/hooks.json", asset: "trae/hooks.json" },
  qoder: { target: ".qoder/settings.json", asset: "qoder/settings.json" },
  opencode: { target: ".opencode/plugins/harness.js", asset: "opencode/plugins/harness.mjs" }
});

export const AI_WORKFLOW_SURFACES: readonly string[] = Object.freeze([
  "AGENTS.md",
  ".agents/skills",
  ".lumine",
  ...Object.values(ROOT_ADAPTER_ENTRIES)
    .filter((entry): entry is RootAdapterEntry => Boolean(entry))
    .map((entry) => entry.target)
]);
