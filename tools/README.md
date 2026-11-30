# V0.8 构建与验证工具

本目录保留当前版本的开发工具。V0.6 / V0.7 的交付目录、V0.7 增强层及旧版截图已移除。

## 本次探索版

从仓库根目录使用 `npm run build` 生成可发布到 GitHub Pages 的五个网页及完整资源。`npm run preview` 启动本地生产预览。下方的原版单页工具用于复现历史交付。

## 原版 V0.8 静态单页

在项目根目录运行：

```powershell
node tools/build-site.mjs
```

生成 `dist/index.html`、V0.8 GLB 与 `.nojekyll`。无第三方依赖；`dist/` 不提交 Git，由 GitHub Actions 重新生成并发布。

## enhancement-v0.8/

V0.8 HTML 内已经包含基础场景和完整增强层，不再读取已删除的 V0.6 文件。

| 文件 | 作用 |
|---|---|
| `critical.css` | 加载页首屏样式 |
| `theme.css` | 增强层样式与界面 |
| `app.js` | 渲染增强、人物、漫游与交互 |
| `inject.py` | 从现有 V0.8 HTML 移除旧注入块，再写入最新增强层 |

修改源码后运行：

```powershell
python tools/enhancement-v0.8/inject.py
```

脚本会重写 `v0.8/trusted-garden-v0.8-showcase.html`，重复运行不会重复添加增强层。基础场景仍保存在该 HTML 中；不要删除此文件后尝试从增强层单独生成整个页面。

源码内部沿用的 `v7-*` 标识是 V0.8 的兼容实现，无需旧版文件。

## render-check/

可选开发工具使用 Node.js、`playwright-core` 与系统 Chrome，软件渲染时较慢。依赖目录不提交 Git；新环境先安装：

```powershell
cd tools/render-check
npm install
node v8verify.mjs ../../v0.8/trusted-garden-v0.8-showcase.html
node v8regress.mjs ../../v0.8/trusted-garden-v0.8-showcase.html
```

| 脚本 | 用途 |
|---|---|
| `v8verify.mjs` | V0.8 交互回归 |
| `v8regress.mjs` | 漫游按键、天气与第一人称回归 |
| `v8test.mjs` / `v8cam.mjs` / `v8debug.mjs` | 人物、相机与截图诊断 |
| `shot.mjs` | 打开本地 HTML、执行指定操作并截图 |
| `verify.mjs` / `perf.mjs` / `flicker.mjs` | 通用交互、性能、频闪诊断，参数传入 V0.8 HTML |
| `bench.mjs` / `gaps.py` / `seams.py` | 当前 HTML 内嵌模型的包围盒与几何诊断 |
| `diag*.mjs` | 保留的界面排查脚本 |

`v8verify.mjs` 的步骤结果和错误列表均需检查，不能只以进程退出码判断通过。诊断脚本中的 Chrome 路径需按本机安装位置调整。

## screenshots/v0.8/

保留 V0.8 的本地迭代截图作为参考；它们不代表当前提交已重新验证。截图与运行输出不提交 Git，也不发布到网站。

## 当前版本浏览器验证

根目录的 `verify-*.mjs` 用于当前 Vite 站点；`tools/browser.mjs` 统一启动参数：默认使用本机 Chrome，也可用 `CHROME_PATH` 指定其他 Chromium；CI 使用 `npx playwright-core install chromium` 下载的浏览器，设置 `SOFTWARE_RENDERING=1` 走 SwiftShader。

| 脚本 | 用途 |
|---|---|
| `verify-hd.mjs` | 八视点、天气、画质、图层、导览、漫游、截图与失败恢复 |
| `verify-pages.mjs` `verify-viewport.mjs` | 文档页、URL 往返与 1440/390/360/320 布局 |
| `verify-adaptive.mjs` | Auto 降档与手动档不降档 |
| `verify-a11y.mjs` | reduced-motion、焦点移交、键盘环绕与 Escape 回焦 |
| `verify-mobile.mjs` | 真实触屏输入、角色停步、手册与采样 |
| `verify-stations.mjs` | 最终 WebGL 像素中的七块设备屏、E 键就近操作、续接与签署、中英笔记 |
| `verify-soundscape.mjs` | 位置、室内外声音、事件、静音和完整双声道采集 |
| `capture-exploration.mjs` | 生成九张 4K 游戏摄影，`--guide-images` 同步文档图片 |
| `benchmark-exploration.mjs` | 生产构建下载量、三轮 1080p 真实绘制帧和触屏视口 |
| `verify-delivery.mjs` | 视点优先队列与显存预算暂停 / 继续 |
| `verify-loading.mjs` `verify-texture-recovery.mjs` | 停滞入口、单张失败重试与解码器失败恢复 |
| `benchmark-hd.mjs` | 八视点帧时基准（仅本机，参考 `docs/hd-verification.md`） |
