// Shrew Train — Lush dark nocturnal forest HiDPI 2D Canvas renderer.
// Pure Canvas 2D API, zero external assets, 3 atmospheric nocturnal themes.

import { TILE, DIRS, DIR_LIST, stepState } from './engine.js';

export const THEMES = Object.freeze({
  moonlit: Object.freeze({
    id: 'moonlit',
    name: 'Moonlit Moss',
    skyTop: '#06110f',
    skyMid: '#0d221c',
    skyBot: '#133025',
    moonColor: '#eef6e8',
    moonGlow: 'rgba(190, 240, 210, 0.22)',
    beamColor: 'rgba(170, 235, 200, 0.045)',
    treeFar: '#091a15',
    treeNear: '#0c211b',
    mist: 'rgba(20, 52, 42, 0.42)',
    fireflyA: '#ffd86b',
    fireflyB: '#7af0c0',
    soilDark: '#261e19',
    soilMid: '#372b23',
    soilLight: '#493a2f',
    mossDark: '#2e8b57',
    mossMid: '#48b874',
    mossBright: '#7ce39c',
    mushroomCap: '#5cf0d0',
    brambleDark: '#2d0f22',
    brambleMid: '#6e1d44',
    brambleThorn: '#ff6b9d',
    stoneDark: '#3f4b48',
    stoneMid: '#5b6c67',
    stoneLight: '#82968f',
    exitGlow: '#ffc957',
    exitCore: '#fff3c4',
    abyssMist: '#a8ffe0',
    gridHint: 'rgba(140, 220, 180, 0.04)',
  }),
  glade: Object.freeze({
    id: 'glade',
    name: 'Mushroom Glade',
    skyTop: '#090716',
    skyMid: '#15102d',
    skyBot: '#211842',
    moonColor: '#e9e2ff',
    moonGlow: 'rgba(180, 150, 255, 0.24)',
    beamColor: 'rgba(150, 180, 255, 0.045)',
    treeFar: '#100c24',
    treeNear: '#171233',
    mist: 'rgba(38, 26, 76, 0.45)',
    fireflyA: '#5ef2e6',
    fireflyB: '#f272e1',
    soilDark: '#221c2e',
    soilMid: '#302742',
    soilLight: '#423659',
    mossDark: '#1e7b82',
    mossMid: '#33b3b8',
    mossBright: '#6cf0eb',
    mushroomCap: '#f26de0',
    brambleDark: '#2e0d2a',
    brambleMid: '#7d1b58',
    brambleThorn: '#ff64b4',
    stoneDark: '#3e3d57',
    stoneMid: '#59587a',
    stoneLight: '#8483ab',
    exitGlow: '#7af8f0',
    exitCore: '#e6fffd',
    abyssMist: '#b9a8ff',
    gridHint: 'rgba(150, 170, 255, 0.045)',
  }),
  hollow: Object.freeze({
    id: 'hollow',
    name: 'Autumn Hollow',
    skyTop: '#14090b',
    skyMid: '#241215',
    skyBot: '#341b18',
    moonColor: '#ffe7c2',
    moonGlow: 'rgba(255, 190, 110, 0.24)',
    beamColor: 'rgba(255, 195, 120, 0.045)',
    treeFar: '#1a0d10',
    treeNear: '#261316',
    mist: 'rgba(64, 30, 24, 0.42)',
    fireflyA: '#ffba52',
    fireflyB: '#ff7d54',
    soilDark: '#291b16',
    soilMid: '#3c2720',
    soilLight: '#52362c',
    mossDark: '#8c4e1c',
    mossMid: '#c47629',
    mossBright: '#eba044',
    mushroomCap: '#ff944d',
    brambleDark: '#2b0b18',
    brambleMid: '#731632',
    brambleThorn: '#ff5e7e',
    stoneDark: '#4a3d39',
    stoneMid: '#695852',
    stoneLight: '#917d76',
    exitGlow: '#ffba42',
    exitCore: '#fff0c2',
    abyssMist: '#ffc890',
    gridHint: 'rgba(255, 195, 130, 0.04)',
  }),
});

export const THEME_ORDER = Object.freeze(['moonlit', 'glade', 'hollow']);

const BARK = Object.freeze({ dark: '#2a1c14', mid: '#4a3324', light: '#73543b', lip: '#8d6a4a' });
const TAIL_PINK = '#d9a3a8';
const TAU = Math.PI * 2;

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

/** Layered pine silhouette: a few stacked, slightly drooping tiers. */
function pinePath(ctx, x, base, w, h) {
  const tiers = 4;
  ctx.beginPath();
  ctx.moveTo(x, base - h);
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    const half = w * 0.5 * (0.3 + 0.7 * t);
    const y = base - h * (1 - t);
    ctx.lineTo(x + half, y);
    if (i < tiers) ctx.lineTo(x + half * 0.5, y - h * 0.035);
  }
  for (let i = tiers; i >= 1; i--) {
    const t = i / tiers;
    const half = w * 0.5 * (0.3 + 0.7 * t);
    const y = base - h * (1 - t);
    if (i < tiers) ctx.lineTo(x - half * 0.5, y - h * 0.035);
    ctx.lineTo(x - half, y);
  }
  ctx.closePath();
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
    this.dangling = [];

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
    this.treesFar = [];
    this.treesNear = [];
    this.stars = [];
    this._sprites = new Map();
    this._bg = null;
    this._bgKey = '';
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
    this.treesFar = [];
    for (let i = 0; i < 18; i++) {
      this.treesFar.push({
        x: (i / 17) + (Math.random() - 0.5) * 0.05,
        h: 0.24 + Math.random() * 0.22,
        w: 0.05 + Math.random() * 0.045,
      });
    }
    this.treesNear = [];
    for (let i = 0; i < 12; i++) {
      this.treesNear.push({
        x: (i / 11) + (Math.random() - 0.5) * 0.07,
        h: 0.16 + Math.random() * 0.16,
        w: 0.065 + Math.random() * 0.05,
      });
    }
    this.stars = [];
    for (let i = 0; i < 70; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.pow(Math.random(), 1.6) * 0.62,
        r: 0.4 + Math.random() * 0.9,
        a: 0.25 + Math.random() * 0.55,
        twinkle: i % 6 === 0,
        phase: Math.random() * TAU,
      });
    }
  }

  setTheme(themeId) {
    this.theme = THEMES[themeId] || THEMES.moonlit;
    this._bgKey = '';
  }

  setLevel(level, state) {
    this.level = level;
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

  /** Recompute which moves are legal and which shrews are dangling over thin air. */
  _refreshDerived() {
    const { level, state } = this;
    this.validDirs = [];
    this.dangling = [];
    if (!level || !state) return;

    if (state.status === 'playing') {
      for (const dir of DIR_LIST) {
        if (stepState(level, state, dir).valid) this.validDirs.push(dir);
      }
    }

    const solid = new Set();
    const key = (x, y) => y * 64 + x;
    for (const p of state.strays) solid.add(key(p.x, p.y));
    for (const p of state.stones) solid.add(key(p.x, p.y));
    for (const p of state.train) solid.add(key(p.x, p.y));
    for (const seg of state.train) {
      const by = seg.y + 1;
      const held = this._isGround(seg.x, by) || solid.has(key(seg.x, by));
      this.dangling.push(!held);
    }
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
      if (this.dangling[i]) continue;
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
    this.spawnSparkles(x, y, th.exitCore, 14, 2.2);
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
      bottom: H - (narrow ? 196 : 104),
    };
    const aw = Math.max(120, area.right - area.left);
    const ah = Math.max(120, area.bottom - area.top);

    // Breathing room: the frame around the board, and the mist band beneath it.
    const padX = Math.max(14, Math.min(44, aw * 0.035));
    const padTop = 14;
    const padBottom = Math.max(30, Math.min(48, ah * 0.085));

    const availW = aw - padX * 2;
    const availH = ah - padTop - padBottom;
    const tsW = Math.floor(availW / this.level.width);
    const tsH = Math.floor(availH / this.level.height);
    this.tileSize = Math.max(18, Math.min(84, tsW, tsH));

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

    // Update fireflies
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

    this._drawBackground(ctx, now);
    this._drawFireflies(ctx, now, false);

    if (this.level && this.state) {
      const shakeX = this.oopsShake > 0 ? Math.sin(now * 0.06) * 7 * this.oopsShake : 0;
      ctx.save();
      ctx.translate(shakeX, 0);

      this._drawBoardFrame(ctx);
      this._drawTiles(ctx, now);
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

  /** Everything in the backdrop that never moves, painted once per size / theme. */
  _ensureBackdrop() {
    const { viewW: W, viewH: H, theme: th, dpr } = this;
    const key = `${th.id}:${W}x${H}@${dpr}`;
    if (this._bg && this._bgKey === key) return this._bg;
    if (!this._bg) this._bg = document.createElement('canvas');
    const bg = this._bg;
    bg.width = Math.round(W * dpr);
    bg.height = Math.round(H * dpr);
    const ctx = bg.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep nocturnal sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, th.skyTop);
    sky.addColorStop(0.55, th.skyMid);
    sky.addColorStop(1, th.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Faint steady stars (a handful more twinkle on top, drawn live)
    ctx.fillStyle = th.moonColor;
    for (const st of this.stars) {
      if (st.twinkle) continue;
      ctx.globalAlpha = st.a * 0.5;
      ctx.beginPath();
      ctx.arc(st.x * W, st.y * H, st.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Glowing moon in upper-right
    const { x: moonX, y: moonY, r: moonR } = this._moon();
    const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 5.2);
    halo.addColorStop(0, th.moonGlow);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 5.2, 0, TAU);
    ctx.fill();

    ctx.fillStyle = th.moonColor;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, TAU);
    ctx.fill();
    // Subtle crater shading
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    for (const [dx, dy, r] of [[-0.22, 0.15, 0.25], [0.3, -0.2, 0.16], [-0.12, -0.48, 0.1], [0.38, 0.42, 0.12]]) {
      ctx.beginPath();
      ctx.arc(moonX + moonR * dx, moonY + moonR * dy, moonR * r, 0, TAU);
      ctx.fill();
    }

    // Distant silhouetted pine forest
    ctx.fillStyle = th.treeFar;
    for (const tr of this.treesFar) {
      pinePath(ctx, tr.x * W, H, tr.w * W * 1.1, tr.h * H);
      ctx.fill();
    }

    // Soft nocturnal ground mist between the tree lines
    const mist = ctx.createLinearGradient(0, H * 0.62, 0, H);
    mist.addColorStop(0, 'rgba(0,0,0,0)');
    mist.addColorStop(1, th.mist);
    ctx.fillStyle = mist;
    ctx.fillRect(0, H * 0.62, W, H * 0.38);

    // Near pine silhouettes
    ctx.fillStyle = th.treeNear;
    for (const tr of this.treesNear) {
      pinePath(ctx, tr.x * W, H, tr.w * W * 1.2, tr.h * H);
      ctx.fill();
    }

    // Gentle vignette pulls the eye to the clearing
    const vig = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H * 0.48, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    this._bgKey = key;
    return bg;
  }

  _moon() {
    const { viewW: W, viewH: H } = this;
    return { x: W * 0.82, y: H * 0.17, r: Math.max(18, Math.min(W, H) * 0.055) };
  }

  _drawBackground(ctx, now) {
    const { viewW: W, viewH: H, theme: th } = this;
    ctx.drawImage(this._ensureBackdrop(), 0, 0, W, H);

    // Twinkling stars
    ctx.fillStyle = th.moonColor;
    for (const st of this.stars) {
      if (!st.twinkle) continue;
      ctx.globalAlpha = st.a * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.0016 + st.phase)));
      ctx.beginPath();
      ctx.arc(st.x * W, st.y * H, st.r * 1.25, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle volumetric moonbeams slanting down-left
    const moon = this._moon();
    ctx.fillStyle = th.beamColor;
    for (let i = 0; i < 3; i++) {
      const sway = this.reducedMotion ? 0 : Math.sin(now * 0.0003 + i * 2) * 18;
      const bx = moon.x - 60 - i * 110 + sway;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 75, 0);
      ctx.lineTo(bx - 160, H);
      ctx.lineTo(bx - 260, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawFireflies(ctx, now, foreground) {
    const { viewW: W, viewH: H, theme: th } = this;
    for (const f of this.fireflies) {
      if (f.fg !== foreground) continue;
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.002 * f.speed + f.phase));
      const x = f.x * W;
      const y = f.y * H;
      ctx.globalAlpha = pulse * (foreground ? 0.7 : 0.5);
      this._blob(ctx, f.alt ? th.fireflyB : th.fireflyA, x, y, f.size * (foreground ? 3.4 : 2.8));
      ctx.globalAlpha = pulse * 0.8;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, f.size * 0.42, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawBoardFrame(ctx) {
    const { level, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    const bw = level.width * ts;
    const bh = level.height * ts;

    // Subtle dark forest backdrop behind the puzzle playfield for crisp readability.
    // The bottom edge is left open: the board has no floor, only mist.
    ctx.save();
    roundRectPath(ctx, ox - 8, oy - 8, bw + 16, bh + 16, 16, 16, 16, 16);
    const back = ctx.createLinearGradient(0, oy, 0, oy + bh + 8);
    back.addColorStop(0, 'rgba(4, 10, 9, 0.36)');
    back.addColorStop(0.72, 'rgba(4, 10, 9, 0.36)');
    back.addColorStop(1, 'rgba(2, 5, 5, 0.6)');
    ctx.fillStyle = back;
    ctx.fill();
    const edge = ctx.createLinearGradient(0, oy, 0, oy + bh + 8);
    edge.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    edge.addColorStop(0.8, 'rgba(255, 255, 255, 0.05)');
    edge.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Very subtle grid guide lines
    ctx.strokeStyle = th.gridHint;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < level.width; x++) {
      ctx.moveTo(ox + x * ts + 0.5, oy);
      ctx.lineTo(ox + x * ts + 0.5, oy + bh);
    }
    for (let y = 1; y < level.height; y++) {
      ctx.moveTo(ox, oy + y * ts + 0.5);
      ctx.lineTo(ox + bw, oy + y * ts + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  _isGround(x, y) {
    if (!this.level) return false;
    if (x < 0 || x >= this.level.width || y < 0 || y >= this.level.height) return false;
    return this.level.grid[y][x] === TILE.GROUND;
  }

  _drawTiles(ctx, now) {
    const { level, tileSize: ts, originX: ox, originY: oy, theme: th } = this;

    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const t = level.grid[y][x];
        const px = ox + x * ts;
        const py = oy + y * ts;

        if (t === TILE.GROUND) {
          this._drawMossyGround(ctx, x, y, px, py, ts, now);
        } else if (t === TILE.BRAMBLE) {
          this._drawBramble(ctx, x, y, px, py, ts, now);
        }
      }
    }
  }

  _drawMossyGround(ctx, gx, gy, px, py, ts, now) {
    const th = this.theme;
    const up = this._isGround(gx, gy - 1);
    const down = this._isGround(gx, gy + 1);
    const left = this._isGround(gx - 1, gy);
    const right = this._isGround(gx + 1, gy);

    const r = Math.min(11, ts * 0.22);
    const rTL = (!up && !left) ? r : 0;
    const rTR = (!up && !right) ? r : 0;
    const rBR = (!down && !right) ? r : 0;
    const rBL = (!down && !left) ? r : 0;

    // Dangling roots on exposed underside
    if (!down) {
      ctx.save();
      ctx.strokeStyle = th.soilLight;
      ctx.lineWidth = Math.max(1.5, ts * 0.04);
      ctx.lineCap = 'round';
      const seed = (gx * 37 + gy * 17) % 5;
      for (let i = 0; i < 2; i++) {
        const rx = px + ts * (0.28 + i * 0.42 + (seed % 2) * 0.06);
        const len = ts * (0.14 + ((seed + i) % 3) * 0.06);
        const sway = Math.sin(now * 0.0018 + gx + i) * 2;
        ctx.beginPath();
        ctx.moveTo(rx, py + ts - 2);
        ctx.quadraticCurveTo(rx + sway, py + ts + len * 0.5, rx + sway * 1.4, py + ts + len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Soil body
    ctx.save();
    roundRectPath(ctx, px, py, ts + 0.5, ts + 0.5, rTL, rTR, rBR, rBL);
    const grad = ctx.createLinearGradient(px, py, px, py + ts);
    grad.addColorStop(0, th.soilMid);
    grad.addColorStop(1, th.soilDark);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle earthen pebbles inside
    const h = (gx * 73 + gy * 31) % 11;
    ctx.fillStyle = th.soilLight;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(px + ts * (0.25 + (h % 3) * 0.14), py + ts * 0.58, ts * 0.11, ts * 0.07, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px + ts * (0.68 - (h % 2) * 0.12), py + ts * 0.76, ts * 0.08, ts * 0.055, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Lush moss cap on exposed top edge
    if (!up) {
      ctx.save();
      const capH = ts * 0.24;
      roundRectPath(ctx, px, py, ts + 0.5, capH + 2, rTL, rTR, 3, 3);
      const mGrad = ctx.createLinearGradient(px, py, px, py + capH);
      mGrad.addColorStop(0, th.mossBright);
      mGrad.addColorStop(0.65, th.mossMid);
      mGrad.addColorStop(1, th.mossDark);
      ctx.fillStyle = mGrad;
      ctx.fill();

      // Little grass blades
      ctx.strokeStyle = th.mossBright;
      ctx.lineWidth = Math.max(1.3, ts * 0.035);
      ctx.lineCap = 'round';
      const sway = Math.sin(now * 0.0025 + gx * 0.9) * 1.6;
      for (let i = 0; i < 3; i++) {
        const bx = px + ts * (0.18 + i * 0.31);
        ctx.beginPath();
        ctx.moveTo(bx, py + 1);
        ctx.quadraticCurveTo(bx + sway, py - ts * 0.08, bx + sway * 1.4, py - ts * 0.13);
        ctx.stroke();
      }

      // Occasional tiny bioluminescent mushroom on exposed ground
      if ((gx * 19 + gy * 7) % 5 === 0) {
        const mx = px + ts * 0.72;
        const my = py + 1;
        ctx.fillStyle = '#e7dfcf';
        ctx.fillRect(mx - ts * 0.03, my - ts * 0.13, ts * 0.06, ts * 0.14);
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(now * 0.002 + gx * 1.3);
        this._blob(ctx, th.mushroomCap, mx, my - ts * 0.13, ts * 0.3);
        ctx.globalAlpha = 1;
        ctx.fillStyle = th.mushroomCap;
        ctx.beginPath();
        ctx.arc(mx, my - ts * 0.13, ts * 0.11, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawBramble(ctx, gx, gy, px, py, ts, now) {
    const th = this.theme;
    const cx = px + ts * 0.5;
    const cy = py + ts * 0.5;
    const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + gx + gy);

    ctx.save();
    // Subtle crimson danger aura
    const aura = ctx.createRadialGradient(cx, cy, ts * 0.08, cx, cy, ts * 0.52);
    aura.addColorStop(0, `rgba(255, 80, 130, ${0.22 * pulse})`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Tangled dark briar core
    ctx.strokeStyle = th.brambleMid;
    ctx.lineWidth = Math.max(2.6, ts * 0.085);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + ts * 0.14, py + ts * 0.82);
    ctx.bezierCurveTo(px + ts * 0.25, py + ts * 0.2, px + ts * 0.75, py + ts * 0.8, px + ts * 0.86, py + ts * 0.18);
    ctx.moveTo(px + ts * 0.16, py + ts * 0.22);
    ctx.bezierCurveTo(px + ts * 0.45, py + ts * 0.75, px + ts * 0.55, py + ts * 0.25, px + ts * 0.84, py + ts * 0.8);
    ctx.stroke();

    // Sharp glowing rose thorns pointing outward
    ctx.fillStyle = th.brambleThorn;
    const spikes = 8;
    for (let i = 0; i < spikes; i++) {
      const ang = (i * Math.PI * 2) / spikes + 0.2;
      const rIn = ts * 0.18;
      const rOut = ts * 0.43;
      const perp = ang + Math.PI / 2;
      const w = ts * 0.065;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
      ctx.lineTo(cx + Math.cos(ang) * rIn + Math.cos(perp) * w, cy + Math.sin(ang) * rIn + Math.sin(perp) * w);
      ctx.lineTo(cx + Math.cos(ang) * rIn - Math.cos(perp) * w, cy + Math.sin(ang) * rIn - Math.sin(perp) * w);
      ctx.closePath();
      ctx.fill();
    }

    // Center knot
    ctx.fillStyle = th.brambleDark;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * The hollow-tree burrow: a knotted bark ring with a mossy crown. Asleep it is a dark
   * knot-hole counting the strays still out in the woods; once everyone is aboard the
   * hollow warms to gold and fireflies spiral in to circle the doorway.
   */
  _drawExit(ctx, now) {
    const { level, state, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    if (!level.exit) return;
    const cx = ox + (level.exit.x + 0.5) * ts;
    const cy = oy + (level.exit.y + 0.5) * ts;
    const open = this.unlockT;
    const R = ts * 0.47;
    const breathe = 0.5 + 0.5 * Math.sin(now * 0.0032);

    ctx.save();

    if (open > 0.01) {
      // Warm halo spilling out of the hollow
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = open * (0.42 + 0.16 * breathe);
      this._blob(ctx, th.exitGlow, cx, cy, R * (2.7 + 0.25 * breathe));

      // Slow rotating light shafts
      // (radial fade, so each shaft melts away instead of ending in a hard edge)
      const [sr, sg, sb] = hexToRgb(th.exitCore);
      const shaft = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.2);
      shaft.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.16)`);
      shaft.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
      ctx.globalAlpha = open;
      ctx.fillStyle = shaft;
      const spin = this.reducedMotion ? 0 : now * 0.00035;
      for (let i = 0; i < 6; i++) {
        const a = spin + (i * TAU) / 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R * 2.2, a - 0.13, a + 0.13);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      this._drawExitFireflies(ctx, now, cx, cy, R, open, false);
    }

    // Knobbly bark ring (the cut face of a hollow trunk)
    const bark = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R * 1.05);
    bark.addColorStop(0, BARK.light);
    bark.addColorStop(0.6, BARK.mid);
    bark.addColorStop(1, BARK.dark);
    ctx.fillStyle = bark;
    ctx.beginPath();
    const lobes = 28;
    for (let i = 0; i <= lobes; i++) {
      const a = (i / lobes) * TAU;
      const rr = R * (1 + 0.035 * Math.sin(a * 7 + 1.3) + 0.02 * Math.sin(a * 13));
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = Math.max(1, ts * 0.025);
    ctx.stroke();

    // Bark ridges radiating across the ring
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.55)';
    ctx.lineWidth = Math.max(1, ts * 0.028);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.2 * Math.sin(i * 2.7);
      const r0 = R * (0.74 + 0.05 * Math.sin(i * 1.9));
      const r1 = R * (0.93 + 0.03 * Math.sin(i * 3.1));
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a + 0.05) * r1, cy + Math.sin(a + 0.05) * r1);
    }
    ctx.stroke();

    // Pale inner lip, lit from inside once the burrow is open
    const rHole = R * 0.62;
    ctx.lineWidth = Math.max(1.5, ts * 0.05);
    ctx.strokeStyle = BARK.lip;
    ctx.beginPath();
    ctx.arc(cx, cy, rHole + ctx.lineWidth * 0.4, 0, TAU);
    ctx.stroke();
    if (open > 0.01) {
      ctx.globalAlpha = open;
      ctx.strokeStyle = th.exitGlow;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // The hollow itself
    const dark = ctx.createRadialGradient(cx, cy + rHole * 0.25, rHole * 0.1, cx, cy, rHole);
    dark.addColorStop(0, '#070504');
    dark.addColorStop(1, '#1d130e');
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(cx, cy, rHole, 0, TAU);
    ctx.fill();

    if (open > 0.01) {
      ctx.globalAlpha = open;
      const warm = ctx.createRadialGradient(cx, cy, 1, cx, cy, rHole);
      warm.addColorStop(0, th.exitCore);
      warm.addColorStop(0.55, th.exitGlow);
      warm.addColorStop(1, '#5a3610');
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(cx, cy, rHole, 0, TAU);
      ctx.fill();

      // Swirling light inside
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = Math.max(1.5, ts * 0.04);
      const a0 = this.reducedMotion ? 0.6 : now * 0.003;
      for (let i = 0; i < 3; i++) {
        const ang = a0 + (i * TAU) / 3;
        ctx.beginPath();
        ctx.arc(cx, cy, rHole * (0.42 + i * 0.16), ang, ang + 1.0);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (open < 0.99) {
      // Asleep: how many strays are still out there
      ctx.globalAlpha = 1 - open;
      ctx.fillStyle = 'rgba(235, 225, 210, 0.86)';
      ctx.font = `700 ${Math.round(ts * 0.34)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.max(1, state.strays.length)), cx, cy + 1);
      ctx.globalAlpha = 1;
    }

    // Mossy crown growing over the top of the ring, with a tiny sprig
    ctx.lineCap = 'round';
    ctx.strokeStyle = th.mossDark;
    ctx.lineWidth = ts * 0.1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.98, Math.PI * 1.16, Math.PI * 1.74);
    ctx.stroke();
    ctx.strokeStyle = th.mossMid;
    ctx.lineWidth = ts * 0.06;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.0, Math.PI * 1.19, Math.PI * 1.71);
    ctx.stroke();
    ctx.strokeStyle = th.mossBright;
    ctx.lineWidth = ts * 0.028;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.035, Math.PI * 1.26, Math.PI * 1.62);
    ctx.stroke();
    const sway = this.reducedMotion ? 0 : Math.sin(now * 0.0022) * ts * 0.02;
    const sx = cx + Math.cos(Math.PI * 1.36) * R * 1.04;
    const sy = cy + Math.sin(Math.PI * 1.36) * R * 1.04;
    ctx.lineWidth = Math.max(1.2, ts * 0.03);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx - ts * 0.02 + sway, sy - ts * 0.09, sx - ts * 0.05 + sway * 1.6, sy - ts * 0.16);
    ctx.stroke();
    ctx.fillStyle = th.mossBright;
    ctx.beginPath();
    ctx.ellipse(sx - ts * 0.05 + sway * 1.6, sy - ts * 0.17, ts * 0.045, ts * 0.028, -0.7, 0, TAU);
    ctx.fill();

    if (open > 0.01) this._drawExitFireflies(ctx, now, cx, cy, R, open, true);
    ctx.restore();
  }

  /** Fireflies orbiting the open burrow; half pass behind the trunk, half in front. */
  _drawExitFireflies(ctx, now, cx, cy, R, open, front) {
    const th = this.theme;
    const count = 8;
    const t = this.reducedMotion ? 0 : now;
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < count; k++) {
      const speed = 0.0011 + (k % 3) * 0.00028;
      const base = t * speed * (k % 2 === 0 ? 1 : -1) + k * 2.399;
      // They spiral in from further out as the burrow wakes.
      const reach = R * (1.35 + 0.4 * Math.sin(t * 0.0009 + k * 1.7)) * (1 + (1 - open) * 1.6);
      const color = k % 3 === 0 ? th.exitCore : k % 2 === 0 ? th.exitGlow : th.fireflyA;
      for (let trail = 3; trail >= 0; trail--) {
        const a = base - trail * 0.16 * (k % 2 === 0 ? 1 : -1);
        if ((Math.sin(a) > 0) !== front) continue;
        const x = cx + Math.cos(a) * reach;
        const y = cy + Math.sin(a) * reach * 0.62 + Math.sin(t * 0.003 + k) * R * 0.08;
        const fade = (1 - trail / 4) * open;
        ctx.globalAlpha = fade * (trail === 0 ? 0.95 : 0.4);
        this._blob(ctx, color, x, y, R * (trail === 0 ? 0.3 : 0.2 - trail * 0.03));
        if (trail === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1, R * 0.045), 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /** Soft markers on the tiles the lead shrew can step onto; the one under the pointer lights up. */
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
    const { state, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    const head = state.train[0];
    for (let i = 0; i < state.strays.length; i++) {
      const s = state.strays[i];
      // A stray stirs when the caravan pulls up alongside
      const awake = state.status === 'playing' && Math.abs(s.x - head.x) + Math.abs(s.y - head.y) === 1;
      const bob = this.reducedMotion ? 0 : Math.sin(now * 0.0035 + i * 1.7) * (ts * 0.045);
      const breath = 1 + (this.reducedMotion ? 0 : Math.sin(now * 0.0028 + i * 2.1) * 0.035);
      const cx = ox + (s.x + 0.5) * ts;
      const cy = oy + (s.y + 0.52) * ts + bob;

      ctx.save();
      // Soft bioluminescent perch glow so stray shrews are unmistakable & show they offer support!
      ctx.globalAlpha = awake ? 0.5 : 0.34;
      this._blob(ctx, th.fireflyA, cx, cy, ts * 0.62);
      ctx.globalAlpha = 1;

      // Tiny mossy cushion beneath the curled-up baby shrew
      ctx.fillStyle = th.mossMid;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.24, ts * 0.31, ts * 0.1, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.mossBright;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.22, ts * 0.24, ts * 0.055, 0, 0, TAU);
      ctx.fill();

      // Little tail curled round the front
      ctx.strokeStyle = TAIL_PINK;
      ctx.lineWidth = Math.max(1.6, ts * 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - ts * 0.24, cy + ts * 0.1);
      ctx.quadraticCurveTo(cx - ts * 0.3, cy + ts * 0.26, cx - ts * 0.06, cy + ts * 0.22);
      ctx.stroke();

      // Curled-up baby shrew body (breathing softly)
      ctx.fillStyle = '#8b7364';
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.05, ts * 0.26, ts * 0.21 * breath, 0, 0, TAU);
      ctx.fill();

      // Soft warm cream belly spot
      ctx.fillStyle = '#c9b3a1';
      ctx.beginPath();
      ctx.ellipse(cx + ts * 0.04, cy + ts * 0.1, ts * 0.14, ts * 0.1, 0, 0, TAU);
      ctx.fill();

      // Cute little ear (perks up when awake)
      const earY = cy - ts * (awake ? 0.14 : 0.11);
      ctx.fillStyle = '#6f594c';
      ctx.beginPath();
      ctx.arc(cx - ts * 0.12, earY, ts * 0.085, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e5a3a8';
      ctx.beginPath();
      ctx.arc(cx - ts * 0.12, earY, ts * 0.045, 0, TAU);
      ctx.fill();

      // Pointed snoot + pink nose
      ctx.fillStyle = '#8b7364';
      ctx.beginPath();
      ctx.moveTo(cx + ts * 0.14, cy - ts * 0.03);
      ctx.lineTo(cx + ts * 0.34, cy + ts * 0.04);
      ctx.lineTo(cx + ts * 0.15, cy + ts * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff9eb5';
      ctx.beginPath();
      ctx.arc(cx + ts * 0.34, cy + ts * 0.04, ts * 0.045, 0, TAU);
      ctx.fill();

      if (awake) {
        // Bright hopeful eye
        ctx.fillStyle = '#18100d';
        ctx.beginPath();
        ctx.arc(cx + ts * 0.09, cy + ts * 0.0, ts * 0.055, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + ts * 0.105, cy - ts * 0.018, ts * 0.022, 0, TAU);
        ctx.fill();
        // A little twinkle of excitement
        const tw = 0.6 + 0.4 * Math.sin(now * 0.012 + i);
        ctx.translate(cx + ts * 0.26, cy - ts * 0.26);
        ctx.rotate(now * 0.002);
        ctx.globalAlpha = tw;
        ctx.fillStyle = th.fireflyA;
        starPath(ctx, ts * 0.09 * tw);
        ctx.fill();
      } else {
        // Sleeping happy curved eye
        ctx.strokeStyle = '#1b1412';
        ctx.lineWidth = Math.max(1.5, ts * 0.04);
        ctx.beginPath();
        ctx.arc(cx + ts * 0.09, cy + ts * 0.02, ts * 0.05, 0.15, Math.PI - 0.15);
        ctx.stroke();

        // Tiny floating Zzz mote
        const zPhase = (now * 0.0014 + i * 0.7) % 1;
        ctx.globalAlpha = Math.sin(zPhase * Math.PI) * 0.85;
        ctx.fillStyle = th.fireflyA;
        ctx.font = `700 ${Math.round(ts * 0.22)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('z', cx + ts * 0.22 + zPhase * ts * 0.12, cy - ts * 0.16 - zPhase * ts * 0.22);
      }

      ctx.restore();
    }
  }

  _drawStones(ctx, now) {
    const { state, prevState, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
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
      const px = ox + gx * ts + ts * 0.06;
      const py = oy + gy * ts + ts * 0.06;
      const w = ts * 0.88;
      const h = ts * 0.88;
      const r = ts * 0.2;

      ctx.save();
      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      roundRectPath(ctx, px + 2, py + 4, w, h, r, r, r, r);
      ctx.fill();

      // Boulder body
      roundRectPath(ctx, px, py, w, h, r, r, r, r);
      const grad = ctx.createLinearGradient(px, py, px + w, py + h);
      grad.addColorStop(0, th.stoneLight);
      grad.addColorStop(0.55, th.stoneMid);
      grad.addColorStop(1, th.stoneDark);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Mossy cap on top of stone
      roundRectPath(ctx, px + w * 0.12, py, w * 0.76, h * 0.2, r * 0.5, r * 0.5, 4, 4);
      ctx.fillStyle = th.mossMid;
      ctx.fill();

      // Subtle pushable chevron/carved stone mark so players immediately recognize it's movable
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = Math.max(1.5, ts * 0.04);
      ctx.lineCap = 'round';
      const cx = px + w * 0.5;
      const cy = py + h * 0.56;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.14, cy);
      ctx.lineTo(cx + w * 0.14, cy);
      ctx.moveTo(cx - w * 0.08, cy - h * 0.08);
      ctx.lineTo(cx - w * 0.16, cy);
      ctx.lineTo(cx - w * 0.08, cy + h * 0.08);
      ctx.moveTo(cx + w * 0.08, cy - h * 0.08);
      ctx.lineTo(cx + w * 0.16, cy);
      ctx.lineTo(cx + w * 0.08, cy + h * 0.08);
      ctx.stroke();

      ctx.restore();
    }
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

    // Resolve every shrew's screen position, heading and size first, so the tails can join them.
    const segs = [];
    let prevAng = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      let ang;
      if (i === 0) {
        const v = DIRS[state.facing] || DIRS.right;
        ang = Math.atan2(v.dy, v.dx);
      } else {
        const dx = pts[i - 1].x - p.x;
        const dy = pts[i - 1].y - p.y;
        ang = Math.abs(dx) + Math.abs(dy) < 0.001 ? prevAng : Math.atan2(dy, dx);
      }
      prevAng = ang;

      let x = ox + (p.x + 0.5) * ts;
      let y = oy + (p.y + 0.52) * ts - p.hop * ts * 0.065 + lb * ts * 0.04 + sink * ts * 0.35;
      if (bumpV) {
        const k = i === 0 ? 1 : 0.35;
        x += bumpV.dx * bumpAmt * k;
        y += bumpV.dy * bumpAmt * k;
      }
      let scale = i === 0 ? 1.0 : Math.max(0.82, 0.94 - i * 0.025);
      // The newest recruit pops into place at the back of the line
      if (i === n - 1 && this.recruitPulse > 0 && !calm) {
        scale *= easeOutBack(clamp01((1 - this.recruitPulse) * 2.2));
      }
      // Home at last: one by one they hop into the burrow
      if (won && this.winStart > 0 && exit) {
        const wt = easeInQuad(clamp01((now - this.winStart - i * 70) / 240));
        x = lerp(x, exit.x, wt);
        y = lerp(y, exit.y, wt);
        scale *= 1 - wt;
      }
      segs.push({ x, y, ang, scale, falling: p.falling });
    }

    ctx.save();
    if (sink > 0) ctx.globalAlpha = 1 - sink * 0.5;

    // 1. Tail-holding links: each shrew grips the tail of the one ahead in its mouth.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < n - 1; i++) {
      const a = segs[i];
      const b = segs[i + 1];
      if (a.scale < 0.05 || b.scale < 0.05) continue;
      const rx = a.x - Math.cos(a.ang) * ts * 0.27 * a.scale;
      const ry = a.y - Math.sin(a.ang) * ts * 0.27 * a.scale;
      const mx = b.x + Math.cos(b.ang) * ts * 0.4 * b.scale;
      const my = b.y + Math.sin(b.ang) * ts * 0.4 * b.scale + ts * 0.02;
      const len = Math.hypot(mx - rx, my - ry) || 1;
      const nx = -(my - ry) / len;
      const ny = (mx - rx) / len;
      const sway = calm ? ts * 0.03 : Math.sin(now * 0.006 + i * 1.3) * ts * 0.045 + ts * 0.02;
      const qx = (rx + mx) / 2 + nx * sway;
      const qy = (ry + my) / 2 + ny * sway;

      ctx.strokeStyle = 'rgba(40, 20, 24, 0.4)';
      ctx.lineWidth = Math.max(3.5, ts * 0.105) * a.scale;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(qx, qy, mx, my);
      ctx.stroke();
      ctx.strokeStyle = TAIL_PINK;
      ctx.lineWidth = Math.max(2.4, ts * 0.07) * a.scale;
      ctx.stroke();
    }

    // 2. Draw each shrew from tail to head so the lead shrew layers cleanly on top
    for (let i = n - 1; i >= 0; i--) {
      const seg = segs[i];
      if (seg.scale < 0.03) continue;
      const isHead = i === 0;
      const dangling = !dead && !won && Boolean(this.dangling[i]);

      ctx.save();
      ctx.translate(seg.x, seg.y);

      // Soft contact shadow under shrews that actually have something beneath them
      if (!dangling && !dead && !seg.falling && !(won && this.winStart > 0)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.beginPath();
        ctx.ellipse(0, ts * 0.4, ts * 0.3 * seg.scale, ts * 0.065, 0, 0, TAU);
        ctx.fill();
      }

      // Free tail on the very last shrew, wagging
      if (i === n - 1) {
        const tailAng = seg.ang + Math.PI;
        const wag = calm ? 0.15 : Math.sin(now * 0.008) * (dangling ? 0.5 : 0.25);
        ctx.strokeStyle = TAIL_PINK;
        ctx.lineWidth = Math.max(2.2, ts * 0.065) * seg.scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.cos(tailAng) * ts * 0.22 * seg.scale, Math.sin(tailAng) * ts * 0.22 * seg.scale);
        ctx.quadraticCurveTo(
          Math.cos(tailAng + wag) * ts * 0.38 * seg.scale,
          Math.sin(tailAng + wag) * ts * 0.38 * seg.scale,
          Math.cos(tailAng + wag * 1.6) * ts * 0.5 * seg.scale,
          Math.sin(tailAng + wag * 1.6) * ts * 0.5 * seg.scale
        );
        ctx.stroke();
      }

      // Dangling over thin air: a nervous wobble (the leader most of all)
      const wobble = dangling && !calm
        ? Math.sin(now * 0.013 + i * 1.9) * (isHead ? 0.13 : 0.09)
        : 0;
      ctx.rotate(seg.ang + wobble + wiggle * (i % 2 === 0 ? 1 : -1));

      // Breathing, landing squash, and a little stretch while falling
      const breath = calm ? 0 : Math.sin(now * 0.004 + i * 0.9) * 0.022;
      const stretch = seg.falling ? 0.07 : 0;
      ctx.scale(
        seg.scale * (1 + lb * 0.1 - stretch * 0.6),
        seg.scale * (1 - lb * 0.14 + breath + stretch)
      );

      // Flip vertically when facing left so ears stay upright!
      if (Math.abs(seg.ang) > Math.PI * 0.55) ctx.scale(1, -1);

      let mood = 'calm';
      if (dead) mood = 'dizzy';
      else if (won || this.recruitPulse > 0.3) mood = 'happy';
      else if (dangling) mood = 'wide';
      this._drawShrew(ctx, ts, i, now, isHead, mood, dangling);

      ctx.restore();
    }

    // Bramble sting / mist chill: a brief tinted flash over the leader
    if (dead && this.oopsFlash > 0 && segs.length > 0) {
      ctx.globalAlpha = this.oopsFlash * 0.5;
      const tint = state.status === 'bramble' ? this.theme.brambleThorn : this.theme.abyssMist;
      this._blob(ctx, tint, segs[0].x, segs[0].y, ts * 0.9);
    }
    ctx.restore();
  }

  /** One shrew in local space: centred on the origin, nose pointing along +x. */
  _drawShrew(ctx, ts, index, now, isHead, mood, dangling) {
    const calm = this.reducedMotion;

    // Velvety body (rich cocoa on the leader, warm taupe on followers)
    const fur = ctx.createRadialGradient(-ts * 0.05, -ts * 0.12, ts * 0.05, 0, 0, ts * 0.42);
    if (isHead) {
      fur.addColorStop(0, '#967c6b');
      fur.addColorStop(0.65, '#6b5547');
      fur.addColorStop(1, '#47362d');
    } else {
      fur.addColorStop(0, '#a38978');
      fur.addColorStop(0.65, '#786153');
      fur.addColorStop(1, '#524036');
    }

    // Tiny paws (paddling at the air when there is nothing underfoot)
    const paddle = dangling && !calm ? Math.sin(now * 0.022 + index) * ts * 0.05 : 0;
    ctx.fillStyle = TAIL_PINK;
    ctx.beginPath();
    ctx.ellipse(ts * 0.12 + paddle, ts * 0.25, ts * 0.075, ts * 0.045, 0, 0, TAU);
    ctx.ellipse(-ts * 0.14 - paddle, ts * 0.25, ts * 0.075, ts * 0.045, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(0, 0, ts * 0.37, ts * 0.28, 0, 0, TAU);
    ctx.fill();

    // Soft warm cream belly highlight
    ctx.fillStyle = '#c8b2a0';
    ctx.beginPath();
    ctx.ellipse(ts * 0.02, ts * 0.13, ts * 0.22, ts * 0.11, 0, 0, TAU);
    ctx.fill();

    // Little round velvety ear, with the occasional flick
    const flick = calm ? 0 : Math.pow(Math.max(0, Math.sin(now * 0.0011 + index * 2.3)), 24);
    const earX = -ts * 0.08 - flick * ts * 0.025;
    const earY = -ts * 0.22 - flick * ts * 0.03;
    ctx.fillStyle = '#5e493d';
    ctx.beginPath();
    ctx.arc(earX, earY, ts * 0.105, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e5a3a8';
    ctx.beginPath();
    ctx.arc(earX, earY, ts * 0.058, 0, TAU);
    ctx.fill();

    // Pointed snout + pink nose that twitches in little bursts of sniffing
    const sniff = calm ? 0 : Math.pow(Math.max(0, Math.sin(now * 0.0013 + index * 1.7)), 6);
    const twitch = Math.sin(now * 0.032) * ts * 0.022 * (isHead ? 0.35 + sniff : sniff * 0.7);
    const tipX = ts * (isHead ? 0.52 : 0.45);
    const tipY = ts * 0.02 + (calm ? 0 : twitch);
    ctx.fillStyle = isHead ? '#755e4f' : '#806859';
    ctx.beginPath();
    ctx.moveTo(ts * 0.22, -ts * (isHead ? 0.14 : 0.115));
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(ts * 0.22, ts * (isHead ? 0.16 : 0.135));
    ctx.closePath();
    ctx.fill();

    if (isHead) {
      // Whiskers quiver along with the nose
      ctx.strokeStyle = 'rgba(240, 225, 215, 0.55)';
      ctx.lineWidth = Math.max(1, ts * 0.022);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ts * 0.34, ts * 0.02);
      ctx.lineTo(ts * 0.44, -ts * 0.11 + twitch * 1.4);
      ctx.moveTo(ts * 0.34, ts * 0.05);
      ctx.lineTo(ts * 0.44, ts * 0.15 - twitch * 1.4);
      ctx.stroke();
    }

    ctx.fillStyle = '#ff9bb3';
    ctx.beginPath();
    ctx.arc(tipX, tipY, ts * (isHead ? 0.055 : 0.042), 0, TAU);
    ctx.fill();

    // Rosy cheek
    ctx.fillStyle = 'rgba(255, 150, 170, 0.26)';
    ctx.beginPath();
    ctx.ellipse(ts * 0.2, ts * 0.06, ts * 0.06, ts * 0.04, 0, 0, TAU);
    ctx.fill();

    // Expressive eye: blinks on its own rhythm, wide when dangling, dizzy on an oops, ^ when delighted
    const eyeX = ts * (isHead ? 0.15 : 0.14);
    const eyeY = -ts * (isHead ? 0.06 : 0.05);
    const eyeR = ts * (isHead ? 0.075 : 0.054);
    const ink = '#160f0c';
    ctx.lineCap = 'round';

    if (mood === 'dizzy') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.6, ts * 0.042);
      const er = eyeR * 0.85;
      ctx.beginPath();
      ctx.moveTo(eyeX - er, eyeY - er);
      ctx.lineTo(eyeX + er, eyeY + er);
      ctx.moveTo(eyeX + er, eyeY - er);
      ctx.lineTo(eyeX - er, eyeY + er);
      ctx.stroke();
      return;
    }
    if (mood === 'happy') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.6, ts * 0.042);
      ctx.beginPath();
      ctx.arc(eyeX, eyeY + eyeR * 0.5, eyeR, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      return;
    }

    const period = 3400 + index * 410;
    const phase = ((now + index * 977) % period) / period;
    const closed = mood === 'wide' || calm || phase < 0.955 ? 0 : Math.sin(Math.PI * (phase - 0.955) / 0.045);

    if (mood === 'wide') {
      const r = eyeR * 1.28;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(eyeX + ts * 0.015, eyeY + ts * 0.012, r * 0.55, 0, TAU);
      ctx.fill();
      if (isHead) {
        // A bead of worry
        const drip = calm ? 0.4 : (now * 0.0012) % 1;
        ctx.fillStyle = 'rgba(190, 235, 255, 0.85)';
        ctx.globalAlpha *= Math.sin(Math.PI * drip);
        ctx.beginPath();
        ctx.ellipse(-ts * 0.02, -ts * 0.3 - drip * ts * 0.08, ts * 0.028, ts * 0.045, 0, 0, TAU);
        ctx.fill();
      }
      return;
    }

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, eyeR, Math.max(eyeR * 0.14, eyeR * (1 - closed)), 0, 0, TAU);
    ctx.fill();
    if (closed < 0.5) {
      // Bright catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeX + eyeR * 0.3, eyeY - eyeR * 0.3, eyeR * 0.32, 0, TAU);
      ctx.fill();
    }
  }

  /**
   * The board has no floor. A luminous bank of mist rolls along its bottom edge, with a
   * faint thorn-coloured glow beneath, so the drop reads as danger at a glance —
   * and anything that falls is visibly swallowed by it.
   */
  _drawAbyssMist(ctx, now) {
    const { level, tileSize: ts, originX: ox, originY: oy, theme: th } = this;
    const bw = level.width * ts;
    const y0 = oy + level.height * ts;
    const t = this.reducedMotion ? 0 : now;
    const left = ox - 8;
    const width = bw + 16;

    ctx.save();

    // The dark of the drop itself, deepening through the last row and on below
    const depth = ctx.createLinearGradient(0, y0 - ts * 0.6, 0, y0 + ts * 0.9);
    depth.addColorStop(0, 'rgba(0, 0, 0, 0)');
    depth.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
    depth.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = depth;
    ctx.fillRect(left, y0 - ts * 0.6, width, ts * 1.5);

    ctx.globalCompositeOperation = 'lighter';

    // Danger under-glow: a thorn-coloured seam pulsing beneath the fog
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.0021);
    ctx.globalAlpha = 0.3 + 0.16 * pulse;
    this._blob(ctx, th.brambleThorn, ox + bw / 2, y0 + ts * 0.26, bw * 0.6, ts * 0.3);

    // Rolling fog bank: three layers drifting at different speeds. Puffs fade out
    // toward both ends so the bank feathers past the board instead of being cut off.
    const spacing = ts * 0.7;
    const span = bw + ts * 1.4;
    const count = Math.ceil(span / spacing);
    for (let layer = 0; layer < 3; layer++) {
      const drift = t * [0.011, -0.007, 0.004][layer];
      const yOff = ts * [0.02, 0.2, 0.42][layer];
      const strength = [0.26, 0.2, 0.13][layer];
      for (let k = 0; k < count; k++) {
        const raw = (((k * spacing + drift + layer * spacing * 0.37) % span) + span) % span;
        const x = ox - ts * 0.7 + raw;
        const edge = Math.min(1, Math.min(raw, span - raw) / (ts * 1.3));
        const bobY = Math.sin(t * 0.0009 + k * 1.7 + layer * 2.1) * ts * 0.06;
        const rx = ts * (1.0 + 0.3 * Math.sin(k * 2.3 + layer));
        const ry = ts * (0.36 + 0.09 * Math.sin(k * 1.1 + layer * 3));
        ctx.globalAlpha = edge * strength * (0.8 + 0.2 * Math.sin(t * 0.0013 + k));
        this._blob(ctx, th.abyssMist, x, y0 + yOff + bobY, rx, ry);
      }
    }

    // A crisp bright lip right on the edge, so the line of the drop is unmistakable
    ctx.globalAlpha = 0.5 + 0.14 * pulse;
    this._blob(ctx, th.abyssMist, ox + bw / 2, y0 + 1, bw * 0.56, Math.max(3, ts * 0.085));

    // Wisps lifting off the fog
    for (let k = 0; k < 10; k++) {
      const p = (t * 0.00016 * (1 + (k % 3) * 0.35) + k * 0.37) % 1;
      const fx = (k * 0.618 + 0.13) % 1;
      const x = ox + fx * bw + Math.sin(p * 6 + k) * ts * 0.12;
      const y = y0 + ts * 0.08 - p * ts * 0.8;
      ctx.globalAlpha = Math.sin(Math.PI * p) * 0.5;
      this._blob(ctx, th.abyssMist, x, y, ts * (0.08 + 0.05 * (k % 3)));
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
        ctx.font = `800 ${Math.round(p.size)}px system-ui, -apple-system, sans-serif`;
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
