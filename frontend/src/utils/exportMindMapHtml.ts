import type { MindMapNode, SavedMap } from '../components/mind-map/types';

export type ExportMindMapHtmlOptions = {
  map: Pick<SavedMap, 'name' | 'mapDescription' | 'root'>;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeFileStem(name: string): string {
  return (name || 'fluxo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\-]+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
}

/**
 * Gera HTML autônomo (só abrir no navegador) com o fluxo em modo visualização:
 * pan, zoom, expandir/recolher — sem edição nem login.
 */
export function buildMindMapHtmlDocument({ map }: ExportMindMapHtmlOptions): string {
  const title = map.name?.trim() || 'Fluxo decisório';
  const description = (map.mapDescription ?? '').trim();
  const payload = JSON.stringify({
    name: title,
    mapDescription: description || undefined,
    root: map.root as MindMapNode,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — visualização</title>
  <style>
    :root {
      --bg: #f4f3f8;
      --panel: #fff;
      --border: #e2e4ec;
      --text: #1a1d24;
      --muted: #5c6178;
      --accent: #6b72d4;
      --edge: #6b72d4;
      --obs-edge: #94a3b8;
      --obs-bg: #fffbeb;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      font-family: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
    }
    header h1 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      margin-right: auto;
    }
    header .badge {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--accent);
    }
    header p.desc {
      flex-basis: 100%;
      margin: 0;
      font-size: 0.85rem;
      color: var(--muted);
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      padding: 6px 14px;
      background: #faf9fc;
      border-bottom: 1px solid var(--border);
    }
    .toolbar button {
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid #d8dae8;
      background: #fff;
      font-size: 0.85rem;
      cursor: pointer;
      color: var(--text);
    }
    .toolbar button:hover { background: #eef0ff; border-color: var(--accent); }
    .zoom-label {
      min-width: 3rem;
      text-align: center;
      font-size: 0.8rem;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
    }
    .hint {
      margin-left: auto;
      font-size: 0.75rem;
      color: var(--muted);
    }
    #stage {
      flex: 1;
      min-height: 0;
      position: relative;
      overflow: hidden;
      background: #fff;
      cursor: grab;
      touch-action: none;
    }
    #stage.panning { cursor: grabbing; }
    #world {
      position: absolute;
      left: 0;
      top: 0;
      transform-origin: 0 0;
    }
    .edges {
      position: absolute;
      left: 0;
      top: 0;
      overflow: visible;
      pointer-events: none;
    }
    .node {
      position: absolute;
      box-sizing: border-box;
      background: #fff;
      border: 2px solid #1a1d24;
      border-radius: 6px;
      padding: 8px 10px;
      line-height: 1.35;
      white-space: pre-wrap;
      word-break: break-word;
      overflow: visible;
      min-width: 120px;
      min-height: 44px;
      color: #111;
      user-select: none;
    }
    .node-actions {
      position: absolute;
      left: 100%;
      top: 50%;
      transform: translate(6px, -50%);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .node-actions button {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid #d8dae8;
      background: #fff;
      font-size: 11px;
      line-height: 1;
      cursor: pointer;
      padding: 0;
    }
    .node-actions button:hover { background: #eef0ff; }
    .obs {
      position: absolute;
      box-sizing: border-box;
      background: var(--obs-bg);
      border: 1.5px dashed var(--obs-edge);
      border-radius: 8px;
      color: #334155;
      font-size: 12px;
      line-height: 1.35;
      padding: 6px 8px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    footer {
      padding: 6px 14px;
      font-size: 0.72rem;
      color: var(--muted);
      border-top: 1px solid var(--border);
      background: var(--panel);
    }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)} <span class="badge">(somente leitura)</span></h1>
    ${description ? `<p class="desc">${escapeHtml(description)}</p>` : ''}
  </header>
  <div class="toolbar">
    <button type="button" id="btn-fit" title="Enquadrar fluxo na tela">Centralizar</button>
    <button type="button" id="btn-zoom-out" title="Diminuir zoom">−</button>
    <span class="zoom-label" id="zoom-label">100%</span>
    <button type="button" id="btn-zoom-in" title="Aumentar zoom">+</button>
    <button type="button" id="btn-expand" title="Expandir ramos">Expandir</button>
    <button type="button" id="btn-collapse" title="Recolher ramos">Recolher</button>
    <span class="hint">Arraste o fundo para mover · scroll para zoom</span>
  </div>
  <div id="stage" aria-label="Fluxo decisório"></div>
  <footer>Gestão Smart — visualização offline. Este arquivo não exige login nem conexão.</footer>
  <script type="application/json" id="map-data">${payload}</script>
  <script>
(function () {
  const MAP = JSON.parse(document.getElementById('map-data').textContent);
  const EDGE = '#6b72d4';
  const OBS_EDGE = '#94a3b8';
  const H_GAP = 28;
  const V_GAP = 10;
  const MIN_NODE_W = 120;
  const MIN_NODE_H = 44;
  const MIN_OBS_W = 96;
  const MIN_OBS_H = 36;
  const DEFAULT_OBS_OFFSET_Y = 18;
  const NODE_PAD_X = 10;
  const NODE_PAD_Y = 8;
  const NODE_BORDER = 2;
  const NODE_CHROME_X = (NODE_PAD_X + NODE_BORDER) * 2;
  const NODE_CHROME_Y = (NODE_PAD_Y + NODE_BORDER) * 2;
  const ZOOM_MIN = 0.25;
  const ZOOM_MAX = 2;

  function listObservations(n) {
    if (Array.isArray(n.observations) && n.observations.length) {
      return n.observations.filter(function (o) { return o && String(o.text || '').trim(); }).slice(0, 2);
    }
    if (n.observation && String(n.observation.text || '').trim()) return [n.observation];
    return [];
  }

  function wrapLine(ctx, line, maxContentW) {
    if (!line) return [''];
    if (ctx.measureText(line).width <= maxContentW) return [line];
    var out = [];
    var rest = line;
    while (rest.length > 0) {
      if (ctx.measureText(rest).width <= maxContentW) { out.push(rest); break; }
      var lo = 1, hi = rest.length;
      while (lo < hi) {
        var mid = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(rest.slice(0, mid)).width <= maxContentW) lo = mid;
        else hi = mid - 1;
      }
      var take = Math.max(1, lo);
      out.push(rest.slice(0, take));
      rest = rest.slice(take);
    }
    return out;
  }

  function measureText(text, fontSize, fontFamily, maxWidth) {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var cap = maxWidth || 320;
    if (!ctx) return { width: Math.max(MIN_NODE_W, cap), height: MIN_NODE_H };
    ctx.font = fontSize + 'px ' + ((fontFamily || 'Inter').split(',')[0] || 'Inter').trim();
    var lineHeight = fontSize * 1.35;
    var maxContentW = Math.max(40, cap - NODE_CHROME_X);
    var wrapped = [];
    (text || ' ').split('\\n').forEach(function (para) {
      wrapLine(ctx, para, maxContentW).forEach(function (l) { wrapped.push(l); });
    });
    var maxLineW = 0;
    wrapped.forEach(function (line) {
      var w = ctx.measureText(line || ' ').width;
      if (w > maxLineW) maxLineW = w;
    });
    return {
      width: Math.min(Math.max(maxLineW + NODE_CHROME_X, MIN_NODE_W), cap),
      height: Math.max(wrapped.length * lineHeight + NODE_CHROME_Y, MIN_NODE_H),
    };
  }

  function measureObservation(text) {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    if (!ctx) return { width: MIN_OBS_W, height: MIN_OBS_H };
    ctx.font = '12px Inter, system-ui, sans-serif';
    var lines = String(text || '').split('\\n');
    var maxLineW = 0;
    lines.forEach(function (line) {
      var w = ctx.measureText(line || ' ').width;
      if (w > maxLineW) maxLineW = w;
    });
    return {
      width: Math.min(Math.max(maxLineW + 20, MIN_OBS_W), 220),
      height: Math.max(lines.length * 14 + 16, MIN_OBS_H),
    };
  }

  function nodeSize(node) {
    if (node.userSized && node.width && node.height) {
      return { width: Math.max(MIN_NODE_W, node.width), height: Math.max(MIN_NODE_H, node.height) };
    }
    return measureText(node.text, node.fontSize || 14, node.fontFamily || 'Inter', 280);
  }

  function subtreeSize(node) {
    var self = nodeSize(node);
    if (node.collapsed || !node.children || !node.children.length) {
      return { width: self.width, height: self.height };
    }
    var totalH = 0;
    var maxChildW = 0;
    node.children.forEach(function (ch, i) {
      var s = subtreeSize(ch);
      totalH += s.height;
      if (i) totalH += V_GAP;
      maxChildW = Math.max(maxChildW, s.width);
    });
    return { width: self.width + H_GAP + maxChildW, height: Math.max(self.height, totalH) };
  }

  function layoutRecursive(node, x, y, depth, out) {
    var self = nodeSize(node);
    var nx = x + (node.offsetX || 0);
    var ny = y + (node.offsetY || 0);
    out.push({ id: node.id, x: nx, y: ny, width: self.width, height: self.height, node: node, depth: depth });
    if (node.collapsed || !node.children || !node.children.length) return self.height;
    var sizes = node.children.map(subtreeSize);
    var totalChildH = sizes.reduce(function (s, m) { return s + m.height; }, 0) + V_GAP * (node.children.length - 1);
    var childY = ny + self.height / 2 - totalChildH / 2;
    var childX = nx + self.width + H_GAP;
    node.children.forEach(function (child, i) {
      var subH = sizes[i].height;
      layoutRecursive(child, childX, childY + subH / 2 - nodeSize(child).height / 2, depth + 1, out);
      childY += subH + V_GAP;
    });
    return Math.max(self.height, totalChildH);
  }

  function bezierPath(x1, y1, x2, y2) {
    var mx = (x1 + x2) / 2;
    return 'M ' + x1 + ' ' + y1 + ' C ' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2;
  }

  function buildEdges(node, byId, edges) {
    if (node.collapsed || !node.children || !node.children.length) return;
    var parent = byId[node.id];
    if (!parent) return;
    node.children.forEach(function (child) {
      var c = byId[child.id];
      if (c) {
        edges.push({
          x1: parent.x + parent.width,
          y1: parent.y + parent.height / 2,
          x2: c.x,
          y2: c.y + c.height / 2,
        });
      }
      buildEdges(child, byId, edges);
    });
  }

  function computeLayout(root) {
    var positioned = [];
    layoutRecursive(root, 0, 0, 0, positioned);
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    positioned.forEach(function (p) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + p.width);
      maxY = Math.max(maxY, p.y + p.height);
    });
    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = MIN_NODE_W; maxY = MIN_NODE_H; }
    var pad = 40;
    var offsetX = pad - minX;
    var offsetY = pad - minY;
    var nodes = positioned.map(function (p) {
      return {
        id: p.id,
        x: p.x + offsetX,
        y: p.y + offsetY,
        width: p.width,
        height: p.height,
        node: p.node,
        depth: p.depth,
      };
    });
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var edges = [];
    buildEdges(root, byId, edges);
    var observations = [];
    var noteEdges = [];
    nodes.forEach(function (ln) {
      listObservations(ln.node).forEach(function (obs, index) {
        var size = (obs.width && obs.height)
          ? { width: Math.max(MIN_OBS_W, obs.width), height: Math.max(MIN_OBS_H, obs.height) }
          : measureObservation(obs.text);
        var ox = obs.offsetX != null ? obs.offsetX : 4 + index * (MIN_OBS_W + 12);
        var oy = obs.offsetY != null ? obs.offsetY : ln.height + DEFAULT_OBS_OFFSET_Y + index * (MIN_OBS_H + 10);
        var bx = ln.x + ox;
        var by = ln.y + oy;
        observations.push({ nodeId: ln.id, index: index, x: bx, y: by, width: size.width, height: size.height, text: obs.text });
        noteEdges.push({
          x1: ln.x + ln.width / 2,
          y1: ln.y + ln.height,
          x2: bx + size.width / 2,
          y2: by,
        });
        maxX = Math.max(maxX, bx + size.width);
        maxY = Math.max(maxY, by + size.height);
      });
    });
    return {
      nodes: nodes,
      edges: edges,
      observations: observations,
      noteEdges: noteEdges,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
    };
  }

  function setCollapsedAll(node, collapsed) {
    node.collapsed = collapsed;
    (node.children || []).forEach(function (ch) { setCollapsedAll(ch, collapsed); });
  }

  function toggleCollapsed(node, id, collapsed) {
    if (node.id === id) { node.collapsed = collapsed; return true; }
    return (node.children || []).some(function (ch) { return toggleCollapsed(ch, id, collapsed); });
  }

  var root = MAP.root;
  var pan = { x: 40, y: 40 };
  var zoom = 1;
  var stage = document.getElementById('stage');
  var world = document.createElement('div');
  world.id = 'world';
  stage.appendChild(world);

  function render() {
    var layout = computeLayout(root);
    world.style.width = layout.width + 'px';
    world.style.height = layout.height + 'px';
    world.style.transform = 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')';
    document.getElementById('zoom-label').textContent = Math.round(zoom * 100) + '%';

    var svg = '<svg class="edges" width="' + layout.width + '" height="' + layout.height + '">';
    layout.edges.forEach(function (e) {
      svg += '<path d="' + bezierPath(e.x1, e.y1, e.x2, e.y2) + '" fill="none" stroke="' + EDGE + '" stroke-width="2"/>';
    });
    layout.noteEdges.forEach(function (e) {
      svg += '<path d="' + bezierPath(e.x1, e.y1, e.x2, e.y2) + '" fill="none" stroke="' + OBS_EDGE + '" stroke-width="1.5" stroke-dasharray="6 4"/>';
    });
    svg += '</svg>';

    var html = svg;
    layout.nodes.forEach(function (ln) {
      var actions = '';
      if (ln.node.children && ln.node.children.length) {
        if (!ln.node.collapsed) {
          actions = '<div class="node-actions"><button type="button" data-collapse="' + ln.id + '" title="Recolher ramo">‹›</button></div>';
        } else {
          actions = '<div class="node-actions"><button type="button" data-expand="' + ln.id + '" title="Expandir ramo">››</button></div>';
        }
      }
      html += '<div class="node" style="left:' + ln.x + 'px;top:' + ln.y + 'px;width:' + ln.width + 'px;height:' + ln.height + 'px;border-color:' + (ln.node.color || '#1a1d24') + ';font-size:' + (ln.node.fontSize || 14) + 'px;font-family:' + (ln.node.fontFamily || 'Inter, system-ui, sans-serif') + '">' +
        escapeHtml(ln.node.text || '') + actions + '</div>';
    });
    layout.observations.forEach(function (obs) {
      html += '<div class="obs" style="left:' + obs.x + 'px;top:' + obs.y + 'px;width:' + obs.width + 'px;min-height:' + obs.height + 'px">' +
        escapeHtml(obs.text || '') + '</div>';
    });
    world.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function fitView() {
    var layout = computeLayout(root);
    var vw = stage.clientWidth;
    var vh = stage.clientHeight;
    var scale = Math.min((vw - 80) / layout.width, (vh - 80) / layout.height, ZOOM_MAX);
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, scale));
    pan = {
      x: (vw - layout.width * zoom) / 2,
      y: (vh - layout.height * zoom) / 2,
    };
    render();
  }

  world.addEventListener('click', function (e) {
    var t = e.target;
    if (!(t instanceof HTMLElement)) return;
    var collapseId = t.getAttribute('data-collapse');
    var expandId = t.getAttribute('data-expand');
    if (collapseId) { toggleCollapsed(root, collapseId, true); render(); }
    if (expandId) { toggleCollapsed(root, expandId, false); render(); }
  });

  document.getElementById('btn-fit').onclick = fitView;
  document.getElementById('btn-zoom-in').onclick = function () {
    zoom = Math.min(ZOOM_MAX, zoom + 0.12);
    render();
  };
  document.getElementById('btn-zoom-out').onclick = function () {
    zoom = Math.max(ZOOM_MIN, zoom - 0.12);
    render();
  };
  document.getElementById('btn-expand').onclick = function () {
    setCollapsedAll(root, false);
    render();
  };
  document.getElementById('btn-collapse').onclick = function () {
    setCollapsedAll(root, true);
    root.collapsed = false;
    render();
  };

  var panDrag = null;
  stage.addEventListener('mousedown', function (e) {
    if (e.button !== 0 && e.button !== 1) return;
    if (e.target.closest && e.target.closest('.node-actions')) return;
    panDrag = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
    stage.classList.add('panning');
  });
  window.addEventListener('mousemove', function (e) {
    if (!panDrag) return;
    pan = { x: panDrag.px + (e.clientX - panDrag.sx), y: panDrag.py + (e.clientY - panDrag.sy) };
    world.style.transform = 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')';
  });
  window.addEventListener('mouseup', function () {
    panDrag = null;
    stage.classList.remove('panning');
  });
  stage.addEventListener('wheel', function (e) {
    e.preventDefault();
    var rect = stage.getBoundingClientRect();
    var mx = e.clientX - rect.left;
    var my = e.clientY - rect.top;
    var before = zoom;
    var delta = -e.deltaY * 0.002;
    if (Math.abs(delta) < 0.02) delta = e.deltaY > 0 ? -0.05 : 0.05;
    delta = Math.max(-0.15, Math.min(0.15, delta));
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom + delta));
    var ratio = zoom / before;
    pan = { x: mx - (mx - pan.x) * ratio, y: my - (my - pan.y) * ratio };
    render();
  }, { passive: false });

  render();
  requestAnimationFrame(fitView);
})();
  </script>
</body>
</html>`;
}

export function downloadMindMapHtml({ map }: ExportMindMapHtmlOptions): void {
  const html = buildMindMapHtmlDocument({ map });
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeFileStem(map.name || 'fluxo')}_visualizacao.html`;
  a.click();
  URL.revokeObjectURL(url);
}
