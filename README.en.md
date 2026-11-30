<div align="center">
  <img src="website/public/assets/kurocat-icon.png" alt="CyborgPet" width="84" height="84" />
  <h1>CyborgPet · AI 小灵宠</h1>
  <p>
    <strong>Open-source 3D / 2D transparent always-on-top desktop typing pet &amp; AI coding companion</strong>
  </p>

  <p>
    <a href="./README.md">🇨🇳 简体中文</a> &nbsp;·&nbsp;
    <strong>🇺🇸 English</strong> &nbsp;·&nbsp;
    <a href="./README.ja.md">🇯🇵 日本語</a> &nbsp;·&nbsp;
    <a href="./README.ko.md">🇰🇷 한국어</a>
  </p>

  <p>
    <a href="https://github.com/imPaiZhang/KuroCat/releases/latest"><img src="https://img.shields.io/github/v/release/imPaiZhang/KuroCat?style=flat-square&color=38bdf8" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/qianyiai/KuroCat"><img src="https://img.shields.io/badge/Based%20on-qianyiai%2FKuroCat-818cf8?style=flat-square" alt="Based on qianyiai/KuroCat" /></a>
  </p>
</div>

> [!NOTE]
> **This project is a derivative of [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat) (MIT License).** Thanks to the original author Qianyi (@qianyiai) and all contributors. The upstream [MIT LICENSE](LICENSE) and the BigFish asset license `src/assets/dafeiyu/LICENSE-MIT.txt` are kept unchanged.
>
> CyborgPet (Chinese name "AI 小灵宠") is independent from the original KuroCat and can be installed side by side: app id `com.cyborgpet.pet`, its own data directory, local ports MCP/HTTP `31420` and OBS `31421`, MCP server name `cyborgpet`, and in-app updates only from this repository's GitHub Releases. Feature sections below are carried over from the upstream docs; demo media linked on kurocat.org belongs to the original KuroCat.

## 🎬 Live Demos

<table>
  <tr>
    <td align="center" width="52%" valign="top">
      <a href="https://kurocat.org/en/#playground" target="_blank" rel="noopener">
        <img src="docs/wake-pet-demo-en.webp" alt="KuroCat 3D Black Cat Demo: Sleep, Wake-Up Anger, and Head-Pat Purring" width="380" />
      </a>
      <br />
      <strong>🐈‍⬛ <a href="https://kurocat.org/en/#playground">Try the Live 3D Web Playground (type &amp; pet) →</a></strong>
      <br />
      <sub>
        Sleep → Wake-up grump → Head-pat purr ·
        <a href="https://kurocat.org/media/wake-pet-9s-en.mp4">9s MP4 with Audio</a>
      </sub>
    </td>
    <td align="center" width="48%" valign="top">
      <a href="https://kurocat.org/en/#whale-demo" target="_blank" rel="noopener">
        <img src="docs/whale-demo-en.webp" alt="KuroCat BigFish Whale-Girl 14s Demo" width="272" />
      </a>
      <br />
      <strong>🐳 <a href="https://kurocat.org/en/#whale-demo">Watch 1080P 60fps BigFish Video →</a></strong>
      <br />
      <sub>
        Mouse + typing + whale-tail patting · blush smile · password cover ·
        <a href="https://kurocat.org/media/whale-douyin-14s-en.mp4">Direct MP4</a>
      </sub>
    </td>
  </tr>
</table>

---

<a id="download"></a>

## 📥 Download

Get CyborgPet from this repository's [**GitHub Releases**](https://github.com/imPaiZhang/KuroCat/releases): Windows `CyborgPet-<version>-x64-setup.exe`, macOS `CyborgPet-v<version>-macos-universal.dmg`, Linux `.deb` / `.AppImage`, KylinOS V10 `.deb`. The in-app update check only reads `latest.json` from this repository's Releases.

> The Quark Drive folder, kurocat.org mirror, Homebrew tap and install script of the original KuroCat distribute the original app only, not CyborgPet. Release steps: [`docs/FORK-RELEASE.md`](docs/FORK-RELEASE.md).

<details>
<summary>🪟 <b>Windows Notes</b>: SmartScreen / Browser Download Warning · Missing WebView2</summary>

<br />

- **Browser `.exe` warning** (open-source build without a commercial EV code-signing certificate; full source is public):
  - **Edge**: Hover the download → click `···` → **Keep** → click the arrow `▾` next to Delete → **Keep anyway**.
  - **Chrome**: Press `Ctrl + J` → **Keep dangerous file** → **Keep anyway**.
  - **Windows SmartScreen**: Click **More info** → **Run anyway**.
- **Missing WebView2 on older Win10 / LTSC**: Install Microsoft's 1.8 MB bootstrapper [`MicrosoftEdgeWebview2Setup.exe`](https://go.microsoft.com/fwlink/p/?LinkId=2124703) as Administrator.
- **Win7 SP1 Portable**: Extract all files and keep `CyborgPet.exe` alongside `WebView2Runtime` (native per-pixel alpha transparency with or without Aero).

</details>

<details>
<summary>🍎 <b>macOS First-Run &amp; Permissions</b>: Quarantine Clear · Accessibility &amp; Input Monitoring</summary>

<br />

- **Manual `.dmg` install shows "unverified developer" or "damaged"**: Run once in Terminal (Homebrew handles this automatically):
  ```bash
  xattr -cr /Applications/CyborgPet.app && open /Applications/CyborgPet.app
  ```
- **Global keyboard &amp; mouse reactions**: Enable `CyborgPet` under **System Settings → Privacy &amp; Security** in both **Accessibility** and **Input Monitoring** (compatible with Karabiner-Elements; if permissions stall after an overwrite update, remove with `-` and re-add with `+`).
- **macOS Stdio MCP binary**: `/Applications/CyborgPet.app/Contents/MacOS/CyborgPet` with arg `--mcp`.

</details>

<details>
<summary>🎮 <b>Fullscreen Games · OBS Transparent Overlay · Anti-Cheat Safe Mode</b></summary>

<br />

- **Fullscreen games**: Persistent non-focus-stealing topmost guard works under Win10/11 FSO &amp; Borderless Windowed (enable **Click-Through Lock**, hold `Alt` to drag). For elevated games, right-click tray → **Restart as Administrator**.
- **OBS Transparent Browser Source**: Right-click pet or tray → **Copy OBS Overlay URL** (`http://127.0.0.1:31421/obs`) for native Alpha transparency without chroma key, with **OBS-Only Mode** and synced password privacy masking.
- **Kernel Anti-Cheat games** (Valorant, Delta Force, etc.): Right-click tray → **Pause &amp; Hide (Anti-Cheat Safe Mode)** to fully unload input hooks before launching.

</details>

<details>
<summary>🐧 <b>Linux System Requirements</b></summary>

<br />

- Built on Ubuntu 22.04 baseline; requires **`glibc >= 2.34`** (Ubuntu 22.04+, Debian 12+, KylinOS V11+).
- `.deb` requires `libwebkit2gtk-4.1-0` and `libayatana-appindicator3-1`; `.AppImage` runs without root.
- Dynamically loads X11 `XRecord` (rootless global hooks) with automatic Wayland `evdev` fallback.

</details>

---

## ✨ Highlights

<table>
  <tr>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-108key.webp" alt="65% Compact and 108-Key Full-Size Dual Perspective" />
      <br /><sub>65% Compact / 108-Key Full-Size × Cat View &amp; Viewer View</sub>
    </td>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-mouse.webp" alt="Independent L/R Mouse Highlights and Auto-Updater" />
      <br /><sub>Independent L / R Mouse Highlights + In-App Auto-Updater</sub>
    </td>
  </tr>
</table>

- **✨ 3D Figurine / 2D Classic Dual Engine**: GPU-instanced keycaps, automatic 30 FPS power-saving during games, 20%–150% smooth scaling, 3D collar bell &amp; auto-gaming headphones.
- **🤖 AI Coding Companion**: Real-time reactions for **Claude Code, Codex, DeepSeek, Doubao, WorkBuddy, Cursor &amp; Antigravity** — auto-typing, tail-Enter on commands, and status notifications.
- **🎨 7 Built-in Skins + MCP AI Studio**: 6 hand-crafted cats + **🐳 BigFish (whale-girl)** with head-petting and synthesized 24.5Hz Web Audio purring.
- **⌨️ 65% / 108-Key &amp; Independent Mouse**: Instant layout &amp; perspective flip, customizable tail-key patting, distinct Left/Right/Middle click colors, and floating 3D key bubbles.
- **🙈 OS-Level Password Privacy Guard**: Automatically detects Windows &amp; macOS password fields, blocks keystroke forwarding at the hook level, and makes the cat close its eyes (BigFish covers both eyes).
- **🎥 OBS Alpha Source &amp; Silent Upgrades**: Native transparent overlay, multi-monitor pinning, macOS fullscreen Space support, and SHA-256 verified auto-updates.

---

<a id="mcp"></a>

## 🤖 AI Companion &amp; MCP Cat Studio


KuroCat ships a zero-dependency **Stdio** and local **Streamable HTTP (`127.0.0.1:31420`)** MCP Server inside the single binary:

1. Launch KuroCat, right-click the pet → enable **MCP Extension** → click **Copy MCP Config** (or **Send to AI Auto-Setup**).
2. Paste into **Claude Desktop / Cursor / Antigravity / Windsurf / Cline** and prompt in natural language:

> 💬 *"Look at this photo of my calico cat — use KuroCat MCP to sculpt a matching 3D desktop pet with its ear shape and spots, then switch to it!"*  
> 💬 *"Scale KuroCat to 85%, switch to the 108-key viewer perspective, and hide floating key bubbles."*

<details>
<summary>📋 <b>Show Stdio / HTTP JSON Config &amp; All 10 Built-in MCP Tools</b></summary>

<br />

**Option A: Stdio (universal MCP client support)**
```json
{
  "mcpServers": {
    "cyborgpet": {
      "command": "C:\\Users\\<YOUR_USER>\\AppData\\Local\\CyborgPet\\CyborgPet.exe",
      "args": ["--mcp"]
    }
  }
}
```

**Option B: Local Streamable HTTP (while KuroCat is running)**
```json
{
  "mcpServers": {
    "cyborgpet": {
      "url": "http://127.0.0.1:31420/mcp"
    }
  }
}
```

| Tool | Description |
| --- | --- |
| `list_cats` | List all built-in and custom skins plus the active character |
| `get_cat_schema` | Fetch full fur patterns, 16-spot coordinates &amp; 2D/3D contour parameters |
| `upsert_cat` | Create or overwrite a custom cat with live 2D &amp; 3D hot-reload |
| `patch_cat` | Fine-tune an existing or built-in cat partially |
| `switch_cat` | Immediately switch the active desktop pet by ID |
| `delete_cat` | Remove a custom cat (or reset an overridden built-in skin) |
| `get_settings` / `update_settings` | Read or update scale, opacity, keyboard layout, bubbles, purring, click-through &amp; autostart |
| `set_agent_status` | Sync AI coding agent state (thinking, coding, running command, waiting, error, done) |
| `trigger_action` | Trigger interactive desktop animations (`pet`, `happy`, `angry`, `curious`, `sleep`, `wake`, `tail_pat`) |

Custom skins are stored in `%APPDATA%\cyborg-pet\cats.json` (Windows) or `~/Library/Application Support/cyborg-pet/cats.json` (macOS) with live hot-reload.

</details>

---


<details>
<summary>🛠️ <b>Developer Guide: Build from Source &amp; macOS Release Signing</b></summary>

<br />

Prerequisites: Windows 10/11 or macOS 11+, Node.js 18+, Rust (`cargo`).

```bash
git clone https://github.com/imPaiZhang/KuroCat.git
cd KuroCat
npm install
npm run tauri:dev      # Local hot-reload dev
npm run tauri:build    # Production release bundle
```

**macOS Release Signing (optional — preserves Accessibility permissions across updates)**:

```bash
scripts/macos-codesign.sh create-cert /path/outside/repo/cyborgpet-signing
gh secret set MACOS_SIGNING_CERT_P12_BASE64 < /path/outside/repo/cyborgpet-signing/kurocat-signing.p12.base64
gh secret set MACOS_SIGNING_CERT_PASSWORD < /path/outside/repo/cyborgpet-signing/kurocat-signing.password
```

</details>

## 📄 License &amp; Credits

Released under the [MIT License](LICENSE). Completely free and open source — if KuroCat brightens your coding or streaming setup, a ⭐ Star means a lot!

- **🐳 BigFish (Whale-Girl)** runtime assets are adapted from the MIT-licensed project [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) (derived from [QCYTSN/dsh-dafeiyu](https://github.com/QCYTSN/dsh-dafeiyu)); see `src/assets/dafeiyu/LICENSE-MIT.txt`.
- **Contributors**: Special thanks to [@XYZliang](https://github.com/XYZliang), [@CandySunPlus](https://github.com/CandySunPlus) (#51), [@Jack-GPT](https://github.com/Jack-GPT) (#47, #64), [@Mangome](https://github.com/Mangome) (#67, #68), [@Zyred9](https://github.com/Zyred9) (#42, #48), [@bj-wangxiaoxiao](https://github.com/bj-wangxiaoxiao) (#65, #93), [@hacksmo](https://github.com/hacksmo) (#45), [@LiMuhua](https://github.com/LiMuhua) (#75), [@wte-81](https://github.com/wte-81) (#56, #83, #111), [@Perfect9s](https://github.com/Perfect9s) (#86), [@oitsukiii](https://github.com/oitsukiii) (#123), and [@hsm-lv](https://github.com/hsm-lv) (#141).

---

📩 **Business Inquiries**: [kevinhao999@gmail.com](mailto:kevinhao999@gmail.com)
