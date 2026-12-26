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

  // Expression trees. The constructors fold constants so that derivatives stay readable.
  const num = (v) => ({ k: 'num', v });
  const X = { k: 'x' }, Y = { k: 'y' };
  const isNum = (n, v) => n.k === 'num' && (v === undefined || n.v === v);

  function add(a, b) {
    if (isNum(a) && isNum(b)) return num(a.v + b.v);
    if (isNum(a, 0)) return b;
    if (isNum(b, 0)) return a;
    if (b.k === 'neg') return sub(a, b.a);
    if (isNum(b) && b.v < 0) return sub(a, num(-b.v));
    if (a.k === 'neg') return sub(b, a.a);
    if (b.k === '*' && isNum(b.a) && b.a.v < 0) return sub(a, neg(b));
    return { k: '+', a, b };
  }
  function sub(a, b) {
    if (isNum(a) && isNum(b)) return num(a.v - b.v);
    if (isNum(b, 0)) return a;
    if (isNum(a, 0)) return neg(b);
    if (b.k === 'neg') return add(a, b.a);
    if (isNum(b) && b.v < 0) return add(a, num(-b.v));
    if (b.k === '*' && isNum(b.a) && b.a.v < 0) return add(a, neg(b));
    return { k: '-', a, b };
  }
  function neg(a) {
    if (isNum(a)) return num(0 - a.v);
    if (a.k === 'neg') return a.a;
    if (a.k === '-') return sub(a.b, a.a);
    if (a.k === '+') return sub(neg(a.a), a.b);
    if (a.k === '*' && isNum(a.a)) return mul(num(-a.a.v), a.b);
    return { k: 'neg', a };
  }
  function mul(a, b) {
    if (isNum(a) && isNum(b)) return num(a.v * b.v);
    if (isNum(a, 0) || isNum(b, 0)) return num(0);
    if (isNum(a, 1)) return b;
    if (isNum(b, 1)) return a;
    if (isNum(a, -1)) return neg(b);
    if (isNum(b)) return mul(b, a); // numbers lead
    if (a.k === 'neg') return neg(mul(a.a, b));
    if (b.k === 'neg') return neg(mul(a, b.a));
    if (b.k === '*' && isNum(b.a)) return mul(isNum(a) ? num(a.v * b.a.v) : b.a, isNum(a) ? b.b : mul(a, b.b));
    if (a.k === '*' && isNum(a.a)) return mul(a.a, mul(a.b, b));
    if (isNum(b.k === '/' ? b.a : X, 1)) return div(a, b.b);
    return { k: '*', a, b };
  }
  function div(a, b) {
    if (isNum(b, 1)) return a;
    if (isNum(a, 0) && !isNum(b, 0)) return num(0);
    if (a.k === 'neg') return neg(div(a.a, b));
    if (isNum(a) && a.v < 0) return neg(div(num(-a.v), b));
    if (a.k === '*' && isNum(a.a) && a.a.v < 0) return neg(div(neg(a), b));
    if (isNum(b) && b.v !== 0) {
      if (isNum(a) && Number.isInteger(a.v / b.v)) return num(a.v / b.v);
      if (a.k === '*' && isNum(a.a) && Number.isInteger(a.a.v / b.v)) return mul(num(a.a.v / b.v), a.b);
    }
    return { k: '/', a, b };
  }
  function pow(a, b) {
    if (isNum(b, 1)) return a;
    if (isNum(b, 0)) return num(1);
    if (isNum(a) && isNum(b)) return num(Math.pow(a.v, b.v));
    return { k: '^', a, b };
  }
  const fn = (name, a) => ({ k: 'fn', name, a });

  /** Parse text into an expression tree. Never uses eval. */
  function parse(src) {
    const toks = tokenize(src);
    if (!toks.length) throw new ParseError('empty');
    let i = 0;
    const peek = () => (i < toks.length ? toks[i].t : null);

    function expr() {
      let a = term();
      while (peek() === '+' || peek() === '-') {
        const k = toks[i++].t;
        a = { k, a, b: term() };
      }
      return a;
    }
    function term() {
      let a = unary();
      for (;;) {
        const t = peek();
        if (t === '*' || t === '/') { i++; a = { k: t, a, b: unary() }; }
        else if (t === 'num' || t === 'id' || t === '(') a = { k: '*', a, b: power() };
        else return a;
      }
    }
    function unary() {
      if (peek() === '-') { i++; return { k: 'neg', a: unary() }; }
      if (peek() === '+') { i++; return unary(); }
      return power();
    }
    function power() {
      const a = primary();
      if (peek() !== '^') return a;
      i++;
      return { k: '^', a, b: unary() }; // right associative; allows 2^-x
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
      if (tok.t === 'num') { i++; return num(tok.v); }
      if (tok.t === 'id') {
        i++;
        const name = tok.v;
        if (FUNCS.has(name)) {
          if (peek() !== '(') throw new ParseError('funcParen', name);
          return fn(name, group());
        }
        if (name === 'x') return X;
        if (name === 'y') return Y;
        if (name === 't') throw new ParseError('time');
        return CONSTS.has(name) ? { k: 'const', name } : { k: 'param', name };
      }
      throw new ParseError('unexpected', tok.v);
    }

    const tree = expr();
    if (i < toks.length) throw new ParseError(toks[i].t === ')' ? 'paren' : 'unexpected', String(toks[i].v));
    return tree;
  }

  /** Turn a tree into a fast closure (x, y, params) => number. */
  function toFunction(n) {
    if (n.k === 'num') { const v = n.v; return () => v; }
    if (n.k === 'const') { const v = CONSTS.get(n.name); return () => v; }
    if (n.k === 'x') return (x) => x;
    if (n.k === 'y') return (x, y) => y;
    if (n.k === 'param') { const s = n.name; return (x, y, p) => p[s]; }
    const a = toFunction(n.a);
    if (n.k === 'neg') return (x, y, p) => -a(x, y, p);
    if (n.k === 'fn') { const f = FUNCS.get(n.name); return (x, y, p) => f(a(x, y, p)); }
    const b = toFunction(n.b);
    switch (n.k) {
      case '+': return (x, y, p) => a(x, y, p) + b(x, y, p);
      case '-': return (x, y, p) => a(x, y, p) - b(x, y, p);
      case '*': return (x, y, p) => a(x, y, p) * b(x, y, p);
      case '/': return (x, y, p) => a(x, y, p) / b(x, y, p);
      default: return (x, y, p) => Math.pow(a(x, y, p), b(x, y, p));
    }
  }

  function paramsOf(n, out = new Set()) {
    if (n.k === 'param') out.add(n.name);
    if (n.a) paramsOf(n.a, out);
    if (n.b) paramsOf(n.b, out);
    return [...out];
  }

  const uses = (n, v) => n.k === v || (!!n.a && uses(n.a, v)) || (!!n.b && uses(n.b, v));

  /** Symbolic partial derivative with respect to v = 'x' or 'y'. */
  function diff(n, v) {
    if (!uses(n, v)) return num(0);
    if (n.k === v) return num(1);
    const a = n.a, b = n.b, da = diff(a, v);
    const sq = (u) => pow(u, num(2));
    switch (n.k) {
      case 'neg': return neg(da);
      case '+': return add(da, diff(b, v));
      case '-': return sub(da, diff(b, v));
      case '*': return add(mul(da, b), mul(a, diff(b, v)));
      case '/':
        if (!uses(b, v)) return div(da, b);
        return div(sub(mul(da, b), mul(a, diff(b, v))), sq(b));
      case '^':
        if (!uses(b, v)) return mul(mul(b, pow(a, isNum(b) ? num(b.v - 1) : sub(b, num(1)))), da);
        if (!uses(a, v)) return mul(mul(n, fn('ln', a)), diff(b, v));
        return mul(n, add(mul(diff(b, v), fn('ln', a)), div(mul(b, da), a)));
    }
    const over = (d) => div(da, d);
    switch (n.name) {
      case 'sin': return mul(fn('cos', a), da);
      case 'cos': return neg(mul(fn('sin', a), da));
      case 'tan': return over(sq(fn('cos', a)));
      case 'asin': return over(fn('sqrt', sub(num(1), sq(a))));
      case 'acos': return neg(over(fn('sqrt', sub(num(1), sq(a)))));
      case 'atan': return over(add(num(1), sq(a)));
      case 'sinh': return mul(fn('cosh', a), da);
      case 'cosh': return mul(fn('sinh', a), da);
      case 'tanh': return over(sq(fn('cosh', a)));
      case 'exp': return mul(n, da);
      case 'ln': case 'log': return over(a);
      case 'sqrt': return over(mul(num(2), n));
      case 'abs': return mul(fn('sign', a), da);
      default: return num(0); // sign
    }
  }

  /** Print a tree as text that parse() reads back to the same function. */
  function print(n) {
    const prec = (m) => (m.k === 'neg' || (isNum(m) && m.v < 0) ? 1.5 : { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 }[m.k] || 5);
    const at = (m, min) => (prec(m) >= min ? print(m) : `(${print(m)})`);
    switch (n.k) {
      case 'num': return String(+n.v.toPrecision(12));
      case 'x': case 'y': return n.k;
      case 'const': case 'param': return n.name;
      case 'fn': return `${n.name}(${print(n.a)})`;
      case 'neg': return '-' + at(n.a, 2);
      case '+': case '-': return `${at(n.a, 1)} ${n.k} ${at(n.b, 2)}`;
      case '/': return `${at(n.a, 2)}/${at(n.b, 3)}`;
      case '^': return `${at(n.a, 5)}^${at(n.b, 5)}`;
      default: {
        const r = at(n.b, isNum(n.a) ? 2 : 3);
        return at(n.a, isNum(n.a) ? 0 : 2) + (isNum(n.a) && /^[a-df-z(]/i.test(r) ? '' : '*') + r;
      }
    }
  }

  /** Compile text to { f(x, y, p), params }. */
  function compile(src) {
    const tree = parse(src);
    return { f: toFunction(tree), params: paramsOf(tree) };
  }

  /**
   * Build a planar system from { mode, f, g } or { mode, h }:
   *   general      x' = f,       y' = g
   *   hamiltonian  x' = dH/dy,   y' = -dH/dx
   *   gradient     x' = -dV/dx,  y' = -dV/dy
   * `params` is read live, so slider changes need no rebuild.
   */
  function buildSystem(spec, params) {
    let F, G, pot = null;
    if (spec.mode === 'hamiltonian' || spec.mode === 'gradient') {
      const h = parse(spec.h), hx = diff(h, 'x'), hy = diff(h, 'y');
      [F, G] = spec.mode === 'hamiltonian' ? [hy, neg(hx)] : [neg(hx), neg(hy)];
      pot = toFunction(h);
    } else { F = parse(spec.f); G = parse(spec.g); }
    const bind = (fun) => (x, y) => fun(x, y, params);
    return {
      f: bind(toFunction(F)), g: bind(toFunction(G)), pot: pot && bind(pot),
      text: [print(F), print(G)],
      partials: [diff(F, 'x'), diff(F, 'y'), diff(G, 'x'), diff(G, 'y')].map((d) => bind(toFunction(d))),
    };
  }
  const makeSystem = (f, g, params) => buildSystem({ mode: 'general', f, g }, params);

  /**
   * Does the field have zero divergence (Hamiltonian) or zero curl (gradient)?
   * Compares exact derivatives at scattered points of the view.
   */
  function structure(sys, view) {
    let n = 0, hamiltonian = true, gradient = true;
    for (let i = 1; i <= 60; i++) {
      const x = view.x0 + ((i * 0.6180339887) % 1) * (view.x1 - view.x0), y = view.y0 + ((i * 0.7548776662) % 1) * (view.y1 - view.y0);
      const [a, b, c, d] = sys.partials.map((q) => q(x, y));
      if (!isFinite(a + b + c + d)) continue;
      const tol = 1e-9 * (Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d));
      n++;
      if (Math.abs(a + d) > tol) hamiltonian = false;
      if (Math.abs(b - c) > tol) gradient = false;
    }
    return { hamiltonian: n >= 10 && hamiltonian, gradient: n >= 10 && gradient };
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
      const E = sys.partials ? sys.partials.map((d) => d(x, y)) : J; // exact when available
      const best = E.every(isFinite) ? E.map((d) => (Math.abs(d) < 1e-12 * size ? 0 : d)) : J;
      found.push({ x, y, J: best, ...classify(best) });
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

  /**
   * Evenly populated contour levels of a potential: quantiles of its values in
   * the view, so steep walls do not swallow all the lines.
   */
  function levels(fn, view, count) {
    const v = [], n = 50;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) v.push(fn(view.x0 + i / n * (view.x1 - view.x0), view.y0 + j / n * (view.y1 - view.y0)));
    const s = v.filter(isFinite).sort((a, b) => a - b), out = [];
    for (let k = 0; k < count; k++) out.push(s[Math.floor((k + 0.5) / count * s.length)]);
    return [...new Set(out.filter((q) => q !== undefined))];
  }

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

  return { parse, print, diff, compile, buildSystem, makeSystem, structure, levels, integrate, findEquilibria, classify, separatrices, zeroContour, ParseError };
});
