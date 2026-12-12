# Blackout Lab
By Team Qute Bits.

A 2D platformer where the level is a quantum circuit. The power is out in a quantum computing building and the lift platforms have become entangled with the lab's qubits. A platform in superposition is in two places at once until your flashlight lights it, because light is a measurement. Over seven floors you apply gates at terminals, carry a sealed qubit between rooms, save a cat, teleport a door key, and cross a floor with no light at all. Then you climb to the roof and bring the power back.

**Theme:** Quantum Playground + Quantum Unlocked &nbsp;·&nbsp; **Runs in:** any modern browser, nothing to install &nbsp;·&nbsp; **Licence:** MIT

This effort is supported by Qollab & IonQ.

> Team Members: Yusuf Ahmed, Dev Chauhan, Ayesha Iqbal.

> Qollab Project Page: https://qollab.xyz/u/D3vsinh/blackout-lab-educational-game

## How to run it

Blackout Lab is a static web page: HTML, CSS and plain JavaScript, with no server code, no build step to play it and nothing to install. Use a recent Chrome, Edge, Firefox, Safari, Brave or Opera on a computer with a keyboard.

- **On the web:** publish the repository with GitHub Pages (Settings → Pages → deploy from the branch, root folder) and open the site. `index.html` is the game.
- **From one file, offline:** download [`dist/blackout-lab.html`](dist/blackout-lab.html) and double-click it. It is the whole game in a single file, and works from disk with no server. Its fonts are built in, so it looks the same offline.
- **From a copy of the repository:** browsers will not run the split-up source files from `file://`, so either open `dist/blackout-lab.html` or serve the folder with any static server, for example `npx serve .` or `python3 -m http.server`, then open the address it prints.

## How to play

One control scheme on every level, in four groups. Whatever Enter will act on is marked with a ↵ tag in the game.

| Key | Action |
| --- | --- |
| **Move** | |
| ← → or A D | Walk |
| Space, ↑ or W | Jump |
| **Act** | |
| Enter, ↓ or S | The one action key: apply the highlighted gate at a terminal, talk, go through a room door, try a lock, dock a canister, pet the cat, crank a generator, call the Professor in front of an intercom, and move his bubble on |
| 1, 2, 3… or a click | Apply a terminal's gate directly, by its number |
| Q / E (also [ / ], comma / full stop) | At a terminal: change the highlighted gate (a quiet fallback; the prompts show numbers) |
| **Look** | |
| F | The flashlight: held down to shine (Hold mode), or pressed to switch it on and off (Switch mode, in Options). It aims itself at the nearest thing in front that it can measure (a superposed platform, a lock panel, the dock, the beast's face) |
| I / K, or the mouse | Adjust the aim by hand (I / K win over the auto-aim for a moment); with Mouse Aim on in Options, the mouse while it is over the game |
| **Help** | |
| H | Call the Professor at an intercom (or show a hint); moves his bubble on, and repeats a line just closed |
| T | Describe what is around you (for screen readers) |
| P | Pause and options |
| Hold R | Restart the floor (half a second, with a ring filling round the player; the Restart floor button is instant) |
| M | Sound on or off |
| Main menu (top right) | Back to the title screen from anywhere, including the cleared-floor, pause and out-of-lives screens |

- Every moving platform is a qubit. State `0` parks it lowered, state `1` parks it raised.
- A platform in superposition is drawn as dotted outlines at both heights.
- Hold the flashlight beam on an outline for about half a second and the qubit is measured. It collapses to one height, at random, with the odds shown in the rack.
- Touching is measuring too. Land on either outline of a superposed platform and it collapses, by the Born rule (50/50 after an H): you land if it went to the height you touched, otherwise you drop past it. And if a gate leaves the platform you are standing on in superposition, your touch measures it at once: you stay on if it collapses where you stand, and fall if it goes to the other height. (A gate is taken as instantaneous; only a steady drive, like a cavity's, can be frozen by watching it.)
- Standing at a terminal shows its gates with their numbers. Enter applies the highlighted one, and 1, 2, 3 or a click apply one directly, while you can still move and look; platforms move as soon as a gate is applied. Nothing shuts you in at a terminal. An exit opens by itself once every lock lamp is certain and matches the key (except floor 6's, whose lock runs its own gates before reading).
- Each gate pops up over the qubits it acts on, and while you hold the canister the panel shows it enlarged with its state (or its entangled partners).
- From floor 3 you carry a **canister** holding one sealed qubit. No light gets in, so the flashlight cannot read it. Dead terminals still have a canister port: plug in and the port applies a CX with the canister as control.
- The title screen's side panel says where the game was made and links to its Qollab and GitHub pages (fill in the two empty `href` attributes in the `about` block of `index.html`, then rebuild the single file; until then each line reads "link not added yet").
- Falling into the gap costs one of three lives, and you are back at the last terminal you used (or the room's start) with every qubit just as you left it (every gate applied so far still applied). Lose all three and the floor starts over from the beginning. Restart floor (R, or the button in the top bar) is a fresh attempt: three lives and no falls. A fall always costs the No falls star, Unlimited Lives or not. At the end of a level, Enter takes Next, and the arrow keys (or W A S D) move between Next, Restart floor and Back to title. Unlimited Lives is under Options (on the title screen and in the pause menu). "Choose level" on the title screen (and the level list in the pause menu) jumps to any level.
- **Stars**: one for clearing a floor and one for clearing it without a fall, and on a floor that can be solved without luck, one for the fewest gates with nothing left to chance and one for its own no-luck solution. A floor that needs luck has just those first two. No star rewards luck or speed, and hints cost nothing. Each level in the lists shows its stars (filled once earned, and kept) and its best time; the title shows the total.
- **Options** (a collapsible panel on the title screen, also shown on the pause screen), each a name with its choices: **Flashlight Switch** (Hold F, or Press F to switch it on and off), **Mouse Aim** (Off by default; On, the mouse aims the flashlight while it is over the game) and **Reset Progress** (Press to Reset, then press again to confirm), which clears every star and best time.

The **circuit** you have built on this floor is drawn under the game, whole, with a meter icon and its result for every observation (**Collapse** moves it into the rack on the right, where it scrolls sideways). The rack starts with the floor's **goal**, then the **probability** of 0 and 1 for every qubit plus the joint outcomes of anything entangled, **lab notes** with a concept explanation, hints and an event log, and last "This floor as Qiskit code" (the same circuit as code you can paste into a notebook).

### Developer options

The title screen has a collapsible **Developer options** panel, under the credits; the pause screen shows the same panel, next to a reminder of the controls. The browser remembers them (`localStorage`).

| Option | What it does |
| --- | --- |
| Swap delay | How long SWAP waits, counting down with its arrows showing, before the platforms set off: 1 to 5 seconds, 3 by default (3, 2, 1, SWAP!). |
| Panel position | Right (the normal layout) or Bottom: the rack moves under the game, with its modules side by side. |
| Circuit always adds to the right | Every new step in the circuit gets its own column after everything before it, instead of moving left into the first free column. |
| Lock In to Text | Off by default. While the Professor's bubble (or anyone's) is up, the player cannot move and the floor waits: lights, swaps, broken terminals and the beast's paws all stop, and the clock was already stopped. Once a line has been up half a second, any key moves it on, or closes it after the last line (the bubble shows "any key ▸" or "any key ✓"); keys before then do nothing. Tab does not count (it moves focus), and screen readers hear "Press any key for more" or "Press any key to go on" after each held line. A bubble the player asked for (H or ↵ at an intercom, or ↵ to talk to someone) has no wait: the next key moves it on. When it closes, an arrow held down (← → or A D, the one that closed it included) walks on at once; other held keys count again from their next press, so a jump does not carry over. P still pauses, M mutes and T describes. At a terminal, a number key or ↵ applies the gate at once and closes the bubble. One-line reactions such as "That was lucky!" do not lock, and H does not repeat a line while the option is on (in the tutorial, H still has the Professor say his last lines again). |

Five earlier developer options are now simply how the game plays, always on, with no switch: touch-collapse, instant response, the passive terminal, the canister view and show gates (`ALWAYS_ON` in `game/game.js`). The keyboard flashlight became the Flashlight mode in Options. To add an option: put its default in `DEV_DEFAULTS` in `game/game.js`, add a switch to the `dev` block in `index.html`, and list it in `devSwitches` in `game/ui.js`.

## The seven floors

| Floor | What happens | What it teaches |
| --- | --- | --- |
| 1 Superposition | H, then look, until two platforms land raised. | H makes a 50/50 superposition; looking collapses it; a bad result can only be retried, not undone. |
| 2 Certainty and Interference | X, H and Z on three platforms. Its extra stars are for solving it without luck: H then X on the middle one and H·Z·H on the last one, with nothing measured, in six gates. | X is a certain flip. Z changes nothing you can see, yet H·Z·H is an X: phase is real, and interference turns it into certainty if you do not look in between. |
| 3 The Sealed Canister | Carry the canister; entangle it with a platform through a port; set a one-lamp exit key. | You cannot look inside the canister, but entangling it with a platform and looking at the platform measures both. |
| 4 Low Battery | The flashlight flickers, and dies as you reach the ledge with the battery station. The terminal on that ledge drives a platform far across the room. Two-lamp exit key. | You can only observe what your light reaches, so a 50/50 you cannot check from where you stand costs a trip each time it lands wrong. |
| 5 Schrödinger Lab | The Professor's cat is in a box whose atom is entangled with the canister at the top of the room. A broken bridge on the way holds only when both halves are in state 1. | Nothing done to one half of an entangled pair changes the other's odds. Bring them together and one CX undoes the entanglement, but only while the box is still shut. Only one bridge half has an H; the other can only follow it through a CX, so the two rise or fall together. |
| 6 Alice and Bob | Two rooms. The platform on the way to Alice can only be put in superposition and observed, which is why Bob cannot go himself. Share an entangled pair, carry half to Alice, read her two bits, walk them back, apply Bob's fix, open the exit. | Quantum teleportation, complete: the lock checks Bob's qubit against its own, so both the X and the Z correction matter, and the two bits have to be carried on foot. |
| 7 Lights Out | The flashlight is dead. Five platforms, one of which has to end up lowered, and a three-lamp key on a ledge at the top left. | With no way to look and retry, only gates with a certain result will do: H·Z·H, H undoing H, H telling \|+⟩ from \|−⟩, and a CX that separates an entangled pair. |

The last exit leads up to the terrace. There are no qubits there: crank the generator, the building's lights come back, and the Professor, Alice, Bob and the cat come out for a short ending. The final screen offers a return to the start or a replay of any floor.

Exit locks are made of qubit lamps, each labelled with the qubit behind it; those qubits are shown in yellow in the rack. A lock is read by flashlight or by pressing Enter beside it (Enter only on floor 6), and opens when the lamps match the key shown above them. A wrong key clears the lamps; on floor 6 it also uses up the teleported key, and a fresh one is prepared.

## Bonus levels

Bonus levels are reached only from "Choose level" (on the title screen and in the pause menu), under their own heading. They are not part of the climb: finishing one leads to the next bonus level or back to the title, running out of lives restarts it, and its stars do not count towards the ending.

| Bonus level | What happens | What it teaches |
| --- | --- | --- |
| 1 Broken Terminal | Your flashlight is dead and both terminals are broken, stuck in loops you cannot touch. T1 turns platform P by R_y(π/2) every 1.5 seconds (lowered, superposed, raised, superposed): ride it up as it rises. On the ledge, a weak spare battery whose beam reaches A but not B, and T2 looping H on A, CX A to B, CX, H. Look at A until it reads 1 at the right point in the loop (caught just before the first H, it stays uncertain through the CXs: look again); from then on each cycle raises B for one tick (1.5 seconds), and you jump from A to B to the exit. | A gate sequence that undoes itself never leaves B certain, but one measurement changes what the same gates do: once A is an ordinary 1, the CX copies it onto B. |
| 2 SWAP Shuffle | A, B and C start at 0 0 0 and must read 0 1 1 to make a way across. T1 has only X on A, SWAP A and B, and SWAP B and C, and here the swaps go at once. X, SWAP A B, X, SWAP B C, SWAP A B does it; five gates earns the fewest-gates star. No superposition, no flashlight needed. | SWAP moves a state without copying it: ordinary bits, shuffled down a line. |
| 3 Quantum Communication | T1 offers H on Alice's platform Q, SWAP with Bob's platform R, Z on R, and X on the shield S. SWAP makes the two platforms trade places (after the swap delay, with arrows showing where each goes), so Q's state really crosses the room, under a backup light. Shielded, H, SWAP, Z, SWAP, H makes Q a certain 1; a last SWAP carries the player on it to the exit above Bob. The flashlight starts switched off, and luck can also win. Stranded down on Bob's side? T2 there swaps Q and R back, so a platform can carry you home. | Any light is a measurement, the way quantum key distribution spots an eavesdropper. SWAP moves a state between qubits. H, Z, H makes an X only if nothing looks in between. |
| 4 Emergency Channel | The same channel (T2 on Bob's side included) with a red emergency light: any unshielded crossing comes out as 0, even the raised platform you ride. The shield blocks the light in state 0. | Amplitude damping: the environment drains a qubit to 0. |
| 5 Decoherence Time | Faulty lights over every platform. At T1, H, Z, H raises P before the light collapses it. At T2, A must end lowered and B raised, with H and Z on A, H on B and a CZ between them: H Z H on A, H on B, CZ, H on B, H Z H on A. | Every superposition has a deadline (the decoherence time). CZ applies Z to one qubit when the other is 1. |
| 6 The Watched Qubit | Cavity waves keep P, A and B turning (Rabi oscillation). Freeze P lowered with the flashlight (it starts off) and stand on it to keep it there. A and B turn together, so R_y(π/2) twice at T1 puts B half a turn ahead; then X at T2 slides the shield S into the waves as A reaches 0, freezing the pair at 0 and 1, and the flashlight collapses them. | Rabi oscillation, and the quantum watchdog (Zeno) effect: a qubit that is watched all the time cannot change. |
| 7 Three Qubit Sandbox | No puzzle: explore any state of three qubits. T1 has X, Z, H and R_y(π/8) on A, CX and CZ from A to B, and SWAP A B and SWAP B C. All three raised make a staircase to a battery in the top right (the flashlight starts dead); the exit, bottom right, is open the whole time. No intercom. Its own two stars: **Get the Battery** and **Make 3 Qubit Entanglement** (all three in one entangled state, such as H, CX, SWAP B C, CX). |

### Story finale: The Beast on the Roof

Story mode's final level (formerly bonus level 7): it follows the last story level, and more levels will go in before it. It plays as a story level: a title card (FINAL LEVEL / THE BEAST ON THE ROOF) that holds the clock until the player moves or the intro ends, Enter (↵) shown over the terminals and the generator (1 works too), and R<sub>y</sub> written with a subscript. An intercom beside the stair door calls the Professor. Before the generator is cranked he says "You made it! Turn the crank on the generator to bring power back." In the fight (he went over the edge, onto an awning) he gives one line per call, in turn: what happened to the cat, how the terminals and the flashlight help, and that he is fine. His bubble shows at the bottom of the play area, clear of the fight. It opens like the ending on the terrace, but with a box in the middle of the roof and the terminals switched off. You walk to the generator and crank it, the lights come on, and the Professor, Bob, Alice and the cat come out. This time the cat hides in the box. Bob: "It's OK, here kitty kitty!" The Professor: "Don't open the box!" Bob opens it, and the radiation has turned the cat into a giant monster that rises behind the skyline: white, mangy and ragged, with glowing green slit eyes and long fangs over a shut snarl. The Professor: "Quick, we need to reverse this evolution!" One swipe sends Alice, Bob and the Professor off the building and brings down the string lights, and the lamp posts that held them burst and go dark; the monster screeches at you, mouth wide, and sinks into a mist, and the fight (and its music) begins. Nothing skips the scene: before the generator is on, Space just jumps (over the box, say) and Enter cranks the generator (or calls the Professor in front of the intercom), and once it is cranked, keys do nothing until the fight begins. (Restart floor, or holding R, starts straight at the fight.)

The cat is one qubit: **0 is cute, 1 is monster**, and it starts at 1.

- **The mist.** The monster's face is in plain view at the start. Once the paws start, a mist rolls in over it, and only the flashlight parts it. In the light you see what the cat certainly is, monster or cute; a cat in superposition is measured first (two glowing eyes are all that shows through the mist otherwise).
- **The paws** (three players wide, no arms) float free. They take turns: one rises to the top of the screen, follows you, stops for a moment to wind up (its shadow turns red), then drops straight down. Three times in ten it swipes instead: it comes down at one end of the roof, a red streak shows its path, and it sweeps along the roof to the other end, low enough to jump over. Caught by a paw (or off the edge), you are flattened and flung off the screen: a life lost, and you are back at the stair door with the cat exactly as you left it (every gate applied so far still applied). Out of lives, the level starts over.
- **Two terminals**, one on each side of the roof, each apply **R<sub>y</sub>(π/8)** with a single press of Enter or 1 (shown on the terminal panel). The cat answers at once: a paw rises straight over that terminal and smashes it, with no following and no wind-up, so run as soon as you press. The terminal comes back 10 seconds later.
- **Looking** is a measurement: the flashlight on the cat, which takes no aiming up or jumping, since a beam held level along the roof towards the middle finds it. Cute (0) comes up with chance sin^2(k pi/16) after k turns: a MEOW, and the fight ends. Monster (1) undoes every turn: it SCREECHES, shows itself out of the mist for two full seconds, and brings both paws straight down wherever they are. Eight turns with nobody looking make it certainly cute, and that ends the fight too.
- **Boss music** plays while it fights: an original chiptune loop (A minor, i VI iv V, 150 bpm), written note by note in `game/audio.js` with Web Audio, so there is no music file and nothing to license.
- Stars: tamed; the fewest gates with no luck (8); and deterministically made the cat cute (eight RY turns in a row, no look).

| Bonus level | What happens | What it teaches |
| --- | --- | --- |

They bring new pieces, which any floor can use:

- **Backup lights** shine a fixed cone. Solids and certain platforms cast shadows, so the lit area is traced around them. Like the flashlight, a light resting on a superposed platform measures it. A **normal** light is as quick as the flashlight; a **weak** (faulty) one, sparking at its lamp, takes five times as long; a red **emergency** light damps the qubit all the way to 0 (amplitude damping) in the flashlight's time, even from a certain 1. They stand in for decoherence: the environment watching your qubits, so they keep working while you are at a terminal.
- **Cavities** are a band of waves between two caps, fed with power through a waveguide from the edge of the room, turning every platform in the band round and round (a Rabi oscillation: Ry at a steady rate, 0, +, 1, -, 0). A state part way round is drawn as both pictures at once: the platform at its likelier position, as solid as the state is close to it, over faint 50/50 outlines. A watched platform (lit by the flashlight or a backup light, or stood on) does not turn: the quantum watchdog effect. A cavity is all or nothing: a shield (a `steady` platform) or a solid spanning the band's whole width empties it, and anything narrower does nothing; cleared, it fills again column by column and only drives once full. In a room with a cavity, platforms move while you are at a terminal, since timing is the puzzle there.
- **SWAP between two platforms** makes them trade places (where the two pass each other at one height, you stay on the one you are riding): after the swap delay, counted down on screen (3, 2, 1, SWAP!) while arrows show where each will go (time to jump on or off), the states are exchanged and each platform carries its old state to the other's place. Every other gate is greyed out until the swap has finished, and lights and cavities act on the platforms as they travel.
- **Broken terminals** cannot be used (Enter does nothing): each applies its own gates by itself, one every so often, round and round, whatever you do. Its cracked screen shows the gate it applies next and a bar filling up to it; a spark flies to the qubit just as the gate lands, and the gates show in the circuit as the floor's own (`# done by the floor itself` in the Qiskit code).
- **Weak spare batteries** (`range` on a battery) refit a dead flashlight with a shorter beam, so you can only observe what is close.
- **Instant SWAPs**: a SWAP can set its own delay (`delay: 0` sends the platforms off at once, with no countdown), whatever the developer option says.
- **Sideways platforms** keep one height and slide between two positions for 0 and 1, to open a way through or to block a light.
- **The I (identity) gate** does nothing to the state, listed as `qc.id()` in the Qiskit code, and **SWAP** is `qc.swap()`.
- **The Ry gate** turns a qubit part of the way round by an angle (a terminal's R_y(π/2) is a quarter turn); a cavity's drive shows in the circuit as one dashed RY box per stretch of driving, and as `qc.ry(angle, qubit)` in the Qiskit code.
- **The CZ gate** applies Z to one qubit when the other is 1 (it works the same both ways round), drawn as two joined dots, `qc.cz()` in the Qiskit code.

## Story mode

Story mode is the game as it is being built. **Enter the building** starts it, at Level 0, and it is listed first in "Choose level" (and in the pause menu's level list), ahead of the **Original levels** (the seven floors and the terrace) and the **Bonus levels**, which stay playable. Its finale is The Beast on the Roof (above). Story levels start lit and introduce one idea at a time, with the Professor talking over the building's intercoms.

- **The way in.** Every story level starts at the door you came in by, on the left. It stays shut: there is no going back out.
- **Title card.** Each story level opens with its name in block letters. The card goes, and the clock starts, as soon as the player moves.
- **Intercoms.** These are speaker boxes on the wall, set just before the terminal they go with, on the side the player walks in from (usually the left), so players try them first. In front of one, or anywhere its terminal can be used, an H shows above it (↵ right in front of it, when nothing else is in reach); press H (or Enter there) to call the Professor. His answer appears as a radio bubble with a lightning-bolt tail to the speaker, in the terminals' blue, and goes into the log. Walking, jumping, gates and the flashlight all keep working while the bubble is up. H or Enter moves it on (↵ ▸ shows when there is more) and clears it after the last line; so do using a terminal, walking into the bubble, and clicking its ✕. Time spent on the Professor's messages does not count towards the level's time. With **Automatic Hints** (Options, off by default), each intercom also speaks by itself the first time the player reaches it; otherwise intercoms speak only when called.
- **Character.** Under Options, four looks for the player: two men and two women, with different skin tones and hoodies. The chosen one is drawn large to the right of the options while they are open, and is remembered in this browser.
- **Stars in the pause menu.** The pause menu shows the level's stars, each marked earned or not yet. Story mode calls the same test by the same name: "No luck" wherever nothing may be left to chance.
- **New gates.** The lab notes mark a gate NEW in the first story level that uses it.
- **Lock lamps folded.** In the circuit, a lock's lamps share one "Lock" line until a gate touches one, so tall circuits fit better.
- **Missed a line?** H within a few seconds of a bubble closing brings its line back (away from other intercoms).
- **Unlock Code.** Under Options, a code unlocks every level. Otherwise each story level opens once the one before it is cleared.
- **The Professor answers events** (a level's `events`): picking up the flashlight, or a qubit measured to a given value, makes him cut in through an intercom, and can change what that intercom says when called.

| Story level | What happens | What it teaches |
| --- | --- | --- |
| 0 The Lobby | A bright lobby, laid out left to right; the player has no flashlight yet. X at T1 raises a platform (with the floor under everything). At T2, two platforms sit level with each other: X on the nearer one and then SWAP leave the far one raised and the near one lowered, steps up to the stair landing (any other combination leaves the next step out of reach). X at T3 sets the lock to the key, 1. The stair door opens at once, and the building shakes, cables spark and fall, and the lights go out. | X flips a qubit with certainty; SWAP exchanges two qubits; a lock reads its lamps. |
| 1 Superposition | Built from floor 1, in the dark. The flashlight lies on the floor in front of the player (FLASHLIGHT ACQUIRED!). A starts in superposition, with the only floor under it; the Professor answers each look at it ("That was lucky!" or "Bad luck!", then a hint about H). B starts lowered: H at T2, then look. C starts raised, out of reach: H at T3 works from raised too, then look until it is lowered. The intercoms by T2 and T3 speak only when called. | Superposition and measurement: H makes a 50/50 superposition from either state, and a look picks one at random. |
| 2 Measurement | Built from the SWAP Shuffle bonus level, with H in place of X. A starts lowered under an emergency light that shines on A alone and measures a superposition 2 s in: H at T1 and let the light look (or the flashlight), again until A comes up raised, the step up to T2's ledge. B, C and D start 0 0 0 and must read 0 1 1 to cross; T2 has H on B, SWAP B and C, and SWAP C and D. With no X, each 1 is made by H and a look at B, retried until it comes up 1, and passed down the line: a 1 on B, SWAP B and C, SWAP C and D, a 1 on B again, SWAP B and C. An intercom at the start ("…emergency lights…might collapse a superposition too") and one by T2. Stars: the exit and no falls. | Measurement: any light measures a superposition, not just the flashlight. Luck can be retried; SWAP moves a 1 without copying it. |
| 3 Phase | Built from floor 2, in three areas. A starts in \|+⟩ and B in \|−⟩, and the way on needs A lowered and B raised: H on each does it (or a lucky look). C starts \|+⟩: H then X raises it. D starts lowered with only H and Z at its terminal: H, Z, H raises it. The Professor speaks at each area, and at the stairs shows the phase dial, + and −. Stars: the exit, no falls, no luck. | Phase: \|+⟩ and \|−⟩ have the same odds but H tells them apart; Z changes only the phase, so H, Z, H is an X. |
| 4 Rotation | In three areas, with the R<sub>y</sub> gate (a sixteenth of a turn, π/8): eight of them take 0 to 1 with certainty. A needs eight at T1. B and C start \|00⟩ and must be \|01⟩; T2 has R<sub>y</sub> on B and SWAP: eight R<sub>y</sub> on B, then SWAP (or ride raised B across in the SWAP, for the Qubit Rider star). D is under a light that measures it 5.5 s into any superposition: eight R<sub>y</sub> quickly (taps while a gate is landing queue up). Stars: the exit, no falls, no luck, Qubit Rider. | A rotation takes a qubit part of the way round; enough of them flip it. A light watching a superposition measures it. |
| 5 Alone in the Dark (in progress) | The exit is above the entrance: climb right, then back left along the top. The flashlight starts flickering and dies a few steps in. A starts 0 and needs 1, with only H and Z (H, Z, H), under a lamp hanging from beneath the exit ledge that measures it 3 s into any superposition: with no flashlight, the lamp can also measure A for you (H, then let it look, and retry). B and C start \|+⟩ and must both be raised to reach the far wall; T2 has H on B, Z on C and SWAP: Z on C, SWAP, H on B, twice, no light needed. On the far wall: the spare battery and T3. D and E start \|+⟩; T3 has X on D and SWAP. Look at D with the flashlight, X if it came up 1, stand on lowered D and ride it across in the SWAP to the exit ledge. There, T4 has X on each of the lock's three lamps: the key is 101. An intercom before each terminal: the first says the flashlight is out and that H and Z together flip A, quickly, before the lamp collapses it; the second that SWAP lets H and Z flip both B and C; the third to get the battery, then collapse D and ride it with SWAP; the last to set the lock to 101. Stars: the exit, no falls, and the fewest gates: 13 or fewer, however the measurements came out (H, Z, H; six at T2; X and SWAP at T3, counting the X for D coming up 1; two X at T4; a lucky A, one H and the lamp finding it raised, saves two). | Gates alone can make a result certain; with no light of your own, a lamp that measures can be useful; a measurement plus a correction makes a known state. |
| 6 Control | Loosely based on The Sealed Canister. The Professor waits in the room, in person, with the qubit canister on the floor to his right: talk to him (H or Enter, from beside him on either side) and he hands it over (QUBIT CANISTER ACQUIRED!); run past and you pick it up anyway. With Automatic Hints on, he starts talking as you come up on his left. The canister qubit, Q, starts in state 0 and is the top line of the circuit. T1 has X on Q and CX Q to A: X, then CX, raises A. B starts \|+⟩; T2 has X on Q, H on B and CZ: with Q in state 1, CZ then H raises B. T3 has X on Q and CX Q to each lock lamp: the key is 011. The intercoms still call him, but his words come straight from him. At the exit the clock stops and he says goodbye before the end screen. Dr. Whiskers, the Professor's cat, is stuck on a narrow perch (C, raised) above the way in: CX Q to C at T1 (Q in state 1) lowers it, and she meows and jumps down to him ("There you are Dr. Whiskers!"). That gate is optional and not counted. Stars: the exit, no falls, fewest gates (6), and the optional Save Dr. Whiskers. | A controlled gate acts on its target only when the control is 1: CX flips it, CZ flips its phase. |
| 7 Entanglement | Two pairs of platforms, laid out left to right in steps of 60 px; each pair must be both raised to cross (lowered, either one leaves the next step out of reach). A and B start \|00⟩; T1 has X on A and CX A to B: X, then CX, raises both. C and D start \|00⟩; T2 has only H on C and CX C to D: H, then CX, makes the entangled (\|00⟩ + \|11⟩)/√2, linked by the entanglement lines raised to raised and lowered to lowered. One look at either settles both: \|11⟩ lets you across, \|00⟩ means H and CX again. An intercom before each terminal and one before the exit. Stars: the exit, no falls, and Fewest gates (no wasted gates): 2, and 2 more for each try at C and D (each outcome left to chance), so luck decides the count but never costs the star. | A CX from a certain control copies it; from a superposed control it entangles the two, and one measurement settles both. |
| 8 Communication | Pick up the canister (Q, state 0). A must be raised: from the left floor it is a jump up, then a step to the exit ledge above the way in. T1, far left, has Z on Q and CX Q to A; T2, far right, has H on Q; between them, two hops over a pit. A yellow light over everything between the terminals blinks: on for 2.4 s, off for 5.5 s (long enough to cross, with a moment to react), flickering for the last 0.7 s before it comes back on. On, it measures a canister in superposition carried under it within 0.3 s, and A with it if they are entangled. The sure way: over to T2 for H, back while the light is off for Z at T1, over again while it is off for H, then back for CX (H, Z, H makes 0 a certain 1), so the player has to cross both ways. Or carry the canister back after the first H through the lit light and hope it collapses to 1, which is luck. An intercom at the start. Stars: the exit, no falls, and No luck. | Carrying a superposition takes care: anything that looks at it on the way collapses it. A phase picked up far away (Z) changes the answer when the qubit comes back. |
| 9 Alice and Bob | A side quest in entanglement swapping, with Alice and Bob. You start by Bob with empty hands; Alice and Bob each hold their own qubit's canister. The door is on a ledge right above him, but its four-bit lock's code is unknown (????). Bob speaks when you meet him (three bubbles). Pick up the spare canister by Bob; ENTANGLE at his terminal (H on his qubit, then CX to the canister in your hand) pairs his qubit with it; carry it to the middle and press Enter to put it in the dock (two slots; Enter with empty hands takes back the one you stand nearer to). Take the spare by Alice, ENTANGLE it with her qubit at her terminal (she greets you), and dock it. DISENTANGLE at the middle terminal (CX, then H, on the docked pair): if both canisters were each entangled with one of them, Alice says to measure; if not, Bob says something isn't right. Shine the flashlight on the dock: both canisters are measured and the result shows over it; Bob adjusts his qubit for it (X if they disagree in Z, Z if in X), and Alice and Bob are a perfect pair, linked by the entanglement line across the room. Bob then gives the exit code, four random bits (never 0000), and the lock takes it (nudge Bob again and he repeats it): set it with X on each lamp at the terminal upstairs, beside the door. Each crossing is two running jumps under a flickering light (on 1.6 s, off 2.0 s, the two out of step) that instantly measures a canister in your hand, breaking its entanglement. Stars: the exit, no falls, Out of the light (no collapses). | Entanglement swapping: two pairs, each with one of them, become one pair between people who never met; a measurement and a correction finish it. |
| 10 Lights Out | The original floor 7, as a story level: the same room, gates and stars (the exit, no falls, fewest gates: 11, no luck), with no flashlight. Instead of the player's remark at the start, intercoms: at the start ("Uh-oh, the flashlight went out again. Get the platforms to exactly the right places to make it to the top."), by T3 ("This entangled state is risky. Control and Hadamard gates create entanglement, can they undo it too?") and by T4 ("Almost there! Just one more lock to crack."). The plate by the exit reads TO ROOF. | Gates alone can make every result certain: H, Z, H; H tells \|+⟩ from \|−⟩; the right CX undoes entanglement. |
| 11 The Two Body Problem | The last level before the roof (formerly bonus level 7): very easy, but it brings in the key idea for the boss fight, that a conscious being can be in superposition. Title card LEVEL ELEVEN. An intercom at the start: "The air is getting strange this close to the roof. You might have a hard time keeping track of yourself here." A haze hides all but what is near you, and the flashlight is broken. Platform A starts \|+⟩, raised level with the way in and lowered a drop below. Step onto it and you become entangled with it (CX from A to you): one of you lands on the raised outline and the other drops to the lowered one, shown only as blue chalk outlines (no body), each linked to its own outline of A by the entanglement line, and both move with the same keys along two identical paths. A part of you falling off measures you (and A with you): if that part was the real one, it is a fall and the level starts over (A back in superposition); if not, you carry on as the other. A yellow light over the upper path near the end measures you too. The exit is on the upper path, with a step up from the lower one. Stars: the exit, no falls. | You can be in superposition too: entangled with a platform, you are where its branch puts you until a measurement picks one. |

## Tutorial

Listed after story mode in "Choose level" (and the pause menu), and open from the start: one level, **Professor's Learning Lab** (`TUTORIAL_LEVELS` in `game/levels.js`). It is built from stages (`stages`), each bringing in one gate or element, most with several platforms to show its different behaviours. Each stage loads on its own: its own platforms, lettered from A, and its own circuit, from the start. Each starts with the player and the Professor (in person) on the far left; he stays there, and calls out the rest of what he has to say as you reach each part (his bubble at the top of the screen, with a tail down to him). H anywhere has him say again whatever he last said, all of it. A line is said as soon as you are at or past its spot (`reach`), so a jump over it does not skip it, and walking into a bubble does not close it here. Walking off the right edge loads the next stage, with its own title card and goal; there is no way back. The last stage has the exit. Hold R (or **Reset room**) resets the stage you are in; the pause menu's **Restart tutorial** goes back to the first. Every platform fills its gap wall to wall, so there is no edge to slip off, and a platform in the wrong state is a jump back, not a trap: a fall comes only from walking off into an empty gap or a gamble on a superposed platform. Falls cost no lives (the hearts show ∞): back to the last terminal used, or the stage's start. One star, for finishing it; the end screen's Next starts story mode.

| Stage | What happens |
| --- | --- |
| 1 Platforms and X | The Professor welcomes you and points out A, raised (1): jump onto it and up to the ledge. On the ledge he explains 0 (low) and 1 (high) and the X gate: B is lowered past a gap too wide to jump, so X at T1 raises it level with the ledge. Past B: "That's a tough jump", as C is raised out of reach over another wide gap; X at T2 lowers it to a bridge, then out to the right. |
| 2 Hadamard and Measurement | A starts in superposition: the Professor asks you to jump on it, and it collapses at random under you (raised or lowered, either is a step on). He explains collapse and the H gate. B is lowered past a gap too wide to jump: H at T1, then jump on it; lowered, he says "That was unlucky!" and it is back up to T1 to try again. Past B he hands over the flashlight (F). C starts raised, out of reach; lowered, it is the bridge to the exit. H at T2 puts it in superposition: shine the flashlight on it from safety until it comes up lowered (raised: "Bad luck! Try again."). Jumping onto it instead is a gamble: if it collapses raised, you fall (back to T2). Past C, out to the right. The tutorial is lit, so the flashlight's beam is drawn over the room as a warm cone. |
| 3 Choosing Gates | A starts in superposition (+) and needs to be raised (1) to step up to the far side; lowered, it is a jump back to the start. The Professor: a look with the flashlight could get lucky, but H then X is sure: the number keys pick the gate at T1 (1 for H, 2 for X). H turns + back into 0, and X raises it. Past A he points out the quantum circuit at the bottom, one line for each platform, showing the gates you applied. Out to the right. |
| 4 SWAP | A and B, both lowered, sit either side of a chasm too wide to jump. SWAP at T1 makes the platforms trade places: stand on A during the countdown and it carries you across, in B's place. Across, C and D are both lowered, and the exit is high on the right. Only C lowered (the bridge) and D raised (the step up to the exit) gets you there, but T2 has only X on C and SWAP C D: X on C, then SWAP, moves the 1 over to D. Up and out to the right. |
| 5 Phase | (The Professor's lines are placeholders, "Bzzz", for now.) A starts in +, B in −: both 50/50, differing only in phase. They need to be 0 1, lowered A the bridge and raised B the step up; T1 has H on A and H on B, and H turns + into 0 and − into 1. Past B, C starts in + and needs to be 1, level with T2's ground and a step below the way out; lowered, it is a jump back. T2 has H and Z on C: H alone gives 0, but Z first turns + into −, and H then gives 1. Out to the right. |
| 6 Rotation | (Placeholder lines, "Bzzz".) A starts lowered and needs to be raised, with only R_y(π/8) at T1: four make 50/50, eight turn it to 1 for sure. The exit is here. |

`stageOf(level, k)` in `game/levels.js` gives stage k as a level of its own (its qubits, gates, concept, title and goal, under the tutorial's id, name and star).

## Where the quantum computing is

All quantum behaviour is computed in the browser by a small exact simulator, `game/quantum.js`. It models **ideal** quantum mechanics: no device parameters, no noise.

- **Live state.** Each floor's qubits (at most 10) are held as a full state vector of complex amplitudes. A gate at a terminal is the exact H, X, Z or CX matrix applied to it, so H gives exactly 50/50, H twice cancels, and H·Z·H is exactly an X. Flashlight light is a Born-rule sample followed by a projection onto the outcome: the only randomness in the game. Entangled groups are found from reduced states: a set of qubits has a state of its own exactly when its reduced state is pure.
- **Circuit history.** Every action, including mid-circuit measurements and resets, is recorded. The drawing in the rack and the "This floor as Qiskit code" listing are generated from that record. The listing is real Qiskit code: paste it into a notebook with Qiskit installed and it rebuilds the same state, amplitude for amplitude. (The engine numbers qubits the way Qiskit does, so that this holds.)
- **Floors that start entangled.** A floor can list gates it applies before play (`prep` in `game/levels.js`), which is how the cat's atom starts entangled with the canister and Alice's key with the exit lock. The teleportation floor is tested end to end in `tests/engine.test.mjs` for all four messages and for each correction being skipped, and the protocol is checked separately on random input states, phase included.

## Project layout

```
index.html, main.css      the page and its styles
main.js                   entry point: starts the game
game/levels.js            floor data: rooms, geometry, qubits, terminal gates, hints; the terrace
game/story.js             dialogue and floor events (Professor, Alice, Bob, battery)
game/game.js              rules, platformer physics, flashlight, canister, doors, the ending
game/quantum.js           the quantum engine: exact state vector, measurement, circuit history, Qiskit listing
game/render.js            canvas drawing, the darkness mask, the terrace at night
game/panel.js             circuit, probabilities and notes in the rack
game/ui.js, input.js, audio.js, geometry.js
dist/blackout-lab.html    the whole game in one file (generated: do not edit by hand)
tools/build.mjs           generates dist/blackout-lab.html from the files above
tests/                    engine and level-data tests, browser playthrough bot
```

**Adding a floor** (or a bonus level, in `BONUS_LEVELS`) needs no code: append an object to `LEVELS` in `game/levels.js` with its qubits (`platform`, `canister`, `sealed`, `box` or `door`), platform positions for state 0 and 1, the gates each terminal or port offers, the exit key, and the hint texts. The comment at the top of that file lists every field. Characters and their lines go in `game/story.js`. Then run `npm test` (which also checks the new floor's data) and `npm run build` to refresh the single-file version.

**The single file** is generated, not written by hand. `tools/build.mjs` places `main.css` in a `<style>` block and every JavaScript file, in dependency order, in one `<script>`, each in its own scope under a banner naming its source file, with nothing minified. It stays readable, and a quick fix can be made in it directly, but edits there are lost at the next build, so make lasting changes in the source files.

## Tests

Needs [Node.js](https://nodejs.org/) 20 or later. Nothing else is needed for the first two commands.

```bash
npm test               # engine physics, teleportation, level data; checks dist/ is up to date
npm run build          # regenerate dist/blackout-lab.html after any change
npm run playthrough    # the bot plays the whole game (needs Playwright, see below)
```

`npm test` covers the engine (exact 50/50, H·H, H·Z·H, Bell and GHZ collapse, entanglement groups, resets, the code listing, teleportation for every message, with each correction skipped, and on random states) and checks every floor in `game/levels.js` for unknown qubit ids or gates, mismatched keys and locks, and that the engine can start it.

The playthrough is a bot that plays all seven floors and the ending in headless Chromium through real key events. Along the way it checks that nothing shuts the player in at a terminal, all three stars on floor 2 with no luck, the flashlight dying and being revived on floor 4, a refused exit key, the Professor refusing to open an uncertain box, petting the cat, a teleport with the correction skipped (refused) and done properly (accepted), the terrace ending line by line, replaying a floor and returning to the start from the final screen, a fall keeping every qubit as it was, touching a superposed platform measuring it, the stars and best times kept on the title and cleared by Reset Progress, both flashlight modes with the mouse and I / K, a fall bringing the player back to the last terminal used, and losing all three lives on floor 3, which starts that floor over. It needs Playwright once: `npm install --no-save playwright && npx playwright install chromium`.

```bash
node tests/playthrough.cjs                           # the site, served from this folder
node tests/playthrough.cjs dist/blackout-lab.html    # the single file, opened from disk
node tests/playthrough.cjs https://<you>.github.io/<repo>/   # a published copy
```

## Accessibility

The target is **WCAG 2.0 Level AA**, the standard AODA's Integrated Accessibility Standards set for web content (WCAG 2.1 AA where it costs nothing extra).

**What the game provides**

- **No mouse needed.** Everything is done from the keyboard: walking, jumping, terminals (Enter, 1 to 9, Q / E), locks, intercoms (H, Enter), the flashlight (F, which aims itself; I / K adjust it), menus, Options and the level lists (Tab and Enter), the end screen (Enter for Next, arrows or W A S D between its choices) and pause (P or Escape). The mouse is an optional second way to aim the flashlight (Options, Mouse Aim).
- **Screen readers.**
  - Every quantum event, every gate and its result, and every line of dialogue is written to the event log and announced through a live region.
  - The circuit has a text description.
  - The game picture's accessible name is the level and its goal.
  - **T** describes the surroundings: where you are, the current prompt, each platform's state and direction (in steps), the exit and its key, and what you carry.
  - Terminals, menus and options are real buttons, radio groups and selects with labels and visible focus.
- **Time.** Options, **Timing: Relaxed**, gives every timed challenge more time: lights take twice as long to measure, blinking lights stay off half as long again, and the beast's paws wait twice as long before they drop (WCAG 2.2.1). The clock never affects stars, the game pauses at any time (P), and time spent on dialogue is not counted.
- **Flashing.** Nothing flashes more than three times a second (WCAG 2.3.1): the blackout flickers about twice a second, the failing flashlight 2.4 times, a blinking light's warning 2.7 times, a terminal about to be smashed under twice. With the system's reduce-motion setting, the blackout does not flicker, the screen does not shake, and pulsing effects hold still.
- **Colour.** State is never carried by colour alone: every qubit shows 0 / 1, lowered / raised, percentages, and solid versus dotted outlines; locks show their key and lamps as digits.
- **Other.** Unlimited Lives is an option, sound is optional and never the only signal, missed dialogue comes back with H (or from the log), and the page reflows to phone width.

**Checked**

- axe-core (WCAG 2.0 / 2.1 A and AA rules): no violations on the title screen, Options and Developer options open, the level list, play (title card, at a terminal, a speech bubble), the pause menu, the end screen, and at 390 px wide.
- Keyboard only: the Tab order on the title and pause screens, a level started and played from the keyboard, the pause menu and the end screen. The playthrough bot plays every level through key events.
- The live region's announcements during play, and the flash rates above.

**Known limits, for a formal AODA review**

- The platforming itself is visual: a screen-reader user gets every event, the state of every qubit and the T description, but jumping between platforms still depends on sight. Treat this as the game's essential visual content (WCAG 1.1.1, sensory experience), and offer the puzzles another way where it matters (for example the circuit and Qiskit code in the panel).
- Text drawn on the canvas (tags, speech bubbles) is not checked by automated tools for contrast; its information is repeated in the log, the live region and the panel.
- Not yet tested with real assistive technology (NVDA, JAWS, VoiceOver) or by users with disabilities: both are recommended before publishing.

## Judging summary

- **Novelty and creativity.** Measurement is the core game mechanic, not a random-number source: where the player points the flashlight, and when, decides which qubits collapse. Entanglement is something you see and carry (platforms that snap together, a canister that is half of a pair), and Schrödinger's cat and teleportation are playable rather than explained.
- **Technical execution.** One exact state-vector engine is the single source of truth for state, circuit and probabilities, and its Qiskit listing rebuilds the same state in Qiskit. Automated engine and level-data tests, and an end-to-end browser playthrough of every floor.
- **Impact potential.** A first contact with superposition, measurement, interference, entanglement and teleportation that needs no maths and no install, and hands the player the Qiskit code for what they just did. New floors are data, so teachers and other builders can extend it.
- **Documentation.** This page, documented modules and floor data, and tests that double as examples.

## What is not here yet

- Only H, X, Z and CX. No rotations, no measurement in other bases.
- Ideal physics only: there is no noise. (An earlier Qiskit version, kept in a separate repository, measured a real backend's noise and fed it into the game.)

## Security and privacy

The game is a static page: no server, no accounts, no analytics, and nothing the player does leaves the browser. It fetches nothing from elsewhere: its fonts are bundled in `fonts/` (and embedded in the single-file build). A content security policy in `index.html` lets only the page's own scripts run (the single-file build allows its one inline script by hash) and blocks every other request, fonts from anywhere but the page itself included. The developer options are kept in the browser's `localStorage` and are checked field by field when read back.

## Disclosures

- **Libraries:** none at runtime. The "This floor as Qiskit code" listing is meant to be run with [Qiskit](https://github.com/Qiskit/qiskit) (Apache 2.0), which the game itself does not need. Fonts: Atkinson Hyperlegible, Big Shoulders Display and JetBrains Mono, bundled in `fonts/` as Latin subsets from [Fontsource](https://fontsource.org) (SIL Open Font Licence; the licence for each is beside it in `fonts/`). Characters outside the subsets fall back to system fonts.
- **AI assistance:** Claude (Anthropic) was used in helping design, code, test, and refining documentation text during the build window.
- **Prior work:** none. No template or earlier project was used, and no code was copied from anywhere.
- **Where the platform know-how came from** (for the original Qollab version, now kept in a separate repository; none of that platform code remains here): the [Qollab documentation](https://qollab.xyz/learn/docs/runtime-environment) (file layout, `callPromising`, one job per run), and reading three public repositories from this hackathon to see how they talk to Qollab: [tomcode1000/Canary](https://github.com/tomcode1000/Canary), [AGONIXX15/quantum_project_qollab](https://github.com/AGONIXX15/quantum_project_qollab) and [udsy19/Qollab-Hackathon](https://github.com/udsy19/Qollab-Hackathon). Two ideas were taken from the second of these and re-implemented in that version: compiling against the backend with a pinned layout and then dropping idle device qubits (`engine/calibrate.py`), and ending `main.js` with a never-resolving `await` so the run stays alive.
