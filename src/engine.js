// Shrew Train — Pure game engine, cantilever gravity/stone physics, exact BFS solver, and procedural level generator.
// Zero DOM dependencies so Node tests can import and verify every rule directly.

export const TILE = Object.freeze({
  EMPTY: 0,
  GROUND: 1,
  BRAMBLE: 2,
  EXIT: 3,
});

export const DIRS = Object.freeze({
  up: Object.freeze({ dx: 0, dy: -1 }),
  right: Object.freeze({ dx: 1, dy: 0 }),
  down: Object.freeze({ dx: 0, dy: 1 }),
  left: Object.freeze({ dx: -1, dy: 0 }),
});

export const DIR_LIST = Object.freeze(['up', 'right', 'down', 'left']);

export const DIFFICULTIES = Object.freeze({
  sprout: Object.freeze({
    id: 'sprout',
    label: 'Sprout',
    subtitle: 'Gentle mossy ledges & first climbs',
    width: 9,
    height: 7,
    straysMin: 2,
    straysMax: 3,
    stones: 0,
    brambles: false,
    parMin: 8,
    parMax: 16,
    startLen: 2,
  }),
  canopy: Object.freeze({
    id: 'canopy',
    label: 'Canopy',
    subtitle: 'Briar gaps & cantilever leaps',
    width: 10,
    height: 8,
    straysMin: 3,
    straysMax: 4,
    stones: 0,
    brambles: true,
    parMin: 14,
    parMax: 24,
    startLen: 2,
  }),
  deepwood: Object.freeze({
    id: 'deepwood',
    label: 'Deepwood',
    subtitle: 'Mossy stones, overhangs & thorns',
    width: 11,
    height: 8,
    straysMin: 3,
    straysMax: 4,
    stones: 1,
    brambles: true,
    parMin: 18,
    parMax: 32,
    startLen: 2,
  }),
  moonhollow: Object.freeze({
    id: 'moonhollow',
    label: 'Moonhollow',
    subtitle: 'Vertical climbs & twin stone bridges',
    width: 12,
    height: 9,
    straysMin: 4,
    straysMax: 5,
    stones: 2,
    brambles: true,
    parMin: 22,
    parMax: 42,
    startLen: 2,
  }),
});

export const DIFFICULTY_ORDER = Object.freeze(['sprout', 'canopy', 'deepwood', 'moonhollow']);

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG (FNV-1a + Mulberry32)
// ---------------------------------------------------------------------------

export function hashSeed(input) {
  const str = String(input ?? 'shrew-train');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeed(dateStr = getTodayISO()) {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr)) ? String(dateStr) : getTodayISO();
  return {
    date: clean,
    seed: `daily-${clean}`,
    difficulty: 'canopy',
  };
}

// ---------------------------------------------------------------------------
// State Creation & Cloning
// ---------------------------------------------------------------------------

export function createInitialState(level) {
  const train = level.startTrain.map((p) => ({ x: p.x, y: p.y }));
  let facing = 'right';
  if (train.length >= 2) {
    const dx = train[0].x - train[1].x;
    const dy = train[0].y - train[1].y;
    if (dx < 0) facing = 'left';
    else if (dx > 0) facing = 'right';
    else if (dy < 0) facing = 'up';
    else if (dy > 0) facing = 'down';
  }
  return {
    train,
    strays: level.startStrays.map((p) => ({ x: p.x, y: p.y })),
    stones: (level.startStones || []).map((p) => ({ x: p.x, y: p.y })),
    status: 'playing', // 'playing' | 'won' | 'fell' | 'bramble'
    moves: 0,
    facing,
  };
}

export function cloneState(state) {
  return {
    train: state.train.map((p) => ({ x: p.x, y: p.y })),
    strays: state.strays.map((p) => ({ x: p.x, y: p.y })),
    stones: state.stones.map((p) => ({ x: p.x, y: p.y })),
    status: state.status,
    moves: state.moves,
    facing: state.facing,
  };
}

// ---------------------------------------------------------------------------
// Exact Caravan Physics: Movement + Stone Pushing + Gravity
// ---------------------------------------------------------------------------

function cellKey(x, y) {
  return (y << 8) | x;
}

function findIndexAt(list, x, y) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].x === x && list[i].y === y) return i;
  }
  return -1;
}

function isFixedSupport(level, straySet, x, y) {
  if (x < 0 || x >= level.width || y < 0 || y >= level.height) return false;
  if (level.grid[y][x] === TILE.GROUND) return true;
  if (straySet.has(cellKey(x, y))) return true;
  return false;
}

function isStoneStaticSupport(level, straySet, x, y) {
  if (x < 0 || x >= level.width || y < 0 || y >= level.height) return false;
  const t = level.grid[y][x];
  if (t === TILE.GROUND || t === TILE.BRAMBLE) return true;
  if (straySet.has(cellKey(x, y))) return true;
  return false;
}

/**
 * Compute grounded stones (supported by ground/bramble/stray without relying on the train),
 * whether the train is supported, and all supported stones (including ones resting on a supported train).
 */
export function computeSupport(level, train, strays, stones) {
  const straySet = new Set();
  for (let i = 0; i < strays.length; i++) straySet.add(cellKey(strays[i].x, strays[i].y));

  // 1. Grounded stones (independent of train)
  const grounded = new Set();
  const stoneByKey = new Map();
  for (let i = 0; i < stones.length; i++) stoneByKey.set(cellKey(stones[i].x, stones[i].y), i);

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < stones.length; i++) {
      if (grounded.has(i)) continue;
      const s = stones[i];
      const by = s.y + 1;
      if (isStoneStaticSupport(level, straySet, s.x, by)) {
        grounded.add(i);
        changed = true;
      } else {
        const belowIdx = stoneByKey.get(cellKey(s.x, by));
        if (belowIdx !== undefined && grounded.has(belowIdx)) {
          grounded.add(i);
          changed = true;
        }
      }
    }
  }

  // 2. Is the train supported?
  let trainSupported = false;
  for (let i = 0; i < train.length; i++) {
    const seg = train[i];
    const by = seg.y + 1;
    if (isFixedSupport(level, straySet, seg.x, by)) {
      trainSupported = true;
      break;
    }
    const belowIdx = stoneByKey.get(cellKey(seg.x, by));
    if (belowIdx !== undefined && grounded.has(belowIdx)) {
      trainSupported = true;
      break;
    }
  }

  // 3. All supported stones (if train is supported, stones resting on train are also supported)
  const supportedStones = new Set(grounded);
  if (trainSupported) {
    const trainSet = new Set();
    for (let i = 0; i < train.length; i++) trainSet.add(cellKey(train[i].x, train[i].y));
    changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < stones.length; i++) {
        if (supportedStones.has(i)) continue;
        const s = stones[i];
        const by = s.y + 1;
        if (trainSet.has(cellKey(s.x, by))) {
          supportedStones.add(i);
          changed = true;
        } else {
          const belowIdx = stoneByKey.get(cellKey(s.x, by));
          if (belowIdx !== undefined && supportedStones.has(belowIdx)) {
            supportedStones.add(i);
            changed = true;
          }
        }
      }
    }
  }

  return { trainSupported, groundedStones: grounded, supportedStones };
}

/**
 * Check if any segment of the train is currently hanging over air (for expressive UI wobble).
 */
export function isTrainOverhanging(level, state) {
  if (state.status !== 'playing') return false;
  const straySet = new Set(state.strays.map((s) => cellKey(s.x, s.y)));
  const stoneSet = new Set(state.stones.map((s) => cellKey(s.x, s.y)));
  const head = state.train[0];
  const by = head.y + 1;
  if (by >= level.height) return true;
  if (level.grid[by][head.x] === TILE.GROUND) return false;
  if (straySet.has(cellKey(head.x, by)) || stoneSet.has(cellKey(head.x, by))) return false;
  // Also check if own body is directly below head
  for (let i = 1; i < state.train.length; i++) {
    if (state.train[i].x === head.x && state.train[i].y === by) return false;
  }
  return true;
}

/**
 * Execute one move in `dir` ('up' | 'right' | 'down' | 'left').
 * Returns { valid, state, events }.
 */
export function stepState(level, state, dir) {
  const vec = DIRS[dir];
  if (!vec || state.status !== 'playing') {
    return { valid: false, state, events: null };
  }

  const head = state.train[0];
  const nx = head.x + vec.dx;
  const ny = head.y + vec.dy;

  // Out of bounds
  if (nx < 0 || nx >= level.width || ny < 0 || ny >= level.height) {
    return { valid: false, state, events: null };
  }

  const targetTile = level.grid[ny][nx];
  // Solid ground or bramble cannot be stepped into directly
  if (targetTile === TILE.GROUND || targetTile === TILE.BRAMBLE) {
    return { valid: false, state, events: null };
  }

  // Own body check (cannot move into any current body cell)
  if (findIndexAt(state.train, nx, ny) !== -1) {
    return { valid: false, state, events: null };
  }

  // Clone mutable working arrays
  const nextTrain = state.train.map((p) => ({ x: p.x, y: p.y }));
  const nextStrays = state.strays.map((p) => ({ x: p.x, y: p.y }));
  let nextStones = state.stones.map((p) => ({ x: p.x, y: p.y }));
  const stoneMoves = state.stones.map((p) => ({
    from: { x: p.x, y: p.y },
    pushed: { x: p.x, y: p.y },
    to: { x: p.x, y: p.y },
    fell: false,
  }));
  let activeStoneIds = state.stones.map((_, i) => i);

  // Check pushable mossy stone(s)
  let pushedStones = 0;
  const firstStoneIdx = findIndexAt(nextStones, nx, ny);
  if (firstStoneIdx !== -1) {
    const chain = [];
    let cx = nx;
    let cy = ny;
    while (true) {
      const idx = findIndexAt(nextStones, cx, cy);
      if (idx === -1) break;
      chain.push(idx);
      cx += vec.dx;
      cy += vec.dy;
    }
    // Check destination cell (cx, cy) for the end of the pushed chain
    if (cx < 0 || cx >= level.width || cy < 0 || cy >= level.height) {
      return { valid: false, state, events: null };
    }
    if (level.grid[cy][cx] !== TILE.EMPTY) {
      return { valid: false, state, events: null };
    }
    if (findIndexAt(nextStrays, cx, cy) !== -1) {
      return { valid: false, state, events: null };
    }
    if (findIndexAt(nextTrain, cx, cy) !== -1) {
      return { valid: false, state, events: null };
    }
    // Push all stones in chain
    for (const idx of chain) {
      nextStones[idx].x += vec.dx;
      nextStones[idx].y += vec.dy;
      const track = stoneMoves[activeStoneIds[idx]];
      track.pushed.x = nextStones[idx].x;
      track.pushed.y = nextStones[idx].y;
      track.to.x = nextStones[idx].x;
      track.to.y = nextStones[idx].y;
    }
    pushedStones = chain.length;
  }

  // Check exit burrow when all strays are recruited
  if (targetTile === TILE.EXIT && nextStrays.length === 0) {
    nextTrain.unshift({ x: nx, y: ny });
    nextTrain.pop();
    const wonState = {
      train: nextTrain,
      strays: nextStrays,
      stones: nextStones,
      status: 'won',
      moves: state.moves + 1,
      facing: dir,
    };
    return {
      valid: true,
      state: wonState,
      events: {
        moved: true,
        grew: false,
        recruited: null,
        pushedStones,
        fallSteps: 0,
        stoneFallSteps: 0,
        stoneMoves,
        won: true,
        died: false,
        deathReason: null,
      },
    };
  }

  // Check recruiting a stray shrew
  let recruited = null;
  let grew = false;
  const strayIdx = findIndexAt(nextStrays, nx, ny);
  if (strayIdx !== -1) {
    recruited = { x: nextStrays[strayIdx].x, y: nextStrays[strayIdx].y };
    nextStrays.splice(strayIdx, 1);
    nextTrain.unshift({ x: nx, y: ny });
    grew = true;
  } else {
    nextTrain.unshift({ x: nx, y: ny });
    nextTrain.pop();
  }

  // Iterative gravity resolution
  let status = 'playing';
  let fallSteps = 0;
  let stoneFallSteps = 0;
  const maxIter = level.height + 6;

  for (let iter = 0; iter < maxIter; iter++) {
    const { trainSupported, supportedStones } = computeSupport(level, nextTrain, nextStrays, nextStones);
    const allStonesSupported = supportedStones.size === nextStones.length;

    if (trainSupported && allStonesSupported) break;

    if (!trainSupported) {
      for (let i = 0; i < nextTrain.length; i++) {
        nextTrain[i].y += 1;
      }
      fallSteps += 1;

      // Check abyss fall
      let fellOut = false;
      let hitBramble = false;
      for (let i = 0; i < nextTrain.length; i++) {
        const seg = nextTrain[i];
        if (seg.y >= level.height) {
          fellOut = true;
          break;
        }
        if (level.grid[seg.y][seg.x] === TILE.BRAMBLE) {
          hitBramble = true;
          break;
        }
      }
      if (fellOut) {
        status = 'fell';
        break;
      }
      if (hitBramble) {
        status = 'bramble';
        break;
      }

      // Check if falling dropped the head directly into an open exit
      if (nextStrays.length === 0 && level.grid[nextTrain[0].y][nextTrain[0].x] === TILE.EXIT) {
        status = 'won';
        break;
      }
    }

    if (!allStonesSupported) {
      let movedAnyStone = false;
      // Sort unsupported stone indices bottom-to-top so stacked stones fall cleanly
      const fallingIndices = [];
      for (let i = 0; i < nextStones.length; i++) {
        if (!supportedStones.has(i)) fallingIndices.push(i);
      }
      fallingIndices.sort((a, b) => nextStones[b].y - nextStones[a].y);
      for (const idx of fallingIndices) {
        nextStones[idx].y += 1;
        stoneMoves[activeStoneIds[idx]].to.y = nextStones[idx].y;
        movedAnyStone = true;
      }
      if (movedAnyStone) stoneFallSteps += 1;
      // Remove stones that fell into the abyss while preserving their track metadata
      const keptStones = [];
      const keptIds = [];
      for (let i = 0; i < nextStones.length; i++) {
        if (nextStones[i].y < level.height) {
          keptStones.push(nextStones[i]);
          keptIds.push(activeStoneIds[i]);
        } else {
          stoneMoves[activeStoneIds[i]].fell = true;
        }
      }
      nextStones = keptStones;
      activeStoneIds = keptIds;
    }
  }

  const nextState = {
    train: nextTrain,
    strays: nextStrays,
    stones: nextStones,
    status,
    moves: state.moves + 1,
    facing: dir,
  };

  return {
    valid: true,
    state: nextState,
    events: {
      moved: true,
      grew,
      recruited,
      pushedStones,
      fallSteps,
      stoneFallSteps,
      stoneMoves,
      won: status === 'won',
      died: status === 'fell' || status === 'bramble',
      deathReason: status === 'fell' || status === 'bramble' ? status : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Exact BFS Solver & Live Hint
// ---------------------------------------------------------------------------

function encodeState(state, strayIndexMap) {
  let out = '';
  for (let i = 0; i < state.train.length; i++) {
    const p = state.train[i];
    out += String.fromCharCode(35 + p.x, 35 + p.y);
  }
  let mask = 0;
  for (let i = 0; i < state.strays.length; i++) {
    const bit = strayIndexMap.get(cellKey(state.strays[i].x, state.strays[i].y));
    if (bit !== undefined) mask |= 1 << bit;
  }
  out += '|' + mask.toString(36);
  if (state.stones.length > 0) {
    const sorted = state.stones.map((s) => (s.y << 5) | s.x).sort((a, b) => a - b);
    out += '|';
    for (let i = 0; i < sorted.length; i++) {
      out += String.fromCharCode(35 + (sorted[i] & 31), 35 + (sorted[i] >> 5));
    }
  }
  return out;
}

export function solveFromState(level, startState, maxStates = 14000) {
  if (startState.status === 'won') {
    return { solvable: true, par: 0, solution: [], statesExplored: 1 };
  }
  if (startState.status !== 'playing') {
    return { solvable: false, par: -1, solution: null, statesExplored: 0 };
  }

  const strayIndexMap = new Map();
  for (let i = 0; i < startState.strays.length; i++) {
    strayIndexMap.set(cellKey(startState.strays[i].x, startState.strays[i].y), i);
  }

  const visited = new Set();
  const rootKey = encodeState(startState, strayIndexMap);
  visited.add(rootKey);

  // Parallel arrays for zero-allocation-ish BFS parent backtracking
  const queueStates = [startState];
  const parentIdx = [-1];
  const parentDir = [null];
  let head = 0;

  while (head < queueStates.length && visited.size < maxStates) {
    const cur = queueStates[head];

    for (let d = 0; d < 4; d++) {
      const dir = DIR_LIST[d];
      const res = stepState(level, cur, dir);
      if (!res.valid) continue;
      const next = res.state;
      if (next.status === 'fell' || next.status === 'bramble') continue;

      if (next.status === 'won') {
        const solution = [dir];
        let p = head;
        while (p > 0) {
          solution.push(parentDir[p]);
          p = parentIdx[p];
        }
        solution.reverse();
        return {
          solvable: true,
          par: solution.length,
          solution,
          statesExplored: visited.size,
        };
      }

      const key = encodeState(next, strayIndexMap);
      if (!visited.has(key)) {
        visited.add(key);
        queueStates.push(next);
        parentIdx.push(head);
        parentDir.push(dir);
      }
    }

    head += 1;
  }

  return {
    solvable: false,
    par: -1,
    solution: null,
    statesExplored: visited.size,
  };
}

export function solveLevel(level, maxStates = 14000) {
  return solveFromState(level, createInitialState(level), maxStates);
}

export function getHint(level, state, maxStates = 14000) {
  if (state.status !== 'playing') {
    return { solvable: false, nextDir: null, remaining: -1 };
  }
  const res = solveFromState(level, state, maxStates);
  if (!res.solvable || !res.solution || res.solution.length === 0) {
    return { solvable: false, nextDir: null, remaining: -1 };
  }
  return {
    solvable: true,
    nextDir: res.solution[0],
    remaining: res.par,
    solution: res.solution,
  };
}

// ---------------------------------------------------------------------------
// ASCII Level Parser (for handcrafted bank & tests)
// ---------------------------------------------------------------------------
// Legend:
//   '.' = EMPTY
//   '#' = GROUND
//   '^' = BRAMBLE
//   'E' = EXIT
//   '0','1','2','3' = train segments (0 = head, 1 = seg1, ...)
//   'S' = stray shrew
//   'B' = pushable mossy stone

export function parseAsciiLevel(asciiRows, meta = {}) {
  const height = asciiRows.length;
  const width = asciiRows[0].length;
  const grid = Array.from({ length: height }, () => new Array(width).fill(TILE.EMPTY));
  const trainMap = new Map();
  const startStrays = [];
  const startStones = [];
  let exit = null;

  for (let y = 0; y < height; y++) {
    const row = asciiRows[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch === '#') grid[y][x] = TILE.GROUND;
      else if (ch === '^') grid[y][x] = TILE.BRAMBLE;
      else if (ch === 'E') {
        grid[y][x] = TILE.EXIT;
        exit = { x, y };
      } else if (ch === 'S') {
        startStrays.push({ x, y });
      } else if (ch === 'B') {
        startStones.push({ x, y });
      } else if (ch >= '0' && ch <= '9') {
        trainMap.set(Number(ch), { x, y });
      }
    }
  }

  const startTrain = [];
  for (let i = 0; trainMap.has(i); i++) {
    startTrain.push(trainMap.get(i));
  }

  const level = {
    width,
    height,
    grid,
    exit,
    startTrain,
    startStrays,
    startStones,
    difficulty: meta.difficulty || 'canopy',
    seed: meta.seed || 'custom',
    title: meta.title || 'Moonlit Glade',
    par: meta.par || 0,
    solution: meta.solution || null,
  };

  if (!level.solution) {
    const solved = solveLevel(level, 20000);
    if (solved.solvable) {
      level.par = solved.par;
      level.solution = solved.solution;
    }
  }
  return level;
}

export function mirrorLevelHorizontal(level) {
  const W = level.width;
  const grid = level.grid.map((row) => [...row].reverse());
  const flipX = (p) => ({ x: W - 1 - p.x, y: p.y });
  const flipDir = (d) => (d === 'left' ? 'right' : d === 'right' ? 'left' : d);
  return {
    ...level,
    grid,
    exit: flipX(level.exit),
    startTrain: level.startTrain.map(flipX),
    startStrays: level.startStrays.map(flipX),
    startStones: level.startStones.map(flipX),
    solution: level.solution ? level.solution.map(flipDir) : null,
  };
}

// ---------------------------------------------------------------------------
// Curated Handcrafted Fallback Bank (all BFS-verified, genuinely fun caravan puzzles)
// ---------------------------------------------------------------------------

const CURATED_BANK = {
  sprout: [
    {
      title: 'Mossy Step',
      rows: [
        '.........',
        '...S.E...',
        '..S..##..',
        '....###..',
        '.....##..',
        '10S...##.',
        '####.....',
      ],
    },
    {
      title: 'Fern Arch',
      rows: [
        '.........',
        '.........',
        '.E.S...S.',
        '##.......',
        '.#####S..',
        '.###...01',
        '......###',
      ],
    },
    {
      title: 'Dewdrop Ledge',
      rows: [
        '.........',
        '.........',
        '.....#E#.',
        '....S##..',
        '.S..##...',
        '10...###.',
        '####.....',
      ],
    },
    {
      title: 'Hollow Climb',
      rows: [
        '.........',
        '.........',
        '...##.S..',
        '..E.##...',
        '..##.....',
        '....S..01',
        '.....####',
      ],
    },
  ],
  canopy: [
    {
      title: 'Briar Leap',
      rows: [
        '..........',
        '..........',
        '.....^S.E.',
        '...S..####',
        '.##.###.^.',
        '..........',
        '10..S.###.',
        '####......',
      ],
    },
    {
      title: 'Cantilever Creek',
      rows: [
        '..........',
        '..........',
        '.##.##.S..',
        '...E......',
        '..^##.....',
        '.S..S.S...',
        '..###...01',
        '......####',
      ],
    },
    {
      title: 'Twilight Perch',
      rows: [
        '..........',
        '......SE..',
        '.^..S.###.',
        '..........',
        '..S.##.^..',
        '........^.',
        '10...##...',
        '####......',
      ],
    },
    {
      title: 'Bramble Bridge',
      rows: [
        '..........',
        '..........',
        '....S^....',
        '.....#E...',
        '...S..###.',
        '.S........',
        '10.S###...',
        '###.......',
      ],
    },
  ],
  deepwood: [
    {
      title: 'Stone & Briar',
      rows: [
        '...........',
        '..S........',
        '.^..###....',
        '....S..S.E.',
        '.S.......##',
        '...###..B..',
        '10......##.',
        '###........',
      ],
    },
    {
      title: 'Root Cellar',
      rows: [
        '...........',
        '.......S...',
        '..SE.SB..^.',
        '...####....',
        '.^......S..',
        '...........',
        '..#####..01',
        '....^..####',
      ],
    },
    {
      title: 'Mossy Counterweight',
      rows: [
        '...........',
        '...........',
        '....###E...',
        '.......###.',
        '.^S...S.B..',
        '...S...##..',
        '10S.###....',
        '###........',
      ],
    },
    {
      title: 'Cedar Overhang',
      rows: [
        '...........',
        '.......S.E.',
        '.........##',
        '.....S...S.',
        '......###..',
        '.......S...',
        '10.B.###...',
        '####.^.....',
      ],
    },
  ],
  moonhollow: [
    {
      title: 'Moonlit Spire',
      rows: [
        '............',
        '......S.....',
        '.S.....#E#..',
        '........##..',
        '..B##.^.....',
        '.##.........',
        '.S....B.....',
        '10..S##.....',
        '###.........',
      ],
    },
    {
      title: 'Elder Hollow',
      rows: [
        '............',
        '..........E.',
        '..S......###',
        '.###........',
        '.......S....',
        '...B..###...',
        '..###....S..',
        '....^..B.01.',
        '....^..#####',
      ],
    },
    {
      title: 'Starlight Stones',
      rows: [
        '............',
        '........S...',
        '........E.S.',
        '...B....##..',
        '.S.##..###..',
        '.####.......',
        '..S....^....',
        '10.B........',
        '####......^.',
      ],
    },
    {
      title: 'Lantern Bough',
      rows: [
        '............',
        '.......S....',
        '......S...E.',
        '....^.###.##',
        '.....##S.B..',
        '.....^..###.',
        '....SB......',
        '10...###....',
        '####........',
      ],
    },
  ],
};

const FOREST_ADJECTIVES = [
  'Moonlit', 'Mossy', 'Velvet', 'Silver', 'Whispering', 'Dewy', 'Starlit',
  'Misty', 'Fern', 'Hollow', 'Twilight', 'Amber', 'Nocturnal', 'Bramble',
  'Lichen', 'Clover', 'Cedar', 'Shadow',
];

const FOREST_NOUNS = [
  'Glade', 'Ledge', 'Burrow', 'Canopy', 'Creek', 'Arch', 'Thicket',
  'Hollow', 'Spire', 'Trail', 'Perch', 'Grove', 'Bridge', 'Root',
  'Crossing', 'Nook', 'Dell', 'Bough',
];

function makeTitle(rng) {
  const adj = FOREST_ADJECTIVES[Math.floor(rng() * FOREST_ADJECTIVES.length)];
  const noun = FOREST_NOUNS[Math.floor(rng() * FOREST_NOUNS.length)];
  return `${adj} ${noun}`;
}

// ---------------------------------------------------------------------------
// Procedural Forest Level Generator (Structured Forest Architecture + BFS Verification)
// ---------------------------------------------------------------------------

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function buildCandidate(rng, cfg) {
  const W = cfg.width;
  const H = cfg.height;
  const grid = Array.from({ length: H }, () => new Array(W).fill(TILE.EMPTY));

  // Decide start side (left-to-right or right-to-left)
  const leftStart = rng() < 0.72;

  // 1. Starting platform near bottom-left (or bottom-right)
  const startY = H - randInt(rng, 2, 2); // H-2 (so ground is at H-1 or H-2)
  const groundY = H - 1;
  const startPlatW = randInt(rng, 3, 4);
  const startPlatX = leftStart ? 0 : W - startPlatW;
  for (let x = startPlatX; x < startPlatX + startPlatW; x++) {
    grid[groundY][x] = TILE.GROUND;
  }

  // Place starting train (length 2) resting on start platform
  let startTrain;
  if (leftStart) {
    startTrain = [
      { x: startPlatX + 1, y: groundY - 1 },
      { x: startPlatX, y: groundY - 1 },
    ];
  } else {
    startTrain = [
      { x: startPlatX + startPlatW - 2, y: groundY - 1 },
      { x: startPlatX + startPlatW - 1, y: groundY - 1 },
    ];
  }

  // 2. Build 2 to 4 floating mossy islands / ledges at ascending heights
  const numPlatforms = randInt(rng, 3, 4);
  const platforms = [{ x: startPlatX, y: groundY, w: startPlatW }];

  for (let i = 0; i < numPlatforms; i++) {
    const pw = randInt(rng, 2, 3);
    const py = randInt(rng, 2, H - 2);
    const px = randInt(rng, 1, W - pw - 1);

    // Avoid overlapping start train cells
    let conflicts = false;
    for (let x = px; x < px + pw; x++) {
      if (py === groundY - 1 && x >= startPlatX && x < startPlatX + startPlatW) {
        conflicts = true;
      }
      // Keep 1 cell vertical clearance above start train
      if (py === groundY - 2 && x >= startPlatX && x < startPlatX + startPlatW) {
        conflicts = true;
      }
    }
    if (conflicts) continue;

    for (let x = px; x < px + pw; x++) {
      grid[py][x] = TILE.GROUND;
    }
    platforms.push({ x: px, y: py, w: pw });
  }

  // 3. Place an elevated exit ledge on the opposite side (or high center)
  const exitY = randInt(rng, 1, Math.min(3, H - 4));
  const exitX = leftStart
    ? randInt(rng, Math.max(3, W - 4), W - 2)
    : randInt(rng, 1, Math.min(3, W - 4));

  // Put a small ground perch directly under the exit (or 1 tile below) so it looks like a hollow tree perch
  if (exitY + 1 < H) {
    grid[exitY + 1][exitX] = TILE.GROUND;
    if (exitX + 1 < W && rng() < 0.7) grid[exitY + 1][exitX + 1] = TILE.GROUND;
    else if (exitX - 1 >= 0 && rng() < 0.7) grid[exitY + 1][exitX - 1] = TILE.GROUND;
  }
  grid[exitY][exitX] = TILE.EXIT;

  // Keep space above exit clear
  if (exitY - 1 >= 0 && grid[exitY - 1][exitX] === TILE.GROUND) {
    grid[exitY - 1][exitX] = TILE.EMPTY;
  }

  const occupied = new Set();
  occupied.add(cellKey(exitX, exitY));
  for (const seg of startTrain) occupied.add(cellKey(seg.x, seg.y));

  const isFree = (x, y) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    if (grid[y][x] !== TILE.EMPTY) return false;
    return !occupied.has(cellKey(x, y));
  };

  // 4. Place stray shrews at interesting perches (some above ledges, some over gaps!)
  const targetStrays = randInt(rng, cfg.straysMin, cfg.straysMax);
  const startStrays = [];
  let guard = 0;
  while (startStrays.length < targetStrays && guard < 80) {
    guard++;
    const sx = randInt(rng, 1, W - 2);
    const sy = randInt(rng, 1, H - 2);
    if (!isFree(sx, sy)) continue;
    // Prefer positions near platforms (within 1-2 tiles) so they act as climbers/stepping stones
    let nearGround = false;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H && grid[ny][nx] === TILE.GROUND) {
          nearGround = true;
        }
      }
    }
    if (!nearGround) continue;
    // Don't cluster strays right next to each other
    let tooClose = false;
    for (const st of startStrays) {
      if (Math.abs(st.x - sx) + Math.abs(st.y - sy) <= 1) tooClose = true;
    }
    if (tooClose) continue;
    startStrays.push({ x: sx, y: sy });
    occupied.add(cellKey(sx, sy));
  }

  if (startStrays.length < cfg.straysMin) return null;

  // 5. Place pushable mossy stones (must rest on ground so they start settled)
  const startStones = [];
  if (cfg.stones > 0) {
    let stoneTries = 0;
    while (startStones.length < cfg.stones && stoneTries < 60) {
      stoneTries++;
      const bx = randInt(rng, 1, W - 2);
      const by = randInt(rng, 1, H - 2);
      if (!isFree(bx, by)) continue;
      if (by + 1 >= H || grid[by + 1][bx] !== TILE.GROUND) continue;
      // Ensure at least one horizontal neighbor is free so the shrew can actually push it
      if (!isFree(bx - 1, by) && !isFree(bx + 1, by)) continue;
      startStones.push({ x: bx, y: by });
      occupied.add(cellKey(bx, by));
    }
  }

  // 6. Place thorny brambles on Canopy / Deepwood / Moonhollow
  if (cfg.brambles) {
    const brambleCount = randInt(rng, 1, cfg.id === 'moonhollow' ? 4 : 3);
    let bTries = 0;
    let placed = 0;
    while (placed < brambleCount && bTries < 50) {
      bTries++;
      const bx = randInt(rng, 1, W - 2);
      const by = randInt(rng, 2, H - 1);
      if (!isFree(bx, by)) continue;
      // Avoid placing bramble directly adjacent to start train head
      if (Math.abs(bx - startTrain[0].x) + Math.abs(by - startTrain[0].y) <= 1) continue;
      // Prefer placing brambles next to ground or in gaps
      grid[by][bx] = TILE.BRAMBLE;
      occupied.add(cellKey(bx, by));
      placed++;
    }
  }

  return {
    width: W,
    height: H,
    grid,
    exit: { x: exitX, y: exitY },
    startTrain,
    startStrays,
    startStones,
    difficulty: cfg.id,
  };
}

/**
 * Score how interesting a solved candidate is (prefers vertical climbs, direction changes,
 * gravity drops, and non-trivial par within target band).
 */
function scoreCandidate(level, solved, cfg) {
  const { par, solution } = solved;
  let score = 0;

  // Par in target window
  if (par >= cfg.parMin && par <= cfg.parMax) {
    score += 50;
  } else if (par >= Math.max(6, cfg.parMin - 3) && par <= cfg.parMax + 6) {
    score += 20;
  } else {
    return -100;
  }

  // Count upward moves (climbing & cantilevering make trails interesting!)
  let ups = 0;
  let turns = 0;
  for (let i = 0; i < solution.length; i++) {
    if (solution[i] === 'up') ups++;
    if (i > 0 && solution[i] !== solution[i - 1]) turns++;
  }
  if (ups < 2) return -50;
  score += Math.min(20, ups * 3);
  score += Math.min(20, turns * 2);

  // Simulate solution to see if gravity drops or stone pushes actually occur
  let st = createInitialState(level);
  let totalFalls = 0;
  let totalPushes = 0;
  for (const dir of solution) {
    const res = stepState(level, st, dir);
    if (!res.valid) return -100;
    if (res.events.fallSteps > 0) totalFalls++;
    if (res.events.pushedStones > 0) totalPushes++;
    st = res.state;
  }
  score += Math.min(18, totalFalls * 6);
  if (cfg.stones > 0) {
    score += totalPushes > 0 ? 30 : -10;
  }

  return score;
}

/**
 * Generate a guaranteed-solvable puzzle for `(seed, difficulty)`.
 * Always finishes quickly (< ~200ms) with a deterministic curated fallback bank if needed.
 */
export function generateLevel(seed, difficulty = 'canopy', customOpts = null) {
  const baseCfg = DIFFICULTIES[difficulty] || DIFFICULTIES.canopy;
  const cfg = customOpts
    ? {
        ...baseCfg,
        width: Math.max(8, Math.min(13, Number(customOpts.width) || baseCfg.width)),
        height: Math.max(6, Math.min(10, Number(customOpts.height) || baseCfg.height)),
        straysMin: Math.max(2, Math.min(5, Number(customOpts.strays) || baseCfg.straysMin)),
        straysMax: Math.max(2, Math.min(5, Number(customOpts.strays) || baseCfg.straysMax)),
        stones: Math.max(0, Math.min(2, Number(customOpts.stones ?? baseCfg.stones))),
        brambles: customOpts.brambles !== undefined ? Boolean(customOpts.brambles) : baseCfg.brambles,
      }
    : baseCfg;

  const seedStr = String(seed ?? 'shrew-1');
  const rng = mulberry32(hashSeed(`${seedStr}:${cfg.id}:${cfg.width}x${cfg.height}:${cfg.stones}:${cfg.brambles}`));
  const title = makeTitle(rng);

  let best = null;
  let bestScore = -Infinity;
  const maxAttempts = 36;
  const bfsBudget = cfg.stones > 0 ? 4500 : 5500;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const cand = buildCandidate(rng, cfg);
    if (!cand) continue;

    const solved = solveLevel(cand, bfsBudget);
    if (!solved.solvable) continue;

    const score = scoreCandidate(cand, solved, cfg);
    if (score > bestScore) {
      bestScore = score;
      best = {
        ...cand,
        par: solved.par,
        solution: solved.solution,
        seed: seedStr,
        title,
      };
      // Early exit once we find a genuinely great puzzle
      if (bestScore >= 82) break;
    }
  }

  if (best && bestScore >= 40) {
    return best;
  }

  // Deterministic fallback from curated bank (mirrorable for extra variety)
  const bank = CURATED_BANK[cfg.id] || CURATED_BANK.canopy;
  const idx = hashSeed(seedStr) % bank.length;
  const template = bank[idx];
  let fallback = parseAsciiLevel(template.rows, {
    difficulty: cfg.id,
    seed: seedStr,
    title: template.title,
  });
  if ((hashSeed(`${seedStr}:mirror`) & 1) === 1) {
    fallback = mirrorLevelHorizontal(fallback);
  }
  return fallback;
}

export function getCuratedBank() {
  return CURATED_BANK;
}
