const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');

const view = { x0: -4, x1: 4, y0: -4, y1: 4 };
const val = (s, x = 0, y = 0, p = {}) => C.compile(s).f(x, y, p);
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} is not close to ${b}`);
const eqs = (f, g, p = {}, v = view) => C.findEquilibria(C.makeSystem(f, g, p), v);

test('parser: precedence and implicit multiplication', () => {
  near(val('-x^2', 3), -9);
  near(val('2^3^2'), 512);
  near(val('2^-1'), 0.5);
  near(val('2x y', 3, 4), 24);
  near(val('xy', 3, 4), 12);
  near(val('x(1-x)', 3), -6);
  near(val('mu(1-x^2)y - x', 2, 3, { mu: 0.5 }), -6.5);
  near(val('2exp(0) + 1e2 + 2pi'), 102 + 2 * Math.PI);
});

test('parser: parameters are collected, errors carry a code', () => {
  assert.deepEqual(C.compile('a*x - beta*y + sin(x) + pi').params, ['a', 'beta']);
  for (const [s, code] of [['', 'empty'], ['x+', 'incomplete'], ['(x', 'paren'], ['x)', 'paren'],
    ['sin x', 'funcParen'], ['x $ y', 'badChar'], ['x + t', 'time'], ['x * / y', 'unexpected']])
    assert.throws(() => C.compile(s), (e) => e.code === code, s);
});

test('parser: names from Object.prototype are plain parameters', () => {
  assert.deepEqual(C.compile('constructor + toString').params, ['constructor', 'toString']);
});

test('integrator: harmonic oscillator stays on its circle', () => {
  const p = C.integrate(C.makeSystem('y', '-x', {}), 1, 0, 1, view, { tMax: 20 });
  for (let i = 0; i < p.length; i += 2) near(Math.hypot(p[i], p[i + 1]), 1, 1e-4);
  near(p.at(-2), Math.cos(20), 1e-4);
  near(p.at(-1), -Math.sin(20), 1e-4);
});

test('integrator: finite-time blow-up terminates', () => {
  const p = C.integrate(C.makeSystem('x^2', '0', {}), 1, 0, 1, view);
  assert.ok(p.every(Number.isFinite));
});

test('integrator: Van der Pol reaches the limit cycle of amplitude about 2', () => {
  const p = C.integrate(C.makeSystem('y', 'mu(1-x^2)y-x', { mu: 1 }), 0.1, 0, 1, view, { tMax: 60 });
  const tail = p.filter((_, i) => i % 2 === 0).slice(-800);
  near(Math.max(...tail), 2.0086, 5e-3);
});

test('equilibria: linear types', () => {
  const t = (f, g) => { const [e] = eqs(f, g).points; return `${e.stability} ${e.type}`; };
  assert.equal(t('x', '-y'), 'unstable saddle');
  assert.equal(t('-x', '-2y'), 'stable node');
  assert.equal(t('x+y', 'y'), 'unstable node');
  assert.equal(t('-x-2y', '2x-y'), 'stable spiral');
  assert.equal(t('y', '-x'), 'neutral center');
  assert.equal(t('x^2', '-y'), 'unknown degenerate');
});

test('equilibria: damped pendulum', () => {
  const { points } = eqs('y', '-0.3y - sin(x)');
  assert.deepEqual(points.map((e) => e.type), ['saddle', 'spiral', 'saddle']);
  near(points[0].x, -Math.PI); near(points[2].x, Math.PI);
});

test('equilibria: Lotka–Volterra competition has four', () => {
  const { points } = eqs('x(3-x-2y)', 'y(2-x-y)', {}, { x0: -0.5, x1: 4, y0: -0.5, y1: 3 });
  assert.equal(points.length, 4);
  const at = (x, y) => points.find((e) => Math.hypot(e.x - x, e.y - y) < 1e-6);
  assert.equal(at(0, 0).stability, 'unstable');
  assert.equal(at(1, 1).type, 'saddle');
  assert.equal(at(3, 0).stability, 'stable');
  assert.equal(at(0, 2).stability, 'stable');
});

test('equilibria: none, a pole, and a whole line', () => {
  assert.equal(eqs('1', 'y').points.length, 0);
  assert.equal(eqs('1/x', 'y').points.length, 0);
  assert.equal(eqs('x', '0').continuum, true);
});

test('separatrices follow the eigenvectors of a saddle', () => {
  const sys = C.makeSystem('x', '-y', {});
  const s = C.separatrices(sys, C.findEquilibria(sys, view).points[0], view);
  assert.equal(s.length, 4);
  for (const { dir, pts } of s) {
    assert.ok(Math.abs(dir > 0 ? pts.at(-2) : pts.at(-1)) > 4);
    near(dir > 0 ? pts.at(-1) : pts.at(-2), 0);
  }
});

test('nullclines: circle is traced, a pole is not', () => {
  const c = C.zeroContour((x, y) => x * x + y * y - 4, view);
  assert.ok(c.length > 100);
  for (let i = 0; i < c.length; i += 2) near(Math.hypot(c[i], c[i + 1]), 2, 1e-3);
  assert.equal(C.zeroContour((x) => 1 / (x - 0.01), view).length, 0);
});

const EXPRS = ['x^3/3 - x*y^2', 'sin(2x)cos(y) - tan(x/3)', 'exp(-x^2 - y^2)', '(x^2+y-11)^2 + (x+y^2-7)^2', 'x^y + 2^x', '1/(1+x^2) - x/y',
  'sqrt(1+x^2) + ln(1+y^2)', 'atan(x*y) + tanh(x-y)', 'asin(x/9) + acos(y/9)', 'sinh(x)cosh(y)', 'abs(x-1)y', '-(x - y)^3 - (-x)^2', 'a*x^n - e^(2e*x/9)', 'x - (y - (x - y))/(2/(x+4))'];

test('derivatives agree with finite differences; printing round-trips', () => {
  const p = { a: 1.3, n: 2.5 }, h = 1e-5;
  for (const s of EXPRS) {
    const tree = C.parse(s), f = C.compile(s).f, back = C.compile(C.print(tree)).f;
    for (const [x, y] of [[0.7, 1.9], [2.3, 0.4]]) {
      near(back(x, y, p), f(x, y, p), 1e-9);
      for (const [v, num] of [['x', (f(x + h, y, p) - f(x - h, y, p)) / (2 * h)], ['y', (f(x, y + h, p) - f(x, y - h, p)) / (2 * h)]]) {
        const d = C.compile(C.print(C.diff(tree, v))).f(x, y, p);
        near(d, num, 1e-5 * (1 + Math.abs(num)));
      }
    }
  }
});

test('Hamiltonian: derived equations, conservation, centers', () => {
  const sys = C.buildSystem({ mode: 'hamiltonian', h: 'y^2/2 - w*cos(x)' }, { w: 1 });
  assert.deepEqual(sys.text, ['y', '-w*sin(x)']);
  const p = C.integrate(sys, 1, 0.5, 1, view, { tMax: 50 }), H0 = sys.pot(1, 0.5);
  for (let i = 0; i < p.length; i += 2) near(sys.pot(p[i], p[i + 1]), H0, 1e-4);
  assert.deepEqual(C.findEquilibria(sys, view).points.map((e) => e.type), ['saddle', 'center', 'saddle']);
  assert.deepEqual(C.structure(sys, view), { hamiltonian: true, gradient: false });
});

test('gradient: V decreases, eigenvalues are real, minima are stable', () => {
  const sys = C.buildSystem({ mode: 'gradient', h: '(x^2-1)^2/4 + y^2/2' }, {});
  const p = C.integrate(sys, 0.2, 1.5, 1, view);
  for (let i = 2; i < p.length; i += 2) assert.ok(sys.pot(p[i], p[i + 1]) <= sys.pot(p[i - 2], p[i - 1]) + 1e-9);
  const { points } = C.findEquilibria(sys, view);
  assert.deepEqual(points.map((e) => `${e.stability} ${e.type}`), ['stable node', 'unstable saddle', 'stable node']);
  assert.ok(points.every((e) => e.eig.every((l) => l.im === 0)));
  assert.equal(C.structure(sys, view).gradient, true);
});

test('gradient: Himmelblau has 4 minima, 4 saddles and 1 maximum', () => {
  const sys = C.buildSystem({ mode: 'gradient', h: '(x^2+y-11)^2 + (x+y^2-7)^2' }, {});
  const e = C.findEquilibria(sys, { x0: -6, x1: 6, y0: -6, y1: 6 }).points;
  assert.equal(e.length, 9);
  assert.equal(e.filter((q) => q.stability === 'stable').length, 4);
  assert.equal(e.filter((q) => q.type === 'saddle').length, 4);
});

test('structure: a damped pendulum is neither Hamiltonian nor gradient', () => {
  assert.deepEqual(C.structure(C.makeSystem('y', '-0.3y - sin(x)', {}), view), { hamiltonian: false, gradient: false });
});
