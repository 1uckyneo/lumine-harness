import { execFileSync } from "node:child_process";

export interface ChangedWorkspaceFile {
  repoId: string;
  path: string;
  status: "added" | "modified" | "deleted";
}

const IGNORED_PREFIX = /^(?:\.lumine\/local\/|\.lumine-migrations\/|\.playwright-cli\/|\.pnpm-store\/|output\/|node_modules\/|plugins\/lumine-harness\/skills\/|skills\/lumine-harness\/assets\/(?:harness|wiki-reader)\/)/;

export function runGit(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000, maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return null;
  }
}

// Porcelain paths are always relative to the Git root, even for a registered subdirectory.
export function gitPrefix(cwd: string): string | null {
  const output = runGit(cwd, ["rev-parse", "--is-inside-work-tree", "--show-prefix"]);
  return output?.startsWith("true\n") ? output.slice(5).replace(/\n$/, "") : null;
}

/** Git -z preserves whitespace, literal arrows and non-ASCII names. A move affects both watch scopes. */
export function parseGitChanges(output: string, repoId: string, format: "status" | "diff", prefix = ""): ChangedWorkspaceFile[] {
  const fields = output.split("\0");
  const files: ChangedWorkspaceFile[] = [];
  const add = (file: string, status: ChangedWorkspaceFile["status"]) => {
    if (!file?.startsWith(prefix)) return;
    const relative = file.slice(prefix.length);
    if (relative && !IGNORED_PREFIX.test(relative)) files.push({ repoId, path: relative, status });
  };
  for (let i = 0; i < fields.length && fields[i]; i++) {
    const header = fields[i];
    const code = format === "status" ? header.slice(0, 2) : header;
    const first = format === "status" ? header.slice(3) : fields[++i];
    if (/[RC]/.test(code)) {
      const second = fields[++i];
      // status -z emits destination first, diff --name-status -z emits source first.
      const [from, to] = format === "status" ? [second, first] : [first, second];
      if (code.includes("R")) add(from, "deleted");
      add(to, code.endsWith("D") ? "deleted" : "added");
    } else {
      add(first, code.includes("D") ? "deleted" : code === "??" || code.includes("A") ? "added" : "modified");
    }
  }
  return files;
}

export function workingChanges(cwd: string, repoId: string, prefix: string): ChangedWorkspaceFile[] | null {
  const output = runGit(cwd, ["status", "--porcelain=v1", "-z", "-uall", "--", "."]);
  return output === null ? null : parseGitChanges(output, repoId, "status", prefix);
}
