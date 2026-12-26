# Phase Portrait Grapher

**English** | [简体中文](README.zh-CN.md)

An interactive phase portrait plotter for planar dynamical systems. It runs entirely in the browser, with no dependencies and no build step.

![A Hamiltonian double well with its level curves, trajectories and separatrices](docs/screenshot-en.png)

## What it does

- **General systems:** type x′ = f(x, y) and y′ = g(x, y), linear or nonlinear.
- **Hamiltonian systems:** type H(x, y). The app derives x′ = ∂H/∂y and y′ = −∂H/∂x symbolically and draws the level curves of H, which trajectories follow.
- **Gradient systems:** type V(x, y). The app derives x′ = −∂V/∂x and y′ = −∂V/∂y and draws the level curves of V, which trajectories cross at right angles when both axes have the same scale.
- **Equilibria:** finds them, then shows the Jacobian, the eigenvalues and the type of each one.
- **Structure check:** tells you when a system you typed is Hamiltonian (zero divergence) or gradient (zero curl).
- **Also:** direction field, nullclines, separatrices of saddles, parameter sliders, PNG export and share links.
- **23 examples:** linear, nonlinear, bifurcations, Hamiltonian and gradient.
- **Six languages:** English, 简体中文, 繁體中文, Français, Español and 日本語.

## Usage

Open `index.html` in a browser.

| Action | Result |
|---|---|
| Click the plot | Draw the trajectory through that point, forward and backward in time |
| Drag, scroll or pinch | Pan and zoom |
| Use a new name in an expression | Get a slider for that parameter |
| Switch a Hamiltonian or gradient system to "General system" | Edit the derived equations directly |

Filled points are stable and open points are unstable. Half-filled points are centers, or degenerate points that linearization cannot decide.

### Expression syntax

- `+ - * / ^` and parentheses. The multiplication sign is optional: `2x`, `x(1-x)`, `mu(1-x^2)y`.
- `sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt abs sign`. `log` is the natural logarithm.
- Constants `pi` and `e`.
- `1/2x` means `(1/2)*x`.

## Language

The app follows the browser language and remembers your choice. Add `?lang=` to the address to link to one language: `en`, `zh-Hans`, `zh-Hant`, `fr`, `es` or `ja`.

To add a language, copy the `en` block in `src/i18n.js` and translate the values. The tests check that no key is missing. Corrections from native speakers are welcome.

## Deploy

In the repository, open Settings → Pages, choose "Deploy from a branch", then select `main` and `/ (root)`.

## Structure

| File | Contents |
|---|---|
| `src/core.js` | Parser, symbolic derivatives and numerical methods, with no DOM access |
| `src/i18n.js` | Interface text in every language |
| `src/app.js` | Interface, drawing and interaction |
| `test/` | Tests. Run them with `node --test` (Node 22 or later) |

## Methods

- Trajectories: Dormand–Prince 5(4) with adaptive steps
- Equilibria: Newton's method from a grid of starting points, classified by the eigenvalues of the Jacobian
- Separatrices: integration from each saddle along its eigenvectors
- Nullclines and level curves: marching squares

## Limitations

- The equilibrium search is numerical and can miss points that lie very close together.
- The structure check evaluates exact derivatives at 60 sample points. It is strong evidence, not a proof.
- Nullclines where a function touches zero without changing sign, such as `x^2`, are not drawn.
- The integrator is explicit and does not preserve H exactly. Trajectories of very stiff systems may stop early.

## License

[MIT](LICENSE)
