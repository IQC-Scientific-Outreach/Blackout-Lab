// Floor data. Geometry is in world pixels (960 x 540, y grows downward).
//
// Every qubit of a floor has an id (shown on the circuit) and a role:
//   platform  a lift platform: state 0 parks it at y0 (lowered), state 1 at y1 (raised)
//   canister  the sealed qubit the player carries; no light gets in
//   sealed    a qubit shut inside a machine (Bob's receiver, Alice's teleporter)
//   box       the atom in the Professor's box: 0 = intact (cat alive), 1 = decayed
//   door      one lamp of the exit lock
//
// A floor is one room, or several (`rooms`) joined by `portals`. A room has
//   solids     ground blocks and fixed stands
//   platforms  { q, x, w, y0, y1, need, half? }
//              Sideways platform: { q, axis: 'x', x0, x1, y, w, need, speed? }: state 0 parks it
//              at x0, state 1 at x1, on one height (it can slide in and out of a light's path);
//              speed in pixels a second, 240 if not given. `steady: true`: cavities do not
//              turn it (a shield that blocks their waves).
//              A swap gate between two platforms sends each across to the other's place
//              (after the swap delay, an arrow showing where it will go), so a qubit's state
//              really travels: see game.js.
//   terminals  { id, x, y, ops, port?, sealed? }  op = { gate, q, angle? } with q = ids
//              (angle, in radians, for ry)
//              ([control, target] for cx; gate 'measure' reads its qubits).
//              `port: true` is a dead terminal: only its canister port works.
//              `broken: { every, ops }` (with `ops: []`): nobody can use it; it applies its
//              ops by itself, one every `every` seconds, round and round.
//              A swap op can take `delay` (seconds), overriding the swap delay; 0 is instant.
//              Any op that touches the canister needs the canister in hand.
//   door       the exit: { x, y, key, lock, check?, reprep?, byHand?, item? }
//              (byHand: read only with Enter, never by flashlight; item: needs a key in hand)
//   canister   { q, x, y }   battery { x, y, diesOnArrival?, diesAt?, range?, where? }   npcs, portals
//              (battery diesAt: [x0, x1], where a failing ('low') flashlight gives out; range: a weak spare, the beam reaching only that far; where: how the
//              prompt tells a player with a dead flashlight where to find it)
//   cavities   Rabi drives: { x, w, y, to, dir: 'down' | 'up', rate }, a band of waves between
//              an emitting cap at height y and a far cap at `to`, turning every platform in it
//              (Ry, `rate` radians a second): 0, +, 1, - and round again. Watched platforms
//              (lit, or stood on) hold still. All or nothing: a solid or a steady platform
//              spanning the band's whole width shuts it off; it reloads when cleared.
//   lights     backup lights: { x, y, angle, spread, range, kind, dwell? }, a lamp shining a cone (dwell: its own
//              time to measure, in seconds, instead of its kind's)
//              (angle and spread in radians). Like the flashlight, a light resting on a
//              superposed platform measures it: 'normal' as fast as the flashlight, 'weak'
//              (faulty, sparking) five times slower, and 'emergency' (red) damps it to 0,
//              even from a certain 1. Solids and certain platforms cast shadows.
//   decor      sign { lines }, candle { drop?, reach? }, plate { text }, teleporter
//   windows    { y, xs }: where the wall's windows sit, if not along the top
//   stars      see starsOf in game.js: cleared and no falls, and on a level that can be solved without luck
//              (`deterministic: true`) the fewest gates with no luck, and its own no-luck star. No
//              star rewards luck, speed or a run without falls, and hints cost nothing.
//   bonus      the no-luck star as a gate sequence: { sequences: [{ q, gates, value?, untouched? }],
//              text } for applying one of those sequences to its qubit (value: it must end in that
//              state; untouched: nothing measured in between)
//   noLuck     true: the no-luck star is for solving with no outcome left to chance
// `prep` lists gates the floor applies before play (a pair that starts entangled).
// `torchOff: true` starts the floor with the flashlight switched off.
// To add a floor, append an object here. Dialogue lives in story.js.
// Bonus levels (BONUS_LEVELS, below) take the same fields; they are reached only from
// "Skip to floor" and do not count towards the climb.

export const WORLD = { w: 960, h: 540 };
export const PLATFORM_H = 14;
export const LIVES_PER_FLOOR = 3;

// Text as HTML, with "R_y" written R with a subscript y.
export function richHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/R_y|\bRY\b/g, 'R<sub>y</sub>');
}

// A gate's symbol as HTML: the Y rotation is written R with a subscript y.
export function gateSymbolHtml(symbol) {
  return symbol === 'RY' ? 'R<sub>y</sub>' : String(symbol).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const GATE_INFO = {
  i: {
    symbol: 'I',
    name: 'Identity',
    text: 'Does nothing to the state. Applied to a shuttle platform, it just sends it on its way.',
  },
  h: {
    symbol: 'H',
    name: 'Hadamard',
    text: 'Turns a definite state into a 50/50 superposition. Applied twice with no look in between, it cancels out.',
  },
  x: { symbol: 'X', name: 'Flip', text: 'Swaps state 0 and state 1, with certainty. Lowered becomes raised, raised becomes lowered.' },
  z: {
    symbol: 'Z',
    name: 'Phase flip',
    text: 'Flips the hidden phase. The odds do not move; only a later H shows the difference.',
  },
  cx: {
    symbol: 'CX',
    name: 'Controlled flip',
    text: 'Flips the target only when the control is in state 1. A control in superposition leaves the two entangled.',
  },
  swap: {
    symbol: 'SWAP',
    name: 'Swap',
    text: 'Exchanges the states of two qubits. Here the two platforms trade places, so a state really travels across the room.',
  },
  ry: {
    symbol: 'RY',
    name: 'Y rotation',
    text: 'Turns the state part of the way round, 0 towards + towards 1. A quarter turn (π/2) is the same step a cavity takes in a quarter of its cycle.',
  },
  entangle: {
    symbol: 'ENTANGLE',
    name: 'Entangle',
    text: 'H on the first qubit, then CX from it to the second: the two end up entangled, always agreeing.',
  },
  disentangle: {
    symbol: 'DISENTANGLE',
    name: 'Disentangle',
    text: 'CX from the first qubit to the second, then H on the first: undoes an ENTANGLE. On two canisters each entangled with someone else, it links those two instead.',
  },
  cz: {
    symbol: 'CZ',
    name: 'Controlled Z',
    text: 'Applies Z to one qubit when the other is in state 1: a phase flip that only H makes visible. It works the same both ways round.',
  },
  measure: {
    symbol: 'M',
    name: 'Measure',
    text: 'The machine reads these qubits. Each collapses to an ordinary bit, 0 or 1.',
  },
};

export const LEVELS = [
  {
    id: 'superposition',
    name: 'Superposition',
    gates: ['h'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
    ],
    spawn: { x: 40, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'stand', x: 335, y: 340, w: 110, h: 14 },
      { kind: 'ground', x: 640, y: 245, w: 320, h: 295 },
    ],
    platforms: [
      { q: 'A', x: 200, w: 84, y0: 505, y1: 395, need: 1 },
      { q: 'B', x: 500, w: 84, y0: 405, y1: 290, need: 1 },
    ],
    terminals: [
      { id: 'T1', x: 96, y: 440, ops: [{ gate: 'h', q: ['A'] }] },
      { id: 'T2', x: 392, y: 340, ops: [{ gate: 'h', q: ['B'] }] },
    ],
    door: { x: 860, y: 245, key: null, lock: [] },
    shortest: 2,
    goal: 'Reach the EXIT door. Platforms A and B are lowered, and you need both raised.',
    concept:
      'Superposition. H (Hadamard) puts a qubit into an equal mix of state 0 and state 1, so the platform is lowered and raised at once: the dotted outlines. Light is a measurement. Your flashlight forces it to pick one, at random.',
    hints: [
      'Stand at terminal T1 and press Enter to apply H to platform A.',
      'Step away from the terminal, then shine the flashlight (F) on one of the dotted outlines: tilt it with I and K (or aim with the mouse, if that is on in Options). Keep it there: the platform collapses to lowered (0) or raised (1), 50/50.',
      'Did it collapse to lowered? Apply H again and look again. A measurement cannot be undone, only retried.',
    ],
    takeaway:
      'H made a fair quantum coin and looking flipped it. Every retry was a fresh 50/50 with no memory of the last result.',
  },
  {
    id: 'interference',
    name: 'Certainty and Interference',
    gates: ['x', 'h', 'z'],
    qubits: [
      { id: 'A', init: '1', role: 'platform' },
      { id: 'B', init: '+', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
    ],
    spawn: { x: 36, y: 450 },
    solids: [
      { kind: 'ground', x: 0, y: 450, w: 140, h: 90 },
      { kind: 'stand', x: 315, y: 360, w: 100, h: 14 },
      { kind: 'stand', x: 595, y: 265, w: 100, h: 14 },
      { kind: 'ground', x: 868, y: 170, w: 92, h: 370 },
    ],
    platforms: [
      { q: 'A', x: 185, w: 80, y0: 415, y1: 320, need: 0 },
      { q: 'B', x: 465, w: 80, y0: 425, y1: 310, need: 1 },
      { q: 'C', x: 745, w: 80, y0: 330, y1: 215, need: 1 },
    ],
    terminals: [
      { id: 'T1', x: 92, y: 450, ops: [{ gate: 'x', q: ['A'] }] },
      { id: 'T2', x: 366, y: 360, ops: [{ gate: 'h', q: ['B'] }, { gate: 'x', q: ['B'] }] },
      { id: 'T3', x: 646, y: 265, ops: [{ gate: 'h', q: ['C'] }, { gate: 'z', q: ['C'] }] },
    ],
    door: { x: 916, y: 170, key: null, lock: [] },
    deterministic: true, // can be solved with nothing left to chance
    shortest: 6,
    noLuck: true, // H then X on B and H, Z, H on C need no luck at all
    goal: 'Three platforms, three terminals. A is raised out of reach, B is already in superposition, and C has no flip button.',
    concept:
      'X is a certain flip. Z flips a hidden property called phase: the odds stay 50/50, but a later H reveals it. H, then Z, then H adds up to an X. That is interference, and it only works if nobody looks in between.',
    hints: [
      'A is raised out of reach. X at T1 flips it to lowered, with certainty.',
      'B is in superposition already. You can look and gamble, then repair with X. Or apply H first: H undoes H and leaves B in state 0 for certain, then X raises it. H then X, with no look in between, earns the fourth star.',
      'T3 has no X, so build one: H, then Z, then H, all in one visit while your flashlight is down. Together they are a flip gate, and C rises with certainty.',
      'Already gambled on C with a single H? H, Z, H still works from wherever C ended up: it flips lowered to raised and raised to lowered. That earns the fourth star too: guaranteeing either B or C with gates is enough.',
    ],
    takeaway:
      'Z gate alone changed nothing you could see, yet it may affect the outcome. Phase is real, and interference can turn it into certainty.',
  },
  {
    id: 'canister',
    name: 'The Sealed Canister',
    gates: ['h', 'cx'],
    qubits: [
      { id: 'Q', init: '0', role: 'canister' },
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'door' },
    ],
    spawn: { x: 16, y: 450 },
    solids: [
      { kind: 'ground', x: 0, y: 450, w: 200, h: 90 },
      { kind: 'stand', x: 375, y: 345, w: 110, h: 14 },
      { kind: 'ground', x: 665, y: 250, w: 295, h: 290 },
    ],
    platforms: [
      { q: 'A', x: 245, w: 80, y0: 505, y1: 400, need: 1 },
      { q: 'B', x: 535, w: 80, y0: 400, y1: 295, need: 1 },
    ],
    canister: { q: 'Q', x: 62, y: 450 },
    terminals: [
      { id: 'T1', x: 112, y: 450, ops: [{ gate: 'h', q: ['Q'] }] },
      { id: 'Port A', x: 168, y: 450, port: true, ops: [{ gate: 'cx', q: ['Q', 'A'] }] },
      { id: 'Port B', x: 430, y: 345, port: true, ops: [{ gate: 'cx', q: ['Q', 'B'] }] },
      { id: 'Port D', x: 768, y: 250, port: true, ops: [{ gate: 'cx', q: ['Q', 'D'] }] },
    ],
    door: { x: 884, y: 250, key: '1', lock: ['D'] },
    shortest: 4,
    goal: 'The terminals on some platforms are dead, but their canister ports still work. Carry the canister across and set the lock lamp D to match the key.',
    concept:
      'Entanglement. The canister holds one sealed qubit, Q, and no light gets in, so your flashlight cannot read it. CX flips its target only when its control is in state 1. Plug a superposed Q into a platform port and the two become one state: neither is in state 0 or 1 on its own, but they always agree. Look at the platform and you have measured the canister too.',
    hints: [
      'Walk into the canister to pick it up. At terminal T1 apply H to Q, then at Port A apply CX Q to A.',
      'Shine the flashlight on A. If it rises, the canister is in state 1 as well. If it drops, charge Q with H again and repeat.',
      'A canister in state 1 flips whatever it is plugged into. Use Port B on the next ledge, then Port D by the exit, and light the lock panel.',
    ],
    takeaway:
      'You never saw inside the canister. You learned its state by entangling it with a platform you could look at. The canister’s job has a name in quantum computing: it is the control qubit of each CX. It decides whether the target flips, and is left unchanged itself.',
  },
  {
    id: 'low-battery',
    name: 'Low Battery',
    gates: ['h', 'cx'],
    torch: 'low',
    qubits: [
      { id: 'Q', init: '0', role: 'canister' },
      { id: 'A', init: '0', role: 'platform' },
      { id: 'F', init: '0', role: 'platform' },
      { id: 'D1', init: '0', role: 'door' },
      { id: 'D2', init: '0', role: 'door' },
    ],
    spawn: { x: 14, y: 475 },
    solids: [
      { kind: 'ground', x: 0, y: 475, w: 160, h: 65 },
      { kind: 'stand', x: 330, y: 360, w: 90, h: 14 },
      { kind: 'stand', x: 60, y: 295, w: 230, h: 14 },
      { kind: 'stand', x: 480, y: 340, w: 90, h: 14 },
      { kind: 'ground', x: 760, y: 245, w: 200, h: 295 },
    ],
    platforms: [
      { q: 'A', x: 205, w: 80, y0: 525, y1: 420, need: 1 },
      { q: 'F', x: 625, w: 80, y0: 400, y1: 290, need: 1 },
    ],
    canister: { q: 'Q', x: 52, y: 475 },
    battery: { x: 100, y: 295, diesOnArrival: true },
    terminals: [
      { id: 'T1', x: 96, y: 475, ops: [{ gate: 'h', q: ['Q'] }] },
      { id: 'Port A', x: 140, y: 475, port: true, ops: [{ gate: 'cx', q: ['Q', 'A'] }] },
      { id: 'T2', x: 200, y: 295, ops: [{ gate: 'h', q: ['F'] }] },
      { id: 'T3', x: 776, y: 245, ops: [{ gate: 'cx', q: ['Q', 'D1'] }, { gate: 'cx', q: ['F', 'D2'] }] },
    ],
    door: { x: 904, y: 245, key: '11', lock: ['D1', 'D2'] },
    shortest: 5,
    goal: 'Your flashlight is failing. Climb to the battery station at the top left. The terminal beside it drives platform F, far across the room.',
    goalAfterBattery: 'New battery fitted. Terminal T2 on this ledge drives platform F, far across the room: set it, then go and look.',
    concept:
      'A gate works at any distance, but you can only observe what your light reaches. Platform F is set from the far terminal and checked from close by, so every 50/50 that lands wrong costs another trip. The exit key has two lamps now: D1 copies the canister, D2 copies platform F.',
    hints: [
      'As on the last floor: H on Q at T1, CX at Port A, and look at A until it rises. The canister is then in state 1.',
      'Climb up and left to the battery station. At terminal T2 apply H to F, then walk right until your beam reaches F.',
      'F dropped? Go back to T2 for another H. When F is up, cross it to the exit.',
      'At T3: CX Q to D1 and CX F to D2. Both controls are in state 1, so the lock reads 1 1.',
    ],
    takeaway:
      'A gate reaches across the room, but an observation needs your light on the spot. A coin flip you cannot check from where you stand costs a walk every time it lands wrong.',
  },
  {
    id: 'schrodinger',
    name: 'Schrödinger Lab',
    gates: ['x', 'h', 'cx'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'E', init: '0', role: 'platform' },
      { id: 'F', init: '0', role: 'platform' },
      { id: 'Q', init: '0', role: 'canister' },
      { id: 'CAT', init: '0', role: 'box' },
    ],
    prep: [{ gate: 'h', q: ['Q'] }, { gate: 'cx', q: ['Q', 'CAT'] }],
    spawn: { x: 14, y: 475 },
    solids: [
      { kind: 'ground', x: 0, y: 475, w: 150, h: 65 },
      { kind: 'stand', x: 320, y: 420, w: 100, h: 14 },
      { kind: 'stand', x: 465, y: 415, w: 80, h: 14 },
      { kind: 'ground', x: 590, y: 370, w: 370, h: 170 },
      { kind: 'stand', x: 485, y: 305, w: 100, h: 14 },
      { kind: 'stand', x: 80, y: 195, w: 120, h: 14 },
    ],
    platforms: [
      { q: 'A', x: 195, w: 80, y0: 525, y1: 435, need: 1 },
      { q: 'E', x: 345, w: 80, y0: 330, y1: 250, need: 1, half: 'right' },
      { q: 'F', x: 260, w: 80, y0: 330, y1: 250, need: 1, half: 'left' },
    ],
    canister: { q: 'Q', x: 140, y: 195 },
    terminals: [
      { id: 'T1', x: 112, y: 475, ops: [{ gate: 'x', q: ['A'] }] },
      { id: 'T2', x: 535, y: 305, ops: [{ gate: 'h', q: ['E'] }, { gate: 'cx', q: ['E', 'F'] }] },
      { id: 'Box port', x: 846, y: 370, port: true, box: true, ops: [{ gate: 'cx', q: ['Q', 'CAT'] }, { gate: 'cx', q: ['CAT', 'Q'] }] },
    ],
    npcs: [{ id: 'professor', kind: 'professor', name: 'Professor', x: 792, y: 370 }],
    decor: [
      { type: 'sign', x: 16, y: 292, lines: ['SCHRÖDINGER', 'LAB'] },
      { type: 'candle', x: 62, y: 372 },
      { type: 'candle', x: 822, y: 268, drop: 46, reach: 132 },
    ],
    door: { x: 916, y: 370, key: null, lock: [], item: true },
    shortest: 4,
    goal: 'Reach the Professor at the exit. Then fetch the canister from the top of the room and bring it back to his box.',
    concept:
      'The atom in the box is entangled with the qubit in the canister: together they are "both intact" and "both decayed" at once, so the cat is 50/50. Nothing done to the canister alone can change the odds inside the box. Bring the two together and one CX undoes the entanglement, leaving the atom certainly intact. The broken bridge on the way is two qubits, and it only holds when both halves are in state 1.',
    hints: [
      'X at T1 raises A with certainty. Cross to the Professor and press Enter to talk to him.',
      'From his ledge jump up and left to terminal T2. Only half E has an H; half F can only follow it through CX E to F. Look at E until it is raised and then CX copies it. Or apply H and CX before looking: the halves are entangled, and one look gives both raised or both lowered.',
      'Cross the bridge, walk into the canister to take it, and carry it back down to the box.',
      'At the box port apply CX Q to CAT. In the branch where the canister is in state 1, the atom is flipped back to intact. Then talk to the Professor.',
    ],
    takeaway:
      'While the box stayed shut, the entanglement could still be undone. Opening it first would have settled the cat’s fate at random.',
  },
  {
    id: 'teleport',
    name: 'Alice and Bob',
    gates: ['x', 'z', 'h', 'cx', 'measure'],
    qubits: [
      { id: 'P', init: '0', role: 'platform' },
      { id: 'Q', init: '0', role: 'canister' },
      { id: 'B', init: '0', role: 'sealed' },
      { id: 'M', init: '0', role: 'sealed' },
      { id: 'L', init: '0', role: 'door' },
    ],
    prep: [{ gate: 'h', q: ['M'] }, { gate: 'cx', q: ['M', 'L'] }],
    rooms: [
      {
        id: 'bob',
        name: 'Bob’s room',
        spawn: { x: 14, y: 450 },
        solids: [
          { kind: 'ground', x: 0, y: 450, w: 300, h: 90 },
          { kind: 'stand', x: 470, y: 340, w: 140, h: 14 },
          { kind: 'ground', x: 665, y: 295, w: 295, h: 245 },
        ],
        platforms: [{ q: 'P', x: 345, w: 80, y0: 500, y1: 395, need: 1 }],
        canister: { q: 'Q', x: 214, y: 450 },
        terminals: [
          {
            id: 'T1',
            x: 142,
            y: 450,
            sealed: 'B',
            ops: [{ gate: 'h', q: ['Q'] }, { gate: 'cx', q: ['Q', 'B'] }, { gate: 'x', q: ['B'] }, { gate: 'z', q: ['B'] }],
          },
          { id: 'T2', x: 268, y: 450, ops: [{ gate: 'h', q: ['P'] }] },
        ],
        npcs: [{ id: 'bob', kind: 'bob', name: 'Bob', x: 78, y: 450 }],
        portals: [{ x: 540, y: 340, label: 'TO ALICE', to: 'alice', arrive: { x: 150, y: 430 } }],
        decor: [
          { type: 'sign', x: 16, y: 286, lines: ['ALICE AND', 'BOB’S LAB'] },
          { type: 'candle', x: 96, y: 350 },
        ],
        door: {
          x: 895,
          y: 295,
          key: '00',
          lock: ['B', 'L'],
          check: [{ gate: 'cx', q: ['B', 'L'] }, { gate: 'h', q: ['B'] }],
          reprep: true,
          byHand: true,
        },
      },
      {
        id: 'alice',
        name: 'Alice’s room',
        spawn: { x: 150, y: 430 },
        solids: [{ kind: 'ground', x: 0, y: 430, w: 960, h: 110 }],
        platforms: [],
        terminals: [
          {
            id: 'T3',
            x: 520,
            y: 430,
            sealed: 'M',
            ops: [{ gate: 'cx', q: ['M', 'Q'] }, { gate: 'h', q: ['M'] }, { gate: 'measure', q: ['M', 'Q'] }],
          },
        ],
        npcs: [{ id: 'alice', kind: 'alice', name: 'Alice', x: 420, y: 430 }],
        portals: [{ x: 90, y: 430, label: 'TO BOB', to: 'bob', arrive: { x: 580, y: 340 } }],
        decor: [{ type: 'teleporter', x: 600, y: 430 }],
      },
    ],
    shortest: 5,
    goal: 'The exit key is a qubit shut in Alice’s teleporter next door. Teleport it into Bob’s receiver, then try the exit.',
    concept:
      'Teleportation. Alice cannot copy her key qubit M or carry it out, but she can send its state if she and Bob share an entangled pair. She entangles M with her half of the pair and measures both. That destroys M and prints two ordinary bits. Bob’s half now holds the key, scrambled in one of four ways, and the two bits tell him which fix to apply. Until those two bits reach Bob his qubit is useless, so teleportation is never faster than an ordinary message.',
    hints: [
      'Talk to Bob. Take the canister, and at his terminal T1 apply H to Q, then CX Q to B. The canister and Bob’s receiver are now an entangled pair.',
      'Terminal T2 can only put platform P into superposition. Apply H, then shine your flashlight on P until it collapses to raised: this is the step Bob cannot do without a light. Carry the canister up through the door marked TO ALICE.',
      'At Alice’s teleporter: CX M to Q, then H on M, then Measure. Her note shows the two bits.',
      'Back at Bob’s terminal: apply X to B if the note shows Q in state 1, and Z to B if it shows M in state 1. If both are in state 1, apply both; if both are in state 0, apply neither. Then press Enter at the exit lock.',
    ],
    takeaway:
      'The key never crossed the room. Its state was rebuilt in Bob’s receiver from an entangled pair and two ordinary bits, and Alice’s original was destroyed along the way.',
  },
  {
    id: 'lights-out',
    name: 'Lights Out',
    gates: ['x', 'z', 'h', 'cx'],
    torch: 'dead',
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '+', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'platform' },
      { id: 'E', init: '-', role: 'platform' },
      { id: 'L1', init: '0', role: 'door' },
      { id: 'L2', init: '0', role: 'door' },
      { id: 'L3', init: '0', role: 'door' },
    ],
    prep: [{ gate: 'h', q: ['C'] }, { gate: 'cx', q: ['C', 'D'] }],
    spawn: { x: 14, y: 495 },
    solids: [
      { kind: 'ground', x: 0, y: 495, w: 200, h: 45 },
      { kind: 'stand', x: 375, y: 385, w: 110, h: 14 },
      { kind: 'stand', x: 665, y: 275, w: 110, h: 14 },
      { kind: 'stand', x: 30, y: 110, w: 410, h: 14 },
    ],
    platforms: [
      { q: 'A', x: 245, w: 80, y0: 522, y1: 440, need: 1 },
      { q: 'B', x: 535, w: 80, y0: 435, y1: 330, need: 1 },
      { q: 'C', x: 825, w: 80, y0: 325, y1: 220, need: 1 },
      { q: 'D', x: 690, w: 80, y0: 165, y1: 60, need: 0 },
      { q: 'E', x: 520, w: 100, y0: 240, y1: 118, need: 1 },
    ],
    terminals: [
      { id: 'T1', x: 130, y: 495, ops: [{ gate: 'h', q: ['A'] }, { gate: 'z', q: ['A'] }] },
      { id: 'T2', x: 430, y: 385, ops: [{ gate: 'h', q: ['B'] }, { gate: 'x', q: ['B'] }, { gate: 'h', q: ['E'] }, { gate: 'z', q: ['E'] }] },
      { id: 'T3', x: 720, y: 275, ops: [{ gate: 'cx', q: ['C', 'D'] }, { gate: 'h', q: ['C'] }, { gate: 'x', q: ['C'] }] },
      { id: 'T4', x: 372, y: 110, ops: [{ gate: 'cx', q: ['A', 'L1'] }, { gate: 'cx', q: ['B', 'L2'] }, { gate: 'cx', q: ['C', 'L3'] }] },
    ],
    door: { x: 170, y: 110, key: '101', lock: ['L1', 'L2', 'L3'] },
    decor: [{ type: 'plate', x: 236, y: 56, text: 'TO TERRACE' }],
    windows: { y: 236, xs: [80, 270, 460] },
    deterministic: true, // can be solved with nothing left to chance
    shortest: 11,
    goal: 'No flashlight, so no observing. Put every platform exactly where you need it with gates alone, then set the three-lamp key.',
    concept:
      'Without light you cannot look and retry, and a platform in superposition cannot hold you: jump at one and you fall straight through. Only gates with a certain result will do. H, Z, H is a certain flip. H undoes H. |+⟩ and |−⟩ have the same 50/50 odds but opposite phase, and H tells them apart. The right CX pulls two entangled qubits apart again.',
    hints: [
      'T1 has no X: H, Z, H raises A for certain.',
      'T2 drives both platforms to its right. B starts in |+⟩: H puts it in state 0 for certain, then X raises it. E starts in |−⟩, the same odds with the opposite phase: a single H raises it for certain.',
      'C is entangled with D, and you need C raised and D lowered. At T3: CX C to D separates them and leaves D in state 0. Then H on C puts it in state 0 for certain, and X raises it.',
      'From C jump left onto D, then onto E, then onto the long ledge with the exit.',
      'At T4 copy A into L1 and C into L3, leave L2 alone, then press Enter at the lock.',
    ],
    takeaway:
      'You crossed the floor without a single observation, because the circuit told you where everything was. A good quantum circuit works the same way: the gates are arranged so the answer is certain before anyone looks.',
  },
];

// The epilogue: the roof, reached through the last exit. No qubits up here.
export const TERRACE = {
  id: 'terrace',
  name: 'The Terrace',
  tag: 'Epilogue',
  outdoor: true,
  torch: 'dead',
  gates: [],
  qubits: [],
  hints: [],
  spawn: { x: 176, y: 330 },
  solids: [{ kind: 'ground', x: 0, y: 330, w: 880, h: 210 }],
  platforms: [],
  terminals: [],
  scene: {
    door: { x: 112, y: 330 },
    generator: { x: 772, y: 330 },
    lamps: [250, 450, 650],
    edge: 880,
    line: { alice: 292, bob: 338, professor: 392, cat: 458 },
  },
  goal: 'You are on the roof. The generator is at the far end of the terrace: crank it to bring the power back.',
  concept: 'No qubits up here. Just the moon, a generator, and a building waiting for its lights.',
  takeaway: '',
};

// Bonus level 7, after the others: the roof again, but this time the cat jumped back into
// the box, and the radiation made it a giant, floating in a mist behind the skyline. The
// fight itself (paws, smashed terminals, the mist the flashlight parts) is in game.js and
// render.js; `beast` holds its numbers.
// Story mode's finale (played after its last level, listed last in story mode), though it is
// built and numbered with the bonus levels.
export const BEAST = {
  id: 'beast',
  name: 'The Beast on the Roof',
  tag: 'Final Level',
  title: ['FINAL LEVEL', 'THE BEAST ON THE ROOF'],
  story: true,
  final: true,
  beast: {
    head: { x: 480, y: 178 }, // where the head sits once risen, behind the skyline
    face: { x: 405, y: 118, w: 150, h: 120 }, // its face, where the exposure ring shows
    // What the flashlight has to rest on to see the cat: the head and the mist below it down to
    // the roof, so a beam held level along the roof (no aiming up, no jumping) finds it.
    sight: { x: 400, y: 110, w: 160, h: 215 },
    pawW: 54, // three players wide
    top: 64, // a raised paw's underside
    wreck: 10, // seconds a smashed terminal takes to come back
    sureStar: 'Deterministically made the cat cute', // an extra star: eight RY turns in a row, no look
  },
  torchOff: true,
  gates: ['ry'],
  qubits: [{ id: 'CAT', init: '1', role: 'beast' }],
  spawn: { x: 176, y: 330 }, // where the terrace starts too
  solids: [{ kind: 'ground', x: 0, y: 330, w: 880, h: 210 }],
  platforms: [],
  // quick: Enter (or 1) applies the gate at once, with no terminal screen (there is no time).
  terminals: [
    { id: 'T1', x: 236, y: 330, quick: true, ops: [{ gate: 'ry', q: ['CAT'], angle: Math.PI / 8 }] },
    { id: 'T2', x: 700, y: 330, quick: true, ops: [{ gate: 'ry', q: ['CAT'], angle: Math.PI / 8 }] },
  ],
  scene: TERRACE.scene,
  // Beside the stair door: the Professor on the intercom. Called before the generator is cranked,
  // he says `before`; in the fight (he went over the edge), one line per call, in turn
  // (`sequence`), in a bubble low on the screen, clear of the fight (`low`).
  intercoms: [
    {
      id: 'I1',
      x: 150,
      y: 330,
      sequence: true,
      low: true,
      before: ['You made it! Turn the crank on the generator to bring power back.'], // called before the generator is cranked
      lines: [
        'Egads, the cat was measured in the state MONSTER! If a quantum evolution did this, maybe another can undo it?',
        'The terminals apply rotations to the cat’s state. Eight should fix it, or use the flashlight to see what it collapses to.',
        'I’m fine by the way, landed on an awning, really convenient. Please save my cat!',
      ],
    },
  ],
  deterministic: true, // can be solved with nothing left to chance
  shortest: 8,
  firstStar: 'Tamed the beast',
  goal: 'The cat jumped back into the box, and the radiation turned it into a monster: state 1. Now it hides in a mist that only your flashlight parts. Turn it back to cute, state 0: each terminal turns it a little way with R_y(\u03c0/8), and each time the cat smashes that terminal. Dodge the paws.',
  concept:
    'The mutation was coherent: a rotation, not a mess, so a rotation can undo it. R_y(\u03c0/8) turns the cat an eighth of the way from monster (1) to cute (0); eight of them, with nobody looking, make it certainly cute. In the mist you cannot see which it is. Your flashlight on its face is a measurement: it shows a cute cat with the chance the panel gives, and otherwise a monster again.',
  hints: [
    'Press 1 (or Enter) at a terminal to turn the cat with R_y(\u03c0/8), then run at once: the cat brings a paw straight down on that terminal. It comes back after 10 seconds.',
    'A raised paw follows you, then stops for a moment before it drops straight down: move as soon as it stops. A paw that comes down at one end of the roof is about to sweep along it: jump over it.',
    'Eight turns make the cat certainly cute (0). Looking earlier is a gamble: after four turns it is 50/50, and a monster result starts the count again. The mist hides the cat until you look, so keep the flashlight off its face until you choose to.',
  ],
  takeaway:
    'The radiation rotated the cat into a monster, and eight small rotations rotated it back: what one unitary does, another can undo. Looking early was a gamble with exactly the odds sin\u00b2 of half the angle turned.',
};

// Story mode: the version of the game being built, listed after the bonus levels. Story levels
// unlock in order (Level 0 is always open; the code QUBIT in Options opens them all). They add:
//   story      true
//   title      the level's name in block letters over the screen until the player first moves
//   lit        the room starts with its lights on (no darkness until a blackout)
//   flashlight { x, y }: the flashlight, lying on the floor (with torch: 'none'); walking over picks it up
//   events     the Professor's answers to what happens: see the story level that uses them
//   intercoms  { id, x, y, lines, zone?, then?, image? }: a speaker box on the wall at x, over the
//              surface at y. Near it, H (or Enter right in front) calls the Professor, who says
//              `lines`, one radio bubble each. Put it just before a terminal, on the side the player
//              walks in from (usually the left; the right on the lobby's landing), within 50 px on
//              its surface, so players meet it first; H then also calls him from anywhere the
//              terminal can be used. With Automatic Hints on (Options) he also speaks by himself the
//              first time the player is in `zone` ([x0, x1] on that surface; within 60 px of the box
//              if not given); otherwise only when called. then: { at, lines }: from when the player
//              first stands at terminal `at`, this intercom says `lines` (with Automatic Hints on, he
//              says it then, cutting off what he was saying). image: 'phase-dials' shows two phase
//              dials, + and -, in the bubble.
//   blackout   { from, lines }: when the exit unlocks (it opens at once), the building shakes,
//              cables fall, the lights go out, and intercom `from` says `lines`.
export const STORY_LEVELS = [
  {
    id: 'lobby',
    name: 'The Lobby',
    tag: 'Level 0',
    title: ['LEVEL ZERO', 'THE LOBBY'],
    story: true,
    lit: true,
    torch: 'none', // no flashlight yet: F does nothing
    lamps: [300, 500, 680, 860], // ceiling lamps, lit until the blackout tears them down
    gates: ['x', 'swap'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'door' },
    ],
    spawn: { x: 16, y: 470 },
    solids: [
      { kind: 'ground', x: 0, y: 470, w: 960, h: 70 }, // the lobby floor: a missed jump lands here
      { kind: 'stand', x: 716, y: 170, w: 244, h: 14 }, // the landing by the stair door, top right
      { kind: 'stand', x: 300, y: 320, w: 150, h: 14 }, // the high platform, with T2
    ],
    platforms: [
      { q: 'A', x: 200, w: 80, y0: 452, y1: 390, need: 1 },
      // The way to the stairs: B lowered (a step up from the high platform), then C raised, then the
      // landing. B and C are level, at the same two heights: lowered is a 20 px step up from the high
      // platform, raised 110 px above it (out of reach: a jump rises about 101) but only 90 above
      // lowered. B's raised slot is 170 px short of the landing (too far: about 145 at that height),
      // C's only 30. So the only way on is B lowered, then C raised. Both start lowered, and T2 has
      // only X on B and SWAP: X on B, then SWAP, gives B 0 and C 1. Every other combination strands
      // the player, including a jump from the high platform straight to C.
      { q: 'B', x: 470, w: 80, y0: 300, y1: 210, need: 0 }, // next to the high platform
      { q: 'C', x: 610, w: 80, y0: 300, y1: 210, need: 1 }, // next to the landing
    ],
    terminals: [
      { id: 'T1', x: 150, y: 470, ops: [{ gate: 'x', q: ['A'] }] },
      { id: 'T2', x: 395, y: 320, ops: [{ gate: 'x', q: ['B'] }, { gate: 'swap', q: ['B', 'C'] }] },
      { id: 'T3', x: 790, y: 170, ops: [{ gate: 'x', q: ['D'] }] },
    ],
    intercoms: [
      {
        id: 'I1',
        x: 100,
        y: 470,
        zone: [0, 300],
        lines: ["Thank heavens you're here! We're almost ready for the experiment, please make your way to the stairs. You'll need to use the terminals to flip some platforms to get here."],
        // At T1, the Professor moves on to how to use it (and H at this box says so from then on).
        then: { at: 'T1', lines: ["Use the terminal to flip the platform's state with an X gate. Stand in front of it and press 1 or Enter to apply the gate."] },
      },
      { id: 'I2', x: 350, y: 320, zone: [300, 450], lines: ['Oh dear, that is a long jump. Use the terminal to flip the nearest platform, then try swapping them. You can select different operations with the number keys or by clicking at the terminal.'] },
      { id: 'I3', x: 745, y: 170, zone: [716, 960], lines: ['Looks like it is locked, perhaps if you use the terminal to change the code to "1" it will open?'] },
    ],
    blackout: {
      from: 'I3',
      lines: ["What was that!?! You better hurry up as fast as you can, we need to turn on the power to fix this mess. There's a generator on the roof. If you need any help, press H to call me on the intercom."],
    },
    door: { x: 925, y: 170, key: '1', lock: ['D'] },
    decor: [
      { type: 'entrance', x: 24, y: 470 },
      { type: 'sign', x: 852, y: 60, lines: ['STAIRS'] },
    ],
    shortest: 4, // X on A; X on B and SWAP; X on the lock lamp
    luckFree: true, // nothing here is random: the fewest-gates star needs no "no luck"
    deterministic: true,
    goal: 'Make your way to the stairs at the top right.',
    concept:
      'X flips a qubit with certainty: a lowered platform rises. SWAP exchanges two qubits, so the platforms trade places. A lock reads its lamps: set them to match the key and it opens.',
    hints: [],
    takeaway: 'X flipped a platform, then an X and a SWAP set two platforms the way round you needed, and an X on the lock lamp set the key. Then the lights went out.',
  },
  {
    // Started from floor 1 (Superposition): the same idea, with the flashlight found on the floor
    // and the Professor on the intercoms.
    id: 'story-superposition',
    name: 'Superposition',
    tag: 'Level 1',
    title: ['LEVEL ONE', 'SUPERPOSITION'],
    story: true,
    torch: 'none', // until the player picks it up
    gates: ['h'],
    qubits: [
      { id: 'A', init: '+', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '1', role: 'platform' },
    ],
    spawn: { x: 16, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 170, h: 100 },
      { kind: 'ground', x: 170, y: 530, w: 160, h: 10 }, // the only floor: under A, for another try
      { kind: 'stand', x: 330, y: 340, w: 100, h: 14 },
      { kind: 'stand', x: 600, y: 245, w: 100, h: 14 },
      { kind: 'ground', x: 870, y: 215, w: 90, h: 325 },
    ],
    platforms: [
      { q: 'A', x: 215, w: 80, y0: 505, y1: 395, need: 1 },
      { q: 'B', x: 475, w: 80, y0: 405, y1: 290, need: 1 },
      { q: 'C', x: 745, w: 80, y0: 265, y1: 130, need: 0 }, // raised, it is out of reach
    ],
    flashlight: { x: 85, y: 440 }, // lying on the floor in front of the player
    terminals: [
      { id: 'T1', x: 140, y: 440, ops: [{ gate: 'h', q: ['A'] }] },
      { id: 'T2', x: 375, y: 340, ops: [{ gate: 'h', q: ['B'] }] },
      { id: 'T3', x: 640, y: 245, ops: [{ gate: 'h', q: ['C'] }] },
    ],
    intercoms: [
      {
        id: 'I1',
        x: 58,
        y: 440,
        zone: [0, 170],
        lines: ['Uh-oh, these platforms are in a quantum superposition. Take the flashlight to measure them and collapse to one state or the other.'],
      },
      { id: 'I2', x: 340, y: 340, lines: ["There's no way to jump across in this state, and it seems we've misplaced the floor. Try putting it into a superposition with the terminal and using your flashlight!"] },
      { id: 'I3', x: 605, y: 245, lines: ['This platform is too high. Do you think the Hadamard gate works on the higher state too?'] },
    ],
    // The Professor answers what happens: `on` 'flashlight' (picked up) or 'collapse' (qubit q
    // measured, found `value`); he speaks through `from`, and `sets` becomes that intercom's message.
    events: [
      {
        on: 'flashlight',
        from: 'I1',
        lines: ['Perfect! Press F to turn on the flashlight. That platform there is in a quantum superposition, by observing it with the flashlight, you can collapse the state.'],
        sets: ['Perfect! Press F to turn on the flashlight. That platform there is in a quantum superposition, by observing it with the flashlight, you can collapse the state.'],
      },
      { on: 'collapse', q: 'A', value: 1, from: 'I1', lines: ['That was lucky!'] },
      {
        on: 'collapse',
        q: 'A',
        value: 0,
        from: 'I1',
        lines: ['Bad luck! Use the terminal to put it back into a superposition state and try again.'],
        sets: ['Use the terminal to apply a Hadamard (H) gate. This operation puts the platform into a superposition of the higher and lower states. Then try your flashlight!'],
      },
    ],
    door: { x: 925, y: 215, key: null, lock: [] },
    decor: [{ type: 'entrance', x: 24, y: 440 }, { type: 'sign', x: 862, y: 92, lines: ['STAIRS'] }],
    shortest: 2,
    goal: 'Cross the three platforms to the stairs.',
    concept:
      'Superposition. H (Hadamard) puts a qubit into an equal mix of state 0 and state 1, so the platform is lowered and raised at once: the dotted outlines. Light is a measurement. Your flashlight forces it to pick one, at random. H works on a raised platform too.',
    hints: [],
    takeaway: 'H made each platform a 50/50 superposition, from lowered or from raised, and the flashlight made it pick one, at random: a measurement cannot be undone, only retried.',
  },
  {
    // Measurement: collapse, by a light as well as the flashlight, and SWAP to move a 1 that
    // only H and a look can make (the SWAP Shuffle bonus level, with H instead of X). Luck is
    // part of it: the stars are the exit and no falls.
    id: 'story-measurement',
    name: 'Measurement',
    tag: 'Level 2',
    title: ['LEVEL TWO', 'MEASUREMENT'],
    story: true,
    gates: ['h', 'swap'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'platform' },
    ],
    spawn: { x: 16, y: 440 },
    decor: [{ type: 'entrance', x: 24, y: 440 }], // the door you came in by (it stays shut)
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'stand', x: 290, y: 330, w: 140, h: 14 }, // T2's ledge
      { kind: 'ground', x: 840, y: 160, w: 120, h: 380 }, // the exit
    ],
    platforms: [
      // A starts 0 and must be raised: H, and the emergency light overhead measures it (or the
      // flashlight does), until it comes up 1. Raised, T2's ledge is a 55 px step up; lowered, a
      // 60 px step back up to the floor.
      { q: 'A', x: 175, w: 85, y0: 500, y1: 385, need: 1 },
      // B, C and D start 0 0 0 and must read 0 1 1. Lowered B is a step down from the ledge (raised,
      // 115 up: out of reach); raised C is 65 up from lowered B, raised D 65 up from raised C, and the
      // exit 55 up from raised D. Lowered C or D leaves the next one out of reach, and raised C is
      // 150 px from the ledge (too far). T2 has H on B and the two SWAPs: make a 1 on B (H and a
      // look, until it comes up 1), pass it down the line, and again.
      { q: 'B', x: 450, w: 80, y0: 345, y1: 215, need: 0 },
      { q: 'C', x: 580, w: 80, y0: 420, y1: 280, need: 1 },
      { q: 'D', x: 710, w: 80, y0: 360, y1: 215, need: 1 },
    ],
    // An emergency light right over A, and only A: it measures a superposition 2 s in.
    lights: [{ x: 217, y: 110, angle: Math.PI / 2, spread: 0.18, range: 420, kind: 'normal', dwell: 2 }],
    terminals: [
      { id: 'T1', x: 112, y: 440, ops: [{ gate: 'h', q: ['A'] }] },
      { id: 'T2', x: 405, y: 330, ops: [{ gate: 'h', q: ['B'] }, { gate: 'swap', q: ['B', 'C'] }, { gate: 'swap', q: ['C', 'D'] }] },
    ],
    intercoms: [
      { id: 'I1', x: 58, y: 440, zone: [0, 150], lines: ['Looks like some of the emergency lights are on here. Those might collapse a superposition too.'] },
      {
        id: 'I2',
        x: 310,
        y: 330,
        zone: [290, 430],
        lines: ['You’ll need to raise some of these platforms, but you don’t have any X gates available. Maybe your flashlight and a shuffle can help?'],
      },
    ],
    door: { x: 905, y: 160, key: null, lock: [] },
    shortest: 0, // luck decides how many tries: the stars are the exit and no falls
    goal: 'Raise A, then set B, C and D to 0 1 1 to reach the exit.',
    concept:
      'Measurement. Any light on a superposition measures it, not just your flashlight: the emergency light over A collapses it by itself. With only H, the way to make a 1 is H and a look, retried until it comes up 1; SWAP then moves that 1 along the line without copying it.',
    hints: [],
    takeaway: 'A light measured A as surely as your flashlight would. H and a look made each 1 (with luck), and SWAP passed it down the line: two 1s for 0 1 1.',
  },
  {
    // Built from floor 2 (Certainty and Interference): phase, and the Z gate.
    id: 'story-phase',
    name: 'Phase',
    tag: 'Level 3',
    title: ['LEVEL THREE', 'PHASE'],
    story: true,
    gates: ['h', 'x', 'z'],
    qubits: [
      { id: 'A', init: '+', role: 'platform' },
      { id: 'B', init: '-', role: 'platform' },
      { id: 'C', init: '+', role: 'platform' },
      { id: 'D', init: '0', role: 'platform' },
    ],
    spawn: { x: 16, y: 440 },
    decor: [{ type: 'entrance', x: 24, y: 440 }], // the door you came in by (it stays shut)
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 130, h: 100 },
      { kind: 'stand', x: 378, y: 330, w: 85, h: 14 },
      { kind: 'stand', x: 607, y: 230, w: 85, h: 14 },
      { kind: 'ground', x: 836, y: 135, w: 124, h: 405 },
    ],
    platforms: [
      // A and B must end up |01⟩: A lowered, B raised. H takes |+⟩ to 0 and |-⟩ to 1.
      { q: 'A', x: 170, w: 64, y0: 425, y1: 315, need: 0 },
      { q: 'B', x: 274, w: 64, y0: 495, y1: 380, need: 1 },
      // C starts |+⟩: H then X raises it.
      { q: 'C', x: 503, w: 64, y0: 400, y1: 280, need: 1 },
      // D starts 0, with only H and Z: H, Z, H is an X.
      { q: 'D', x: 732, w: 64, y0: 300, y1: 180, need: 1 },
    ],
    terminals: [
      { id: 'T1', x: 88, y: 440, ops: [{ gate: 'h', q: ['A'] }, { gate: 'h', q: ['B'] }] },
      { id: 'T2', x: 435, y: 330, ops: [{ gate: 'h', q: ['C'] }, { gate: 'x', q: ['C'] }] },
      { id: 'T3', x: 664, y: 230, ops: [{ gate: 'h', q: ['D'] }, { gate: 'z', q: ['D'] }] },
    ],
    intercoms: [
      {
        id: 'I1',
        x: 58,
        y: 440,
        zone: [0, 130],
        lines: ['These two qubits are both in superposition, but something seems a little different about them. Try using the terminal to see what the Hadamard does to each.'],
      },
      {
        id: 'I2',
        x: 393,
        y: 330,
        zone: [378, 463],
        lines: ['We have an X and a Hadamard here, and need to raise the platform. Maybe if we get it out of the superposition state, the X gate can do the rest?'],
      },
      {
        id: 'I3',
        x: 622,
        y: 230,
        zone: [607, 692],
        lines: ["The Z gate doesn't seem to do much, but changes something about the superposition. Maybe it changes how it reacts to the Hadamard?"],
      },
      {
        id: 'I4',
        x: 856,
        y: 135,
        zone: [836, 960],
        image: 'phase-dials', // the bubble shows two phase dials, + and -
        lines: ['Great job! There are many possible superposition states that have a different phase. Keep an eye on the dials representing the phase.'],
      },
    ],
    door: { x: 925, y: 135, key: null, lock: [] },
    deterministic: true, // H, H; H, X; H, Z, H: nothing need be left to chance
    shortest: 0, // no fewest-gates star: the stars are the exit, no falls, and no luck
    noLuck: true,
    goal: 'Cross the three areas to the stairs.',
    concept:
      'Phase. |+⟩ and |-⟩ look the same, 50/50, but H turns |+⟩ into 0 and |-⟩ into 1. Z flips the phase (|+⟩ to |-⟩) without changing the odds, so H, then Z, then H adds up to an X.',
    hints: [],
    takeaway: 'Two superpositions with the same odds can differ in phase: H shows the difference. Z changes only the phase, so H, Z, H flips a platform with certainty.',
  },
  {
    // Rotation: the R_y gate (written R with a subscript y), a reminder of SWAP, and a light.
    id: 'story-rotation',
    name: 'Rotation',
    tag: 'Level 4',
    title: ['LEVEL FOUR', 'ROTATION'],
    story: true,
    gates: ['ry', 'swap'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'platform' },
    ],
    spawn: { x: 16, y: 480 },
    decor: [{ type: 'entrance', x: 24, y: 480 }], // the door you came in by (it stays shut)
    solids: [
      { kind: 'ground', x: 0, y: 480, w: 140, h: 60 },
      { kind: 'stand', x: 270, y: 340, w: 140, h: 14 }, // T2's platform
      { kind: 'stand', x: 680, y: 215, w: 90, h: 14 }, // T3's platform
      { kind: 'ground', x: 905, y: 125, w: 55, h: 415 }, // the stairs
    ],
    platforms: [
      // A: eight R_y(π/8) turns take it from 0 to 1, with certainty.
      { q: 'A', x: 165, w: 80, y0: 500, y1: 400, need: 1 },
      // B and C start |00⟩ and must be |01⟩, and sit level, at the same two heights: lowered a
      // 20 px step up from T2's platform, raised 60 above that (80 above T2's platform, still in
      // reach). Way on: B lowered, then C raised, then T3's platform (45 up). T2 has R_y on B and
      // SWAP: eight R_y on B, then SWAP. B raised is in reach from T2's platform too, but no use
      // on its own (T3's platform is 160 px away from it) and C lowered is 105 below T3's platform
      // (out of reach): ride raised B across in the SWAP instead, for the Qubit Rider star.
      { q: 'B', x: 430, w: 90, y0: 320, y1: 260, need: 0 },
      { q: 'C', x: 555, w: 90, y0: 320, y1: 260, need: 1 },
      // D: under the light, which measures it 5.5 s into any superposition: eight R_y, quickly.
      { q: 'D', x: 800, w: 80, y0: 285, y1: 165, need: 1 },
    ],
    lights: [{ x: 840, y: 40, angle: Math.PI / 2, spread: 0.2, range: 300, kind: 'normal', dwell: 5.5 }],
    terminals: [
      { id: 'T1', x: 92, y: 480, ops: [{ gate: 'ry', q: ['A'], angle: Math.PI / 8 }] },
      { id: 'T2', x: 340, y: 340, ops: [{ gate: 'ry', q: ['B'], angle: Math.PI / 8 }, { gate: 'swap', q: ['B', 'C'] }] },
      { id: 'T3', x: 735, y: 215, ops: [{ gate: 'ry', q: ['D'], angle: Math.PI / 8 }] },
    ],
    intercoms: [
      {
        id: 'I1',
        x: 58,
        y: 480,
        zone: [0, 140],
        lines: ['There’s more than just a 50/50 superposition to worry about. These platforms use the R_y operation, and you’ll need 8 of them if you want to be sure you’ve changed the platform.'],
      },
      {
        id: 'I2',
        x: 290,
        y: 340,
        zone: [270, 410],
        lines: ['You’ll need to change the further platform, but can only use R_y on the closest one. Maybe the SWAP can help here?'],
      },
      {
        id: 'I3',
        x: 690,
        y: 215,
        zone: [680, 770],
        lines: ['This light will collapse the platform, you’ll have to act fast to rotate it to the higher state.'],
      },
    ],
    door: { x: 935, y: 125, key: null, lock: [] },
    deterministic: true, // eight R_y on A; eight on B and SWAP; eight on D, quickly
    shortest: 0, // no fewest-gates star: the stars are the exit, no falls, no luck, and Qubit Rider
    noLuck: true,
    riderStar: true,
    goal: 'Cross the three areas to the stairs.',
    concept:
      'R_y turns a qubit part of the way round, from 0 towards 1, without measuring it. Each R_y(π/8) here is a sixteenth of a full turn, so eight of them take 0 to 1 with certainty. A light watching a superposition measures it, so work fast under one.',
    hints: [],
    takeaway: 'Eight small R_y turns add up to a flip. SWAP moved a state to the platform you could not reach, and the light showed why a qubit should be left unwatched until it is done.',
  },  {
    // The last one-qubit level before the canister and controlled gates. The exit is above the
    // entrance (as on Lights Out): climb right, then come back left along the top. The flashlight
    // starts failing and dies a few steps in, so the first test has to be done without looking: H, Z, H on
    // A (or let the lamp, which hangs from beneath the exit ledge, measure it, and retry). A spare
    // battery waits at the far right. Work in progress: the rest is plain platforming for now, and
    // the intercoms are still to come.
    id: 'story-dark',
    name: 'Alone in the Dark',
    tag: 'Level 5',
    title: ['LEVEL FIVE', 'ALONE IN THE DARK'],
    story: true,
    torch: 'low', // flickering: it gives out a few steps in (battery.diesAt)
    gates: ['h', 'z', 'x', 'swap'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '+', role: 'platform' },
      { id: 'C', init: '+', role: 'platform' },
      { id: 'D', init: '+', role: 'platform' },
      { id: 'E', init: '+', role: 'platform' },
      { id: 'L1', init: '0', role: 'door' },
      { id: 'L2', init: '0', role: 'door' },
      { id: 'L3', init: '0', role: 'door' },
    ],
    spawn: { x: 16, y: 480 },
    solids: [
      { kind: 'ground', x: 0, y: 480, w: 150, h: 60 }, // the entrance
      { kind: 'stand', x: 0, y: 120, w: 430, h: 14 }, // the exit ledge, right above the entrance
      { kind: 'stand', x: 330, y: 340, w: 130, h: 14 }, // T2's platform
      { kind: 'ground', x: 800, y: 170, w: 160, h: 370 }, // the far wall: T3 and the spare battery
    ],
    platforms: [
      // A starts 0 and needs 1, with only H and Z: H, Z, H. Lowered it is no use (20 px below the
      // entrance floor); raised, T2's platform is in reach.
      { q: 'A', x: 190, w: 80, y0: 500, y1: 400, need: 1 },
      // B and C, level with each other, both raised are the way to the far wall: raised B is 90 px
      // up from T2's platform, C level with it (105 px on), and the wall 80 px up and 55 px on from
      // raised C. Lowered, either one leaves the next step out of reach. Both start |+⟩,
      // and T2 has H on B, Z on C and SWAP: Z on C, SWAP, H on B, then the same again (six gates,
      // the fewest). No flashlight needed.
      { q: 'B', x: 480, w: 80, y0: 360, y1: 250, need: 1 },
      { q: 'C', x: 665, w: 80, y0: 360, y1: 250, need: 1 },
      // D and E, level with each other, both starting |+⟩. Lowered D is a 35 px step up from the
      // wall; raised, 135 (out of reach); from raised C, lowered D is 115 up (out of reach too).
      // Lowered E is a 15 px step up to the exit ledge, but E is too far from the wall to reach.
      // So: look at D with the flashlight (the spare battery), X if it came up 1, stand on lowered D,
      // and ride it across in the SWAP to E's place, by the exit.
      { q: 'D', x: 710, w: 80, y0: 135, y1: 35, need: 0 },
      { q: 'E', x: 470, w: 80, y0: 135, y1: 35, need: 0 },
    ],
    // The lamp hangs from beneath the exit ledge, its cone on A: H puts A in superposition and the
    // lamp measures it after `dwell` seconds, so Z and the second H have to come quickly.
    lights: [{ x: 230, y: 194, angle: Math.PI / 2, spread: 0.2, range: 330, kind: 'normal', dwell: 3 }],
    terminals: [
      { id: 'T1', x: 128, y: 480, ops: [{ gate: 'h', q: ['A'] }, { gate: 'z', q: ['A'] }] },
      { id: 'T2', x: 420, y: 340, ops: [{ gate: 'h', q: ['B'] }, { gate: 'z', q: ['C'] }, { gate: 'swap', q: ['B', 'C'] }] },
      { id: 'T3', x: 850, y: 170, ops: [{ gate: 'x', q: ['D'] }, { gate: 'swap', q: ['D', 'E'] }] },
      // On the exit ledge: X on each of the lock's three lamps. The key is 101.
      { id: 'T4', x: 290, y: 120, ops: [{ gate: 'x', q: ['L1'] }, { gate: 'x', q: ['L2'] }, { gate: 'x', q: ['L3'] }] },
    ],
    // The spare, at the far end of the wall, past T3.
    battery: { x: 935, y: 170, diesAt: [45, 150], where: 'at the far right, on top of the wall' },
    // One before each terminal, on the side the player comes from.
    intercoms: [
      {
        id: 'I1',
        x: 58, // close enough to the spawn point for H to reach it from there
        y: 480,
        zone: [45, 150], // a few steps in, where the flashlight gives out
        lines: [
          'Uh-oh, the flashlight is out. Try to make it to that battery on the other side.',
          'You can use H and Z together to flip this platform, but do it fast before the light causes it to collapse.',
        ],
      },
      { id: 'I2', x: 360, y: 340, zone: [330, 460], lines: ['You can only use H on the first platform and Z on the second. Try swapping between the two to flip both.'] },
      { id: 'I3', x: 815, y: 170, zone: [800, 960], lines: ['Get that battery for your flashlight! Then collapse this platform and take it for a ride with SWAP!'] },
      { id: 'I4', x: 340, y: 120, zone: [240, 430], lines: ['One more lock to get through. Use the terminal to flip the bits to match the key pattern ‘101’.'] },
    ],
    door: { x: 170, y: 120, key: '101', lock: ['L1', 'L2', 'L3'] },
    decor: [{ type: 'entrance', x: 24, y: 480 }],
    windows: { y: 175, xs: [320, 600] }, // below the top ledges
    // D has to be looked at (the flashlight, then X if it came up 1), so the level cannot be
    // solved without luck. Stars: the exit, no falls, and the fewest gates, 13 or fewer, however
    // the measurements came out (`fewestAnyLuck`): H, Z, H on A; Z on C, SWAP, H on B, twice;
    // X on D (if it came up 1) and SWAP; X on L1 and L3. A lucky A (one H, then the lamp finds it
    // raised) saves two.
    shortest: 13,
    fewestAnyLuck: true,
    goal: 'Climb to the exit, above the entrance.',
    concept:
      'Working in the dark. With no flashlight, only gates with a certain result will do: H, Z, H flips a platform for sure, and SWAP carries a phase from one platform to the other so H and Z can reach both. A lamp is a measurement too: it can settle a superposition for you, at random. With light again, look first and then correct: X sets D to 0 if it came up 1.',
    hints: [],
    takeaway: 'In the dark the circuit was your only guide: gates with a certain result got you across without a single look, and a look followed by a correction made D exactly what you needed.',
  },
  {
    // Control: loosely based on The Sealed Canister. The canister qubit, CX and CZ, and the
    // Professor in person: he waits at the start (he cannot go further without a flashlight), with
    // the canister on the floor to his right. Talk to him and he hands it over; run past and you
    // pick it up anyway. The intercoms still call him, but his words come straight from him.
    id: 'story-control',
    name: 'Control',
    tag: 'Level 6',
    title: ['LEVEL SIX', 'CONTROL'],
    story: true,
    gates: ['x', 'h', 'cx', 'cz'],
    qubits: [
      { id: 'Q', init: '0', role: 'canister' }, // always first: the top line of the circuit
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '+', role: 'platform' },
      { id: 'C', init: '1', role: 'platform' }, // Dr. Whiskers' perch, above the way in
      { id: 'L1', init: '0', role: 'door' },
      { id: 'L2', init: '0', role: 'door' },
      { id: 'L3', init: '0', role: 'door' },
    ],
    spawn: { x: 16, y: 450 },
    solids: [
      { kind: 'ground', x: 0, y: 450, w: 260, h: 90 }, // the Professor's floor, with T1
      { kind: 'stand', x: 430, y: 330, w: 140, h: 14 }, // T2's platform
      { kind: 'ground', x: 700, y: 200, w: 260, h: 340 }, // T3, the lock and the exit
    ],
    platforms: [
      // A: X on Q, then CX Q to A, raises it (50 px up from the floor; lowered it is no use).
      { q: 'A', x: 300, w: 80, y0: 520, y1: 400, need: 1 },
      // B starts |+⟩: with Q in state 1, CZ flips its phase (|-⟩), and H raises it.
      { q: 'B', x: 610, w: 80, y0: 400, y1: 260, need: 1 },
      // Dr. Whiskers, the Professor's cat, stuck on a narrow perch above the way in. Lowered (0),
      // it is low enough for the cat to jump down to him (an optional star).
      { q: 'C', x: 36, w: 44, y0: 365, y1: 295, need: 0 },
    ],
    // `cat`: the cat sits on platform `on`; once it is certainly 0 and still, she meows and jumps
    // down to the Professor, who says `lines`. The star `star` is for that.
    cat: { on: 'C', star: 'Save Dr. Whiskers', lines: ['There you are Dr. Whiskers!'], from: 'P' },
    professor: { x: 120, y: 450 },
    canister: { q: 'Q', x: 168, y: 450 }, // on the floor to the Professor's right
    terminals: [
      // CX Q to C lowers the cat's perch (Q in state 1): optional, so it is not counted in the gates.
      { id: 'T1', x: 235, y: 450, ops: [{ gate: 'x', q: ['Q'] }, { gate: 'cx', q: ['Q', 'A'] }, { gate: 'cx', q: ['Q', 'C'], extra: true }] },
      { id: 'T2', x: 530, y: 330, ops: [{ gate: 'x', q: ['Q'] }, { gate: 'h', q: ['B'] }, { gate: 'cz', q: ['Q', 'B'] }] },
      {
        id: 'T3',
        x: 760,
        y: 200,
        ops: [{ gate: 'x', q: ['Q'] }, { gate: 'cx', q: ['Q', 'L1'] }, { gate: 'cx', q: ['Q', 'L2'] }, { gate: 'cx', q: ['Q', 'L3'] }],
      },
    ],
    intercoms: [
      // The Professor himself (`person`): H or Enter from beside him; with Automatic Hints on, he
      // speaks as the player comes up on his left (`zone`), not when they are over him.
      {
        id: 'P',
        x: 120,
        y: 450,
        zone: [74, 108],
        person: true,
        lines: [
          'You made it! You’re halfway to the generator on the roof now.',
          'I can’t go any further without a flashlight, but it’s dangerous to go alone. Here, take this!',
          'This is your own quantum bit to carry with you. Some platforms can be controlled with it using control gates. Try it with the next platform.',
        ],
        gives: { at: 2, item: 'canister' }, // handed over with the third line
      },
      { id: 'I1', x: 205, y: 450, zone: [190, 260], lines: ['The platform will only flip if your qubit is in the state |1⟩. Try flipping your qubit and using it to control the platform.'] },
      { id: 'I2', x: 455, y: 330, zone: [430, 570], lines: ['You can control more than just flips. Try using your qubit to control a phase shift on the platform, then use a Hadamard to go on your way.'] },
      { id: 'I3', x: 725, y: 200, zone: [700, 960], lines: ['You can also use your qubit to control a lock. Make sure it’s in the |1⟩ state to flip these bits!'] },
    ],
    door: { x: 925, y: 200, key: '011', lock: ['L1', 'L2', 'L3'] },
    decor: [
      { type: 'entrance', x: 24, y: 450 },
      { type: 'candle', x: 88, y: 400 }, // the Professor's light
    ],
    // At the exit, before the end screen (the clock already stopped).
    outro: { lines: ['Good luck, young scientist.', 'May the dice roll in your favour.'] },
    deterministic: true,
    // X on Q, CX Q to A; CZ, H on B; CX Q to L2 and L3.
    shortest: 6,
    goal: 'Cross the three areas to the exit.',
    concept:
      'Control. The canister holds your own qubit, Q. A controlled gate acts on its target only when the control is in state 1: CX flips it, CZ flips its phase.',
    hints: [],
    takeaway: 'Your qubit decided what happened to each platform and to the lock: a controlled gate only acts when its control is 1.',
  },  {
    // Entanglement: two pairs of platforms, each pair both raised to cross. A CX from a certain
    // control just copies it; from a superposed one it entangles the pair, and one look settles both.
    id: 'story-entanglement',
    name: 'Entanglement',
    tag: 'Level 7',
    title: ['LEVEL SEVEN', 'ENTANGLEMENT'],
    story: true,
    gates: ['x', 'h', 'cx'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
      { id: 'D', init: '0', role: 'platform' },
    ],
    spawn: { x: 16, y: 490 },
    decor: [{ type: 'entrance', x: 24, y: 490 }], // the door you came in by (it stays shut)
    // Steps of 60 px up, left to right: each platform raised is the next step. Lowered, each one
    // leaves the next step out of reach (but never traps you: you can always get back up).
    solids: [
      { kind: 'ground', x: 0, y: 490, w: 140, h: 50 }, // the way in, with T1
      { kind: 'stand', x: 405, y: 310, w: 140, h: 14 }, // T2's platform
      { kind: 'ground', x: 825, y: 130, w: 135, h: 410 }, // the exit
    ],
    platforms: [
      // A and B start |00⟩ and must be |11⟩: X on A, then CX A to B.
      { q: 'A', x: 165, w: 80, y0: 520, y1: 430, need: 1 },
      { q: 'B', x: 285, w: 80, y0: 460, y1: 370, need: 1 },
      // C and D start |00⟩ and must be |11⟩, with only H on C and CX C to D: H, then CX, makes
      // (|00⟩ + |11⟩)/sqrt 2. One look settles both: |11⟩ lets you across, |00⟩ means H and CX again.
      { q: 'C', x: 585, w: 80, y0: 380, y1: 250, need: 1 },
      { q: 'D', x: 705, w: 80, y0: 320, y1: 190, need: 1 },
    ],
    terminals: [
      { id: 'T1', x: 105, y: 490, ops: [{ gate: 'x', q: ['A'] }, { gate: 'cx', q: ['A', 'B'] }] },
      { id: 'T2', x: 500, y: 310, ops: [{ gate: 'h', q: ['C'] }, { gate: 'cx', q: ['C', 'D'] }] },
    ],
    intercoms: [
      { id: 'I1', x: 58, y: 490, zone: [0, 140], lines: ['Platforms can control each other too! Use the controlled gates to lift both of these platforms up.'] },
      { id: 'I2', x: 435, y: 310, zone: [405, 545], lines: ['Uh-oh, we can only get a superposition here. What happens when we use a control from a superposition state?'] },
      {
        id: 'I3',
        x: 855,
        y: 130,
        zone: [825, 960],
        lines: ['Those two platforms became entangled with each other. If you measure one of them, the output of the other will be correlated. Follow the lines to see how the entangled states are connected.'],
      },
    ],
    door: { x: 925, y: 130, key: null, lock: [] },
    // Stars: the exit, no falls, and the fewest gates with luck allowed (`fewestPerTry`): 2 for A
    // and B, and 2 for each try at C and D (a try ends in a look that leaves them to chance). Won
    // by never applying a gate that does nothing for you.
    fewestPerTry: { base: 2, each: 2 },
    goal: 'Cross the two pairs of platforms to the exit.',
    concept:
      'Entanglement. A CX from a certain control just copies it to the target. From a control in superposition, it entangles the two: neither has a state of its own, but they always agree. One look at either settles both.',
    hints: [],
    takeaway: 'A CX from a superposed control made two platforms that always agree: an entangled pair. Measuring one told you the other.',
  },  {
    // Communication: the canister qubit, carried between two terminals across a blinking light.
    // A must be raised to climb to the exit. T1 (far left) has Z on the canister and CX canister
    // to A; T2 (far right) has H on the canister. H, Z, H on the canister makes it a certain 1 (and
    // CX then raises A), so the canister goes over to T2 for H, back to T1 for Z, over again for H
    // and back for CX: in superposition on the middle two crossings, and the light over
    // everything between the terminals measures it, so make those while it is off. Or carry it
    // back after the first H through the light and hope it collapses to 1, which is luck.
    id: 'story-communication',
    name: 'Communication',
    tag: 'Level 8',
    title: ['LEVEL EIGHT', 'COMMUNICATION'],
    story: true,
    gates: ['h', 'z', 'cx'],
    qubits: [
      { id: 'Q', init: '0', role: 'canister' },
      { id: 'A', init: '0', role: 'platform' },
    ],
    spawn: { x: 16, y: 480 },
    solids: [
      { kind: 'ground', x: 0, y: 480, w: 320, h: 60 }, // the left floor: the canister, T1, and A
      { kind: 'stand', x: 0, y: 300, w: 200, h: 14 }, // the exit ledge, above the left floor
      { kind: 'stand', x: 395, y: 455, w: 70, h: 14 }, // two hops over the pit
      { kind: 'stand', x: 535, y: 445, w: 70, h: 14 },
      { kind: 'ground', x: 680, y: 480, w: 280, h: 60 }, // the right floor, with T2
    ],
    platforms: [
      // Raised, A is a jump up from the floor (90 px) and a step up to the exit ledge (90 more);
      // lowered, it is a step to nowhere.
      { q: 'A', x: 230, w: 80, y0: 450, y1: 390, need: 1 },
    ],
    canister: { q: 'Q', x: 70, y: 480 },
    // Over everything between the terminals: on for 2.4 s, off for 5.5 s (long enough to cross, with a moment to react),
    // flickering for the last 0.7 s before it comes back on. On, it measures a canister in superposition
    // carried under it, quickly (and A with it, if they are entangled).
    lights: [
      {
        x: 500,
        y: 40,
        angle: Math.PI / 2,
        spread: 0.54,
        range: 520,
        kind: 'normal',
        dwell: 0.3,
        blink: { on: 2.4, off: 5.5, warn: 0.7 },
        measuresCanister: true,
      },
    ],
    terminals: [
      { id: 'T1', x: 185, y: 480, ops: [{ gate: 'z', q: ['Q'] }, { gate: 'cx', q: ['Q', 'A'] }] },
      { id: 'T2', x: 860, y: 480, ops: [{ gate: 'h', q: ['Q'] }] },
    ],
    intercoms: [
      { id: 'I1', x: 115, y: 480, zone: [0, 160], lines: ['That light is going to be a problem! Each terminal has gates you’ll need. If you have a superposition state, make sure to avoid that spotlight.'] },
    ],
    door: { x: 70, y: 300, key: null, lock: [] },
    decor: [{ type: 'entrance', x: 24, y: 480 }],
    deterministic: true, // H at T2, Z at T1, H at T2, CX at T1, crossing while the light is off
    shortest: 0,
    noLuck: true,
    goal: 'Raise A to climb to the exit, above the way in.',
    concept:
      'The canister carries your qubit between the terminals. H, Z, H turns 0 into a certain 1, but in between it is in superposition, and a light on it is a measurement.',
    hints: [],
    takeaway: 'You carried a superposition across the room and back without anything looking at it, and the phase it picked up at the far terminal decided the answer.',
  },  {
    // Alice and Bob: entanglement swapping, as a side quest. Pure platforming and dodging lights.
    // Bob (B) and Alice (A) each hold a qubit. ENTANGLE at Bob's terminal pairs his qubit with the
    // canister you carry; dock it in the middle; fetch Alice's spare, ENTANGLE it with hers, dock it.
    // DISENTANGLE on the docked pair and a look at both leave Alice and Bob entangled with each other
    // (Bob adjusts for the result), and Bob gives you the exit code, four random bits.
    id: 'story-alice-bob',
    name: 'Alice and Bob',
    tag: 'Level 9',
    title: ['LEVEL NINE', 'ALICE AND BOB'],
    story: true,
    gates: ['entangle', 'disentangle', 'x'],
    qubits: [
      { id: 'C1', init: '0', role: 'cargo' }, // the spare canister by Bob
      { id: 'C2', init: '0', role: 'cargo' }, // the spare by Alice
      { id: 'B', init: '0', role: 'friend' }, // Bob's qubit
      { id: 'A', init: '0', role: 'friend' }, // Alice's qubit
      { id: 'L1', init: '0', role: 'door' },
      { id: 'L2', init: '0', role: 'door' },
      { id: 'L3', init: '0', role: 'door' },
      { id: 'L4', init: '0', role: 'door' },
    ],
    spawn: { x: 16, y: 470 },
    solids: [
      { kind: 'ground', x: 0, y: 470, w: 230, h: 70 }, // Bob's floor
      { kind: 'stand', x: 240, y: 380, w: 60, h: 14 }, // a step up to the door
      { kind: 'stand', x: 0, y: 290, w: 210, h: 14 }, // the door's ledge, right above Bob
      // Each crossing is two running jumps, onto a hop and off it, under a flickering light. A jump at
      // full speed carries you about 100 to 120 px past the edge: each hop is 60 px out and 80 wide.
      { kind: 'stand', x: 290, y: 455, w: 80, h: 14 }, // the hop to the middle
      { kind: 'ground', x: 440, y: 470, w: 140, h: 70 }, // the middle: the dock and its terminal
      { kind: 'stand', x: 640, y: 455, w: 80, h: 14 }, // the hop to Alice
      { kind: 'ground', x: 780, y: 470, w: 180, h: 70 }, // Alice's floor
    ],
    platforms: [],
    people: [
      { id: 'bob', kind: 'bob', name: 'Bob', x: 100, y: 470, q: 'B', side: -1 },
      { id: 'alice', kind: 'alice', name: 'Alice', x: 915, y: 470, q: 'A', side: -1 },
    ],
    // Canisters to carry, one at a time: a spare on the floor by each of them (they hold their own).
    cargo: [
      { q: 'C1', x: 150, y: 470 },
      { q: 'C2', x: 860, y: 470 },
    ],
    dock: { x: 480, y: 470 },
    // Flickering lights over both crossings, out of step: on, they measure a carried canister at once.
    lights: [
      { x: 335, y: 30, angle: Math.PI / 2, spread: 0.2, range: 470, kind: 'normal', dwell: 0.05, blink: { on: 1.6, off: 2.0, warn: 0.5 }, measuresCanister: true },
      { x: 680, y: 30, angle: Math.PI / 2, spread: 0.2, range: 470, kind: 'normal', dwell: 0.05, blink: { on: 1.6, off: 2.0, warn: 0.5, phase: 1.8 }, measuresCanister: true },
    ],
    terminals: [
      // Upstairs, on the door's ledge just right of the door (the lock panel is on its left).
      { id: 'T4', x: 192, y: 290, ops: [{ gate: 'x', q: ['L1'] }, { gate: 'x', q: ['L2'] }, { gate: 'x', q: ['L3'] }, { gate: 'x', q: ['L4'] }] },
      { id: 'T1', x: 185, y: 470, ops: [{ gate: 'entangle', q: ['B', '@carried'] }] },
      { id: 'T2', x: 545, y: 470, ops: [{ gate: 'disentangle', q: ['@dock1', '@dock2'] }] },
      { id: 'T3', x: 820, y: 470, ops: [{ gate: 'entangle', q: ['A', '@carried'] }] },
    ],
    intercoms: [
      {
        id: 'P_bob',
        x: 100,
        y: 470,
        person: 'bob',
        always: true, // he speaks when you meet him, Automatic Hints or not
        zone: [60, 170],
        lines: [
          'Are you trying to reach the roof? I can give you the code for the door, but I need your help first.',
          'You see Alice on the other side there? We’re trying to get entangled, but we can’t reach each other.',
          'Maybe you can get entangled with each of us and use the station in the middle to connect us?',
        ],
      },
      {
        id: 'P_alice',
        x: 915,
        y: 470,
        person: 'alice',
        always: true,
        zone: [780, 960],
        lines: ['You made it! Quick, entangle us and get back to the centre terminal safely.'],
      },
    ],
    // DISENTANGLE on the dock: right (both canisters each entangled with one of them) or not; then a
    // look at the dock, Bob's adjustment, and the code (`{code}`, four random bits, not 0000).
    swapStory: {
      friends: ['B', 'A'],
      goodFrom: 'P_alice',
      good: ['That’s perfect! Use your flashlight to measure your qubits.'],
      badFrom: 'P_bob',
      bad: ['Something isn’t quite right, your qubits should be entangled with both of ours.'],
      finaleFrom: 'P_bob',
      finale: [
        { who: 'bob', text: 'Excellent, I’ll just make this adjustment and....' },
        { who: 'alice', text: '...we’re perfectly entangled!' },
        { who: 'bob', text: 'Thanks for your help, the exit code is {code}.' },
      ],
    },
    door: { x: 150, y: 290, key: '????', lock: ['L1', 'L2', 'L3', 'L4'] }, // the key: Bob's code, once he gives it
    decor: [{ type: 'entrance', x: 24, y: 470 }], // the door you came in by (it stays shut)
    darkStar: 'Out of the light (no collapses)',
    shortest: 0,
    goal: 'Help Alice and Bob get entangled, and Bob will give you the code for the door above him.',
    concept:
      'Entanglement swapping. Bob is entangled with one canister and Alice with another. Bring the two canisters together, DISENTANGLE them and look: Alice and Bob, who never met, are now entangled with each other.',
    hints: [],
    takeaway: 'Two pairs, one entangled with Bob and one with Alice, became one pair across the room: entanglement swapping, the trick behind quantum repeaters.',
  },  {
    // Lights Out, from the original floors (floor 7), as a story level: the same room, gates and
    // stars, with the Professor on intercoms instead of the player's own remark at the start.
    ...JSON.parse(JSON.stringify(LEVELS.find((l) => l.id === 'lights-out'))),
    id: 'story-lights-out',
    name: 'Lights Out',
    tag: 'Level 10',
    title: ['LEVEL TEN', 'LIGHTS OUT'],
    story: true,
    intercoms: [
      { id: 'I1', x: 58, y: 495, zone: [0, 110], lines: ['Uh-oh, the flashlight went out again. Get the platforms to exactly the right places to make it to the top.'] },
      { id: 'I3', x: 685, y: 275, zone: [665, 775], lines: ['This entangled state is risky. Control and Hadamard gates create entanglement, can they undo it too?'] },
      { id: 'I4', x: 412, y: 110, zone: [380, 440], lines: ['Almost there! Just one more lock to crack.'] },
    ],
    spawn: { x: 16, y: 495 },
    decor: [{ type: 'entrance', x: 24, y: 495 }, { type: 'plate', x: 236, y: 56, text: 'TO ROOF' }],
  },
  {
    // The last level before the roof: very easy, but it brings in what the boss fight rests on,
    // that a conscious being (you) can be in superposition.
    id: 'two-body',
    name: 'The Two Body Problem',
    tag: 'Level 11',
    title: ['LEVEL ELEVEN', 'THE TWO BODY PROBLEM'],
    story: true,
    torch: 'dead', // the flashlight is broken
    lit: true, // the room is lit, but the haze hides all but what is near you
    haze: true,
    resetOnFall: true, // a fall starts the level over, A back in superposition
    gates: [],
    playerQubit: 'P',
    qubits: [
      { id: 'A', init: '+', role: 'platform' },
      { id: 'P', init: '0', role: 'player' },
    ],
    spawn: { x: 16, y: 250 },
    // Two identical paths, the lower one 160 px under the upper one.
    solids: [
      { kind: 'stand', x: 0, y: 250, w: 150, h: 14 }, // the way in, level with raised A
      { kind: 'stand', x: 300, y: 250, w: 140, h: 14 },
      { kind: 'stand', x: 300, y: 410, w: 140, h: 14 },
      { kind: 'stand', x: 510, y: 230, w: 130, h: 14 },
      { kind: 'stand', x: 510, y: 390, w: 130, h: 14 },
      { kind: 'stand', x: 710, y: 250, w: 250, h: 14 }, // the upper path to the exit, under the light
      { kind: 'stand', x: 710, y: 410, w: 250, h: 14 },
      { kind: 'stand', x: 850, y: 330, w: 70, h: 14 }, // a step up from the lower path, past the light
    ],
    platforms: [
      // A starts |+⟩: raised it is level with the way in, lowered it is the start of the lower path.
      { q: 'A', x: 150, w: 100, y0: 410, y1: 250, need: 1, entangle: 'P' },
    ],
    // A yellow light over the upper path, near the end: it measures you (and so A) if one of you is
    // under it. The upper path's floor keeps it off the lower path.
    lights: [{ x: 790, y: 50, angle: Math.PI / 2, spread: 0.3, range: 220, kind: 'normal', dwell: 0.3 }],
    terminals: [],
    intercoms: [
      {
        id: 'I1',
        x: 58,
        y: 250,
        zone: [0, 150],
        lines: ['The air is getting strange this close to the roof. You might have a hard time keeping track of yourself here.'],
      },
    ],
    door: { x: 925, y: 250, key: null, lock: [] },
    decor: [{ type: 'entrance', x: 24, y: 250 }], // the door you came in by (it stays shut)
    shortest: 0,
    goal: 'Step onto the platform, then make your way to the exit on the upper path.',
    concept:
      'You can be in superposition too. Step onto a superposed platform and you become entangled with it: you are on the upper path when it is raised and on the lower path when it is lowered, both at once. A light on either of you, or one of you falling, measures you, and the platform with you.',
    hints: [],
    takeaway: 'You were entangled with the platform: two of you moved as one until a measurement picked one, and the platform went the same way.',
  },
];

// Bonus levels added after story mode (numbered on from BONUS_LEVELS in the lists). They take the
// story levels' title card and design. Built for trying out new mechanics (none just now: The Two
// Body Problem, the first, is now story Level 11). Keys any level can use, from it:
//   playerQubit  the qubit that is the player (role 'player'): 0 the lower path, 1 the upper
//   platforms[].entangle  stepping onto this platform while it is superposed entangles the player
//              with it (CX platform to player) instead of measuring it: one of you lands on the
//              raised outline and the other drops to the lowered one, and both move together
//   haze       a haze over the screen, clear only around the player
//   resetOnFall  a fall starts the level over (qubits and all), keeping lives and falls
//   starList   the level's own stars, in place of the usual ones ({ key, text }): 'battery' (the
//              battery picked up) and 'entangled3' (all three qubits in one entangled state)
//   sandbox    no puzzle: the end screen does not count gates against a fewest
export const LATER_BONUS_LEVELS = [
  {
    // A sandbox: three qubits and a terminal with every gate on A, the two-qubit gates on A and B,
    // and two SWAPs. All three raised make a staircase up to a spare battery in the top right; the
    // exit, bottom right, is open the whole time.
    id: 'sandbox',
    name: 'Three Qubit Sandbox',
    tag: 'Bonus level 7',
    gates: ['x', 'z', 'h', 'ry', 'cx', 'cz', 'swap'],
    sandbox: true,
    torch: 'dead', // until the battery, at the top of the staircase
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
    ],
    spawn: { x: 40, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 520, h: 100 },
      { kind: 'ground', x: 520, y: 520, w: 240, h: 20 }, // under the platforms: 80 down, a jump back up either side
      { kind: 'ground', x: 760, y: 440, w: 200, h: 100 }, // the exit, bottom right
      { kind: 'stand', x: 770, y: 120, w: 190, h: 14 }, // the battery's ledge, top right: only from C, raised
    ],
    // Lowered, the three lie flush with the floor; raised, each is 80 above the one before: a
    // staircase from the floor to the battery's ledge, only with all three raised.
    platforms: [
      { q: 'A', x: 520, w: 80, y0: 440, y1: 360, need: 1 },
      { q: 'B', x: 600, w: 80, y0: 440, y1: 280, need: 1 },
      { q: 'C', x: 680, w: 80, y0: 440, y1: 200, need: 1 },
    ],
    battery: { x: 900, y: 120, where: 'on the ledge in the top right corner' },
    terminals: [
      {
        id: 'T1',
        x: 300,
        y: 440,
        ops: [
          { gate: 'x', q: ['A'] },
          { gate: 'z', q: ['A'] },
          { gate: 'h', q: ['A'] },
          { gate: 'ry', q: ['A'], angle: Math.PI / 8 },
          { gate: 'cx', q: ['A', 'B'] },
          { gate: 'cz', q: ['A', 'B'] },
          { gate: 'swap', q: ['A', 'B'] },
          { gate: 'swap', q: ['B', 'C'] },
        ],
      },
    ],
    door: { x: 925, y: 440, key: null, lock: [] },
    shortest: 0,
    starList: [
      { key: 'battery', text: 'Get the Battery' },
      { key: 'entangled3', text: 'Make 3 Qubit Entanglement' },
    ],
    goal: 'Explore: build any state of A, B and C you like. All three raised make a staircase to the battery; the exit is open the whole time.',
    concept:
      'A sandbox for three qubits. Every gate acts on A, CX and CZ join A to B, and the SWAPs move a qubit along the row, so any gate can reach any qubit in the end. Three qubits can share one entangled state that none of them has on its own.',
    hints: [
      'X on A, then SWAP A and B, X on A again, SWAP B and C and SWAP A and B: one way to raise all three for the staircase. There are many others.',
      'To entangle A and B, put A in superposition (H) and then CX A to B.',
      'For all three at once: H on A, CX A to B, SWAP B and C (C now carries B\'s half), then CX A to B again. A, B and C now always agree: all lowered or all raised.',
    ],
    takeaway:
      'H, CX and SWAPs built a state shared by all three qubits, 000 and 111 at once (a GHZ state). Look at any one of them and the other two follow.',
  },
];

// The tutorial: its own section in the lists, after story mode, open from the start. One level
// (`tutorial`, one star for finishing it) made of stages, each brought in on its own: its own
// qubits, lettered from A, and its own circuit, from the start. The player and the Professor start
// each stage on the far left; he stays there, calling out what he has to say as you reach each
// part (`reach` intercoms, below). Walking off the right edge loads the next stage; there is no
// way back. Hold R resets the stage you are in; the pause menu can also restart the tutorial.
// Falls cost no life: back to the last terminal used, or the stage's start.
//   stages[]: { id, name, title, goal, gates, qubits, concept?, ... } and a room's own fields;
//              `stageOf(level, k)` gives stage k as a level of its own
//   intercoms[].reach  said as soon as the player is on that surface at or past `zone`'s start
//              (not only inside it), so a jump over the spot does not skip it
//   intercoms[].yell   the Professor calls this from where he stands: no box here, nothing to
//              walk up to and use
export const TUTORIAL_LEVELS = [
  {
    id: 'tutorial',
    name: 'Professor’s Learning Lab',
    tag: 'Tutorial',
    title: ['TUTORIAL', 'PROFESSOR’S LEARNING LAB'],
    story: true,
    tutorial: true, // one star: finishing it
    lit: true, // the lab with its lights on
    goal: 'Follow the Professor through each stage, out to the right.',
    hints: [],
    shortest: 0,
    takeaway: 'X flips a platform for sure; H and a look leave it to chance, so you look again until it comes up the way you need. Gates combine (H then X raised a superposition for sure), and SWAP moves platforms, and states, around. H tells + from −, Z flips between them, and R_y turns a qubit a little at a time. Controlled gates act only when their control is 1, and entangled platforms always agree.',
    stages: [
      // Stage 1: platforms and X. A is raised (1): a step up to the ledge, too high to jump to from
      // the floor. B is lowered (0), in a gap too wide to jump: X at T1 raises it, a hop up to the
      // far side (lowered, it is a hop back up to T1, never a trap). C is raised (1), out of reach
      // over another wide gap: X at T2 lowers it to a bridge. Every platform fills its gap wall to
      // wall, so there is no edge to slip off. Both gaps are 185 px, past a running jump (about
      // 140 px with coyote time).
      {
        id: 'x',
        name: 'Stage 1: Platforms and X',
        title: ['STAGE ONE', 'PLATFORMS AND X'],
        goal: 'Climb up by A, raise B with X at T1, then lower C with X at T2 and walk out to the right.',
        gates: ['x'],
        concept: 'Each platform is a qubit: 0 is low, 1 is high. X flips it with certainty: lowered to raised, or raised to lowered.',
        qubits: [
          { id: 'A', init: '1', role: 'platform' },
          { id: 'B', init: '0', role: 'platform' },
          { id: 'C', init: '1', role: 'platform' },
        ],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 170, h: 100 }, // the start: the player and the Professor
          { kind: 'ground', x: 170, y: 520, w: 80, h: 20 }, // under A: a step back up to the start
          { kind: 'ground', x: 250, y: 300, w: 190, h: 240 }, // the ledge, 140 up: T1
          { kind: 'ground', x: 625, y: 260, w: 110, h: 280 }, // past B, 40 above the ledge: T2
          { kind: 'ground', x: 920, y: 260, w: 40, h: 280 }, // past C, out to the right
        ],
        platforms: [
          { q: 'A', x: 170, w: 80, y0: 500, y1: 370, need: 1 }, // 70 up from the floor, 70 under the ledge
          // Raised, 40 above the ledge, level with the far side; lowered, 80 under the ledge (a jump
          // back up) and 120 under the far side (out of reach).
          { q: 'B', x: 440, w: 185, y0: 380, y1: 260, need: 1 },
          { q: 'C', x: 735, w: 185, y0: 260, y1: 120, need: 0 }, // lowered, a bridge; raised, 140 up
        ],
        professor: { x: 60, y: 440 },
        terminals: [
          { id: 'T1', x: 405, y: 300, ops: [{ gate: 'x', q: ['B'] }] },
          { id: 'T2', x: 705, y: 260, ops: [{ gate: 'x', q: ['C'] }] },
        ],
        // The Professor in person at the start; then, from there, he calls out to you on the
        // ledge and past B.
        intercoms: [
          {
            id: 'P',
            x: 60,
            y: 440,
            zone: [0, 140],
            person: true,
            always: true,
            lines: [
              'Welcome to the learning lab! Let’s see how we can work with these platforms that we control as quantum bits, or qubits.',
              'See this platform here? Use SPACE, W, or the UP ARROW to jump up to the higher level.',
            ],
          },
          {
            id: 'P2',
            x: 300,
            y: 300,
            zone: [250, 370],
            person: true,
            always: true,
            reach: true,
            yell: true,
            lines: [
              'The platforms each represent one bit of information. The “0” state is low, while the “1” state is high.',
              'This next platform is too low. Press ENTER by the terminal to apply an operation, called a quantum gate. To flip 0 to 1, use the X gate.',
            ],
          },
          {
            id: 'P3',
            x: 650,
            y: 260,
            zone: [625, 685],
            person: true,
            always: true,
            reach: true,
            yell: true,
            lines: ['Excellent! That’s a tough jump to get to the next area. Try lowering the platform with the X gate.'],
          },
        ],
        decor: [{ type: 'sign', x: 940, y: 220, lines: ['→'] }],
        door: null,
      },
      // Stage 2: Hadamard and measurement. A starts in superposition: jumping on it collapses it,
      // at random, and either way it is a step on (raised, 30 up; lowered, 40 down). B is lowered
      // past a gap too wide to jump: H at T1 and a jump onto it, raised (on), or lowered (back up
      // to T1 for another try). Past B, the flashlight. C starts raised, out of reach; lowered, it
      // is the bridge to the exit. H at T2 puts it in superposition: a look with the flashlight
      // tells you which way it went from safety, while a jump onto it is a gamble (raised, it
      // leaves you falling). Raised again, H again.
      {
        id: 'h',
        name: 'Stage 2: Hadamard and Measurement',
        title: ['STAGE TWO', 'HADAMARD AND MEASUREMENT'],
        goal: 'Jump on A, put B in superposition with H and jump on it until it holds, then take the flashlight and lower C with H and a look before you cross.',
        gates: ['h'],
        concept:
          'A superposition is neither 0 nor 1 exactly, but has components of each. Touching it, or a look with the flashlight, makes it collapse to one or the other, at random. H puts a definite state into an equal superposition.',
        torch: 'none', // until the player picks it up, past B
        qubits: [
          { id: 'A', init: '+', role: 'platform' },
          { id: 'B', init: '0', role: 'platform' },
          { id: 'C', init: '1', role: 'platform' },
        ],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 130, h: 100 }, // the start: the player and the Professor
          { kind: 'ground', x: 300, y: 440, w: 140, h: 100 }, // past A: T1
          { kind: 'ground', x: 610, y: 380, w: 80, h: 160 }, // past B: the flashlight, T2
          { kind: 'ground', x: 860, y: 400, w: 100, h: 140 }, // past C: the exit
        ],
        platforms: [
          // The three gaps, under A, B and C, are 170 px: past a running jump. Each platform fills
          // its gap wall to wall, so there is no edge to slip off.
          { q: 'A', x: 130, w: 170, y0: 480, y1: 410, need: 1 }, // either way a step on to T1
          { q: 'B', x: 440, w: 170, y0: 490, y1: 380, need: 1 }, // lowered, 50 under T1's floor: a jump back
          { q: 'C', x: 690, w: 170, y0: 400, y1: 250, need: 0 }, // lowered, the bridge; raised, 130 up
        ],
        flashlight: { x: 628, y: 380 },
        professor: { x: 60, y: 440 },
        terminals: [
          { id: 'T1', x: 410, y: 440, ops: [{ gate: 'h', q: ['B'] }] },
          { id: 'T2', x: 672, y: 380, ops: [{ gate: 'h', q: ['C'] }] },
        ],
        intercoms: [
          {
            id: 'P',
            x: 60,
            y: 440,
            zone: [0, 100],
            person: true,
            always: true,
            lines: ['This platform starts in a superposition. It’s neither 0 nor 1 exactly, but has components of each. Try jumping on it to see what happens!'],
          },
          {
            id: 'P2',
            x: 620,
            y: 380,
            zone: [610, 690],
            person: true,
            always: true,
            reach: true,
            yell: true,
            lines: ['Good job! Here’s a flashlight. You can use it to measure the platform without risking a fall. Press F to turn it on.'],
          },
        ],
        // He answers A's collapse (either way), B landing lowered, and C found raised.
        events: [0, 1].map((value) => ({
          on: 'collapse',
          q: 'A',
          value,
          from: 'P',
          lines: [
            'Interesting! When you interact with a platform in a superposition state, it randomly collapses to one or the other.',
            'We can use a quantum gate called the Hadamard, or H, to create superposition states. Use the terminal to create a superposition so there is some probability you can jump up to the next platform.',
          ],
        })).concat([
          { on: 'collapse', q: 'B', value: 0, from: 'P', lines: ['That was unlucky! Try putting it back in the superposition and trying again.'] },
          { on: 'collapse', q: 'C', value: 1, from: 'P', lines: ['Bad luck! Try again.'] }, // C found raised (a look, or a fall)
        ]),
        decor: [{ type: 'sign', x: 940, y: 360, lines: ['→'] }],
        door: null,
      },
      // Stage 3: choosing gates. A starts in superposition (+), and has to be raised: a look
      // could do it, with luck, but H then X does it for sure (H turns + back into 0, X raises
      // it). Raised, it is a step up to the far side; lowered, a jump back to T1.
      {
        id: 'gates',
        name: 'Stage 3: Choosing Gates',
        title: ['STAGE THREE', 'CHOOSING GATES'],
        goal: 'Raise A for sure: H, then X, at T1 (keys 1, then 2). Then cross.',
        gates: ['h', 'x'],
        concept:
          'Gates can be combined. H undoes itself, so on the superposition + it gives back 0, and X then raises it, with certainty. Each gate you apply is drawn in the quantum circuit, one line for each qubit.',
        qubits: [{ id: 'A', init: '+', role: 'platform' }],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 300, h: 100 }, // the start: the player, the Professor, T1
          { kind: 'ground', x: 475, y: 380, w: 485, h: 160 }, // the far side, 60 up
        ],
        platforms: [
          // Fills its 175 px gap; raised, 60 above the start and level with the far side; lowered,
          // 50 below the start (a jump back) and 110 below the far side (out of reach).
          { q: 'A', x: 300, w: 175, y0: 490, y1: 380, need: 1 },
        ],
        professor: { x: 60, y: 440 },
        terminals: [{ id: 'T1', x: 250, y: 440, ops: [{ gate: 'h', q: ['A'] }, { gate: 'x', q: ['A'] }] }],
        intercoms: [
          {
            id: 'P',
            x: 60,
            y: 440,
            zone: [0, 120],
            person: true,
            always: true,
            lines: [
              'This platform is in a superposition, but needs to be in the “1” state. You could use your flashlight and get lucky, but you could also apply H and then X.',
              'Use the number keys to select different gates. Hit “1” to apply H, then “2” to apply X.',
            ],
          },
          {
            id: 'P2',
            x: 500,
            y: 380,
            zone: [475, 560],
            person: true,
            always: true,
            reach: true,
            yell: true,
            lines: ['In case you didn’t notice, you can see what gates you’ve applied in the quantum circuit at the bottom. Each platform is one quantum bit and represented as a line in the circuit.'],
          },
        ],
        decor: [{ type: 'sign', x: 940, y: 340, lines: ['→'] }],
        door: null,
      },
      // Stage 4: SWAP. A and B are both lowered, either side of a chasm too wide to jump: SWAP at
      // T1 sends A across in B's place (and B back), carrying whoever stands on it. Then C and D,
      // both lowered, need to be 0 1: lowered C is the bridge, raised D the step up to the exit.
      // T2 has only X on C, and SWAP C D: X on C, then SWAP, moves the 1 over to D.
      {
        id: 'swap',
        name: 'Stage 4: SWAP',
        title: ['STAGE FOUR', 'SWAP'],
        goal: 'Ride A across the chasm with SWAP at T1. Then set C lowered and D raised with X and SWAP at T2.',
        gates: ['swap', 'x'],
        concept:
          'SWAP exchanges two qubits: the platforms trade places, each carrying its state, and you with it if you are standing on one. It also moves a state to a qubit no other gate can reach.',
        qubits: [
          { id: 'A', init: '0', role: 'platform' },
          { id: 'B', init: '0', role: 'platform' },
          { id: 'C', init: '0', role: 'platform' },
          { id: 'D', init: '0', role: 'platform' },
        ],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 90, h: 100 }, // the start: the player, the Professor, T1
          { kind: 'ground', x: 425, y: 440, w: 95, h: 100 }, // across the chasm: T2
          { kind: 'ground', x: 860, y: 280, w: 100, h: 260 }, // the exit, 160 up: only from D, raised
        ],
        platforms: [
          // A and B: the same size, level with the floor, 175 px apart (past a running jump).
          { q: 'A', x: 90, w: 80, y0: 440, y1: 360, need: 0 },
          { q: 'B', x: 345, w: 80, y0: 440, y1: 360, need: 0 },
          // C and D: the same size, so they can trade places. C's slot: lowered, the bridge;
          // raised, 140 up and out of reach (and its 170 px gap past a jump). D's slot: raised, 80
          // up and 80 under the exit; lowered, 160 under it.
          { q: 'C', x: 520, w: 170, y0: 440, y1: 300, need: 0 },
          { q: 'D', x: 690, w: 170, y0: 440, y1: 360, need: 1 },
        ],
        professor: { x: 30, y: 440 },
        terminals: [
          { id: 'T1', x: 70, y: 440, ops: [{ gate: 'swap', q: ['A', 'B'] }] },
          { id: 'T2', x: 495, y: 440, ops: [{ gate: 'x', q: ['C'] }, { gate: 'swap', q: ['C', 'D'] }] },
        ],
        intercoms: [
          {
            id: 'P',
            x: 30,
            y: 440,
            zone: [0, 60],
            person: true,
            always: true,
            lines: ['That distance is way too long to jump, but you can use SWAP to move platforms around. Apply a SWAP gate and ride the platform to safety!'],
          },
          {
            id: 'P2',
            x: 450,
            y: 440,
            zone: [425, 520],
            person: true,
            always: true,
            reach: true,
            yell: true,
            lines: ['Sometimes, you can only apply certain gates on certain platforms. You need to lift Platform D, but can only apply X on Platform C. What if you SWAP them?'],
          },
        ],
        decor: [{ type: 'sign', x: 940, y: 240, lines: ['→'] }],
        door: null,
      },
      // Stage 5: phase. A starts in +, B in −: they look the same (50/50), but H tells them apart,
      // giving 0 from + and 1 from −. They need to be 0 1: lowered A the bridge, raised B the step
      // up. Then C starts in + and needs to be 1: H alone gives 0; Z first turns + into −, and H
      // then gives 1. (The Professor's lines are placeholders for now.)
      {
        id: 'phase',
        name: 'Stage 5: Phase',
        title: ['STAGE FIVE', 'PHASE'],
        goal: 'Set A lowered and B raised with H at T1. Then raise C with H and Z at T2.',
        gates: ['h', 'z'],
        concept:
          'The superpositions + and − have the same chances, 50/50, and differ only in phase, which a look cannot see. H tells them apart: it turns + into 0 and − into 1. Z flips the phase, turning + into − and − into +.',
        qubits: [
          { id: 'A', init: '+', role: 'platform' },
          { id: 'B', init: '-', role: 'platform' },
          { id: 'C', init: '+', role: 'platform' },
        ],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 150, h: 100 }, // the start: the player, the Professor, T1
          { kind: 'ground', x: 490, y: 280, w: 150, h: 260 }, // past B, 160 up: T2
          { kind: 'ground', x: 810, y: 200, w: 150, h: 340 }, // past C, 80 up again: out to the right
        ],
        platforms: [
          // A: lowered, level with the start (the bridge); raised, 140 up, out of reach.
          { q: 'A', x: 150, w: 170, y0: 440, y1: 300, need: 0 },
          // B: raised, 80 up and 80 under T2's ground; lowered, 160 under it.
          { q: 'B', x: 320, w: 170, y0: 440, y1: 360, need: 1 },
          // C: raised, level with T2's ground and 80 under the way out; lowered, 80 under T2's
          // ground (a jump back) and 160 under the way out.
          { q: 'C', x: 640, w: 170, y0: 360, y1: 280, need: 1 },
        ],
        professor: { x: 50, y: 440 },
        terminals: [
          { id: 'T1', x: 120, y: 440, ops: [{ gate: 'h', q: ['A'] }, { gate: 'h', q: ['B'] }] },
          { id: 'T2', x: 600, y: 280, ops: [{ gate: 'h', q: ['C'] }, { gate: 'z', q: ['C'] }] },
        ],
        intercoms: [
          { id: 'P', x: 50, y: 440, zone: [0, 100], person: true, always: true, lines: ['Bzzz'] },
          { id: 'P2', x: 520, y: 280, zone: [490, 580], person: true, always: true, reach: true, yell: true, lines: ['Bzzz'] },
        ],
        decor: [{ type: 'sign', x: 940, y: 160, lines: ['→'] }],
        door: null,
      },
      // Stage 6: rotation. A starts lowered and needs to be raised, with only R_y(π/8) at T1: each
      // turns it a little further, through superposition (50/50 after four), to 1 for sure after
      // eight. (The Professor's lines are placeholders for now.)
      {
        id: 'rotation',
        name: 'Stage 6: Rotation',
        title: ['STAGE SIX', 'ROTATION'],
        goal: 'Raise A with R_y(π/8) at T1. Then cross to the exit.',
        gates: ['ry'],
        concept:
          'R_y turns a qubit part of the way between 0 and 1. R_y(π/8) is a sixteenth of a full turn: four of them make an even 50/50 superposition, and eight turn 0 into 1 for sure.',
        qubits: [{ id: 'A', init: '0', role: 'platform' }],
        spawn: { x: 16, y: 440 },
        solids: [
          { kind: 'ground', x: 0, y: 440, w: 300, h: 100 }, // the start: the player, the Professor, T1
          { kind: 'ground', x: 475, y: 380, w: 485, h: 160 }, // the far side, 60 up: the exit
        ],
        platforms: [
          // Raised, level with the far side; lowered, 50 under the start (a jump back) and 110 under
          // the far side (out of reach).
          { q: 'A', x: 300, w: 175, y0: 490, y1: 380, need: 1 },
        ],
        professor: { x: 60, y: 440 },
        terminals: [{ id: 'T1', x: 250, y: 440, ops: [{ gate: 'ry', q: ['A'], angle: Math.PI / 8 }] }],
        intercoms: [{ id: 'P', x: 60, y: 440, zone: [0, 120], person: true, always: true, lines: ['Bzzz'] }],
        decor: [{ type: 'sign', x: 940, y: 340, lines: ['→'] }],
        door: null,
      },
      // Stage 7: controlled gates. A and B start 0 0 and need to be 1 1, a staircase: X on A, then
      // CX from A to B (B flips because A is 1). Then C and D start 0 0 and need to be 1 1 too,
      // with X on C, H on D and CZ: X on C, then H, CZ, H on D (with C at 1, CZ turns D's + into
      // −, and H turns that into 1). (The Professor's lines are placeholders for now.)
      {
        id: 'controlled',
        name: 'Stage 7: Controlled Gates',
        title: ['STAGE SEVEN', 'CONTROLLED GATES'],
        goal: 'Raise A and B with X and CX at T1. Then raise C and D with X, H and CZ at T2.',
        gates: ['x', 'cx', 'h', 'cz'],
        concept:
          'A controlled gate acts on its target only when its control is 1. CX flips the target; CZ flips the target’s phase, which H turns into a flip you can see.',
        qubits: [
          { id: 'A', init: '0', role: 'platform' },
          { id: 'B', init: '0', role: 'platform' },
          { id: 'C', init: '0', role: 'platform' },
          { id: 'D', init: '0', role: 'platform' },
        ],
        spawn: { x: 16, y: 480 },
        solids: [
          { kind: 'ground', x: 0, y: 480, w: 130, h: 60 }, // the start: the player, the Professor, T1
          { kind: 'ground', x: 350, y: 240, w: 150, h: 300 }, // past B: T2
          { kind: 'ground', x: 800, y: 160, w: 160, h: 380 }, // past D: out to the right
        ],
        platforms: [
          // A staircase, 80 a step: start 480, A raised 400, B raised 320, T2's ground 240. Lowered,
          // each is level with the start, and two steps (160) under the next.
          { q: 'A', x: 130, w: 110, y0: 480, y1: 400, need: 1 },
          { q: 'B', x: 240, w: 110, y0: 480, y1: 320, need: 1 },
          // Raised C is level with T2's ground, raised D 80 above it, and the way out 80 above that.
          // Lowered, each is 80 under T2's ground (a jump back) and 160 under the next step.
          { q: 'C', x: 500, w: 150, y0: 320, y1: 240, need: 1 },
          { q: 'D', x: 650, w: 150, y0: 320, y1: 160, need: 1 },
        ],
        professor: { x: 40, y: 480 },
        terminals: [
          { id: 'T1', x: 100, y: 480, ops: [{ gate: 'x', q: ['A'] }, { gate: 'cx', q: ['A', 'B'] }] },
          {
            id: 'T2',
            x: 470,
            y: 240,
            ops: [{ gate: 'x', q: ['C'] }, { gate: 'h', q: ['D'] }, { gate: 'cz', q: ['C', 'D'] }],
          },
        ],
        intercoms: [
          { id: 'P', x: 40, y: 480, zone: [0, 90], person: true, always: true, lines: ['Bzzz'] },
          { id: 'P2', x: 380, y: 240, zone: [350, 440], person: true, always: true, reach: true, yell: true, lines: ['Bzzz'] },
        ],
        decor: [{ type: 'sign', x: 940, y: 120, lines: ['→'] }],
        door: null,
      },
      // Stage 8: entanglement. A and B start in the Bell state Φ+, (00 + 11)/√2: a look at either,
      // or a step onto either, settles both the same way, lowered (a bridge) or raised (a step
      // up). Either way is a way on. Then C and D start 0 0 and need to be 1 1, with only H on C
      // and CX from C to D: that makes Φ+ again, and a look shows 1 1 half the time (0 0: try
      // again). (The Professor's lines are placeholders for now.)
      {
        id: 'entanglement',
        name: 'Stage 8: Entanglement',
        title: ['STAGE EIGHT', 'ENTANGLEMENT'],
        goal: 'A and B are entangled: either way they settle, cross. Then raise C and D with H and CX at T1, and a look.',
        gates: ['h', 'cx'],
        concept:
          'Entangled qubits have no state of their own, only a shared one. In the Bell state Φ+ each is 50/50, but they always agree: measure one, and the other settles the same way at once.',
        qubits: [
          { id: 'A', init: '0', role: 'platform' },
          { id: 'B', init: '0', role: 'platform' },
          { id: 'C', init: '0', role: 'platform' },
          { id: 'D', init: '0', role: 'platform' },
        ],
        prep: [{ gate: 'h', q: ['A'] }, { gate: 'cx', q: ['A', 'B'] }],
        spawn: { x: 16, y: 370 },
        solids: [
          { kind: 'ground', x: 0, y: 370, w: 150, h: 170 }, // the start
          { kind: 'ground', x: 450, y: 370, w: 110, h: 170 }, // past B, 70 up from lowered and down from raised: T1
          { kind: 'ground', x: 800, y: 130, w: 160, h: 410 }, // past D: the exit
        ],
        platforms: [
          // Lowered, 70 under the start and T1's ground; raised, 70 above them. Both lowered or both
          // raised is a way across.
          { q: 'A', x: 150, w: 150, y0: 440, y1: 300, need: 0 },
          { q: 'B', x: 300, w: 150, y0: 440, y1: 300, need: 0 },
          // A staircase, 80 a step: T1's ground 370, C raised 290, D raised 210, the exit 130.
          // Lowered, each is 80 under T1's ground (a jump back) and 160 under the next step.
          { q: 'C', x: 560, w: 120, y0: 450, y1: 290, need: 1 },
          { q: 'D', x: 680, w: 120, y0: 450, y1: 210, need: 1 },
        ],
        professor: { x: 50, y: 370 },
        terminals: [{ id: 'T1', x: 530, y: 370, ops: [{ gate: 'h', q: ['C'] }, { gate: 'cx', q: ['C', 'D'] }] }],
        intercoms: [
          { id: 'P', x: 50, y: 370, zone: [0, 100], person: true, always: true, lines: ['Bzzz'] },
          { id: 'P2', x: 480, y: 370, zone: [450, 520], person: true, always: true, reach: true, yell: true, lines: ['Bzzz'] },
        ],
        decor: [],
        door: { x: 925, y: 130, key: null, lock: [] },
      },
    ],
  },
];

// Stage k of a level made of stages (the tutorial) as a level of its own: the stage's qubits,
// gates and room, under the level's id, name and stars. The first stage opens with the level's
// title card; later ones, and a reset, with their own. `next`: there is a stage after this one.
export function stageOf(level, k = 0) {
  if (!level || !level.stages) return level;
  const stage = level.stages[k];
  return {
    ...level,
    ...stage,
    id: level.id,
    name: level.name,
    stageIndex: k,
    stageName: stage.name,
    stageTitle: stage.title,
    title: k === 0 ? level.title : stage.title,
    next: k + 1 < level.stages.length ? level.stages[k + 1].id : null,
  };
}

// Bonus levels: only in "Choose level", after the climb's floors and the terrace.
export const BONUS_LEVELS = [
  {
    id: 'broken',
    name: 'Broken Terminal',
    tag: 'Bonus level 1',
    gates: ['ry', 'h', 'cx'],
    torch: 'dead',
    qubits: [
      { id: 'P', init: '0', role: 'platform' },
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
    ],
    spawn: { x: 30, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'stand', x: 335, y: 340, w: 110, h: 14 },
      { kind: 'ground', x: 730, y: 240, w: 230, h: 300 },
    ],
    platforms: [
      { q: 'P', x: 200, w: 84, y0: 470, y1: 360, need: 1 },
      { q: 'A', x: 500, w: 80, y0: 420, y1: 290, need: 1 },
      { q: 'B', x: 640, w: 80, y0: 380, y1: 240, need: 1 },
    ],
    // A weak spare: from the ledge the beam reaches A, never B.
    battery: { x: 350, y: 340, range: 170, where: 'on the middle ledge' },
    terminals: [
      { id: 'T1', x: 96, y: 440, ops: [], broken: { every: 1.5, ops: [{ gate: 'ry', q: ['P'], angle: Math.PI / 2 }] } },
      {
        id: 'T2',
        x: 420,
        y: 340,
        ops: [],
        broken: { every: 1.5, ops: [{ gate: 'h', q: ['A'] }, { gate: 'cx', q: ['A', 'B'] }, { gate: 'cx', q: ['A', 'B'] }, { gate: 'h', q: ['A'] }] },
      },
    ],
    door: { x: 900, y: 240, key: null, lock: [] },
    shortest: 0,
    goal: 'Your flashlight is dead and both terminals here are broken, stuck in loops. Ride P up to the middle ledge, fit the spare battery there, then get A and B raised together to reach the exit.',
    goalAfterBattery: 'Spare battery fitted, but it is weak: from this ledge the beam reaches A and not B. T2 keeps looping H, CX, CX, H. Get A and B raised together.',
    concept:
      'A broken terminal keeps applying its gates on a timer. RY(π/2) is a quarter turn, so P goes 0, superposed, 1, superposed and round again. T2\'s loop of H, CX, CX, H undoes itself every four steps, so on its own B never rises. A measurement breaks the loop: a CX that finds A a certain 1 copies that 1 onto B.',
    hints: [
      'T1 turns P a quarter turn every 1.5 seconds: lowered, superposed, raised, superposed. Jump on as it rises and get off onto the ledge before the next tick.',
      'Pick up the battery on the ledge. It is weak: the beam reaches A but not B. Hold it on A while A is superposed until it collapses. If it reads 0, wait for the loop to make it superposed again, and look again.',
      'With A a certain 1, the loop leaves it raised except for one tick (between the two H gates), and raises B for one tick (1.5 seconds), right after the CX. Stand on raised A, watch T2\'s screen, and jump to B as it rises. If A is only raised between the two Hs and B never rises, A was caught in the wrong part of the loop: look at it again while it is superposed.',
    ],
    takeaway:
      'Left alone, H, CX, CX, H took A and B round in a loop that never left B certain. Your look made A an ordinary 1, and from then on each CX copied it onto B: a measurement changed what the same gates did.',
  },
  {
    id: 'shuffle',
    name: 'SWAP Shuffle',
    tag: 'Bonus level 2',
    gates: ['x', 'swap'],
    qubits: [
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'C', init: '0', role: 'platform' },
    ],
    spawn: { x: 30, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'ground', x: 550, y: 220, w: 410, h: 320 },
    ],
    platforms: [
      { q: 'A', x: 160, w: 80, y0: 450, y1: 330, need: 0 },
      { q: 'B', x: 290, w: 80, y0: 470, y1: 370, need: 1 },
      { q: 'C', x: 420, w: 80, y0: 470, y1: 290, need: 1 },
    ],
    terminals: [
      // delay 0: these SWAPs send the platforms off at once, without a countdown.
      { id: 'T1', x: 96, y: 440, ops: [{ gate: 'x', q: ['A'] }, { gate: 'swap', q: ['A', 'B'], delay: 0 }, { gate: 'swap', q: ['B', 'C'], delay: 0 }] },
    ],
    door: { x: 900, y: 220, key: null, lock: [] },
    deterministic: true, // can be solved with nothing left to chance
    shortest: 5,
    goal: 'A, B and C start lowered: 0 0 0. You need A lowered and B and C raised, 0 1 1, to cross to the exit. T1 has X on A and two SWAPs, nothing else.',
    concept:
      'SWAP exchanges the states of two qubits: here the two platforms trade places. With X only on A, the way to set B and C is to make a 1 on A and pass it down the line. These are ordinary bits being shuffled: no superposition, no measurement.',
    hints: [
      'X raises A. SWAP A and B then moves that 1 over to B and brings B\'s 0 back to A.',
      'You need two 1s. The 1 on B has to move on to C before you make the next one on A and pass it to B.',
      'X, SWAP A and B, X, SWAP B and C, SWAP A and B: five gates, and the platforms read 0 1 1.',
    ],
    takeaway:
      'SWAP moved each 1 you made without copying it, so two Xs were enough for two 1s. Here the bits were ordinary ones; in Bonus level 3 the same gate carries a superposition across the lab.',
  },
  {
    id: 'channel',
    name: 'Quantum Communication',
    tag: 'Bonus level 3',
    gates: ['h', 'swap', 'z', 'x'],
    torchOff: true,
    qubits: [
      { id: 'Q', init: '0', role: 'platform' },
      { id: 'R', init: '0', role: 'platform' },
      { id: 'S', init: '0', role: 'platform' },
    ],
    spawn: { x: 30, y: 450 },
    solids: [
      { kind: 'ground', x: 0, y: 450, w: 150, h: 90 },
      { kind: 'ground', x: 810, y: 450, w: 150, h: 90 },
      { kind: 'stand', x: 820, y: 270, w: 140, h: 14 },
    ],
    platforms: [
      { q: 'Q', x: 160, w: 80, y0: 455, y1: 360, need: 1 },
      { q: 'R', x: 720, w: 80, y0: 455, y1: 360, need: 1 },
      { q: 'S', axis: 'x', x0: 235, x1: 420, y: 230, w: 110, need: 1 },
    ],
    lights: [{ x: 475, y: 70, angle: Math.PI / 2, spread: 0.3, range: 430, kind: 'normal' }],
    terminals: [
      { id: 'T1', x: 100, y: 450, ops: [{ gate: 'h', q: ['Q'] }, { gate: 'swap', q: ['Q', 'R'] }, { gate: 'z', q: ['R'] }, { gate: 'x', q: ['S'] }] },
      // On Bob's side, under the exit: a SWAP to send a platform back, so a player left there can get home.
      { id: 'T2', x: 880, y: 450, ops: [{ gate: 'swap', q: ['Q', 'R'] }] },
    ],
    decor: [
      { type: 'sign', x: 16, y: 120, lines: ['ALICE'] },
      { type: 'sign', x: 846, y: 120, lines: ['BOB'] },
    ],
    door: { x: 900, y: 270, key: null, lock: [] },
    deterministic: true, // can be solved with nothing left to chance
    shortest: 7,
    bonus: {
      sequences: [{ q: 'Q', gates: ['h', 'swap', 'swap', 'h'], value: 1, untouched: true }],
      text: 'Built an X from H, Z, H with nothing seeing the qubit on the way',
    },
    goal: 'Send Q\'s state across to Bob\'s platform R and back so that it comes home as 1, then ride it over to the exit above Bob.',
    concept:
      'SWAP trades the states of two qubits: here the platforms Q and R change places, so a state really crosses the room. Any light on the way is a measurement, the way quantum key distribution spots an eavesdropper. H, then Z, then H adds up to an X, but only if nothing looks at the qubit in between.',
    hints: [
      'Z at T1 acts on R, over on Bob\'s side, and R is a plain 0, so on its own Z does nothing. SWAP sends Q\'s state over to R\'s place (and R\'s back): watch the arrows, then the platforms trade places.',
      'The backup light in the middle sees any superposition crossing under it. X at T1 slides the shield S under the light. Your own flashlight would see it too: do not shine it.',
      'With the shield in place: H, SWAP, Z, SWAP, H makes Q a certain 1. Then SWAP once more and jump onto the raised platform before it leaves: it carries you to Bob\'s side, under the exit. Stuck down on Bob\'s side? T2 there swaps Q and R back, so you can ride home.',
    ],
    takeaway:
      'The light in the middle was an eavesdropper. With the channel shielded, your state crossed the room, picked up Bob\'s Z and came back, and H, Z, H made an X.',
  },
  {
    id: 'channel-emergency',
    name: 'Emergency Channel',
    tag: 'Bonus level 4',
    gates: ['h', 'swap', 'z', 'x'],
    torchOff: true,
    qubits: [
      { id: 'Q', init: '0', role: 'platform' },
      { id: 'R', init: '0', role: 'platform' },
      // The emergency light damps whatever is not certainly 0, so here the shield blocks
      // the light in state 0, and starts in state 1, parked out of the light.
      { id: 'S', init: '1', role: 'platform' },
    ],
    spawn: { x: 30, y: 450 },
    solids: [
      { kind: 'ground', x: 0, y: 450, w: 150, h: 90 },
      { kind: 'ground', x: 810, y: 450, w: 150, h: 90 },
      { kind: 'stand', x: 820, y: 270, w: 140, h: 14 },
    ],
    platforms: [
      { q: 'Q', x: 160, w: 80, y0: 455, y1: 360, need: 1 },
      { q: 'R', x: 720, w: 80, y0: 455, y1: 360, need: 1 },
      { q: 'S', axis: 'x', x0: 420, x1: 235, y: 230, w: 110, need: 0 },
    ],
    lights: [{ x: 475, y: 70, angle: Math.PI / 2, spread: 0.3, range: 430, kind: 'emergency' }],
    terminals: [
      { id: 'T1', x: 100, y: 450, ops: [{ gate: 'h', q: ['Q'] }, { gate: 'swap', q: ['Q', 'R'] }, { gate: 'z', q: ['R'] }, { gate: 'x', q: ['S'] }] },
      // On Bob's side, under the exit: a SWAP to send a platform back, so a player left there can get home.
      { id: 'T2', x: 880, y: 450, ops: [{ gate: 'swap', q: ['Q', 'R'] }] },
    ],
    decor: [
      { type: 'sign', x: 16, y: 120, lines: ['ALICE'] },
      { type: 'sign', x: 846, y: 120, lines: ['BOB'] },
    ],
    door: { x: 900, y: 270, key: null, lock: [] },
    deterministic: true, // can be solved with nothing left to chance
    shortest: 7,
    bonus: {
      sequences: [{ q: 'Q', gates: ['h', 'swap', 'swap', 'h'], value: 1, untouched: true }],
      text: 'Built an X from H, Z, H with nothing seeing the qubit on the way',
    },
    goal: 'The same channel, but the backup light is an emergency one. Make Q a certain 1 by way of Bob\'s Z, then ride it over to the exit above Bob.',
    concept:
      'An emergency light does not just look: it drains a qubit to its ground state, 0, whatever it was. That is amplitude damping, the way a real qubit loses its energy to its surroundings. Unshielded, any crossing comes out as 0, even the raised platform you ride at the end.',
    hints: [
      'SWAP sends Q\'s state to Bob\'s side, where Z at T1 can reach it, and brings R\'s state back. The platforms trade places under the light.',
      'The red light damps whatever crosses under it to 0. X at T1 slides the shield S under the light (this shield blocks it as 0).',
      'With the shield in place: H, SWAP, Z, SWAP, H, then SWAP once more and jump onto the raised platform to ride it to Bob\'s side. Stuck down on Bob\'s side? T2 there swaps Q and R back, so you can ride home.',
    ],
    takeaway:
      'The emergency light was not an eavesdropper but a drain: it pulled everything down to 0. Real qubits leak their energy the same way, which is why they have to be shielded from their surroundings.',
  },
  {
    id: 'decoherence',
    name: 'Decoherence Time',
    tag: 'Bonus level 5',
    gates: ['h', 'z', 'cz'],
    qubits: [
      { id: 'P', init: '0', role: 'platform' },
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
    ],
    spawn: { x: 40, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'stand', x: 335, y: 340, w: 110, h: 14 },
      { kind: 'ground', x: 760, y: 160, w: 200, h: 380 },
    ],
    platforms: [
      { q: 'P', x: 200, w: 84, y0: 505, y1: 395, need: 1 },
      { q: 'A', x: 490, w: 80, y0: 340, y1: 220, need: 0 },
      { q: 'B', x: 620, w: 80, y0: 430, y1: 250, need: 1 },
    ],
    lights: [
      { x: 242, y: 70, angle: Math.PI / 2, spread: 0.34, range: 480, kind: 'weak' },
      { x: 595, y: 40, angle: Math.PI / 2, spread: 0.55, range: 470, kind: 'weak' },
    ],
    terminals: [
      { id: 'T1', x: 96, y: 440, ops: [{ gate: 'h', q: ['P'] }, { gate: 'z', q: ['P'] }] },
      { id: 'T2', x: 392, y: 340, ops: [{ gate: 'h', q: ['A'] }, { gate: 'z', q: ['A'] }, { gate: 'h', q: ['B'] }, { gate: 'cz', q: ['A', 'B'] }] },
    ],
    door: { x: 900, y: 160, key: null, lock: [] },
    noLuck: true, // beat the faulty lights to every superposition, and nothing is left to chance
    deterministic: true, // can be solved with nothing left to chance
    shortest: 12,
    goal: 'Raise P to reach the middle, then set A lowered and B raised to cross to the exit. Faulty lights hang over every platform: each superposition has only a few seconds.',
    concept:
      'Decoherence: a qubit cannot stay in superposition for ever, because its surroundings keep looking at it. The faulty lights here are slow, but every superposition you make has a deadline, even while you work at a terminal. CZ applies Z to one qubit when the other is 1.',
    hints: [
      'The faulty lights take a few seconds to collapse a superposition, but they always get there. Plan your gates, then apply them quickly.',
      'At T1, H, Z, H on P is an X: three gates before the light catches P. (A lucky collapse to 1 also works.)',
      'At T2, A must end lowered and B raised. B only flips through H, Z, H, and its Z can only come from CZ, which needs A in state 1.',
      'The full recipe at T2: H, Z, H on A (now 1); H on B; CZ; H on B (now 1); H, Z, H on A (back to 0).',
    ],
    takeaway:
      'Every superposition here had a deadline, set by the faulty lights. Real qubits have one too, called the decoherence time, and a quantum computer has to finish its gates inside it.',
  },
  {
    id: 'rabi',
    name: 'The Watched Qubit',
    tag: 'Bonus level 6',
    gates: ['ry', 'x'],
    torchOff: true,
    qubits: [
      { id: 'P', init: '0', role: 'platform' },
      { id: 'A', init: '0', role: 'platform' },
      { id: 'B', init: '0', role: 'platform' },
      { id: 'S', init: '0', role: 'platform' },
    ],
    spawn: { x: 40, y: 440 },
    solids: [
      { kind: 'ground', x: 0, y: 440, w: 150, h: 100 },
      { kind: 'stand', x: 335, y: 360, w: 110, h: 14 },
      { kind: 'ground', x: 760, y: 180, w: 200, h: 360 },
    ],
    platforms: [
      { q: 'P', x: 200, w: 84, y0: 445, y1: 320, need: 0 },
      { q: 'A', x: 490, w: 80, y0: 360, y1: 240, need: 0 },
      { q: 'B', x: 620, w: 80, y0: 450, y1: 270, need: 1 },
      // The shield: parked out of the way, and fast, so that it cuts A's and B's waves together.
      { q: 'S', axis: 'x', x0: 240, x1: 478, y: 150, w: 234, need: 1, speed: 1000, steady: true },
    ],
    cavities: [
      { x: 200, w: 84, y: 490, to: 300, dir: 'up', rate: Math.PI / 2 },
      { x: 482, w: 226, y: 75, to: 485, dir: 'down', rate: Math.PI / 2 },
    ],
    terminals: [
      { id: 'T1', x: 96, y: 440, ops: [{ gate: 'ry', q: ['B'], angle: Math.PI / 2 }] },
      { id: 'T2', x: 392, y: 360, ops: [{ gate: 'x', q: ['S'] }] },
    ],
    door: { x: 900, y: 180, key: null, lock: [] },
    shortest: 3,
    goal: 'Freeze P lowered and climb on, then get A lowered and B raised at the same moment to cross to the exit.',
    concept:
      'Rabi oscillation: the waves from a cavity turn a qubit round and round, 0, then +, then 1, then -, then 0 again. Watching stops it, the quantum watchdog (or Zeno) effect: a qubit that is lit, or stood on, is being measured all the time, so it cannot turn. Look away and it carries on from where it was.',
    hints: [
      'P never stops turning while nothing watches it. Shine the flashlight (F) on P as it comes down to lowered: it freezes where it is, and stays put while it is lit or while you stand on it.',
      'A and B turn together, so they would freeze as 0 0 or 1 1. Before you cross, R_y(π/2) twice at T1 puts B half a turn ahead of A: whenever A is 0, B is 1.',
      'At T2, X slides the shield into the waves and freezes A and B together. Do it as A comes down to lowered, then light them up and cross.',
    ],
    takeaway:
      'The cavity kept the qubits turning, and only being watched stopped them. Measured often enough, a qubit cannot change at all: physicists call that the quantum Zeno effect, after the arrow paradox.',
  },
];

// A floor without `rooms` is a single room made of its own top-level fields.
export function roomsOf(level) {
  return level.rooms || [{ id: 'main', name: level.name, ...level }];
}

export const ROLE_NAME = {
  platform: 'platform',
  canister: 'canister qubit',
  sealed: 'sealed qubit',
  box: 'atom in the box',
  door: 'lock lamp',
  beast: 'mutated cat',
  player: 'you',
  cargo: 'canister',
  friend: 'qubit',
};

// What 0 and 1 mean for each role, in words.
export const ROLE_WORDS = {
  platform: ['lowered', 'raised'],
  box: ['alive', 'dead'],
  beast: ['cute', 'monster'],
  player: ['on the lower path', 'on the upper path'],
};
