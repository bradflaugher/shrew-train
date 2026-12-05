// Input feel: hold-to-repeat, live swipe recognition, tap-adjacent mapping, and gamepad direction reading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HoldRepeater, SwipeTracker, adjacentDirection } from '../src/input.js';
import { BUTTONS, readCardinalDirection, isButtonPressed, GamepadController } from '../src/gamepad.js';

function fakeTimers() {
  let now = 0;
  let seq = 0;
  const queue = new Map();
  return {
    setTimer: (fn, ms) => { queue.set(++seq, { fn, at: now + ms }); return seq; },
    clearTimer: (id) => queue.delete(id),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of queue) if (t.at <= end && (!next || t.at < next.t.at)) next = { id, t };
        if (!next) break;
        queue.delete(next.id);
        now = next.t.at;
        next.t.fn();
      }
      now = end;
    },
    get pending() { return queue.size; },
  };
}

function pad({ buttons = {}, axes = [0, 0] } = {}) {
  const list = Array.from({ length: 17 }, (_, i) => ({ pressed: Boolean(buttons[i]), value: buttons[i] ? 1 : 0 }));
  return { connected: true, mapping: 'standard', index: 0, buttons: list, axes };
}

test('HoldRepeater fires immediately, waits out the delay, then repeats on the interval', () => {
  const t = fakeTimers();
  const hold = new HoldRepeater({ delay: 200, interval: 100, ...t });
  let n = 0;
  hold.start('right', () => { n += 1; });
  assert.equal(n, 1);
  t.advance(199);
  assert.equal(n, 1);
  t.advance(1);
  assert.equal(n, 2);
  t.advance(300);
  assert.equal(n, 5);
  hold.stop('left');
  t.advance(100);
  assert.equal(n, 6, 'stopping a different key must not end the hold');
  hold.stop('right');
  t.advance(1000);
  assert.equal(n, 6);
  assert.equal(t.pending, 0);
});

test('HoldRepeater stops as soon as the callback returns false, and works with real timers', async () => {
  const t = fakeTimers();
  const hold = new HoldRepeater({ delay: 50, interval: 50, ...t });
  let n = 0;
  hold.start('k', () => { n += 1; return n < 3; });
  t.advance(1000);
  assert.equal(n, 3);
  assert.equal(hold.activeKey, null);

  let blocked = 0;
  hold.start('wall', () => { blocked += 1; return false; });
  t.advance(1000);
  assert.equal(blocked, 1, 'a blocked first move never schedules a repeat');

  // Default timers must be callable (regression: unbound setTimeout throws in browsers).
  const real = new HoldRepeater({ delay: 5, interval: 5 });
  let ticks = 0;
  real.start('x', () => { ticks += 1; });
  await new Promise((r) => setTimeout(r, 40));
  real.stop();
  assert.ok(ticks >= 2);
});

test('SwipeTracker fires one step per swipe, never overshoots on long drags, and ignores diagonals', () => {
  const s = new SwipeTracker({ first: 22, bias: 1.3 });
  s.begin(100, 100);
  assert.equal(s.move(110, 101), null);
  assert.equal(s.move(123, 102), 'right');
  assert.equal(s.move(180, 103), null, 'a long swipe must not emit a second step');
  assert.equal(s.move(320, 103), null, 'continuing to drag stays capped at one step');
  assert.equal(s.move(320, 260), null, 'turning mid-drag after stepping does not emit another move');
  assert.deepEqual(s.end(320, 260), { tap: false, dir: null });

  s.begin(0, 0);
  assert.equal(s.move(30, 28), null, 'ambiguous diagonal is not a move');
  assert.equal(s.move(60, 30), 'right');
  assert.equal(s.move(140, 30), null, 'second drag after diagonal resolution stays capped at one step');
});

test('SwipeTracker separates taps from quick flicks', () => {
  const s = new SwipeTracker();
  s.begin(50, 50);
  assert.deepEqual(s.end(53, 48), { tap: true, dir: null });

  s.begin(50, 50);
  assert.deepEqual(s.end(50, 10), { tap: false, dir: 'up' });

  s.begin(50, 50);
  s.move(64, 52);
  assert.deepEqual(s.end(50, 50), { tap: false, dir: null }, 'wandering back is neither tap nor swipe');

  s.cancel();
  assert.deepEqual(s.end(0, 0), { tap: false, dir: null });
});

test('adjacentDirection only accepts the four orthogonal neighbours', () => {
  const head = { x: 3, y: 3 };
  assert.equal(adjacentDirection(head, { x: 4, y: 3 }), 'right');
  assert.equal(adjacentDirection(head, { x: 2, y: 3 }), 'left');
  assert.equal(adjacentDirection(head, { x: 3, y: 2 }), 'up');
  assert.equal(adjacentDirection(head, { x: 3, y: 4 }), 'down');
  assert.equal(adjacentDirection(head, { x: 4, y: 4 }), null);
  assert.equal(adjacentDirection(head, { x: 3, y: 3 }), null);
  assert.equal(adjacentDirection(head, null), null);
});

test('gamepad direction: D-pad wins, stick has a deadzone, and a held direction is sticky', () => {
  assert.equal(isButtonPressed(pad({ buttons: { [BUTTONS.A]: true } }), BUTTONS.A), true);
  assert.equal(readCardinalDirection(null), null);
  assert.equal(readCardinalDirection(pad({ buttons: { [BUTTONS.DPAD_LEFT]: true }, axes: [1, 0] })), 'left');
  assert.equal(readCardinalDirection(pad({ axes: [0.3, 0] })), null);
  assert.equal(readCardinalDirection(pad({ axes: [0.8, 0.1] })), 'right');
  assert.equal(readCardinalDirection(pad({ axes: [0.1, -0.9] })), 'up');

  // Rolling the thumb onto a diagonal keeps the direction already held.
  const diagonal = pad({ buttons: { [BUTTONS.DPAD_UP]: true, [BUTTONS.DPAD_RIGHT]: true } });
  assert.equal(readCardinalDirection(diagonal, 0.5, 'right'), 'right');
  assert.equal(readCardinalDirection(diagonal, 0.5, 'up'), 'up');

  // Hysteresis: a held stick direction survives relaxing below the engage threshold…
  assert.equal(readCardinalDirection(pad({ axes: [0.4, 0] }), 0.5, 'right'), 'right');
  assert.equal(readCardinalDirection(pad({ axes: [0.2, 0] }), 0.5, 'right'), null);
  // …and a slightly larger off-axis wobble does not steal it.
  assert.equal(readCardinalDirection(pad({ axes: [0.7, 0.8] }), 0.5, 'right'), 'right');
  assert.equal(readCardinalDirection(pad({ axes: [0.3, 0.95] }), 0.5, 'right'), 'down');
});

test('GamepadController: repeat honours onMove returning false, B cancels before it undoes', () => {
  const calls = [];
  let current = pad();
  let allowRepeat = true;
  let dialogOpen = true;
  const gp = new GamepadController({
    onMove: (d) => { calls.push(d); return allowRepeat; },
    onCancel: () => { if (!dialogOpen) return false; calls.push('cancel'); dialogOpen = false; return true; },
    onUndo: () => { calls.push('undo'); return true; },
    onReset: () => calls.push('reset'),
  });
  gp._getActiveGamepad = () => current;

  gp._poll(0); // priming frame: nothing fires
  current = pad({ buttons: { [BUTTONS.DPAD_RIGHT]: true } });
  gp._poll(16);
  gp._poll(200);
  assert.deepEqual(calls, ['right']);
  gp._poll(16 + 260);
  gp._poll(16 + 260 + 135);
  assert.deepEqual(calls, ['right', 'right', 'right']);

  allowRepeat = false;
  gp._poll(16 + 260 + 270);
  gp._poll(2000);
  assert.equal(calls.length, 4, 'repeat halts once onMove returns false');

  current = pad();
  gp._poll(2100);
  current = pad({ buttons: { [BUTTONS.B]: true } });
  gp._poll(2200);
  gp._poll(3200);
  assert.deepEqual(calls.slice(4), ['cancel'], 'B closes the dialog and does not also undo or repeat');

  current = pad();
  gp._poll(3300);
  current = pad({ buttons: { [BUTTONS.B]: true } });
  gp._poll(3400);
  gp._poll(3400 + 360);
  assert.deepEqual(calls.slice(5), ['undo', 'undo'], 'holding B rewinds');

  current = pad({ buttons: { [BUTTONS.Y]: true, [BUTTONS.RB]: true } });
  gp._poll(5000);
  current = pad({ buttons: { [BUTTONS.Y]: true } });
  gp._poll(5016);
  current = pad({ buttons: { [BUTTONS.Y]: true, [BUTTONS.RB]: true } });
  gp._poll(5032);
  assert.equal(calls.filter((c) => c === 'reset').length, 2, 'RB edge is tracked even while Y is held');
});
