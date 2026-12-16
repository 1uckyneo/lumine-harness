import { Children, cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { Locale } from '../harness/wiki/types.ts';

const ALERT_MARKER = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]*\r?\n|[ \t]+|$)/i;
const CHANGE_KIND_PREFIX = /^(\s*)\[(NEW|MODIFY|DELETE)\](?=\s|$)/;
const ALERT_LABELS: Record<string, [string, string]> = {
  NOTE: ['提示', 'NOTE'],
  TIP: ['技巧', 'TIP'],
  IMPORTANT: ['重要', 'IMPORTANT'],
  WARNING: ['警告', 'WARNING'],
  CAUTION: ['注意', 'CAUTION'],
};

function isWhitespaceText(node: ReactNode): boolean {
  return typeof node === 'string' && !node.trim();
}

function stripLeadingEmpty(nodes: ReactNode[]): ReactNode[] {
  const out = [...nodes];
  while (out.length > 0) {
    const first = out[0];
    if (typeof first === 'string' && !first.trim()) {
      out.shift();
      continue;
    }
    if (isValidElement(first) && first.type === 'br') {
      out.shift();
      continue;
    }
    break;
  }
  return out;
}

/**
 * Renders GFM Alerts (> [!NOTE] / TIP / IMPORTANT / WARNING / CAUTION) with a crisp left semantic bar,
 * transparent unboxed background, and clean typography, while leaving standard blockquotes intact.
 */
export function renderGfmBlockquote(children: ReactNode, readingLine?: unknown, locale: Locale = 'en'): ReactNode {
  const list = Children.toArray(children);
  const firstIndex = list.findIndex((item) => !isWhitespaceText(item));
  const firstChild = firstIndex >= 0 ? list[firstIndex] : null;

  if (isValidElement<{ children?: ReactNode }>(firstChild) && firstChild.type === 'p') {
    const pChildren = Children.toArray(firstChild.props.children);
    const firstTextIndex = pChildren.findIndex((item) => !isWhitespaceText(item));
    const firstText = firstTextIndex >= 0 ? pChildren[firstTextIndex] : null;

    if (typeof firstText === 'string') {
      const match = ALERT_MARKER.exec(firstText);
      if (match) {
        const alertType = match[1].toUpperCase();
        const alertLabel = ALERT_LABELS[alertType]?.[locale === 'zh-CN' ? 0 : 1] ?? alertType;
        const remainingFirstText = firstText.slice(match[0].length);
        const nextPChildren = [
          ...(remainingFirstText ? [remainingFirstText] : []),
          ...pChildren.slice(firstTextIndex + 1),
        ];
        const cleanedPChildren = stripLeadingEmpty(nextPChildren);
        const bodyNodes: ReactNode[] = [];
        if (cleanedPChildren.length > 0) {
          // When authors write `> [!NOTE]\n> **Subheading**\n> Body...`, break the subheading onto its own line.
          if (
            cleanedPChildren.length >= 2
            && isValidElement(cleanedPChildren[0])
            && cleanedPChildren[0].type === 'strong'
            && typeof cleanedPChildren[1] === 'string'
            && /^\r?\n/.test(cleanedPChildren[1])
          ) {
            const leadHeading = cleanedPChildren[0];
            const restText = cleanedPChildren[1].replace(/^\r?\n+/, '');
            const restChildren = [
              ...(restText ? [restText] : []),
              ...cleanedPChildren.slice(2),
            ];
            bodyNodes.push(<p key="alert-subhead" className="lumine-alert-subhead">{leadHeading}</p>);
            if (restChildren.length > 0) {
              bodyNodes.push(cloneElement(firstChild as ReactElement<{ children?: ReactNode }>, { key: 'alert-lead' }, ...restChildren));
            }
          } else {
            bodyNodes.push(cloneElement(firstChild as ReactElement<{ children?: ReactNode }>, { key: 'alert-lead' }, ...cleanedPChildren));
          }
        }
        bodyNodes.push(...list.slice(firstIndex + 1));

        return (
          <div
            className="lumine-alert"
            data-alert={alertType.toLowerCase()}
            data-reading-line={readingLine === undefined ? undefined : String(readingLine)}
            role="note"
          >
            <p className="lumine-alert-title">{alertLabel}</p>
            <div className="lumine-alert-body">{bodyNodes}</div>
          </div>
        );
      }
    }
  }

  return (
    <blockquote data-reading-line={readingLine === undefined ? undefined : String(readingLine)}>
      {children}
    </blockquote>
  );
}

/**
 * Highlights leading [NEW], [MODIFY], and [DELETE] blueprint tags inside headings and task list items
 * as semantic inline pills while preserving checkboxes and surrounding links/code spans.
 */
export function decorateChangeKindBadges(children: ReactNode): ReactNode {
  let replaced = false;

  const transformNode = (node: ReactNode, keyPrefix: string): ReactNode => {
    if (replaced) return node;
    if (typeof node === 'string') {
      const match = CHANGE_KIND_PREFIX.exec(node);
      if (!match) return node;
      replaced = true;
      const leadSpace = match[1];
      const kind = match[2];
      const rest = node.slice(match[0].length);
      return (
        <>
          {leadSpace}
          <span key={`${keyPrefix}-kind`} className="change-kind-badge" data-kind={kind.toLowerCase()}>
            {kind}
          </span>
          {rest}
        </>
      );
    }
    if (isValidElement<{ children?: ReactNode; type?: string }>(node)) {
      if (node.type === 'input') return node;
      if ((node.type === 'p' || node.type === 'strong' || node.type === 'span') && node.props.children !== undefined) {
        const inner = Children.toArray(node.props.children).map((child, idx) => transformNode(child, `${keyPrefix}-${idx}`));
        if (replaced) {
          return cloneElement(node as ReactElement<{ children?: ReactNode }>, undefined, ...inner);
        }
      }
    }
    return node;
  };

  const list = Children.toArray(children);
  const next = list.map((child, idx) => transformNode(child, `ck-${idx}`));
  return replaced ? next : children;
}

/** Acceptance status vocabulary shared by validation records, AC cards and prose; one definition keeps every surface explainable. */
const STATUS_TERMS: Record<string, { state: string; zh: [string, string]; en: [string, string] }> = {
  passed: { state: 'passed', zh: ['通过', '已执行并留下可复现证据（命令输出、截图或日志）'], en: ['Passed', 'Executed with reproducible evidence (command output, screenshot or log)'] },
  failed: { state: 'failed', zh: ['失败', '已执行但结果不符合预期，修复后需要重新验证'], en: ['Failed', 'Executed but did not meet expectations; re-verify after fixing'] },
  pending: { state: 'pending', zh: ['待完成', '尚未执行或尚未确认；用于人工验收时表示等待人类签收'], en: ['Pending', 'Not yet executed or confirmed; for human acceptance it awaits sign-off'] },
  unverified: { state: 'unverified', zh: ['未验证', '当前环境拿不到证据（例如需要在宿主产品内跨会话观测），不等于通过'], en: ['Unverified', 'No evidence obtainable in this environment (e.g. needs cross-session observation in the host product); not a pass'] },
  approved: { state: 'approved', zh: ['已验收', '用户已明确签收，该项证据中有确认记录。仅有日期不能表明通过。'], en: ['Approved', 'The evidence for this item records explicit human sign-off. A date alone is insufficient.'] },
  na: { state: 'na', zh: ['不适用', '本次变更不涉及该维度，需要写明原因'], en: ['N/A', 'This change does not involve the dimension; state the reason'] },
};
STATUS_TERMS['n/a'] = STATUS_TERMS.na;
STATUS_TERMS['not applicable'] = STATUS_TERMS.na;

export function statusTerm(token: string, locale: Locale): { state: string; label: string; meaning: string } | undefined {
  const key = token.trim().toLowerCase();
  if (!Object.hasOwn(STATUS_TERMS, key)) return undefined;
  const term = STATUS_TERMS[key];
  const [label, meaning] = term[locale === 'zh-CN' ? 'zh' : 'en'];
  return { state: term.state, label, meaning };
}

/** A glossary row already supplies the localized label in the adjacent cell. */
export function StatusRow({ children }: { children?: ReactNode }) {
  const cells = Children.toArray(children).filter(isValidElement<{ children?: ReactNode }>);
  const [label, value] = cells;
  const code = value?.props.children;
  const token = isValidElement<{ children?: ReactNode }>(code) && code.props.children;
  if (typeof token === 'string' && typeof label?.props.children === 'string') {
    const text = label.props.children.trim();
    const term = statusTerm(token, 'en');
    if (term && (text === term.label || text === statusTerm(token, 'zh-CN')?.label || (term.state === 'na' && text === 'Not applicable'))) {
      cells[1] = cloneElement(value, {}, <code>{token}</code>);
      return <tr>{cells}</tr>;
    }
  }
  return <tr>{children}</tr>;
}

/** Inline `code` renderer: an exact status token becomes a localized chip whose title explains it; everything else stays code. */
export function statusAwareCode(locale: Locale) {
  return ({ className, children }: { className?: string; children?: ReactNode }) => {
    const term = !className && typeof children === 'string' ? statusTerm(children, locale) : undefined;
    if (!term) return <code className={className}>{children}</code>;
    return <abbr className="status-term" data-state={term.state} title={term.meaning}>{term.label}<code>{String(children).trim()}</code></abbr>;
  };
}
