import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { continuationDeliveryFor } from "./continuation-delivery.ts";
import { resolveProjectPath } from "./project-config.ts";
import { computeWorkspaceState, hasValidVerifyReceipt } from "./verify-runner.ts";
import { analyzeChangeLens } from "../wiki/change-lens.ts";
import { checkWiki } from "../wiki/engine.ts";
import type { HarnessHookDecision, HarnessProduct, HarnessSessionInput, StopDisposition, UnknownRecord } from "./contracts.ts";
import type { StopPolicyOptions } from "./stop-policy.ts";

interface GateSessionRecord {
  schemaVersion: 1;
  product: HarnessProduct;
  sessionId: string;
  baselineFingerprint: string;
  baselineCodeFingerprint: string;
  lastBlockedFingerprint: string | null;
  updatedAt: string;
}

type RuntimeHookInput = HarnessSessionInput & { raw?: UnknownRecord };

const safe = (value: string): string => value.replace(/[^a-z0-9_.-]+/gi, "_").slice(0, 120);

function gateRecordPath(root: string, product: HarnessProduct, sessionId: string): string {
  return resolveProjectPath(root, `.lumine/local/gate/${safe(product)}-${safe(sessionId)}.json`, "gate session record");
}

function readGateRecord(root: string, product: HarnessProduct, sessionId: string): GateSessionRecord | null {
  const file = gateRecordPath(root, product, sessionId);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as GateSessionRecord;
    if (parsed && parsed.schemaVersion === 1) return parsed;
  } catch { /* ignore */ }
  return null;
}

function writeGateRecord(root: string, record: GateSessionRecord): void {
  const file = gateRecordPath(root, record.product, record.sessionId);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

function decision(disposition: StopDisposition, fields: Omit<Partial<HarnessHookDecision>, "disposition" | "action"> = {}): HarnessHookDecision {
  const actions: Record<StopDisposition, HarnessHookDecision["action"]> = {
    finish: "allow",
    request_continuation: "continue",
    pause_for_human: "pause",
    reject_completion: "block",
  };
  return { disposition, action: actions[disposition], ...fields };
}

/** Captures the workspace fingerprint at session start / turn start so pure Q&A and unchanged turns pass silently. */
export function recordSessionBaseline(root: string, product: HarnessProduct, sessionId: string): GateSessionRecord {
  const state = computeWorkspaceState(root);
  const existing = readGateRecord(root, product, sessionId);
  const next: GateSessionRecord = {
    schemaVersion: 1,
    product,
    sessionId,
    baselineFingerprint: state.fingerprint,
    baselineCodeFingerprint: state.codeFingerprint,
    lastBlockedFingerprint: existing?.baselineFingerprint === state.fingerprint ? existing.lastBlockedFingerprint : null,
    updatedAt: new Date().toISOString(),
  };
  writeGateRecord(root, next);
  return next;
}

/**
 * Stateless objective stop gate:
 * - Zero WORK_STATUS text ceremony required.
 * - Zero cross-turn session bleed: if no new code/wiki changes occurred since baseline (or workspace is clean), allow silently.
 * - If code changed, require a fresh `./.lumine/cli verify` receipt matching the exact workspace fingerprint, with a 1-shot circuit breaker.
 */
export function evaluateWorkspaceStopGate(input: RuntimeHookInput, options: StopPolicyOptions): HarnessHookDecision {
  const root = options.root;
  const product = input.product;
  const sessionId = input.sessionId || "default";
  const state = computeWorkspaceState(root);
  const record = readGateRecord(root, product, sessionId);

  // 1. Clean workspace or no edits made during this turn/session -> silent allow!
  if (state.changedFiles.length === 0 || (record && state.fingerprint === record.baselineFingerprint)) {
    return decision("finish", { shouldDeliver: false });
  }

  // 2. Only Wiki / Docs changed (no code changes) -> run fast in-process wiki check if Wiki changed.
  if (state.changedCodeFiles.length === 0 || state.codeFingerprint === record?.baselineCodeFingerprint) {
    if (state.changedWikiFiles.length > 0) {
      try {
        const wiki = checkWiki(root);
        if (wiki.status !== "passed") {
          if (record?.lastBlockedFingerprint === state.fingerprint) {
            return decision("pause_for_human", {
              shouldDeliver: false,
              cause: "completion_check",
              message: `Repo Wiki check still reports ${wiki.issues.length} issue(s); pausing for human review.`,
            });
          }
          writeGateRecord(root, {
            schemaVersion: 1,
            product,
            sessionId,
            baselineFingerprint: record?.baselineFingerprint ?? "clean",
            baselineCodeFingerprint: record?.baselineCodeFingerprint ?? "clean",
            lastBlockedFingerprint: state.fingerprint,
            updatedAt: new Date().toISOString(),
          });
          const preview = wiki.issues.slice(0, 5).map((i) => `- [${i.code}] ${i.document ? `${i.document}: ` : ""}${i.message}`).join("\n");
          const autoDeliver = continuationDeliveryFor(product, { disposition: "reject_completion" }) === "automatic";
          return decision("reject_completion", {
            shouldDeliver: autoDeliver,
            cause: "completion_check",
            message: `Repo Wiki edits have ${wiki.issues.length} validation issue(s):\n${preview}\nFix them and verify reviewed pages. Run \`./.lumine/cli wiki sync\` and \`./.lumine/cli verify\` (Windows: node .lumine/wiki.mjs sync and node .lumine/core/workflow-cli.mjs verify).`,
          });
        }
      } catch { /* non-blocking if wiki uninitialized */ }
    }
    return decision("finish", { shouldDeliver: false });
  }

  // 3. Code changed: check custom runCheck override (if supplied) or valid verify receipt.
  if (options.runCheck) {
    const custom = options.runCheck(root);
    if (custom.ok) return decision("finish", { shouldDeliver: false });
    if (record?.lastBlockedFingerprint === state.fingerprint) {
      return decision("pause_for_human", {
        shouldDeliver: false,
        cause: "completion_check",
        message: custom.output || "Verification failed twice on the same workspace state; human review required.",
      });
    }
    writeGateRecord(root, {
      schemaVersion: 1,
      product,
      sessionId,
      baselineFingerprint: record?.baselineFingerprint ?? "clean",
      baselineCodeFingerprint: record?.baselineCodeFingerprint ?? "clean",
      lastBlockedFingerprint: state.fingerprint,
      updatedAt: new Date().toISOString(),
    });
    const autoDeliver = continuationDeliveryFor(product, { disposition: "reject_completion" }) === "automatic";
    return decision("reject_completion", {
      shouldDeliver: autoDeliver,
      cause: "completion_check",
      message: custom.output || "Run `./.lumine/cli verify` (Windows: node .lumine/core/workflow-cli.mjs verify) to verify your code changes before finishing.",
    });
  }

  if (hasValidVerifyReceipt(root, state.fingerprint)) {
    return decision("finish", { shouldDeliver: false });
  }

  // 1-shot circuit breaker: never trap the user/agent in repeated stop loops on the same workspace fingerprint.
  if (record?.lastBlockedFingerprint === state.fingerprint) {
    return decision("pause_for_human", {
      shouldDeliver: false,
      cause: "completion_check",
      message: "Workspace code changes remain unverified after one reminder; stopping automatic retries for human review.",
    });
  }

  writeGateRecord(root, {
    schemaVersion: 1,
    product,
    sessionId,
    baselineFingerprint: record?.baselineFingerprint ?? "clean",
    baselineCodeFingerprint: record?.baselineCodeFingerprint ?? "clean",
    lastBlockedFingerprint: state.fingerprint,
    updatedAt: new Date().toISOString(),
  });

  let impactHint = "";
  try {
    const lens = analyzeChangeLens(root, { range: "working" });
    const needsSync = lens.affectedDocuments;
    if (needsSync.length > 0) {
      impactHint = `\nAffected Repo Wiki page(s) to review: ${needsSync.slice(0, 6).map((d) => d.id).join(", ")}.`;
    }
  } catch { /* optional */ }

  const autoDeliver = continuationDeliveryFor(product, { disposition: "reject_completion" }) === "automatic";
  return decision("reject_completion", {
    shouldDeliver: autoDeliver,
    cause: "completion_check",
    message: `Detected ${state.changedCodeFiles.length} modified code file(s) without a matching verification receipt. Run \`./.lumine/cli verify\` (Windows: node .lumine/core/workflow-cli.mjs verify) to check project health, Wiki links, UI taste, and configured verification commands before finishing.${impactHint}`,
  });
}
