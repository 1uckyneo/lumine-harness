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
  const reverse = direction === 'BT' || direction === 'RL' || /^\s*direction\s+(?:BT|RL)\b/im.test(code);
  for (const root of svg.querySelectorAll<SVGGElement>('g.root')) {
    if (!root.getCTM()?.a) continue;
    separateGroups(root);
    if (custom.has(-1)) continue;
    const paths = [...root.querySelectorAll<SVGPathElement>(':scope > .edgePaths > path.flowchart-link')];
    if (!paths.length) continue;
    // A single labelled edge or diamond must not disable unrelated shortcuts.
    const nodes = [...root.querySelectorAll<SVGGElement>(':scope > .nodes > g')];
    const rects = root.querySelectorAll<SVGRectElement>(':scope > .nodes > g.node > rect.label-container');
    const boxes = [...rects].map(r => bounds(r, root));
    const edges = paths.filter(path => !protectedEdges.has(path)).map(path => ({ path, points: waypoints(path) }));
    for (const { path, points } of edges) {
      correctEnds(path, boxes, points[0], points.at(-1));
    }
    const labels = [...root.querySelectorAll<SVGGElement>(':scope > .edgeLabels > g')].filter(g => g.textContent?.trim());
    const labelled = new Set(labels.map(g => g.querySelector('[data-id]')?.getAttribute('data-id')));
    // If Mermaid changes the association, keep the layout rather than moving a label's line.
    if (!reverse && [...labelled].every(id => id && paths.some(p => p.dataset.id === id))) {
      const obstacles = [...nodes.filter(g => !g.matches('.node') || !g.querySelector(':scope > rect.label-container')),
        ...labels, ...root.querySelectorAll<SVGGElement>(':scope > .clusters > .cluster > .cluster-label')];
      const candidates = edges.filter(({ path }) => !labelled.has(path.dataset.id));
      route(candidates, boxes, direction === 'LR', obstacles.map(g => bounds(g, root)), paths);
    }
    clearTitles(root, paths);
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

// For labelled and mixed-shape graphs keep Dagre's route. Move the last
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

// A nested graph can have its own direction. Prefer the axis along which
// consecutive ranks align, falling back to the chart direction on a tie.
function route(edges: { path: SVGPathElement; points: Point[] }[], original: Box[], horizontal: boolean,
  obstacles: Box[], paths: SVGPathElement[]) {
  let rows = 0, columns = 0;
  for (const { points } of edges) {
    if (!points.length) continue;
    const from = containing(original, points[0]), to = containing(original, points.at(-1)!);
    if (!from || !to) continue;
    if (from.right + 30 < to.left && from.bottom + 30 >= to.top) columns++;
    if (from.bottom + 30 < to.top && from.right + 30 >= to.left) rows++;
  }
  if (rows !== columns) horizontal = columns > rows;
  const project = (p: Point) => horizontal ? { x: p.y, y: p.x } : p;
  const projectBox = (b: Box) => horizontal
    ? { left: b.top, right: b.bottom, top: b.left, bottom: b.right, center: (b.top + b.bottom) / 2 } : b;
  const boxes = original.map(projectBox);
  const blocked = [...boxes, ...obstacles.map(projectBox)];
  const links = edges.flatMap(({ path, points: input }) => {
    if (!/^[ML\d., -]+$/.test(path.getAttribute('d') ?? '') || path.hasAttribute('marker-start')
      || (path.hasAttribute('marker-end') && !path.getAttribute('marker-end')?.includes('pointEnd'))) return [];
    const points = input.map(project);
    if (points.length < 3) return [];
    const from = containing(boxes, points[0]), to = containing(boxes, points.at(-1)!);
    if (!from || !to || from.bottom + 30 > to.top) return [];
    // Preserve the track chosen by Dagre where a connection skips a rank.
    const via = points.slice(1, -1).filter(p => boxes.some(b => p.y > b.top && p.y < b.bottom));
    if (via.length > 1 && via.some(p => Math.abs(p.x - via[0].x) > 1)) return [];
    return [{ path, from, to, via: via.at(0) }];
  });
  if (!links.length) return;
  // Reserve other lines, including curves, in this edge layer's coordinates. Only
  // siblings on the same split may share the outgoing trunk and horizontal rail.
  const grouped = paths[0].closest('g.root')?.querySelector(':scope > .clusters > .cluster');
  const occupied = paths.map(path => {
    const { x, y, width, height } = path.getBBox();
    return { path, link: links.find(link => link.path === path), box: projectBox({
      left: x, right: x + width, top: y, bottom: y + height, center: x + width / 2
    }) };
  });
  for (const link of links) {
    const { path, from, to, via } = link;
    const incoming = links.filter(l => l.to === to).sort((a, b) =>
      (a.via?.x ?? a.from.center) - (b.via?.x ?? b.from.center));
    const index = incoming.indexOf(link);
    const step = (to.right - to.left) / (incoming.length + 1);
    const port = to.left + step * (index + 1);
    const track = via?.x ?? from.center;
    const straight = Math.abs(track - port) < step * 0.4;
    const end = straight ? track : port;
    // Branches from one box share a horizontal lane. Neighbouring sources
    // get separate lanes so crossings remain traceable.
    const row = boxes.filter(b => Math.abs(b.bottom - from.bottom) < 1).sort((a, b) => a.center - b.center);
    const space = Math.min(...boxes.filter(b => b.top > from.bottom + 1).map(b => b.top)) - from.bottom;
    if (space < 24) continue;
    // Centre forks and joins. For separate flows, reserve the first half
    // of the gap for splits, the second for returning long edges.
    const shared = !via && row.every(node => incoming.some(l => l.from === node));
    const split = from.bottom + space * (shared ? 0.5 : 0.25 + 0.3 * (row.indexOf(from) + 1) / (row.length + 1));
    const points = [{ x: from.center, y: from.bottom }, { x: from.center, y: split }];
    let y = split;
    if (via && track !== end) {
      const previous = Math.max(...boxes.filter(b => b.bottom < to.top).map(b => b.bottom));
      const gap = to.top - previous;
      if (gap < 24) continue;
      y = previous + gap * (0.48 + 0.12 * (index + 1) / (incoming.length + 1));
      points.push({ x: track, y: split }, { x: track, y });
    }
    points.push({ x: end, y }, { x: end, y: to.top - (path.hasAttribute('marker-end') ? 4 : 0) });
    // Keep clearance for the rounded corners and arrowheads. If in doubt,
    // retain Dagre's route with its corrected ends.
    const intersects = (b: Box) => points.some((p, i) => i > 0
      && Math.max(points[i - 1].x, p.x) > b.left - 8 && Math.min(points[i - 1].x, p.x) < b.right + 8
      && Math.max(points[i - 1].y, p.y) > b.top - 8 && Math.min(points[i - 1].y, p.y) < b.bottom + 8);
    if (blocked.some(b => b !== from && b !== to && intersects(b))) continue;
    if (occupied.some(other => other.path !== path
      && (other.link?.from !== from || other.link.to === to) && intersects(other.box))) continue;
    writePath(path, points.map(project), !via && !grouped);
    const coverage = occupied.find(other => other.path === path)!.box;
    coverage.left = Math.min(...points.map(p => p.x));
    coverage.right = Math.max(...points.map(p => p.x));
    coverage.top = from.bottom;
    coverage.bottom = to.top;
  }
}
