// Shrew Train · The acrobatic troupe: who carries whom, and who is who.
// Pure and DOM-free, so Node tests can check that no shrew is ever left floating.

import { TILE, DIRS, computeSupport, hashSeed, mulberry32 } from './engine.js';

/**
 * Coats, builds and costumes. The first entry always leads; the others are dealt out
 * per trail, so every caravan is a different line-up and strays keep their look aboard.
 */
export const CAST = Object.freeze([
  { id: 'honey', shade: '#6e4138', middle: '#ba7a55', light: '#efc086', cream: '#f4d6a9', costume: 'leaves' },
  { id: 'thistle', shade: '#5c4350', middle: '#98727a', light: '#d2aaa0', cream: '#f4d9b8', costume: 'scarf', size: 1, girth: 1.02 },
  { id: 'ember', shade: '#7a3426', middle: '#c8663a', light: '#f5a765', cream: '#ffe6c4', mark: 'blaze', costume: 'acorn', size: 0.97, girth: 0.97 },
  { id: 'juniper', shade: '#3b4660', middle: '#6b7f9c', light: '#b0c3d0', cream: '#eef0e6', costume: 'bluebells', size: 1.02, girth: 1 },
  { id: 'sorrel', shade: '#3f2726', middle: '#7a4b3a', light: '#b98058', cream: '#e6bd8d', mark: 'stripe', costume: 'ruff', size: 1.05, girth: 1.06 },
  { id: 'oat', shade: '#92705a', middle: '#d3ae83', light: '#f8e0b2', cream: '#fff3da', mark: 'spots', costume: 'bowtie', size: 0.95, girth: 1.05 },
  { id: 'soot', shade: '#27242f', middle: '#4b4656', light: '#8c8593', cream: '#d9ccc4', costume: 'sash', lid: '#f1dcc4', size: 1, girth: 0.96 },
  { id: 'clover', shade: '#6d5248', middle: '#d9c4ab', light: '#fbeed6', cream: '#fff6e4', mark: 'patches', costume: 'toadstool', size: 1.03, girth: 1.07 },
  { id: 'plum', shade: '#4f3352', middle: '#8b6290', light: '#caa0c0', cream: '#f3dcd8', costume: 'mask', size: 0.96, girth: 0.98 },
  { id: 'nettle', shade: '#454a35', middle: '#808262', light: '#bfbd8d', cream: '#ede3bd', mark: 'stripe', costume: 'plume', size: 1.01, girth: 0.95 },
].map(Object.freeze));

const spotKey = (p) => `${p.x},${p.y}`;

/** Deal a cast for one trail: starting followers first, then each stray by its nest. */
export function castLevel(level) {
  const deck = CAST.map((_, i) => i).slice(1);
  const seed = JSON.stringify([level.grid, level.startTrain, level.startStrays]);
  const random = mulberry32(hashSeed(seed));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const deal = (n) => deck[n % deck.length];
  const followers = Math.max(0, level.startTrain.length - 1);
  return {
    train: [0, ...Array.from({ length: followers }, (_, i) => deal(i))],
    strays: new Map(level.startStrays.map((p, i) => [spotKey(p), deal(followers + i)])),
  };
}

/**
 * Members aboard, leader first. `previous` keeps recruits in the order they joined;
 * undoing past a recruit simply shortens the list.
 */
export function castTrain(cast, state, previous = cast.train) {
  const aboard = previous.slice(0, state.train.length);
  if (aboard.length < state.train.length) {
    const asleep = new Set(state.strays.map(spotKey));
    for (const [spot, member] of cast.strays) {
      if (aboard.length >= state.train.length) break;
      if (!asleep.has(spot) && !aboard.includes(member)) aboard.push(member);
    }
  }
  while (aboard.length < state.train.length) aboard.push(1 + aboard.length % (CAST.length - 1));
  return aboard;
}

export function strayMember(cast, spot) {
  return cast?.strays.get(spotKey(spot)) ?? 1;
}

const POSTURES = {
  up: { below: 'tower', above: 'dangle', beside: 'tower' },
  down: { below: 'handstand', above: 'dive', beside: 'dive' },
  side: { below: 'perch', above: 'sling', beside: 'plank' },
};

/**
 * Trace every shrew's weight back to solid footing and give it a pose that could carry it.
 *
 * Each entry has `parent` — the shrew holding this one up (-1 when standing on solid
 * ground, null when nothing does) — plus `load`, how many troupe-mates hang on it in turn.
 */
export function planTroupe(level, { train, strays, stones, facing }, falling = false) {
  const n = train.length;
  const key = (x, y) => y * level.width + x;
  const nests = new Set(strays.map(({ x, y }) => key(x, y)));
  const { groundedStones } = computeSupport(level, train, strays, stones);
  const rocks = new Set();
  const cargo = new Set();
  stones.forEach(({ x, y }, i) => (groundedStones.has(i) ? rocks : cargo).add(key(x, y)));
  const cells = new Map(train.map(({ x, y }, i) => [key(x, y), i]));

  const footings = train.map(({ x, y }) => {
    const below = y + 1;
    if (falling || below < 0 || below >= level.height) return null;
    if (level.grid[below][x] === TILE.GROUND) return 'ground';
    if (nests.has(key(x, below))) return 'nest';
    if (rocks.has(key(x, below))) return 'stone';
    return null;
  });

  // Shortest load path to the ground. Standing on a back is sturdier than being held out sideways.
  const cost = footings.map((f) => (f ? 0 : Infinity));
  const parent = footings.map((f) => (f ? -1 : null));
  const settled = new Array(n).fill(false);
  const order = [];
  for (;;) {
    let at = -1;
    for (let i = 0; i < n; i++) {
      if (!settled[i] && cost[i] < Infinity && (at < 0 || cost[i] < cost[at])) at = i;
    }
    if (at < 0) break;
    settled[at] = true;
    order.push(at);
    const relax = (i, price) => {
      if (i === undefined || i < 0 || i >= n || settled[i] || cost[at] + price >= cost[i]) return;
      cost[i] = cost[at] + price;
      parent[i] = at;
    };
    relax(cells.get(key(train[at].x, train[at].y - 1)), 1);
    for (const i of [at - 1, at + 1]) {
      if (i >= 0 && i < n) relax(i, train[i].y === train[at].y ? 2 : train[i].y < train[at].y ? 1 : 1.8);
    }
  }
  const load = new Array(n).fill(0);
  const depth = new Array(n).fill(0);
  for (const i of order) if (parent[i] >= 0) depth[i] = depth[parent[i]] + 1;
  for (const i of [...order].reverse()) if (parent[i] >= 0) load[parent[i]] += load[i] + 1;

  // A body points at the tail it follows. Vertical bodies keep the nearest sideways heading.
  const headings = train.map((p, i) => {
    const from = i === 0 ? train[1] : p;
    const to = i === 0 ? p : train[i - 1];
    if (!from) return DIRS[facing] || DIRS.right;
    return { dx: Math.sign(to.x - from.x), dy: Math.sign(to.y - from.y) };
  });
  const faces = headings.map((h, i) => {
    for (let reach = 0; reach < n; reach++) {
      const near = headings[i - reach]?.dx || headings[i + reach]?.dx;
      if (near) return near;
    }
    return facing === 'left' ? -1 : 1;
  });

  // Nobody stands on their nose once there is moss to stand on.
  const headingOf = (i) => (headings[i].dy < 0 ? 'up' : headings[i].dy > 0 && !footings[i] ? 'down' : 'side');

  return train.map((p, i) => {
    const grounded = Boolean(footings[i]);
    const held = parent[i];
    const heading = headingOf(i);
    const under = cells.get(key(p.x, p.y + 1));
    // The neighbour directly beneath who is not already holding this one through the chain.
    const step = under !== undefined && Math.abs(under - i) > 1 && held === under ? under : null;
    const carrying = !falling && cargo.has(key(p.x, p.y - 1));
    let pull = 0;
    for (let j = 0; j < n; j++) if (parent[j] === i) pull += train[j].x - p.x;
    let posture;
    if (falling || held === null) posture = 'tumble';
    else if (grounded) {
      const lifting = i > 0 && !footings[i - 1] && train[i - 1].y < p.y;
      posture = lifting ? 'porter' : carrying ? 'strongman' : load[i] > 0 ? 'anchor' : 'relaxed';
    } else if (carrying && heading === 'side') posture = 'strongman';
    else {
      const from = train[held];
      posture = POSTURES[heading][from.y > p.y ? 'below' : from.y < p.y ? 'above' : 'beside'];
    }
    return {
      posture, heading, face: faces[i], grounded, footing: footings[i],
      parent: held, step, carrying,
      // Resting on a level back, which sits lower than a pair of raised palms.
      onBack: step !== null || (posture === 'handstand' && headingOf(held) === 'side'), load: load[i], depth: depth[i], pull,
      // Whether the tail behind this shrew is a working hold rather than a stroll.
      linked: i < n - 1 && !falling && !((grounded || step !== null) && footings[i + 1]),
    };
  });
}
