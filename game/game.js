// Blackout Lab: game state, platformer physics and the rules that connect the
// flashlight, the terminals, the canister and the doors to the quantum engine.
//
// The quantum state itself lives in the engine (quantum.js). This file only
// ever asks the engine to apply a gate, measure, or reset, and then moves the
// platforms to wherever the returned snapshot says they are.

import { LEVELS, BONUS_LEVELS, LATER_BONUS_LEVELS, TUTORIAL_LEVELS, BEAST, STORY_LEVELS, TERRACE, WORLD, PLATFORM_H, LIVES_PER_FLOOR, GATE_INFO, ROLE_WORDS, roomsOf, stageOf } from './levels.js';
import { TORCH, PLAYER, slotRect, slotMid, doorRect, lockRect, screenRect, center, handOf, rectLit, pointLit, lightPolygon, rectInLight, LIGHT_KINDS, cavityBlocked, cavityHolds } from './geometry.js';
import { STORY } from './story.js';
import { createQuantum } from './quantum.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createPanel, describe } from './panel.js';
import { createUI, grabDom } from './ui.js';

// A few steps of walking (in pixels) without I or K, and a keyboard tilt eases back to straight ahead.
const TILT_RESET_STEPS = 70;
const PHYS = { speed: 190, accel: 2200, gravity: 1900, jump: 620, coyote: 0.09, buffer: 0.11, maxFall: 900, step: 1 / 120 };
const MIN_REMARK = 2.5;
const LONG_TOAST = 5.2;
const CRANK_X = TERRACE.scene.generator.x - 53;

// The terrace has no qubits, so the rack is handed an empty snapshot there.
const NO_QUBITS = {
  labels: [],
  init: [],
  p1: [],
  definite: [],
  bloch: [],
  purity: [],
  groups: [],
  joint: [],
  ops: [],
  code: '# No qubits on the terrace.',
  stats: { gates: 0, measurements: 0, depth: 0 },
};

// Settings that began as developer options and are now simply how the game plays:
//   touchCollapse    touching a superposed platform measures it
//   instantResponse  platforms move while you are still at a terminal
//   passiveTerminal  standing at a terminal shows its gates; 1, 2, 3 apply them
//   canisterView     the held canister's state shows in the panel
//   showGates        each gate pops up over the qubits it acts on
const ALWAYS_ON = { touchCollapse: true, instantResponse: true, passiveTerminal: true, canisterView: true, showGates: true };
// Developer options (title screen). Remembered in this browser only.
const DEV_KEY = 'blackoutLab.dev';
const DEV_DEFAULTS = {
  torchMode: 'hold', // Options: 'hold' (F held shines) or 'switch' (F turns it on and off)
  mouseAim: false, // Options: the mouse aims the flashlight (over the game only); off by default
  autoHints: false, // Options: the Professor speaks by himself at each intercom reached (story mode)
  showCircuit: true, // Options: the circuit under the game and the Qiskit code in the rack
  swapDelay: 3, // whole seconds between choosing SWAP and the platforms setting off (1 to 5), counted down
  panel: 'right',
  circuitRight: false,
  phaseSize: 'medium', // Options: the platforms' phase dials, 'large' (150%), 'medium' or 'off'
  phaseAnim: true, // Options: a superposed platform's outlines shift colour with its phase (see render.js)
  panelDial: true, // developer option: the phase dial beside each bar in the panel
  character: 0, // Options: the player's look, 0 to 3 (PLAYER_LOOKS in render.js)
  timing: 'normal', // Options: 'normal', or 'relaxed' (more time for the timed challenges)
  lockText: false, // developer option: Lock In to Text (see lockedText)
};
const PHASE_SIZES = ['off', 'medium', 'large'];

function loadDev() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEV_KEY) || '{}');
    const dev = { ...DEV_DEFAULTS };
    for (const name of Object.keys(DEV_DEFAULTS)) if (typeof saved[name] === typeof DEV_DEFAULTS[name]) dev[name] = saved[name];
    dev.swapDelay = Math.min(5, Math.max(1, Math.round(Number(dev.swapDelay) || 3)));
    if (dev.torchMode !== 'switch') dev.torchMode = 'hold';
    if (dev.panel !== 'bottom') dev.panel = 'right';
    if (!PHASE_SIZES.includes(dev.phaseSize)) dev.phaseSize = DEV_DEFAULTS.phaseSize;
    if (![0, 1, 2, 3].includes(dev.character)) dev.character = 0;
    if (dev.timing !== 'relaxed') dev.timing = 'normal';
    return { ...dev, ...ALWAYS_ON };
  } catch (err) {
    return { ...DEV_DEFAULTS, ...ALWAYS_ON };
  }
}

function saveDev(dev) {
  try {
    localStorage.setItem(DEV_KEY, JSON.stringify(dev));
  } catch (err) {
    // private windows and blocked storage: the options last until the page closes
  }
}

// Level numbers: the climb's floors (0 to 6), then the terrace, then the bonus levels,
// which are reached only from "Choose level" and are not part of the climb.
const BONUS_FROM = LEVELS.length + 1;
const isBonus = (index) => index >= BONUS_FROM;
// The last bonus level, the beast on the roof, is its own kind of level (BEAST in levels.js).
const BEAST_INDEX = BONUS_FROM + BONUS_LEVELS.length;
// Story mode comes after the bonus levels (and, for the game's flow, counts as one of them).
const STORY_FROM = BEAST_INDEX + 1;
// Story mode, in the order it is played: its own levels, then the beast on the roof as the finale
// (more levels will go in before it). The beast keeps its level number, so saved stars stay put.
const STORY_ORDER = [...STORY_LEVELS.map((_, i) => STORY_FROM + i), BEAST_INDEX];
const storyPos = (index) => STORY_ORDER.indexOf(index);
const isStory = (index) => storyPos(index) >= 0;
const nextStory = (index) => (isStory(index) ? STORY_ORDER[storyPos(index) + 1] : undefined);
// Bonus levels added after story mode come after it in level numbers, but on from the bonus levels
// in the lists and with "Next bonus level".
const LATER_FROM = STORY_FROM + STORY_LEVELS.length;
const BONUS_ORDER = [...BONUS_LEVELS.map((_, i) => BONUS_FROM + i), ...LATER_BONUS_LEVELS.map((_, i) => LATER_FROM + i)];
const nextBonus = (index) => BONUS_ORDER[BONUS_ORDER.indexOf(index) + 1];
// The tutorial (its own section in the lists, after story mode, always open) comes last in level
// numbers. Its end screen leads on to story mode.
const TUTORIAL_FROM = LATER_FROM + LATER_BONUS_LEVELS.length;
const isTutorial = (index) => index >= TUTORIAL_FROM && index < TUTORIAL_FROM + TUTORIAL_LEVELS.length;
const levelAt = (index) =>
  index < LEVELS.length
    ? LEVELS[index]
    : index === BEAST_INDEX
    ? BEAST
    : index >= STORY_FROM && index < STORY_FROM + STORY_LEVELS.length
    ? STORY_LEVELS[index - STORY_FROM]
    : index > LEVELS.length && index < BEAST_INDEX
    ? BONUS_LEVELS[index - BONUS_FROM]
    : index >= LATER_FROM && index < LATER_FROM + LATER_BONUS_LEVELS.length
    ? LATER_BONUS_LEVELS[index - LATER_FROM]
    : isTutorial(index)
    ? TUTORIAL_LEVELS[index - TUTORIAL_FROM]
    : null;
const hasNextBonus = (index) => nextBonus(index) !== undefined; // the beast is story mode's finale now

// The code that opens every story level (Options), kept in this browser once entered.
const UNLOCK_KEY = 'blackoutLab.unlockAll';
const UNLOCK_CODE = 'QUBIT';
function allUnlocked() {
  try {
    return localStorage.getItem(UNLOCK_KEY) === 'yes';
  } catch (err) {
    return false;
  }
}

// Each level's stars, the same every time (so they can be shown before it is played). No star is
// ever given for a lucky result, nor taken for using hints:
//   1. cleared;
//   2. no falls;
//   3. the fewest gates (`shortest`), with no outcome left to chance: only on levels that can be
//      solved without luck (`deterministic`);
//   4. on such levels, their own no-luck star: bonus level 7's eight unobserved turns, a gate
//      sequence (`bonus.sequences`), or with `noLuck`, solved with nothing left to chance.
// A level that needs luck to solve has just the first two.
function starsOf(level) {
  // The tutorial: one star, for finishing it.
  if (level.tutorial) return [{ key: 'cleared', text: level.firstStar || 'Finished the tutorial' }];
  if (level.starList) return level.starList; // a level with stars of its own (the sandbox)
  const stars = [
    { key: 'cleared', text: level.firstStar || 'Reached the exit' },
    { key: 'noFalls', text: 'No falls' },
  ];
  // `fewestAnyLuck`: a level that needs luck can still give the fewest-gates star: `shortest` or
  // fewer gates, however the measurements came out (lucky ones included).
  // `cat`: an optional star for getting the Professor's cat down (Control).
  if (level.cat) stars.push({ key: 'cat', text: level.cat.star });
  // `darkStar`: a star for never being caught by a light (`lightHits`).
  if (level.darkStar) stars.push({ key: 'dark', text: level.darkStar });
  // `fewestPerTry`: { base, each }: no wasted gates, where luck decides how many tries are needed:
  // `base` gates, and `each` more for each outcome left to chance (at least one).
  if (level.fewestPerTry) {
    stars.push({ key: 'fewest', text: 'Fewest gates (no wasted gates)' });
    return stars;
  }
  if (!level.deterministic) {
    if (level.shortest > 0 && level.fewestAnyLuck) stars.push({ key: 'fewest', text: `Fewest gates (${level.shortest})` });
    return stars;
  }
  // `riderStar`: a star for riding a raised platform across in a SWAP.
  // `luckFree`: nothing on the level is random, so "no luck" would say nothing.
  if (level.shortest > 0) stars.push({ key: 'fewest', text: `Fewest gates (${level.shortest})${level.luckFree ? '' : ', no luck'}` });
  if (level.beast) stars.push({ key: 'sure', text: level.beast.sureStar });
  else if (level.bonus && level.bonus.sequences) stars.push({ key: 'sequence', text: level.bonus.text });
  // Story mode names the same test the same way everywhere: No luck.
  else if (level.noLuck) stars.push({ key: 'noLuck', text: level.noLuckText || (level.story ? 'No luck' : 'Solved without luck') });
  if (level.riderStar) stars.push({ key: 'rider', text: 'Qubit Rider' });
  return stars;
}

// Stars and best times, kept in this browser: { [level id]: { stars: { cleared: true, ... }, best } }.
// A star, once earned, stays earned; the best time is the fastest clear.
const PROGRESS_KEY = 'blackoutLab.progress.v2';
function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch (err) {
    return {};
  }
}
function saveProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch (err) {
    // private windows and blocked storage: progress lasts until the page closes
  }
}

const count = (n, one, many) => (n === 0 ? `no ${many}` : `${n} ${n === 1 ? one : many}`);
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function startGame() {
  const dom = grabDom();
  const Q = createQuantum();
  const audio = createAudio();
  const renderer = createRenderer(dom.game);
  const panel = createPanel(dom);
  const input = createInput(dom.game, WORLD);

  const G = {
    stage: 0, // the stage of a level made of stages (the tutorial) being played
    mode: 'boot', // boot | title | loading | play | terminal | dialogue | cutscene | paused | falling | complete | over | win | error
    t: 0,
    epoch: 0,
    levelIndex: 0,
    level: null,
    q: null,
    qIndex: {},
    rooms: [],
    roomIndex: 0,
    room: null, // the room on screen
    platforms: [],
    door: null,
    canister: null,
    player: { x: 0, y: 0, vx: 0, vy: 0, facing: 1, onGround: false, coyote: 0, buffer: 0, anim: 0, standing: null, visible: true },
    torch: { on: true, active: false, lowered: false, angle: 0, tilt: 0, walked: 0, useMouse: false, battery: 'ok', range: TORCH.range, flickT: 3, flickLeft: 0 },
    dialogue: null,
    bubbles: [],
    fx: [],
    floaters: [],
    shake: 0,
    lives: LIVES_PER_FLOOR,
    infinite: false,
    dev: loadDev(),
    stats: null,
    results: [],
    hints: 0,
    flags: {},
    floorTime: 0, // seconds of play on this attempt
    bonusDone: false,
    scene: null,
    pausedFrom: 'play',
    hasKey: false,
    busy: false,
    terminal: null,
    passive: null, // the terminal shown passively (developer option), if any
    opQueue: [], // gates tapped while one was landing, applied in turn
    passiveCarrying: false,
    fallT: 0,
    started: false,
  };

  const ui = createUI(dom, {
    start: () => startRun(STORY_ORDER[0]), // the game starts with story mode
    reset: () => resetGame(),
    pause: () => pause(),
    resume: () => resume(),
    restart: () => restartFloor(),
    restartTutorial: () => restartTutorial(),
    quit: () => toTitle(),
    next: () => nextFloor(),
    replay: () => loadLevel(G.levelIndex), // Restart floor, on the level's end screen
    retry: () => startRun(isStory(G.levelIndex) ? STORY_ORDER[0] : 0),
    home: () => toTitle(),
    errorRetry: () => loadLevel(G.levelIndex),
    skipTo: (index) => {
      audio.unlock();
      G.started = true;
      G.results = [];
      loadLevel(index);
    },
    jump: (index) => {
      if (isStory(index) && !storyUnlocked(storyPos(index))) return; // locked
      G.started = true;
      loadLevel(index);
    },
    code: (code) => enterCode(code),
    sound: () => toggleSound(),
    hint: () => showHint(),
    closeTerminal: () => closeTerminal(),
    applyOp: (i) => applyOp(i),
    option: (name, value) => setOption(name, value),
    dev: (name, value) => setDev(name, value),
    menu: () => toTitle(),
    touchHold: (action, down) => input.setHeld(action, down),
    touchTap: (action) => {
      input.setHeld(action, true);
      input.setHeld(action, false);
    },
  });
  let progress = loadProgress();
  let unlockedNow = false; // the code entered while storage is blocked
  // The level lists (title, pause, ending) with each level's stars and best time, and the total.
  function listFloors() {
    const entry = (level, name, index) => {
      const saved = progress[level.id] || {};
      const stars = starsOf(level);
      const earned = saved.stars && typeof saved.stars === 'object' ? saved.stars : {};
      const got = stars.filter((star) => earned[star.key] === true).length;
      const of = stars.length;
      return { name, index, got, of, best: Number.isFinite(saved.best) ? saved.best : null };
    };
    const floors = LEVELS.map((level, i) => entry(level, `${i + 1}. ${level.name}`, i));
    const bonus = BONUS_ORDER.map((index, i) => entry(levelAt(index), `Bonus ${i + 1}. ${levelAt(index).name}`, index));
    const story = STORY_ORDER.map((index, i) => {
      const level = levelAt(index);
      return { ...entry(level, level.final ? `Final: ${level.name}` : `${i}. ${level.name}`, index), locked: !storyUnlocked(i) };
    });
    const tutorial = TUTORIAL_LEVELS.map((level, i) => entry(level, level.name, TUTORIAL_FROM + i));
    ui.setFloors(floors, `Ending: ${TERRACE.name}`, bonus, story, tutorial);
    const all = [...floors, ...bonus, ...story, ...tutorial];
    ui.setStarTotal(all.reduce((n, f) => n + f.got, 0), all.reduce((n, f) => n + f.of, 0));
  }
  listFloors();

  // A story level (by its place in STORY_ORDER) is open once the one before it has been cleared
  // (Level 0 always is), or with the code.
  function storyUnlocked(i) {
    if (i === 0 || unlockedNow || allUnlocked()) return true;
    const before = progress[levelAt(STORY_ORDER[i - 1]).id];
    return !!(before && before.stars && before.stars.cleared);
  }

  function enterCode(code) {
    if (String(code || '').trim().toUpperCase() !== UNLOCK_CODE) return false;
    try {
      localStorage.setItem(UNLOCK_KEY, 'yes');
    } catch (err) {
      // blocked storage: it lasts until the page closes
    }
    unlockedNow = true;
    listFloors();
    return true;
  }

  function recordClear(level, earned, seconds) {
    const saved = progress[level.id] || {};
    const before = saved.stars && typeof saved.stars === 'object' && !Array.isArray(saved.stars) ? saved.stars : {};
    const stars = { ...before };
    for (const e of earned) if (e.got) stars[e.key] = true;
    const best = Number.isFinite(saved.best) ? Math.min(saved.best, seconds) : seconds;
    progress = { ...progress, [level.id]: { stars, best } };
    saveProgress(progress);
    listFloors();
  }

  function resetGame() {
    progress = {};
    saveProgress(progress);
    G.results = [];
    listFloors();
    ui.announce('Progress reset: every star and best time is cleared.');
    ui.toast('Progress reset: every star and best time is cleared.', 'info');
  }

  // -- small helpers --------------------------------------------------------

  function say(text, kind, toastToo) {
    panel.log(text, kind);
    ui.announce(text);
    if (toastToo) {
      const look = kind === 'bad' ? 'bad' : kind === 'good' ? 'good' : kind === 'quantum' ? 'quantum' : 'info';
      ui.toast(text, look, typeof toastToo === 'number' ? toastToo : undefined);
    }
  }

  const LIVE_MODES = ['play', 'terminal', 'dialogue', 'cutscene'];
  function setMode(mode) {
    G.mode = mode;
    if (mode !== 'play') closePassive();
    input.setEnabled(LIVE_MODES.includes(mode));
    ui.setPlaying(LIVE_MODES.includes(mode));
    ui.setMenuButton(mode !== 'boot' && mode !== 'title');
    input.clearPresses();
  }

  const roleOf = (qi) => G.level.qubits[qi].role;
  const carriedCargo = () => (G.cargo || []).find((c) => c.carried) || null;
  const carrying = () => !!(G.canister && G.canister.carried) || !!carriedCargo();
  const story = () => STORY[G.level.id] || {};

  function valueWords(qi, value) {
    const words = ROLE_WORDS[roleOf(qi)];
    return words ? `state ${value} (${words[value]})` : `state ${value}`;
  }

  function stateSentence(snap, qi) {
    const name = snap.labels[qi];
    const d = describe(snap, qi);
    const words = ROLE_WORDS[roleOf(qi)] || ['0', '1'];
    if (d.kind === 'definite') return `${name} is in ${valueWords(qi, d.p1)}.`;
    if (d.kind === 'entangled') return `${name} is entangled with ${list(d.partners.map((k) => snap.labels[k]))}: they will collapse together.`;
    return `${name} is in superposition ${d.ket}: ${Math.round((1 - d.p1) * 100)}% ${words[0]}, ${Math.round(d.p1 * 100)}% ${words[1]}.`;
  }

  function updateHud() {
    ui.setHud({
      floorText: (G.level && G.level.tag) || `Floor ${G.levelIndex + 1} of ${LEVELS.length}`,
      name: G.level ? G.level.name : '',
      lives: G.lives,
      maxLives: LIVES_PER_FLOOR,
      infinite: G.infinite || !!(G.level && G.level.tutorial), // the tutorial: falls cost no life
      torch: G.level && G.level.outdoor ? 'ok' : G.torch.battery,
    });
  }

  function addRing(pt, color, size) {
    if (pt) G.fx.push({ type: 'ring', x: pt.x, y: pt.y, t: 0, dur: 0.55, color, size });
  }

  function addFloater(pt, text, color) {
    if (pt) G.floaters.push({ x: pt.x, y: pt.y, text, color, t: 0, dur: 1.5 });
  }

  // -- story plumbing ---------------------------------------------------------

  // The player thinks out loud. A line already showing gets at least MIN_REMARK
  // seconds before the next one takes its place.
  function remark(text, extra) {
    const showing = G.bubbles.find((b) => b.anchor === 'player' && !(b.wait > 0));
    const wait = showing ? Math.max(0, MIN_REMARK - showing.t) : 0;
    if (showing) showing.dur = showing.t + wait;
    G.bubbles = G.bubbles.filter((b) => b.anchor !== 'player' || (b === showing && wait > 0));
    G.bubbles.push({ anchor: 'player', text, t: 0, wait, dur: Math.max(4.5, text.length * 0.075) + (extra || 0) });
    panel.log(`You: ${text}`, 'info');
    ui.announce(text);
  }

  function anchorNamed(at) {
    if (at && typeof at === 'object') return at;
    const npc = G.room.npcs.find((n) => n.id === at);
    if (npc) return { x: npc.x, y: npc.y - 44 };
    if (at === 'box') {
      const box = G.room.terminals.find((t) => t.box);
      if (box) return G.flags.opened ? { x: box.x + 3, y: box.y - 42 } : { x: box.x, y: box.y - 34 };
    }
    return null;
  }

  function bubble(at, text) {
    const anchor = anchorNamed(at);
    if (!anchor) return;
    G.bubbles.push({ anchor, text, t: 0, dur: Math.max(2.2, text.length * 0.07) });
    if (text.length > 12) panel.log(text, 'info');
  }

  function talkLines(speaker, lines, then, anchor) {
    G.dialogue = { speaker, lines, index: 0, then: then || null, anchor };
    setMode('dialogue');
    showLine();
  }

  function showLine() {
    const d = G.dialogue;
    d.t = 0; // Lock In to Text: each line is up 0.5 s before a key moves it on
    const text = d.lines[d.index];
    const more = d.index < d.lines.length - 1;
    const key = G.dev.lockText ? 'Any key' : '↵';
    ui.setPrompt(`<b>${esc(d.speaker)}:</b> ${esc(text)} <span class="fine">${key} ${more ? 'Next' : 'Close'}</span>`);
    panel.log(`${d.speaker}: ${text}`, 'info');
    ui.announce(`${d.speaker}: ${text}${G.dev.lockText ? (more ? ' Press any key for more.' : ' Press any key to go on.') : ''}`);
  }

  function advanceDialogue(skip) {
    const d = G.dialogue;
    if (!d) return;
    if (!skip && d.index < d.lines.length - 1) {
      d.index += 1;
      audio.play('click');
      showLine();
      return;
    }
    G.dialogue = null;
    setMode('play');
    if (d.then) d.then();
  }

  function storyCtx(npc) {
    const idx = (id) => G.qIndex[id];
    return {
      flags: G.flags,
      definite: (id) => G.q.definite[idx(id)],
      p1: (id) => G.q.p1[idx(id)],
      carrying: carrying(),
      doorOpen: !!(G.door && G.door.open),
      say: (who, lines, then) => talkLines(who, lines, then, npc ? { x: npc.x, y: npc.y - 44 } : 'player'),
      remark,
      bubble,
      setNote: (text) => ui.setNote(text),
      giveKey() {
        G.hasKey = true;
        if (G.door) {
          G.door.unlocked = true;
          G.door.open = true;
          addRing(center(doorRect(G.door)), '#7dffa8', 60);
        }
        audio.play('unlock');
        say('You have the key. The exit is unlocked.', 'good', true);
      },
      async measure(ids, by) {
        const epoch = G.epoch;
        const before = G.q;
        const res = await Q.measure(ids.map(idx), true, by);
        if (epoch !== G.epoch || !res.ok) return [];
        applySnapshot(res.state);
        reportCollapse(before, res.state, res.measured);
        if (by === 'box') {
          const r = res.state.definite[idx(ids[0])];
          say(r ? 'The box is open. The atom had decayed.' : 'The box is open. The atom is intact and the cat is alive.', r ? 'bad' : 'good');
        }
        return ids.map((id) => res.state.definite[idx(id)]);
      },
      restart: () => reprepare('The experiment was reset to its starting entanglement.'),
    };
  }

  async function reprepare(message) {
    const epoch = G.epoch;
    const reset = G.level.qubits.map((q, i) => (q.role === 'platform' ? -1 : i)).filter((i) => i >= 0);
    const res = await Q.auto(prepOps(), reset);
    if (epoch !== G.epoch || !res.ok) return;
    applySnapshot(res.state);
    if (message) say(message, 'info', true);
  }

  function prepOps() {
    return (G.level.prep || []).map((op) => ({ gate: op.gate, qubits: op.q.map((id) => G.qIndex[id]) }));
  }

  // -- floors ---------------------------------------------------------------

  function placePlayer(x, surfaceY) {
    const pl = G.player;
    pl.x = x;
    pl.y = surfaceY - PLAYER.h;
    pl.vx = 0;
    pl.vy = 0;
    pl.onGround = true;
    pl.standing = null;
    pl.visible = true;
  }

  function buildFloor(level) {
    G.level = level;
    G.qIndex = {};
    level.qubits.forEach((q, i) => {
      G.qIndex[q.id] = i;
    });
    const canQubit = level.qubits.find((q) => q.role === 'canister');
    G.canister = null;
    G.door = null;
    G.rooms = roomsOf(level).map((room) => {
      const built = {
        id: room.id,
        name: room.name,
        spawn: room.spawn,
        solids: room.solids,
        decor: room.decor || [],
        platforms: (room.platforms || []).map((p) => {
          // A sideways platform keeps one height and moves between x0 and x1.
          const sideways = p.axis === 'x' ? { x: p.x0, y0: p.y, y1: p.y } : {};
          const built = { ...p, ...sideways, qi: G.qIndex[p.q], state: 0, p1: 0, flash: 0, exposure: 0, lightExposure: 0, lightKind: null, pending: false };
          // It starts where its starting state parks it (a qubit that starts as 1 does not glide over).
          const start = slotRect(built, level.qubits[G.qIndex[p.q]].init === '1' ? 1 : 0);
          built.x = start.x;
          built.y = start.y;
          built.targetX = start.x;
          built.targetY = start.y;
          built.placeX = built.x; // where a swap is taking it (see swapPlatforms)
          return built;
        }),
        lights: (room.lights || []).map((l) => ({ ...l, poly: null })),
        cavities: (room.cavities || []).map((c) => ({ ...c, load: 0 })), // load: 0 to 1, refilling after a block
        terminals: (room.terminals || []).map((t) => {
          const surface = room.solids.find((s) => t.x >= s.x && t.x <= s.x + s.w && Math.abs(s.y - t.y) < 1);
          const fitsRight = surface ? t.x + 40 <= surface.x + surface.w : true;
          return {
            ...t,
            ops: t.ops.map((op) => ({
              ...op,
              qi: op.q.map((id) => G.qIndex[id]),
              needsCanister: (!!canQubit && op.q.includes(canQubit.id)) || op.q.includes('@carried'),
            })),
            broken: t.broken ? { ...t.broken, ops: t.broken.ops.map((op) => ({ ...op, qi: op.q.map((id) => G.qIndex[id]) })) } : null,
            clock: 0, // a broken terminal: time since its last gate
            step: 0, // and which of its gates comes next
            thrown: false,
            sealedQi: t.sealed ? G.qIndex[t.sealed] : -1,
            cryoSide: fitsRight ? 1 : -1,
            near: false,
          };
        }),
        npcs: (room.npcs || []).map((n) => ({ ...n, near: false })),
        // The Professor in the room in person (`professor`: { x, y }); a room of a level with rooms
        // has its own (the tutorial: he walks each stage with you).
        professor: room.professor || null,
        // `next`: the room you go straight into on walking off this one's right edge (the
        // tutorial's stages), with its own `title` card and `goal`.
        next: room.next || null,
        title: room.title || null,
        goal: room.goal || null,
        portals: (room.portals || []).map((p) => ({ ...p, near: false })),
        battery: room.battery ? { ...room.battery, taken: false } : null,
        flashlight: room.flashlight ? { ...room.flashlight, taken: false } : null,
        // An intercom right beside a terminal (on its surface) also answers H at that terminal.
        intercoms: (room.intercoms || []).map((i) => {
          const term = room.terminals.find((t) => Math.abs(t.x - i.x) <= 50 && Math.abs(t.y - i.y) < 1);
          return { ...i, heard: false, near: false, term: term ? term.id : null };
        }),
        door: null,
      };
      if (room.door) {
        built.door = {
          ...room.door,
          lockQi: room.door.lock.map((id) => G.qIndex[id]),
          open: !room.door.key && !room.door.item,
          unlocked: !room.door.key && !room.door.item,
          exposure: 0,
          armed: true,
          pending: false,
          lastRead: null,
          deniedT: 0,
          near: false,
        };
        G.door = built.door;
      }
      if (room.canister) G.canister = { ...room.canister, qi: G.qIndex[room.canister.q], carried: false, roomId: room.id };
      return built;
    });
    G.platforms = G.rooms.flatMap((r) => r.platforms);
    // `cargo`: canisters to carry, one at a time ({ q, x, y, carried? }), and `dock`: a station
    // with two slots for them ({ x, y }). Terminal gates on '@carried', '@dock1' and '@dock2' act on
    // whichever canister is there when they are applied.
    G.cargo = (level.cargo || []).map((c) => ({ ...c, qi: G.qIndex[c.q], carried: !!c.carried, slot: null }));
    G.dock = level.dock ? { ...level.dock, slots: [null, null], exposure: 0, near: false } : null;
    G.swapState = null; // Alice and Bob's story: null, 'swapped' (DISENTANGLE on a good pair), 'done'
    G.roomIndex = 0;
    G.room = G.rooms[0];
    placePlayer(G.room.spawn.x, G.room.spawn.y);
    G.player.facing = 1;
    G.fx = [];
    G.floaters = [];
    G.bubbles = [];
    G.dialogue = null;
    G.shake = 0;
    G.flags = {};
    G.floorTime = 0;
    G.bonusDone = false;
    G.scene = null;
    G.hasKey = false;
    G.torch.on = !level.torchOff;
    G.torch.tilt = 0; // straight ahead
    G.torch.walked = 0;
    G.torch.battery = level.torch || 'ok';
    G.torch.range = TORCH.range;
    G.torch.flickT = 0.5; // a failing flashlight stutters as soon as the floor starts
    G.torch.flickLeft = 0;
    G.terminal = null;
    G.passive = null;
    G.swap = null;
    G.busy = false;
    G.beast = null;
    G.flung = null;
    G.lastTerminal = null;
    G.intercom = null; // the Professor's radio bubble, while he is speaking
    G.titleCard = null; // a story level's name, over the screen until the player first moves
    G.blackout = null; // a story level's blackout, once its exit unlocks
    G.outro = null; // a story level's parting words at the exit (`outro`)
    G.lastLine = null; // the line last closed, which H brings back for a few seconds
    G.lastSaid = null; // the tutorial: what the Professor last said, all of it, for H anywhere
    G.twin = null; // the player in superposition (`playerQubit`): two bodies, upper and lower
    G.catPet = level.cat ? { state: 'stuck', t: 0, x: 0, y: 0 } : null; // Dr. Whiskers (Control)
    G.sel = 0;
    G.opQueue = [];
  }

  async function loadLevel(index, opts) {
    if (index === LEVELS.length) return loadTerrace();
    // A level made of stages (the tutorial) loads one stage at a time: `opts.stage`, from 0.
    const stage = (opts && opts.stage) || 0;
    const level = stageOf(levelAt(index), stage);
    if (!level) return toTitle();
    const epoch = (G.epoch += 1);
    const backdrop = !!(opts && opts.backdrop);
    const carry = opts && opts.carry;
    G.stage = stage;
    if (G.terminal || G.passive) ui.closeTerminal();
    G.levelIndex = index;
    buildFloor(level);
    ui.setNote(null);
    if (!backdrop) setMode('loading');
    const res = await Q.loadLevel({ qubits: level.qubits.map((q) => ({ id: q.id, init: q.init })), prep: prepOps() });
    if (epoch !== G.epoch) return false;
    if (!res.ok) {
      setMode('error');
      ui.showError(`The quantum engine could not start this floor. ${res.error}`);
      return false;
    }
    // After a fall the attempt goes on (lives and falls kept); anything else, a restart included,
    // is a fresh attempt: three lives, no falls.
    // On into the next stage (`carry` 'stage'): the attempt goes on, its clock and count too.
    const onward = carry === 'stage' && G.stats;
    const kept = onward ? { stats: G.stats, time: G.floorTime } : null;
    const falls = carry === 'fall' && G.stats ? G.stats.falls : 0;
    G.stats = kept ? kept.stats : { gates: 0, looks: 0, unlucky: 0, denied: 0, chance: 0, falls };
    if (kept) G.floorTime = kept.time;
    if (carry !== 'fall' && carry !== 'stage') {
      G.lives = LIVES_PER_FLOOR;
      G.hints = 0;
    }
    if (!backdrop) ui.setAbout(false);
    // A story level's gates that no earlier story level used: NEW in the lab notes.
    const pos = storyPos(index);
    const seen = new Set(pos > 0 ? STORY_ORDER.slice(0, pos).flatMap((i) => levelAt(i).gates || []) : []);
    const newGates = pos >= 0 ? (level.gates || []).filter((g) => !seen.has(g)) : [];
    panel.setLevel({ ...level, newGates }, isBonus(index) ? index - BONUS_FROM : index, isBonus(index) ? BONUS_LEVELS.length + 1 : LEVELS.length);
    panel.setHints(G.hints);
    applySnapshot(res.state);
    updateHud();
    if (backdrop) return true;
    ui.showScreen(null);
    if (!carry) ui.showGame(); // a level just opened: the game in view, not wherever the page was scrolled
    setMode('play');
    if (carry === 'fall') {
      say(`You fell. The floor reset to its starting state. Lives left: ${G.infinite ? 'unlimited' : G.lives}.`, 'bad', true);
    } else if (carry === 'restart' && level.stages) {
      say(`${level.stageName} reset: platforms and circuit are back to their starting states.`, 'info', true);
    } else if (carry === 'restart') {
      say('Floor restarted: platforms and circuit are back to their starting states.', 'info', true);
    } else if (level.stages) {
      say(`${level.tag}: ${level.name}, ${level.stageName}. ${level.goal}`, 'info');
    } else {
      say(`${isBonus(index) ? level.tag : `Floor ${index + 1}`}: ${level.name}. ${level.goal}`, 'info');
    }
    if (level.beast) startBeast(!carry); // a restart (R) skips the intro; a fall does not reload at all (respawn)
    G.titleCard = carry === 'fall' ? null : level.title || null; // not again after a fall
    ui.setGameLabel(`${level.tag || `Floor ${index + 1}`}: ${level.name}${level.stages ? `, ${level.stageName}` : ''}. ${level.goal}`);
    ui.setStaged(!!level.stages); // the tutorial: Reset room (Hold R) and Restart tutorial
    G.banner = null;
    ui.setHintsShown(!usesIntercom(level)); // in story mode, hints come over the intercom
    // The opening line is said every time the floor starts, restarts and falls included.
    for (const line of story().intro || []) remark(line, story().introHold);
    return true;
  }

  // `quiet`: a cavity's drive, every frame; the rack is then redrawn ten times a second.
  function applySnapshot(snap, quiet) {
    const prev = G.q;
    G.q = snap;
    // Three or more qubits in one entangled state (the sandbox's star), the first time.
    if (G.level && G.level.starList && !G.flags.entangled3 && (snap.groups || []).some((g) => g.length >= 3)) {
      G.flags.entangled3 = true;
      say(`Three-qubit entanglement: ${snap.groups.find((g) => g.length >= 3).map((qi) => snap.labels[qi]).join(', ')} share one state that none has on its own.`, 'good', true);
    }
    // New measurements, for the Professor to answer (story mode).
    if (G.level && G.level.events && prev && snap.ops.length > prev.ops.length) {
      for (const op of snap.ops.slice(prev.ops.length)) {
        if (op.kind === 'measure') storyEvent('collapse', { q: snap.labels[op.qubits[0]], value: op.result });
      }
    }
    for (const p of G.platforms) {
      const now = snap.definite[p.qi];
      p.p1 = snap.p1[p.qi];
      if (now === null) {
        if (p.state !== null) p.exposure = 0;
        p.state = null;
      } else {
        const slot = slotRect(p, now);
        if (p.state === null) {
          p.x = slot.x; // it materialises where it collapsed
          p.y = slot.y;
          p.flash = 1;
        }
        p.state = now;
        p.targetX = slot.x;
        p.targetY = slot.y;
      }
    }
    if (!quiet || snap.ops.length !== G.drawnOps || G.t - G.drawnAt > 0.1) {
      panel.render(snap);
      G.drawnOps = snap.ops.length;
      G.drawnAt = G.t;
    }
    if (!quiet) measureUnderfoot();
  }

  // A gate (H, say) that leaves the platform you are standing on in superposition: your touch
  // measures it at once. A gate is taken as instantaneous, so there is no watched evolution to
  // freeze (unlike a cavity's steady drive, which a watched platform does not feel at all): it
  // simply collapses, 50/50 for an H, and if it goes to the other position you fall.
  function measureUnderfoot() {
    const p = G.player.standing;
    if (!p || p.state !== null || p.pending || !G.dev.touchCollapse || !['play', 'terminal', 'cutscene'].includes(G.mode)) return;
    const before = G.q;
    const res = Q.measure([p.qi], true, 'touch');
    if (!res.ok) return;
    G.touchUnderfoot = true;
    applySnapshot(res.state);
    reportCollapse(before, res.state, res.measured);
    G.touchUnderfoot = false;
  }

  // A stage of the tutorial: walking off its right edge loads the next one, fresh (its own
  // qubits and circuit), at its left, with its own title card. There is no way back.
  function nextStage() {
    if (G.intercom) clearIntercom();
    closePassive();
    audio.play('click');
    loadLevel(G.levelIndex, { stage: G.stage + 1, carry: 'stage' }).then((ok) => {
      if (ok) ui.announce(G.level.stageTitle ? G.level.stageTitle.join(': ') : G.level.stageName);
    });
  }

  function enterRoom(portal) {
    const index = G.rooms.findIndex((r) => r.id === portal.to);
    if (index < 0) return;
    G.roomIndex = index;
    G.room = G.rooms[index];
    closePassive();
    placePlayer(portal.arrive.x, portal.arrive.y);
    G.fx = [];
    G.floaters = [];
    G.bubbles = [];
    audio.play('click');
    say(`You step through the door into ${G.room.name}.`, 'info');
  }

  // -- terminals: gates ---------------------------------------------------

  // The key named for "use" in prompts: Enter, everywhere.
  const useKey = () => 'Enter';

  // Enter (or Down, or S): the one action key. E is taken too (it only moves a terminal's highlight).
  function takeUse() {
    input.take('use'); // E only moves a terminal's highlight now
    return input.take('apply');
  }

  // Standing at a terminal shows its gates (the player is never shut in): Enter applies the
  // highlighted one, Q [ , and E ] . move the highlight, and 1 to 9 or a click apply one directly.
  function moveSelection(step) {
    const term = G.passive;
    if (!term || term.quick) return;
    const usable = term.ops.map((op, i) => i).filter((i) => !(term.ops[i].needsCanister && !carrying()));
    if (!usable.length) return;
    const at = usable.indexOf(G.sel);
    G.sel = usable[(at < 0 ? 0 : at + step + usable.length) % usable.length];
    ui.setSelected(G.sel);
    clearIntercom();
    audio.play('tick');
    const op = term.ops[G.sel];
    ui.announce(`${GATE_INFO[op.gate].name} on ${op.q.join(' and ')} selected.`);
  }

  // E at a terminal that shows nothing: a dead terminal or the box, without the canister.
  function useTerminal(term) {
    G.lastTerminal = term; // where a fall brings you back
    if (term.port && !carrying()) {
      say(
        term.box
          ? 'The box has a canister port and nothing else. Bring the canister.'
          : `${term.id} is a dead terminal. Only its canister port works: bring the canister.`,
        'info',
        true
      );
      return;
    }
    G.terminal = term;
    setMode('terminal');
    ui.openTerminal(term, carrying(), { numbers: G.dev.passiveTerminal });
    audio.play('click');
    ui.announce(`${term.id} open. ${term.ops.length} gate${term.ops.length === 1 ? '' : 's'} available.`);
  }

  function closeTerminal() {
    if (!G.terminal) return;
    G.terminal = null;
    ui.closeTerminal();
    setMode('play');
  }

  // Developer option: standing at a terminal shows its gates, and 1 to 9 apply them,
  // without entering the terminal (so the player can still move and look).
  // A platform's phase dial shows while it is superposed. A driven platform (a cavity) passes
  // through exactly 0 or 1 for an instant: its dial is held a moment, so it does not blink out.
  const DIAL_HOLD = 0.35;
  function updateDials(dt) {
    for (const p of G.room ? G.room.platforms : []) {
      if (p.state === null) p.dialHold = DIAL_HOLD;
      else if (p.driven === true && p.dialHold > 0) p.dialHold -= dt;
      else p.dialHold = 0;
    }
  }

  function updatePassive(hit) {
    // Quick terminals (bonus level 7) always show their gate this way, with its number key.
    const near = hit && hit.type === 'terminal' ? hit.obj : null;
    const term = near && (near.quick || (G.dev.passiveTerminal && !(near.port && !carrying()))) ? near : null;
    if (!hit && G.passive && !G.player.onGround) return; // a hop at the terminal keeps it open
    if (term === G.passive && (!term || G.passiveCarrying === carrying())) return;
    closePassive();
    if (!term) return;
    G.passive = term;
    G.passiveCarrying = carrying();
    ui.openTerminal(term, carrying(), { passive: true });
    const first = term.ops.findIndex((op) => !(op.needsCanister && !carrying()));
    G.sel = first < 0 ? 0 : first;
    if (!term.quick) ui.setSelected(G.sel);
  }

  function closePassive() {
    if (!G.passive) return;
    G.passive = null;
    ui.closeTerminal();
  }

  // Developer option (show gates), in order:
  //   1. the key is pressed: a switch sound, and a ball is thrown from the terminal to
  //      where the gate will appear (the middle of a platform's state), and to the
  //      canister too when a two-qubit gate involves it;
  //   2. the ball lands: the gate pops up over its qubits, with its sound, and the new
  //      state is shown at once; the gate stays its full second, then pops out.
  // Resolves at step 2, as the gate appears.
  const SPARK_SECONDS = 0.45;
  const GATE_SECONDS = 1;
  const COLOR_OF = (gate) => (gate === 'cx' || gate === 'cz' ? '#ff8adf' : gate === 'swap' ? '#e6edf7' : '#5ee6ff');

  function untilFx(fx, part, epoch) {
    return new Promise((resolve) => {
      const wait = () => (fx.t >= fx.dur * part || epoch !== G.epoch || !G.fx.includes(fx) ? resolve() : requestAnimationFrame(wait));
      wait();
    });
  }

  async function throwGate(term, gate, qis, pop, epoch) {
    audio.play('switch');
    const from = center(screenRect(term));
    const target = qis[qis.length - 1];
    const aims = [target];
    if (qis.length === 2 && G.canister && qis.includes(G.canister.qi) && G.canister.qi !== target) aims.push(G.canister.qi);
    let lead = null;
    for (const qi of aims) {
      const to = renderer.gateAnchor(G, qi);
      if (!to) continue;
      const spark = { type: 'spark', from, to, t: 0, dur: SPARK_SECONDS, color: COLOR_OF(gate) };
      G.fx.push(spark);
      lead = lead || spark;
    }
    if (lead) await untilFx(lead, 1, epoch);
    if (epoch !== G.epoch) return;
    G.fx.push({ type: 'gate', parts: gateParts(gate, qis), tileQis: tileItems().map((it) => it.qi), t: 0, dur: GATE_SECONDS });
    audio.play(pop);
  }

  function gateParts(gate, qis) {
    if (gate === 'cx') return [{ qi: qis[0], role: 'ctrl', gate }, { qi: qis[1], role: 'targ', gate }];
    if (gate === 'cz') return [{ qi: qis[0], role: 'ctrl', gate }, { qi: qis[1], role: 'ctrl', gate }];
    if (gate === 'swap') return [{ qi: qis[0], role: 'swap', gate }, { qi: qis[1], role: 'swap', gate }];
    return [{ qi: qis[0], role: 'box', gate, symbol: GATE_INFO[gate].symbol }];
  }

  // Broken terminals: stuck in a loop, applying their gates one after another, one every
  // `every` seconds, whatever anyone does, and nobody can use them. A spark leaves the
  // screen just before each gate so that it lands as the gate takes effect.
  const BROKEN_SPARK = 0.3;
  function updateBroken(dt) {
    const room = G.room;
    if (!room || !G.q) return;
    for (const t of room.terminals) {
      const b = t.broken;
      if (!b) continue;
      t.clock += dt;
      const op = b.ops[t.step];
      if (!t.thrown && t.clock >= b.every - BROKEN_SPARK) {
        t.thrown = true;
        const to = renderer.gateAnchor(G, op.qi[op.qi.length - 1]);
        if (to) G.fx.push({ type: 'spark', from: center(screenRect(t)), to, t: 0, dur: BROKEN_SPARK, color: COLOR_OF(op.gate) });
      }
      if (t.clock < b.every) continue;
      t.clock -= b.every;
      t.thrown = false;
      t.step = (t.step + 1) % b.ops.length;
      const res = Q.auto([{ gate: op.gate, qubits: op.qi, angle: op.angle }]);
      if (!res.ok) continue;
      applySnapshot(res.state);
      if (G.dev.showGates) G.fx.push({ type: 'gate', parts: gateParts(op.gate, op.qi), tileQis: tileItems().map((it) => it.qi), t: 0, dur: Math.min(GATE_SECONDS, b.every * 0.8) });
    }
  }

  // How a gate reads in a sentence: "H on A", "CX on A and B", "RY(π/2) on P".
  function opWords(op) {
    const turns = op.angle / Math.PI;
    const angle = Math.abs(turns - 0.5) < 1e-9 ? '\u03c0/2' : Math.abs(turns - 1) < 1e-9 ? '\u03c0' : Number(op.angle).toFixed(2);
    return `${GATE_INFO[op.gate].symbol}${op.gate === 'ry' ? `(${angle})` : ''} on ${list(op.q)}`;
  }

  async function machineMeasure(term, op) {
    const epoch = G.epoch;
    const before = G.q;
    G.busy = true;
    ui.setTerminalBusy(true, carrying());
    const res = await Q.measure(op.qi, true, 'machine');
    G.busy = false;
    if (epoch !== G.epoch) return;
    ui.setTerminalBusy(false, carrying());
    if (!res.ok) {
      ui.setTerminalStatus(`The measurement failed. ${res.error}`, 'bad');
      return;
    }
    applySnapshot(res.state);
    reportCollapse(before, res.state, res.measured);
    const results = {};
    op.q.forEach((id, i) => {
      results[id] = res.state.definite[op.qi[i]];
    });
    const text = `The machine measured ${list(op.q.map((id) => `${id} = ${results[id]}`))}. Those are ordinary bits now.`;
    audio.play('collapse1');
    say(text, 'quantum');
    ui.setTerminalStatus(text, 'quantum');
    if (story().onMachine) story().onMachine(storyCtx(null), results);
  }

  // Whether qubit qi's latest operations are exactly `seq.gates` (the floor's own gates count
  // too), leaving it certain; `seq.value`: certain in that state; `seq.untouched`: with
  // nothing measured or reset anywhere since the sequence began.
  function endsWith(snap, qi, seq) {
    const gates = seq.gates;
    const mine = snap.ops.map((op, at) => ({ op, at })).filter(({ op }) => op.qubits.includes(qi)).slice(-gates.length);
    if (mine.length !== gates.length || snap.definite[qi] === null) return false;
    if (seq.value !== undefined && snap.definite[qi] !== seq.value) return false;
    if (!mine.every(({ op }, i) => (op.kind === 'gate' || op.kind === 'auto') && op.gate === gates[i])) return false;
    return !seq.untouched || !snap.ops.slice(mine[0].at).some((op) => op.kind === 'measure' || op.kind === 'reset');
  }

  function checkBonus(snap, target) {
    const bonus = G.level.bonus;
    if (bonus && bonus.sequences && bonus.sequences.some((s) => target === G.qIndex[s.q] && endsWith(snap, target, s))) G.bonusDone = true;
  }

  // SWAP between two platforms: after the swap delay (arrows show where each will go, so
  // the player can jump on or off), the states are exchanged and the two platforms trade
  // places, each carrying its old state to the other's place: the platform setting off
  // for R's place now shows R's qubit, which holds what was Q's. The other gates wait.
  const SWAP_SPEED = 260;

  // A swap's countdown: a tick for each new number.
  function countDown(dt) {
    const sw = G.swap;
    if (!sw) return;
    if (sw.go > 0) sw.go -= dt;
    if (sw.travel) return;
    sw.wait -= dt;
    const count = Math.max(1, Math.ceil(sw.wait - 1e-9));
    if (count < sw.count && sw.wait > 0) audio.play('tick');
    sw.count = count;
  }
  async function swapPlatforms(term, op) {
    const epoch = G.epoch;
    const [pa, pb] = op.qi.map((qi) => G.platforms.find((p) => p.qi === qi));
    G.busy = true;
    ui.setTerminalBusy(true, carrying());
    audio.play('switch');
    // A countdown, one number a second (3, 2, 1, SWAP! by default), set by the swap delay.
    // A swap op can set its own delay; 0 sends the platforms off at once.
    const delay = Number.isFinite(op.delay) ? op.delay : G.dev.swapDelay;
    G.swap = { a: pa, b: pb, wait: delay, delay, count: delay, go: 0 };
    if (delay > 0) {
      audio.play('tick');
      say(`SWAP ${pa.q} and ${pb.q}: the platforms trade places in ${delay}.`, 'info');
    }
    await new Promise((resolve) => {
      const tick = () => (epoch !== G.epoch || G.swap.wait <= 0 ? resolve() : requestAnimationFrame(tick));
      tick();
    });
    if (epoch !== G.epoch) return;
    const before = G.q;
    const res = await Q.apply('swap', op.qi);
    if (!res.ok) {
      G.swap = null;
      G.busy = false;
      ui.setTerminalBusy(false, carrying());
      ui.setTerminalStatus(`That gate did not go through. ${res.error}`, 'bad');
      return;
    }
    G.swap.go = delay > 0 ? 0.7 : 0; // SWAP! on screen as they set off, after a countdown
    if (delay > 0) audio.play('tickGo');
    if (G.dev.showGates) await throwGate(term, 'swap', op.qi, 'gate', epoch);
    else audio.play('gate');
    if (epoch !== G.epoch) return;
    // Each platform takes on the other's qubit and place, and sets off.
    for (const key of ['qi', 'q', 'need', 'y0', 'y1']) [pa[key], pb[key]] = [pb[key], pa[key]];
    [pa.placeX, pb.placeX] = [pb.placeX, pa.placeX];
    G.swap.travel = true;
    G.stats.gates += 1;
    applySnapshot(res.state);
    checkBonus(res.state, op.qi[0]);
    const words = (qi) => stateSentence(res.state, qi);
    say(`SWAP: ${before.labels[op.qi[0]]} and ${before.labels[op.qi[1]]} traded states, and their platforms trade places. ${words(op.qi[0])} ${words(op.qi[1])}`, 'quantum');
    await new Promise((resolve) => {
      const tick = () => (epoch !== G.epoch || (pa.x === pa.placeX && pb.x === pb.placeX) ? resolve() : requestAnimationFrame(tick));
      tick();
    });
    if (epoch !== G.epoch) return;
    G.swap = null;
    G.busy = false;
    ui.setTerminalBusy(false, carrying());
  }

  // Gates made of two (ENTANGLE: H, then CX; DISENTANGLE: CX, then H), and gates on
  // whichever canister is in hand ('@carried') or in the dock ('@dock1', '@dock2').
  const COMPOSITE = {
    entangle: [['h', [0]], ['cx', [0, 1]]],
    disentangle: [['cx', [0, 1]], ['h', [0]]],
  };
  function resolveQubit(id) {
    if (id === '@carried') return carriedCargo() ? carriedCargo().q : null;
    if (id === '@dock1' || id === '@dock2') {
      const c = G.dock && G.dock.slots[id === '@dock1' ? 0 : 1];
      return c ? c.q : null;
    }
    return id;
  }

  async function applyComposite(term, op) {
    const ids = op.q.map(resolveQubit);
    if (ids.some((id) => !id)) {
      const why = op.q.some((id) => id.startsWith('@dock')) ? 'Put a canister in each slot of the dock first.' : 'Bring a canister here first.';
      ui.setTerminalStatus(why, 'bad');
      say(why, 'bad');
      return;
    }
    const qis = ids.map((id) => G.qIndex[id]);
    if (op.gate === 'disentangle') checkSwap(qis); // Alice and Bob's story: is the docked pair right?
    const steps = COMPOSITE[op.gate] || [[op.gate, qis.map((_, k) => k)]];
    const epoch = G.epoch;
    G.busy = true;
    ui.setTerminalBusy(true, carrying());
    let res = null;
    for (const [gate, which] of steps) {
      const on = which.map((k) => qis[k]);
      res = await Q.apply(gate, on);
      if (!res.ok) break;
      applySnapshot(res.state);
      if (G.dev.showGates) await throwGate(term, gate, on, 'gate', epoch);
      if (epoch !== G.epoch) return;
    }
    G.busy = false;
    ui.setTerminalBusy(false, carrying());
    if (!res || !res.ok) {
      ui.setTerminalStatus(`That gate did not go through. ${res ? res.error : ''}`, 'bad');
      return;
    }
    G.stats.gates += 1;
    const info = GATE_INFO[op.gate];
    const text = `${info.name} on ${ids.join(' and ')}: ${op.gate === 'entangle' ? `H on ${ids[0]}, then CX ${ids[0]} to ${ids[1]}` : op.gate === 'disentangle' ? `CX ${ids[0]} to ${ids[1]}, then H on ${ids[0]}` : info.name}.`;
    say(text, 'quantum');
    ui.setTerminalStatus(text, 'quantum');
    if (op.gate === 'disentangle') afterSwap();
  }

  // -- Alice and Bob: entanglement swapping ---------------------------------------
  //
  // Bob's qubit is entangled with one canister and Alice's with another; both canisters are docked.
  // DISENTANGLE on them, and a look at both, entangles Alice's and Bob's qubits with each other.
  function pairOf(snap, a, b) {
    return (snap.pairs || []).find((pr) => (pr.qubits[0] === a && pr.qubits[1] === b) || (pr.qubits[0] === b && pr.qubits[1] === a));
  }
  // Two qubits in a Bell state, on their own: perfect correlations in Z and in X.
  function bellPair(snap, a, b) {
    const grp = (snap.groups || []).find((g) => g.includes(a));
    const pr = pairOf(snap, a, b);
    return !!(grp && grp.length === 2 && grp.includes(b) && pr && Math.abs(Math.abs(pr.zz) - 1) < 1e-6 && Math.abs(Math.abs(pr.xx) - 1) < 1e-6);
  }
  function checkSwap(qis) {
    const story = G.level.swapStory;
    if (!story) return;
    const [a, b] = story.friends.map((id) => G.qIndex[id]);
    const [d1, d2] = qis;
    const ok = (bellPair(G.q, d1, a) && bellPair(G.q, d2, b)) || (bellPair(G.q, d1, b) && bellPair(G.q, d2, a));
    G.swapState = ok ? 'swapped' : null;
    const box = (G.room.intercoms || []).find((i) => i.id === (ok ? story.goodFrom : story.badFrom));
    G.pendingLine = box ? { box, lines: ok ? story.good : story.bad } : null;
  }
  function afterSwap() {
    const said = G.pendingLine;
    G.pendingLine = null;
    if (said) {
      G.intercom = null;
      speak(said.box, said.lines);
    }
  }

  // The flashlight on the dock (both slots full) measures both canisters in it.
  function updateDockLook(dt, hand, angle, lit) {
    const d = G.dock;
    if (!d || !d.slots[0] || !d.slots[1] || !G.q) return;
    const qis = d.slots.map((c) => c.qi);
    const open = qis.some((qi) => G.q.definite[qi] === null);
    const r = { x: d.x - 26, y: d.y - 34, w: 52, h: 34 };
    const on = open && lit && rectLit(hand, angle, r, G.torch.range);
    d.exposure = on ? d.exposure + dt : 0;
    if (d.exposure < TORCH.dwell) return;
    d.exposure = 0;
    const before = G.q;
    const res = Q.measure(qis, false, 'torch');
    if (!res.ok) return;
    applySnapshot(res.state);
    reportCollapse(before, res.state, res.measured);
    const bits = qis.map((qi) => res.state.definite[qi]).join('');
    bubble({ x: d.x, y: d.y - 46 }, bits);
    if (G.swapState === 'swapped') finishSwap(bits);
  }

  // Bob adjusts his qubit by the result (X and Z as needed), and Alice and Bob are a perfect
  // pair: then Bob gives the exit code, a random four bits.
  function finishSwap(bits) {
    const story = G.level.swapStory;
    G.swapState = 'done';
    const [a, b] = story.friends.map((id) => G.qIndex[id]);
    let pr = pairOf(G.q, a, b);
    if (pr && pr.zz < 0) {
      const res = Q.apply('x', [b]);
      if (res.ok) applySnapshot(res.state);
      pr = pairOf(G.q, a, b);
    }
    if (pr && pr.xx < 0) {
      const res = Q.apply('z', [b]);
      if (res.ok) applySnapshot(res.state);
    }
    let code = '0000';
    while (code === '0000') code = Array.from({ length: 4 }, () => (Math.random() < 0.5 ? '1' : '0')).join('');
    G.exitCode = code;
    const lines = story.finale.map((l) => l.text.replace('{code}', code));
    const who = story.finale.map((l) => l.who);
    const box = (G.room.intercoms || []).find((i) => i.id === story.finaleFrom);
    G.intercom = null;
    setTimeout(() => {
      if (G.swapState !== 'done') return;
      speak(box, lines, () => {}, who);
      if (G.door) G.door.key = code; // the lock now takes it
      if (box) box.lines = [lines[lines.length - 1]]; // nudge him again: he repeats the code
    }, 1200);
    panel.log(`Measured ${bits}. Bob adjusts his qubit, and Alice and Bob are perfectly entangled.`, 'quantum');
  }

  async function applyOp(i) {
    const term = G.terminal || G.passive;
    if (term && term.ops[i]) clearIntercom(); // using a terminal clears the Professor's bubble
    if (term && term.ops[i]) G.lastTerminal = term;
    if (term && term.quick) {
      if (term.ops[i]) quickTerminal(term);
      return;
    }
    if (!term || !term.ops[i]) return;
    // A one-qubit gate asked for while the last is still landing waits its turn (up to 8), so
    // tapping 1 quickly (eight R_y gates under a light, say) counts every press.
    if (G.busy) {
      const gate = term.ops[i].gate;
      if (gate !== 'swap' && gate !== 'measure' && G.opQueue.length < 8) G.opQueue.push({ term, i });
      return;
    }
    const op = term.ops[i];
    if (op.needsCanister && !carrying()) {
      ui.setTerminalStatus('That gate acts on the canister qubit. Bring the canister here first.', 'bad');
      return;
    }
    if (COMPOSITE[op.gate] || op.q.some((id) => id[0] === '@')) {
      await applyComposite(term, op);
      return;
    }
    if (op.gate === 'measure') {
      await machineMeasure(term, op);
      return;
    }
    if (op.gate === 'swap' && G.platforms.filter((p) => op.qi.includes(p.qi)).length === 2) {
      await swapPlatforms(term, op);
      return;
    }
    const qis = op.qi;
    const target = qis[qis.length - 1];
    const epoch = G.epoch;
    const before = G.q;
    G.busy = true;
    ui.setTerminalBusy(true, carrying());
    const res = await Q.apply(op.gate, qis, op.angle);
    const wasDefinite = before.definite[target] !== null;
    const nowDefinite = res.ok && res.state.definite[target] !== null;
    const pop = wasDefinite && !nowDefinite ? 'superpose' : 'gate';
    if (res.ok && G.dev.showGates) await throwGate(term, op.gate, qis, pop, epoch);
    G.busy = false;
    if (epoch !== G.epoch) return;
    ui.setTerminalBusy(false, carrying());
    if (!res.ok) {
      ui.setTerminalStatus(`That gate did not go through. ${res.error}`, 'bad');
      return;
    }
    if (!op.extra) G.stats.gates += 1; // `extra`: an optional gate (a side quest), not counted
    applySnapshot(res.state);
    checkBonus(res.state, target);

    if (!G.dev.showGates) {
      const to = renderer.anchorOf(G, target);
      if (to) G.fx.push({ type: 'spark', from: center(screenRect(term)), to, t: 0, dur: SPARK_SECONDS, color: COLOR_OF(op.gate) });
      audio.play(pop);
    }

    const info = GATE_INFO[op.gate];
    const what = op.gate === 'cx' ? `CX ${op.q[0]} to ${op.q[1]}` : op.gate === 'cz' ? `CZ on ${op.q[0]} and ${op.q[1]}` : `${info.symbol} on ${op.q[0]}`;
    let text = `${what}. ${stateSentence(res.state, target)}`;
    if (op.gate === 'z' && !nowDefinite) text = `${what}. The odds did not move, but the phase flipped. ${stateSentence(res.state, target)}`;
    if (op.gate === 'cx' && wasDefinite && nowDefinite && before.definite[target] === res.state.definite[target]) {
      text = `${what}. ${op.q[0]} is in state 0, so nothing flipped. ${stateSentence(res.state, target)}`;
    }
    say(text, nowDefinite ? 'info' : 'quantum');
    ui.setTerminalStatus(text, nowDefinite ? '' : 'quantum');
  }

  // -- measurement: flashlight and locks ---------------------------------------

  function reportCollapse(before, snap, measured) {
    const seen = new Set(measured.map((e) => e.qubit));
    for (const e of measured) {
      if (!e.random) continue;
      G.stats.chance += 1; // an outcome left to chance (see the "no luck" star)
      if (e.by === 'torch') G.stats.looks += 1;
      const platform = G.platforms.find((p) => p.qi === e.qubit);
      const pt = renderer.anchorOf(G, e.qubit);
      addRing(pt, '#ffd98a', 52);
      addFloater(pt, `${e.label} → ${e.result}`, e.result ? '#ffd98a' : '#8fb3ff');
      audio.play(e.result ? 'collapse1' : 'collapse0');
      G.shake = 0.5;
      if (platform && platform.need !== e.result) G.stats.unlucky += 1;
      const value = valueWords(e.qubit, e.result);
      let text = `${e.label} was measured: it collapsed to ${value}.`;
      if (e.by === 'torch') text = `Flashlight on ${e.label}: it collapsed to ${value}.`;
      if (e.by === 'lock') text = `The lock observed ${e.label}: it collapsed to ${value}.`;
      if (e.by === 'touch') text = G.touchUnderfoot ? `${e.label} went into superposition under your feet, and your touch measured it: it collapsed to ${value}.` : `You landed on ${e.label} without looking: it collapsed to ${value}.`;
      if (e.by === 'light') text = `The backup light observed ${e.label}: it collapsed to ${value}.`;
      const partners = [];
      for (let q = 0; q < snap.definite.length; q += 1) {
        if (!seen.has(q) && before.definite[q] === null && snap.definite[q] !== null) {
          partners.push(q);
          seen.add(q);
          addRing(renderer.anchorOf(G, q), '#ff8adf', 40);
          addFloater(renderer.anchorOf(G, q), `${snap.labels[q]} → ${snap.definite[q]}`, '#ff8adf');
        }
      }
      if (partners.length) {
        text += ` Entangled partner${partners.length > 1 ? 's' : ''} collapsed with it: ${list(partners.map((q) => `${snap.labels[q]} = ${snap.definite[q]}`))}.`;
      }
      say(text, 'quantum');
    }
  }

  // The canister measured (by a light): it collapses, and whatever is entangled with it.
  function measureCanister(by) {
    const c = G.canister;
    const before = G.q;
    const res = Q.measure([c.qi], false, by);
    if (!res.ok) return;
    applySnapshot(res.state);
    reportCollapse(before, res.state, res.measured);
  }

  async function observe(platforms, by) {
    const epoch = G.epoch;
    const before = G.q;
    for (const p of platforms) p.pending = true;
    const res = await Q.measure(platforms.map((p) => p.qi), false, by);
    if (epoch !== G.epoch) return;
    for (const p of platforms) {
      p.pending = false;
      p.exposure = 0;
    }
    if (!res.ok) {
      ui.toast(`The measurement failed. ${res.error}`, 'bad');
      return;
    }
    applySnapshot(res.state);
    reportCollapse(before, res.state, res.measured);
  }

  // Flashlight auto-aim: the tilt that points the beam at the nearest measurable thing in front
  // (a superposed platform's nearer outline, a lock panel, the dock with both canisters in, the
  // beast's face), within the beam's reach; null when there is none.
  const AIM_MANUAL = 1.5; // seconds I / K keep the aim after they are let go
  function autoAimTilt(pl) {
    const hand = handOf(pl);
    const t = G.torch;
    const spots = [];
    for (const p of G.room.platforms) {
      if (p.state !== null || p.pending) continue;
      spots.push(center(slotRect(p, 0)), center(slotRect(p, 1)));
    }
    const d = G.room.door;
    if (d && d.key && !d.unlocked && !d.byHand) spots.push(center(lockRect(d)));
    const k = G.dock;
    if (k && k.slots[0] && k.slots[1] && G.q && k.slots.some((c) => G.q.definite[c.qi] === null)) spots.push({ x: k.x, y: k.y - 17 });
    if (G.beast && G.beast.phase === 'fight' && G.q && G.q.definite[G.qIndex.CAT] === null) {
      const r = G.level.beast.sight;
      spots.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    }
    let best = null;
    for (const s of spots) {
      const dx = s.x - hand.x;
      const dy = s.y - hand.y;
      if (Math.sign(dx) !== pl.facing || Math.abs(dx) < 4) continue; // only in front
      const dist = Math.hypot(dx, dy);
      if (dist > t.range) continue;
      const tilt = Math.atan2(-dy, Math.abs(dx));
      if (Math.abs(tilt) > 1.35) continue;
      if (!best || dist < best.dist) best = { dist, tilt };
    }
    return best ? best.tilt : null;
  }

  function updateTorch(dt) {
    const pl = G.player;
    const t = G.torch;
    const dead = t.battery === 'dead';
    const none = t.battery === 'none'; // no flashlight yet (story level 0): F does nothing
    // Flashlight mode (Options): 'hold', F held shines; 'switch', F turns it on and off.
    const hold = G.dev.torchMode !== 'switch';
    // Aim: straight ahead, tilted by I / K (the tilt eases back to straight ahead after a few steps
    // of walking without I or K); with Mouse Aim on (Options), the mouse while it is over
    // the game picture.
    if (input.pointer.moved) {
      t.useMouse = input.pointer.inside;
      input.pointer.moved = false;
    }
    if (!input.pointer.inside || !G.dev.mouseAim) t.useMouse = false;
    if (G.mode === 'play') {
      const tilt = (input.held.tiltUp ? 1 : 0) - (input.held.tiltDown ? 1 : 0);
      t.manual = Math.max(0, (t.manual || 0) - dt);
      const shining = hold ? !!input.held.torch : t.on;
      const aim = !tilt && !t.useMouse && shining && !t.manual && !dead && !none ? autoAimTilt(pl) : null;
      if (tilt) {
        t.useMouse = false;
        t.tilt = Math.max(-1.35, Math.min(1.35, t.tilt + tilt * 1.2 * dt));
        t.walked = 0;
        t.manual = AIM_MANUAL; // I / K win for a moment over the auto-aim
      } else if (aim !== null) {
        // Auto-aim: the beam swings to the nearest thing in front that it can measure.
        const k = Math.min(1, dt * 6);
        t.tilt += (aim - t.tilt) * k;
        t.walked = 0;
      } else if (pl.onGround && Math.abs(pl.vx) > 20) {
        t.walked = (t.walked || 0) + Math.abs(pl.vx) * dt;
        if (t.walked > TILT_RESET_STEPS) t.tilt = Math.sign(t.tilt) * Math.max(0, Math.abs(t.tilt) - 2.5 * dt); // back to level, and no further
      }
      if (input.take('torch') && !none) {
        if (dead) {
          if (story().onDeadTorch) story().onDeadTorch(storyCtx(null));
        } else if (!hold) {
          t.on = !t.on;
          audio.play('click');
          ui.announce(t.on ? 'Flashlight on.' : 'Flashlight off.');
        }
      }
      if (t.useMouse) {
        const hand = handOf(pl);
        const dx = input.pointer.x - hand.x;
        const dy = input.pointer.y - hand.y;
        if (Math.hypot(dx, dy) > 6) {
          if (Math.abs(dx) > 8) pl.facing = dx >= 0 ? 1 : -1;
          t.angle = Math.atan2(dy, dx);
        }
      } else {
        t.angle = pl.facing > 0 ? -t.tilt : Math.PI + t.tilt;
      }
    }
    let blink = false;
    if (t.battery === 'low' && G.mode === 'play') {
      t.flickT -= dt;
      if (t.flickT <= 0) {
        t.flickLeft = 0.8;
        t.flickT = 2.6 + Math.random() * 3;
      }
      if (t.flickLeft > 0) {
        t.flickLeft -= dt;
        // About 2.4 blinks a second: under the 3 flashes a second that can trigger seizures (WCAG 2.3.1).
        blink = Math.sin(t.flickLeft * 15) > -0.1;
      }
    }
    t.lowered = G.mode !== 'play';
    t.active = (hold ? !!input.held.torch : t.on) && !t.lowered && !dead && !none && !blink;

    if (G.mode !== 'play' || !G.q) return;
    const hand = handOf(pl);
    const ready = [];
    for (const p of G.room.platforms) {
      if (p.state !== null || p.pending) {
        if (p.state !== null) p.exposure = 0;
        continue;
      }
      const lit = t.active && (rectLit(hand, t.angle, slotRect(p, 0), t.range) || rectLit(hand, t.angle, slotRect(p, 1), t.range));
      p.exposure = lit ? p.exposure + dt : 0;
      if (p.exposure >= TORCH.dwell) ready.push(p);
    }
    if (ready.length) observe(ready, 'torch');
    updateDockLook(dt, hand, t.angle, t.active);
  }

  // -- the exit -----------------------------------------------------------------

  async function tryDoor() {
    const d = G.door;
    const epoch = G.epoch;
    if (d.pending || d.unlocked) return;
    d.pending = true;
    let snap = G.q;
    const bitsOf = (s) => d.lockQi.map((q) => (s.definite[q] === null ? '?' : s.definite[q])).join('');
    if (d.check || bitsOf(snap).includes('?') || bitsOf(snap) !== d.lastRead) {
      if (d.check) {
        const res = await Q.auto(d.check.map((op) => ({ gate: op.gate, qubits: op.q.map((id) => G.qIndex[id]) })));
        if (epoch !== G.epoch) return;
        if (res.ok) applySnapshot(res.state);
      }
      const before = G.q;
      const res = await Q.measure(d.lockQi, true, 'lock');
      if (epoch !== G.epoch) return;
      if (!res.ok) {
        d.pending = false;
        ui.toast(`The lock could not be read. ${res.error}`, 'bad');
        return;
      }
      applySnapshot(res.state);
      reportCollapse(before, res.state, res.measured);
      snap = res.state;
    }
    const bits = bitsOf(snap);
    const spaced = (s) => s.split('').join(' ');
    d.lastRead = bits;
    if (bits === d.key) {
      d.unlocked = true;
      d.open = true;
      audio.play('unlock');
      addRing(center(lockRect(d)), '#7dffa8', 60);
      say(`The lock read ${spaced(bits)}. Key accepted: the exit is open.`, 'good', true);
    } else {
      G.stats.denied += 1;
      d.deniedT = 1.2;
      audio.play('denied');
      if (d.reprep) {
        say(`The lock read ${spaced(bits)} but needs ${spaced(d.key)}. Refused, and the key was used up. A fresh one is being prepared: the whole transfer has to be done again.`, 'bad', true);
        if (story().onRefused) story().onRefused(storyCtx(null));
        await reprepare(null);
        if (epoch !== G.epoch) return;
        d.lastRead = null;
      } else {
        const ones = d.lockQi.filter((q) => snap.definite[q] === 1);
        say(`The lock read ${spaced(bits)} but the key is ${spaced(d.key)}. Refused${ones.length ? ', and the lamps were reset to state 0' : ''}.`, 'bad', true);
        if (ones.length) {
          const res = await Q.reset(ones);
          if (epoch !== G.epoch) return;
          if (res.ok) {
            applySnapshot(res.state);
            d.lastRead = bitsOf(res.state);
          }
        }
      }
    }
    d.pending = false;
  }

  // With the passive terminal developer option, an exit opens by itself as soon as
  // every lamp is certain and matches the key: reading certain lamps changes
  // nothing, so no measurement is needed. A lock that runs its own gates before
  // reading (floor 6) still has to be tried, since those gates are part of the test.
  function autoOpen(d) {
    if (!d.key || d.unlocked || d.pending || d.check || !G.q) return;
    const bits = d.lockQi.map((q) => (G.q.definite[q] === null ? '?' : G.q.definite[q])).join('');
    if (bits !== d.key) return;
    d.unlocked = true;
    d.open = true;
    d.lastRead = bits;
    audio.play('unlock');
    addRing(center(lockRect(d)), '#7dffa8', 60);
    // In a story level with a blackout, the blackout is the news, not the lock.
    if (!G.level.blackout) say(`The lamps show ${bits.split('').join(' ')}, which matches the key: the exit opens by itself.`, 'good', true);
  }

  function updateDoor(dt) {
    const d = G.room.door;
    if (!d) return;
    const pl = G.player;
    if (d.deniedT > 0) d.deniedT -= dt;
    if (G.dev.passiveTerminal) autoOpen(d);
    // A story level's blackout: the exit unlocks, and the lights go out before it opens.
    if (G.level.blackout && d.unlocked && !G.blackout) startBlackout();
    if (d.key && !d.unlocked && !d.byHand) {
      const lit = G.torch.active && rectLit(handOf(pl), G.torch.angle, lockRect(d), G.torch.range);
      if (!lit) {
        d.exposure = 0;
        d.armed = true;
      } else if (d.armed && !d.pending) {
        d.exposure += dt;
        if (d.exposure >= TORCH.dwell) {
          d.armed = false;
          d.exposure = 0;
          tryDoor();
        }
      }
    }
    if (d.open && pl.onGround && overlap({ x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h }, doorRect(d))) {
      if (G.level.outro && !G.outro) startOutro();
      else completeFloor();
    }
  }

  // A story level's `outro`: at the exit the clock stops, and after a moment the Professor says
  // his lines, with a pause between them, before the end screen. Space or Enter hurries it on.
  const OUTRO = { first: 0.9, line: 2.6, gap: 1.4, last: 2.6 };
  const REDUCE_MOTION = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function startOutro() {
    G.outro = { t: 0, step: 0 };
    G.player.vx = 0;
    G.player.visible = false; // gone up the stairs
    G.torch.active = false;
    clearIntercom();
    setMode('cutscene');
  }

  function updateOutro(dt) {
    const o = G.outro;
    const lines = G.level.outro.lines;
    const box = G.room.intercoms.find((i) => i.person) || G.room.intercoms[0];
    if (G.intercom) G.intercom.t += dt;
    o.t += dt;
    const hurry = input.take('jump') || takeUse();
    // Steps: 0 waiting, then for each line k: 2k+1 speaking, 2k+2 the pause after it.
    const speakingLine = (o.step - 1) / 2;
    const due = o.step === 0 ? OUTRO.first : o.step % 2 ? (speakingLine === lines.length - 1 ? OUTRO.last : OUTRO.line) : OUTRO.gap;
    if (!hurry && o.t < due) return;
    o.t = 0;
    o.step += 1;
    if (o.step % 2) {
      const k = (o.step - 1) / 2;
      if (k >= lines.length) return finishOutro();
      G.intercom = null;
      speak(box, [lines[k]]);
    } else {
      G.intercom = null;
      if (o.step / 2 >= lines.length) finishOutro();
    }
  }

  function finishOutro() {
    G.intercom = null;
    setMode('play');
    completeFloor();
  }

  // -- things in reach --------------------------------------------------------------

  function findInteract() {
    const pl = G.player;
    const room = G.room;
    for (const t of room.terminals) t.near = false;
    for (const n of room.npcs) n.near = false;
    for (const p of room.portals) p.near = false;
    if (room.door) room.door.near = false;
    if (!pl.onGround) return null;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    let best = null;
    const offer = (type, obj, x, y, reach) => {
      if (Math.abs(feet - y) > 6) return;
      const d = Math.abs(cx - x);
      if (d < reach && (!best || d < best.d)) best = { type, obj, d };
    };
    for (const t of room.terminals) if (!t.broken && !(t.wreck > 0) && !t.used) offer(t.box && G.flags.opened ? 'cat' : 'terminal', t, t.x, t.y, 26); // nobody can use a broken one
    for (const n of room.npcs) offer('npc', n, n.x, n.y, 34);
    if (G.dock) {
      G.dock.near = false;
      offer('dock', G.dock, G.dock.x, G.dock.y, 34);
    }
    for (const p of room.portals) offer('portal', p, p.x, p.y, 22);
    const d = room.door;
    if (d && d.key && !d.unlocked) {
      const left = lockRect(d).x;
      const right = d.x + 22;
      offer('lock', d, (left + right) / 2, d.y, (right - left) / 2 + 8);
    }
    // An intercom right in front of you (a person: beside them): Enter calls the Professor (talks).
    // Only when nothing else is in reach: at a terminal, Enter applies its gate and H calls.
    if (!best && G.level.story) for (const ic of room.intercoms || []) if (!ic.yell) offer('intercom', ic, ic.x, ic.y, ic.person ? 46 : 16);
    if (best) best.obj.near = true;
    return best;
  }

  function pickUpCargo() {
    if (!G.cargo || !G.cargo.length || carriedCargo()) return;
    const pl = G.player;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    const c = G.cargo.find((k) => !k.carried && k.slot === null && Math.abs(cx - k.x) < 16 && Math.abs(feet - k.y) < 8);
    if (!c) return;
    c.carried = true;
    audio.play('gate');
    say(`You picked up a canister: ${c.q}. You can carry one at a time.`, 'info');
    updateHud();
  }

  // The dock: Enter puts the canister you carry in a free slot, or takes back the one you stand nearer to.
  function useDock() {
    const d = G.dock;
    const c = carriedCargo();
    if (c) {
      const free = d.slots.indexOf(null);
      if (free < 0) {
        say('Both slots of the dock are full. Take one out first (Enter, with empty hands).', 'bad');
        return;
      }
      c.carried = false;
      c.slot = free;
      d.slots[free] = c;
      audio.play('unlock');
      say(`Canister ${c.q} docked in slot ${free + 1}.`, 'good');
    } else {
      // The one nearer to you (slot 1 on the left, slot 2 on the right), if both are full.
      const cx = G.player.x + PLAYER.w / 2;
      const full = [0, 1].filter((k) => d.slots[k]);
      if (!full.length) return;
      const at = full.reduce((best, k) => (Math.abs(cx - (d.x + (k ? 14 : -14))) < Math.abs(cx - (d.x + (best ? 14 : -14))) ? k : best));
      const k = d.slots[at];
      d.slots[at] = null;
      k.slot = null;
      k.carried = true;
      audio.play('gate');
      say(`You took canister ${k.q} back out of the dock.`, 'info');
    }
    updateHud();
  }

  function pickUps() {
    pickUpCargo();
    const pl = G.player;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    const c = G.canister;
    if (c && !c.carried && c.roomId === G.room.id && Math.abs(cx - c.x) < 16 && Math.abs(feet - c.y) < 8) giveCanister();
    const fl = G.room.flashlight;
    if (fl && !fl.taken && Math.abs(cx - fl.x) < 18 && Math.abs(feet - fl.y) < 8) {
      fl.taken = true;
      G.torch.battery = 'ok';
      G.torch.on = false; // Switch mode: F turns it on
      audio.play('success');
      G.banner = { text: 'FLASHLIGHT ACQUIRED!', t: 0, dur: 2.2 };
      panel.log('Flashlight acquired. F shines it.', 'good');
      ui.announce('Flashlight acquired! Press F to shine it.');
      updateHud();
      storyEvent('flashlight');
    }
    const b = G.room.battery;
    if (!b || b.taken) return;
    // A failing flashlight gives out on reaching the battery's ledge (diesOnArrival) or on
    // standing anywhere in the stretch diesAt: [x0, x1].
    const dies = b.diesOnArrival ? Math.abs(feet - b.y) < 2 : b.diesAt ? cx >= b.diesAt[0] && cx <= b.diesAt[1] : false;
    if (dies && G.torch.battery === 'low' && pl.onGround) {
      G.torch.battery = 'dead';
      audio.play('denied');
      updateHud();
      panel.log('Your flashlight has died.', 'bad');
      if (story().onBatteryDead) story().onBatteryDead(storyCtx(null));
    }
    if (Math.abs(cx - b.x) < 18 && Math.abs(feet - b.y) < 8) {
      b.taken = true;
      G.torch.battery = 'ok';
      G.torch.range = b.range || TORCH.range; // a spare battery can be a weak one
      G.torch.on = true;
      audio.play('unlock');
      say(b.range ? 'Spare battery fitted. It is a weak one: the beam only reaches a short way.' : 'New battery fitted. The flashlight is steady again.', 'good', LONG_TOAST);
      updateHud();
      if (story().onBattery) story().onBattery(storyCtx(null));
    }
  }

  // The canister: walked into, or (story mode) handed over by the Professor.
  function giveCanister() {
    const c = G.canister;
    if (!c || c.carried) return;
    c.carried = true;
    if (G.level.story) {
      audio.play('success');
      G.banner = { text: 'QUBIT CANISTER ACQUIRED!', t: 0, dur: 2.2 };
      panel.log(`Qubit canister acquired: your own qubit, ${c.q}, in state 0.`, 'good');
      ui.announce(`Qubit canister acquired! Your own qubit, ${c.q}, starts in state 0.`);
    } else {
      audio.play('gate');
      say(`You picked up the canister. It holds the sealed qubit ${c.q}.`, 'info', LONG_TOAST);
    }
    updateHud();
    if (story().onCanister) story().onCanister(storyCtx(null));
  }

  function petCat() {
    const at = anchorNamed('box');
    if (!at) return;
    audio.play('meow');
    G.bubbles = G.bubbles.filter((b) => !b.cat);
    G.bubbles.push({ anchor: at, text: '*meow*', cat: true, t: 0, dur: 1.8 });
    panel.log('You pet the cat. Meow.', 'info');
    ui.announce('Meow.');
  }

  // -- platformer physics -----------------------------------------------------

  function slabs() {
    const out = [];
    for (const s of G.room.solids) if (s.kind === 'stand') out.push(s);
    for (const p of G.room.platforms) if (p.state !== null) out.push({ x: p.x, y: p.y, w: p.w, h: PLATFORM_H, platform: p });
    return out;
  }

  // Certain platforms glide to the slot their state says, carrying the player; a platform
  // in a swap travels to its new place whatever its state.
  function movePlatforms(dt) {
    const pl = G.player;
    for (const p of G.platforms) {
      const bx = p.x;
      const by = p.y;
      if (p.axis !== 'x' && p.x !== p.placeX) {
        p.x += Math.sign(p.placeX - p.x) * Math.min(Math.abs(p.placeX - p.x), SWAP_SPEED * dt);
        if (p.state !== null) p.targetX = p.x;
      } else if (p.state !== null && p.axis === 'x') p.x += Math.sign(p.targetX - p.x) * Math.min(Math.abs(p.targetX - p.x), (p.speed || 240) * dt);
      if (p.state !== null) p.y += Math.sign(p.targetY - p.y) * Math.min(Math.abs(p.targetY - p.y), 300 * dt);
      if (pl.standing === p) {
        pl.x += p.x - bx;
        pl.y += p.y - by;
      }
    }
  }

  // Backup lights: each traces its lit area around the shadows of solids and certain
  // platforms, and measures (or, for an emergency light, damps to 0) a platform it
  // rests on for long enough. The flashlight's rule, without the player.
  const certainRects = (room) => room.platforms.filter((p) => p.state !== null).map((p) => ({ p, r: { x: p.x, y: p.y, w: p.w, h: PLATFORM_H } }));

  // Every frame, in any mode: the lit area of each light, for drawing and for updateLights.
  // Options, Timing: Relaxed gives the timed challenges more time (WCAG 2.2.1, adjustable time
  // limits): lights take twice as long to measure, blinking lights stay off half as long again,
  // and the beast's paws wind up twice as long before they drop.
  const relaxed = () => G.dev.timing === 'relaxed';
  const dwellOf = (light) => (light.dwell || LIGHT_KINDS[light.kind].dwell) * (relaxed() ? 2 : 1);

  function traceLights() {
    const room = G.room;
    if (!room || !room.lights || !room.lights.length) return;
    const blockers = [...room.solids, ...certainRects(room).map((c) => c.r)];
    for (const light of room.lights) light.poly = light.off ? null : lightPolygon(light, blockers); // a blinking light, off: no light
  }

  // A blinking light (`blink: { on, warn, off }`, seconds): on, then off, flickering for `warn`
  // seconds before it comes back on. It starts on. Its clock runs only while the level is played.
  function blinkLights(dt) {
    for (const light of G.room.lights || []) {
      const b = light.blink;
      if (!b) continue;
      const off = b.off * (relaxed() ? 1.5 : 1);
      light.clock = ((light.clock === undefined ? b.phase || 0 : light.clock) + dt) % (b.on + off);
      const t = light.clock;
      light.off = t >= b.on;
      light.warn = light.off && t >= b.on + off - b.warn; // about to come back on
    }
  }

  function updateLights(dt) {
    const room = G.room;
    if (!room.lights.length || !G.q) return;
    blinkLights(dt);
    const solids = room.solids;
    const certain = certainRects(room);
    // A carried canister in superposition, under a light that is on, is measured too (with
    // anything entangled with it): `measuresCanister` on the light.
    const k = carriedCargo();
    if (k && G.q.definite[k.qi] === null) {
      const pl = G.player;
      const r = { x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h };
      const light = room.lights.find((l) => l.measuresCanister && l.poly && rectInLight(r, l.poly));
      k.lightExposure = light ? (k.lightExposure || 0) + dt : 0;
      if (light && k.lightExposure >= dwellOf(light)) {
        k.lightExposure = 0;
        G.stats.lightHits = (G.stats.lightHits || 0) + 1;
        const before = G.q;
        const res = Q.measure([k.qi], false, 'light');
        if (res.ok) {
          applySnapshot(res.state);
          reportCollapse(before, res.state, res.measured);
          say(`The light measured canister ${k.q}: it collapsed, and its entanglement is gone.`, 'bad', true);
        }
      }
    }
    const c = G.canister;
    if (c && c.carried && G.q.definite[c.qi] === null && !c.pending) {
      const pl = G.player;
      const r = { x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h };
      const light = room.lights.find((l) => l.measuresCanister && l.poly && rectInLight(r, l.poly));
      c.lightExposure = light ? (c.lightExposure || 0) + dt : 0;
      if (light && c.lightExposure >= dwellOf(light)) {
        c.lightExposure = 0;
        measureCanister('light');
      }
    }
    for (const p of room.platforms) {
      if (p.pending) continue;
      // What a light acts on: a superposed platform, and for an emergency light anything not certainly 0.
      let kind = null;
      let dwell = Infinity;
      for (const light of room.lights) {
        const acts = light.kind === 'emergency' ? p.state !== 0 : p.state === null;
        if (!acts || !light.poly) continue; // off (blinking)
        // A certain platform does not shade itself.
        const own = p.state === null ? light.poly : lightPolygon(light, [...solids, ...certain.filter((c) => c.p !== p).map((c) => c.r)]);
        const seen = p.state === null ? rectInLight(slotRect(p, 0), own) || rectInLight(slotRect(p, 1), own) : rectInLight({ x: p.x, y: p.y, w: p.w, h: PLATFORM_H }, own);
        // A light can set its own time to measure (`dwell`, in seconds); the quickest one acts.
        const lightDwell = dwellOf(light);
        if (seen && (!kind || lightDwell < dwell || light.kind === 'emergency')) {
          kind = light.kind;
          dwell = lightDwell;
        }
      }
      if (!kind) {
        p.lightExposure = 0;
        p.lightKind = null;
        continue;
      }
      if (kind !== p.lightKind || dwell !== p.lightDwell) p.lightExposure = 0;
      p.lightKind = kind;
      p.lightDwell = dwell;
      p.lightExposure += dt;
      if (p.lightExposure >= dwell) {
        p.lightExposure = 0;
        if (kind === 'emergency') dampToZero(p);
        else observe([p], 'light');
      }
    }
  }

  // Whether anything is watching a platform: the flashlight or a backup light on it, or
  // the player standing on it. Watched, a driven platform does not evolve (the quantum
  // watchdog, or Zeno, effect): it holds where it is, and a measurement collapses it.
  function watched(p) {
    if (G.player.standing === p) return true;
    const rects = p.state === null ? [slotRect(p, 0), slotRect(p, 1)] : [{ x: p.x, y: p.y, w: p.w, h: PLATFORM_H }];
    const t = G.torch;
    if (t.active && rects.some((r) => rectLit(handOf(G.player), t.angle, r, t.range))) return true;
    return G.room.lights.some((light) => light.poly && rects.some((r) => rectInLight(r, light.poly)));
  }

  // Cavities: the waves rotate every platform they reach (Ry, a Rabi oscillation),
  // 0 to + to 1 to - and round again, unless something is watching it. Blocked waves
  // drive nothing beyond the blocker.
  // A cleared cavity takes this long to fill with waves again before it drives anything.
  const CAVITY_LOAD = 0.45;
  function updateCavities(dt) {
    const room = G.room;
    if (!room || !room.cavities.length || !G.q) return;
    // Only solids and steady platforms (shields) block, and only across the whole band.
    const blockers = [...room.solids, ...certainRects(room).filter((c) => c.p.steady).map((c) => c.r)];
    for (const c of room.cavities) {
      c.blocked = cavityBlocked(c, blockers);
      c.load = c.blocked ? 0 : Math.min(1, c.load + dt / CAVITY_LOAD);
    }
    const pairs = [];
    for (const p of room.platforms) {
      p.driven = false;
      if (p.pending || p.steady) continue;
      const rects = p.state === null ? [slotRect(p, 0), slotRect(p, 1)] : [{ x: p.x, y: p.y, w: p.w, h: PLATFORM_H }];
      const cavity = room.cavities.find((c) => c.load >= 1 && rects.some((r) => cavityHolds(c, r)));
      if (!cavity) continue;
      if (watched(p)) {
        p.driven = 'held';
        continue;
      }
      p.driven = true;
      pairs.push([p.qi, cavity.rate * dt]);
    }
    if (!pairs.length) return;
    const res = Q.drive(pairs);
    if (res.ok) applySnapshot(res.state, true);
  }

  // An emergency light: amplitude damping, all the way, so the qubit ends in |0⟩.
  async function dampToZero(p) {
    const epoch = G.epoch;
    const before = G.q;
    p.pending = true;
    const res = await Q.reset([p.qi], 'emergency');
    if (epoch !== G.epoch) return;
    p.pending = false;
    if (!res.ok) return;
    applySnapshot(res.state);
    const pt = renderer.anchorOf(G, p.qi);
    addRing(pt, '#ff6b6b', 52);
    addFloater(pt, `${p.q} → 0`, '#ff8585');
    audio.play('collapse0');
    const partners = res.state.definite.map((d, q) => (q !== p.qi && before.definite[q] === null && d !== null ? `${res.state.labels[q]} = ${d}` : null)).filter(Boolean);
    say(`The emergency light damped ${p.q} to ${valueWords(p.qi, 0)}.${partners.length ? ` Entangled partner${partners.length > 1 ? 's' : ''} settled with it: ${list(partners)}.` : ''}`, 'quantum');
  }

  // `opts.jump`: the jump key, read once for both of the player's bodies in superposition;
  // `opts.still`: the platforms have already moved this step.
  function physicsStep(dt, opts = {}) {
    const pl = G.player;
    if (!opts.still) movePlatforms(dt);
    const want = G.mode === 'play' ? (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0) : 0;
    const targetV = want * PHYS.speed;
    const dv = targetV - pl.vx;
    pl.vx += Math.sign(dv) * Math.min(Math.abs(dv), PHYS.accel * dt);
    if (want && !G.torch.useMouse) pl.facing = want;
    if (Math.abs(pl.vx) > 5) pl.anim += dt;

    pl.coyote = pl.onGround ? PHYS.coyote : pl.coyote - dt;
    pl.buffer -= dt;
    if (G.mode === 'play' && ('jump' in opts ? opts.jump : input.take('jump'))) pl.buffer = PHYS.buffer;
    if (pl.buffer > 0 && pl.coyote > 0) {
      pl.vy = -PHYS.jump;
      pl.buffer = 0;
      pl.coyote = 0;
      pl.onGround = false;
      pl.standing = null;
      if (!opts.quiet) audio.play('jump');
    }
    pl.vy = Math.min(PHYS.maxFall, pl.vy + PHYS.gravity * dt);

    pl.x += pl.vx * dt;
    for (const s of G.room.solids) {
      if (s.kind !== 'ground') continue;
      if (overlap({ x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h - 1 }, s)) {
        pl.x = pl.vx > 0 ? s.x - PLAYER.w : s.x + s.w;
        pl.vx = 0;
      }
    }
    const fenced = G.level.outdoor || (G.beast && G.beast.phase === 'intro');
    pl.x = Math.max(0, Math.min((fenced ? CRANK_X + PLAYER.w / 2 : WORLD.w) - PLAYER.w, pl.x));

    const feetBefore = pl.y + PLAYER.h;
    const wasOnGround = pl.onGround;
    const wasOn = pl.standing; // where two platforms cross (a SWAP), stay on the one you were on
    pl.y += pl.vy * dt;
    pl.onGround = false;
    pl.standing = null;
    for (const s of G.room.solids) {
      if (s.kind !== 'ground') continue;
      if (overlap({ x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h }, s)) {
        if (pl.vy >= 0 && feetBefore <= s.y + 2) {
          pl.y = s.y - PLAYER.h;
          pl.onGround = true;
          pl.vy = 0;
        } else if (pl.vy < 0) {
          pl.y = s.y + s.h;
          pl.vy = 0;
        }
      }
    }
    if (pl.vy >= 0 && !pl.onGround && G.dev.touchCollapse && G.mode === 'play') {
      touchCollapse(feetBefore, pl.y + PLAYER.h);
    }
    if (pl.vy >= 0 && !pl.onGround) {
      const feet = pl.y + PLAYER.h;
      const under = slabs().sort((a, b) => (b.platform === wasOn && wasOn ? 1 : 0) - (a.platform === wasOn && wasOn ? 1 : 0));
      for (const s of under) {
        if (pl.x + PLAYER.w > s.x && pl.x < s.x + s.w && feetBefore <= s.y + 2 && feet >= s.y) {
          pl.y = s.y - PLAYER.h;
          pl.vy = 0;
          pl.onGround = true;
          pl.standing = s.platform || null;
          break;
        }
      }
    }
    if (pl.onGround && !wasOnGround && !opts.quiet) audio.play('land');
  }

  // -- the player in superposition (a level's `playerQubit`) -----------------------
  //
  // Stepping onto a superposed platform marked `entangle` applies CX from it to the player's
  // qubit: one body lands on the raised outline (player 1, the upper path) and the other drops to
  // the lowered one (player 0). Both move with the same keys, each seeing the platform where its
  // own branch has it. A body falling off, or the upper one under a light, measures the player:
  // the platform collapses with it, and the player is the body that branch kept.
  function startTwin(p, feetBefore) {
    const qp = G.qIndex[p.entangle];
    if (G.twin || qp === undefined || G.q.definite[qp] === null) return false;
    const res = Q.apply('cx', [p.qi, qp]);
    if (!res.ok) return false;
    applySnapshot(res.state);
    const top = G.player;
    top.y = p.y1 - PLAYER.h;
    top.vy = 0;
    top.onGround = true;
    const bottom = { ...top, y: Math.min(feetBefore, p.y1) - PLAYER.h + 2, vy: 0, onGround: false, standing: null };
    G.twin = { p, qp, top, bottom, exposure: 0 };
    audio.play('superpose');
    say(`You are in superposition with ${p.q}: one of you on its raised outline, the other dropping to the lowered one. Both of you move together.`, 'quantum', true);
    panel.log(`You stepped onto ${p.q} and became entangled with it: you are on the upper path if ${p.q} is raised, and on the lower path if it is lowered.`, 'quantum');
    return true;
  }

  function twinStep(dt) {
    const t = G.twin;
    const p = t.p;
    movePlatforms(dt);
    const jump = G.mode === 'play' && input.take('jump');
    for (const [body, v] of [[t.top, 1], [t.bottom, 0]]) {
      G.player = body;
      p.state = v; // each body sees the platform where its own branch has it
      p.y = v ? p.y1 : p.y0;
      physicsStep(dt, { jump, still: true, quiet: v === 0 });
    }
    p.state = null;
    G.player = t.top;
  }

  // Measure the player in superposition, `by` a body falling (`fell`: which one) or a light.
  function collapseTwin(by, fell) {
    const t = G.twin;
    const res = Q.measure([t.qp], false, by);
    if (!res.ok) return;
    G.twin = null;
    t.p.state = null;
    applySnapshot(res.state);
    const v = res.state.definite[t.qp];
    G.player = v ? t.top : t.bottom;
    G.stats.chance += 1;
    const where = v ? 'upper' : 'lower';
    const why = by === 'light' ? 'The light caught the upper you' : `The ${fell ? 'upper' : 'lower'} you fell`;
    say(`${why}: a measurement. You are on the ${where} path, and ${t.p.q} collapsed ${v ? 'raised' : 'lowered'} with you.`, v === fell ? 'bad' : 'quantum', true);
    panel.log(`${why}, measuring you: you collapsed to the ${where} path (${t.p.q} = ${v}).`, 'quantum');
    audio.play(v ? 'collapse1' : 'collapse0');
    G.shake = 0.4;
    if (v === fell) loseLife(); // the branch that fell is the one that was real
  }

  // Dr. Whiskers on her perch: once it is certainly lowered and still, she meows, jumps down to the
  // Professor (`level.cat`), and he says his line.
  function updateCatPet(dt) {
    const c = G.catPet;
    if (!c) return;
    const cfg = G.level.cat;
    const perch = G.room.platforms.find((p) => p.q === cfg.on);
    const home = { x: G.room.professor.x - 26, y: G.room.professor.y };
    if (c.state === 'stuck') {
      c.x = perch.x + perch.w / 2;
      c.y = perch.y;
      if (perch.state === 0 && Math.abs(perch.y - perch.y0) < 0.5) {
        c.state = 'meow';
        c.t = 0;
        audio.play('meow');
        say('MEOW!', 'info');
      }
    } else if (c.state === 'meow') {
      c.t += dt;
      if (c.t > 0.6) {
        c.state = 'jump';
        c.t = 0;
        c.from = { x: c.x, y: c.y };
      }
    } else if (c.state === 'jump') {
      c.t += dt;
      const k = Math.min(1, c.t / 0.7);
      c.x = c.from.x + (home.x - c.from.x) * k;
      c.y = c.from.y + (home.y - c.from.y) * k - Math.sin(k * Math.PI) * 40;
      if (k >= 1) {
        c.state = 'home';
        audio.play('land');
        const box = G.room.intercoms.find((i) => i.id === cfg.from);
        G.intercom = null;
        speak(box, cfg.lines);
        panel.log('Dr. Whiskers is back with the Professor.', 'good');
      }
    }
  }

  function updateTwin(dt) {
    const t = G.twin;
    if (!t) return;
    const fell = t.top.y > WORLD.h + 30 ? 1 : t.bottom.y > WORLD.h + 30 ? 0 : null;
    if (fell !== null) return collapseTwin('fall', fell);
    // A light on the upper body (the lower path is under the upper one's floor) measures it.
    const r = { x: t.top.x, y: t.top.y, w: PLAYER.w, h: PLAYER.h };
    const light = G.room.lights.find((l) => l.poly && rectInLight(r, l.poly));
    t.exposure = light ? t.exposure + dt : 0;
    if (light && t.exposure >= dwellOf(light)) collapseTwin('light');
  }

  // Developer option: coming down onto either outline of a superposed platform
  // measures it. It materialises at the height it collapsed to, so the player
  // lands only if that is the outline they touched (or one still below them).
  function touchCollapse(feetBefore, feet) {
    const pl = G.player;
    for (const p of G.room.platforms) {
      if (p.state !== null || p.pending) continue;
      const touched = [slotRect(p, 1), slotRect(p, 0)].some((r) => pl.x + PLAYER.w > r.x && pl.x < r.x + r.w && feetBefore <= r.y + 2 && feet >= r.y);
      if (!touched) continue;
      if (p.entangle && startTwin(p, feetBefore)) return; // you join its superposition instead
      const before = G.q;
      const res = Q.measure([p.qi], false, 'touch');
      if (!res.ok) return;
      applySnapshot(res.state);
      reportCollapse(before, res.state, res.measured);
      return;
    }
  }

  function loseLife() {
    audio.play('fall');
    G.stats.falls += 1;
    if (!G.infinite && !G.level.tutorial) G.lives -= 1; // the tutorial: no lives to lose
    G.player.visible = false;
    G.fallT = 0.7;
    updateHud();
    setMode('falling');
  }

  // Fallen (or flattened, on bonus level 7) with lives left: back at the room's start, with
  // every qubit exactly as it was (every gate applied so far still applied). Only running out
  // of lives, or Restart, puts the floor back to its starting states.
  function respawn() {
    const b = G.beast;
    const room = G.room;
    G.flung = null;
    if (G.terminal) closeTerminal();
    closePassive();
    // Back at the last terminal used in this room, or the room's start if none yet.
    const at = G.lastTerminal && room.terminals.includes(G.lastTerminal) ? G.lastTerminal : null;
    if (at) placePlayer(at.x - PLAYER.w / 2, at.y);
    else placePlayer(room.spawn.x, room.spawn.y);
    G.player.facing = 1;
    if (b) {
      for (const paw of b.paws) {
        Object.assign(paw, { state: 'rest', t: 0, target: null, x: G.level.beast.head.x + paw.side * 175, y: PAW_REST_Y });
      }
      b.wait = 1.6;
      b.exposure = 0;
      b.showUntil = 0;
      // A terminal the cat was on its way to smash counts as smashed (it rebuilds as usual), so
      // no paw is left heading for where you come back.
      if (b.grudge) {
        b.grudge.wreck = G.level.beast.wreck;
        b.grudge.used = false;
        b.grudge = null;
      }
    }
    for (const p of G.platforms) p.exposure = 0;
    setMode('play');
    const lives = `Lives left: ${G.infinite ? 'unlimited' : G.lives}.`;
    if (b) {
      const qi = G.qIndex.CAT;
      const now = G.q.definite[qi] === 1 ? 'still a monster (1)' : `still ${Math.round((1 - G.q.p1[qi]) * 100)}% cute`;
      say(`Knocked off the roof, but the cat is just as you left it: ${now}. ${at ? `Back at ${at.id}. ` : ''}${lives}`, 'bad', true);
    } else say(`You fell, but every qubit is just as you left it. ${at ? `Back at ${at.id}. ` : ''}${lives}`, 'bad', true);
  }

  function afterFall() {
    if (G.lives > 0 || G.infinite) {
      // `resetOnFall`: the level starts over (its qubits too), keeping the lives and falls.
      if (G.level.resetOnFall) loadLevel(G.levelIndex, { carry: 'fall' });
      else respawn();
      return;
    }
    // Out of lives: this floor starts over, from its starting states, with three lives.
    loadLevel(G.levelIndex);
    say('Out of lives: the floor starts over from the beginning, with three lives.', 'bad', true);
  }

  // -- story mode: the Professor on the intercom ---------------------------------
  //
  // Intercoms are speaker boxes on the wall. Near one, H calls the Professor, whose words appear
  // in a radio bubble at the top of the screen, one bubble at a time; each line also goes in the
  // log. Some intercoms (and, with Automatic Hints on, all of them) speak by themselves the first
  // time the player reaches them. While he speaks the player can still walk, jump, use gates and
  // the flashlight; H (or any other key) moves on to the next bubble, or closes the last one.
  function intercomNear() {
    const pl = G.player;
    if (!pl.onGround || !G.room.intercoms) return null;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    const here = G.room.intercoms.find((i) => !i.yell && Math.abs(cx - i.x) < (i.person ? 46 : 34) && Math.abs(feet - i.y) < 6);
    if (here) return here;
    // Anywhere the terminal beside it can be used.
    const term = G.passive || G.room.terminals.find((t) => t.near);
    return (term && G.room.intercoms.find((i) => i.term === term.id)) || null;
  }

  // Standing right in front of an intercom (closer than for H): Enter calls the Professor too.
  function intercomFront() {
    const pl = G.player;
    if (!G.level || !G.level.story || !pl.onGround || !G.room.intercoms) return null;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    // The Professor in person: anywhere beside him, either side.
    return G.room.intercoms.find((i) => !i.yell && Math.abs(cx - i.x) < (i.person ? 46 : 16) && Math.abs(feet - i.y) < 6) || null;
  }

  // Who is speaking a line: a person in the room (a level's `people`, by id: the line's own `who`,
  // or the intercom's `person`), or the Professor (on the intercom, or in the room).
  function speakerName(ic) {
    const id = (ic.who && ic.who[ic.index]) || (typeof ic.box.person === 'string' ? ic.box.person : null);
    const person = id && (G.level.people || []).find((p) => p.id === id);
    return person ? person.name : 'Professor';
  }

  function sayIntercom() {
    const ic = G.intercom;
    const line = ic.lines[ic.index];
    const name = speakerName(ic);
    panel.log(`${name}: ${line}`, 'info');
    const how = name !== 'Professor' || G.room.professor ? '' : ', on the intercom';
    // With Lock In to Text, say that the game waits for a key (not for a one-line reaction).
    const more = ic.index < ic.lines.length - 1;
    const wait = G.dev.lockText && !ic.reaction ? (more ? ' Press any key for more.' : ' Press any key to go on.') : '';
    ui.announce(`${name === 'Professor' ? 'The Professor' : name}${how}: ${line.replace(/R_y/g, 'R y')}${wait}`);
    // `gives: { at, item: 'canister' }`: he hands something over as he says line `at`.
    const g = ic.box.gives;
    if (g && ic.index === g.at && g.item === 'canister') giveCanister();
  }

  // `asked`: the player called it up (H or ↵ at the box), so with Lock In to Text its lines
  // move on at the next key, without the 0.5 s wait.
  function speak(box, lines, done, who, asked, reaction) {
    if (!box || !lines || !lines.length) return;
    G.intercom = { box, lines, index: 0, t: 0, done, who, asked: !!asked, reaction: !!reaction };
    G.lastSaid = { box, lines, who };
    box.heard = true;
    audio.play('radio');
    sayIntercom();
  }

  // Calling the Professor at an intercom: all its lines, or (`sequence`) the next one each call,
  // round again after the last.
  function callIntercom(box, asked) {
    if (!box.sequence) return speak(box, box.lines, undefined, undefined, asked);
    const k = (box.calls || 0) % box.lines.length;
    box.calls = (box.calls || 0) + 1;
    speak(box, [box.lines[k]], undefined, undefined, asked);
  }

  const REPEAT_SECONDS = 5;
  // The line on screen as a bubble closes, for H to bring it back just after (a line missed mid-jump).
  function rememberLine(ic, k) {
    G.lastLine = { box: ic.box, text: ic.lines[k], who: ic.who ? ic.who[k] : undefined, at: G.t };
  }

  function advanceIntercom() {
    const ic = G.intercom;
    if (!ic) return;
    ic.index += 1;
    if (ic.index >= ic.lines.length) {
      rememberLine(ic, ic.lines.length - 1);
      G.intercom = null;
      if (ic.done) ic.done();
      return;
    }
    ic.t = 0;
    audio.play('radio');
    sayIntercom();
  }

  // Something happened that the Professor answers (a story level's `events`): he cuts in through
  // the event's intercom, and `sets` becomes what that intercom says from then on.
  function storyEvent(on, what = {}) {
    for (const ev of G.level.events || []) {
      if (ev.on !== on || (ev.q !== undefined && (ev.q !== what.q || ev.value !== what.value))) continue;
      const box = G.room.intercoms.find((i) => i.id === ev.from);
      if (!box) continue;
      if (ev.sets) box.lines = ev.sets;
      G.intercom = null;
      // A one-line reaction ("That was lucky!") does not hold the player with Lock In to Text.
      speak(box, ev.lines, undefined, undefined, false, ev.lines.length === 1);
    }
  }

  function clearIntercom() {
    const ic = G.intercom;
    if (!ic) return;
    rememberLine(ic, ic.index);
    G.intercom = null;
    if (ic.done) ic.done();
  }

  function hintKey() {
    if (G.intercom) {
      advanceIntercom();
      return;
    }
    // The tutorial: H anywhere has the Professor say again whatever he last said, all of it.
    if (G.level.tutorial && G.lastSaid) {
      const last = G.lastSaid;
      speak(last.box, last.lines, undefined, last.who, true);
      return;
    }
    // H within a few seconds of a bubble closing brings its line back (not at another intercom,
    // which H calls as usual, nor for one that says its lines in turn, where H means the next).
    const last = G.lastLine;
    const at = intercomNear();
    // Not with Lock In to Text: every line already waits to be read, and a repeat would lock the
    // player again (keys mashed to close one could keep reopening it).
    if (!G.dev.lockText && last && G.t - last.at < REPEAT_SECONDS && !last.box.sequence && (!at || at === last.box)) {
      G.lastLine = null;
      speak(last.box, [last.text], null, last.who ? [last.who] : undefined);
      return;
    }
    const near = intercomNear();
    if (near) callIntercom(near, true);
    else say('Find an intercom (a speaker box on the wall) and press H there to call the Professor.', 'info', true);
  }

  function updateIntercoms(dt) {
    const room = G.room;
    if (G.banner && (G.banner.t += dt) > G.banner.dur) G.banner = null;
    const ic = G.intercom;
    if (ic) {
      ic.t += dt;
      // The player walking (or jumping) into the bubble clears it. `rect` is set as it is drawn.
      // Not in the tutorial, where every line is one to read.
      const r = !G.level.tutorial && ic.rect;
      const pl = G.player;
      if (r && pl.x < r.x + r.w && pl.x + PLAYER.w > r.x && pl.y < r.y + r.h && pl.y + PLAYER.h > r.y) clearIntercom();
    }
    if (!room.intercoms.length) return;
    // An intercom's next message, when the player reaches the terminal it is about: it replaces
    // whatever the Professor is saying, and becomes what that intercom says from then on.
    // (Only with Automatic Hints on does he say it then; either way, H at the box says it after.)
    for (const i of room.intercoms) {
      if (!i.then || i.thenSaid || !G.passive || G.passive.id !== i.then.at) continue;
      i.thenSaid = true;
      i.lines = i.then.lines;
      if (!G.dev.autoHints) continue;
      G.intercom = null;
      speak(i, i.lines);
    }
    const near = intercomNear();
    for (const i of room.intercoms) i.near = i === near;
    const pl = G.player;
    if (G.titleCard || !pl.onGround) return;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    for (const i of room.intercoms) {
      // Only with Automatic Hints on (otherwise H asks), or always (`always`); `manual`: only ever asked.
      if (i.heard || (!G.dev.autoHints && !i.always) || i.manual) continue;
      const [x0, x1] = i.zone || [i.x - 60, i.x + 60];
      // `reach`: anywhere on that surface at or past the zone's start (a jump over it still counts).
      if (cx >= x0 && (i.reach || cx <= x1) && Math.abs(feet - i.y) < 6) {
        // Another intercom's bubble still up (an old "That was lucky!", say) gives way to this
        // one once it has been read for a moment; until then this one waits its turn.
        if (G.intercom && (G.intercom.box === i || G.intercom.t < 1)) break;
        if (G.intercom) clearIntercom();
        callIntercom(i);
        break;
      }
    }
  }


  // The blackout: the exit unlocks, the building shakes, cables spark and fall from the ceiling,
  // the lights flicker and go out, and the Professor comes on the intercom. The exit opens once
  // he has finished.
  function startBlackout() {
    G.blackout = {
      t: 0,
      dark: false,
      flickerOff: false,
      said: false,
      over: false,
      // The cables tear down from the ceiling lamps.
      cables: (G.level.lamps || [330, 520, 760, 880]).map((x, k) => ({ x, len: [150, 110, 170, 90][k % 4], delay: [0.1, 0.35, 0.2, 0.55][k % 4], sway: [1.3, 2.1, 1.7, 2.5][k % 4] })),
    };
    G.shake = 1;
    audio.play('thud');
    audio.play('smash');
    say('The building shakes. Cables spark and fall from the ceiling.', 'bad');
  }

  function updateBlackout(dt) {
    const b = G.blackout;
    if (!b) return;
    b.t += dt;
    if (b.t < 1.3) {
      // About 2 flashes a second, under the 3 a second that can trigger seizures (WCAG 2.3.1);
      // none at all for players who ask for reduced motion.
      b.flickerOff = !REDUCE_MOTION.matches && Math.sin(b.t * Math.PI * 2 * 2) > 0.5;
      if (Math.random() < dt * 6) audio.play('spark');
    } else if (!b.dark) {
      b.dark = true;
      b.flickerOff = false;
      audio.play('powerDown');
      say('The lights go out.', 'bad');
    }
    if (b.t >= 1.7 && !b.said) {
      b.said = true;
      const box = G.room.intercoms.find((i) => i.id === G.level.blackout.from) || G.room.intercoms[0];
      speak(box, G.level.blackout.lines, () => {
        b.over = true;
      });
    }
  }

  // -- bonus level 7: the beast on the roof -------------------------------------
  //
  // The cat is one qubit, CAT: 0 cute, 1 monster, starting at 1. Its head floats behind
  // the skyline, plain to see until the first attack, then hidden in a mist that only the
  // flashlight parts: lit, it shows as what it certainly is, monster or cute (a superposed
  // cat is measured first). Its paws take turns: rise, follow the player, stop (the
  // wind-up), drop straight down. A quick terminal turns the cat by RY(π/8), and the cat answers by
  // smashing that terminal, which comes back after a while. The flashlight resting on
  // its face measures it: cute ends the fight, monster starts the count again.
  // Times in seconds, speeds in pixels a second. The wind-up (the warning) is not hurried.
  const PAW = { rise: 0.4, track: [1.3, 2.1], speed: 450, windup: 0.55, fall: 14600, down: 0.37, lift: 0.47, h: 46 };
  // The low swipe, three attacks in ten: down onto the roof at one end, a moment's warning,
  // then a sweep along the roof to the other end. Jump over it.
  const SWIPE = { chance: 0.3, settle: 0.4, windup: 0.6, speed: 600, ends: [30, 850] };
  const PAW_REST_Y = 266;
  const ease = (k) => k * k * (3 - 2 * k);

  // The intro, like the terrace's ending at first: walk to the generator and crank it, and
  // everyone comes out onto the roof. Then the cat hides in the box, Bob opens it, and the
  // monster rises; one swipe sends Alice, Bob and the Professor off the building and brings
  // down the string lights; it screeches at you and hides in the mist. Nothing skips it.
  const INTRO = [
    ['crank', 2.4],
    ['power', 3.2],
    ['arrive', 0], // until everyone has come out and stopped
    ['talk1', 3.0],
    ['talk2', 3.4],
    ['meow', 1.9],
    ['kitty', 2.8],
    ['dont', 2.2],
    ['open', 3.4],
    ['reverse', 2.6],
    ['swipe', 0], // until the paw is back
    ['roar', 2.0],
    ['mist', 1.2],
  ];

  function startBeast(intro) {
    const cfg = G.level.beast;
    const s = G.level.scene;
    const roof = G.level.solids[0].y;
    const paw = (side) => ({ side, x: cfg.head.x + side * 175, y: PAW_REST_Y, state: 'rest', t: 0, from: null, track: 0, target: null, vy: 0 });
    const walker = (id, name, delay) => ({ id, kind: id, name, x: s.door.x, target: s.line[id], delay, out: false, moving: false, anim: 0, alarm: false, flung: null });
    for (const t of G.room.terminals) {
      t.wreck = 0;
      t.used = false;
    }
    G.beast = {
      phase: intro ? 'intro' : 'fight', // intro | fight | tamed
      step: intro ? 'walk' : null, // the intro's step (INTRO), 'walk' before the crank
      st: 0, // time in this step
      t: 0,
      roof,
      power: intro ? 0 : 1,
      crank: 0,
      tick: 0,
      near: false,
      doorOpen: false,
      lightsBroken: !intro, // the string lights, until the swipe
      termsOn: !intro,
      actors: intro ? [walker('professor', 'Professor', 0.5), walker('bob', 'Bob', 1.5), walker('alice', 'Alice', 2.5)] : [],
      rise: intro ? 0 : 1, // the head coming up behind the skyline
      flash: 0,
      tame: 0, // 0 to 1 as it shrinks back to a cat
      mouth: 0, // 0 shut, 1 wide open (screeching)
      mouthOpen: false,
      cat: { x: s.door.x, y: roof, state: intro ? 'inside' : 'gone', k: 0, delay: 3.5, from: 0 },
      box: { x: cfg.head.x, state: intro ? 'shut' : 'gone', shake: 0, glow: 0, lid: 0 },
      line: null, // a speech bubble: { text, who, follow, until }
      paws: [paw(-1), paw(1)],
      next: Math.random() < 0.5 ? 0 : 1,
      wait: 1.4,
      grudge: null, // the terminal it is going for
      exposure: 0,
      lit: false,
      mist: 0, // 0 to 1: rolls in once the attacks begin
      reveal: 1, // 0 to 1: how far the flashlight has parted the mist
      seen: 'monster', // the face the light last showed
      showUntil: 0, // a screeching monster stays in view until then
      attacked: false,
      cues: {},
    };
    G.torch.active = false; // the title screen's backdrop may have left it shining
    if (intro) {
      G.torch.on = false;
      ui.setPrompt('Walk to the generator at the far end of the roof.');
    } else {
      b0Fight();
    }
  }

  // Straight into the fight (a restart, or the intro skipped or over).
  function b0Fight() {
    const b = G.beast;
    b.phase = 'fight';
    b.step = null;
    b.power = 1;
    b.doorOpen = false;
    b.lightsBroken = true;
    b.termsOn = true;
    b.actors = [];
    b.cat.state = 'gone';
    b.box.state = 'gone';
    b.rise = 1;
    b.line = null;
    b.mouthOpen = false;
    b.attacked = true; // the mist rolls in at once
    for (const paw of b.paws) Object.assign(paw, { state: 'rest', t: 0, target: null, x: G.level.beast.head.x + paw.side * 175, y: PAW_REST_Y });
    b.wait = 1.6;
  }

  function cue(name, at, fn) {
    const b = G.beast;
    if (b.t >= at && !b.cues[name]) {
      b.cues[name] = true;
      fn();
    }
  }

  function endIntro() {
    G.titleCard = null; // the story title card goes with the intro, walked or skipped
    b0Fight();
    G.floorTime = 0; // the clock for the timed star starts with the fight
    G.player.vx = 0;
    setMode('play');
    say('The radiation made the cat a monster: state 1. Turn it back to cute (0) at T1 and T2, and dodge the paws.', 'quantum', true);
  }

  function beastLine(who, text, follow, dur) {
    const b = G.beast;
    b.line = { who, text, follow, until: b.st + (dur || 99) };
    panel.log(`${who}: ${text}`, 'info');
    ui.announce(`${who}: ${text}`);
    ui.setPrompt(`<b>${esc(who)}:</b> ${esc(text)}`);
  }

  function nextIntroStep() {
    const b = G.beast;
    const i = INTRO.findIndex(([name]) => name === b.step);
    if (i === INTRO.length - 1) {
      endIntro();
      return;
    }
    b.step = INTRO[i + 1][0];
    b.st = 0;
    b.line = null;
    enterIntroStep(b.step);
  }

  function enterIntroStep(step) {
    const b = G.beast;
    const pl = G.player;
    const actor = (id) => b.actors.find((a) => a.id === id);
    if (step === 'crank') {
      setMode('cutscene');
      b.near = false;
      b.fromX = pl.x;
      pl.vx = 0;
      pl.facing = 1;
      say('You lean into the crank of the generator.', 'info');
      ui.setPrompt('You lean into the crank.');
    } else if (step === 'power') {
      audio.play('power');
      say('The generator catches. The lights are coming back on.', 'good');
    } else if (step === 'arrive') {
      b.doorOpen = true;
      b.termsOn = true;
      pl.facing = -1;
      audio.play('click');
      say('The stair door opens. The Professor, Bob, Alice and the cat come out onto the roof.', 'info');
    } else if (step === 'talk1') beastLine('Professor', 'You restored power! Hurray!', 'professor');
    else if (step === 'talk2') beastLine('Alice', 'Can we now test the cat teleportation protocol?', 'alice');
    else if (step === 'meow') {
      audio.play('meow');
      beastLine('Cat', 'MEOW', 'cat', 1.0);
      b.cat.from = b.cat.x;
    } else if (step === 'kitty') beastLine('Bob', "It's OK, here kitty kitty!", 'bob');
    else if (step === 'dont') {
      beastLine('Professor', "Don't open the box!", 'professor');
      actor('professor').alarm = true;
    } else if (step === 'open') {
      b.line = null;
      ui.setPrompt('Bob opens the box.');
    } else if (step === 'reverse') beastLine('Professor', 'Quick, we need to reverse this evolution!', 'professor');
    else if (step === 'swipe') {
      const paw = b.paws[1];
      Object.assign(paw, { state: 'swipeIn', t: 0, dir: -1, startX: 640, from: { x: paw.x, y: paw.y }, target: null });
      ui.setPrompt('The cat swipes.');
    } else if (step === 'roar') {
      b.mouthOpen = true;
      b.flash = 0.35;
      G.shake = Math.max(G.shake, 0.8);
      audio.play('screech');
      audio.play('roar');
      pl.facing = 1;
      ui.setPrompt('It screeches at you.');
    } else if (step === 'mist') {
      b.mouthOpen = false;
      b.attacked = true;
      ui.setPrompt('It sinks back into a mist.');
    }
  }

  function updateIntro(dt) {
    const b = G.beast;
    const pl = G.player;
    const s = G.level.scene;
    const step = b.step;
    const dur = (INTRO.find(([name]) => name === step) || [null, 0])[1];
    if (step !== 'walk' && step !== 'crank') b.crank += dt * 11; // the flywheel keeps spinning
    for (const a of b.actors) {
      if (!a.flung) continue;
      a.flung.vy += 1500 * dt;
      a.x += a.flung.vx * dt;
      a.flung.y += a.flung.vy * dt;
      a.flung.spin += -13 * dt;
    }
    if (step === 'crank') {
      pl.x = b.fromX + (CRANK_X - PLAYER.w / 2 - b.fromX) * Math.min(1, b.st / 0.25);
      b.crank += dt * (4 + b.st * 3.5);
      b.tick -= dt;
      if (b.tick <= 0) {
        audio.play('crank');
        b.tick = Math.max(0.12, 0.34 - b.st * 0.09);
      }
    } else if (step === 'power') {
      b.power = Math.min(1, b.st / 2.2);
    } else if (step === 'arrive') {
      let settled = true;
      for (const a of b.actors) {
        if (b.st < a.delay) {
          settled = false;
          continue;
        }
        a.out = true;
        const gap = a.target - a.x;
        const move = Math.min(Math.abs(gap), 125 * dt);
        a.moving = move > 0.001;
        a.x += Math.sign(gap) * move;
        if (a.moving) {
          a.anim += dt;
          settled = false;
        }
      }
      const cat = b.cat;
      if (b.st >= cat.delay && cat.state !== 'sit') {
        cat.state = 'trot';
        const move = Math.min(s.line.cat - cat.x, 190 * dt);
        cat.x += move;
        cat.k += dt;
        if (move <= 0.001) cat.state = 'sit';
      }
      if (cat.state !== 'sit') settled = false;
      b.rest = settled ? (b.rest || 0) + dt : 0;
      if (b.rest > 0.6) nextIntroStep();
      return;
    } else if (step === 'meow') {
      // A dash to the box and a hop inside.
      const cat = b.cat;
      if (b.st >= 0.6 && b.st < 1.3) {
        cat.state = 'jump';
        cat.k = (b.st - 0.6) / 0.7;
        cue('hop', 0, () => audio.play('jump'));
      } else if (b.st >= 1.3 && cat.state !== 'in') {
        cat.state = 'in';
        b.box.shake = 0.5;
        audio.play('land');
        say('The cat hides in the box. The box that is still full of radiation.', 'info');
      }
      b.box.shake = Math.max(0, b.box.shake - dt);
    } else if (step === 'kitty') {
      const bob = b.actors.find((a) => a.id === 'bob');
      const goal = b.box.x - 32;
      const move = Math.min(Math.abs(goal - bob.x), 110 * dt);
      bob.moving = move > 0.001;
      bob.x += Math.sign(goal - bob.x) * move;
      if (bob.moving) bob.anim += dt;
    } else if (step === 'open') {
      const box = b.box;
      if (b.st < 0.6) {
        box.state = 'open';
        box.lid = b.st / 0.6;
        box.glow = box.lid;
      } else if (box.state === 'open') {
        box.state = 'burst';
        b.flash = 1;
        G.shake = 0.9;
        audio.play('smash');
        audio.play('roar');
        for (const a of b.actors) a.alarm = true;
        say('Bob opens the box, and the monster comes out.', 'bad');
      }
      if (b.st >= 0.6) b.rise = ease(Math.min(1, (b.st - 0.6) / 2.2));
      if (b.st >= 1.2) box.state = 'gone';
    } else if (step === 'swipe') {
      const paw = b.paws[1];
      if (paw.state === 'swipe' && !b.lightsBroken) {
        b.lightsBroken = true; // the string lights come down, and the lamps holding them burst
        audio.play('smash');
        for (const x of G.level.scene.lamps) {
          addRing({ x, y: b.roof - 109 }, '#fff1c2', 34);
          G.fx.push({ type: 'spark', from: { x, y: b.roof - 109 }, to: { x: x - 14, y: b.roof - 4 }, t: 0, dur: 0.4, color: '#ffd36b' });
          G.fx.push({ type: 'spark', from: { x, y: b.roof - 109 }, to: { x: x + 16, y: b.roof - 2 }, t: 0, dur: 0.5, color: '#ffd36b' });
        }
      }
      for (const a of b.actors) {
        if (!a.flung && paw.state === 'swipe' && Math.abs(paw.x - a.x) < G.level.beast.pawW / 2 + 9) {
          a.flung = { vx: -420 - Math.random() * 160, vy: -760 - Math.random() * 120, y: 0, spin: 0 };
          audio.play('fling');
        }
      }
      if (b.st > 0.2 && paw.state === 'rest') nextIntroStep();
      return;
    }
    if (dur && b.st >= dur) nextIntroStep();
  }

  // The intro, and the ending once the cat is cute again.
  function updateBeastScene(dt) {
    const b = G.beast;
    if (input.take('pause')) {
      pause();
      return;
    }
    if (restartHeld(dt)) {
      restartFloor();
      return;
    }
    b.t += dt;
    b.st += dt;
    b.flash = Math.max(0, b.flash - dt * 1.4);
    b.mouth += ((b.mouthOpen || b.t < b.showUntil ? 1 : 0) - b.mouth) * Math.min(1, dt * 10);
    if (b.line && b.st > b.line.until) b.line = null;
    if (b.phase === 'intro') {
      const pl = G.player;
      if (b.step === 'walk') {
        // Walking to the generator, as on the terrace: Space jumps (over the box, say), and
        // nothing skips the scene.
        if (G.dev.lockText && G.intercom && !G.intercom.reaction) {
          lockedText(dt); // Lock In to Text: the player waits on the Professor
          G.torch.active = false;
          return;
        }
        input.takeAny();
        let left = dt;
        while (left > 1e-6) {
          const step = Math.min(PHYS.step, left);
          physicsStep(step);
          left -= step;
        }
        if (Math.abs(pl.vx) > 5) pl.facing = Math.sign(pl.vx);
        b.near = pl.onGround && pl.x + PLAYER.w / 2 > CRANK_X - 30;
        // The intercom by the stair door, before the generator is cranked: its `before` lines.
        const box = intercomNear();
        for (const i of G.room.intercoms) i.near = i === box;
        const callBefore = (i) => speak(i, i.before || i.lines);
        if (G.intercom) G.intercom.t += dt;
        if (input.take('hint')) {
          if (G.intercom) advanceIntercom();
          else if (box) callBefore(box);
          else say('Find an intercom (a speaker box on the wall) and press H there to call the Professor.', 'info', true);
        }
        const front = intercomFront();
        // Enter: moves a bubble on, cranks the generator, or calls the Professor at the intercom.
        const used = takeUse();
        if (used && G.intercom) advanceIntercom();
        else if (used && b.near) {
          G.intercom = null;
          b.step = 'crank';
          b.st = 0;
          enterIntroStep('crank');
        } else if (used && front) callBefore(front);
        if (b.step === 'crank') return;
        if (box && !G.intercom) ui.setPrompt(front ? '<b>↵</b> Call the Professor' : '<b>H</b> Call the Professor');
        else ui.setPrompt(b.near ? '<b>↵</b> Crank the generator' : 'Walk to the generator at the far end of the roof.');
        G.torch.active = false;
        return;
      }
      // The scene plays through: keys do nothing (skipping by mistake lost the whole scene).
      takeUse();
      input.take('jump');
      if (b.step === 'swipe') updatePaws(dt); // the one swipe, moved by the fight's own rules
      updateIntro(dt);
      G.torch.active = false;
      return;
    }
    if (b.phase === 'tamed') {
      const skip = takeUse() || input.take('jump');
      b.tame = ease(Math.min(1, b.t / 2.2));
      b.seen = 'cute';
      b.reveal = Math.min(1, b.reveal + dt * 4);
      b.mist = Math.max(0, b.mist - dt);
      for (const paw of b.paws) paw.y += (PAW_REST_Y + 120 - paw.y) * Math.min(1, dt * 3);
      cue('sit', 2.2, () => {
        b.cat.state = 'sit';
        b.cat.x = G.level.beast.head.x;
        audio.play('purr');
        b.line = { text: 'mew', who: 'Cat', follow: 'cat', until: b.st + 99 };
        panel.log('Cat: mew', 'info');
      });
      if (b.t >= 4.4 || (skip && b.t > 2.4)) {
        setMode('play');
        completeFloor();
      }
    }
  }

  // The fight, every frame of play.
  function updateBeast(dt) {
    const b = G.beast;
    const cfg = G.level.beast;
    b.t += dt;
    b.flash = Math.max(0, b.flash - dt * 1.4);
    for (const t of G.room.terminals) {
      if (!(t.wreck > 0)) continue;
      t.wreck -= dt;
      if (t.wreck <= 0) {
        t.wreck = 0;
        t.used = false;
        audio.play('click');
        addRing(center(screenRect(t)), '#7dffa8', 40);
        say(`${t.id} is working again.`, 'info');
      }
    }
    updatePaws(dt);
    if (G.mode !== 'play') return;
    // The flashlight on its face: a measurement, as on any superposed platform.
    const qi = G.qIndex.CAT;
    const torch = G.torch;
    b.lit = torch.active && sightLit(cfg.sight, torch);
    b.exposure = b.lit && G.q.definite[qi] === null ? b.exposure + dt : 0;
    if (b.exposure >= TORCH.dwell) {
      b.exposure = 0;
      lookAtBeast(qi);
    }
    b.mouth += ((b.t < b.showUntil ? 1 : 0) - b.mouth) * Math.min(1, dt * 10); // it screeches with its mouth open
    // The mist: in once the paws start, parted by the light on a cat that is certain.
    const certain = G.q.definite[qi];
    if (certain !== null && b.lit) b.seen = certain === 0 ? 'cute' : 'monster';
    if (b.attacked) b.mist = Math.min(1, b.mist + dt / 1.6);
    const shown = !b.attacked || (b.lit && certain !== null) || b.t < b.showUntil;
    b.reveal = shown ? Math.min(1, b.reveal + dt * 4) : Math.max(0, b.reveal - dt * 1.2);
  }

  // Any part of the cat's column in the beam: a grid of points over it, so the beam finds it
  // held level from anywhere near the middle of the roof, even from right underneath.
  function sightLit(r, torch) {
    const hand = handOf(G.player);
    for (let i = 0; i <= 4; i += 1) {
      for (let j = 0; j <= 6; j += 1) {
        if (pointLit(hand, torch.angle, r.x + (r.w * i) / 4, r.y + (r.h * j) / 6, torch.range)) return true;
      }
    }
    return false;
  }

  function updatePaws(dt) {
    const b = G.beast;
    const cfg = G.level.beast;
    const pl = G.player;
    const clampX = (x) => Math.max(36, Math.min(844, x));
    // A terminal just used: a free paw (or one still on its way up) goes straight for it and
    // smashes it at once, with no following and no wind-up.
    if (b.phase === 'fight' && b.grudge && !(b.grudge.wreck > 0) && !b.paws.some((p) => p.target === b.grudge)) {
      const paw = b.paws.find((p) => p.state === 'rest') || b.paws.find((p) => p.state === 'rise' || p.state === 'track');
      if (paw) {
        paw.state = 'rise';
        paw.t = 0;
        paw.from = { x: paw.x, y: paw.y };
        paw.target = b.grudge;
      }
    }
    if (b.phase === 'fight' && b.paws.every((p) => p.state === 'rest')) {
      b.wait -= dt;
      if (b.wait <= 0) {
        const paw = b.paws[b.next];
        b.next = 1 - b.next;
        b.attacked = true;
        paw.state = 'rise';
        paw.t = 0;
        paw.from = { x: paw.x, y: paw.y };
        paw.target = null;
        paw.track = PAW.track[0] + Math.random() * (PAW.track[1] - PAW.track[0]);
        if (Math.random() < SWIPE.chance) {
          paw.state = 'swipeIn';
          paw.dir = paw.side < 0 ? 1 : -1; // from its own side across to the other
        }
      }
    }
    for (const paw of b.paws) {
      paw.t += dt;
      const aim = clampX(paw.target ? paw.target.x : pl.x + PLAYER.w / 2);
      if (paw.state === 'rise') {
        const k = ease(Math.min(1, paw.t / PAW.rise));
        paw.x = paw.from.x + (aim - paw.from.x) * k;
        paw.y = paw.from.y + (cfg.top - paw.from.y) * k;
        if (paw.t >= PAW.rise && paw.target) {
          paw.state = 'slam'; // over the terminal: straight down
          paw.t = 0;
          paw.vy = 250;
          audio.play('roar');
        } else if (paw.t >= PAW.rise) {
          paw.state = 'track';
          paw.t = 0;
        }
      } else if (paw.state === 'track') {
        const gap = aim - paw.x;
        paw.x += Math.sign(gap) * Math.min(Math.abs(gap), PAW.speed * dt);
        paw.y = cfg.top + Math.sin(paw.t * 6) * 3;
        if (paw.t >= paw.track) {
          paw.state = 'windup';
          paw.t = 0;
          audio.play('windup');
        }
      } else if (paw.state === 'windup') {
        paw.y = cfg.top - 16 * Math.min(1, paw.t / 0.2); // it stops, and draws back
        if (paw.t >= PAW.windup * (relaxed() ? 2 : 1)) {
          paw.state = 'slam';
          paw.t = 0;
          paw.vy = 250;
        }
      } else if (paw.state === 'slam') {
        paw.vy += PAW.fall * dt;
        paw.y = Math.min(b.roof, paw.y + paw.vy * dt);
        const r = { x: paw.x - cfg.pawW / 2, y: paw.y - PAW.h, w: cfg.pawW, h: PAW.h };
        if (G.mode === 'play' && overlap(r, { x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h })) smush(paw);
        if (paw.y >= b.roof) {
          paw.state = 'down';
          paw.t = 0;
          pawLands(paw);
        }
      } else if (paw.state === 'swipeIn') {
        const k = ease(Math.min(1, paw.t / SWIPE.settle));
        const startX = paw.startX !== undefined ? paw.startX : paw.dir > 0 ? SWIPE.ends[0] : SWIPE.ends[1];
        paw.x = paw.from.x + (startX - paw.from.x) * k;
        paw.y = paw.from.y + (b.roof - paw.from.y) * k;
        if (paw.t >= SWIPE.settle) {
          paw.state = 'swipeWind';
          paw.t = 0;
          audio.play('windup');
        }
      } else if (paw.state === 'swipeWind') {
        if (paw.t >= SWIPE.windup * (relaxed() ? 2 : 1)) {
          paw.state = 'swipe';
          paw.t = 0;
          audio.play('swoosh');
        }
      } else if (paw.state === 'swipe') {
        paw.x += paw.dir * SWIPE.speed * dt;
        const r = { x: paw.x - cfg.pawW / 2, y: b.roof - PAW.h, w: cfg.pawW, h: PAW.h };
        if (G.mode === 'play' && overlap(r, { x: pl.x, y: pl.y, w: PLAYER.w, h: PLAYER.h })) smush(paw);
        if (paw.dir > 0 ? paw.x >= SWIPE.ends[1] : paw.x <= SWIPE.ends[0]) {
          paw.state = 'lift';
          paw.t = 0;
          paw.from = { x: paw.x, y: paw.y };
        }
      } else if (paw.state === 'down') {
        if (paw.t >= PAW.down) {
          paw.state = 'lift';
          paw.t = 0;
          paw.from = { x: paw.x, y: paw.y };
        }
      } else if (paw.state === 'lift') {
        const k = ease(Math.min(1, paw.t / PAW.lift));
        const restX = cfg.head.x + paw.side * 175;
        paw.x = paw.from.x + (restX - paw.from.x) * k;
        paw.y = paw.from.y + (PAW_REST_Y - paw.from.y) * k;
        if (paw.t >= PAW.lift) {
          paw.state = 'rest';
          paw.target = null;
          paw.startX = undefined;
          b.wait = 0.45 + Math.random() * 0.6;
        }
      }
    }
  }

  function pawLands(paw) {
    const b = G.beast;
    const cfg = G.level.beast;
    G.shake = Math.max(G.shake, 0.55);
    audio.play('thud');
    for (const t of G.room.terminals) {
      if (t.wreck > 0 || Math.abs(t.x - paw.x) > cfg.pawW / 2 + 14) continue;
      t.wreck = cfg.wreck;
      t.used = false;
      if (b.grudge === t) b.grudge = null;
      audio.play('smash');
      addRing(center(screenRect(t)), '#ff8a4a', 50);
      say(`The cat smashed ${t.id}. It comes back in ${cfg.wreck} seconds.`, 'bad');
    }
    if (paw.target && paw.target.wreck > 0) paw.target = null;
  }

  // Flattened: squashed for a moment under the paw, then sent spinning off the screen.
  function smush(paw) {
    const pl = G.player;
    const dir = paw.state === 'swipe' ? paw.dir : pl.x + PLAYER.w / 2 < paw.x ? -1 : 1; // a swipe bats you along
    G.flung = { t: 0, dir, vx: 0, vy: 0, spin: 0, launched: false };
    G.lastHit = { state: paw.state, x: Math.round(paw.x), target: paw.target ? paw.target.id : null }; // for the tests
    audio.play('fling');
    G.stats.falls += 1;
    if (!G.infinite) G.lives -= 1;
    G.fallT = 1.7;
    updateHud();
    setMode('falling');
    ui.announce('Flattened by a paw.');
  }

  function updateFling(dt) {
    const f = G.flung;
    const pl = G.player;
    f.t += dt;
    if (f.t < 0.22) return; // squashed flat
    if (!f.launched) {
      f.launched = true;
      f.vx = f.dir * 520;
      f.vy = -1150; // up and away, off the top of the screen
    }
    f.vy += 1500 * dt;
    pl.x += f.vx * dt;
    pl.y += f.vy * dt;
    f.spin += f.dir * 13 * dt;
  }

  function quickTerminal(term) {
    G.lastTerminal = term;
    if (!G.beast || term.wreck > 0 || term.used || !G.q) return;
    const op = term.ops[0];
    const res = Q.apply(op.gate, op.qi, op.angle);
    if (!res.ok) {
      say(`That gate did not go through. ${res.error}`, 'bad');
      return;
    }
    const b = G.beast;
    term.used = true;
    G.stats.gates += 1;
    applySnapshot(res.state);
    audio.play('switch');
    audio.play('gate');
    const head = G.level.beast.head;
    G.fx.push({ type: 'spark', from: center(screenRect(term)), to: { x: head.x, y: head.y }, t: 0, dur: 0.45, color: COLOR_OF(op.gate) });
    b.grudge = term; // it goes for the terminal at once (updatePaws)
    if (res.state.definite[op.qi[0]] === 0) {
      // Eight turns with nobody looking: certainly cute, no gamble needed.
      audio.play('collapse0');
      b.deterministic = true; // eight turns in a row with no look: no luck needed
      tameBeast(`${term.id}: R_y(π/8), and the cat is certainly cute: state 0. The mist clears, and the monster shrinks back into a cat.`);
      return;
    }
    const p0 = 1 - res.state.p1[op.qi[0]];
    say(`${term.id}: R_y(π/8) on the cat. If you looked now it would be cute (0) with chance ${Math.round(p0 * 100)}%. It is coming for ${term.id}: get away!`, 'quantum');
  }

  function tameBeast(text) {
    const b = G.beast;
    b.phase = 'tamed';
    b.t = 0;
    b.st = 0;
    b.cues = {};
    b.grudge = null;
    b.exposure = 0;
    G.torch.on = false;
    G.torch.active = false;
    for (const t of G.room.terminals) t.used = false; // nothing left to come for
    setMode('cutscene');
    say(text, 'good', true);
  }

  function slamAll() {
    const b = G.beast;
    for (const paw of b.paws) {
      paw.t = 0;
      paw.target = null;
      if (paw.y < b.roof - 1) {
        paw.state = 'slam';
        paw.vy = 250;
      } else {
        paw.state = 'down'; // already on the roof (a swipe): it stops dead there
        pawLands(paw);
      }
    }
  }

  function lookAtBeast(qi) {
    const b = G.beast;
    const res = Q.measure([qi], true, 'torch');
    if (!res.ok) return;
    G.stats.looks += 1;
    G.stats.chance += 1; // a superposed cat: the outcome was left to chance
    applySnapshot(res.state);
    if (res.state.definite[qi] === 0) {
      audio.play('bigMeow');
      tameBeast('MEOW! You looked, and it came out cute: state 0. The monster shrinks back into a cat.');
      return;
    }
    // A monster: it screeches, shows itself for two full seconds, and brings both paws
    // straight down wherever they are.
    G.stats.unlucky += 1;
    audio.play('screech');
    b.seen = 'monster';
    b.showUntil = b.t + 2;
    b.flash = 0.5;
    G.shake = Math.max(G.shake, 0.7);
    slamAll();
    say('SCREECH! You looked, and it came out monster: state 1. Every turn so far is undone. Start again, or turn it further before you look.', 'bad', true);
  }

  function beastPrompt(hit) {
    const b = G.beast;
    const pl = G.player;
    const cx = pl.x + PLAYER.w / 2;
    const term = G.room.terminals.find((t) => Math.abs(cx - t.x) < 34);
    const qi = G.qIndex.CAT;
    const p0 = 1 - G.q.p1[qi];
    const superposed = G.q.definite[qi] === null;
    if (b.exposure > 0) ui.setPrompt('Looking at the cat. Hold the light on its face.');
    else if (hit && hit.type === 'terminal') ui.setPrompt(`<b>↵</b> Turn the cat with R<sub>y</sub>(π/8) at <b>${hit.obj.id}</b>, then run`);
    else if (intercomNear() && !G.intercom) ui.setPrompt(hit && hit.type === 'intercom' ? '<b>↵</b> Call the Professor' : '<b>H</b> Call the Professor');
    else if (term && term.wreck > 0) ui.setPrompt(`<b>${term.id}</b> is smashed. It comes back in <b>${Math.ceil(term.wreck)}</b> s.`);
    else if (term && term.used) ui.setPrompt(`The cat is going for <b>${term.id}</b>: get away from it!`);
    else if (superposed) {
      ui.setPrompt(
        `The cat is <b>${Math.round(p0 * 100)}%</b> cute. ${shineWords()} its way and look, or turn it further first.`
      );
    } else ui.setPrompt('When a raised paw stops, it is about to drop: move. Turn the cat at <b>T1</b> and <b>T2</b>.');
  }

  // -- flow -------------------------------------------------------------------

  function completeFloor() {
    if (G.mode !== 'play') return;
    const level = G.level;
    const s = G.stats;
    const got = {
      cleared: true,
      noFalls: s.falls === 0,
      fewest: level.fewestPerTry
        ? s.gates <= level.fewestPerTry.base + level.fewestPerTry.each * Math.max(1, s.chance)
        : s.gates <= level.shortest && (!!level.fewestAnyLuck || s.chance === 0),
      sure: !!(G.beast && G.beast.deterministic),
      sequence: G.bonusDone,
      noLuck: s.chance === 0,
      dark: !s.lightHits,
      cat: !!(G.catPet && G.catPet.state === 'home'),
      rider: !!s.rode,
      battery: !!(G.room.battery && G.room.battery.taken),
      entangled3: !!G.flags.entangled3,
    };
    const earned = starsOf(level).map((star) => ({ key: star.key, got: got[star.key], text: star.text }));
    const stars = earned.filter((e) => e.got).length;
    recordClear(level, earned, G.floorTime);
    const of = earned.length;
    const bonusLevel = isBonus(G.levelIndex);
    if (!bonusLevel) G.results[G.levelIndex] = { stars, of, ...s, hints: G.hints }; // bonus levels are not part of the climb
    const last = G.levelIndex === LEVELS.length - 1;
    setMode('complete');
    audio.play(last ? 'win' : 'unlock');
    const parts = [
      level.sandbox
        ? count(s.gates, 'gate', 'gates')
        : level.fewestPerTry
        ? `${count(s.gates, 'gate', 'gates')} (no wasted gates: ${level.fewestPerTry.base + level.fewestPerTry.each * Math.max(1, s.chance)} for ${count(Math.max(1, s.chance), 'try', 'tries')})`
        : `${count(s.gates, 'gate', 'gates')} (fewest possible: ${level.shortest})`,
      count(s.looks, 'observation', 'observations'),
      count(s.unlucky, 'unlucky collapse', 'unlucky collapses'),
    ];
    const secs = Math.round(G.floorTime);
    parts.push(`time ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
    ui.showComplete({
      name: level.name,
      index: G.levelIndex,
      total: LEVELS.length,
      bonus: bonusLevel
        ? isTutorial(G.levelIndex)
          ? { tag: level.tag, more: true, next: 'Start story mode' }
          : { tag: level.tag, more: isStory(G.levelIndex) ? nextStory(G.levelIndex) !== undefined : hasNextBonus(G.levelIndex), next: isStory(G.levelIndex) ? 'Next level' : 'Next bonus level' }
        : null,
      stars,
      of,
      earned,
      takeaway: level.takeaway,
      stats: `${parts.join(' · ')}.`,
      last,
    });
    ui.announce(`${bonusLevel ? level.tag : `Floor ${G.levelIndex + 1}`} cleared with ${stars} of ${of} stars. ${level.takeaway}`);
  }

  function nextFloor() {
    if (isTutorial(G.levelIndex)) loadLevel(STORY_ORDER[0]); // on to story mode, at Level 0
    else if (isStory(G.levelIndex)) {
      const next = nextStory(G.levelIndex);
      if (next !== undefined && storyUnlocked(storyPos(next))) loadLevel(next);
      else toTitle(); // after the finale
    } else if (isBonus(G.levelIndex)) {
      if (hasNextBonus(G.levelIndex)) loadLevel(nextBonus(G.levelIndex));
      else toTitle(); // after the last bonus level
    } else loadLevel(G.levelIndex + 1);
  }

  // -- the terrace: an epilogue with no qubits ---------------------------------

  function loadTerrace() {
    const s = TERRACE.scene;
    G.epoch += 1;
    if (G.terminal || G.passive) ui.closeTerminal();
    G.levelIndex = LEVELS.length;
    buildFloor(TERRACE);
    ui.setNote(null);
    ui.setAbout(false);
    G.stats = { gates: 0, looks: 0, unlucky: 0, denied: 0, chance: 0, falls: 0 };
    G.lives = LIVES_PER_FLOOR;
    G.hints = 0;
    const walker = (id, name, delay) => ({ id, kind: id, name, x: s.door.x, target: s.line[id], delay, out: false, moving: false, anim: 0 });
    G.scene = {
      phase: 'walk', // walk | crank | power | arrive | talk1 | talk2 | meow | gone | fade
      t: 0,
      crank: 0, // angle of the crank handle
      tick: 0,
      fromX: 0,
      power: 0,
      fade: 0,
      doorOpen: false,
      alarm: false,
      near: false,
      skip: false,
      rest: 0,
      line: null,
      actors: [walker('professor', 'Professor', 0.5), walker('bob', 'Bob', 1.5), walker('alice', 'Alice', 2.5)],
      cat: { x: s.door.x, y: s.door.y, target: s.line.cat, delay: 3.5, state: 'inside', vy: 0, anim: 0 },
    };
    panel.setLevel(TERRACE, G.levelIndex, LEVELS.length);
    applySnapshot(NO_QUBITS);
    updateHud();
    ui.showScreen(null);
    setMode('play');
    say(`${TERRACE.name}. ${TERRACE.goal}`, 'info');
    return true;
  }

  function scenePhase(phase) {
    G.scene.phase = phase;
    G.scene.t = 0;
    G.scene.skip = false;
  }

  function sceneLine(who, text, follow) {
    G.scene.line = { who, text, follow };
    ui.setPrompt(`<b>${esc(who)}:</b> ${esc(text)}`);
    panel.log(`${who}: ${text}`, 'info');
    ui.announce(`${who}: ${text}`);
  }

  function updateTerrace(dt) {
    const sc = G.scene;
    const s = TERRACE.scene;
    const pl = G.player;
    if (input.take('pause')) {
      pause();
      return;
    }
    if (restartHeld(dt)) {
      restartFloor();
      return;
    }
    input.take('hint');
    input.take('torch');
    let left = dt;
    while (left > 1e-6) {
      const step = Math.min(PHYS.step, left);
      physicsStep(step);
      left -= step;
    }
    G.torch.active = false;
    G.torch.lowered = true;
    if (G.mode === 'play' && Math.abs(pl.vx) > 5) pl.facing = Math.sign(pl.vx);
    const used = takeUse();
    const skip = G.mode === 'cutscene' && (used || input.take('jump') || sc.skip);
    sc.skip = false;
    sc.t += dt;
    if (sc.phase !== 'walk' && sc.phase !== 'crank') sc.crank += dt * 11; // the flywheel keeps spinning

    if (sc.phase === 'walk') {
      sc.near = pl.onGround && pl.x + PLAYER.w / 2 > CRANK_X - 30;
      if (sc.near && used) {
        setMode('cutscene');
        scenePhase('crank');
        sc.near = false;
        sc.fromX = pl.x;
        pl.vx = 0;
        pl.facing = 1;
        say('You lean into the crank of the generator.', 'info');
        ui.setPrompt('You lean into the crank.');
      } else {
        ui.setPrompt(sc.near ? '<b>↵</b> Crank the generator' : esc(TERRACE.goal));
      }
    } else if (sc.phase === 'crank') {
      pl.x = sc.fromX + (CRANK_X - PLAYER.w / 2 - sc.fromX) * Math.min(1, sc.t / 0.25);
      sc.crank += dt * (4 + sc.t * 3.5);
      sc.tick -= dt;
      if (sc.tick <= 0) {
        audio.play('crank');
        sc.tick = Math.max(0.12, 0.34 - sc.t * 0.09);
      }
      if (sc.t >= 2.4) {
        scenePhase('power');
        audio.play('power');
        say('The generator catches. The lights are coming back on.', 'good', true);
        ui.setPrompt('The generator catches. The lights are coming back on.');
      }
    } else if (sc.phase === 'power') {
      sc.power = Math.min(1, sc.t / 2.2);
      if (sc.t >= 3.2) {
        scenePhase('arrive');
        sc.doorOpen = true;
        pl.facing = -1;
        audio.play('click');
        say('The stair door opens. The Professor, Bob, Alice and the cat come out onto the terrace.', 'info');
        ui.setPrompt('Someone is coming up the stairs.');
      }
    } else if (sc.phase === 'arrive') {
      let settled = true;
      for (const a of sc.actors) {
        if (sc.t < a.delay) {
          settled = false;
          continue;
        }
        a.out = true;
        const gap = a.target - a.x;
        const move = Math.min(Math.abs(gap), 125 * dt);
        a.moving = move > 0.001;
        a.x += Math.sign(gap) * move;
        if (a.moving) {
          a.anim += dt;
          settled = false;
        }
      }
      const cat = sc.cat;
      if (sc.t >= cat.delay && cat.state !== 'sit') {
        cat.state = 'trot';
        const move = Math.min(cat.target - cat.x, 190 * dt);
        cat.x += move;
        cat.anim += dt;
        if (move <= 0.001) cat.state = 'sit';
      }
      if (cat.state !== 'sit') settled = false;
      sc.rest = settled ? sc.rest + dt : 0;
      if (sc.rest > 0.6) {
        scenePhase('talk1');
        sceneLine('Professor', 'You restored power! Hurray!', 'professor');
      }
    } else if (sc.phase === 'talk1') {
      if (sc.t >= 3.4 || skip) {
        scenePhase('talk2');
        sceneLine('Alice', 'Can we now test the cat teleportation protocol?', 'alice');
      }
    } else if (sc.phase === 'talk2') {
      if (sc.t >= 4.4 || skip) {
        scenePhase('meow');
        audio.play('meow');
        sceneLine('Cat', 'MEOW', 'cat');
      }
    } else if (sc.phase === 'meow') {
      const cat = sc.cat;
      pl.facing = cat.x > pl.x ? 1 : -1; // everyone watches her go
      if (cat.state === 'sit' && sc.t >= 1.1) cat.state = 'run';
      if (cat.state === 'run') {
        cat.x += 300 * dt;
        cat.anim += dt;
        if (cat.x >= s.edge - 150) sc.alarm = true;
        if (cat.x >= s.edge - 46) {
          cat.state = 'jump';
          cat.vy = -430;
          audio.play('jump');
        }
      } else if (cat.state === 'jump') {
        cat.x += 230 * dt;
        cat.vy += 1100 * dt;
        cat.y += cat.vy * dt;
        cat.anim += dt;
        if (cat.y > s.door.y + 20) sc.line = null;
        if (cat.y > WORLD.h + 40) {
          cat.state = 'gone';
          scenePhase('gone');
          panel.log('The cat has had enough of being experimented on.', 'info');
          ui.announce('The cat jumps off the roof. The cat has had enough of being experimented on.');
          ui.setPrompt('The cat has had enough of being experimented on.');
        }
      }
    } else if (sc.phase === 'gone') {
      if (sc.t >= 1.3) scenePhase('fade');
    } else if (sc.phase === 'fade') {
      sc.fade = Math.min(1, sc.t / 1.8);
      if (sc.t >= 2.3) finishEnding();
    }
  }

  function finishEnding() {
    const done = G.results.filter(Boolean);
    const sum = (key) => done.reduce((total, r) => total + (r[key] || 0), 0);
    const run = done.length
      ? `${count(sum('gates'), 'gate', 'gates')}, ${count(sum('looks'), 'observation', 'observations')} and ${count(sum('falls'), 'fall', 'falls')} across the ${done.length} of ${LEVELS.length} floors you cleared. `
      : '';
    // Stars are counted against the whole game, so a skipped floor shows as stars not earned.
    const possible = LEVELS.reduce((n, level) => n + starsOf(level).length, 0);
    setMode('win');
    audio.play('win');
    ui.showWin({
      stars: sum('stars'),
      of: done.length ? possible : 0,
      stats: `${run}Physics: exact state-vector simulation, in your browser.`,
    });
    ui.announce('Thank you for playing.');
  }

  // T: what is around the player, in words, for players using a screen reader: where they are,
  // what the prompt says, each platform (by distance) and its state, the exit, and what they carry.
  function describeSurroundings() {
    const pl = G.player;
    const cx = pl.x + PLAYER.w / 2;
    const feet = pl.y + PLAYER.h;
    const where = (x, y) => {
      const dx = x - cx;
      const dy = y - feet;
      const side = Math.abs(dx) < 30 ? 'right here' : `${Math.round(Math.abs(dx) / 40)} steps to the ${dx < 0 ? 'left' : 'right'}`;
      const height = dy < -40 ? `, ${Math.round(-dy / 40)} steps above you` : dy > 40 ? `, ${Math.round(dy / 40)} steps below you` : '';
      return side + height;
    };
    const parts = [`${G.level.tag || `Floor ${G.levelIndex + 1}`}: ${G.level.name}.`];
    const under = G.room.solids.find((so) => Math.abs(so.y - feet) < 3 && pl.x + PLAYER.w > so.x && pl.x < so.x + so.w);
    const on = pl.standing ? `on platform ${pl.standing.q}` : under ? (under.kind === 'ground' ? 'on the floor' : 'on a ledge') : 'in the air';
    const height = feet > WORLD.h * 0.66 ? 'low in the room' : feet > WORLD.h * 0.33 ? 'halfway up the room' : 'high up in the room';
    parts.push(`You are ${on}, ${Math.round((cx / WORLD.w) * 100)} percent of the way across, ${height}.`);
    if (G.twin) parts.push(`You are in superposition with ${G.twin.p.q}: one of you on each path.`);
    const prompt = (document.getElementById('prompt') || {}).textContent;
    if (prompt) parts.push(prompt);
    const near = [...G.room.platforms].sort((a, b) => Math.abs(a.x + a.w / 2 - cx) - Math.abs(b.x + b.w / 2 - cx));
    for (const p of near) {
      const mid = p.x + p.w / 2;
      const state = p.state === null ? `in superposition, ${Math.round(p.p1 * 100)} percent raised` : p.state ? 'raised' : 'lowered';
      parts.push(`Platform ${p.q}: ${state}, ${where(mid, p.state === null ? (p.y0 + p.y1) / 2 : p.y)}.`);
    }
    const d = G.room.door;
    if (d) parts.push(`The exit: ${where(d.x, d.y)}, ${d.open ? 'open' : d.key ? `locked, key ${d.key.split('').join(' ')}` : 'closed'}.`);
    if (carrying()) parts.push('You are carrying a canister.');
    ui.announce(parts.join(' '));
  }

  // A story level with intercoms: H calls the Professor (on the roof, with none, H gives a hint).
  function usesIntercom(level) {
    return !!(level && level.story && roomsOf(level).some((room) => (room.intercoms || []).length));
  }

  function startRun(index = 0) {
    audio.unlock();
    G.started = true;
    G.results = [];
    loadLevel(index);
  }

  // R restarts only when held for half a second (a progress ring shows round the player), so a
  // stray tap does nothing. True on the frame it completes.
  const RESTART_HOLD = 0.5;
  function restartHeld(dt) {
    input.take('restart');
    if (!input.held.restart) {
      G.restartHold = 0;
      return false;
    }
    G.restartHold = (G.restartHold || 0) + dt;
    if (G.restartHold < RESTART_HOLD) return false;
    G.restartHold = 0;
    return true;
  }

  // In the tutorial, the stage you are in (Reset room); anywhere else, the floor.
  function restartFloor() {
    if (!['play', 'terminal', 'dialogue', 'cutscene', 'paused'].includes(G.mode)) return;
    loadLevel(G.levelIndex, { carry: 'restart', stage: G.stage });
  }

  // The tutorial from its first stage (the pause menu's Restart tutorial).
  function restartTutorial() {
    if (!['play', 'terminal', 'dialogue', 'cutscene', 'paused'].includes(G.mode) || !G.level.stages) return;
    loadLevel(G.levelIndex, { carry: 'restart' });
  }

  function pause() {
    if (G.mode === 'terminal') closeTerminal();
    if (G.mode !== 'play' && G.mode !== 'cutscene') return;
    G.pausedFrom = G.mode;
    setMode('paused');
    ui.setOptions({ lives: G.infinite, floor: G.levelIndex });
    const earned = ((progress[G.level.id] || {}).stars) || {};
    ui.setPauseStars(G.level.outdoor && !G.level.beast ? [] : starsOf(G.level).map((st) => ({ text: st.text, got: earned[st.key] === true })));
    ui.showScreen('pause');
  }

  function resume() {
    if (G.mode !== 'paused') return;
    ui.showScreen(null);
    setMode(G.pausedFrom);
  }

  async function toTitle() {
    const fromRoof = !!(G.level && (G.level.outdoor || G.level.beast));
    G.epoch += 1;
    if (G.terminal) {
      G.terminal = null;
      ui.closeTerminal();
    }
    closePassive();
    G.dialogue = null;
    G.bubbles = [];
    setMode('title');
    ui.showScreen('title');
    ui.setAbout(true);
    ui.setPrompt('The lab is ready. Enter the building when you are.');
    if (!fromRoof) return;
    await loadLevel(0, { backdrop: true });
    G.torch.active = true;
    G.torch.angle = -0.22;
  }

  function toggleSound() {
    const muted = !audio.isMuted();
    audio.setMuted(muted);
    ui.setSound(!muted);
  }

  function showHint() {
    if (!G.level || G.hints >= G.level.hints.length) return;
    G.hints += 1;
    panel.setHints(G.hints);
    ui.announce(`Hint ${G.hints}: ${G.level.hints[G.hints - 1]}`);
  }

  function applyDev() {
    ui.setDev(G.dev);
    panel.setPhaseDial(G.dev.panelDial);
    panel.setSequential(G.dev.circuitRight);
    requestAnimationFrame(() => panel.refresh()); // the rack may have changed size
  }

  function setDev(name, value) {
    G.dev[name] = value;
    saveDev(G.dev);
    applyDev();
  }

  function setOption(name, value) {
    if (name === 'lives') {
      G.infinite = value;
      updateHud();
    }
  }

  function interactPrompt(hit) {
    if (!hit) return '';
    if (hit.type === 'npc') return `<b>↵</b> Talk to ${esc(hit.obj.name)}`;
    if (hit.type === 'portal') return `<b>↵</b> Go through door ${esc(hit.obj.label)}`;
    if (hit.type === 'lock') return '<b>↵</b> Try the lock';
    if (hit.type === 'cat') return '<b>↵</b> Pet the cat';
    if (hit.type === 'intercom') return hit.obj.person ? '<b>↵</b> Talk' : '<b>↵</b> Call the Professor';
    if (hit.type === 'dock') {
      const d = hit.obj;
      if (carriedCargo()) return d.slots.includes(null) ? '<b>↵</b> Dock your canister' : 'The dock is full.';
      return d.slots.some(Boolean) ? '<b>↵</b> Take a canister out' : 'The dock is empty: bring a canister here.';
    }
    const term = hit.obj;
    if (term.port && !carrying()) {
      return term.box ? 'The box has a canister port. You need the canister.' : `${esc(term.id)}: a dead terminal with a working canister port. You need the canister.`;
    }
    const call = (G.room.intercoms || []).some((i) => i.term === term.id) ? ' · <b>H</b> Professor' : '';
    const n = (term.ops || []).length;
    const choose = n > 1 ? ` · <b>1</b>–<b>${n}</b> Choose` : '';
    return `${esc(term.id)}: <b>↵</b> Apply${choose}${call}`;
  }

  // How to shine the flashlight, in the current flashlight mode.
  const shineWords = () => (G.dev.torchMode === 'switch' ? (G.torch.on ? 'Shine the flashlight' : 'Switch on the flashlight (<b>F</b>) and shine it') : 'Hold <b>F</b> to shine the flashlight');

  function brokenNear() {
    const pl = G.player;
    return G.room.terminals.find((t) => t.broken && Math.abs(pl.x + PLAYER.w / 2 - t.x) < 30 && Math.abs(pl.y + PLAYER.h - t.y) < 6);
  }

  function updatePrompt(hit) {
    if (G.mode !== 'play') return;
    if (G.beast) {
      beastPrompt(hit);
      return;
    }
    // The player in superposition (a level's `playerQubit`).
    if (G.twin) {
      ui.setPrompt(`You are in superposition, entangled with <b>${G.twin.p.q}</b>: both of you move together. Make your way to the exit on the upper path.`);
      return;
    }
    const joinable = G.level.playerQubit && G.room.platforms.find((p) => p.entangle && p.state === null);
    if (joinable && !G.titleCard && !(intercomNear() && !G.intercom)) { // at the intercom, its own prompt
      ui.setPrompt(`<b>${joinable.q}</b> is in superposition, and your flashlight is broken. Step onto it.`);
      return;
    }
    if (G.level.story && !G.intercom) {
      const near = intercomNear();
      if (G.titleCard) {
        ui.setPrompt('<b>&larr; &rarr;</b> Walk · <b>Space</b> Jump');
        return;
      }
      if (near && near.person && !G.passive) {
        const person = typeof near.person === 'string' && (G.level.people || []).find((p) => p.id === near.person);
        ui.setPrompt(`<b>↵</b> Talk to ${person ? esc(person.name) : 'the Professor'}`);
        return;
      }
      if (near && !G.passive) {
        ui.setPrompt(G.enterHit && G.enterHit.type === 'intercom' ? '<b>↵</b> Call the Professor' : '<b>H</b> Call the Professor');
        return;
      }
      if (G.blackout && G.blackout.over) {
        ui.setPrompt('The stair door is open. Head up the stairs.');
        return;
      }
    }
    const ghosts = G.room.platforms.filter((p) => p.state === null);
    const lit = ghosts.find((p) => p.exposure > 0);
    const ghost = ghosts[0];
    const d = G.room.door;
    const act = interactPrompt(hit);
    const orAct = act ? ` ${act}` : '';
    const station = G.room.battery;
    panel.setGoal(station && station.taken && G.level.goalAfterBattery ? G.level.goalAfterBattery : G.room.goal || G.level.goal);
    if (lit) ui.setPrompt(`Observing <b>${lit.q}</b>. Hold the light steady.`);
    else if (G.swap && !G.swap.travel) ui.setPrompt(`<b>${G.swap.a.q}</b> and <b>${G.swap.b.q}</b> trade places in <b>${G.swap.count}</b>: jump on or off now.`);
    else if (G.swap) ui.setPrompt(`<b>${G.swap.a.q}</b> and <b>${G.swap.b.q}</b> are trading places.`);
    else if (brokenNear()) {
      const t = brokenNear();
      ui.setPrompt(`<b>${t.id}</b> is broken. It is stuck applying ${list(t.broken.ops.map(opWords))}, over and over, ${t.broken.every === 1 ? 'one gate a second' : `one gate every ${t.broken.every} seconds`}. It does not respond.`);
    } else if (station && !station.taken && G.torch.battery === 'dead') {
      ui.setPrompt(`Your flashlight is dead. The <b>battery station</b> is ${station.where || 'at the left end of this ledge'}: walk up to it.${orAct}`);
    } else if (act && !ghost) ui.setPrompt(act);
    else if (ghost && G.torch.battery === 'dead') ui.setPrompt(`<b>${ghost.q}</b> is in superposition and you have no light to observe it. Make it certain with gates.${orAct}`);
    else if (ghost && G.level.torchOff) ui.setPrompt(`<b>${ghost.q}</b> is in superposition. Your flashlight is off, so you are not looking at it.${orAct}`);
    else if (ghost) ui.setPrompt(`<b>${ghost.q}</b> is in superposition. ${shineWords()} at it to observe it.${orAct}`);
    else if (d && d.item && !d.open && G.player.x > d.x - 220) ui.setPrompt('The exit is locked, and this lock takes an ordinary key.');
    else if (d && d.key && d.key.includes('?') && !d.unlocked && G.player.x > d.x - 220) ui.setPrompt('The exit is locked, and you do not know its code yet.');
    else if (d && d.key && !d.unlocked && G.player.x > d.x - 220) {
      const byHand = d.byHand || G.torch.battery === 'dead';
      ui.setPrompt(
        byHand
          ? 'The exit is locked. <b>↵</b> at the <b>lock panel</b> tests the key.'
          : 'The exit is locked. Shine the flashlight on the <b>lock panel</b>, or <b>↵</b> there.'
      );
    }
    else if (d && d.open && (d.key || d.item)) ui.setPrompt('The exit is open. Walk through it.');
    else ui.setPrompt('<b>&larr; &rarr;</b> Walk · <b>Space</b> Jump · <b>↵</b> Act');
  }

  // Lock In to Text (developer option): while the Professor's bubble (or a character's) is up, the
  // player cannot move and the floor waits (lights, swaps, broken terminals, the beast's paws); any
  // key moves the bubble on, or closes it after its last line, once it has been up 0.5 s (keys before
  // then do nothing). When it closes, a held arrow (A or D) walks on at once, the one that closed it
  // included; other held keys count again from their next press, so a jump does not carry over.
  // P still pauses, M mutes, T describes.
  const LOCK_READ = 0.5;
  // Held through a bubble closing, so the arrow that closed it (or one already down) walks on at once.
  const WALK_KEYS = ['left', 'right'];
  function lockedText(dt) {
    const ic = G.intercom;
    ic.t += dt;
    G.torch.active = false; // nothing is measured while the floor waits
    // At a terminal, its number keys and Enter still apply a gate, at once: using a terminal
    // closes the bubble, as it always has.
    const term = G.passive;
    if (term) {
      for (let k = 1; k <= 9; k += 1) {
        if (input.take(`op${k}`) && term.ops[k - 1]) {
          input.takeAny();
          applyOp(k - 1);
          return;
        }
      }
      if (input.take('apply')) {
        input.takeAny();
        applyOp(term.quick ? 0 : G.sel);
        return;
      }
    }
    const any = input.takeAny();
    input.clearPresses(); // nothing else acts while locked
    if (!any || (!ic.asked && ic.t < LOCK_READ)) return;
    advanceIntercom();
    audio.play('click');
    if (!G.intercom) input.releaseAll(WALK_KEYS);
  }

  function update(dt) {
    G.t += dt;
    // Boss music while the beast fights (not while paused, nor in its intro or ending).
    audio.music(G.beast && G.beast.phase === 'fight' && (G.mode === 'play' || G.mode === 'falling') ? 'boss' : null);
    // The clock waits for the player's first move (a story level's title), and stops while the
    // Professor is speaking on the intercom.
    if ((G.mode === 'play' || G.mode === 'terminal' || G.mode === 'dialogue') && !G.titleCard && !G.intercom) G.floorTime += dt;
    if (G.titleCard && G.mode === 'play' && (input.held.left || input.held.right || input.held.jump)) G.titleCard = null;
    for (const fx of G.fx) fx.t += dt;
    for (const f of G.floaters) f.t += dt;
    for (const b of G.bubbles) {
      if (b.wait > 0) b.wait -= dt;
      else b.t += dt;
    }
    G.fx = G.fx.filter((fx) => fx.t < fx.dur);
    G.floaters = G.floaters.filter((f) => f.t < f.dur);
    G.bubbles = G.bubbles.filter((b) => b.t < b.dur);
    G.shake = Math.max(0, G.shake - dt * 3);
    for (const p of G.platforms) p.flash = Math.max(0, p.flash - dt * 2.2);

    if (input.take('mute')) toggleSound();
    traceLights();

    if (G.mode === 'falling') {
      if (G.flung) updateFling(dt);
      G.fallT -= dt;
      if (G.fallT <= 0) afterFall();
      return;
    }
    if (G.mode === 'paused') {
      if (input.take('pause')) resume();
      return;
    }
    if (G.mode === 'terminal') {
      if (takeUse()) closeTerminal();
      input.take('pause'); // only E leaves a terminal
      for (let k = 1; k <= 9; k += 1) if (input.take(`op${k}`) && G.dev.passiveTerminal) applyOp(k - 1);
      // Platforms wait until you leave the terminal, except with the instant response developer
      // option, or in a room with a cavity, where timing is the whole puzzle (a shield cutting
      // the waves has to do so the moment you apply its gate).
      if (G.dev.instantResponse || G.room.cavities.length || G.swap) movePlatforms(dt); // a swap does not wait either
      countDown(dt);
      updateLights(dt); // backup lights stand for decoherence, which does not wait while you are at a terminal
      updateCavities(dt); // nor does a cavity's drive
      updateDials(dt);
      updateBroken(dt); // nor a broken terminal
      updateTorch(dt);
      return;
    }
    if (G.mode === 'dialogue') {
      const d = G.dialogue;
      if (d) d.t = (d.t || 0) + dt;
      if (input.take('pause')) advanceDialogue(true);
      else if (G.dev.lockText) {
        // Lock In to Text: any key, once the line has been up 0.5 s.
        const any = input.takeAny();
        input.clearPresses();
        if (any && d && (d.asked || d.t >= LOCK_READ)) {
          advanceDialogue(false);
          if (G.mode !== 'dialogue') input.releaseAll(WALK_KEYS);
        }
      } else if (takeUse() || input.take('jump')) advanceDialogue(false);
      updateTorch(dt);
      return;
    }
    if (G.outro && G.mode === 'cutscene') {
      updateOutro(dt);
      return;
    }
    if (G.level && G.level.outdoor && (G.mode === 'play' || G.mode === 'cutscene')) {
      updateTerrace(dt);
      return;
    }
    if (G.beast && (G.mode === 'cutscene' || (G.mode === 'play' && G.beast.phase === 'intro'))) {
      updateBeastScene(dt);
      return;
    }
    if (G.mode !== 'play' || !G.level) return;

    if (input.take('pause')) {
      pause();
      return;
    }
    if (restartHeld(dt)) {
      restartFloor();
      return;
    }
    if (G.dev.lockText && G.intercom && !G.intercom.reaction) {
      if (input.take('describe')) describeSurroundings(); // T still describes
      lockedText(dt);
      if (G.level.story) updateBlackout(dt); // the blackout's falling cables carry on (it is only scenery)
      return;
    }
    input.takeAny(); // a key pressed before a bubble opens does not count for it
    if (input.take('hint')) {
      if (usesIntercom(G.level)) hintKey(); // H: the intercom
      else showHint();
    }
    if (input.take('describe')) describeSurroundings(); // T: for screen readers

    let left = dt;
    while (left > 1e-6) {
      const step = Math.min(PHYS.step, left);
      if (G.twin) twinStep(step);
      else physicsStep(step);
      left -= step;
    }

    updateLights(dt);
    updateTwin(dt);
    updateCatPet(dt);
    if (G.mode !== 'play') return; // fallen
    updateCavities(dt);
    updateDials(dt);
    updateBroken(dt);
    if (G.level.story) {
      updateIntercoms(dt);
      updateBlackout(dt);
    }
    if (G.beast) {
      updateBeast(dt);
      if (G.mode !== 'play') return; // flattened, or the cat is cute again
    }
    countDown(dt);
    pickUps();
    // Off the right edge of a tutorial stage: straight into the next.
    if (G.room.next && G.player.x >= WORLD.w - PLAYER.w - 1 && input.held.right) {
      nextStage();
      return;
    }
    const hit = findInteract();
    G.enterHit = hit;
    updatePassive(hit);
    // Gates tapped while one was landing: the next, once it has (only at the same terminal).
    if (G.opQueue.length && !G.busy) {
      const next = G.opQueue.shift();
      if (G.passive === next.term) applyOp(next.i);
      else G.opQueue.length = 0;
    }
    // Qubit Rider (a story level's star): carried across by a raised platform in a SWAP.
    const riding = G.player.standing;
    if (G.swap && G.swap.travel && riding && (riding === G.swap.a || riding === G.swap.b) && riding.state === 1) G.stats.rode = true;
    for (let k = 1; k <= 9; k += 1) if (input.take(`op${k}`) && G.passive) applyOp(k - 1);
    // Q and E (and [ ] , .) move a terminal's highlight; nothing else.
    if (G.passive && !G.passive.quick) {
      if (input.take('selLeft')) moveSelection(-1);
      if (input.take('selRight') || input.take('use')) moveSelection(1);
    } else {
      input.take('selLeft');
      input.take('selRight');
      input.take('use');
    }
    // Enter (or Down, or S), the one action key: with a speech bubble up it moves it on; otherwise
    // it acts on the one thing marked with the Enter tag (`hit`): apply the highlighted gate, talk,
    // try the lock, use the dock, go through a door.
    const act = input.take('apply');
    // Enter: a bubble with more to say (its ↵ ▸) moves on first; otherwise whatever is in reach
    // (using it clears a bubble, as before), and with nothing in reach it clears the bubble.
    const more = G.intercom && G.intercom.index < G.intercom.lines.length - 1;
    if (act && G.intercom && (more || !hit || hit.type === 'intercom')) advanceIntercom();
    else if (act && hit) {
      if (hit.type === 'lock') tryDoor();
      else if (hit.type === 'intercom') callIntercom(hit.obj, true);
      else if (hit.type === 'terminal' && hit.obj.quick) quickTerminal(hit.obj);
      else if (hit.type === 'terminal' && G.passive === hit.obj) {
        if (!G.busy) applyOp(G.sel);
      } else if (hit.type === 'terminal') useTerminal(hit.obj);
      else if (hit.type === 'npc') {
        const talk = (story().talk || {})[hit.obj.id];
        if (talk) {
          talk(storyCtx(hit.obj));
          // The player started this conversation: no 0.5 s wait on its lines (Lock In to Text).
          if (G.dialogue) G.dialogue.asked = true;
        }
      } else if (hit.type === 'portal') {
        enterRoom(hit.obj);
        return;
      } else if (hit.type === 'cat') petCat();
      else if (hit.type === 'dock') useDock();
      if (G.mode !== 'play') return;
    }
    if (story().tick) story().tick(storyCtx(null), dt);
    updateTorch(dt);
    updateDoor(dt);
    if (G.player.y > WORLD.h + 30) loseLife();
    updatePrompt(hit);
  }

  // Browsers keep audio suspended until the page has had a click or a key press.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown']) window.addEventListener(type, () => audio.unlock());

  dom.game.addEventListener('pointerdown', () => {
    const box = G.intercom && G.intercom.closeRect;
    const pt = input.pointer;
    if (box && G.mode === 'play' && pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) clearIntercom();
    if (G.mode === 'dialogue') advanceDialogue(false);
    else if (G.mode === 'cutscene' && G.scene) G.scene.skip = true;
  });

  window.addEventListener('keydown', (ev) => {
    if (G.mode !== 'terminal' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code !== 'ArrowRight' && ev.code !== 'ArrowLeft') return;
    const buttons = Array.from(dom.termOps.querySelectorAll('button:not(:disabled)'));
    if (!buttons.length) return;
    const at = buttons.indexOf(document.activeElement);
    const next = (at + (ev.code === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
    buttons[at < 0 ? 0 : next].focus();
    ev.preventDefault();
  });

  // -- canister and lock views (developer option) -------------------------------

  // The terminal the player is using or standing at, if any.
  function terminalAtHand() {
    if (!G.room || (G.mode !== 'play' && G.mode !== 'terminal')) return null;
    return G.terminal || G.room.terminals.find((t) => t.near) || null;
  }

  // What the canister view shows, left to right: the carried canister, and at the
  // Professor's box the cat (the atom's qubit) beside it.
  function tileItems() {
    if (!G.dev.canisterView || !G.q || !G.level || G.level.outdoor) return [];
    const items = [];
    if (carrying()) items.push({ qi: (G.canister && G.canister.carried ? G.canister : carriedCargo()).qi, kind: 'canister' });
    const term = terminalAtHand();
    const cat = G.level.qubits.findIndex((q) => q.role === 'box');
    if (term && term.box && cat >= 0) items.push({ qi: cat, kind: 'cat' });
    return items;
  }

  // Each frame, after the game is drawn: the tile, and the magnified lock when the
  // terminal at hand acts on one of the lock's lamps.
  function updateViews() {
    const items = tileItems();
    const qis = items.map((it) => it.qi);
    const fx = items.length ? G.fx.find((f) => f.type === 'gate' && f.parts.some((p) => qis.includes(p.qi))) : null;
    panel.setTile(items, G.t, fx ? { parts: fx.parts, k: Math.min(1, fx.t / fx.dur) } : null);
    const term = G.dev.canisterView && G.q && !G.level.outdoor ? terminalAtHand() : null;
    const d = G.room && G.room.door;
    const lamps = d && d.lockQi ? d.lockQi : [];
    const touches = !!term && lamps.length > 0 && term.ops.some((op) => (op.qi || []).some((q) => lamps.includes(q)));
    panel.setLockView(dom.game, touches ? renderer.lockCrop(G) : null, touches ? `The exit lock, magnified: key ${d.key.split('').join(' ')}, lamps ${lamps.map((q) => G.q.labels[q]).join(', ')}` : null);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    try {
      update(dt);
      renderer.draw(G);
      updateViews();
      ui.tick(dt);
    } catch (err) {
      console.log(`Blackout Lab frame error: ${err && err.stack ? err.stack : err}`);
    }
    requestAnimationFrame(frame);
  }

  function watchSize() {
    renderer.resize();
    if (window.ResizeObserver) new ResizeObserver(() => renderer.resize()).observe(dom.viewport);
    window.addEventListener('resize', () => renderer.resize());
  }

  async function boot() {
    watchSize();
    ui.showScreen('title');
    ui.setAbout(true);
    ui.showTouch(!!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    applyDev();
    requestAnimationFrame(frame);

    await loadLevel(0, { backdrop: true });
    if (G.mode === 'error') return;
    G.torch.active = true;
    G.torch.angle = -0.22;
    setMode('title');
    ui.setPrompt('The lab is ready. Enter the building when you are.');
    ui.enableStart('Enter the building');
  }

  return { boot, state: G };
}
