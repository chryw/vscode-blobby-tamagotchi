<p align="right">
  <strong>简体中文</strong> · <a href="blobby-tamagotchi.md">English</a>
</p>

# Blobby Tamagotchi 开发

本文介绍 Blobby 固件及其 VS Code 配套扩展。仓库工作流请见
[AI 开发指南](ai-guide.zh_CN.md)，固件验证请见
[构建与测试](engineering/build-and-test.zh_CN.md)。

## 仓库结构

| 路径 | 职责 |
| --- | --- |
| `main/` | Passport 应用：宠物状态、照料、菜单和设备 UI；为符合 ESP-IDF 布局要求，保留在仓库根目录 |
| `components/bsp/` | 可复用的显示、按键、音频、电池和板级支持 |
| `assets/` | 源美术、字体、音效和产品图片 |
| `tools/gen_blobby_*.py` | 生成固件精灵图和房间资源 |
| `vscode/bridge/` | VS Code 扩展、数据源和 Bridge 测试 |
| `vscode/canvas/` | Copilot canvas 游戏、本地预览和 canvas 检查 |
| `vscode/prototype/` | VS Code 配套体验的早期设计稿 |
| `tests/` | 固件 host tests 和模拟器场景 |

Passport 应用保留在仓库根目录，因为 ESP-IDF 要求 `main/` 和 `components/`
位于该处。VS Code 应用集中在 `vscode/`，并将 Bridge 与 canvas 分开。
两个版本共用 Blobby 的源美术和照料规则，但保存数据和运行环境彼此独立。
Bridge 将 VS Code 服务连接到 canvas；它不会控制或修改 VS Code 原生聊天宠物。

## VS Code 配套扩展

Copilot canvas 提供以房间为核心的电子宠物游戏。Bridge 可添加匹配的聊天背景、
环境面板、本地会话摘要、GitHub 任务与搜索、RSS/Atom Feed，以及可选天气。
GitHub 访问使用 VS Code 身份验证流程。天气使用 Open-Meteo，无需 API 密钥。
工作经验值为可选功能。

会话摘要只包含计数，不包含会话标题。宠物存档不保存工作详情。GitHub 任务
显示数据与宠物存档分开保存。连接设置和默认值见 `vscode/bridge/package.json`。

### 本地运行 canvas

在仓库根目录使用 Node.js 和已安装 Pillow 的 Python。先安装 Bridge 依赖，
再生成本地美术资源并启动预览：

```sh
npm --prefix vscode/bridge ci
python -B vscode/canvas/prepare.py
node vscode/canvas/preview.mjs
```

游戏地址：`http://127.0.0.1:4193/`；
Agents 面板布局：`http://127.0.0.1:4193/preview.html`；
房间背景设计预览：`http://127.0.0.1:4193/house.html`。
生成到 `vscode/canvas/.../game/assets/` 的美术资源是本地构建产物，不提交到仓库。

在 Code OSS 中，建议使用 `-InstalledBridge` 刷新现有的已登录窗口。
只有在没有合适窗口时才使用 `-OssRepo` 参数集；它需要来源配置文件的
user-data 和 shared-data 目录。两种方式都可通过
[`tools/review-blobby-oss.ps1`](../../tools/review-blobby-oss.ps1) 使用。

## Canvas 设计与行为

- 按工作流组织房间活动；房间划分应符合用户在相关活动间切换的方式。
- 房间对象负责自己的美术遮罩和矩形指针热区。只高亮实际绘制的对象，不高亮
  热区；Blobby 自由漫步的目标点应避开家具。
- 活动位置应固定并对应具体道具。选中房间对象后，行走速度应快于闲逛速度。
- 将各房间的日光美术与灯光层分开。关灯时应移除灯光，而不是用遮罩盖住光晕。
- 菜单状态和悬停行为共用列表渲染器。`vscode/canvas/checks/` 会检查交互、
  房间布局、文案和列表规范。
- 玩家可见术语应与 `vscode/canvas/checks/copy.mjs` 中的 `TERMS` 词汇表一致。

## 验证

在仓库根目录运行 Bridge 测试与 canvas 检查：

```sh
node --test vscode/bridge/*.test.cjs vscode/canvas/checks/*.mjs
```

运行 `./tools/validate.sh --static` 执行仓库检查和固件 host tests。
运行 `./tools/validate.sh --firmware` 执行 ESP-IDF 构建和合并镜像检查。
这两种命令都不代表完成了真机验证。设备验收请参阅
[硬件指南](../hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.zh_CN.md)。

VS Code 预览和固件模拟器仅用于开发。不要将其结果描述为 Passport 真机测试。
