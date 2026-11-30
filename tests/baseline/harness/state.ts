/**
 * Engine state capture for the baseline trace.
 *
 * - `captureState(engine)`: generic, reflection-based snapshot of every scalar field of the
 *   engine (and of plain nested objects / springs / vectors / Sets / small arrays), so the
 *   per-frame hash covers the *whole* brain + pose state without hand-maintaining a list.
 *   DOM nodes, canvases, WebGL/three.js scene objects, materials and textures are skipped.
 * - `discreteFields(state)`: the flattened booleans / strings / nulls (+ "mode"/"kind" like
 *   values) used to build the event timeline (state switches, limb mode switches …).
 * - `fnv1a64(str)`: fast deterministic hash used for the per-frame chain.
 */

const SKIP_KEYS = new Set([
  'canvas',
  'ctx',
  'renderer',
  'scene',
  'camera',
  'desk',
  'furSystem',
  'kbCacheCanvas',
  'raycaster',
  'onAfterRender',
  'onDeepSleep',
  'onInteractionSync',
  'onTreatUpdate',
  // dafeiyu sprite images / caches
  'sprites',
  'hairBangsCanvas',
]);

const VALUE_CLASSES = new Set(['Spring', 'Spring1D', 'Vector2', 'Vector3', 'Vector4', 'Quaternion', 'Euler', 'Color']);

function isPlain(v: any): boolean {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  if (proto === Object.prototype || proto === null) return true;
  const name = proto?.constructor?.name;
  return VALUE_CLASSES.has(name);
}

function num(v: number): number | string {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Inf';
  if (v === -Infinity) return '-Inf';
  if (Object.is(v, -0)) return 0;
  return v;
}

function capture(v: any, depth: number): any {
  if (v === null || v === undefined) return null;
  const tv = typeof v;
  if (tv === 'number') return num(v);
  if (tv === 'boolean' || tv === 'string') return v;
  if (tv === 'function' || tv === 'symbol' || tv === 'bigint') return undefined;
  if (depth <= 0) return undefined;
  if (v instanceof Set) {
    const arr = [...v].filter((x) => typeof x === 'number' || typeof x === 'string');
    return arr.length === v.size ? arr.map((x) => (typeof x === 'number' ? num(x) : x)) : undefined;
  }
  if (v instanceof Map) {
    if (v.size > 256) return undefined;
    const out: Record<string, any> = {};
    for (const [k, val] of v) {
      if (typeof k !== 'string' && typeof k !== 'number') return undefined;
      const c = capture(val, depth - 1);
      if (c !== undefined) out[String(k)] = c;
    }
    return out;
  }
  if (Array.isArray(v)) {
    if (v.length > 400) return { len: v.length };
    const out: any[] = [];
    for (const x of v) {
      const c = capture(x, depth - 1);
      out.push(c === undefined ? null : c);
    }
    return out;
  }
  if (typeof Element !== 'undefined' && v instanceof Element) return undefined;
  if (!isPlain(v)) return undefined;
  const out: Record<string, any> = {};
  for (const k of Object.keys(v)) {
    if (SKIP_KEYS.has(k)) continue;
    const c = capture(v[k], depth - 1);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

/**
 * Legacy view (P1/B3+): the engine's original own-field order, plus the sub-objects that now
 * own some of those fields (Scene2D …). See legacyKeys.ts.
 */
export interface LegacyView {
  keys: readonly string[];
  parts: readonly any[];
  /** P1/B5: legacy keys no object owns any more → their initial value (see legacyKeys.ts RETIRED_KEYS_3D). */
  retired?: Readonly<Record<string, unknown>>;
}

const hasOwn = (o: any, k: string) => o != null && Object.prototype.hasOwnProperty.call(o, k);

/** Snapshot every scalar / plain-nested own field of an engine instance (depth ≤ 4). */
export function captureState(engine: any, extra?: Record<string, any>, view?: LegacyView): Record<string, any> {
  const out: Record<string, any> = {};
  if (view) {
    // Same keys, same order, same values as the pre-split engine: read each legacy key from
    // whichever object owns it now; then any field that is new on the engine itself.
    const legacy = new Set(view.keys);
    for (const k of view.keys) {
      if (SKIP_KEYS.has(k)) continue;
      const src = hasOwn(engine, k)
        ? engine
        : view.parts.find((p) => hasOwn(p, k)) ?? (view.retired && hasOwn(view.retired, k) ? view.retired : undefined);
      if (src === undefined) throw new Error(`legacy state key "${k}" is owned by neither the engine nor its parts`);
      const c = capture(src[k], 4);
      if (c !== undefined) out[k] = c;
    }
    for (const k of Object.keys(engine)) {
      if (legacy.has(k) || SKIP_KEYS.has(k)) continue;
      const c = capture(engine[k], 4);
      if (c !== undefined) out[k] = c;
    }
  } else {
    for (const k of Object.keys(engine)) {
      if (SKIP_KEYS.has(k)) continue;
      const c = capture(engine[k], 4);
      if (c !== undefined) out[k] = c;
    }
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      const c = capture(v, 5);
      if (c !== undefined) out[k] = c;
    }
  }
  return out;
}

/** Flatten to "a.b.c" → scalar for discrete (non-continuous) values. */
export function discreteFields(state: Record<string, any>): Map<string, string | boolean | null> {
  const out = new Map<string, string | boolean | null>();
  const walk = (v: any, path: string, depth: number) => {
    if (v === null) {
      out.set(path, null);
      return;
    }
    const tv = typeof v;
    if (tv === 'boolean' || tv === 'string') {
      out.set(path, v);
      return;
    }
    if (tv !== 'object' || depth <= 0) return;
    if (Array.isArray(v)) {
      // Sets of held keys etc. are arrays of numbers/strings → record as one token
      if (v.length <= 16 && v.every((x) => typeof x === 'number' || typeof x === 'string')) {
        const looksLikeKeys = /held|Vks|Keys|tailKeyIdSet/i.test(path);
        if (looksLikeKeys) out.set(path, `[${v.join(',')}]`);
      }
      return;
    }
    for (const k of Object.keys(v)) walk(v[k], path ? `${path}.${k}` : k, depth - 1);
  };
  walk(state, '', 4);
  return out;
}

/** FNV-1a 64-bit over a string (as two 32-bit lanes), returned as 16 hex chars. */
export function fnv1a64(str: string, seed = '00000000000000000000'): string {
  let h1 = 0x811c9dc5 ^ parseInt(seed.slice(0, 8) || '0', 16);
  let h2 = 0x050c5d1f ^ parseInt(seed.slice(8, 16) || '0', 16);
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((h1 >>> 16) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** Read a dotted path from an object (for the curated sample columns). */
export function readPath(obj: any, path: string): any {
  let cur = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    if (cur instanceof Set) cur = [...cur];
    cur = cur[part];
  }
  if (cur instanceof Set) return [...cur].sort();
  if (cur && typeof cur === 'object' && 'x' in cur && 'y' in cur && Object.keys(cur).length <= 4) {
    return { x: cur.x, y: cur.y, ...(typeof cur.z === 'number' ? { z: cur.z } : {}) };
  }
  return cur;
}
