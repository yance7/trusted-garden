# Trusted Garden

一座约 1,180 平方米的中英双语三维科研农场。雨后从栈道进入，沿玉米试验田和浅水稻床步行，到鱼池听水泵，再到控制室查看设备和样本。可以自由探索、拍照，或从首页开始一轮可续接的科研巡检。

[进入农场](https://trusted-garden.yance.me/) · [研究故事](https://trusted-garden.yance.me/story.html) · [前往鱼眼样本台](https://trusted-garden.yance.me/index.html?station=vision)

![池边栈道望向鱼菜共生温室，取自实际三维场景](public/field-guide/pond.webp)

[同机位升级前后对照](docs/verification/before-after.jpg) · [暮色控制室 4K 原图](docs/verification/control-room-4k.png) · [农场路线立体声录音](docs/verification/field-soundscape.wav)

[本轮远景同机位对照](docs/verification/valley-before-after.jpg) · [雨后栈道与山谷 4K 原图](docs/verification/valley-boardwalk-4k.png)

## 本地运行

使用 Node.js 22 或更新版本。在仓库根目录运行以下命令，然后打开终端给出的地址。

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run preview
```

生产构建从仓库内的材质和源模型生成场景与骨骼人物，运行 TypeScript 检查并输出五个 HTML 入口到 `dist/`。网站的模型、解码器、音频、天空、样本及图像全部同源提供。现有 GitHub Actions 在推送到 `main` 后构建并发布。[部署说明](DEPLOYMENT.md)

## 游玩

- 首页的“进入农场”从栈道开始第一人称漫游。“开始巡检”打开科研路线。WASD 在鸟瞰时会直接接手画面中的研究员，进入第三人称跟随。在第一、第三人称中都能用 WASD 步行、按住 Shift 奔跑、拖动转头。用 V 或画面底部的视角按钮切换人称，G 返回鸟瞰，P 保存照片。手机使用左下摇杆移动、右侧拖动环顾，也可以点视角按钮切换人称。
- 靠近设备可按 E 或点击提示。在田间比较处理组、到池边检查声音和鱼群画面、沿温室水路检查回流，再到采后样本台对照原图与 Grad-CAM。在主控台选择执行或暂缓，最后签署记录。
- 池岸定量投喂机 FD–01 的本地面板可直接点开。对照两段摄食声像并完成模拟增氧后，可投放一份 12 克试料，观察颗粒入水和鱼群聚散。回看不会增加用量。田野手册的摄影点可直达投喂机和检修井，也可使用 `?photo=feeder` 或 `?photo=services` 分享位置。[查看设备与管线](https://trusted-garden.yance.me/design.html?lang=zh)
- M 打开田野手册，里面有地图、八个视点、设备入口、摄影机位、天气、画质、音量和声音字幕。G 切换步行与环绕，H 收起界面拍照。1920 × 1080 全屏浏览器使用 Photo 4K 档可导出 3840 × 2160 PNG。
- 首次界面跟随浏览器语言。手动选择、声音设置与巡检记录保存在当前浏览器，设备和田野笔记共读同一组记录。说明页独立加载，可在场景载入期间直接阅读。
- 兼容 `?view=pond&scenario=oxygen` 和 `?region=plotC`。设备深链使用 `?station=soil`、`crop`、`pond`、`aquaponics`、`vision`、`control` 或 `log`。可附加 `lang=zh` 或 `lang=en`。

## 场景与数据

Three.js / WebGL 2 渲染地平线、作物、水面与建筑。植被、湿木与泥土共享天气状态。水面按雨滴、鱼群、泵和岸线叠加不同扰动。Rapier 在固定时间步推进角色移动，落脚声按足下材质触发。Auto 档根据实际帧间隔调整内部渲染分辨率，材质从轻量预览渐进升级为 KTX2 细节贴图，可在手册中重试。弱设备可以单独访问四个文档页面。

灌溉、水质、鱼塘声像教学片段及资源代价使用模拟数据。鱼眼工作台使用 Ce Yan 的 MFED v2 三个采后样本，叠图由原作者的 FishFreshNetV1 权重离线计算。每张原图的来源、类别、校验值和可视化方法见[研究素材记录](public/research/provenance.json)。[原始数据集](https://data.mendeley.com/datasets/67nmx3mhwh/2) · [FishFreshNetV1](https://github.com/yance7/FishFreshNetV1)

清晨天空取自 Greg Zaal 的 CC0 全景 Spruit Sunrise。农场远山取自 Andreas Mischok 的 CC0 实拍全景 Alps Field，山口在游戏中有固定方位。中景田块和八种树冠随玩家移动产生视差，雨雾会遮住远坡，暮色会压低林冠与山谷的亮度。四个说明页的农场照片直接取自当前三维场景。[天空、山谷与取景来源](public/field-guide/sources.json) · [其他模型与材质来源](docs/hd-assets.md)

## 开发与验证

- `src/` 包含场景、物理、声音、设备屏幕、语言和巡检逻辑。`src/pages/` 是独立说明页的入口。
- `public/assets/` 存放模型及其外部材质。`public/research/` 和 `public/field-guide/` 存放科研样本、声像片段及文档图片。
- `tools/assets/` 生成可复现的 GLB。`v0.8/` 保留原版交付物和源模型。
- `tests/` 运行状态、资源和物理契约测试。`tools/verify-*.mjs` 在真实浏览器中检查交互、移动触控、音频、屏幕和资源恢复。`tools/benchmark-exploration.mjs` 测量实际渲染帧间隔。运行 `node tools/capture-exploration.mjs http://127.0.0.1:4173/ --guide-images` 可从本地生产预览重新生成摄影图。

[验证记录](docs/hd-verification.md) · [GitHub 仓库](https://github.com/yance7/trusted-garden)
