import { useEffect, useState } from 'react';
import type { ChangeLensReport, Locale } from '../harness/wiki/types.ts';
import { changeKindLabel, documentHref, fetchLensData, formatLensRangeLabel, isStaticMode, lensReviewCount, pillarLabel, translate } from './reader-common.ts';

export function LensView({ locale, onDocument, onDirectSource }: {
  locale: Locale;
  onDocument: (id: string, fragment?: string) => void;
  onDirectSource: (repoId: string, path: string, symbol?: string) => void;
}) {
  const t = (key: string) => translate(locale, key);
  const [range, setRange] = useState<string>('working');
  const [report, setReport] = useState<ChangeLensReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void fetchLensData(range, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setReport(data); setLoading(false); } })
      .catch(() => { if (!controller.signal.aborted) { setError(t('loadError')); setLoading(false); } });
    return () => controller.abort();
  }, [range, locale]);

  const rangeOptions = [
    { id: 'working', label: t('lensWorking') },
    ...(report?.hasPulledRange || range === 'pulled' ? [{ id: 'pulled', label: t('lensPulled') }] : []),
    { id: 'HEAD~1..HEAD', label: t('lensLast1') },
    { id: 'HEAD~5..HEAD', label: t('lensLast5') },
  ];

  const driftDocs = report?.baselineDriftDocs ?? [];
  const totalNeedsReview = report ? lensReviewCount(report) : 0;
  const missing = report?.unavailableRepositories?.join(', ');
  const incomplete = !!missing || report?.rangeLabel === 'non-git';

  return (
    <div className="workbench-page lens-page">
      <header className="workbench-header">
        <div>
          <h1>{t('lensTitle')}</h1>
          <p>{t('lensSubtitle')}</p>
        </div>
        {!isStaticMode() && (
          <div className="segmented-toggle" role="group" aria-label={t('tabLens')}>
            {rangeOptions.map((item) => (
              <button key={item.id} type="button" aria-pressed={range === item.id} onClick={() => setRange(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {loading && <p className="loading-state" role="status">{t('loading')}</p>}
      {error && <div className="status-panel error" role="alert"><p>{error}</p></div>}

      {report && !loading && (
        <>
          {incomplete && (
            <div className="status-panel lens-empty-panel" role="status">
              <p>{missing && <strong style={{ overflowWrap: 'anywhere' }}>{missing} </strong>}{t('lensUnavailable')}</p>
            </div>
          )}
          {(!incomplete || report.summary.changedFiles > 0) && <dl className="lens-telemetry" aria-label={t('lensTitle')}>
            <div className="lens-stat">
              <dt>{t('lensChangedFiles')}</dt>
              <dd>
                <strong>{report.summary.changedFiles}</strong>
                <small>{formatLensRangeLabel(locale, report.rangeLabel, report.fallbackNote)}</small>
              </dd>
            </div>
            <div className="lens-stat">
              <dt>{t('lensAffectedDocs')}</dt>
              <dd>
                <strong>{report.summary.affectedDocs}</strong>
                <small>{report.affectedDocuments.filter(doc => doc.documentChanged).length} {t('lensEdited')}</small>
              </dd>
            </div>
            <div className="lens-stat" data-tone={totalNeedsReview > 0 ? 'warn' : 'good'}>
              <dt>{t('lensNeedsSync')}</dt>
              <dd>
                <strong>{totalNeedsReview}</strong>
                <small>
                  {totalNeedsReview > 0 ? t('lensReviewHint') : t('lensNoReview')}
                </small>
              </dd>
            </div>
            <div className="lens-stat">
              <dt>{t('lensChangedSymbols')}</dt>
              <dd>
                <strong>{report.summary.changedSymbols}</strong>
                <small>{locale === 'zh-CN' ? '函数 / 类 / 类型导出' : 'Functions / classes / types'}</small>
              </dd>
            </div>
          </dl>}

          {driftDocs.length > 0 && (
            <section className="lens-section lens-drift-panel">
              <div className="lens-section-head">
                <h2>{t('lensBaselineDrift')} <span className="inline-count">({driftDocs.length})</span></h2>
                <p>{t('lensBaselineDriftDesc')}</p>
              </div>
              <div className="lens-doc-grid">
                {driftDocs.map((doc) => (
                  <article key={doc.id} className="lens-doc-card" data-status="needs-sync">
                    <div className="lens-doc-head">
                      <a href={documentHref(doc.id)} onClick={(e) => { e.preventDefault(); onDocument(doc.id); }}>
                        <strong>{doc.title}</strong>
                      </a>
                      <span className="lens-sync-pill" data-status="needs-sync">
                        {t(doc.freshness === 'missing-source' ? 'missing-source' : 'lensPendingSync')}
                      </span>
                    </div>
                    <p className="lens-doc-path"><code>{doc.path}</code></p>
                    {!!doc.staleSources.length && (
                      <ul className="lens-file-list">
                        {doc.staleSources.slice(0, 6).map((src) => <li key={src}><code>{src}</code></li>)}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {report.summary.changedFiles === 0 ? !incomplete && (
            <div className="status-panel lens-empty-panel">
              <p>{report.mode === 'working' ? t('lensCleanWorkingHint') : t('lensNoChanges')}</p>
              {!isStaticMode() && range === 'working' && (
                <div className="lens-empty-actions">
                  {report.hasPulledRange && (
                    <button type="button" onClick={() => setRange('pulled')}>
                      {t('lensSwitchPulled')}
                    </button>
                  )}
                  <button type="button" onClick={() => setRange('HEAD~1..HEAD')}>
                    {t('lensSwitchLast1')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="lens-sections">
              {report.affectedDocuments.length === 0
                && report.changedSymbols.length === 0
                && report.techAndConfigChanges.length === 0
                && report.unmappedFiles.length === 0
                && report.changedFiles.length > 0 && (
                <section className="lens-section">
                  <div className="lens-section-head">
                    <h2>{t('lensChangedFilesList')} <span className="inline-count">({report.changedFiles.length})</span></h2>
                    <p>{t('lensUnmatchedChanges')}</p>
                  </div>
                  <ul className="lens-flat-list">
                    {report.changedFiles.slice(0, 60).map((item) => (
                      <li key={`${item.repoId}:${item.path}`}>
                        <span className="lens-change-badge" data-change={item.status}>{changeKindLabel(locale, item.status)}</span>
                        <code>{item.path}</code>
                        {!isStaticMode() && item.status !== 'deleted' && (
                          <button type="button" className="lens-jump-btn" onClick={() => onDirectSource(item.repoId, item.path)}>
                            {locale === 'zh-CN' ? '查看' : 'View'}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {report.affectedDocuments.length > 0 && (
                <section className="lens-section">
                  <h2>{t('lensAffectedDocs')} <span className="inline-count">({report.affectedDocuments.length})</span></h2>
                  <div className="lens-doc-grid">
                    {report.affectedDocuments.map((doc) => (
                      <article key={doc.id} className="lens-doc-card" data-status="needs-review">
                        <div className="lens-doc-head">
                          <a href={documentHref(doc.id)} onClick={(e) => { e.preventDefault(); onDocument(doc.id); }}>
                            <strong>{doc.title}</strong>
                          </a>
                          <span className="lens-sync-pill" data-status="needs-review">
                            {t('lensPendingSync')}
                          </span>
                        </div>
                        <p className="lens-doc-path"><code>{doc.path}</code></p>
                        <div className="lens-chips">
                          {typeof doc.documentChanged === 'boolean' && <span>{t(doc.documentChanged ? 'lensEdited' : 'lensNotEdited')}</span>}
                          <span>{t(doc.freshness ?? 'unverified')}</span>
                        </div>
                        {!!doc.pillars.length && (
                          <div className="lens-chips">{doc.pillars.map((p) => <span key={p}>{pillarLabel(locale, p)}</span>)}</div>
                        )}
                        <ul className="lens-file-list">
                          {doc.matchedFiles.slice(0, 6).map((file) => <li key={file}><code>{file}</code></li>)}
                        </ul>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {report.changedSymbols.length > 0 && (
                <section className="lens-section">
                  <h2>{t('lensChangedSymbols')} <span className="inline-count">({report.changedSymbols.length})</span></h2>
                  <div className="lens-symbol-list">
                    {report.changedSymbols.slice(0, 60).map((sym, index) => (
                      <div key={`${sym.repoId}:${sym.path}:${sym.symbol}:${index}`} className="lens-symbol-row">
                        <span className="lens-change-badge" data-change={sym.change}>{changeKindLabel(locale, sym.change)}</span>
                        <code className="lens-symbol-name">{sym.symbol}</code>
                        <span className="lens-symbol-file">{sym.path}</span>
                        <div className="lens-symbol-actions">
                          {sym.anchoredIn.slice(0, 2).map((ref) => (
                            <button key={ref.documentId} type="button" className="lens-doc-chip" onClick={() => onDocument(ref.documentId)}>{ref.documentTitle || ref.documentId}</button>
                          ))}
                          {!isStaticMode() && sym.change !== 'removed' && (
                            <button type="button" className="lens-jump-btn" onClick={() => onDirectSource(sym.repoId, sym.path, sym.symbol)}>
                              {locale === 'zh-CN' ? '查看源码' : 'Inspect'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {report.techAndConfigChanges.length > 0 && (
                <section className="lens-section">
                  <h2>{t('lensTechChanges')} <span className="inline-count">({report.techAndConfigChanges.length})</span></h2>
                  <ul className="lens-flat-list">
                    {report.techAndConfigChanges.map((item) => (
                      <li key={`${item.repoId}:${item.path}`}>
                        <span className="lens-change-badge" data-change={item.status}>{changeKindLabel(locale, item.status)}</span>
                        <code>{item.path}</code>
                        {!isStaticMode() && item.status !== 'deleted' && (
                          <button type="button" className="lens-jump-btn" onClick={() => onDirectSource(item.repoId, item.path)}>
                            {locale === 'zh-CN' ? '查看' : 'View'}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {(report.uncoveredModules?.length ?? 0) > 0 && (
                <section className="lens-section">
                  <div className="lens-section-head">
                    <h2>{t('lensUncoveredModules')} <span className="inline-count">({report.uncoveredModules!.length})</span></h2>
                    <p>{t('lensUncoveredModulesDesc')}</p>
                  </div>
                  <div className="lens-doc-grid">
                    {report.uncoveredModules!.map((mod) => (
                      <article key={`${mod.repoId}:${mod.module}`} className="lens-doc-card" data-status="needs-sync">
                        <div className="lens-doc-head">
                          <strong><code>{mod.module}</code></strong>
                          <span className="lens-sync-pill" data-status="needs-sync">
                            {locale === 'zh-CN'
                              ? `${mod.fileCount} 个文件${mod.addedCount > 0 ? `（新增 ${mod.addedCount}）` : ''}`
                              : `${mod.fileCount} files${mod.addedCount > 0 ? ` (${mod.addedCount} added)` : ''}`}
                          </span>
                        </div>
                        <ul className="lens-file-list">
                          {mod.files.slice(0, 6).map((file) => <li key={file}><code>{file}</code></li>)}
                        </ul>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {report.unmappedFiles.length > 0 && (
                <section className="lens-section">
                  <h2>{t('lensUnmapped')} <span className="inline-count">({report.unmappedFiles.length})</span></h2>
                  <ul className="lens-flat-list">
                    {report.unmappedFiles.slice(0, 40).map((item) => (
                      <li key={`${item.repoId}:${item.path}`}>
                        <span className="lens-change-badge" data-change="modified">{changeKindLabel(locale, 'unmapped')}</span>
                        <code>{item.path}</code>
                        {!isStaticMode() && (
                          <button type="button" className="lens-jump-btn" onClick={() => onDirectSource(item.repoId, item.path)}>
                            {locale === 'zh-CN' ? '查看源码' : 'Inspect'}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
