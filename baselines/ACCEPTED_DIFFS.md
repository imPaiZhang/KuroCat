# ACCEPTED_DIFFS

## 状态总览

| 批次 | 条目 | 状态 |
|---|---|---|
| B5（拍板 6–14/16） | 78 单元（2D 3、3D 75），见下方 B5 记录 | **已于 B5r 吸收**（2026-11-30，拍板 17：排长批准重录） |
| B5r 新增场景 | S27-cross-tail-keys、S28-sleep-status × 7 皮肤 = 14 单元 | 新录入，无对照（拍板 21） |
| B5b（意图协议 v3 / port3d / 共用情绪核心 / 拍板 19） | 3D 90 单元（2D 0），条目 B5b-1…13，见文末「B5b」节 | **待排长审** |

### B5r 吸收记录（2026-11-30）

- 重录前对 main@39b082a 跑全量 check：224 单元 = 146 逐位一致 + 78 变化，变化集合与下方 B5 登记的 78 个单元**完全相同**（逐单元比对，多 0 少 0）。
- 重录代码：p1-b5r@f922ad0（`baselines/manifest.json` 的 recordedFrom），在 main 基础上只加了：官网 demo 好奇 3600→3500（拍板 22，不进基准）、2D getSleepStatus（只读查询）、harness `probe` 操作与 `embedded` 场景选项、两个新场景。原有 224 单元的新录结果与 main@39b082a 在同一环境下的运行结果逐位一致（状态哈希、事件、采样、截图 SHA、meta）。
- 重录后对新基准全量 check：238/238 逐位一致。
- 基准矩阵 224 → 238（34 场景 × 7 皮肤）。
- 环境：Chromium 159.0.8154.6 / Playwright 1.65.1，字体指纹 212e423719b4d21f（沙盒重置后要去掉 install-deps 带进来的 wqy-zenhei、liberation、ipafont、unifont、tlwg、freefont，否则字体指纹或 3D 猫条标签像素会变）。

---

# B5 记录 — P1 / B5（已于 B5r 吸收；以下为原登记，保留备查）

分支 `p1-b5`。对比对象：`baselines/`（main@190dda2 录制，B0–B4c 期间逐位不变）。候选构建：`dist-baseline/assets/index-C5BOv1UT.js`（PR 最终源码）。
方法：每条规则单独提交、单独跑相关段落；"首个分叉"按**增量**计算——拿该规则提交前一次的运行结果当对照（`r7`→`r6`→`r8`→`r11`→`r9` 依次），所以每个分叉都对得上具体规则。基准分段顺序跑，从不并行。
判定口径：状态哈希链、事件时间线、10Hz 采样、检查点像素 SHA 任一不同即算“变化”。

## 汇总

| 维度 | 单元数 | 逐位一致 | 变化（均已登记） |
|---|---|---|---|
| 2D | 128 | 125 | 3 |
| 3D | 96 | 21 | 75 |
| 合计 | 224 | 146 | 78 |

零差异的规则（基准里看不到变化，原因见末节“覆盖缺口”）：拍板 10、12、13、14/16。

## 2D（4 个皮肤：black / ragdoll / orange-tabby / dafeiyu）

| 场景 | 皮肤单元 | 规则（增量首个分叉 t） | 相对原基准首个分叉 | 原因 |
|---|---|---|---|---|
| S23-agent-actions | 2d/black, 2d/ragdoll, 2d/orange-tabby | 拍板11 @6700ms | 6700ms | wag 步骤（t≈6.7 s）开始甩尾，原来无动作；2d/dafeiyu 不变 |

2D 其余 125 个单元逐位一致，含 dafeiyu 全部 32 个单元（大肥鱼原样复刻：wag 对它仍是空操作，生气/睡觉未动）。

## 3D（3 个皮肤：black / ragdoll / orange-tabby）

| 场景 | 皮肤单元 | 规则（增量首个分叉 t） | 相对原基准首个分叉 | 原因 |
|---|---|---|---|---|
| S01-idle-60s | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @400ms | 400ms | 启动后 1.35 s 鼠标忙窗口缩为 0.32 s，左爪提前离开鼠标 |
| S01n-idle-night | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @400ms | 400ms | 同 S01 |
| S02-typing-108-cat | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @300ms；拍板8 @3200ms | 300ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S02-typing-65-cat | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @300ms；拍板8 @3200ms | 300ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S02-typing-65-viewer | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @3000ms；拍板8 @3000ms | 3000ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S02-typing-98-cat | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @300ms；拍板8 @1400ms | 300ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S02-typing-macbook-cat | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @300ms；拍板8 @3200ms | 300ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S03-tail-keys | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @12100ms；拍板6 @200ms；拍板8 @4400ms | 200ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿；拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S04-mouse | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @2100ms | 2100ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿 |
| S05-type-mouse | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @1800ms；拍板6 @1600ms | 1600ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿；拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴 |
| S06-trackpad | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @2200ms | 2200ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿 |
| S07-tablet | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @2800ms；拍板6 @3000ms | 2800ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿；拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴 |
| S09-grumpy-wake | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @400ms | 400ms | 同 S01（开场鼠标忙窗口） |
| S10-key-mash | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @300ms；拍板8 @4800ms | 300ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |
| S11-pet-head | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板9 @300ms | 300ms | 摸头在第 2 次往返后才开始（≈1.13 s，原 ≈0.57 s） |
| S12-chin | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板9 @300ms | 300ms | 下巴区往返现被识别为挠下巴（旧 3D 识别成摸头） |
| S15-curious | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @900ms | 900ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿 |
| S16-privacy | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @200ms | 200ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴 |
| S18-peek | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板9 @2500ms | 2500ms | 仅状态哈希/事件变化（悬停贴边头部时旧识别器字段不再变动），10Hz 采样与全部截图逐位相同 |
| S20-demos | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板9 @28300ms | 28300ms | chin 演示（t≈28.3 s）改为能量衰减：挠下巴持续到被戳尾巴为止 |
| S22-agent-status | 3d/black | 拍板6 @1700ms；拍板9 @10000ms | 1700ms | autoType 打字（拍板6/8）+ done→happy（拍板9） |
| S22-agent-status | 3d/ragdoll | 拍板6 @400ms；拍板8 @800ms；拍板9 @10000ms | 400ms | autoType 打字（拍板6/8）+ done→happy（拍板9） |
| S22-agent-status | 3d/orange-tabby | 拍板6 @400ms；拍板8 @900ms；拍板9 @10000ms | 400ms | autoType 打字（拍板6/8）+ done→happy（拍板9） |
| S23-agent-actions | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板11 @6700ms；拍板9 @300ms | 300ms | pet/happy（拍板9，t≈0.3 s）与 wag（拍板11，t≈6.7 s） |
| S24-emotions | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板9 @300ms | 300ms | happy/pet/chin/heart 别名改喂 2D 能量 |
| S25-accessories | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板6 @1800ms | 1800ms | 拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴 |
| S26-overlays | 3d/black, 3d/ragdoll, 3d/orange-tabby | 拍板7 @1900ms；拍板6 @200ms；拍板8 @3000ms | 200ms | 鼠标忙窗口 1.35 s→320 ms：启动/移鼠后左爪更早离开鼠标、更早回到键盘/趴姿；拍键改用 2D 规则：smart 模式不再"右缘键/空格/回车一律出尾巴"，只有双手占满、鼠标+右手忙、连打后 Enter 才出尾巴；分手改用 2D splitCol + 空格左右交替（原 k.x<0.05 归左爪、空格固定右爪） |

3D 逐位一致的场景（×3 皮肤 = 21 单元）：S08-gamepad, S13-boop, S14-tail-poke, S17-drag, S19-treat-auto, S19b-treat-esc, S21-call-name。

## 规则 → 影响面（3D 增量）

| 拍板 | 提交 | 3D 变化单元 | 2D 变化单元 |
|---|---|---|---|
| 12 好奇默认 3500ms | 7e9a763 | 0（没有场景用默认时长） | 0 |
| 10 托管入睡 20s 报告 | f70f487 | 0（harness 不采样 getSleepStatus） | 0 |
| 14/16 peek 对外参数夹 1.0 | d5c2f31 | 0（3D 所有阈值 ≤0.99） | 0 |
| 7 鼠标忙 320ms | ed91fe7 | 30：S01, S01n, S03, S04, S05, S06, S07, S09, S15, S26 | 0（常量化，数值不变） |
| 6 尾巴拍键 2D 规则 | eed0b83 | 39：S02×5, S03, S05, S07, S10, S16, S22, S25, S26 | 0 |
| 13 生气不出尾巴（共用） | 6728999 | 0（与 6 等价） | 0（见覆盖缺口） |
| 8 分手 splitCol + 空格交替 | bdf7c22 | 26：S02×5, S03, S10, S26（×3）+ S22（ragdoll、orange-tabby） | 0 |
| 11 wag | 00ece7c | 3：S23 | 3：S23（猫皮肤） |
| 9 摸头/挠下巴 2D 算法 | 013975d | 21：S11, S12, S18, S20, S22, S23, S24 | 0 |

harness 提交 4b3f96d（3D legacy 视图 + 退役字段槽位）在拍板 9 之前的引擎上验证过不改哈希（S01/S11/S12/S20/S26 ×3 = 15/15 与拍板 8 的运行一致）。

## 覆盖缺口（规则已落地，但现有场景看不到）

- 拍板 13（2D）：没有任何场景在“猫生气”且“2D 规则会选尾巴”的时刻按键。用一个探针构建（该情况直接抛错）跑了 2D/3D S03/S09/S10/S16/S22/S23/S24/S25/S26，0 次命中。要验证需新增场景（如 S10b：连打到生气后立刻回车/双手按住再按第三键），属于新增场景 + 重录。
- 拍板 10：getSleepStatus 只被宿主读取，harness 不采样。
- 拍板 12：所有调用方都显式传时长（AI 伴侣 3500、表情热键 3400…）；官网 demo 按钮显式传 3600（未改，见报告）。
- 拍板 14/16：2D 没有消费方读 BrainFrame.params.peek.amount；3D 的阈值都不受 >1.0 部分影响。
- 新增的 3D 规则状态（TypingMeter、SpacePawAlternation、WagState、PetRub）是类实例，按 harness 规则不进状态哈希；它们的效果（爪/尾/表情/事件）在哈希里。重录后建议把它们加进哈希。



---

# B5b 记录 — P1 / B5b（3D 接统一 Brain 第一段：意图协议 v3 + port3d + 共用情绪核心）— **待排长审**

分支 `p1-b5b`（叠在 p1-b5r@ddabafa 上）。对比对象：`baselines/`（B5r 重录，238 单元）。最终候选构建：`dist-baseline/assets/index-CFFDujk9.js`（p1-b5b 最终源码；最后一个文档提交不改 bundle）。
口径同 B5：状态哈希链、事件时间线、10Hz 采样、检查点像素 SHA 任一不同即“变化”。基准分段顺序跑；每条提交后跑相关段落做增量对比；情绪核心接入后跑 3D 全量，并用一个临时探针构建（3D 空闲间隔临时改回 4.2 s，未提交）把 B5b-1 和 B5b-10 分开。逐单元归因脚本：work/b5/attrib_b5b.py。
原则（拍板 18）：2D/3D 细节差异一律以 2D 为准；每条差异一个编号，全部**待排长审**，审过后一次重录。

## 汇总

| 维度 | 单元数 | 逐位一致 | 变化（均已登记） |
|---|---|---|---|
| 2D | 136 | 136 | 0 |
| 3D | 102 | 12 | 90 |
| 合计 | 238 | 148 | 90 |

3D 逐位一致的 12 个：black/S05-type-mouse, black/S06-trackpad, black/S14-tail-poke, black/S26-overlays, orange-tabby/S05-type-mouse, orange-tabby/S06-trackpad, orange-tabby/S14-tail-poke, orange-tabby/S26-overlays, ragdoll/S05-type-mouse, ragdoll/S06-trackpad, ragdoll/S14-tail-poke, ragdoll/S26-overlays。

## 条目

| 编号 | 内容（3D 原来 → 现在 = 2D） | 提交 | 3D 变化单元 | 状态 |
|---|---|---|---|---|
| B5b-1 | 空闲小动作间隔 dur + 3.2 + rng·**4.2** s → dur + 3.2 + rng·**4.4** s | 54f7750 | 57（从第一次随机小动作之后的下一次起分叉；探针构建证明其余部分与原 3D 逐位一致） | 待审 |
| B5b-2 | 好奇的触发、保持都要求“没在晕” → 不要求（2D） | 6be9469 | 3：S23 ×3（MCP curious 在 22.7 s 落在晕眩期内，现在会出好奇眼） | 待审 |
| B5b-3 | 特效抖动随机数次数：猫条爱心 2→4、落地灰尘 0→每团 1、喷嚏 每颗 1→2、挠下巴爱心 2→4（`FX_JITTER_DRAWS`，多出的随机数用于上升速度/大小/横向抖动） | c8fb8fb | 27（随机数序列从第一颗这类特效起错开，后续小动作随之变化） | 待审 |
| B5b-4 | 好奇弹簧存值上限 2D 1.2 / 3D 1.0 | — | 0（只影响存值，对外读数两边都夹到 1；未改） | 记录 |
| B5b-5 | 睡眠包络 wantSleep 要求“没在晕” → 不要求（2D） | 642c38f | 3：S24 ×3（emotion sleep 落在晕眩期内，3D 现在开始打瞌睡）。已用该提交单独构建跑 S24 验证 | 待审 |
| B5b-6 | 时间基：3D 情绪核心仍跑在 elapsed 秒（同一张毫秒表 /1000，逐位等价），**没切到毫秒时钟**。实测后果：3D 阈值比 2D 晚 1 帧跨过（S28：首个小动作 2D 4500 ms / 3D 4517 ms） | — | 0（未改） | **未做，留 B5c**（要把 3D 全部输入时间戳改到毫秒时钟） |
| B5b-7 | 点鼻子喷嚏的弹簧冲量：2D squash 2.6；3D squash 0.85 + 点头 1.2 | — | 0（未改） | **需拍板**：弹簧冲量属 Avatar 标定，建议不统一数值，意图改成语义（“喷嚏后坐”）由各 Avatar 换算 |
| B5b-8 | 耳朵抖动：2D 左右独立包络；3D 没有，port3d 暂映射成 sEars.kick | — | 0（3D 现有代码不发 earTwitch） | 记录，B5c 接 Brain2D 时处理 |
| B5b-9 | 连打生气的打字速率：3D“1.0 s 内全部按下（含长按重复）” → 2D“950 ms 内新按下 / 0.95”；保持生气的连续打字判定同改 | 10ea5ad | 26：S02 ×15、S09 ×3、S10 ×3、S27 ×3、S22（black、orange-tabby） | 待审 |
| B5b-10 | 空闲小动作开始要求“没在晕” → 不要求（2D） | 54f7750 | 6：S17 ×3、S20（black、orange-tabby）、S23 orange-tabby（晕眩期间也会开始小动作） | 待审 |
| B5b-11 | 小动作开始时发 pace（唤醒渲染节奏），3D 原来不发 | 54f7750 | 0（harness 直接驱动 update，不走节奏计时器） | 待审（真机：3D 省电节奏下小动作开始会把帧率拉回） |
| B5b-12 | 摸头能量衰减时机：3D 在入睡判定后、好奇前衰减 → 2D 在整个情绪步之后衰减；“摸够了”结束标记移到小动作排程前；petActive 用本帧生气状态 | 07b5c49 | 12：S11、S12、S22、S23 ×3（摸完后的小动作晚 1 帧开始） | 待审 |
| B5b-13 | （观察，不是规则差异）同一种子下 2D/3D 随机数序列不同：Avatar（眨眼等）和 Brain 共用一个 RNG。S28 3D 18.3 s 抽到理毛（挡入睡）、2D 抽到歪头，所以 3D 21.75 s 才睡、2D 20.02 s（B5r 报告的“3D 入睡晚 1–2 s”就是这个） | — | — | **需拍板**：要 2D/3D 同种子同行为，需把 Brain 和 Avatar 的随机数流分开（会让 2D、3D 全部单元变化） |

## 逐单元归因（3D 变化的 90 个）

| 单元 | 结果 | 条目 |
|---|---|---|
| black/S01-idle-60s | 变 | B5b-1 |
| black/S01n-idle-night | 变 | B5b-1 |
| black/S02-typing-108-cat | 变 | B5b-9 |
| black/S02-typing-65-cat | 变 | B5b-9 |
| black/S02-typing-65-viewer | 变 | B5b-9 |
| black/S02-typing-98-cat | 变 | B5b-9 |
| black/S02-typing-macbook-cat | 变 | B5b-9 |
| black/S03-tail-keys | 变 | B5b-1 |
| black/S04-mouse | 变 | B5b-1 |
| black/S07-tablet | 变 | B5b-1 |
| black/S08-gamepad | 变 | B5b-1 |
| black/S09-grumpy-wake | 变 | B5b-9, B5b-1 |
| black/S10-key-mash | 变 | B5b-9 |
| black/S11-pet-head | 变 | B5b-12 |
| black/S12-chin | 变 | B5b-3, B5b-12 |
| black/S13-boop | 变 | B5b-3 |
| black/S15-curious | 变 | B5b-1 |
| black/S16-privacy | 变 | B5b-1 |
| black/S17-drag | 变 | B5b-10, B5b-1, B5b-3 |
| black/S18-peek | 变 | B5b-1, B5b-3 |
| black/S19-treat-auto | 变 | B5b-3 |
| black/S19b-treat-esc | 变 | B5b-1, B5b-3 |
| black/S20-demos | 变 | B5b-10, B5b-1, B5b-3 |
| black/S21-call-name | 变 | B5b-1 |
| black/S22-agent-status | 变 | B5b-9, B5b-1, B5b-12 |
| black/S23-agent-actions | 变 | B5b-2, B5b-1, B5b-3, B5b-12 |
| black/S24-emotions | 变 | B5b-5, B5b-1, B5b-3 |
| black/S25-accessories | 变 | B5b-1 |
| black/S27-cross-tail-keys | 变 | B5b-9 |
| black/S28-sleep-status | 变 | B5b-1 |
| orange-tabby/S01-idle-60s | 变 | B5b-1 |
| orange-tabby/S01n-idle-night | 变 | B5b-1 |
| orange-tabby/S02-typing-108-cat | 变 | B5b-9 |
| orange-tabby/S02-typing-65-cat | 变 | B5b-9 |
| orange-tabby/S02-typing-65-viewer | 变 | B5b-9 |
| orange-tabby/S02-typing-98-cat | 变 | B5b-9 |
| orange-tabby/S02-typing-macbook-cat | 变 | B5b-9 |
| orange-tabby/S03-tail-keys | 变 | B5b-1 |
| orange-tabby/S04-mouse | 变 | B5b-1 |
| orange-tabby/S07-tablet | 变 | B5b-1 |
| orange-tabby/S08-gamepad | 变 | B5b-1 |
| orange-tabby/S09-grumpy-wake | 变 | B5b-9, B5b-1 |
| orange-tabby/S10-key-mash | 变 | B5b-9 |
| orange-tabby/S11-pet-head | 变 | B5b-12 |
| orange-tabby/S12-chin | 变 | B5b-3, B5b-12 |
| orange-tabby/S13-boop | 变 | B5b-3 |
| orange-tabby/S15-curious | 变 | B5b-1 |
| orange-tabby/S16-privacy | 变 | B5b-1 |
| orange-tabby/S17-drag | 变 | B5b-10, B5b-1, B5b-3 |
| orange-tabby/S18-peek | 变 | B5b-1, B5b-3 |
| orange-tabby/S19-treat-auto | 变 | B5b-3 |
| orange-tabby/S19b-treat-esc | 变 | B5b-1, B5b-3 |
| orange-tabby/S20-demos | 变 | B5b-10, B5b-1, B5b-3 |
| orange-tabby/S21-call-name | 变 | B5b-1 |
| orange-tabby/S22-agent-status | 变 | B5b-9, B5b-1, B5b-12 |
| orange-tabby/S23-agent-actions | 变 | B5b-2, B5b-10, B5b-1, B5b-3, B5b-12 |
| orange-tabby/S24-emotions | 变 | B5b-5, B5b-1, B5b-3 |
| orange-tabby/S25-accessories | 变 | B5b-1 |
| orange-tabby/S27-cross-tail-keys | 变 | B5b-9 |
| orange-tabby/S28-sleep-status | 变 | B5b-1 |
| ragdoll/S01-idle-60s | 变 | B5b-1 |
| ragdoll/S01n-idle-night | 变 | B5b-1 |
| ragdoll/S02-typing-108-cat | 变 | B5b-9 |
| ragdoll/S02-typing-65-cat | 变 | B5b-9 |
| ragdoll/S02-typing-65-viewer | 变 | B5b-9 |
| ragdoll/S02-typing-98-cat | 变 | B5b-9 |
| ragdoll/S02-typing-macbook-cat | 变 | B5b-9 |
| ragdoll/S03-tail-keys | 变 | B5b-1 |
| ragdoll/S04-mouse | 变 | B5b-1 |
| ragdoll/S07-tablet | 变 | B5b-1 |
| ragdoll/S08-gamepad | 变 | B5b-1 |
| ragdoll/S09-grumpy-wake | 变 | B5b-9, B5b-1 |
| ragdoll/S10-key-mash | 变 | B5b-9 |
| ragdoll/S11-pet-head | 变 | B5b-12 |
| ragdoll/S12-chin | 变 | B5b-3, B5b-12 |
| ragdoll/S13-boop | 变 | B5b-3 |
| ragdoll/S15-curious | 变 | B5b-1 |
| ragdoll/S16-privacy | 变 | B5b-1 |
| ragdoll/S17-drag | 变 | B5b-10, B5b-1, B5b-3 |
| ragdoll/S18-peek | 变 | B5b-1, B5b-3 |
| ragdoll/S19-treat-auto | 变 | B5b-3 |
| ragdoll/S19b-treat-esc | 变 | B5b-1, B5b-3 |
| ragdoll/S20-demos | 变 | B5b-1, B5b-3 |
| ragdoll/S21-call-name | 变 | B5b-1 |
| ragdoll/S22-agent-status | 变 | B5b-1, B5b-12 |
| ragdoll/S23-agent-actions | 变 | B5b-2, B5b-1, B5b-3, B5b-12 |
| ragdoll/S24-emotions | 变 | B5b-5, B5b-1, B5b-3 |
| ragdoll/S25-accessories | 变 | B5b-1 |
| ragdoll/S27-cross-tail-keys | 变 | B5b-9 |
| ragdoll/S28-sleep-status | 变 | B5b-1 |

## 覆盖缺口（规则已落地，现有场景看不到）

- B5b-5（睡着时被晃晕）：只有 S24 碰到；B5b-5 提交后跑的 S01/S01n/S09/S17/S20/S23/S28 21 个单元都不变。
- 拍板 19（2D 鼠标忙也算触控板，提交 29b3b6d）：2D 没有场景在触控板按住手指时打字/动鼠标，136/136 一致。要验证需加场景（2D：setTrackpad + 触点按住时打字）。
- B5b-11：harness 不跑渲染节奏计时器。
- 3D 新的共用状态（情绪核心视图是按需生成的访问器，不是字段；TypingMeter、PetRub 等类实例）不进状态哈希，效果在哈希里。把类实例纳入哈希列为需拍板项（见 notes/decisions-pending-v0.md）。
