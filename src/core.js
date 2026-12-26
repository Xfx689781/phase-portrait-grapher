/*
 * Numerical core: expression parser, ODE integrator, equilibria, nullclines.
 * No DOM access, so it runs both in the browser (window.PhaseCore) and in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PhaseCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- parser

  const FUNCS = new Map(Object.entries({
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log,
    sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign,
  }));
  const CONSTS = new Map([['pi', Math.PI], ['e', Math.E]]);

  class ParseError extends Error {
    constructor(code, detail) {
      super(code + (detail ? ': ' + detail : ''));
      this.code = code;
      this.detail = detail || '';
    }
  }

  function tokenize(src) {
    const s = src.replace(/\*\*/g, '^').replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/π/g, ' pi ');
    const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([\p{L}_][\p{L}\d_]*)|([-+*/^()]))/uy;
    const out = [];
    const text = s.trimEnd();
    let pos = 0;
    while (pos < text.length) {
      re.lastIndex = pos;
      const m = re.exec(text);
      if (!m) throw new ParseError('badChar', text.slice(pos).trim()[0]);
      pos = re.lastIndex;
      if (m[1]) out.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2]) {
        // "xy" means x*y; any other multi-letter name is one parameter.
        if (/^[xy]{2,}$/.test(m[2])) for (const c of m[2]) out.push({ t: 'id', v: c });
        else out.push({ t: 'id', v: m[2] });
      } else out.push({ t: m[3], v: m[3] });
    }
    return out;
  }

  /**
   * Compile an expression in x, y and free parameters.
   * Returns { f(x, y, p), params: string[] }. Never uses eval.
   */
  function compile(src) {
    const toks = tokenize(src);
    if (!toks.length) throw new ParseError('empty');
    const params = new Set();
    let i = 0;
    const peek = () => (i < toks.length ? toks[i].t : null);

    function expr() {
      let a = term();
      while (peek() === '+' || peek() === '-') {
        const op = toks[i++].t, l = a, r = term();
        a = op === '+' ? (x, y, p) => l(x, y, p) + r(x, y, p) : (x, y, p) => l(x, y, p) - r(x, y, p);
      }
      return a;
    }
    function term() {
      let a = unary();
      for (;;) {
        const t = peek(), l = a;
        if (t === '*') { i++; const r = unary(); a = (x, y, p) => l(x, y, p) * r(x, y, p); }
        else if (t === '/') { i++; const r = unary(); a = (x, y, p) => l(x, y, p) / r(x, y, p); }
        else if (t === 'num' || t === 'id' || t === '(') { const r = power(); a = (x, y, p) => l(x, y, p) * r(x, y, p); }
        else return a;
      }
    }
    function unary() {
      if (peek() === '-') { i++; const a = unary(); return (x, y, p) => -a(x, y, p); }
      if (peek() === '+') { i++; return unary(); }
      return power();
    }
    function power() {
      const b = primary();
      if (peek() !== '^') return b;
      i++;
      const n = unary(); // right associative; allows 2^-x
      return (x, y, p) => Math.pow(b(x, y, p), n(x, y, p));
    }
    function group() {
      i++; // "("
      const a = expr();
      if (peek() !== ')') throw new ParseError('paren');
      i++;
      return a;
    }
    function primary() {
      const tok = toks[i];
      if (!tok) throw new ParseError('incomplete');
      if (tok.t === '(') return group();
      if (tok.t === 'num') { i++; const v = tok.v; return () => v; }
      if (tok.t === 'id') {
        i++;
        const name = tok.v;
        if (FUNCS.has(name)) {
          if (peek() !== '(') throw new ParseError('funcParen', name);
          const fn = FUNCS.get(name), a = group();
          return (x, y, p) => fn(a(x, y, p));
        }
        if (name === 'x') return (x) => x;
        if (name === 'y') return (x, y) => y;
        if (name === 't') throw new ParseError('time');
        if (CONSTS.has(name)) { const v = CONSTS.get(name); return () => v; }
        params.add(name);
        return (x, y, p) => p[name];
      }
      throw new ParseError('unexpected', tok.v);
    }

    const f = expr();
    if (i < toks.length) throw new ParseError(toks[i].t === ')' ? 'paren' : 'unexpected', String(toks[i].v));
    return { f, params: [...params] };
  }

  /** Build a planar system. `params` is read live, so slider changes need no recompile. */
  function makeSystem(srcF, srcG, params) {
    const F = compile(srcF).f, G = compile(srcG).f;
    return { f: (x, y) => F(x, y, params), g: (x, y) => G(x, y, params) };
  }

  // ------------------------------------------------------------ integrator

  /**
   * Dormand–Prince 5(4) with adaptive steps, starting at (x0, y0).
   * dir = 1 integrates forward, -1 backward. `view` = {x0,x1,y0,y1} sets the
   * error scale, the longest drawable step and the region where we stop.
   * Returns a flat array [x, y, x, y, ...].
   */
  function integrate(sys, x0, y0, dir, view, opts) {
    const { tMax = 300, maxSteps = 4000, tol = 1e-7, maxMove = 0.008 } = opts || {};
    const W = view.x1 - view.x0, H = view.y1 - view.y0;
    const f = (x, y) => dir * sys.f(x, y), g = (x, y) => dir * sys.g(x, y);
    const pts = [x0, y0];
    let x = x0, y = y0, t = 0;
    let k1 = f(x, y), l1 = g(x, y);
    if (!isFinite(k1) || !isFinite(l1)) return pts;
    let h = 1e-2;
    for (let n = 0; n < maxSteps && t < tMax; n++) {
      const speed = Math.hypot(k1 / W, l1 / H);
      if (speed < 1e-8) break; // settled on an equilibrium
      h = Math.min(h, maxMove / speed, tMax - t);
      if (h < 1e-13) break; // finite-time blow-up

      const k2 = f(x + h * k1 / 5, y + h * l1 / 5), l2 = g(x + h * k1 / 5, y + h * l1 / 5);
      let u = x + h * (3 * k1 + 9 * k2) / 40, v = y + h * (3 * l1 + 9 * l2) / 40;
      const k3 = f(u, v), l3 = g(u, v);
      u = x + h * (44 / 45 * k1 - 56 / 15 * k2 + 32 / 9 * k3);
      v = y + h * (44 / 45 * l1 - 56 / 15 * l2 + 32 / 9 * l3);
      const k4 = f(u, v), l4 = g(u, v);
      u = x + h * (19372 / 6561 * k1 - 25360 / 2187 * k2 + 64448 / 6561 * k3 - 212 / 729 * k4);
      v = y + h * (19372 / 6561 * l1 - 25360 / 2187 * l2 + 64448 / 6561 * l3 - 212 / 729 * l4);
      const k5 = f(u, v), l5 = g(u, v);
      u = x + h * (9017 / 3168 * k1 - 355 / 33 * k2 + 46732 / 5247 * k3 + 49 / 176 * k4 - 5103 / 18656 * k5);
      v = y + h * (9017 / 3168 * l1 - 355 / 33 * l2 + 46732 / 5247 * l3 + 49 / 176 * l4 - 5103 / 18656 * l5);
      const k6 = f(u, v), l6 = g(u, v);
      const nx = x + h * (35 / 384 * k1 + 500 / 1113 * k3 + 125 / 192 * k4 - 2187 / 6784 * k5 + 11 / 84 * k6);
      const ny = y + h * (35 / 384 * l1 + 500 / 1113 * l3 + 125 / 192 * l4 - 2187 / 6784 * l5 + 11 / 84 * l6);
      const k7 = f(nx, ny), l7 = g(nx, ny);
      const ex = h * (71 / 57600 * k1 - 71 / 16695 * k3 + 71 / 1920 * k4 - 17253 / 339200 * k5 + 22 / 525 * k6 - k7 / 40);
      const ey = h * (71 / 57600 * l1 - 71 / 16695 * l3 + 71 / 1920 * l4 - 17253 / 339200 * l5 + 22 / 525 * l6 - l7 / 40);
      const err = Math.hypot(ex / W, ey / H) / tol;

      if (!isFinite(err)) { h *= 0.2; continue; }
      if (err <= 1) {
        t += h; x = nx; y = ny; k1 = k7; l1 = l7;
        pts.push(x, y);
        if (x < view.x0 - W || x > view.x1 + W || y < view.y0 - H || y > view.y1 + H) break;
      }
      h *= Math.min(5, Math.max(0.2, 0.9 * Math.pow(err + 1e-12, -0.2)));
    }
    return pts;
  }

  // ------------------------------------------------------------ equilibria

  function jacobian(sys, x, y, W, H) {
    const hx = 1e-5 * W, hy = 1e-5 * H;
    return [
      (sys.f(x + hx, y) - sys.f(x - hx, y)) / (2 * hx), (sys.f(x, y + hy) - sys.f(x, y - hy)) / (2 * hy),
      (sys.g(x + hx, y) - sys.g(x - hx, y)) / (2 * hx), (sys.g(x, y + hy) - sys.g(x, y - hy)) / (2 * hy),
    ];
  }

  /**
   * Classify from the linearisation J = [a, b, c, d].
   * `center` is only a linear verdict: nonlinear terms may turn it into a spiral.
   */
  function classify(J) {
    const [a, b, c, d] = J;
    const tr = a + d, det = a * d - b * c, disc = tr * tr - 4 * det;
    const s = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
    const re = tr / 2, q = Math.sqrt(Math.abs(disc)) / 2;
    const eig = disc >= 0 ? [{ re: re + q, im: 0 }, { re: re - q, im: 0 }] : [{ re, im: q }, { re, im: -q }];
    let type, stability;
    if (!(s > 1e-7) || Math.abs(det) < 1e-7 * s * s) { type = 'degenerate'; stability = 'unknown'; }
    else if (det < 0) { type = 'saddle'; stability = 'unstable'; }
    else if (Math.abs(tr) < 1e-6 * s) { type = 'center'; stability = 'neutral'; }
    else { type = disc < -1e-7 * s * s ? 'spiral' : 'node'; stability = tr < 0 ? 'stable' : 'unstable'; }
    return { type, stability, eig, tr, det };
  }

  /** Newton's method from a grid of seeds. Finds equilibria inside the view. */
  function findEquilibria(sys, view, opts) {
    const { grid = 20 } = opts || {};
    const W = view.x1 - view.x0, H = view.y1 - view.y0;
    const found = [];
    for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
      let x = view.x0 + (i + 0.5) / grid * W, y = view.y0 + (j + 0.5) / grid * H, ok = false;
      for (let n = 0; n < 100; n++) {
        const F = sys.f(x, y), G = sys.g(x, y);
        if (!isFinite(F) || !isFinite(G)) break;
        if (F === 0 && G === 0) { ok = true; break; }
        const J = jacobian(sys, x, y, W, H);
        // Work in view units; damped normal equations survive a singular Jacobian.
        const a = J[0] * W, b = J[1] * H, c = J[2] * W, d = J[3] * H;
        const det = a * d - b * c, s2 = a * a + b * b + c * c + d * d;
        let du, dv;
        if (Math.abs(det) > 1e-9 * s2) { du = -(d * F - b * G) / det; dv = -(a * G - c * F) / det; }
        else {
          const lam = 1e-12 * s2, A = a * a + c * c + lam, B = a * b + c * d, D = b * b + d * d + lam;
          const p = a * F + c * G, q = b * F + d * G, dd = A * D - B * B;
          if (!(dd > 0)) break;
          du = -(D * p - B * q) / dd; dv = -(A * q - B * p) / dd;
        }
        const len = Math.hypot(du, dv);
        if (!isFinite(len)) break;
        const k = len > 0.25 ? 0.25 / len : 1;
        x += k * du * W; y += k * dv * H;
        if (x < view.x0 - W || x > view.x1 + W || y < view.y0 - H || y > view.y1 + H) break;
        if (len < 1e-10) { ok = true; break; }
      }
      if (!ok || x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      // A tiny Newton step is not enough: near a pole the residual stays large.
      const J = jacobian(sys, x, y, W, H);
      if (!J.every(isFinite)) continue;
      const size = Math.abs(J[0]) * W + Math.abs(J[1]) * H + Math.abs(J[2]) * W + Math.abs(J[3]) * H;
      if (Math.hypot(sys.f(x, y), sys.g(x, y)) > 1e-7 * Math.max(size, 1e-6)) continue;
      if (found.some((e) => Math.hypot((e.x - x) / W, (e.y - y) / H) < 1e-4)) continue;
      if (Math.abs(x) < 1e-9 * W) x = 0;
      if (Math.abs(y) < 1e-9 * H) y = 0;
      found.push({ x, y, J, ...classify(J) });
    }
    // Many degenerate hits mean Newton landed all along a curve of equilibria.
    if (found.filter((e) => e.type === 'degenerate').length >= 8) return { points: [], continuum: true };
    found.sort((p, q) => p.x - q.x || p.y - q.y);
    return { points: found, continuum: false };
  }

  /** Stable and unstable manifolds of a saddle. */
  function separatrices(sys, eq, view) {
    if (eq.type !== 'saddle') return [];
    const W = view.x1 - view.x0, H = view.y1 - view.y0, [a, b, c, d] = eq.J, out = [];
    for (const { re: l } of eq.eig) {
      // Two equivalent eigenvector formulas; use the better conditioned one.
      let vx = b, vy = l - a;
      if (Math.hypot(l - d, c) > Math.hypot(vx, vy)) { vx = l - d; vy = c; }
      const n = Math.hypot(vx / W, vy / H) / 1e-4;
      for (const s of [1, -1]) {
        const dir = l > 0 ? 1 : -1;
        out.push({ dir, pts: integrate(sys, eq.x + s * vx / n, eq.y + s * vy / n, dir, view) });
      }
    }
    return out;
  }

  // ------------------------------------------------------------- nullclines

  /** Zero set of fn by marching squares. Returns [x1, y1, x2, y2, ...] segments. */
  function zeroContour(fn, view, n) {
    const N = n || 160, dx = (view.x1 - view.x0) / N, dy = (view.y1 - view.y0) / N;
    const V = new Float64Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) V[j * (N + 1) + i] = fn(view.x0 + i * dx, view.y0 + j * dy);
    const segs = [];
    // Crossing on one cell edge; null when there is no sign change or it is a pole.
    const cross = (x1, y1, v1, x2, y2, v2) => {
      if ((v1 >= 0) === (v2 >= 0)) return null;
      // Bisect: |fn| shrinks towards a real zero but grows towards a pole.
      let lo = 0, hi = 1, v = v1;
      for (let k = 0; k < 14; k++) {
        const m = (lo + hi) / 2;
        v = fn(x1 + m * (x2 - x1), y1 + m * (y2 - y1));
        if ((v >= 0) === (v1 >= 0)) lo = m; else hi = m;
      }
      const s = (lo + hi) / 2;
      return Math.abs(v) < Math.max(Math.abs(v1), Math.abs(v2)) ? [x1 + s * (x2 - x1), y1 + s * (y2 - y1)] : null;
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * (N + 1) + i, a = V[o], b = V[o + 1], c = V[o + N + 2], d = V[o + N + 1];
      if (!isFinite(a + b + c + d)) continue;
      const p = a >= 0;
      if (p === (b >= 0) && p === (c >= 0) && p === (d >= 0)) continue;
      const xa = view.x0 + i * dx, ya = view.y0 + j * dy, xb = xa + dx, yb = ya + dy;
      const e = [cross(xa, ya, a, xb, ya, b), cross(xb, ya, b, xb, yb, c), cross(xb, yb, c, xa, yb, d), cross(xa, yb, d, xa, ya, a)];
      const q = e.filter(Boolean);
      if (q.length === 2) segs.push(...q[0], ...q[1]);
      else if (q.length === 4) {
        const mid = fn(xa + dx / 2, ya + dy / 2) >= 0;
        if (mid === p) segs.push(...e[0], ...e[1], ...e[2], ...e[3]);
        else segs.push(...e[3], ...e[0], ...e[1], ...e[2]);
      }
    }
    return segs;
  }

  return { compile, makeSystem, integrate, findEquilibria, classify, separatrices, zeroContour, ParseError };
});
