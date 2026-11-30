<div align="center">
  <img src="website/public/assets/kurocat-icon.png" alt="CyborgPet" width="84" height="84" />
  <h1>CyborgPet · AI 小灵宠</h1>
  <p>
    <strong>オープンソースの 3D / 2D 透過・最前面デスクトップタイピングペット &amp; AI コーディング相棒</strong>
  </p>

  <p>
    <a href="./README.md">🇨🇳 简体中文</a> &nbsp;·&nbsp;
    <a href="./README.en.md">🇺🇸 English</a> &nbsp;·&nbsp;
    <strong>🇯🇵 日本語</strong> &nbsp;·&nbsp;
    <a href="./README.ko.md">🇰🇷 한국어</a>
  </p>

  <p>
    <a href="https://github.com/imPaiZhang/KuroCat/releases/latest"><img src="https://img.shields.io/github/v/release/imPaiZhang/KuroCat?style=flat-square&color=38bdf8" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/qianyiai/KuroCat"><img src="https://img.shields.io/badge/Based%20on-qianyiai%2FKuroCat-818cf8?style=flat-square" alt="Based on qianyiai/KuroCat" /></a>
  </p>
</div>

> [!NOTE]
> **本プロジェクトは [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat)（MIT License）をもとにした派生版です。** 原作者 Qianyi（@qianyiai）とすべてのコントリビューターに感謝します。上流の [MIT LICENSE](LICENSE) と BigFish 素材の `src/assets/dafeiyu/LICENSE-MIT.txt` はそのまま保持しています。
>
> CyborgPet（中国語名「AI 小灵宠」）はオリジナルの KuroCat とは独立しており、同時にインストールできます：アプリ ID `com.cyborgpet.pet`、専用データフォルダ、ローカルポート MCP/HTTP `31420`・OBS `31421`、MCP サーバー名 `cyborgpet`、アプリ内更新は本リポジトリの GitHub Releases のみ。以下の機能紹介は上流ドキュメントを引き継いでおり、kurocat.org のデモ素材はオリジナル KuroCat のものです。

## 🎬 実機デモ

<table>
  <tr>
    <td align="center" width="52%" valign="top">
      <a href="https://kurocat.org/ja/#playground" target="_blank" rel="noopener">
        <img src="docs/wake-pet-demo-ja.webp" alt="KuroCat 3D 黒猫デモ（居眠り → 起床時の不機嫌 → なでなでゴロゴロ）" width="380" />
      </a>
      <br />
      <strong>🐈‍⬛ <a href="https://kurocat.org/ja/#playground">公式サイトで 3D リアルタイム体験（タイピング＆なでなで）→</a></strong>
      <br />
      <sub>
        居眠り → 起こされて不機嫌 → なでなでゴロゴロ ·
        <a href="https://kurocat.org/media/wake-pet-9s-ja.mp4">音声付き 9 秒 MP4</a>
      </sub>
    </td>
    <td align="center" width="48%" valign="top">
      <a href="https://kurocat.org/ja/#whale-demo" target="_blank" rel="noopener">
        <img src="docs/whale-demo-ja.webp" alt="KuroCat クジラ娘（大肥魚）14 秒デモ動画" width="272" />
      </a>
      <br />
      <strong>🐳 <a href="https://kurocat.org/ja/#whale-demo">クジラ娘 1080P 60fps デモ動画を見る →</a></strong>
      <br />
      <sub>
        マウス＋タイピング＋尻尾同時アクション · 照れ笑い · パスワード目隠し ·
        <a href="https://kurocat.org/media/whale-douyin-14s-ja.mp4">高速 MP4 ミラー</a>
      </sub>
    </td>
  </tr>
</table>

---

<a id="download"></a>

## 📥 ダウンロード

本リポジトリの [**GitHub Releases**](https://github.com/imPaiZhang/KuroCat/releases) から CyborgPet をダウンロードしてください：Windows `CyborgPet-<バージョン>-x64-setup.exe`、macOS `CyborgPet-v<バージョン>-macos-universal.dmg`、Linux `.deb` / `.AppImage`、銀河麒麟 V10 `.deb`。アプリ内の更新確認は本リポジトリ Releases の `latest.json` のみを参照します。

> オリジナル KuroCat の Quark ドライブ・kurocat.org ミラー・Homebrew Tap・インストールスクリプトはオリジナル版のみを配布しており、CyborgPet は含みません。リリース手順：[`docs/FORK-RELEASE.md`](docs/FORK-RELEASE.md)。

<details>
<summary>🪟 <b>Windows の注意点</b>：ブラウザ警告・SmartScreen・WebView2 不足</summary>

<br />

- **ブラウザの `.exe` 警告**（商用 EV コード署名証明書なしの無料オープンソース配布のため）：
  - **Edge**：ダウンロード項目にホバー → `···` → **保存** → 「削除」横の `▾` → **保持する**。
  - **Chrome**：`Ctrl + J` → **危険なファイルを保存** → **続行**。
  - **SmartScreen 青画面**：**詳細情報** → **実行**。
- **WebView2 不足（旧 Win10 / LTSC 等）**：Microsoft 公式 [`MicrosoftEdgeWebview2Setup.exe`](https://go.microsoft.com/fwlink/p/?LinkId=2124703) を管理者として実行してください。

</details>

<details>
<summary>🍎 <b>macOS 初回起動と権限設定</b>：隔離解除・アクセシビリティ＆入力監視</summary>

<br />

- **`.dmg` 手動導入で「開発元を確認できない / 壊れている」と表示された場合**（Homebrew 導入時は自動処理）：
  ```bash
  xattr -cr /Applications/CyborgPet.app && open /Applications/CyborgPet.app
  ```
- **グローバル入力の有効化**：「システム設定 → プライバシーとセキュリティ」で **アクセシビリティ** と **入力監視** の両方で `CyborgPet` をオンにしてください（Karabiner-Elements 互換）。

</details>

<details>
<summary>🎮 <b>フルスクリーンゲーム・OBS 透過配信・アンチチート対策</b></summary>

<br />

- **ゲーム前面表示**：ボーダーレスウィンドウ／FSO 下でフォーカスを奪わず最前面表示（**クリック透過ロック** 推奨、`Alt` で一時移動）。管理者権限のゲームではトレイから **管理者として再起動** してください。
- **OBS 透過ブラウザソース**：右クリック → **OBS 透過ソース URL をコピー**（`http://127.0.0.1:31421/obs`）でクロマキー不要の Alpha 透過表示に対応（**OBS のみ表示**＆パスワード目隠し同期）。
- **カーネル級アンチチート搭載ゲーム**：起動前にトレイから **監視を一時停止して非表示** を選ぶとフックを完全解除します。

</details>

<details>
<summary>🐧 <b>Linux 動作要件</b></summary>

<br />

- Ubuntu 22.04 ベースでビルドされており **`glibc >= 2.34`** が必要です。
- `.deb` は `libwebkit2gtk-4.1-0` と `libayatana-appindicator3-1` に依存；`.AppImage` は管理者権限なしで起動可能。
- X11 `XRecord` を動的ロード（root 不要）し、Wayland では `evdev` へ自動フォールバックします。

</details>

---

## ✨ 主な特徴

<table>
  <tr>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-108key.webp" alt="65% / 108 キー＆双方向視点" />
      <br /><sub>65% コンパクト / 108 フルサイズ × 猫視点 / 視聴者視点</sub>
    </td>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-mouse.webp" alt="マウス左右クリック独立ハイライト＆自動更新" />
      <br /><sub>マウス左／右クリック独立発光 ＋ アプリ内自動更新</sub>
    </td>
  </tr>
</table>

- **✨ 3D フィギュア / 2D クラシック切替**：GPU バッチ描画とゲーム中の 30 FPS 自動省電力、20%–150% 無段階ズーム、3D 首輪＆ゲーミングヘッドセット対応。
- **🤖 AI コーディング相棒連動**：**Claude Code / Codex / DeepSeek / Cursor / Antigravity** 等の状態をリアルタイム反映し、自動タイピングや完了通知を表示。
- **🎨 内蔵 7 スキン ＋ MCP で無限カスタム**：猫 6 種＋**🐳 クジラ娘（大肥魚）**。頭なでなで＆ 24.5Hz ゴロゴロ音対応。
- **⌨️ 65% / 108 キー双視点 ＋ 独立マウス**：フルサイズ切替・しっぽキー選択・左右中クリック独立発光・3D キーバブル表示。
- **🙈 OS レベルのパスワード保護**：Win / Mac のパスワード欄を自動検知し、キー内容を転送せず猫が目を閉じ（クジラ娘は両手で目隠し）キーを遮蔽。
- **🎥 OBS 透過オーバーレイ＆自動更新**：クロマキー不要の透過配信、マルチディスプレイ固定、SHA-256 検証付きワンクリック更新。

---

<a id="mcp"></a>

## 🤖 AI 相棒 &amp; MCP カスタマイズ


単体バイナリに **Stdio** とローカル **Streamable HTTP（`127.0.0.1:31420`）** の MCP サーバーを内蔵（Node.js / Python 不要）：

1. KuroCat を起動し、右クリック → **MCP 拡張を有効化** → **MCP 設定をコピー**。
2. **Claude Desktop / Cursor / Antigravity / Windsurf** に貼り付けて自然言語で指示：

> 💬 *「うちの三毛猫の写真を見て、KuroCat MCP で耳の形と模様を合わせた専用 3D ペットを作って切り替えて！」*  
> 💬 *「サイズを 85% にして、108 キー視聴者視点に切り替え、キーバブルをオフにして。」*

<details>
<summary>📋 <b>Stdio / HTTP 設定 JSON と内蔵 10 MCP ツール一覧を開く</b></summary>

<br />

```json
{
  "mcpServers": {
    "cyborgpet": {
      "url": "http://127.0.0.1:31420/mcp"
    }
  }
}
```

| ツール | 機能 |
| --- | --- |
| `list_cats` | 内蔵・カスタムスキン一覧と現在アクティブな猫を取得 |
| `get_cat_schema` | 模様・16 スポット座標・2D/3D 輪郭スキーマを取得 |
| `upsert_cat` | カスタム猫を作成・更新し 2D/3D に即座反映 |
| `patch_cat` | 既存または内蔵スキンを部分微調整 |
| `switch_cat` | ID 指定で即座にスキン切替 |
| `delete_cat` | カスタム猫を削除（または内蔵スキンをリセット） |
| `get_settings` / `update_settings` | ズーム・不透明度・配列・バブル・ゴロゴロ音・透過ロック等を変更 |
| `set_agent_status` | AI エージェント状態（思考／実装／実行／待機／エラー／完了）を同期 |
| `trigger_action` | なでなで・喜び・怒り・居眠りアクションを再生 |

</details>

---


<details>
<summary>🛠️ <b>開発者向け：ローカルビルド &amp; macOS リリース署名</b></summary>

<br />

```bash
git clone https://github.com/imPaiZhang/KuroCat.git
cd KuroCat
npm install
npm run tauri:dev
npm run tauri:build
```

</details>

## 📄 ライセンスと謝辞

[MIT License](LICENSE) のもとで完全無料・オープンソースとして公開しています。気に入っていただけたらぜひ ⭐ Star で応援してください！

- **🐳 大肥魚（クジラ娘）** 素材は MIT ライセンスの [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)（派生元 [QCYTSN/dsh-dafeiyu](https://github.com/QCYTSN/dsh-dafeiyu)）に基づいています（`src/assets/dafeiyu/LICENSE-MIT.txt`）。
- **コントリビューター**：[@XYZliang](https://github.com/XYZliang), [@CandySunPlus](https://github.com/CandySunPlus) (#51), [@Jack-GPT](https://github.com/Jack-GPT) (#47, #64), [@Mangome](https://github.com/Mangome) (#67, #68), [@Zyred9](https://github.com/Zyred9) (#42, #48), [@bj-wangxiaoxiao](https://github.com/bj-wangxiaoxiao) (#65, #93), [@hacksmo](https://github.com/hacksmo) (#45), [@LiMuhua](https://github.com/LiMuhua) (#75), [@wte-81](https://github.com/wte-81) (#56, #83, #111), [@Perfect9s](https://github.com/Perfect9s) (#86), [@oitsukiii](https://github.com/oitsukiii) (#123), [@hsm-lv](https://github.com/hsm-lv) (#141) の皆様に感謝いたします。

---

📩 **ビジネスのお問い合わせ**：[kevinhao999@gmail.com](mailto:kevinhao999@gmail.com)
