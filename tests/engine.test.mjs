import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TILE,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  hashSeed,
  mulberry32,
  getDailySeed,
  createInitialState,
  stepState,
  solveLevel,
  getHint,
  parseAsciiLevel,
  generateLevel,
  getCuratedBank,
} from '../src/engine.js';

test('PRNG and daily seed are deterministic', () => {
  const a = mulberry32(hashSeed('shrew-42'));
  const b = mulberry32(hashSeed('shrew-42'));
  for (let i = 0; i < 10; i++) {
    assert.equal(a(), b());
  }
  const d1 = getDailySeed('2026-12-05');
  const d2 = getDailySeed('2026-12-05');
  assert.deepEqual(d1, d2);
  assert.equal(d1.seed, 'daily-2026-12-05');
  assert.equal(d1.difficulty, 'canopy');
});

test('cantilever gravity keeps train aloft while at least one segment is supported', () => {
  const lvl = parseAsciiLevel([
    '.......',
    '......E',
    '.10....',
    '###....',
    '.......',
  ]);
  let st = createInitialState(lvl);
  // Move right onto x=3 (head over air, tail still on x=2 ground) -> stays aloft!
  let r = stepState(lvl, st, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.state.status, 'playing');
  assert.equal(r.events.fallSteps, 0);
  assert.deepEqual(r.state.train[0], { x: 3, y: 2 });

  // Move right again -> both segments now over air -> falls into abyss
  r = stepState(lvl, r.state, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.state.status, 'fell');
  assert.ok(r.events.fallSteps > 0);
});

test('stray shrews grow the train by +1 and provide gravity support', () => {
  const lvl = parseAsciiLevel([
    '.......',
    '.....E.',
    '.10..##',
    '###S...',
    '.......',
  ]);
  let st = createInitialState(lvl);
  // Move right so head is at (3,2) directly above stray at (3,3) -> supported by stray!
  let r = stepState(lvl, st, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.events.fallSteps, 0);
  // Move right again -> tail is now at (3,2) resting on stray at (3,3) -> still supported!
  r = stepState(lvl, r.state, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.events.fallSteps, 0);

  // Separate test: recruiting a stray grows train length from 2 to 3
  const lvl2 = parseAsciiLevel([
    '......',
    '....E.',
    '10S...',
    '#####.',
  ]);
  st = createInitialState(lvl2);
  assert.equal(st.train.length, 2);
  r = stepState(lvl2, st, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.events.grew, true);
  assert.equal(r.state.train.length, 3);
  assert.equal(r.state.strays.length, 0);
});

test('falling onto brambles triggers bramble status and cannot step into brambles directly', () => {
  const lvl = parseAsciiLevel([
    '......',
    '.10..E',
    '###^##',
    '......',
  ]);
  let st = createInitialState(lvl);
  // Step right over bramble (tail still on x=2 ground)
  let r = stepState(lvl, st, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.state.status, 'playing');
  // Cannot step directly down into bramble
  const blocked = stepState(lvl, r.state, 'down');
  assert.equal(blocked.valid, false);
  // Step right onto air/unsupported? Wait: x=4 is ground. Let's make a pure drop onto bramble:
  const dropLvl = parseAsciiLevel([
    '......',
    '.10..E',
    '###...',
    '...^^.',
  ]);
  st = createInitialState(dropLvl);
  r = stepState(dropLvl, st, 'right'); // head (3,1), tail (2,1) on ground
  r = stepState(dropLvl, r.state, 'right'); // head (4,1), tail (3,1) -> drops onto brambles at y=3
  assert.equal(r.valid, true);
  assert.equal(r.state.status, 'bramble');
});

test('pushable mossy stones can be pushed, obey gravity, and support the train', () => {
  const lvl = parseAsciiLevel([
    '.......',
    '.....E.',
    '.10B...',
    '####.#.',
    '....##.',
  ]);
  let st = createInitialState(lvl);
  // Push stone at (3,2) right to (4,2) -> stone falls into gap at (4,3)!
  const r = stepState(lvl, st, 'right');
  assert.equal(r.valid, true);
  assert.equal(r.events.pushedStones, 1);
  assert.equal(r.events.stoneFallSteps, 1);
  assert.deepEqual(r.state.stones, [{ x: 4, y: 3 }]);

  // Now the train can walk right across the stone-filled gap!
  const r2 = stepState(lvl, r.state, 'right');
  assert.equal(r2.valid, true);
  assert.equal(r2.state.status, 'playing');
  assert.equal(r2.events.fallSteps, 0);
});

test('side-by-side stones push together and emit accurate per-stone move and fall tracks', () => {
  // Both stones stay on solid ground
  const flat = parseAsciiLevel([
    '........',
    '......E.',
    '.10BB...',
    '######..',
  ]);
  const rFlat = stepState(flat, createInitialState(flat), 'right');
  assert.equal(rFlat.valid, true);
  assert.equal(rFlat.events.pushedStones, 2);
  assert.deepEqual(rFlat.state.stones, [{ x: 4, y: 2 }, { x: 5, y: 2 }]);
  assert.deepEqual(rFlat.events.stoneMoves, [
    { from: { x: 3, y: 2 }, pushed: { x: 4, y: 2 }, to: { x: 4, y: 2 }, fell: false },
    { from: { x: 4, y: 2 }, pushed: { x: 5, y: 2 }, to: { x: 5, y: 2 }, fell: false },
  ]);

  // Outer stone drops onto a lower ledge while inner stone stays on upper ledge
  const stepDown = parseAsciiLevel([
    '........',
    '......E.',
    '.10BB...',
    '#####...',
    '.....#..',
  ]);
  const rStep = stepState(stepDown, createInitialState(stepDown), 'right');
  assert.equal(rStep.valid, true);
  assert.equal(rStep.events.pushedStones, 2);
  assert.deepEqual(rStep.state.stones, [{ x: 4, y: 2 }, { x: 5, y: 3 }]);
  assert.deepEqual(rStep.events.stoneMoves, [
    { from: { x: 3, y: 2 }, pushed: { x: 4, y: 2 }, to: { x: 4, y: 2 }, fell: false },
    { from: { x: 4, y: 2 }, pushed: { x: 5, y: 2 }, to: { x: 5, y: 3 }, fell: false },
  ]);

  // Pushing left off a ledge removes index-0 stone into abyss while tracking both stones accurately
  const abyssLeft = parseAsciiLevel([
    '........',
    '......E.',
    '..BB01..',
    '..####..',
    '........',
  ]);
  const rLeft = stepState(abyssLeft, createInitialState(abyssLeft), 'left');
  assert.equal(rLeft.valid, true);
  assert.equal(rLeft.events.pushedStones, 2);
  assert.deepEqual(rLeft.state.stones, [{ x: 2, y: 2 }]);
  assert.deepEqual(rLeft.events.stoneMoves, [
    { from: { x: 2, y: 2 }, pushed: { x: 1, y: 2 }, to: { x: 1, y: 5 }, fell: true },
    { from: { x: 3, y: 2 }, pushed: { x: 2, y: 2 }, to: { x: 2, y: 2 }, fell: false },
  ]);
  const surviving = rLeft.events.stoneMoves.filter((m) => !m.fell).map((m) => m.to);
  assert.deepEqual(surviving, rLeft.state.stones);

  // Pushing a single stone off a ledge also records its abyss fall track
  const rSingle = stepState(abyssLeft, rLeft.state, 'left');
  assert.equal(rSingle.valid, true);
  assert.equal(rSingle.events.pushedStones, 1);
  assert.deepEqual(rSingle.state.stones, []);
  assert.deepEqual(rSingle.events.stoneMoves, [
    { from: { x: 2, y: 2 }, pushed: { x: 1, y: 2 }, to: { x: 1, y: 5 }, fell: true },
  ]);
});

test('exit burrow only wins once all stray shrews are recruited', () => {
  const lvl = parseAsciiLevel([
    '......',
    '10E.S.',
    '######',
  ]);
  let st = createInitialState(lvl);
  // Step onto EXIT while stray still remains -> does NOT win yet
  const r1 = stepState(lvl, st, 'right');
  assert.equal(r1.valid, true);
  assert.equal(r1.state.status, 'playing');

  // Recruit stray, then walk back to EXIT -> WINS!
  let r = stepState(lvl, r1.state, 'right');
  r = stepState(lvl, r.state, 'right'); // recruits stray at x=4
  assert.equal(r.state.strays.length, 0);
  // Walk up and over back to E via BFS
  const hint = getHint(lvl, r.state);
  assert.equal(hint.solvable, true);
  assert.ok(hint.nextDir);
});

test('every curated bank level across all 4 difficulties is BFS-verified solvable', () => {
  const bank = getCuratedBank();
  for (const diff of DIFFICULTY_ORDER) {
    const entries = bank[diff];
    assert.ok(Array.isArray(entries) && entries.length >= 3, `missing curated levels for ${diff}`);
    for (const item of entries) {
      const lvl = parseAsciiLevel(item.rows, { difficulty: diff, title: item.title });
      const solved = solveLevel(lvl, 20000);
      assert.equal(solved.solvable, true, `curated ${diff}/${item.title} must be solvable`);
      assert.ok(solved.par >= 8, `curated ${diff}/${item.title} par too low (${solved.par})`);
      // Replay solution to verify exact win
      let st = createInitialState(lvl);
      for (const dir of solved.solution) {
        const res = stepState(lvl, st, dir);
        assert.equal(res.valid, true);
        st = res.state;
      }
      assert.equal(st.status, 'won');
      assert.equal(st.strays.length, 0);
    }
  }
});

test('procedural level generator produces fast, valid, solvable puzzles across all 4 difficulties', () => {
  for (const diff of DIFFICULTY_ORDER) {
    for (let i = 1; i <= 4; i++) {
      const t0 = performance.now();
      const lvl = generateLevel(`ci-test-${diff}-${i}`, diff);
      const elapsed = performance.now() - t0;

      assert.ok(elapsed < 600, `${diff} generation took too long: ${elapsed.toFixed(1)}ms`);
      assert.ok(lvl.solution && lvl.solution.length > 0, `${diff} seed ${i} missing solution`);
      assert.equal(lvl.par, lvl.solution.length);

      // Replay solution step by step
      let st = createInitialState(lvl);
      for (const dir of lvl.solution) {
        const res = stepState(lvl, st, dir);
        assert.equal(res.valid, true, `invalid step ${dir} in ${diff} seed ${i}`);
        st = res.state;
      }
      assert.equal(st.status, 'won', `solution did not win in ${diff} seed ${i}`);
      assert.equal(st.strays.length, 0);
    }
  }
});
