# Phase Portrait Grapher 相图绘制器

An interactive phase portrait plotter for planar autonomous systems, x′ = f(x, y), y′ = g(x, y).
It runs entirely in the browser, with no dependencies and no build step.

用于平面自治系统的交互式相图绘制网页。纯前端，零依赖，不需要构建。界面支持中文和英文。

![Screenshot](docs/screenshot.png)

## 使用 / Usage

直接双击 `index.html` 即可运行。/ Open `index.html` in a browser.

| 操作 | Action |
|---|---|
| 单击画布：画出过该点的轨线（正向和反向） | Click: draw the trajectory through a point, forward and backward |
| 拖动、滚轮或双指：平移、缩放 | Drag, scroll or pinch: pan and zoom |
| 表达式里的新名字自动变成参数滑块 | Any new name in an expression becomes a parameter slider |
| 导出 PNG，复制分享链接 | Export a PNG, or copy a link that restores the whole plot |

平衡点符号：实心为稳定，空心为不稳定，半实心为线性化无法判定（包括中心）。
Equilibria: filled is stable, open is unstable, half-filled means linearization cannot decide (centers included).

### 表达式语法 / Expression syntax

- `+ - * / ^` 和括号，支持省略乘号：`2x`、`x(1-x)`、`mu(1-x^2)y`
- `sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt abs sign`，其中 `log` 是自然对数 / `log` is the natural logarithm
- 常数 `pi` 和 `e` / constants `pi` and `e`
- `1/2x` 按 `(1/2)*x` 计算 / `1/2x` means `(1/2)*x`

## 部署 / Deploy

在 GitHub 仓库的 Settings → Pages 中选择 "Deploy from a branch"，分支选 `main`，目录选 `/ (root)`。

## 结构 / Structure

| 文件 | 内容 |
|---|---|
| `src/core.js` | 解析器、积分器、平衡点、零倾线；不依赖 DOM / parser and numerics, no DOM |
| `src/app.js` | 界面、绘图、交互 / UI, drawing, interaction |
| `test/core.test.js` | 数值核心的测试 / tests for the numerical core |

运行测试（需要 Node 22 或更新版本）/ Run the tests (Node 22 or later): `node --test`

## 算法 / Methods

- 轨线：Dormand–Prince 5(4) 自适应步长 / adaptive Dormand–Prince 5(4)
- 平衡点：网格初值的 Newton 迭代，用 Jacobian 特征值分类 / Newton's method from a grid of seeds, classified by the Jacobian
- 分界线：从鞍点沿特征向量方向积分 / integration from each saddle along its eigenvectors
- 零倾线：marching squares

## 局限 / Limitations

- 平衡点是数值搜索的结果，可能漏掉靠得很近的点。/ The equilibrium search is numerical and can miss closely spaced points.
- 函数只触到零而不变号时（如 `x^2`），零倾线画不出来。/ Nullclines where the function touches zero without changing sign, such as `x^2`, are not drawn.
- 积分器是显式的，刚性很强的系统可能提前停止。/ The integrator is explicit, so trajectories of very stiff systems may stop early.

## License

MIT
