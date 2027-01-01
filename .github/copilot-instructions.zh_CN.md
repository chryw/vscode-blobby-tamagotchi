<p align="right">
  <strong>简体中文</strong> · <a href="copilot-instructions.md">English</a>
</p>

# AI Agent 仓库指南

本文档包含仓库级规则和任务路由。请先阅读根目录的 `AGENTS.md`，它会指引你到这里。
根据下方路由表读取当前任务所需文档；不要默认加载所有 README。

<a id="required-ai-skills"></a>

## 必需的 AI 技能

本仓库的 AI 辅助开发必须具备以下五个技能：
`passport-develop`、`passport-setup`、`passport-build`、`passport-device-test` 和
`passport-debug`。维护源文件位于 `.github/skills/`。

开始开发前，AI 必须检查当前环境是否已安装并可使用全部五个技能。如有缺失，
AI 必须自行选择适合当前工具和环境的安装方式，完成安装并验证可用性。不要等用户
提出安装要求，也不要让用户选择方式或运行安装命令。没有强制要求使用特定脚本、
安装目录或 AI 客户端。

遵守环境的审批要求，并保留现有技能和用户配置。如果权限、冲突或平台限制导致无法
安装，应说明阻碍并只请求必要的用户操作；不得声称安装成功。具备全部五个技能并不
意味着每项任务都要加载或调用它们：只使用匹配的技能，并保留烧录、Git 写入和发布的
独立授权要求。

## 项目与安全基线

- 目标硬件：ESP32-C3、8 MB Flash、无 PSRAM、ESP-IDF 5.5.3。
- 默认分区表保持精简：NVS、PHY 数据和一个占据剩余 8 MB Flash 的 factory 应用。
  用户固件可以有意更改布局；应验证实际分区表，不要将产品专属分区变成模板的强制约定。
- 保留已有用户修改。开始时运行 `git status --short --branch`；绝不覆盖或清理无关文件。
- 烧录新固件不要求先备份设备现有固件，不得把 Flash 读回设为前置条件。这不保证用户数据
  一定保留，也不授权整片擦除。遵循[烧录与数据策略](../docs/development/engineering/firmware-layout.md#flashing-and-stored-data)。
- 硬件事实的优先级：产品规格与实测结果 → `components/bsp/include/bsp_pins.h` →
  BSP 头文件和实现 → 硬件指南 → README/演示代码。如果任务需要的硬件细节未在这些来源中
  定义，应询问用户，不要猜测。
- 可复用的板级逻辑属于 `components/bsp`；页面、状态机、动画和应用任务属于 `main`。
- 衍生应用必须重新设计并实现自己的 UI。禁止复用当前演示测试菜单、屏幕或视觉框架；
  仅重命名、换色或增加功能不算重新设计。BSP API 和非 UI 逻辑仍可复用。参阅
  [强制 UI 重设计规则](../docs/development/ai-guide.md#mandatory-ui-redesign-for-derivative-applications)。
- LVGL 不是线程安全的。LVGL 任务以外的代码访问 LVGL 对象时，必须持有 `bsp_lvgl_lock()`。
- 添加中文 UI 文本前，遵循[字体检查清单](../docs/development/engineering/coding-conventions.md#chinese-fonts-and-missing-glyphs)。
  默认 Montserrat 字体不含中文字形；UTF-8 和构建成功都不能证明屏幕可显示。需验证字形覆盖、
  控件字体选择和真机渲染。
- 按键回调必须保持非阻塞。音频、存储、网络等慢操作应放在工作任务中。
- 删除屏幕前，演示必须停止所有可能访问其 UI 的任务、定时器、回调和事件处理器。
- 可测试的状态机、协议、计时和布局计算应独立于 ESP-IDF/LVGL，并由 host tests 覆盖。
- 绝不提交凭证、设备 QR 秘密、私钥、个人数据或未脱敏日志。
- 根 README 之外的所有维护中 Markdown 文档，默认 `.md` 文件使用英文，并配套简体中文
  `.zh_CN.md` 文件。保持两种语言内容一致并互相链接。根目录的其它 Markdown（如 `AGENTS.md`）
  也遵循此规则。根 README 例外：`README.md` 可使用任意语言，也可同时存在多个
  `README.<tag>.md` 版本；若有多个版本，所有语言链接必须有效且互相对应。
- 根 README 的范围遵循分支模型。`main` 的 README 用于介绍其它分支上托管的应用；如果直接
  在 `main` 开发，则介绍 `main` 自身的功能。其它分支的根 README 只介绍该分支的应用，
  不得列出或宣传其它分支的应用。

## 按任务路由上下文

| 任务 | 编辑前阅读 |
| --- | --- |
| 任何代码修改 | `docs/development/ai-guide.md`、相关头文件及相邻实现 |
| 应用工作流或核心技能设置 | `.github/skills/README.md`；确认五个必需技能可用，只使用匹配技能 |
| 环境引导或缺少工具链 | `docs/development/engineering/environment-setup.md` |
| BSP、引脚、总线、显示、音频、电池 | `docs/hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.md`、`components/bsp/include/bsp_pins.h` |
| 演示或菜单 | `main/demo.h`、`main/main.c`、最近的 `main/demo_*.c` 实现 |
| 中文 UI 文本或字体 | `docs/development/engineering/lvgl-chinese-fonts.md`、应用字体资源、配置及控件样式 |
| Wi-Fi 连接或蓝牙配网 | `docs/development/engineering/wifi-provisioning.md`、其引用的 `demo/blufi-provisioning` 实现 |
| 构建、测试、依赖、分区 | `docs/development/engineering/build-and-test.md`、`docs/development/engineering/firmware-layout.md`、`sdkconfig.defaults`、`partitions.csv` |
| CI 或发布 | 对应的 `docs/development/ci/CI-*.md` 和 `.github/workflows/` 文件 |
| 项目完成 | `docs/development/release/project-completion.md`（之后使用 `issue-suggestions` 或 `experience-pr` 技能） |
| 文档 | `docs/contribution/doc-conventions.md`、`docs/README.md` |
| 提交或 PR | `docs/contribution/commit-and-pr.md` |

产品概览和文档索引见 `docs/README.md`。详细的 AI 开发工作流——上下文准备、事实来源优先级、
应用与 BSP 边界、运行时不变量、素材位置和交付格式——见 `docs/development/ai-guide.md`。
普通上游开发无需阅读 fork 专属工作流 `docs/fork-guide.md`。

## 必需验证与交付

迭代时运行最小相关检查，交付前运行完整门禁：

```bash
./tools/validate.sh --static    # 仓库检查 + host tests
./tools/validate.sh --firmware  # ESP-IDF 构建 + 合并镜像验证
./tools/validate.sh             # 完整门禁
```

完整门禁要求已激活 ESP-IDF 5.5.3 环境。不要把构建成功描述为真机验证。最终交付必须分别报告：

```text
Build: PASS / FAIL / NOT RUN
Host tests: PASS / FAIL / NOT RUN
Device tests: PASS / FAIL / NOT RUN
Unverified: remaining board, instrument, or user checks
```

每次完成用户要求的固件变更后，应主动询问是否要烧录测试，不要等到用户提出发布请求。
如果未检测到设备，询问用户是否可以开启设备，并用支持数据传输的 USB 线连接电脑。
遵循[真机测试交接流程](../docs/development/ai-guide.md#offer-on-device-testing)，烧录前取得授权；
检测到设备不代表获得同意。

仅在用户要求或当前工作流明确要求时创建提交或推送。普通功能、应用和文档 PR 不应修改
`docs/CHANGELOG.md` 或 `docs/CHANGELOG.zh_CN.md`；应在 PR 正文和权威文档中说明用户可见变化、
兼容性和发布流程影响。准备发布时，由发布维护者在创建 tag 前汇总两份变更日志中的已合并用户可见变化。

社区指南位于 `.github/CONTRIBUTING.md`、`.github/CODE_OF_CONDUCT.md`、
`.github/SECURITY.md` 和 `.github/SUPPORT.md`。
