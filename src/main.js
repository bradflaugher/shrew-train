// Shrew Train — Main controller wiring engine, 2D nocturnal renderer, audio, keyboard,
// touch/swipe/D-pad/tap-adjacent, gamepad, URL seeds/daily, and localStorage persistence.
//
// Input model: every source (keys, swipe, D-pad, tap, gamepad) funnels into handleMove(),
// which returns whether a held input may keep repeating. Dialogs are fully drivable from
// the keyboard and a gamepad through one shared focus-navigation path.

import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  createInitialState,
  cloneState,
  stepState,
  getHint,
  generateLevel,
  getDailySeed,
  getTodayISO,
} from './engine.js';
import { Renderer2D, THEMES, THEME_ORDER } from './renderer2d.js';
import { SoundFX } from './audio.js';
import { GamepadController } from './gamepad.js';
import { icon, hydrateIcons } from './icons.js';
import { HoldRepeater, SwipeTracker, adjacentDirection } from './input.js';

const STORAGE_KEY = 'shrew-train:v1';
const OVERLAY_IDS = ['drawer-difficulty', 'modal-daily', 'modal-help', 'modal-win'];
const BACKDROP_IDS = ['top-bar', 'stage', 'bottom-dock'];
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

const KEY_DIRS = {
  arrowup: 'up', w: 'up',
  arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left',
  arrowright: 'right', d: 'right',
};

// Comfortable hold-to-repeat cadences (ms): moves keep pace with the 130 ms step
// animation, undo rewinds a little faster.
const MOVE_REPEAT = { delay: 240, interval: 135 };
const UNDO_REPEAT = { delay: 360, interval: 105 };

const $ = (id) => document.getElementById(id);

function loadStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function haptic(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // vibration unsupported or blocked
  }
}

function saveStorage(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota/private mode errors
  }
}

class ShrewTrainApp {
  constructor() {
    this.store = loadStorage();
    this.themeId = THEMES[this.store.theme] ? this.store.theme : 'moonlit';
    this.difficulty = DIFFICULTIES[this.store.difficulty] ? this.store.difficulty : 'canopy';
    this.levelNum = Number(this.store.levelNum) > 0 ? Number(this.store.levelNum) : 1;
    this.streak = Number(this.store.streak) || 0;
    this.muted = Boolean(this.store.muted);
    this.dailyRecords = this.store.dailyRecords || {};
    this.isDaily = false;
    this.dailyDate = getTodayISO();
    this.customOpts = null;

    this.level = null;
    this.state = null;
    this.history = [];
    this.toastTimer = null;
    this.winTimer = null;
    this.landTimer = null;
    this.lastFocus = null;
    this.overlayOpenedAt = 0;
    this.lastNextAt = 0;
    this.navMode = null;
    this.hudPrev = {};
    this.keyHold = new HoldRepeater(MOVE_REPEAT);
    this.padHold = new HoldRepeater(MOVE_REPEAT);
    this.undoHold = new HoldRepeater(UNDO_REPEAT);

    this.sound = new SoundFX();
    this.sound.setMuted(this.muted);

    this.renderer = new Renderer2D($('game-canvas'));
    this.gamepad = new GamepadController({
      onActivity: () => this.setNavMode('keys'),
      onMove: (dir) => {
        if (this.hasOpenOverlay()) return this.navigateOverlay(dir);
        return this.handleMove(dir);
      },
      onCancel: () => {
        if (!this.hasOpenOverlay()) return false;
        this.closeAllOverlays();
        return true;
      },
      onUndo: () => (this.hasOpenOverlay() ? false : this.undo()),
      onReset: () => { if (!this.hasOpenOverlay()) this.resetLevel(); },
      onHint: () => { if (!this.hasOpenOverlay()) this.requestHint(); },
      onConfirm: () => {
        if (this.hasOpenOverlay()) this.activateOverlayFocus();
        else if (this.state && this.state.status !== 'playing' && this.state.status !== 'won') this.undo();
      },
      onMenu: () => this.toggleDrawer('drawer-difficulty'),
      onHelp: () => this.toggleDrawer('modal-help'),
    });
  }

  init() {
    hydrateIcons(document);
    this.applyTheme(this.themeId, false);
    this.renderMuteButton();
    this.setupFullscreenButton();
    this.buildPresetGrid();
    this.bindUI();
    this.bindInputs();
    this.setNavMode(window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'pointer' : 'keys');

    // Check URL params (?daily=YYYY-MM-DD or ?seed=...&diff=...)
    const params = new URLSearchParams(window.location.search);
    const dailyParam = params.get('daily');
    const seedParam = params.get('seed');
    const diffParam = params.get('diff');

    if (diffParam && DIFFICULTIES[diffParam]) {
      this.difficulty = diffParam;
    }

    if (dailyParam) {
      this.startDaily(dailyParam);
    } else if (seedParam) {
      this.startSeed(seedParam, this.difficulty);
    } else {
      this.startTrail(this.levelNum, this.difficulty);
    }

    this.syncLayout();
    this.renderer.start();
    this.gamepad.start();
  }

  /** Tell the renderer which rectangle of the viewport is free of HUD and controls. */
  syncLayout() {
    this.renderer.resize();
    const r = $('stage').getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      this.renderer.setPlayArea({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }

  /** 'keys' (keyboard / gamepad: show focus rings) or 'pointer' (touch / mouse: show tap hints). */
  setNavMode(mode) {
    if (this.navMode === mode) return;
    this.navMode = mode;
    document.documentElement.dataset.nav = mode;
    this.renderer.setTapHints(mode === 'pointer');
  }

  toggleMute(notify = true) {
    this.muted = !this.muted;
    this.sound.setMuted(this.muted);
    this.renderMuteButton();
    this.persist();
    if (notify) this.showToast(this.muted ? 'Sound muted' : 'Sound on');
  }

  persist() {
    saveStorage({
      theme: this.themeId,
      difficulty: this.difficulty,
      levelNum: this.levelNum,
      streak: this.streak,
      muted: this.muted,
      dailyRecords: this.dailyRecords,
    });
  }

  applyTheme(themeId, notify = true) {
    this.themeId = THEMES[themeId] ? themeId : 'moonlit';
    document.documentElement.dataset.theme = this.themeId;
    this.renderer.setTheme(this.themeId);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', THEMES[this.themeId].skyMid);
    this.persist();
    if (notify) this.showToast(`Theme: ${THEMES[this.themeId].name}`);
  }

  cycleTheme() {
    const idx = THEME_ORDER.indexOf(this.themeId);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    this.applyTheme(next, true);
  }

  renderMuteButton() {
    const btn = $('btn-mute');
    btn.innerHTML = icon(this.muted ? 'mute' : 'sound');
    btn.setAttribute('aria-pressed', String(this.muted));
    btn.setAttribute('aria-label', this.muted ? 'Unmute sound' : 'Mute sound');
  }

  setupFullscreenButton() {
    const btn = $('btn-fullscreen');
    if (!document.fullscreenEnabled) return;
    btn.classList.remove('hidden');
    const sync = () => {
      const active = Boolean(document.fullscreenElement);
      btn.setAttribute('aria-pressed', String(active));
      btn.innerHTML = icon(active ? 'fullscreenExit' : 'fullscreen');
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
  }

  toggleFullscreen() {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  buildPresetGrid() {
    const grid = $('preset-grid');
    grid.innerHTML = '';
    for (const id of DIFFICULTY_ORDER) {
      const cfg = DIFFICULTIES[id];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.dataset.diff = id;
      card.innerHTML = `
        <span class="preset-title">${cfg.label}</span>
        <span class="preset-sub">${cfg.subtitle}</span>
        <span class="preset-meta">${cfg.width}×${cfg.height} · Par ${cfg.parMin}–${cfg.parMax}</span>
      `;
      card.addEventListener('click', () => {
        this.difficulty = id;
        this.customOpts = null;
        this.isDaily = false;
        this.persist();
        this.closeAllOverlays();
        this.startTrail(this.levelNum, this.difficulty);
        this.showToast(`${cfg.label} Woods`);
      });
      grid.appendChild(card);
    }
    this.syncPresetActive();
  }

  syncPresetActive() {
    document.querySelectorAll('.preset-card').forEach((el) => {
      el.classList.toggle('active', !this.customOpts && el.dataset.diff === this.difficulty);
    });
  }

  startTrail(num, diff = this.difficulty) {
    this.isDaily = false;
    this.levelNum = num;
    this.difficulty = diff;
    const seed = `trail-${diff}-${num}`;
    this.loadLevel(seed, diff, this.customOpts);
    this.persist();
    // Leaving a shared ?seed= / ?daily= link: tidy the address bar so a refresh stays on the trail.
    if (window.location.search && window.history && window.history.replaceState) {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch {
        // sandboxed or file:// origin
      }
    }
  }

  startSeed(seed, diff = this.difficulty, customOpts = null) {
    this.isDaily = false;
    this.customOpts = customOpts;
    this.loadLevel(seed, diff, customOpts);
  }

  startDaily(dateStr = getTodayISO()) {
    const daily = getDailySeed(dateStr);
    this.isDaily = true;
    this.dailyDate = daily.date;
    this.customOpts = null;
    this.loadLevel(daily.seed, daily.difficulty, null);
  }

  loadLevel(seed, diff, customOpts = null) {
    this.closeAllOverlays();
    this.cancelPending();
    this.level = generateLevel(seed, diff, customOpts);
    this.state = createInitialState(this.level);
    this.history = [];
    this.hudPrev = {};
    this.renderer.setLevel(this.level, this.state);
    this.updateHUD();
    this.syncPresetActive();
  }

  /** Drop timers and held inputs that belong to the previous board position. */
  cancelPending() {
    clearTimeout(this.winTimer);
    clearTimeout(this.landTimer);
    this.winTimer = null;
    this.landTimer = null;
    this.keyHold.stop();
    this.padHold.stop();
    this.undoHold.stop();
  }

  nextLevel() {
    // A double-tap on Next (or a held Enter) must not skip two trails.
    const now = performance.now();
    if (now - this.lastNextAt < 320) return;
    this.lastNextAt = now;
    if (this.isDaily) {
      this.startTrail(this.levelNum, this.difficulty);
      return;
    }
    this.levelNum += 1;
    this.startTrail(this.levelNum, this.difficulty);
  }

  /**
   * Apply one move. Returns true when a held input may keep repeating, false when it
   * should stop (blocked, fell, recruited the last stray, won, or the game is not live).
   */
  handleMove(dir) {
    if (!this.level || !this.state) return false;
    if (this.hasOpenOverlay()) return false;
    if (this.state.status !== 'playing') return false;

    const prev = cloneState(this.state);
    const res = stepState(this.level, this.state, dir);
    if (!res.valid) {
      this.renderer.bump(dir);
      this.sound.playBump();
      return false;
    }

    this.history.push(prev);
    this.state = res.state;
    const timing = this.renderer.transitionState(prev, this.state, res.events) || {};
    const ev = res.events;

    // Sound effects
    if (ev.won) {
      this.sound.playWin();
      this.gamepad.rumble(220, 0.6);
      haptic([18, 60, 18, 60, 40]);
      this.onWin(timing.duration || 0);
    } else if (ev.died) {
      this.sound.playOops(ev.deathReason);
      this.gamepad.rumble(180, 0.9);
      haptic([30, 50, 30]);
    } else if (ev.recruited) {
      this.sound.playRecruit(this.state.train.length);
      this.gamepad.rumble(60, 0.35);
      haptic(12);
      if (this.state.strays.length === 0) {
        this.showToast('All shrews aboard — the burrow is open!');
      }
    } else if (ev.pushedStones > 0) {
      this.sound.playStonePush();
    } else {
      this.sound.playStep(this.state.train.length);
    }

    if (!ev.died && !ev.won && ev.fallSteps > 0) {
      // The thump lands exactly when the caravan touches down on screen.
      clearTimeout(this.landTimer);
      this.landTimer = setTimeout(() => {
        this.sound.playLand(ev.fallSteps);
        this.gamepad.rumble(50 + ev.fallSteps * 15, 0.3 + Math.min(0.4, ev.fallSteps * 0.1));
        haptic(8);
      }, Math.max(0, timing.landAt || 95));
    }

    this.updateHUD();
    return !(ev.died || ev.won || ev.fallSteps > 0 || ev.recruited);
  }

  /** Step back one move. Returns false when there is nothing left to undo. */
  undo() {
    if (this.history.length === 0) return false;
    if (this.hasOpenOverlay()) return false;
    clearTimeout(this.winTimer);
    clearTimeout(this.landTimer);
    const prev = this.state;
    this.state = this.history.pop();
    this.renderer.transitionState(prev, this.state, { rewind: true });
    this.sound.playUndo();
    this.updateHUD();
    return this.history.length > 0;
  }

  resetLevel() {
    if (!this.level) return;
    this.cancelPending();
    const prev = this.state;
    this.history = [];
    this.state = createInitialState(this.level);
    this.renderer.transitionState(prev, this.state, { rewind: true });
    this.sound.playUndo();
    this.updateHUD();
  }

  requestHint() {
    if (!this.level || !this.state) return;
    if (this.state.status === 'won') return;
    if (this.state.status !== 'playing') {
      // The oops banner already offers Undo / Reset — give it a shake instead of a second message.
      const banner = $('oops-banner');
      banner.classList.remove('nudge');
      void banner.offsetWidth;
      banner.classList.add('nudge');
      return;
    }
    const hint = getHint(this.level, this.state, 16000);
    if (!hint.solvable || !hint.nextDir) {
      this.showToast('Dead end from here — try Undo (Z)!');
      return;
    }
    this.renderer.setHint(hint.nextDir);
    const label = hint.nextDir.charAt(0).toUpperCase() + hint.nextDir.slice(1);
    this.showToast(`Hint: Move ${label} (${hint.remaining} to burrow)`);
  }

  onWin(animMs = 0) {
    this.streak += 1;
    if (this.isDaily) {
      const prevBest = this.dailyRecords[this.dailyDate];
      if (!prevBest || this.state.moves < prevBest) {
        this.dailyRecords[this.dailyDate] = this.state.moves;
      }
    }
    this.persist();

    const par = this.level.par || this.state.moves;
    const diff = this.state.moves - par;
    let headline = 'Safe in the Burrow!';
    if (diff <= 0) headline = 'Perfect Caravan!';
    else if (diff <= 2) headline = 'Moonlit Master!';

    $('win-title').textContent = headline;
    $('win-detail').textContent = `Cleared in ${this.state.moves} moves (Par ${par})`;

    const badges = [];
    if (diff <= 0) badges.push('<span class="win-badge gold">At Par</span>');
    if (this.isDaily) badges.push(`<span class="win-badge gold">Daily ${this.dailyDate}</span>`);
    badges.push(`<span class="win-badge">${this.state.train.length} Shrews</span>`);
    badges.push(`<span class="win-badge">Streak ${this.streak}</span>`);
    $('win-badges').innerHTML = badges.join('');

    // Let the caravan reach the burrow and the fireflies burst before the card slides in.
    const level = this.level;
    clearTimeout(this.winTimer);
    this.winTimer = setTimeout(() => {
      if (this.level === level && this.state.status === 'won') this.openOverlay('modal-win');
    }, animMs + 520);
  }

  updateHUD() {
    if (!this.level || !this.state) return;
    if (this.isDaily) {
      $('hud-level-k').textContent = 'Daily';
      $('hud-level').textContent = this.dailyDate.slice(5);
    } else {
      $('hud-level-k').textContent = 'Trail';
      $('hud-level').textContent = String(this.levelNum).padStart(2, '0');
    }
    $('hud-par').textContent = this.level.par > 0 ? String(this.level.par) : '—';
    this.setStat('hud-moves', String(this.state.moves));
    this.setStat('hud-shrews', this.state.strays.length === 0 ? 'Open' : String(this.state.strays.length));
    this.setStat('hud-streak', String(this.streak));
    $('lbl-diff').textContent = this.customOpts ? 'Custom' : (DIFFICULTIES[this.level.difficulty]?.label || 'Canopy');

    $('btn-undo').disabled = this.history.length === 0;

    // Show gentle non-blocking oops banner when fallen or brambled
    const oops = $('oops-banner');
    if (this.state.status === 'fell') {
      $('oops-text').textContent = 'Tumbled into the mist!';
      oops.classList.remove('hidden');
    } else if (this.state.status === 'bramble') {
      $('oops-text').textContent = 'Prickled by brambles!';
      oops.classList.remove('hidden');
    } else {
      oops.classList.add('hidden');
    }
  }

  /** Update a scoreboard value, giving it a little pop when it changes mid-level. */
  setStat(id, text) {
    const el = $(id);
    const before = this.hudPrev[id];
    this.hudPrev[id] = text;
    if (el.textContent !== text) el.textContent = text;
    if (before !== undefined && before !== text) {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  showToast(msg) {
    const el = $('stage-toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2400);
  }

  openOverlay(id) {
    const el = $(id);
    if (!el) return;
    const restore = this.lastFocus || document.activeElement;
    this.closeAllOverlays(false);
    this.lastFocus = restore && restore !== document.body ? restore : null;
    this.keyHold.stop();
    this.padHold.stop();
    this.undoHold.stop();
    el.classList.remove('hidden');
    $('scrim').classList.add('show');
    this.overlayOpenedAt = performance.now();
    for (const bid of BACKDROP_IDS) $(bid).inert = true;

    // Land focus on the dialog's main action so Enter / gamepad A just works.
    const target = el.querySelector('.preset-card.active') || el.querySelector('[data-primary]') || el.querySelector(FOCUSABLE);
    if (target) target.focus({ preventScroll: true });
  }

  toggleDrawer(id) {
    const el = $(id);
    if (!el) return;
    if (el.classList.contains('hidden')) {
      this.openOverlay(id);
    } else {
      this.closeAllOverlays();
    }
  }

  closeAllOverlays(restoreFocus = true) {
    const wasOpen = this.hasOpenOverlay();
    OVERLAY_IDS.forEach((id) => {
      const el = $(id);
      if (el) el.classList.add('hidden');
    });
    $('scrim').classList.remove('show');
    for (const bid of BACKDROP_IDS) $(bid).inert = false;
    if (!wasOpen) return;
    const back = this.lastFocus;
    this.lastFocus = null;
    if (!restoreFocus) return;
    if (back && document.contains(back) && !back.disabled) {
      back.focus({ preventScroll: true });
    } else if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
  }

  activeOverlay() {
    for (const id of OVERLAY_IDS) {
      const el = $(id);
      if (el && !el.classList.contains('hidden')) return el;
    }
    return null;
  }

  hasOpenOverlay() {
    return this.activeOverlay() !== null;
  }

  overlayFocusables() {
    const root = this.activeOverlay();
    if (!root) return [];
    return [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
  }

  /** Move dialog focus by ±1 (wrapping). Shared by Tab, arrow keys, and the gamepad. */
  moveOverlayFocus(delta) {
    const items = this.overlayFocusables();
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement);
    const next = idx === -1
      ? (delta > 0 ? 0 : items.length - 1)
      : (idx + delta + items.length) % items.length;
    items[next].focus({ preventScroll: true });
    if (items[next].scrollIntoView) items[next].scrollIntoView({ block: 'nearest' });
  }

  /** Gamepad / arrow-key navigation inside a dialog. Sliders respond to left / right. */
  navigateOverlay(dir) {
    const el = document.activeElement;
    const root = this.activeOverlay();
    if (root && el && root.contains(el) && el.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'left') el.stepDown(); else el.stepUp();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    this.moveOverlayFocus(dir === 'up' || dir === 'left' ? -1 : 1);
    return true;
  }

  /** Gamepad A inside a dialog: press whatever is focused, or the main action. */
  activateOverlayFocus() {
    const root = this.activeOverlay();
    if (!root) return;
    const el = document.activeElement;
    const target = el && root.contains(el) && el.type !== 'range'
      ? el
      : (root.querySelector('[data-primary]') || root.querySelector(FOCUSABLE));
    if (!target) return;
    if (target.type === 'text') target.focus();
    else target.click();
  }

  openDailyModal() {
    const today = getTodayISO();
    const tier = DIFFICULTIES[getDailySeed(today).difficulty];
    $('daily-date').textContent = `${today} · ${tier ? tier.label : 'Canopy'} Woods`;
    const best = this.dailyRecords[today];
    const bestEl = $('daily-best');
    if (best) {
      bestEl.textContent = `Completed today in ${best} moves!`;
      bestEl.classList.remove('hidden');
    } else {
      bestEl.classList.add('hidden');
    }
    this.openOverlay('modal-daily');
  }

  shareUrl(daily = this.isDaily ? this.dailyDate : null) {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    if (daily) {
      url.searchParams.set('daily', daily);
    } else {
      url.searchParams.set('seed', this.level.seed);
      url.searchParams.set('diff', this.level.difficulty);
    }
    return url.toString();
  }

  copyText(text, fallback = text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.showToast('Copied share link!');
      }).catch(() => {
        this.showToast(fallback);
      });
    } else {
      this.showToast(fallback);
    }
  }

  shareCurrent(isWin = false) {
    const url = this.shareUrl();
    if (!isWin) {
      this.copyText(url);
      return;
    }
    const label = this.isDaily ? `Daily ${this.dailyDate}` : `#${this.levelNum}`;
    const text = `Shrew Train ${label} — cleared in ${this.state.moves} moves (Par ${this.level.par})!`;
    // Phones get the native share sheet; everything else copies to the clipboard.
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.share) {
      navigator.share({ title: 'Shrew Train', text, url }).catch((err) => {
        if (!err || err.name !== 'AbortError') this.copyText(`${text} ${url}`, url);
      });
      return;
    }
    this.copyText(`${text} ${url}`, url);
  }

  bindUI() {
    $('btn-daily').addEventListener('click', () => this.openDailyModal());
    $('btn-difficulty').addEventListener('click', () => this.toggleDrawer('drawer-difficulty'));
    $('btn-hint').addEventListener('click', () => this.requestHint());
    $('btn-help').addEventListener('click', () => this.openOverlay('modal-help'));
    $('btn-theme').addEventListener('click', () => this.cycleTheme());
    $('btn-mute').addEventListener('click', () => this.toggleMute());
    $('btn-fullscreen').addEventListener('click', () => this.toggleFullscreen());

    // Undo: press and hold to rewind. Pointer presses act on touch-down; the click
    // handler only serves keyboard / assistive activation (detail === 0).
    const undoBtn = $('btn-undo');
    undoBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.undoHold.start('button', () => this.undo());
    });
    undoBtn.addEventListener('click', (e) => { if (e.detail === 0) this.undo(); });
    const endUndoHold = () => this.undoHold.stop('button');
    window.addEventListener('pointerup', endUndoHold);
    window.addEventListener('pointercancel', endUndoHold);
    $('btn-reset').addEventListener('click', () => this.resetLevel());
    $('btn-new-level').addEventListener('click', () => this.nextLevel());

    $('btn-oops-undo').addEventListener('click', () => this.undo());
    $('btn-oops-reset').addEventListener('click', () => this.resetLevel());

    $('btn-play-daily').addEventListener('click', () => this.startDaily(getTodayISO()));
    $('btn-copy-daily').addEventListener('click', () => this.copyText(this.shareUrl(getTodayISO())));

    $('btn-win-next').addEventListener('click', () => this.nextLevel());
    $('btn-share').addEventListener('click', () => this.shareCurrent(true));
    $('btn-replay-level').addEventListener('click', () => {
      this.closeAllOverlays();
      this.resetLevel();
    });

    // Ignore scrim taps for a beat after opening, so the tail end of a swipe or a
    // rapid double-tap can't dismiss a dialog the player never got to see.
    $('scrim').addEventListener('click', () => {
      if (performance.now() - this.overlayOpenedAt < 380) return;
      this.closeAllOverlays();
    });
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeAllOverlays());
    });

    // Customizer sliders
    const bindSlider = (id, valId) => {
      const el = $(id);
      const val = $(valId);
      el.addEventListener('input', () => { val.textContent = el.value; });
    };
    bindSlider('opt-width', 'val-width');
    bindSlider('opt-height', 'val-height');
    bindSlider('opt-strays', 'val-strays');
    bindSlider('opt-stones', 'val-stones');

    $('btn-apply-custom').addEventListener('click', () => {
      const seedInput = $('opt-seed').value.trim();
      const seed = seedInput || `custom-${Date.now().toString(36)}`;
      const opts = {
        width: Number($('opt-width').value),
        height: Number($('opt-height').value),
        strays: Number($('opt-strays').value),
        stones: Number($('opt-stones').value),
        brambles: $('opt-brambles').checked,
      };
      this.startSeed(seed, this.difficulty, opts);
      this.showToast(`Custom Clearing · ${opts.width}×${opts.height}`);
    });

    this.bindDpad();
  }

  /**
   * On-screen D-pad as one pointer surface: acts on touch-down, repeats while held,
   * and follows the thumb as it slides from arrow to arrow without lifting.
   */
  bindDpad() {
    const pad = $('mobile-dpad');
    const buttons = [...pad.querySelectorAll('.dpad-btn')];
    let activeId = null;
    let current = null;
    let centers = [];

    const measure = () => {
      centers = buttons.map((btn) => {
        const r = btn.getBoundingClientRect();
        return { btn, x: r.left + r.width / 2, y: r.top + r.height / 2, reach: Math.max(r.width, r.height) * 0.95 };
      });
    };

    // Nearest arrow wins, so the gaps and the halo around the pad are live too.
    const buttonAt = (x, y) => {
      let best = null;
      let bestDist = Infinity;
      for (const c of centers) {
        const d = Math.hypot(x - c.x, y - c.y);
        if (d < c.reach && d < bestDist) {
          best = c.btn;
          bestDist = d;
        }
      }
      return best;
    };

    const press = (btn) => {
      if (btn === current) return;
      if (current) current.classList.remove('is-pressed');
      current = btn;
      if (!btn) {
        this.padHold.stop('dpad');
        return;
      }
      btn.classList.add('is-pressed');
      const dir = btn.dataset.dir;
      this.padHold.start('dpad', () => this.handleMove(dir));
    };

    const release = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      press(null);
    };

    pad.addEventListener('pointerdown', (e) => {
      if (activeId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      measure();
      const btn = buttonAt(e.clientX, e.clientY);
      if (!btn) return;
      activeId = e.pointerId;
      try {
        pad.setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone
      }
      press(btn);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      press(buttonAt(e.clientX, e.clientY));
    });
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
    pad.addEventListener('lostpointercapture', release);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());

    // Keyboard / assistive activation (pointer presses were already handled above).
    buttons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (e.detail === 0 && btn.dataset.dir) this.handleMove(btn.dataset.dir);
      });
    });
  }

  bindInputs() {
    const relayout = () => this.syncLayout();
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', relayout);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(relayout).observe($('stage'));
    }

    // Anything held must let go when the window loses focus, or it repeats forever.
    const dropHolds = () => {
      this.keyHold.stop();
      this.padHold.stop();
      this.undoHold.stop();
    };
    window.addEventListener('blur', dropHolds);
    document.addEventListener('visibilitychange', () => { if (document.hidden) dropHolds(); });

    // Belt and braces against browser gestures the CSS can't fully switch off.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    window.addEventListener('pointerdown', () => this.setNavMode('pointer'), true);

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      const overlayOpen = this.hasOpenOverlay();

      if (key === 'escape') {
        if (overlayOpen) {
          e.preventDefault();
          this.closeAllOverlays();
        }
        return;
      }

      const tag = e.target && e.target.tagName;
      const typing = (tag === 'INPUT' && e.target.type === 'text') || tag === 'TEXTAREA';
      if (key !== 'shift' && key !== 'control' && key !== 'alt' && key !== 'meta') this.setNavMode('keys');

      if (overlayOpen) {
        this.handleOverlayKey(e, key, typing);
        return;
      }
      if (typing) return;

      // Never swallow browser shortcuts (Ctrl+R, Cmd+T, …). Ctrl/Cmd+Z is the one we share.
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'z') {
          e.preventDefault();
          if (!e.repeat) this.keyHold.start(e.code, () => this.undo(), UNDO_REPEAT);
        }
        return;
      }

      const dir = KEY_DIRS[key];
      if (dir) {
        e.preventDefault();
        // Our own repeat cadence replaces the OS key-repeat (which is far too fast).
        if (!e.repeat) this.keyHold.start(e.code, () => this.handleMove(dir));
        return;
      }
      if (key === 'z' || key === 'u' || key === 'backspace') {
        e.preventDefault();
        if (!e.repeat) this.keyHold.start(e.code, () => this.undo(), UNDO_REPEAT);
        return;
      }
      if (e.repeat) return;

      if (key === 'r') { e.preventDefault(); this.resetLevel(); }
      else if (key === 'h') { e.preventDefault(); this.requestHint(); }
      else if (key === 'n') { e.preventDefault(); this.nextLevel(); }
      else if (key === 't') { e.preventDefault(); this.cycleTheme(); }
      else if (key === 'm') { e.preventDefault(); this.toggleMute(); }
      else if (key === 'f') { e.preventDefault(); this.toggleFullscreen(); }
      else if (key === 'l') { e.preventDefault(); this.toggleDrawer('drawer-difficulty'); }
      else if (key === '?' || key === '/') { e.preventDefault(); this.openOverlay('modal-help'); }
    });

    window.addEventListener('keyup', (e) => this.keyHold.stop(e.code));

    this.bindCanvasPointer();
  }

  /** Keyboard handling while a dialog is open: focus trap, arrow navigation, activation. */
  handleOverlayKey(e, key, typing) {
    if (key === 'tab') {
      e.preventDefault();
      this.moveOverlayFocus(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const root = this.activeOverlay();
    const el = document.activeElement;
    const inside = root && el && root.contains(el);

    if (key === 'enter' && typing) {
      e.preventDefault();
      $('btn-apply-custom').click();
      return;
    }
    if (typing) return;

    const dir = KEY_DIRS[key.startsWith('arrow') ? key : ''];
    if (dir) {
      // Left / right on a slider adjusts it natively; everything else moves focus.
      if (inside && el.type === 'range' && (dir === 'left' || dir === 'right')) return;
      e.preventDefault();
      this.moveOverlayFocus(dir === 'up' || dir === 'left' ? -1 : 1);
      return;
    }
    if (key === 'enter' || key === ' ') {
      // A focused control activates itself; otherwise Enter triggers the main action.
      if (inside && (el.tagName === 'BUTTON' || el.tagName === 'INPUT')) return;
      e.preventDefault();
      if (!e.repeat) this.activateOverlayFocus();
    }
  }

  /** Canvas gestures: live swipe (drag on to keep walking) and tap-an-adjacent-tile. */
  bindCanvasPointer() {
    const canvas = $('game-canvas');
    const swipe = new SwipeTracker();
    let activeId = null;
    let downAt = 0;

    const cellAt = (e) => this.renderer.clientToGrid(e.clientX, e.clientY);

    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || activeId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.hasOpenOverlay()) return;
      activeId = e.pointerId;
      downAt = performance.now();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone
      }
      // One tile of finger travel per extra step keeps drag-walking 1:1 with the board.
      swipe.step = Math.max(34, Math.min(64, this.renderer.tileSize * 0.9));
      swipe.begin(e.clientX, e.clientY);
      this.renderer.setPointerCell(cellAt(e), true);
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) {
        // Mouse hover: preview which tile a click would step onto.
        if (e.pointerType === 'mouse' && activeId === null) this.renderer.setPointerCell(cellAt(e), false);
        return;
      }
      const dir = swipe.move(e.clientX, e.clientY);
      if (!dir) return;
      this.renderer.setPointerCell(null, false);
      if (!this.handleMove(dir)) swipe.cancel();
    });

    const finish = (e, cancelled) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      const res = cancelled ? { tap: false, dir: null } : swipe.end(e.clientX, e.clientY);
      swipe.cancel();
      this.renderer.setPointerCell(e.pointerType === 'mouse' && !cancelled ? cellAt(e) : null, false);
      if (cancelled || this.hasOpenOverlay()) return;

      if (res.dir) {
        this.handleMove(res.dir);
        return;
      }
      if (!res.tap || performance.now() - downAt > 700) return;
      if (!this.state || this.state.status !== 'playing') return;

      // Tap a tile next to the lead shrew to step onto it; tap elsewhere to be shown where.
      const dir = adjacentDirection(this.state.train[0], cellAt(e));
      if (dir) this.handleMove(dir);
      else this.renderer.flashTapHints();
    };

    canvas.addEventListener('pointerup', (e) => finish(e, false));
    canvas.addEventListener('pointercancel', (e) => finish(e, true));
    canvas.addEventListener('pointerleave', (e) => {
      if (activeId === null && e.pointerType === 'mouse') this.renderer.setPointerCell(null, false);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

const app = new ShrewTrainApp();
app.init();
