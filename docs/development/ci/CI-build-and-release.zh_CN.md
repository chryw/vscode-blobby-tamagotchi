<p align="right">
  <strong>简体中文</strong> · <a href="CI-build-and-release.md">English</a>
</p>

# 自动构建与发布（CI / Build & Release）

本仓库提供一套基于 GitHub Actions 的自动构建与发布流水线：push 到 `feature/blobby-tamagotchi` 时生成可下载的固件 artifact，打 tag 时自动编译固件并发布 Release。

本文件与 `.github/workflows/build-firmware.yml` 一同维护，工作流行为变化时必须同步更新。

## 触发条件

- **push tag**：当向仓库推送 tag（如 `v1.0.0`、`v0.1.0-feature/xxx`）时触发自动构建，并在构建成功后自动创建 Release（带固件产物）。
- **push 到 `feature/blobby-tamagotchi`**：构建并上传 Actions artifact，不创建 Release。
- **workflow_dispatch**：可在 GitHub Actions 页面手动触发（用于调试/预发布验证）。

> push 到其它分支不会触发构建；只有 tag 会创建 Release。

## 流水线做了什么

1. **ccache 缓存恢复**：使用 `actions/cache` 缓存编译中间产物（`.ccache`），二次编译大幅提速。缓存 key 含 ref 与 commit SHA；缓存保留时间以仓库的 GitHub Actions 设置为准。
2. **编译与验证**（ESP-IDF 5.5.3 / esp32c3）：运行与本地相同的 `./tools/validate.sh --firmware`。脚本使用 `sdkconfig.defaults` 和 `partitions.csv` 构建固件，再执行 `idf.py merge-bin`。
3. **验证完整固件**：脚本按 `flash_args` 生成的实际偏移逐字节确认 bootloader、partition-table 和 app，确认使用 8 MB Flash，并检查当前配置的分区布局，最后输出 `build/FoloToy-AI-Passport-full.bin`，并复制一份相同的 `build/blobby-full.bin`。仓库默认偏移为 `0x0`、`0x8000` 和 `0x10000`；用户自定义分区表时可以改变 app 偏移。
4. **打包社区预览**：运行 `tools/package_blobby.py`，生成 `blobby-preview.zip`。
5. **上传 artifact**：每次成功构建都在 `blobby-firmware` artifact 中上传 `blobby-full.bin` 和 `blobby-preview.zip`。
6. **发布 tag**：tag 构建完成后，独立 release job 下载上述 artifact，并创建 GitHub Release。

构建 job 只有 `contents: read` 权限；仅 release job 在 tag 发布时获得 `contents: write`。所有 Action 均固定到完整 commit SHA，行尾注释保留对应发布版本，升级时需同时核对 SHA 与版本。

## 产物

- `blobby-full.bin`：合并后的完整固件，可直接烧录；与构建工具保留的 `FoloToy-AI-Passport-full.bin` 完全相同。
- `blobby-preview.zip`：社区上架素材，包含固件、标题、简介、快速上手、封面和四张展示图。

## 社区预览

上架素材全部来自仓库：标题与简介取自 README 开头，快速上手位于 `docs/development/release/blobby/how-to-play.en.txt`，封面和展示图由 `tools/gen_blobby_listing.py` 根据 `assets/images/blobby/listing/screens/` 中的模拟器截图生成。打包脚本会先核对固件与已验证档案一致。CI 不会授权或提交到社区。

Blobby 发布在中国站（`https://ai-passport.folotoy.cn`，作品 3829，中文商店文案），并同步到 Global 站（`https://ai-passport.folotoy.com`，作品 425，英文），设备兼容性为 `standard`。两个站点上的游戏界面均为英文。

1. 从 Release 下载 `blobby-preview.zip`（或本地运行 `./tools/validate.sh --firmware` 后再运行 `python3 -B tools/package_blobby.py`），查看封面和展示图是否反映当前应用。
2. 安装或更新[官方发布工具](https://ai-passport.folotoy.cn/skills/folotoy-ai-passport-publisher.zip)（1.16.0 及以上）。在中国站创作者中心为作品 3829 申请带海外同步的 **update** 授权，然后在本机兑换：`FOLOTOY_AI_PASSPORT_URL=https://ai-passport.folotoy.cn python3 publisher.py authorize --code-stdin --profile cn`。不要把授权码、令牌或发布配置放进 CI 或仓库。
3. 准备中英文更新说明后运行 `python3 -B tools/publish_blobby.py --changelog-zh-file notes.zh.txt --changelog-en-file notes.en.txt`。脚本会预览两个站点，检查授权、目标作品和 `standard` 兼容性，先上传中国站并确认同步，再上传 Global 英文版本。`--package` 指定下载的 ZIP，`--dry-run` 只预览不上传，`--publisher` 指定其他安装位置。
4. 待审核的版本会阻止下一次更新，请先等待审核。响应不明确时，先运行 `publisher.py projects --profile cn`（以及 `--profile com`）核对，不要为重试而新建作品。5. 审核通过后，在未登录的浏览器中打开 `https://apsimulator.folotoy.com/?play=425` 确认，再把链接加入 GitHub Release 说明。待审核的更新不会替换公开固件。

## 在线烧录

使用浏览器在本机完成写入与校验，固件不会上传服务器。打开 **在线刷机工具**：

`https://ai-passport.folotoy.cn/tools/web-flasher/`

步骤：连接设备（USB JTAG/serial debug unit）→ 选择本 Release 的合并固件 `blobby-full.bin` → 选择波特率（如 460800）→ 开始写入。目标是 8MB Flash 板卡，无需其它参数。

## Release 标题

当本仓库从同一棵源码树发布多个不同应用时，只有版本号看不出这个 Release 是哪个应用。给每个 tag 起一个
同时带版本与应用名的名字，并确保 Release 标题两者都显示。

- **Tag 命名约定**：按 `v<版本>-<应用名>` 小写连字符命名，例如 `v0.1.0-voice-keychain`、
  `v1.0.0-pocket-pomodoro`。`<应用名>` 是该 Release 构建的应用（见
  相对仓库根目录的 `docs/reference/<username>/<app-name>/` 档案命名）。多应用共享同一棵树时，只写版本号的 tag 会有歧义。
- **发布成功后，核对 Release 标题**：workflow 会把标题设为 tag 名，因此命名正确的 tag 本身就显示成
  `v0.1.0-voice-keychain`。若 tag 没带应用名，或标题一眼看不出是哪个应用，就编辑该 Release
  （GitHub：`Edit release`；GitLab：编辑 tag），让标题为 `<版本> <应用名>`，例如 `v0.1.0 Voice
  Keychain`。快速扫一遍 Release 列表，就能区分每个 Release 是哪个应用。
- **标题与 tag 保持一致**：用 `<版本>-<应用名>`，让应用名在 tag 列表和 Release 列表里都可见。不要只靠
  人类可读的正文承载应用名。

## 变更日志准备

普通功能、应用和文档 PR 不修改中英文变更日志。创建并推送发布 tag 前，发布负责人需要：

1. 确认上一版本，并检查此后已合并的 PR，以及对应的产品和应用权威文档。
2. 汇总用户可见功能、修复、兼容性变化和发布流程变化；忽略内部重构、CI 维护、拼写修复与生成文件刷新。
3. 同时更新 `docs/CHANGELOG.md` 和 `docs/CHANGELOG.zh_CN.md`，把本次发布条目放入
   `## <tag> - YYYY-MM-DD` 标题下，保留一个新的 `Unreleased` 章节，再提交发布准备变更。

现有 `Unreleased` 条目只作为待核对输入：必须与实际合并内容及目标版本核对，不能直接照搬。该发布准备
变更是共享变更日志的唯一写入方，并且必须包含在 tag 所指向的 commit 中。

## Release 说明

tag 触发的 Release 只有在合并固件与它的 Release 说明一起发布时才完整。发布 Release 后，要写一份
说明，向可能没读过仓库的用户解释这次构建。覆盖三块：

- **功能（What's new / 功能）**：本次 Release 相对上一版新增或变更的功能、行为或修复。面向用户，
  不是 commit 日志。
- **方法（How to build / 方法）**：运行 `./tools/validate.sh --firmware` 生成并校验合并固件，
  明确从 `0x0` 烧录的产物为 `blobby-full.bin`。单独执行 `idf.py build`
  仅做增量编译，不生成也不校验合并完整镜像，不能作为交付命令的替代。
- **使用（How to use / 使用）**：如何烧录（上方在线刷机工具），以及本次 Release 的关键交互或硬件
  要求。

用英文写 Release 说明（项目双语时再配一份简体中文），并在 GitHub/GitLab Release 上链接它们。
用户可见摘要以发布准备阶段的变更日志为依据，确保两者一致。

## 相关文件

- `.github/workflows/build-firmware.yml`：本流水线定义。
- 详见 `docs/hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.md`（硬件/烧录细节）。
