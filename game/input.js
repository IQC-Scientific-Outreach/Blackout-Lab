// Keyboard, mouse and touch input. Everything in the game can be done from the
// keyboard alone; the mouse (or a finger) is only a second way to aim the flashlight.

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  tiltUp: ['KeyI'],
  tiltDown: ['KeyK'],
  use: ['KeyE'], // at a terminal, moves the gate highlight right (with Q left); nothing else
  apply: ['Enter', 'NumpadEnter', 'ArrowDown', 'KeyS'], // Enter (or Down, or S): the one action key: whatever is marked with the Enter tag
  selLeft: ['KeyQ', 'BracketLeft', 'Comma'], // q Q [ { , <
  selRight: ['BracketRight', 'Period'], // ] } . > (and E)
  torch: ['KeyF'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  hint: ['KeyH'],
  describe: ['KeyT'], // says what is around the player, for screen readers
};
// 1 to 9 apply a terminal's gates directly.
for (let k = 1; k <= 9; k += 1) KEYS[`op${k}`] = [`Digit${k}`, `Numpad${k}`];

const ACTION_OF = {};
for (const action of Object.keys(KEYS)) for (const code of KEYS[action]) ACTION_OF[code] = action;

export function createInput(canvas, world) {
  const held = {}; // action -> true while down
  const pressed = {};
  // inside: whether the pointer is over the game picture (where the platforms are).
  const pointer = { x: 0, y: 0, active: false, moved: false, inside: false };
  let enabled = true;
  let anyKey = false; // any key at all pressed since last asked (Lock In to Text)

  function isTyping(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function onKey(down, ev) {
    if (down && !ev.repeat && enabled && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !isTyping(ev.target)) {
      const onButton = ev.target && ev.target.closest && ev.target.closest('button, a, summary, [role="button"]');
      // Not Tab anywhere (it moves focus: a keyboard user leaving the game, not reading on), nor
      // Enter or Space on a button (they press it).
      if (ev.code !== 'Tab' && !(onButton && (ev.code === 'Enter' || ev.code === 'Space'))) anyKey = true;
    }
    const action = ACTION_OF[ev.code];
    if (!action || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target)) return;
    const onControl = ev.target && ev.target.closest && ev.target.closest('button, a, summary, [role="button"]');
    if (onControl && (ev.code === 'Enter' || ev.code === 'Space')) return;
    if (!enabled && action !== 'pause' && action !== 'mute') return;
    if (['left', 'right', 'jump', 'tiltUp', 'tiltDown'].includes(action) || ev.code === 'Space' || ev.code === 'ArrowDown') ev.preventDefault(); // Down never scrolls the page
    if (down && !ev.repeat) pressed[action] = true;
    held[action] = down;
  }

  const keydown = (ev) => onKey(true, ev);
  const keyup = (ev) => onKey(false, ev);
  const blur = () => {
    for (const key of Object.keys(held)) held[key] = false;
  };

  function toWorld(ev) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((ev.clientX - rect.left) / rect.width) * world.w;
    pointer.y = ((ev.clientY - rect.top) / rect.height) * world.h;
    pointer.active = true;
    pointer.moved = true;
  }

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', blur);
  canvas.addEventListener('pointermove', (ev) => {
    pointer.inside = true;
    toWorld(ev);
  });
  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
    pointer.moved = true;
  });
  canvas.addEventListener('pointerdown', (ev) => {
    toWorld(ev);
    if (canvas.focus) canvas.focus({ preventScroll: true });
  });

  return {
    held,
    pointer,
    take(action) {
      const was = !!pressed[action];
      pressed[action] = false;
      return was;
    },
    // Any key pressed since last asked (whatever it is mapped to, or nothing).
    takeAny() {
      const was = anyKey;
      anyKey = false;
      return was;
    },
    // Forget the keys held down: they count again from their next press (or key repeat).
    // Let go of every held key, except the actions in `keep` (walking: an arrow held down to close
    // a bubble walks on at once, without waiting for the key to repeat).
    releaseAll(keep = []) {
      for (const key of Object.keys(held)) if (!keep.includes(key)) held[key] = false;
    },
    clearPresses() {
      for (const key of Object.keys(pressed)) pressed[key] = false;
    },
    setHeld(action, down) {
      if (down && !held[action]) pressed[action] = true;
      held[action] = down;
    },
    setEnabled(value) {
      enabled = value;
      if (!value) blur();
    },
  };
}
