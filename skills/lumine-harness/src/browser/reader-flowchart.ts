// Dagre owns ranks, nodes and long-edge corridors. D3's step interpolation can
// otherwise make tiny stairs at every rank and send arrows along a box edge.
type Point = { x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number; center: number };

function bounds(element: SVGGraphicsElement, root: SVGGraphicsElement): Box {
  const box = element.getBBox();
  const matrix = root.getCTM()!.inverse().multiply(element.getCTM()!);
  const { x: left, y: top } = new DOMPoint(box.x, box.y).matrixTransform(matrix);
  const { x: right, y: bottom } = new DOMPoint(box.x + box.width, box.y + box.height).matrixTransform(matrix);
  return { left, top, right, bottom, center: (left + right) / 2 };
}

function waypoints(edge: SVGPathElement): Point[] {
  try {
    const points = JSON.parse(atob(edge.dataset.points ?? ''));
    if (Array.isArray(points) && points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))) return points;
  } catch { /* Keep Mermaid's own path if the layout data changes. */ }
  return [];
}

// Find a clear gap near the original title, leaving space on both sides.
function clearTitles(root: SVGGElement, paths: SVGPathElement[]) {
  for (const label of root.querySelectorAll<SVGGElement>(':scope > .clusters > .cluster > .cluster-label')) {
    const frame = label.parentElement?.querySelector('rect');
    if (!frame) continue;
    const box = bounds(frame, root);
    const title = bounds(label, root);
    const radius = (title.right - title.left) / 2 + 10;
    const spans = [[box.right, box.right]];
    for (const badge of root.querySelectorAll<SVGGElement>(':scope > .edgeLabels > g')) {
      if (!badge.textContent?.trim()) continue;
      const b = bounds(badge, root);
      if (b.top < title.bottom + 4 && b.bottom > title.top - 4) spans.push([b.left, b.right]);
    }
    for (const path of paths) {
      const points = path.getAttribute('d')?.match(/-?[\d.]+,-?[\d.]+/g) ?? [];
      let last: Point | undefined;
      for (const pair of points) {
        const [x, y] = pair.split(',').map(Number);
        if (last && Math.min(last.y, y) < title.bottom + 4 && Math.max(last.y, y) > title.top - 4
          && Math.max(x, last.x) > box.left && Math.min(x, last.x) < box.right) {
          spans.push([Math.min(x, last.x), Math.max(x, last.x)]);
        }
        last = { x, y };
      }
    }
    let shift = Infinity, left = box.left;
    for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
      const min = left + radius, max = Math.min(start, box.right) - radius;
      left = Math.max(left, end);
      const offset = Math.max(min, Math.min(title.center, max)) - title.center;
      if (min <= max && Math.abs(offset) < Math.abs(shift)) shift = offset;
    }
    if (Number.isFinite(shift) && shift) label.setAttribute('transform', 'translate(' + shift + ' 0) ' + (label.getAttribute('transform') ?? ''));
  }
}

// Mermaid adds title margins after layout, which can consume the gap
// between stacked groups. Reclaim only unused padding below their contents.
function separateGroups(root: SVGGElement) {
  const rects = root.querySelectorAll<SVGRectElement>(':scope > .clusters > .cluster > rect');
  if (rects.length < 2) return;
  const gap = 22;
  const frames = [...rects].map(rect => ({ rect, box: bounds(rect, root) }));
  const items = root.querySelectorAll<SVGGraphicsElement>(
    ':scope > .nodes > g, :scope > .edgeLabels > g, :scope > .clusters > .cluster > .cluster-label'
  );
  const contents = [...items].map(item => bounds(item, root)).concat(frames.map(f => f.box));
  for (const { rect, box } of frames) {
    const overlaps = (b: Box) => b.right > box.left && b.left < box.right;
    const below = frames.filter(f => overlaps(f.box) && f.box.top >= box.bottom - 0.01);
    const next = Math.min(...below.map(f => f.box.top));
    if (next - box.bottom >= gap) continue;
    const inside = contents.filter(b => b !== box && overlaps(b) && b.top >= box.top && b.top < box.bottom - 0.01);
    const bottom = Math.max(next - gap, ...inside.map(b => b.bottom + 12));
    if (bottom < box.bottom) rect.setAttribute('height', String(rect.height.baseVal.value - (box.bottom - bottom)));
  }
}

export function alignFlowchart(svg: SVGSVGElement, code: string) {
  const direction = /^\s*(?:graph|flowchart)\s+(TB|TD|LR|BT|RL)\b/im.exec(code)?.[1].toUpperCase();
  if (!direction) return;
  // Only explicit interpolation directives protect edges. A label such as "learning curve:" is prose.
  const custom = new Set<number>();
  const customIds = new Set<string>();
  const statements = code.replace(/^\s*%%.*$/gm, '');
  for (const [, group] of statements.matchAll(/(?:^|;)\s*linkStyle\s+(default|\d+(?:\s*,\s*\d+)*)\s+interpolate\b/gim)) {
    if (group.toLowerCase() === 'default') custom.add(-1);
    else group.split(',').forEach(index => custom.add(Number(index)));
  }
  for (const [, id] of statements.matchAll(/([\w-]+)@\{[^}]*\bcurve\s*:/gi)) customIds.add(id);
  const protectedEdges = new Set([...svg.querySelectorAll<SVGPathElement>('path.flowchart-link')]
    .filter((edge, index) => custom.has(index) || customIds.has(edge.dataset.id ?? edge.id)));
  for (const root of svg.querySelectorAll<SVGGElement>('g.root')) {
    if (!root.getCTM()?.a) continue;
    separateGroups(root);
    if (custom.has(-1)) continue;
    const paths = [...root.querySelectorAll<SVGPathElement>(':scope > .edgePaths > path.flowchart-link')];
    if (!paths.length) continue;
    const rects = root.querySelectorAll<SVGRectElement>(':scope > .nodes > g.node > rect.label-container');
    const boxes = [...rects].map(r => bounds(r, root));
    const edges = paths.filter(path => !protectedEdges.has(path)).map(path => ({ path, points: waypoints(path) }));
    for (const { path, points } of edges) {
      correctEnds(path, boxes, points[0], points.at(-1));
    }
    clearTitles(root, paths);
    route(root, paths, protectedEdges, direction);
    clearTitles(root, paths);
  }
  // A feedback lane may sit outside the original layout. Keep its margin
  // both in the document and in the exported SVG.
  const view = svg.viewBox.baseVal, content = svg.getBBox();
  if (view.width && view.height) {
    const left = Math.min(view.x, content.x - 8), top = Math.min(view.y, content.y - 8);
    const width = Math.max(view.x + view.width, content.x + content.width + 8) - left;
    const height = Math.max(view.y + view.height, content.y + content.height + 8) - top;
    svg.setAttribute('viewBox', [left, top, width, height].join(' '));
  }
}

function containing(boxes: Box[], p: Point) {
  return boxes.find(b => p.x >= b.left - 1 && p.x <= b.right + 1 && p.y >= b.top - 1 && p.y <= b.bottom + 1);
}

function writePath(path: SVGPathElement, points: Point[], round = false) {
  const pair = (p: Point) => Number(p.x.toFixed(3)) + ',' + Number(p.y.toFixed(3));
  // Only soften a clear two-turn shortcut. Keep a straight run for the marker.
  if (round && points.length === 4) {
    const [start, a, b, end] = points;
    const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
    const r = Math.min(5, distance(start, a) / 2, distance(a, b) / 3, distance(b, end) - 8);
    if (r >= 1) {
      const inset = (p: Point, q: Point) => pair({
        x: p.x + Math.sign(q.x - p.x) * r, y: p.y + Math.sign(q.y - p.y) * r
      });
      const turn = (p: Point, corner: Point, q: Point) =>
        'L' + inset(corner, p) + 'Q' + pair(corner) + ' ' + inset(corner, q);
      path.setAttribute('d', 'M' + pair(start) + turn(start, a, b) + turn(a, b, end) + 'L' + pair(end));
      return;
    }
  }
  const pairs = points.map(pair);
  // A zero-length final segment makes SVG point its marker to the right.
  path.setAttribute('d', 'M' + pairs.filter((p, i) => p !== pairs[i - 1]).join('L'));
}

// Fix Dagre's fallback before searching for shorter routes. Move the last
// bend away from the border and keep the arrow clear of rounded corners.
function correctEnds(path: SVGPathElement, boxes: Box[], start?: Point, end?: Point) {
  const d = path.getAttribute('d') ?? '';
  if (!/^M-?[\d.]+,-?[\d.]+(?:L-?[\d.]+,-?[\d.]+)+$/.test(d)) return;
  const points = d.slice(1).split('L').map(pair => {
    const [x, y] = pair.split(',').map(Number);
    return { x, y };
  });
  const from = start && containing(boxes, start), box = end && containing(boxes, end);
  const [first, turn, next] = points;
  // Use the local segment direction: subgraphs can reverse the diagram's flow.
  if (from && next && first.y === turn.y && turn.x === next.x && first.x !== turn.x
    && Math.abs(first.y - (next.y < first.y ? from.top : from.bottom)) < 1 && Math.abs(next.y - first.y) > 12) {
    turn.y = (first.y + next.y) / 2;
    points.splice(1, 0, { x: first.x, y: turn.y });
  }
  const a = points.at(-3), b = points.at(-2)!, tip = points.at(-1)!;
  if (a && box && end && path.hasAttribute('marker-end') && a.x === b.x && b.y === tip.y) {
    const sign = a.y > box.bottom ? -1 : 1;
    const side = sign < 0 ? box.bottom : box.top;
    if (Math.abs(end.y - side) < 1 && (side - a.y) * sign > 16) {
      b.y = (a.y + side) / 2;
      tip.y = side - 4 * sign;
      tip.x = Math.max(box.left + 12, Math.min(box.right - 12, end.x));
      points.splice(-1, 0, { x: tip.x, y: b.y });
    } else if ((b.x < box.left - 8 || b.x > box.right + 8) && a.y !== b.y) {
      b.y = tip.y = Math.max(box.top + 12, Math.min(box.bottom - 12, end.y));
      tip.x = b.x < box.left ? box.left - 4 : box.right + 4;
    }
  }
  writePath(path, points);
}

// Work in rank order (top to bottom), including when a nested graph uses
// a different direction. Keep Dagre's node placement and edge identities.
function route(root: SVGGElement, paths: SVGPathElement[], protectedEdges: Set<SVGPathElement>, direction: string) {
  const labels = new Map<string, SVGGElement>();
  for (const label of root.querySelectorAll<SVGGElement>(':scope > .edgeLabels > g')) {
    if (!label.textContent?.trim()) continue;
    const id = label.querySelector<SVGGElement>('[data-id]')?.dataset.id;
    if (!id || labels.has(id) || !paths.some(p => p.dataset.id === id)) return;
    labels.set(id, label);
  }
  const nodes = [...root.querySelectorAll<SVGGElement>(':scope > .nodes > g')];
  const original = nodes.map(n => bounds(n, root));
  const input = paths.map(path => ({ path, points: waypoints(path) }));
  let rows = 0, columns = 0;
  for (const { points } of input) {
    if (points.length < 2) continue;
    const a = containing(original, points[0]), b = containing(original, points.at(-1)!);
    if (!a || !b) continue;
    const across = a.right + 24 <= b.left || b.right + 24 <= a.left;
    const down = a.bottom + 24 <= b.top || b.bottom + 24 <= a.top;
    if (across && !down) columns += Math.sign(b.center - a.center);
    if (down && !across) rows += Math.sign(b.top - a.top);
  }
  const horizontal = Math.abs(columns) === Math.abs(rows) ? ['LR', 'RL'].includes(direction) : Math.abs(columns) > Math.abs(rows);
  const sign = Math.sign(horizontal ? columns : rows) || (['BT', 'RL'].includes(direction) ? -1 : 1);
  const project = ({ x, y }: Point) => horizontal ? { x: y, y: sign * x } : { x, y: sign * y };
  const restore = ({ x, y }: Point) => horizontal ? { x: sign * y, y: x } : { x, y: sign * y };
  function frame(b: Box) {
    return span(project({ x: b.left, y: b.top }), project({ x: b.right, y: b.bottom }));
  }
  const boxes = original.map(frame);
  const diamonds = new Set(boxes.filter((_, i) => nodes[i].querySelector(':scope > polygon[data-decision]')));
  const diamond = (box: Box) => diamonds.has(box);
  const ports = boxes.filter((box, i) => nodes[i].matches('g.node') &&
    (nodes[i].querySelector(':scope > rect.label-container') || diamond(box)));
  const headings = [...root.querySelectorAll<SVGGElement>(':scope > .clusters > .cluster > .cluster-label')];
  const frames = [...root.querySelectorAll<SVGRectElement>(':scope > .clusters > .cluster > rect')].map(n => frame(bounds(n, root)));
  const titles = headings.map(n => frame(bounds(n, root)));
  const fixed = [...boxes, ...titles];
  const links = input.map(({ path, points }) => {
    const d = path.getAttribute('d') ?? '';
    const label = labels.get(path.dataset.id ?? '');
    const raw = points.map(project);
    const from = raw.length ? containing(ports, raw[0]) : undefined;
    const to = raw.length ? containing(ports, raw.at(-1)!) : undefined;
    const eligible = !protectedEdges.has(path) && raw.length >= 3 && /^[ML\d., -]+$/.test(d)
      && !path.hasAttribute('marker-start') && (!path.hasAttribute('marker-end') || path.getAttribute('marker-end')!.includes('pointEnd'));
    // Reserve the actual segments, not the entire rectangle spanned by a fork.
    const trace = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => project({ x: +m[1], y: +m[2] }));
    const parts = /^[ML\d., -]+$/.test(d) ? segments(trace) : [frame(bounds(path, root))];
    return { path, raw, from, to, eligible, parts, label, badge: label && frame(bounds(label, root)) };
  });

  const crossesFrame = (box: Box) => frames.some(f => overlaps(box, f, 2)
    && (box.left < f.left + 2 || box.right > f.right - 2 || box.top < f.top + 2 || box.bottom > f.bottom - 2));
  type Link = typeof links[number];
  function placeLabel(link: Link, position?: Box) {
    const { label, badge } = link;
    if (!label || !badge || !position) return;
    const move = restore({ x: position.left - badge.left, y: position.top - badge.top });
    label.setAttribute('transform', 'translate(' + move.x + ' ' + move.y + ') ' + (label.getAttribute('transform') ?? ''));
    link.badge = position;
  }

  // Nodes in one rank have aligned centres but can be different sizes.
  function sameRank(group: Link[], opposite: (link: Link) => Box) {
    const rank = (b: Box) => (b.top + b.bottom) / 2;
    const reference = rank(opposite(group[0]));
    return group.every(l => Math.abs(rank(opposite(l)) - reference) <= 1);
  }

  // Order all ports of a simple fork/join together. The lane nearest
  // the shared box serves the outermost node on each side. If any route
  // is obstructed, leave the entire group to the obstacle search below.
  for (const box of ports) for (const join of [false, true]) {
    const group = links.filter(l => (join ? l.to : l.from) === box);
    if (group.length < 2 || diamond(box)) continue;
    const opposite = (l: Link) => (join ? l.from : l.to)!;
    if (group.some(l => !l.eligible || !opposite(l) || diamond(opposite(l)) ||
      links.some(other => other !== l && opposite(other) === opposite(l)))) continue;
    if (!sameRank(group, opposite)) continue;
    group.sort((a, b) => opposite(a).center - opposite(b).center);
    const start = Math.max(...group.map(l => l.from!.bottom)), end = Math.min(...group.map(l => l.to!.top));
    const step = Math.max(7, (box.right - box.left) / (group.length + 1));
    if (step * (group.length - 1) > box.right - box.left - 10) continue;
    const slots = group.map((l, i) => {
      const port = box.center + step * (i - (group.length - 1) / 2), node = opposite(l).center;
      return { l, port, node, lane: node === port ? 0 : node < port ? i + 1 : group.length - i };
    });
    // Put conditions beside the distinct nodes before reserving the turn
    // nearest the shared box. Size this strip using rendered text.
    const strip = Math.max(...group.map(l => l.badge ? l.badge.bottom - l.badge.top + 16 : 0));
    const spacing = (end - start - strip) / (Math.max(...slots.map(s => s.lane)) + 1);
    if (spacing < (strip ? 7 : 13)) continue;
    const obstacles = fixed.filter(b => b !== box && !group.some(l => opposite(l) === b));
    const others = links.filter(l => !group.includes(l));
    const routes = slots.map(({ l, port, node, lane }) => {
      const x = join ? node : port, t = join ? port : node;
      const inset = Math.max(0, 14 - spacing);
      const y = join ? end - inset - spacing * lane : start + inset + spacing * lane;
      const points = [{ x, y: l.from!.bottom }, { x: t, y: l.to!.top - (l.path.hasAttribute('marker-end') ? 4 : 0) }];
      if (lane) points.splice(1, 0, { x, y }, { x: t, y });
      const badge = l.badge;
      const cy = join ? start + strip / 2 : end - strip / 2 - 2;
      const position = badge && span({ x: node + badge.left - badge.center, y: cy - (badge.bottom - badge.top) / 2 },
        { x: node + badge.right - badge.center, y: cy + (badge.bottom - badge.top) / 2 });
      const parts = segments(points);
      return { l, points, parts, position, occupied: position ? [...parts, position] : parts };
    });
    if (routes.some(r => (r.position && crossesFrame(r.position)) || r.occupied.some(a => obstacles.some(b => overlaps(a, b, 8)) ||
      others.some(o => (o.badge && overlaps(a, o.badge, 6)) || o.parts.some(b => overlaps(a, b, 4))) ||
      routes.some(t => t !== r && t.occupied.some(b => overlaps(a, b, 4)))))) continue;
    for (const { l, points, parts, position } of routes) {
      l.parts = parts;
      placeLabel(l, position);
      writePath(l.path, points.map(restore), !headings.length);
      l.eligible = false;
    }
  }

  // Keep both ends in layout order. A shared rank may contain labelled
  // edges, unequal boxes or obstacles that prevented a group shortcut.
  function preferredPort(link: typeof links[number], box: Box, join: boolean) {
    if (diamond(box)) return box.center;
    const position = (l: typeof link) => join ? l.raw.at(-2)!.x : l.raw[1].x;
    const group = links.filter(l => (join ? l.to : l.from) === box && l.raw.length >= 2
      && l.from && l.to && l.from.bottom < l.to.top);
    const opposite = (l: Link) => (join ? l.from : l.to)!;
    // At a fork into one rank, waypoints can be in reverse order even
    // though the children are side by side. Preserve their visual order.
    const sameRankFork = !join && sameRank(group, opposite);
    group.sort((a, b) => (sameRankFork ? 0 : position(a) - position(b)) || opposite(a).center - opposite(b).center);
    const span = box.right - box.left;
    const pitch = Math.min((span - 10) / Math.max(1, group.length - 1), Math.max(7, span / (group.length + 1)));
    return box.center + Math.max(0, pitch) * (group.indexOf(link) - (group.length - 1) / 2);
  }

  // Route returns first. Their original badges can otherwise block the
  // forward path when both connect the same pair of nodes.
  const backwards = (l: Link) => Boolean(l.from && l.to && l.from.top > l.to.bottom);
  for (const link of [...links].sort((a, b) => Number(backwards(b)) - Number(backwards(a)))) {
    const { path, from, to, eligible, raw, badge } = link;
    if (!eligible || !from || !to || from === to) continue;
    const tip = path.hasAttribute('marker-end') ? 4 : 0;
    const others = links.filter(l => l !== link);
    const obstacles = [...fixed, ...others.flatMap(l => l.badge ? [l.badge] : [])];
    const tracks = others.flatMap(l => l.parts);
    const minSpacing = Math.min(10, (to.right - to.left) / (links.filter(l => l.to === to).length + 1) * 0.85);
    let best: { cost: number; points: Point[]; position?: Box } | undefined;
    function consider(points: Point[], extra = 0) {
      points = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
      const parts = segments(points);
      let cost = extra + parts.length * 12;
      if (parts.some((p, i) => i > 0 && i < parts.length - 1 && p.right - p.left + p.bottom - p.top < 6)) cost += 12;
      if (best && cost >= best.cost) return;
      if (obstacles.some(b => b !== from && b !== to && parts.some(s => overlaps(s, b, 7)))) return;
      for (const other of others) {
        if (other.from === from && other.to !== to && path.classList.contains('edge-pattern-dotted')
          === other.path.classList.contains('edge-pattern-dotted')) continue;
        if (other.to === to) {
          const last = parts.at(-1)!, end = other.parts.at(-1);
          if (end && overlaps(last, end, minSpacing)) return;
        }
        for (const a of parts) for (const b of other.parts) {
          if (!overlaps(a, b, 3)) continue;
          const shared = Math.max(Math.min(a.right, b.right) - Math.max(a.left, b.left),
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (shared > 4) return;
          cost += 6;
        }
      }
      if (!badge) {
        if (!best || cost < best.cost) best = { cost, points };
        return;
      }
      // The whole condition must fit on a single unshared run of its own
      // connector. Never leave a label behind on a previous path.
      const w = (badge.right - badge.left) / 2, h = (badge.bottom - badge.top) / 2;
      const cy = badge.top + h;
      for (const part of parts) {
        const vertical = part.left === part.right;
        const min = vertical ? part.top + h + 6 : part.left + w + 6;
        const max = vertical ? part.bottom - h - 6 : part.right - w - 6;
        if (min > max) continue;
        for (const pos of [clamp(vertical ? cy : badge.center, min, max), (min + max) / 2, min, max]) {
          const x = vertical ? part.left : pos, y = vertical ? pos : part.top;
          const score = cost + Math.hypot(x - badge.center, y - cy) / 20;
          if (best && score >= best.cost) continue;
          const box = span({ x: x - w, y: y - h }, { x: x + w, y: y + h });
          if (crossesFrame(box)) continue;
          if (obstacles.some(b => overlaps(box, b, 6)) || tracks.some(s => overlaps(box, s, 5))
            || parts.some(s => s !== part && overlaps(box, s, 4))) continue;
          best = { cost: score, points, position: box };
        }
      }
    }
    if (from.top > to.bottom) {
      // Route a return outside the intervening ranks, with its own arrow
      // entering from the side. Do not fold it onto the forward edge.
      const middle = raw[Math.floor(raw.length / 2)].x;
      if (badge && !diamond(from) && !diamond(to) && from.top - to.bottom >= 24
        && middle > Math.max(from.left, to.left) + 12 && middle < Math.min(from.right, to.right) - 12) {
        consider([{ x: middle, y: from.top }, { x: middle, y: to.bottom + tip }]);
      }
      const preferred = Math.sign(middle - from.center) || 1;
      for (const side of [preferred, -preferred]) {
        const start = side > 0 ? from.right : from.left, end = side > 0 ? to.right : to.left;
        const y = (from.top + from.bottom) / 2, target = (to.top + to.bottom) / 2;
        const near = boxes.filter(b => b.bottom >= target && b.top <= y);
        const clearance = badge ? Math.max(24, (badge.right - badge.left) / 2 + 12) : 24;
        const rail = side > 0 ? Math.max(...near.map(b => b.right)) + clearance : Math.min(...near.map(b => b.left)) - clearance;
        for (const x of [middle, rail]) {
          if ((x - start) * side >= 14 && (x - end) * side >= 14)
            consider([{ x: start, y }, { x, y }, { x, y: target }, { x: end + side * tip, y: target }]);
        }
      }
    } else if (to.top - from.bottom >= 28) {
      const start = from.bottom, end = to.top - tip;
      const departure = preferredPort(link, from, false), port = preferredPort(link, to, true);
      const fork = others.some(o => o.from === from && o.to && o.to.top > from.bottom);
      const first = Math.min(to.top, ...boxes.filter(b => b.top > start + 1).map(b => b.top));
      const last = Math.max(start, ...boxes.filter(b => b.bottom < to.top - 1).map(b => b.bottom));
      const split = (start + first) / 2, join = (last + to.top) / 2;
      const target = (x: number) => ({ x, y: end });
      if (diamond(from) && (port < from.left - 12 || port > from.right + 12)) {
        const y = (from.top + from.bottom) / 2;
        consider([{ x: port < from.left ? from.left : from.right, y }, { x: port, y }, target(port)]);
      }
      const clampX = (x: number, b: Box) => diamond(b) || b.right - b.left < 28 ? b.center : clamp(x, b.left + 14, b.right - 14);
      const source = clampX(raw[0].x, from);
      const dest = clampX(raw.at(-1)!.x, to);
      // A single incoming branch can land near the middle of the box.
      // Keep its assigned exit so a small offset doesn't add two bends.
      if (fork && !others.some(o => o.to === to) && Math.abs(departure - port) <= (to.right - to.left) / 4
        && clampX(departure, to) === departure) {
        const exit = { x: departure, y: start }, entry = target(departure);
        const direct = span(exit, entry);
        if (!tracks.some(track => overlaps(direct, track, 3))) consider([exit, entry], 4);
      }
      for (const [x, t, offset] of [[departure, port, 0], [from.center, port, 4], [source, dest, 5],
        [clampX(port, from), port, 6], [from.center, clampX(from.center, to), 7]]) {
        // A straight shortcut must not claim the neighbouring branch's port.
        const penalty = offset + (fork && Math.abs(x - departure) > 1 ? 28 : 0);
        if (x === t) consider([{ x, y: start }, target(t)], penalty);
        else for (const y of [split, join, start + 16, end - 16, (start + end) / 2]) {
          if (y >= start + 10 && y <= end - 10) consider([{ x, y: start }, { x, y }, { x: t, y }, target(t)], penalty);
        }
      }
      // A diagonal endpoint in Dagre may project into a neighbour when
      // stepped. Try a few separate lanes before keeping that fallback.
      if (!best && end - start >= 40) {
        const x = from.center;
        for (const t of new Set([port, to.center, clampX(to.left, to), clampX(to.right, to)])) {
          for (const offset of [12, 24, 36]) for (const y of [start + offset, end - offset]) {
            if (y >= start + 10 && y <= end - 10) consider([{ x, y: start }, { x, y }, { x: t, y }, target(t)]);
          }
        }
      }
      // If direct paths are blocked, try the original corridor and the
      // two clearances either side of a group title just above the target.
      if (!best && end - start > 48) {
        const heading = titles.find(b => b.top > start && b.bottom < end && end - b.bottom < 48
          && b.right > to.left && b.left < to.right);
        const lanes = [badge?.center ?? raw[Math.floor(raw.length / 2)].x];
        if (heading) lanes.push(heading.left - 14, heading.right + 14);
        for (const x of lanes) for (const exit of [start + 16, start + 32]) {
          const enter = end - 12;
          if (x > to.left + 12 && x < to.right - 12 && !diamond(to))
            consider([{ x: from.center, y: start }, { x: from.center, y: exit }, { x, y: exit }, target(x)]);
          for (const firstX of [source, from.center])
            consider([{ x: firstX, y: start }, { x: firstX, y: exit }, { x, y: exit },
              { x, y: enter }, { x: port, y: enter }, target(port)]);
        }
      }
    }
    if (!best) continue;
    link.parts = segments(best.points);
    writePath(path, best.points.map(restore), !headings.length);
    placeLabel(link, best.position);
  }
}

function span(a: Point, b: Point): Box {
  return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y),
    bottom: Math.max(a.y, b.y), center: (a.x + b.x) / 2 };
}

function segments(points: Point[]) {
  return points.slice(1).map((p, i) => span(points[i], p));
}

function overlaps(a: Box, b: Box, gap: number) {
  return a.right + gap > b.left && a.left - gap < b.right && a.bottom + gap > b.top && a.top - gap < b.bottom;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
