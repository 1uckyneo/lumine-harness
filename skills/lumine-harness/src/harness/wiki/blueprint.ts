import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadProjectConfig } from '../core/project-config.ts';
import { parse as parseYaml } from '../vendor/yaml.ts';
import { containedPath, readJson, repositoryRoot, walkFiles, wikiConfig } from './files.ts';
import { parseViewBlock, viewFences } from './view-blocks.ts';
import type {
  BlueprintModuleEntry,
  BlueprintPillarEntry,
  BlueprintScriptEntry,
  BlueprintStackEntry,
  KnowledgeDocument,
  NavigationGroupId,
  WikiBlueprint,
  WikiPillar
} from './types.ts';

interface PillarDescriptor {
  id: WikiPillar;
  group: NavigationGroupId;
  title: [string, string];
  question: [string, string];
  recommendedBlocks: string[];
  suggestion: [string, string];
}

export const PILLAR_CATALOG: readonly PillarDescriptor[] = [
  {
    id: 'overview',
    group: 'understand',
    title: ['项目概览与导读地图', 'Project Overview & Reading Map'],
    question: ['项目解决什么问题、服务哪些角色、系统边界在哪、从哪篇开始读？', 'What problem does this project solve, who does it serve, what are its boundaries, and where should readers start?'],
    recommendedBlocks: ['mermaid', 'callout'],
    suggestion: ['创建或补全首页概览页，明确项目定位、角色边界、系统上下文图与按角色导读路径。', 'Add or enrich the overview page with purpose, system boundaries, context diagram, and role-based reading paths.']
  },
  {
    id: 'structure',
    group: 'understand',
    title: ['仓库结构与模块依赖', 'Repository Structure & Module Topology'],
    question: ['各目录/子仓分别负责什么？入口在哪？模块如何依赖？哪些是生成产物禁改区？', 'What does each directory/package own, where are the entrypoints, how do modules depend on each other, and which paths are generated?'],
    recommendedBlocks: ['mermaid', 'codemap', 'callout'],
    suggestion: ['补充仓库目录与模块拓扑页：列出目录职责、关键入口 codemap、模块依赖图与生成产物边界 callout。', 'Add a repository structure & module topology page covering directory ownership, entrypoint codemap, dependency graph, and generated-file boundaries.']
  },
  {
    id: 'tech-stack',
    group: 'understand',
    title: ['技术栈与依赖', 'Tech Stack & Dependencies'],
    question: ['各模块实际使用哪些技术？在哪里核对版本、调用位置和定制行为？', 'Which languages, runtime versions, frameworks, and libraries power this repo, and how are they customized?'],
    recommendedBlocks: ['comparison', 'decision'],
    suggestion: ['从入口追到调用方和配置。分清清单声明、锁定版本和实测环境，说明模块职责与定制点。', 'Trace entry points, calls and configuration. Distinguish declarations, locked versions and observed environments. Describe each component’s role and customizations.']
  },
  {
    id: 'architecture',
    group: 'understand',
    title: ['系统架构与调用链', 'System Architecture & Core Mechanisms'],
    question: ['一个请求或任务如何从入口走到结果？鉴权、状态、异步、Hook、缓存等横切机制如何运作？', 'How do core requests/workflows flow end to end, and how do cross-cutting mechanisms operate?'],
    recommendedBlocks: ['mermaid', 'steps', 'codemap', 'decision', 'callout'],
    suggestion: ['补充系统架构与调用链页：绘制端到端链路图（配 steps 联动）、分层 codemap（带 symbol）与关键不变量 callout。', 'Add architecture pages with end-to-end Mermaid diagrams, layered symbol-anchored codemaps, design decisions, and invariants.']
  },
  {
    id: 'features',
    group: 'understand',
    title: ['产品功能与用户旅程', 'Product Features & User Journeys'],
    question: ['用户可以完成哪些任务？不同角色权限与状态如何流转？对应哪段前后端代码？', 'What can users do, under which conditions, and where is the behavior implemented?'],
    recommendedBlocks: ['mermaid', 'comparison', 'codemap', 'callout'],
    suggestion: ['说明产品功能与使用流程：用角色/状态矩阵（comparison）、业务流程图与功能到代码的 codemap 串起业务与源码。', 'Document features and user journeys with role/state comparison matrices, workflow diagrams, and feature-to-code codemaps.']
  },
  {
    id: 'data-model',
    group: 'reference',
    title: ['数据模型与状态持久化', 'Data Model & State Persistence'],
    question: ['数据写到哪里？记录与文件如何关联？哪些数据可重建，哪些需要一起恢复？', 'Where is data written? How do records refer to files? What can be rebuilt and what needs to be restored together?'],
    recommendedBlocks: ['mermaid', 'codemap', 'callout'],
    suggestion: ['沿读写、授权和清理路径核对数据关系、事务与锁。涉及外部存储或持久卷时，说明迁移、备份和恢复条件。', 'Trace reads, writes, access checks and cleanup. Explain transaction boundaries, locks and what to migrate, back up and restore for each persistent store.']
  },
  {
    id: 'interfaces',
    group: 'reference',
    title: ['接口契约与外部集成', 'Interfaces, Contracts & Integrations'],
    question: ['对外暴露哪些 HTTP/RPC/CLI/Hook/MCP/SDK 契约？鉴权与错误码怎么约定？依赖哪些外部服务？', 'What HTTP/RPC/CLI/Hook/MCP/SDK interfaces are exposed, how are auth and errors handled, and what external systems are integrated?'],
    recommendedBlocks: ['codemap', 'comparison', 'callout'],
    suggestion: ['补充接口契约与外部集成页：按协议分类给出入口 codemap、鉴权/错误码 comparison 矩阵与外部调用降级边界。', 'Add an interfaces & integrations page with endpoint/command codemaps, auth/error contracts, and external integration boundaries.']
  },
  {
    id: 'decisions',
    group: 'reference',
    title: ['架构决策与领域语言', 'Architecture Decisions & Domain Glossary'],
    question: ['历史上做了哪些反直觉但有意为之的设计取舍？有哪些已知限制？专有名词如何定义？', 'What key architecture trade-offs (ADRs), known limitations, and ubiquitous domain terms govern this project?'],
    recommendedBlocks: ['decision', 'term', 'callout'],
    suggestion: ['在架构页或专门的 ADR/术语页沉淀 decision 卡片（区分 documented 与 inferred）、已知限制 callout 与核心术语 term。', 'Capture key ADRs as decision blocks (distinguishing documented vs inferred rationale), known limitations, and domain terms.']
  },
  {
    id: 'operations',
    group: 'operate',
    title: ['开发上手、配置、排障与规范', 'Dev Setup, Config, Runbook & Standards'],
    question: ['新人怎么本地启动、测试、构建与发布？必须配哪些环境变量？常见故障如何排查？改代码有什么工程红线？', 'How do developers set up, configure, test, build, deploy, troubleshoot failures, and follow engineering standards?'],
    recommendedBlocks: ['comparison', 'code', 'callout'],
    suggestion: ['补充开发运行与排障手册：核实本地启动/测试/发布命令、配置与环境变量字典、常见故障排查矩阵及工程规范。', 'Add operations/runbook guidance covering verified setup/test/release commands, config/env dictionary, troubleshooting matrix, and standards.']
  }
];

const CODE_EXTENSIONS: Record<string, string> = {
  '.ts': 'TypeScript', '.tsx': 'TypeScript', '.mts': 'TypeScript', '.cts': 'TypeScript',
  '.js': 'JavaScript', '.jsx': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript',
  '.vue': 'Vue', '.svelte': 'Svelte',
  '.go': 'Go', '.py': 'Python', '.rs': 'Rust',
  '.java': 'Java', '.kt': 'Kotlin', '.cs': 'C#',
  '.rb': 'Ruby', '.php': 'PHP', '.swift': 'Swift',
  '.c': 'C', '.cpp': 'C++', '.cc': 'C++', '.h': 'C/C++',
  '.sql': 'SQL', '.sh': 'Shell', '.bash': 'Shell', '.zsh': 'Shell',
  '.css': 'CSS', '.scss': 'SCSS', '.less': 'LESS', '.html': 'HTML'
};

const KNOWN_NODE_PACKAGES: Record<string, BlueprintStackEntry['category']> = {
  react: 'framework', 'react-dom': 'framework', next: 'framework', vue: 'framework', nuxt: 'framework',
  svelte: 'framework', '@sveltejs/kit': 'framework', angular: 'framework', '@angular/core': 'framework',
  express: 'framework', fastify: 'framework', '@nestjs/core': 'framework', koa: 'framework', hono: 'framework',
  electron: 'framework', preact: 'framework',
  'element-plus': 'library', antd: 'library', 'ant-design-vue': 'library', pinia: 'library',
  'vue-router': 'library', 'react-router': 'library', 'react-router-dom': 'library',
  tailwindcss: 'library', unocss: 'library', axios: 'library', zod: 'library',
  mermaid: 'library', shiki: 'library', 'react-aria-components': 'library', 'lucide-react': 'library',
  prisma: 'database', '@prisma/client': 'database', 'drizzle-orm': 'database', typeorm: 'database',
  mongoose: 'database', sequelize: 'database', pg: 'database', mysql2: 'database', 'better-sqlite3': 'database', ioredis: 'database', redis: 'database',
  typescript: 'tooling', vite: 'tooling', webpack: 'tooling', vitest: 'tooling', jest: 'tooling',
  playwright: 'tooling', '@playwright/test': 'tooling', esbuild: 'tooling', tsx: 'tooling', tsdown: 'tooling',
  eslint: 'tooling', biome: 'tooling', '@biomejs/biome': 'tooling', turbo: 'tooling'
};

const KNOWN_GO_PACKAGES: [RegExp, string, BlueprintStackEntry['category']][] = [
  [/github\.com\/gin-gonic\/gin\b/, 'Gin', 'framework'],
  [/github\.com\/labstack\/echo\b/, 'Echo', 'framework'],
  [/github\.com\/gofiber\/fiber\b/, 'Fiber', 'framework'],
  [/github\.com\/go-chi\/chi\b/, 'Chi', 'framework'],
  [/gorm\.io\/gorm\b/, 'GORM', 'database'],
  [/entgo\.io\/ent\b/, 'Ent', 'database'],
  [/github\.com\/redis\/go-redis\b/, 'go-redis', 'database'],
  [/github\.com\/spf13\/viper\b/, 'Viper', 'library'],
  [/github\.com\/spf13\/cobra\b/, 'Cobra', 'framework'],
  [/github\.com\/casbin\/casbin\b/, 'Casbin', 'library'],
  [/go\.uber\.org\/zap\b/, 'Zap', 'library'],
  [/github\.com\/golang-jwt\/jwt\b/, 'golang-jwt', 'library'],
  [/github\.com\/swaggo\/swag\b/, 'Swaggo', 'tooling'],
  [/google\.golang\.org\/grpc\b/, 'gRPC', 'framework']
];

const KNOWN_PY_PACKAGES: [RegExp, string, BlueprintStackEntry['category']][] = [
  [/^fastapi\b/i, 'FastAPI', 'framework'],
  [/^django\b/i, 'Django', 'framework'],
  [/^flask\b/i, 'Flask', 'framework'],
  [/^sqlalchemy\b/i, 'SQLAlchemy', 'database'],
  [/^alembic\b/i, 'Alembic', 'database'],
  [/^pydantic\b/i, 'Pydantic', 'library'],
  [/^celery\b/i, 'Celery', 'library'],
  [/^pytest\b/i, 'pytest', 'tooling'],
  [/^uvicorn\b/i, 'Uvicorn', 'runtime'],
  [/^torch\b/i, 'PyTorch', 'framework']
];

const KNOWN_RUST_PACKAGES: [RegExp, string, BlueprintStackEntry['category']][] = [
  [/^axum\b/, 'Axum', 'framework'],
  [/^actix-web\b/, 'Actix Web', 'framework'],
  [/^tokio\b/, 'Tokio', 'runtime'],
  [/^serde\b/, 'Serde', 'library'],
  [/^sqlx\b/, 'SQLx', 'database'],
  [/^diesel\b/, 'Diesel', 'database'],
  [/^clap\b/, 'Clap', 'framework']
];

const CONTAINER_DIRS = new Set(['src', 'server', 'web', 'frontend', 'backend', 'packages', 'apps', 'skills', 'plugins', 'services', 'modules', 'internal', 'pkg', 'cmd', 'lib', 'api']);
const GENERATED_DIR_PATTERN = /(?:^|\/)(?:generated|__generated__|build|out|vendor|storybook-static)(?:\/|$)/i;
const ENTRYPOINT_PATTERN = /(?:^|\/)(?:main|index|app|server|cli|router|routes|bootstrap|init|SKILL\.md|hooks\.json|extension\.ts|plugin\.json)(?:\.[a-z0-9]+)?$/i;

function safeReadText(file: string): string | null {
  try { return existsSync(file) ? readFileSync(file, 'utf8') : null; } catch { return null; }
}

interface PnpmCatalogs {
  defaultCatalog: Record<string, string>;
  namedCatalogs: Record<string, Record<string, string>>;
}

function parsePnpmWorkspaceCatalogs(workspaceYamlPath: string): PnpmCatalogs {
  const empty: PnpmCatalogs = { defaultCatalog: {}, namedCatalogs: {} };
  const raw = safeReadText(workspaceYamlPath);
  if (!raw) return empty;
  try {
    const parsed = parseYaml(raw, { maxAliasCount: 0, prettyErrors: false }) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return empty;
    const defaultCatalog: Record<string, string> = {};
    if (parsed.catalog && typeof parsed.catalog === 'object' && !Array.isArray(parsed.catalog)) {
      for (const [k, v] of Object.entries(parsed.catalog as Record<string, unknown>)) {
        if (typeof v === 'string') defaultCatalog[k] = v;
      }
    }
    const namedCatalogs: Record<string, Record<string, string>> = {};
    if (parsed.catalogs && typeof parsed.catalogs === 'object' && !Array.isArray(parsed.catalogs)) {
      for (const [catName, entries] of Object.entries(parsed.catalogs as Record<string, unknown>)) {
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
        const map: Record<string, string> = {};
        for (const [k, v] of Object.entries(entries as Record<string, unknown>)) {
          if (typeof v === 'string') map[k] = v;
        }
        namedCatalogs[catName] = map;
      }
    }
    return { defaultCatalog, namedCatalogs };
  } catch {
    return empty;
  }
}

function resolveCatalogVersion(name: string, version: string, catalogs?: PnpmCatalogs): string {
  if (!catalogs || !version.startsWith('catalog:')) return version;
  const catName = version.slice('catalog:'.length).trim();
  if (!catName || catName === 'default') return catalogs.defaultCatalog[name] ?? version;
  return catalogs.namedCatalogs[catName]?.[name] ?? version;
}

function addStack(list: BlueprintStackEntry[], seen: Set<string>, entry: BlueprintStackEntry): void {
  // Identical declarations share an example source. Different version constraints matter.
  const key = JSON.stringify([entry.name.toLowerCase(), entry.version]);
  if (seen.has(key)) return;
  seen.add(key);
  list.push(entry);
}

export function sampleStack(stack: BlueprintStackEntry[], limit: number): BlueprintStackEntry[] {
  const sources = new Set<string>();
  const first: BlueprintStackEntry[] = [];
  const rest: BlueprintStackEntry[] = [];
  for (const item of stack) {
    (sources.has(item.source) ? rest : first).push(item);
    sources.add(item.source);
  }
  return [...first, ...rest].slice(0, limit);
}

function parsePackageJson(repoId: string, relative: string, fullPath: string, stack: BlueprintStackEntry[], stackSeen: Set<string>, scripts: BlueprintScriptEntry[], catalogs?: PnpmCatalogs): { hasDb: boolean; hasCli: boolean } {
  const flags = { hasDb: false, hasCli: false };
  const raw = safeReadText(fullPath);
  if (!raw) return flags;
  let pkg: Record<string, unknown>;
  try { pkg = JSON.parse(raw) as Record<string, unknown>; } catch { return flags; }
  const source = `${repoId}:${relative}`;
  if (!pkg || typeof pkg !== 'object') return flags;
  if (pkg.engines && typeof pkg.engines === 'object') {
    const engines = pkg.engines as Record<string, unknown>;
    if (typeof engines.node === 'string') addStack(stack, stackSeen, { name: 'Node.js', version: engines.node, category: 'runtime', source });
    if (typeof engines.pnpm === 'string') addStack(stack, stackSeen, { name: 'pnpm', version: engines.pnpm, category: 'tooling', source });
  }
  if (typeof pkg.packageManager === 'string') {
    const [name, version = 'declared'] = pkg.packageManager.split('@');
    addStack(stack, stackSeen, { name, version, category: 'tooling', source });
  }
  if (pkg.bin) flags.hasCli = true;
  for (const section of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies, pkg.optionalDependencies]) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue;
    for (const [name, rawVersion] of Object.entries(section)) {
      if (typeof rawVersion !== 'string' || !/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)) continue;
      const category = Object.hasOwn(KNOWN_NODE_PACKAGES, name) ? KNOWN_NODE_PACKAGES[name] : 'library';
      const declaration = resolveCatalogVersion(name, rawVersion, catalogs);
      // Keep normal constraints and catalog references. Never copy a registry URL or local path into a preview.
      const version = typeof declaration === 'string' && /^(?:(?:catalog|workspace):)?[a-zA-Z0-9_.*+~^<>=| -]{0,120}$/.test(declaration)
        ? declaration || 'declared' : 'declared';
      addStack(stack, stackSeen, { name, version, category, source });
      if (category === 'database') flags.hasDb = true;
    }
  }
  if (pkg.scripts && typeof pkg.scripts === 'object') {
    for (const [name, command] of Object.entries(pkg.scripts as Record<string, unknown>)) {
      if (typeof command !== 'string') continue;
      if (/^(?:dev|start|serve|build|test|lint|typecheck|check|format|release|preview|runtime:)/i.test(name) && scripts.length < 40) {
        scripts.push({ name, command: command.slice(0, 160), source });
      }
    }
  }
  return flags;
}

function parseGoMod(repoId: string, relative: string, fullPath: string, stack: BlueprintStackEntry[], stackSeen: Set<string>): { hasDb: boolean } {
  const flags = { hasDb: false };
  const raw = safeReadText(fullPath);
  if (!raw) return flags;
  const source = `${repoId}:${relative}`;
  const goVer = /^go\s+([0-9.]+)/m.exec(raw)?.[1];
  if (goVer) addStack(stack, stackSeen, { name: 'Go', version: goVer, category: 'runtime', source });
  let inRequire = false;
  for (const line of raw.split('\n')) {
    const [entry, comment] = line.split('//', 2);
    const trimmed = entry.trim();
    if (/^require\s*\($/.test(trimmed)) { inRequire = true; continue; }
    if (trimmed === ')') { inRequire = false; continue; }
    if (!inRequire && !/^require\s+/.test(trimmed)) continue;
    if (/^indirect\b/.test(comment?.trim() ?? '')) continue;
    const match = /^(?:require\s+)?([\w./~-]+)\s+(v\d[\w.+-]*)$/.exec(trimmed);
    if (!match) continue;
    const [, mod, version] = match;
    const known = KNOWN_GO_PACKAGES.find(([pattern]) => pattern.test(mod));
    const category = known?.[2] ?? 'library';
    addStack(stack, stackSeen, { name: known?.[1] ?? mod, version, category, source });
    if (category === 'database') flags.hasDb = true;
  }
  return flags;
}

function parsePyProject(repoId: string, relative: string, fullPath: string, stack: BlueprintStackEntry[], stackSeen: Set<string>): { hasDb: boolean } {
  const flags = { hasDb: false };
  const raw = safeReadText(fullPath);
  if (!raw) return flags;
  const source = `${repoId}:${relative}`;
  const pyVer = /requires-python\s*=\s*["']([^"']+)["']/.exec(raw)?.[1];
  if (pyVer) addStack(stack, stackSeen, { name: 'Python', version: pyVer, category: 'runtime', source });
  for (const line of raw.split('\n')) {
    const cleaned = line.trim().replace(/^["']|["'],?$/g, '');
    if (!cleaned || cleaned.startsWith('#')) continue;
    for (const [pattern, name, category] of KNOWN_PY_PACKAGES) {
      if (pattern.test(cleaned)) {
        const ver = /([><=~^!]+[^"'\s,;]+)/.exec(cleaned)?.[1] ?? 'declared';
        addStack(stack, stackSeen, { name, version: ver, category, source });
        if (category === 'database') flags.hasDb = true;
      }
    }
  }
  return flags;
}

function parseCargoToml(repoId: string, relative: string, fullPath: string, stack: BlueprintStackEntry[], stackSeen: Set<string>): { hasDb: boolean } {
  const flags = { hasDb: false };
  const raw = safeReadText(fullPath);
  if (!raw) return flags;
  const source = `${repoId}:${relative}`;
  const edition = /edition\s*=\s*["']([^"']+)["']/.exec(raw)?.[1];
  if (edition) addStack(stack, stackSeen, { name: 'Rust', version: `edition ${edition}`, category: 'runtime', source });
  for (const line of raw.split('\n')) {
    const match = /^([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)")/.exec(line.trim());
    if (!match) continue;
    const [, pkg, v1, v2] = match;
    for (const [pattern, name, category] of KNOWN_RUST_PACKAGES) {
      if (pattern.test(pkg)) {
        addStack(stack, stackSeen, { name, version: v1 ?? v2 ?? 'declared', category, source });
        if (category === 'database') flags.hasDb = true;
      }
    }
  }
  return flags;
}

function parseMakefile(repoId: string, relative: string, fullPath: string, scripts: BlueprintScriptEntry[]): void {
  const raw = safeReadText(fullPath);
  if (!raw) return;
  const source = `${repoId}:${relative}`;
  for (const match of raw.matchAll(/^([a-zA-Z0-9_.-]+):(?:\s|$)/gm)) {
    const target = match[1];
    if (/^(?:build|test|dev|run|start|lint|check|clean|deploy|release|install|migrate|docker)/i.test(target) && scripts.length < 40) {
      scripts.push({ name: `make ${target}`, command: `make ${target}`, source });
    }
  }
}

export function moduleKeyFor(relative: string): string {
  const parts = relative.split('/');
  if (parts.length === 1) return '.';
  if (CONTAINER_DIRS.has(parts[0].toLowerCase()) && parts.length >= 3) {
    if (parts[0] === 'skills' && parts.length >= 4 && parts[2] === 'src') return `${parts[0]}/${parts[1]}/${parts[2]}/${parts[3]}`;
    if (CONTAINER_DIRS.has(parts[1].toLowerCase()) && parts.length >= 4) return `${parts[0]}/${parts[1]}/${parts[2]}`;
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0];
}

export function inferDocumentPillars(doc: KnowledgeDocument): { strong: WikiPillar[]; weak: WikiPillar[] } {
  // Only an explicit topic declaration counts as a match. Lexical hints never prove coverage.
  const strong = new Set<WikiPillar>(doc.pillars);
  const weak = new Set<WikiPillar>();

  const type = doc.type.toLowerCase();
  const titlePath = `${doc.title} ${doc.path}`;
  const tagsAndHeadings = `${doc.tags.join(' ')} ${doc.sections.map((section) => section.title).join(' ')}`;

  const hasDecisionBlock = viewFences(doc.body).some((fence) => {
    try { return parseViewBlock(fence.value).type === 'decision'; } catch { return false; }
  });

  if (type === 'overview' || doc.editorialRole === 'overview' || /(?:^|\/)README\.md$/i.test(doc.path) || /概览|总览|导读|首页|overview|getting started/i.test(titlePath)) weak.add('overview');

  if (type === 'structure' || /仓库结构|目录结构|目录边界|模块拓扑|模块依赖|构建分发|repository structure|module topology|workspace layout|directory map/i.test(titlePath)) weak.add('structure');
  else if (/目录结构|仓库地图|模块边界|directory layout|module map/i.test(tagsAndHeadings)) weak.add('structure');

  if (type === 'tech-stack' || type === 'stack' || /技术栈|核心依赖|依赖选型|运行时栈|tech stack|dependencies|toolchain/i.test(titlePath)) weak.add('tech-stack');
  else if (/技术栈|核心依赖|tech stack|dependencies/i.test(tagsAndHeadings)) weak.add('tech-stack');

  if (type === 'architecture' || type === 'mechanism' || doc.editorialRole === 'implementation' || /架构|分层|机制|启动|链路|architecture|layering|pipeline|runtime/i.test(titlePath)) weak.add('architecture');

  if (type === 'business' || type === 'scenario' || type === 'feature' || type === 'features' || doc.editorialRole === 'business' || doc.editorialRole === 'scenario' || /功能|业务|流程|用户旅程|办理|排期|feature|workflow|journey/i.test(titlePath)) weak.add('features');
  else if (/核心能力|工作流|capability|workflow/i.test(tagsAndHeadings)) weak.add('features');

  if (type === 'data-model' || type === 'schema' || /数据模型|表结构|实体关系|数据库|持久化|状态存储|data model|schema|database|persistence|storage/i.test(titlePath) || /```mermaid[\s\S]*?\berDiagram\b/i.test(doc.body)) weak.add('data-model');
  else if (/表结构|状态文件|数据模型|schema|persistence/i.test(tagsAndHeadings)) weak.add('data-model');

  if (type === 'interface' || type === 'interfaces' || type === 'api' || type === 'protocol' || /接口|协议|契约|路由|命令|Adapter|CLI|API|RPC|MCP|Webhook|Hook|interface|contract|integration/i.test(titlePath)) weak.add('interfaces');
  else if (/接口|API|协议|CLI|Hook|endpoint|contract/i.test(tagsAndHeadings)) weak.add('interfaces');

  if (type === 'decision' || type === 'decisions' || type === 'domain-language' || doc.editorialRole === 'decision' || /决策|取舍|选型|ADR|领域语言|术语|decision|adr|glossary|trade-?off/i.test(titlePath)) weak.add('decisions');
  else if (hasDecisionBlock || /取舍|选型依据|领域语言|术语|trade-?off|rationale|glossary/i.test(tagsAndHeadings)) weak.add('decisions');

  if (['guide', 'standard', 'engineering-standard', 'engineering-guide', 'runbook', 'operations', 'policy'].includes(type) || doc.editorialRole === 'standard' || doc.editorialRole === 'guide' || /开发上手|快速开始|部署|配置|环境变量|排障|故障|运维|规范|指南|quickstart|setup|config|deploy|troubleshoot|runbook|standard|guide/i.test(titlePath)) weak.add('operations');
  else if (/环境变量|排障|故障|发布|上手|runbook|troubleshoot|deploy/i.test(tagsAndHeadings)) weak.add('operations');

  for (const pillar of strong) weak.delete(pillar);
  return { strong: [...strong], weak: [...weak] };
}

// Keep diagnostic details in the local CLI. Portable snapshots and the live reader
// share the same shape without copying dependency names, paths or script hints.
export function readerBlueprint({ topology, pillars, summary }: WikiBlueprint) {
  return { topology, stack: [], pillars: pillars.map((item) => ({ ...item, signals: [] })), summary };
}

export function analyzeWikiBlueprint(root: string, documents: KnowledgeDocument[]): WikiBlueprint {
  const config = wikiConfig(root);
  const zh = config.locale === 'zh-CN';
  const stack: BlueprintStackEntry[] = [];
  const stackSeen = new Set<string>();
  const scripts: BlueprintScriptEntry[] = [];
  const repoSummaries: WikiBlueprint['repositories'] = [];
  const moduleMap = new Map<string, { repoId: string; path: string; codeFiles: number; totalFiles: number; languages: Map<string, number>; entrypoints: string[]; files: string[]; generated: boolean }>();

  const signals = {
    dataModel: [] as string[],
    interfaces: [] as string[],
    features: [] as string[],
    operations: [] as string[]
  };
  const pushSignal = (bucket: string[], value: string) => { if (bucket.length < 10 && !bucket.includes(value)) bucket.push(value); };

  for (const repo of config.repositories) {
    let repoRoot: string;
    try { repoRoot = repositoryRoot(root, config, repo.id); }
    catch { repoSummaries.push({ id: repo.id, path: repo.path, available: false, manifests: [], fileCount: 0 }); continue; }

    const omitWiki = (relative: string) => repo.path === '.' && (relative === config.root || relative.startsWith(`${config.root}/`));
    const pnpmCatalogs = parsePnpmWorkspaceCatalogs(path.join(repoRoot, 'pnpm-workspace.yaml'));
    let files: string[] = [];
    try { files = walkFiles(repoRoot, '.', 25000, omitWiki); } catch { files = []; }

    const manifests: string[] = [];
    for (const relative of files) {
      const base = path.basename(relative);
      const ext = path.extname(relative).toLowerCase();
      const depth = relative.split('/').length;
      const fullPath = path.join(repoRoot, relative);
      const ref = `${repo.id}:${relative}`;

      // Manifest parsing (root or shallow sub-packages depth <= 3)
      if (depth <= 3) {
        if (base === 'package.json') {
          manifests.push(relative);
          const f = parsePackageJson(repo.id, relative, fullPath, stack, stackSeen, scripts, pnpmCatalogs);
          if (f.hasDb) pushSignal(signals.dataModel, ref);
          if (f.hasCli) pushSignal(signals.interfaces, ref);
        } else if (base === 'go.mod') {
          manifests.push(relative);
          const f = parseGoMod(repo.id, relative, fullPath, stack, stackSeen);
          if (f.hasDb) pushSignal(signals.dataModel, ref);
        } else if (base === 'pyproject.toml' || base === 'requirements.txt') {
          manifests.push(relative);
          const f = parsePyProject(repo.id, relative, fullPath, stack, stackSeen);
          if (f.hasDb) pushSignal(signals.dataModel, ref);
        } else if (base === 'Cargo.toml') {
          manifests.push(relative);
          const f = parseCargoToml(repo.id, relative, fullPath, stack, stackSeen);
          if (f.hasDb) pushSignal(signals.dataModel, ref);
        } else if (base === 'Makefile') {
          manifests.push(relative);
          parseMakefile(repo.id, relative, fullPath, scripts);
          pushSignal(signals.operations, ref);
        } else if (base === 'pnpm-workspace.yaml' || base === 'turbo.json' || base === 'pom.xml' || base === 'build.gradle' || base === 'build.gradle.kts') {
          manifests.push(relative);
        }
      }

      // Subsystem signals
      if (/(?:^|\/)(?:Dockerfile|(?:docker-)?compose[^/]*\.ya?ml|\.env\.example|config(?:\.[^/]+)?\.ya?ml|\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml)$/i.test(relative)) {
        pushSignal(signals.operations, ref);
      }
      if (/(?:^|\/)(?:model|models|schema|schemas|prisma|migrations|entity|entities|repositories|dao)\//i.test(relative) || ext === '.sql' || /(?:^|\/)storage\.ts$/i.test(relative)) {
        pushSignal(signals.dataModel, ref);
      }
      if (/(?:^|\/)(?:router|routers|routes|api|apis|controller|controllers|handler|handlers|endpoints|proto|mcp|adapters|cli|bin|cmd)\//i.test(relative) || /(?:^|\/)(?:openapi|swagger|hooks\.json|cli(?:-main)?\.[a-z]+)$/i.test(relative)) {
        pushSignal(signals.interfaces, ref);
      }
      if (/(?:^|\/)(?:views?|pages?|screens?|docs\/product-specs|specs)\//i.test(relative)) {
        pushSignal(signals.features, ref);
      }
      // Module grouping
      const modPath = moduleKeyFor(relative);
      const mapKey = `${repo.id}:${modPath}`;
      let entry = moduleMap.get(mapKey);
      if (!entry) {
        entry = { repoId: repo.id, path: modPath, codeFiles: 0, totalFiles: 0, languages: new Map(), entrypoints: [], files: [], generated: GENERATED_DIR_PATTERN.test(modPath) };
        moduleMap.set(mapKey, entry);
      }
      entry.totalFiles++;
      const language = CODE_EXTENSIONS[ext];
      if (language) {
        entry.codeFiles++;
        entry.languages.set(language, (entry.languages.get(language) ?? 0) + 1);
        entry.files.push(ref);
      }
      if (ENTRYPOINT_PATTERN.test(relative) && entry.entrypoints.length < 4) entry.entrypoints.push(relative);
    }

    repoSummaries.push({ id: repo.id, path: repo.path, available: true, manifests: manifests.slice(0, 20), fileCount: files.length });
  }

  // Dependencies and filenames are inventory. Use the project's declared topology, if any.
  const declared = loadProjectConfig(root).topology;
  const topology = [typeof declared === 'string' && declared.trim() ? declared
    : config.repositories.length > 1 ? 'monorepo-or-multirepo' : 'general'];

  // Coverage against existing Wiki sources & source dispositions
  const coveredSourceFiles = new Set<string>();
  for (const doc of documents) {
    for (const src of doc.sources) coveredSourceFiles.add(`${src.repoId}:${src.path}`);
  }
  const dispositionsPath = containedPath(root, '.lumine/wiki-state/source-dispositions.json', false);
  const dispositions = existsSync(dispositionsPath)
    ? readJson<{ entries?: Record<string, { scope?: { repoId: string; path: string }; file?: string; action?: string }> | { scope?: { repoId: string; path: string }; file?: string; action?: string }[] }>(dispositionsPath, {})
    : {};
  const deferredScopes = new Set<string>();
  const dispositionItems = Array.isArray(dispositions.entries)
    ? dispositions.entries
    : dispositions.entries && typeof dispositions.entries === 'object'
      ? Object.entries(dispositions.entries).map(([file, entry]) => ({ file, ...entry }))
      : [];
  for (const item of dispositionItems) {
    if (item?.action === 'deferred' || item?.action === 'covered') {
      if (item.file) deferredScopes.add(item.file);
      if (item.scope) deferredScopes.add(`${item.scope.repoId}:${item.scope.path}`);
    }
  }

  const modules: BlueprintModuleEntry[] = [...moduleMap.values()]
    .filter((entry) => entry.codeFiles > 0)
    .map((entry) => {
      const prefix = `${entry.repoId}:${entry.path}`;
      // Watch scopes monitor changes. Only exact references count as documented source files.
      const coveredFiles = entry.files.filter((file) => coveredSourceFiles.has(file)).length;
      const deferred = deferredScopes.has(prefix) || entry.files.every((file) => deferredScopes.has(file));
      const languages = [...entry.languages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([lang]) => lang);
      return {
        repoId: entry.repoId,
        path: entry.path,
        codeFiles: entry.codeFiles,
        totalFiles: entry.totalFiles,
        languages,
        entrypoints: entry.entrypoints,
        coveredFiles,
        deferred,
        ...(entry.generated ? { generated: true } : {})
      };
    })
    .sort((a, b) => b.codeFiles - a.codeFiles || a.path.localeCompare(b.path));

  const uncoveredModules = modules.filter((mod) =>
    mod.path !== '.' &&
    !mod.generated &&
    !mod.deferred &&
    mod.codeFiles >= 3 &&
    mod.coveredFiles === 0 &&
    !/(?:^|\/)(?:test|tests|__tests__|spec|fixtures|mocks|examples|docs)(?:\/|$)/i.test(mod.path)
  );

  // Pillar inference across existing Wiki docs
  const strongByPillar = new Map<WikiPillar, string[]>();
  const weakByPillar = new Map<WikiPillar, string[]>();
  for (const doc of documents) {
    const inferred = inferDocumentPillars(doc);
    for (const pillar of inferred.strong) strongByPillar.set(pillar, [...(strongByPillar.get(pillar) ?? []), doc.id]);
    for (const pillar of inferred.weak) weakByPillar.set(pillar, [...(weakByPillar.get(pillar) ?? []), doc.id]);
  }

  const pillars: BlueprintPillarEntry[] = PILLAR_CATALOG.map((descriptor) => {
    let applicability: BlueprintPillarEntry['applicability'] = 'required';
    let pillarSignals: string[] = [];

    switch (descriptor.id) {
      case 'overview':
      case 'structure':
        pillarSignals = modules.slice(0, 6).map((mod) => `${mod.repoId}:${mod.path} (${mod.codeFiles})`);
        break;
      case 'tech-stack':
        pillarSignals = sampleStack(stack, 6).map((item) => `${item.name}@${item.version}`);
        if (!stack.length && !repoSummaries.some((r) => r.manifests.length)) applicability = 'recommended';
        break;
      case 'architecture':
        pillarSignals = modules.slice(0, 6).map((mod) => `${mod.repoId}:${mod.path}`);
        break;
      case 'features':
        pillarSignals = signals.features.slice(0, 6);
        applicability = 'recommended';
        break;
      case 'data-model':
        pillarSignals = signals.dataModel.slice(0, 6);
        applicability = 'recommended';
        break;
      case 'interfaces':
        pillarSignals = signals.interfaces.slice(0, 6);
        applicability = 'recommended';
        break;
      case 'decisions':
        pillarSignals = documents.length >= 3 || modules.length >= 4 ? [`modules:${modules.length}`, `docs:${documents.length}`] : [];
        applicability = 'recommended';
        break;
      case 'operations':
        pillarSignals = [...signals.operations.slice(0, 4), ...scripts.slice(0, 3).map((s) => s.name)];
        break;
    }

    const strongDocs = strongByPillar.get(descriptor.id) ?? [];
    const weakDocs = weakByPillar.get(descriptor.id) ?? [];
    const matchedDocs = [...new Set([...strongDocs, ...weakDocs])];
    const status = strongDocs.length ? 'covered' : weakDocs.length ? 'partial' : 'missing';

    return {
      id: descriptor.id,
      group: descriptor.group,
      title: descriptor.title[zh ? 0 : 1],
      question: descriptor.question[zh ? 0 : 1],
      applicability,
      status,
      signals: pillarSignals,
      documents: matchedDocs,
      declaredDocuments: [...new Set(strongDocs)],
      recommendedBlocks: descriptor.recommendedBlocks,
      ...(status === 'missing' || status === 'partial' ? { suggestion: descriptor.suggestion[zh ? 0 : 1] } : {})
    };
  });

  const requiredPillars = pillars.filter((item) => item.applicability === 'required');
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    topology,
    repositories: repoSummaries,
    stack,
    scripts,
    modules: modules.slice(0, 60),
    uncoveredModules: uncoveredModules.slice(0, 30),
    pillars,
    summary: {
      documents: documents.length,
      requiredPillars: requiredPillars.length,
      coveredRequiredPillars: requiredPillars.filter((item) => item.status === 'covered').length,
      partialRequiredPillars: requiredPillars.filter((item) => item.status === 'partial').length,
      missingRequiredPillars: requiredPillars.filter((item) => item.status === 'missing').length,
      notApplicablePillars: pillars.filter((item) => item.status === 'not_applicable').length,
      totalModules: modules.length,
      uncoveredModules: uncoveredModules.length
    }
  };
}
