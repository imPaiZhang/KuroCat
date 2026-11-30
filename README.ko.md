<div align="center">
  <img src="website/public/assets/kurocat-icon.png" alt="CyborgPet" width="84" height="84" />
  <h1>CyborgPet · AI 小灵宠</h1>
  <p>
    <strong>오픈소스 3D / 2D 투명·항상 위 데스크톱 타이핑 펫 &amp; AI 코딩 동반자</strong>
  </p>

  <p>
    <a href="./README.md">🇨🇳 简体中文</a> &nbsp;·&nbsp;
    <a href="./README.en.md">🇺🇸 English</a> &nbsp;·&nbsp;
    <a href="./README.ja.md">🇯🇵 日本語</a> &nbsp;·&nbsp;
    <strong>🇰🇷 한국어</strong>
  </p>

  <p>
    <a href="https://github.com/imPaiZhang/KuroCat/releases/latest"><img src="https://img.shields.io/github/v/release/imPaiZhang/KuroCat?style=flat-square&color=38bdf8" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/qianyiai/KuroCat"><img src="https://img.shields.io/badge/Based%20on-qianyiai%2FKuroCat-818cf8?style=flat-square" alt="Based on qianyiai/KuroCat" /></a>
  </p>
</div>

> [!NOTE]
> **이 프로젝트는 [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat)(MIT License)을 기반으로 한 2차 개발판입니다.** 원작자 Qianyi(@qianyiai)와 모든 기여자에게 감사드립니다. 상위 프로젝트의 [MIT LICENSE](LICENSE)와 BigFish 소재 라이선스 `src/assets/dafeiyu/LICENSE-MIT.txt`는 그대로 유지합니다.
>
> CyborgPet(중국어 이름 「AI 小灵宠」)은 원본 KuroCat과 독립적이며 함께 설치할 수 있습니다: 앱 ID `com.cyborgpet.pet`, 별도 데이터 폴더, 로컬 포트 MCP/HTTP `31420`·OBS `31421`, MCP 서버 이름 `cyborgpet`, 앱 내 업데이트는 이 저장소의 GitHub Releases만 사용합니다. 아래 기능 소개는 상위 문서를 그대로 가져온 것이며 kurocat.org의 데모 자료는 원본 KuroCat의 것입니다.

## 🎬 실시간 데모

<table>
  <tr>
    <td align="center" width="52%" valign="top">
      <a href="https://kurocat.org/ko/#playground" target="_blank" rel="noopener">
        <img src="docs/wake-pet-demo-ko.webp" alt="KuroCat 3D 검은 고양이 데모 (낮잠 → 깨어나 투정 → 쓰다듬기 골골송)" width="380" />
      </a>
      <br />
      <strong>🐈‍⬛ <a href="https://kurocat.org/ko/#playground">공식 웹사이트에서 3D 실시간 체험하기 (타이핑 &amp; 쓰다듬기) →</a></strong>
      <br />
      <sub>
        낮잠 → 깨어나 투정 → 쓰다듬어 골골송 ·
        <a href="https://kurocat.org/media/wake-pet-9s-ko.mp4">사운드 포함 9초 MP4</a>
      </sub>
    </td>
    <td align="center" width="48%" valign="top">
      <a href="https://kurocat.org/ko/#whale-demo" target="_blank" rel="noopener">
        <img src="docs/whale-demo-ko.webp" alt="KuroCat 고래소녀(BigFish) 14초 데모 영상" width="272" />
      </a>
      <br />
      <strong>🐳 <a href="https://kurocat.org/ko/#whale-demo">고래소녀 1080P 60fps 데모 영상 보기 →</a></strong>
      <br />
      <sub>
        마우스 + 타이핑 + 꼬리 동시 입력 · 고속 미소 · 비밀번호 눈 가리기 ·
        <a href="https://kurocat.org/media/whale-douyin-14s-ko.mp4">고속 MP4 미러</a>
      </sub>
    </td>
  </tr>
</table>

---

<a id="download"></a>

## 📥 다운로드

이 저장소의 [**GitHub Releases**](https://github.com/imPaiZhang/KuroCat/releases)에서 CyborgPet을 내려받으세요: Windows `CyborgPet-<버전>-x64-setup.exe`, macOS `CyborgPet-v<버전>-macos-universal.dmg`, Linux `.deb` / `.AppImage`, Kylin V10 `.deb`. 앱 내 업데이트 확인은 이 저장소 Releases의 `latest.json`만 읽습니다.

> 원본 KuroCat의 Quark 드라이브, kurocat.org 미러, Homebrew Tap, 설치 스크립트는 원본 앱만 배포하며 CyborgPet은 포함하지 않습니다. 릴리스 절차: [`docs/FORK-RELEASE.md`](docs/FORK-RELEASE.md).

<details>
<summary>🪟 <b>Windows 안내</b>: 브라우저 경고 · SmartScreen · WebView2 누락</summary>

<br />

- **브라우저 `.exe` 경고** (상용 EV 코드 서명 없는 무료 오픈소스 빌드):
  - **Edge**: 다운로드 항목에 마우스 오버 → `···` → **유지** → `▾` → **계속 유지**.
  - **Chrome**: `Ctrl + J` → **위험한 파일 보관** → **계속**.
  - **Windows SmartScreen**: **추가 정보** → **실행**.
- **WebView2 누락 (구형 Win10 / LTSC)**: Microsoft 공식 [`MicrosoftEdgeWebview2Setup.exe`](https://go.microsoft.com/fwlink/p/?LinkId=2124703)를 관리자 권한으로 설치하세요.

</details>

<details>
<summary>🍎 <b>macOS 첫 실행 및 권한 설정</b>: 격리 해제 · 손쉬운 사용 &amp; 입력 모니터링</summary>

<br />

- **`.dmg` 수동 설치 시 "개발자를 확인할 수 없음 / 손상됨" 경고** (Homebrew 설치 시 자동 처리):
  ```bash
  xattr -cr /Applications/CyborgPet.app && open /Applications/CyborgPet.app
  ```
- **전역 키보드·마우스 반응**: **시스템 설정 → 개인정보 보호 및 보안**에서 **손쉬운 사용**과 **입력 모니터링** 모두에서 `CyborgPet`을 활성화하세요 (Karabiner-Elements 호환).

</details>

<details>
<summary>🎮 <b>게임 전체화면 · OBS 투명 방송 소스 · 안티치트 안전 모드</b></summary>

<br />

- **게임 위 항상 표시**: 창 모드/테두리 없는 전체화면에서 포커스를 뺏지 않고 최상단 유지 (**클릭 투과 잠금** 권장, `Alt`로 임시 이동). 관리자 권한 게임은 트레이에서 **관리자 권한으로 재시작**하세요.
- **OBS 투명 브라우저 소스**: 우클릭 → **OBS 투명 소스 URL 복사** (`http://127.0.0.1:31421/obs`)로 크로마키 없는 네이티브 Alpha 투명 채널 지원 (**OBS 전용 모드** 및 비밀번호 보호 연동).
- **커널 안티치트 게임** (발로란트 등): 실행 전 트레이에서 **감시 일시 중지 및 숨기기**를 선택하면 입력 훅이 완전히 해제됩니다.

</details>

<details>
<summary>🐧 <b>Linux 요구 사항</b></summary>

<br />

- Ubuntu 22.04 기준 빌드로 **`glibc >= 2.34`**가 필요합니다.
- `.deb` 패키지는 `libwebkit2gtk-4.1-0` 및 `libayatana-appindicator3-1` 필요; `.AppImage`는 관리자 권한 없이 실행 가능합니다.
- 루트 없이 X11 `XRecord` 전역 입력을 동적 로드하며, Wayland에서는 `evdev`로 자동 폴백합니다.

</details>

---

## ✨ 핵심 기능

<table>
  <tr>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-108key.webp" alt="65% / 108키 양방향 시점" />
      <br /><sub>65% 컴팩트 / 108 풀사이즈 × 고양이 시점 / 시청자 시점</sub>
    </td>
    <td align="center" width="50%">
      <img src="website/public/assets/showcase-mouse.webp" alt="마우스 좌우 클릭 독립 강조 및 자동 업데이트" />
      <br /><sub>마우스 좌 / 우 독립 하이라이트 + 앱 내 자동 업데이트</sub>
    </td>
  </tr>
</table>

- **✨ 3D 피규어 / 2D 클래식 듀얼 엔진**: GPU 배칭 렌더링, 게임 시 30 FPS 자동 절전, 20%–150% 자유 크기 조절, 3D 목줄 및 게이밍 헤드셋 지원.
- **🤖 AI 코딩 동반자 연동**: **Claude Code, Codex, DeepSeek, Cursor, Antigravity** 등의 상태를 실시간 반영하여 자동 타이핑 및 완료 알림 제공.
- **🎨 기본 스킨 7종 + MCP AI 커스텀**: 고양이 6종 + **🐳 고래소녀(BigFish)** 내장, 쓰다듬기 및 24.5Hz 골골송 지원.
- **⌨️ 65% / 108키 양방향 시점 + 독립 마우스**: 풀사이즈 전환, 커스텀 꼬리 타건, 좌/우/휠 클릭 개별 색상 강조, 3D 키 버블 표시.
- **🙈 OS 수준 비밀번호 보호**: Win / Mac 비밀번호 입력란을 자동 감지해 키 입력을 전달하지 않고 고양이가 눈을 감습니다(고래소녀는 양손으로 눈 가림).
- **🎥 OBS 투명 오버레이 &amp; 자동 업데이트**: 크로마키 없는 Alpha 투명 방송 소스, 다중 모니터 고정, SHA-256 검증 원클릭 업데이트.

---

<a id="mcp"></a>

## 🤖 AI 동반자 &amp; MCP 커스텀 스튜디오


단일 실행 파일에 **Stdio** 및 로컬 **Streamable HTTP (`127.0.0.1:31420`)** MCP 서버가 기본 내장되어 있습니다 (Node.js / Python 불필요):

1. KuroCat 실행 후 우클릭 → **MCP 확장 켜기** → **MCP 설정 복사**.
2. **Claude Desktop / Cursor / Antigravity / Windsurf**에 붙여넣고 자연어로 요청하세요:

> 💬 *"우리 집 삼색 고양이 사진이야. KuroCat MCP로 귀 모양과 무늬까지 맞춘 3D 데스크톱 펫을 만들어 바로 전환해 줘!"*  
> 💬 *"크기를 85%로 조정하고 108키 시청자 시점으로 바꾼 뒤 키 버블을 꺼 줘."*

<details>
<summary>📋 <b>Stdio / HTTP 설정 JSON 및 내장 10개 MCP 도구 목록 보기</b></summary>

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

| 도구 | 설명 |
| --- | --- |
| `list_cats` | 모든 기본·커스텀 스킨 및 현재 활성 캐릭터 조회 |
| `get_cat_schema` | 전체 털 무늬, 16개 반점 좌표 및 2D/3D 윤곽 스키마 조회 |
| `upsert_cat` | 커스텀 고양이 생성·수정 및 2D/3D 실시간 반영 |
| `patch_cat` | 기존 또는 기본 스킨 부분 미세 조정 |
| `switch_cat` | ID로 데스크톱 캐릭터 즉시 전환 |
| `delete_cat` | 커스텀 고양이 삭제 (또는 기본 스킨 초기화) |
| `get_settings` / `update_settings` | 크기, 투명도, 키보드 배열, 버블, 골골송, 클릭 투과, 자동 실행 설정 변경 |
| `set_agent_status` | AI 코딩 에이전트 상태 (생각/코딩/명령 실행/대기/오류/완료) 동기화 |
| `trigger_action` | 쓰다듬기·기쁨·화남·낮잠 등 인터랙션 애니메이션 실행 |

</details>

---


<details>
<summary>🛠️ <b>개발자 가이드: 로컬 소스 빌드 &amp; macOS 릴리스 서명</b></summary>

<br />

```bash
git clone https://github.com/imPaiZhang/KuroCat.git
cd KuroCat
npm install
npm run tauri:dev
npm run tauri:build
```

</details>

## 📄 라이선스 및 감사

[MIT License](LICENSE)로 완전 무료·오픈소스 배포됩니다. 작업이나 방송에 즐거움을 더했다면 ⭐ Star로 응원해 주세요!

- **🐳 고래소녀 (BigFish)** 리소스는 MIT 라이선스 프로젝트 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) ([QCYTSN/dsh-dafeiyu](https://github.com/QCYTSN/dsh-dafeiyu) 파생)을 기반으로 제작되었습니다 (`src/assets/dafeiyu/LICENSE-MIT.txt`).
- **기여자**: [@XYZliang](https://github.com/XYZliang), [@CandySunPlus](https://github.com/CandySunPlus) (#51), [@Jack-GPT](https://github.com/Jack-GPT) (#47, #64), [@Mangome](https://github.com/Mangome) (#67, #68), [@Zyred9](https://github.com/Zyred9) (#42, #48), [@bj-wangxiaoxiao](https://github.com/bj-wangxiaoxiao) (#65, #93), [@hacksmo](https://github.com/hacksmo) (#45), [@LiMuhua](https://github.com/LiMuhua) (#75), [@wte-81](https://github.com/wte-81) (#56, #83, #111), [@Perfect9s](https://github.com/Perfect9s) (#86), [@oitsukiii](https://github.com/oitsukiii) (#123), [@hsm-lv](https://github.com/hsm-lv) (#141) 님께 감사드립니다.

---

📩 **비즈니스 문의**: [kevinhao999@gmail.com](mailto:kevinhao999@gmail.com)
