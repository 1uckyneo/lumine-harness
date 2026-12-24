import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalizeRoot, projectReader } from './reader-assets.ts';
import { listenOnLoopback, validateReaderPort } from './reader-listen.ts';

interface ReaderProbe { alive: boolean; matches: boolean; pid?: number; revision?: string; legacyRootHash?: string }

export type WikiReaderAction = 'start' | 'stop' | 'restart' | 'status';

export interface WikiReaderState {
  schemaVersion: 1;
  pid: number;
  port: number;
  url: string;
  root: string;
  rootHash?: string;
  projectId: string | null;
  startedAt: string;
  logFile: string;
}

export interface WikiReaderResult {
  action: WikiReaderAction;
  running: boolean;
  status: 'started' | 'already-running' | 'stopped' | 'already-stopped' | 'restarted' | 'running' | 'pid-not-owned' | 'unresponsive';
  root: string;
  pid?: number;
  port?: number;
  requestedPort?: number;
  portShifted?: boolean;
  url?: string;
  startedAt?: string;
  logFile?: string;
  reused?: boolean;
  staleCleaned?: boolean;
  stoppedPids?: number[];
  orphansCleaned?: number;
}

interface DiscoveredReaderProcess {
  pid: number;
  port?: number;
  url?: string;
  fromState: boolean;
}

type OwnershipCheck = 'owned' | 'foreign' | 'unknown';

const STATE_REL = '.lumine/local/wiki/reader-server.json';
const LOCK_REL = '.lumine/local/wiki/reader-server.lock.d';
const LOG_REL = '.lumine/local/wiki/reader-server.log';
const DEFAULT_PORT = 4318;
const MAX_PORT_SHIFT = 20;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 12_000;

function computeRootHash(root: string): string {
  return createHash('sha256').update(canonicalizeRoot(root)).digest('hex').slice(0, 16);
}

function readProjectId(root: string): string | null {
  try {
    const markerPath = path.join(root, '.lumine/root.json');
    if (!existsSync(markerPath)) return null;
    const raw = JSON.parse(readFileSync(markerPath, 'utf8')) as { projectId?: unknown };
    return typeof raw.projectId === 'string' && raw.projectId.trim() ? raw.projectId.trim() : null;
  } catch {
    return null;
  }
}

function readState(root: string): WikiReaderState | null {
  const file = path.join(root, STATE_REL);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<WikiReaderState>;
    if (
      parsed?.schemaVersion !== 1
      || typeof parsed.pid !== 'number'
      || !Number.isInteger(parsed.pid)
      || parsed.pid <= 0
      || typeof parsed.port !== 'number'
      || !Number.isInteger(parsed.port) || parsed.port < 1 || parsed.port > 65535
      || parsed.url !== 'http://127.0.0.1:' + parsed.port
      || typeof parsed.root !== 'string'
    ) {
      return null;
    }
    return {
      schemaVersion: 1,
      pid: parsed.pid,
      port: parsed.port,
      url: parsed.url,
      root: parsed.root,
      ...(typeof parsed.rootHash === 'string' && parsed.rootHash ? { rootHash: parsed.rootHash } : {}),
      projectId: typeof parsed.projectId === 'string' ? parsed.projectId : null,
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : new Date().toISOString(),
      logFile: typeof parsed.logFile === 'string' ? parsed.logFile : path.join(root, LOG_REL),
    };
  } catch {
    return null;
  }
}

function writeState(root: string, state: WikiReaderState): void {
  const file = path.join(root, STATE_REL);
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

function removeState(root: string): void {
  const file = path.join(root, STATE_REL);
  if (existsSync(file)) rmSync(file, { force: true });
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withReaderLock<T>(root: string, fn: () => Promise<T>): Promise<T> {
  const lockDir = path.join(root, LOCK_REL);
  const ownerFile = path.join(lockDir, 'owner.json');
  mkdirSync(path.dirname(lockDir), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let acquired = false;

  while (Date.now() < deadline) {
    try {
      mkdirSync(lockDir);
      writeFileSync(ownerFile, `${JSON.stringify({ pid: process.pid, at: Date.now() })}\n`, 'utf8');
      acquired = true;
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code !== 'EEXIST') throw error;
      let stale = false;
      try {
        if (existsSync(ownerFile)) {
          const owner = JSON.parse(readFileSync(ownerFile, 'utf8')) as { pid?: unknown; at?: unknown };
          const ownerPid = typeof owner.pid === 'number' ? owner.pid : -1;
          const ownerAt = typeof owner.at === 'number' ? owner.at : 0;
          if ((ownerPid > 0 && !isProcessAlive(ownerPid)) || (ownerAt > 0 && Date.now() - ownerAt > LOCK_STALE_MS)) {
            stale = true;
          }
        } else {
          const mtimeMs = statSync(lockDir).mtimeMs;
          if (Date.now() - mtimeMs > LOCK_STALE_MS) stale = true;
        }
      } catch {
        // Lock might have just been released; retry.
      }
      if (stale) {
        try { rmSync(lockDir, { recursive: true, force: true }); } catch { /* ignore */ }
        continue;
      }
      await delay(80);
    }
  }

  if (!acquired) throw new Error('READER_LOCK_TIMEOUT');
  try {
    return await fn();
  } finally {
    try { rmSync(lockDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

function parseServeCommand(cmd: string): { isWikiServe: boolean; rootArg?: string; port?: number } {
  const isWikiServe = /(?:^|[\\/])wiki\.(?:mjs|ts)["']?\s+serve(?:\s|$)/.test(cmd);
  if (!isWikiServe) return { isWikiServe: false };
  const rootMatch = /(?:^|\s)--root\s+(?:"([^"]+)"|'([^']+)'|(.+?))(?=\s+--|\s*$)/.exec(cmd);
  const rawRoot = rootMatch?.[1] ?? rootMatch?.[2] ?? rootMatch?.[3];
  const portMatch = /(?:^|\s)--port\s+(\d+)(?=\s|$)/.exec(cmd);
  const parsedPort = portMatch ? Number(portMatch[1]) : undefined;
  return {
    isWikiServe: true,
    ...(rawRoot ? { rootArg: rawRoot.trim() } : {}),
    ...(parsedPort !== undefined && Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? { port: parsedPort } : {}),
  };
}

function rootsMatch(candidateRoot: string, resolvedRoot: string, canonicalRoot: string): boolean {
  const candidateResolved = path.resolve(candidateRoot);
  if (candidateResolved === resolvedRoot || candidateResolved === canonicalRoot) return true;
  return canonicalizeRoot(candidateResolved) === canonicalRoot;
}

function checkProcessOwnership(pid: number, resolvedRoot: string, canonicalRoot: string): OwnershipCheck {
  if (!isProcessAlive(pid)) return 'foreign';
  try {
    // The previous HTTP protocol did not expose a PID. Query this PID only,
    // without interpolating any user-controlled path into a shell command.
    const cmd = process.platform === 'win32'
      ? execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), [
          '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
          '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; (Get-CimInstance Win32_Process -Filter "ProcessId=' + pid + '" -ErrorAction Stop).CommandLine',
        ], { windowsHide: true, encoding: 'utf8', timeout: 5000, stdio: ['ignore','pipe','ignore'] }).trim()
      : execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!cmd) return 'unknown';
    const parsed = parseServeCommand(cmd);
    if (!parsed.isWikiServe) return 'foreign';
    if (!parsed.rootArg) return 'unknown';
    return rootsMatch(parsed.rootArg, resolvedRoot, canonicalRoot) ? 'owned' : 'foreign';
  } catch {
    return 'unknown';
  }
}

function scanOwnedReaderProcesses(resolvedRoot: string, canonicalRoot: string): DiscoveredReaderProcess[] {
  if (process.platform === 'win32') return [];
  try {
    const output = execFileSync('ps', ['-ax', '-o', 'pid=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 8 * 1024 * 1024,
    });
    const discovered: DiscoveredReaderProcess[] = [];
    for (const line of output.split(/\r?\n/)) {
      const match = /^\s*(\d+)\s+(.+)$/.exec(line);
      if (!match) continue;
      const pid = Number(match[1]);
      if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
      const parsed = parseServeCommand(match[2]);
      if (!parsed.isWikiServe || !parsed.rootArg) continue;
      if (!rootsMatch(parsed.rootArg, resolvedRoot, canonicalRoot)) continue;
      discovered.push({
        pid,
        ...(parsed.port ? { port: parsed.port, url: `http://127.0.0.1:${parsed.port}` } : {}),
        fromState: false,
      });
    }
    return discovered;
  } catch {
    return [];
  }
}

async function probeReader(
  url: string,
  expectedRootHash: string,
  expectedProjectId: string | null,
  timeoutMs = 2500
): Promise<ReaderProbe> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${url}/api/config`, { signal: controller.signal, cache: 'no-store', redirect: 'error' });
      if (!response.ok) return { alive: false, matches: false };
      const data = await response.json() as { locale?: unknown; repositories?: unknown; projectId?: unknown; rootHash?: unknown; pid?: unknown; readerRevision?: unknown };
      if (typeof data?.locale !== 'string' || !Array.isArray(data?.repositories)) {
        return { alive: false, matches: false };
      }
      const matches = typeof data.rootHash === 'string' && data.rootHash
        ? data.rootHash === expectedRootHash
        : (expectedProjectId === null || data.projectId === expectedProjectId);
      return { alive: true, matches,
        legacyRootHash: data.pid === undefined && typeof data.rootHash === 'string' ? data.rootHash : undefined,
        pid: typeof data.pid === 'number' && data.rootHash === expectedRootHash ? data.pid : undefined,
        revision: typeof data.readerRevision === 'string' ? data.readerRevision : undefined };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { alive: false, matches: false };
  }
}

async function probeReaderWithRetry(
  url: string,
  expectedRootHash: string,
  expectedProjectId: string | null,
  attempts = 2
): Promise<ReaderProbe> {
  let result: ReaderProbe = { alive: false, matches: false };
  for (let i = 0; i < attempts; i++) {
    result = await probeReader(url, expectedRootHash, expectedProjectId);
    if (result.alive) return result;
    if (i + 1 < attempts) await delay(200);
  }
  return result;
}

async function terminatePid(pid: number, waitMs = 5000): Promise<boolean> {
  if (!isProcessAlive(pid)) return false;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return false;
  }
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline && isProcessAlive(pid)) {
    await delay(80);
  }
  if (isProcessAlive(pid)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ }
    const killDeadline = Date.now() + 1500;
    while (Date.now() < killDeadline && isProcessAlive(pid)) {
      await delay(60);
    }
  }
  return !isProcessAlive(pid);
}

async function probePortAvailable(port: number): Promise<number | null> {
  const server = net.createServer().unref();
  const bound = await listenOnLoopback(server, port);
  if (bound !== null) await new Promise<void>((resolve) => server.close(() => resolve()));
  return bound;
}

async function waitForPortRelease(port: number, waitMs = 2000): Promise<void> {
  if (!Number.isInteger(port) || port <= 0) return;
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    // An explicit stop needs no permission to start a new listener.
    try { if ((await probePortAvailable(port)) !== null) return; }
    catch { return; }
    await delay(60);
  }
}

async function pickPort(requestedPort: number): Promise<number> {
  if (requestedPort === 0) {
    const ephemeral = await probePortAvailable(0);
    if (!ephemeral) throw new Error('READER_PORT_CONFLICT');
    return ephemeral;
  }
  for (let offset = 0; offset <= MAX_PORT_SHIFT; offset++) {
    const candidate = requestedPort + offset;
    if (candidate > 65535) break;
    const bound = await probePortAvailable(candidate);
    if (bound !== null) return bound;
  }
  throw new Error('READER_PORT_CONFLICT');
}

function resolveTsxImport(): string {
  try {
    return import.meta.resolve('tsx');
  } catch {
    return 'tsx';
  }
}

function resolveWikiEntryScript(): { script: string; needsTsx: boolean } {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const mjs = path.resolve(here, '../wiki.mjs');
  if (existsSync(mjs)) return { script: mjs, needsTsx: false };
  const ts = path.resolve(here, '../wiki.ts');
  if (existsSync(ts)) return { script: ts, needsTsx: true };
  throw new Error('READER_ENTRY_NOT_FOUND');
}

async function collectOwnedCandidates(
  resolvedRoot: string,
  canonicalRoot: string,
  rootHash: string,
  projectId: string | null
): Promise<{
  state: WikiReaderState | null;
  stateOwnership: OwnershipCheck | 'dead' | 'none';
  owned: DiscoveredReaderProcess[];
}> {
  const state = readState(resolvedRoot);
  const byPid = new Map<number, DiscoveredReaderProcess>();

  for (const proc of scanOwnedReaderProcesses(resolvedRoot, canonicalRoot)) {
    byPid.set(proc.pid, proc);
  }

  let stateOwnership: OwnershipCheck | 'dead' | 'none' = 'none';
  if (state) {
    if (!isProcessAlive(state.pid)) {
      stateOwnership = 'dead';
    } else if (byPid.has(state.pid)) {
      stateOwnership = 'owned';
      const existing = byPid.get(state.pid)!;
      byPid.set(state.pid, {
        pid: state.pid,
        port: existing.port ?? state.port,
        url: existing.url ?? state.url,
        fromState: true,
      });
    } else {
      const check = checkProcessOwnership(state.pid, resolvedRoot, canonicalRoot);
      if (check === 'owned') {
        stateOwnership = 'owned';
        byPid.set(state.pid, { pid: state.pid, port: state.port, url: state.url, fromState: true });
      } else if (check === 'unknown') {
        const probe = await probeReader(state.url, rootHash, projectId);
        if (probe.alive && probe.matches && probe.pid === state.pid) {
          stateOwnership = 'owned';
          byPid.set(state.pid, { pid: state.pid, port: state.port, url: state.url, fromState: true });
        } else {
          // Preserve the only handle when a live process cannot be identified.
          // Neither status nor stop may claim the service is down in this case.
          throw new Error('READER_OWNERSHIP_UNKNOWN');
        }
      } else {
        stateOwnership = 'foreign';
      }
    }
  }

  // Prefer the state-tracked process first, then remaining owned processes.
  const owned = [...byPid.values()].sort((a, b) => Number(b.fromState) - Number(a.fromState) || a.pid - b.pid);
  return { state, stateOwnership, owned };
}

async function stopOwnedUnlocked(
  resolvedRoot: string,
  canonicalRoot: string,
  rootHash: string,
  projectId: string | null,
  replacementPort?: number
): Promise<WikiReaderResult> {
  const { state, stateOwnership, owned } = await collectOwnedCandidates(resolvedRoot, canonicalRoot, rootHash, projectId);

  if (owned.length === 0) {
    if (!state) {
      return { action: 'stop', running: false, status: 'already-stopped', root: resolvedRoot };
    }
    if (stateOwnership === 'dead') {
      removeState(resolvedRoot);
      return { action: 'stop', running: false, status: 'already-stopped', staleCleaned: true, root: resolvedRoot };
    }
    if (stateOwnership === 'foreign') removeState(resolvedRoot);
    return { action: 'stop', running: false, status: 'pid-not-owned', root: resolvedRoot,
      ...(stateOwnership === 'foreign' ? { staleCleaned: true } : {}) };
  }

  // Never stop a working reader for a replacement we already know cannot bind.
  // The old process normally holds its own port. In that case, also check
  // whether this session can open a loopback listener at all.
  if (replacementPort !== undefined) {
    if (owned.some(proc => proc.port === replacementPort)) {
      if (await probePortAvailable(replacementPort) === null) await pickPort(0);
    } else {
      await pickPort(replacementPort);
    }
  }

  const stoppedPids: number[] = [];
  const releasedPorts = new Set<number>();
  let orphansCleaned = 0;

  for (const proc of owned) {
    if (!await terminatePid(proc.pid, 5000) && isProcessAlive(proc.pid)) throw new Error('READER_STOP_FAILED');
    stoppedPids.push(proc.pid);
    if (!proc.fromState) orphansCleaned += 1;
    if (proc.port) releasedPorts.add(proc.port);
  }

  for (const port of releasedPorts) {
    await waitForPortRelease(port, 2000);
  }

  removeState(resolvedRoot);
  const primary = owned[0];
  return {
    action: 'stop',
    running: false,
    status: 'stopped',
    root: resolvedRoot,
    pid: primary.pid,
    ...(primary.port ? { port: primary.port } : {}),
    ...(primary.url ? { url: primary.url } : {}),
    stoppedPids,
    ...(orphansCleaned > 0 ? { orphansCleaned } : {}),
  };
}

// The worker can still lose the port after the probe or have a different policy.
// Only forward known startup codes, never the contents of a project log.
function failedStart(logFd: number): Error {
  try {
    const tail = Buffer.alloc(2048);
    const offset = Math.max(0, fstatSync(logFd).size - tail.length);
    const bytes = readSync(logFd, tail, 0, tail.length, offset);
    const lastLine = tail.toString('utf8', 0, bytes).trimEnd().split('\n').at(-1);
    const code = lastLine?.match(/^\[(READER_LISTEN_DENIED|READER_LISTEN_FAILED|READER_PORT_CONFLICT)\] /)?.[1];
    if (code) return new Error(code);
  } catch { /* A missing log should not obscure the startup failure. */ }
  return new Error('READER_START_FAILED');
}

async function startUnlocked(
  resolvedRoot: string,
  canonicalRoot: string,
  rootHash: string,
  projectId: string | null,
  options: { port?: number; revision: string }
): Promise<WikiReaderResult> {
  const requestedPort = options.port;
  const { state, stateOwnership, owned } = await collectOwnedCandidates(resolvedRoot, canonicalRoot, rootHash, projectId);
  let orphansCleaned = 0;

  // 1. Check if an already-owned instance is healthy and satisfies the requested port.
  if (owned.length > 0) {
    let healthy: DiscoveredReaderProcess | null = null;
    for (const proc of owned) {
      if (!proc.url || !proc.port) continue;
      const probe = await probeReaderWithRetry(proc.url, rootHash, projectId, 2);
      if (probe.alive && probe.matches && probe.pid === proc.pid && probe.revision === options.revision) {
        healthy = proc;
        break;
      }
    }

    if (healthy && healthy.port && healthy.url && (requestedPort === undefined || requestedPort === 0 || requestedPort === healthy.port)) {
      // Stop any extra redundant orphan processes for THIS same project.
      for (const proc of owned) {
        if (proc.pid === healthy.pid) continue;
        if (!await terminatePid(proc.pid, 5000) && isProcessAlive(proc.pid)) throw new Error('READER_STOP_FAILED');
        orphansCleaned += 1;
      }
      const repairedState: WikiReaderState = {
        schemaVersion: 1,
        pid: healthy.pid,
        port: healthy.port,
        url: healthy.url,
        root: resolvedRoot,
        rootHash,
        projectId,
        startedAt: state && state.pid === healthy.pid ? state.startedAt : new Date().toISOString(),
        logFile: state?.logFile ?? path.join(resolvedRoot, LOG_REL),
      };
      writeState(resolvedRoot, repairedState);
      return {
        action: 'start',
        running: true,
        status: 'already-running',
        reused: true,
        root: resolvedRoot,
        pid: repairedState.pid,
        port: repairedState.port,
        url: repairedState.url,
        startedAt: repairedState.startedAt,
        logFile: repairedState.logFile,
        ...(orphansCleaned > 0 ? { orphansCleaned } : {}),
      };
    }

    // Owned process(es) exist but are unresponsive or on a different port:
    // MUST stop all of them cleanly BEFORE picking a new port (never orphan them!).
    const stopRes = await stopOwnedUnlocked(resolvedRoot, canonicalRoot, rootHash, projectId, requestedPort ?? DEFAULT_PORT);
    orphansCleaned += stopRes.orphansCleaned ?? 0;
  } else if (state && (stateOwnership === 'dead' || stateOwnership === 'foreign')) {
    removeState(resolvedRoot);
  }

  const desiredPort = requestedPort ?? DEFAULT_PORT;
  const chosenPort = await pickPort(desiredPort);
  const { script, needsTsx } = resolveWikiEntryScript();
  const logFile = path.join(resolvedRoot, LOG_REL);
  mkdirSync(path.dirname(logFile), { recursive: true });
  const logFd = openSync(logFile, 'w+');
  const args = [
    ...(needsTsx ? ['--import', resolveTsxImport()] : []),
    script,
    'serve',
    '--root',
    resolvedRoot,
    '--port',
    String(chosenPort),
  ];
  let childPid: number | undefined;
  const url = `http://127.0.0.1:${chosenPort}`;
  try {
    const child = spawn(process.execPath, args, {
      cwd: resolvedRoot,
      windowsHide: true,
      detached: true,
      stdio: ['ignore', logFd, logFd],
    });
    childPid = child.pid;
    child.unref();

    if (!childPid) throw failedStart(logFd);

    const deadline = Date.now() + 10_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (!isProcessAlive(childPid)) break;
      const probe = await probeReader(url, rootHash, projectId, 1500);
      if (probe.alive && probe.matches && probe.pid === childPid && probe.revision === options.revision) {
        ready = true;
        break;
      }
      await delay(100);
    }

    if (!ready) {
      // Unconditionally clean up the child we just spawned so failed starts never leak orphan ports.
      await terminatePid(childPid, 2500);
      throw failedStart(logFd);
    }
  } finally {
    closeSync(logFd);
  }

  const startedAt = new Date().toISOString();
  const nextState: WikiReaderState = {
    schemaVersion: 1,
    pid: childPid,
    port: chosenPort,
    url,
    root: resolvedRoot,
    rootHash,
    projectId,
    startedAt,
    logFile,
  };
  writeState(resolvedRoot, nextState);

  return {
    action: 'start',
    running: true,
    status: 'started',
    reused: false,
    root: resolvedRoot,
    pid: childPid,
    port: chosenPort,
    requestedPort: desiredPort,
    portShifted: desiredPort > 0 && chosenPort !== desiredPort,
    url,
    startedAt,
    logFile,
    ...(orphansCleaned > 0 ? { orphansCleaned } : {}),
  };
}

export async function manageWikiReader(
  root: string,
  action: WikiReaderAction,
  options: { port?: number } = {}
): Promise<WikiReaderResult> {
  if (!['start', 'stop', 'restart', 'status'].includes(action)) {
    throw new Error('READER_ACTION_INVALID');
  }
  const resolvedRoot = path.resolve(root);
  const canonicalRoot = canonicalizeRoot(resolvedRoot);
  const rootHash = computeRootHash(resolvedRoot);
  const projectId = readProjectId(resolvedRoot);
  const requestedPort = options.port;
  if (requestedPort !== undefined) validateReaderPort(requestedPort);

  if (action === 'status') {
    const { state, stateOwnership, owned } = await collectOwnedCandidates(resolvedRoot, canonicalRoot, rootHash, projectId);
    if (owned.length === 0) {
      if (state && (stateOwnership === 'dead' || stateOwnership === 'foreign')) {
        removeState(resolvedRoot);
        return { action: 'status', running: false, status: 'stopped', staleCleaned: true, root: resolvedRoot };
      }
      return { action: 'status', running: false, status: 'stopped', root: resolvedRoot };
    }

    for (const proc of owned) {
      if (!proc.url || !proc.port) continue;
      const probe = await probeReaderWithRetry(proc.url, rootHash, projectId, 2);
      // Windows v4.4 used the shell's path spelling, which may contain 8.3 aliases.
      // Only use that hash for reporting status after the OS confirmed this PID and root.
      const legacy = process.platform === 'win32' && proc.fromState && state?.pid === proc.pid &&
        !!probe.legacyRootHash && state.rootHash === probe.legacyRootHash && rootsMatch(state.root, resolvedRoot, canonicalRoot);
      if (probe.alive && (probe.matches || legacy)) {
        const activeState: WikiReaderState = {
          schemaVersion: 1,
          pid: proc.pid,
          port: proc.port,
          url: proc.url,
          root: resolvedRoot,
          rootHash,
          projectId,
          startedAt: state && state.pid === proc.pid ? state.startedAt : new Date().toISOString(),
          logFile: state?.logFile ?? path.join(resolvedRoot, LOG_REL),
        };
        if (!state || state.pid !== proc.pid) writeState(resolvedRoot, activeState);
        return {
          action: 'status',
          running: true,
          status: 'running',
          root: resolvedRoot,
          pid: activeState.pid,
          port: activeState.port,
          url: activeState.url,
          startedAt: activeState.startedAt,
          logFile: activeState.logFile,
        };
      }
    }

    // Owned process is still alive but unresponsive — preserve state so restart/stop can clean it up cleanly!
    const primary = owned[0];
    return {
      action: 'status',
      running: false,
      status: 'unresponsive',
      root: resolvedRoot,
      pid: primary.pid,
      ...(primary.port ? { port: primary.port } : {}),
      ...(primary.url ? { url: primary.url } : {}),
    };
  }

  return withReaderLock(resolvedRoot, async () => {
    if (action === 'stop') {
      return stopOwnedUnlocked(resolvedRoot, canonicalRoot, rootHash, projectId);
    }

    // Validate before reusing a daemon or stopping a working installation.
    const { revision } = projectReader(resolvedRoot);
    if (action === 'restart') {
      const { state, owned } = await collectOwnedCandidates(resolvedRoot, canonicalRoot, rootHash, projectId);
      const targetPort = requestedPort ?? state?.port ?? owned[0]?.port ?? DEFAULT_PORT;
      const stopRes = await stopOwnedUnlocked(resolvedRoot, canonicalRoot, rootHash, projectId, targetPort);
      const started = await startUnlocked(resolvedRoot, canonicalRoot, rootHash, projectId, {
        port: targetPort,
        revision,
      });
      return {
        ...started,
        action: 'restart',
        status: 'restarted',
        ...(stopRes.stoppedPids?.length ? { stoppedPids: stopRes.stoppedPids } : {}),
        ...((stopRes.orphansCleaned ?? 0) + (started.orphansCleaned ?? 0) > 0
          ? { orphansCleaned: (stopRes.orphansCleaned ?? 0) + (started.orphansCleaned ?? 0) }
          : {}),
      };
    }

    return startUnlocked(resolvedRoot, canonicalRoot, rootHash, projectId, {
      port: requestedPort,
      revision,
    });
  });
}
