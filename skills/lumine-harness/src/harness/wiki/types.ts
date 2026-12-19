export type Locale = 'zh-CN' | 'en';
export type KnowledgeStatus = 'current' | 'proposed' | 'historical';
export type Freshness = 'current' | 'stale' | 'unverified' | 'missing-source' | 'conflict';
export type Collection = 'wiki' | 'spec' | 'plan' | 'validation';
export type WikiPillar = 'overview' | 'structure' | 'tech-stack' | 'architecture' | 'features' | 'data-model' | 'interfaces' | 'decisions' | 'operations';
export interface SourceRef { id: string; repoId: string; path: string; title?: string; symbol?: string; startLine?: number; endLine?: number; kind?: 'source' | 'runtime' | 'decision'; note?: string }
export interface WatchScope { repoId: string; path: string }
export interface Diagram { id: string; title: string; caption: string; sources: string[]; code: string }
export interface Section { id: string; title: string; level: number; parentId?: string; startLine: number; endLine: number; body: string; stable: boolean; sources: string[] }
export interface Relation { target: string; kind: 'depends_on' | 'decision' | 'related'; note?: string }
export interface CoverageTopic { id: string; title: string; parentId?: string; questions: string[]; sourceScopes: WatchScope[]; documentRefs: string[]; status: 'planned' | 'partial' | 'covered' | 'deferred'; reason?: string }
export interface CoverageContent { schemaVersion: 1; topics: CoverageTopic[] }
export interface CoverageMap extends CoverageContent { revision: string; unmappedDocumentIds: string[] }
export type NavigationGroupId = 'understand' | 'operate' | 'reference';
export type EditorialRole = 'overview' | 'business' | 'scenario' | 'standard' | 'guide' | 'example' | 'implementation' | 'decision' | 'history';
export interface NavigationSection { id: string; title: string; description?: string; documents: string[] }
export interface NavigationGroup { id: NavigationGroupId; sections: NavigationSection[] }
export interface NormativeDeclaration { id: string; scope: string }
export interface NavigationContent {
  schemaVersion: 1;
  overview: string | null;
  groups: NavigationGroup[];
  unlisted: { id: string; reason: string }[];
  norms: NormativeDeclaration[];
}
export interface EditorialNavigation extends NavigationContent { mode: 'editorial' | 'legacy'; revision: string; issues: CheckIssue[] }
export interface EditorialPlacement { editorialRole?: EditorialRole; normativeScope?: string }
export interface KnowledgeMap extends CoverageMap { navigation: EditorialNavigation }
export interface ReviewRecord { documentId: string; revision: string; sourceFingerprint: string; reviewedAt: string; reviewer: { kind: 'agent' | 'human'; role: 'author' | 'independent' }; outcome: 'reviewed' | 'issues'; scope: string[]; findings: string[]; limitations: string[] }
/** Optional editorial intent; facts and rules remain in the article and its sources. */
export interface ReadingIntent { question: string; audience?: string; purpose?: string }
export interface UpdateBriefing extends ReadingIntent { preserve?: string[] }
export interface UnitBriefing { intent?: ReadingIntent; questions: string[]; role: EditorialRole; related: string[]; sections: string[]; diagrams: string[]; humanEdits: boolean; normativeScope?: string }
export interface SemanticReview extends Partial<Omit<ReviewRecord, 'outcome' | 'documentId'>> { status: 'unreviewed' | 'reviewed' | 'issues' | 'outdated' }
export interface SourceObservation { status: 'observed' | 'not_observed'; checkedAt: string | null; sourceFingerprint: string | null }
export interface ObservationRecord { id: string; revision: string; freshness: Freshness; checkedAt: string; sourceFingerprint: string; sources: SourceSnapshot }
export interface KnowledgeMeta {
  reading?: ReadingIntent;
  pillars?: WikiPillar[];
  id: string; title: string; summary: string; type: string; status: string; locale: Locale;
  tags: string[]; aliases: string[]; repositories: string[]; sources: SourceRef[];
  relations: Relation[]; diagrams: Omit<Diagram, 'code'>[]; watchScopes: WatchScope[];
}
export interface InlineHtmlBlock {
  id: string;
  title: string;
  height?: number;
  html: string;
  src?: string;
  text: string;
  startLine: number;
}
export interface KnowledgeDocument extends KnowledgeMeta, EditorialPlacement { path: string; collection: Collection; body: string; markdown: string; revision: string; diagrams: Diagram[]; sections: Section[]; inlineHtmlBlocks?: InlineHtmlBlock[]; freshness: Freshness; issues: string[]; checkedAt: string | null; sourceObservation: SourceObservation; semanticReview: SemanticReview; selection?: { kind: 'section' | 'diagram'; id: string } }
/** Explicitly registered validation files are read-only reader references, not managed Wiki documents. */
export type ReaderDocument = KnowledgeDocument | (Omit<KnowledgeDocument, 'collection'> & { collection: 'validation' });
export interface KnowledgeMatch { sectionId: string; title: string; excerpt: string; reference: string }
export interface KnowledgeCard extends EditorialPlacement { id: string; title: string; summary: string; type: string; status: string; collection: Collection | 'validation'; locale: Locale; path: string; revision: string; freshness: Freshness; repositories: string[]; tags: string[]; sources: SourceRef[]; relations: Relation[]; diagramIds: string[]; diagramTypes: string[]; reason: string; matches: KnowledgeMatch[]; checkedAt: string | null; sourceObservation: SourceObservation; semanticReview: SemanticReview }
export interface SourceSnapshot { fingerprints: Record<string, string | null>; scopeFingerprints: Record<string, string>; files: Record<string, string>; missing: string[] }
export interface WikiConfig { root: string; locale: Locale; repositories: { id: string; path: string }[]; watchScopes: WatchScope[]; maxCards: number; maxContextChars: number; excludes: string[] }
export interface Baseline { schemaVersion: 2; id: string; path: string; generation: number; generatedMarkdown: string; appliedRevision: string; sources: SourceSnapshot; updatedAt: string }
export interface ChangeDeclaration { kind: 'create' | 'update'; id: string; path?: string; sourceRefs?: SourceRef[]; watchScopes?: WatchScope[]; replaceSources?: boolean; replaceWatchScopes?: boolean; group?: string }
export interface NormativeChange { id: string; reason: string }
export interface ChangeManifest { schemaVersion: 1; changes: ChangeDeclaration[]; briefing?: UpdateBriefing; coverage?: CoverageContent; navigation?: NavigationContent; normativeChanges?: NormativeChange[]; referenceMoves?: { from: string; to: string }[] }
export interface UpdateUnit { kind?: 'create' | 'update'; group?: string; id: string; path: string; currentMarkdown: string | null; currentRevision: string | null; baseline: Baseline | null; sources: SourceSnapshot; sourceRefs: SourceRef[]; watchScopes: WatchScope[]; replaceSources?: boolean; replaceWatchScopes?: boolean; briefing?: UnitBriefing }
export interface UpdatePacket { briefing?: UpdateBriefing; storageReceipt?: boolean; retainedCandidates?: { id: string; path: string; reason: string }[]; schemaVersion: 2; id: string; createdAt: string; configFingerprint: string; scope: string[]; units: UpdateUnit[]; status: 'prepared' | 'partial' | 'applied'; results: ApplyResult[]; coverage?: { before: string | null; content: CoverageContent }; navigation?: { before: string | null; content: NavigationContent }; normativeChanges?: NormativeChange[]; normativeBase?: string; referenceMoves?: { before: string | null; entries: { from: string; to: string }[] }; decisions?: { id: string; action: 'keep-current' | 'defer'; reason: string; at: string }[] }
export interface Candidate { id: string; markdown: string; path?: string; review?: ReviewRecord }
export interface ApplyResult { id: string; status: 'applied' | 'conflict' | 'source-drift' | 'config-drift' | 'invalid' | 'protected' | 'pending'; reason: string; candidatePath?: string; previousCandidatePath?: string; candidateHash?: string }
export interface CheckIssue { code: string; severity: 'error' | 'warning'; document?: string; message: string }
export interface BlueprintStackEntry { name: string; version: string; category: 'runtime' | 'framework' | 'library' | 'database' | 'tooling'; source: string }
export interface BlueprintScriptEntry { name: string; command: string; source: string }
export interface BlueprintModuleEntry {
  repoId: string;
  path: string;
  codeFiles: number;
  totalFiles: number;
  languages: string[];
  entrypoints: string[];
  coveredFiles: number;
  deferred: boolean;
  generated?: boolean;
}
export interface BlueprintPillarEntry {
  id: WikiPillar;
  group: NavigationGroupId;
  title: string;
  question: string;
  applicability: 'required' | 'recommended' | 'not_applicable';
  status: 'covered' | 'partial' | 'missing' | 'not_applicable';
  signals: string[];
  /** Preserves all matches for existing JSON consumers, including lexical hints. */
  documents: string[];
  declaredDocuments: string[];
  recommendedBlocks: string[];
  suggestion?: string;
}
export interface WikiBlueprint {
  schemaVersion: 1;
  generatedAt: string;
  topology: string[];
  repositories: { id: string; path: string; available: boolean; manifests: string[]; fileCount: number }[];
  stack: BlueprintStackEntry[];
  scripts: BlueprintScriptEntry[];
  modules: BlueprintModuleEntry[];
  uncoveredModules: BlueprintModuleEntry[];
  pillars: BlueprintPillarEntry[];
  summary: {
    documents: number;
    requiredPillars: number;
    coveredRequiredPillars: number;
    partialRequiredPillars: number;
    missingRequiredPillars: number;
    notApplicablePillars: number;
    totalModules: number;
    uncoveredModules: number;
  };
}
export interface WikiAuditSummary {
  documents: number;
  requiredPillars: number;
  coveredRequiredPillars: number;
  partialRequiredPillars: number;
  missingRequiredPillars: number;
  uncoveredModules: number;
  visualBlockDocs: number;
  codemapDocs: number;
  decisionDocs: number;
  sourcesTotal: number;
  sourcesTitled: number;
  sourcesAnchored: number;
  orphanSources: number;
  wallOfTextSections: number;
  readingIntentDocs: number;
  errorCount: number;
  warningCount: number;
}
export interface WikiAuditResult {
  status: 'passed' | 'failed';
  issues: CheckIssue[];
  checked: string[];
  notVerified: string[];
  summary: WikiAuditSummary;
  blueprint: WikiBlueprint;
}
export interface ChangeLensSymbolEntry {
  repoId: string;
  path: string;
  symbol: string;
  change: 'added' | 'modified' | 'removed';
  anchoredIn: Array<{ documentId: string; documentTitle: string; sourceId: string }>;
}
export interface ChangeLensDocEntry {
  id: string;
  title: string;
  path: string;
  pillars: WikiPillar[];
  syncStatus: 'needs-review';
  documentChanged: boolean;
  freshness: Freshness;
  matchedFiles: string[];
  modifiedSymbols: string[];
}
export interface ChangeLensDriftDoc {
  id: string;
  title: string;
  path: string;
  pillars: WikiPillar[];
  freshness: 'stale' | 'missing-source';
  staleSources: string[];
}
export interface ChangeLensUncoveredModule {
  repoId: string;
  module: string;
  fileCount: number;
  addedCount: number;
  files: string[];
}
export interface ChangeLensReport {
  schemaVersion: 1;
  generatedAt: string;
  rangeLabel: string;
  mode: 'working' | 'commits';
  hasPulledRange?: boolean;
  pulledRangeLabel?: string;
  fallbackNote?: string;
  unavailableRepositories?: string[];
  changedFiles: Array<{ repoId: string; path: string; status: 'added' | 'modified' | 'deleted' }>;
  affectedDocuments: ChangeLensDocEntry[];
  baselineDriftDocs?: ChangeLensDriftDoc[];
  changedSymbols: ChangeLensSymbolEntry[];
  techAndConfigChanges: Array<{ repoId: string; path: string; status: string }>;
  unmappedFiles: Array<{ repoId: string; path: string }>;
  uncoveredModules?: ChangeLensUncoveredModule[];
  summary: {
    changedFiles: number;
    affectedDocs: number;
    needsSyncDocs: number;
    baselineDriftDocs?: number;
    changedSymbols: number;
    unmappedFiles: number;
    uncoveredModules?: number;
  };
}
