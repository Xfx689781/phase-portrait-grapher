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
