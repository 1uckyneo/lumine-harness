import { createHash } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { observeRuntimeProcess, recordedRuntimeProcess, type RuntimeProcessObservation } from "./runtime-environment.ts";
import { resolveProjectPath } from "./project-config.ts";
import { skillReadObservability } from "./work-status.ts";
import type {
  AdapterCapabilityName,
  AdapterCapabilityResult,
  CapabilityEvidenceLevel,
  CapabilityResult,
  HarnessHookDecision,
  HarnessHookInput,
  HarnessProduct,
  SharedSkill,
  UnknownRecord
} from "./contracts.ts";

export const ADAPTER_CAPABILITIES: readonly AdapterCapabilityName[] = [
  "project_instructions",
  "session_context",
  "skill_discovery",
  "skill_read",
  "pre_mutation_gate",
  "stop_gate",
  "automatic_continuation",
  "session_isolation"
];

const MAX_OBSERVATION_EVENTS = 200;
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ObservationEvent {
  schemaVersion: 1;
  product: HarnessProduct;
  event: HarnessHookInput["event"] | "system_transform";
  sessionIdHash: string;
  cwd: string;
  at: string;
  processRuntime?: RuntimeProcessObservation;
  observations?: AdapterCapabilityName[];
  skill?: Pick<SharedSkill, "name" | "hash"> & { source: string };
  decision?: {
    action: HarnessHookDecision["action"];
    disposition: HarnessHookDecision["disposition"] | null;
    shouldDeliver: boolean | null;
  };
}

interface ObservationStore {
  schemaVersion: 1;
  product: HarnessProduct;
  rootHash: string;
  events: ObservationEvent[];
}

type CapabilitySummary = Record<AdapterCapabilityName, AdapterCapabilityResult>;

interface VerifyRuntimeOptions {
  maxAgeMs?: number;
}

interface AppendVerificationDetails {
  raw?: UnknownRecord;
  observations?: unknown[];
  skill?: SharedSkill | null;
  decision?: HarnessHookDecision | null;
}

export interface RuntimeVerificationResult {
  product: HarnessProduct;
  status: "not_tested" | "failed" | "runtime_observed";
  capabilities?: CapabilitySummary;
  processRuntime?: RuntimeProcessObservation;
  verifiedAt?: string;
  evidence?: string;
  messages?: string[];
}

function safe(value: unknown): string {
  return String(value ?? "").replace(/[^a-z0-9_.-]+/gi, "_").slice(0, 120);
}

function physicalPath(file: string): string {
  try { return realpathSync(file); } catch { return path.resolve(file); }
}

function sha256(value: unknown): string {
  return createHash("sha256").update(String(value)).digest("hex");
}

export function observationFilePath(root: string, product: HarnessProduct): string {
  return resolveProjectPath(root, `.lumine/local/runtime/observations/${safe(product)}.json`, "runtime observation");
}

function readObservationStore(file: string): ObservationStore | null {
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as ObservationStore;
    if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.events)) return parsed;
  } catch { /* ignore corrupted observation */ }
  return null;
}

/** Passive host observation: records every real Hook execution without requiring manual probes. */
export function appendVerificationEvent(
  root: string,
  input: Omit<HarnessHookInput, "event"> & { event: ObservationEvent["event"] },
  details: AppendVerificationDetails = {}
): ObservationEvent {
  if (!input?.product || !input?.sessionId || input.sessionId === "unknown") {
    throw new Error("Runtime evidence requires explicit product and sessionId.");
  }
  const file = observationFilePath(root, input.product);
  mkdirSync(path.dirname(file), { recursive: true });
  const existing = readObservationStore(file);
  const rootHash = sha256(physicalPath(root));
  const events = existing && existing.product === input.product && existing.rootHash === rootHash
    ? [...existing.events]
    : [];
  const relativeCwd = (path.relative(physicalPath(root), physicalPath(input.cwd)) || ".").split(path.sep).join("/");
  const record: ObservationEvent = {
    schemaVersion: 1,
    product: input.product,
    event: input.event,
    sessionIdHash: sha256(input.sessionId),
    cwd: relativeCwd,
    at: new Date().toISOString(),
    processRuntime: observeRuntimeProcess(),
    observations: Array.isArray(details.observations)
      ? [...new Set(details.observations.filter((item): item is AdapterCapabilityName => (
        typeof item === "string" && ADAPTER_CAPABILITIES.includes(item as AdapterCapabilityName)
      )))]
      : undefined,
    skill: details.skill ? { name: details.skill.name, source: details.skill.relativeSource, hash: details.skill.hash } : undefined,
    decision: details.decision ? {
      action: details.decision.action,
      disposition: details.decision.disposition ?? null,
      shouldDeliver: details.decision.shouldDeliver ?? null
    } : undefined
  };
  events.push(record);
  const store: ObservationStore = {
    schemaVersion: 1,
    product: input.product,
    rootHash,
    events: events.slice(-MAX_OBSERVATION_EVENTS)
  };
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return record;
}

export function capabilityDefaults(product: HarnessProduct): CapabilitySummary {
  return Object.fromEntries(ADAPTER_CAPABILITIES.map((capability) => {
    let result: CapabilityResult = "not_tested";
    if (["skill_read", "pre_mutation_gate"].includes(capability) && skillReadObservability(product) === "not_observable") result = "not_observable";
    if (product === "opencode" && ["stop_gate", "automatic_continuation"].includes(capability)) result = "not_applicable";
    const evidenceLevel: CapabilityEvidenceLevel = "official_declared";
    return [capability, { result, evidenceLevel, observedAt: null, evidence: null }];
  })) as CapabilitySummary;
}

function summarizeCapabilities(product: HarnessProduct, events: ObservationEvent[], evidence: string): CapabilitySummary {
  const capabilities = capabilityDefaults(product);
  const observedAt = events.at(-1)?.at ?? null;
  const observations = new Set(events.flatMap((event) => event.observations ?? []).filter((name) =>
    name !== "automatic_continuation" && name !== "session_isolation" &&
    !(skillReadObservability(product) === "not_observable" && ["skill_read", "pre_mutation_gate"].includes(name))
  ));

  if (events.some((event) => ["session_start", "system_transform", "prompt_submit"].includes(event.event))) observations.add("session_context");
  if (events.some((event) => event.skill?.source?.startsWith(".agents/skills/"))) {
    observations.add("skill_discovery");
    if (skillReadObservability(product) === "tool_events") observations.add("skill_read");
  }
  if (events.some((event) => event.event === "stop")) observations.add("stop_gate");

  // Passive events establish neither what triggered a follow-up nor whether state leaked across sessions.
  for (const capability of observations) {
    if (!capabilities[capability] || capabilities[capability].result === "not_applicable") continue;
    capabilities[capability] = { result: "passed", evidenceLevel: "runtime_observed", observedAt, evidence };
  }
  return capabilities;
}

function failedEvidence(product: HarnessProduct, message: string): RuntimeVerificationResult {
  return { product, status: "failed", capabilities: capabilityDefaults(product), messages: [message] };
}

export function verifyRuntimeEvidence(
  root: string,
  product: HarnessProduct,
  options: VerifyRuntimeOptions = {}
): RuntimeVerificationResult {
  const file = observationFilePath(root, product);
  const store = readObservationStore(file);
  if (!store && existsSync(file)) return failedEvidence(product, "无法解析运行观察记录。");
  if (!store || !store.events.length) {
    return {
      product,
      status: "not_tested",
      capabilities: capabilityDefaults(product),
      messages: ["尚未观察到该宿主的真实 Hook 会话事件；从当前根目录启动一次真实会话后将自动记录。"]
    };
  }
  if (store.product !== product || store.rootHash !== sha256(physicalPath(root))) {
    return failedEvidence(product, "运行观察记录属于其他 Agent 产品或其他 Harness 根目录。");
  }
  if (store.events.some((event) => !event || event.schemaVersion !== 1 || event.product !== product ||
      !["session_start", "system_transform", "prompt_submit", "tool_before", "tool_after", "assistant_response", "stop"].includes(event.event) ||
      (event.observations !== undefined && (!Array.isArray(event.observations) ||
        event.observations.some(name => !ADAPTER_CAPABILITIES.includes(name)))) ||
      (event.skill !== undefined && typeof event.skill?.source !== "string") ||
      typeof event.cwd !== "string" || !event.cwd || typeof event.at !== "string" || !Number.isFinite(Date.parse(event.at)) ||
      Date.parse(event.at) > Date.now() + 60_000 || !/^[a-f0-9]{64}$/.test(event.sessionIdHash))) {
    return failedEvidence(product, "无法确认观察记录的产品、会话身份或时间。");
  }
  if (store.events.some((event) => event.cwd.split(/[\\/]/).includes("..") || path.isAbsolute(event.cwd) || path.win32.isAbsolute(event.cwd))) {
    return failedEvidence(product, "观察记录位于当前 Harness 根目录之外。");
  }
  const latestEvent = store.events.at(-1)!;
  const maxAgeMs = Number(options.maxAgeMs ?? DEFAULT_MAX_AGE_MS);
  if (Date.now() - Date.parse(latestEvent.at) > maxAgeMs) {
    return failedEvidence(product, "真实会话观察记录已过期，请在当前根目录重新触发一次会话。");
  }
  const events = store.events.filter(event => Date.now() - Date.parse(event.at) <= maxAgeMs);
  const evidence = path.relative(root, file).replaceAll(path.sep, "/");
  return {
    product,
    status: "runtime_observed",
    verifiedAt: latestEvent.at,
    processRuntime: recordedRuntimeProcess(latestEvent.processRuntime) ?? undefined,
    evidence,
    capabilities: summarizeCapabilities(product, events, evidence),
    messages: ["已记录 Hook 事件。自动续跑和会话隔离仍需独立的行为验证。"]
  };
}
