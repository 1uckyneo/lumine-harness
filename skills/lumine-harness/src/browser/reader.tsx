import './fonts.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { BookOpen, Copy, Download, LoaderCircle, Focus, GitCompareArrows, Layers, List, Menu, PanelLeftOpen, RefreshCw, Search, X } from 'lucide-react';
import type { ChangeLensReport, CoverageMap, Diagram, EditorialNavigation, KnowledgeDocument, KnowledgeMap, Locale, WikiAuditSummary } from '../harness/wiki/types.ts';
import { coverageSummary, shouldResetProject, splitReference } from '../harness/wiki/reader-model.ts';
import {
  api, copyText, decode, documentHref, documentMetaParts, download, evidenceHref, fetchDocumentData, fetchLensData, fetchPlansData, fetchRelatedData, homeHref, isOffline, isStaticMode, readerHref, readerUrl, loadStaticBootstrap, parseEvidence, pillarLabel, withoutEvidence, sourceTitle, formatDate, safeRead, safeWrite, translate, type BlueprintPayload, type Catalog,
  lensReviewCount, plansRoute, type PlanGroup, type PlansPayload, type CatalogDocument, type ReaderBlueprint, type ReaderConfig, type RelatedResult, type EvidencePanel,
} from './reader-common.ts';
import { MarkdownBody } from './reader-markdown.tsx';
import { CodeReadingContext, type CodeReading } from './reader-code.tsx';
import { EvidenceDialog, type ReaderPanel } from './reader-evidence.tsx';
import { DiagramDialog, type DiagramWalkthrough } from './reader-diagrams.tsx';
import { SearchView } from './reader-search.tsx';
import { PlansView } from './reader-plans.tsx';
import { LensView } from './reader-lens.tsx';

type Route =
  | { kind: 'home' }
  | { kind: 'search'; query: string; legacyCollection?: string }
  | { kind: 'topic'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'doc'; id: string; fragment: string }
  | { kind: 'plans'; group?: PlanGroup; slug?: string }
  | { kind: 'lens' };
type Bootstrap = PlansPayload & {
  config: ReaderConfig; catalog: CatalogDocument[]; map: CoverageMap; navigation: EditorialNavigation;
  issues: NonNullable<Catalog['issues']>; blueprint?: ReaderBlueprint; auditSummary?: WikiAuditSummary;
  lensSummary?: ChangeLensReport['summary'];
  lensReviewCount?: number;
};
type DocumentResponse = KnowledgeDocument & { canonicalReference?: string };

function parseRoute(): Route {
  const url = readerUrl(location.href);
  const params = url.searchParams;
  const view = params.get('view');
  if (view === 'plans' || view === 'specs') {
    const group = params.get('group');
    return { kind: 'plans', group: group === 'active' || group === 'archived' ? group : undefined, slug: params.get('plan') ?? params.get('spec') ?? undefined };
  }
  if (view === 'lens') return { kind: 'lens' };
  const id = params.get('doc');
  if (id) return { kind: 'doc', id, fragment: decode(url.hash.slice(1)) };
  const section = params.get('section');
  if (section) return { kind: 'section', id: section };
  const topic = params.get('topic');
  if (topic) return { kind: 'topic', id: topic };
  const legacyCollection = params.get('collection');
  if (params.has('search') || legacyCollection) return { kind: 'search', query: params.get('q') ?? '', legacyCollection: legacyCollection ?? undefined };
  return { kind: 'home' };
}

function projectKey(projectId: string | null, suffix: string): string | null {
  return projectId ? `lumine:${projectId}:${suffix}` : null;
}

// File snapshots in different folders can share sessionStorage in a tab.
// Scope the switch guard to the entry point, without storing local paths.
function activeProjectKey(staticMode: boolean): string {
  if (!staticMode) return 'lumine:active-project';
  // This only selects a session key. Check the actual project ID for changes.
  const path = location.pathname;
  let hash = 2166136261;
  for (let i = 0; i < path.length; i++) hash = Math.imul(hash ^ path.charCodeAt(i), 16777619);
  return 'lumine:static-project:' + path.length + '-' + (hash >>> 0).toString(36);
}

function projectTitle(data: Bootstrap): string | undefined {
  const configured = data.config.displayName?.trim();
  if (configured) return configured;
  if (data.navigation.mode !== 'editorial') return;
  return data.catalog.find((doc) =>
    doc.collection === 'wiki' && doc.id === data.navigation.overview && doc.type === 'overview' && doc.status === 'current',
  )?.title.trim() || undefined;
}

function statusMessage(doc: KnowledgeDocument, locale: Locale): string | null {
  const t = (key: string) => translate(locale, key);
  if (doc.collection === 'validation') return null;
  if (doc.freshness === 'conflict' || doc.semanticReview.status === 'issues') return t('conflict');
  if (doc.freshness === 'missing-source') return t('missingSource');
  if (doc.freshness === 'stale') return t('sourceChanged');
  if (doc.freshness === 'unverified') return t('unverified');
  if (doc.semanticReview.status === 'outdated') return t('reviewOutdated');
  return null;
}

type EditorialSection = EditorialNavigation['groups'][number]['sections'][number];

function sectionHref(id: string) { return readerHref(`?section=${encodeURIComponent(id)}`); }

function documentsFor(section: EditorialSection, catalog: CatalogDocument[]) {
  const byId = new Map(catalog.map((doc) => [doc.id, doc]));
  return section.documents.flatMap((id) => {
    const doc = byId.get(id);
    return doc ? [doc] : [];
  });
}

// Preserve authored introductions and keep old section URLs addressable.
function directDocument(section: EditorialSection, catalog: CatalogDocument[]) {
  if (section.description?.trim() || section.documents.length !== 1) return;
  return catalog.find((doc) => doc.id === section.documents[0] && doc.status === 'current');
}

function stackArticle(data: Bootstrap) {
  const byId = new Map(data.catalog.map((doc) => [doc.id, doc]));
  for (const group of data.navigation.groups) {
    for (const section of group.sections) {
      for (const id of section.documents) {
        const doc = byId.get(id);
        if (doc && doc.id !== data.navigation.overview && doc.collection === 'wiki' &&
          doc.status === 'current' && doc.pillars?.includes('tech-stack')) return doc;
      }
    }
  }
}

function EditorialSidebar({ data, route, locale, onSection, onDocument }: {
  data: Bootstrap; route: Route; locale: Locale;
  onSection: (id: string) => void; onDocument: (id: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const firstSection = data.navigation.groups.find((group) => group.id === 'understand')?.sections[0]?.id;
  const overviewDoc = data.navigation.overview ? data.catalog.find((doc) => doc.id === data.navigation.overview) : undefined;
  return <nav className="editorial-nav" aria-label={t('tree')}>
    {data.navigation.groups.map((group) => (!!group.sections.length || (group.id === 'understand' && !!overviewDoc)) && <section key={group.id} aria-label={t(group.id)}>
      <h2>{t(group.id)}</h2>
      {group.id === 'understand' && overviewDoc && (
        <div className="nav-section nav-overview-entry">
          <a
            className="nav-section-link"
            href={documentHref(overviewDoc.id)}
            aria-current={route.kind === 'doc' && route.id === overviewDoc.id ? 'page' : undefined}
            onClick={(event) => { event.preventDefault(); onDocument(overviewDoc.id); }}
          >
            {t('overviewNav')}
          </a>
        </div>
      )}
      {group.sections.map((section) => {
        const docs = documentsFor(section, data.catalog);
        const active = route.kind === 'section' && route.id === section.id;
        const direct = directDocument(section, data.catalog);
        if (direct) return <div className="nav-section" key={section.id}>
          <a className="nav-section-link" href={documentHref(direct.id)}
            aria-current={active || (route.kind === 'doc' && route.id === direct.id) ? 'page' : undefined}
            onClick={(event) => { event.preventDefault(); onDocument(direct.id); }}>{section.title}</a>
        </div>;
        const expand = expanded[section.id] ?? (active || route.kind === 'doc' && section.documents.includes(route.id) || section.id === firstSection && route.kind === 'home');
        const preview = route.kind === 'home' && section.id === firstSection && expanded[section.id] === undefined;
        return <div className="nav-section" key={section.id}>
          <div className="nav-section-heading"><a className="nav-section-link" href={sectionHref(section.id)} aria-current={active ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onSection(section.id); }}>{section.title}</a>{!!docs.length && <button className="nav-section-toggle" aria-label={`${t('sectionToggle')} ${section.title}`} aria-expanded={expand} onClick={() => setExpanded((previous) => ({ ...previous, [section.id]: !expand }))}><span aria-hidden="true">{expand ? '−' : '+'}</span></button>}</div>
          {expand && !!docs.length && <ul>{(preview ? docs.slice(0, 5) : docs).map((doc) => <li key={doc.id}><a href={documentHref(doc.id)} aria-current={route.kind === 'doc' && route.id === doc.id ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onDocument(doc.id); }}>{doc.title}</a></li>)}{preview && docs.length > 5 && <li><a href={sectionHref(section.id)} onClick={(event) => { event.preventDefault(); onSection(section.id); }}>{t('browse')}</a></li>}</ul>}
        </div>;
      })}
    </section>)}
  </nav>;
}

function DocumentEntries({ docs, locale, onDocument }: {
  docs: CatalogDocument[]; locale: Locale; onDocument: (id: string) => void;
}) {
  return <ul className="reading-entries">{docs.map((doc) => <li key={doc.id}>
    <a href={documentHref(doc.id)} onClick={(event) => { event.preventDefault(); onDocument(doc.id); }}>
      <div><strong>{doc.title}</strong>{doc.status === 'historical' || doc.status === 'proposed' ? <small>{translate(locale, doc.status)}</small> : null}</div>
      <span className="entry-arrow" aria-hidden="true">↗</span>
      {doc.summary && <p>{doc.summary}</p>}
    </a>
  </li>)}</ul>;
}

function HomeView({ data, projectId, locale, onSection, onDocument, onCopy }: {
  data: Bootstrap; projectId: string | null; locale: Locale;
  onSection: (id: string) => void; onDocument: (id: string) => void; onCopy: (value: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const projectName = projectTitle(data) || t('unknownProject');
  const overview = data.catalog.find((doc) => doc.id === data.navigation.overview);
  const stack = stackArticle(data);
  const blueprint = data.blueprint;
  function sectionLink(section: EditorialSection) {
    const direct = directDocument(section, data.catalog);
    return {
      href: direct ? documentHref(direct.id) : sectionHref(section.id),
      onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        if (direct) onDocument(direct.id);
        else onSection(section.id);
      }
    };
  }
  const lastKey = projectKey(projectId, 'last-document');
  const lastId = lastKey ? safeRead(lastKey) : '';
  const last = data.catalog.find((item) => item.id === lastId && item.collection === 'wiki' && item.status === 'current');
  const understand = data.navigation.groups.find((group) => group.id === 'understand')?.sections ?? [];
  const visibleSections = understand.filter((section) => documentsFor(section, data.catalog).some((doc) => doc.id !== overview?.id));
  const featured = visibleSections.filter((section, index) => index === 0 || documentsFor(section, data.catalog).some((doc) => doc.editorialRole === 'scenario'));
  const further = visibleSections.filter((section) => !featured.includes(section));
  return <div className="home-page">
    {data.config.staticMode && <div className="static-banner" role="status"><strong>{t('staticSnapshot')}</strong><span>{t('exportedAt')} {formatDate(locale, data.config.exportedAt)}</span>{data.config.snapshotId && <code>{data.config.snapshotId}</code>}</div>}
    <section className="home-hero">
      <h1>{projectName}</h1>
      {overview?.summary && <p>{overview.summary}</p>}
      {(overview || stack) && <div className="hero-actions">
        {overview && <a className="primary" href={documentHref(overview.id)} onClick={(event) => { event.preventDefault(); onDocument(overview.id); }}>{t('overview')}</a>}
        {stack && <a className="stack-link" href={documentHref(stack.id)} title={stack.title}
          onClick={(event) => { event.preventDefault(); onDocument(stack.id); }}>{t('stackLink')} <span aria-hidden="true">↗</span></a>}
      </div>}
    </section>
    {featured.map((section) => {
      const docs = documentsFor(section, data.catalog).filter((doc) => doc.id !== overview?.id);
      return <section className="home-reading-section" key={section.id}>
        <header><div><h2>{section.title}</h2>{section.description && <p>{section.description}</p>}</div>
          {docs.length > 6 && <a href={sectionHref(section.id)} onClick={(event) => { event.preventDefault(); onSection(section.id); }}>{t('browse')}</a>}
        </header>
        <DocumentEntries docs={docs.slice(0, 6)} locale={locale} onDocument={onDocument} />
      </section>;
    })}
    {!overview && !visibleSections.length && <section className="status-panel"><p>{data.catalog.length ? t('noMap') : t('empty')}</p><button onClick={() => onCopy(locale === 'zh-CN' ? '请根据当前项目的真实源码和已有文档整理 Repo Wiki，建立项目总览和业务入口。保留人工修改和已确认决定。' : 'Organize the Repo Wiki from the current project and its docs. Add an overview and capability entrances. Preserve human edits and decisions.')}>{t('copyResume')}</button></section>}
    <div className="home-secondary">{data.navigation.groups.filter((group) => group.id !== 'understand' && group.sections.length).map((group) => <section key={group.id}>
      <h2>{t(group.id)}</h2>
      <ul>{group.sections.map((section) => <li key={section.id}><a {...sectionLink(section)}>{section.title}</a></li>)}</ul>
    </section>)}</div>
    {!!further.length && <section className="home-further"><h2>{t('explore')}</h2><ul>{further.map((section) => <li key={section.id}><a {...sectionLink(section)}><strong>{section.title}</strong>{section.description && <p>{section.description}</p>}</a></li>)}</ul></section>}
    {last && <p className="continue-reading">{t('continue')} <a href={documentHref(last.id)} onClick={(event) => { event.preventDefault(); onDocument(last.id); }}>{last.title}</a></p>}
    {blueprint && <details className="pillar-overview">
      <summary>{t('pillarOverview')}</summary>
      <p className="pillar-note">{t('requiredPillarsHint')}</p>
      {data.auditSummary && <div className="meta-tags">
        <span>{locale === 'zh-CN' ? `含架构映射的文章 ${data.auditSummary.codemapDocs} 篇` : `Articles with code maps (${data.auditSummary.codemapDocs})`}</span>
        <span>{locale === 'zh-CN' ? `含决策卡的文章 ${data.auditSummary.decisionDocs} 篇` : `Articles with decision cards (${data.auditSummary.decisionDocs})`}</span>
      </div>}
      {(['required', 'recommended', 'not_applicable'] as const).map((group) => {
        const topics = blueprint.pillars.filter((item) => item.applicability === group);
        if (!topics.length) return null;
        const label = group === 'required' ? 'requiredPillarsLabel' : group === 'recommended' ? 'recommendedPillars' : 'pillarNA';
        return <section className="pillar-group" key={group}>
          <h2>{t(label)} {group !== 'not_applicable' && `${topics.filter((item) => item.status === 'covered').length}/`}{topics.length}</h2>
          <div className="pillar-grid">{topics.map((pillar) => {
            const statusKey = pillar.status === 'covered' ? 'pillarCovered' : pillar.status === 'partial' ? 'pillarPartial' : pillar.status === 'not_applicable' ? 'pillarNA' : 'pillarMissing';
            return <div key={pillar.id} className="pillar-card" data-status={pillar.status}>
              <div className="pillar-card-head"><strong>{pillar.title}</strong><span className="pillar-badge" data-status={pillar.status}>{t(statusKey)}</span></div>
              {pillar.documents.length ? <div className="pillar-links">{pillar.documents.map((docId) => {
                const doc = data.catalog.find((item) => item.id === docId);
                if (pillar.status === 'covered' && !doc?.pillars?.includes(pillar.id)) return null;
                return doc ? <a key={docId} href={documentHref(docId)} onClick={(event) => { event.preventDefault(); onDocument(docId); }}>{doc.title}</a> : null;
              })}</div> : <p className="pillar-hint">{pillar.suggestion ?? pillar.question}</p>}
            </div>;
          })}</div>
        </section>;
      })}
    </details>}
  </div>;
}

function SectionView({ data, id, locale, onDocument, onHome }: {
  data: Bootstrap; id: string; locale: Locale; onDocument: (id: string) => void; onHome: () => void;
}) {
  const t = (key: string) => translate(locale, key);
  const group = data.navigation.groups.find((entry) => entry.sections.some((section) => section.id === id));
  const section = group?.sections.find((entry) => entry.id === id);
  if (!section || !group) return <div className="status-panel error"><p>{t('fragmentMissing')}</p><button onClick={onHome}>{t('home')}</button></div>;
  const docs = documentsFor(section, data.catalog);
  return <section className="topic-page"><header className="page-heading">
    <p className="eyebrow">{t(group.id)}</p><h1>{section.title}</h1>{section.description && <p>{section.description}</p>}
    </header>{docs.length ? <DocumentEntries docs={docs} locale={locale} onDocument={onDocument} /> : <p className="status-panel">{t('noTopicDocs')}</p>}
  </section>;
}

function TopicView({ data, id, locale, onDocument, onTopic, onCopy }: {
  data: Bootstrap; id: string; locale: Locale;
  onDocument: (id: string, fragment?: string) => void; onTopic: (id: string) => void; onCopy: (value: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const topic = data.map.topics.find((item) => item.id === id);
  if (!topic) return <div className="status-panel error"><p>{t('fragmentMissing')}</p><button onClick={() => onTopic(data.map.topics[0]?.id ?? '')}>{t('tree')}</button></div>;
  const children = data.map.topics.filter((item) => item.parentId === id);
  const docs = topic.documentRefs.map(splitReference).map(({ id, fragment }) => ({ doc: data.catalog.find((entry) => entry.id === id), fragment })).filter((entry): entry is { doc: CatalogDocument; fragment: string } => !!entry.doc);
  return <div className="topic-page"><header className="page-heading"><div className="meta-tags eyebrow"><span>{t('topics')}</span><span>{t(topic.status)}</span></div><h1>{topic.title}</h1>{topic.reason && <p>{topic.reason}</p>}</header>
    {!!topic.questions.length && <section className="topic-questions"><h2>{locale === 'zh-CN' ? '本主题回答' : 'Questions this topic answers'}</h2><ul>{topic.questions.map((question) => <li key={question}>{question}</li>)}</ul></section>}
    {!!children.length && <section className="topic-children"><h2>{t('topics')}</h2><div className="topic-grid">{children.map((child) => <a key={child.id} href={readerHref(`?topic=${encodeURIComponent(child.id)}`)} onClick={(event) => { event.preventDefault(); onTopic(child.id); }}><strong>{child.title}</strong><span>{t(child.status)}</span></a>)}</div></section>}
    <section className="topic-documents"><h2>{t('knowledge')}</h2>{docs.length ? <div className="reading-list">{docs.map(({ doc, fragment }) => <a key={`${doc.id}#${fragment}`} href={documentHref(doc.id, fragment)} onClick={(event) => { event.preventDefault(); onDocument(doc.id, fragment); }}><strong>{doc.title}</strong><span>{doc.summary}</span></a>)}</div> : <p className="status-panel">{t('noTopicDocs')}</p>}</section>
    {topic.status !== 'covered' && <button onClick={() => onCopy(locale === 'zh-CN' ? `请从知识主题 ${topic.id} 继续整理；先核对现有正文、来源和缺口，保留人工修改。` : `Continue topic ${topic.id}. Check existing text, sources and gaps, and preserve human edits.`)}>{t('copyResume')}</button>}
  </div>;
}

function Related({ id, data, locale, onDocument, onTopic }: {
  id: string; data: Bootstrap; locale: Locale; onDocument: (id: string) => void; onTopic: (id: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [result, setResult] = useState<RelatedResult | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const boundary = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); } }, { rootMargin: '300px' });
    if (boundary.current) observer.observe(boundary.current);
    return () => observer.disconnect();
  }, [id]);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    setResult(null); setError(false);
    void fetchRelatedData(id, controller.signal).then(setResult).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [id, retry, visible]);
  return <section ref={boundary} className="related-section"><h2>{t('relatedDocuments')}</h2>
    {error && <div className="status-panel error"><p>{t('loadError')}</p><button onClick={() => setRetry((current) => current + 1)}>{t('retry')}</button></div>}
    {!error && !result && <p role="status">{t('loading')}</p>}
    {result && (result.relations.length ? <div className="related-list">{result.relations.map((relation, index) => <div key={`${relation.target}-${index}`}>
      <div className="meta-tags"><small>{t(relation.direction === 'in' ? 'incoming' : 'outgoing')}</small><small>{t(relation.kind)}</small></div>
      {data.map.topics.some((item) => item.id === relation.target) ? <a href={readerHref(`?topic=${encodeURIComponent(relation.target)}`)} onClick={(event) => { event.preventDefault(); onTopic(relation.target); }}>{relation.title ?? relation.target}</a>
        : <a href={documentHref(relation.target)} onClick={(event) => { event.preventDefault(); onDocument(relation.target); }}>{relation.title ?? data.catalog.find((item) => item.id === relation.target)?.title ?? relation.target}</a>}
      {relation.note && <p>{relation.note}</p>}
    </div>)}</div> : <p className="subtle-note">{t('noRelated')}</p>)}
  </section>;
}

function DocumentView({ doc, data, locale, projectId, fragment, onDocument, onTopic, onSource, onReference, onDiagram, onCopy, onMissing, onFragment }: {
  doc: KnowledgeDocument; data: Bootstrap; locale: Locale; projectId: string | null; fragment: string;
  onDocument: (id: string, fragment?: string) => void; onTopic: (id: string) => void;
  onSource: (documentId: string, sourceId: string, symbol?: string) => void; onReference: (from: string, target: string) => void;
  onDiagram: (diagram: Diagram, walkthrough?: DiagramWalkthrough) => void;
  onCopy: (value: string) => void; onMissing: () => void; onFragment: (fragment: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [currentSection, setCurrentSection] = useState('');

  const currentSectionChanged = useCallback((id: string) => setCurrentSection(id), []);
  const warning = statusMessage(doc, locale);
  const quietStatus = doc.freshness === 'unverified';
  const scrollKey = projectKey(projectId, `scroll:${doc.id}`);
  useEffect(() => {
    if (fragment || !scrollKey) return;
    const saved = Number(safeRead(scrollKey));
    requestAnimationFrame(() => window.scrollTo(0, Number.isFinite(saved) ? saved : 0));
  }, [doc.id, scrollKey]);
  const firstHeading = doc.sections[0];
  const titleId = firstHeading?.level === 1 && firstHeading.title === doc.title ? firstHeading.id : undefined;
  const sections = doc.sections.filter((section) => section.id !== titleId);
  const review = doc.semanticReview;
  const section = doc.sections.find((item) => item.id === (fragment || currentSection));
  const handoff = () => {
    const reference = `${doc.id}${section ? '#' + section.id : fragment ? '#' + fragment : ''}`;
    const project = projectTitle(data) || projectId || t('unknownProject');
    return locale === 'zh-CN' ? [
      `请解释「${doc.title}${section ? ' / ' + section.title : ''}」当前如何运作，以及有哪些适用限制。`,
      `项目 ${project}${projectId && projectId !== project ? ' (' + projectId + ')' : ''}`, `知识引用 ${reference}`, `内容版本 ${doc.revision}`,
      '请沿知识库提供的来源核对关键结论。'
    ].join('\n') : [
      `Explain how "${doc.title}${section ? ' / ' + section.title : ''}" works today and which limitations apply.`,
      `Project ${project}${projectId && projectId !== project ? ' (' + projectId + ')' : ''}`, `Knowledge reference ${reference}`, `Content revision ${doc.revision}`,
      'Verify key conclusions against the linked sources.'
    ].join('\n');
  };
  const contents = <nav aria-label={t('contents')}>{sections.length ? sections.map((entry) => <a key={entry.id} className={`toc-level-${Math.min(entry.level, 4)}`} href={isOffline() ? documentHref(doc.id, entry.id) : `#${encodeURIComponent(entry.id)}`} aria-current={currentSection === entry.id ? 'location' : undefined} onClick={(event) => { event.preventDefault(); onFragment(entry.id); }}>{entry.title}</a>) : <p>{t('noToc')}</p>}</nav>;
  return <div className="document-layout"><article className="document">
    <header className="doc-header"><div className="meta-tags eyebrow">{documentMetaParts(locale, doc).map((part) => <span key={part}>{part}</span>)}</div>
      <h1 id={titleId} tabIndex={titleId ? -1 : undefined}>{doc.title}</h1>{doc.summary && <p className="doc-summary">{doc.summary}</p>}{doc.normativeScope && <p className="normative-scope">{doc.normativeScope}</p>}
      {doc.collection === 'validation' && <p className="validation-note">{t('validationLimit')}</p>}
      {(doc.reading?.question || doc.pillars?.length || doc.sources.length > 0) && (
        <div className="doc-cockpit">
          {doc.reading?.question && (
            <p className="doc-cockpit-question"><span>{t('coreQuestion')}</span>{doc.reading.question}</p>
          )}
          {!!doc.pillars?.length && (
            <div className="doc-cockpit-pillars">
              {doc.pillars.map((pillar) => <span key={pillar} className="doc-pillar-chip">{pillarLabel(locale, pillar)}</span>)}
            </div>
          )}
          {doc.sources.length > 0 && (
            <div className="doc-quick-jumps" aria-label={t('quickJump')}>
              <span className="doc-quick-label">{t('quickJump')}:</span>
              {doc.sources.slice(0, 6).map((source) => (
                <button
                  key={source.id}
                  type="button"
                  className="doc-jump-chip"
                  onClick={() => onSource(doc.id, source.id, source.symbol)}
                >
                  <code>{source.symbol ? `${source.path.split('/').pop()}#${source.symbol}` : source.path.split('/').pop()}</code>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {warning && <div className={quietStatus ? 'document-source-note' : `document-warning ${doc.freshness === 'conflict' ? 'danger' : ''}`} role="status">{quietStatus ? locale === 'zh-CN' ? '来源尚未复核' : 'Sources have not been reviewed' : warning} <button onClick={() => document.getElementById('document-evidence')?.scrollIntoView({ block: 'start' })}>{t('sourceDetails')}</button></div>}
      <div className="doc-actions">
        <button className="quiet-action" onClick={() => onCopy(handoff())}><Copy size={15} aria-hidden="true" />{t('copyQuestion')}</button>
        <a href="#document-evidence" onClick={(event) => { event.preventDefault(); const evidence = document.getElementById('document-evidence'); evidence?.scrollIntoView(); evidence?.focus({ preventScroll: true }); }}>{t('sources')}</a>
        <div className="compact-contents"><DialogTrigger><AriaButton className="quiet-action"><List size={16} aria-hidden="true" />{t('contents')}</AriaButton><Popover className="contents-popover" placement="bottom end"><Dialog aria-label={t('contents')}>{contents}</Dialog></Popover></DialogTrigger></div>
      </div>
    </header>
    <MarkdownBody doc={doc} catalog={data.catalog} defaultRepoId={data.config.repositories?.[0]?.id} locale={locale} fragment={fragment} titleId={titleId} onDocument={onDocument} onFragment={onFragment} onSource={onSource} onReference={onReference} onDiagram={onDiagram} onMissing={onMissing} onCurrentSection={currentSectionChanged} />
    <section id="document-evidence" className="document-evidence" tabIndex={-1}><h2>{t('sources')}</h2>
      <p>{t('sourceLimit')}</p>
      <div className="doc-actions"><button onClick={() => onCopy(`${doc.id}${fragment ? `#${fragment}` : ''}`)}>{t('copiedReference')}</button><button onClick={() => download(`${doc.title}.md`, doc.markdown, 'text/markdown;charset=utf-8')}>{t('exportMarkdown')}</button></div>
      <details><summary>{t('pageSources')}<span className="inline-count">({doc.sources.length})</span></summary><div className="page-source-list">{Object.entries(doc.sources.reduce<Record<string, typeof doc.sources>>((groups, source) => {
        const topDir = source.path.includes('/') ? `${source.repoId}/${source.path.split('/')[0]}` : source.repoId;
        (groups[topDir] ??= []).push(source);
        return groups;
      }, {})).map(([group, items]) => <div key={group} className="source-group">
        <p className="source-group-label">{group} ({items.length})</p>
        {items.map((source) => <a key={source.id} href={evidenceHref({ kind: 'source', documentId: doc.id, sourceId: source.id, symbol: source.symbol }, location.href)} onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); onSource(doc.id, source.id, source.symbol); } }}>
          <strong>{sourceTitle(source, data.catalog, locale)}{source.symbol && <code className="source-symbol-badge">{source.symbol}</code>}</strong>
          <span>{source.repoId} / {source.path}</span>
          {source.startLine && <small>L{source.startLine}{source.endLine ? `–${source.endLine}` : ''}</small>}
        </a>)}
      </div>)}</div></details>
      <details><summary>{t('review')}<span className="inline-count">({t(review.status)})</span></summary><dl className="review-data"><div><dt>{t('checkedAt')}</dt><dd>{formatDate(locale, doc.checkedAt)}</dd></div>{review.reviewedAt && <div><dt>{t('review')}</dt><dd className="meta-tags"><span>{formatDate(locale, review.reviewedAt)}</span><span>{review.reviewer?.kind} / {review.reviewer?.role}</span></dd></div>}{(['scope', 'limitations', 'findings'] as const).map((key) => review[key]?.length ? <div key={key}><dt>{t(key)}</dt><dd><ul>{review[key]!.map((item) => <li key={item}>{item}</li>)}</ul></dd></div> : null)}</dl></details>
    </section>
    <Related id={doc.id} data={data} locale={locale} onDocument={onDocument} onTopic={onTopic} />
  </article><aside className="doc-aside"><p className="contents-title">{t('contents')}</p>{contents}</aside></div>;
}

function ReaderApp() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const [data, setData] = useState<Bootstrap | null>(null);
  const [locale, setLocale] = useState<Locale>('en');
  const [bootstrapError, setBootstrapError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [projectNotice, setProjectNotice] = useState('');
  const [chunkStale, setChunkStale] = useState(false);
  const [docState, setDocState] = useState<{ value: KnowledgeDocument | null; pending: boolean; error: string }>({ value: null, pending: false, error: '' });
  const [docRetry, setDocRetry] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [focusReading, setFocusReading] = useState(false);
  const [panel, setPanel] = useState<ReaderPanel | null>(() => parseEvidence(location.href));
  const [diagram, setDiagram] = useState<{ diagram: Diagram; walkthrough?: DiagramWalkthrough } | null>(null);
  const [toast, setToast] = useState('');
  const menuButton = useRef<HTMLButtonElement>(null);
  const readingOrigin = useRef<{ url: string; scroll: number; trigger: HTMLElement | null; offset: number } | null>(null);
  const dataRef = useRef<Bootstrap | null>(null);
  const bootstrapRevision = useRef(0);
  const t = (key: string) => translate(locale, key);
  const projectId = data?.config.projectId ?? null;

  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 4500);
  }, []);
  const exportOffline = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const response = await fetch('/api/export/offline', { headers: { 'X-Lumine-Export': '1' }, mode: 'same-origin', cache: 'no-store' });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('application/zip')) {
        notify(t(response.status === 409 ? 'offlineBusy' : response.status === 503 ? 'offlineMissing' : 'offlineFailed'));
        return;
      }
      const filename = response.headers.get('content-disposition')?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      download(filename ? decodeURIComponent(filename) : 'lumine-offline.zip', await response.blob());
      notify(t('offlineStarted'));
    } catch {
      notify(t('offlineFailed'));
    } finally {
      setExporting(false);
    }
  };
  const onFragmentMissing = useCallback(() => notify(translate(locale, 'fragmentMissing')), [locale, notify]);
  const focusWorkspace = useCallback(() => requestAnimationFrame(() => document.getElementById('workspace')?.focus({ preventScroll: true })), []);
  const navigate = useCallback((url: string) => {
    history.pushState({}, '', readerHref(url));
    const next = parseRoute();
    setRoute(next);
    setPanel(null);
    setMenuOpen(false);
    window.scrollTo(0, 0);
    if (next.kind !== 'doc' || !next.fragment) focusWorkspace();
  }, [focusWorkspace]);
  const onDocument = useCallback((id: string, fragment = '') => navigate(documentHref(id, fragment)), [navigate]);
  const onTopic = useCallback((id: string) => { if (id) navigate(`?topic=${encodeURIComponent(id)}`); else navigate(homeHref()); }, [navigate]);
  const onSection = useCallback((id: string) => navigate(sectionHref(id)), [navigate]);
  const onHome = useCallback(() => navigate(homeHref()), [navigate]);
  const onSearch = useCallback(() => navigate('?search=1'), [navigate]);
  const onPlans = useCallback((group?: PlanGroup, slug?: string) => navigate(plansRoute(group, slug)), [navigate]);
  const onLens = useCallback(() => navigate('?view=lens'), [navigate]);
  const openDiagram = useCallback((next: Diagram, walkthrough?: DiagramWalkthrough) => setDiagram({ diagram: next, walkthrough }), []);
  const onFragment = useCallback((fragment: string) => {
    const current = parseRoute();
    if (current.kind !== 'doc') return;
    const target = document.getElementById(fragment);
    if (!target && current.fragment === fragment) { notify(t('fragmentMissing')); return; }
    if (current.fragment !== fragment) history.pushState({}, '', documentHref(current.id, fragment));
    setRoute({ ...current, fragment });
    target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [locale, notify]);
  const rememberReadingOrigin = useCallback(() => {
    const trigger = document.activeElement instanceof HTMLElement && document.activeElement.closest('.document, .plan-prose') ? document.activeElement : null;
    readingOrigin.current = { url: withoutEvidence(location.href), scroll: window.scrollY, trigger, offset: trigger?.getBoundingClientRect().top ?? 0 };
  }, []);
  const openEvidence = useCallback((next: EvidencePanel, replace = false) => {
    if (!parseEvidence(location.href)) rememberReadingOrigin();
    const href = evidenceHref(next, location.href);
    if (replace) history.replaceState(history.state, '', href);
    else history.pushState({ ...history.state, evidenceDepth: (Number(history.state?.evidenceDepth) || 0) + 1 }, '', href);
    setPanel(next);
  }, [rememberReadingOrigin]);
  const onSource = useCallback((documentId: string, sourceId: string, symbol?: string, focusStartLine?: number, focusEndLine?: number, replace = false) => openEvidence({ kind: 'source', documentId, sourceId, symbol, focusStartLine, focusEndLine }, replace), [openEvidence]);
  const onDirectSource = useCallback((repoId: string, path: string, symbol?: string) => openEvidence({ kind: 'direct-source', repoId: repoId || dataRef.current?.config.repositories[0]?.id || 'project', path, symbol }), [openEvidence]);
  const onReference = useCallback((from: string, target: string) => openEvidence({ kind: 'reference', from, target }), [openEvidence]);
  const closeEvidence = useCallback(() => {
    if (parseEvidence(location.href)) {
      const depth = Number(history.state?.evidenceDepth);
      if (Number.isInteger(depth) && depth > 0) { history.go(-depth); return; }
      history.replaceState({}, '', withoutEvidence(location.href));
      setRoute(parseRoute());
    }
    setPanel(null);
  }, []);
  const resolveDocument = useCallback((id: string, fragment = '') => {
    history.replaceState({}, '', documentHref(id, fragment));
    setPanel(null); setRoute(parseRoute()); window.scrollTo(0, 0); focusWorkspace();
  }, [focusWorkspace]);
  const readCode = useCallback((reading: CodeReading, trigger: HTMLButtonElement) => {
    trigger.focus({ preventScroll: true });
    rememberReadingOrigin();
    setPanel({ kind: 'code', reading });
  }, [rememberReadingOrigin]);
  const onText = useCallback((title: string, content: string) => setPanel({ kind: 'text', title, content }), []);
  const onCopy = useCallback((value: string) => { void copyText(value).then((copied) => { if (copied) notify(translate(locale, 'copied')); else { notify(translate(locale, 'copyUnavailable')); setPanel({ kind: 'text', title: translate(locale, 'copyManually'), content: value }); } }); }, [locale, notify]);

  const loadBootstrap = useCallback(async (force = false) => {
    setRefreshing(true); setBootstrapError('');
    try {
      let config: ReaderConfig, catalog: Catalog, map: KnowledgeMap, blueprint: ReaderBlueprint | undefined, auditSummary: WikiAuditSummary | undefined;
      const plansRequest = fetchPlansData().catch((): PlansPayload => ({ plans: [], latestVerify: null }));
      let plansData: PlansPayload;
      const staticMode = isStaticMode();
      if (staticMode) {
        const [boot, plansRes] = await Promise.all([
          loadStaticBootstrap(force),
          plansRequest,
        ]);
        config = boot.config; catalog = boot.catalog; map = boot.map; blueprint = boot.blueprint; auditSummary = boot.auditSummary;
        plansData = plansRes;
      } else {
        const [cfg, cat, mp, plansRes] = await Promise.all([
          api<ReaderConfig>('/api/config'),
          api<Catalog>('/api/catalog'),
          api<KnowledgeMap>('/api/map'),
          plansRequest,
        ]);
        config = cfg; catalog = cat; map = mp;
        plansData = plansRes;
      }
      const { navigation } = map;
      const activeKey = activeProjectKey(staticMode);
      const previousProject = dataRef.current ? dataRef.current.config.projectId : safeRead(activeKey) || null;
      const changed = shouldResetProject(dataRef.current !== null, previousProject, config.projectId);
      const languageKey = projectKey(config.projectId, 'ui-locale');
      const savedLocale = languageKey ? safeRead(languageKey) : '';
      const nextLocale = savedLocale === 'zh-CN' || savedLocale === 'en' ? savedLocale : config.locale;
      if (changed) { setProjectNotice(translate(nextLocale, 'serviceChanged')); history.replaceState({}, '', homeHref()); setRoute({ kind: 'home' }); setDocState({ value: null, pending: false, error: '' }); setPanel(null); setDiagram(null); }
      safeWrite(activeKey, config.projectId ?? '');
      setLocale(nextLocale);
      const preserved = !changed && dataRef.current ? dataRef.current : null;
      const next: Bootstrap = {
        config,
        // Only a full refresh replaces the catalog. Background summaries must
        // not reload the open document and reset its interactive canvases.
        catalog: catalog.documents.slice(),
        map,
        navigation,
        issues: [...catalog.issues ?? [], ...navigation.issues],
        blueprint: blueprint ?? preserved?.blueprint,
        auditSummary: auditSummary ?? preserved?.auditSummary,
        plans: plansData.plans ?? [],
        groups: plansData.groups,
        latestVerify: plansData.latestVerify ?? null,
        lensSummary: preserved?.lensSummary,
        lensReviewCount: preserved?.lensReviewCount,
      };
      const rev = ++bootstrapRevision.current;
      dataRef.current = next; setData(next);
      setBootstrapError('');

      if (!staticMode) {
        void api<BlueprintPayload>('/api/blueprint').then((bp) => {
          if (bp && bootstrapRevision.current === rev && dataRef.current) {
            const updated: Bootstrap = { ...dataRef.current, blueprint: bp.blueprint, auditSummary: bp.auditSummary };
            dataRef.current = updated;
            setData(updated);
          }
        }).catch(() => {});
      }
      void fetchLensData('working').then((lensRes) => {
        if (lensRes && bootstrapRevision.current === rev && dataRef.current) {
          const updated: Bootstrap = { ...dataRef.current, lensSummary: lensRes.summary, lensReviewCount: lensReviewCount(lensRes) };
          dataRef.current = updated;
          setData(updated);
        }
      }).catch(() => {});
    } catch { setBootstrapError(translate(locale, 'loadError')); }
    finally { setRefreshing(false); }
  }, [locale]);

  useEffect(() => { void loadBootstrap(); }, []);
  useEffect(() => {
    const onChunkFailure = (event: PromiseRejectionEvent | ErrorEvent) => {
      const msg = 'reason' in event ? String(event.reason ?? '') : String(event.message ?? '');
      if (/ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) setChunkStale(true);
    };
    window.addEventListener('unhandledrejection', onChunkFailure);
    window.addEventListener('error', onChunkFailure);
    return () => { window.removeEventListener('unhandledrejection', onChunkFailure); window.removeEventListener('error', onChunkFailure); };
  }, []);
  useEffect(() => {
    if (panel || !readingOrigin.current) return;
    const origin = readingOrigin.current;
    readingOrigin.current = null;
    const frame = requestAnimationFrame(() => {
      if (origin.url !== withoutEvidence(location.href) || parseEvidence(location.href)) return;
      if (origin.trigger?.isConnected) {
        origin.trigger.focus({ preventScroll: true });
        window.scrollBy({ top: origin.trigger.getBoundingClientRect().top - origin.offset, behavior: 'instant' });
      } else window.scrollTo({ top: origin.scroll, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [panel]);
  useEffect(() => {
    const changed = () => { const evidence = parseEvidence(location.href); setRoute(parseRoute()); setPanel(evidence); if (!panel && !evidence) focusWorkspace(); };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, [focusWorkspace, panel]);
  useEffect(() => {
    if (route.kind !== 'doc' || !data) return;
    const controller = new AbortController();
    const revision = bootstrapRevision.current;
    const requestedId = route.id, requestedFragment = route.fragment;
    setDocState((previous) => ({ ...previous, pending: true, error: '' }));
    void fetchDocumentData(requestedId, requestedFragment, controller.signal)
      .then((value) => { if (!controller.signal.aborted && revision === bootstrapRevision.current) {
        const current = parseRoute();
        if (current.kind !== 'doc' || current.id !== requestedId) return;
        setDocState({ value, pending: false, error: '' });
        const key = projectKey(data.config.projectId, 'last-document');
        if (key && value.collection === 'wiki') safeWrite(key, value.id);
        const canonical = splitReference(value.canonicalReference ?? `${value.id}${requestedFragment ? '#' + requestedFragment : ''}`);
        const resolvedFragment = current.fragment === requestedFragment ? canonical.fragment : current.fragment;
        if (canonical.id !== requestedId || resolvedFragment !== current.fragment) {
          const id = canonical.id, fragment = resolvedFragment;
          const currentEvidence = parseEvidence(location.href);
          history.replaceState(history.state, '', currentEvidence ? evidenceHref(currentEvidence, documentHref(id, fragment)) : documentHref(id, fragment));
          setRoute({ kind: 'doc', id, fragment });
        }
      } })
      .catch(() => { if (!controller.signal.aborted && revision === bootstrapRevision.current) setDocState((previous) => ({ ...previous, pending: false, error: translate(locale, 'loadError') })); });
    return () => controller.abort();
  }, [route.kind === 'doc' ? route.id : '', data?.catalog, docRetry]);
  useEffect(() => {
    if (route.kind !== 'doc' || docState.value?.id !== route.id) return;
    const key = projectKey(projectId, `scroll:${route.id}`);
    if (!key) return;
    const save = () => safeWrite(key, String(window.scrollY));
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [route.kind === 'doc' ? route.id : '', docState.value?.id, projectId]);
  useEffect(() => {
    if (route.kind === 'doc' && docState.value?.id === route.id && route.fragment.startsWith('source:')) {
      const next: EvidencePanel = { kind: 'source', documentId: route.id, sourceId: route.fragment.slice(7) };
      history.replaceState(history.state, '', evidenceHref(next, withoutEvidence(location.href)));
      setPanel(next);
    }
  }, [route.kind === 'doc' ? route.id : '', route.kind === 'doc' ? route.fragment : '', docState.value?.id]);
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 980px)');
    const close = () => { if (wide.matches) setMenuOpen(false); };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    document.querySelector<HTMLElement>('.mobile-close')?.focus();
  }, [menuOpen]);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menuOpen) { event.preventDefault(); setMenuOpen(false); menuButton.current?.focus(); }
      if (event.key === 'Tab' && menuOpen) {
        // Chromium may still report a layout box for content inside a collapsed details.
        const items = [...document.querySelectorAll<HTMLElement>('.sidebar button,.sidebar a[href],.sidebar summary')]
          .filter((item) => item.tabIndex >= 0 && !item.matches(':disabled')
            && !item.closest('details:not([open]) > :not(summary)') && item.getClientRects().length);
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !panel && !diagram && !(event.target as HTMLElement).closest('input,textarea,[contenteditable="true"]')) {
        event.preventDefault(); onSearch(); requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#wiki-query')?.focus());
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => document.removeEventListener('keydown', keyboard);
  }, [menuOpen, panel, diagram, onSearch]);
  useEffect(() => {
    if (!data) return;
    const current = route.kind === 'doc' ? data.catalog.find((item) => item.id === route.id)?.title
      : route.kind === 'plans' ? t('tabPlans')
        : route.kind === 'lens' ? t('tabLens')
          : route.kind === 'topic' ? data.map.topics.find((item) => item.id === route.id)?.title
            : route.kind === 'section' ? data.navigation.groups.flatMap((group) => group.sections).find((item) => item.id === route.id)?.title
              : route.kind === 'search' ? t('search') : t('home');
    document.title = `${current ?? t('knowledge')} — ${projectTitle(data) || t('unknownProject')}`;
    document.documentElement.lang = locale;
  }, [data, route, locale]);

  if (!data) return <div className="boot-shell"><p role="status">{bootstrapError || t('loading')}</p>{bootstrapError && <button onClick={() => void loadBootstrap()}>{t('retry')}</button>}</div>;
  const projectName = projectTitle(data) || t('unknownProject');
  const selectedDoc = route.kind === 'doc' ? data.catalog.find((item) => item.id === route.id) : null;
  const activeSection = data.navigation.groups.flatMap((group) => group.sections)
    .find((section) => route.kind === 'doc' ? section.documents.includes(route.id) : route.kind === 'section' && section.id === route.id);
  const closeMenu = () => { setMenuOpen(false); menuButton.current?.focus(); };
  const activeDoc = docState.value;
  const displayedDoc = route.kind === 'doc' && activeDoc?.id === route.id ? activeDoc : null;
  const activePlanCount = data.plans.filter((p) => !p.archived).length;
  const lensPendingCount = data.lensReviewCount ?? Math.max(data.lensSummary?.needsSyncDocs ?? 0, data.lensSummary?.baselineDriftDocs ?? 0);
  const inWikiArea = route.kind !== 'plans' && route.kind !== 'lens';
  const showWikiRail = inWikiArea;
  return <CodeReadingContext.Provider value={readCode}>
    <a className="skip-link" href="#workspace" onClick={(event) => { if (isOffline()) { event.preventDefault(); focusWorkspace(); } }}>{t('skip')}</a>
    <div className={`app-shell ${menuOpen ? 'menu-open' : ''} ${focusReading && route.kind === 'doc' ? 'focus-reading' : ''}`}>
      <header className="topbar">
        <div className="topbar-left">
          <button ref={menuButton} className="mobile-menu icon-button" aria-label={t('menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
          <a className="brand" href={homeHref()} onClick={(event) => { event.preventDefault(); onHome(); }}>
            <img className="brand-mark" src={isOffline() ? './assets/brand.svg' : isStaticMode() ? './brand.svg' : '/brand.svg'} width="32" height="32" alt="" />
            <span className="brand-text"><strong>{projectName}</strong><small>{t('projectLibrary')}</small></span>
          </a>
        </div>
        <nav className="workbench-tabs" aria-label={t('projectLibrary')}>
          <a href={homeHref()} aria-current={inWikiArea ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onHome(); }}><BookOpen size={15} aria-hidden="true" />{t('tabWiki')}</a>
          <a href={readerHref('?view=plans')} aria-current={route.kind === 'plans' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onPlans(); }}><Layers size={15} aria-hidden="true" />{t('tabPlans')}{activePlanCount > 0 && <span className="nav-badge">{activePlanCount}</span>}</a>
          <a href={readerHref('?view=lens')} aria-current={route.kind === 'lens' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onLens(); }}><GitCompareArrows size={15} aria-hidden="true" />{t('tabLens')}{lensPendingCount > 0 && <span className="nav-badge warn">{lensPendingCount}</span>}</a>
        </nav>
        <div className="top-actions">
          <button className="top-search" onClick={onSearch}><Search size={15} aria-hidden="true" />{t('search')} <kbd aria-hidden="true">/</kbd></button>
          {route.kind === 'doc' && <button className="icon-button focus-toggle" aria-pressed={focusReading} aria-label={locale === 'zh-CN' ? focusReading ? '退出专注阅读' : '专注阅读' : focusReading ? 'Leave focus reading' : 'Focus reading'} title={locale === 'zh-CN' ? '专注阅读' : 'Focus reading'} onClick={() => setFocusReading((value) => !value)}>{focusReading ? <PanelLeftOpen size={18} /> : <Focus size={18} />}</button>}
          <button className="icon-button" aria-label={refreshing ? t('loading') : t('refresh')} title={t('refresh')} onClick={() => void loadBootstrap(true)} disabled={refreshing}><RefreshCw size={16} className={refreshing ? 'is-refreshing' : ''} /></button>
          {data.config.offlineExport && !isStaticMode() && (
            <button className="icon-button" aria-label={t('exportOffline')} title={t(exporting ? 'packingOffline' : 'exportOffline')}
              aria-busy={exporting} disabled={exporting} onClick={exportOffline}>
              {exporting ? <LoaderCircle size={16} className="is-refreshing" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
            </button>
          )}
          <button onClick={() => { const next = locale === 'en' ? 'zh-CN' : 'en'; setLocale(next); const key = projectKey(projectId, 'ui-locale'); if (key) safeWrite(key, next); }} aria-label={locale === 'en' ? 'Switch interface language: 中文' : '切换界面语言：English'}>{locale === 'en' ? '中文' : 'English'}</button>
        </div>
      </header>
      {menuOpen && <button className="nav-backdrop" aria-label={t('closeMenu')} onClick={closeMenu} />}
      <div className={`shell-body ${showWikiRail ? 'shell-body--with-rail' : 'shell-body--wide'}`}>
        <aside className={`sidebar ${showWikiRail ? '' : 'sidebar--mobile-only'}`} role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen || undefined} aria-label={t('tree')}>
          <button className="mobile-close icon-button" aria-label={t('closeMenu')} onClick={closeMenu}><X size={20} /></button>
          <nav className="mobile-primary-nav" aria-label={t('projectLibrary')}>
            <a href={homeHref()} aria-current={inWikiArea ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onHome(); }}><BookOpen size={16} aria-hidden="true" />{t('tabWiki')}</a>
            <a href={readerHref('?view=plans')} aria-current={route.kind === 'plans' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onPlans(); }}><Layers size={16} aria-hidden="true" />{t('tabPlans')}{activePlanCount > 0 && <span className="nav-badge">{activePlanCount}</span>}</a>
            <a href={readerHref('?view=lens')} aria-current={route.kind === 'lens' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onLens(); }}><GitCompareArrows size={16} aria-hidden="true" />{t('tabLens')}{lensPendingCount > 0 && <span className="nav-badge warn">{lensPendingCount}</span>}</a>
            <a href={readerHref('?search=1')} aria-current={route.kind === 'search' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onSearch(); }}><Search size={16} aria-hidden="true" />{t('search')}</a>
          </nav>
          <EditorialSidebar data={data} route={route} locale={locale} onSection={onSection} onDocument={onDocument} />
          <details className="secondary-nav"><summary>{t('maintenance')}</summary><p>{t('coverageNote')}</p>{data.map.topics.length > 0 && <p>{t('coverage')} {coverageSummary(data.map, new Set(data.catalog.map((item) => item.id))).covered} / {data.map.topics.length}</p>}{!!data.issues.length && <p className="warning">{t('missing')} ({data.issues.length})</p>}<button onClick={() => onCopy(locale === 'zh-CN' ? '请核对当前项目知识目录、已有正文、来源及待处理缺口，保留人工修改和冲突，继续受影响主题。' : 'Check the current knowledge tree, text, sources and open gaps; preserve human edits and conflicts, then continue affected topics.')}>{t('copyResume')}</button></details>
        </aside>
        <div className="main" inert={menuOpen}>
          <main className="workspace" id="workspace" tabIndex={-1}>
            {inWikiArea && (activeSection || selectedDoc) && (
              <nav className="breadcrumb wiki-breadcrumb" aria-label={t('path')}>
                <a href={homeHref()} onClick={(event) => { event.preventDefault(); onHome(); }}>{projectName}</a>
                {activeSection && !(selectedDoc && activeSection.title === selectedDoc.title && directDocument(activeSection, data.catalog)) && <span><span aria-hidden="true">/</span><a aria-current={route.kind === 'section' ? 'page' : undefined} href={sectionHref(activeSection.id)} onClick={(event) => { event.preventDefault(); onSection(activeSection.id); }}>{activeSection.title}</a></span>}
                {selectedDoc && <span><span aria-hidden="true">/</span><span aria-current="page">{selectedDoc.title}</span></span>}
              </nav>
            )}
            {chunkStale && <div className="status-panel warning" role="alert"><span>{t('readerUpdated')}</span><button onClick={() => location.reload()}>{t('reloadReader')}</button></div>}
            {projectNotice && <div className="status-panel" role="status">{projectNotice}<button onClick={() => setProjectNotice('')}>{t('close')}</button></div>}
            {bootstrapError && <div className="status-panel error" role="alert">{bootstrapError}<button onClick={() => void loadBootstrap()}>{t('retry')}</button></div>}
            {route.kind === 'home' && <HomeView data={data} projectId={projectId} locale={locale} onSection={onSection} onDocument={onDocument} onCopy={onCopy} />}
            {route.kind === 'plans' && <PlansView plans={data.plans} groups={data.groups} latestVerify={data.latestVerify} group={route.group} selectedSlug={route.slug} locale={locale} onSelect={onPlans} onDirectSource={onDirectSource} />}
            {route.kind === 'lens' && <LensView locale={locale} onDocument={onDocument} onDirectSource={onDirectSource} />}
            {route.kind === 'search' && <SearchView key={projectId ?? 'unregistered'} locale={locale} projectId={projectId} catalog={data.catalog} initialQuery={route.query} legacyCollection={route.legacyCollection} onDocument={onDocument} onCopy={onCopy} />}
            {route.kind === 'section' && <SectionView data={data} id={route.id} locale={locale} onDocument={onDocument} onHome={onHome} />}
            {route.kind === 'topic' && <TopicView data={data} id={route.id} locale={locale} onDocument={onDocument} onTopic={onTopic} onCopy={onCopy} />}
            {route.kind === 'doc' && <>
              {docState.pending && !displayedDoc && <p className="loading-state" role="status">{t('loading')}</p>}
              {docState.error && <div className="status-panel error" role="alert"><p>{docState.error}</p><button onClick={() => setDocRetry((value) => value + 1)}>{t('retry')}</button><button onClick={onHome}>{t('home')}</button></div>}
              {displayedDoc && <DocumentView key={displayedDoc.id} doc={displayedDoc} data={data} locale={locale} projectId={projectId} fragment={displayedDoc.id === route.id ? route.fragment : ''} onDocument={onDocument} onTopic={onTopic} onSource={onSource} onReference={onReference} onDiagram={openDiagram} onCopy={onCopy} onMissing={onFragmentMissing} onFragment={onFragment} />}
            </>}
          </main>
        </div>
      </div>
    </div>
    <div className={`toast ${exporting || toast ? 'visible' : ''}`} role="status" aria-live="polite">{exporting ? t('packingOffline') : toast}</div>
    {panel && <EvidenceDialog panel={panel} catalog={data.catalog} locale={locale} onClose={closeEvidence} onDocument={resolveDocument} onSource={onSource} onReference={onReference} />}
    {!panel && diagram && activeDoc && <DiagramDialog diagram={diagram.diagram} walkthrough={diagram.walkthrough} document={activeDoc} locale={locale} onClose={() => setDiagram(null)} onCopy={onCopy} onText={(title, text) => { setDiagram(null); onText(title, text); }} />}
  </CodeReadingContext.Provider>;
}

const app = document.getElementById('app');
if (app) createRoot(app).render(<ReaderApp />);
