// The troupe planner decides who holds whom: no shrew may hover without a load path to the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, DIR_LIST, computeSupport, createInitialState, generateLevel, mulberry32, stepState } from '../src/engine.js';
import { CAST, castLevel, castTrain, planTroupe, strayMember } from '../src/troupe.js';

/** Build a level from rows of `#`, with an explicit train (leader first). */
function scene(rows, train, extra = {}) {
  const level = {
    width: rows[0].length,
    height: rows.length,
    grid: rows.map((row) => [...row].map((c) => (c === '#' ? TILE.GROUND : TILE.EMPTY))),
  };
  const state = { train: train.map(([x, y]) => ({ x, y })), strays: [], stones: [], facing: 'right', ...extra };
  return { level, state, plan: planTroupe(level, state) };
}
const postures = ({ plan }) => plan.map((p) => p.posture);

test('towers, bridges, trapeze hangs, and handstands each get their own posture', () => {
  assert.deepEqual(postures(scene(['...', '...', '...', '...', '###'], [[1, 1], [1, 2], [1, 3], [0, 3]])),
    ['tower', 'tower', 'porter', 'relaxed']);
  assert.deepEqual(postures(scene(['.....', '##...', '.....'], [[3, 0], [2, 0], [1, 0]])),
    ['plank', 'plank', 'anchor']);
  assert.deepEqual(postures(scene(['.....', '##...', '.....', '.....'], [[2, 2], [2, 1], [2, 0], [1, 0]])),
    ['dive', 'dive', 'dive', 'anchor']);
  assert.deepEqual(postures(scene(['.....', '...##', '.....', '.....'], [[3, 0], [2, 0], [2, 1], [2, 2]])),
    ['anchor', 'plank', 'dangle', 'dangle']);
  assert.deepEqual(postures(scene(['...', '...', '...', '..#'], [[2, 2], [2, 1], [1, 1]], { facing: 'down' })),
    ['anchor', 'handstand', 'plank']);
});

test('a shrew stepping over its own caravan stands on the back below', () => {
  const { plan } = scene(['....', '....', '####'], [[0, 0], [1, 0], [1, 1], [0, 1]], { facing: 'left' });
  assert.equal(plan[0].step, 3);
  assert.equal(plan[0].posture, 'perch');
});

test('falling and unsupported caravans tumble instead of posing', () => {
  const { level, state } = scene(['...', '...', '...'], [[1, 1], [0, 1]]);
  assert.ok(planTroupe(level, state).every((p) => p.posture === 'tumble' && p.parent === null));
  assert.ok(planTroupe(level, state, true).every((p) => p.posture === 'tumble'));
});

test('shrews with a stone overhead raise their paws to carry it', () => {
  const { plan } = scene(['...', '...', '...', '#..'], [[1, 2], [0, 2]], { stones: [{ x: 1, y: 1 }] });
  assert.equal(plan[0].posture, 'strongman');
  assert.ok(plan[0].carrying);
});

test('in random play every supported shrew has an acyclic, touching path down to solid footing', () => {
  let airborne = 0;
  for (const diff of ['sprout', 'canopy', 'moonhollow']) {
    for (let s = 0; s < 3; s++) {
      const level = generateLevel(`troupe-${diff}-${s}`, diff);
      const random = mulberry32(`walk-${diff}-${s}`);
      let state = createInitialState(level);
      for (let move = 0; move < 400; move++) {
        const options = DIR_LIST.map((d) => stepState(level, state, d)).filter((r) => r.valid && r.state.status === 'playing');
        if (options.length === 0) {
          state = createInitialState(level);
          continue;
        }
        state = options[Math.floor(random() * options.length)].state;
        const { trainSupported } = computeSupport(level, state.train, state.strays, state.stones);
        assert.ok(trainSupported);
        const plan = planTroupe(level, state);
        plan.forEach((p, i) => {
          assert.notEqual(p.posture, 'tumble');
          if (!p.grounded) airborne++;
          let at = i;
          for (let hops = 0; plan[at].parent !== -1; hops++) {
            assert.ok(hops < plan.length, 'support must not loop');
            const next = plan[at].parent;
            assert.ok(next !== null, 'a supported caravan leaves nobody floating');
            const gap = Math.abs(state.train[at].x - state.train[next].x) + Math.abs(state.train[at].y - state.train[next].y);
            assert.equal(gap, 1, 'a holder must be within reach');
            at = next;
          }
          assert.ok(plan[at].grounded);
        });
      }
    }
  }
  assert.ok(airborne > 500, 'the walk should exercise plenty of acrobatics');
});

test('each trail deals a stable cast without doubles, and recruits keep their identity', () => {
  assert.equal(new Set(CAST.map((c) => c.id)).size, CAST.length);
  const level = generateLevel('cast-check', 'moonhollow');
  const cast = castLevel(level);
  assert.deepEqual(castLevel(level), cast);
  const everyone = [...cast.train, ...cast.strays.values()];
  assert.equal(new Set(everyone).size, everyone.length);
  assert.equal(cast.train[0], 0, 'the leader is always the same shrew');

  // Recruit the strays in reverse order: the line-up follows the order they joined.
  const state = createInitialState(level);
  let aboard = castTrain(cast, state);
  const [first, second] = [...state.strays].reverse();
  for (const spot of [first, second]) {
    state.strays = state.strays.filter((p) => p !== spot);
    state.train.push({ x: 0, y: 0 });
    aboard = castTrain(cast, state, [...aboard, strayMember(cast, spot)]);
  }
  assert.deepEqual(aboard.slice(-2), [strayMember(cast, first), strayMember(cast, second)]);
  // Undo drops only the latest recruit.
  state.train.pop();
  assert.deepEqual(castTrain(cast, state, aboard), aboard.slice(0, -1));
});
