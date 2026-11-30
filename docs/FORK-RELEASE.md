# CyborgPet（AI 小灵宠）发布与更新说明

本仓库是 [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat)（MIT）的二次开发版。本文记录 fork 相对上游改了哪些"身份"参数，以及发版前需要仓库所有者手动完成的事。

## 与原版 KuroCat 共存的参数

| 项目 | 原版 KuroCat | CyborgPet |
| --- | --- | --- |
| 应用 ID（Tauri identifier / macOS bundle id / Android applicationId） | `com.kurocat.pet` | `com.cyborgpet.pet` |
| 可执行文件 / productName | `KuroCat` | `CyborgPet` |
| 设置与数据目录 | `kuro-cat-pet` | `cyborg-pet` |
| 本机 HTTP / MCP 端口 | 27420 | **31420** |
| OBS SSE 端口 | 27421 | **31421** |
| MCP 服务名（`mcpServers` 键） | `kurocat` | `cyborgpet` |
| Antigravity hooks 键 | `kurocat-companion` | `cyborgpet-companion` |
| Copilot hooks 文件 | `~/.copilot/hooks/kurocat.json` | `~/.copilot/hooks/cyborgpet.json` |
| OpenCode / DSH 插件 | `kurocat.js` / `dsh-kurocat` | `cyborgpet.js` / `dsh-cyborgpet` |
| Windows 单实例互斥体 / 自启动项 / 计划任务目录 | `KuroCat.*` | `CyborgPet.*` |
| Linux deb 包名 | `kuro-cat-pet`（麒麟版） | `cyborg-pet` |

启动时的 hook 自愈逻辑（`companion_hooks.rs`）只识别可执行文件名为 `CyborgPet` / `CyborgPet.exe` 的条目，不会删除或改写原版 KuroCat 写入的 hook。

内部标识（`KuroCatEngine`、`kuro-*` 事件名、Kotlin 包 `com.kurocat.pet`、文件名、`KUROCAT_*` 调试环境变量）保持不变，方便以后合并上游：

```bash
git fetch upstream
git merge upstream/main   # 冲突通常只出现在品牌字符串、端口、updater 常量
```

## 应用内更新

- 更新源：`https://github.com/imPaiZhang/KuroCat/releases/latest/download/latest.json`，失败时回退到 `https://api.github.com/repos/imPaiZhang/KuroCat/releases/latest`。仓库以后改名，GitHub 会自动重定向旧地址；改名后也可以把 `src-tauri/src/updater.rs` 顶部三个常量改成新名字。
- `latest.json` 由 CI 的 `publish-update-manifest` 任务生成并挂到同一个 Release，格式与 GitHub Release API 相同（`tag_name`、`html_url`、`body`、`assets[].name / browser_download_url / size / digest`）。客户端下载后先比对 `digest` 里的 SHA-256，再安装。
- `/releases/latest` 只认**已发布**的正式版。CI 只建草稿（draft），在 GitHub 网页上把草稿点"Publish release"之后，客户端才会看到新版本。
- 版本号：客户端用 `src-tauri/Cargo.toml` 的 `version`（fork 从 `0.1.0` 起，排长 2026-11-30 定）和 tag 比大小，只有更大的 tag 才算新版本。fork 自己的版本号如果要从小号重新开始（例如 `0.1.0`），需要同时改 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、`android/app/build.gradle.kts`，并且之后的 tag 一直往上涨。

## 发版步骤

1. 确认版本号（见上），提交到 `main`。
2. 打 tag 并推送：`git tag v0.1.0 && git push origin v0.1.0`（或在 Actions 里手动 `workflow_dispatch` 只出构建产物、不发布）。
3. 等 `Build Cross-Platform Release` 跑完，到 Releases 页检查草稿里的安装包和 `latest.json`。
4. 点 **Publish release**。

## 签名密钥（需要仓库所有者操作，不要把私钥提交进仓库）

### 现状

当前更新器不是 Tauri 官方 `tauri-plugin-updater`，而是上游自写的更新器（`src-tauri/src/updater.rs`）：通过 HTTPS 拉取 `latest.json`，按 SHA-256 校验安装包。因此**现在发版不需要 Tauri 更新签名密钥**。

### 以后切换到 Tauri 官方 updater 时（预留位置）

1. 在自己电脑上生成密钥（私钥只留在本机或密码管理器）：
   ```bash
   npm run tauri signer generate -- -w ~/.tauri/cyborgpet.key
   ```
2. 把输出的**公钥**填进 `src-tauri/tauri.conf.json`：
   ```json
   "plugins": { "updater": { "pubkey": "<公钥内容>", "endpoints": ["https://github.com/imPaiZhang/KuroCat/releases/latest/download/latest.json"] } }
   ```
   同时在 `bundle` 里加 `"createUpdaterArtifacts": true`。
3. 仓库 **Settings → Secrets and variables → Actions** 新建：
   - `TAURI_SIGNING_PRIVATE_KEY`：私钥文件内容
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：生成时设的密码
4. 在 `.github/workflows/release.yml` 的各个 `npm run tauri -- build` 步骤加上：
   ```yaml
   env:
     TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
     TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
   ```

### macOS 代码签名（可选，现在就能用）

不配置时 CI 用临时签名（ad hoc），用户每次升级都要重新授权"辅助功能 / 输入监控"。要避免，按 `scripts/macos-codesign.sh` 生成一套自签名证书，再加两个 Secrets：

- `MACOS_SIGNING_CERT_P12_BASE64`
- `MACOS_SIGNING_CERT_PASSWORD`

```bash
scripts/macos-codesign.sh create-cert /path/outside/repo/cyborgpet-signing
gh secret set MACOS_SIGNING_CERT_P12_BASE64 < /path/outside/repo/cyborgpet-signing/kurocat-signing.p12.base64
gh secret set MACOS_SIGNING_CERT_PASSWORD < /path/outside/repo/cyborgpet-signing/kurocat-signing.password
```

## 尚未改的部分

- `website/`、`scripts/generate-kurocat-subpages.mjs`、`scripts/postbuild-kurocat-seo.mjs`：原版官网 kurocat.org 的源码与 SEO 脚本，CyborgPet 暂无官网，保持原样。
- 图标、安装包侧边图（`src-tauri/icons/*`、`nsis-*.bmp`）和 `scripts/build-brand-assets.py`：仍是原版小黑猫美术，等新品牌视觉定稿后统一替换。
- Win7 绿包、Android APK 不在 CI 里构建（上游也是本地出包）。
