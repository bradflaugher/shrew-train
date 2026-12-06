// Shrew Train · Cached Canvas 2D paintings and animated grid actors.

import { TILE, DIRS, DIR_LIST, computeSupport, stepState } from './engine.js';

export const THEMES = Object.freeze({
  moonlit: Object.freeze({
    id: 'moonlit', name: 'Moonlit Moss',
    sky: ['#131b31', '#293c48', '#3b5956'],
    skyMid: '#19282b', moonColor: '#f8e2b0', haze: '#a8b9a1',
    distant: ['#2c4148', '#344c50', '#40595a', '#4a6562'],
    middle: ['#162f35', '#224047', '#2d5351', '#395953'],
    foreground: ['#101f25', '#172d32', '#1e3a3c', '#2a4945'],
    loam: ['#2e2426', '#463334', '#57403a', '#6f5346', '#856553'],
    moss: ['#2e4640', '#47674e', '#698358', '#92a66a', '#c1bc7c'],
    mossBright: '#a9bc79', mushroomCap: '#78c5b4',
    fireflyA: '#f3ce87', fireflyB: '#b1d5ae', abyssMist: '#90b6b0',
    brambleThorn: '#d98187', exitGlow: '#ffbc69',
  }),
  glade: Object.freeze({
    id: 'glade', name: 'Mushroom Glade',
    sky: ['#1b1931', '#3c3659', '#575470'],
    skyMid: '#29263d', moonColor: '#f5dfca', haze: '#b0a6ca',
    distant: ['#393954', '#4b4a65', '#575873', '#62617e'],
    middle: ['#24273f', '#323650', '#404868', '#4a5170'],
    foreground: ['#1a2032', '#252842', '#332f4c', '#45405b'],
    loam: ['#272232', '#393043', '#4f3d55', '#695269', '#836779'],
    moss: ['#25454a', '#3e6261', '#5e8a83', '#87a798', '#b7c6b1'],
    mossBright: '#9ebcb0', mushroomCap: '#e0a5c1',
    fireflyA: '#f7cca5', fireflyB: '#a7d9d5', abyssMist: '#a6a5d2',
    brambleThorn: '#e08ca6', exitGlow: '#ffc275',
  }),
  hollow: Object.freeze({
    id: 'hollow', name: 'Autumn Hollow',
    sky: ['#211b2d', '#4e3546', '#775252'],
    skyMid: '#38262c', moonColor: '#ffdda8', haze: '#d29e7f',
    distant: ['#523b47', '#604653', '#725158', '#845e5b'],
    middle: ['#382a35', '#54403e', '#6c4946', '#8a5b4c'],
    foreground: ['#221d28', '#382c34', '#49313b', '#64433e'],
    loam: ['#312328', '#4a3330', '#604238', '#7b513e', '#9b6d52'],
    moss: ['#534834', '#77613c', '#aa7a4c', '#c59559', '#e2b16e'],
    mossBright: '#d9ac73', mushroomCap: '#e89964',
    fireflyA: '#ffe0a0', fireflyB: '#edab8c', abyssMist: '#b88880',
    brambleThorn: '#ed9291', exitGlow: '#ffc270',
  }),
});

export const THEME_ORDER = Object.freeze(['moonlit', 'glade', 'hollow']);

const TAIL_PINK = '#d8a297';
const TAU = Math.PI * 2;
const SHREW_POSES = {
  relaxed: { tilt: 0, height: 0, width: 1, depth: 1 },
  anchor: { tilt: -0.11, height: 0.09, width: 1.05, depth: 0.77 },
  bridge: { tilt: -0.04, height: -0.04, width: 1.13, depth: 0.88 },
  boost: { tilt: -0.65, height: -0.06, width: 0.97, depth: 0.98 },
  climb: { tilt: -0.16, height: 0.14, width: 0.94, depth: 1 },
  hang: { tilt: -1.36, height: -0.065, width: 1.21, depth: 0.87 },
};
// The painted top of a sapling fork or stone sits below the grid cell edge.
const FOOTING_Y = { ground: 0, nest: 0.25, stone: 0.11 };

function caravanStructure(level, { train, strays, stones, facing }, falling = false) {
  const key = (x, y) => y * level.width + x;
  const nests = new Set(strays.map(({ x, y }) => key(x, y)));
  const { groundedStones } = computeSupport(level, train, strays, stones);
  const groundedRocks = new Set();
  for (const i of groundedStones) groundedRocks.add(key(stones[i].x, stones[i].y));
  const footingUnder = (seg) => {
    const y = seg.y + 1;
    if (falling || y < 0 || y >= level.height) return null;
    if (level.grid[y][seg.x] === TILE.GROUND) return 'ground';
    if (nests.has(key(seg.x, y))) return 'nest';
    if (groundedRocks.has(key(seg.x, y))) return 'stone';
    return null;
  };
  const footings = train.map(footingUnder);
  const hasAirborne = footings.some((surface) => !surface);

  // Walk the chain from both ends to find the nearest footing for each shrew.
  // A vertical link above that footing is a lift. Below it, the same link is a grip.
  const distance = [];
  let steps = Infinity;
  for (let i = 0; i < train.length; i++) {
    steps = footings[i] ? 0 : steps + 1;
    distance.push(steps);
  }
  steps = Infinity;
  for (let i = train.length - 1; i >= 0; i--) {
    steps = footings[i] ? 0 : steps + 1;
    distance[i] = Math.min(distance[i], steps);
  }
  const byCell = new Map(train.map(({ x, y }, i) => [key(x, y), i]));
  const lifts = new Set();
  const perches = new Set();
  const hangs = new Set();
  const grips = new Map();
  for (let i = 0; i < train.length; i++) {
    const { x, y } = train[i];
    const above = byCell.get(key(x, y - 1));
    if (above !== undefined) {
      const lift = distance[i] < Infinity && distance[i] <= distance[above];
      if (lift) {
        lifts.add(i);
        perches.add(above);
      } else {
        hangs.add(i);
      }
      grips.set(`${i}:${above}`, { from: i, to: above, kind: 'up' });
    }
  }
  const reaching = new Set([...lifts, ...hangs]);
  for (let i = 1; i < train.length; i++) {
    if (train[i].y !== train[i - 1].y) continue;
    if (footings[i] && footings[i - 1]) {
      grips.set(`${i}:${i - 1}:tail`, { from: i, to: i - 1, kind: 'tail' });
    } else {
      // At a bend, let the partner take the horizontal grip if the follower is lifting.
      const from = reaching.has(i) && !reaching.has(i - 1) ? i - 1 : i;
      const to = from === i ? i - 1 : i;
      grips.set(`${from}:${to}:across`, { from, to, kind: 'across', onePaw: reaching.has(from) });
      reaching.add(from);
    }
  }
  const poses = train.map((seg, i) => {
    const ahead = train[i - 1];
    const behind = train[i + 1];
    const grounded = Boolean(footings[i]);
    const anchor = grounded && hasAirborne;
    const lift = lifts.has(i);
    const perch = perches.has(i);
    const role = anchor ? 'anchor' : lift ? 'boost' : hangs.has(i) ? 'hang'
      : perch ? 'climb' : !grounded ? 'bridge' : 'relaxed';
    const load = (ahead && !footings[i - 1] ? ahead.x - seg.x : 0)
      + (behind && !footings[i + 1] ? behind.x - seg.x : 0);
    const face = Math.sign((i === 0 ? DIRS[facing]?.dx : ahead.x - seg.x) || load
      || (behind && seg.x - behind.x) || (facing === 'left' ? -1 : 1));
    return { role, face, grounded, lift, perch,
      reach: reaching.has(i),
      looseTail: !grips.has(`${i + 1}:${i}:tail`),
      lean: anchor ? -Math.sign(load) * 0.055 : 0,
      surface: FOOTING_Y[footings[i]] ?? 0 };
  });
  return { poses, grips };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInQuad(t) {
  return t * t;
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function roundRectPath(ctx, x, y, w, h, rTL, rTR, rBR, rBL) {
  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  if (rTR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  if (rBR > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  if (rBL > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

// All detail uses seeded brushwork so the composition survives reflows and theme changes.
function brushRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function pick(colors, random) {
  return colors[Math.floor(random() * colors.length)];
}

function paint(ctx, color, path) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
}

function line(ctx, color, width, path) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(path));
}

function dab(ctx, color, x, y, width, height, angle = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, width, height, angle, 0, TAU);
  ctx.fill();
}

function wash(ctx, x, y, rx, ry, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color.slice(0, 7) + '00');
  dab(ctx, gradient, 0, 0, 1, 1);
  ctx.restore();
}

function foliage(ctx, random, colors, x, y, rx, ry, count, tilt = 0.85) {
  for (let i = 0; i < count; i++) {
    const angle = random() * TAU;
    const radius = Math.sqrt(random());
    const dx = Math.cos(angle) * radius;
    const dy = Math.sin(angle) * radius;
    const brush = 0.06 + random() * 0.18;
    dab(ctx, pick(colors, random), x + dx * rx, y + dy * ry,
      rx * brush, ry * brush * (0.55 + random() * 0.8), (random() - 0.5) * tilt);
  }
}

function fern(ctx, x, y, size, lean, colors) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(size, size);
  line(ctx, colors[1], 0.042, 'M0 0 Q-.07 -.55 .22 -1');
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const bx = 0.18 * t * t;
    const by = -0.16 - t * 0.72;
    const span = 0.32 * (1 - t) + 0.05;
    for (const side of [-1, 1]) {
      const dx = span * side;
      paint(ctx, colors[(i + Number(side > 0)) % colors.length],
        `M${bx} ${by} q${dx * 0.35} -.18 ${dx} -.17 q${-dx * 0.14} .12 ${-dx} .17Z`);
    }
  }
  ctx.restore();
}

function mushroom(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  wash(ctx, 0, -0.65, 1.25, 1.03, color + '36');
  line(ctx, '#bfa080', 0.16, 'M-.04 0 Q.08 -.31 0 -.63');
  paint(ctx, '#6a493f', 'M-.47 -.56 Q-.31 -.94 -.03 -.99 Q.32 -1.02 .49 -.59 Q.07 -.42 -.47 -.56Z');
  paint(ctx, color, 'M-.47 -.6 Q-.37 -.99 -.06 -1 Q.29 -1.07 .49 -.63 Q.12 -.53 -.47 -.6Z');
  line(ctx, '#fff0be8c', 0.045, 'M-.33 -.72 Q-.19 -.93 .09 -.94');
  dab(ctx, '#fff0c3b0', 0.17, -0.78, 0.045, 0.04);
  ctx.restore();
}

/** Four-point twinkle star centred on the origin. */
function starPath(ctx, r) {
  const k = r * 0.24;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(k * 0.4, -k * 0.4, r, 0);
  ctx.quadraticCurveTo(k * 0.4, k * 0.4, 0, r);
  ctx.quadraticCurveTo(-k * 0.4, k * 0.4, -r, 0);
  ctx.quadraticCurveTo(-k * 0.4, -k * 0.4, 0, -r);
  ctx.closePath();
}

export class Renderer2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = THEMES.moonlit;
    this.level = null;
    this.state = null;
    this.prevState = null;

    // Animation state
    this.anim = null;
    this.pending = [];
    this.recruitPulse = 0;
    this.landBounce = 0;
    this.oopsShake = 0;
    this.oopsFlash = 0;
    this.sinkT = 0;
    this.winStart = 0;
    this.unlockT = 0;
    this.bumpT = 0;
    this.bumpDir = null;
    this.hintDir = null;
    this.hintUntil = 0;

    // Derived per-position facts (recomputed whenever the state changes)
    this.validDirs = [];
    this.structure = null;

    // Tap-adjacent indicator state
    this.tapHints = false;
    this.tapAlpha = 0;
    this.tapFlash = 0;
    this.pointerCell = null;
    this.pointerPressed = false;
    this.cellGlow = { up: 0, right: 0, down: 0, left: 0 };

    // Layout metrics (CSS pixels)
    this.viewW = 800;
    this.viewH = 600;
    this.dpr = 1;
    this.tileSize = 56;
    this.originX = 0;
    this.originY = 0;
    this.playArea = null;

    const mq = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this.reducedMotion = Boolean(mq && mq.matches);
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', (e) => { this.reducedMotion = e.matches; });
    }

    // Ambient fireflies & burst particles
    this.fireflies = [];
    this.particles = [];
    this._sprites = new Map();
    this._bg = null;
    this._bgKey = '';
    this._terrain = null;
    this._terrainKey = '';
    this._props = new Map();
    this._portraits = new Map();
    this._initScenery();

    this._raf = null;
    this._lastTime = 0;
  }

  _initScenery() {
    this.fireflies = [];
    for (let i = 0; i < 34; i++) {
      this.fireflies.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.012,
        vy: -0.004 - Math.random() * 0.008,
        phase: Math.random() * TAU,
        speed: 1.2 + Math.random() * 2.0,
        size: 1.5 + Math.random() * 2.6,
        alt: i % 3 === 0,
        fg: i % 5 === 0,
      });
    }
  }

  setTheme(themeId) {
    this.theme = THEMES[themeId] || THEMES.moonlit;
  }

  setLevel(level, state) {
    this.level = level;
    this._terrainKey = '';
    this.state = state;
    this.prevState = state;
    this.anim = null;
    this.pending = [];
    this.hintDir = null;
    this.particles = [];
    this.winStart = 0;
    this.sinkT = 0;
    this.oopsShake = 0;
    this.oopsFlash = 0;
    this.landBounce = 0;
    this.recruitPulse = 0;
    this.bumpT = 0;
    this.tapAlpha = 0;
    this.unlockT = state.strays.length === 0 ? 1 : 0;
    this._refreshDerived();
    this.resize();
  }

  /** The viewport rectangle (CSS px) left free by the HUD and controls. */
  setPlayArea(rect) {
    this.playArea = rect && rect.right > rect.left && rect.bottom > rect.top ? rect : null;
    this._computeLayout();
  }

  /** Show soft markers on the tiles next to the lead shrew that can be tapped. */
  setTapHints(on) {
    this.tapHints = Boolean(on);
  }

  /** Cell currently under the pointer (hover or press), or null. */
  setPointerCell(cell, pressed = false) {
    this.pointerCell = cell || null;
    this.pointerPressed = Boolean(cell) && pressed;
  }

  /** Briefly light up the tappable tiles — used when a tap lands somewhere unreachable. */
  flashTapHints() {
    this.tapFlash = 1;
  }

  /** A blocked move: the caravan leans into the obstacle and springs back. */
  bump(dir) {
    if (!DIRS[dir]) return;
    this.bumpDir = dir;
    this.bumpT = 1;
  }

  /**
   * Animate from `prevState` to `nextState`. The step and the fall are separate phases:
   * the caravan scurries one tile, then drops under gravity (accelerating), and every
   * effect — dust, sparkles, shake — fires at the moment it visually happens.
   * Returns `{ duration, landAt }` in ms so audio can be synced to the touchdown.
   */
  transitionState(prevState, nextState, events = {}) {
    const ev = events || {};
    const now = performance.now();
    const hadStrays = prevState && prevState.strays.length > 0;
    this.prevState = prevState;
    this.state = nextState;
    this.hintDir = null;
    this.pending = [];
    this.winStart = 0;
    this.sinkT = 0;
    this.tapAlpha = 0;
    if (ev.rewind) {
      this.oopsShake = 0;
      this.oopsFlash = 0;
      this.landBounce = 0;
    }

    const rewind = Boolean(ev.rewind);
    const fallSteps = ev.fallSteps || 0;
    const stepMs = rewind ? 110 : 125;
    const fallDelay = fallSteps > 0 ? stepMs * 0.7 : 0;
    const fallMs = fallSteps > 0 ? Math.min(520, 150 * Math.sqrt(fallSteps)) : 0;

    // Stones animate by index; if one tumbled into the abyss the indices shifted, so snap.
    const stonesMatch = Boolean(prevState) && prevState.stones.length === nextState.stones.length;
    let stoneDrop = 0;
    if (stonesMatch && !rewind) {
      for (let i = 0; i < nextState.stones.length; i++) {
        stoneDrop = Math.max(stoneDrop, nextState.stones[i].y - prevState.stones[i].y);
      }
    }
    const stoneMs = stoneDrop > 0 ? Math.min(520, 150 * Math.sqrt(stoneDrop)) : 0;

    const landAt = fallSteps > 0 ? fallDelay + fallMs : stepMs;
    const total = Math.max(stepMs, fallDelay + fallMs, stoneDrop > 0 ? stepMs * 0.7 + stoneMs : 0);
    this.anim = {
      start: now,
      stepMs,
      fallDelay,
      fallMs,
      fallSteps,
      stoneMs,
      stonesMatch,
      total,
      rewind,
      horizontal: nextState.facing === 'left' || nextState.facing === 'right',
      previousStructure: prevState ? caravanStructure(this.level, prevState) : null,
      fallingStructure: fallSteps > 0 ? caravanStructure(this.level, nextState, true) : null,
    };
    this._refreshDerived();

    if (ev.recruited) {
      const spot = ev.recruited;
      this._after(stepMs * 0.5, () => this._fxRecruit(spot));
    }
    if (hadStrays && nextState.strays.length === 0 && !rewind) {
      this._after(stepMs + 60, () => this._fxUnlock());
    }
    if (fallSteps > 0 && !ev.died && !ev.won) {
      this._after(landAt, () => this._fxLand(fallSteps));
    }
    if (ev.died) {
      this._after(landAt, () => this._fxOops(ev.deathReason));
    }
    if (ev.won) {
      this._after(landAt, () => this._fxWin());
    }

    return { duration: ev.won ? landAt + 260 : total, landAt };
  }

  _after(delayMs, fn) {
    this.pending.push({ at: performance.now() + delayMs, fn });
  }

  /** Recompute legal moves and the caravan's settled support poses. */
  _refreshDerived() {
    const { level, state } = this;
    this.validDirs = [];
    if (!level || !state) return;

    if (state.status === 'playing') {
      for (const dir of DIR_LIST) {
        if (stepState(level, state, dir).valid) this.validDirs.push(dir);
      }
    }

    this.structure = caravanStructure(level, state);
  }

  setHint(dir) {
    this.hintDir = dir;
    this.hintUntil = performance.now() + 4500;
  }

  // ---------------------------------------------------------------------------
  // Particles & one-shot effects
  // ---------------------------------------------------------------------------

  _cellCenter(gx, gy) {
    return {
      x: this.originX + (gx + 0.5) * this.tileSize,
      y: this.originY + (gy + 0.5) * this.tileSize,
    };
  }

  _push(p) {
    if (this.particles.length > 220) this.particles.shift();
    this.particles.push(p);
  }

  _count(n) {
    return this.reducedMotion ? Math.ceil(n / 3) : n;
  }

  /** Round glowing motes flung outward from a grid cell. */
  spawnBurst(gx, gy, color, count = 12, speed = 1) {
    const { x: cx, y: cy } = this._cellCenter(gx, gy);
    const n = this._count(count);
    for (let i = 0; i < n; i++) {
      const ang = (TAU * i) / n + (Math.random() - 0.5) * 0.5;
      const spd = (45 + Math.random() * 110) * speed;
      this._push({
        type: 'glow',
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 25,
        g: 120,
        life: 1.0,
        decay: 1.1 + Math.random() * 0.8,
        size: 2.2 + Math.random() * 3.2,
        color,
      });
    }
  }

  /** Twinkling four-point stars that drift up and fade — the "something lovely happened" cue. */
  spawnSparkles(px, py, color, count = 8, spread = 1) {
    const ts = this.tileSize;
    const n = this._count(count);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * TAU;
      const dist = Math.random() * ts * 0.34 * spread;
      const spd = (14 + Math.random() * 46) * spread;
      this._push({
        type: 'star',
        x: px + Math.cos(ang) * dist,
        y: py + Math.sin(ang) * dist,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 26,
        g: -8,
        life: 1.0,
        decay: 0.9 + Math.random() * 0.9,
        size: ts * (0.07 + Math.random() * 0.09),
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 3,
        phase: Math.random() * TAU,
        color,
      });
    }
  }

  /** Soft puffs kicked sideways from a landing spot. */
  spawnDust(px, py, color, count = 4, power = 1) {
    const ts = this.tileSize;
    const n = this._count(count);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this._push({
        type: 'dust',
        x: px + side * ts * (0.1 + Math.random() * 0.14),
        y: py - Math.random() * ts * 0.05,
        vx: side * (18 + Math.random() * 34) * power,
        vy: -(6 + Math.random() * 16) * power,
        g: -4,
        life: 1.0,
        decay: 1.9 + Math.random() * 0.9,
        size: ts * (0.14 + Math.random() * 0.1),
        color,
      });
    }
  }

  spawnRing(px, py, color, radius, width = 2) {
    this._push({ type: 'ring', x: px, y: py, vx: 0, vy: 0, g: 0, life: 1.0, decay: 2.3, size: radius, width, color });
  }

  spawnText(px, py, text, color) {
    this._push({ type: 'text', x: px, y: py, vx: 0, vy: -38, g: 0, life: 1.0, decay: 1.15, size: this.tileSize * 0.34, text, color });
  }

  _fxRecruit(spot) {
    const th = this.theme;
    const { x, y } = this._cellCenter(spot.x, spot.y);
    this.recruitPulse = 1.0;
    this.spawnSparkles(x, y, th.fireflyA, 9, 1.2);
    this.spawnSparkles(x, y, '#ffffff', 4, 0.9);
    this.spawnRing(x, y, th.fireflyA, this.tileSize * 0.75);
    this.spawnText(x, y - this.tileSize * 0.42, '+1', th.fireflyA);
  }

  _fxUnlock() {
    if (!this.level || !this.level.exit) return;
    const th = this.theme;
    const { x, y } = this._cellCenter(this.level.exit.x, this.level.exit.y);
    this.spawnSparkles(x, y, th.exitGlow, 12, 1.6);
    this.spawnRing(x, y, th.exitGlow, this.tileSize * 1.15, 2.5);
  }

  _fxLand(fallSteps) {
    const th = this.theme;
    const ts = this.tileSize;
    const power = Math.min(1.8, 0.8 + fallSteps * 0.25);
    this.landBounce = 1.0;
    let puffs = 0;
    for (let i = 0; i < this.state.train.length && puffs < 4; i++) {
      if (!this.structure.poses[i].grounded) continue;
      const seg = this.state.train[i];
      const px = this.originX + (seg.x + 0.5) * ts;
      const py = this.originY + (seg.y + 1) * ts - 2;
      this.spawnDust(px, py, th.mossBright, 4, power);
      if (puffs === 0) this.spawnSparkles(px, py - ts * 0.1, th.mossBright, 3 + Math.min(4, fallSteps), 0.9);
      puffs++;
    }
  }

  _fxOops(reason) {
    const th = this.theme;
    const ts = this.tileSize;
    this.oopsShake = this.reducedMotion ? 0 : 1.0;
    this.oopsFlash = 1.0;
    if (reason === 'bramble') {
      for (const seg of this.state.train) {
        if (this.level.grid[seg.y] && this.level.grid[seg.y][seg.x] === TILE.BRAMBLE) {
          this.spawnBurst(seg.x, seg.y, th.brambleThorn, 12, 0.9);
        }
      }
      return;
    }
    // Swallowed by the mist: a pale splash rolls out where the caravan went under.
    const floorY = this.originY + this.level.height * ts;
    const seen = new Set();
    for (const seg of this.state.train) {
      if (seen.has(seg.x)) continue;
      seen.add(seg.x);
      const px = this.originX + (seg.x + 0.5) * ts;
      this.spawnDust(px, floorY + ts * 0.05, th.abyssMist, 6, 1.7);
    }
  }

  _fxWin() {
    if (!this.level || !this.level.exit) return;
    const th = this.theme;
    const { x, y } = this._cellCenter(this.level.exit.x, this.level.exit.y);
    this.winStart = performance.now();
    this.spawnBurst(this.level.exit.x, this.level.exit.y, th.exitGlow, 26);
    this.spawnSparkles(x, y, th.moonColor, 14, 2.2);
    this.spawnRing(x, y, th.exitGlow, this.tileSize * 1.5, 3);
  }

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const viewW = Math.max(240, rect.width || window.innerWidth);
    const viewH = Math.max(200, rect.height || window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.round(viewW * dpr);
    const pxH = Math.round(viewH * dpr);
    this.viewW = viewW;
    this.viewH = viewH;
    this.dpr = dpr;
    // Assigning canvas.width clears the bitmap, so only do it when the size really changed.
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
    this._computeLayout();
  }

  _computeLayout() {
    if (!this.level) return;
    const W = this.viewW;
    const H = this.viewH;
    // Without a measured play area, fall back to conservative HUD allowances.
    const narrow = W < 680;
    const area = this.playArea || {
      left: 0,
      right: W,
      top: narrow ? 112 : 104,
      bottom: H - (narrow ? 62 : 70),
    };
    const aw = area.right - area.left;
    const ah = area.bottom - area.top;

    // Breathing room: the frame around the board, and the mist band beneath it.
    const padX = Math.max(14, Math.min(44, aw * 0.035));
    const padTop = Math.min(12, ah * 0.04);
    const padBottom = Math.min(40, ah * 0.10);

    const availW = aw - padX * 2;
    const availH = ah - padTop - padBottom;
    const tsW = Math.floor(availW / this.level.width);
    const tsH = Math.floor(availH / this.level.height);
    this.tileSize = Math.max(1, Math.min(84, tsW, tsH));

    const boardW = this.level.width * this.tileSize;
    const boardH = this.level.height * this.tileSize;
    this.originX = Math.round(area.left + (aw - boardW) / 2);
    this.originY = Math.round(area.top + padTop + Math.max(0, (availH - boardH) / 2));
  }

  /** Convert a pointer client coordinate into a grid cell `{ x, y }` (or null if outside). */
  clientToGrid(clientX, clientY) {
    if (!this.level || !this.canvas) return null;
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const gx = Math.floor((px - this.originX) / this.tileSize);
    const gy = Math.floor((py - this.originY) / this.tileSize);
    if (gx < 0 || gx >= this.level.width || gy < 0 || gy >= this.level.height) return null;
    return { x: gx, y: gy };
  }

  start() {
    if (this._raf) return;
    this._lastTime = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this._lastTime) / 1000);
      this._lastTime = now;
      this._update(dt, now);
      this.render(now);
      this._raf = window.requestAnimationFrame(loop);
    };
    this._raf = window.requestAnimationFrame(loop);
  }

  stop() {
    if (this._raf) {
      window.cancelAnimationFrame(this._raf);
      this._raf = null;
    }
  }

  _isAnimating(now) {
    return Boolean(this.anim) && now - this.anim.start < this.anim.total;
  }

  _update(dt, now) {
    // Scheduled one-shot effects (landing dust, recruit sparkles, …)
    if (this.pending.length > 0) {
      const due = this.pending.filter((p) => p.at <= now);
      if (due.length > 0) {
        this.pending = this.pending.filter((p) => p.at > now);
        for (const p of due) p.fn();
      }
    }

    // Ambient movement pauses when reduced motion is requested.
    if (!this.reducedMotion) {
      for (const f of this.fireflies) {
        f.x += f.vx * dt + Math.sin(now * 0.0007 + f.phase) * 0.004 * dt;
        f.y += f.vy * dt;
        if (f.y < -0.05) {
          f.y = 1.05;
          f.x = Math.random();
        }
        if (f.x < -0.05) f.x = 1.05;
        if (f.x > 1.05) f.x = -0.05;
      }
    }

    // Update particles (swap-remove keeps this allocation-free)
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.g * dt;
      if (p.type === 'dust') p.vx *= 1 - Math.min(1, dt * 3.2);
      if (p.vr) p.rot += p.vr * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
      }
    }

    if (this.recruitPulse > 0) this.recruitPulse = Math.max(0, this.recruitPulse - dt * 2.4);
    if (this.landBounce > 0) this.landBounce = Math.max(0, this.landBounce - dt * 4.4);
    if (this.oopsShake > 0) this.oopsShake = Math.max(0, this.oopsShake - dt * 2.6);
    if (this.oopsFlash > 0) this.oopsFlash = Math.max(0, this.oopsFlash - dt * 1.8);
    if (this.bumpT > 0) this.bumpT = Math.max(0, this.bumpT - dt * 6.5);
    if (this.tapFlash > 0) this.tapFlash = Math.max(0, this.tapFlash - dt * 1.5);
    if (this.hintDir && now > this.hintUntil) this.hintDir = null;

    if (this.state) {
      // The burrow warms up over half a second rather than snapping on.
      const open = this.state.strays.length === 0 ? 1 : 0;
      this.unlockT += (open - this.unlockT) * Math.min(1, dt * 4.5);
      if (Math.abs(open - this.unlockT) < 0.002) this.unlockT = open;

      // A fallen caravan keeps sinking gently into the mist.
      const sunk = this.state.status === 'fell' && !this._isAnimating(now) ? 1 : 0;
      this.sinkT = sunk ? Math.min(1, this.sinkT + dt * 1.6) : 0;

      // Tap indicators ease in once the caravan has settled, and follow the pointer smoothly.
      const idle = this.state.status === 'playing' && !this._isAnimating(now);
      const want = idle && (this.tapHints || this.tapFlash > 0) ? 1 : 0;
      this.tapAlpha += (want - this.tapAlpha) * Math.min(1, dt * (want ? 7 : 16));
      const head = this.state.train[0];
      for (const dir of DIR_LIST) {
        const v = DIRS[dir];
        const over = idle && this.pointerCell &&
          this.pointerCell.x === head.x + v.dx && this.pointerCell.y === head.y + v.dy &&
          this.validDirs.includes(dir);
        const target = over ? (this.pointerPressed ? 1 : 0.6) : 0;
        this.cellGlow[dir] += (target - this.cellGlow[dir]) * Math.min(1, dt * (target ? 18 : 9));
      }
    }
  }

  render(now = performance.now()) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.drawImage(this._ensureBackdrop(), 0, 0, this.viewW, this.viewH);
    this._drawFireflies(ctx, now, false);

    if (this.level && this.state) {
      const shakeX = this.oopsShake > 0 ? Math.sin(now * 0.06) * 7 * this.oopsShake : 0;
      ctx.save();
      ctx.translate(shakeX, 0);

      this._drawTerrain(ctx);
      this._drawExit(ctx, now);
      this._drawTapHints(ctx, now);
      this._drawStrays(ctx, now);
      this._drawStones(ctx, now);
      this._drawTrain(ctx, now);
      this._drawAbyssMist(ctx, now);
      if (this.hintDir && this.state.status === 'playing') {
        this._drawHintArrow(ctx, now);
      }

      ctx.restore();
    }

    this._drawParticles(ctx, now);
    this._drawFireflies(ctx, now, true);

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Cached sprites & backdrop
  // ---------------------------------------------------------------------------

  /** Soft round glow in `color`, pre-rendered once — far cheaper than per-frame gradients or shadowBlur. */
  _glow(color) {
    let spr = this._sprites.get(color);
    if (spr) return spr;
    const size = 64;
    spr = document.createElement('canvas');
    spr.width = size;
    spr.height = size;
    const g = spr.getContext('2d');
    const [r, gg, b] = hexToRgb(color);
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `rgba(${r}, ${gg}, ${b}, 1)`);
    grad.addColorStop(0.28, `rgba(${r}, ${gg}, ${b}, 0.55)`);
    grad.addColorStop(0.62, `rgba(${r}, ${gg}, ${b}, 0.16)`);
    grad.addColorStop(1, `rgba(${r}, ${gg}, ${b}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    this._sprites.set(color, spr);
    return spr;
  }

  /** Draw a glow sprite centred at (x, y) with radii (rx, ry). Caller sets globalAlpha. */
  _blob(ctx, color, x, y, rx, ry = rx) {
    ctx.drawImage(this._glow(color), x - rx, y - ry, rx * 2, ry * 2);
  }

  /** The sky, shafts of light, forest layers, and paper grain are painted on resize or theme change. */
  _ensureBackdrop() {
    const { viewW: W, viewH: H, theme: th, dpr } = this;
    const key = `${th.id}:${W}x${H}@${dpr}`;
    if (this._bgKey === key) return this._bg;
    if (!this._bg) this._bg = document.createElement('canvas');
    const bg = this._bg;
    // A soft background needs less backing resolution than the movable pieces.
    const scale = Math.min(1.4, dpr);
    bg.width = Math.ceil(W * scale);
    bg.height = Math.ceil(H * scale);
    const ctx = bg.getContext('2d');
    ctx.scale(scale, scale);
    const random = brushRandom(1267 + THEME_ORDER.indexOf(th.id) * 53);
    const short = Math.min(W, H);
    const moonX = W * (th.id === 'glade' ? 0.61 : th.id === 'hollow' ? 0.36 : 0.68);
    const moonY = Math.max(74, H * 0.193);
    const moonR = Math.max(12, short * 0.047);

    const sky = ctx.createLinearGradient(0, 0, W * 0.16, H);
    sky.addColorStop(0, th.sky[0]);
    sky.addColorStop(0.58, th.sky[1]);
    sky.addColorStop(1, th.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    wash(ctx, moonX, moonY, short * 0.65, short * 0.52, th.haze + '65');
    wash(ctx, moonX, moonY, moonR * 4, moonR * 4, th.moonColor + '54');
    dab(ctx, th.moonColor, moonX, moonY, moonR, moonR * 0.99, -0.15);
    ctx.save();
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 0.985, 0, TAU);
    ctx.clip();
    foliage(ctx, random, ['#fff3d52f', th.haze + '32', '#fbd49834'], moonX - moonR * 0.32, moonY + moonR * 0.2, moonR, moonR * 0.82, 55);
    ctx.restore();

    // Dry-brush strokes across the sky and a thin veil across the moon.
    for (let i = 0; i < 830; i++) {
      const x = random() * W;
      const y = random() * H;
      const r = 2 + random() * short * 0.047;
      dab(ctx, pick([th.haze + '15', th.sky[0] + '13', th.moonColor + '0d'], random),
        x, y, r, r * (0.09 + random() * 0.28), -0.16 + random() * 0.34);
    }
    for (let i = 0; i < 120; i++) {
      const x = random() * W;
      const y = random() * H * 0.63;
      dab(ctx, th.moonColor + '78', x, y, 0.24 + random() * 0.9, 0.35 + random() * 0.5);
    }

    for (let depth = 0; depth < 3; depth++) {
      const colors = [th.distant, th.middle, th.foreground][depth];
      const count = [25, 13, 5][depth];
      const baseline = H * [0.9, 1.03, 1.15][depth];
      for (let i = 0; i < count; i++) {
        const ratio = depth === 2 ? [-0.04, 0.075, 0.21, 0.94, 1.055][i] : (i + random() * 0.85) / (count - 1);
        const x = W * ratio;
        const height = H * ([0.43, 0.51, 0.96][depth] + random() * [0.36, 0.34, 0.42][depth]) * (depth === 2 && i === 2 ? 0.61 : 1);
        const width = short * ([0.015, 0.031, 0.077][depth] + random() * [0.016, 0.025, 0.032][depth]);
        this._paintWoodlandTree(ctx, random, colors, x, baseline, width, height, depth);
      }

      if (depth < 2) {
        // Feathered moonbeams through openings in the canopy.
        for (let i = 0; i < 4; i++) {
          ctx.save();
          ctx.translate(moonX + short * (i - 2) * 0.095, moonY - short * 0.03);
          ctx.rotate(0.32 + i * 0.09);
          wash(ctx, 0, short * 0.34, short * (0.034 + i * 0.018), H * 0.53, th.moonColor + (depth === 0 ? '26' : '12'));
          ctx.restore();
        }
        wash(ctx, W * 0.47, H * (0.7 + depth * 0.15), W * 0.74, H * 0.19, th.haze + '32');
      }
    }

    // Small foreground fronds and scattered bokeh around the edge of the clearing.
    for (let i = 0; i < 34; i++) {
      const x = random() * W;
      const edge = Math.abs(x / W - 0.5) * 2;
      fern(ctx, x, H * (1.06 - edge * random() * 0.12), short * (0.055 + random() * 0.22),
        (random() - 0.5) * 1.8, th.foreground);
    }
    if (th.id === 'glade') {
      ctx.save();
      ctx.globalAlpha = 0.37;
      for (const [x, y, size] of [[0.11, 1.02, 0.135], [0.07, 1.04, 0.08], [0.91, 1.04, 0.16], [0.98, 1.01, 0.11]]) {
        mushroom(ctx, W * x, H * y, short * size, th.mushroomCap);
      }
      ctx.restore();
    }
    if (th.id === 'hollow') {
      for (let i = 0; i < 48; i++) {
        const x = random() * W;
        const y = H * (0.32 + random() * 0.68);
        const r = 1.1 + random() ** 2 * 4;
        dab(ctx, th.fireflyB + '5b', x, y, r, r * 0.45, (random() - 0.5) * 2.2);
      }
    }
    for (let i = 0; i < 80; i++) {
      const x = random() * W;
      const y = H * (0.27 + random() * 0.72);
      const r = 0.8 + random() ** 3 * 8;
      const color = i % 3 === 0 ? th.fireflyB : th.fireflyA;
      wash(ctx, x, y, r * 2.8, r * 2.8, color + '28');
      dab(ctx, color + '65', x, y, r * 0.35, r * 0.28);
    }

    const vignette = ctx.createRadialGradient(W * 0.51, H * 0.44, short * 0.25, W * 0.51, H * 0.44, Math.hypot(W, H) * 0.57);
    vignette.addColorStop(0, '#090e1600');
    vignette.addColorStop(1, '#090e16bc');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // Stipple the finished painting with tooth from the paper.
    for (let i = 0; i < Math.min(65000, W * H / 13); i++) {
      ctx.fillStyle = i % 2 ? '#fff0c810' : '#0c101c24';
      ctx.fillRect(random() * W, random() * H, 0.5 + random() * 1.4, 0.5 + random() * 0.95);
    }
    this._bgKey = key;
    return bg;
  }

  _paintWoodlandTree(ctx, random, colors, x, base, width, height, depth) {
    ctx.save();
    ctx.translate(x, base);
    ctx.scale(random() < 0.5 ? -width : width, height);
    const bend = (random() - 0.48) * (depth === 2 ? 2.4 : 4.6);
    const crown = bend + 0.3;
    const [shade, bark, leaves, light] = colors;
    paint(ctx, shade, `M-1.02 .04 Q-0.5 -.08 -.47 -.30 C-.66 -.52 ${bend + 0.12} -.67 ${bend - 0.63} -.98
      Q${bend + 0.09} -.92 ${bend + 0.23} -.78 C${bend + 0.74} -.56 .18 -.44 .52 -.22 Q.54 -.04 1.23 .04Z`);
    paint(ctx, bark, `M-.68 -.01 Q-.29 -.15 -.33 -.34 C-.49 -.52 ${bend + 0.06} -.72 ${bend - 0.23} -.94
      C${bend + 0.48} -.74 ${bend + 0.18} -.65 .02 -.44 Q-.04 -.21 .41 -.02 Q-.21 -.07 -.68 -.01Z`);
    paint(ctx, shade, `M-.38 -.31 C-.73 -.48 -1.77 -.57 -2.57 -.64 Q-3.27 -.68 -3.62 -.81
      C-2.91 -.70 -1.14 -.67 .14 -.50Z`);
    paint(ctx, bark, `M.03 -.45 C.45 -.57 1.99 -.71 2.38 -.85 Q2.51 -.72 ${bend + 0.49} -.49 L.14 -.28Z`);
    paint(ctx, bark, `M${bend + 0.05} -.68 Q${bend - 1.16} -.71 ${bend - 1.74} -.95
      Q${bend - 1.09} -.82 ${bend + 0.23} -.74Z`);

    // Horizontal dabs are assembled in rounded clusters around the branch tips.
    for (let i = 0; i < (depth === 2 ? 23 : 14); i++) {
      const fx = (random() - 0.5) * (depth === 2 ? 6.4 : 8.5);
      const fy = -0.98 + random() * 0.37 + Math.abs(fx) * 0.032;
      const rx = 0.88 + random() * 1.2;
      const ry = 0.045 + random() * 0.075;
      dab(ctx, i % 3 ? shade : bark, crown + fx, fy, rx * 0.8, ry * 0.94);
      foliage(ctx, random, [shade, bark, leaves, light + 'c8'], crown + fx, fy - 0.014, rx, ry, depth === 2 ? 62 : 34, 0.04);
    }
    if (depth === 2) {
      ctx.globalAlpha = 0.48;
      line(ctx, light, 0.009, `M-.28 -.04 C-.57 -.43 ${bend + 0.46} -.53 ${bend - 0.08} -.79`);
      for (let i = 0; i < 40; i++) {
        const y = -random() * 0.52;
        const bx = (random() - 0.7) * 0.52;
        dab(ctx, i % 3 ? light : shade, bx, y, 0.008 + random() * 0.016, 0.005 + random() * 0.03, 0);
      }
    }
    ctx.restore();
  }

  _drawFireflies(ctx, now, foreground) {
    const { viewW: W, viewH: H, theme: th } = this;
    const time = this.reducedMotion ? 0 : now;
    for (const f of this.fireflies) {
      if (f.fg !== foreground) continue;
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 0.002 * f.speed + f.phase));
      const x = f.x * W;
      const y = f.y * H;
      ctx.globalAlpha = pulse * (foreground ? 0.7 : 0.5);
      this._blob(ctx, f.alt ? th.fireflyB : th.fireflyA, x, y, f.size * (foreground ? 3.4 : 2.8));
      ctx.globalAlpha = pulse * 0.8;
      ctx.fillStyle = th.moonColor;
      ctx.beginPath();
      ctx.arc(x, y, f.size * 0.42, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _isGround(x, y) {
    return this.level?.grid[y]?.[x] === TILE.GROUND;
  }

  _drawTerrain(ctx) {
    const { level, tileSize: ts, originX: ox, originY: oy, theme: th, dpr } = this;
    const key = `${th.id}:${ts}@${dpr}`;
    // setLevel invalidates the terrain even if a new puzzle has the same dimensions.
    if (this._terrainKey !== key) {
      if (!this._terrain) this._terrain = document.createElement('canvas');
      const cache = this._terrain;
      const scale = ts * dpr;
      cache.width = Math.ceil((level.width + 2) * scale);
      cache.height = Math.ceil((level.height + 2) * scale);
      const layer = cache.getContext('2d');
      layer.setTransform(scale, 0, 0, scale, scale, scale);
      const random = brushRandom(113);
      const { width, height } = level;
      // A faint, feathered wash marks the clearing. Dots indicate cell corners.
      wash(layer, width / 2, height / 2, width * 0.7, height * 0.76, '#0c141d67');
      for (let y = 1; y < height; y++) {
        for (let x = 1; x < width; x++) {
          if (level.grid[y][x] === TILE.EMPTY) dab(layer, '#eadcbe31', x, y, 0.016, 0.016);
        }
      }

      // Use the original positions throughout the puzzle, including undo and replay.
      for (const spot of level.startStrays) this._paintPerch(layer, spot, random);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const tile = level.grid[y][x];
          if (tile !== TILE.GROUND && tile !== TILE.BRAMBLE) continue;
          layer.save();
          layer.translate(x, y);
          if (tile === TILE.GROUND) this._paintLedge(layer, x, y, random);
          else this._paintBriar(layer, x, y, random);
          layer.restore();
        }
      }
      this._terrainKey = key;
    }
    const w = this._terrain.width / dpr;
    const h = this._terrain.height / dpr;
    ctx.drawImage(this._terrain, ox - ts, oy - ts, w, h);
  }

  _paintPerch(ctx, spot, random) {
    const { level, theme: th } = this;
    // Seek a bank underneath. Over a gap, the trunk continues into the forest mist.
    let rootX = spot.x;
    let rootY = level.height + 0.9;
    const side = spot.x < level.width / 2 ? -1 : 1;
    findRoot:
    for (let y = spot.y + 1; y < level.height; y++) {
      for (const dx of [0, side, -side]) {
        if (this._isGround(spot.x + dx, y)) {
          rootX = spot.x + dx;
          rootY = y + 0.24;
          break findRoot;
        }
      }
    }
    const reach = rootY - spot.y - 0.79;
    const dx = (rootX - spot.x) * side;
    const [dark, bark, grain, sheen] = th.loam;
    ctx.save();
    ctx.translate(spot.x + 0.5, spot.y + 0.79);
    ctx.scale(side, 1);
    // The young trunk twists into a fork, with the rim below the shrew's feet.
    const wood = ctx.createLinearGradient(0, 0, 0, Math.max(reach, 0.4));
    wood.addColorStop(0, bark);
    wood.addColorStop(0.48, dark);
    wood.addColorStop(1, rootY >= level.height ? th.middle[0] + '15' : dark);
    paint(ctx, wood, `M${dx - 0.19} ${reach} C${dx + 0.27} ${reach * 0.71} -.13 .45 -.13 .13
      Q-.14 .014 -.36 -.11 Q-.49 -.20 -.50 -.37 Q-.34 -.21 -.20 -.19
      Q-.05 -.17 .02 -.035 Q.16 -.19 .34 -.22 Q.45 -.25 .49 -.48
      Q.57 -.22 .38 -.10 Q.21 .015 .14 .19 C.08 .61 ${dx + 0.32} ${reach * 0.68} ${dx + 0.25} ${reach}Z`);
    const rimLight = ctx.createLinearGradient(0, 0, 0, Math.max(reach, 0.4));
    rimLight.addColorStop(0, sheen);
    rimLight.addColorStop(1, grain + '00');
    line(ctx, rimLight, 0.044, `M-.46 -.29 Q-.37 -.17 -.22 -.13 Q-.06 -.09 -.035 .09
      C-.10 .54 ${dx + 0.30} ${reach * 0.62} ${dx + 0.13} ${reach}`);
    line(ctx, grain, 0.049, 'M.10 .15 Q.19 -.045 .36 -.13 Q.47 -.21 .49 -.39');
    line(ctx, grain + '91', 0.024, 'M.04 .51 Q-.03 .20 .04 .08');
    dab(ctx, dark, 0.085, 0.31, 0.056, 0.112, 0.24);
    line(ctx, grain, 0.019, 'M.053 .40 Q.011 .29 .111 .218');

    // A woven hollow layered over the fork, with individual moss and leaf strokes.
    paint(ctx, '#45342d', 'M-.41 -.098 Q-.20 -.048 0 -.10 Q.23 -.13 .42 -.09 Q.32 .133 .06 .13 Q-.26 .13 -.41 -.098Z');
    line(ctx, '#aa865c', 0.022, 'M-.35 -.067 Q-.10 .137 .28 .055 M-.29 .017 Q.03 .135 .35 -.037 M-.25 .069 Q-.07 -.018 .23 .089');
    dab(ctx, th.moss[1], 0.015, -0.081, 0.35, 0.081, -0.02);
    foliage(ctx, random, th.moss, 0, -0.103, 0.35, 0.059, 52);
    foliage(ctx, random, th.moss.slice(0, 4), -0.41, -0.22, 0.23, 0.13, 38);
    foliage(ctx, random, th.moss.slice(0, 4), 0.43, -0.30, 0.19, 0.11, 35);
    fern(ctx, 0.28, 0.06, 0.25, 1.9, th.moss.slice(0, 4));
    ctx.restore();
  }

  _paintLedge(ctx, gx, gy, random) {
    const th = this.theme;
    const top = !this._isGround(gx, gy - 1);
    const bottom = !this._isGround(gx, gy + 1);
    const left = !this._isGround(gx - 1, gy);
    const right = !this._isGround(gx + 1, gy);
    const [deep, earth, clay, ochre, grit] = th.loam;
    const outline = new Path2D(`M${left ? 0.08 : -0.012} ${top ? 0.06 : -0.012}
      Q.29 ${top ? -0.035 : -0.012} .53 ${top ? 0.014 : -0.012}
      Q.79 ${top ? -.018 : -.012} ${right ? .90 : 1.012} ${top ? .055 : -.012}
      Q${right ? 1.04 : 1.012} .13 ${right ? .982 : 1.012} .43
      Q${right ? 1.01 : 1.012} .73 ${right && bottom ? .87 : right ? .975 : 1.012} ${bottom ? .83 : 1.012}
      Q.68 ${bottom ? .99 : 1.012} .52 ${bottom ? .91 : 1.012}
      Q.27 ${bottom ? 1.02 : 1.012} ${left && bottom ? .13 : left ? .025 : -.012} ${bottom ? .85 : 1.012}
      Q-.012 .59 ${left ? .045 : -.012} .41 Q${left ? -.042 : -.012} .19 ${left ? .08 : -.012} ${top ? .06 : -.012}Z`);
    ctx.save();
    ctx.clip(outline);
    // Dark earth at the base. Broken horizontal strokes follow the strata.
    ctx.fillStyle = deep;
    ctx.fillRect(-0.04, -0.04, 1.08, 1.08);
    for (let i = 0; i < 94; i++) {
      const x = random();
      const y = random();
      const r = 0.018 + random() * 0.2;
      const color = y > 0.72 ? pick([deep, deep, earth, clay + '8c'], random) : pick([earth, clay, ochre + 'b0', grit + '7c'], random);
      dab(ctx, color, x, y, r, r * (0.18 + random() * 0.31), -0.34 + random() * 0.44);
    }
    if (top) {
      paint(ctx, th.moss[0], 'M-.02 .012 Q.27 -.035 .44 .03 Q.70 -.02 1.03 .017 L1.03 .21 Q.89 .28 .75 .16 Q.56 .30 .45 .195 Q.26 .28 .16 .19 L-.02 .225Z');
    }
    for (let i = 0; i < 30; i++) {
      const x = random();
      const y = 0.16 + random() * 0.72;
      const r = 0.008 + random() * 0.025;
      dab(ctx, pick([deep, grit, th.moss[0], th.moss[1]], random), x, y, r, r * 0.55, -0.36);
    }
    ctx.restore();

    if (bottom) {
      for (let i = 0; i < 5; i++) {
        const x = 0.1 + random() * 0.81;
        const length = 0.08 + random() * 0.33;
        const drift = (random() - 0.5) * 0.31;
        line(ctx, i % 2 ? ochre : deep, 0.011 + random() * 0.026,
          `M${x} .82 q${drift} ${length * 0.48} ${drift * 0.36} ${length}`);
      }
    }
    if (!top) return;
    for (let i = 0; i < 52; i++) {
      const x = (left ? 0.045 : 0) + random() * (1 - (left ? 0.045 : 0) - (right ? 0.045 : 0));
      const y = (random() ** 2) * 0.20;
      const r = 0.012 + random() * 0.07;
      dab(ctx, pick(y < 0.1 ? th.moss : th.moss.slice(0, 3), random), x, y, r, r * (0.33 + random() * 0.32), -0.31 + random() * 0.62);
    }
    for (let i = 0; i < 7; i++) {
      const x = 0.08 + random() * 0.85;
      const length = 0.035 + random() * 0.11;
      const curl = (random() - 0.5) * 0.19;
      line(ctx, pick(th.moss.slice(1), random), 0.012 + random() * 0.012,
        `M${x} ${0.055 + random() * 0.035} q${curl * 0.2} ${-length * 0.62} ${curl} ${-length}`);
    }
    if (random() < 0.44) fern(ctx, left ? 0.14 : 0.77, 0.075, 0.24 + random() * 0.17, left ? -0.85 : 0.68, th.moss.slice(1));
    if (random() < 0.33) {
      mushroom(ctx, 0.29, 0.05, 0.20, th.mushroomCap);
      mushroom(ctx, 0.40, 0.078, 0.12, th.exitGlow);
    }
  }

  _paintBriar(ctx, gx, gy, random) {
    const th = this.theme;
    const joined = (dx, dy) => this.level.grid[gy + dy]?.[gx + dx] === TILE.BRAMBLE;
    wash(ctx, 0.5, 0.61, 0.61, 0.48, '#211120ad');
    for (let i = 0; i < 8; i++) {
      const x = 0.02 + i * 0.14;
      const y = 0.17 + random() * 0.38;
      const side = i % 2 ? 1 : -1;
      const bottom = joined(0, 1) ? 1.05 : 0.83 + random() * 0.15;
      const vine = `M${x} ${bottom} C${x - side * .13} .72 ${x + side * .25} .55 ${x + side * .09} ${y}
        Q${x + side * .02} ${y - .17} ${x - side * .015} ${y - .1}`;
      line(ctx, '#281c29', 0.083, vine);
      line(ctx, i % 3 ? '#6f4150' : '#91616b', 0.035, vine);
      for (let j = 0; j < 3; j++) {
        const ty = y + 0.07 + j * 0.137;
        const tx = x + side * (0.136 - j * 0.025);
        const lean = j % 2 ? -side : side;
        paint(ctx, j === 0 ? th.brambleThorn : '#ad636d',
          `M${tx - .023} ${ty + .03} Q${tx + lean * .125} ${ty} ${tx + lean * .092} ${ty - .12} Q${tx + lean * .05} ${ty - .022} ${tx - .035} ${ty - .01}Z`);
      }
    }
    const braid = `M${joined(-1, 0) ? -.05 : .04} .76 C.32 .64 .26 .17 .58 .34 S.83 .81 ${joined(1, 0) ? 1.05 : .95} .67`;
    line(ctx, '#342332', 0.078, braid);
    line(ctx, '#925b69', 0.024, braid);
    for (let i = 0; i < 21; i++) {
      const x = 0.1 + random() * 0.81;
      const y = 0.39 + random() * 0.57;
      if (i % 3) {
        dab(ctx, pick(['#44283a', '#583244', '#734759'], random), x, y, 0.057, 0.023, (random() - 0.5) * 2.3);
      } else {
        dab(ctx, '#5d2a41', x, y, 0.032, 0.033);
        dab(ctx, '#b67a86', x - 0.01, y - 0.011, 0.01, 0.008);
      }
    }
  }

  /** Props share normalized cell coordinates and are rasterized once for each theme. */
  _prop(name, draw) {
    const key = `${this.theme.id}:${name}`;
    let sprite = this._props.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 320;
      const ctx = sprite.getContext('2d');
      ctx.setTransform(160, 0, 0, 160, 80, 80);
      draw(ctx);
      this._props.set(key, sprite);
    }
    return sprite;
  }

  _drawExit(ctx, now) {
    if (!this.level.exit) return;
    const { x, y } = this.level.exit;
    const { tileSize: ts, originX: ox, originY: oy, unlockT: open } = this;
    const px = ox + (x - 0.5) * ts;
    const py = oy + (y - 0.5) * ts;
    ctx.drawImage(this._prop('burrow', (g) => this._paintBurrow(g)), px, py, ts * 2, ts * 2);
    if (open > 0.002) {
      ctx.save();
      ctx.globalAlpha = open;
      ctx.drawImage(this._prop('hearth', (g) => this._paintHearth(g)), px, py, ts * 2, ts * 2);
      const flicker = this.reducedMotion ? 0 : Math.sin(now * 0.004) * 0.035 + Math.sin(now * 0.009) * 0.021;
      ctx.globalAlpha = open * (0.16 + flicker);
      this._blob(ctx, this.theme.exitGlow, px + ts, py + ts * 1.21, ts * 0.71, ts * 0.39);
      ctx.restore();
    }
  }

  _paintBurrow(ctx) {
    const th = this.theme;
    const random = brushRandom(9371);
    const [dark, bark, grain, edge, light] = th.loam;
    wash(ctx, 0.52, 0.96, 0.71, 0.15, '#16121cca');
    paint(ctx, dark, 'M-.16 1.04 Q.03 .9 .12 .72 C.16 .54 .15 .18 .28 .02 Q.1 -.08 .18 -.34 Q.38 -.15 .49 -.097 Q.63 -.24 .94 -.35 Q.92 -.22 .79 -.045 Q.93 -.095 1.09 -.06 Q.96 .045 .87 .08 C.96 .34 .86 .64 .99 .82 Q1.08 .95 1.24 1.01 Q.85 1.11 .68 .99 Q.45 1.02 .29 .97 Q.09 1.11 -.16 1.04Z');
    paint(ctx, bark, 'M-.09 1.027 Q.12 .93 .21 .68 Q.16 .40 .30 .11 Q.35 .02 .24 -.19 Q.46 -.028 .52 -.041 Q.78 -.21 .85 -.26 Q.83 -.09 .72 .006 Q.93 .29 .813 .5 Q.77 .85 1.13 1.019 Q.93 1.035 .75 .91 Q.49 .93 .33 .91 Q.1 1.09 -.09 1.027Z');
    for (const path of [
      'M.04 .986 Q.28 .783 .24 .54 Q.20 .35 .39 .13 Q.42 .04 .36 -.08',
      'M.13 1.013 Q.36 .868 .334 .639 Q.203 .394 .464 .228 Q.555 .137 .591 .036',
      'M.74 .047 Q.845 .20 .804 .422 Q.72 .716 .88 .86 Q.94 .924 1.022 .952',
      'M.804 .105 Q.917 .298 .815 .593 Q.821 .854 1.13 1.027',
      'M.16 .909 Q.270 .795 .267 .696',
    ]) {
      line(ctx, grain, 0.056, path);
      line(ctx, edge, 0.014, path);
    }
    paint(ctx, edge, 'M.199 .824 C.23 .705 .23 .452 .316 .35 C.398 .23 .647 .217 .749 .364 Q.825 .476 .827 .812 Q.583 .962 .199 .824Z');
    paint(ctx, dark, 'M.244 .827 C.265 .69 .242 .488 .342 .38 C.424 .273 .617 .263 .723 .373 Q.800 .476 .783 .837 Q.567 .907 .244 .827Z');
    paint(ctx, '#32252a', 'M.284 .802 L.3 .521 Q.323 .342 .507 .328 Q.682 .306 .735 .52 L.752 .819 Q.517 .876 .284 .802Z');
    line(ctx, '#644947', 0.014, 'M.348 .44 L.343 .813 M.428 .353 L.429 .837 M.609 .353 L.614 .837 M.686 .422 L.698 .83');
    line(ctx, light, 0.024, 'M.256 .817 Q.466 .887 .754 .835');
    dab(ctx, '#d1ad74', 0.648, 0.647, 0.036, 0.034);
    dab(ctx, '#543b36', 0.648, 0.657, 0.01, 0.016);
    foliage(ctx, random, th.moss, 0.412, 0.046, 0.31, 0.12, 55);
    foliage(ctx, random, th.moss.slice(0, 4), 0.829, -0.091, 0.22, 0.12, 40);
    foliage(ctx, random, th.moss.slice(0, 4), 0.195, 0.91, 0.15, 0.06, 30);
    fern(ctx, 0.825, 0.949, 0.28, 0.64, th.moss.slice(1));
    mushroom(ctx, 0.143, 0.98, 0.16, th.mushroomCap);
    mushroom(ctx, 0.99, 0.98, 0.12, th.exitGlow);
  }

  _paintHearth(ctx) {
    const glow = ctx.createLinearGradient(0.49, 0.315, 0.49, 0.89);
    glow.addColorStop(0, '#48252b');
    glow.addColorStop(0.47, '#b65537');
    glow.addColorStop(0.82, '#f4b36f');
    glow.addColorStop(1, '#c87d51');
    const door = 'M.275 .816 C.288 .68 .269 .473 .357 .387 C.443 .281 .617 .284 .706 .386 Q.774 .474 .759 .824 Q.551 .889 .275 .816Z';
    paint(ctx, glow, door);
    ctx.save();
    ctx.clip(new Path2D(door));
    wash(ctx, 0.521, 0.71, 0.25, 0.28, '#ffd29196');
    line(ctx, '#813e34', 0.016, 'M.28 .624 Q.52 .653 .751 .622 M.28 .697 Q.52 .723 .757 .687 M.53 .632 V.695 M.393 .561 V.64 M.64 .555 V.642');
    paint(ctx, '#76372d', 'M.398 .72 Q.4 .576 .507 .567 Q.619 .564 .63 .719 Q.513 .744 .398 .72Z');
    paint(ctx, '#ffd080', 'M.439 .717 Q.424 .675 .491 .641 Q.521 .61 .516 .593 Q.553 .622 .557 .661 Q.589 .644 .587 .631 Q.626 .692 .585 .717Z');
    paint(ctx, '#fff0b7', 'M.493 .717 Q.472 .695 .522 .657 Q.528 .682 .554 .688 Q.572 .717 .539 .721Z');
    paint(ctx, '#743b35', 'M.21 .944 L.288 .767 Q.506 .758 .766 .775 L.865 .944Z');
    line(ctx, '#f2b375', 0.027, 'M.282 .785 Q.509 .803 .762 .784');
    line(ctx, '#da8556', 0.02, 'M.281 .819 Q.51 .854 .751 .825');
    ctx.restore();
  }

  _drawTapHints(ctx, now) {
    const { state, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    if (state.status !== 'playing' || this.validDirs.length === 0) return;
    const head = state.train[0];
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now * 0.004);
    const base = this.tapAlpha * (0.4 + 0.14 * pulse + this.tapFlash * 0.6);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dir of this.validDirs) {
      const glow = this.cellGlow[dir];
      const a = Math.min(1, base + glow);
      if (a < 0.015) continue;
      const v = DIRS[dir];
      const px = ox + (head.x + v.dx) * ts;
      const py = oy + (head.y + v.dy) * ts;
      const inset = ts * (0.13 - glow * 0.04);
      const r = ts * 0.2;

      roundRectPath(ctx, px + inset, py + inset, ts - inset * 2, ts - inset * 2, r, r, r, r);
      ctx.fillStyle = th.fireflyB;
      ctx.globalAlpha = a * (0.1 + glow * 0.2);
      ctx.fill();
      ctx.strokeStyle = th.fireflyB;
      ctx.lineWidth = Math.max(1.2, ts * 0.03);
      ctx.globalAlpha = a * (0.42 + glow * 0.5);
      ctx.stroke();

      // Little chevron nudging outward
      const cx = px + ts * 0.5 + v.dx * ts * 0.035 * pulse;
      const cy = py + ts * 0.5 + v.dy * ts * 0.035 * pulse;
      const s = ts * 0.1;
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = Math.max(1.6, ts * 0.045);
      ctx.beginPath();
      ctx.moveTo(cx - v.dx * s * 0.5 - v.dy * s, cy - v.dy * s * 0.5 - v.dx * s);
      ctx.lineTo(cx + v.dx * s * 0.5, cy + v.dy * s * 0.5);
      ctx.lineTo(cx - v.dx * s * 0.5 + v.dy * s, cy - v.dy * s * 0.5 + v.dx * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawStrays(ctx, now) {
    const { state, tileSize: ts, theme: th } = this;
    const head = state.train[0];
    for (const [i, spot] of state.strays.entries()) {
      const awake = state.status === 'playing' && Math.abs(spot.x - head.x) + Math.abs(spot.y - head.y) === 1;
      const breath = this.reducedMotion ? 1 : 1 + Math.sin(now * 0.003 + i * 2.1) * 0.034;
      const { x, y } = this._cellCenter(spot.x, spot.y);
      const facing = awake && head.x < spot.x ? -1 : 1;
      ctx.save();
      ctx.globalAlpha = awake ? 0.24 : 0.13;
      this._blob(ctx, th.fireflyA, x, y, ts * 0.53, ts * 0.45);
      ctx.globalAlpha = 1;
      ctx.translate(x, y + ts * 0.252);
      ctx.scale(ts * 0.81 * facing, ts * 0.81 * breath);
      ctx.translate(0, -0.34);
      line(ctx, '#9c6e69', 0.056, 'M-.26 .16 C-.60 .23 -.42 .43 -.09 .324');
      line(ctx, TAIL_PINK, 0.034, 'M-.26 .151 C-.58 .219 -.418 .414 -.09 .315');
      this._drawShrew(ctx, 1, i, now, false, awake ? 'calm' : 'sleeping');
      ctx.restore();
    }
  }

  _drawStones(ctx, now) {
    const { state, prevState, tileSize: ts, originX: ox, originY: oy } = this;
    const a = this.anim;
    const e = a ? now - a.start : Infinity;
    const animating = a && a.stonesMatch && e < a.total && prevState;

    for (let i = 0; i < state.stones.length; i++) {
      const cur = state.stones[i];
      let gx = cur.x;
      let gy = cur.y;
      if (animating) {
        const prev = prevState.stones[i];
        const stepT = easeOutCubic(clamp01(e / a.stepMs));
        const drop = cur.y - prev.y;
        gx = lerp(prev.x, cur.x, stepT);
        if (drop > 0 && !a.rewind) {
          // Pushed off a ledge: slide first, then fall with gravity
          const ms = Math.min(520, 150 * Math.sqrt(drop));
          gy = prev.y + drop * easeInQuad(clamp01((e - a.stepMs * 0.7) / ms));
        } else {
          gy = lerp(prev.y, cur.y, stepT);
        }
      }
      ctx.drawImage(this._prop('stone', (g) => this._paintStone(g)),
        ox + (gx - 0.5) * ts, oy + (gy - 0.5) * ts, ts * 2, ts * 2);
    }
  }

  _paintStone(ctx) {
    const { loam, middle, moss } = this.theme;
    const random = brushRandom(712);
    const shape = new Path2D('M.07 .73 Q.034 .51 .148 .329 Q.224 .241 .269 .144 Q.367 .055 .493 .091 Q.594 .025 .725 .076 Q.835 .116 .864 .281 Q.948 .395 .942 .533 Q1.009 .779 .875 .889 Q.77 .99 .566 .961 Q.395 1.017 .209 .957 Q.097 .909 .07 .73Z');
    const stone = ctx.createLinearGradient(0, 0, 0.55, 1);
    stone.addColorStop(0, loam[4]);
    stone.addColorStop(0.26, middle[3]);
    stone.addColorStop(1, middle[0]);
    wash(ctx, 0.51, 0.95, 0.54, 0.13, '#14101ab3');
    ctx.fillStyle = stone;
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    for (let i = 0; i < 136; i++) {
      const x = random();
      const y = random();
      const r = 0.014 + random() * 0.115;
      dab(ctx, pick([middle[0] + '94', middle[2], loam[4] + '76', loam[2] + '6f'], random), x, y, r, r * 0.35, -0.41 + random() * 0.2);
    }
    line(ctx, loam[4] + '83', 0.025, 'M.12 .48 Q.31 .34 .365 .217 Q.55 .22 .69 .124 M.22 .871 Q.44 .76 .587 .799 L.813 .536');
    foliage(ctx, random, moss, 0.53, 0.136, 0.39, 0.14, 100);
    ctx.restore();
    line(ctx, '#eed9ac8c', 0.02, 'M.312 .569 H.697 M.39 .485 L.308 .569 L.388 .638 M.619 .492 L.7 .569 L.621 .646');
  }

  /**
   * Grid-space position of every shrew right now: a quick scurry to the stepped-to
   * cell, then (if unsupported) an accelerating drop. `hop` is a 0..1 skip arc that
   * ripples down the caravan one shrew after another.
   */
  _trainPoints(now) {
    const cur = this.state.train;
    const a = this.anim;
    const prev = this.prevState ? this.prevState.train : cur;
    const pts = [];
    if (!a || now - a.start >= a.total) {
      for (let i = 0; i < cur.length; i++) pts.push({ x: cur[i].x, y: cur[i].y, hop: 0, falling: false });
      return pts;
    }
    const e = now - a.start;
    const stepT = easeOutCubic(clamp01(e / a.stepMs));
    const fallRaw = a.fallSteps > 0 ? clamp01((e - a.fallDelay) / a.fallMs) : 0;
    const fallT = easeInQuad(fallRaw);
    const hops = !a.rewind && a.fallSteps === 0 && a.horizontal && !this.reducedMotion;

    for (let i = 0; i < cur.length; i++) {
      // During growth the whole line shifts forward and the newcomer appears at the back.
      const from = prev[Math.min(i, prev.length - 1)] || cur[i];
      const to = cur[i];
      const midY = to.y - a.fallSteps;
      // Avoid long teleport smears on anything that isn't a rewind
      const dist = Math.abs(from.x - to.x) + Math.abs(from.y - midY);
      const s = !a.rewind && dist > 3 ? 1 : stepT;
      pts.push({
        x: lerp(from.x, to.x, s),
        y: lerp(from.y, midY, s) + a.fallSteps * fallT,
        hop: hops ? Math.sin(Math.PI * clamp01((e / a.stepMs) * 1.2 - i * 0.14)) : 0,
        falling: fallRaw > 0 && fallRaw < 1,
      });
    }
    return pts;
  }

  _drawTrain(ctx, now) {
    const { level, state, tileSize: ts, originX: ox, originY: oy } = this;
    const pts = this._trainPoints(now);
    const n = pts.length;
    const dead = state.status === 'fell' || state.status === 'bramble';
    const won = state.status === 'won';
    const calm = this.reducedMotion;
    const lb = this.landBounce > 0 ? Math.sin(this.landBounce * Math.PI) : 0;
    const wiggle = this.recruitPulse > 0 && !calm ? Math.sin(now * 0.03) * 0.14 * this.recruitPulse : 0;
    const bumpAmt = this.bumpT > 0 && this.bumpDir ? Math.sin(Math.PI * (1 - this.bumpT)) * ts * 0.13 : 0;
    const bumpV = this.bumpDir ? DIRS[this.bumpDir] : null;
    const sink = this.sinkT;
    const exit = level.exit ? this._cellCenter(level.exit.x, level.exit.y) : null;

    // The landing pose can settle after touchdown without changing the move clock.
    const a = this.anim;
    const elapsed = a ? now - a.start : Infinity;
    const touchdown = a ? a.fallDelay + a.fallMs : 0;
    let from = this.structure;
    let to = this.structure;
    let blend = 1;
    if (a?.fallingStructure && elapsed >= a.fallDelay) {
      from = a.fallingStructure;
      blend = easeOutCubic(clamp01((elapsed - touchdown) / 85));
    } else if (a?.previousStructure && elapsed < a.stepMs) {
      from = a.previousStructure;
      to = a.fallingStructure || to;
      blend = easeOutCubic(clamp01(elapsed / (a.fallingStructure ? a.fallDelay : a.stepMs)));
    }
    if (blend === 1) from = to;

    const segs = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const before = from.poses[i] || to.poses[i];
      const after = to.poses[i];
      const pose = SHREW_POSES[before.role];
      const next = SHREW_POSES[after.role];
      const anchor = lerp(Number(before.role === 'anchor'), Number(after.role === 'anchor'), blend);
      const grounded = lerp(Number(before.grounded), Number(after.grounded), blend);
      const surface = lerp(before.surface, after.surface, blend);
      const face = blend < 0.5 ? before.face : after.face;
      const turn = before.face === after.face ? 1 : 0.12 + 0.88 * Math.abs(1 - 2 * blend);
      const kick = calm ? 0 : Math.sin(now * 0.009 + i * 1.7);
      const hang = lerp(Number(before.role === 'hang'), Number(after.role === 'hang'), blend);
      const breath = calm ? 0 : Math.sin(now * 0.004 + i * 0.9) * 0.022;
      const plantedLift = lerp(Number(before.grounded && before.lift),
        Number(after.grounded && after.lift), blend);
      const tilt = lerp(pose.tilt, next.tilt, blend) + hang * kick * 0.055
        - plantedLift * 0.30 + wiggle * (i % 2 === 0 ? 1 : -1);
      const stretch = p.falling ? 0.07 : 0;

      const center = ox + (p.x + 0.5) * ts;
      let x = center + ts * lerp(before.lean, after.lean, blend);
      const floor = oy + (p.y + 0.996 + surface) * ts;
      let y = oy + (p.y + 0.655 + surface + lerp(pose.height, next.height, blend) - plantedLift * 0.03) * ts
        - p.hop * ts * lerp(0.065, 0.022, anchor) + lb * ts * 0.04 + sink * ts * 0.35;
      if (bumpV) {
        const k = i === 0 ? 1 : 0.35;
        x += bumpV.dx * bumpAmt * k;
        y += bumpV.dy * bumpAmt * k;
      }
      let scale = i === 0 ? 1 : Math.max(0.82, 0.94 - i * 0.025);
      if (i === n - 1 && this.recruitPulse > 0 && !calm) {
        scale *= easeOutBack(clamp01((1 - this.recruitPulse) * 2.2));
      }
      if (won && this.winStart > 0 && exit) {
        const wt = easeInQuad(clamp01((now - this.winStart - i * 70) / 240));
        x = lerp(x, exit.x, wt);
        y = lerp(y, exit.y, wt);
        scale *= 1 - wt;
      }
      segs.push({ x, y, center, floor, face, turn, tilt, scale, anchor,
        stretchX: lerp(pose.width, next.width, blend) * (1 + lb * 0.1 - stretch * 0.6),
        stretchY: lerp(pose.depth, next.depth, blend) * (1 - lb * 0.14 + breath + stretch),
        reach: lerp(Number(before.reach), Number(after.reach), blend),
        perch: lerp(Number(before.perch), Number(after.perch), blend),
        looseTail: lerp(Number(before.looseTail), Number(after.looseTail), blend),
        hang, kick: hang * kick,
        effort: (blend < 0.5 ? before.role : after.role) !== 'relaxed',
        contact: !dead && !(won && this.winStart > 0) ? grounded * (1 - p.hop * 0.55) : 0,
        falling: p.falling });
    }

    ctx.save();
    if (sink > 0) ctx.globalAlpha = 1 - sink * 0.5;
    const alpha = ctx.globalAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const seg of segs) {
      if (seg.contact > 0.01) this._drawFooting(ctx, seg, alpha);
    }

    // The far forearm passes behind the bodies. The near paw curls over the fur.
    const drawLinks = (near) => {
      if (from !== to) {
        for (const [key, link] of from.grips) {
          if (!to.grips.has(key)) this._drawCaravanLink(ctx, segs, link, 1 - blend, near, now, alpha);
        }
      }
      for (const [key, link] of to.grips) {
        this._drawCaravanLink(ctx, segs, link, from.grips.has(key) ? 1 : blend, near, now, alpha);
      }
    };
    drawLinks(false);

    for (let i = n - 1; i >= 0; i--) {
      const seg = segs[i];
      if (seg.scale < 0.03) continue;
      const isHead = i === 0;
      const size = ts * seg.scale;
      ctx.save();
      ctx.translate(seg.x, seg.y);
      ctx.scale(seg.face * seg.turn, 1);
      ctx.rotate(seg.tilt);
      ctx.scale(size * seg.stretchX, size * seg.stretchY);

      if (seg.looseTail > 0.01) {
        const wag = calm ? 0 : Math.sin(now * 0.008 + i) * 0.059;
        ctx.globalAlpha = alpha * seg.looseTail;
        ctx.strokeStyle = TAIL_PINK;
        ctx.lineWidth = 0.037;
        ctx.beginPath();
        ctx.moveTo(-0.27, 0.073);
        ctx.bezierCurveTo(-0.42, 0.14, -0.51, 0.23 + wag, -0.57, 0.15 + wag);
        ctx.stroke();
        ctx.globalAlpha = alpha;
      }

      // Airborne feet tuck under the body. On a footing they are drawn in world space.
      ctx.globalAlpha = alpha * (1 - seg.contact);
      this._drawPaw(ctx, -0.23, 0.267 + seg.kick * 0.05, 0.096, 0.058, -0.26);
      if (seg.hang > 0.01) {
        ctx.globalAlpha *= seg.hang;
        this._drawPaw(ctx, -0.315, 0.08 - seg.kick * 0.05, 0.078, 0.043, -0.46);
      }
      if (seg.reach < 0.99) {
        ctx.globalAlpha = alpha * (1 - seg.contact) * (1 - seg.reach);
        this._drawPaw(ctx, 0.22, 0.257 + seg.perch * 0.034, 0.082, 0.051, -0.18);
      }
      ctx.globalAlpha = alpha;

      let mood = 'calm';
      if (dead) mood = 'dizzy';
      else if (won || this.recruitPulse > 0.3) mood = 'happy';
      else if (seg.falling) mood = 'wide';
      else if (seg.effort) mood = 'focused';
      this._drawShrew(ctx, 1, i, now, isHead, mood, true, seg.anchor);
      ctx.restore();
    }
    drawLinks(true);

    // Bramble sting / mist chill: a brief tinted flash over the leader
    if (dead && this.oopsFlash > 0 && segs.length > 0) {
      ctx.globalAlpha = this.oopsFlash * 0.5;
      const tint = state.status === 'bramble' ? this.theme.brambleThorn : this.theme.abyssMist;
      this._blob(ctx, tint, segs[0].x, segs[0].y, ts * 0.9);
    }
    ctx.restore();
  }

  _drawFooting(ctx, seg, alpha) {
    const ts = this.tileSize;
    const { center, floor, face } = seg;
    const size = ts * seg.scale;
    ctx.save();
    ctx.translate(center, floor);
    ctx.scale(ts, ts);
    ctx.globalAlpha = alpha * seg.contact;
    dab(ctx, '#21192159', 0, 0.003, 0.34 * seg.scale, 0.056);
    if (seg.anchor > 0.01) {
      const gold = this.theme.fireflyA;
      ctx.globalAlpha *= seg.anchor;
      this._blob(ctx, gold, 0, 0.008, 0.55, 0.14);
      ctx.strokeStyle = gold + 'd4';
      ctx.lineWidth = 0.021;
      ctx.beginPath();
      ctx.ellipse(0, 0.008, 0.39, 0.057, 0, 0.13, Math.PI * 0.91);
      ctx.moveTo(-0.385, -0.015);
      ctx.lineTo(-0.462, -0.064);
      ctx.moveTo(-0.337, -0.031);
      ctx.lineTo(-0.365, -0.098);
      ctx.moveTo(0.385, -0.015);
      ctx.lineTo(0.462, -0.064);
      ctx.moveTo(0.337, -0.031);
      ctx.lineTo(0.365, -0.098);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(center, floor);
    ctx.scale(size * face, size);
    ctx.globalAlpha = alpha * seg.contact;
    this._drawPaw(ctx, -0.205 - seg.anchor * 0.078, -0.042, 0.10, 0.053, -0.16);
    if (seg.anchor > 0.01) {
      ctx.globalAlpha *= seg.anchor;
      this._drawPaw(ctx, -0.068, -0.062, 0.082, 0.048, 0.13);
    }
    ctx.globalAlpha = alpha * seg.contact * (1 - seg.reach);
    this._drawPaw(ctx, 0.214 + seg.anchor * 0.062, -0.046, 0.10, 0.056, 0.10);
    ctx.restore();
  }

  _drawPaw(ctx, x, y, rx, ry, angle) {
    dab(ctx, '#70484a', x, y, rx, ry, angle);
    dab(ctx, '#ce9782', x + rx * 0.08, y - ry * 0.14, rx * 0.85, ry * 0.69, angle);
    dab(ctx, '#f8ccaa', x + rx * 0.43, y - ry * 0.19, rx * 0.24, ry * 0.24, angle);
  }

  _drawCaravanLink(ctx, segs, link, weight, near, now, alpha) {
    const from = segs[link.from];
    const to = segs[link.to];
    if (weight < 0.01 || (!near && link.onePaw) || !from || !to || Math.min(from.scale, to.scale) < 0.05) return;
    const ts = this.tileSize;
    if (link.kind === 'tail') {
      if (near) return;
      const x = to.x - to.face * ts * 0.27 * to.scale;
      const y = to.y + ts * 0.08 * to.scale;
      const mx = from.x + from.face * ts * 0.497 * from.scale;
      const my = from.y + ts * 0.058 * from.scale;
      const sway = this.reducedMotion ? 0.03 : Math.sin(now * 0.006 + link.from * 1.3) * 0.045 + 0.02;
      ctx.globalAlpha = alpha * weight;
      ctx.strokeStyle = '#452933';
      ctx.lineWidth = Math.max(2.3, ts * 0.065) * to.scale;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + mx) / 2, (y + my) / 2 + ts * sway, mx, my);
      ctx.stroke();
      ctx.strokeStyle = TAIL_PINK;
      ctx.lineWidth = Math.max(1.6, ts * 0.042) * to.scale;
      ctx.stroke();
      ctx.globalAlpha = alpha;
      return;
    }

    const up = link.kind === 'up';
    const side = near ? 1 : -1;
    const direction = Math.sign(to.center - from.center) || from.face;
    const size = ts * from.scale;
    const targetSize = ts * to.scale;
    const x = from.x + (up ? side * 0.147 : direction * 0.248) * size;
    const y = from.y + (up ? -0.218 : side * 0.064 + 0.075) * size;
    const px = to.x + (up ? side * 0.179 : direction * (-0.299 + side * 0.055)) * targetSize;
    const py = to.y + (up ? 0.205 + to.perch * 0.074 : -0.101 - side * 0.067) * targetSize;
    const elbowX = (x + px) / 2 + (up ? side * (0.17 - from.hang * 0.08) * size : 0);
    const elbowY = (y + py) / 2 + (up ? 0 : side * 0.087 * size);
    ctx.globalAlpha = alpha * weight;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(elbowX, elbowY, px, py);
    ctx.strokeStyle = '#593b3d';
    ctx.lineWidth = size * (near ? 0.163 : 0.131);
    ctx.stroke();
    ctx.strokeStyle = near ? '#bb8870' : '#966759';
    ctx.lineWidth *= 0.73;
    ctx.stroke();
    if (near) {
      ctx.strokeStyle = '#e4ad8977';
      ctx.lineWidth *= 0.39;
      ctx.stroke();
    }
    this._drawPaw(ctx, px, py, size * 0.084, size * 0.063, up ? -0.43 * side : -0.49 * direction);
    ctx.globalAlpha = alpha;
  }

  /** One shrew in local space, with a cached painted body and a live expression. */
  _drawShrew(ctx, ts, index, now, isHead, mood, caravan = false, brace = 0) {
    const portrait = this._shrewPortrait(isHead, caravan);
    ctx.drawImage(portrait, -ts * 0.65, -ts * 0.52, ts * 1.3, ts * 1.04);
    ctx.save();
    ctx.scale(ts, ts);
    const eyeX = 0.215;
    const eyeY = -0.072;
    const ink = '#271b20';
    const eyeR = isHead ? 0.075 : 0.071;
    const period = 3300 + index * 410;
    const phase = ((now + index * 941) % period) / period;
    const focused = mood === 'focused';
    const blink = !this.reducedMotion && phase > 0.95 && (mood === 'calm' || focused);
    if (brace > 0.01) {
      ctx.save();
      ctx.globalAlpha *= brace;
      dab(ctx, '#efa3918c', 0.301, 0.093, 0.105, 0.066, -0.18);
      dab(ctx, '#ffd4ad78', 0.321, 0.089, 0.041, 0.022, -0.24);
      ctx.restore();
    }
    if (mood === 'dizzy') {
      line(ctx, ink, 0.031, 'M.161 -.116 L.261 -.020 M.252 -.118 L.162 -.019');
    } else if (mood === 'happy') {
      line(ctx, ink, 0.033, 'M.154 -.045 Q.212 -.161 .278 -.066');
    } else if (mood === 'sleeping' || blink) {
      line(ctx, ink, 0.027, 'M.150 -.068 Q.206 -.002 .275 -.073');
      if (mood === 'sleeping') line(ctx, '#533132', 0.013, 'M.259 -.058 L.286 -.058');
    } else {
      const wide = mood === 'wide' ? 1.17 : 1;
      dab(ctx, '#e8b6909c', eyeX, eyeY, eyeR * 1.18, eyeR * 1.23 * wide, 0.27);
      dab(ctx, ink, eyeX + 0.009, eyeY, eyeR, eyeR * 1.11 * wide, 0.26);
      dab(ctx, '#8b5347', eyeX + 0.015, eyeY + 0.031, eyeR * 0.59, eyeR * 0.44, -0.2);
      dab(ctx, '#fff1d5', eyeX + (focused ? 0.041 : 0.028), eyeY - 0.025, 0.026, 0.029, 0.2);
      dab(ctx, '#efd9be', eyeX - 0.019, eyeY + 0.023, 0.010, 0.011);
    }
    if (focused) {
      ctx.beginPath();
      ctx.moveTo(0.139, -0.171 - brace * 0.013);
      ctx.quadraticCurveTo(0.196, -0.19, 0.282, -0.13);
      ctx.strokeStyle = '#583735';
      ctx.lineCap = 'round';
      ctx.lineWidth = 0.022 + brace * 0.008;
      ctx.stroke();
    }
    if (!this.reducedMotion && mood === 'calm' && phase > 0.38 && phase < 0.49) {
      const sniff = Math.sin((phase - 0.38) / 0.11 * TAU) ** 2;
      dab(ctx, '#ffd0b6', 0.51, 0.041 - sniff * 0.016, 0.018, 0.012);
    }
    ctx.restore();
  }

  _shrewPortrait(isHead, caravan) {
    const key = isHead ? 'leader' : caravan ? 'follower' : 'stray';
    if (this._portraits.has(key)) return this._portraits.get(key);
    const sprite = document.createElement('canvas');
    sprite.width = 260;
    sprite.height = 208;
    const ctx = sprite.getContext('2d');
    ctx.setTransform(200, 0, 0, 200, 130, 104);
    const random = brushRandom(417);
    const shade = isHead ? '#6e4640' : '#755052';
    const middle = isHead ? '#ad765b' : '#a77d70';
    const light = isHead ? '#e1ae7e' : '#dbad8f';
    const cream = '#f4d6a9';

    // Far ear and paws tuck behind the round body.
    dab(ctx, shade, 0.112, -0.228, 0.086, 0.114, 0.40);
    dab(ctx, '#ac696d', 0.119, -0.244, 0.05, 0.07, 0.36);
    for (const x of caravan ? [] : [-0.198, 0.216]) {
      dab(ctx, '#754c4a', x, 0.287, 0.09, 0.053, -0.14);
      dab(ctx, TAIL_PINK, x + 0.011, 0.298, 0.071, 0.035, -0.11);
      line(ctx, '#efc3a1', 0.012, `M${x + 0.035} .3 l.019 -.002`);
    }
    const silhouette = 'M-.388 .067 C-.421 -.099 -.309 -.257 -.142 -.276 C-.008 -.316 .073 -.248 .175 -.242 C.293 -.231 .325 -.132 .387 -.064 Q.445 -.008 .508 .037 Q.537 .059 .503 .094 Q.425 .154 .317 .174 C.213 .291 -.002 .321 -.185 .281 Q-.362 .244 -.388 .067Z';
    const coat = ctx.createLinearGradient(-0.15, -0.28, 0.13, 0.30);
    coat.addColorStop(0, light);
    coat.addColorStop(0.45, middle);
    coat.addColorStop(1, shade);
    paint(ctx, coat, silhouette);
    ctx.save();
    ctx.clip(new Path2D(silhouette));
    // Swept brush marks follow the back and round underneath the chin.
    for (let i = 0; i < 408; i++) {
      const x = random() - 0.45;
      const y = random() * 0.65 - 0.31;
      const length = 0.009 + random() * 0.08;
      const tone = y < -0.11 ? light : y < 0.18 ? middle : shade;
      dab(ctx, pick([tone + '98', cream + '34', shade + '46'], random), x, y, length, 0.004 + random() * 0.014, -0.38 + x * 0.62 + random() * 0.22);
    }
    paint(ctx, '#d8a57e', 'M-.291 .148 C-.215 .214 -.037 .21 .044 .158 Q.146 .076 .274 .134 Q.359 .136 .485 .069 Q.423 .239 .251 .272 C.03 .359 -.276 .293 -.291 .148Z');
    const belly = ctx.createLinearGradient(0, 0.08, 0, 0.31);
    belly.addColorStop(0, '#ffe8bd');
    belly.addColorStop(1, '#dba984');
    paint(ctx, belly, 'M-.277 .177 C-.17 .252 .026 .214 .093 .157 C.197 .07 .263 .177 .36 .137 Q.418 .119 .473 .078 Q.419 .199 .279 .233 C.10 .341 -.163 .306 -.277 .177Z');
    foliage(ctx, random, ['#ffd9a894', '#fff4d168', '#d7a08267'], 0.024, 0.229, 0.29, 0.073, 105);
    wash(ctx, 0.269, 0.072, 0.136, 0.095, '#ef8a87aa');
    foliage(ctx, random, ['#f5a19868', '#e4858068', '#f5b2a06b'], 0.275, 0.072, 0.075, 0.044, 35);
    ctx.restore();

    const ear = ctx.createLinearGradient(-0.075, -0.37, 0.016, -0.117);
    ear.addColorStop(0, light);
    ear.addColorStop(1, shade);
    dab(ctx, ear, -0.102, -0.221, 0.121, 0.133, -0.35);
    dab(ctx, '#956064', -0.102, -0.225, 0.085, 0.095, -0.35);
    dab(ctx, '#c78987', -0.111, -0.242, 0.070, 0.075, -0.35);
    foliage(ctx, random, ['#f2b49980', '#d6978b84', '#a1657150'], -0.118, -0.243, 0.07, 0.067, 31);
    line(ctx, '#ebba90', 0.012, 'M-.211 -.234 Q-.221 -.310 -.127 -.345');

    // Whiskers, freckles and the little pink point of the muzzle.
    line(ctx, '#f8e0c0bb', 0.009, 'M.365 .063 Q.432 -.005 .559 -.024 M.371 .075 Q.479 .035 .589 .064 M.369 .094 Q.475 .097 .553 .133');
    for (const [x, y] of [[0.341, 0.041], [0.371, 0.049], [0.329, 0.066]]) {
      dab(ctx, '#75474b', x, y, 0.010, 0.009);
    }
    line(ctx, '#6a4244', 0.015, 'M.499 .093 Q.446 .132 .392 .12');
    dab(ctx, '#894959', 0.500, 0.058, 0.053, 0.046, 0.24);
    dab(ctx, '#e28d94', 0.507, 0.051, 0.045, 0.038, 0.27);
    dab(ctx, '#ffd0b6', 0.495, 0.037, 0.019, 0.012, -0.18);
    this._portraits.set(key, sprite);
    return sprite;
  }

  /** The fog swallows a falling caravan at the bottom edge of the grid. */
  _drawAbyssMist(ctx, now) {
    const { level, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    const bw = level.width * ts;
    const y = oy + level.height * ts;
    const time = this.reducedMotion ? 0 : now * 0.0004;
    ctx.save();
    ctx.globalAlpha = 0.5;
    this._blob(ctx, '#151320', ox + bw * 0.5, y + ts * 0.3, bw * 0.65, ts * 0.95);
    ctx.globalAlpha = 0.21;
    this._blob(ctx, th.abyssMist, ox + bw * 0.5, y + ts * 0.14, bw * 0.65, ts * 0.35);
    for (let i = 0; i < 7; i++) {
      const phase = time + i * 1.6;
      const x = ox + bw * (i / 6 + Math.sin(phase) * 0.035);
      ctx.globalAlpha = 0.11 + Math.sin(phase * 0.8) * 0.038;
      this._blob(ctx, th.abyssMist, x, y + ts * (0.16 + Math.sin(phase) * 0.11), bw * 0.18, ts * 0.41);
    }
    ctx.restore();
  }

  _drawHintArrow(ctx, now) {
    const v = DIRS[this.hintDir];
    if (!v) return;
    const head = this.state.train[0];
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
    const gx = head.x + v.dx * (0.95 + pulse * 0.18);
    const gy = head.y + v.dy * (0.95 + pulse * 0.18);
    const cx = this.originX + (gx + 0.5) * this.tileSize;
    const cy = this.originY + (gy + 0.5) * this.tileSize;
    const ang = Math.atan2(v.dy, v.dx);
    const s = this.tileSize * 0.26;

    ctx.save();
    ctx.globalAlpha = 0.55 + pulse * 0.3;
    this._blob(ctx, this.theme.fireflyA, cx, cy, s * 2.4);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = this.theme.fireflyA;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.78 + pulse * 0.22;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.6, -s * 0.72);
    ctx.lineTo(-s * 0.2, 0);
    ctx.lineTo(-s * 0.6, s * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawParticles(ctx, now) {
    if (this.particles.length === 0) return;
    ctx.save();
    for (const p of this.particles) {
      const a = clamp01(p.life);
      if (p.type === 'glow') {
        ctx.globalAlpha = a;
        this._blob(ctx, p.color, p.x, p.y, p.size * (0.6 + a) * 1.9);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = a * 0.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.size * a * 0.4), 0, TAU);
        ctx.fill();
      } else if (p.type === 'star') {
        const twinkle = 0.55 + 0.45 * Math.sin(now * 0.02 + p.phase);
        ctx.globalAlpha = a * 0.5;
        this._blob(ctx, p.color, p.x, p.y, p.size * 2.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = a * twinkle;
        ctx.fillStyle = p.color;
        starPath(ctx, p.size * (0.7 + 0.6 * a));
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        starPath(ctx, p.size * (0.35 + 0.3 * a));
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'dust') {
        ctx.globalAlpha = a * 0.4;
        this._blob(ctx, p.color, p.x, p.y, p.size * (1.9 - a * 0.9));
      } else if (p.type === 'ring') {
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width * a + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - a * a), 0, TAU);
        ctx.stroke();
      } else if (p.type === 'text') {
        ctx.globalAlpha = Math.min(1, a * 1.8);
        ctx.font = `800 ${Math.round(p.size)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
    }
    ctx.restore();
  }
}
