import { isValidElement, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import type { Components, ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly';
import type { Diagram, Locale, Section } from '../harness/wiki/types.ts';
import { parseSections } from '../harness/wiki/sections.ts';
import { lumineFenceKind } from '../harness/wiki/view-blocks.ts';
import type {
  AcceptanceDimStatus,
  HumanAcceptanceStatus,
  PlanDesignBoard,
  PlanDocEntry,
  PlanPackage,
  PlanValidationAsset
} from '../harness/core/plans-manager.ts';
import { decode, evidenceHref, formatDate, isOffline, isStaticMode, offlineText, parseSourceUri, planAssetUrl, planPreviewUrl, plansRoute, readerHref, translate, type PlanGroup, type PlansPayload } from './reader-common.ts';
import { markdownFrontmatter, safeUrl } from './reader-markdown.tsx';
import { drawMermaid } from './reader-diagrams.tsx';
import { ArticleView, CodeSnippet } from './reader-article.tsx';
import { decorateChangeKindBadges, renderGfmBlockquote, statusAwareCode, statusTerm } from './reader-alerts.tsx';

const PLAN_STATUS_META: Record<PlanPackage['status'], { zh: [string, string]; en: [string, string] }> = {
  draft: {
    zh: ['草稿', '草稿（draft）：方案包刚建好或仍在起草、讨论中，尚未提交规格审阅（specs/README.md 省略 status 时的默认值）'],
    en: ['Draft', 'Draft (draft): plan package is newly created or still being drafted before spec review (default when status is omitted)'],
  },
  'spec-review': {
    zh: ['待审规格', '待审规格（spec-review）：specs/ 已写完，等待人类确认需求、边界与验收标准'],
    en: ['Spec Review', 'Spec Review (spec-review): specs/ is written and awaiting human confirmation'],
  },
  'design-review': {
    zh: ['待审设计', '待审设计（design-review）：design/ 设计预览已产出，等待人类确认界面与交互'],
    en: ['Design Review', 'Design Review (design-review): design/ previews are ready for human review'],
  },
  'tasks-ready': {
    zh: ['任务就绪', '任务就绪（tasks-ready）：tasks/ 任务蓝图已拆好，等待确认开工'],
    en: ['Tasks Ready', 'Tasks Ready (tasks-ready): tasks/ blueprint is ready and awaiting go-ahead'],
  },
  'in-progress': {
    zh: ['实施中', '实施中（in-progress）：已开工执行任务，尚未全部完成验收'],
    en: ['In Progress', 'In Progress (in-progress): implementation is underway and not yet fully verified'],
  },
  verified: {
    zh: ['已验证', '已验证（verified）：自动化、实机与知识同步已完成，等待人类签收并升格归档'],
    en: ['Verified', 'Verified (verified): automated, runtime, and knowledge checks passed; awaiting human sign-off and archival'],
  },
  archived: {
    zh: ['已归档', '已归档（archived）：已按内容类型升格进 RepoWiki 并移入 docs/plans/archive/'],
    en: ['Archived', 'Archived (archived): promoted into RepoWiki and archived under docs/plans/archive/'],
  },
};

function statusBadgeLabel(status: PlanPackage['status'], locale: Locale): string {
  return PLAN_STATUS_META[status]?.[locale === 'zh-CN' ? 'zh' : 'en'][0] ?? status;
}

function statusBadgeMeaning(status: PlanPackage['status'], locale: Locale): string {
  return PLAN_STATUS_META[status]?.[locale === 'zh-CN' ? 'zh' : 'en'][1] ?? status;
}

function dimPill(value: AcceptanceDimStatus | HumanAcceptanceStatus, locale: Locale) {
  const term = statusTerm(value, locale);
  if (value === 'na') {
    return <span className="ac-na" aria-label={term?.label} title={term?.meaning}>—</span>;
  }
  return <span className="ac-pill" data-state={value} title={term?.meaning}>{term?.label ?? value}</span>;
}

function boardKindLabel(kind: PlanDesignBoard['kind'], locale: Locale): string {
  if (kind === 'open-artifact-board') return translate(locale, 'openArtifactCanvas');
  if (kind === 'in-place-ui') return translate(locale, 'inPlaceUi');
  return translate(locale, 'htmlPrototypes');
}

function InlineMarkdown({ text, locale }: { text: string; locale: Locale }) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm, remarkCjkFriendly]}
      components={{
        p: ({ children }) => <>{children}</>,
        code: statusAwareCode(locale),
        a: ({ href, children }) => href && /^https?:\/\//i.test(href)
          ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
          : <>{children}</>,
      }}
    >
      {text}
    </Markdown>
  );
}

function stripFrontmatter(md: string | undefined): string {
  return (md ?? '').replace(markdownFrontmatter, '').trim();
}

function normalizePosix(value: string): string {
  const parts: string[] = [];
  for (const seg of value.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (parts.length) parts.pop(); }
    else parts.push(seg);
  }
  return parts.join('/');
}

function resolveRelativePath(fromFile: string, href: string): string {
  const clean = decode(href.split('#')[0].split('?')[0]);
  if (!clean) return fromFile;
  if (clean.startsWith('/')) return normalizePosix(clean.slice(1));
  const lastSlash = fromFile.lastIndexOf('/');
  const dir = lastSlash >= 0 ? fromFile.slice(0, lastSlash) : '';
  return normalizePosix(dir ? `${dir}/${clean}` : clean);
}

function PlanMermaidBlock({ code, index, locale }: { code: string; index: number; locale: Locale }) {
  const canvas = useRef<HTMLDivElement>(null);
  const diagram = useMemo<Diagram>(() => ({
    id: `plan-mermaid-${index}`,
    title: translate(locale, 'diagram'),
    caption: '',
    code,
    sources: []
  }), [code, index, locale]);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let active = true;
    void drawMermaid(target, diagram, locale).then(() => { if (!active) return; });
    return () => { active = false; };
  }, [diagram, locale]);

  return (
    <figure className="diagram plan-mermaid">
      <div className="diagram-canvas" ref={canvas}>{translate(locale, 'loading')}</div>
      <details><summary>{translate(locale, 'viewMermaid')}</summary><pre><code>{code}</code></pre></details>
    </figure>
  );
}

interface ReturnOrigin {
  tab: 'spec' | 'design' | 'tasks' | 'validation';
  docSlug: string | null;
  label: string;
}

function normalizedSpecDocs(plan: PlanPackage): PlanDocEntry[] {
  if (Array.isArray(plan.specDocs) && plan.specDocs.length > 0) return plan.specDocs;
  const out: PlanDocEntry[] = [];
  if (plan.specMarkdown) {
    out.push({
      slug: 'spec',
      title: plan.title,
      path: plan.specPath ?? `${plan.rootPath}/spec.md`,
      markdown: plan.specMarkdown,
      isOverview: true,
    });
  }
  for (const sub of plan.subSpecs ?? []) {
    out.push({ slug: sub.slug, title: sub.title, path: sub.path, markdown: sub.markdown });
  }
  return out;
}

function normalizedTaskDocs(plan: PlanPackage): PlanDocEntry[] {
  if (Array.isArray(plan.taskDocs) && plan.taskDocs.length > 0) return plan.taskDocs;
  if (plan.tasksMarkdown) {
    return [{
      slug: 'tasks',
      title: 'tasks.md',
      path: plan.tasksPath ?? `${plan.rootPath}/tasks.md`,
      markdown: plan.tasksMarkdown,
      isOverview: true,
      ...(plan.tasksSummary ? { tasksSummary: plan.tasksSummary } : {}),
    }];
  }
  return [];
}

function normalizedValidationDocs(plan: PlanPackage): PlanDocEntry[] {
  if (Array.isArray(plan.validationDocs) && plan.validationDocs.length > 0) return plan.validationDocs;
  if (plan.validationMarkdown) {
    return [{
      slug: 'README',
      title: 'validation/README.md',
      path: plan.validationPath ?? `${plan.rootPath}/validation/README.md`,
      markdown: plan.validationMarkdown,
      isOverview: true,
    }];
  }
  return [];
}

function docTabLabel(doc: PlanDocEntry, locale: Locale, overviewLabel?: string): string {
  if (doc.isOverview) {
    return overviewLabel ?? (locale === 'zh-CN' ? '总览' : 'Overview');
  }
  return doc.title || doc.slug;
}

function PlanMarkdownArticle({
  plan,
  groupLink,
  markdown,
  filePath,
  docLabel,
  locale,
  showToc,
  onJumpToDesign,
  onNavigateDoc,
  onDirectSource,
  onOpenImage
}: {
  plan?: PlanPackage;
  groupLink?: (path: string, children: ReactNode) => ReactNode;
  markdown: string;
  filePath: string;
  docLabel: string;
  locale: Locale;
  showToc?: boolean;
  onJumpToDesign?: (boardId: string, originLabel: string) => void;
  onNavigateDoc?: (target: { tab: 'spec' | 'tasks' | 'validation'; docSlug?: string | null }) => void;
  onDirectSource: (repoId: string, path: string, symbol?: string) => void;
  onOpenImage: (src: string, alt: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const body = useMemo(() => stripFrontmatter(markdown), [markdown]);
  const sections = useMemo<Section[]>(() => parseSections(body), [body]);
  const tocSections = useMemo(() => sections.filter((s) => s.level >= 2 && s.level <= 3), [sections]);
  const rootRef = useRef<HTMLDivElement>(null);

  const findBoardForResolved = (resolved: string, href: string): PlanDesignBoard | undefined => {
    return plan?.designBoards.find((b) =>
      b.filePath === resolved
      || (b.componentPath && (b.componentPath === resolved || b.componentPath === decode(href)))
      || (b.canvasDir && (resolved === b.canvasDir || resolved.startsWith(`${b.canvasDir}/`) || resolved === `${b.canvasDir}/project/canvas.json`))
    );
  };

  const components = useMemo<Components>(() => {
    const sectionByTitle = new Map<string, string>();
    for (const sec of sections) sectionByTitle.set(sec.title.trim(), sec.id);
    const specDocs = plan ? normalizedSpecDocs(plan) : [];
    const taskDocs = plan ? normalizedTaskDocs(plan) : [];
    const validationDocs = plan ? normalizedValidationDocs(plan) : [];

    const heading = (Tag: 'h1' | 'h2' | 'h3' | 'h4') => ({ children }: ExtraProps & { children?: ReactNode }) => {
      const text = typeof children === 'string' ? children.trim() : Array.isArray(children) ? children.map((c) => typeof c === 'string' ? c : '').join('').trim() : '';
      const id = sectionByTitle.get(text);
      const decorated = Tag === 'h3' || Tag === 'h4' ? decorateChangeKindBadges(children) : children;
      return <Tag id={id} tabIndex={id ? -1 : undefined}>{decorated}</Tag>;
    };

    let mermaidCounter = 0;

    return {
      h1: heading('h1'),
      h2: heading('h2'),
      h3: heading('h3'),
      h4: heading('h4'),
      blockquote: ({ children }) => renderGfmBlockquote(children, undefined, locale),
      code: statusAwareCode(locale),
      li: ({ children, className }) => <li className={className}>{decorateChangeKindBadges(children)}</li>,
      a: ({ href, children }) => {
        if (!href) return <>{children}</>;
        const route = plan?.designBoards.find((board) => board.routeUrl === href || board.routeUrl === decode(href));
        if (!route && /^https?:\/\//i.test(href)) {
          return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
        }
        if (href.startsWith('source://')) {
          const parsed = parseSourceUri(href);
          if (parsed) {
            return (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  onDirectSource(parsed.repoId, parsed.path, parsed.symbol);
                }}
              >
                {children}
              </a>
            );
          }
        }
        if (!route && href.startsWith('#')) {
          const id = decode(href.slice(1));
          return (
            <a
              href={href}
              onClick={(event) => {
                event.preventDefault();
                rootRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' });
              }}
            >
              {children}
            </a>
          );
        }
        const resolved = resolveRelativePath(filePath, href);
        const link = groupLink?.(resolved, children);
        if (link) return link;
        const board = route ?? findBoardForResolved(resolved, href);
        const designOverview = plan?.designOverview;
        if (onJumpToDesign && (board || (designOverview && (designOverview.path === resolved || designOverview.path === resolved + '/README.md')))) {
          return (
            <a
              href={`#design:${board?.id ?? 'overview'}`}
              className="plan-design-link"
              onClick={(event) => {
                event.preventDefault();
                onJumpToDesign(board?.id ?? '', docLabel);
              }}
            >
              {children}
              <span className="plan-design-link-tag">{t('openDesignStage')}</span>
            </a>
          );
        }
        const targetSpec = specDocs.find((s) => s.path === resolved);
        if (targetSpec && onNavigateDoc) {
          return (
            <a
              href={`#spec:${targetSpec.slug}`}
              onClick={(event) => {
                event.preventDefault();
                onNavigateDoc({ tab: 'spec', docSlug: targetSpec.slug });
              }}
            >
              {children}
            </a>
          );
        }
        const targetTask = taskDocs.find((tk) => tk.path === resolved);
        if (targetTask && onNavigateDoc) {
          return (
            <a
              href={`#tasks:${targetTask.slug}`}
              onClick={(event) => {
                event.preventDefault();
                onNavigateDoc({ tab: 'tasks', docSlug: targetTask.slug });
              }}
            >
              {children}
            </a>
          );
        }
        const targetVal = validationDocs.find((v) => v.path === resolved);
        if (targetVal && onNavigateDoc) {
          return (
            <a
              href={`#validation:${targetVal.slug}`}
              onClick={(event) => {
                event.preventDefault();
                onNavigateDoc({ tab: 'validation', docSlug: targetVal.slug });
              }}
            >
              {children}
            </a>
          );
        }
        if (plan && /\.(?:png|jpe?g|webp|svg)$/i.test(resolved)) {
          const assetSrc = planAssetUrl(plan, resolved);
          if (!assetSrc) return <>{children}</>;
          return (
            <a
              href={assetSrc}
              onClick={(event) => {
                event.preventDefault();
                onOpenImage(assetSrc, String(children ?? resolved));
              }}
            >
              {children}
            </a>
          );
        }
        const destination = isOffline() || groupLink ? evidenceHref({ kind: 'reference', from: filePath, target: href }, location.href) : href;
        return <a href={destination}>{children}</a>;
      },
      img: ({ src, alt }) => {
        if (!src) return null;
        const resolved = /^https?:\/\//i.test(src) ? src : plan ? planAssetUrl(plan, resolveRelativePath(filePath, src)) : '';
        if (!resolved) return <>{alt}</>;
        if (isOffline() && !resolved.startsWith('data:image/')) return <>{alt}</>;
        return (
          <button
            type="button"
            className="plan-inline-image-btn"
            onClick={() => onOpenImage(resolved, alt || '')}
            aria-label={alt || t('expand')}
          >
            <img src={resolved} alt={alt || ''} loading="lazy" />
          </button>
        );
      },
      pre: ({ children }) => {
        const child = Array.isArray(children) ? children[0] : children;
        if (isValidElement<ExtraProps & { className?: string; children?: ReactNode }>(child)) {
          const language = /(?:^|\s)language-([^\s]+)/.exec(child.props.className ?? '')?.[1] ?? 'text';
          const code = typeof child.props.children === 'string' ? child.props.children.replace(/\n$/, '') : undefined;
          if (code !== undefined) {
            if (language === 'mermaid') {
              return <PlanMermaidBlock code={code} index={++mermaidCounter} locale={locale} />;
            }
            const meta = child.props.node?.data?.meta;
            if (lumineFenceKind(meta ? `${language} ${meta}` : language) === 'view') {
              return (
                <ArticleView
                  value={code}
                  documentId={plan?.id ?? filePath}
                  locale={locale}
                  onSource={(srcRef, symbol) => {
                    const parsed = parseSourceUri(srcRef.startsWith('source://') ? srcRef : `source://${srcRef}`);
                    if (parsed) onDirectSource(parsed.repoId, parsed.path, symbol ?? parsed.symbol);
                  }}
                  prose={(text) => <Markdown skipHtml remarkPlugins={[remarkGfm, remarkCjkFriendly]} components={{ code: statusAwareCode(locale) }}>{text}</Markdown>}
                />
              );
            }
            return <CodeSnippet code={code} language={language} locale={locale} />;
          }
        }
        return <pre>{children}</pre>;
      },
      table: ({ children }) => (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={t('table')}>
          <table>{children}</table>
        </div>
      ),
    };
  }, [plan, groupLink, filePath, docLabel, sections, locale, onJumpToDesign, onNavigateDoc, onDirectSource, onOpenImage]);

  return (
    <div className={showToc && tocSections.length > 0 ? 'plan-article-grid' : 'plan-article-single'} ref={rootRef}>
      <div className="prose plan-prose">
        <Markdown skipHtml urlTransform={safeUrl} remarkPlugins={[remarkGfm, remarkCjkFriendly]} components={components}>{body}</Markdown>
      </div>
      {showToc && tocSections.length > 0 && (
        <aside className="plan-toc" aria-label={t('contents')}>
          <p className="contents-title">{t('contents')}</p>
          <nav>
            {tocSections.map((sec) => (
              <a
                key={sec.id}
                href={`#${encodeURIComponent(sec.id)}`}
                className={`toc-level-${Math.min(sec.level, 4)}`}
                onClick={(event) => {
                  event.preventDefault();
                  rootRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(sec.id)}"]`)?.scrollIntoView({ block: 'start' });
                }}
              >
                {sec.title}
              </a>
            ))}
          </nav>
        </aside>
      )}
    </div>
  );
}

function DesignPreviewPane({
  plan,
  overview,
  selectedId,
  onSelectId,
  returnOrigin,
  onReturn,
  locale,
  onDirectSource
}: {
  plan: PlanPackage;
  overview?: ReactNode;
  selectedId: string;
  onSelectId: (id: string) => void;
  returnOrigin: ReturnOrigin | null;
  onReturn: () => void;
  locale: Locale;
  onDirectSource: (repoId: string, path: string, symbol?: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    setFullscreen(false);
  }, [plan.id]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  if (!plan.designBoards.length && !overview) {
    return <p className="status-panel">{t('planNoDesign')}</p>;
  }

  const active = plan.designBoards.find((b) => b.id === selectedId) ?? (overview ? undefined : plan.designBoards[0]);
  const previewSrc = active && active.kind === 'html-prototype' ? planPreviewUrl(plan.id, active) : '';

  return (
    <div className={`spec-design-workbench ${fullscreen ? 'is-fullscreen' : ''}`}>
      {returnOrigin && (
        <div className="plan-return-bar">
          <button type="button" className="plan-return-btn" onClick={onReturn}>
            ← {t('returnBack')} {returnOrigin.label}
          </button>
        </div>
      )}

      {!!plan.designBoards.length && (
      <div className="spec-board-strip" role="tablist" aria-label={t('planTabDesign')}>
        {overview && (
          <button
            type="button"
            role="tab"
            className="spec-board-pill"
            aria-selected={!active}
            onClick={() => { setFullscreen(false); onSelectId(''); }}
          >
            <strong>{t('designOverview')}</strong>
          </button>
        )}
        {plan.designBoards.map((board) => (
          <button
            key={board.id}
            type="button"
            role="tab"
            className="spec-board-pill"
            aria-selected={board.id === active?.id}
            onClick={() => { if (board.kind !== 'html-prototype') setFullscreen(false); onSelectId(board.id); }}
          >
            <strong>{board.label}</strong>
            <small>{boardKindLabel(board.kind, locale)}</small>
          </button>
        ))}
      </div>
      )}

      {!active ? overview : active.kind === 'in-place-ui' ? (
        <div className="spec-inplace-card">
          <div className="spec-inplace-head">
            <span className="spec-kind-badge">{t('inPlaceUi')}</span>
            <h3>{active.label}</h3>
          </div>
          {active.note && <p>{active.note}</p>}
          {active.componentPath && <p className="spec-mono-line"><code>{active.componentPath}</code></p>}
          {active.routeUrl && <p className="spec-mono-line"><code>{active.routeUrl}</code></p>}
          {!!active.states?.length && (
            <div className="spec-states-row">
              {active.states.map((st) => <span key={st} className="spec-state-chip">{st}</span>)}
            </div>
          )}
          <div className="spec-inplace-actions">
            {active.routeUrl && <a className="primary" href={active.routeUrl} target="_blank" rel="noopener noreferrer">{t('openRoute')} ↗</a>}
            {active.componentPath && !isStaticMode() && (
              <button type="button" onClick={() => onDirectSource('project', active.componentPath!)}>
                {t('componentSource')}
              </button>
            )}
          </div>
        </div>
      ) : active.kind === 'open-artifact-board' ? (
        <div className="spec-inplace-card spec-oa-card">
          <div className="spec-inplace-head">
            <span className="spec-kind-badge">{t('openArtifactCanvas')}</span>
            <h3>{active.label}</h3>
          </div>
          {active.canvasDir && <p className="spec-mono-line"><code>{active.canvasDir}</code></p>}
          {active.note && <p>{active.note}</p>}
          <p className="subtle-note">{t('openArtifactNote')}</p>
          <div className="spec-oa-files-section">
            <p className="spec-oa-files-title">{t('openArtifactFilesTitle')}</p>
            {active.artifactFiles?.length ? (
              <ul className="spec-oa-file-list">
                {active.artifactFiles.map((filePath) => {
                  const display = active.canvasDir && filePath.startsWith(`${active.canvasDir}/`)
                    ? filePath.slice(active.canvasDir.length + 1)
                    : filePath;
                  return (
                    <li key={filePath}>
                      {isStaticMode() ? (
                        <code>{display}</code>
                      ) : (
                        <button type="button" className="spec-oa-file-btn" onClick={() => onDirectSource('project', filePath)}>
                          <code>{display}</code>
                          <span>{locale === 'zh-CN' ? '查看源码' : 'Inspect'}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="subtle-note">{t('openArtifactNoFiles')}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="spec-iframe-shell">
          <header className="spec-iframe-toolbar">
            <div className="spec-iframe-meta">
              {active.filePath && (
                <code className="spec-iframe-path" title={active.filePath}>{active.filePath}</code>
              )}
            </div>
            <div className="spec-iframe-controls">
              {active.filePath && !isStaticMode() && (
                <button type="button" className="spec-stage-btn" onClick={() => onDirectSource('project', active.filePath!)}>
                  {t('viewHtmlSource')}
                </button>
              )}
              {previewSrc && !isOffline() && (
                <a className="spec-stage-link" href={previewSrc} target="_blank" rel="noopener noreferrer">
                  {t('openInNewTab')} ↗
                </a>
              )}
              <button type="button" className="spec-stage-btn" onClick={() => setFullscreen((v) => !v)}>
                {t(fullscreen ? 'exitFullscreen' : 'fullscreen')}
              </button>
            </div>
          </header>
          {(active.note || !!active.states?.length) && (
            <div className="spec-iframe-note">
              {active.note && <span>{active.note}</span>}
              {!!active.states?.length && (
                <span className="spec-states-row">
                  {active.states.map((st) => <span key={st} className="spec-state-chip">{st}</span>)}
                </span>
              )}
            </div>
          )}
          <div className="spec-iframe-stage">
            {previewSrc ? (
              <div className="spec-iframe-frame" style={{ width: '100%' }}>
                <div className="spec-iframe-chrome" aria-hidden="true">
                  <span className="spec-iframe-dots"><i /><i /><i /></span>
                  <span className="spec-iframe-chrome-label">{active.label}</span>
                </div>
                <iframe
                  key={`${plan.id}:${active.id}`}
                  title={active.label}
                  sandbox="allow-scripts"
                  referrerPolicy="no-referrer"
                  src={isOffline() ? undefined : previewSrc}
                  srcDoc={offlineText(previewSrc)}
                  style={{ height: fullscreen ? 'calc(100dvh - 178px)' : 'clamp(420px, 56dvh, 620px)' }}
                />
              </div>
            ) : (
              <p className="status-panel">{t('planNoDesign')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EvidenceAssetItem({ plan, asset, locale }: { plan: PlanPackage; asset: PlanValidationAsset; locale: Locale }) {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const onToggle = (event: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.open || text !== null || loading) return;
    setLoading(true);
    setError(false);
    const url = planAssetUrl(plan, asset.path);
    if (isOffline()) {
      const content = offlineText(url);
      if (content === undefined) setError(true);
      else setText(content.slice(0, 60_000));
      setLoading(false);
      return;
    }
    void fetch(url, { cache: 'no-store' })
      .then((res) => { if (!res.ok) throw new Error('HTTP'); return res.text(); })
      .then((content) => setText(content.slice(0, 60_000)))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };

  return (
    <details className="plan-evidence-item" onToggle={onToggle}>
      <summary>
        <code>{asset.name}</code>
        <span className="plan-evidence-path">{asset.path}</span>
      </summary>
      {loading && <p className="subtle-note">{translate(locale, 'loading')}</p>}
      {error && <p className="warning">{translate(locale, 'loadError')}</p>}
      {text !== null && <pre className="plan-evidence-pre"><code>{text}</code></pre>}
    </details>
  );
}

export function PlansView({
  plans,
  groups,
  latestVerify,
  group,
  selectedSlug,
  locale,
  onSelect,
  onDirectSource
}: PlansPayload & {
  group?: PlanGroup;
  selectedSlug?: string;
  locale: Locale;
  onSelect: (group: PlanGroup, slug?: string) => void;
  onDirectSource: (repoId: string, path: string, symbol?: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [subTab, setSubTab] = useState<'spec' | 'design' | 'tasks' | 'validation'>('spec');
  const [activeSpecSlug, setActiveSpecSlug] = useState<string | null>(null);
  const [activeTaskSlug, setActiveTaskSlug] = useState<string | null>(null);
  const [activeValSlug, setActiveValSlug] = useState<string | null>(null);
  const [selectedBoardId, setSelectedBoardId] = useState<string>('');
  const [returnOrigin, setReturnOrigin] = useState<ReturnOrigin | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  const activePlans = useMemo(() => plans.filter((p) => !p.archived), [plans]);
  const archivedPlans = useMemo(() => plans.filter((p) => p.archived), [plans]);
  // Derive the selection from the URL on every navigation, including Back and Forward.
  // A bookmarked plan can move to the archive. Cross groups only for an unambiguous match.
  const matches = selectedSlug ? plans.filter((p) => p.slug === selectedSlug || p.id === selectedSlug) : [];
  const candidates = group ? matches.filter((p) => p.archived === (group === 'archived')) : matches;
  const requested = candidates.find((p) => p.slug === selectedSlug) ?? candidates[0] ?? (matches.length === 1 ? matches[0] : undefined);
  const onlyArchived = !groups?.active && !activePlans.length && (groups?.archived || archivedPlans.length);
  const filter = requested ? (requested.archived ? 'archived' : 'active') : group ?? (onlyArchived ? 'archived' : 'active');
  const visible = filter === 'active' ? activePlans : archivedPlans;
  const overview = groups?.[filter];
  const overviewLabel = t(filter === 'active' ? 'plansOverview' : 'plansArchiveOverview');
  const selected = requested ?? (overview ? null : visible[0]);
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    const container = list.current;
    if (!container || container.scrollHeight <= container.clientHeight) return;
    const current = container.querySelector('[aria-current]');
    if (!current) return;
    const bounds = container.getBoundingClientRect(), card = current.getBoundingClientRect();
    if (card.top < bounds.top) container.scrollTop += card.top - bounds.top;
    if (card.bottom > bounds.bottom) container.scrollTop += card.bottom - bounds.bottom;
  }, [filter, selected?.id]);

  function groupLink(path: string, children: ReactNode) {
    const pkg = plans.find((p) => path === p.rootPath || path === p.specPath || path === p.rootPath + '/specs');
    const target = pkg ? (pkg.archived ? 'archived' : 'active')
      : path === 'docs/plans/archive' || path === 'docs/plans/archive/README.md' ? 'archived'
      : path === 'docs/plans' || path === 'docs/plans/README.md' ? 'active' : null;
    if (!target) return null;
    return (
      <a href={readerHref(plansRoute(target, pkg?.slug))} onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        onSelect(target, pkg?.slug);
      }}>{children}</a>
    );
  }

  const specDocs = useMemo(() => (selected ? normalizedSpecDocs(selected) : []), [selected]);
  const taskDocs = useMemo(() => (selected ? normalizedTaskDocs(selected) : []), [selected]);
  const validationDocs = useMemo(() => (selected ? normalizedValidationDocs(selected) : []), [selected]);

  useEffect(() => {
    setSubTab('spec');
    setActiveSpecSlug(specDocs[0]?.slug ?? null);
    setActiveTaskSlug(taskDocs[0]?.slug ?? null);
    setActiveValSlug(validationDocs[0]?.slug ?? null);
    setSelectedBoardId('');
    setReturnOrigin(null);
  }, [selected?.id]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const jumpToDesign = (boardId: string, originLabel: string) => {
    const docSlug = subTab === 'spec' ? activeSpecSlug : subTab === 'tasks' ? activeTaskSlug : subTab === 'validation' ? activeValSlug : null;
    setReturnOrigin({ tab: subTab, docSlug, label: originLabel });
    setSelectedBoardId(boardId);
    setSubTab('design');
  };

  const navigateDoc = (target: { tab: 'spec' | 'tasks' | 'validation'; docSlug?: string | null }) => {
    setReturnOrigin(null);
    setSubTab(target.tab);
    if (target.tab === 'spec') setActiveSpecSlug(target.docSlug ?? specDocs[0]?.slug ?? null);
    else if (target.tab === 'tasks') setActiveTaskSlug(target.docSlug ?? taskDocs[0]?.slug ?? null);
    else if (target.tab === 'validation') setActiveValSlug(target.docSlug ?? validationDocs[0]?.slug ?? null);
  };

  const currentSpecDoc = specDocs.find((s) => s.slug === activeSpecSlug) ?? specDocs[0] ?? null;
  const currentTaskDoc = taskDocs.find((tk) => tk.slug === activeTaskSlug) ?? taskDocs[0] ?? null;
  const currentValDoc = validationDocs.find((v) => v.slug === activeValSlug) ?? validationDocs[0] ?? null;

  const pendingHumanRows = selected && !selected.archived
    ? selected.acceptance.filter((row) => row.human === 'pending')
    : [];
  const imageAssets = selected?.validationAssets.filter((a) => a.kind === 'image') ?? [];
  const evidenceAssets = selected?.validationAssets.filter((a) => a.kind === 'evidence') ?? [];

  const showList = visible.length > 1 || (!!overview && visible.length > 0);

  return (
    <div className="workbench-page specs-page">
      <header className="workbench-header">
        <div>
          <h1>{t('plansTitle')}</h1>
          <p>{t('plansSubtitle')}</p>
        </div>
        <div className="segmented-toggle" role="group">
          <button type="button" aria-pressed={filter === 'active'} onClick={() => onSelect('active')}>
            {t('plansActive')} <span>({activePlans.length})</span>
          </button>
          <button type="button" aria-pressed={filter === 'archived'} onClick={() => onSelect('archived')}>
            {t('plansArchived')} <span>({archivedPlans.length})</span>
          </button>
        </div>
      </header>

      {!visible.length && !overview ? (
        <div className="status-panel"><p>{t(filter === 'archived' ? 'plansArchiveEmpty' : 'plansEmpty')}</p></div>
      ) : (
        <div className={showList ? 'specs-layout' : 'specs-layout specs-layout--single'}>
          {showList && (
          <aside className="specs-list" ref={list} aria-label={t('tabPlans')}>
            {overview && (
              <button type="button" className="spec-list-card" aria-current={!selected ? 'true' : undefined} onClick={() => onSelect(filter)}>
                <strong>{overviewLabel}</strong>
              </button>
            )}
            {visible.map((item) => {
              const isCurrent = selected?.id === item.id;
              const passedCount = item.acceptance.filter((a) => a.automated === 'passed' || a.human === 'approved').length;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="spec-list-card"
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => onSelect(filter, item.slug)}
                >
                  <div className="spec-list-head">
                    <strong>{item.title}</strong>
                    <span className="spec-status-pill" data-status={item.status} title={statusBadgeMeaning(item.status, locale)}>{statusBadgeLabel(item.status, locale)}</span>
                  </div>
                  {item.summary && <p><InlineMarkdown text={item.summary} locale={locale} /></p>}
                  <div className="spec-list-meta">
                    {normalizedSpecDocs(item).length > 1 && <span>{normalizedSpecDocs(item).length} {locale === 'zh-CN' ? '份规格' : 'specs'}</span>}
                    {normalizedTaskDocs(item).length > 1 && <span>{normalizedTaskDocs(item).length} {locale === 'zh-CN' ? '份任务' : 'task files'}</span>}
                    <span>{item.designBoards.length} {locale === 'zh-CN' ? '个设计面' : 'boards'}</span>
                    {item.tasksSummary && <span>{locale === 'zh-CN' ? '任务' : 'Tasks'} {item.tasksSummary.done}/{item.tasksSummary.total}</span>}
                    {!!item.acceptance.length && <span>{locale === 'zh-CN' ? '验收' : 'AC'} {passedCount}/{item.acceptance.length}</span>}
                    <span>{formatDate(locale, item.updatedAt)}</span>
                  </div>
                </button>
              );
            })}
          </aside>
          )}

          {!selected && overview && (
            <section className="spec-detail spec-detail-body" aria-label={overviewLabel}>
              <PlanMarkdownArticle
                groupLink={groupLink}
                markdown={overview.markdown}
                filePath={overview.path}
                docLabel={overviewLabel}
                locale={locale}
                showToc
                onDirectSource={onDirectSource}
                onOpenImage={(src, alt) => setLightbox({ src, alt })}
              />
            </section>
          )}
          {selected && (
            <section className="spec-detail">
              <header className="spec-detail-header">
                <div>
                  <div className="spec-detail-badges">
                    {overview && (
                      <button type="button" className="plan-return-btn" onClick={() => onSelect(filter)}>
                        <span aria-hidden="true">←</span>{t('returnToOverview')}
                      </button>
                    )}
                    <span className="spec-status-pill" data-status={selected.status} title={statusBadgeMeaning(selected.status, locale)}>{statusBadgeLabel(selected.status, locale)}</span>
                    <code className="spec-root-path">{selected.rootPath}</code>
                  </div>
                  <h2>{selected.title}</h2>
                </div>
                <nav className="spec-subtabs" role="tablist">
                  <button type="button" role="tab" aria-selected={subTab === 'spec'} onClick={() => { setSubTab('spec'); setReturnOrigin(null); }}>
                    {t('planTabSpec')}
                    {specDocs.length > 1 && <span className="tab-count">{specDocs.length}</span>}
                  </button>
                  <button type="button" role="tab" aria-selected={subTab === 'design'} onClick={() => setSubTab('design')}>
                    {t('planTabDesign')} {selected.designBoards.length > 0 && <span className="tab-count">{selected.designBoards.length}</span>}
                  </button>
                  <button type="button" role="tab" aria-selected={subTab === 'tasks'} onClick={() => { setSubTab('tasks'); setReturnOrigin(null); }}>
                    {t('planTabTasks')}
                    {selected.tasksSummary ? <span className="tab-count">{selected.tasksSummary.done}/{selected.tasksSummary.total}</span> : taskDocs.length > 1 ? <span className="tab-count">{taskDocs.length}</span> : null}
                  </button>
                  <button type="button" role="tab" aria-selected={subTab === 'validation'} onClick={() => { setSubTab('validation'); setReturnOrigin(null); }}>
                    {t('planTabValidation')} {selected.acceptance.length > 0 && <span className="tab-count">{selected.acceptance.length}</span>}
                  </button>
                </nav>
              </header>

              <div className="spec-detail-body">
                {subTab === 'spec' && (
                  <>
                    {specDocs.length > 1 && (
                      <div className="plan-subspec-strip" role="tablist" aria-label={t('planTabSpec')}>
                        {specDocs.map((doc) => (
                          <button
                            key={doc.path}
                            type="button"
                            role="tab"
                            aria-selected={currentSpecDoc?.slug === doc.slug}
                            onClick={() => setActiveSpecSlug(doc.slug)}
                          >
                            {docTabLabel(doc, locale)}
                          </button>
                        ))}
                      </div>
                    )}
                    {currentSpecDoc ? (
                      <PlanMarkdownArticle
                        plan={selected}
                        markdown={currentSpecDoc.markdown}
                        filePath={currentSpecDoc.path}
                        docLabel={docTabLabel(currentSpecDoc, locale, t('planTabSpec'))}
                        locale={locale}
                        showToc
                        onJumpToDesign={jumpToDesign}
                        onNavigateDoc={navigateDoc}
                        onDirectSource={onDirectSource}
                        onOpenImage={(src, alt) => setLightbox({ src, alt })}
                      />
                    ) : (
                      <p className="status-panel">{t('planNoSpec')}</p>
                    )}
                  </>
                )}

                {subTab === 'design' && (
                  <DesignPreviewPane
                    plan={selected}
                    overview={selected.designOverview && (
                      <PlanMarkdownArticle
                        plan={selected}
                        markdown={selected.designOverview.markdown}
                        filePath={selected.designOverview.path}
                        docLabel={t('designOverview')}
                        locale={locale}
                        showToc
                        onJumpToDesign={jumpToDesign}
                        onNavigateDoc={navigateDoc}
                        onDirectSource={onDirectSource}
                        onOpenImage={(src, alt) => setLightbox({ src, alt })}
                      />
                    )}
                    selectedId={selectedBoardId}
                    onSelectId={(id) => {
                      setSelectedBoardId(id);
                      if (!id && returnOrigin?.tab === 'design') setReturnOrigin(null);
                    }}
                    returnOrigin={returnOrigin}
                    onReturn={() => {
                      if (!returnOrigin) return;
                      setSubTab(returnOrigin.tab);
                      if (returnOrigin.tab === 'spec') setActiveSpecSlug(returnOrigin.docSlug);
                      else if (returnOrigin.tab === 'tasks') setActiveTaskSlug(returnOrigin.docSlug);
                      else if (returnOrigin.tab === 'validation') setActiveValSlug(returnOrigin.docSlug);
                      else setSelectedBoardId('');
                      setReturnOrigin(null);
                    }}
                    locale={locale}
                    onDirectSource={onDirectSource}
                  />
                )}

                {subTab === 'tasks' && (
                  taskDocs.length > 0 ? (
                    <>
                      {selected.tasksSummary && (
                        <div className="plan-tasks-progress">
                          <div className="plan-tasks-progress-head">
                            <strong>{t('tasksProgress')}</strong>
                            <span>{selected.tasksSummary.done} / {selected.tasksSummary.total} ({Math.round((selected.tasksSummary.done / selected.tasksSummary.total) * 100)}%)</span>
                          </div>
                          <div className="plan-tasks-bar" role="progressbar" aria-valuenow={selected.tasksSummary.done} aria-valuemax={selected.tasksSummary.total}>
                            <div style={{ width: `${Math.round((selected.tasksSummary.done / selected.tasksSummary.total) * 100)}%` }} />
                          </div>
                        </div>
                      )}
                      {taskDocs.length > 1 && (
                        <div className="plan-subspec-strip" role="tablist" aria-label={t('planTabTasks')}>
                          {taskDocs.map((doc) => (
                            <button
                              key={doc.path}
                              type="button"
                              role="tab"
                              aria-selected={currentTaskDoc?.slug === doc.slug}
                              onClick={() => setActiveTaskSlug(doc.slug)}
                            >
                              <span>{docTabLabel(doc, locale)}</span>
                              {doc.tasksSummary && <span className="plan-doc-count">{doc.tasksSummary.done}/{doc.tasksSummary.total}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                      {currentTaskDoc && (
                        <PlanMarkdownArticle
                          plan={selected}
                          markdown={currentTaskDoc.markdown}
                          filePath={currentTaskDoc.path}
                          docLabel={docTabLabel(currentTaskDoc, locale, t('planTabTasks'))}
                          locale={locale}
                          showToc
                          onJumpToDesign={jumpToDesign}
                          onNavigateDoc={navigateDoc}
                          onDirectSource={onDirectSource}
                          onOpenImage={(src, alt) => setLightbox({ src, alt })}
                        />
                      )}
                    </>
                  ) : (
                    <p className="status-panel">{t('planNoTasks')}</p>
                  )
                )}

                {subTab === 'validation' && (
                  <div className="spec-validation-view">
                    {latestVerify && (
                      <details className="plan-verify-bar" data-ok={String(latestVerify.ok)}>
                        <summary>
                          <div className="plan-verify-summary">
                            <span className="ac-pill" data-state={latestVerify.ok ? 'passed' : 'failed'}>
                              {latestVerify.ok ? t('verifyPassed') : t('verifyFailed')}
                            </span>
                            <strong>{t('latestVerifyLabel')}</strong>
                            <span>
                              {latestVerify.checks.filter((c) => c.ok).length}/{latestVerify.checks.length} {t('verifyChecksCount')}
                            </span>
                            <small>{formatDate(locale, latestVerify.verifiedAt)}</small>
                          </div>
                        </summary>
                        <ul className="plan-verify-checks">
                          {latestVerify.checks.map((chk) => (
                            <li key={chk.name}>
                              <span className="ac-pill" data-state={chk.ok ? 'passed' : 'failed'}>{chk.ok ? (locale === 'zh-CN' ? '通过' : 'OK') : (locale === 'zh-CN' ? '失败' : 'FAIL')}</span>
                              <code>{chk.name}</code>
                              <span>{chk.summary}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}

                    {pendingHumanRows.length > 0 && (
                      <div className="plan-human-banner" role="status">
                        <strong>{t('humanPendingTitle')} ({pendingHumanRows.length})</strong>
                        <p>{t('humanPendingBody')}</p>
                      </div>
                    )}

                    {selected.acceptance.length > 0 ? (
                      <div className="table-scroll" tabIndex={0}>
                        <table className="ac-matrix-table">
                          <thead>
                            <tr>
                              <th scope="col">{t('acId')}</th>
                              <th scope="col">{t('acSummary')}</th>
                              <th scope="col">{t('acAutomated')}</th>
                              <th scope="col">{t('acRuntime')}</th>
                              <th scope="col">{t('acKnowledge')}</th>
                              <th scope="col">{t('acHuman')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selected.acceptance.map((row) => (
                              <tr key={row.acId}>
                                <td><code>{row.acId}</code></td>
                                <td>
                                  <strong><InlineMarkdown text={row.title} locale={locale} /></strong>
                                  {row.description && <p className="ac-desc"><InlineMarkdown text={row.description} locale={locale} /></p>}
                                  {row.evidenceNote && <p className="ac-evidence"><InlineMarkdown text={row.evidenceNote} locale={locale} /></p>}
                                </td>
                                <td>{dimPill(row.automated, locale)}</td>
                                <td>{dimPill(row.runtime, locale)}</td>
                                <td>{dimPill(row.knowledge, locale)}</td>
                                <td>{dimPill(row.human, locale)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="status-panel">{t('planNoValidation')}</p>
                    )}

                    {imageAssets.length > 0 && (
                      <section className="plan-assets-section">
                        <h3>{t('validationScreenshots')} ({imageAssets.length})</h3>
                        <div className="plan-screenshot-grid">
                          {imageAssets.map((asset) => {
                            const url = planAssetUrl(selected, asset.path);
                            return (
                              <button
                                key={asset.path}
                                type="button"
                                className="plan-screenshot-card"
                                onClick={() => setLightbox({ src: url, alt: asset.name })}
                              >
                                <img src={url} alt={asset.name} loading="lazy" />
                                <span>{asset.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {evidenceAssets.length > 0 && (
                      <section className="plan-assets-section">
                        <h3>{t('validationEvidenceFiles')} ({evidenceAssets.length})</h3>
                        <div className="plan-evidence-list">
                          {evidenceAssets.map((asset) => (
                            <EvidenceAssetItem key={asset.path} plan={selected} asset={asset} locale={locale} />
                          ))}
                        </div>
                      </section>
                    )}

                    {validationDocs.length > 0 && (
                      <div className="spec-validation-notes">
                        {validationDocs.length > 1 && (
                          <div className="plan-subspec-strip" role="tablist" aria-label={t('planTabValidation')}>
                            {validationDocs.map((doc) => (
                              <button
                                key={doc.path}
                                type="button"
                                role="tab"
                                aria-selected={currentValDoc?.slug === doc.slug}
                                onClick={() => setActiveValSlug(doc.slug)}
                              >
                                {docTabLabel(doc, locale)}
                              </button>
                            ))}
                          </div>
                        )}
                        {currentValDoc && (
                          <PlanMarkdownArticle
                            plan={selected}
                            markdown={currentValDoc.markdown}
                            filePath={currentValDoc.path}
                            docLabel={docTabLabel(currentValDoc, locale, t('planTabValidation'))}
                            locale={locale}
                            onJumpToDesign={jumpToDesign}
                            onNavigateDoc={navigateDoc}
                            onDirectSource={onDirectSource}
                            onOpenImage={(src, alt) => setLightbox({ src, alt })}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {lightbox && (
        <div className="reader-overlay plan-lightbox-overlay" role="dialog" aria-modal="true" aria-label={lightbox.alt || t('validationScreenshots')} onClick={() => setLightbox(null)}>
          <div className="plan-lightbox-shell" onClick={(event) => event.stopPropagation()}>
            <header className="dialog-header">
              <h2>{lightbox.alt || t('validationScreenshots')}</h2>
              <button type="button" onClick={() => setLightbox(null)}>{t('close')}</button>
            </header>
            <div className="plan-lightbox-body">
              <img src={lightbox.src} alt={lightbox.alt} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
