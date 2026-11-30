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
import type { ImmediateIntent } from '../brain/port2d';
export type { ImmediateIntent };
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
  | { type: 'agentStatus'; status: AgentStatus; session: string }      // 给有专属姿态的 Avatar（可选能力）
  /** P1/B4c：意图当场执行（immediate intent）。Brain 发出时已经同步执行过，帧里只做记录，消费方不得重放。
   *  定义见 src/brain/port2d.ts；规则见 notes/p1-intent-protocol.md §8。 */
  | ImmediateIntent;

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

/**
 * 2D 猫爪的现行模式（原 catEngine.ts 里的 `type PawMode`，B4b 搬到这里，名字不变）。
 * 引擎（Avatar）的 PawState.mode 仍用它；Brain 的纯函数（src/brain/limbs2d.ts）也用它做判定，
 * 然后按下表投影成物种无关的 LimbMode 写进 BrainFrame.limbs。
 */
export type PawMode =
  | 'idle' | 'curled' | 'poke' | 'mouse' | 'gamepad' | 'privacy' | 'groom' | 'stretch' | 'knead'
  | 'scruff' | 'peek' | 'treat';

/**
 * PawMode → LimbMode 对照表（P1/B4b）。
 *
 * | PawMode  | LimbMode        | 说明 |
 * |----------|-----------------|------|
 * | idle     | rest            | 坐姿垂爪（target = 脊柱底 ±19） |
 * | curled   | curl            | 打字间隙收爪在胸前 |
 * | poke     | strike          | 按键（按住时 pressed=true、keyId=按住的键） |
 * | mouse    | mouse / stylus  | 握鼠标、触控板；数位板开启时（猫，非精灵）投影成 stylus |
 * | gamepad  | gamepad         | 握手柄 |
 * | privacy  | privacyCover    | 隐私捂眼 |
 * | groom    | groom           | 洗脸小动作（只有 idleAct.side 那只） |
 * | stretch  | stretch         | 伸懒腰 |
 * | knead    | knead           | 踩奶 |
 * | scruff   | scruffDangle    | 被拎后颈时垂爪 |
 * | peek     | peekGrip        | 贴边偷看（2D 爪子停在坐姿位，画面上不出现） |
 * | treat    | treatHold / treatSwat | 猫条：impatient 阶段、treatSwatSide 那只爪投影成 treatSwat，其余 treatHold |
 *
 * LimbMode 里 tailSway / tailThump / tailCurlSleep 只给尾巴用，没有 PawMode 对应；
 * 2D 尾巴在 BrainFrame.limbs.tail 里只区分 strike（拍键/手柄第三只手）与 tailSway（其余），
 * 拍桌与睡眠卷尾仍是 Avatar 内部动画（B7 再拆）。
 */
export const PAW_TO_LIMB_MODE: Readonly<Record<PawMode, LimbMode>> = {
  idle: 'rest',
  curled: 'curl',
  poke: 'strike',
  mouse: 'mouse',
  gamepad: 'gamepad',
  privacy: 'privacyCover',
  groom: 'groom',
  stretch: 'stretch',
  knead: 'knead',
  scruff: 'scruffDangle',
  peek: 'peekGrip',
  treat: 'treatHold',
};

/** LimbMode → PawMode 反查（2D 猫爪能表达的部分；尾巴专用模式为 null）。 */
export const LIMB_TO_PAW_MODE: Readonly<Record<LimbMode, PawMode | null>> = {
  rest: 'idle',
  curl: 'curled',
  strike: 'poke',
  mouse: 'mouse',
  stylus: 'mouse',
  gamepad: 'gamepad',
  privacyCover: 'privacy',
  scruffDangle: 'scruff',
  peekGrip: 'peek',
  groom: 'groom',
  stretch: 'stretch',
  knead: 'knead',
  treatHold: 'treat',
  treatSwat: 'treat',
  tailSway: null,
  tailThump: null,
  tailCurlSleep: null,
};

/**
 * BrainFrame —— Brain 每帧的输出（P1/B4a 定稿）。
 *
 * 由 `Brain2D.step(dt, now)` 在每帧 update 里创建，Avatar/Scene 只读，不回写。
 *  - `gates` / `vignette`：本帧判定结果。原来是 catEngine.update() 里的局部变量，B4a 原样搬进 Brain，
 *    引擎 update 的后半段（姿态、尾巴、眨眼、视线、爪子）改为从这里取。
 *  - `params`：Brain 拥有的连续量快照，在本帧 update 结束时（`Brain2D.publish`）写入，
 *    与 render 时读到的 Brain 状态一致。
 *  - `state`：主行为状态（优先级同 getStateSummary）。
 *  - `limbs`：B4b 起由 Brain 填（Brain 选模式，Avatar 做 IK）。
 *  - `intents`：B4c 起记录 Brain 当场执行的副作用（弹簧冲量、FX、帧率唤醒、大肥鱼、音效、回调），
 *    见 src/brain/port2d.ts 与 notes/p1-intent-protocol.md §8。
 * 时间单位：毫秒（Clock.now()）。
 */
export interface BrainFrame {
  t: Ms;
  /** 帧间隔，秒（与引擎 update(dt) 同单位；2D 一直用秒积分） */
  dt: number;
  state: BehaviorState;
  gates: BrainGates;
  vignette: VignetteFrame;
  params: ContinuousParams;
  /** 输入状态快照（Scene 画鼠标按键、Avatar 判定“正在用鼠标”用） */
  input: BrainInputState;
  /** 本帧的离散事件（P1/B4c 起）：上一帧 publish 之后到本帧 publish 之前 Brain 当场执行过的 ImmediateIntent，
   *  按发出顺序记录；只读记录，不要重放。 */
  intents: Intent[];
  /** 肢体指令（B4a 恒为 {}，B4b 起由 Brain 填） */
  limbs: Partial<Record<LimbId, LimbCommand>>;
}

/** 本帧“哪些状态在生效”（原 update() 局部变量，名字不变）。 */
export interface BrainGates {
  /** 完整猫行为（大肥鱼 = false；B6 换成 capability 判定） */
  isCatMode: boolean;
  /** 650ms 内按过键，或仍有键 / 尾巴键按住 */
  isTypingRecently: boolean;
  /** 拖到屏幕边、松手前的偷看预览 */
  previewWanted: boolean;
  /** 被拎后颈（拖拽中或 scruff demo 计时内） */
  scruffWanted: boolean;
  /** 贴边偷看（含预览） */
  peekWanted: boolean;
  dizzyActive: boolean;
  boopActive: boolean;
  chinActive: boolean;
  curiousNow: boolean;
  /** 距上次输入（ms） */
  idleMs: Ms;
  /** 入睡阈值：桌面 28000 / 嵌入 20000 */
  sleepAfterMs: Ms;
  peekClamped: number;
  scruffClamped: number;
  curiousClamped: number;
}

/** 空闲小动作进度（Brain 计时）+ 小动作曲线直接给出的头部姿态提示（Avatar 消费）。 */
export interface VignetteFrame {
  /** 当前小动作（与 Brain 内部 idleAct 同一对象，只读） */
  act: { kind: IdleVignetteKind; t0: Ms; dur: Ms; side: -1 | 1 } | null;
  /** 0..1 进度 */
  actU: number;
  /** 进出包络 smoothstep(0,.25,u)·(1−smoothstep(.7,1,u)) */
  actEnv: number;
  groomHeadBob: number;
  groomHeadTilt: number;
  dozeTilt: number;
}

/** 输入状态快照。 */
export interface BrainInputState {
  mouse: { left: boolean; right: boolean; middle: boolean; lastMoveAt: Ms; lastClickAt: Ms };
  cursor: { relX: number; relY: number; overPet: boolean; hasPointer: boolean };
  screenCursor: { nx: number; ny: number; known: boolean };
  lastAnyKeyAt: Ms;
  lastInputAt: Ms;
  heldKeyCount: number;
}

/**
 * Brain 拥有的连续量（0..1 为主），帧末快照。
 * 物理弹簧与姿态（squash、lean、耳朵、头倾合成、呼吸/尾摆相位、转脸、wakeShake、打字偏向）归 Avatar，不在这里。
 */
export interface ContinuousParams {
  /** 视线基准（-1..1，tanh 压缩）：窗口内光标方向，桌面模式下与屏幕中心基准混合。
   *  look/doze/tailGlance/cross/treat 的覆盖仍在引擎 update §3，B4b 随 Avatar 拆分时并入。 */
  gaze: { x: number; y: number; mode: 'screen' | 'window' };
  sleepAmount: number;
  asleep: boolean;
  /** 近 0.95s 键数/7 的平滑值 */
  typingEnergy: number;
  curious: number;
  cross: number;
  isCross: boolean;
  crossHuffDir: -1 | 1;
  annoy: number;
  /** 摸头眯眼（squintAmount） */
  petBliss: number;
  petEnergy: number;
  chin: number;
  boop: number;
  boopCrossEye: number;
  dizzy: number;
  scruff: { amount: number; swing: number; dragVelX: number; dragging: boolean };
  peek: { edge: PeekEdge; previewEdge: PeekEdge; visualEdge: 'left' | 'right'; amount: number; hover: number };
  privacy: { active: boolean; close: number; typingAt: Ms };
  tailGlance: number;
  /** 拍板 11 (P1/B5): wag envelope 0..1 (tail wag; tail-less avatars sway the body). */
  wag: number;
  tailYowl: { open: number; width: number };
  vignette: {
    dozeLid: number; dozeNod: number; yawn: number; stretch: number;
    groom: number; groomLick: number; groomEarPress: [number, number];
    knead: number; kneadPhase: number;
  };
  treat: { active: boolean; phase: TreatPhase; amount: number; fedCount: number; flavor: TreatFlavor; autoDemo: boolean; swatSide: -1 | 1; swatUntil: Ms };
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
  /** 拍板 11 (P1/B5): new. Duration in ms. */
  triggerWagDemo(durationMs?: number): void;
  applyRemoteTap(zone: HitZone): void;
  applyRemotePet(zone: 'head' | 'chin', petX?: number): void;
  callCatByName(): void;
  start(): void;
  stop(): void;
  resize(): void;
}
