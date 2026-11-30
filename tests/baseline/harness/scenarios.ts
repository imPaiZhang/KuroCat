/**
 * Baseline scenarios (P1 · B0). Pure data: every step is a timestamped call into the
 * engines' public API (or a harness macro). Behaviour numbers in `covers` refer to the
 * checklist in notes/p1-intent-protocol.md §4 / p1-migration-steps.md §1.3.
 *
 * Time unit everywhere: milliseconds since the scenario start (frame 0).
 */

export type Step =
  | { t: number; op: 'kd'; vk: number; repeat?: boolean }
  | { t: number; op: 'ku'; vk: number }
  | { t: number; op: 'mm'; nx: number; ny: number }
  | { t: number; op: 'md'; button: 'left' | 'right' | 'middle' }
  | { t: number; op: 'mu'; button: 'left' | 'right' | 'middle' }
  | { t: number; op: 'wheel'; delta: number }
  | { t: number; op: 'cursor'; relX: number; relY: number; over: boolean }
  /** Cursor over a live hit zone of the pet (2D: getCatHitZonesLogical, 3D: getHitZoneScreenMarkers). */
  | { t: number; op: 'cursorZone'; zone: 'head' | 'chin' | 'nose' | 'body'; dx?: number; dy?: number }
  /** Public engine method call; skipped (and logged) when the engine has no such method. */
  | { t: number; op: 'call'; m: string; args?: any[] }
  /** Trigger with a duration in ms; converted to seconds for 3D like agentCompanion/petInteraction do. */
  | { t: number; op: 'trigger'; m: string; durMs?: number }
  | { t: number; op: 'set'; field: string; value: any }
  /** AgentCompanionController.handleEvent */
  | { t: number; op: 'agent'; ev: Record<string, any> }
  /** petInteraction.applyPetInteraction */
  | { t: number; op: 'pet'; ev: Record<string, any> }
  /** Read-only host query; its return value is logged as a `probe.<m>` event (P1/B5r). Skipped when absent. */
  | { t: number; op: 'probe'; m: string };

export interface Scenario {
  id: string;
  title: string;
  covers: number[];
  durationMs: number;
  clock?: 'day' | 'night';
  layout?: '65' | '98' | '108' | 'macbook';
  orientation?: 'cat' | 'viewer';
  steps: Step[];
  checkpoints: number[];
  /** Construct the engine in embedded (web/managed) mode. Default false (P1/B5r). */
  embedded?: boolean;
  /** Restrict to modes (default both). */
  modes?: Array<'2d' | '3d'>;
}

// ---- VK codes -------------------------------------------------------------------------
export const VK = {
  Q: 0x51, W: 0x57, E: 0x45, R: 0x52, A: 0x41, S: 0x53, D: 0x44, F: 0x46, Z: 0x5a, X: 0x58, C: 0x43,
  U: 0x55, I: 0x49, O: 0x4f, P: 0x50, J: 0x4a, K: 0x4b, L: 0x4c, N: 0x4e, M: 0x4d, H: 0x48,
  SPACE: 0x20, ENTER: 0x0d, BS: 0x08, ESC: 0x1b, TAB: 0x09, LSHIFT: 0xa0, RSHIFT: 0xa1,
  LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28, N1: 0x31, N9: 0x39, MINUS: 0xbd,
};
const LEFT_KEYS = [VK.Q, VK.W, VK.E, VK.A, VK.S, VK.D, VK.F, VK.Z, VK.X, VK.C];
const RIGHT_KEYS = [VK.U, VK.I, VK.O, VK.J, VK.K, VK.L, VK.N, VK.M, VK.H, VK.P];

// ---- helpers ----------------------------------------------------------------------------
function tap(t: number, vk: number, hold = 70): Step[] {
  return [
    { t, op: 'kd', vk },
    { t: t + hold, op: 'ku', vk },
  ];
}
/** Hold with OS auto-repeat (first repeat after 500ms, then every 33ms). */
function holdKey(t: number, vk: number, ms: number): Step[] {
  const out: Step[] = [{ t, op: 'kd', vk }];
  for (let r = t + 500; r < t + ms; r += 33) out.push({ t: r, op: 'kd', vk, repeat: true });
  out.push({ t: t + ms, op: 'ku', vk });
  return out;
}
function typeSeq(t0: number, vks: number[], gap = 140, hold = 70): Step[] {
  return vks.flatMap((vk, i) => tap(t0 + i * gap, vk, hold));
}
function every(t0: number, t1: number, dt: number, f: (t: number, i: number) => Step | Step[]): Step[] {
  const out: Step[] = [];
  let i = 0;
  for (let t = t0; t <= t1; t += dt, i++) {
    const s = f(t, i);
    if (Array.isArray(s)) out.push(...s);
    else out.push(s);
  }
  return out;
}
function typingBlock(t0: number): Step[] {
  return [
    // left hand only, right hand only, alternating
    ...typeSeq(t0, LEFT_KEYS.slice(0, 6), 130),
    ...typeSeq(t0 + 900, RIGHT_KEYS.slice(0, 6), 130),
    ...typeSeq(t0 + 1800, [VK.A, VK.J, VK.S, VK.K, VK.D, VK.L, VK.F, VK.SPACE, VK.J, VK.SPACE, VK.K, VK.SPACE], 120),
    // long press 2s with auto-repeat, then release
    ...holdKey(t0 + 3400, VK.K, 2000),
    ...typeSeq(t0 + 5700, [VK.E, VK.I, VK.ENTER], 160),
  ];
}
function sortSteps(steps: Step[]): Step[] {
  return steps
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.t - b.s.t || a.i - b.i)
    .map((x) => x.s);
}

function mk(s: Scenario): Scenario {
  return { ...s, steps: sortSteps(s.steps) };
}

const TYPING_LAYOUTS: Array<{ id: string; layout: Scenario['layout']; orientation: Scenario['orientation'] }> = [
  { id: 'S02-typing-65-cat', layout: '65', orientation: 'cat' },
  { id: 'S02-typing-65-viewer', layout: '65', orientation: 'viewer' },
  { id: 'S02-typing-98-cat', layout: '98', orientation: 'cat' },
  { id: 'S02-typing-108-cat', layout: '108', orientation: 'cat' },
  { id: 'S02-typing-macbook-cat', layout: 'macbook', orientation: 'cat' },
];

export const SCENARIOS: Scenario[] = [
  mk({
    id: 'S01-idle-60s',
    title: '无输入 60s（下午 2 点）：空闲小动作 + 入睡',
    covers: [8, 22],
    durationMs: 60000,
    steps: [{ t: 0, op: 'mm', nx: 0.5, ny: 0.6 }],
    checkpoints: [1000, 10000, 20000, 27000, 30000, 40000, 59900],
  }),
  mk({
    id: 'S01n-idle-night',
    title: '无输入 60s（凌晨 1 点）：深夜提前犯困',
    covers: [8, 22],
    clock: 'night',
    durationMs: 60000,
    steps: [{ t: 0, op: 'mm', nx: 0.5, ny: 0.6 }],
    checkpoints: [1000, 10000, 20000, 30000, 59900],
  }),
  ...TYPING_LAYOUTS.map((l) =>
    mk({
      id: l.id,
      title: `打字：左手 / 右手 / 空格交替 / 长按 2s / 松开（${l.layout} · ${l.orientation}）`,
      covers: [1],
      layout: l.layout,
      orientation: l.orientation,
      durationMs: 8000,
      steps: typingBlock(300),
      checkpoints: [500, 1300, 2300, 3000, 4500, 6200, 7900],
    }),
  ),
  mk({
    id: 'S03-tail-keys',
    title: '尾巴拍键 off/smart/edge/custom；双手占满按第三键；连打后 Enter；停顿 300ms 再拍',
    covers: [2],
    durationMs: 16000,
    steps: [
      // smart (default)
      { t: 0, op: 'call', m: 'setTailKeyConfig', args: ['smart', ['enter', 'space', 'bs', 'esc']] },
      ...typeSeq(200, [VK.A, VK.S, VK.D, VK.ENTER, VK.SPACE, VK.BS], 150),
      // both paws held + third key
      { t: 1400, op: 'kd', vk: VK.A },
      { t: 1450, op: 'kd', vk: VK.L },
      ...tap(1550, VK.ENTER, 120),
      ...tap(1750, VK.RSHIFT, 120),
      { t: 2000, op: 'ku', vk: VK.A },
      { t: 2000, op: 'ku', vk: VK.L },
      // burst then Enter
      ...typeSeq(2400, [VK.J, VK.K, VK.L, VK.I, VK.O, VK.ENTER], 70, 40),
      // pause 300ms then pat again
      ...tap(3200, VK.ENTER, 80),
      // off
      { t: 4000, op: 'call', m: 'setTailKeyConfig', args: ['off', ['enter', 'space', 'bs', 'esc']] },
      ...typeSeq(4200, [VK.ENTER, VK.SPACE, VK.BS, VK.ESC, VK.RIGHT], 180),
      // edge
      { t: 6000, op: 'call', m: 'setTailKeyConfig', args: ['edge', ['enter', 'space', 'bs', 'esc']] },
      ...typeSeq(6200, [VK.ENTER, VK.BS, VK.RSHIFT, VK.W, VK.A, VK.S, VK.D, VK.RIGHT, VK.ESC], 180),
      // custom
      { t: 8500, op: 'call', m: 'setTailKeyConfig', args: ['custom', ['up', 'down', 'left', 'right', 'p']] },
      ...typeSeq(8700, [VK.UP, VK.DOWN, VK.P, VK.ENTER, VK.SPACE, VK.A, VK.LEFT], 200),
      // back to smart: mouse busy + right hand busy
      { t: 11000, op: 'call', m: 'setTailKeyConfig', args: ['smart', ['enter', 'space', 'bs', 'esc']] },
      ...every(11000, 12000, 50, (t, i) => ({ t, op: 'mm', nx: 0.5 + 0.01 * (i % 7), ny: 0.5 })),
      { t: 11400, op: 'kd', vk: VK.K },
      ...tap(11600, VK.SPACE, 100),
      { t: 11900, op: 'ku', vk: VK.K },
      ...typeSeq(12600, [VK.ENTER, VK.SPACE, VK.ENTER], 300),
    ],
    checkpoints: [400, 1600, 2800, 3300, 4600, 6400, 9000, 11700, 13000, 15900],
  }),
  mk({
    id: 'S04-mouse',
    title: '鼠标移动、左/右/中键、滚轮、按住 11s 不松（丢失 MouseUp 兜底）',
    covers: [3, 4],
    durationMs: 20000,
    steps: [
      ...every(0, 1500, 33, (t, i) => ({ t, op: 'mm', nx: 0.3 + 0.4 * Math.sin(i / 8), ny: 0.5 + 0.2 * Math.cos(i / 11) })),
      { t: 1700, op: 'md', button: 'left' },
      { t: 1820, op: 'mu', button: 'left' },
      { t: 2200, op: 'md', button: 'right' },
      { t: 2320, op: 'mu', button: 'right' },
      { t: 2700, op: 'md', button: 'middle' },
      { t: 2820, op: 'mu', button: 'middle' },
      ...every(3200, 4200, 100, (t, i) => ({ t, op: 'wheel', delta: i % 2 ? -120 : 120 })),
      { t: 4600, op: 'md', button: 'left' },
      ...every(4700, 6000, 50, (t, i) => ({ t, op: 'mm', nx: 0.4 + i * 0.004, ny: 0.55 })),
      // never released → fallback after ~10s
    ],
    checkpoints: [800, 1750, 2250, 2750, 3700, 5000, 10000, 15000, 19900],
  }),
  mk({
    id: 'S05-type-mouse',
    title: '边移鼠标边打字（鼠标忙窗口两侧各取一点）',
    covers: [1, 3],
    durationMs: 6000,
    steps: [
      ...every(0, 1500, 33, (t, i) => ({ t, op: 'mm', nx: 0.45 + 0.002 * i, ny: 0.5 })),
      // inside 320ms window
      ...tap(1600, VK.A),
      ...tap(1700, VK.J),
      // outside 320ms but inside 900ms (dafeiyu) / 1.35s (3D)
      ...tap(2100, VK.A),
      ...tap(2200, VK.J),
      // well outside
      ...tap(3600, VK.A),
      ...tap(3700, VK.J),
      ...every(4000, 4600, 33, (t, i) => ({ t, op: 'mm', nx: 0.6 - 0.002 * i, ny: 0.5 })),
      ...typeSeq(4100, [VK.S, VK.K, VK.D, VK.L], 110),
    ],
    checkpoints: [1000, 1650, 2150, 3650, 4300, 5900],
  }),
  mk({
    id: 'S06-trackpad',
    title: '触控板：setTrackpad(true) + 触点序列',
    covers: [5],
    durationMs: 6000,
    steps: [
      { t: 0, op: 'call', m: 'setTrackpad', args: [true] },
      ...every(300, 1800, 33, (t, i) => ({ t, op: 'call', m: 'onTrackpad', args: [[{ id: 1, x: 0.2 + i * 0.012, y: 0.4 + 0.1 * Math.sin(i / 6) }]] })),
      { t: 1850, op: 'call', m: 'onTrackpad', args: [[]] },
      ...every(2200, 3000, 33, (t, i) => ({
        t,
        op: 'call',
        m: 'onTrackpad',
        args: [[{ id: 2, x: 0.4, y: 0.3 + i * 0.01 }, { id: 3, x: 0.55, y: 0.3 + i * 0.01 }]],
      })),
      { t: 3050, op: 'call', m: 'onTrackpad', args: [[]] },
      { t: 3300, op: 'md', button: 'left' },
      { t: 3420, op: 'mu', button: 'left' },
      ...tap(3800, VK.J),
      { t: 5000, op: 'call', m: 'setTrackpad', args: [false] },
    ],
    checkpoints: [1000, 2600, 3350, 3850, 5900],
  }),
  mk({
    id: 'S07-tablet',
    title: '数位板：setTabletActive(true) + 按下拖动',
    covers: [6],
    durationMs: 6000,
    steps: [
      { t: 0, op: 'call', m: 'setTabletActive', args: [true] },
      ...every(100, 600, 33, (t, i) => ({ t, op: 'mm', nx: 0.3 + i * 0.01, ny: 0.5 })),
      { t: 700, op: 'md', button: 'left' },
      ...every(733, 2500, 33, (t, i) => ({ t, op: 'mm', nx: 0.45 + 0.15 * Math.sin(i / 7), ny: 0.5 + 0.1 * Math.sin(i / 5) })),
      { t: 2550, op: 'mu', button: 'left' },
      ...typeSeq(3000, [VK.Z, VK.X, VK.SPACE], 200),
      { t: 4500, op: 'call', m: 'setTabletActive', args: [false] },
    ],
    checkpoints: [650, 1500, 2400, 3200, 5900],
  }),
  mk({
    id: 'S08-gamepad',
    title: '手柄：setGamepadActive(true) + 摇杆/按钮/扳机',
    covers: [7],
    durationMs: 7000,
    steps: [
      { t: 0, op: 'call', m: 'setGamepadActive', args: [true] },
      ...every(200, 1500, 33, (t, i) => ({ t, op: 'call', m: 'onGamepadState', args: [{ active: true, lx: Math.sin(i / 5), ly: Math.cos(i / 5) * 0.6, rx: 0, ry: 0, lt: 0, rt: 0, buttons: 0 }] })),
      ...every(1550, 2500, 33, (t, i) => ({ t, op: 'call', m: 'onGamepadState', args: [{ active: true, lx: 0, ly: 0, rx: 0.8 * Math.sin(i / 4), ry: -0.5, lt: 0, rt: 0, buttons: i % 10 < 5 ? 1 : 0 }] })),
      ...every(2550, 3500, 33, (t, i) => ({ t, op: 'call', m: 'onGamepadState', args: [{ active: true, lx: 0, ly: 0, rx: 0, ry: 0, lt: Math.min(1, i / 15), rt: i % 12 < 6 ? 1 : 0, buttons: (1 << 2) | (i % 8 < 4 ? 1 << 4 : 0) }] })),
      ...every(3550, 4300, 33, (t, i) => ({ t, op: 'call', m: 'onGamepadState', args: [{ active: true, lx: 0.5, ly: 0, rx: 0, ry: 0.5, lt: 0, rt: 0, buttons: (1 << 6) | (1 << 0) | (1 << 5) }] })),
      { t: 4350, op: 'call', m: 'onGamepadState', args: [{ active: true, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons: 0 }] },
      { t: 6000, op: 'call', m: 'setGamepadActive', args: [false] },
    ],
    checkpoints: [800, 2000, 3000, 4000, 5000, 6900],
  }),
  mk({
    id: 'S09-grumpy-wake',
    title: '自然入睡后突然按键（起床气）',
    covers: [9, 10],
    durationMs: 40000,
    steps: [
      { t: 0, op: 'mm', nx: 0.5, ny: 0.6 },
      ...tap(34000, VK.J, 90),
      ...typeSeq(34600, [VK.A, VK.K, VK.S], 150),
    ],
    checkpoints: [30000, 33900, 34100, 34500, 35500, 37000, 39900],
  }),
  mk({
    id: 'S10-key-mash',
    title: '连打生气：180ms 内 5 键 ×3；持续 10 CPS 3s',
    covers: [11],
    durationMs: 10000,
    steps: [
      ...typeSeq(300, [VK.A, VK.S, VK.D, VK.F, VK.J], 36, 25),
      ...typeSeq(800, [VK.K, VK.L, VK.A, VK.S, VK.D], 36, 25),
      ...typeSeq(1300, [VK.J, VK.K, VK.L, VK.F, VK.D], 36, 25),
      ...every(4000, 7000, 100, (t, i) => tap(t, i % 2 ? LEFT_KEYS[i % LEFT_KEYS.length] : RIGHT_KEYS[i % RIGHT_KEYS.length], 50)),
    ],
    checkpoints: [600, 1500, 2500, 5000, 7000, 9900],
  }),
  mk({
    id: 'S11-pet-head',
    title: '摸头：光标在头上往返 6 笔 → 停 → 等 6s',
    covers: [12, 14],
    durationMs: 10000,
    steps: [
      ...every(300, 2700, 33, (t, i) => ({ t, op: 'cursorZone', zone: 'head', dx: 28 * Math.sin((i / 12) * Math.PI), dy: 0 })),
      { t: 2800, op: 'cursor', relX: 0.95, relY: 0.1, over: false },
    ],
    checkpoints: [800, 1600, 2700, 4000, 6000, 9900],
  }),
  mk({
    id: 'S12-chin',
    title: '挠下巴：下巴区往返；再 applyRemotePet(chin)',
    covers: [13],
    durationMs: 9000,
    steps: [
      ...every(300, 2300, 33, (t, i) => ({ t, op: 'cursorZone', zone: 'chin', dx: 18 * Math.sin((i / 8) * Math.PI), dy: 0 })),
      { t: 2400, op: 'cursor', relX: 0.95, relY: 0.1, over: false },
      { t: 4500, op: 'pet', ev: { kind: 'pet', zone: 'chin', petX: 0 } },
      { t: 5200, op: 'pet', ev: { kind: 'pet', zone: 'head', petX: 0.2 } },
    ],
    checkpoints: [1200, 2300, 3500, 4700, 5500, 8900],
  }),
  mk({
    id: 'S13-boop',
    title: '点鼻子 boop：applyRemoteTap(nose)',
    covers: [15],
    durationMs: 5000,
    steps: [
      { t: 500, op: 'pet', ev: { kind: 'tap', zone: 'nose' } },
      { t: 3200, op: 'pet', ev: { kind: 'tap', zone: 'body' } },
      { t: 3800, op: 'pet', ev: { kind: 'tap', zone: 'head' } },
    ],
    checkpoints: [600, 900, 1500, 2500, 3300, 4900],
  }),
  mk({
    id: 'S14-tail-poke',
    title: '戳尾巴：6s 内 3 次 → 生气/老吴叫',
    covers: [16],
    durationMs: 9000,
    steps: [
      { t: 500, op: 'pet', ev: { kind: 'tap', zone: 'tail' } },
      { t: 2200, op: 'pet', ev: { kind: 'tap', zone: 'tail' } },
      { t: 3900, op: 'pet', ev: { kind: 'tap', zone: 'tail' } },
    ],
    checkpoints: [700, 2400, 4000, 4500, 5500, 8900],
  }),
  mk({
    id: 'S15-curious',
    title: '好奇：220ms 内大幅移动光标',
    covers: [17],
    durationMs: 6000,
    steps: [
      ...every(300, 520, 16, (t, i) => ({ t, op: 'mm', nx: 0.1 + i * 0.06, ny: 0.2 + i * 0.04 })),
      ...every(2500, 2720, 16, (t, i) => ({ t, op: 'mm', nx: 0.9 - i * 0.06, ny: 0.8 - i * 0.03 })),
    ],
    checkpoints: [400, 600, 1500, 2700, 3500, 5900],
  }),
  mk({
    id: 'S16-privacy',
    title: '隐私：打字中开隐私 → privacyTyping ×5 → 关',
    covers: [18],
    durationMs: 7000,
    steps: [
      ...typeSeq(200, [VK.A, VK.J, VK.S, VK.K], 140),
      { t: 800, op: 'call', m: 'setPrivacyMode', args: [true] },
      ...every(1200, 2000, 200, (t) => ({ t, op: 'call', m: 'onPrivacyTyping' })),
      ...tap(2300, VK.A),
      { t: 3500, op: 'call', m: 'setPrivacyMode', args: [false] },
      ...typeSeq(4200, [VK.D, VK.L], 140),
    ],
    checkpoints: [700, 1100, 1700, 2400, 3400, 3900, 6900],
  }),
  mk({
    id: 'S17-drag',
    title: '拎起拖拽：setDragging(true) + 左右甩 3 次 + 松手',
    covers: [19, 24],
    durationMs: 8000,
    steps: [
      { t: 300, op: 'call', m: 'setDragging', args: [true, 0] },
      ...every(500, 2300, 33, (t, i) => ({ t, op: 'call', m: 'updateDragVelocity', args: [Math.round(1800 * Math.sin((i / 9) * Math.PI)), 0] })),
      { t: 2400, op: 'call', m: 'updateDragVelocity', args: [0, 0] },
      { t: 3000, op: 'call', m: 'setDragging', args: [false, 0] },
    ],
    checkpoints: [400, 1200, 2000, 2900, 3300, 4500, 7900],
  }),
  mk({
    id: 'S18-peek',
    title: '贴边偷看：left / right / preview / hover / 从边拖出',
    covers: [20],
    durationMs: 14000,
    steps: [
      { t: 300, op: 'call', m: 'setPeekEdge', args: ['left'] },
      { t: 2500, op: 'cursorZone', zone: 'head' },
      { t: 3500, op: 'cursor', relX: 0.95, relY: 0.05, over: false },
      { t: 4200, op: 'call', m: 'setPeekEdge', args: ['none'] },
      { t: 5500, op: 'call', m: 'setPeekEdge', args: ['right'] },
      { t: 7500, op: 'call', m: 'setDragging', args: [true, 0] },
      { t: 7600, op: 'call', m: 'setPeekEdge', args: ['none'] },
      { t: 8200, op: 'call', m: 'setDragging', args: [false, 0] },
      { t: 9000, op: 'call', m: 'setPeekPreview', args: ['left'] },
      { t: 10500, op: 'call', m: 'setPeekPreview', args: ['none'] },
    ],
    checkpoints: [1500, 2800, 4000, 5000, 7000, 8000, 9900, 13900],
  }),
  mk({
    id: 'S19-treat-auto',
    title: '喂猫条：startTreatMode + setTreatAutoDemo(true) 跑满一轮',
    covers: [21],
    durationMs: 22000,
    steps: [
      { t: 300, op: 'call', m: 'startTreatMode' },
      { t: 400, op: 'call', m: 'setTreatAutoDemo', args: [true] },
    ],
    checkpoints: [1000, 3000, 5000, 8000, 11000, 15000, 21900],
  }),
  mk({
    id: 'S19b-treat-esc',
    title: '喂猫条：手动指针挤压 → Esc 中断（stopTreatMode）',
    covers: [21],
    durationMs: 8000,
    steps: [
      { t: 300, op: 'call', m: 'startTreatMode', args: ['tuna'] },
      ...every(500, 2500, 33, (t, i) => ({ t, op: 'call', m: 'setTreatPointer', args: [210 + 40 * Math.sin(i / 10), 150 + i * 1.5, i > 30] })),
      { t: 3000, op: 'call', m: 'stopTreatMode' },
    ],
    checkpoints: [600, 1500, 2500, 3100, 4500, 7900],
  }),
  mk({
    id: 'S20-demos',
    title: '各动作 demo：doze/yawn/stretch/groom/knead/scruff/dizzy/boop/chin/tailPoke',
    covers: [22, 24],
    durationMs: 36000,
    steps: [
      'triggerDozeDemo',
      'triggerYawnDemo',
      'triggerStretchDemo',
      'triggerGroomDemo',
      'triggerKneadDemo',
      'triggerScruffDemo',
      'triggerDizzyDemo',
      'triggerBoopDemo',
      'triggerChinScratchDemo',
      'triggerTailPokeDemo',
    ].map((m, i) => ({ t: 300 + i * 3500, op: 'call' as const, m })),
    checkpoints: [1300, 4800, 8300, 11800, 15300, 18800, 22300, 25800, 29300, 32800, 35900],
  }),
  mk({
    id: 'S21-call-name',
    title: '叫名字：无名牌 / 有名牌',
    covers: [23],
    durationMs: 8000,
    steps: [
      { t: 300, op: 'call', m: 'callCatByName' },
      {
        t: 3500,
        op: 'call',
        m: 'setNameTag',
        args: [{ enabled: true, name: 'Kuro', material: 'gold', strap: 'red', withBell: true, size: 'standard', fontStyle: 'rounded', showPawIcon: true }],
      },
      { t: 4000, op: 'pet', ev: { kind: 'callName' } },
    ],
    checkpoints: [500, 1500, 3800, 4300, 5500, 7900],
  }),
  mk({
    id: 'S22-agent-status',
    title: 'AI 伴侣状态：working(autoType)/thinking/waiting/done/error，多会话',
    covers: [25, 26, 27, 28, 29],
    durationMs: 24000,
    steps: [
      { t: 300, op: 'agent', ev: { kind: 'status', status: 'working', source: 'Claude', session: 'claude-a', autoType: true, tool: 'Edit' } },
      { t: 4000, op: 'agent', ev: { kind: 'status', status: 'thinking', source: 'Codex', session: 'codex-b' } },
      { t: 6500, op: 'agent', ev: { kind: 'status', status: 'waiting', source: 'Claude', session: 'claude-a' } },
      { t: 10000, op: 'agent', ev: { kind: 'status', status: 'done', source: 'Codex', session: 'codex-b' } },
      { t: 10600, op: 'agent', ev: { kind: 'status', status: 'working', source: 'Codex', session: 'codex-b', tool: 'Bash' } },
      { t: 13000, op: 'agent', ev: { kind: 'status', status: 'error', source: 'Claude', session: 'claude-a', text: '构建失败' } },
      { t: 16000, op: 'agent', ev: { kind: 'status', status: 'done', source: 'Claude', session: 'claude-a' } },
      { t: 17000, op: 'agent', ev: { kind: 'bubble', source: 'Codex', session: 'codex-b', text: '自定义气泡' } },
      { t: 19000, op: 'agent', ev: { kind: 'status', status: 'idle', source: 'Codex', session: 'codex-b' } },
    ],
    checkpoints: [1500, 3500, 4600, 7000, 10300, 12000, 13500, 16500, 17500, 23900],
  }),
  mk({
    id: 'S23-agent-actions',
    title: 'AI 伴侣 action：happy/pet/wag/angry/boop/chin/dizzy/curious/sleep/wake/tail_pat',
    covers: [30],
    durationMs: 36000,
    steps: ['happy', 'pet', 'wag', 'angry', 'boop', 'chin', 'dizzy', 'curious', 'sleep', 'wake', 'tail_pat'].map((a, i) => ({
      t: 300 + i * 3200,
      op: 'agent' as const,
      ev: { kind: 'action', action: a, source: 'MCP', sound: true },
    })),
    checkpoints: [800, 4000, 7200, 10400, 13600, 16800, 20000, 23200, 26400, 29600, 32800, 35900],
  }),
  mk({
    id: 'S24-emotions',
    title: '表情：applyPetInteraction emotion 全部别名（hotkey 来源）',
    covers: [31, 32],
    durationMs: 33000,
    steps: ['happy', 'pet', 'angry', 'cross', 'boop', 'sneeze', 'chin', 'heart', 'hearts', 'dizzy', 'sleep', 'nap', 'curious', 'wake', 'reset'].map(
      (e, i) => ({ t: 300 + i * 2100, op: 'pet' as const, ev: { kind: 'emotion', emotion: e, source: 'hotkey' } }),
    ),
    checkpoints: [900, 5100, 9300, 13500, 17700, 21900, 26100, 30300, 32900],
  }),
  mk({
    id: 'S25-accessories',
    title: '配饰：耳机开关、游戏模式、项圈/名牌',
    covers: [33],
    durationMs: 8000,
    steps: [
      { t: 300, op: 'call', m: 'setHeadphones', args: [true] },
      { t: 1500, op: 'call', m: 'setGameActive', args: [true] },
      ...typeSeq(1800, [VK.W, VK.A, VK.S, VK.D], 150),
      { t: 3000, op: 'call', m: 'setGameActive', args: [false] },
      { t: 3200, op: 'call', m: 'setHeadphones', args: [false] },
      { t: 4200, op: 'call', m: 'setCollar', args: ['red'] },
      {
        t: 4300,
        op: 'call',
        m: 'setNameTag',
        args: [{ enabled: true, name: '小黑', material: 'silver', strap: 'blue', withBell: false, size: 'standard', fontStyle: 'rounded', showPawIcon: false }],
      },
      ...typeSeq(5000, [VK.J, VK.K], 200),
    ],
    checkpoints: [1200, 2200, 3100, 4000, 4800, 7900],
  }),
  mk({
    id: 'S26-overlays',
    title: '覆盖层：按键气泡开/关、鼠标徽章',
    covers: [34],
    durationMs: 6000,
    steps: [
      ...typeSeq(200, [VK.A, VK.J, VK.SPACE, VK.ENTER], 150),
      { t: 1200, op: 'md', button: 'left' },
      { t: 1300, op: 'mu', button: 'left' },
      { t: 1500, op: 'md', button: 'right' },
      { t: 1600, op: 'mu', button: 'right' },
      { t: 2500, op: 'set', field: 'showKeyBubbles', value: false },
      ...typeSeq(2700, [VK.A, VK.J, VK.SPACE], 150),
      { t: 3500, op: 'md', button: 'left' },
      { t: 3600, op: 'mu', button: 'left' },
      { t: 4500, op: 'set', field: 'showKeyBubbles', value: true },
    ],
    checkpoints: [500, 900, 1400, 1700, 3000, 3700, 5900],
  }),
  mk({
    id: 'S27-cross-tail-keys',
    title: '生气时按键：smart 双手占满按第三键 / 连打后 Enter / 鼠标+右手忙；custom、edge 也按 —— 拍板 13：生气一律不出尾巴',
    covers: [2, 11],
    durationMs: 9000,
    steps: [
      { t: 300, op: 'pet', ev: { kind: 'emotion', emotion: 'angry', source: 'hotkey' } },
      // smart: both paws held + third key
      { t: 600, op: 'kd', vk: VK.A },
      { t: 650, op: 'kd', vk: VK.L },
      ...tap(750, VK.ENTER, 120),
      ...tap(950, VK.RSHIFT, 120),
      { t: 1200, op: 'ku', vk: VK.A },
      { t: 1200, op: 'ku', vk: VK.L },
      // smart: burst then Enter
      ...typeSeq(1500, [VK.J, VK.K, VK.L, VK.I, VK.O, VK.ENTER], 70, 40),
      // smart: mouse busy + right hand busy, then Enter
      ...every(2300, 2900, 50, (t, i) => ({ t, op: 'mm', nx: 0.5 + 0.01 * (i % 7), ny: 0.5 })),
      { t: 2500, op: 'kd', vk: VK.J },
      ...tap(2560, VK.ENTER, 100),
      { t: 2800, op: 'ku', vk: VK.J },
      // custom: Enter is a tail key
      { t: 3200, op: 'call', m: 'setTailKeyConfig', args: ['custom', ['enter', 'space', 'bs', 'esc']] },
      ...typeSeq(3300, [VK.ENTER, VK.BS], 150),
      // edge: right-edge keys
      { t: 3700, op: 'call', m: 'setTailKeyConfig', args: ['edge', ['enter', 'space', 'bs', 'esc']] },
      ...typeSeq(3800, [VK.ENTER, VK.BS, VK.RSHIFT], 150),
      { t: 4400, op: 'call', m: 'setTailKeyConfig', args: ['smart', ['enter', 'space', 'bs', 'esc']] },
    ],
    checkpoints: [500, 800, 1700, 2600, 3400, 3900, 5000, 8900],
  }),
  mk({
    id: 'S28-sleep-status',
    title: '托管模式（embedded）入睡与 getSleepStatus 采样：20 s 入睡、上报阈值 20 s；按键唤醒后再采样 —— 拍板 10',
    covers: [8, 9],
    durationMs: 26000,
    embedded: true,
    steps: [
      ...[100, 5000, 10000, 15000, 19000, 19900, 20100, 20500, 22000, 23050, 25900].map((t) => ({ t, op: 'probe' as const, m: 'getSleepStatus' })),
      ...tap(23000, VK.J, 70),
    ],
    checkpoints: [1000, 19500, 21500, 23100, 25900],
  }),
];

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
