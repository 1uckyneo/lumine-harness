import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { ChevronLeft, ChevronRight, Expand, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch';
import type { Diagram, KnowledgeDocument, Locale } from '../harness/wiki/types.ts';
import { download, translate } from './reader-common.ts';
import { drawMermaid, exportedSvg, type DiagramWalkthrough } from './reader-diagrams.tsx';

export default function DiagramDialog({ diagram, document: wikiDocument, locale, walkthrough, onClose, onCopy, onText }: {
  diagram: Diagram; document: KnowledgeDocument; locale: Locale; walkthrough?: DiagramWalkthrough; onClose: () => void;
  onCopy: (value: string) => void; onText: (title: string, content: string) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const transform = useRef<ReactZoomPanPinchRef>(null);
  const svg = useRef<SVGSVGElement | null>(null);
  const [box, setBox] = useState({ width: 800, height: 400 });
  const [ready, setReady] = useState(false);
  const [fitted, setFitted] = useState(false);
  const [scale, setScale] = useState(1);
  const [stepIndex, setStepIndex] = useState(walkthrough?.index ?? 0);
  const zh = locale === 'zh-CN';
  const steps = walkthrough?.steps ?? [];
  const step = walkthrough ? steps[stepIndex] : undefined;
  const previousButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  // A focused button that becomes disabled drops keyboard focus (and Escape) to the page; hand focus to the other direction instead.
  const goToStep = (index: number) => {
    const next = Math.max(0, Math.min(steps.length - 1, index));
    setStepIndex(next);
    if (next === 0) nextButton.current?.focus();
    else if (next === steps.length - 1) previousButton.current?.focus();
  };
  const t = (key: string) => translate(locale, key);
  const fit = (actualSize = false) => {
    const bounds = viewport.current?.getBoundingClientRect();
    if (!bounds) return;
    const next = actualSize ? 1 : Math.max(.05, Math.min((bounds.width - 48) / box.width, (bounds.height - 48) / box.height, 1.5));
    const x = (bounds.width - box.width * next) / 2, y = (bounds.height - box.height * next) / 2;
    // Open with the whole graph visible. At 100% begin at the top of a
    // tall chart, keeping the centre for wide diagrams and walkthroughs.
    transform.current?.setTransform(x, actualSize && !step && y < 0 ? 16 : y, next, 0);
    setFitted(true);
  };
  useEffect(() => {
    let alive = true;
    const target = canvas.current;
    if (!target) return;
    setReady(false); setFitted(false); target.textContent = t('loading');
    void drawMermaid(target, diagram, locale).then((result) => {
      if (!alive || !result) return;
      svg.current = result;
      setBox({ width: result.viewBox.baseVal.width || 800, height: result.viewBox.baseVal.height || 400 });
      setReady(true);
    });
    return () => { alive = false; };
  }, [diagram, locale]);
  useEffect(() => { if (ready) fit(); }, [box, ready]);
  useEffect(() => { setStepIndex(walkthrough?.index ?? 0); }, [walkthrough]);
  useEffect(() => {
    const target = canvas.current;
    if (!ready || !target) return;
    const ids = step?.nodeIds ?? [];
    for (const node of target.querySelectorAll<SVGGElement>('g.node')) {
      const selected = ids.includes(node.dataset.nodeId ?? '');
      node.classList.toggle('is-explained', selected);
      node.setAttribute('data-explanation-muted', String(ids.length > 0 && !selected));
    }
  }, [ready, step]);
  return <ModalOverlay className="reader-overlay" isOpen isDismissable onOpenChange={(open) => { if (!open) onClose(); }}><Modal className="diagram-dialog"><Dialog aria-labelledby="diagram-dialog-title">
    <header className="dialog-header"><Heading slot="title" id="diagram-dialog-title">{diagram.title}</Heading><Button className="icon-button" aria-label={t('close')} onPress={onClose}><X size={20} /></Button></header>
    <div className="dialog-tools diagram-controls">
      <Button aria-label={t('zoomIn')} onPress={() => transform.current?.zoomIn(.15, 120)}><ZoomIn size={18} /></Button><Button aria-label={t('zoomOut')} onPress={() => transform.current?.zoomOut(.15, 120)}><ZoomOut size={18} /></Button>
      <span className="zoom-level" aria-live="polite">{Math.round(scale * 100)}%</span>
      <Button onPress={() => fit()}><Expand size={16} />{t('fit')}</Button><Button onPress={() => fit(true)}><RotateCcw size={16} />{t('reset')}</Button>
      <details className="diagram-export"><summary>{locale === 'zh-CN' ? '图示与来源' : 'Diagram and source'}</summary><div>
        <button onClick={() => onCopy(`${wikiDocument.id}#${diagram.id}`)}>{t('copiedReference')}</button>
        <button onClick={() => onText(diagram.title, diagram.code)}>{t('viewMermaid')}</button>
        <button onClick={() => onCopy(diagram.code)}>{t('copyMermaid')}</button>
        <button onClick={() => download(`${diagram.title}.mmd`, diagram.code)}>{t('exportMermaid')}</button>
        <button disabled={!ready} onClick={() => svg.current && download(`${diagram.title}.svg`, exportedSvg(svg.current, diagram, wikiDocument), 'image/svg+xml;charset=utf-8')}>{t('exportSvg')}</button>
      </div></details>
    </div>
    <p className="diagram-shortcuts" id="diagram-shortcuts">
      {locale === 'zh-CN' ? (
        <><span>拖动平移</span><span>滚轮缩放</span><span><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 移动</span><span><kbd>+</kbd><kbd>−</kbd> 缩放</span><span><kbd>0</kbd> 适配</span></>
      ) : (
        <><span>Drag to pan</span><span>Scroll to zoom</span><span><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>+</kbd><kbd>−</kbd> zoom</span><span><kbd>0</kbd> fit</span></>
      )}
    </p>
    <div ref={viewport} className="diagram-viewport" data-walkthrough={step ? 'true' : undefined} role="region" tabIndex={0} aria-busy={!ready || !fitted} data-ready={ready && fitted} aria-label={diagram.title} aria-describedby="diagram-shortcuts" onKeyDown={(event) => {
      const controls = transform.current;
      if (!controls || !ready || !fitted) return;
      if (event.key === '+' || event.key === '=') { event.preventDefault(); controls.zoomIn(.15, 120); }
      else if (event.key === '-') { event.preventDefault(); controls.zoomOut(.15, 120); }
      else if (event.key === '0') { event.preventDefault(); fit(); }
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const { positionX, positionY, scale: currentScale } = controls.state;
        controls.setTransform(positionX + (event.key === 'ArrowLeft' ? 40 : event.key === 'ArrowRight' ? -40 : 0), positionY + (event.key === 'ArrowUp' ? 40 : event.key === 'ArrowDown' ? -40 : 0), currentScale, 0);
      }
    }}>
      <TransformWrapper ref={transform} minScale={.05} maxScale={8} limitToBounds={false} centerOnInit onTransform={(_, state) => setScale(state.scale)} doubleClick={{ disabled: true }}>
        <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width: box.width, height: box.height }}><div ref={canvas} className="diagram-zoom-content" /></TransformComponent>
      </TransformWrapper>
    </div>
    {step ? <section className="diagram-step-panel" aria-live="polite" aria-label={zh ? '当前步骤' : 'Current step'}>
      <div className="diagram-step-meta">
        <span>{zh ? `第 ${stepIndex + 1} 步，共 ${steps.length} 步` : `Step ${stepIndex + 1} of ${steps.length}`}</span>
        <div className="diagram-step-nav">
          <Button ref={previousButton} isDisabled={stepIndex === 0} onPress={() => goToStep(stepIndex - 1)}><ChevronLeft size={16} />{zh ? '上一步' : 'Previous'}</Button>
          <Button ref={nextButton} isDisabled={stepIndex >= steps.length - 1} onPress={() => goToStep(stepIndex + 1)}>{zh ? '下一步' : 'Next'}<ChevronRight size={16} /></Button>
        </div>
      </div>
      <h3>{step.title}</h3>
      <div className="diagram-step-body">{step.body}</div>
    </section> : diagram.caption && <p className="dialog-caption">{diagram.caption}</p>}
  </Dialog></Modal></ModalOverlay>;
}
