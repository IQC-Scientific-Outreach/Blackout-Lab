// Everything on the page that is not the canvas or the instrument rack:
// overlay screens, the console strip (prompt and terminal), status bar, toasts.

import { GATE_INFO, gateSymbolHtml, richHtml } from './levels.js';
import { paintAvatar, PLAYER_LOOKS } from './render.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const SCREENS = ['title', 'pause', 'complete', 'over', 'win', 'error'];

export function grabDom() {
  const ids = [
    'lab', 'viewport', 'game', 'overlay', 'toast', 'touch', 'prompt', 'dock-play', 'dock-terminal', 'term-title', 'term-ops',
    'term-status', 'term-close', 'hud-floor', 'hud-name', 'hud-lives', 'hud-torch', 'btn-restart', 'btn-pause', 'btn-sound', 'btn-menu', 'btn-reset', 'star-total', 'options', 'opt-code', 'btn-code', 'opt-code-status', 'note', 'opt-floor',
    'btn-start', 'btn-floors', 'title-floors', 'opt-lives', 'btn-resume',
    'btn-restart-2', 'btn-restart-tutorial', 'key-restart', 'btn-quit', 'complete-eyebrow', 'complete-h', 'complete-stars', 'complete-star-list', 'complete-takeaway',
    'complete-stats', 'btn-next', 'btn-replay', 'btn-complete-title', 'btn-retry', 'btn-over-quit', 'win-stars', 'win-stats', 'win-floors', 'btn-home', 'error-text',
    'btn-error-retry', 'circuit-labels', 'circuit-gates', 'circuit-readout', 'circuit-desc', 'stats', 'code', 'copy-code', 'probs', 'joint', 'floor-tag', 'goal', 'concept',
    'gate-list', 'hints', 'hint-button', 'log', 'live', 'about', 'circuit-expand', 'dev', 'dev-circuit-right', 'dev-lock-text', 'dev-swap-delay', 'dev-swap-delay-text', 'pause-dev-slot', 'pause-keys', 'pause-stars',
  ];
  const dom = {};
  for (const id of ids) {
    const key = id.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
    dom[key] = document.getElementById(id);
    if (!dom[key]) throw new Error(`index.html is missing #${id}`);
  }
  for (const name of SCREENS) dom[`screen_${name}`] = document.getElementById(`screen-${name}`);
  return dom;
}

// A pixel heart, drawn from a 9 x 8 grid: o outline, r fill, w highlight.
const HEART = ['.oo...oo.', 'orro.orro', 'orwrorrro', 'orrrrrrro', '.orrrrro.', '..orrro..', '...oro...', '....o....'];

function heartSvg(full) {
  const colour = full ? { o: '#3a0812', r: '#f0364f', w: '#ffd9df' } : { o: '#2a3a58', r: '#111a2b', w: '#111a2b' };
  let cells = '';
  HEART.forEach((row, y) => {
    row.split('').forEach((ch, x) => {
      if (ch !== '.') cells += `<rect x="${x * 2}" y="${y * 2}" width="2" height="2" fill="${colour[ch]}"/>`;
    });
  });
  return `<svg class="heart" width="18" height="16" viewBox="0 0 18 16" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}

const TORCH_TEXT = { low: 'Flashlight: low battery', dead: 'Flashlight: dead' };

function starsHtml(got, of) {
  return '★'.repeat(got) + `<span class="off">${'★'.repeat(of - got)}</span>`;
}

export function createUI(dom, handlers) {
  let screen = 'title';
  let toastLeft = 0;
  let terminal = null;
  let passive = false; // a passive terminal (developer option): shown, but the game keeps the keys
  // Developer options live on the title screen and move into the pause screen while it shows.
  const devHome = { parent: dom.dev.parentElement, next: dom.dev.nextElementSibling };
  // The pause screen repeats the title screen's list of controls.
  dom.pauseKeys.appendChild(document.querySelector('#screen-title .keys').cloneNode(true));

  function focusLater(el) {
    if (el && el.focus) requestAnimationFrame(() => el.focus({ preventScroll: true }));
  }

  // While a menu screen shows (any but the title, whose About links stay in reach), the rest
  // of the page is inert: Tab and screen readers stay inside the screen, as in a dialog.
  // Left alone: the live region that announces events, the page's heading, and the Main menu
  // button (a way out from any of these screens, the cleared-floor one included).
  // On the cleared-floor screen the instrument rack stays live too: its notes scroll and the
  // circuit can be collapsed or expanded while you read.
  // (When expanded, the circuit's panel is moved under the game, out of the rack.)
  const rack = document.querySelector('.rack');
  const circuitPanel = document.getElementById('circuit').closest('.module');
  let rackLive = false;
  const keep = (el) => el.hasAttribute('aria-live') || el.matches('h1') || el === dom.btnMenu || (rackLive && (el === rack || el === circuitPanel));
  function shield(el, on) {
    if (keep(el)) {
      if (el.inert) el.inert = false;
      return;
    }
    const holdsKept = el.querySelector('h1') || el.contains(dom.btnMenu) || (rackLive && el.contains(circuitPanel));
    if (holdsKept) for (const child of el.children) shield(child, on);
    else el.inert = on;
  }

  function setModal(on) {
    for (let node = dom.overlay; node && node !== dom.lab; node = node.parentElement) {
      for (const other of node.parentElement.children) if (other !== node) shield(other, on);
    }
  }

  function showScreen(name) {
    screen = name;
    rackLive = name === 'complete';
    setModal(!!name && name !== 'title');
    dom.overlay.hidden = !name;
    if (name) dom.toast.hidden = true;
    for (const s of SCREENS) dom[`screen_${s}`].hidden = s !== name;
    // The Options and Developer options panels live on the title screen, and visit the pause screen.
    if (name === 'pause') {
      dom.pauseDevSlot.appendChild(dom.options);
      dom.pauseDevSlot.appendChild(dom.dev);
    } else if (name === 'title') {
      devHome.parent.insertBefore(dom.dev, devHome.next);
      devHome.parent.insertBefore(dom.options, dom.dev);
    }
    if (name) {
      const first = dom[`screen_${name}`].querySelector('.primary:not(:disabled)') || dom[`screen_${name}`].querySelector('button:not(:disabled)');
      focusLater(first);
    } else {
      focusLater(dom.game);
    }
  }

  function setHud({ floorText, name, lives, maxLives, infinite, torch }) {
    if (floorText !== undefined) dom.hudFloor.textContent = floorText;
    if (name !== undefined) dom.hudName.textContent = name;
    if (torch !== undefined) {
      dom.hudTorch.hidden = !TORCH_TEXT[torch];
      dom.hudTorch.textContent = TORCH_TEXT[torch] || '';
    }
    if (lives !== undefined) {
      dom.hudLives.setAttribute('aria-label', infinite ? 'Lives: unlimited' : `Lives: ${lives} of ${maxLives}`);
      dom.hudLives.innerHTML = infinite
        ? `${heartSvg(true)} &infin;`
        : Array.from({ length: maxLives }, (_, i) => heartSvg(i < lives)).join('');
    }
  }

  let promptHtml = '';
  function setPrompt(html) {
    if (html === promptHtml) return;
    promptHtml = html;
    dom.prompt.innerHTML = html;
  }

  function toast(text, kind, seconds) {
    dom.toast.innerHTML = richHtml(text); // R_y (or RY) written R with a subscript y
    dom.toast.className = `toast t-${kind || 'info'}`;
    dom.toast.hidden = false;
    toastLeft = seconds || 3.2;
  }

  function announce(text) {
    dom.live.textContent = '';
    dom.live.textContent = text;
  }

  // An angle as a fraction of pi where it is one (π/2, π/8), else in hundredths of pi.
  function piText(angle) {
    const n = Math.PI / angle;
    return Math.abs(n - Math.round(n)) < 1e-6 ? (Math.round(n) === 1 ? 'π' : `π/${Math.round(n)}`) : `${(angle / Math.PI).toFixed(2)}π`;
  }

  // '@carried', '@dock1', '@dock2': whichever canister is in hand or in the dock.
  const QNAME = { '@carried': 'your canister', '@dock1': 'dock 1', '@dock2': 'dock 2' };
  function opLabel(op) {
    if (op.q.some((id) => QNAME[id])) {
      const names = op.q.map((id) => QNAME[id] || id);
      return op.gate === 'entangle' ? `${names[0]} + ${names[1]}` : names.join(' + ');
    }
    if (op.gate === 'cx') return `${op.q[0]} → ${op.q[1]}`;
    if (op.gate === 'cz') return `${op.q[0]} · ${op.q[1]}`;
    if (op.gate === 'swap') return `${op.q[0]} ↔ ${op.q[1]}`;
    return op.q.join(', ');
  }

  // Options (passive terminal developer option):
  //   passive  shown just by standing at the terminal; the game keeps the keys
  //   numbers  each gate shows the number key that applies it
  function openTerminal(term, carrying, { passive: asPassive = false, numbers = asPassive } = {}) {
    terminal = term;
    passive = asPassive;
    const keys = Math.min(term.ops.length, 9);
    const range = keys > 1 ? `1 to ${keys}` : '1';
    dom.dockPlay.hidden = true;
    dom.dockTerminal.hidden = false;
    dom.termClose.hidden = passive;
    const kind = term.box ? 'Box port' : term.port ? `${term.id} · dead terminal, canister port only` : `Terminal ${term.id}`;
    dom.termTitle.textContent = `${kind}${term.sealed ? ` · holds sealed qubit ${term.sealed}` : ''}${passive ? '' : ' · flashlight lowered'}`;
    dom.termOps.innerHTML = term.ops
      .map((op, i) => {
        const info = GATE_INFO[op.gate];
        const locked = op.needsCanister && !carrying;
        const what = locked ? 'needs a canister' : op.gate === 'entangle' ? 'H, then CX' : op.gate === 'disentangle' ? 'CX, then H' : op.gate === 'cx' ? 'control → target' : op.gate === 'cz' ? 'phase if both are 1' : op.gate === 'swap' ? 'trade places' : op.gate === 'ry' ? `${piText(op.angle)} rotation` : info.name;
        const on = op.gate === 'cx' ? `from ${op.q[0]} to ${op.q[1]}` : `on ${op.q.join(' and ')}`;
        return (
          `<button type="button" class="op-btn" data-op="${i}" data-locked="${locked ? 1 : 0}" title="${esc(info.text)}" aria-label="${esc(`${info.name} ${on}. ${locked ? 'Needs the canister. ' : ''}${info.text}`)}"${locked ? ' disabled' : ''}>` +
          `<span class="op-gate">${gateSymbolHtml(info.symbol)}</span><span class="op-target">${esc(opLabel(op))}</span><span class="op-hint">${esc(what)}</span>` +
          `${numbers && i < 9 ? `<kbd class="op-key" aria-hidden="true">${i + 1}</kbd>` : ''}</button>`
        );
      })
      .join('');
    if (passive && term.quick) {
      setTerminalStatus('↵ or 1 Apply, then run: the cat comes for this terminal.', '');
      return;
    }
    if (passive) {
      setTerminalStatus(keys > 1 ? `↵ Apply · 1–${keys} Choose` : '↵ Apply', '');
      return;
    }
    setTerminalStatus(
      numbers
        ? `Pick a gate: arrow keys then Enter or Space, or press ${range}. Nothing is observed while you are at the terminal.`
        : 'Pick a gate. Nothing is observed while you are at the terminal.',
      ''
    );
    focusLater(dom.termOps.querySelector('button:not(:disabled)') || dom.termClose);
  }

  // The gate Enter applies at a terminal, highlighted.
  function setSelected(i) {
    for (const b of dom.termOps.querySelectorAll('button')) {
      const on = Number(b.dataset.op) === i;
      b.classList.toggle('is-selected', on);
      if (on) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  function closeTerminal() {
    terminal = null;
    passive = false;
    dom.dockTerminal.hidden = true;
    dom.dockPlay.hidden = false;
    focusLater(dom.game);
  }

  function setTerminalStatus(text, kind) {
    dom.termStatus.innerHTML = richHtml(text); // R_y (or RY) written R with a subscript y
    dom.termStatus.className = `term-status${kind ? ` is-${kind}` : ''}`;
  }

  let focusedOp;
  function setTerminalBusy(busy) {
    const active = document.activeElement;
    if (busy) focusedOp = active && active.dataset ? active.dataset.op : undefined;
    for (const b of dom.termOps.querySelectorAll('button')) b.disabled = busy || b.dataset.locked === '1';
    if (!busy && terminal && !passive) {
      const again = focusedOp !== undefined ? dom.termOps.querySelector(`button[data-op="${focusedOp}"]:not(:disabled)`) : null;
      const now = document.activeElement;
      if (again) again.focus({ preventScroll: true });
      else if (!now || now === document.body) focusLater(dom.termOps.querySelector('button:not(:disabled)') || dom.termClose);
    }
  }

  // `bonus`: { tag, more } for a bonus level (more: another bonus level follows), else null.
  function showComplete({ name, index, total, stars, of, earned, takeaway, stats, last, bonus }) {
    dom.completeEyebrow.textContent = bonus ? `${bonus.tag} cleared` : `Floor ${index + 1} of ${total} cleared`;
    dom.completeH.textContent = name;
    dom.completeStars.innerHTML = starsHtml(stars, of);
    dom.completeStars.setAttribute('aria-label', `${stars} of ${of} stars`);
    dom.completeStarList.innerHTML = earned.map((e) => `<li class="${e.got ? '' : 'missed'}">${esc(e.text)}</li>`).join('');
    dom.completeTakeaway.innerHTML = richHtml(takeaway);
    dom.completeStats.textContent = stats;
    dom.btnNext.textContent = bonus ? (bonus.more ? bonus.next || 'Next bonus level' : 'Back to title') : last ? 'Up to the terrace' : 'Next floor';
    dom.btnCompleteTitle.hidden = dom.btnNext.textContent === 'Back to title'; // no second one
    showScreen('complete');
  }

  function showWin({ stars, of, stats }) {
    dom.winStars.hidden = !of;
    dom.winStars.textContent = `★ ${stars} of ${of} stars`;
    dom.winStats.textContent = stats;
    showScreen('win');
  }

  // -- wiring ---------------------------------------------------------------

  // Every instrument module, wherever it is now (the circuit may sit under the game).
  const instruments = () => Array.from(document.querySelectorAll('.lab .module')).filter((el) => el !== dom.about);
  // A project link shows its own address as text. Until an address is filled in
  // (index.html), the line says so instead of offering a link that goes nowhere.
  for (const link of dom.about.querySelectorAll('a')) {
    const url = link.getAttribute('href');
    if (url) link.textContent = url.replace(/^https?:\/\//, '');
    else link.outerHTML = '<em>link not added yet</em>';
  }

  const click = (el, fn) => el.addEventListener('click', () => fn && fn());
  click(dom.btnStart, handlers.start);
  click(dom.btnPause, handlers.pause);
  click(dom.btnResume, handlers.resume);
  click(dom.btnRestart, handlers.restart);
  click(dom.btnRestart2, handlers.restart);
  click(dom.btnRestartTutorial, handlers.restartTutorial);
  click(dom.btnQuit, handlers.quit);
  click(dom.btnOverQuit, handlers.quit);
  click(dom.btnNext, handlers.next);
  click(dom.btnReplay, handlers.replay);
  click(dom.btnCompleteTitle, handlers.home);
  // The end screen by keyboard: Enter takes the highlighted choice (Next, to start with); the
  // arrow keys, or W A S D, move between Next, Restart floor and Back to title.
  window.addEventListener('keydown', (ev) => {
    if (screen !== 'complete' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return; // not a key still held from play
    const buttons = [dom.btnNext, dom.btnReplay, dom.btnCompleteTitle].filter((b) => !b.hidden && !b.disabled);
    const at = buttons.indexOf(document.activeElement);
    const back = ['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(ev.code);
    const on = ['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(ev.code);
    if (back || on) {
      ev.preventDefault();
      const next = at < 0 ? 0 : (at + (on ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus({ preventScroll: true });
    } else if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && at < 0 && !ev.repeat) {
      ev.preventDefault();
      dom.btnNext.click(); // nothing highlighted (focus elsewhere): Next
    }
  });
  click(dom.btnRetry, handlers.retry);
  click(dom.btnHome, handlers.home);
  dom.winFloors.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-floor]');
    if (btn) handlers.jump(Number(btn.dataset.floor));
  });
  click(dom.btnErrorRetry, handlers.errorRetry);
  click(dom.btnSound, handlers.sound);
  click(dom.btnMenu, handlers.menu);
  click(dom.hintButton, handlers.hint);
  click(dom.termClose, handlers.closeTerminal);
  dom.termOps.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-op]');
    if (btn && !btn.disabled) handlers.applyOp(Number(btn.dataset.op));
    if (passive && ev.detail > 0) dom.game.focus({ preventScroll: true }); // a click hands the keys back to the game
  });
  const livesRadios = Array.from(document.querySelectorAll('input[name="opt-lives"]'));
  for (const radio of livesRadios) radio.addEventListener('change', () => radio.checked && handlers.option('lives', radio.value === 'on'));
  // Developer options: each control is one entry of the game's `dev` settings.
  const devSwitches = {
    circuitRight: dom.devCircuitRight,
    lockText: dom.devLockText,
  };
  const panelRadios = Array.from(document.querySelectorAll('input[name="dev-panel"]'));
  for (const [name, input] of Object.entries(devSwitches)) input.addEventListener('change', () => handlers.dev(name, input.checked));
  for (const radio of panelRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('panel', radio.value));
  const torchRadios = Array.from(document.querySelectorAll('input[name="opt-torch"]'));
  for (const radio of torchRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('torchMode', radio.value));
  const hintRadios = Array.from(document.querySelectorAll('input[name="opt-hints"]'));
  for (const radio of hintRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('autoHints', radio.value === 'on'));
  // Unlock Code: Enter (the button, or the key in the box) tries it.
  const tryCode = () => {
    const ok = handlers.code(dom.optCode.value);
    dom.optCodeStatus.textContent = ok ? 'All levels unlocked.' : 'That code does not work.';
    if (ok) dom.optCode.value = '';
  };
  dom.btnCode.addEventListener('click', tryCode);
  dom.optCode.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      tryCode();
    }
  });
  const circuitRadios = Array.from(document.querySelectorAll('input[name="opt-circuit"]'));
  for (const radio of circuitRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('showCircuit', radio.value === 'on'));
  const mouseRadios = Array.from(document.querySelectorAll('input[name="opt-mouse"]'));
  for (const radio of mouseRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('mouseAim', radio.value === 'on'));
  dom.devSwapDelay.addEventListener('input', () => handlers.dev('swapDelay', Number(dom.devSwapDelay.value)));
  const dialRadios = Array.from(document.querySelectorAll('input[name="opt-dial"]'));
  for (const radio of dialRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('phaseSize', radio.value));
  const animRadios = Array.from(document.querySelectorAll('input[name="opt-anim"]'));
  for (const radio of animRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('phaseAnim', radio.value === 'on'));
  const timingRadios = Array.from(document.querySelectorAll('input[name="opt-timing"]'));
  for (const radio of timingRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('timing', radio.value));
  // Character: four looks; the preview beside the options shows the chosen one.
  const charRadios = Array.from(document.querySelectorAll('input[name="opt-char"]'));
  const charPreview = document.getElementById('opt-char-preview');
  for (const radio of charRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('character', Number(radio.value)));
  const panelDialRadios = Array.from(document.querySelectorAll('input[name="dev-panel-dial"]'));
  for (const radio of panelDialRadios) radio.addEventListener('change', () => radio.checked && handlers.dev('panelDial', radio.value === 'on'));
  // Reset Progress: a second press within a few seconds confirms it.
  let resetArmed = null;
  dom.btnReset.addEventListener('click', () => {
    if (resetArmed) {
      clearTimeout(resetArmed);
      resetArmed = null;
      dom.btnReset.textContent = 'Press to Reset';
      dom.btnReset.classList.remove('armed');
      handlers.reset();
      return;
    }
    dom.btnReset.textContent = 'Press again to erase all stars and times';
    dom.btnReset.classList.add('armed');
    announce('Press Reset Progress again to erase all stars and best times.');
    resetArmed = setTimeout(() => {
      resetArmed = null;
      dom.btnReset.textContent = 'Press to Reset';
      dom.btnReset.classList.remove('armed');
    }, 4000);
  });
  dom.btnFloors.addEventListener('click', () => {
    const open = dom.titleFloors.hidden;
    dom.titleFloors.hidden = !open;
    dom.btnFloors.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  dom.titleFloors.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-floor]');
    if (btn) handlers.skipTo(Number(btn.dataset.floor));
  });
  dom.optFloor.addEventListener('change', () => handlers.jump(Number(dom.optFloor.value)));
  dom.copyCode.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(dom.code.textContent);
      dom.copyCode.textContent = 'Copied';
    } catch (err) {
      const range = document.createRange();
      range.selectNodeContents(dom.code);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      dom.copyCode.textContent = 'Selected: press Ctrl+C';
    }
  });

  for (const btn of dom.touch.querySelectorAll('.touch-btn')) {
    const hold = btn.dataset.hold;
    const tap = btn.dataset.tap;
    const set = (down) => (ev) => {
      ev.preventDefault();
      btn.classList.toggle('is-down', down);
      if (hold) handlers.touchHold(hold, down);
      else if (down) handlers.touchTap(tap);
    };
    btn.addEventListener('pointerdown', set(true));
    btn.addEventListener('pointerup', set(false));
    btn.addEventListener('pointercancel', set(false));
    btn.addEventListener('pointerleave', set(false));
  }

  // Bring the game into view: opening a level from a long level list (or a tall circuit under the
  // game) can leave the page scrolled down past it.
  function showGame() {
    const r = dom.viewport.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.4) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 64), behavior: 'auto' });
  }

  return {
    showScreen,
    showGame,
    screen: () => screen,
    enableStart(label) {
      dom.btnStart.disabled = false;
      dom.btnFloors.disabled = false;
      dom.btnStart.textContent = label;
      if (screen === 'title') focusLater(dom.btnStart);
    },
    setHud,
    setPrompt,
    toast,
    announce,
    openTerminal,
    closeTerminal,
    setTerminalStatus,
    setTerminalBusy,
    showComplete,
    setSelected,
    showWin,
    showError(text) {
      dom.errorText.textContent = text;
      showScreen('error');
    },
    // Story levels give hints over the intercom, so the panel's hint button and list stand down.
    setHintsShown(on) {
      dom.hintButton.hidden = !on;
      dom.hints.hidden = !on;
    },
    setPlaying(playing) {
      dom.btnPause.disabled = !playing;
      dom.btnRestart.disabled = !playing;
    },
    // A level made of stages (the tutorial): R resets the stage you are in (Reset room), and the
    // pause menu can also restart the whole tutorial.
    setStaged(on) {
      dom.btnRestart.innerHTML = `${on ? 'Reset room' : 'Restart floor'} <kbd>Hold R</kbd>`;
      dom.btnRestart2.textContent = on ? 'Reset room' : 'Restart floor';
      dom.btnRestartTutorial.hidden = !on;
      dom.keyRestart.textContent = on ? 'Reset the room you are in' : 'Restart the floor';
    },
    setMenuButton(enabled) {
      dom.btnMenu.disabled = !enabled;
    },
    setDev(dev) {
      for (const [name, input] of Object.entries(devSwitches)) input.checked = !!dev[name];
      for (const radio of panelRadios) radio.checked = radio.value === dev.panel;
      for (const radio of torchRadios) radio.checked = radio.value === dev.torchMode;
      for (const radio of mouseRadios) radio.checked = (radio.value === 'on') === !!dev.mouseAim;
      for (const radio of hintRadios) radio.checked = (radio.value === 'on') === !!dev.autoHints;
      for (const radio of circuitRadios) radio.checked = (radio.value === 'on') === !!dev.showCircuit;
      dom.lab.classList.toggle('no-circuit', !dev.showCircuit);
      for (const radio of dialRadios) radio.checked = radio.value === dev.phaseSize;
      for (const radio of animRadios) radio.checked = (radio.value === 'on') === !!dev.phaseAnim;
      for (const radio of panelDialRadios) radio.checked = (radio.value === 'on') === !!dev.panelDial;
      for (const radio of charRadios) radio.checked = Number(radio.value) === dev.character;
      for (const radio of timingRadios) radio.checked = radio.value === dev.timing;
      if (charPreview) {
        paintAvatar(charPreview, dev.character);
        const look = PLAYER_LOOKS[dev.character] || PLAYER_LOOKS[0];
        charPreview.setAttribute('aria-label', `Your character: ${look.words}`);
      }
      dom.devSwapDelay.value = String(dev.swapDelay);
      dom.devSwapDelayText.textContent = `${dev.swapDelay} s`;
      dom.devSwapDelay.setAttribute('aria-valuetext', `${dev.swapDelay} seconds`);
      dom.lab.classList.toggle('panel-bottom', dev.panel === 'bottom');
    },
    // The title screen swaps the instruments in the rack for a short "about" panel.
    setAbout(on) {
      for (const el of instruments()) el.hidden = on;
      dom.about.hidden = !on;
    },
    setSound(on) {
      dom.btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');
    },
    // The pause menu: this level's stars, each marked earned (in this browser) or not yet.
    setPauseStars(stars) {
      dom.pauseStars.hidden = !stars.length;
      dom.pauseStars.innerHTML =
        '<h3 class="plate plate-small">Stars</h3><ul class="star-list">' +
        stars.map((st) => `<li class="${st.got ? '' : 'missed'}">${esc(st.text)}</li>`).join('') +
        '</ul>';
    },
    // The game picture's accessible name: the level and what to do, not a fixed description.
    setGameLabel(text) {
      dom.game.setAttribute('aria-label', `${text} Everything that happens is also given as text in the panel and announced. Press T to hear what is around you.`);
    },
    setOptions({ lives, floor }) {
      for (const radio of livesRadios) radio.checked = (radio.value === 'on') === !!lives;
      dom.optFloor.value = String(floor);
    },
    // floors and bonus: [{ name, index, got, of, best }] (got of `of` stars, best time in seconds
    // or null); ending: the terrace's name. Each level shows its stars and best time.
    setFloors(floors, ending, bonus = [], story = [], tutorial = []) {
      const time = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`;
      const said = (f) => `${f.name}. ${f.got} of ${f.of} stars.${f.best != null ? ` Best time ${time(f.best)}.` : ' Not cleared yet.'}`;
      const plain = (f) => `${f.name}  ${'★'.repeat(f.got)}${'☆'.repeat(f.of - f.got)}${f.best != null ? `  ${time(f.best)}` : ''}`;
      const option = (f) => `<option value="${f.index}"${f.locked ? ' disabled' : ''}>${esc(f.locked ? `${f.name}  (locked)` : plain(f))}</option>`;
      // Story mode first (the game as it is being built), then the tutorial, the original levels and the bonus levels.
      dom.optFloor.innerHTML =
        (story.length ? `<optgroup label="Story mode">${story.map(option).join('')}</optgroup>` : '') +
        (tutorial.length ? `<optgroup label="Tutorial">${tutorial.map(option).join('')}</optgroup>` : '') +
        `<optgroup label="Original levels">${floors.map(option).join('')}<option value="${floors.length}">${esc(ending)}</option></optgroup>` +
        (bonus.length ? `<optgroup label="Bonus levels">${bonus.map(option).join('')}</optgroup>` : '');
      // A locked story level shows a lock and cannot be chosen (it opens when the one before is cleared).
      const button = (f, cls) =>
        `<button type="button" class="key-btn floor-btn${cls}${f.locked ? ' locked' : ''}" data-floor="${f.index}"${f.locked ? ' disabled' : ''} aria-label="${esc(f.locked ? `${f.name}. Locked: clear the level before it.` : said(f))}">` +
        `<span class="floor-name">${esc(f.name)}</span>` +
        (f.locked
          ? '<span class="floor-lock" aria-hidden="true">🔒</span>'
          : `<span class="floor-stars" aria-hidden="true">${starsHtml(f.got, f.of)}</span><span class="floor-best" aria-hidden="true">${f.best != null ? time(f.best) : ''}</span>`) +
        '</button>';
      const tales = story.length ? `<p class="bonus-head">Story mode</p>${story.map((b) => button(b, ' bonus story')).join('')}` : '';
      const buttons = `<p class="bonus-head">Original levels</p>${floors.map((f) => button(f, '')).join('')}`;
      const extra = bonus.length ? `<p class="bonus-head">Bonus levels</p>${bonus.map((b) => button(b, ' bonus')).join('')}` : '';
      const learn = tutorial.length ? `<p class="bonus-head">Tutorial</p>${tutorial.map((b) => button(b, ' bonus tutorial')).join('')}` : '';
      dom.winFloors.innerHTML = tales + learn + buttons + extra;
      dom.titleFloors.innerHTML = tales + learn + buttons + extra;
    },
    setStarTotal(got, of) {
      dom.starTotal.innerHTML = `${starsHtml(Math.min(got, 1), 1)} <b>${got}</b> of ${of} stars`;
      dom.starTotal.setAttribute('aria-label', `${got} of ${of} stars earned`);
    },
    setNote(text) {
      dom.note.hidden = !text;
      dom.note.textContent = text || '';
    },
    showTouch(show) {
      dom.touch.hidden = !show;
    },
    tick(dt) {
      if (toastLeft > 0) {
        toastLeft -= dt;
        if (toastLeft <= 0) dom.toast.hidden = true;
      }
    },
  };
}
