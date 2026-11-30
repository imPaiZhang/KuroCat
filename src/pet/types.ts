/**
 * P1 接口草稿：Brain → Intent → Avatar，Scene 独立。
 * 2026-11-30 · 对照 ref/KuroCat v5.1.7（42af368）逐项核对；注释里的“出处”指上游文件:行。
 * 来源 notes/p1-interfaces.ts（草稿，未定稿）。B2 起进仓库做类型契约；除 Clock/Rng 外暂未接入实现。
 *
 * 约定
 *  - 时间：全部用毫秒，由 Brain 的注入时钟 `Clock.now()` 给出（上游 2D 用 ms、3D 用秒，统一成 ms）。
 *  - 坐标：Scene 空间。2D = 逻辑像素（65 配列 420×440，98 配列 480×450，108 配列 540×456）；
 *          3D = 世界坐标（米）。同一份 Intent 用 `ScenePoint` 承载两种坐标，`space` 字段区分。
 *  - Brain 物种无关：只认 LimbId / ExpressionId / Capability，不认“猫”“爪子”“鲸尾”。
 */

// ───────────────────────────── 基础类型 ─────────────────────────────

import type { Clock, Ms, Rng } from './runtime';
export type { Clock, Ms, Rng };
export interface Vec2 { x: number; y: number; }
export interface Vec3 { x: number; y: number; z: number; }
export interface ScenePoint { space: '2d' | '3d'; p: Vec2 | Vec3; }

// Clock / Rng：定义在 ./runtime.ts（B1 已接入引擎），这里只转出。

export type Side = 'left' | 'right';
export type PeekEdge = 'none' | 'left' | 'right';
export type KeyboardLayoutId = '65' | '98' | '108' | 'macbook';
export type KeyboardOrientation = 'cat' | 'viewer';
export type TailKeyMode = 'off' | 'smart' | 'edge' | 'custom';
export type TreatFlavor = 'tuna' | 'chicken' | 'salmon' | 'bonito';
export type TreatPhase = 'idle' | 'tracking' | 'approach' | 'licking' | 'impatient' | 'afterglow';
export type HitZone = 'nose' | 'chin' | 'head' | 'body' | 'tail';

// ───────────────────────────── 1. Brain 输入 ─────────────────────────────
// 与现有 main.ts / agentCompanion.ts / petInteraction.ts 的事件一一对应，Facade 层把旧 API 翻译成这些。

export type BrainInput =
  // 全局键鼠钩子（main.ts:2363 'kuro-input'）
  | { kind: 'keyDown'; vk: number; repeat: boolean; fromDirectClick?: boolean; synthetic?: 'agent' }
  | { kind: 'keyUp'; vk: number }
  | { kind: 'mouseMove'; nx: number; ny: number }                 // 全屏 0..1
  | { kind: 'mouseDown'; button: 'left' | 'right' | 'middle' }
  | { kind: 'mouseUp'; button: 'left' | 'right' | 'middle' }
  | { kind: 'mouseWheel'; delta: number }
  | { kind: 'trackpad'; points: Array<{ x: number; y: number }> }
  | { kind: 'privacyTyping' }                                     // 密码框里按键：只有脉冲，没有键值
  | { kind: 'gamepad'; lx: number; ly: number; rx: number; ry: number; lt: number; rt: number; buttons: number }
  // 窗口内光标（main.ts:2723 'kuro-cursor' → onWindowCursor）
  | { kind: 'windowCursor'; relX: number; relY: number; overPet: boolean; input: 'pointer' | 'touch' }
  | { kind: 'pointerSpeedSample'; x: number; y: number }          // 网页嵌入时代替全局鼠标测速
  // 直接交互
  | { kind: 'tap'; zone: HitZone }                                // onCatTapAtClientPoint/applyRemoteTap
  | { kind: 'remotePet'; zone: 'head' | 'chin'; petX?: number }    // applyRemotePet（多端同步）
  | { kind: 'drag'; active: boolean; vx?: number; vy?: number }   // setDragging/updateDragVelocity
  | { kind: 'callName' }                                          // callCatByName
  | { kind: 'peekEdge'; edge: PeekEdge }                          // 'kuro-peek-edge'
  | { kind: 'peekPreview'; edge: PeekEdge }                       // 'kuro-peek-preview'（拖到边缘松手前）
  | { kind: 'privacy'; active: boolean }                          // 'kuro-privacy'
  // 喂猫条
  | { kind: 'treat'; op: 'start'; flavor?: TreatFlavor }
  | { kind: 'treat'; op: 'stop' }
  | { kind: 'treat'; op: 'pointer'; scene: ScenePoint | null; pressed: boolean }
  | { kind: 'treat'; op: 'autoDemo'; on: boolean }
  | { kind: 'treat'; op: 'flavor'; flavor: TreatFlavor }
  // 表情 / 动作（热键 Alt+Shift+数字、菜单、MCP trigger_action、AI 伴侣）
  | { kind: 'emote'; id: EmoteId; durationMs?: Ms; source: 'hotkey' | 'menu' | 'desktop' | 'mcp' | 'agent' | 'demo' }
  | { kind: 'agent'; status: AgentStatus; session: string; autoType?: boolean }
  // 环境
  | { kind: 'environment'; gameActive?: boolean; tabletActive?: boolean; gamepadActive?: boolean; headphones?: boolean; mouseVisible?: boolean };

/**
 * 可触发的表情/动作 id。并集来源：
 *  - petInteraction.ts:62-95 emotion：happy|pet, angry|cross, boop|sneeze, chin|heart|hearts, dizzy, sleep|nap, curious, wake|reset
 *  - agentCompanion.ts:4-15 / mcp.rs:1899 action：happy, pet, wag(声明了但 dispatchAction 未处理=无动作), angry, boop, chin, dizzy, curious, sleep, wake, tail_pat
 *  - input_hook.rs:285 热键：1 happy, 2 angry, 3 boop, 4 chin, 5 dizzy, 6 sleep, 0 wake（需 Alt+Shift 且无 Ctrl）
 *  - 引擎 demo 按钮：doze, yawn, stretch, groom, knead, scruff, tailPoke（catEngine.ts:2736-2919）
 */
export type EmoteId =
  | 'happy' | 'angry' | 'boop' | 'chin' | 'dizzy' | 'curious' | 'sleep' | 'wake' | 'tailPat' | 'wag'
  | 'doze' | 'yawn' | 'stretch' | 'groom' | 'knead' | 'scruff' | 'tailPoke';

export type AgentStatus = 'working' | 'thinking' | 'waiting' | 'done' | 'error' | 'idle';

// ───────────────────────────── 2. Intent（离散事件） ─────────────────────────────

export type LimbId = 'leftHand' | 'rightHand' | 'tail';

/** 每帧 Brain 产出 0..n 条离散 Intent（边沿事件），Avatar 在 applyIntent 里消费一次。 */
export type Intent =
  // —— 打字 / 第三只手 ——（catEngine.ts:2980-3201；3D 4183-4241）
  | { type: 'limbStrike'; limb: LimbId; keyId: string; target: ScenePoint; hold: boolean;
      /** 尾巴停顿 ≥260ms 后的抬起-拍下预备动作（TAIL_PAT_WINDUP_GAP_MS，catEngine.ts:234） */
      windup?: boolean; side: -1 | 1; keyBias: number; preview?: boolean }
  | { type: 'limbRelease'; limb: LimbId; keyId: string }
  /** 无手角色的降级：用头/身体撞键（Capability 'limbs' 缺失时由 Brain 改发） */
  | { type: 'bodyBump'; keyId: string; target: ScenePoint; side: -1 | 1 }
  // —— 鼠标 / 触控板 / 数位板 / 手柄 ——
  | { type: 'mouseClick'; button: 'left' | 'right' | 'middle' }        // onMouseDown 3329
  | { type: 'mouseScroll'; delta: number }                              // onMouseWheel 3376
  // —— 生命周期 / 情绪边沿 ——
  | { type: 'wake'; mode: 'gentle' | 'abrupt'; grumpy: boolean }        // wakeCat 2547（grumpy=起床气）
  | { type: 'fallAsleep' }                                              // update 3853
  | { type: 'privacyTypingPulse' }                                      // onPrivacyTyping 414
  | { type: 'boop'; phase: 'hit' | 'sneeze' }                           // 3770-3800（0.42s 打喷嚏）
  | { type: 'tailPoked'; count: 1 | 2 | 3; yowl: boolean }              // triggerTailPokeDemo 2872（第 3 下 yowl+生气）
  | { type: 'heartBurst'; reason: 'chin' | 'treat' | 'callName' }       // 3809 / treat / 1324
  | { type: 'nameCalled' }                                              // callCatByName 1314（名牌闪光）
  | { type: 'scruffLand' }                                              // onScruffLand 1514
  | { type: 'dizzyStart'; durationMs: Ms }                              // recordScruffShake 1454 / triggerDizzyDemo
  | { type: 'tailSlam' }                                                // 生气三连拍桌 onTailDeskSlam 5065
  | { type: 'keyMashAnnoy' }                                            // 180ms 内 ≥4 键（3019-3026）
  | { type: 'treatPhase'; phase: TreatPhase; fedCount: number }
  | { type: 'idleVignetteStart'; kind: IdleVignetteKind; durationMs: Ms; side: -1 | 1 }
  | { type: 'agentStatus'; status: AgentStatus; session: string };     // 给有专属姿态的 Avatar（可选能力）

export type IdleVignetteKind =
  'tilt' | 'ear' | 'slowBlink' | 'look' | 'tail' | 'doze' | 'yawn' | 'stretch' | 'groom' | 'knead'; // catEngine.ts:201

// ───────────────────────────── 3. 连续参数（每帧一份） ─────────────────────────────

/** Brain 的“行为状态”（互斥主状态，优先级照抄 getStateSummary catEngine.ts:1537-1561）。 */
export type BehaviorState =
  | 'privacy' | 'peekPreview' | 'dizzy' | 'scruffed' | 'peeking' | 'boop' | 'cross' | 'tailAlert'
  | 'chinScratch' | 'asleep' | 'idleVignette' | 'curious' | 'petted' | 'treat' | 'typing' | 'mousing' | 'idle';

/** 肢体指令：Brain 决定“这只手现在干什么、去哪”，Avatar 负责 IK 与画法。
 *  模式与优先级照抄 updatePaw（catEngine.ts:4590-4745）：privacy > scruff > treat > peek > groom > gamepad > stretch > knead > mouse/strike/curl/rest */
export type LimbMode =
  | 'rest' | 'curl' | 'strike' | 'mouse' | 'gamepad' | 'stylus'
  | 'privacyCover' | 'scruffDangle' | 'peekGrip' | 'groom' | 'stretch' | 'knead'
  | 'treatHold' | 'treatSwat' | 'tailSway' | 'tailThump' | 'tailCurlSleep';

export interface LimbCommand {
  mode: LimbMode;
  target?: ScenePoint;        // strike/mouse/gamepad/stylus 的落点（来自 Scene 锚点）
  keyId?: string;             // strike 时按住的键
  pressed?: boolean;          // 是否压住（长按 Fixes #3）
  since: Ms;                  // 进入该模式的时刻（Avatar 算过渡用）
}

export interface BrainFrame {
  t: Ms;
  dt: Ms;
  state: BehaviorState;
  /** 本帧新产生的离散事件 */
  intents: Intent[];
  limbs: Partial<Record<LimbId, LimbCommand>>;
  params: ContinuousParams;
  /** 0 = 可以降到 idle/sleep 帧率；1 = 需要 60fps（上游 computePacingTier 2292 的 Brain 部分） */
  activity: 'action' | 'ambient' | 'idle' | 'sleep';
}

/** 语义包络（0..1 为主）。物理弹簧（squash、lean、耳朵、头倾合成）归 Avatar，不在这里。 */
export interface ContinuousParams {
  /** 视线目标，-1..1（tanh 压缩后的方向），mode 对应设置 eyeGazeMode（catEngine.ts:4163-4184） */
  gaze: { x: number; y: number; mode: 'screen' | 'window'; source: 'cursor' | 'key' | 'treat' | 'look' | 'glance' | 'none' };
  /** 转脸目标（像素级，2D 约 ±7.5；Avatar 自行缩放） */
  faceTurn: number;
  breath: { phase: number; rate: number };      // 2.1Hz，睡着降到 ~1.15Hz（3864）
  tailDrift: { phase: number; rate: number };   // 0.9 + typingEnergy*1.4（3866）
  sleepAmount: number;                          // 0..1
  wakeShake: number;                            // 被吵醒 0.55s 摇头（4185-4189），-0.18..0.18
  typingEnergy: number;                         // 近 0.95s 键数/7
  typingBias: number;                           // 最近一键在键盘左右的位置 -1..1（3067）
  excite: number;                               // 3D 的 strokes/7.5（catEngine3d.ts:5288）
  curious: number;
  cross: number;                                // 生气包络（飞机耳）
  crossHuffDir: -1 | 1;
  petBliss: number;                             // squint（摸头眯眼）
  petEnergy: number;
  chin: number;
  boop: number;
  boopCrossEye: number;
  dizzy: { amount: number; phase: number };
  scruff: { amount: number; swing: number; dragVelX: number };
  peek: { edge: PeekEdge; amount: number; hover: number };
  privacyClose: number;                         // 捂眼包络
  tailGlance: number;
  tailYowl: { open: number; width: number };    // 由音频包络采样（sampleTailYowlMouth）
  vignette: {
    kind: IdleVignetteKind | null; u: number; env: number; side: -1 | 1;
    dozeLid: number; dozeNod: number; yawn: number; stretch: number;
    groom: number; groomLick: number; groomEarPress: [number, number];
    knead: number; kneadPhase: number;
  };
  treat: { phase: TreatPhase; amount: number; lick: number; bliss: number; impatient: number; popScale: number; swatSide: -1 | 0 | 1 };
  agent: { status: AgentStatus; sessions: number };
  accessories: { headphones: boolean };
  /** 声音意图（Brain 决定何时，Avatar 的 voice pack 决定用什么声音） */
  voice: { purr: { intensity: number; kind: 'normal' | 'chin' | 'knead' } };
}

// ───────────────────────────── 4. Capability ─────────────────────────────

export type Capability =
  // 肢体
  | 'limb.leftHand' | 'limb.rightHand' | 'limb.tail'
  | 'typing'            // 能做 strike（没有手但有 typing → bodyBump）
  | 'tailKeyTap'        // 尾巴能拍键（第三只手）
  | 'mouseHold' | 'tabletStylus' | 'gamepadHold'
  // 状态 / 情绪
  | 'sleep' | 'grumpyWake' | 'cross' | 'curious' | 'gaze' | 'faceTurn' | 'blink'
  | 'petBliss' | 'chinScratch' | 'boop' | 'dizzy' | 'scruff' | 'tailPoke'
  | 'privacyCover' | 'edgePeek' | 'feed'
  | `vignette.${Exclude<IdleVignetteKind, never>}`
  // 外观部件
  | 'ears' | 'mouthShapes'
  // 配饰槽位
  | 'accessory.headphones' | 'accessory.collar' | 'accessory.nameTag'
  // 声音
  | 'voice.purr' | 'voice.tailFlick' | 'voice.sneeze' | 'voice.dizzy' | 'voice.land' | 'voice.treat'
  // 渲染
  | 'render.2d' | 'render.3d' | 'handoverFilm'
  // AI 伴侣专属姿态（可选；缺失时用表情映射）
  | 'agentPoses';

/** 表情 id：Avatar 声明自己有哪些；Brain 只发语义，缺失时按 EXPRESSION_FALLBACK 逐级找。 */
export type ExpressionId =
  | 'idle' | 'blink' | 'eyesClosed' | 'happy' | 'shy' | 'curious' | 'angry' | 'sleep' | 'dizzy'
  | 'boop' | 'bliss' | 'surprised' | 'yawn' | 'lick';

export const EXPRESSION_FALLBACK: Record<ExpressionId, ExpressionId[]> = {
  idle: [],
  blink: ['eyesClosed', 'idle'],
  eyesClosed: ['blink', 'sleep', 'idle'],
  happy: ['bliss', 'idle'],
  shy: ['happy', 'idle'],
  curious: ['surprised', 'idle'],
  angry: ['shy', 'idle'],
  sleep: ['eyesClosed', 'blink', 'idle'],
  dizzy: ['surprised', 'shy', 'idle'],
  boop: ['surprised', 'happy', 'idle'],
  bliss: ['happy', 'idle'],
  surprised: ['curious', 'idle'],
  yawn: ['sleep', 'idle'],
  lick: ['happy', 'idle'],
};

/**
 * 行为 → 所需能力 → 缺失时 Brain 的降级。`current` 记录上游对大肥鱼的现行处理（行为基准以它为准）。
 * 见 p1-intent-protocol.md §5 的完整表。
 */
export interface DegradeRule {
  behavior: string;
  requires: Capability[];
  fallback: string;
  current?: string;
}

// ───────────────────────────── 5. Scene 锚点 ─────────────────────────────

/** Scene（键盘/鼠标/数位板/手柄/触控板/道具）对外只暴露锚点；角色不读 Scene 内部状态。 */
export interface SceneAnchors {
  space: '2d' | '3d';
  layout: KeyboardLayoutId;
  orientation: KeyboardOrientation;
  /** 角色坐的位置（每布局一份；上游 syncLayoutPositions 1621 + 大肥鱼 getDafeiyuPivotX 1134） */
  seat: { center: ScenePoint; baseY: number; height: number };
  keyboard: {
    center: ScenePoint; width: number; height: number; tiltRad: number;
    keyCenter(keyId: string): ScenePoint | null;         // getKeyWorldCenter 3573 / desk.keyTopWorld
    clampToSurface(p: ScenePoint): ScenePoint;           // clampToKeyboardSurface 3588
    keyIdForVk(vk: number): string | null;               // resolveKeyByVk / desk.resolveKey
    /** 键位在键盘上的列中心（0..totalUnits），Brain 分左右手用 */
    keyColumn(keyId: string): { col: number; total: number } | null;
    isRightEdgeTailKey(keyId: string): boolean;          // keyboard3d.ts:2242
  };
  mouse: { visible: boolean; body: ScenePoint; buttons: Record<'left' | 'right' | 'middle', ScenePoint>; grip: ScenePoint } | null;
  trackpad: { contacts: ScenePoint[]; surface: ScenePoint } | null;
  tablet: { pen: ScenePoint; surface: ScenePoint; drawing: boolean } | null;
  gamepad: { leftGrip: ScenePoint; rightGrip: ScenePoint; tailButton: ScenePoint | null; tailKey: string | null } | null; // computeGamepad2DLimbs 6785 / desk.gamepadLimbTargets
  treatProp: { tip: ScenePoint; goal: ScenePoint } | null;
  /** 贴边偷看时屏幕边缘（逻辑坐标） */
  viewportEdges: { left: number; right: number; top: number; bottom: number };
}

export interface Scene {
  init(host: RenderHost): Promise<void>;
  resize(w: number, h: number, dpr: number): void;
  setConfig(cfg: { layout: KeyboardLayoutId; orientation: KeyboardOrientation; mouseVisible: boolean; tabletActive: boolean; gamepadActive: boolean; trackpad: boolean; theme: AvatarTheme; overrides?: SceneOverrides }): void;
  /** Scene 自己的输入动画（键帽按下、鼠标位移、滚轮闪光、笔迹、手柄按钮），与角色无关 */
  onInput(ev: BrainInput): void;
  update(dt: Ms, frame: BrainFrame): void;
  anchors(): SceneAnchors;
  /** 分层：Scene 有“角色后”和“角色前”两层（上游 render 4875：键鼠在尾巴下、爪子在键盘上） */
  renderLayer(layer: 'behindAvatar' | 'frontOfAvatar' | 'overlay', target: RenderTarget): void;
  hitTestKey(clientX: number, clientY: number): string | null;
  dispose(): void;
}

// ───────────────────────────── 6. Avatar ─────────────────────────────

export interface AvatarTheme { accent: string; accentSide: string; } // catSkins.ts accentColor/accentSideColor，键帽/鼠标/拾取器高亮

export interface SceneOverrides {
  /** 大肥鱼：鼠标基点、kbCenterX 偏移、鼠标跟随幅度（catEngine.ts:1622-1666, 3272-3273） */
  mouseBase?: Partial<Record<KeyboardLayoutId, Vec2>>;
  kbCenterDx?: Partial<Record<KeyboardLayoutId, number>>;
  mouseFollow?: { x: number; y: number };
  seatCenterDx?: number;
}

export interface AvatarAnchors {
  mouth: ScenePoint;                    // 喂食（getTreatMouth2D 532）
  headTop: ScenePoint;                  // AI 气泡（agentCompanion.ts:118-135）
  neck?: ScenePoint;                    // 项圈名牌
  hitZones: Array<{ zone: HitZone; shape: { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number } | { kind: 'polyline'; pts: Vec2[]; radius: number } }>;
  /** 贴边偷看的旋转参数（computePeekTransform2D 1138；大肥鱼 pivot 176、inset 64、tilt 1.18） */
  peek?: { pivot: Vec2; edgeInset: number; tiltRad: number };
}

export interface AvatarDescriptor {
  id: string;
  name: string;
  species: string;                      // 'cat' | 'whale-girl' | 'dog' | 'human' …（仅展示用，Brain 不读）
  renderer: 'proceduralRig' | 'spriteLayer' | 'glb' | 'vrm';
  renders: Array<'2d' | '3d'>;
  capabilities: Capability[];
  expressions: ExpressionId[];
  theme: AvatarTheme;
  sceneOverrides?: SceneOverrides;
  /** 行为微调（不改规则只改参数）：如大肥鱼的鼠标忙碌窗口 900ms vs 猫 320ms（catEngine.ts:3033/3043） */
  brainTuning?: Partial<BrainTuning>;
  strings?: { privacyHint?: string };   // catEngine.ts:7735 'privacy.keys_hidden_dafeiyu'
}

export interface Avatar {
  readonly descriptor: AvatarDescriptor;
  init(host: RenderHost, scene: SceneAnchors): Promise<void>;
  resize(w: number, h: number, dpr: number): void;
  applyIntent(intent: Intent, frame: BrainFrame): void;
  update(dt: Ms, frame: BrainFrame, scene: SceneAnchors): void;
  /** 自身动画是否还没停（爪子回收、弹簧余振、贴边过渡），给 Runtime 决定帧率；上游 computePacingTier 读的 A 部分 */
  isAnimating(): boolean;
  render(layer: 'body' | 'limbsFront' | 'fx' | 'edgePeek', target: RenderTarget): void;
  anchors(): AvatarAnchors;
  setAccessories?(acc: { headphones?: boolean; collar?: string; nameTag?: { text: string; material: string } | null }): void;
  releaseCaches?(): void;               // releaseSprites / kbCache 释放
  dispose(): void;
}

/** 渲染宿主：2D 给 CanvasRenderingContext2D，3D 给 THREE.Scene/Camera；草稿里保持不透明。 */
export interface RenderHost { kind: '2d' | '3d'; canvas: HTMLCanvasElement; }
export type RenderTarget = unknown;

// ───────────────────────────── 7. Brain ─────────────────────────────

export interface BrainTuning {
  sleepAfterMs: Ms;           // 桌面 28000 / embedded 20000（catEngine.ts:3841）
  dozeStartMs: Ms;            // 20500，深夜 16000，embedded 13500（3954）
  yawnStartMs: Ms;            // 14500，深夜 11500，embedded 10000（3955）
  mouseBusyMs: Ms;            // 2D 320 / 大肥鱼 900 / 3D 1350
  annoyCps: number;           // 8.5
  mashWindowMs: Ms;           // 180（≥4 键）
  crossMinMs: Ms;             // 3200
  curiousSpeed: number;       // 0.92（220ms 窗口）
  tailPokeWindowMs: Ms;       // 6000，满 3 下 yowl
  tailPatWindupGapMs: Ms;     // 260
  petStrokesRequired: number; // 2（Fixes #13）
}

export interface BrainConfig {
  capabilities: ReadonlySet<Capability>;
  expressions: ReadonlySet<ExpressionId>;
  tuning: BrainTuning;
  tailKeyMode: TailKeyMode;
  tailKeyIds: ReadonlySet<string>;
  eyeGazeMode: 'screen' | 'window';
  embedded: boolean;
}

export interface Brain {
  configure(cfg: BrainConfig): void;
  input(ev: BrainInput): void;
  /** 每帧推进；需要 Scene 锚点做肢体落点与分手，需要 Avatar 命中区做摸头/挠下巴判定 */
  step(dt: Ms, scene: SceneAnchors, avatar: AvatarAnchors): BrainFrame;
  /** 对外状态（MCP get_state、托盘、OBS 同步） */
  summary(): { state: BehaviorState; mood: string; peekEdge: PeekEdge; asleep: boolean };
  /** 需要同步给其他端的交互（上游 onInteractionSync） */
  onSync?: (ev: BrainInput) => void;
}

// ───────────────────────────── 8. Host（Facade） ─────────────────────────────

/** 对 main.ts / androidEntry.ts / obsMain.ts / website 暴露与 KuroCatEngine/KuroCatEngine3D 相同的公开 API，
 *  内部转成 Brain.input / Scene.setConfig / Avatar.setAccessories。见 p1-engine-map.md §3。 */
export interface PetHostFacadeSubset {
  onKeyDown(vk: number, repeat?: boolean, fromDirectClick?: boolean): void;
  onKeyUp(vk: number): void;
  onGlobalMouseMove(nx: number, ny: number): void;
  onMouseDown(button: string, point?: unknown): void;
  onMouseUp(button: string): void;
  onMouseWheel(delta?: number): void;
  onTrackpad(points: ReadonlyArray<{ id: number; x: number; y: number }>): void;   // B2：按实 API 补 id（PadPoint）
  onPrivacyTyping(): void;
  onWindowCursor(relX: number, relY: number, overCat: boolean, input?: 'pointer' | 'touch'): void;
  setPrivacyMode(active: boolean): void;
  setDragging(dragging: boolean, velX?: number): void;
  updateDragVelocity(velX: number, velY?: number): void;
  setPeekEdge(edge: PeekEdge): void;
  setPeekPreview(edge: PeekEdge): void;
  triggerHappyDemo(durationMs?: number): void;
  triggerCrossDemo(): void;
  triggerCuriousDemo(durationMs?: number): void;
  triggerSleepDemo(): void;
  triggerWakeDemo(): void;
  triggerBoopDemo(): void;
  triggerChinScratchDemo(durationMs?: number): void;
  triggerDizzyDemo(durationMs?: number): void;
  triggerTailPatDemo(): void;
  applyRemoteTap(zone: HitZone): void;
  applyRemotePet(zone: 'head' | 'chin', petX?: number): void;
  callCatByName(): void;
  start(): void;
  stop(): void;
  resize(): void;
}
