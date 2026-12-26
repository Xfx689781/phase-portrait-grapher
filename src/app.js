/* User interface: state, canvas drawing, pointer handling, share links. */
(function () {
  'use strict';
  const C = window.PhaseCore;
  const $ = (id) => document.getElementById(id);

  const TEXT = {
    zh: {
      other: 'English', title: '相图绘制器', preset: '示例系统', custom: '选择示例系统', params: '参数', layers: '显示',
      field: '方向场', nullclines: '零倾线 x′=0 / y′=0', separatrices: '鞍点的分界线', equilibria: '平衡点',
      eqTitle: '当前范围内的平衡点', eqNone: '这个范围内没有找到平衡点。', eqLine: '平衡点不是孤立的，可能连成一条曲线，因此不逐个列出。',
      trajectories: '轨线', add: '添加轨线', undo: '撤销', clear: '清空', ix: '初值 x', iy: '初值 y',
      range: '坐标范围', xmin: 'x 最小值', xmax: 'x 最大值', ymin: 'y 最小值', ymax: 'y 最大值', square: '两轴等比例',
      rangeErr: '最小值必须小于最大值。', png: '导出 PNG', link: '复制分享链接', copied: '链接已复制。', copyFail: '无法访问剪贴板，请直接复制地址栏里的链接。',
      hint: '单击画轨线，拖动平移，滚轮或双指缩放', plotLabel: '相图。可在侧栏输入初值来添加轨线。',
      stable: '稳定', unstable: '不稳定', saddle: '鞍点', node: '结点', spiral: '焦点', center: '中心（仅线性化）', degenerate: '退化，线性化无法判定',
      eig: '特征值', slider: '滑块',
      err: { empty: '请输入表达式。', incomplete: '表达式没有写完。', paren: '括号不匹配。', funcParen: (d) => `${d} 后面要加括号，例如 ${d}(x)。`,
        badChar: (d) => `不能识别字符“${d}”。`, unexpected: (d) => `“${d}”的位置不对。`, time: '只支持自治系统，表达式里不能有 t。' },
      presets: { pendulum: '阻尼单摆', vdp: 'Van der Pol 振子', lv: '捕食者与猎物', comp: '两物种竞争', duffing: 'Duffing 双势阱', fhn: 'FitzHugh–Nagumo 神经元', hopf: 'Hopf 分岔', linear: '线性系统' },
    },
    en: {
      other: '中文', title: 'Phase portrait grapher', preset: 'Example systems', custom: 'Choose an example', params: 'Parameters', layers: 'Show',
      field: 'Direction field', nullclines: 'Nullclines x′=0 / y′=0', separatrices: 'Separatrices of saddles', equilibria: 'Equilibria',
      eqTitle: 'Equilibria in view', eqNone: 'No equilibria found in this range.', eqLine: 'The equilibria are not isolated. They probably form a curve, so they are not listed.',
      trajectories: 'Trajectories', add: 'Add trajectory', undo: 'Undo', clear: 'Clear', ix: 'Initial x', iy: 'Initial y',
      range: 'Axis range', xmin: 'x minimum', xmax: 'x maximum', ymin: 'y minimum', ymax: 'y maximum', square: 'Equal axis scales',
      rangeErr: 'The minimum must be less than the maximum.', png: 'Export PNG', link: 'Copy share link', copied: 'Link copied.', copyFail: 'The clipboard is blocked. Copy the link from the address bar.',
      hint: 'Click to draw a trajectory, drag to pan, scroll or pinch to zoom', plotLabel: 'Phase portrait. Add trajectories by typing initial values in the side panel.',
      stable: 'Stable', unstable: 'Unstable', saddle: 'Saddle', node: 'node', spiral: 'spiral', center: 'Center (linearization only)', degenerate: 'Degenerate, linearization is inconclusive',
      eig: 'Eigenvalues', slider: 'slider',
      err: { empty: 'Enter an expression.', incomplete: 'The expression is unfinished.', paren: 'The parentheses do not match.', funcParen: (d) => `Put parentheses after ${d}, as in ${d}(x).`,
        badChar: (d) => `"${d}" is not recognized.`, unexpected: (d) => `"${d}" is out of place.`, time: 'Only autonomous systems are supported, so t cannot appear.' },
      presets: { pendulum: 'Damped pendulum', vdp: 'Van der Pol oscillator', lv: 'Predator and prey', comp: 'Two competing species', duffing: 'Duffing double well', fhn: 'FitzHugh–Nagumo neuron', hopf: 'Hopf bifurcation', linear: 'Linear system' },
    },
  };

  // f, g, {param: [value, min, max]}, [x0, x1, y0, y1], seeds
  const PRESETS = {
    pendulum: ['y', '-b*y - sin(x)', { b: [0.3, 0, 2] }, [-8, 8, -4, 4], [[-7.5, 3], [-4, 3.5], [7.5, -3], [4, -3.5]]],
    vdp: ['y', 'mu(1 - x^2)y - x', { mu: [1, 0, 5] }, [-4, 4, -4, 4], [[0.1, 0], [-3.5, 3.5], [3.5, -3.5]]],
    lv: ['a*x - b*x*y', 'd*x*y - c*y', { a: [1, 0, 3], b: [0.5, 0, 2], c: [1, 0, 3], d: [0.3, 0, 2] }, [-0.5, 10, -0.5, 7], [[3, 1], [2, 1], [1, 1]]],
    comp: ['x(3 - x - 2y)', 'y(2 - x - y)', {}, [-0.3, 4, -0.3, 3], [[0.1, 0.2], [0.3, 0.1], [3.5, 2.5], [2, 2.8]]],
    duffing: ['y', 'x - x^3 - d*y', { d: [0.2, 0, 1] }, [-2.5, 2.5, -2, 2], [[2.2, 1.5], [-2.2, -1.5]]],
    fhn: ['x - x^3/3 - y + I', 'eps(x + a - b*y)', { I: [0.5, 0, 2], eps: [0.08, 0.01, 1], a: [0.7, 0, 2], b: [0.8, 0, 2] }, [-3, 3, -1.5, 3], [[-1, -0.5], [2.5, 2.5]]],
    hopf: ['mu*x - y - x(x^2 + y^2)', 'x + mu*y - y(x^2 + y^2)', { mu: [0.5, -1, 1] }, [-1.6, 1.6, -1.6, 1.6], [[0.05, 0], [1.4, 1.2], [-1.4, -1.2]]],
    linear: ['a*x + b*y', 'c*x + d*y', { a: [-1, -5, 5], b: [2, -5, 5], c: [-2, -5, 5], d: [-1, -5, 5] }, [-4, 4, -4, 4], [[3.5, 3.5], [-3.5, -3.5]]],
  };
  const LAYERS = ['field', 'nullclines', 'separatrices', 'equilibria'];

  const state = {
    f: '', g: '', params: {}, view: { x0: -4, x1: 4, y0: -4, y1: 4 }, seeds: [],
    layers: { field: true, nullclines: false, separatrices: true, equilibria: true },
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
  };
  const values = Object.create(null); // name -> number, read live by the compiled system
  let sys = null, geo = null, hover = null, ghost = null;
  const T = () => TEXT[state.lang];

  const canvas = $('plot'), ctx = canvas.getContext('2d');
  let W = 1, H = 1;
  const sx = (x) => (x - state.view.x0) / (state.view.x1 - state.view.x0) * W;
  const sy = (y) => H - (y - state.view.y0) / (state.view.y1 - state.view.y0) * H;
  const mx = (p) => state.view.x0 + p / W * (state.view.x1 - state.view.x0);
  const my = (p) => state.view.y0 + (H - p) / H * (state.view.y1 - state.view.y0);
  const fmt = (v, d = 4) => (Math.abs(v) < 1e-9 ? '0' : String(+v.toPrecision(d))).replace('-', '−');

  // -------------------------------------------------------- state changes

  function errorText(e) {
    const m = T().err[e.code];
    return typeof m === 'function' ? m(e.detail) : m || e.message;
  }

  /** Recompile both expressions. On an error the last good plot stays visible. */
  function rebuild() {
    const names = new Set();
    let ok = true;
    for (const k of ['f', 'g']) {
      let msg = '';
      try { C.compile(state[k]).params.forEach((p) => names.add(p)); } catch (e) {
        if (!(e instanceof C.ParseError)) throw e;
        msg = errorText(e); ok = false;
      }
      $(k + '-err').textContent = msg;
      $(k).setAttribute('aria-invalid', String(!!msg));
    }
    if (!ok) return;
    for (const n of Object.keys(state.params)) if (!names.has(n)) { delete state.params[n]; delete values[n]; }
    for (const n of names) {
      if (!Object.hasOwn(state.params, n)) state.params[n] = [1, -5, 5];
      values[n] = state.params[n][0];
    }
    sys = C.makeSystem(state.f, state.g, values);
    renderParams();
    changed();
  }

  function renderParams() {
    const names = Object.keys(state.params).sort();
    $('params-box').hidden = !names.length;
    $('params').replaceChildren(...names.map((n) => {
      const row = document.createElement('label'), name = document.createElement('span');
      const range = document.createElement('input'), num = document.createElement('input');
      row.className = 'param'; name.textContent = n;
      range.type = 'range'; num.type = 'number'; num.step = 'any';
      range.setAttribute('aria-label', `${n} ${T().slider}`); num.setAttribute('aria-label', n);
      const sync = () => {
        const [v, lo, hi] = state.params[n];
        range.min = lo; range.max = hi; range.step = (hi - lo) / 200; range.value = v;
      };
      sync(); num.value = state.params[n][0];
      const set = (v) => { state.params[n][0] = values[n] = v; changed(); };
      range.oninput = () => { const v = +(+range.value).toFixed(6); num.value = v; set(v); };
      num.oninput = () => {
        const v = num.valueAsNumber, p = state.params[n];
        if (!Number.isFinite(v)) return;
        p[1] = Math.min(p[1], v); p[2] = Math.max(p[2], v); p[0] = v; sync(); set(v); // widen the slider if needed
      };
      row.append(name, range, num);
      return row;
    }));
  }

  let dirty = false, frame = 0, saveTimer = 0;
  function redraw() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (dirty) compute(); draw(); }); }
  function changed() { dirty = true; ghost = null; redraw(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); }

  function compute() {
    dirty = false;
    if (!sys) return;
    const v = state.view, L = state.layers, eq = C.findEquilibria(sys, v);
    geo = {
      eq,
      ncx: L.nullclines ? C.zeroContour(sys.f, v) : [],
      ncy: L.nullclines ? C.zeroContour(sys.g, v) : [],
      sep: L.separatrices ? eq.points.flatMap((e) => C.separatrices(sys, e, v)) : [],
      traj: state.seeds.flatMap(([x, y]) => [1, -1].map((dir) => ({ dir, pts: C.integrate(sys, x, y, dir, v) }))),
    };
    renderEquilibria();
    for (const k of ['x0', 'x1', 'y0', 'y1']) if (document.activeElement !== $(k)) $(k).value = +v[k].toPrecision(4);
    $('range-err').textContent = '';
    $('undo').disabled = $('clear').disabled = !state.seeds.length;
  }

  function eqName(e) {
    const t = T();
    if (e.type === 'node' || e.type === 'spiral') return t[e.stability] + (state.lang === 'en' ? ' ' : '') + t[e.type];
    return t[e.type];
  }
  function eigText(e) {
    const [a, b] = e.eig;
    if (a.im) return `${Math.abs(a.re) < 1e-6 * a.im ? '' : fmt(a.re, 3) + ' '}± ${a.im === 1 ? '' : fmt(a.im, 3)}i`;
    return `${fmt(a.re, 3)}, ${fmt(b.re, 3)}`;
  }
  function renderEquilibria() {
    const { points, continuum } = geo.eq;
    $('eq-note').textContent = continuum ? T().eqLine : points.length ? '' : T().eqNone;
    $('eq-list').replaceChildren(...points.map((e) => {
      const li = document.createElement('li'), dot = document.createElement('i'), txt = document.createElement('span'), sm = document.createElement('small');
      dot.className = e.stability;
      txt.textContent = `(${fmt(e.x)}, ${fmt(e.y)}) ${eqName(e)}`;
      sm.textContent = `${T().eig} ${eigText(e)}`;
      li.append(dot, txt, sm);
      return li;
    }));
  }

  // -------------------------------------------------------------- drawing

  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const MATH = '"STIX Two Text", "Cambria Math", Cambria, "Times New Roman", serif';

  function ticks(lo, hi, count) {
    const raw = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = [];
    for (let k = Math.ceil(lo / step); k * step <= hi; k++) out.push(+(k * step).toPrecision(12));
    return out;
  }

  function arrowHead(x, y, ang, size) {
    ctx.beginPath();
    ctx.moveTo(x + size * Math.cos(ang), y + size * Math.sin(ang));
    ctx.lineTo(x + size * Math.cos(ang + 2.5), y + size * Math.sin(ang + 2.5));
    ctx.lineTo(x + size * Math.cos(ang - 2.5), y + size * Math.sin(ang - 2.5));
    ctx.fill();
  }

  /** Polyline plus a few arrowheads that always point forward in time. */
  function drawCurve({ pts, dir }, color, width, arrows) {
    if (pts.length < 4) return;
    ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(sx(pts[0]), sy(pts[1]));
    const heads = [];
    let run = 0, next = arrows ? 70 : Infinity;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = sx(pts[i - 2]), ay = sy(pts[i - 1]), bx = sx(pts[i]), by = sy(pts[i + 1]);
      ctx.lineTo(bx, by);
      run += Math.hypot(bx - ax, by - ay);
      if (run > next && bx > 0 && bx < W && by > 0 && by < H) {
        heads.push([bx, by, Math.atan2(dir * (by - ay), dir * (bx - ax))]);
        next = heads.length < 3 ? run + 240 : Infinity;
      }
    }
    ctx.stroke();
    for (const [x, y, a] of heads) arrowHead(x, y, a, 7);
  }

  function drawField(color) {
    const gap = 34, nx = Math.max(6, Math.round(W / gap)), ny = Math.max(6, Math.round(H / gap));
    const kx = W / (state.view.x1 - state.view.x0), ky = H / (state.view.y1 - state.view.y0);
    const len = Math.min(W / nx, H / ny) * 0.33;
    ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 1.2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const px = (i + 0.5) * W / nx, py = (j + 0.5) * H / ny, x = mx(px), y = my(py);
      const u = sys.f(x, y) * kx, v = -sys.g(x, y) * ky, s = Math.hypot(u, v);
      if (!isFinite(s) || s < 1e-9) continue;
      const cx = u / s * len, cy = v / s * len;
      ctx.beginPath(); ctx.moveTo(px - cx, py - cy); ctx.lineTo(px + cx, py + cy); ctx.stroke();
      arrowHead(px + cx, py + cy, Math.atan2(cy, cx), 3.6);
    }
  }

  function drawNullcline(segs, color, dash, width) {
    // Dashes need joined paths, so chain segments that share an endpoint.
    const key = (x, y) => Math.round(sx(x) * 20) + ',' + Math.round(sy(y) * 20), ends = new Map(), used = new Set();
    const n = segs.length / 4;
    for (let i = 0; i < n; i++) for (const e of [0, 2]) {
      const k = key(segs[4 * i + e], segs[4 * i + e + 1]);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(i);
    }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
    const walk = (i, e) => { // leave segment i through endpoint e
      const out = [];
      for (;;) {
        const x = segs[4 * i + e], y = segs[4 * i + e + 1], k = key(x, y);
        out.push([x, y]);
        const j = ends.get(k).find((q) => !used.has(q));
        if (j === undefined) return out;
        used.add(j);
        e = key(segs[4 * j], segs[4 * j + 1]) === k ? 2 : 0; i = j;
      }
    };
    for (let i = 0; i < n; i++) {
      if (used.has(i)) continue;
      used.add(i);
      const line = walk(i, 0).reverse().concat(walk(i, 2));
      ctx.beginPath();
      line.forEach(([x, y], q) => (q ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawAxes(ink2, grid, axis, surface) {
    const v = state.view, tx = ticks(v.x0, v.x1, Math.max(3, W / 90)), ty = ticks(v.y0, v.y1, Math.max(3, H / 70));
    ctx.lineWidth = 1; ctx.strokeStyle = grid; ctx.beginPath();
    for (const x of tx) { ctx.moveTo(sx(x), 0); ctx.lineTo(sx(x), H); }
    for (const y of ty) { ctx.moveTo(0, sy(y)); ctx.lineTo(W, sy(y)); }
    ctx.stroke();
    // Axes stick to the border when the origin is out of view.
    const ax = Math.min(W - 1, Math.max(0, sx(0))), ay = Math.min(H - 1, Math.max(0, sy(0)));
    ctx.strokeStyle = axis; ctx.beginPath();
    ctx.moveTo(ax, 0); ctx.lineTo(ax, H); ctx.moveTo(0, ay); ctx.lineTo(W, ay); ctx.stroke();
    return () => { // labels go on top of the field
      const label = (s, x, y) => { ctx.strokeStyle = surface; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); ctx.fillStyle = ink2; ctx.fillText(s, x, y); };
      ctx.font = `13px ${MATH}`;
      const below = ay < H - 24, left = ax > 44;
      ctx.textAlign = 'center'; ctx.textBaseline = below ? 'top' : 'bottom';
      for (const x of tx) if (x !== 0 && sx(x) > 16 && sx(x) < W - 30) label(fmt(x), sx(x), ay + (below ? 5 : -5));
      ctx.textAlign = left ? 'right' : 'left'; ctx.textBaseline = 'middle';
      for (const y of ty) if (y !== 0 && sy(y) > 24 && sy(y) < H - 16) label(fmt(y), ax + (left ? -6 : 6), sy(y));
      ctx.font = `italic 19px ${MATH}`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; label('x', W - 8, ay + (ay > 30 ? -8 : 22));
      ctx.textAlign = 'left'; label('y', Math.min(ax + 8, W - 18), 18);
    };
  }

  function drawEquilibrium(e, ink, surface) {
    const x = sx(e.x), y = sy(e.y), r = 5.5;
    ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, 7); ctx.fillStyle = surface; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = e.stability === 'stable' ? ink : surface; ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
    if (e.stability === 'neutral' || e.stability === 'unknown') { ctx.beginPath(); ctx.arc(x, y, r, Math.PI / 2, 1.5 * Math.PI); ctx.fillStyle = ink; ctx.fill(); }
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1, surface = css('--surface'), ink = css('--ink'), L = state.layers;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = surface; ctx.fillRect(0, 0, W, H);
    ctx.lineJoin = ctx.lineCap = 'round';
    const labels = drawAxes(css('--ink-2'), css('--grid'), css('--axis'), surface);
    if (sys && geo) {
      if (L.field) drawField(css('--field'));
      ctx.lineCap = 'butt';
      drawNullcline(geo.ncx, css('--ncx'), [9, 5], 2);
      drawNullcline(geo.ncy, css('--ncy'), [2.5, 3.5], 2.5);
      if (ghost) for (const c of ghost) { ctx.globalAlpha = 0.45; drawCurve(c, css('--traj'), 1.5, false); ctx.globalAlpha = 1; }
      for (const c of geo.sep) drawCurve(c, css('--sep'), 2, true);
      for (const c of geo.traj) drawCurve(c, css('--traj'), 2, true);
      ctx.fillStyle = css('--traj');
      for (const [x, y] of state.seeds) { ctx.beginPath(); ctx.arc(sx(x), sy(y), 3.5, 0, 7); ctx.fill(); }
    }
    labels();
    if (sys && geo && L.equilibria) for (const e of geo.eq.points) drawEquilibrium(e, ink, surface);
  }

  // -------------------------------------------------------------- pointer

  const pointers = new Map();
  let moved = false, startAt = null;
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  function zoom(px, py, k) {
    const v = state.view, x = mx(px), y = my(py), w = (v.x1 - v.x0) * k, h = (v.y1 - v.y0) * k;
    if (Math.min(w, h) < 1e-6 || Math.max(w, h) > 1e6) return;
    state.view = { x0: x - px / W * w, x1: x + (1 - px / W) * w, y0: y - (1 - py / H) * h, y1: y + py / H * h };
    changed();
  }
  function pan(dx, dy) {
    const v = state.view, a = dx / W * (v.x1 - v.x0), b = dy / H * (v.y1 - v.y0);
    state.view = { x0: v.x0 - a, x1: v.x1 - a, y0: v.y0 + b, y1: v.y1 + b };
    changed();
  }
  function showTip() {
    const tip = $('tip');
    if (!hover || !sys || !geo) { tip.hidden = true; return; }
    const [px, py] = hover, x = mx(px), y = my(py);
    const e = state.layers.equilibria && geo.eq.points.find((q) => Math.hypot(sx(q.x) - px, sy(q.y) - py) < 14);
    tip.textContent = e ? `(${fmt(e.x)}, ${fmt(e.y)})\n${eqName(e)}\n${T().eig} ${eigText(e)}`
      : `x = ${fmt(x, 3)}\ny = ${fmt(y, 3)}\nx′ = ${fmt(sys.f(x, y), 3)}\ny′ = ${fmt(sys.g(x, y), 3)}`;
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.transform = `translate(${px + 18 + w > W ? px - w - 14 : px + 18}px, ${Math.min(py + 14, H - h - 4)}px)`;
  }
  function setHover(p) {
    hover = p;
    ghost = p && sys ? [1, -1].map((dir) => ({ dir, pts: C.integrate(sys, mx(p[0]), my(p[1]), dir, state.view, { maxSteps: 600 }) })) : null;
    showTip(); redraw();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, at(e));
    if (pointers.size === 1) { moved = false; startAt = at(e); } else moved = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = at(e), old = pointers.get(e.pointerId);
    if (!old) { if (e.pointerType === 'mouse') setHover(p); return; }
    if (!moved && Math.hypot(p[0] - startAt[0], p[1] - startAt[1]) < 5) return;
    if (!moved) { moved = true; setHover(null); canvas.classList.add('dragging'); }
    if (pointers.size === 1) pan(p[0] - old[0], p[1] - old[1]);
    else if (pointers.size === 2) {
      const q = [...pointers].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(old[0] - q[0], old[1] - q[1]), d1 = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d0 > 10 && d1 > 10) zoom((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, d0 / d1);
    }
    pointers.set(e.pointerId, p);
  });
  const release = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.classList.remove('dragging');
    if (e.type === 'pointerup' && !moved && !pointers.size) addSeed(mx(startAt[0]), my(startAt[1]));
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => { if (!pointers.size) setHover(null); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoom(...at(e), Math.exp(Math.max(-100, Math.min(100, d)) * 0.002));
  }, { passive: false });

  function addSeed(x, y) { state.seeds.push([+x.toPrecision(6), +y.toPrecision(6)]); changed(); }

  // ------------------------------------------------------------ controls

  for (const k of ['f', 'g']) $(k).addEventListener('input', () => { state[k] = $(k).value; $('preset').value = ''; rebuild(); });
  $('preset').addEventListener('change', (e) => { if (e.target.value) loadPreset(e.target.value); });
  document.querySelectorAll('[data-layer]').forEach((b) => b.addEventListener('change', () => { state.layers[b.dataset.layer] = b.checked; changed(); }));
  $('add').addEventListener('submit', (e) => { e.preventDefault(); addSeed($('ix').valueAsNumber, $('iy').valueAsNumber); });
  $('undo').addEventListener('click', () => { state.seeds.pop(); changed(); });
  $('clear').addEventListener('click', () => { state.seeds = []; changed(); });
  for (const k of ['x0', 'x1', 'y0', 'y1']) $(k).addEventListener('change', () => {
    const v = { ...state.view, [k]: $(k).valueAsNumber };
    if (!(v.x0 < v.x1 && v.y0 < v.y1)) { $('range-err').textContent = T().rangeErr; return; }
    state.view = v; changed();
  });
  $('square').addEventListener('click', () => {
    // Grow the tighter axis so that nothing now visible is lost.
    const v = state.view, ux = (v.x1 - v.x0) / W, uy = (v.y1 - v.y0) / H, u = Math.max(ux, uy);
    const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    state.view = { x0: cx - u * W / 2, x1: cx + u * W / 2, y0: cy - u * H / 2, y1: cy + u * H / 2 };
    changed();
  });
  $('png').addEventListener('click', () => {
    ghost = null; if (dirty) compute(); draw();
    canvas.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 'phase-portrait.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
  $('link').addEventListener('click', async () => {
    save();
    try { await navigator.clipboard.writeText(location.href); $('status').textContent = T().copied; }
    catch { $('status').textContent = T().copyFail; }
  });
  $('lang').addEventListener('click', () => { state.lang = state.lang === 'zh' ? 'en' : 'zh'; applyLang(); rebuild(); });

  function applyLang() {
    const t = T();
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t.title;
    document.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = t[n.dataset.i18n]; });
    document.querySelectorAll('[data-i18n-label]').forEach((n) => n.setAttribute('aria-label', t[n.dataset.i18nLabel]));
    $('lang').textContent = t.other; $('lang').lang = state.lang === 'zh' ? 'en' : 'zh-CN';
    $('status').textContent = '';
    const cur = $('preset').value;
    $('preset').replaceChildren(new Option(t.custom, ''), ...Object.keys(PRESETS).map((k) => new Option(t.presets[k], k)));
    $('preset').value = cur;
  }

  // ------------------------------------------------------ share links

  function save() {
    const v = state.view, r = (n) => +n.toPrecision(7);
    const data = { f: state.f, g: state.g, p: state.params, v: [v.x0, v.x1, v.y0, v.y1].map(r), s: state.seeds, l: LAYERS.filter((k) => state.layers[k]) };
    try { history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(data))); } catch { /* sandboxed page */ }
  }

  /** Links come from anyone, so check every field before using it. */
  function load() {
    let d;
    try { d = JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch { return false; }
    const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
    if (!d || typeof d.f !== 'string' || typeof d.g !== 'string' || !nums(d.v, 4) || !(d.v[0] < d.v[1] && d.v[2] < d.v[3])) return false;
    state.params = {};
    for (const [k, p] of Object.entries(d.p || {})) if (nums(p, 3) && p[1] < p[2]) state.params[k] = p;
    apply(d.f.slice(0, 500), d.g.slice(0, 500), state.params, d.v, (Array.isArray(d.s) ? d.s : []).filter((s) => nums(s, 2)).slice(0, 100));
    if (Array.isArray(d.l)) for (const k of LAYERS) state.layers[k] = d.l.includes(k);
    syncLayers();
    return true;
  }
  const syncLayers = () => document.querySelectorAll('[data-layer]').forEach((b) => { b.checked = state.layers[b.dataset.layer]; });

  function apply(f, g, params, v, seeds) {
    Object.assign(state, { f, g, params: structuredClone(params), view: { x0: v[0], x1: v[1], y0: v[2], y1: v[3] }, seeds: structuredClone(seeds) });
    $('f').value = f; $('g').value = g;
    rebuild();
  }
  function loadPreset(k) { apply(...PRESETS[k]); $('preset').value = k; }

  // --------------------------------------------------------------- start

  new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width || !r.height) return;
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    draw(); redraw();
  }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  window.addEventListener('hashchange', load);

  applyLang();
  syncLayers();
  if (!load()) loadPreset('pendulum');
})();
