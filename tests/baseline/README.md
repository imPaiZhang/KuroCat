# 行为基准（Behaviour baseline · P1 / B0）

录下**原版引擎**（`src/catEngine.ts` 2D、`src/catEngine3d.ts` 3D、`dafeiyuRenderer`、`agentCompanion`）在固定输入下的完整行为，
P1 后续每一批重构（B1 时钟注入、B2 Facade、B3 Scene、B4 Brain …）都拿它做回归：

- **搬家批次**（B1–B4、B7 的 2D）：`npm run baseline:check` 必须 224/224 全部 identical。
- **改规则批次**（B5、B6）：允许差异，但每条差异要登记到 `baselines/ACCEPTED_DIFFS.md` 并经排长拍板，然后重录。

引擎源码一行没改；基准只新增 `tests/baseline/` 与 `baselines/`。

## 用法

```bash
npm ci
npx playwright install chromium        # 首次；Linux 还需 npx playwright install-deps chromium
npm run baseline:record                 # 构建 + 录全部 224 个单元 → baselines/
npm run baseline:check                  # 构建 + 重跑 + 与 baselines/ 逐位对比（失败时 exit 1）
npm run baseline:typecheck              # harness 的 tsc 检查
```

常用参数（record / check 都支持）：

| 参数 | 作用 |
|---|---|
| `--only REGEX` | 只跑匹配的单元，如 `--only '^2d/dafeiyu/'`、`--only 'S14'` |
| `--jobs N` | 并行页面数（默认 2） |
| `--resume` | 跳过输出目录里已有 `trace.json` 的单元（分段跑） |
| `--budget SEC` | 超过 SEC 秒不再开新单元，正常收尾（配合 `--resume` 分段） |
| `--skip-build` | 不重新构建 `dist-baseline/` |
| `--out DIR` | record 输出目录 / check 的候选目录（默认 `tests/baseline/out/check`） |
| check: `--against DIR` | 对比的基准目录（默认 `baselines/`） |
| check: `--compare-only DIR` | 不跑浏览器，直接比较两个已有目录 |

全分辨率 PNG 写到 `tests/baseline/out/full/`（git 忽略，可用 `BASELINE_FULL_DIR` 改位置）；check 失败时差异图写到 `tests/baseline/out/diff/`。

## 怎么做到确定性

| 非确定源 | 处理 |
|---|---|
| `performance.now()` | `harness/boot.ts` 在任何引擎模块求值之前替换成假时钟（起点 1000ms），只由 harness 推进 |
| `Date` / `new Date().getHours()` | 假 `Date`：白天场景固定 2026-01-05 14:00 Asia/Shanghai，`S01n` 固定 01:00（深夜犯困分支）；Playwright `timezoneId=Asia/Shanghai` |
| `Math.random` | mulberry32，种子 = 单元名（每个单元独立、可复现） |
| `setTimeout/setInterval/clear*` | 假定时器队列，按到期时间 + 创建顺序触发，触发时时钟拨到到期时刻 |
| `requestAnimationFrame` / 自适应分档帧率 | rAF 永不回调；harness 固定 60fps 直接调 `update(1/60, now)` + `render()`（2D）/ `update(1/60)`（3D）。2D 的 `computePacingTier(now)` 每帧记录但不影响 dt |
| 字段初始化取时间（`dafeiyuRenderer.ts:113 nextBlinkAt = performance.now()+Math.random()…`） | 因为 boot 先于引擎模块求值，字段初始化读到的已是假时钟/种子随机 |
| 大肥鱼精灵图异步解码 | 开跑前 `ensureSprites()` 并等待 4 张图解码完成 |
| 音频（`catAudio`，含异步解码 + `onYowlStart` 回调） | 全部方法替换成记录器，不碰 Web Audio；带回调的（老吴叫 `playTailFlick(true, cb)`）**同步**调用回调，等同“音频缓冲已就绪” |
| 字体 / DPR / GPU | DPR=1；2D 画布强制软件光栅（`--disable-accelerated-2d-canvas`）；3D 用 SwiftShader（`--use-angle=swiftshader`）；trace.meta 记录字体指纹（CJK/emoji/Latin 文本度量），字体变了 check 会直接报 |

3D 只在截图帧真正调用 `renderer.render()`；其余帧只做 `scene.updateMatrixWorld()` + `camera.updateMatrixWorld()`——这正是 three r187 `WebGLRenderer.render()` 对场景状态的全部副作用（WebGLRenderer.js:1667/1671），引擎状态与每帧渲染完全一致（已用 S13/S01 对照验证哈希不变），但速度快约 10 倍。

## 拆分之后怎么保持逐位一致（P1/B3 起）

B3 把 2D 的键盘/鼠标/触控板/数位板/手柄/气泡/布局状态从 `KuroCatEngine` 搬进了 `Scene2D`（`engine.scene2d`）。
每帧状态哈希原本是“引擎自有字段按声明顺序”的规范化 JSON，字段搬走后这个 JSON 就变了——哪怕数值一位没动。
所以 2D 采集改成 **legacy view**：`harness/legacyKeys.ts` 记下 B2 时引擎的字段顺序（从类字段声明生成，别手改），
`captureState` 按这个顺序逐个取值，引擎还持有就从引擎取，否则从 `scene2d`（以后还有 Brain…）取。
同样的键、同样的顺序、同样的值 → 同样的哈希；基准数据（`baselines/`）不动。搬走的字段若被改名或删掉，采集会直接抛错。
3D 的 desk 本来就在 `SKIP_KEYS` 里，Scene3D 适配器不影响采集。

B4a 又把 Brain 的状态字段（睡眠、生气、好奇、空闲小动作、拎起、晕、猫条相位、按键/尾巴占用表、光标与鼠标按键状态…）
搬进了 `Brain2D`（`engine.brain`）。做法相同：`parts` 变成 `[engine.scene2d, engine.brain]`；
10Hz 采样列（`asleep`、`idleAct.kind` 等旧路径）也按同样规则找根对象（`sampleRoot`），所以采样行也不变。
`privacyMode`、`tailKeyMode` 在引擎上保留 getter/setter，采集时因为不是引擎自有字段，会从 `brain` 取到同一个值。

## 每个单元产出（`baselines/<2d|3d>/<皮肤>/<场景>/`）

`trace.json`：
- `meta`：场景、布局、舞台尺寸、帧数、RNG 调用次数、定时器统计、Chromium/WebGL 渲染器、字体指纹
- `finalHash` + `hashes[]`：**每一帧**对引擎实例全部标量字段（含嵌套弹簧、爪子、尾巴、heldKeys、keyAnims、treat 相位…，约 280 个顶层字段）做规范化 JSON 后的 FNV-1a 64 链式哈希；每 6 帧（10Hz）存一个，方便定位第一处分叉
- `events[]`：事件时间线 —— 输入（`in.*`）、离散状态切换（`state.*`：asleep/isCross/idleAct/爪模式/尾巴占用/heldKeys …）、音效调用（`audio.*`）、回调（`cb.interactionSync/treatUpdate/deepSleep`）、AI 伴侣气泡 DOM 文本（`agent.bubble`）、心情摘要（`summary`）
- `samples[]`：10Hz 稀疏采样（只写变化的列，数值保留 1e-6）：睡眠/生气/好奇/摸头/挠下巴/boop/晕/拎/偷看/隐私/打字能量/小动作包络、左右爪模式与位置、尾巴、treat 相位、2D 帧率档位
- `checkpoints[]`：关键帧的**像素 SHA-256**（全分辨率 RGBA）

`sheet.webp`：关键帧缩略图拼图（仅供人看，不参与比较）。`baselines/manifest.json` 汇总每个单元的哈希与截图 SHA，以及录制时的 commit、`src/` 树哈希、Chromium/Playwright 版本。

## 覆盖矩阵

224 个单元 = 32 个场景 × (2D 4 个皮肤 + 3D 3 个皮肤)。

- 2D 皮肤：`black`（默认黑猫）、`ragdoll`（布偶，内置非自定义绘制）、`orange-tabby`（自定义皮肤路径 drawCustom*）、`dafeiyu`（大肥鱼）
- 3D 皮肤：`black`、`ragdoll`、`orange-tabby`（3D 没有大肥鱼）
- 皮肤配置取自 `website/src/builtinCats.ts`

| 场景 | 内容 | 行为编号 |
|---|---|---|
| S01-idle-60s | 无输入 60s（14:00） | 8, 22 |
| S01n-idle-night | 无输入 60s（01:00） | 8, 22 |
| S02-typing-{65-cat,65-viewer,98-cat,108-cat,macbook-cat} | 左手/右手/空格交替/长按 2s（含系统自动重复）/松开 | 1 |
| S03-tail-keys | smart/off/edge/custom；双手占满按第三键；连打后 Enter；停 300ms 再拍；鼠标忙+右手忙 | 2 |
| S04-mouse | 移动、左/右/中键、滚轮、按住不松 >10s（丢 MouseUp 兜底） | 3, 4 |
| S05-type-mouse | 鼠标忙窗口内/外（320ms、900ms、1.35s 三档两侧）打字 | 1, 3 |
| S06-trackpad | 触控板单指/双指触点序列 + 点击 | 5 |
| S07-tablet | 数位板按下拖动 | 6 |
| S08-gamepad | 摇杆/按钮/扳机/LB-RB/十字键 | 7 |
| S09-grumpy-wake | 自然入睡后突然按键（起床气） | 9, 10 |
| S10-key-mash | 180ms 内 5 键 ×3；10 CPS 持续 3s | 11 |
| S11-pet-head | 头部往返摸 → 停 → 等 6s | 12, 14 |
| S12-chin | 下巴区往返；applyRemotePet(chin/head) | 13 |
| S13-boop | applyRemoteTap(nose/body/head) | 15 |
| S14-tail-poke | 6s 内戳尾巴 3 次（老吴叫） | 16 |
| S15-curious | 220ms 内大幅移动光标 ×2 | 17 |
| S16-privacy | 打字中开隐私 → privacyTyping ×5 → 关 | 18 |
| S17-drag | 拎起 + 左右甩 + 松手（晕） | 19, 24 |
| S18-peek | 左贴边 / hover / 右贴边 / 从边拖出 / preview | 20 |
| S19-treat-auto | 猫条自动演示跑满一轮 | 21 |
| S19b-treat-esc | 手动指针挤压 → stopTreatMode（Esc） | 21 |
| S20-demos | doze/yawn/stretch/groom/knead/scruff/dizzy/boop/chin/tailPoke 各一次 | 22, 24 |
| S21-call-name | 叫名字：无名牌 / 有名牌 | 23 |
| S22-agent-status | AI 伴侣 working(autoType)/thinking/waiting/done/error/bubble/idle，双会话 | 25–29 |
| S23-agent-actions | happy/pet/wag/angry/boop/chin/dizzy/curious/sleep/wake/tail_pat | 30 |
| S24-emotions | applyPetInteraction 全部 emotion 别名（hotkey 来源） | 31, 32 |
| S25-accessories | 耳机开/关、游戏模式、项圈、名牌 | 33 |
| S26-overlays | 按键气泡开/关、鼠标徽章 | 34 |

场景定义在 `harness/scenarios.ts`（纯数据：时间戳 + 引擎公开 API 调用）。新增场景/皮肤后要重录（`npm run baseline:record -- --only ...`）并提交。

## 已知限制

- **只在同一环境下逐位一致**：同一台机器、同一 Chromium（Playwright 1.65.1 → Chromium 159.0.8154.6）、同一套字体。换机器/换 CPU 架构/换字体，2D 与 3D 像素都可能变（状态哈希大概率不变）。CI 上跑请固定容器镜像，并装 `fonts-noto-cjk`、`fonts-noto-color-emoji`。
- **DPR 只录了 1**；`--dpr 2` 可跑，但基准未录（体积翻倍）。
- **L2（官网整包冒烟）未做**：本批只做 L1 引擎直驱。
- 真实 Tauri 宿主层（全局钩子、穿透、隐私脉冲、游戏检测、OBS、Android）不在基准范围，仍按 `notes/p1-migration-steps.md §3` 手测。
- 3D 截图在本环境与 2D 一样逐位一致；check 对 3D 留了 ≤0.05% 像素差的容差通道（仅当本地有两次的全分辨率 PNG 时才会用到）。
