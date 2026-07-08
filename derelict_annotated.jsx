import React, { useState, useRef } from "react";

/* ════════════════════════════════════════════════════════════════════════════
   DERELICT — a deckbuilding roguelike aboard a dead ship
   ════════════════════════════════════════════════════════════════════════════

   ANNOTATED REFERENCE COPY. This is your shipped source with explanatory
   comments added. The CODE is identical to derelict.jsx — only comments differ.
   Use this to understand the game; edit derelict.jsx (or copy this over it).

   ─────────────────────────────────────────────────────────────────────────────
   WHAT THIS FILE IS
   ─────────────────────────────────────────────────────────────────────────────
   One single-file React component. No router, no backend, no database, no build
   framework. The entire game — data, art, styles, logic, and UI — lives here and
   compiles to one JS file. Language: JavaScript + JSX (React's HTML-in-JS syntax).

   ─────────────────────────────────────────────────────────────────────────────
   THE MENTAL MODEL (read this first, it explains everything below)
   ─────────────────────────────────────────────────────────────────────────────
   The game is a STATE MACHINE. At any moment the player is on ONE "screen"
   (title / map / combat / reward / shop / event / rest / treasure / victory /
   gameover). The `screen` variable decides what's drawn. Clicking things calls
   functions that (a) change game data and (b) switch `screen`. That's the whole
   loop.

   All game state lives in ~12 useState hooks at the top of the component
   (see "COMPONENT STATE"). React's rule: never mutate state directly — call the
   setter (setPlayer, setCombat, …) with a NEW object. Combat is the exception
   handled carefully: we clone the combat object (cloneC), mutate the clone, then
   setCombat(clone). That's why you'll see `const s = cloneC(combat)` everywhere.

   DATA-DRIVEN DESIGN: cards, enemies, relics, potions, and events are all plain
   objects in big "_DEFS" tables near the top. To add content you add a row to a
   table — you rarely touch the engine. This is the single most important thing
   to understand for editing tomorrow.

   ─────────────────────────────────────────────────────────────────────────────
   FILE LAYOUT (top to bottom)
   ─────────────────────────────────────────────────────────────────────────────
     1. Helpers            uid / rand / shuffle
     2. CARD_DEFS          the card database  + cardVals (upgrades) + cardDesc (text)
     3. ENEMY_DEFS         enemies & bosses   + encounter groups + damage formula
     4. RELIC_DEFS         passive items
     5. POTION_DEFS        consumable items
     6. EVENTS             ? node story encounters
     7. MAP                procedural map generation
     8. SPRITES            inline SVG wireframe art
     9. CSS                one big style string (the whole look lives here)
    10. Derelict()         THE COMPONENT: state → functions → render
                           - state hooks
                           - run setup / map navigation
                           - shop / event / potion handlers
                           - combat engine (startCombat, playCard, endTurn, winCombat)
                           - render (the JSX that draws each screen)

   ─────────────────────────────────────────────────────────────────────────────
   HOW TO BUILD & HOST (see the chat message for the full walkthrough)
   ─────────────────────────────────────────────────────────────────────────────
   This .jsx is source, not runnable as-is in a browser. It must be BUNDLED:
       npx esbuild main.jsx --bundle --minify --jsx=automatic --outfile=dist/game.js
   where main.jsx just imports this component and mounts it. That produces a plain
   index.html + game.js you can drag onto itch.io or push to GitHub Pages.
   (You already have the derelict-web/ project wired up to do exactly this.)

   ════════════════════════════════════════════════════════════════════════════ */

/* ─── HELPERS ───────────────────────────────────────────────────────────────
   uid():   returns a new unique integer every call. Every card instance in the
            deck gets one so React can tell identical cards apart (its `key`) and
            so we can target "this specific Laser Cutter" not "a Laser Cutter".
   rand(a,b): random integer INCLUSIVE of both ends. rand(1,3) → 1, 2, or 3.
   shuffle(): returns a NEW shuffled array (Fisher-Yates). Never mutates input —
            important, because we shuffle the deck without disturbing player.deck. */
let _uid = 1;
const uid = () => _uid++;
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ═══════════════ CARDS ═══════════════
   THE CARD DATABASE. Each key (e.g. "strike") is a card ID. The object is its
   base stats. Cards in the player's deck are stored as {id, key, up} — `key`
   points here, `up` = is it upgraded. Instances are tiny; the definition lives
   here once.

   FIELDS you can use on a card:
     name    display name
     type    "attack" | "skill" | "power" | "curse"  (drives color + rules)
     rarity  "starter" | "common" | "uncommon" | "rare" | "curse"
             (drives reward/shop pools — curses & starters are excluded from them)
     cost    energy to play (null = unplayable, used by curses; shows as ✕)
     dmg     damage dealt; add hits:N for multi-hit; aoe:true to hit all enemies
     block   armor gained this turn
     heal    HP restored
     draw    cards drawn
     energy  energy gained now
     vuln / weak / poison   status applied to the TARGET enemy
     str     Strength gained by the player (permanent for the combat)
     auxEnergy  power cards: +1 energy every turn for the rest of combat
     exhaust true = removed for the rest of combat after one play

   TO ADD A CARD: add a row here, then (if it needs new behavior) handle its
   field in playCard(). Upgrade values are computed in cardVals() below.
   ─────────────────────────────────────── */
const CARD_DEFS = {
  // starters
  laser:    { name: "Laser Cutter",     type: "attack", rarity: "starter",  cost: 1, dmg: 6 },
  deflect:  { name: "Deflector",        type: "skill",  rarity: "starter",  cost: 1, block: 5 },
  emp:      { name: "EMP Burst",        type: "attack", rarity: "starter",  cost: 1, dmg: 4, vuln: 1 },
  // common
  twin:     { name: "Twin Blasters",    type: "attack", rarity: "common",   cost: 1, dmg: 4, hits: 2 },
  nano:     { name: "Nanoblade",        type: "attack", rarity: "common",   cost: 0, dmg: 3 },
  shred:    { name: "Shred Protocol",   type: "attack", rarity: "common",   cost: 1, dmg: 5, weak: 2 },
  toxin:    { name: "Toxin Dart",       type: "attack", rarity: "common",   cost: 1, dmg: 2, poison: 4 },
  breach:   { name: "Breach Charge",    type: "attack", rarity: "common",   cost: 2, dmg: 10, vuln: 2 },
  field:    { name: "Force Field",      type: "skill",  rarity: "common",   cost: 1, block: 8 },
  vent:     { name: "Emergency Vent",   type: "skill",  rarity: "common",   cost: 1, block: 5, draw: 1 },
  counter:  { name: "Countermeasures",  type: "skill",  rarity: "common",   cost: 1, block: 4, weak: 1 },
  // uncommon
  railgun:  { name: "Railgun",          type: "attack", rarity: "uncommon", cost: 2, dmg: 12 },
  plasma:   { name: "Plasma Arc",       type: "attack", rarity: "uncommon", cost: 1, dmg: 6, aoe: true },
  matrix:   { name: "Shield Matrix",    type: "skill",  rarity: "uncommon", cost: 2, block: 14 },
  recal:    { name: "Recalibrate",      type: "skill",  rarity: "uncommon", cost: 1, draw: 3, exhaust: true },
  stim:     { name: "Adrenal Stim",     type: "skill",  rarity: "uncommon", cost: 0, energyGain: 2, exhaust: true },
  protocols:{ name: "Combat Protocols", type: "power",  rarity: "uncommon", cost: 1, str: 2 },
  aura:     { name: "Static Aura",      type: "power",  rarity: "uncommon", cost: 1, aura: 3 },
  plating:  { name: "Reinforced Plating", type: "power", rarity: "uncommon", cost: 1, plating: 3 },
  // rare
  orbital:  { name: "Orbital Strike",   type: "attack", rarity: "rare",     cost: 3, dmg: 24 },
  repair:   { name: "Repair Nanites",   type: "skill",  rarity: "rare",     cost: 1, heal: 5, exhaust: true },
  auxcore:  { name: "Auxiliary Core",   type: "power",  rarity: "rare",     cost: 2, auxEnergy: 1 },
  // curse
  corrupt:  { name: "Corrupted Data",   type: "curse",  rarity: "curse",    cost: null },
};

/* cardVals(card): resolves a deck instance {id,key,up} into its ACTUAL stats.
   Copies the base def, then if upgraded (`up`) bumps each stat by a fixed amount.
   This is the ONE place upgrade math lives — tune the +3 dmg / +3 block / etc.
   here and every upgraded card changes. Always read a card through cardVals(),
   never straight from CARD_DEFS, or you'll ignore upgrades. */
function cardVals(card) {
  const v = { ...CARD_DEFS[card.key] };
  if (card.up) {
    if (v.dmg) v.dmg += 3;
    if (v.block) v.block += 3;
    if (v.poison) v.poison += 2;
    if (v.vuln) v.vuln += 1;
    if (v.weak) v.weak += 1;
    if (v.heal) v.heal += 3;
    if (v.str) v.str += 1;
    if (v.aura) v.aura += 2;
    if (v.plating) v.plating += 2;
    if (v.energyGain) v.energyGain += 1;
    if (v.draw && !v.block) v.draw += 1;
  }
  return v;
}

/* cardDesc(v): builds the rules text shown on the card face, from resolved stats.
   Pure presentation — it reads the same fields playCard() acts on, so a card's
   text and its behavior can drift apart if you add a field to one and forget the
   other. When you add a new card effect, update BOTH cardDesc and playCard. */
function cardDesc(v) {
  const p = [];
  if (v.type === "curse") { p.push("Unplayable."); p.push("It clogs your hand until removed from your deck."); return p; }
  if (v.dmg) p.push(`Deal ${v.dmg}${v.hits ? "×" + v.hits : ""} damage${v.aoe ? " to ALL enemies" : ""}.`);
  if (v.block) p.push(`Gain ${v.block} Block.`);
  if (v.vuln) p.push(`Apply ${v.vuln} Vulnerable.`);
  if (v.weak) p.push(`Apply ${v.weak} Weak.`);
  if (v.poison) p.push(`Apply ${v.poison} Poison.`);
  if (v.draw) p.push(`Draw ${v.draw} card${v.draw > 1 ? "s" : ""}.`);
  if (v.energyGain) p.push(`Gain ${v.energyGain} Energy.`);
  if (v.heal) p.push(`Heal ${v.heal} HP.`);
  if (v.str) p.push(`Gain ${v.str} Strength.`);
  if (v.aura) p.push(`End of turn: deal ${v.aura} damage to ALL enemies.`);
  if (v.plating) p.push(`Gain ${v.plating} Block at the start of each turn.`);
  if (v.auxEnergy) p.push(`+${v.auxEnergy} Energy at the start of each turn.`);
  if (v.exhaust) p.push("Exhaust.");
  return p;
}

/* ═══════════════ ENEMIES ═══════════════
   Enemy/boss database. hp is a [min,max] range rolled at spawn (bosses use equal
   values for fixed HP). `moves` is a CYCLE the enemy walks through in order,
   looping (see moveOf). The move it's ABOUT to do is shown to the player as its
   "intent" (see intentOf in the render section) — that telegraphing is the core
   of the combat puzzle.

   MOVE TYPES (the `t` field):
     {t:"atk", v:N}                 attack for N (add hits:N, poison:N)
     {t:"def", v:N, str:N}          gain N block (optionally +N strength)
     {t:"buff", str:N}              gain N strength
     {t:"debuff", weak:N, vuln:N}   apply weak/vuln to the PLAYER
     {t:"summon"}                   (hive only) spawn a Nanite Swarm if <3 enemies

   BOSSES have a second cycle `moves2` used once they hit "phase 2" (≤50% HP,
   see checkPhase in the combat code) — they also gain +2 Strength on the flip.
   elite:true / boss:true flags drive rewards and the enraged phase check.

   TO ADD AN ENEMY: add a row, then slot its key into an encounter group below.
   ─────────────────────────────────────── */
const ENEMY_DEFS = {
  drone:   { name: "Scavenger Drone",     hp: [22, 26], moves: [{ t: "atk", v: 7 }, { t: "atk", v: 7 }, { t: "buff", str: 2 }] },
  swarm:   { name: "Nanite Swarm",        hp: [15, 18], moves: [{ t: "atk", v: 3, poison: 2 }, { t: "atk", v: 6 }] },
  spider:  { name: "Maintenance Spider",  hp: [18, 22], moves: [{ t: "atk", v: 6 }, { t: "def", v: 5, str: 1 }] },
  secbot:  { name: "Security Bot",        hp: [32, 38], moves: [{ t: "def", v: 8 }, { t: "atk", v: 10 }] },
  feral:   { name: "Feral Crewman",       hp: [28, 32], moves: [{ t: "atk", v: 4, hits: 2 }, { t: "atk", v: 4, hits: 2 }, { t: "debuff", weak: 2 }] },
  turret:  { name: "Point-Defense Turret", hp: [24, 28], moves: [{ t: "def", v: 6 }, { t: "atk", v: 14 }] },
  warden:  { name: "Warden Unit",  elite: true, hp: [65, 65], moves: [{ t: "buff", str: 2 }, { t: "atk", v: 12 }, { t: "atk", v: 12 }] },
  stalker: { name: "Breach Stalker", elite: true, hp: [52, 52], moves: [{ t: "atk", v: 5, hits: 3 }, { t: "debuff", vuln: 2 }, { t: "atk", v: 9 }] },
  mother:  {
    name: "M.O.T.H.E.R. CORE", boss: true, hp: [110, 110],
    moves:  [{ t: "atk", v: 11 }, { t: "def", v: 12, str: 1 }, { t: "debuff", weak: 2, vuln: 2 }],
    moves2: [{ t: "atk", v: 8, hits: 2 }, { t: "atk", v: 16 }, { t: "buff", str: 3 }],
  },
  hive: {
    name: "REPLICATION HIVE", boss: true, hp: [92, 92],
    moves:  [{ t: "atk", v: 5, hits: 2, poison: 2 }, { t: "summon" }, { t: "def", v: 11 }],
    moves2: [{ t: "atk", v: 7, hits: 2 }, { t: "summon" }, { t: "buff", str: 2 }],
  },
  goliath: {
    name: "BREACH GOLIATH", boss: true, hp: [105, 105],
    moves:  [{ t: "buff", str: 2 }, { t: "atk", v: 13 }, { t: "atk", v: 17 }],
    moves2: [{ t: "atk", v: 9, hits: 2 }, { t: "buff", str: 2 }, { t: "atk", v: 20 }],
  },
};

/* ENCOUNTER GROUPS. Each inner array is one possible fight (a list of enemy keys
   that appear together). startCombat picks a random group from the right pool:
   EASY on early floors, HARD later, ELITES for ◆ nodes. BOSSES is picked once
   per run at map generation. Add variety by adding groups here. */
const BOSSES = ["mother", "hive", "goliath"];

const EASY  = [["drone"], ["swarm", "swarm"], ["spider"], ["drone", "swarm"], ["spider", "swarm"]];
const HARD  = [["secbot"], ["feral"], ["turret"], ["drone", "drone"], ["feral", "swarm"], ["secbot", "spider"], ["turret", "drone"]];
const ELITES = [["warden"], ["stalker"]];

/* moveOf(e): which move this enemy will do THIS turn. e.mi counts turns taken;
   `% ms.length` wraps the counter around the cycle. Swaps to moves2 in phase 2. */
function moveOf(e) {
  const d = ENEMY_DEFS[e.key];
  const ms = e.phase2 && d.moves2 ? d.moves2 : d.moves;
  return ms[e.mi % ms.length];
}
/* calcDmg: THE damage formula, used for both player→enemy and enemy→player.
   Order matters: add Strength first, then Weak (−25%, attacker is weakened),
   then Vulnerable (+50%, defender takes extra). Floor after each. Never negative. */
const calcDmg = (base, str, weak, vuln) => {
  let d = base + str;
  if (weak) d = Math.floor(d * 0.75);
  if (vuln) d = Math.floor(d * 1.5);
  return Math.max(0, d);
};

/* ═══════════════ RELICS ═══════════════
   Passive items you own for the whole run. These defs are just name/icon/desc —
   the ACTUAL effects are hardcoded where they trigger (search hasRelic("...")
   in the combat code: e.g. "capacitor" is read at start-of-combat, "meddrone"
   after combat). So adding a relic here is only half the job: you must also add
   its effect at the relevant trigger point. player.relics is an array of keys. */
const RELIC_DEFS = {
  capacitor:  { name: "Salvaged Capacitor", icon: "▸▸", desc: "+1 Energy on the first turn of each combat." },
  subroutine: { name: "Combat Subroutine",  icon: "λ",  desc: "Start each combat with 1 Strength." },
  ablative:   { name: "Ablative Coating",   icon: "⬡",  desc: "Start each combat with 6 Block." },
  meddrone:   { name: "Medical Drone",      icon: "✚",  desc: "Heal 6 HP after each combat." },
  uplink:     { name: "Neural Uplink",      icon: "≋",  desc: "Draw 2 extra cards on the first turn of each combat." },
  battery:    { name: "Quantum Battery",    icon: "⚡", desc: "+1 max Energy." },
  magnet:     { name: "Scrap Magnet",       icon: "◈",  desc: "+15 Scrap after each combat." },
  targeting:  { name: "Targeting Array",    icon: "◎",  desc: "Enemies start each combat with 1 Vulnerable." },
};

/* ═══════════════ POTIONS ═══════════════
   Single-use consumables. player.potions is an array of keys, max 2 (the "belt").
   combatOnly gates whether it can be used outside a fight (only the medkit can).
   Effects are applied in usePotion() — same pattern as relics: def here, behavior
   there. Drop chance after combat is set in winCombat (35% normal / 60% elite). */
const POTION_DEFS = {
  thermite:   { name: "Thermite Charge", icon: "✸", desc: "Deal 15 damage to ALL enemies.", combatOnly: true },
  shieldcell: { name: "Shield Cell",     icon: "⛨", desc: "Gain 12 Block.", combatOnly: true },
  energycell: { name: "Energy Cell",     icon: "⚡", desc: "Gain 2 Energy this turn.", combatOnly: true },
  stimshot:   { name: "Combat Stim",     icon: "▲", desc: "Gain 2 Strength.", combatOnly: true },
  medkit:     { name: "Trauma Kit",      icon: "✚", desc: "Heal 12 HP. Usable anywhere.", combatOnly: false },
};
const POTION_KEYS = Object.keys(POTION_DEFS);

/* ═══════════════ EVENTS ═══════════════
   The "?" node encounters. Each has an id, title, flavor text, and 2-3 choices.
   A choice may carry cost:N (scrap required; the button auto-disables if you're
   short). IMPORTANT: this array is only the TEXT/DATA. The consequence of each
   choice is coded separately in resolveEvent() below, matched by `id` and choice
   index. So adding an event = add a row HERE + add a matching case in resolveEvent.
   usedEvents (a ref in the component) prevents the same event repeating in a run. */
const EVENTS = [
  {
    id: "medbay", title: "SEALED MEDBAY",
    text: "Behind a pressure door: an intact autosurgeon, still humming on reserve power. Its last patient never left the table. Something in the filtration system is blinking.",
    choices: [{ label: "▸ REST — heal to full HP (something is blinking…)" }, { label: "▸ SCAVENGE — strip it for parts, +45 ◈" }],
  },
  {
    id: "crewman", title: "DYING CREWMAN",
    text: "A crewman in a torn EVA suit, pinned under a collapsed bulkhead. His lips move: \"…battery… left thigh pocket…\" He might live, with your supplies.",
    choices: [
      { label: "▸ STABILIZE HIM — spend 25 ◈ on supplies", cost: 25 },
      { label: "▸ SEARCH HIS SUIT — +30 ◈, but his suit AI is still armed" },
      { label: "▸ WALK AWAY" },
    ],
  },
  {
    id: "gamble", title: "GAMBLING TERMINAL",
    text: "A crew-deck slot terminal, screen cracked but live. DOUBLE-OR-NOTHING, it flashes. HOUSE EDGE: NONE. PROBABLY.",
    choices: [{ label: "▸ BET 30 ◈ — double or nothing", cost: 30 }, { label: "▸ IGNORE IT" }],
  },
  {
    id: "recompiler", title: "MATTER RECOMPILER",
    text: "An industrial fabricator, hoppers still loaded. You could feed it one of your combat protocols and let it reprint… something. It does not take requests.",
    choices: [{ label: "▸ TRANSFORM — a random card becomes a random new one" }, { label: "▸ LEAVE IT" }],
  },
  {
    id: "trainsim", title: "TRAINING SIMULATOR",
    text: "The crew gym's combat simulator boots as you pass. TWO PROGRAMS AVAILABLE, it announces, with unsettling enthusiasm.",
    choices: [{ label: "▸ COMBAT DRILLS — upgrade 2 random cards" }, { label: "▸ STRIP PROTOCOLS — delete a random starter card" }],
  },
  {
    id: "cryopod", title: "OCCUPIED CRYOPOD",
    text: "One pod still frosted over, status light amber. The manifest says it holds \"SPECIMEN + PERSONAL EFFECTS.\" The effects could be valuable. The specimen could be awake.",
    choices: [{ label: "▸ OPEN IT — could be salvage, could be teeth" }, { label: "▸ LEAVE IT FROZEN" }],
  },
  {
    id: "terminal", title: "CORRUPTED TERMINAL",
    text: "A weapons-research terminal, half its screen eaten by static. Prototype schematics scroll past — brilliant work, riddled with hostile code.",
    choices: [{ label: "▸ DOWNLOAD — gain a random RARE card, take 6 damage" }, { label: "▸ PURGE — scrub corrupted data from your deck" }],
  },
  {
    id: "rations", title: "MESS HALL RATIONS",
    text: "A sealed crate of emergency rations, miraculously unlooted. Eat now, or pack the medical kit sealed underneath?",
    choices: [{ label: "▸ EAT — heal 12 HP" }, { label: "▸ PACK THE KIT — gain a Trauma Kit" }],
  },
  {
    id: "ghost", title: "GHOST SIGNAL",
    text: "Your suit radio catches a looping transmission from a side corridor. The voice is human. The timestamp is from before the ship went dark. Twice, it says your name.",
    choices: [{ label: "▸ FOLLOW THE SIGNAL" }, { label: "▸ SELL THE COORDINATES TO YOUR LOG — +10 ◈" }],
  },
];

/* ═══════════════ MAP ═══════════════
   Procedural generation of the 8-floor branching node map.

   rollType(f): picks a node TYPE for floor f using weighted random ranges. Floor
   0-1 are always combat (gentle start); floor 6 is rest-heavy (breather before
   the boss); middle floors mix everything. To rebalance how often shops/events/
   elites appear, edit these probability cutoffs — they're cumulative (r<0.40 =
   40% combat, then r<0.55 = next 15% event, etc.). */
function rollType(f) {
  if (f < 2) return "combat";
  if (f === 6) {
    const r = Math.random();
    if (r < 0.38) return "rest";
    if (r < 0.68) return "combat";
    if (r < 0.85) return "shop";
    return "event";
  }
  const r = Math.random();
  if (r < 0.40) return "combat";
  if (r < 0.55) return "event";
  if (r < 0.69) return "elite";
  if (r < 0.82) return "rest";
  if (r < 0.92) return "shop";
  return "treasure";
}

/* generateMap(): builds floors[]. Each floor is an array of nodes; each node is
   {type, next:[...indices], bossKey?}. `next` holds the indices of reachable
   nodes on the FOLLOWING floor — that's what makes the branching paths. The two
   loops at the bottom wire connections: first give each node a forward edge (plus
   a 45% chance of a second), then guarantee every next-floor node has at least
   one incoming edge so nothing is unreachable. The boss is rolled ONCE here and
   shown from the start. FLOORS controls run length. */
function generateMap() {
  const FLOORS = 8;
  const floors = [];
  const bossKey = BOSSES[Math.floor(Math.random() * BOSSES.length)];
  for (let f = 0; f < FLOORS; f++) {
    if (f === FLOORS - 1) { floors.push([{ type: "boss", next: [], bossKey }]); continue; }
    const n = 2 + Math.floor(Math.random() * 2);
    floors.push(Array.from({ length: n }, () => ({ type: rollType(f), next: [] })));
  }
  // guarantee at least one shop per run
  if (!floors.some((row, fi) => fi >= 2 && fi <= 6 && row.some((nd) => nd.type === "shop"))) {
    const fi = rand(3, 5);
    floors[fi][rand(0, floors[fi].length - 1)].type = "shop";
  }
  for (let f = 0; f < FLOORS - 1; f++) {
    const cur = floors[f], nxt = floors[f + 1];
    cur.forEach((node, i) => {
      const j = cur.length === 1
        ? Math.floor(Math.random() * nxt.length)
        : Math.min(nxt.length - 1, Math.round((i * (nxt.length - 1)) / (cur.length - 1)));
      node.next = [j];
      const extra = j + (Math.random() < 0.5 ? -1 : 1);
      if (Math.random() < 0.45 && extra >= 0 && extra < nxt.length) node.next.push(extra);
    });
    nxt.forEach((_, j) => {
      if (!cur.some((nd) => nd.next.includes(j))) {
        let best = 0, bd = Infinity;
        cur.forEach((nd, i) => {
          const d = Math.abs(i / cur.length - j / nxt.length);
          if (d < bd) { bd = d; best = i; }
        });
        cur[best].next.push(j);
      }
    });
  }
  return floors;
}

const NODE_ICON = { combat: "⚔", elite: "◆", rest: "✚", treasure: "▣", boss: "☠", shop: "$", event: "?" };

/* ═══════════════ SPRITES ═══════════════
   The enemy/player artwork, drawn as inline SVG (vector shapes, not images).
   EnemyGlyph switches on the enemy key to draw a different wireframe per type;
   `dead` desaturates it. This is the "graphics" layer — purely cosmetic, safe to
   redraw without touching game logic. C/R/A are the cyan/red/amber theme colors. */
const C = "#38e1ff", R = "#ff5e5e", A = "#ffb454";

function EnemyGlyph({ k, dead }) {
  const svgs = {
    drone: (
      <g>
        <line x1="10" y1="12" x2="54" y2="12" stroke={C} strokeWidth="2" />
        <line x1="32" y1="12" x2="32" y2="22" stroke={C} strokeWidth="2" />
        <circle cx="32" cy="36" r="14" fill="none" stroke={C} strokeWidth="2.5" />
        <circle cx="32" cy="36" r="5" fill={R} />
      </g>
    ),
    swarm: (
      <g fill={C}>
        {[[16, 20], [30, 14], [44, 22], [22, 34], [38, 32], [14, 46], [32, 46], [48, 42], [40, 54]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 4 : 3} opacity={0.45 + (i % 3) * 0.25} />
        ))}
      </g>
    ),
    spider: (
      <g stroke={C} strokeWidth="2" fill="none">
        <circle cx="32" cy="34" r="10" />
        <circle cx="32" cy="34" r="3" fill={R} stroke="none" />
        <path d="M22 30 L8 18 M22 38 L8 46 M42 30 L56 18 M42 38 L56 46 M26 42 L18 56 M38 42 L46 56" />
      </g>
    ),
    secbot: (
      <g>
        <rect x="18" y="12" width="28" height="20" rx="3" fill="none" stroke={C} strokeWidth="2.5" />
        <rect x="24" y="19" width="16" height="5" fill={R} />
        <rect x="14" y="38" width="36" height="16" rx="2" fill="none" stroke={C} strokeWidth="2.5" />
      </g>
    ),
    feral: (
      <g stroke={C} strokeWidth="2.5" fill="none">
        <circle cx="32" cy="16" r="8" />
        <path d="M32 24 L32 42 M32 30 L18 24 M32 30 L46 24 M32 42 L22 58 M32 42 L42 58" />
        <circle cx="29" cy="15" r="1.6" fill={R} stroke="none" />
        <circle cx="35" cy="15" r="1.6" fill={R} stroke="none" />
      </g>
    ),
    turret: (
      <g stroke={C} strokeWidth="2.5" fill="none">
        <path d="M14 56 L50 56 L44 42 L20 42 Z" />
        <circle cx="32" cy="32" r="8" />
        <line x1="38" y1="26" x2="54" y2="12" />
        <circle cx="32" cy="32" r="2.5" fill={R} stroke="none" />
      </g>
    ),
    warden: (
      <g stroke={A} strokeWidth="2.5" fill="none">
        <rect x="14" y="8" width="36" height="30" rx="4" />
        <rect x="22" y="18" width="20" height="6" fill={R} stroke="none" />
        <path d="M18 38 L14 58 M46 38 L50 58 M26 38 L26 52 M38 38 L38 52" />
      </g>
    ),
    stalker: (
      <g stroke={A} strokeWidth="2.5" fill="none">
        <path d="M10 40 L32 10 L54 40 L32 33 Z" />
        <circle cx="25" cy="30" r="2" fill={R} stroke="none" />
        <circle cx="39" cy="30" r="2" fill={R} stroke="none" />
        <path d="M18 44 L12 58 M46 44 L52 58 M32 40 L32 56" />
      </g>
    ),
    mother: (
      <g fill="none">
        <circle cx="32" cy="32" r="27" stroke={R} strokeWidth="1.5" opacity="0.45" />
        <circle cx="32" cy="32" r="19" stroke={R} strokeWidth="2.5" />
        <circle cx="32" cy="32" r="9" fill={R} opacity="0.85" />
        <circle cx="32" cy="32" r="3" fill="#fff" />
      </g>
    ),
  };
  return (
    <svg viewBox="0 0 64 64" className="glyph" style={{ opacity: dead ? 0.12 : 1 }}>
      {svgs[k]}
    </svg>
  );
}

const PlayerGlyph = () => (
  <svg viewBox="0 0 64 64" className="glyph">
    <circle cx="32" cy="24" r="15" fill="none" stroke={C} strokeWidth="2.5" />
    <path d="M23 22 a9 9 0 0 1 18 0 v5 a9 9 0 0 1 -18 0 Z" fill={C} opacity="0.22" />
    <rect x="20" y="43" width="24" height="15" rx="4" fill="none" stroke={C} strokeWidth="2.5" />
    <line x1="32" y1="43" x2="32" y2="58" stroke={C} strokeWidth="1.5" opacity="0.5" />
  </svg>
);

/* ═══════════════ STYLES ═══════════════
   The ENTIRE visual style, as one CSS string injected once via a <style> tag in
   the render. Every class is prefixed `.dk` (namespaced so it can't collide with
   a host page's CSS on itch/GitHub Pages). The terminal/hologram look — void
   background, cyan glow, scanlines, monospace — is all here. Change colors, fonts,
   spacing, and animations in this block; it never affects game logic. */
const CSS = `
.dk * { box-sizing: border-box; }
.dk {
  position: relative; width: 100%; max-width: 960px; margin: 0 auto;
  min-height: 680px; border-radius: 12px; overflow: hidden;
  background: radial-gradient(1100px 560px at 50% -12%, #0c1c29 0%, #05080d 58%), #05080d;
  color: #cfe9f2; border: 1px solid #16303f;
  font-family: "Cascadia Code", "JetBrains Mono", "Fira Code", "Courier New", monospace;
  display: flex; flex-direction: column;
}
.dk .scan {
  pointer-events: none; position: absolute; inset: 0; z-index: 40;
  background: repeating-linear-gradient(0deg, rgba(56,225,255,0.025) 0 1px, transparent 1px 3px);
}
.dk button { font-family: inherit; }
.dk .btn {
  background: #0b1620; border: 1px solid #2a5568; color: #aee7f5;
  padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 13px;
  letter-spacing: 1px; transition: all .15s;
}
.dk .btn:hover { border-color: #38e1ff; color: #fff; box-shadow: 0 0 14px rgba(56,225,255,.25); }
.dk .btn.primary { border-color: #38e1ff; background: #0e2431; color: #d9f7ff; }
.dk .btn.danger { border-color: #7a2a2a; color: #ffb3ab; }
.dk .btn.danger:hover { border-color: #ff5e5e; box-shadow: 0 0 14px rgba(255,94,94,.25); }
.dk .btn.sm { padding: 4px 10px; font-size: 11px; }
.dk .btn.big { font-size: 16px; padding: 14px 34px; }

.dk .topbar {
  display: flex; align-items: center; gap: 14px; padding: 10px 16px;
  border-bottom: 1px solid #14293a; background: rgba(6,12,18,.85); z-index: 10;
  flex-wrap: wrap; font-size: 12px;
}
.dk .logo { color: #38e1ff; letter-spacing: 4px; font-weight: bold; font-size: 14px; text-shadow: 0 0 10px rgba(56,225,255,.5); }
.dk .hpwrap { display: flex; align-items: center; gap: 6px; min-width: 150px; flex: 1; max-width: 220px; }
.dk .bar { position: relative; flex: 1; height: 14px; background: #0a121a; border: 1px solid #22384a; border-radius: 3px; overflow: hidden; }
.dk .bar .fill { height: 100%; transition: width .3s; }
.dk .bar span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 10px; color: #eafcff; text-shadow: 0 0 4px #000; }
.dk .stat { color: #9fc3d0; }
.dk .stat b { color: #ffd28a; }
.dk .relicrow { display: flex; gap: 6px; }
.dk .relic {
  width: 26px; height: 26px; display: flex; align-items: center; justify-content: center;
  border: 1px solid #3a5f4a; border-radius: 5px; background: #0b1a14; color: #8affc1;
  font-size: 12px; cursor: help;
}

.dk .stage { flex: 1; position: relative; display: flex; flex-direction: column; }

.dk .center-col {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 14px; padding: 30px 20px; text-align: center;
}
.dk .title-glow {
  font-size: 52px; letter-spacing: 16px; color: #38e1ff; font-weight: bold;
  text-shadow: 0 0 24px rgba(56,225,255,.6), 0 0 60px rgba(56,225,255,.25);
  animation: dkflicker 4s infinite;
}
@keyframes dkflicker {
  0%, 92%, 96%, 100% { opacity: 1; }
  93%, 95% { opacity: .55; }
}
.dk .subtitle { color: #7ba3b0; letter-spacing: 3px; font-size: 13px; }
.dk .lore { max-width: 480px; color: #8fb5c2; font-size: 13px; line-height: 1.7; }
.dk .hd { color: #ffd28a; letter-spacing: 3px; margin: 0; font-size: 22px; }
.dk .hd.red { color: #ff5e5e; text-shadow: 0 0 18px rgba(255,94,94,.5); }
.dk .hd.cyan { color: #38e1ff; text-shadow: 0 0 18px rgba(56,225,255,.5); }
.dk .dim { color: #7ba3b0; font-size: 12px; line-height: 1.6; }
.dk .line { color: #ffd28a; font-size: 15px; }
.dk .row { display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; align-items: stretch; }

/* MAP */
.dk .mapwrap { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 10px; overflow: auto; }
.dk .mapsvg { width: 100%; max-width: 420px; height: auto; }
.dk .mnode { cursor: default; }
.dk .mnode.avail { cursor: pointer; }
.dk .mnode.avail .ring { animation: dkpulse 1.4s infinite; }
@keyframes dkpulse {
  0%, 100% { stroke-opacity: 1; r: 16; }
  50% { stroke-opacity: .35; }
}
.dk .legend { display: flex; gap: 16px; font-size: 11px; color: #7ba3b0; padding: 6px 0 12px; flex-wrap: wrap; justify-content: center; }

/* COMBAT */
.dk .battlefield {
  flex: 1; display: flex; align-items: stretch; gap: 8px; padding: 14px 14px 4px;
  min-height: 300px;
}
.dk .pside { width: 200px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; position: relative; }
.dk .eside { flex: 1; display: flex; align-items: center; justify-content: space-evenly; gap: 8px; flex-wrap: wrap; }
.dk .fighter {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px;
  padding: 10px 12px; border-radius: 10px; min-width: 150px;
}
.dk .fighter.enemy { cursor: default; border: 1px solid transparent; transition: all .15s; }
.dk .fighter.enemy.targetable { cursor: crosshair; border-color: rgba(255,94,94,.6); box-shadow: 0 0 16px rgba(255,94,94,.2); }
.dk .fighter.enemy.targetable:hover { border-color: #ff5e5e; box-shadow: 0 0 22px rgba(255,94,94,.45); }
.dk .glyph { width: 74px; height: 74px; filter: drop-shadow(0 0 8px rgba(56,225,255,.35)); }
.dk .fighter.boss .glyph { width: 108px; height: 108px; filter: drop-shadow(0 0 14px rgba(255,94,94,.5)); }
.dk .fname { font-size: 11px; letter-spacing: 1px; color: #9fd8e6; }
.dk .fighter .bar { width: 130px; height: 13px; flex: none; }
.dk .intent {
  height: 22px; font-size: 13px; letter-spacing: 1px; display: flex; align-items: center; gap: 5px;
}
.dk .intent.i-atk { color: #ff8d82; }
.dk .intent.i-def { color: #7fd4ff; }
.dk .intent.i-buff { color: #ffd28a; }
.dk .intent.i-deb { color: #c9ff8a; }
.dk .chips { display: flex; gap: 4px; flex-wrap: wrap; justify-content: center; min-height: 18px; }
.dk .chip { font-size: 9px; padding: 2px 5px; border-radius: 3px; border: 1px solid; letter-spacing: .5px; }
.dk .chip.str  { color: #ffd28a; border-color: #6b5325; }
.dk .chip.blk  { color: #7fd4ff; border-color: #23506b; }
.dk .chip.vuln { color: #ff8d82; border-color: #6b2a25; }
.dk .chip.weak { color: #c9ff8a; border-color: #4a6b25; }
.dk .chip.psn  { color: #8affc1; border-color: #256b46; }
.dk .chip.pow  { color: #d8b3ff; border-color: #4d2a6b; }

.dk .pops { position: absolute; top: 8px; left: 0; right: 0; pointer-events: none; z-index: 20; }
.dk .pop {
  position: absolute; left: 50%; transform: translateX(-50%);
  font-weight: bold; font-size: 18px; animation: dkfloat .9s ease-out forwards; text-shadow: 0 0 8px #000;
}
.dk .pop.dmg { color: #ff6b5e; }
.dk .pop.blk { color: #7fd4ff; font-size: 13px; }
.dk .pop.heal { color: #8affc1; }
.dk .pop.psn { color: #8affc1; }
@keyframes dkfloat {
  from { opacity: 1; transform: translate(-50%, 0); }
  to   { opacity: 0; transform: translate(-50%, -42px); }
}

.dk .target-banner {
  position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 25;
  background: rgba(20,8,8,.92); border: 1px solid #ff5e5e; color: #ffb3ab;
  padding: 8px 16px; border-radius: 6px; font-size: 12px; letter-spacing: 2px;
  display: flex; gap: 12px; align-items: center;
}

.dk .handbar {
  display: flex; align-items: flex-end; gap: 10px; padding: 6px 12px 14px; z-index: 15;
}
.dk .orb {
  flex: none; width: 58px; height: 58px; border-radius: 50%;
  border: 2px solid #38e1ff; background: radial-gradient(circle at 35% 30%, #14455a, #081a24);
  display: flex; align-items: baseline; justify-content: center; padding-top: 16px;
  box-shadow: 0 0 18px rgba(56,225,255,.35), inset 0 0 12px rgba(56,225,255,.25);
}
.dk .orb b { font-size: 20px; color: #eafcff; }
.dk .orb span { font-size: 11px; color: #7fd4ff; }
.dk .hand { flex: 1; display: flex; justify-content: center; align-items: flex-end; min-height: 172px; }
.dk .sidecol { flex: none; display: flex; flex-direction: column; gap: 6px; align-items: stretch; }
.dk .btn.end { border-color: #ffb454; color: #ffd9a1; }
.dk .btn.end:hover { box-shadow: 0 0 14px rgba(255,180,84,.3); }
.dk .piles { display: flex; flex-direction: column; gap: 4px; }
.dk .pile {
  background: none; border: 1px solid #1d3648; color: #7ba3b0; font-size: 10px;
  padding: 3px 8px; border-radius: 4px; cursor: pointer; letter-spacing: 1px;
}
.dk .pile:hover { border-color: #38e1ff; color: #aee7f5; }

/* CARDS */
.dk .card {
  --tc: #38e1ff;
  position: relative; width: 122px; height: 164px; border-radius: 9px;
  border: 1px solid var(--tc); background: linear-gradient(160deg, #0d1a24 0%, #070d14 70%);
  padding: 8px 9px 9px; margin: 0 -14px; cursor: pointer; flex: none;
  transition: transform .14s, box-shadow .14s, margin .14s;
  box-shadow: 0 2px 10px rgba(0,0,0,.6);
  display: flex; flex-direction: column;
}
.dk .card:hover { transform: translateY(-22px); z-index: 30; margin: 0 6px; box-shadow: 0 0 18px color-mix(in srgb, var(--tc) 45%, transparent), 0 8px 20px rgba(0,0,0,.7); }
.dk .card.sel { transform: translateY(-22px); z-index: 30; box-shadow: 0 0 22px var(--tc); }
.dk .card.disabled { opacity: .42; }
.dk .card.small { width: 110px; height: 150px; margin: 0; cursor: default; }
.dk .card.small:hover { transform: none; box-shadow: 0 2px 10px rgba(0,0,0,.6); }
.dk .card.small.pickable { cursor: pointer; }
.dk .card.small.pickable:hover { transform: translateY(-6px); box-shadow: 0 0 16px var(--tc); }
.dk .card.reward { margin: 0; }
.dk .cost {
  position: absolute; top: -8px; left: -8px; width: 26px; height: 26px; border-radius: 50%;
  background: #0e2431; border: 1.5px solid #38e1ff; color: #eafcff;
  display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold;
}
.dk .cname { font-size: 11px; font-weight: bold; color: #eafcff; letter-spacing: .3px; margin: 4px 0 2px; line-height: 1.25; }
.dk .ctype { font-size: 8px; letter-spacing: 2px; color: var(--tc); margin-bottom: 6px; }
.dk .cdesc { font-size: 10px; color: #a9ccd8; line-height: 1.45; }
.dk .cdesc div { margin-bottom: 2px; }

/* MODAL */
.dk .modal {
  position: absolute; inset: 0; z-index: 50; background: rgba(3,6,10,.82);
  display: flex; align-items: center; justify-content: center; padding: 20px;
}
.dk .panel {
  background: #081019; border: 1px solid #2a5568; border-radius: 10px;
  max-width: 640px; width: 100%; max-height: 85%; display: flex; flex-direction: column;
}
.dk .panel-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 12px 16px; border-bottom: 1px solid #14293a; color: #38e1ff; letter-spacing: 2px; font-size: 13px;
}
.dk .cgrid { display: flex; flex-wrap: wrap; gap: 12px; padding: 16px; overflow: auto; justify-content: center; }

.dk .btn:disabled { opacity: .35; pointer-events: none; }
.dk .pslot {
  width: 26px; height: 26px; display: flex; align-items: center; justify-content: center;
  border: 1px dashed #2a3f52; border-radius: 5px; background: none; color: #3f5a6e; font-size: 13px; padding: 0;
}
.dk .pslot.full { border: 1px solid #4d2a6b; background: #140b1e; color: #d8b3ff; cursor: pointer; }
.dk .pslot.full:hover { box-shadow: 0 0 10px rgba(199,139,255,.4); }
.dk .shopitem { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.dk .price { font-size: 12px; color: #ffd28a; letter-spacing: 1px; }
.dk .price.sold { color: #4d7183; }
.dk .shoprelic { max-width: 300px; gap: 10px; }
.dk .shoprelic.dimmed { opacity: .4; }
.dk .evchoices { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 440px; }
.dk .evchoices .btn { text-align: left; }

.dk .help { padding: 6px 20px 20px; overflow: auto; font-size: 12px; line-height: 1.7; color: #a9ccd8; }
.dk .help p { margin: 6px 0; }
.dk .hsec { margin-top: 14px; }
.dk .ht { color: #38e1ff; letter-spacing: 2px; font-size: 12px; margin-bottom: 4px; border-bottom: 1px solid #14293a; padding-bottom: 4px; }
.dk .hk { color: #eafcff; font-weight: bold; }

.dk .relic-got {
  display: flex; align-items: center; gap: 12px; text-align: left;
  border: 1px solid #3a5f4a; background: #0b1a14; padding: 12px 16px; border-radius: 8px; max-width: 380px;
}
.dk .ric { font-size: 24px; color: #8affc1; }
.dk .turnlabel { text-align: center; font-size: 10px; letter-spacing: 3px; color: #4d7183; padding-top: 8px; }

@media (max-width: 640px) {
  .dk .pside { width: 130px; }
  .dk .fighter { min-width: 110px; }
  .dk .fighter .bar { width: 100px; }
  .dk .glyph { width: 56px; height: 56px; }
  .dk .card { width: 104px; height: 150px; margin: 0 -22px; }
  .dk .title-glow { font-size: 34px; letter-spacing: 9px; }
}
`;

/* ════════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT — everything below runs inside this one React function.
   ════════════════════════════════════════════════════════════════════════════

   COMPONENT STATE — this is the ENTIRE game state. Nothing else persists.
   Each useState returns [value, setter]. Read `value`; change it via `setter`.
   React re-renders whenever any setter runs, redrawing the screen from state.

     screen    which screen is showing — the master switch (drives the render)
     player    { hp, maxHp, gold, maxEnergy, relics[], deck[], potions[], removes }
               gold = scrap; deck = array of {id,key,up}; the persistent run state
     map       floors[][] from generateMap
     pos       {f,i} = the node you're standing on
     path      list of "f-i" strings you've visited (for drawing traveled routes)
     combat    the ACTIVE fight object, or null. Holds hand/draw/discard/exhaust
               piles, energy, block, player statuses, and the enemies[]. This is
               the big one — created in startCombat, mutated via clones, cleared
               when the fight ends.
     reward    the post-combat loot screen data (gold, card choices, relic, potion)
     overlay   which modal is open ("deck","upgrade","remove","help","potion:0"…) or null
     selected  card index the player has tapped in hand (for target selection)
     restUsed  has the repair bay's one action been spent
     shop      current shop stock, or null
     event     current event {def, outcome}, or null
     pops      floating damage/heal numbers (purely visual, auto-expire)
   REFS (don't trigger re-renders): popId = counter for pops; usedEvents = event
   ids already seen this run, so they don't repeat.

   hasRelic(k): convenience check used all over the combat code for relic effects.
   addPop(): spawns a floating "-7"/"+5" number over a target, removed after 900ms. */
export default function Derelict() {
  const [screen, setScreen] = useState("title");
  const [player, setPlayer] = useState(null);
  const [map, setMap] = useState(null);
  const [pos, setPos] = useState(null);
  const [path, setPath] = useState([]);
  const [combat, setCombat] = useState(null);
  const [reward, setReward] = useState(null);
  const [overlay, setOverlay] = useState(null);
  const [selected, setSelected] = useState(null);
  const [restUsed, setRestUsed] = useState(false);
  const [shop, setShop] = useState(null);
  const [event, setEvent] = useState(null);
  const [pops, setPops] = useState([]);
  const popId = useRef(1);
  const usedEvents = useRef([]);

  const hasRelic = (k) => player && player.relics.includes(k);

  function addPop(target, text, kind) {
    const id = popId.current++;
    const off = rand(-24, 24);
    setPops((p) => [...p, { id, target, text, kind, off }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 900);
  }

  /* ── RUN SETUP ──
     starterDeck(): the fixed 10-card opening deck (5 Laser, 4 Deflector, 1 EMP).
     newRun(): wipes all state to a fresh run and drops you on the map. This is
     your one-stop "what does a new game start with" function — change starting
     HP (70), energy (3), or deck here. */
  function starterDeck() {
    const d = [];
    for (let i = 0; i < 5; i++) d.push({ id: uid(), key: "laser", up: false });
    for (let i = 0; i < 4; i++) d.push({ id: uid(), key: "deflect", up: false });
    d.push({ id: uid(), key: "emp", up: false });
    return d;
  }

  function newRun() {
    setPlayer({ hp: 70, maxHp: 70, gold: 0, maxEnergy: 3, relics: [], deck: starterDeck(), potions: [], removes: 0 });
    setMap(generateMap());
    setPos(null); setPath([]); setCombat(null); setReward(null);
    setShop(null); setEvent(null);
    setOverlay(null); setSelected(null);
    usedEvents.current = [];
    setScreen("map");
  }

  /* ── MAP NAVIGATION ──
     isVisited/isAvailable: which nodes are lit up. You can only move to a node on
     the NEXT floor that the current node connects to (or any floor-0 node at start).
     nodeXY: converts a floor/index into SVG pixel coordinates for drawing.
     grantRelic/rollRelic: give a relic / pick a random unowned one (battery also
     bumps maxEnergy — that's the one relic with an immediate stat change). */
  const isVisited = (f, i) => path.includes(f + "-" + i);
  const isAvailable = (f, i) => {
    if (!pos) return f === 0;
    return f === pos.f + 1 && map[pos.f][pos.i].next.includes(i);
  };
  const nodeXY = (f, i) => {
    const n = map[f].length;
    const x = n === 1 ? 175 : 55 + (i * 240) / (n - 1);
    const y = 555 - f * 74;
    return [x, y];
  };

  function grantRelic(k) {
    setPlayer((p) => ({
      ...p,
      relics: [...p.relics, k],
      maxEnergy: p.maxEnergy + (k === "battery" ? 1 : 0),
    }));
  }

  function rollRelic() {
    const opts = Object.keys(RELIC_DEFS).filter((k) => !player.relics.includes(k));
    return opts.length ? opts[rand(0, opts.length - 1)] : null;
  }

  /* rollCardChoices(n): pick n distinct random cards weighted by rarity
     (60% common / 30% uncommon / 10% rare). Used for BOTH combat rewards (3) and
     shop stock (5). The `guard` counter just prevents an infinite loop if the
     pool ever runs dry. Starters and curses never appear (they aren't in these
     rarities). Returns fresh deck instances with new uids. */
  function rollCardChoices(count = 3) {
    const picks = [];
    let guard = 0;
    while (picks.length < count && guard++ < 120) {
      const r = Math.random();
      const rar = r < 0.6 ? "common" : r < 0.9 ? "uncommon" : "rare";
      const opts = Object.keys(CARD_DEFS).filter(
        (k) => CARD_DEFS[k].rarity === rar && !picks.includes(k)
      );
      if (opts.length) picks.push(opts[rand(0, opts.length - 1)]);
    }
    return picks.map((k) => ({ id: uid(), key: k, up: false }));
  }

  /* clickNode(f,i): THE map dispatcher. When you tap a reachable node it records
     your new position, then routes to the right screen/handler based on node.type.
     This is the hub that connects the map to every other system. */
  function clickNode(f, i) {
    if (!isAvailable(f, i)) return;
    const node = map[f][i];
    setPos({ f, i });
    setPath((p) => [...p, f + "-" + i]);
    if (node.type === "combat" || node.type === "elite" || node.type === "boss") {
      startCombat(node.type, f, node.bossKey);
    } else if (node.type === "rest") {
      setRestUsed(false);
      setScreen("rest");
    } else if (node.type === "shop") {
      openShop();
    } else if (node.type === "event") {
      openEvent();
    } else if (node.type === "treasure") {
      const r = rollRelic();
      if (r) grantRelic(r);
      else setPlayer((p) => ({ ...p, gold: p.gold + 30 }));
      setReward({ relic: r, treasure: true });
      setScreen("treasure");
    }
  }

  /* ── SHOP ──
     openShop: rolls 5 cards (priced by rarity) + 2 unowned relics, stores as
     `shop`, switches screen. buyCard/buyRelic: deduct scrap, add the item, mark
     it sold. removeCost rises 15 per removal (40, 55, 70…) — removeDeckCard is
     wired to the "remove" overlay. Deck can't go below 5 cards. priceOf sets the
     card price bands; tweak numbers here to rebalance the economy. */
  const priceOf = (key) => {
    const r = CARD_DEFS[key].rarity;
    return r === "rare" ? 100 + rand(0, 25) : r === "uncommon" ? 70 + rand(0, 15) : 45 + rand(0, 12);
  };

  function openShop() {
    const cards = rollCardChoices(5).map((card) => ({ card, price: priceOf(card.key), sold: false }));
    const relics = shuffle(Object.keys(RELIC_DEFS).filter((k) => !player.relics.includes(k)))
      .slice(0, 2)
      .map((key) => ({ key, price: 145 + rand(0, 20), sold: false }));
    setShop({ cards, relics });
    setScreen("shop");
  }

  function buyCard(i) {
    const it = shop.cards[i];
    if (!it || it.sold || player.gold < it.price) return;
    setPlayer((p) => ({ ...p, gold: p.gold - it.price, deck: [...p.deck, it.card] }));
    setShop((s) => ({ ...s, cards: s.cards.map((x, xi) => (xi === i ? { ...x, sold: true } : x)) }));
  }

  function buyRelic(i) {
    const it = shop.relics[i];
    if (!it || it.sold || player.gold < it.price) return;
    setPlayer((p) => ({
      ...p,
      gold: p.gold - it.price,
      relics: [...p.relics, it.key],
      maxEnergy: p.maxEnergy + (it.key === "battery" ? 1 : 0),
    }));
    setShop((s) => ({ ...s, relics: s.relics.map((x, xi) => (xi === i ? { ...x, sold: true } : x)) }));
  }

  const removeCost = player ? 40 + 15 * player.removes : 40;

  function removeDeckCard(id) {
    if (player.gold < removeCost || player.deck.length <= 5) return;
    setPlayer((p) => ({
      ...p,
      gold: p.gold - removeCost,
      removes: p.removes + 1,
      deck: p.deck.filter((c) => c.id !== id),
    }));
    setOverlay(null);
  }

  /* ── EVENTS ──
     openEvent: picks a random not-yet-seen event, shows it. resolveEvent(i): the
     big switch that applies the consequence of choice `i` for the current event,
     matched by event id — this is the behavior half that pairs with the EVENTS
     text table up top. addCurse: helper that appends a Corrupted Data card to the
     deck (used by several bad outcomes). Each branch sets `out`, the result text
     shown before CONTINUE. Event HP loss is clamped so it can never kill you. */
  function openEvent() {
    const pool = EVENTS.filter((e) => !usedEvents.current.includes(e.id));
    const src = pool.length ? pool : EVENTS;
    const def = src[rand(0, src.length - 1)];
    usedEvents.current.push(def.id);
    setEvent({ def, outcome: null });
    setScreen("event");
  }

  const addCurse = (p) => ({ ...p, deck: [...p.deck, { id: uid(), key: "corrupt", up: false }] });

  function resolveEvent(i) {
    const id = event.def.id;
    let out = "";
    if (id === "medbay") {
      if (i === 0) {
        const cursed = Math.random() < 0.35;
        setPlayer((p) => (cursed ? addCurse({ ...p, hp: p.maxHp }) : { ...p, hp: p.maxHp }));
        out = cursed
          ? "The autosurgeon knits you back to full — and the blinking filtration unit vents a nanite colony into your suit. Gained CORRUPTED DATA."
          : "The autosurgeon knits you back to full health. The blinking light was just a dying battery.";
      } else {
        setPlayer((p) => ({ ...p, gold: p.gold + 45 }));
        out = "You strip the medbay for parts. +45 ◈.";
      }
    } else if (id === "crewman") {
      if (i === 0) {
        const r = rollRelic();
        if (r) {
          setPlayer((p) => ({ ...p, gold: p.gold - 25, relics: [...p.relics, r], maxEnergy: p.maxEnergy + (r === "battery" ? 1 : 0) }));
          out = `You stabilize him. He presses something into your glove before losing consciousness: ${RELIC_DEFS[r].name}.`;
        } else {
          setPlayer((p) => ({ ...p, gold: p.gold - 25 + 40 }));
          out = "You stabilize him. He has nothing left but gratitude — and 40 ◈ in loose scrap.";
        }
      } else if (i === 1) {
        setPlayer((p) => addCurse({ ...p, gold: p.gold + 30 }));
        out = "You take the battery from a dying man. +30 ◈ — but his suit AI burns a parting gift into your systems. Gained CORRUPTED DATA.";
      } else {
        out = "You leave him to the ship. His radio crackles behind you for a long time.";
      }
    } else if (id === "gamble") {
      if (i === 0) {
        const win = Math.random() < 0.5;
        setPlayer((p) => ({ ...p, gold: p.gold + (win ? 30 : -30) }));
        out = win ? "JACKPOT. The terminal spits out double your stake. +30 ◈ net." : "HOUSE WINS. The terminal eats your scrap and plays a tiny sad jingle. −30 ◈.";
      } else out = "You keep walking. The terminal boos quietly.";
    } else if (id === "recompiler") {
      if (i === 0) {
        const idx = rand(0, player.deck.length - 1);
        const old = player.deck[idx];
        const pool = Object.keys(CARD_DEFS).filter((k) => ["common", "uncommon", "rare"].includes(CARD_DEFS[k].rarity) && k !== old.key);
        const nk = pool[rand(0, pool.length - 1)];
        setPlayer((p) => {
          const d = [...p.deck];
          d[idx] = { id: uid(), key: nk, up: false };
          return { ...p, deck: d };
        });
        out = `${CARD_DEFS[old.key].name} dissolves into grey slurry — and reprints as ${CARD_DEFS[nk].name}.`;
      } else out = "You keep your loadout the way you built it.";
    } else if (id === "trainsim") {
      if (i === 0) {
        const targets = shuffle(player.deck.filter((c) => !c.up && CARD_DEFS[c.key].type !== "curse")).slice(0, 2);
        if (targets.length) {
          const ids = targets.map((c) => c.id);
          setPlayer((p) => ({ ...p, deck: p.deck.map((c) => (ids.includes(c.id) ? { ...c, up: true } : c)) }));
          out = `The sim runs you ragged. ${targets.map((c) => CARD_DEFS[c.key].name).join(" and ")} upgraded.`;
        } else {
          setPlayer((p) => ({ ...p, gold: p.gold + 20 }));
          out = "Nothing left to drill. The sim awards you a participation stipend. +20 ◈.";
        }
      } else {
        const starters = player.deck.filter((c) => CARD_DEFS[c.key].rarity === "starter");
        if (starters.length && player.deck.length > 5) {
          const t = starters[rand(0, starters.length - 1)];
          setPlayer((p) => ({ ...p, deck: p.deck.filter((c) => c.id !== t.id) }));
          out = `${CARD_DEFS[t.key].name}${t.up ? "+" : ""} deleted from your loadout. Lighter already.`;
        } else {
          setPlayer((p) => ({ ...p, gold: p.gold + 15 }));
          out = "No protocols worth stripping. The sim logs a diagnostic instead. +15 ◈.";
        }
      }
    } else if (id === "cryopod") {
      if (i === 0) {
        if (Math.random() < 0.55) {
          const r = rollRelic();
          if (r) {
            setPlayer((p) => ({ ...p, relics: [...p.relics, r], maxEnergy: p.maxEnergy + (r === "battery" ? 1 : 0) }));
            out = `The specimen is long dead. Its personal effects are not: ${RELIC_DEFS[r].name}.`;
          } else {
            setPlayer((p) => ({ ...p, gold: p.gold + 40 }));
            out = "The specimen is long dead. You pocket 40 ◈ in personal effects.";
          }
        } else {
          setPlayer((p) => ({ ...p, hp: Math.max(1, p.hp - 10) }));
          out = "The specimen is awake. You put it down — but not before it opens your suit at the shoulder. −10 HP.";
        }
      } else out = "You leave the pod frosted. The amber light watches you go.";
    } else if (id === "terminal") {
      if (i === 0) {
        const rares = Object.keys(CARD_DEFS).filter((k) => CARD_DEFS[k].rarity === "rare");
        const nk = rares[rand(0, rares.length - 1)];
        setPlayer((p) => ({ ...p, hp: Math.max(1, p.hp - 6), deck: [...p.deck, { id: uid(), key: nk, up: false }] }));
        out = `The download bites back on the way in. −6 HP — but you now hold the schematics for ${CARD_DEFS[nk].name}.`;
      } else {
        const curses = player.deck.filter((c) => c.key === "corrupt");
        if (curses.length) {
          setPlayer((p) => ({ ...p, deck: p.deck.filter((c) => c.key !== "corrupt") }));
          out = `The purge routine scrubs your systems clean. ${curses.length} CORRUPTED DATA removed from your deck.`;
        } else {
          setPlayer((p) => ({ ...p, gold: p.gold + 10 }));
          out = "Your systems come back clean. The terminal pays out a bug bounty. +10 ◈.";
        }
      }
    } else if (id === "rations") {
      if (i === 0) {
        setPlayer((p) => ({ ...p, hp: Math.min(p.maxHp, p.hp + 12) }));
        out = "The best meal you've had since docking. +12 HP.";
      } else {
        if (player.potions.length < 2) {
          setPlayer((p) => ({ ...p, potions: [...p.potions, "medkit"] }));
          out = "You seal the Trauma Kit into your belt. The rations you leave for the ghosts.";
        } else {
          setPlayer((p) => ({ ...p, gold: p.gold + 20 }));
          out = "Your belt is full, so you barter the kit to your own inventory log. +20 ◈.";
        }
      }
    } else if (id === "ghost") {
      if (i === 0) {
        const r = Math.random();
        if (r < 0.4) {
          const rk = rollRelic();
          if (rk) {
            setPlayer((p) => ({ ...p, relics: [...p.relics, rk], maxEnergy: p.maxEnergy + (rk === "battery" ? 1 : 0) }));
            out = `The signal leads to a supply cache someone hid before the end. ${RELIC_DEFS[rk].name} acquired. The voice stops.`;
          } else {
            setPlayer((p) => ({ ...p, gold: p.gold + 40 }));
            out = "The signal leads to a hidden cache. +40 ◈. The voice stops.";
          }
        } else if (r < 0.7) {
          setPlayer((p) => ({ ...p, gold: p.gold + 40 }));
          out = "A dead drop of salvage tagged with your name. You don't ask how. +40 ◈.";
        } else {
          setPlayer((p) => addCurse(p));
          out = "The corridor is empty. The signal was coming from inside your suit. Gained CORRUPTED DATA.";
        }
      } else {
        setPlayer((p) => ({ ...p, gold: p.gold + 10 }));
        out = "You log the coordinates for the salvage guild and keep moving. +10 ◈. The voice says your name once more, softly.";
      }
    }
    setEvent((e) => ({ ...e, outcome: out }));
  }

  /* ── POTIONS ──
     takePotion: grab the post-combat potion drop (belt max 2). discardPotion:
     toss one. usePotion(idx): apply the effect. If in combat it clones the combat
     object, mutates it, and — importantly — checks whether the effect (thermite)
     just won the fight, calling winCombat if so. Outside combat only the medkit
     works (heal 12). This is the one place potion effects live. */
  function takePotion() {
    if (!reward || !reward.potion || reward.potionTaken || player.potions.length >= 2) return;
    setPlayer((p) => ({ ...p, potions: [...p.potions, reward.potion] }));
    setReward((r) => ({ ...r, potionTaken: true }));
  }

  function discardPotion(idx) {
    setPlayer((p) => ({ ...p, potions: p.potions.filter((_, i) => i !== idx) }));
    setOverlay(null);
  }

  function usePotion(idx) {
    const key = player.potions[idx];
    if (!key) return;
    const def = POTION_DEFS[key];
    const inCombat = screen === "combat" && combat;
    if (def.combatOnly && !inCombat) return;

    if (!inCombat) {
      // medkit outside combat
      setPlayer((p) => ({ ...p, hp: Math.min(p.maxHp, p.hp + 12), potions: p.potions.filter((_, i) => i !== idx) }));
      setOverlay(null);
      return;
    }

    const s = cloneC(combat);
    let hp = player.hp;
    if (key === "thermite") {
      s.enemies.forEach((e, ei) => {
        if (e.dead) return;
        let d = 15;
        const ab = Math.min(e.block, d);
        e.block -= ab; d -= ab;
        if (d > 0) { e.hp -= d; addPop("e" + ei, "-" + d, "dmg"); }
        if (e.hp <= 0) { e.hp = 0; e.dead = true; }
        else checkPhase(e);
      });
    } else if (key === "shieldcell") {
      s.block += 12; addPop("p", "+12", "blk");
    } else if (key === "energycell") {
      s.energy += 2;
    } else if (key === "stimshot") {
      s.str += 2;
    } else if (key === "medkit") {
      const nh = Math.min(player.maxHp, hp + 12);
      if (nh > hp) addPop("p", "+" + (nh - hp), "heal");
      hp = nh;
    }
    setPlayer((p) => ({ ...p, hp, potions: p.potions.filter((_, i) => i !== idx) }));
    setOverlay(null);
    if (s.enemies.every((e) => e.dead)) { winCombat(s.kind); return; }
    setCombat(s);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     COMBAT ENGINE — the heart of the game. Read this section top to bottom.
     ══════════════════════════════════════════════════════════════════════════
     The `combat` state object holds four card piles (hand, draw, discard, exhaust
     — plus `removed` for one-shot removals), the enemies[], your energy/block/
     statuses, and `powers` (persistent power-card effects). A fight ends when all
     enemies are dead (win) or your HP hits 0 (checked in endTurn → gameover).

     THE CLONE PATTERN: React state must not be mutated in place. So every action
     does `const s = cloneC(combat)`, mutates the CLONE freely (push cards, subtract
     HP…), then `setCombat(s)` to commit. cloneC deep-copies the piles and enemies
     so the old state object is never touched. If you ever see combat "not updating,"
     it's almost always because something mutated `combat` directly instead of a clone.

     cloneC: the deep-copy helper described above.
     drawInto(s,n): draw n cards from draw→hand. When draw runs empty it reshuffles
     the discard pile back into draw (standard deckbuilder reshuffle). If both are
     empty it just stops (you can be out of cards). */
  const cloneC = (c) => ({
    ...c,
    enemies: c.enemies.map((e) => ({ ...e })),
    hand: [...c.hand], draw: [...c.draw], discard: [...c.discard],
    exhaust: [...c.exhaust], removed: [...c.removed],
    powers: { ...c.powers },
  });

  function drawInto(s, n) {
    for (let k = 0; k < n; k++) {
      if (!s.draw.length) {
        if (!s.discard.length) break;
        s.draw = shuffle(s.discard);
        s.discard = [];
      }
      s.hand.push(s.draw.pop());
    }
  }

  /* makeEnemy(k, targeting): spawns a live enemy instance from its def — rolls HP,
     zeroes statuses, sets its move index. `targeting` (from the Targeting Array
     relic) gives it 1 starting Vulnerable. Also used mid-fight for Hive summons. */
  function makeEnemy(k, targeting) {
    const d = ENEMY_DEFS[k];
    const hp = rand(d.hp[0], d.hp[1]);
    return {
      key: k, name: d.name, hp, maxHp: hp, block: 0,
      str: 0, vuln: targeting ? 1 : 0, weak: 0, poison: 0,
      mi: 0, dead: false, phase2: false,
    };
  }

  /* startCombat(kind, f, bossKey): sets up a fight. Picks the enemy group (boss/
     elite/easy/hard by floor), builds the fresh combat object — shuffles your deck
     into draw, applies start-of-combat relics (capacitor energy, ablative block,
     subroutine strength, uplink extra draw), then draws the opening hand of 5. */
  function startCombat(kind, f, bossKey) {
    let group;
    if (kind === "boss") group = [bossKey || "mother"];
    else if (kind === "elite") group = ELITES[rand(0, ELITES.length - 1)];
    else group = (f < 3 ? EASY : HARD)[rand(0, (f < 3 ? EASY : HARD).length - 1)];
    const enemies = group.map((k) => makeEnemy(k, hasRelic("targeting")));
    const s = {
      kind, enemies,
      draw: shuffle(player.deck), hand: [], discard: [], exhaust: [], removed: [],
      energy: player.maxEnergy + (hasRelic("capacitor") ? 1 : 0),
      block: hasRelic("ablative") ? 6 : 0,
      str: hasRelic("subroutine") ? 1 : 0,
      vuln: 0, weak: 0, poison: 0,
      powers: { aura: 0, plating: 0, auxEnergy: 0 },
      turn: 1,
    };
    drawInto(s, 5 + (hasRelic("uplink") ? 2 : 0));
    setSelected(null);
    setCombat(s);
    setScreen("combat");
  }

  /* checkPhase(e): the "enrage" flip. Any enemy with a moves2 cycle (the bosses)
     switches to it at ≤50% HP, resets its move counter, and gains +2 Strength.
     Called any time an enemy takes damage. */
  const checkPhase = (e) => {
    const d = ENEMY_DEFS[e.key];
    if (d.moves2 && !e.phase2 && e.hp <= e.maxHp / 2) {
      e.phase2 = true; e.mi = 0; e.str += 2;
    }
  };

  /* winCombat(kind): fight won. Awards scrap (bonus for elite/boss and the magnet
     relic), heals if you have the medical drone, clears combat. Boss → victory
     screen. Otherwise rolls the reward screen: 3 card choices, an elite relic, and
     a possible potion drop (60% elite / 35% normal). Change loot economics here. */
  function winCombat(kind) {
    setSelected(null);
    const gold =
      rand(15, 30) + (hasRelic("magnet") ? 15 : 0) +
      (kind === "elite" ? 15 : 0) + (kind === "boss" ? 60 : 0);
    setPlayer((p) => ({
      ...p,
      gold: p.gold + gold,
      hp: p.relics.includes("meddrone") ? Math.min(p.maxHp, p.hp + 6) : p.hp,
    }));
    setCombat(null);
    if (kind === "boss") { setScreen("victory"); return; }
    const potion = Math.random() < (kind === "elite" ? 0.6 : 0.35)
      ? POTION_KEYS[rand(0, POTION_KEYS.length - 1)]
      : null;
    setReward({
      gold,
      cards: rollCardChoices(3),
      relic: kind === "elite" ? rollRelic() : null,
      potion, potionTaken: false,
      cardTaken: false, pickedId: null,
    });
    setScreen("reward");
  }

  /* playCard(hi, ti): resolve the card at hand-index `hi` on target enemy `ti`.
     FLOW:
       1. Validate: exists, not a curse, you can afford it.
       2. Targeting: attacks/debuffs on a single enemy need a target. If none was
          passed and there are multiple enemies, stash the card as `selected` and
          RETURN — the UI now waits for a click on an enemy, which calls playCard
          again WITH ti. AoE cards and pure self-buffs skip this.
       3. Clone combat, pay energy, then apply each field the card has (dmg via the
          hitEnemy helper, statuses, block, strength, heal, power effects).
       4. Move the card to the right pile: power → removed (stays out all fight),
          exhaust → exhaust pile, otherwise → discard. Then draw if it says draw.
       5. Commit HP + combat. If that killed the last enemy, win immediately.
     hitEnemy(): the shared "apply N damage to enemy idx" routine — runs the damage
     formula, eats block first, applies leftover to HP, flags death / phase flip. */
  function playCard(hi, ti) {
    const c = combat;
    if (!c) return;
    const card = c.hand[hi];
    if (!card) return;
    const v = cardVals(card);
    if (v.type === "curse") return;              // curses are unplayable
    if (v.cost > c.energy) return;               // can't afford
    const alive = c.enemies.map((e, i) => (!e.dead ? i : -1)).filter((i) => i >= 0);
    const needsTarget = !v.aoe && (v.dmg || v.vuln || v.weak || v.poison);
    if (needsTarget && ti == null) {
      if (alive.length === 1) ti = alive[0];     // only one enemy → auto-target
      else { setSelected(hi); return; }          // else enter target-select mode
    }
    setSelected(null);

    const s = cloneC(c);
    s.energy -= v.cost;
    if (v.energyGain) s.energy += v.energyGain;
    let hp = player.hp;

    const hitEnemy = (idx, base) => {
      const e = s.enemies[idx];
      if (!e || e.dead) return;
      let d = calcDmg(base, s.str, s.weak > 0, e.vuln > 0);
      const ab = Math.min(e.block, d);
      e.block -= ab; d -= ab;
      if (d > 0) { e.hp -= d; addPop("e" + idx, "-" + d, "dmg"); }
      else addPop("e" + idx, "BLOCKED", "blk");
      if (e.hp <= 0) { e.hp = 0; e.dead = true; }
      else checkPhase(e);
    };

    if (v.dmg) {
      const targets = v.aoe ? alive : [ti];
      for (let h = 0; h < (v.hits || 1); h++) targets.forEach((t) => hitEnemy(t, v.dmg));
    }
    if (v.vuln || v.weak || v.poison) {
      (v.aoe ? alive : [ti]).forEach((idx) => {
        const e = s.enemies[idx];
        if (!e || e.dead) return;
        if (v.vuln) e.vuln += v.vuln;
        if (v.weak) e.weak += v.weak;
        if (v.poison) e.poison += v.poison;
      });
    }
    if (v.block) { s.block += v.block; addPop("p", "+" + v.block, "blk"); }
    if (v.str) s.str += v.str;
    if (v.heal) {
      const nh = Math.min(player.maxHp, hp + v.heal);
      if (nh > hp) addPop("p", "+" + (nh - hp), "heal");
      hp = nh;
    }
    if (v.aura) s.powers.aura += v.aura;
    if (v.plating) s.powers.plating += v.plating;
    if (v.auxEnergy) s.powers.auxEnergy += v.auxEnergy;

    s.hand.splice(hi, 1);
    if (v.type === "power") s.removed.push(card);
    else if (v.exhaust) s.exhaust.push(card);
    else s.discard.push(card);

    if (v.draw) drawInto(s, v.draw);

    if (hp !== player.hp) setPlayer((p) => ({ ...p, hp }));
    if (s.enemies.every((e) => e.dead)) { winCombat(s.kind); return; }
    setCombat(s);
  }

  /* endTurn(): the whole enemy turn + start of your next turn, in one pass. This
     is the most intricate function — the ORDER of operations is deliberate and is
     what makes statuses feel fair. Sequence:
       1. Aura powers deal their end-of-turn AoE (can win the fight here).
       2. Discard your whole hand; tick DOWN your Vulnerable/Weak by 1 (they were
          applied to YOU and last on your turns).
       3. ENEMY PHASE — for each living enemy: clear its block, take poison damage,
          then perform its telegraphed move (attack eats your block then HP; def/
          buff/debuff/summon as per move type). Summons are queued and added after
          the loop so we don't modify the list mid-iteration. Each enemy then ticks
          its OWN vuln/weak down and advances its move counter.
       4. Check win (all dead) / loss (your hp ≤ 0).
       5. NEW PLAYER TURN — increment turn; reset block to plating value; refill
          energy (base + auxEnergy from powers); take your own poison tick; draw 5.
     Two separate poison ticks (enemies at step 3, you at step 5) and the split
     vuln/weak decrements are why debuffs last exactly the intended number of turns.
     Everything mutates the clone `s`; the setPlayer/setCombat at the end commit it. */
  function endTurn() {
    const c = combat;
    if (!c) return;
    setSelected(null);
    const s = cloneC(c);
    let hp = player.hp;

    // Static Aura fires at end of player turn
    if (s.powers.aura > 0) {
      s.enemies.forEach((e, i) => {
        if (e.dead) return;
        let d = s.powers.aura;
        const ab = Math.min(e.block, d);
        e.block -= ab; d -= ab;
        if (d > 0) { e.hp -= d; addPop("e" + i, "-" + d, "dmg"); }
        if (e.hp <= 0) { e.hp = 0; e.dead = true; }
        else checkPhase(e);
      });
      if (s.enemies.every((e) => e.dead)) { winCombat(s.kind); return; }
    }

    s.discard.push(...s.hand);
    s.hand = [];
    s.vuln = Math.max(0, s.vuln - 1);
    s.weak = Math.max(0, s.weak - 1);

    // enemy phase
    const toSummon = [];
    for (let i = 0; i < s.enemies.length; i++) {
      const e = s.enemies[i];
      if (e.dead) continue;
      e.block = 0;
      if (e.poison > 0) {
        e.hp -= e.poison;
        addPop("e" + i, "-" + e.poison, "psn");
        e.poison -= 1;
        if (e.hp <= 0) { e.hp = 0; e.dead = true; continue; }
        checkPhase(e);
      }
      const mv = moveOf(e);
      if (mv.t === "atk") {
        for (let h = 0; h < (mv.hits || 1); h++) {
          if (hp <= 0) break;
          let d = calcDmg(mv.v, e.str, e.weak > 0, s.vuln > 0);
          const ab = Math.min(s.block, d);
          s.block -= ab; d -= ab;
          if (d > 0) { hp -= d; addPop("p", "-" + d, "dmg"); }
          else addPop("p", "BLOCKED", "blk");
        }
        if (mv.poison) s.poison += mv.poison;
      } else if (mv.t === "def") {
        e.block += mv.v || 0;
        if (mv.str) e.str += mv.str;
      } else if (mv.t === "buff") {
        if (mv.str) e.str += mv.str;
      } else if (mv.t === "summon") {
        const aliveNow = s.enemies.filter((x) => !x.dead).length + toSummon.length;
        if (aliveNow < 3) toSummon.push("swarm");
        else e.block += 8;
      } else if (mv.t === "debuff") {
        if (mv.weak) s.weak += mv.weak;
        if (mv.vuln) s.vuln += mv.vuln;
      }
      e.mi += 1;
      e.vuln = Math.max(0, e.vuln - 1);
      e.weak = Math.max(0, e.weak - 1);
    }
    toSummon.forEach((k) => s.enemies.push(makeEnemy(k, false)));

    if (s.enemies.every((e) => e.dead)) {
      setPlayer((p) => ({ ...p, hp }));
      winCombat(s.kind);
      return;
    }
    if (hp <= 0) {
      setPlayer((p) => ({ ...p, hp: 0 }));
      setCombat(null);
      setScreen("gameover");
      return;
    }

    // new player turn
    s.turn += 1;
    s.block = s.powers.plating;
    if (s.powers.plating) addPop("p", "+" + s.powers.plating, "blk");
    s.energy = player.maxEnergy + s.powers.auxEnergy;
    if (s.poison > 0) {
      hp -= s.poison;
      addPop("p", "-" + s.poison, "psn");
      s.poison -= 1;
      if (hp <= 0) {
        setPlayer((p) => ({ ...p, hp: 0 }));
        setCombat(null);
        setScreen("gameover");
        return;
      }
    }
    drawInto(s, 5);
    setPlayer((p) => ({ ...p, hp }));
    setCombat(s);
  }

  /* ── REST BAY ── (one action only, gated by restUsed)
     restHeal: heal 30% of max HP. upgradeCard: permanently mark a card upgraded.
     Both set restUsed so you can't do both at one repair bay. */
  function restHeal() {
    setPlayer((p) => ({ ...p, hp: Math.min(p.maxHp, p.hp + Math.floor(p.maxHp * 0.3)) }));
    setRestUsed(true);
  }
  function upgradeCard(id) {
    setPlayer((p) => ({ ...p, deck: p.deck.map((c) => (c.id === id ? { ...c, up: true } : c)) }));
    setOverlay(null);
    setRestUsed(true);
  }

  /* ── REWARD ──
     takeCard: add the chosen reward card to your deck (one card per reward). */
  function takeCard(card) {
    if (reward.cardTaken) return;
    setPlayer((p) => ({ ...p, deck: [...p.deck, card] }));
    setReward((r) => ({ ...r, cardTaken: true, pickedId: card.id }));
  }

  /* ══════════════════════════════════════════════════════════════════════════
     RENDER HELPERS — small inline sub-components used by the big return() below.
     ══════════════════════════════════════════════════════════════════════════
     Pops: the floating damage numbers over a given target ("p" = player, "eN" =
     enemy N). Chips: the little status badges (block/strength/vuln/weak/poison).
     CardView/intentOf come next: CardView draws one card face; intentOf turns an
     enemy's upcoming move into the telegraph text/icon shown above it. */
  const Pops = ({ target }) => (
    <div className="pops">
      {pops.filter((p) => p.target === target).map((p) => (
        <div key={p.id} className={`pop ${p.kind}`} style={{ marginLeft: p.off }}>{p.text}</div>
      ))}
    </div>
  );

  const Chips = ({ o, powers }) => (
    <div className="chips">
      {o.block > 0 && <span className="chip blk">⛨ {o.block}</span>}
      {o.str > 0 && <span className="chip str">STR {o.str}</span>}
      {o.vuln > 0 && <span className="chip vuln">VULN {o.vuln}</span>}
      {o.weak > 0 && <span className="chip weak">WEAK {o.weak}</span>}
      {o.poison > 0 && <span className="chip psn">PSN {o.poison}</span>}
      {powers && powers.aura > 0 && <span className="chip pow">AURA {powers.aura}</span>}
      {powers && powers.plating > 0 && <span className="chip pow">PLATE {powers.plating}</span>}
      {powers && powers.auxEnergy > 0 && <span className="chip pow">CORE +{powers.auxEnergy}</span>}
    </div>
  );

  const Bar = ({ hp, max, color }) => (
    <div className="bar">
      <div className="fill" style={{ width: (100 * Math.max(0, hp)) / max + "%", background: color }} />
      <span>{Math.max(0, hp)}/{max}</span>
    </div>
  );

  function CardView({ card, small, disabled, onClick, sel, reward: rw }) {
    const v = cardVals(card);
    const tc = v.type === "attack" ? "#ff6b5e" : v.type === "skill" ? "#38e1ff" : v.type === "curse" ? "#8a4a4a" : "#c78bff";
    return (
      <div
        className={`card ${small ? "small" : ""} ${rw ? "reward" : ""} ${disabled ? "disabled" : ""} ${sel ? "sel" : ""} ${small && onClick ? "pickable" : ""}`}
        style={{ "--tc": tc }}
        onClick={onClick}
      >
        <div className="cost">{v.cost == null ? "✕" : v.cost}</div>
        <div className="cname">{v.name}{card.up ? "+" : ""}</div>
        <div className="ctype">{v.type.toUpperCase()}{card.up ? " · UPGRADED" : ""}</div>
        <div className="cdesc">{cardDesc(v).map((t, i) => <div key={i}>{t}</div>)}</div>
      </div>
    );
  }

  function intentOf(e) {
    const mv = moveOf(e);
    if (mv.t === "atk") {
      const d = calcDmg(mv.v, e.str, e.weak > 0, combat.vuln > 0);
      return { txt: "⚔ " + d + (mv.hits ? "×" + mv.hits : "") + (mv.poison ? " ☣" : ""), cls: "i-atk" };
    }
    if (mv.t === "def") return { txt: "⛨ DEFEND" + (mv.str ? " +STR" : ""), cls: "i-def" };
    if (mv.t === "buff") return { txt: "▲ POWERING UP", cls: "i-buff" };
    if (mv.t === "summon") return { txt: "◈ REPLICATING", cls: "i-buff" };
    return { txt: "☣ DEBUFF", cls: "i-deb" };
  }

  const potionIdx = typeof overlay === "string" && overlay.startsWith("potion:") ? +overlay.split(":")[1] : null;
  const overlayCards =
    overlay === "deck" || overlay === "upgrade" || overlay === "remove"
      ? (player
          ? (overlay === "upgrade" ? player.deck.filter((c) => !c.up && CARD_DEFS[c.key].type !== "curse") : player.deck)
          : [])
      : combat
        ? overlay === "draw"
          ? [...combat.draw].sort((a, b) => CARD_DEFS[a.key].name.localeCompare(CARD_DEFS[b.key].name))
          : overlay === "discard" ? combat.discard
          : overlay === "exhaust" ? combat.exhaust : []
        : [];
  const overlayTitle =
    overlay === "deck" ? "DECK MANIFEST" :
    overlay === "upgrade" ? "SELECT A CARD TO UPGRADE" :
    overlay === "remove" ? `REMOVE A CARD — ◈ ${removeCost}` :
    potionIdx != null ? "STIM BELT" :
    overlay === "draw" ? "DRAW PILE (shuffled)" :
    overlay === "discard" ? "DISCARD PILE" :
    overlay === "help" ? "FIELD MANUAL — HOW TO PLAY" : "EXHAUSTED";

  const finalBossKey = map ? (map[map.length - 1][0].bossKey || "mother") : "mother";

  /* ══════════════════════════════════════════════════════════════════════════
     RENDER — the JSX that draws the current screen. This is one big return.
     ══════════════════════════════════════════════════════════════════════════
     STRUCTURE:
       <div.dk> (namespaced root)
         <style> the whole CSS
         topbar   HP / scrap / deck / floor / relics / potions / help+deck buttons
                  (shown on every screen except title)
         <div.stage> then a chain of {screen === "..." && (...)} blocks — exactly
                  ONE renders at a time based on `screen`:
                    title → map → combat → reward → treasure → shop → event →
                    rest → victory → gameover
         modal    the overlay (deck view / upgrade picker / remove / potion /
                  help manual), shown on top when `overlay` is set.

     To change what a screen looks like, find its `{screen === "name" && (...)}`
     block. To add a NEW screen: add a screen name, a handler that setScreen("x"),
     and a new block here. Nothing else in the engine needs to know about it. */
  return (
    <div className="dk">
      <style>{CSS}</style>
      <div className="scan" />

      {player && screen !== "title" && (
        <div className="topbar">
          <span className="logo">DERELICT</span>
          <div className="hpwrap">
            <span className="stat">HP</span>
            <Bar hp={player.hp} max={player.maxHp} color="linear-gradient(90deg,#1f8f5f,#3ddc97)" />
          </div>
          <span className="stat">◈ <b>{player.gold}</b></span>
          <span className="stat">DECK <b>{player.deck.length}</b></span>
          <span className="stat">FLOOR <b>{pos ? pos.f + 1 : 0}/8</b></span>
          <div className="relicrow">
            {player.relics.map((k) => (
              <span key={k} className="relic" title={RELIC_DEFS[k].name + " — " + RELIC_DEFS[k].desc}>
                {RELIC_DEFS[k].icon}
              </span>
            ))}
          </div>
          <div className="relicrow">
            {[0, 1].map((i) =>
              player.potions[i] ? (
                <button key={i} className="pslot full"
                  title={POTION_DEFS[player.potions[i]].name + " — " + POTION_DEFS[player.potions[i]].desc}
                  onClick={() => setOverlay("potion:" + i)}>
                  {POTION_DEFS[player.potions[i]].icon}
                </button>
              ) : (
                <span key={i} className="pslot" title="Empty stim belt slot">·</span>
              )
            )}
          </div>
          <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setOverlay("help")}>? HELP</button>
          <button className="btn sm" onClick={() => setOverlay("deck")}>VIEW DECK</button>
        </div>
      )}

      <div className="stage">
        {/* ── TITLE ── */}
        {screen === "title" && (
          <div className="center-col">
            <div className="title-glow">DERELICT</div>
            <div className="subtitle">A DECKBUILDING ROGUELIKE</div>
            <p className="lore">
              Salvage vessel <b>HOLLOW VECTOR</b> went dark eight months ago. Your pod docks
              with a dead airlock and a cargo manifest worth a fortune. The ship's machines
              are still awake. The crew is… changed. Fight through eight decks. Reach the core.
            </p>
            <div className="row">
              <button className="btn primary big" onClick={newRun}>▸ BOARD THE SHIP</button>
              <button className="btn big" onClick={() => setOverlay("help")}>? HOW TO PLAY</button>
            </div>
            <div className="dim">Build your deck · Read enemy intents · Survive to the core</div>
          </div>
        )}

        {/* ── MAP ── */}
        {screen === "map" && map && (
          <div className="mapwrap">
            <div className="turnlabel">SHIP SCHEMATIC — CHOOSE YOUR ROUTE UPWARD</div>
            <svg className="mapsvg" viewBox="0 0 350 610">
              {map.map((row, f) =>
                f < map.length - 1
                  ? row.flatMap((node, i) =>
                      node.next.map((j) => {
                        const [x1, y1] = nodeXY(f, i);
                        const [x2, y2] = nodeXY(f + 1, j);
                        const lit = isVisited(f, i) && isVisited(f + 1, j);
                        return (
                          <line key={`${f}-${i}-${j}`} x1={x1} y1={y1} x2={x2} y2={y2}
                            stroke={lit ? "#38e1ff" : "#16303f"} strokeWidth={lit ? 2 : 1.5}
                            strokeDasharray={lit ? "none" : "4 4"} />
                        );
                      })
                    )
                  : null
              )}
              {map.map((row, f) =>
                row.map((node, i) => {
                  const [x, y] = nodeXY(f, i);
                  const avail = isAvailable(f, i);
                  const vis = isVisited(f, i);
                  const boss = node.type === "boss";
                  const rr = boss ? 22 : 16;
                  return (
                    <g key={`${f}-${i}`} className={`mnode ${avail ? "avail" : ""}`}
                       onClick={() => clickNode(f, i)}
                       style={{ opacity: vis || avail || !pos ? 1 : 0.45 }}>
                      <circle className="ring" cx={x} cy={y} r={rr}
                        fill={vis ? "#0e2431" : "#080f16"}
                        stroke={avail ? "#38e1ff" : vis ? "#2a7a92" : node.type === "elite" || boss ? "#7a2a2a" : "#1d3648"}
                        strokeWidth={avail ? 2.5 : 1.5} />
                      <text x={x} y={y + (boss ? 7 : 5)} textAnchor="middle"
                        fontSize={boss ? 20 : 14}
                        fill={boss ? "#ff5e5e" : node.type === "elite" ? "#ffb454" : node.type === "rest" ? "#8affc1" : node.type === "treasure" || node.type === "shop" ? "#ffd28a" : node.type === "event" ? "#c78bff" : "#9fd8e6"}>
                        {NODE_ICON[node.type]}
                      </text>
                      {boss && (
                        <text x={x} y={y - 30} textAnchor="middle" fontSize="9"
                          fill="#ff8d82" letterSpacing="2">
                          TARGET: {ENEMY_DEFS[node.bossKey || "mother"].name}
                        </text>
                      )}
                    </g>
                  );
                })
              )}
            </svg>
            <div className="legend">
              <span>⚔ combat</span><span style={{ color: "#ffb454" }}>◆ elite</span>
              <span style={{ color: "#8affc1" }}>✚ repair bay</span>
              <span style={{ color: "#ffd28a" }}>▣ cargo</span>
              <span style={{ color: "#ffd28a" }}>$ exchange</span>
              <span style={{ color: "#c78bff" }}>? anomaly</span>
              <span style={{ color: "#ff5e5e" }}>☠ the core</span>
            </div>
          </div>
        )}

        {/* ── COMBAT ── */}
        {screen === "combat" && combat && (
          <>
            {selected != null && (
              <div className="target-banner">
                SELECT TARGET
                <button className="btn sm danger" onClick={() => setSelected(null)}>CANCEL</button>
              </div>
            )}
            <div className="turnlabel">TURN {combat.turn}{combat.kind === "boss" ? " — CORE CHAMBER" : combat.kind === "elite" ? " — ELITE HOSTILE" : ""}</div>
            <div className="battlefield">
              <div className="pside fighter">
                <Pops target="p" />
                <PlayerGlyph />
                <div className="fname">SALVAGER</div>
                <Bar hp={player.hp} max={player.maxHp} color="linear-gradient(90deg,#1f8f5f,#3ddc97)" />
                <Chips o={combat} powers={combat.powers} />
              </div>
              <div className="eside">
                {combat.enemies.map((e, i) => {
                  if (e.dead) return null;
                  const it = intentOf(e);
                  const boss = ENEMY_DEFS[e.key].boss;
                  return (
                    <div key={i}
                      className={`fighter enemy ${boss ? "boss" : ""} ${selected != null ? "targetable" : ""}`}
                      onClick={() => { if (selected != null) playCard(selected, i); }}>
                      <Pops target={"e" + i} />
                      <div className={`intent ${it.cls}`}>{it.txt}</div>
                      <EnemyGlyph k={e.key} dead={e.dead} />
                      <div className="fname">{e.name}{e.phase2 ? " — ENRAGED" : ""}</div>
                      <Bar hp={e.hp} max={e.maxHp} color="linear-gradient(90deg,#8f1f2e,#ff5e5e)" />
                      <Chips o={e} />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="handbar">
              <div className="orb"><b>{combat.energy}</b><span>/{player.maxEnergy + combat.powers.auxEnergy}</span></div>
              <div className="hand">
                {combat.hand.map((card, hi) => (
                  <CardView key={card.id} card={card}
                    disabled={cardVals(card).cost > combat.energy}
                    sel={selected === hi}
                    onClick={() => {
                      if (cardVals(card).cost > combat.energy) return;
                      if (selected === hi) setSelected(null);
                      else playCard(hi);
                    }} />
                ))}
              </div>
              <div className="sidecol">
                <button className="btn end" onClick={endTurn}>END TURN ▸</button>
                <div className="piles">
                  <button className="pile" onClick={() => setOverlay("draw")}>DRAW · {combat.draw.length}</button>
                  <button className="pile" onClick={() => setOverlay("discard")}>DISCARD · {combat.discard.length}</button>
                  {combat.exhaust.length > 0 && (
                    <button className="pile" onClick={() => setOverlay("exhaust")}>EXHAUST · {combat.exhaust.length}</button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── REWARD ── */}
        {screen === "reward" && reward && !reward.treasure && (
          <div className="center-col">
            <h2 className="hd">SALVAGE RECOVERED</h2>
            <div className="line">+{reward.gold} ◈ scrap</div>
            {reward.relic && (
              <div className="relic-got">
                <span className="ric">{RELIC_DEFS[reward.relic].icon}</span>
                <div>
                  <b>{RELIC_DEFS[reward.relic].name}</b>
                  <div className="dim">{RELIC_DEFS[reward.relic].desc}</div>
                </div>
              </div>
            )}
            {reward.potion && (
              <div className="relic-got" style={{ borderColor: "#4d2a6b", background: "#140b1e" }}>
                <span className="ric" style={{ color: "#d8b3ff" }}>{POTION_DEFS[reward.potion].icon}</span>
                <div>
                  <b>{POTION_DEFS[reward.potion].name}</b>
                  <div className="dim">{POTION_DEFS[reward.potion].desc}</div>
                </div>
                <button className="btn sm" disabled={reward.potionTaken || player.potions.length >= 2} onClick={takePotion}>
                  {reward.potionTaken ? "TAKEN" : player.potions.length >= 2 ? "BELT FULL" : "TAKE"}
                </button>
              </div>
            )}
            <div className="dim">{reward.cardTaken ? (reward.pickedId ? "Card added to deck." : "Card skipped.") : "Add one card to your deck — or skip:"}</div>
            <div className="row">
              {reward.cards.map((c) => (
                <CardView key={c.id} card={c} reward
                  onClick={!reward.cardTaken ? () => takeCard(c) : undefined}
                  disabled={reward.cardTaken && reward.pickedId !== c.id}
                  sel={reward.pickedId === c.id} />
              ))}
            </div>
            <div className="row">
              {!reward.cardTaken && (
                <button className="btn" onClick={() => setReward((r) => ({ ...r, cardTaken: true }))}>SKIP CARD</button>
              )}
              <button className="btn primary" onClick={() => setScreen("map")}>CONTINUE ▸</button>
            </div>
          </div>
        )}

        {/* ── TREASURE ── */}
        {screen === "treasure" && reward && (
          <div className="center-col">
            <h2 className="hd">CARGO CACHE BREACHED</h2>
            {reward.relic ? (
              <div className="relic-got">
                <span className="ric">{RELIC_DEFS[reward.relic].icon}</span>
                <div>
                  <b>{RELIC_DEFS[reward.relic].name}</b>
                  <div className="dim">{RELIC_DEFS[reward.relic].desc}</div>
                </div>
              </div>
            ) : (
              <div className="line">+30 ◈ scrap — the cache was mostly stripped.</div>
            )}
            <button className="btn primary" onClick={() => setScreen("map")}>CONTINUE ▸</button>
          </div>
        )}

        {/* ── SHOP ── */}
        {screen === "shop" && shop && (
          <div className="center-col" style={{ justifyContent: "flex-start", paddingTop: 20, gap: 12 }}>
            <h2 className="hd">SALVAGE EXCHANGE</h2>
            <div className="dim">An autonomous vendor drone, still honoring pre-incident price lists. Your scrap: <b style={{ color: "#ffd28a" }}>◈ {player.gold}</b></div>
            <div className="row">
              {shop.cards.map((it, i) => (
                <div key={it.card.id} className="shopitem">
                  <CardView card={it.card} reward
                    disabled={it.sold || player.gold < it.price}
                    onClick={!it.sold && player.gold >= it.price ? () => buyCard(i) : undefined} />
                  <div className={`price ${it.sold ? "sold" : ""}`}>{it.sold ? "SOLD" : `◈ ${it.price}`}</div>
                </div>
              ))}
            </div>
            <div className="row">
              {shop.relics.map((it, i) => (
                <div key={it.key} className={`relic-got shoprelic ${it.sold ? "dimmed" : ""}`}>
                  <span className="ric">{RELIC_DEFS[it.key].icon}</span>
                  <div>
                    <b>{RELIC_DEFS[it.key].name}</b>
                    <div className="dim">{RELIC_DEFS[it.key].desc}</div>
                  </div>
                  <button className="btn sm" disabled={it.sold || player.gold < it.price} onClick={() => buyRelic(i)}>
                    {it.sold ? "SOLD" : `◈ ${it.price}`}
                  </button>
                </div>
              ))}
              {shop.relics.length === 0 && <div className="dim">No relics in stock — you own them all.</div>}
            </div>
            <div className="row">
              <button className="btn" disabled={player.gold < removeCost || player.deck.length <= 5}
                onClick={() => setOverlay("remove")}>
                ⌦ REMOVE A CARD — ◈ {removeCost}
              </button>
              <button className="btn primary" onClick={() => setScreen("map")}>LEAVE ▸</button>
            </div>
            {player.deck.length <= 5 && <div className="dim">Deck at minimum size (5) — nothing can be removed.</div>}
          </div>
        )}

        {/* ── EVENT ── */}
        {screen === "event" && event && (
          <div className="center-col">
            <h2 className="hd" style={{ color: "#c78bff", textShadow: "0 0 16px rgba(199,139,255,.4)" }}>{event.def.title}</h2>
            {!event.outcome ? (
              <>
                <p className="dim" style={{ maxWidth: 460, fontSize: 13 }}>{event.def.text}</p>
                <div className="evchoices">
                  {event.def.choices.map((ch, i) => (
                    <button key={i} className="btn"
                      disabled={ch.cost != null && player.gold < ch.cost}
                      onClick={() => resolveEvent(i)}>
                      {ch.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="line" style={{ maxWidth: 460, fontSize: 13, lineHeight: 1.7 }}>{event.outcome}</p>
                <button className="btn primary" onClick={() => setScreen("map")}>CONTINUE ▸</button>
              </>
            )}
          </div>
        )}

        {/* ── REST ── */}
        {screen === "rest" && (
          <div className="center-col">
            <h2 className="hd cyan">REPAIR BAY</h2>
            <p className="dim" style={{ maxWidth: 400 }}>
              A functioning maintenance alcove, still warm. There's power for one operation
              before the grid notices you.
            </p>
            {!restUsed ? (
              <div className="row">
                <button className="btn primary" onClick={restHeal}>✚ REPAIR — heal 30% HP</button>
                <button className="btn" onClick={() => setOverlay("upgrade")}>▲ UPGRADE A CARD</button>
              </div>
            ) : (
              <>
                <div className="dim">Systems restored.</div>
                <button className="btn primary" onClick={() => setScreen("map")}>CONTINUE ▸</button>
              </>
            )}
          </div>
        )}

        {/* ── GAME OVER ── */}
        {screen === "gameover" && (
          <div className="center-col">
            <h2 className="hd red" style={{ fontSize: 34, letterSpacing: 8 }}>SIGNAL LOST</h2>
            <div className="dim">
              Your suit telemetry flatlines somewhere on deck {pos ? pos.f + 1 : 1}.<br />
              The HOLLOW VECTOR keeps its salvage.
            </div>
            <div className="line">◈ {player ? player.gold : 0} scrap recovered · {player ? player.deck.length : 0} cards assembled</div>
            <button className="btn primary big" onClick={newRun}>▸ NEW RUN</button>
          </div>
        )}

        {/* ── VICTORY ── */}
        {screen === "victory" && (
          <div className="center-col">
            <h2 className="hd cyan" style={{ fontSize: 30, letterSpacing: 6 }}>CORE DESTROYED</h2>
            <div className="dim" style={{ maxWidth: 420 }}>
              {ENEMY_DEFS[finalBossKey].name}'s last process terminates. Emergency lights die deck by deck.
              The HOLLOW VECTOR is yours to strip — and yours to escape.
            </div>
            <div className="line">◈ {player ? player.gold : 0} scrap · {player ? player.deck.length : 0}-card deck · {player ? player.relics.length : 0} relics · {player ? player.hp : 0} HP remaining</div>
            <div className="row">
              <button className="btn" onClick={() => setOverlay("deck")}>VIEW FINAL DECK</button>
              <button className="btn primary" onClick={newRun}>▸ NEW RUN</button>
            </div>
          </div>
        )}
      </div>

      {/* ── OVERLAY ── */}
      {overlay && (
        <div className="modal" onClick={() => setOverlay(null)}>
          <div className="panel" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <span>{overlayTitle}</span>
              <button className="btn sm" onClick={() => setOverlay(null)}>✕</button>
            </div>
            {overlay === "help" ? (
              <div className="help">
                <div className="hsec">
                  <div className="ht">▸ THE GOAL</div>
                  <p>Climb 8 decks of the HOLLOW VECTOR by choosing a route on the ship schematic,
                  then destroy the M.O.T.H.E.R. CORE at the top. If your HP hits 0, the run ends —
                  permanently. Every run generates a new map and a new deck.</p>
                </div>
                <div className="hsec">
                  <div className="ht">▸ THE MAP</div>
                  <p><span className="hk">⚔ Combat</span> — fight for scrap and a new card.{" "}
                  <span className="hk" style={{ color: "#ffb454" }}>◆ Elite</span> — a much harder fight that also drops a relic.{" "}
                  <span className="hk" style={{ color: "#8affc1" }}>✚ Repair bay</span> — heal 30% HP <i>or</i> upgrade one card (not both).{" "}
                  <span className="hk" style={{ color: "#ffd28a" }}>▣ Cargo</span> — a free relic.{" "}
                  <span className="hk" style={{ color: "#ffd28a" }}>$ Exchange</span> — spend scrap on cards, relics, or removing a card from your deck.{" "}
                  <span className="hk" style={{ color: "#c78bff" }}>? Anomaly</span> — an unknown encounter with choices and consequences.{" "}
                  <span className="hk" style={{ color: "#ff5e5e" }}>☠ The core</span> — the boss. One of three possible bosses is rolled each run and shown on the map from the start, so build your deck for the fight you can see coming. You can only move to connected nodes on the next floor.</p>
                </div>
                <div className="hsec">
                  <div className="ht">▸ COMBAT</div>
                  <p>Each turn you get <b>3 Energy</b> and draw <b>5 cards</b>. Click a card to play it;
                  its cost is in the top-left circle. If several enemies are alive, attack cards ask you
                  to click a target. Unspent Energy is lost, and unplayed cards go to the discard pile,
                  so there's no hoarding — spend everything.</p>
                  <p>Every enemy telegraphs its next move above its head: <span style={{ color: "#ff8d82" }}>⚔ 12</span> means
                  it will attack for 12, <span style={{ color: "#7fd4ff" }}>⛨ DEFEND</span> means it gains Block,{" "}
                  <span style={{ color: "#ffd28a" }}>▲ POWERING UP</span> means it's getting stronger, and{" "}
                  <span style={{ color: "#c9ff8a" }}>☣ DEBUFF</span> means it will weaken you. The whole game
                  is reading intents: block when they attack, hit hard when they don't.</p>
                  <p>When your draw pile empties, the discard pile reshuffles into it. Your Block
                  resets to 0 at the start of every turn.</p>
                </div>
                <div className="hsec">
                  <div className="ht">▸ KEYWORDS</div>
                  <p><span className="hk" style={{ color: "#7fd4ff" }}>Block</span> — absorbs damage this round, then expires.</p>
                  <p><span className="hk" style={{ color: "#ff8d82" }}>Vulnerable</span> — takes +50% damage from attacks.</p>
                  <p><span className="hk" style={{ color: "#c9ff8a" }}>Weak</span> — deals −25% damage with attacks.</p>
                  <p><span className="hk" style={{ color: "#8affc1" }}>Poison</span> — takes damage at the start of each of its turns, ignoring Block, then the stack ticks down by 1. Great against enemies that turtle.</p>
                  <p><span className="hk" style={{ color: "#ffd28a" }}>Strength</span> — +1 damage per stack on every attack hit.</p>
                  <p><span className="hk" style={{ color: "#d8b3ff" }}>Powers</span> — purple cards. Played once, they grant a permanent effect for the rest of the combat and leave your deck until the fight ends.</p>
                  <p><span className="hk">Exhaust</span> — the card is removed for the rest of this combat after one use.</p>
                  <p><span className="hk" style={{ color: "#8a4a4a" }}>Curses</span> — unplayable cards that clog your hand. Gained from bad luck and worse choices. Remove them at the Exchange or purge them at certain anomalies.</p>
                </div>
                <div className="hsec">
                  <div className="ht">▸ SCRAP & STIMS</div>
                  <p><span className="hk" style={{ color: "#ffd28a" }}>◈ Scrap</span> drops after every fight. Spend it at the Exchange on new cards, relics, or — often the strongest buy — removing a weak card from your deck (the price rises with each removal).</p>
                  <p><span className="hk" style={{ color: "#d8b3ff" }}>Stims</span> are single-use items. You carry at most 2 — click one in the top bar to inspect, use, or discard it. Most only work in combat; they don't cost Energy, so they're free tempo in an emergency. Don't die with stims on your belt.</p>
                </div>
                <div className="hsec">
                  <div className="ht">▸ SALVAGER'S TIPS</div>
                  <p>· Skipping card rewards is often correct — small decks draw their best cards more often.</p>
                  <p>· Upgrading a starter Deflector or Laser Cutter early beats hoarding the repair bay heal.</p>
                  <p>· Elites hurt, but relics snowball. Take one elite fight early if your HP allows.</p>
                  <p>· The core enrages at half health — save your burst damage and Adrenal Stims for phase two.</p>
                </div>
              </div>
            ) : potionIdx != null && player && player.potions[potionIdx] ? (
              (() => {
                const k = player.potions[potionIdx];
                const d = POTION_DEFS[k];
                const usable = (screen === "combat" && combat) || !d.combatOnly;
                return (
                  <div className="help" style={{ textAlign: "center", paddingTop: 18 }}>
                    <div className="ric" style={{ fontSize: 30, color: "#d8b3ff" }}>{d.icon}</div>
                    <div className="hk" style={{ fontSize: 15, letterSpacing: 2, margin: "6px 0" }}>{d.name}</div>
                    <p className="dim" style={{ fontSize: 12 }}>{d.desc}</p>
                    {!usable && <p className="dim" style={{ color: "#ff8d82" }}>Only usable in combat.</p>}
                    <div className="row" style={{ marginTop: 12 }}>
                      <button className="btn primary" disabled={!usable} onClick={() => usePotion(potionIdx)}>USE</button>
                      <button className="btn danger" onClick={() => discardPotion(potionIdx)}>DISCARD</button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="cgrid">
                {overlay === "remove" && (
                  <div className="dim" style={{ width: "100%", textAlign: "center" }}>
                    Click a card to permanently remove it for ◈ {removeCost}.
                  </div>
                )}
                {overlayCards.length === 0 && <div className="dim">Nothing here.</div>}
                {overlayCards.map((c) => (
                  <CardView key={c.id} card={c} small
                    onClick={
                      overlay === "upgrade" ? () => upgradeCard(c.id) :
                      overlay === "remove" ? () => removeDeckCard(c.id) : undefined
                    } />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
