# GitHub Actions / Pages

源码合入 `main` 后，`.github/workflows/pages.yml` 使用 Node.js 22 运行：

```text
npm ci
npm test
npm run build
```

构建生成 `dist/`，通过 `actions/upload-pages-artifact` 和 `actions/deploy-pages` 发布。Pages 来源保持 **GitHub Actions**；不改自定义域名、DNS 或已有 HTTPS 设置。

Vite 使用五个真实 HTML 入口，输出 `index.html`、`story.html`、`design.html`、`architecture.html`、`notes.html`。使用同级相对链接，兼容自定义域名和 `/trusted-garden/` 项目路径；直接打开或刷新说明页不需要服务器路由回退。首页以外的说明页不初始化 3D。

本地可运行 `npm run build` 和 `npm run preview` 检查生产构建。`node tools/serve-preview.mjs` 额外提供 `/trusted-garden/` 子路径映射，供浏览器回归。

## 资源约定

- 页面、脚本、模型、WebP 预览、KTX2 高清纹理及 Meshopt / Basis 解码器全部同站点托管，无 CDN 运行依赖。
- 使用相对发布路径，同时兼容默认项目地址和自定义域名根路径。
- 4K 材质已经提交；CI 不必从素材站重新下载，也不需要图形工具。
- 各资源独立存储，避免把全部高分辨率纹理塞进一个超过 Git 单文件限制的 GLB。
- 发布时一并提供 `assets/`、`field-guide/` 和 `research/`。三个目录分别包含模型及解码器、场景摄影、带出处的研究样本与设备片段。

## 验收与回滚

2026 年 11 月的探索版沿用同一发布流程。仓库的 Browser checks 工作流在 Linux Chromium 中复核交互和独立说明页。实际帧间隔、4K 摄影和立体声采集由本机硬件执行。上线核对部署提交及首页、设备深链和文档的资源响应。

原线上 V0.8 基线提交为 `7e5a52926fce8d6759e56986610931139a32d70a`。需要回滚时使用评审后的恢复提交或重新发布已验收的产物，避免强制覆盖分支历史。
