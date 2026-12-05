// Pure Web Gamepad API controller module for Shrew Train.
// Standard W3C Gamepad mapping: https://w3c.github.io/gamepad/#remapping

export const BUTTONS = Object.freeze({
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
});

export const DEFAULT_CONFIG = Object.freeze({
  // Stick must cross `deadzone` to engage, then fall below `releaseZone` to let go,
  // so a thumb resting near the edge of the deadzone never chatters.
  deadzone: 0.5,
  releaseZone: 0.3,
  // While a direction is held, the other axis must beat it by this factor to take over.
  axisBias: 1.35,
  repeatDelayMs: 260,
  repeatIntervalMs: 135,
  undoRepeatDelayMs: 360,
  undoRepeatIntervalMs: 110,
});

const DPAD_DIRS = Object.freeze([
  ['up', BUTTONS.DPAD_UP],
  ['down', BUTTONS.DPAD_DOWN],
  ['left', BUTTONS.DPAD_LEFT],
  ['right', BUTTONS.DPAD_RIGHT],
]);

export function isButtonPressed(gamepad, index, threshold = 0.5) {
  if (!gamepad || !gamepad.buttons) return false;
  const btn = gamepad.buttons[index];
  if (btn == null) return false;
  if (typeof btn === 'number') return btn >= threshold;
  return Boolean(btn.pressed) || (typeof btn.value === 'number' && btn.value >= threshold);
}

/**
 * Resolve the pad's D-pad / left stick into a single cardinal direction (or null).
 * Pass the currently `held` direction to get sticky, chatter-free behaviour:
 * a held D-pad direction survives a rolled diagonal, and a held stick direction
 * uses the smaller release zone and resists drifting onto the other axis.
 */
export function readCardinalDirection(gamepad, deadzone = DEFAULT_CONFIG.deadzone, held = null, opts = {}) {
  if (!gamepad) return null;
  const releaseZone = opts.releaseZone ?? Math.min(deadzone, DEFAULT_CONFIG.releaseZone);
  const axisBias = opts.axisBias ?? DEFAULT_CONFIG.axisBias;

  let dpad = null;
  for (const [dir, idx] of DPAD_DIRS) {
    if (!isButtonPressed(gamepad, idx)) continue;
    if (dir === held) return dir;
    if (!dpad) dpad = dir;
  }
  if (dpad) return dpad;

  if (gamepad.axes && gamepad.axes.length >= 2) {
    const ax = Number(gamepad.axes[0]) || 0;
    const ay = Number(gamepad.axes[1]) || 0;
    const heldIsStickDir = held === 'left' || held === 'right' || held === 'up' || held === 'down';
    const zone = heldIsStickDir ? releaseZone : deadzone;
    if (Math.hypot(ax, ay) >= zone) {
      const absX = Math.abs(ax);
      const absY = Math.abs(ay);
      const horiz = ax > 0 ? 'right' : 'left';
      const vert = ay > 0 ? 'down' : 'up';
      if (held === horiz && absY < absX * axisBias) return horiz;
      if (held === vert && absX < absY * axisBias) return vert;
      if (heldIsStickDir && Math.hypot(ax, ay) < deadzone) return null;
      return absX >= absY ? horiz : vert;
    }
  }
  return null;
}

/**
 * Polls the active gamepad and reports semantic actions.
 *
 * Handlers (all optional):
 *   onMove(dir)   → return false to stop auto-repeat until the direction is released
 *   onUndo()      → B / LB, hold to rewind; return false to stop repeating
 *   onCancel()    → B is offered here first; return true to consume it (e.g. closing a dialog)
 *   onConfirm()   → A
 *   onReset()     → Y / RB
 *   onHint()      → X
 *   onMenu()      → Start
 *   onHelp()      → Back / Select
 *   onActivity()  → any fresh input (used to switch the UI into controller-focus mode)
 */
export class GamepadController {
  constructor(handlers = {}, config = {}) {
    this.handlers = handlers;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this._raf = null;
    this._started = false;
    this._prevButtons = new Map();
    this._heldDir = null;
    this._heldSince = 0;
    this._lastRepeat = 0;
    this._repeatBlocked = false;
    this._undoHeld = false;
    this._undoSince = 0;
    this._undoLast = 0;
    this._undoBlocked = false;
    this._connected = false;
    this._primed = false;
    this._padIndex = -1;
    this._onConnect = () => this._wake();
  }

  start() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (this._started) return;
    this._started = true;
    // The poll loop only runs while a pad is attached, so pad-less players pay nothing.
    window.addEventListener('gamepadconnected', this._onConnect);
    this._wake();
  }

  stop() {
    if (typeof window === 'undefined') return;
    this._started = false;
    window.removeEventListener('gamepadconnected', this._onConnect);
    this._sleep();
  }

  /** Short rumble on pads that support it; silently ignored elsewhere. */
  rumble(durationMs = 80, strength = 0.5) {
    const gp = this._getActiveGamepad();
    const act = gp && gp.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return;
    try {
      const p = act.playEffect('dual-rumble', {
        duration: durationMs,
        strongMagnitude: Math.min(1, strength * 0.7),
        weakMagnitude: Math.min(1, strength),
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // unsupported effect type
    }
  }

  _wake() {
    if (!this._started || this._raf) return;
    if (!this._getActiveGamepad()) return;
    const tick = (now) => {
      this._raf = null;
      this._poll(now);
      if (this._started && this._connected) this._raf = window.requestAnimationFrame(tick);
    };
    this._raf = window.requestAnimationFrame(tick);
  }

  _sleep() {
    if (this._raf && typeof window !== 'undefined') window.cancelAnimationFrame(this._raf);
    this._raf = null;
    this._resetHeld();
  }

  _resetHeld() {
    this._prevButtons.clear();
    this._heldDir = null;
    this._repeatBlocked = false;
    this._undoHeld = false;
    this._undoBlocked = false;
    this._primed = false;
  }

  _getActiveGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    let pads = null;
    try {
      pads = navigator.getGamepads();
    } catch {
      return null; // blocked by permissions policy
    }
    if (!pads) return null;
    // Stay with the pad we were already reading; otherwise prefer a standard-mapped one.
    const current = this._padIndex >= 0 ? pads[this._padIndex] : null;
    if (current && current.connected) return current;
    let fallback = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      if (p.mapping === 'standard') {
        this._padIndex = i;
        return p;
      }
      if (!fallback) fallback = p;
    }
    this._padIndex = fallback ? fallback.index : -1;
    return fallback;
  }

  _justPressed(gp, idx) {
    const cur = isButtonPressed(gp, idx);
    const prev = this._prevButtons.get(idx) || false;
    this._prevButtons.set(idx, cur);
    return cur && !prev;
  }

  _call(name, ...args) {
    const fn = this.handlers[name];
    return typeof fn === 'function' ? fn(...args) : undefined;
  }

  _poll(now) {
    const gp = this._getActiveGamepad();
    if (!gp) {
      this._connected = false;
      this._padIndex = -1;
      this._resetHeld();
      return;
    }
    this._connected = true;

    // Ignore input while the tab is in the background, and forget anything held.
    if (typeof document !== 'undefined' && (document.hidden || (document.hasFocus && !document.hasFocus()))) {
      this._resetHeld();
      return;
    }

    // First frame after (re)connecting: record what is already held without acting on it,
    // so the press that woke the pad doesn't also undo a move or close a dialog.
    if (!this._primed) {
      this._primed = true;
      for (const idx of Object.values(BUTTONS)) this._prevButtons.set(idx, isButtonPressed(gp, idx));
      this._heldDir = readCardinalDirection(gp, this.config.deadzone, null, this.config);
      this._repeatBlocked = true;
      this._undoBlocked = true;
      this._undoHeld = isButtonPressed(gp, BUTTONS.B) || isButtonPressed(gp, BUTTONS.LB);
      return;
    }

    // Directional input with clean, sticky auto-repeat
    const dir = readCardinalDirection(gp, this.config.deadzone, this._heldDir, this.config);
    if (dir !== this._heldDir) {
      this._heldDir = dir;
      this._heldSince = now;
      this._lastRepeat = now;
      this._repeatBlocked = false;
      if (dir) {
        this._call('onActivity');
        if (this._call('onMove', dir) === false) this._repeatBlocked = true;
      }
    } else if (dir && !this._repeatBlocked) {
      if (now - this._heldSince >= this.config.repeatDelayMs &&
          now - this._lastRepeat >= this.config.repeatIntervalMs) {
        this._lastRepeat = now;
        if (this._call('onMove', dir) === false) this._repeatBlocked = true;
      }
    }

    // B / LB: cancel a dialog, otherwise undo — and keep rewinding while held.
    const bPressed = this._justPressed(gp, BUTTONS.B);
    const lbPressed = this._justPressed(gp, BUTTONS.LB);
    const undoDown = isButtonPressed(gp, BUTTONS.B) || isButtonPressed(gp, BUTTONS.LB);
    if (bPressed || lbPressed) {
      this._call('onActivity');
      this._undoHeld = true;
      this._undoSince = now;
      this._undoLast = now;
      const consumed = bPressed && this._call('onCancel') === true;
      this._undoBlocked = consumed || this._call('onUndo') === false;
    } else if (undoDown && this._undoHeld && !this._undoBlocked) {
      if (now - this._undoSince >= this.config.undoRepeatDelayMs &&
          now - this._undoLast >= this.config.undoRepeatIntervalMs) {
        this._undoLast = now;
        if (this._call('onUndo') === false) this._undoBlocked = true;
      }
    } else if (!undoDown) {
      this._undoHeld = false;
      this._undoBlocked = false;
    }

    // Y and RB are read separately on purpose: `||` would skip RB's edge tracking.
    const yPressed = this._justPressed(gp, BUTTONS.Y);
    const rbPressed = this._justPressed(gp, BUTTONS.RB);
    if (yPressed || rbPressed) {
      this._call('onActivity');
      this._call('onReset');
    }
    if (this._justPressed(gp, BUTTONS.X)) {
      this._call('onActivity');
      this._call('onHint');
    }
    if (this._justPressed(gp, BUTTONS.A)) {
      this._call('onActivity');
      this._call('onConfirm');
    }
    if (this._justPressed(gp, BUTTONS.START)) {
      this._call('onActivity');
      this._call('onMenu');
    }
    if (this._justPressed(gp, BUTTONS.BACK)) {
      this._call('onActivity');
      this._call('onHelp');
    }
  }
}
