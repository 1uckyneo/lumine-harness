import { useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Locale } from '../harness/wiki/types.ts';
import { canvasHeight, parseViewBlock, type ViewBlock } from '../harness/wiki/view-blocks.ts';
import { explainerUrl, isOffline, offlineText, translate, type HighlightResult } from './reader-common.ts';
import { CodeReadingContext, CodeTokens, useCodeHighlight } from './reader-code.tsx';
import { DIAGRAM_OPEN_EVENT, type DiagramWalkthrough } from './reader-diagrams.tsx';
import styles from './article.module.css';

export function CodeSnippet({ code, language = 'text', locale, caption, source, onSource, highlighted, readingLine }: {
  code: string; language?: string; locale: Locale; caption?: string; source?: string; onSource?: (id: string) => void;
  highlighted?: HighlightResult; readingLine?: string;
}) {
  const { container, syntax } = useCodeHighlight(code, language, highlighted);
  const readCode = useContext(CodeReadingContext);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const zh = locale === 'zh-CN';
  const title = caption || (language === 'text' ? translate(locale, 'code') : language);
  useEffect(() => { if (copied) { const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer); } }, [copied]);
  return <div className={`article-code ${styles.code}`} ref={container} data-reading-line={readingLine}>
    <div className={styles.codeToolbar}><span>{title}</span><div>
      {source && onSource && <button type="button" onClick={() => onSource(source)}>{zh ? '查看来源' : 'View source'}</button>}
      {readCode && <button type="button" onClick={(event) => readCode({ code, language, title, highlighted: syntax ?? undefined }, event.currentTarget)}>{translate(locale, 'readCode')}</button>}
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(code).then(() => { setCopied(true); setCopyError(false); }).catch(() => setCopyError(true)); if (!navigator.clipboard) setCopyError(true); }}>{copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制代码' : 'Copy code')}</button>
    </div></div>
    {copyError && <p role="status" className={styles.codeStatus}>{zh ? '无法访问剪贴板，请选择下方代码复制。' : 'Clipboard unavailable. Select the code below to copy it.'}</p>}
    <pre tabIndex={0} aria-label={caption || (zh ? '代码，可横向滚动' : 'Code, horizontally scrollable')}><code>{syntax ? syntax.tokens.map((line, index) => <span className={styles.codeLine} key={index}><CodeTokens tokens={line} line="" />{index < syntax.tokens.length - 1 ? '\n' : ''}</span>) : code}</code></pre>
  </div>;
}

function HtmlCanvasFrame({ id, title, asset, documentId, initialHeight = 420, input, locale, defaultOpen = true, caption }: {
  id: string; title: string; asset: string; documentId: string; initialHeight?: number;
  input?: Record<string, string | number | boolean>; locale: Locale; defaultOpen?: boolean; caption?: ReactNode;
}) {
  const [opened, setOpened] = useState(defaultOpen);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [available, setAvailable] = useState(false);
  const [url, setUrl] = useState('');
  const [height, setHeight] = useState(initialHeight);
  const [fullscreen, setFullscreen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const zh = locale === 'zh-CN';

  useEffect(() => {
    if (!opened) { setAvailable(false); setUrl(''); return; }
    const controller = new AbortController();
    setFailed(false); setLoaded(false);
    void explainerUrl(documentId, asset).then((resolved) => {
      if (controller.signal.aborted) return;
      if (!resolved) { setFailed(true); return; }
      setUrl(resolved);
      if (isOffline()) {
        if (offlineText(resolved)) setAvailable(true);
        else setFailed(true);
        return;
      }
      return fetch(resolved, { method: 'HEAD', signal: controller.signal }).then((response) => {
        if (controller.signal.aborted) return;
        if (response.ok && (response.headers.get('content-type')?.includes('text/html') ?? true)) setAvailable(true);
        else setFailed(true);
      });
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [opened, documentId, asset]);

  useEffect(() => {
    if (!opened) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !event.data || typeof event.data !== 'object') return;
      if (event.data.asset && event.data.asset !== asset) return;
      if (event.data.type === 'lumine:resize' && Number.isFinite(event.data.height)) {
        const clamped = Math.max(canvasHeight.min, Math.min(canvasHeight.max, Math.ceil(event.data.height)));
        setHeight(clamped);
      }
      if (event.data.type === 'lumine:ready') {
        setLoaded(true); setFailed(false);
        frame.current?.contentWindow?.postMessage({ type: 'lumine:input', asset, input: input ?? {}, locale, theme: 'warm' }, '*');
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [opened, asset, input, locale]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  useEffect(() => {
    if (!opened || loaded) return;
    const timer = setTimeout(() => setFailed(true), 10000);
    return () => clearTimeout(timer);
  }, [opened, loaded]);

  const frameEl = available && (
    <div className={styles.htmlFrameStage}>
      <iframe
        ref={frame}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        src={isOffline() ? undefined : url}
        srcDoc={offlineText(url)}
        style={{ height: fullscreen ? 'calc(100dvh - 78px)' : height, width: '100%' }}
        onLoad={() => {
          setLoaded(true);
          frame.current?.contentWindow?.postMessage({ type: 'lumine:input', asset, input: input ?? {}, locale, theme: 'warm' }, '*');
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );

  return (
    <section id={id} className={`${styles.htmlCanvas} ${fullscreen ? styles.htmlFullscreen : ''}`} tabIndex={-1} aria-label={title}>
      <header className={styles.htmlToolbar}>
        <div className={styles.htmlTitleGroup}>
          <span className={styles.htmlBadge}>HTML</span>
          <strong>{title}</strong>
        </div>
        <div className={styles.htmlControls}>
          {opened && <button type="button" onClick={() => setFullscreen((v) => !v)}>{translate(locale, fullscreen ? 'exitFullscreen' : 'fullscreen')}</button>}
          {!fullscreen && <button type="button" onClick={() => { setOpened((v) => !v); if (opened) setLoaded(false); }}>{translate(locale, opened ? 'collapse' : 'expand')}</button>}
        </div>
      </header>
      {caption && !fullscreen && <div className={styles.htmlCaption}>{caption}</div>}
      {opened && <>
        {!loaded && !failed && <p role="status" className={styles.htmlStatus}>{zh ? '正在加载交互画布…' : 'Loading interactive canvas…'}</p>}
        {failed && <p role="status" className={styles.htmlStatus}>{zh ? '交互画布暂时无法显示，上方文字说明仍可完整阅读。' : 'The interactive canvas is unavailable. The text explanation remains readable.'}</p>}
        {frameEl}
      </>}
    </section>
  );
}

export function InlineHtmlCanvas({ id, title, height, documentId, locale }: {
  id: string; title?: string; height?: number; documentId: string; locale: Locale;
}) {
  const zh = locale === 'zh-CN';
  return (
    <HtmlCanvasFrame
      id={id}
      title={title || (zh ? '交互式 HTML 演示' : 'Interactive HTML Demo')}
      asset={`inline:${id}`}
      documentId={documentId}
      initialHeight={height ?? 420}
      locale={locale}
      defaultOpen
    />
  );
}

function Explainer({ block, documentId, locale, prose }: { block: Extract<ViewBlock, { type: 'explainer' }>; documentId: string; locale: Locale; prose: (text: string) => ReactNode }) {
  const zh = locale === 'zh-CN';
  return (
    <HtmlCanvasFrame
      id={block.id}
      title={block.title || (zh ? '交互解释' : 'Interactive explanation')}
      asset={block.asset}
      documentId={documentId}
      initialHeight={block.height ?? 420}
      input={block.input}
      locale={locale}
      defaultOpen
      caption={prose(block.text)}
    />
  );
}

function TabsBlock({ block, locale, prose, onSource }: {
  block: Extract<ViewBlock, { type: 'tabs' }>; locale: Locale; prose: (text: string) => ReactNode; onSource: (id: string, symbol?: string) => void;
}) {
  const [activeId, setActiveId] = useState(block.tabs[0]?.id ?? '');
  const active = block.tabs.find((tab) => tab.id === activeId) ?? block.tabs[0];
  const zh = locale === 'zh-CN';
  return (
    <section id={block.id} tabIndex={-1} className={styles.tabs} aria-label={block.title || (zh ? '多视角切换' : 'Tabs')}>
      {block.title && <h3>{block.title}</h3>}
      <div className={styles.tabList} role="tablist">
        {block.tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active?.id}
            onClick={() => setActiveId(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.badge && <small className={styles.tabBadge}>{tab.badge}</small>}
          </button>
        ))}
      </div>
      {active && (
        <div className={styles.tabPanel} role="tabpanel">
          {prose(active.body)}
          {active.code && <CodeSnippet {...active.code} locale={locale} onSource={(id) => onSource(id)} />}
          {active.source && (
            <div className={styles.tabFooter}>
              <button type="button" onClick={() => onSource(active.source!, active.symbol)}>
                {zh ? '查看来源依据' : 'View source evidence'}{active.symbol ? <> <code>{active.symbol}</code></> : null}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function MetricsBlock({ block, locale, onSource }: {
  block: Extract<ViewBlock, { type: 'metrics' }>; locale: Locale; onSource: (id: string, symbol?: string) => void;
}) {
  const zh = locale === 'zh-CN';
  return (
    <section id={block.id} tabIndex={-1} className={styles.metrics} aria-label={block.title || (zh ? '关键指标' : 'Key metrics')}>
      {block.title && <h3>{block.title}</h3>}
      <div className={styles.metricsGrid}>
        {block.items.map((item, index) => (
          <div key={`${item.label}-${index}`} className={styles.metricCard} data-tone={item.tone ?? 'default'}>
            <span className={styles.metricLabel}>{item.label}</span>
            <strong className={styles.metricValue}>{item.value}</strong>
            {item.hint && <p className={styles.metricHint}>{item.hint}</p>}
            {item.source && <button type="button" className={styles.metricJump} onClick={() => onSource(item.source!)}>{zh ? '来源' : 'Source'} ↗</button>}
          </div>
        ))}
      </div>
    </section>
  );
}

function DesignShowcaseBlock({ block, locale, onSource }: {
  block: Extract<ViewBlock, { type: 'design-showcase' }>; locale: Locale; onSource: (id: string, symbol?: string) => void;
}) {
  const zh = locale === 'zh-CN';
  const kindLabel = block.kind === 'open-artifact'
    ? translate(locale, 'openArtifactCanvas')
    : block.kind === 'in-place'
      ? translate(locale, 'inPlaceUi')
      : translate(locale, 'htmlPrototypes');
  return (
    <section id={block.id} tabIndex={-1} className={styles.designShowcase} aria-label={block.title || kindLabel}>
      <header className={styles.designShowcaseHeader}>
        <h3>{block.title || kindLabel}</h3>
        <span className={styles.designShowcaseBadge}>{kindLabel}</span>
      </header>
      <div className={styles.designGrid}>
        {block.items.map((item, index) => (
          <div key={`${item.label}-${index}`} className={styles.designCard}>
            <strong>{item.label}</strong>
            {item.note && <p>{item.note}</p>}
            {item.path && <code className={styles.designPath}>{item.path}</code>}
            {item.componentPath && <code className={styles.designPath}>{item.componentPath}</code>}
            {!!item.states?.length && (
              <div className={styles.designStates}>{item.states.map((st) => <span key={st}>{st}</span>)}</div>
            )}
            <div className={styles.designCardActions}>
              {item.routeUrl && <a href={item.routeUrl} target="_blank" rel="noopener noreferrer">{translate(locale, 'openRoute')} ↗</a>}
              {item.componentPath && <button type="button" onClick={() => onSource(item.componentPath!)}>{translate(locale, 'componentSource')}</button>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Steps({ block, locale, prose, onSource }: { block: Extract<ViewBlock, { type: 'steps' }>; locale: Locale; prose: (text: string) => ReactNode; onSource: (id: string) => void }) {
  const zh = locale === 'zh-CN';
  const open = (index: number) => {
    if (!block.diagram) return;
    const walkthrough: DiagramWalkthrough = {
      index,
      steps: block.items.map((item) => ({ id: `${block.id}-${item.id}`, title: item.title, nodeIds: item.nodes ?? [], body: prose(item.body) })),
    };
    window.dispatchEvent(new CustomEvent(DIAGRAM_OPEN_EVENT, { detail: { diagramId: block.diagram, walkthrough } }));
  };
  return <section id={block.id} className={styles.steps} tabIndex={-1} aria-label={block.title}>
    {block.title && <h3>{block.title}</h3>}
    <ol>{block.items.map((item, index) => <li key={item.id} id={`${block.id}-${item.id}`}>
      <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
      <div><h3>{item.title}</h3>{prose(item.body)}
        <div className={styles.stepActions}>
          {block.diagram && item.nodes?.length ? <button type="button" aria-haspopup="dialog" onClick={() => open(index)}>{zh ? '在图中查看这一步' : 'Locate this step in the diagram'}</button> : null}
          {item.source && <button type="button" onClick={() => onSource(item.source!)}>{zh ? '查看来源' : 'View source'}</button>}
        </div>
        {item.code && <details className={styles.detail}><summary>{item.code.caption || (zh ? '展开实现' : 'Show implementation')}</summary><CodeSnippet {...item.code} locale={locale} onSource={onSource} /></details>}
      </div>
    </li>)}</ol>
  </section>;
}

export function ArticleView({ value, documentId, locale, prose, onSource }: {
  value: string; documentId: string; locale: Locale; prose: (text: string) => ReactNode; onSource: (id: string, symbol?: string) => void;
}) {
  let block: ViewBlock;
  try { block = parseViewBlock(value); }
  catch { return <aside className={styles.invalid} role="note"><p>{locale === 'zh-CN' ? '这段展示内容暂时无法排版，原文已保留。' : 'This content could not be formatted. Its original text is preserved.'}</p><details><summary>{locale === 'zh-CN' ? '查看原文' : 'View original'}</summary><pre>{value}</pre></details></aside>; }
  const zh = locale === 'zh-CN';
  switch (block.type) {
    case 'steps': return <Steps block={block} locale={locale} prose={prose} onSource={onSource} />;
    case 'comparison': return <section id={block.id} tabIndex={-1} className={styles.comparison}>{block.title && <h3>{block.title}</h3>}<div className="table-scroll" tabIndex={0}><table><thead><tr><th scope="col">{zh ? '比较项' : 'Aspect'}</th>{block.columns.map((column) => <th key={column.id} scope="col">{column.title}</th>)}</tr></thead><tbody>{block.rows.map((row, index) => <tr key={index}><th scope="row">{row.label}</th>{row.values.map((value, column) => <td key={column}>{prose(value)}</td>)}</tr>)}</tbody></table></div></section>;
    case 'term': return <details id={block.id} className={styles.term}><summary>{block.term}</summary>{prose(block.meaning)}</details>;
    case 'details': return <details id={block.id} className={styles.detail}><summary>{block.title}</summary>{prose(block.body)}</details>;
    case 'code': {
      const snippet = <CodeSnippet {...block} locale={locale} onSource={(id) => onSource(id)} />;
      return block.collapsed ? <details id={block.id} className={styles.detail}><summary>{block.title || block.caption || (zh ? '展开代码' : 'Show code')}</summary>{snippet}</details> : <section id={block.id}>{block.title && <h3>{block.title}</h3>}{snippet}</section>;
    }
    case 'explainer': return <Explainer block={block} documentId={documentId} locale={locale} prose={prose} />;
    case 'codemap': {
      const lanes: { layer: string; items: typeof block.items }[] = [];
      for (const item of block.items) {
        let lane = lanes.find((entry) => entry.layer === item.layer);
        if (!lane) { lane = { layer: item.layer, items: [] }; lanes.push(lane); }
        lane.items.push(item);
      }
      return <section id={block.id} tabIndex={-1} className={styles.codemap} aria-label={block.title || (zh ? '代码落点地图' : 'Code map')}>
        {block.title && <h3>{block.title}</h3>}
        <div className={styles.codemapSwimlanes}>{lanes.map((lane) => (
          <div key={lane.layer} className={styles.codemapLane}>
            <div className={styles.codemapLaneHeader}><span className={styles.codemapLayer}>{lane.layer}</span><small>{lane.items.length}</small></div>
            <ol className={styles.codemapList}>{lane.items.map((item, index) => <li key={`${item.source}-${item.symbol ?? index}`} className={styles.codemapItem}>
              <div className={styles.codemapBody}>
                <p>{item.role}</p>
                {item.note && <p className={styles.codemapNote}>{item.note}</p>}
              </div>
              <div className={styles.codemapActions}>
                {item.symbol && <code className={styles.codemapSymbol}>{item.symbol}</code>}
                <button type="button" className={styles.codemapJump} onClick={() => onSource(item.source, item.symbol)}>{zh ? '定位源码' : 'Open code'}</button>
              </div>
            </li>)}</ol>
          </div>
        ))}</div>
      </section>;
    }
    case 'tabs': return <TabsBlock block={block} locale={locale} prose={prose} onSource={onSource} />;
    case 'metrics': return <MetricsBlock block={block} locale={locale} onSource={onSource} />;
    case 'design-showcase': return <DesignShowcaseBlock block={block} locale={locale} onSource={onSource} />;
    case 'decision': return <section id={block.id} tabIndex={-1} className={styles.decision} aria-label={block.title || (zh ? '技术选型与架构决策' : 'Architecture decision')}>
      <div className={styles.decisionHeader}>
        <h3>{block.title || (zh ? '架构与技术选型' : 'Architecture decision')}</h3>
        {block.basis && <span className={styles.decisionBadge}>{block.basis === 'documented' ? (zh ? '有据决策' : 'Documented') : (zh ? '代码推断' : 'Inferred')}</span>}
      </div>
      <dl className={styles.decisionGrid}>
        <div className={styles.decisionRow}><dt>{zh ? '选定方案' : 'Choice'}</dt><dd>{prose(block.choice)}</dd></div>
        {block.alternatives?.length ? <div className={styles.decisionRow}><dt>{zh ? '备选对比' : 'Alternatives'}</dt><dd><ul>{block.alternatives.map((alt, index) => <li key={index}>{alt}</li>)}</ul></dd></div> : null}
        <div className={styles.decisionRow}><dt>{zh ? '选型依据' : 'Rationale'}</dt><dd>{prose(block.rationale)}</dd></div>
        {block.tradeoffs && <div className={styles.decisionRow}><dt>{zh ? '代价与边界' : 'Trade-offs'}</dt><dd>{prose(block.tradeoffs)}</dd></div>}
      </dl>
      {block.source && <div className={styles.decisionFooter}><button type="button" onClick={() => onSource(block.source!)}>{zh ? '查看来源依据' : 'View source evidence'}</button></div>}
    </section>;
    case 'callout': {
      const toneLabel = { invariant: zh ? '不变量' : 'Invariant', boundary: zh ? '边界' : 'Boundary', warning: zh ? '注意' : 'Warning', note: zh ? '说明' : 'Note' }[block.tone];
      return <aside id={block.id} tabIndex={-1} className={styles.callout} data-tone={block.tone} role="note">
        <div className={styles.calloutHeader}><span className={styles.calloutTone}>{toneLabel}</span>{block.title && <span>{block.title}</span>}</div>
        <div className={styles.calloutBody}>{prose(block.body)}</div>
        {block.source && <div className={styles.calloutFooter}><button type="button" onClick={() => onSource(block.source!)}>{zh ? '查看来源' : 'View source'}</button></div>}
      </aside>;
    }
  }
}
