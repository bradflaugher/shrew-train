// Shrew Train — small, DOM-free input helpers shared by keyboard, touch, and the on-screen D-pad.
// Kept pure (timers and clocks are injectable) so Node tests can drive them directly.

/**
 * Hold-to-repeat: fires `fn` immediately, then again after `delay`, then every `interval`
 * for as long as the hold lasts. A callback that returns `false` ends the repeat early —
 * the game uses that to stop a held direction after a fall, a win, or a bump into a wall,
 * so nobody auto-walks off the next ledge.
 */
export class HoldRepeater {
  constructor({ delay = 250, interval = 130, setTimer, clearTimer } = {}) {
    this.delay = delay;
    this.interval = interval;
    // Wrapped, not stored bare: browsers throw "Illegal invocation" if setTimeout is
    // called as a method of anything other than the window.
    this._setTimer = setTimer || ((fn, ms) => setTimeout(fn, ms));
    this._clearTimer = clearTimer || ((id) => clearTimeout(id));
    this._timer = null;
    this._key = null;
  }

  get activeKey() {
    return this._key;
  }

  /** Begin a hold identified by `key`. A new hold replaces any hold already running. */
  start(key, fn, { delay = this.delay, interval = this.interval } = {}) {
    this.stop();
    if (fn() === false) return;
    this._key = key;
    const tick = () => {
      this._timer = null;
      if (this._key !== key) return;
      if (fn() === false) {
        this._key = null;
        return;
      }
      this._timer = this._setTimer(tick, interval);
    };
    this._timer = this._setTimer(tick, delay);
  }

  /** Stop the running hold. With a `key`, only stops if that key owns the hold. */
  stop(key) {
    if (key !== undefined && key !== this._key) return;
    if (this._timer !== null) this._clearTimer(this._timer);
    this._timer = null;
    this._key = null;
  }
}

/**
 * Swipe recogniser that fires *during* the drag, not on release: the first step triggers
 * after a short `first` travel, and dragging on keeps walking one step per `step` pixels.
 * A direction only counts when it clearly dominates the other axis (`bias`), so sloppy
 * diagonal flicks never turn into the wrong move.
 */
export class SwipeTracker {
  constructor({ first = 22, step = 44, bias = 1.3 } = {}) {
    this.first = first;
    this.step = step;
    this.bias = bias;
    this.active = false;
    this.emitted = 0;
    this.travel = 0;
    this._ax = 0;
    this._ay = 0;
    this._sx = 0;
    this._sy = 0;
  }

  begin(x, y) {
    this.active = true;
    this.emitted = 0;
    this.travel = 0;
    this._ax = this._sx = x;
    this._ay = this._sy = y;
  }

  /** Feed a pointer position. Returns a direction when a step is crossed, else null. */
  move(x, y) {
    if (!this.active) return null;
    this.travel = Math.max(this.travel, Math.hypot(x - this._sx, y - this._sy));
    const dx = x - this._ax;
    const dy = y - this._ay;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const need = this.emitted === 0 ? this.first : this.step;
    if (Math.max(adx, ady) < need) return null;

    let dir = null;
    if (adx >= ady * this.bias) dir = dx > 0 ? 'right' : 'left';
    else if (ady >= adx * this.bias) dir = dy > 0 ? 'down' : 'up';
    if (!dir) return null;

    this.emitted += 1;
    this._ax = x;
    this._ay = y;
    return dir;
  }

  /**
   * Finish the gesture. Returns `{ tap, dir }`: `tap` when the finger barely moved,
   * or a fallback `dir` for a quick flick that ended before it was unambiguous.
   */
  end(x, y, { tapSlop = 12 } = {}) {
    if (!this.active) return { tap: false, dir: null };
    const live = this.move(x, y);
    const emitted = this.emitted;
    const travel = this.travel;
    const dx = x - this._sx;
    const dy = y - this._sy;
    this.active = false;
    if (live) return { tap: false, dir: live };
    if (emitted > 0) return { tap: false, dir: null };
    if (travel <= tapSlop) return { tap: true, dir: null };
    if (Math.hypot(dx, dy) >= this.first) {
      if (Math.abs(dx) >= Math.abs(dy)) return { tap: false, dir: dx > 0 ? 'right' : 'left' };
      return { tap: false, dir: dy > 0 ? 'down' : 'up' };
    }
    return { tap: false, dir: null };
  }

  cancel() {
    this.active = false;
  }
}

/** Grid delta → direction name for a cell orthogonally adjacent to the head, else null. */
export function adjacentDirection(head, cell) {
  if (!head || !cell) return null;
  const dx = cell.x - head.x;
  const dy = cell.y - head.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  if (dx === 1) return 'right';
  if (dx === -1) return 'left';
  return dy === 1 ? 'down' : 'up';
}
