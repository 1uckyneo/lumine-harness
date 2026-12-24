export type HarnessProduct =
  | "codex"
  | "antigravity"
  | "trae"
  | "qoder"
  | "opencode"
  | "deepseek-harness";

export type HarnessHookEvent =
  | "session_start"
  | "prompt_submit"
  | "tool_before"
  | "tool_after"
  | "assistant_response"
  | "stop";

export interface HarnessSessionInput {
  product: HarnessProduct;
  sessionId: string | null;
  cwd: string;
  workspaceRoots?: string[];
  lastAssistantMessage?: string | null;
  loopCount?: number;
  stopHookActive?: boolean;
  sessionMode?: string | null;
  eventId?: string | null;
  userInitiated?: boolean;
}

export interface HarnessHookInput extends HarnessSessionInput {
  event: HarnessHookEvent;
}

export type UnknownRecord = Record<string, unknown>;

export interface NormalizedHarnessHookInput extends HarnessHookInput {
  raw: UnknownRecord;
}

export type StopDisposition =
  | "finish"
  | "request_continuation"
  | "pause_for_human"
  | "reject_completion";

export type ContinuationDelivery = "automatic" | "manual_required" | "unsupported";

export interface HarnessHookDecision {
  disposition: StopDisposition;
  /** Host-neutral summary of the decision; adapters use disposition and shouldDeliver. */
  action: "allow" | "continue" | "pause" | "block";
  message?: string;
  cause?: "continue" | "completion_check";
  shouldDeliver?: boolean;
}

export interface SharedSkill {
  name: string;
  description: string;
  file: string;
  relativeSource: string;
  hash: string;
  keywords?: string[];
}

export interface SkillCatalogDiagnostic {
  file: string;
  code: "invalid-skill" | "duplicate-skill-name";
  message: string;
}

export type SkillReadObservability = "tool_events" | "not_observable";

export interface ExpectedSkill {
  name: string;
  path: string;
  reason: string | null;
  /** False means no observed read; it does not assert that the Agent did not read. */
  read: boolean;
  readObservability?: SkillReadObservability;
  readAt?: string | null;
  contentHash?: string;
}

export interface UsedSkill {
  name: string;
  source: string;
  readAt: string;
  contentHash?: string;
}

export interface SessionState extends UnknownRecord {
  schemaVersion?: 3;
  product: HarnessProduct;
  sessionId: string;
  updatedAt: string;
  cwd?: string;
  startedAt?: string;
  resumedAt?: string;
  sessionMode?: string | null;
  expectedPhase?: string | null;
  expectedSkill?: string | null;
  expectedSkillPath?: string | null;
  expectedSkillRead?: boolean;
  expectedSkillReadAt?: string | null;
  expectedSkills?: ExpectedSkill[];
  selectedSkills?: string[];
  skillCandidates?: Array<{ name: string; path: string; reason: string }>;
  skillSelectionDiagnostics?: Array<{ name: string; code: "unknown-skill" }>;
  usedSkills?: UsedSkill[];
}

export type SessionStatePatch = Partial<SessionState> & UnknownRecord;

export type SkillDiscoveryMode = "native" | "native-with-toggle" | "adapter-routed" | "unsupported";
export type CapabilityEvidenceLevel = "official_declared" | "repository_checked" | "runtime_observed" | "behavior_verified";
export type CapabilityResult = "passed" | "needs_setup" | "not_tested" | "not_observable" | "not_applicable" | "failed";
export type AdapterCapabilityName =
  | "project_instructions"
  | "session_context"
  | "skill_discovery"
  | "skill_read"
  | "pre_mutation_gate"
  | "stop_gate"
  | "automatic_continuation"
  | "session_isolation";

export interface AdapterCapabilityResult {
  result: CapabilityResult;
  evidenceLevel: CapabilityEvidenceLevel;
  observedAt?: string | null;
  evidence?: string | null;
}

export type AdapterReadiness = "ready" | "setup_required" | "trial_only" | "connection_error";

export interface AdapterSetupAction {
  id: string;
  title: string;
  steps: string[];
  successSignal: string;
  reloadRequired: boolean;
  satisfiedBy?: AdapterCapabilityName[];
}

export interface HarnessAdapterCapability {
  repositoryTestedBridgeVersion?: string;
  implementation: "available" | "unsupported";
  setup: string;
  setupActions?: AdapterSetupAction[];
  limitations?: string[];
  skills: { mode: SkillDiscoveryMode; implicitDiscovery?: "best-effort" };
  capabilities: Partial<Record<AdapterCapabilityName, AdapterCapabilityResult>>;
  continuation?: { delivery: ContinuationDelivery; maxConsecutive?: number | null };
  maturity: "full" | "partial" | "developer-preview";
  failMode: "open" | "closed";
}
