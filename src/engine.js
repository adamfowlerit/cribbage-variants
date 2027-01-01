import { TALENTS, TALENT_SLOTS } from '../public/talents.js';
// Cribbage engine with variant options. Pure logic: no network, no storage.
export const SUITS = ['S', 'H', 'D', 'C'];
const RCH = 'A23456789TJQKG'; // G is the God: the rank above the King, counting 15. It is only in the deck when The Gods is on.

// Card ids are rank + suit ("5H"). With several decks each copy gets a deck digit ("5H3") so every
// card in play is still unique; rank and suit are always the first two characters.
export function mkDeck(jokers, decks = 1, gods = false) {
  const d = [];
  for (let k = 0; k < decks; k++) for (const s of SUITS) for (let r = 1; r <= (gods ? 14 : 13); r++) d.push(RCH[r - 1] + s + (decks > 1 ? k : ''));
  if (jokers) d.push('X1', 'X2');
  return d;
}
const REAL = mkDeck(false);
export const isJoker = (c) => c[0] === 'X';
// Two-faced cards (Legacy): a card can carry a second rank, and its holder may flip to it for a hand. FACE is the
// table of cards currently showing their second rank in the game being worked on; useGame() points it at that game.
let FACE = null;
export function useGame(s) { FACE = s && s.leg && s.leg.face ? s.leg.face : null; return s; }
export const rankOf = (c) => { if (FACE !== null) { const f = FACE[c]; if (f !== undefined) return RCH.indexOf(f) + 1; } return isJoker(c) ? 0 : RCH.indexOf(c[0]) + 1; };
export const suitOf = (c) => (isJoker(c) ? null : c[1]);
export const valOf = (c) => { const r = rankOf(c); return r === 14 ? 15 : Math.min(10, r); };
export const isRed = (c) => c[1] === 'H' || c[1] === 'D';

function rnd(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
function shuffle(d) {
  for (let i = d.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export const MOD_KEYS = ['steal', 'open', 'trump', 'doublecut', 'jokers', 'springs', 'royal', 'poker', 'lowball', 'goalposts',
  'countdown', 'bust', 'thief', 'ghost', 'bomb', 'pass', 'roulette', 'blind', 'double', 'poison',
  'sevens', 'doublepairs', 'tens', 'aces', 'streak', 'finish', 'underdog', 'colours', 'blacklady', 'royals',
  'rps', 'chaos', 'magic', 'mystery', 'slots', // Snap, Golden Gopher and Whack-a-Card were removed on request
  'auction', 'draft', 'hotseat', 'bounty', 'clock', 'wheel', 'dice', 'trivia', 'meteor', 'tokens',
  'shop', 'enhance', 'levels', 'boss', 'eightdecks',
  // Variants other people have published (pagat.com, Wikipedia, cribbage-online.net, cribbagecorner.com)
  'tossfives', 'seveneights', 'nineteen', 'back10', 'nullpoint', 'threeruns', 'noregrets', 'blackhole',
  'rubberband', 'stinkhole', 'stairs', 'oddseven', 'handduel', 'hotsuit', 'gotax', 'cursed', 'quake', 'tornado', 'polter', 'pot', 'pairswap', 'magnet', 'jumpjack', 'hothands', 'cribraid', 'rockcrib', 'gopoints', 'oneeyed', 'twocuts',
  'thirtyone', 'contemplation', 'pickcrib', 'speedo', 'teams', 'captain', 'threecut', 'speedcrib', 'drawcrib', 'drawcrib2', 'superspeed', 'choosecut', 'jokerzero', 'passcrib', 'gods'];
export const LEG_KINDS = ['off', 'comp', 'coop'];
export const MODE_KEYS = ['standard', 'nine', 'five', 'seven', 'shotgun'];
export const TARGETS = [31, 61, 121, 181, 241];
export const STANDARD_ONLY = ['steal', 'doublecut', 'goalposts', 'noregrets', 'twocuts', 'threecut', 'pickcrib', 'speedo', 'speedcrib', 'drawcrib', 'drawcrib2', 'superspeed', 'choosecut', 'passcrib']; // not in nine-card
export const inHole = (v) => v > 0 && (v % 30 >= 26 || v % 30 === 0); // Black Hole Cribbage: 26-30, 56-60, ...
function forcedRanks(m) { const f = []; if (m.tossfives) f.push(5); if (m.seveneights) f.push(7, 8); return f; }
// Toss Fives / Sevens and Eights: those cards must go to the crib, as many as the discard allows.
export function tossOk(s, pi, crib) {
  const f = forcedRanks(s.cfg.mods); if (!f.length) return true;
  const p = s.players[pi], must = p.hand.filter((c) => c !== p.blind && !isJoker(c) && f.includes(rankOf(c)));
  return crib.filter((c) => must.includes(c)).length >= Math.min(discardNeed(s, pi).crib, must.length);
}

export function defaultCfg() {
  const mods = {};
  for (const k of MOD_KEYS) mods[k] = false;
  return { mode: 'standard', target: 121, mods, legacy: { kind: 'off', laps: 2 } };
}
export function cleanCfg(c) {
  const d = defaultCfg();
  if (c && MODE_KEYS.includes(c.mode)) d.mode = c.mode;
  if (c && TARGETS.includes(c.target)) d.target = c.target;
  if (c && c.legacy && LEG_KINDS.includes(c.legacy.kind)) d.legacy = { kind: c.legacy.kind, laps: [2, 3, 4].includes(c.legacy.laps) ? c.legacy.laps : 2 };
  for (const k of MOD_KEYS) d.mods[k] = !!(c && c.mods && c.mods[k]);
  if (d.mode === 'nine') for (const k of STANDARD_ONLY) d.mods[k] = false;
  if (d.mods.steal) { d.mods.roulette = false; d.mods.auction = false; } // Crib Steal needs the dealer to own the crib
  if (d.mods.auction) d.mods.roulette = false;
  if (d.mods.steal) for (const k of ['nineteen', 'back10', 'nullpoint', 'rockcrib']) d.mods[k] = false; // Crib Steal has its own zero rules
  if (d.mods.lowball) d.mods.rubberband = false;
  if (d.mods.teams || d.mods.captain) d.mods.tornado = false; // partners share one score
  if (d.mods.gotax) d.mods.gopoints = false; // both change what a go is worth
  if (d.mods.twocuts) d.mods.doublecut = false;
  // Shotgun has no crib, so nothing that needs one.
  if (d.mode === 'shotgun') for (const k of ['steal', 'auction', 'roulette', 'open', 'tossfives', 'seveneights', 'rockcrib', 'pickcrib', 'speedo']) d.mods[k] = false;
  // Pass the Crib: every crib is made by the player before its owner, so there is no dealer's crib and nothing that needs one.
  if (d.mode !== 'standard') d.mods.passcrib = false;
  if (d.mods.passcrib) for (const k of ['steal', 'auction', 'roulette', 'open', 'tossfives', 'seveneights', 'rockcrib', 'pickcrib', 'speedo', 'speedcrib', 'superspeed', 'cribraid']) d.mods[k] = false;
  if (d.mods.pickcrib) d.mods.speedo = false;
  if (d.mods.jokerzero) d.mods.jokers = false; // the two jokers are zeros instead of wild
  if (d.mode !== 'standard') d.mods.superspeed = false;
  if (d.mods.superspeed) for (const k of ['speedcrib', 'pickcrib', 'speedo']) d.mods[k] = false;
  if (d.mode === 'five' || d.mode === 'shotgun') d.mods.choosecut = false;
  // Legacy campaigns have no target score, one score per player and a single deck.
  if (d.legacy.kind !== 'off') for (const k of ['teams', 'captain', 'tornado', 'lowball', 'rubberband', 'eightdecks', 'shop', 'boss', 'levels', 'stinkhole', 'steal']) d.mods[k] = false;
  return d;
}

// ---------- show scoring ----------
// cards: real cards (no jokers). starter: real card or null.
// o: {crib, fivePlus, trump, poker}
export function core(cards, starter, o) {
  const all = starter ? cards.concat(starter) : cards;
  const parts = [];
  let total = 0;
  const add = (label, pts) => { if (pts) { parts.push([label, pts]); total += pts; } };

  const dp = new Array(16).fill(0);
  dp[0] = 1;
  for (const c of all) { const v = valOf(c); for (let t = 15; t >= v; t--) dp[t] += dp[t - v]; }
  add('Fifteens', dp[15] * 2);

  const rc = new Array(16).fill(0);
  for (const c of all) rc[rankOf(c)]++;
  let pr = 0;
  for (let r = 0; r <= 14; r++) pr += rc[r] * (rc[r] - 1); // rank 0 is a Zero Joker
  add('Pairs', pr);

  let runs = 0, r = 0;
  while (r <= 14) {
    if (!rc[r]) { r++; continue; }
    let len = 0, prod = 1;
    while (r <= 14 && rc[r]) { len++; prod *= rc[r]; r++; }
    if (len >= 3) runs += len * prod;
  }
  add('Runs', runs);

  let fl = 0, fs = null;
  if (o.fivePlus) {
    const sc = {};
    for (const c of cards) sc[suitOf(c)] = (sc[suitOf(c)] || 0) + 1;
    for (const s in sc) if (sc[s] >= 5 && sc[s] > fl) { fl = sc[s]; fs = s; }
    if (fl && starter && suitOf(starter) === fs) fl++;
  } else if (cards.length - (o.extra || 0) >= (o.flushMin || 4)) {
    // o.extra: that many cards at the end are bonus cards (the Mystery Card). The flush is judged on
    // the rest; a bonus card of the same suit adds 1, like the starter.
    const base = cards.length - (o.extra || 0), s0 = suitOf(cards[0]);
    if (cards.slice(0, base).every((c) => suitOf(c) === s0)) {
      const sm = !!starter && suitOf(starter) === s0;
      const ex = cards.slice(base).filter((c) => suitOf(c) === s0).length;
      if (o.crib) { if (sm) { fl = base + 1; fs = s0; } }
      else { fl = base + ex + (sm ? 1 : 0); fs = s0; }
    }
  }
  if (fl && o.trump && starter && fs === suitOf(starter)) add('Trump flush', fl * 2);
  else add('Flush', fl);

  if (starter && cards.some((c) => rankOf(c) === 11 && suitOf(c) === suitOf(starter))) add('Nobs', 1);

  if (o.poker) {
    let sf = false;
    for (const s of SUITS) {
      const has = new Array(16).fill(false);
      for (const c of all) if (suitOf(c) === s) has[rankOf(c)] = true;
      let len = 0;
      for (let q = 1; q <= 14; q++) { len = has[q] ? len + 1 : 0; if (len >= 5) sf = true; }
    }
    let quad = false, trip = 0, pairRanks = 0;
    for (let q = 1; q <= 14; q++) { if (rc[q] >= 4) quad = true; if (rc[q] >= 3) trip++; if (rc[q] >= 2) pairRanks++; }
    if (sf) add('Straight flush bonus', 10);
    else if (quad) add('Four of a kind bonus', 8);
    else if (trip >= 1 && pairRanks >= 2) add('Full house bonus', 4);
  }
  return { total, parts };
}

// Allocation-free total, used when trying joker substitutions. Must match core().
const _dp = new Int32Array(16), _rc = new Int32Array(16), _sc = new Int32Array(4), _sm = new Int32Array(4);
export function fastTotal(R, S, n, hn, o) {
  const hasSt = hn < n, st = n - 1;
  let total = 0;
  _dp.fill(0); _dp[0] = 1; _rc.fill(0); _sc.fill(0); _sm.fill(0);
  for (let i = 0; i < n; i++) {
    const v = R[i] === 14 ? 15 : R[i] > 10 ? 10 : R[i];
    for (let t = 15; t >= v; t--) _dp[t] += _dp[t - v];
    _rc[R[i]]++;
    _sm[S[i]] |= 1 << R[i];
    if (i < hn) _sc[S[i]]++;
  }
  total += _dp[15] * 2;
  let quad = false, trip = 0, pairRanks = 0, r = 1;
  for (let q = 1; q <= 14; q++) {
    const c = _rc[q];
    total += c * (c - 1);
    if (c >= 4) quad = true;
    if (c >= 3) trip++;
    if (c >= 2) pairRanks++;
  }
  while (r <= 14) {
    if (!_rc[r]) { r++; continue; }
    let len = 0, prod = 1;
    while (r <= 14 && _rc[r]) { len++; prod *= _rc[r]; r++; }
    if (len >= 3) total += len * prod;
  }
  let fl = 0, fs = -1;
  if (o.fivePlus) {
    for (let x = 0; x < 4; x++) if (_sc[x] >= 5 && _sc[x] > fl) { fl = _sc[x]; fs = x; }
    if (fl && hasSt && S[st] === fs) fl++;
  } else if (hn - (o.extra || 0) >= 4) {
    const base = hn - (o.extra || 0);
    let same = true, ex = 0;
    for (let i = 1; i < base; i++) if (S[i] !== S[0]) { same = false; break; }
    if (same) {
      for (let i = base; i < hn; i++) if (S[i] === S[0]) ex++;
      const sm = hasSt && S[st] === S[0];
      if (o.crib) { if (sm) { fl = base + 1; fs = S[0]; } }
      else { fl = base + ex + (sm ? 1 : 0); fs = S[0]; }
    }
  }
  if (fl) total += o.trump && hasSt && fs === S[st] ? fl * 2 : fl;
  if (hasSt) for (let i = 0; i < hn; i++) if (R[i] === 11 && S[i] === S[st]) { total += 1; break; }
  if (o.poker) {
    let sf = false;
    for (let x = 0; x < 4; x++) { const m = _sm[x]; if (m & (m >> 1) & (m >> 2) & (m >> 3) & (m >> 4)) sf = true; }
    if (sf) total += 10; else if (quad) total += 8; else if (trip >= 1 && pairRanks >= 2) total += 4;
  }
  return total;
}

// Handles jokers (wild in the show: each becomes whichever card scores most).
export function scoreShow(cards, starter, o) {
  const arr = cards.slice();
  const idx = [];
  arr.forEach((c, i) => { if (isJoker(c)) idx.push(i); });
  const sj = !!starter && isJoker(starter);
  if (o.jokerZero || (!idx.length && !sj)) return core(arr, starter, o); // Zero Jokers are scored as they are
  const hn = arr.length, n = hn + (starter ? 1 : 0);
  const R = new Int32Array(n), S = new Int32Array(n);
  const all = starter ? arr.concat(starter) : arr;
  const present = [false, false, false, false];
  all.forEach((c, i) => { if (!isJoker(c)) { R[i] = rankOf(c); S[i] = SUITS.indexOf(suitOf(c)); present[S[i]] = true; } });
  // A wild card only gains from a suit that is already present, so skip the others.
  const suits = [0, 1, 2, 3].filter((x) => present[x]);
  if (!suits.length) suits.push(0, 1, 2, 3);
  const slots = idx.slice(); if (sj) slots.push(n - 1);
  const pick = new Int32Array(slots.length), bestPick = new Int32Array(slots.length);
  const nc = 13 * suits.length;
  let best = -1;
  const rec = (k, from) => {
    if (k === slots.length) {
      const t = fastTotal(R, S, n, hn, o);
      if (t > best) { best = t; bestPick.set(pick); }
      return;
    }
    const inHand = k < idx.length;
    // Two jokers in the same hand are interchangeable: only try each pair once.
    for (let j = inHand ? from : 0; j < nc; j++) {
      R[slots[k]] = (j % 13) + 1; S[slots[k]] = suits[(j / 13) | 0]; pick[k] = j;
      rec(k + 1, inHand ? j : 0);
    }
  };
  rec(0, 0);
  const sub = (j) => RCH[j % 13] + SUITS[suits[(j / 13) | 0]];
  idx.forEach((i, k) => { arr[i] = sub(bestPick[k]); });
  const st = sj ? sub(bestPick[slots.length - 1]) : starter;
  const res = core(arr, st, o);
  res.wild = idx.map((i) => arr[i]).concat(sj ? [st] : []);
  return res;
}

// ---------- game ----------
function log(s, msg) {
  s.log.push(msg);
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}

export function newGame(cfg, seats, carry = null) {
  const s = {
    cfg: cleanCfg(cfg),
    players: seats.map((x) => ({ name: x.name, bot: !!x.bot, score: 0, prev: 0, mystery: null, bonus: [], tokens: { recut: true, swap: true, again: true }, coins: 4, perks: [], levels: { Fifteens: 0, Pairs: 0, Runs: 0, Flush: 0 }, hand: [], kept: [], discarded: false, blind: null, passCard: null })),
    dealer: rnd(seats.length),
    handNo: 0, phase: 'discard', deck: [], crib: [], cribFrom: [], side: [],
    starter: null, starter2: null, limit: 31, peg: null, show: null,
    log: [], ready: [], over: false, winners: [], sudden: false, poison: 0, gamble: null, wheelUsed: {}, fx: [],
  };
  if (legOn(s)) legInit(s, carry);
  useGame(s);
  log(s, `${s.players[s.dealer].name} deals first.`);
  const n0 = seats.length;
  s.captain = s.cfg.mods.captain && n0 === 3 ? rnd(3) : null;
  if (s.captain != null) log(s, `Captain's Cribbage: ${s.players[s.captain].name} is the captain and needs ${goalOf(s, s.captain)}. The other two share one score and need ${s.cfg.target}.`);
  if (s.cfg.mods.teams && n0 === 4) log(s, `Teams: ${s.players[0].name} and ${s.players[2].name} against ${s.players[1].name} and ${s.players[3].name}. Partners share one score.`);
  if (s.cfg.mode === 'five' && n0 === 2) addScore(s, 1 - s.dealer, 3, 'three for last');
  startHand(s);
  return s;
}

export function discardNeed(s, pi) {
  const md = s.cfg.mode;
  if (md === 'nine') return { crib: 2, side: 1 };
  if (md === 'shotgun') return { crib: 0, side: 0 };
  if (s.cfg.mods.passcrib) return { crib: 0, side: 4, speed: true, pass: (pi + 1) % s.players.length }; // Pass the Crib: 4 to the next player's crib
  if (s.cfg.mods.superspeed) return { crib: 2, side: 4, speed: true }; // Super Speed Crib: 2 to the crib, 4 to your own speed crib
  const base = md === 'seven' || s.players.length === 2 ? 2 : 1;
  // Speedo: the non-dealer hands their discards to the dealer, who then lays away the whole crib.
  return { crib: speedoOn(s) && pi === s.dealer ? base * 2 : base, side: 0 };
}
const noCrib = (s) => s.cfg.mode === 'shotgun' || !!s.cfg.mods.passcrib; // no dealer's crib to count
function ccOn(s) { return !!s.cfg.mods.choosecut && s.players.length === 2; }
function speedoOn(s) { return !!s.cfg.mods.speedo && s.players.length === 2; }
// Partners who share a score with this player: Teams (4 players) or the crew in Captain's Cribbage (3 players).
function mates(s, pi) {
  const n = s.players.length, m = s.cfg.mods;
  if (m.teams && n === 4) return [(pi + 2) % 4];
  if (m.captain && n === 3 && s.captain != null && pi !== s.captain) return [0, 1, 2].filter((q) => q !== pi && q !== s.captain);
  return [];
}
function goalOf(s, pi) { if (legOn(s)) return Infinity; return goalOf0(s, pi); }
function goalOf0(s, pi) { return s.cfg.mods.captain && s.players.length === 3 && pi === s.captain ? Math.ceil(s.cfg.target / 2) : s.cfg.target; }
function fiveStop(s) { if (s.cfg.mode === 'five') for (const p of s.players) p.hand = []; } // five-card: the count is played out once only

function startHand(s) {
  if (legOn(s) && legCollapseHold(s)) return; // the Collapse comes before the first deal of its game; the hand starts once it is over
  s.handNo++;
  if (legOn(s)) legStartHand(s); // before the deal: an event or rule can change the deck, the hand size or the variants in force
  const n = s.players.length, md = s.cfg.mode, nine = md === 'nine';
  s.vote = null; s.cutDone = false; s.gift = null; s.giftPick = null;
  s.deck = shuffle(legOn(s) && s.leg.deck ? legDeckNow(s) : mkDeck(s.cfg.mods.jokers || s.cfg.mods.jokerzero, s.cfg.mods.eightdecks ? 8 : 1, s.cfg.mods.gods));
  if (legOn(s) && s.leg.torn.length) s.deck = s.deck.filter((c) => !s.leg.torn.includes(c));
  s.crib = []; s.cribFrom = []; s.side = [];
  s.starter = null; s.starter2 = null; s.cut2 = null; s.show = null; s.ready = []; s.peg = null;
  const per = (nine ? 9 : md === 'seven' ? 7 : md === 'shotgun' ? 4 : md === 'five' ? 5 : s.cfg.mods.passcrib ? 8 : s.cfg.mods.superspeed ? 10 : n === 2 ? 6 : 5) - (s.cfg.mods.draft ? 1 : 0);
  for (const p of s.players) {
    p.hand = s.deck.splice(0, per); p.kept = []; p.discarded = false; p.passCard = null; p.bonus = []; p.gave = null;
    p.blind = s.cfg.mods.blind ? p.hand[rnd(p.hand.length)] : null;
  }
  s.gamble = null; s.cutPick = null; s.wheel = null; s.cribOwner = null; s.bids = null;
  s.whack = null; s.whackDone = false; s.trivia = null; s.meteor = 0;
  // Draft Deal: one card fewer each, with a face-up row to pick from.
  s.draftRow = s.cfg.mods.draft ? s.deck.splice(0, n + 1) : [];
  s.draftOrder = []; for (let i = 1; i <= n; i++) s.draftOrder.push((s.dealer + i) % n);
  s.draftTurn = 0;
  s.hot = s.cfg.mods.hotseat ? rnd(n) : -1;
  // Enhanced Cards: two random cards in each dealt hand carry an enhancement.
  s.enh = {};
  if (s.cfg.mods.enhance) for (const p of s.players) for (const c of shuffle(p.hand.slice()).slice(0, 2)) s.enh[c] = Object.keys(ENHANCE)[rnd(4)];
  s.boss = s.cfg.mods.boss && s.handNo % 3 === 0 ? Object.keys(BOSSES)[rnd(6)] : null;
  s.shop = null;
  s.poison = s.cfg.mods.poison ? 1 + rnd(13) : 0;
  if (((md === 'standard' || md === 'five') && n === 3 && !s.cfg.mods.superspeed && !s.cfg.mods.passcrib) || (md === 'seven' && n === 2)) s.crib.push(s.deck.shift());
  // Mystery Card: one extra face-down card each, unseen until the show, where it joins the hand.
  for (const p of s.players) p.mystery = s.cfg.mods.mystery ? s.deck.shift() : null;
  // Speed Crib: a second, 4-card hand each that is never played and scores like a crib at the show.
  const spd = s.cfg.mods.speedcrib && !s.cfg.mods.superspeed && !nine && s.deck.length >= 4 * n + 12; // skipped when the deck is too thin
  for (const p of s.players) p.speed = spd ? s.deck.splice(0, 4) : null;
  s.limit = nine ? 51 : 31;
  if (s.cfg.mods.goalposts && !nine) {
    s.limit = [21, 31, 41][rnd(3)];
    log(s, `Moving Goalposts: the count goes to ${s.limit} this hand.`);
    pushToast(s, '🥅', `Moving Goalposts: the count goes to ${s.limit} this hand`);
  }
  s.phase = 'discard';
  log(s, `Hand ${s.handNo}: ${s.players[s.dealer].name} is dealer.`);
  if (s.boss) log(s, `Boss Hand: ${BOSSES[s.boss][0]}. ${BOSSES[s.boss][1]} The best hand wins 5.`);
  if (s.hot >= 0) log(s, `Hot Seat: ${s.players[s.hot].name}. Everything they score or lose is doubled.`);
  if (s.poison) log(s, `Poison Rank: ${RANK_NAMES[s.poison]}s cost 3 each in your hand at the show.`);
  s.snap = false; s.rps = null; s.rpsShown = null; s.event = null; s.magic = 0; s.eventUsed = false;
  if (s.cfg.mods.chaos) { rollEvent(s); if (s.over) return; }
  s.cursed = null;
  if (s.cfg.mods.cursed) { s.cursed = REAL[rnd(REAL.length)]; log(s, `Cursed Card: the ${s.cursed} costs 6 to whoever keeps it in their hand or crib.`); pushToast(s, '💀', `Cursed card this hand: ${s.cursed[0] === 'T' ? '10' : s.cursed[0]}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[s.cursed[1]]}. Do not keep it.`); }
  if (s.cfg.mods.magic) {
    const c = [];
    for (let v = 4; v <= s.limit - 2; v++) if (v !== 15 && v !== 31) c.push(v);
    s.magic = c[rnd(c.length)];
    log(s, `Magic Number: landing the count on ${s.magic} pegs 3.`);
    pushToast(s, '✨', `Magic Number: land the count on ${s.cfg.mods.countdown ? s.limit - s.magic : s.magic} to peg 3`);
  }
  if (s.cfg.mods.meteor && s.handNo > 1 && rnd(100) < 35) { meteorStrike(s); if (s.over) return; }
  if (s.cfg.mods.noregrets && !nine) { log(s, 'No Regrets: the starter is turned up before the discard.'); cutStarter(s); if (s.over) return; }
  nextPre(s, null);
}
function cutStarter(s) {
  if (s.cutDone) return; // already cut this hand (No Regrets)
  s.cutDone = true;
  if (!s.starter) s.starter = s.deck.shift();
  if (s.cfg.mods.doublecut) s.starter2 = s.deck.shift();
  if (s.cfg.mods.twocuts) s.cut2 = s.deck.shift();
  heels(s, s.starter);
  if (!s.over) heels(s, s.starter2);
  if (!s.over) heels(s, s.cut2);
}

// The steps before discarding, in order. Each is skipped unless its variant is on.
const PRE = ['rps', 'auction', 'draft', 'pass', 'draw', 'discard'];
function nextPre(s, after) {
  const m = s.cfg.mods;
  for (let i = after ? PRE.indexOf(after) + 1 : 0; i < PRE.length; i++) {
    const ph = PRE[i];
    if (ph === 'rps' && m.rps) { s.phase = 'rps'; s.rps = {}; return; }
    if (ph === 'auction' && m.auction) { s.phase = 'auction'; s.bids = {}; return; }
    if (ph === 'draft' && m.draft) { s.phase = 'draft'; return; }
    if (ph === 'pass' && m.pass) { s.phase = 'pass'; return; }
    if (ph === 'draw' && (m.drawcrib || m.drawcrib2)) { s.phase = 'draw'; s.drawn = {}; s.drawRound = 1; return; }
    if (ph === 'discard') { if (legAuctionStart(s)) { s.phase = 'legauc'; return; } s.phase = 'discard'; preDiscard(s); return; }
  }
}
function preDiscard(s) {
  if (s.leg) legBotFlips(s);
  if (s.cfg.mode === 'shotgun') {
    // No crib: straight to the cut and the play.
    for (const p of s.players) p.discarded = true;
    cutStarter(s);
    if (!s.over) startPeg(s);
    return;
  }
  if (s.cfg.mods.pickcrib && s.players.length === 2) {
    // Pick Your Crib: the dealer pulls the non-dealer's crib cards unseen.
    const q = 1 - s.dealer, pone = s.players[q];
    const take = shuffle(pone.hand.filter((c) => c !== pone.blind)).slice(0, discardNeed(s, q).crib);
    pone.hand = pone.hand.filter((c) => !take.includes(c)); pone.discarded = true;
    s.crib.push(...take); s.cribFrom.push({ p: q, cards: take });
    log(s, `Pick Your Crib: ${take.length} cards are pulled unseen from ${pone.name}'s hand into the crib.`);
  }
}
// Draw Cribbage: before the crib is made, swap any of your cards (keeping at least one) for new ones.
export function applyDraw(s, pi, cards) {
  useGame(s);
  if (s.phase !== 'draw') return 'Not the draw.';
  const p = s.players[pi];
  if (!p || pi in s.drawn) return 'Already drawn.';
  cards = Array.isArray(cards) ? cards : [];
  if (new Set(cards).size !== cards.length || cards.some((c) => !p.hand.includes(c) || c === p.blind)) return 'Invalid cards.';
  if (cards.length >= p.hand.length) return 'Keep at least one card.';
  if (cards.length > Math.max(0, s.deck.length - 6)) return 'Not enough cards left to draw that many.';
  p.hand = p.hand.filter((c) => !cards.includes(c)).concat(s.deck.splice(0, cards.length));
  s.drawn[pi] = cards.length;
  log(s, `${p.name} draws ${cards.length || 'no'} card${cards.length === 1 ? '' : 's'}.`);
  if (s.players.every((x, i) => i in s.drawn)) {
    if (s.cfg.mods.drawcrib2 && s.drawRound < 2) { s.drawRound = 2; s.drawn = {}; log(s, 'Second draw.'); } else nextPre(s, 'draw');
  }
  return null;
}
function toCut(s) {
  if (!s.starter && s.cfg.mods.threecut) {
    s.starter = s.deck.shift(); s.vote = { round: 1, votes: {} }; s.phase = 'vote';
    log(s, 'Three Cut: vote on the starter.');
    return;
  }
  cutStarter(s);
  if (!s.over) startPeg(s);
}
// Choose a Cut Card: each of two players gives the other one card, which becomes that player's own starter.
export function applyGift(s, pi, card) {
  useGame(s);
  if (s.phase !== 'gift') return 'Not the time to give a card.';
  const p = s.players[pi];
  if (!p || pi in s.giftPick) return 'Already given.';
  if (!p.hand.includes(card) || card === p.blind) return 'Invalid card.';
  s.giftPick[pi] = card;
  if (!(0 in s.giftPick) || !(1 in s.giftPick)) return null;
  s.players.forEach((x, i) => { x.hand = x.hand.filter((c) => c !== s.giftPick[i]); });
  s.gift = { 0: s.giftPick[1], 1: s.giftPick[0] };
  log(s, 'The given cards are turned over. Each hand counts with the card it was given. The deck starter still counts for the crib.');
  toCut(s);
  return null;
}
export function voters(s) { return [(s.dealer + 1) % s.players.length, s.dealer]; }
// Three Cut: the non-dealer and the dealer vote on the starter. Two no votes turn the next card; the third stands.
export function applyVote(s, pi, yes) {
  useGame(s);
  if (s.phase !== 'vote' || !s.vote) return 'Not the vote.';
  const v = voters(s);
  if (!v.includes(pi) || pi in s.vote.votes) return 'You cannot vote now.';
  s.vote.votes[pi] = !!yes;
  if (!v.every((q) => q in s.vote.votes)) return null;
  if (v.every((q) => !s.vote.votes[q])) {
    s.vote.round++; s.vote.votes = {}; s.starter = s.deck.shift();
    log(s, `Three Cut: both voted no. Card ${s.vote.round} is turned up${s.vote.round === 3 ? ' and stands' : ''}.`);
    if (s.vote.round < 3) return null;
  } else log(s, 'Three Cut: the starter stands.');
  s.vote = null;
  cutStarter(s);
  if (!s.over) startPeg(s);
  return null;
}

// Quick banners that do not block play: a rule has just fired. kind is 'quake' to shake the screen.
function pushToast(s, icon, text, kind) {
  s.toastSeq = (s.toastSeq || 0) + 1;
  if (!s.toasts) s.toasts = [];
  s.toasts.push({ id: s.toastSeq, icon, text, kind: kind || '' });
  if (s.toasts.length > 8) s.toasts.shift();
}
// Short on-screen moments (wheel result, dice duel, meteor) that every player sees.
function pushFx(s, icon, title, text) {
  s.fxSeq = (s.fxSeq || 0) + 1;
  if (!s.fx) s.fx = [];
  s.fx.push({ id: s.fxSeq, icon, title, text });
  if (s.fx.length > 6) s.fx.shift();
}

function meteorStrike(s) {
  const base = s.players[rnd(s.players.length)].score;
  const H = Math.max(1, Math.min(s.cfg.target - 1, base + rnd(7) - 3));
  s.meteor = H;
  const hit = s.players.map((p, i) => i).filter((i) => s.players[i].score > 0 && Math.abs(s.players[i].score - H) <= 3 && !mates(s, i).some((q) => q < i));
  const text = hit.length ? `${hit.map((i) => s.players[i].name).join(' and ')} ${hit.length > 1 ? 'are' : 'is'} knocked back 3.` : 'Nobody was close enough to be hit.';
  log(s, `A meteor lands on hole ${H}. ${text}`);
  pushFx(s, 'meteor', `Meteor on hole ${H}`, text);
  for (const i of hit) if (!s.over) addScore(s, i, -3, 'meteor');
}

export function applyBid(s, pi, amt) {
  if (s.phase !== 'auction') return 'Not the auction.';
  const p = s.players[pi];
  if (!p || pi in s.bids) return 'Already bid.';
  amt = Math.floor(Number(amt));
  if (!(amt >= 0 && amt <= Math.min(10, p.score))) return 'Invalid bid.';
  s.bids[pi] = amt;
  if (!s.players.every((x, i) => i in s.bids)) return null;
  const max = Math.max(...s.players.map((x, i) => s.bids[i]));
  let owner = s.dealer;
  if (max > 0 && s.bids[s.dealer] !== max) owner = s.draftOrder.find((i) => s.bids[i] === max);
  s.cribOwner = owner;
  log(s, 'Crib auction: ' + s.players.map((x, i) => `${x.name} ${s.bids[i]}`).join(', ') + `. ${s.players[owner].name} takes the crib${max > 0 ? ' for ' + max : ' for nothing'}.`);
  if (max > 0) addScore(s, owner, -max, 'crib auction');
  if (!s.over) nextPre(s, 'auction');
  return null;
}

export function applyDraft(s, pi, card) {
  useGame(s);
  if (s.phase !== 'draft') return 'Not the draft.';
  if (s.draftOrder[s.draftTurn] !== pi) return 'Not your pick.';
  if (!s.draftRow.includes(card)) return 'Invalid card.';
  s.draftRow = s.draftRow.filter((c) => c !== card);
  s.players[pi].hand.push(card);
  log(s, `${s.players[pi].name} drafts a card.`);
  if (++s.draftTurn >= s.players.length) { s.draftRow = []; nextPre(s, 'draft'); }
  return null;
}
export const EVENTS = {
  calm: ['Calm', 'Nothing unusual this hand.'],
  robin: ['Robin Hood', 'The leader gives 3 points to the player in last place.'],
  freaky: ['Freaky Friday', 'The players in first and last place swap scores.'],
  doublepeg: ['Double Time', 'Points for cards played in pegging are doubled this hand.'],
  musical: ['Musical Hands', 'After the discards, every hand moves one seat to the left.'],
  taxman: ['Tax Man', 'At the show you pay 1 point for each King, Queen and Jack in your hand.'],
  jackpot: ['Jackpot', 'The first pair made in pegging this hand scores 5 extra.'],
  highroller: ['High Roller', 'The best hand at the show scores double.'],
  mercy: ['Mercy Rule', 'Nobody can lose points this hand.'],
  fives: ['Fives Alive', 'Every 5 played in pegging pegs 2.'],
  blackout: ['Blackout', 'The starter stays hidden during pegging.'],
  shortfuse: ['Short Fuse', 'The count only goes to 21 this hand (41 in Nine-card).'],
  earthquake: ['Earthquake', 'Every score is shaken by a random amount from 3 back to 3 forward.'],
  luckydip: ['Lucky Dip', 'One random player finds 5 points.'],
  backwards: ['Backwards Day', 'Pegging runs the other way round the table this hand, starting on the dealer’s right.'],
  delight: ['Dealer’s Delight', 'The crib scores double this hand.'],
  lottery: ['Lottery', 'Everyone draws a ticket from 1 to 6. The best ticket wins 5 points and the worst loses 2. Ties share it, and if every ticket matches nothing happens.'],
  taxday: ['Tax Day', 'Everyone pays 1 point for every 10 they have, so the leader pays most.'],
  levy: ['Leader’s Levy', 'The outright leader pays 2 points.'],
  boost: ['Underdog Boost', 'The player in outright last place gets 4 points.'],
  coinflip: ['Coin Flip', 'One random player flips a coin: heads wins 6, tails loses 3.'],
  sharing: ['Sharing Is Caring', 'The outright leader gives 1 point to every other player.'],
  shuffleboard: ['Shuffleboard', 'All the scores are shuffled randomly between the players.'],
  evensteven: ['Even Steven', 'Every even-ranked card played in pegging pegs 1.'],
  facecards: ['Face Value', 'Every King, Queen and Jack played in pegging pegs 1.'],
  lowroller: ['Low Roller', 'Every Ace and Two played in pegging pegs 2.'],
  redalert: ['Red Alert', 'Every red card played in pegging pegs 1.'],
  blacktie: ['Black Tie', 'Every black card played in pegging pegs 1.'],
  bigfinish: ['Big Finish', 'Hitting the limit exactly in pegging pegs 3 extra.'],
  halftime: ['Halftime', 'Every hand scores half (rounded up) at the show. The crib is normal.'],
  cribcrash: ['Crib Crash', 'The crib scores nothing this hand.'],
  jackattack: ['Jack Attack', 'Every Jack played in pegging pegs 2.'],
  pairparty: ['Pair Party', 'Every pair or better made in pegging pegs 3 extra.'],
};
const EVENT_BAG = ['calm', 'robin', 'robin', 'freaky', 'doublepeg', 'doublepeg', 'musical', 'musical', 'taxman', 'taxman',
  'jackpot', 'jackpot', 'highroller', 'highroller', 'mercy', 'mercy', 'fives', 'fives', 'blackout', 'blackout', 'shortfuse', 'shortfuse',
  'earthquake', 'luckydip', 'luckydip', 'backwards', 'backwards', 'delight', 'delight',
  'lottery', 'taxday', 'levy', 'boost', 'coinflip', 'sharing', 'shuffleboard', 'evensteven', 'facecards', 'lowroller', 'redalert', 'blacktie', 'bigfinish', 'halftime', 'cribcrash', 'jackattack', 'pairparty'];
const RPS_NAMES = { r: 'Rock', p: 'Paper', s: 'Scissors' }, RPS_BEATS = { r: 's', p: 'r', s: 'p' };

// Chaos Events: one random event per hand. Some act straight away, the rest change a rule for the hand.
function rollEvent(s) {
  s.event = EVENT_BAG[rnd(EVENT_BAG.length)];
  log(s, `Event: ${EVENTS[s.event][0]}. ${EVENTS[s.event][1]}`);
  if (s.event === 'shortfuse') s.limit = s.cfg.mode === 'nine' ? 41 : 21;
  if (s.event === 'luckydip') addScore(s, rnd(s.players.length), 5, 'lucky dip');
  if (s.event === 'earthquake') s.players.forEach((p, i) => { if (!s.over) addScore(s, i, rnd(7) - 3, 'earthquake'); });
  pushToast(s, '🎲', `Chaos event: ${EVENTS[s.event][0]}. ${EVENTS[s.event][1]}`);
  const ps = s.players, np = ps.length, shared = s.cfg.mods.teams || s.cfg.mods.captain;
  if (s.event === 'lottery') {
    const tk = ps.map(() => 1 + rnd(6)), hi = Math.max(...tk), lo = Math.min(...tk);
    log(s, 'Lottery tickets: ' + ps.map((p, i) => `${p.name} ${tk[i]}`).join(', ') + '.');
    if (hi === lo) log(s, 'Every ticket matches, so nothing happens.');
    else ps.forEach((p, i) => { if (s.over) return; if (tk[i] === hi) addScore(s, i, 5, 'lottery win'); else if (tk[i] === lo) addScore(s, i, -2, 'lottery loss'); });
  }
  if (s.event === 'taxday') {
    if (ps.every((p) => p.score < 10)) log(s, 'Nobody has 10 points yet, so no tax is due.');
    else ps.forEach((p, i) => { const tax = Math.floor(p.score / 10); if (tax && !s.over) addScore(s, i, -tax, 'tax day'); });
  }
  if (s.event === 'coinflip') { const i = rnd(np), heads = rnd(2) === 0; log(s, `Coin Flip: ${ps[i].name} gets ${heads ? 'heads' : 'tails'}.`); addScore(s, i, heads ? 6 : -3, 'coin flip'); }
  if (s.event === 'sharing' && !shared) {
    const hi = Math.max(...ps.map((p) => p.score)), lead = ps.map((p, i) => (p.score === hi ? i : -1)).filter((i) => i >= 0);
    if (lead.length !== 1 || hi === 0) log(s, 'No outright leader with points to share, so nothing happens.');
    else {
      const L = lead[0], others = ps.map((p, i) => i).filter((i) => i !== L), give = Math.min(others.length, ps[L].score);
      addScore(s, L, -give, 'sharing'); if (!s.over) others.slice(0, give).forEach((i) => { if (!s.over) addScore(s, i, 1, 'sharing'); });
    }
  }
  if (s.event === 'shuffleboard' && !shared && np > 1) {
    const sc = shuffle(ps.map((p) => p.score)), pv = ps.map((p) => p.prev);
    ps.forEach((p, i) => { if (p.score !== sc[i]) p.prev = p.score; p.score = sc[i]; });
    log(s, 'Shuffleboard: ' + ps.map((p) => `${p.name} ${p.score}`).join(', ') + '.');
  }
  if (s.event === 'levy' || s.event === 'boost') {
    const sc0 = ps.map((p) => p.score), hi = Math.max(...sc0), lo = Math.min(...sc0), pick = s.event === 'levy' ? hi : lo;
    const who = ps.map((p, i) => (p.score === pick ? i : -1)).filter((i) => i >= 0);
    if (hi === lo || who.length !== 1) log(s, 'No outright leader or last place, so nothing happens.');
    else addScore(s, who[0], s.event === 'levy' ? -2 : 4, s.event === 'levy' ? "leader's levy" : 'underdog boost');
  }
  if (s.event !== 'robin' && s.event !== 'freaky') return;
  const sc = s.players.map((p) => p.score), max = Math.max(...sc), min = Math.min(...sc);
  const top = s.players.filter((p) => p.score === max), bot = s.players.filter((p) => p.score === min);
  if (max === min || top.length !== 1 || bot.length !== 1) { log(s, 'No clear first and last place, so nothing happens.'); return; }
  if (s.event === 'robin') {
    const take = Math.min(3, top[0].score), a = s.players.indexOf(top[0]), b = s.players.indexOf(bot[0]);
    addScore(s, a, -take, 'Robin Hood');
    if (!s.over) addScore(s, b, take, 'Robin Hood');
  } else {
    top[0].prev = max; bot[0].prev = min; top[0].score = min; bot[0].score = max;
    log(s, `${top[0].name} and ${bot[0].name} swap scores.`);
  }
}

export function applyRps(s, pi, v) {
  if (s.phase !== 'rps') return 'Not the rock paper scissors phase.';
  if (!s.players[pi] || pi in s.rps) return 'Already thrown.';
  if (!RPS_BEATS[v]) return 'Invalid throw.';
  s.rps[pi] = v;
  if (!s.players.every((x, i) => i in s.rps)) return null;
  s.rpsShown = s.players.map((x, i) => s.rps[i]);
  log(s, 'Throws: ' + s.players.map((x, i) => `${x.name} ${RPS_NAMES[s.rps[i]]}`).join(', ') + '.');
  s.phase = 'discard';
  s.players.forEach((x, i) => {
    const wins = s.players.filter((y, j) => j !== i && RPS_BEATS[s.rps[i]] === s.rps[j]).length;
    if (wins && !s.over) addScore(s, i, 2 * wins, `${RPS_NAMES[s.rps[i]]} beats ${wins}`);
  });
  if (!s.over) nextPre(s, 'rps');
  return null;
}

// Golden Gopher: after game actions a gopher may appear for a few moves.
// Golden: everyone races to tap it and the last player left loses 3. Rainbow: the first to tap it scores 3.
export function tickCritter(s) {
  // Whack-a-Card: once a hand, a card from the bottom of the deck pops up for a few moves.
  if (s.over || s.phase === 'show') { s.whack = null; s.trivia = null; }
  else {
    if (s.trivia && --s.trivia.ttl <= 0) { log(s, `Trivia Peg: time is up. The answer was ${s.trivia.answer}.`); s.trivia = null; }
    if (s.whack) { if (--s.whack.ttl <= 0) { log(s, 'The card drops back into its hole.'); s.whack = null; } }
    else if (s.cfg.mods.whack && !s.whackDone && ['pass', 'discard', 'peg'].includes(s.phase) && s.deck.length > 6 && rnd(100) < 15) {
      s.whackSeq = (s.whackSeq || 0) + 1; s.whackDone = true;
      s.whack = { id: s.whackSeq, card: s.deck.pop(), ttl: 4 };
      log(s, 'A card pops up! Whack it to add it to your hand for the show.');
    }
  }
  if (!s.cfg.mods.gopher) return;
  if (s.over || s.phase === 'show') { s.critter = null; return; }
  if (s.critter) {
    if (--s.critter.ttl <= 0) { log(s, s.critter.kind === 'gold' ? 'The golden gopher gets away. Nobody loses.' : 'The rainbow gopher gets away.'); s.critter = null; }
    return;
  }
  if (rnd(100) < 20) {
    s.critterSeq = (s.critterSeq || 0) + 1;
    const rainbow = rnd(4) === 0;
    s.critter = { id: s.critterSeq, kind: rainbow ? 'rainbow' : 'gold', tapped: [], ttl: 5 };
    log(s, rainbow ? 'A rainbow gopher appears! First to tap it scores 3.' : 'A golden gopher appears! The last player to tap it loses 3.');
  }
}
export function applyCatch(s, pi, id) {
  const c = s.critter;
  if (!c || c.id !== id || !s.players[pi] || s.over) return 'Too slow.';
  if (c.kind === 'rainbow') { s.critter = null; addScore(s, pi, 3, 'caught the rainbow gopher'); return null; }
  if (c.tapped.includes(pi)) return null;
  c.tapped.push(pi);
  log(s, `${s.players[pi].name} taps the gopher.`);
  if (c.tapped.length >= s.players.length - 1) {
    const loser = s.players.findIndex((x, i) => !c.tapped.includes(i));
    s.critter = null;
    addScore(s, loser, -3, 'last to tap the gopher');
  }
  return null;
}

// Slot Machine: 4 reels of 3 cards, 9 paylines of 4 cards each. A line is scored like a four-card
// cribbage hand with no starter; a line scoring 6 or more pays half its score.
// ---- Roguelike deck-builder style effects ----
// Perk Shop: coins each hand (plus interest), spent on passive perks. key: [name, cost, description]
export const PERKS = {
  fifteens: ['Fifteen Fiend', 6, 'Fifteens in your hand score half as much again.'],
  pairs: ['Pair Polisher', 5, 'Each pair in your hand scores 1 extra.'],
  runs: ['Long Legs', 5, '3 extra whenever your hand has a run.'],
  flush: ['Colour Coded', 4, 'A flush in your hand scores double.'],
  reds: ['Red Mist', 5, '1 extra for each red card in your hand.'],
  evens: ['Level Headed', 4, '1 extra for each 2, 4, 6, 8 or 10 in your hand.'],
  odds: ['Oddball', 4, '1 extra for each Ace, 3, 5, 7 or 9 in your hand.'],
  faces: ['Court Favourite', 5, '2 extra for each King, Queen or Jack in your hand.'],
  cribshark: ['Crib Shark', 5, '3 extra whenever a crib you own scores.'],
  snowball: ['Snowball', 6, '1 extra at the show for every hand since you bought it, up to 6.'],
  limit: ['Bullseye', 5, 'Hitting the count limit in pegging pegs 2 extra.'],
  goer: ['Last Word', 4, 'Go and last card peg 1 extra for you.'],
  zerohero: ['Zero Hero', 4, 'A hand that scores nothing scores 6 instead.'],
  piggy: ['Piggy Bank', 4, '2 extra coins every hand.'],
};
export const MAX_PERKS = 4;
const hasPerk = (s, pi, key) => !!(s.cfg.mods.shop && s.players[pi] && (s.players[pi].perks || []).some((x) => x.key === key));
// Boss Hands: every third hand has a rule that hurts everyone. key: [name, description]
export const BOSSES = {
  nofifteens: ['The Accountant', 'Fifteens score nothing in hands and cribs.'],
  nopairs: ['The Loner', 'Pairs score nothing in hands and cribs.'],
  noruns: ['The Hurdle', 'Runs score nothing in hands and cribs.'],
  half: ['The Miser', 'Every hand and crib scores half, rounded down.'],
  wall: ['The Wall', 'Cards played in pegging score nothing. Only go and last card peg.'],
  faces: ['The Usurper', 'Each King, Queen and Jack in your hand costs 2.'],
};
// Enhanced Cards: type: [label on the card, description]
export const ENHANCE = {
  bonus: ['+2', 'Bonus: 2 extra at the show for whoever counts it.'],
  gold: ['GOLD', 'Gold: pegs 1 when you play it.'],
  lucky: ['LUCKY', 'Lucky: a 1 in 3 chance to peg 3 when you play it.'],
  glass: ['GLASS', 'Glass: doubles your hand at the show, but 1 time in 4 it shatters and is removed first.'],
};

export function applyBuy(s, pi, key) {
  if (!s.cfg.mods.shop) return 'The shop is not open.';
  const p = s.players[pi];
  if (s.phase !== 'show' || !p) return 'The shop is only open between hands.';
  const offers = (s.shop && s.shop[pi]) || [];
  if (!offers.includes(key)) return 'That perk is not on offer.';
  if (p.perks.length >= MAX_PERKS) return `You already have ${MAX_PERKS} perks.`;
  if (p.coins < PERKS[key][1]) return 'Not enough coins.';
  p.coins -= PERKS[key][1];
  p.perks.push({ key, hand: s.handNo });
  s.shop[pi] = offers.filter((k) => k !== key);
  log(s, `${p.name} buys ${PERKS[key][0]}.`);
  return null;
}
// Pay everyone their coins and lay out three perks each. Bots shop straight away.
function openShop(s) {
  s.shop = {};
  s.players.forEach((p, i) => {
    if (p.coins == null) { p.coins = 4; p.perks = []; }
    p.coins += 3 + Math.min(3, Math.floor(p.coins / 5)) + (hasPerk(s, i, 'piggy') ? 2 : 0);
    const pool = shuffle(Object.keys(PERKS).filter((k) => !p.perks.some((x) => x.key === k)));
    s.shop[i] = pool.slice(0, 3);
    if (p.bot && p.perks.length < MAX_PERKS && rnd(10) < 7) {
      const can = s.shop[i].filter((k) => PERKS[k][1] <= p.coins);
      if (can.length) { const k = can[rnd(can.length)]; p.coins -= PERKS[k][1]; p.perks.push({ key: k, hand: s.handNo }); s.shop[i] = s.shop[i].filter((x) => x !== k); log(s, `${p.name} buys ${PERKS[k][0]}.`); }
    }
  });
}

export const SLOT_LINES = [[0, 0, 0, 0], [1, 1, 1, 1], [2, 2, 2, 2], [0, 1, 1, 0], [2, 1, 1, 2], [0, 0, 1, 2], [2, 2, 1, 0], [1, 0, 0, 1], [1, 2, 2, 1]];
export function slotPayout(grid) {
  const lines = [];
  let total = 0;
  SLOT_LINES.forEach((l, idx) => {
    const r = core(l.map((row, reel) => grid[reel][row]), null, { crib: false });
    if (r.total >= 6) { const pay = Math.floor(r.total / 2); lines.push({ idx, score: r.total, pay, parts: r.parts }); total += pay; }
  });
  return { lines, total };
}
export function spinSlot(s, pi, why) {
  if (s.over) return;
  const grid = [0, 1, 2, 3].map(() => [0, 1, 2].map(() => REAL[rnd(52)]));
  const { lines, total } = slotPayout(grid);
  s.slotSeq = (s.slotSeq || 0) + 1;
  if (!s.slots) s.slots = [];
  s.slots.push({ id: s.slotSeq, p: pi, why, grid, lines, total });
  if (s.slots.length > 4) s.slots.shift();
  log(s, `${s.players[pi].name} spins the slot machine (${why}) and wins ${total || 'nothing'}.`);
  if (total) addScore(s, pi, total, 'slot machine');
}

export function applySnap(s, pi) {
  if (s.phase !== 'peg' || !s.snap || !s.players[pi]) return 'Too slow.';
  s.snap = false;
  addScore(s, pi, 2, 'Snap!');
  return null;
}

export const RANK_NAMES = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'God'];

export function applyPass(s, pi, card) {
  useGame(s);
  if (s.phase !== 'pass') return 'Not the passing phase.';
  const p = s.players[pi], n = s.players.length;
  if (!p || p.passCard) return 'Already passed.';
  if (!p.hand.includes(card) || card === p.blind) return 'Invalid card.';
  p.passCard = card;
  if (s.players.every((x) => x.passCard)) {
    s.players.forEach((x) => { x.hand = x.hand.filter((c) => c !== x.passCard); });
    s.players.forEach((x, i) => { s.players[(i + 1) % n].hand.push(x.passCard); });
    nextPre(s, 'pass');
    log(s, 'Everyone passes one card to the left.');
  }
  return null;
}

// Pegging scores, sent to the page as data so it can show them beside the count.
// popStart opens a new group at each play or go; the last group that scored is kept until another one does.
function popStart(s) { s.popOpen = true; s.popNew = true; if (s.pops) s.pops.live = false; }
// `pts` of 0 is a line of news with no score, such as a signature card evolving.
function pop(s, pi, pts, why, coin, parts) {
  if (!s.popOpen || (!pts && !why)) return;
  if (s.popNew) { s.popNew = false; s.pops = { id: ((s.pops && s.pops.id) || 0) + 1, hand: s.handNo, live: true, list: [] }; }
  const sum = parts ? parts.reduce((a, x) => a + x.n, 0) : 0, k = sum ? pts / sum : 0; // a doubled score doubles each part
  const add = Number.isInteger(k) && k > 0 ? parts.map((x) => ({ p: pi, n: x.n * k, why: x.why, coin, cards: x.cards, main: true })) : [{ p: pi, n: pts, why, coin, cards: parts ? parts.flatMap((x) => x.cards) : [], main: !!parts }];
  s.pops.list.push(...add);
}
// What a played card scored, with the cards that made each score.
function popParts(s, pts) {
  const q = s.peg.seq.map((e) => e.card);
  return pts.map(([why, n]) => {
    const m = /^run of (\d+)$/.exec(why) || /^(\d+) of a kind$/.exec(why), k = m ? +m[1] : why === 'pair' ? 2 : /^(fifteen|thirty-one|\d+)$/.test(why) ? q.length : 1;
    return { why, n, cards: q.slice(-k) };
  });
}
// What a play, a go or the last card pegs. Under the Giveaway twist it goes to every other player instead.
function pegAward(s, pi, pts, why, parts = null) {
  if (pts > 0 && s.leg && s.leg.event && s.leg.event.key === 'giveaway') { s.players.forEach((_, q) => { if (q !== pi && !s.over) addScore(s, q, pts, `${why}, given by ${s.players[pi].name}`); }); return; }
  addScore(s, pi, pts, why, parts);
}
function addScore(s, pi, pts, why, parts = null) {
  if (s.over || !pts) return;
  const p = s.players[pi];
  if (pts < 0 && s.event === 'mercy') { log(s, `Mercy Rule: ${p.name} is spared ${-pts} (${why}).`); return; }
  if (s.hot === pi) { pts *= 2; why += ', hot seat doubled'; }
  if (pts < 0 && s.leg) { pts = -legShield(s, pi, -pts); if (!pts) return; }
  if (legCoinsOn(s) && !s.leg.inShow) { legCoin(s, pi, pts, why, parts); return; }
  if (s.cfg.mods.stinkhole && pts > 0 && s.phase === 'peg' && p.score === goalOf(s, pi) - 1) { log(s, `${p.name} is in the stinkhole and cannot peg out (${why}).`); return; }
  let ns = Math.max(0, p.score + pts);
  log(s, `${p.name} ${pts > 0 ? '+' : ''}${pts} (${why})`);
  pop(s, pi, pts, why, false, parts);
  if (s.cfg.mods.springs && ns > 0 && ns < s.cfg.target) {
    if (ns % 11 === 0) { log(s, `${p.name} lands on ${ns}: spring, +5.`); pushToast(s, '🌱', `Spring! ${p.name} lands on ${ns} for +5`); ns += 5; }
    else if (ns % 13 === 0) { log(s, `${p.name} lands on ${ns}: pit, -5.`); pushToast(s, '🕳️', `Pit! ${p.name} lands on ${ns} for -5`); ns = Math.max(0, ns - 5); }
  }
  if (ns !== p.score) p.prev = p.score; // back peg
  p.score = ns;
  const mt = mates(s, pi);
  for (const q of mt) { s.players[q].prev = p.prev; s.players[q].score = ns; }
  if (ns >= goalOf(s, pi)) {
    const wasPeg = s.phase === 'peg';
    s.over = true; s.phase = 'over';
    if (s.cfg.mods.lowball) {
      const min = Math.min(...s.players.map((x) => x.score));
      s.winners = s.players.map((x, i) => (x.score === min ? i : -1)).filter((i) => i >= 0);
      log(s, `${p.name} reached ${s.cfg.target}. Lowball: lowest score wins.`);
    } else if (s.cfg.mods.rubberband && !s.players.some((x, i) => i !== pi && x.score >= s.cfg.target - 10)) {
      const max = Math.max(...s.players.filter((x, i) => i !== pi).map((x) => x.score));
      s.winners = s.players.map((x, i) => (i !== pi && x.score === max ? i : -1)).filter((i) => i >= 0);
      log(s, `Rubber Band: ${p.name} pegged out with nobody within 10 holes, and loses.`);
    } else {
      s.winners = [pi].concat(mt).sort();
      log(s, `${s.winners.map((q) => s.players[q].name).join(' and ')} win${mt.length ? '' : 's'}!`);
    }
    if (wasPeg) referenceShow(s);
  }
}

// When pegging ends the game, still work out every hand and the crib so the players can see them. No points are added.
function referenceShow(s) {
  try {
    const { order, res, cr } = baseScores(s);
    s.show = {
      hands: order.map((p) => ({ p, ...res[p] })),
      crib: { cards: s.crib.slice(), ...cr, notes: ['The game ended during pegging, so none of these points were scored. Shown for reference.'], flip: null, owner: s.cribOwner != null ? s.cribOwner : s.dealer },
      reference: true,
    };
  } catch (err) { s.show = null; }
}

function heels(s, card) {
  if (!card || rankOf(card) !== 11) return;
  const one = s.cfg.mods.oneeyed && (card.startsWith('JS') || card.startsWith('JH'));
  if (s.cfg.mods.rockcrib) addScore(s, s.dealer, one ? -3 : -2, 'jack starter, Rock the Crib');
  else addScore(s, s.dealer, one ? 3 : 2, one ? 'one-eyed jack starter' : 'his heels');
}

export function applyDiscard(s, pi, crib, side, sides) {
  useGame(s);
  if (s.phase !== 'discard') return 'Not the discard phase.';
  const p = s.players[pi];
  if (!p || p.discarded) return 'Already discarded.';
  const need = discardNeed(s, pi), give = speedoOn(s) && pi !== s.dealer;
  if (speedoOn(s) && pi === s.dealer && !s.players[1 - pi].discarded) return 'Wait for your opponent to hand you their cards.';
  crib = Array.isArray(crib) ? crib : [];
  const sp = need.speed ? (Array.isArray(sides) ? sides : []) : null;
  if (sp && sp.length !== need.side) return need.pass != null ? `Choose ${need.side} cards for ${s.players[need.pass].name}'s crib.` : `Choose ${need.side} cards for your speed crib.`;
  const all = crib.concat(sp || (need.side ? [side] : []));
  if (crib.length !== need.crib) return `Choose ${need.crib} card(s) for the crib.`;
  if (new Set(all).size !== all.length || all.some((c) => !p.hand.includes(c) || c === p.blind)) return 'Invalid cards.';
  if (!give && !tossOk(s, pi, crib)) return `Your ${forcedRanks(s.cfg.mods).join('s, ')}s must go to the crib.`;
  p.hand = p.hand.filter((c) => !all.includes(c));
  p.discarded = true;
  if (give) { s.players[s.dealer].hand.push(...crib); log(s, `Speedo: ${p.name} hands ${crib.length} cards to the dealer.`); }
  else { s.crib.push(...crib); s.cribFrom.push({ p: pi, cards: crib }); }
  if (sp && need.pass != null) { s.players[need.pass].speed = sp; p.gave = sp; } // unseen by its new owner until the show
  else if (sp) p.speed = sp; else if (need.side) s.side.push(side);
  if (s.players.every((x) => x.discarded)) {
    if (s.event === 'musical') {
      const n = s.players.length, hs = s.players.map((x) => x.hand), bs = s.players.map((x) => x.blind);
      s.players.forEach((x, i) => { x.hand = hs[(i - 1 + n) % n]; x.blind = bs[(i - 1 + n) % n]; });
      log(s, 'Musical Hands: every hand moves one seat to the left.');
    }
    if (s.cfg.mode === 'nine') {
      // Two players only give two side cards: add a random third from the deck.
      if (s.players.length === 2) { s.side.push(s.deck.shift()); log(s, 'A third side card is added from the deck.'); }
      s.phase = 'pick';
      log(s, `${s.players[s.dealer].name} picks the starter from the side cards.`);
    } else {
      if (ccOn(s)) { s.phase = 'gift'; s.giftPick = {}; log(s, 'Choose a Cut Card: each player gives the other one card as their starter.'); return null; }
      toCut(s);
    }
  }
  return null;
}

export function applyPick(s, pi, card) {
  useGame(s);
  if (s.phase !== 'pick') return 'Not the starter phase.';
  if (pi !== s.dealer) return 'Only the dealer picks the starter.';
  if (!s.side.includes(card)) return 'Invalid card.';
  s.starter = card;
  log(s, `${s.players[pi].name} picks the starter.`);
  heels(s, card);
  if (!s.over) startPeg(s);
  return null;
}

function startPeg(s) {
  if (legStarterHold(s)) return;
  for (const p of s.players) p.kept = p.hand.slice();
  // Banned Rank: those cards sit out the play. They are still in the hand that is counted.
  const ban = legBanned(s);
  if (ban) for (const p of s.players) { p.hand = p.hand.filter((c) => isJoker(c) || rankOf(c) !== ban); if (p.blind && !p.hand.includes(p.blind)) p.blind = null; }
  if (s.cfg.mods.polter && s.players.length > 1) {
    // Poltergeist: everyone passes one random card from their pegging hand to the player on their left. Hands for scoring stay as kept.
    const n0 = s.players.length, give = s.players.map((p) => { const ok = p.hand.filter((c) => c !== p.blind); return ok.length ? ok[rnd(ok.length)] : null; });
    give.forEach((c, i) => { if (c) s.players[i].hand = s.players[i].hand.filter((x) => x !== c); });
    give.forEach((c, i) => { if (c) s.players[(i + 1) % n0].hand.push(c); });
    log(s, 'Poltergeist: everyone passes one random card to the player on their left before pegging.');
    pushFx(s, 'ghost', 'Poltergeist', 'A random card in each hand has moved to the next player. Check your hand.');
  }
  const n = s.players.length, back = s.event === 'backwards' && n > 2;
  const first = (s.dealer + (back ? n - 1 : 1)) % n;
  s.peg = { count: 0, seq: [], table: [], turn: first, dir: back ? -1 : 1, passed: [], bomb: s.cfg.mods.bomb ? first : -1 };
  s.phase = 'peg';
  s.hotSuit = null;
  if (!s.players[first].hand.length) advance(s, first, false); // every card they kept is banned
  if (s.phase !== 'peg') return;
  if (s.cfg.mods.hotsuit) { s.hotSuit = SUITS[rnd(4)]; log(s, `Hot Suit: ${s.hotSuit} cards score 1 each when played.`); pushToast(s, '🔥', `Hot suit this hand: ${{ S: '♠', H: '♥', D: '♦', C: '♣' }[s.hotSuit]}. Each one you play scores 1`); }
}

function cardPeg(s, c) {
  if (!isJoker(c)) {
    const r = rankOf(c);
    if (s.cfg.mods.aces && r === 1) {
      // Flexible Ace: counts 11 when that lands exactly on 15 or the limit (or 31 in nine-card).
      const t = s.peg.count + 11;
      if (t === 15 || t === s.limit || (s.cfg.mode === 'nine' && t === 31)) return { rank: 1, val: 11 };
    }
    return { rank: r, val: s.cfg.mods.ghost && r >= 11 && r <= 13 ? 0 : valOf(c) };
  }
  if (s.cfg.mods.jokerzero) return { rank: 0, val: 0 }; // Zero Jokers: count nothing, pair each other, run 0-A-2
  // A joker becomes whichever rank scores the most right now. Ties go to the higher value.
  // If no rank scores, it counts 0 and has no rank.
  const pg = s.peg;
  let best = { rank: null, val: 0 }, bestPts = 0;
  for (let r = 1; r <= 13; r++) {
    const v = s.cfg.mods.ghost && r >= 11 ? 0 : Math.min(10, r);
    if (pg.count + v > s.limit) continue;
    const e = { p: -1, card: c, rank: r, val: v };
    pg.seq.push(e); pg.count += v;
    const pts = pegPoints(s, e).reduce((x, y) => x + y[1], 0);
    pg.seq.pop(); pg.count -= v;
    if (pts > bestPts || (pts > 0 && pts === bestPts && (v > best.val || (v === best.val && r > best.rank)))) { best = { rank: r, val: v }; bestPts = pts; }
  }
  return best;
}
// A blind card can only be played when any card at all would fit.
export function canPlayCard(s, c, blind) {
  if (blind && c === blind) return s.peg.count + (s.cfg.mods.gods ? 15 : 10) <= s.limit; // with the Gods in the deck the biggest card counts 15
  return s.peg.count + cardPeg(s, c).val <= s.limit;
}
function moveBomb(s) {
  const pg = s.peg;
  if (!(pg.bomb >= 0)) return;
  pg.bomb = (pg.bomb + 1) % s.players.length;
  log(s, `The bomb moves to ${s.players[pg.bomb].name}.`);
}

// Points for the card just pushed onto the sequence.
function pegPoints(s, e) {
  const pg = s.peg, q = pg.seq, out = [];
  if (e.val > 0) {
    let hit = false;
    const cd = s.cfg.mods.countdown, lab = (v, name) => (cd ? String(s.limit - v) : name);
    if (pg.count === 15) { out.push([lab(15, 'fifteen'), 2]); hit = true; }
    if (s.cfg.mode === 'nine' && pg.count === 31) { out.push([lab(31, 'thirty-one'), 2]); hit = true; }
    if (pg.count === s.limit) { out.push([lab(s.limit, String(s.limit)), s.cfg.mods.thirtyone && s.limit === 31 ? 5 : 2]); hit = true; }
    if (s.cfg.mods.tens && pg.count % 10 === 0) out.push([`round ${pg.count}`, 1]);
    if (s.magic && pg.count === s.magic) out.push(['magic number', 3]);
    if (hit && s.cfg.mods.trump && s.starter && suitOf(e.card) && suitOf(e.card) === suitOf(s.starter)) out.push(['trump', 1]);
  }
  if (e.rank !== null) {
    let k = 1;
    while (q.length - 1 - k >= 0 && q[q.length - 1 - k].rank === e.rank) k++;
    if (k >= 2) out.push([k === 2 ? 'pair' : `${k} of a kind`, k * (k - 1) * (s.cfg.mods.doublepairs ? 2 : 1)]);
    for (let len = s.cfg.mods.threeruns ? Math.min(3, q.length) : q.length; len >= 3; len--) {
      const rs = q.slice(q.length - len).map((x) => x.rank);
      if (rs.some((x) => x === null) || new Set(rs).size !== len) continue;
      if (Math.max(...rs) - Math.min(...rs) === len - 1) { out.push([`run of ${len}`, len]); break; }
    }
  }
  const prev = q.length >= 2 ? q[q.length - 2] : null;
  if (prev && !isJoker(e.card) && !isJoker(prev.card)) {
    if (s.cfg.mods.thirtyone && rankOf(e.card) === 11 && suitOf(prev.card) === suitOf(e.card)) out.push(['jack follows suit', 1]);
    if (s.cfg.mods.contemplation && prev.p !== e.p && s.starter && !isJoker(s.starter)) {
      if (suitOf(e.card) === suitOf(prev.card) && suitOf(e.card) === suitOf(s.starter)) out.push(['suited with the starter', 3]);
      const rs = [rankOf(e.card), rankOf(prev.card), rankOf(s.starter)];
      if (new Set(rs).size === 3 && Math.max(...rs) - Math.min(...rs) === 2) out.push(['run with the starter', 3]);
    }
  }
  if (s.cfg.mods.stairs && prev && !isJoker(e.card) && !isJoker(prev.card) && Math.abs(rankOf(e.card) - rankOf(prev.card)) === 1) out.push(['stairs', 1]);
  if (s.cfg.mods.hotsuit && s.hotSuit && !isJoker(e.card) && suitOf(e.card) === s.hotSuit) out.push(['hot suit', 1]);
  if (s.cfg.mods.sevens && !isJoker(e.card) && rankOf(e.card) === 7) out.push(['lucky seven', 1]);
  if (s.event === 'fives' && !isJoker(e.card) && rankOf(e.card) === 5) out.push(['fives alive', 2]);
  if (!isJoker(e.card)) {
    const rk = rankOf(e.card);
    if (s.event === 'evensteven' && rk % 2 === 0) out.push(['even steven', 1]);
    if (s.event === 'facecards' && rk >= 11) out.push(['face value', 1]);
    if (s.event === 'lowroller' && rk <= 2) out.push(['low roller', 2]);
    if (s.event === 'redalert' && isRed(e.card)) out.push(['red alert', 1]);
    if (s.event === 'blacktie' && !isRed(e.card)) out.push(['black tie', 1]);
    if (s.event === 'jackattack' && rk === 11) out.push(['jack attack', 2]);
  }
  if (s.event === 'bigfinish' && e.val > 0 && pg.count === s.limit) out.push(['big finish', 3]);
  if (hasPerk(s, e.p, 'limit') && e.val > 0 && pg.count === s.limit) out.push(['Bullseye', 2]);
  const en = s.enh && s.enh[e.card];
  if (en === 'gold') out.push(['gold card', 1]);
  if (en === 'lucky' && e.p >= 0 && e.roll === undefined) e.roll = rnd(3);
  if (en === 'lucky' && e.roll === 0) out.push(['lucky card', 3]);
  return out;
}

export function applyPlay(s, pi, card) {
  useGame(s);
  if (s.phase !== 'peg') return 'Not the pegging phase.';
  const pg = s.peg, p = s.players[pi], m = s.cfg.mods;
  if (pg.turn !== pi) return 'Not your turn.';
  if (card === '??' && p.blind) card = p.blind;
  if (!p.hand.includes(card)) return 'Invalid card.';
  const wasBlind = card === p.blind;
  if (wasBlind && !canPlayCard(s, card, p.blind)) return 'The blind card can only be played when any card would fit.';
  s.snap = false;
  const cp = cardPeg(s, card);
  if (pg.count + cp.val > s.limit) {
    // Bust: with no card that fits, play one over the limit and lose the overshoot.
    if (!m.bust || p.hand.some((c) => canPlayCard(s, c, p.blind))) return 'That card takes the count over the limit.';
    const over = pg.count + cp.val - s.limit;
    popStart(s);
    p.hand = p.hand.filter((c) => c !== card);
    pg.table.push({ p: pi, card });
    log(s, `${p.name} busts by ${over}.`);
    addScore(s, pi, -over, 'bust');
    if (s.over) return null;
    resetSeq(s); fiveStop(s);
    if (p.hand.length) pg.turn = pi; else advance(s, pi, false);
    return null;
  }
  popStart(s);
  p.hand = p.hand.filter((c) => c !== card);
  if (wasBlind) { p.blind = null; log(s, `${p.name} plays the blind card.`); }
  if (isJoker(card) && m.jokerzero) log(s, `${p.name} plays a zero joker.`);
  else if (isJoker(card)) log(s, cp.rank ? `${p.name}'s joker counts as ${cp.rank === 1 ? 'an' : 'a'} ${RANK_NAMES[cp.rank]}.` : `${p.name}'s joker scores nothing and counts 0.`);
  const e = { p: pi, card, rank: cp.rank, val: cp.val };
  pg.seq.push(e); pg.table.push({ p: pi, card }); pg.count += cp.val;
  const pts = pegPoints(s, e);
  legPlay(s, pi, card, pts);
  if (m.bounty && pg.seq.length >= 2 && pts.some((x) => /pair|of a kind|run/.test(x[0]))) {
    // Bounty: pairing or running on a card the outright leader just played pegs 2 extra.
    const prev = pg.seq[pg.seq.length - 2], max = Math.max(...s.players.map((x) => x.score));
    if (prev.p !== pi && s.players[prev.p].score === max && s.players.filter((x) => x.score === max).length === 1) pts.push(['bounty', 2]);
  }
  if (m.streak) {
    // Hot Streak: scoring on consecutive plays of your own pegs 1 extra.
    const scored = pts.length > 0;
    if (!pg.streak) pg.streak = {};
    if (scored && pg.streak[pi]) pts.push(['hot streak', 1]);
    pg.streak[pi] = scored;
  }
  if (m.snap && pts.some((x) => /pair|of a kind/.test(x[0]))) s.snap = true;
  if (s.event === 'pairparty' && pts.some((x) => /pair|of a kind/.test(x[0]))) pts.push(['pair party', 3]);
  if (s.event === 'jackpot' && !s.eventUsed && pts.some((x) => /pair|of a kind/.test(x[0]))) { pts.push(['jackpot', 5]); s.eventUsed = true; }
  if (m.gopoints && pg.passed.some((q) => q !== pi)) pts.push(['played after a go', 1]);
  if (s.boss === 'wall') pts.length = 0; // Boss: nothing pegs for cards played
  const dbl = s.event === 'doublepeg' ? 2 : 1;
  const total = pts.reduce((a, x) => a + x[1], 0) * dbl;
  if (total) pegAward(s, pi, total, pts.map((x) => x[0]).join(' + ') + (dbl > 1 ? ', doubled' : ''), s.leg ? popParts(s, pts) : null);
  if (s.over) return null;
  if (m.trivia && pg.count === 15 && cp.val > 0 && !s.trivia) askTrivia(s, pi);
  if (m.dice && pg.seq.length >= 2 && pg.seq[pg.seq.length - 2].p !== pi && pts.some((x) => /pair|of a kind/.test(x[0]))) {
    // Dice Duel: a pair made between two players. Higher roll takes 3 from the lower.
    const other = pg.seq[pg.seq.length - 2].p, a = 1 + rnd(6), b = 1 + rnd(6);
    const A = s.players[pi], B = s.players[other];
    let text = `${A.name} rolls ${a}, ${B.name} rolls ${b}. `;
    if (a === b) text += 'A draw.';
    else { const w = a > b ? pi : other, l = a > b ? other : pi, take = Math.min(3, s.players[l].score); text += `${s.players[w].name} takes ${take} from ${s.players[l].name}.`; }
    log(s, 'Dice Duel: ' + text);
    pushFx(s, 'dice', 'Dice Duel', text);
    if (a !== b) {
      const w = a > b ? pi : other, l = a > b ? other : pi, take = Math.min(3, s.players[l].score);
      addScore(s, l, -take, 'dice duel'); if (!s.over) addScore(s, w, take, 'dice duel');
      if (s.over) return null;
    }
  }
  if (m.thief && !isJoker(card) && rankOf(card) === 11) {
    const n = s.players.length, max = Math.max(...s.players.map((x) => x.score));
    if (p.score < max) {
      let v = -1;
      for (let i = 1; i < n && v < 0; i++) if (s.players[(pi + i) % n].score === max) v = (pi + i) % n;
      const take = Math.min(2, s.players[v].score);
      addScore(s, v, -take, `robbed by ${p.name}'s Jack`);
      if (!s.over) addScore(s, pi, take, "Thief's Jack");
      if (s.over) return null;
    }
  }
  if (m.pairswap && pg.seq.length >= 2 && pg.seq[pg.seq.length - 2].p !== pi && pts.some((x) => /pair|of a kind/.test(x[0]))) {
    const o = pg.seq[pg.seq.length - 2].p, O = s.players[o];
    const pick = (P) => { const ok = P.hand.filter((c) => c !== P.blind); return ok.length ? ok[rnd(ok.length)] : null; };
    const a = pick(p), b = pick(O); // choose both before moving either
    if (a) { p.hand = p.hand.filter((x) => x !== a); O.hand.push(a); }
    if (b) { O.hand = O.hand.filter((x) => x !== b); p.hand.push(b); }
    if (a || b) { log(s, `Pair Swap: ${p.name} and ${O.name} swap a random card.`); pushToast(s, '🔀', `Pair Swap! ${p.name} and ${O.name} swap a card`); }
  }
  if (m.magnet && pg.count === 15 && cp.val > 0 && s.players.length > 1) {
    const from = (pi + 1) % s.players.length;
    if (jumpCard(s, from, pi)) { log(s, `Magnet: ${p.name} steals a random card from ${s.players[from].name}.`); pushToast(s, '🧲', `Magnet! ${p.name} steals a card from ${s.players[from].name}`); }
  }
  if (m.jumpjack && !isJoker(card) && rankOf(card) === 11) {
    const min = Math.min(...s.players.map((x) => x.score));
    const low = s.players.findIndex((x, i) => i !== pi && x.score === min);
    if (low >= 0 && p.score > min && jumpCard(s, pi, low)) { log(s, `Jumping Jack: a card jumps from ${p.name} to ${s.players[low].name}.`); pushToast(s, '🃏', `Jumping Jack! A card jumps from ${p.name} to ${s.players[low].name}`); }
  }
  let skip = false;
  if (m.royal && !isJoker(card)) {
    if (rankOf(card) === 13) skip = true;
    if (rankOf(card) === 12 && s.players.length > 2) { pg.dir = -pg.dir; log(s, `Queen: play order reverses.`); }
  }
  if (m.quake && pg.count > 0 && pg.count < s.limit && rnd(8) === 0) {
    const d = (rnd(2) ? 1 : -1) * (1 + rnd(3)), nc = Math.max(0, Math.min(s.limit - 1, pg.count + d));
    if (nc !== pg.count) { log(s, `Earthquake! The count lurches from ${pg.count} to ${nc}.`); pushToast(s, '🌋', `EARTHQUAKE! The count lurches ${m.countdown ? s.limit - pg.count : pg.count} to ${m.countdown ? s.limit - nc : nc}`, 'quake'); pg.count = nc; }
  }
  if (pg.count === s.limit) {
    if (pg.bomb >= 0) { pushToast(s, '💣', `Time bomb! ${s.players[pg.bomb].name} loses 3`); addScore(s, pg.bomb, -3, 'time bomb'); if (s.over) return null; }
    if (m.slots && cp.val > 0) { spinSlot(s, pi, `hit ${m.countdown ? 0 : s.limit}`); if (s.over) return null; }
    resetSeq(s); fiveStop(s);
  }
  if (pg.again === pi) {
    // Play Twice token: the same player plays again if they have a card that fits.
    pg.again = null;
    if (p.hand.some((c) => canPlayCard(s, c, p.blind))) { pg.turn = pi; return null; }
  }
  advance(s, pi, skip);
  return null;
}

// Power Tokens: three one-use tokens per player per game, playable on your own turn in pegging.
export function applyToken(s, pi, kind, card) {
  useGame(s);
  if (!s.cfg.mods.tokens) return 'Power Tokens are not switched on.';
  if (s.phase !== 'peg') return 'Tokens can only be used during pegging.';
  const pg = s.peg, p = s.players[pi];
  if (!p || pg.turn !== pi) return 'Tokens can only be used on your turn.';
  if (!p.tokens || !p.tokens[kind]) return 'You have already used that token.';
  if (kind === 'recut') {
    s.starter = s.deck.shift();
    log(s, `${p.name} uses the Re-cut token. There is a new starter.`);
  } else if (kind === 'swap') {
    if (!p.hand.includes(card) || card === p.blind) return 'Choose a card from your hand to swap.';
    const i = rnd(s.crib.length), got = s.crib[i];
    s.crib[i] = card;
    p.hand = p.hand.map((c) => (c === card ? got : c));
    p.kept = p.kept.map((c) => (c === card ? got : c));
    for (const f of s.cribFrom) f.cards = f.cards.map((c) => (c === got ? card : c));
    log(s, `${p.name} uses the Swap token and trades a card with the crib.`);
  } else if (kind === 'again') {
    pg.again = pi;
    log(s, `${p.name} uses the Play Twice token.`);
  } else return 'Unknown token.';
  p.tokens[kind] = false;
  return null;
}

// Countdown Clock: the player to move ran out of time. They lose 1 and a random legal card is played.
export function applyTimeout(s) {
  useGame(s);
  if (s.phase !== 'peg' || s.over) return false;
  const pi = s.peg.turn, p = s.players[pi];
  log(s, `${p.name} ran out of time.`);
  addScore(s, pi, -1, 'ran out of time');
  if (s.over) return true;
  const ok = p.hand.filter((c) => canPlayCard(s, c, p.blind));
  if (ok.length) applyPlay(s, pi, ok[rnd(ok.length)]); else applyGo(s, pi);
  return true;
}

// Bust variant only: say go by choice when no card fits.
export function applyGo(s, pi) {
  useGame(s);
  if (s.phase !== 'peg') return 'Not the pegging phase.';
  const pg = s.peg, p = s.players[pi];
  if (pg.turn !== pi) return 'Not your turn.';
  if (p.hand.some((c) => canPlayCard(s, c, p.blind))) return 'You have a card that fits.';
  popStart(s);
  pg.passed.push(pi);
  log(s, `${p.name} says go.`);
  legGo(s, pi);
  goTax(s, pi);
  if (s.over) return null;
  moveBomb(s);
  advance(s, pi, false);
  return null;
}

// Moves one random pegging-hand card (never the blind card) from one player to another. Returns the card or null.
function jumpCard(s, from, to) {
  const f = s.players[from], ok = f.hand.filter((c) => c !== f.blind);
  if (!ok.length || from === to) return null;
  const c = ok[rnd(ok.length)];
  f.hand = f.hand.filter((x) => x !== c); s.players[to].hand.push(c);
  return c;
}
function goTax(s, pi) {
  if (s.cfg.mods.gotax && s.players[pi].score > 0) { log(s, `Go Tax: ${s.players[pi].name} pays 1.`); addScore(s, pi, -1, 'go tax'); pushToast(s, '💸', `Go Tax: ${s.players[pi].name} pays 1`); }
}
function resetSeq(s) { if (s.peg.seq.length) s.peg.prev = s.peg.seq.slice(); s.peg.count = 0; s.peg.seq = []; s.peg.passed = []; }

function advance(s, from, skip) {
  const n = s.players.length, pg = s.peg;
  let skipped = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) {
      const q = (((from + pg.dir * i) % n) + n) % n;
      const P = s.players[q];
      if (!P.hand.length || pg.passed.includes(q)) continue;
      // With Bust on, a player with no fitting card still gets the turn to choose go or bust.
      if (P.hand.some((c) => canPlayCard(s, c, P.blind)) || s.cfg.mods.bust) {
        if (skip) { skip = false; skipped = true; log(s, `King: ${P.name} is skipped.`); continue; }
        pg.turn = q;
        return;
      }
      pg.passed.push(q);
      log(s, `${P.name} says go.`);
      legGo(s, q);
      goTax(s, q);
      moveBomb(s);
    }
    if (!skipped) break;
    skipped = false;
  }
  if (pg.seq.length) {
    const last = pg.seq[pg.seq.length - 1].p;
    const anyLeft = s.players.some((x) => x.hand.length);
    pegAward(s, last, (!anyLeft && s.cfg.mods.finish ? 3 : s.cfg.mods.gotax ? 2 : 1) + (hasPerk(s, last, 'goer') ? 1 : 0), anyLeft ? 'go' : 'last card');
    if (s.over) return;
    resetSeq(s); fiveStop(s);
    if (anyLeft) return advance(s, last, false);
  }
  if (s.players.some((x) => x.hand.length)) return advance(s, from, false);
  endPeg(s);
}

function endPeg(s) {
  s.popOpen = false;
  s.snap = false;
  if (s.cfg.mods.cribraid && s.crib.length) {
    const min = Math.min(...s.players.map((x) => x.score)), lows = s.players.map((x, i) => (x.score === min ? i : -1)).filter((i) => i >= 0);
    if (lows.length === 1 && s.players[lows[0]].kept.length) {
      const P = s.players[lows[0]], hi = rnd(P.kept.length), ci = rnd(s.crib.length), t = P.kept[hi];
      P.kept[hi] = s.crib[ci]; s.crib[ci] = t;
      log(s, `Crib Raid: ${P.name}, in last place, swaps a random card of their hand with a random card in the crib.`);
      pushToast(s, '🏴‍☠️', `Crib Raid! ${P.name} swaps a card with the crib`);
    }
  }
  // Double Cut: each player first chooses which starter counts for their hand.
  if (s.starter2) { s.phase = 'cut'; s.cutPick = {}; }
  else afterCut(s);
}
function afterCut(s) {
  // Wheel of Fortune: anyone who has not used their one spin this game may spin instead of counting.
  s.wheel = {};
  if (s.cfg.mods.wheel) {
    s.players.forEach((x, i) => { if (s.wheelUsed && s.wheelUsed[i]) s.wheel[i] = false; });
    if (!s.players.every((x, i) => i in s.wheel)) { s.phase = 'wheel'; return; }
  }
  afterWheel(s);
}
function afterWheel(s) {
  if (s.cfg.mods.double) {
    s.gamble = {};
    s.players.forEach((x, i) => { if (s.wheel && s.wheel[i]) s.gamble[i] = false; }); // spinning replaces the gamble
    if (!s.players.every((x, i) => i in s.gamble)) { s.phase = 'gamble'; return; }
  }
  if (s.leg) s.leg.inShow = true;
  doShow(s); legacyAfter(s);
}
export function applyWheel(s, pi, yes) {
  useGame(s);
  if (s.phase !== 'wheel') return 'Not the wheel choice.';
  if (!s.players[pi] || pi in s.wheel) return 'Already decided.';
  s.wheel[pi] = !!yes;
  if (s.players.every((x, i) => i in s.wheel)) afterWheel(s);
  return null;
}
export const WHEEL = {
  double: 'Double your hand', plus5: 'Take 5 instead of your hand', plus10: 'Take 10 instead of your hand', jackpot: 'Jackpot: take 15 instead of your hand',
  zero: 'Your hand scores nothing', lose5: 'Lose 5 and your hand scores nothing', steal5: 'Steal 5 from the leader, but your hand scores nothing', swap: 'Swap hands',
};

// Trivia Peg: a random four-card hand to score, asked to everyone except the player who hit fifteen.
function askTrivia(s, asker) {
  const d = shuffle(REAL.slice()).slice(0, 4);
  const answer = core(d, null, { crib: false }).total;
  const wrong = shuffle([answer - 4, answer - 2, answer + 2, answer + 4, answer + 6, answer - 6].filter((v) => v >= 0)).slice(0, 3);
  s.triviaSeq = (s.triviaSeq || 0) + 1;
  s.trivia = { id: s.triviaSeq, cards: d, answer, options: shuffle(wrong.concat(answer)), asker, wrong: [], ttl: 4 };
  log(s, `Trivia Peg: what does ${d.join(' ')} score? First correct answer steals 1 from ${s.players[asker].name}.`);
}
export function applyAnswer(s, pi, id, val) {
  const t = s.trivia;
  if (!t || t.id !== id || !s.players[pi] || s.over) return 'Too slow.';
  if (pi === t.asker || t.wrong.includes(pi)) return 'You cannot answer this one.';
  if (Number(val) === t.answer) {
    s.trivia = null;
    const take = Math.min(1, s.players[t.asker].score);
    log(s, `${s.players[pi].name} answers ${t.answer}: correct.`);
    addScore(s, t.asker, -take, 'trivia'); if (!s.over) addScore(s, pi, take, 'trivia');
  } else {
    t.wrong.push(pi);
    log(s, `${s.players[pi].name} answers ${val}: wrong.`);
    if (t.wrong.length >= s.players.length - 1) { log(s, `The answer was ${t.answer}.`); s.trivia = null; }
  }
  return null;
}
export function applyWhack(s, pi, id) {
  const w = s.whack;
  if (!w || w.id !== id || !s.players[pi] || s.over) return 'Too slow.';
  s.whack = null;
  s.players[pi].bonus.push(w.card);
  log(s, `${s.players[pi].name} whacks the card and adds it to their hand for the show.`);
  return null;
}

export function applyCut(s, pi, card) {
  useGame(s);
  if (s.phase !== 'cut') return 'Not the starter choice.';
  if (!s.players[pi] || pi in s.cutPick) return 'Already chosen.';
  if (card !== s.starter && card !== s.starter2) return 'Invalid card.';
  s.cutPick[pi] = card;
  if (s.players.every((x, i) => i in s.cutPick)) afterCut(s);
  return null;
}
// The score a player's hand would get with each of the two starters.
export function cutOptions(s, pi) {
  const keep = s.cutPick;
  const out = [s.starter, s.starter2].map((st) => {
    s.cutPick = { [pi]: st };
    const r = baseScores(s, true).res[pi];
    return { starter: st, total: r.total, parts: r.parts, wild: r.wild };
  });
  s.cutPick = keep;
  return out;
}

export function applyGamble(s, pi, yes) {
  useGame(s);
  if (s.phase !== 'gamble') return 'Not the gamble phase.';
  if (!s.players[pi] || pi in s.gamble) return 'Already decided.';
  s.gamble[pi] = !!yes;
  if (s.players.every((x, i) => i in s.gamble)) { if (s.leg) s.leg.inShow = true; doShow(s); legacyAfter(s); }
  return null;
}

// Hand and crib scores before any gamble: used for the show and for the gamble preview.
function baseScores(s, hideMystery) {
  const n = s.players.length, m = s.cfg.mods, nine = s.cfg.mode === 'nine';
  const starters = [s.starter].concat(s.starter2 ? [s.starter2] : []);
  const sc = (cards, crib, forced, extraN) => {
    let best = null;
    for (const st of forced ? [forced] : starters) {
      const r = scoreShow(cards, st, { crib, fivePlus: nine, trump: m.trump, poker: m.poker, extra: extraN || 0, jokerZero: m.jokerzero, flushMin: s.cfg.mode === 'five' && s.players.length === 2 && !crib ? 3 : 4 });
      r.starter = st;
      if (!best || r.total > best.total) best = r;
    }
    return best;
  };
  const extra = (r, cards, crib, pi) => {
    const real = cards.filter((c) => !isJoker(c));
    if (m.colours && real.length >= 4 && (real.every(isRed) || real.every((c) => !isRed(c)))) { r.parts.push(['One colour', 2]); r.total += 2; }
    if (m.royals) {
      const all = real.concat(r.starter && !isJoker(r.starter) ? [r.starter] : []);
      const k = SUITS.filter((su) => all.some((c) => c.startsWith('K' + su)) && all.some((c) => c.startsWith('Q' + su))).length;
      if (k) { r.parts.push(['Royal marriage', 2 * k]); r.total += 2 * k; }
    }
    { const q = m.blacklady && !crib ? cards.filter((c) => c.startsWith('QS')).length : 0; if (q) { r.parts.push(['Black Lady', -5 * q]); r.total -= 5 * q; } }
    if (!crib && s.event === 'taxman') { const k = real.filter((c) => rankOf(c) >= 11).length; if (k) { r.parts.push(['Tax Man', -k]); r.total -= k; } }
    const add = (label, v) => { if (v) { r.parts.push([label, v]); r.total += v; } };
    const part = (name) => r.parts.filter((x) => x[0] === name).reduce((a, x) => a + x[1], 0);
    const base = { Fifteens: part('Fifteens'), Pairs: part('Pairs'), Runs: part('Runs'), Flush: part('Flush') + part('Trump flush') };
    if (m.threeruns && base.Runs) {
      // Three-runs: only runs of three count, and each separate run of three scores.
      const rc = new Array(16).fill(0);
      for (const c of real.concat(r.starter && !isJoker(r.starter) ? [r.starter] : [], r.wild || [], m.jokerzero ? cards.filter(isJoker).concat(r.starter && isJoker(r.starter) ? [r.starter] : []) : [])) rc[rankOf(c)]++;
      let tr = 0; for (let q = 0; q <= 11; q++) tr += 3 * rc[q] * rc[q + 1] * rc[q + 2];
      add('Three-runs only', tr - base.Runs); base.Runs = tr;
    }
    if (s.cut2 && !isJoker(s.cut2) && cards.some((c) => c !== s.cut2 && rankOf(c) === 11 && suitOf(c) === suitOf(s.cut2))) add('Nobs, second starter', 1);
    if (m.thirtyone) {
      const allc = real.concat(r.starter && !isJoker(r.starter) ? [r.starter] : []);
      if (allc.reduce((a, c) => a + valOf(c), 0) === 31) add('Thirty-one', 5);
      if (base.Flush === 5) add('Five-card flush', 15);
    }
    if (m.contemplation && new Set(real.map(suitOf)).size === 4) add('Four suits', 4);
    if (m.oddseven && !crib && cards.length >= 4 && real.length === cards.length) {
      const odd = real.filter((c) => rankOf(c) % 2 === 1).length;
      if (odd === real.length || odd === 0) add(odd ? 'All odd' : 'All even', 4);
    }
    r.base = base;
    if (s.enh) add('Bonus cards', 2 * cards.filter((c) => s.enh[c] === 'bonus').length);
    if (!crib && pi != null) {
      const P = s.players[pi];
      if (m.levels && P.levels) for (const k of Object.keys(base)) if (base[k] > 0 && P.levels[k]) add(`${k} level ${P.levels[k]}`, P.levels[k]);
      if (m.shop) {
        const has = (k) => hasPerk(s, pi, k), ranks = real.map(rankOf);
        if (has('fifteens')) add('Fifteen Fiend', base.Fifteens / 2);
        if (has('pairs')) add('Pair Polisher', base.Pairs / 2);
        if (has('runs') && base.Runs > 0) add('Long Legs', 3);
        if (has('flush')) add('Colour Coded', base.Flush);
        if (has('reds')) add('Red Mist', real.filter(isRed).length);
        if (has('evens')) add('Level Headed', ranks.filter((x) => x <= 10 && x % 2 === 0).length);
        if (has('odds')) add('Oddball', ranks.filter((x) => x <= 9 && x % 2 === 1).length);
        if (has('faces')) add('Court Favourite', 2 * ranks.filter((x) => x >= 11).length);
        if (has('snowball')) add('Snowball', Math.min(6, s.handNo - P.perks.find((x) => x.key === 'snowball').hand));
        if (has('zerohero') && r.total === 0) add('Zero Hero', 6);
      }
    }
    if (s.boss === 'nofifteens') add('Boss: no fifteens', -base.Fifteens);
    if (s.boss === 'nopairs') add('Boss: no pairs', -base.Pairs);
    if (s.boss === 'noruns') add('Boss: no runs', -base.Runs);
    if (s.boss === 'faces' && !crib) add('Boss: face cards', -2 * real.filter((c) => rankOf(c) >= 11).length);
    if (s.boss === 'half' && r.total > 0) add('Boss: halved', Math.floor(r.total / 2) - r.total);
  };
  const order = [];
  for (let i = 1; i <= n; i++) order.push((s.dealer + i) % n);
  const res = {}, c2 = s.cut2 ? [s.cut2] : []; // Two Cut Cards: the second starter counts for every hand and the crib
  for (const p of order) {
    const myst = !hideMystery && s.players[p].mystery ? [s.players[p].mystery] : [];
    const my = (s.players[p].bonus || []).concat(myst).concat(c2); // whacked cards are known; the mystery card is not
    const hc0 = s.players[p].kept.concat((s.players[p].bonus || []).concat(myst)), hc = hc0.concat(c2);
    res[p] = sc(hc, false, (s.cutPick && s.cutPick[p]) || (s.gift && s.gift[p]), my.length);
    if (s.players[p].speed) { const sp = sc(s.players[p].speed, true); const from = m.passcrib ? (p - 1 + n) % n : null; res[p].parts.push([from != null ? `Crib from ${s.players[from].name}` : 'Speed crib', sp.total]); res[p].total += sp.total; res[p].speed = s.players[p].speed; res[p].speedScore = sp.total; res[p].speedFrom = from; }
    res[p].cards = hc0; res[p].mystery = myst[0] || null; res[p].bonus = (s.players[p].bonus || []).slice();
    extra(res[p], hc, false, p);
    const k = s.poison ? hc0.filter((c) => rankOf(c) === s.poison).length : 0;
    if (k) { res[p].parts.push(['Poison', -3 * k]); res[p].total -= 3 * k; }
  }
  const cr = sc(s.crib.concat(c2), true, null, c2.length);
  extra(cr, s.crib.concat(c2), true, null);
  if (s.event === 'delight' && cr.total > 0) { cr.parts.push(['Dealer’s Delight, doubled', cr.total]); cr.total *= 2; }
  return { order, res, cr };
}
export function previewFor(s, pi) {
  useGame(s);
  const r = baseScores(s, true).res[pi]; // the Mystery Card stays out of previews
  return { cards: s.players[pi].kept, starter: r.starter, total: r.total, parts: r.parts, wild: r.wild };
}

function doShow(s) {
  const n = s.players.length, m = s.cfg.mods, nine = s.cfg.mode === 'nine';
  // Glass cards are settled first: each one either shatters (and leaves the hand) or doubles it.
  const glass = {};
  if (s.enh) s.players.forEach((p, i) => {
    for (const c of p.kept.filter((x) => s.enh[x] === 'glass')) {
      if (rnd(4) === 0) { p.kept = p.kept.filter((x) => x !== c); log(s, `${p.name}'s glass card shatters.`); }
      else glass[i] = (glass[i] || 0) + 1;
    }
  });
  let hotNote = null;
  if (s.cfg.mods.hothands && s.players.length > 1) {
    const n0 = s.players.length, give = s.players.map((p) => (p.kept.length ? p.kept[rnd(p.kept.length)] : null));
    give.forEach((c, i) => { if (c) s.players[i].kept = s.players[i].kept.filter((x, k, arr) => !(x === c && arr.indexOf(x) === k)); });
    give.forEach((c, i) => { if (c) s.players[(i + 1) % n0].kept.push(c); });
    hotNote = 'Hot Hands: ' + give.map((c, i) => (c ? `${s.players[i].name}'s ${c} goes to ${s.players[(i + 1) % n0].name}` : null)).filter(Boolean).join('; ') + '.';
    log(s, hotNote); pushToast(s, '🥔', 'Hot Hands! One card from every hand has jumped to the next player');
  }
  const { order, res, cr } = baseScores(s);
  if (s.event === 'halftime') for (const p of order) { const half = Math.ceil(res[p].total / 2); if (half !== res[p].total) { res[p].parts.push(['Halftime', half - res[p].total]); res[p].total = half; } }
  if (s.event === 'cribcrash' && cr.total) { cr.parts.push(['Crib Crash', -cr.total]); cr.total = 0; }
  for (const p of order) for (let k = 0; k < (glass[p] || 0); k++) { res[p].parts.push(['Glass card, doubled', res[p].total]); res[p].total *= 2; }
  let ptr = 0;
  const flipTop = () => { while (isJoker(s.deck[ptr])) ptr++; return s.deck[ptr++]; };
  for (const p of order) {
    if (!s.gamble || !s.gamble[p]) continue;
    const card = flipTop(), r = res[p];
    r.gambleCard = card;
    if (isRed(card)) { r.parts.push(['Gamble won, doubled', r.total]); r.total *= 2; }
    else { r.parts.push(['Gamble lost', -r.total]); r.total = 0; }
  }
  // Wheel of Fortune outcomes replace or change the hand.
  const steals = [];
  for (const p of order) {
    if (!s.wheel || !s.wheel[p]) continue;
    s.wheelUsed[p] = true;
    const keys = Object.keys(WHEEL), key = keys[rnd(keys.length)];
    let r = res[p], label = WHEEL[key];
    if (key === 'swap') {
      const t = p === s.dealer ? order[0] : s.dealer;
      label = `Swap hands with ${s.players[t].name}`;
      [res[p], res[t]] = [res[t], res[p]];
      res[p].parts = res[p].parts.concat([[`Wheel: swapped with ${s.players[t].name}`, 0]]); res[t].parts = res[t].parts.concat([[`Wheel: swapped with ${s.players[p].name}`, 0]]);
    } else if (key === 'double') { r.parts.push(['Wheel: doubled', r.total]); r.total *= 2; }
    else {
      const v = { plus5: 5, plus10: 10, jackpot: 15, zero: 0, lose5: -5, steal5: 0 }[key];
      r.parts = [[`Wheel: ${label}`, v]]; r.total = v;
      if (key === 'steal5') steals.push(p);
    }
    res[p].wheel = label;
    log(s, `${s.players[p].name} spins the wheel: ${label}.`);
    pushFx(s, 'wheel', `${s.players[p].name} spins the wheel`, label + '.');
  }
  if (s.event === 'highroller') {
    const best = Math.max(...order.map((p) => res[p].total));
    if (best > 0) for (const p of order) if (res[p].total === best) { res[p].parts.push(['High Roller, doubled', best]); res[p].total *= 2; }
  }
  if (s.boss) {
    const best = Math.max(...order.map((p) => res[p].total));
    const tops = order.filter((p) => res[p].total === best);
    if (best > 0 && tops.length === 1) { res[tops[0]].parts.push(['Boss beaten', 5]); res[tops[0]].total += 5; }
  }
  const notes = [];
  if (hotNote) notes.push(hotNote);
  if (m.levels) for (const p of order) {
    // Hand Levels: the category that scored most in this hand goes up a level (to a maximum of 5).
    const b = res[p].base || {}, P = s.players[p];
    if (!P.levels) P.levels = { Fifteens: 0, Pairs: 0, Runs: 0, Flush: 0 };
    const top = Object.keys(P.levels).reduce((a, k) => ((b[k] || 0) > (b[a] || 0) ? k : a), 'Fifteens');
    if ((b[top] || 0) > 0 && P.levels[top] < 5) { P.levels[top]++; notes.push(`${P.name}'s ${top} go up to level ${P.levels[top]}.`); log(s, notes[notes.length - 1]); }
  }
  if (m.shop) openShop(s);
  s.show = {
    hands: order.map((p) => ({ p, ...res[p] })),
    crib: { cards: s.crib.slice(), ...cr, notes, flip: null, owner: 0 },
  };
  s.phase = 'show';
  const D = s.dealer, C = cr.total, name = (i) => s.players[i].name;
  const zeroPen = (p, what) => {
    if (m.nineteen) { notes.push(`${name(p)}'s ${what} scored 0: back 19.`); addScore(s, p, -19, `nineteen, empty ${what}`); }
    if (m.back10 && !s.over) { notes.push(`${name(p)}'s ${what} scored 0: back 10.`); addScore(s, p, -10, `back 10, empty ${what}`); }
    if (m.nullpoint) for (const q of order) if (q !== p && !s.over) addScore(s, q, 1, `${name(p)}'s empty ${what}`);
    if (m.thirtyone && what === 'crib' && !s.over) { notes.push(`${name(p)}'s crib scored 0: back 5.`); addScore(s, p, -5, 'empty crib, Cribbage 31'); }
    if (m.contemplation && what === 'crib' && !s.over) { notes.push(`${name(p)}'s crib scored 0: 4 points.`); addScore(s, p, 4, 'empty crib, Contemplation'); }
  };
  const owner = m.roulette ? rnd(n) : s.cribOwner != null ? s.cribOwner : D;
  s.show.crib.owner = owner;
  if (m.roulette) notes.push(`Crib Roulette: the crib goes to ${name(owner)}.`);
  const steal = m.steal && !nine;
  const Z = order.filter((p) => p !== D && res[p].total === 0);
  const D0 = res[D].total === 0;
  if (m.underdog) {
    const min = Math.min(...s.players.map((x) => x.score));
    const lows = order.filter((p) => s.players[p].score === min);
    if (lows.length === 1) { notes.push(`${name(lows[0])} is in last place: underdog +3.`); addScore(s, lows[0], 3, 'underdog'); if (s.over) return; }
  }
  if (m.handduel && order.length > 1) {
    const tot = order.map((p) => res[p].total), hi = Math.max(...tot), lo = Math.min(...tot);
    const his = order.filter((p) => res[p].total === hi), los = order.filter((p) => res[p].total === lo);
    if (hi > lo && his.length === 1 && los.length === 1) {
      const take = Math.min(2, s.players[los[0]].score);
      notes.push(`Hand Duel: ${name(his[0])} (${hi}) takes ${take || 2} from ${name(los[0])} (${lo}).`);
      if (take) { addScore(s, los[0], -take, 'hand duel'); if (!s.over) addScore(s, his[0], take, 'hand duel'); }
      if (s.over) return;
    }
  }
  if (m.cursed && s.cursed) {
    const base = s.cursed.slice(0, 2), has = (cs) => cs.some((c) => !isJoker(c) && c.slice(0, 2) === base);
    for (const p of order) if (has(s.players[p].kept)) { notes.push(`${name(p)} is holding the cursed ${s.cursed}: -6.`); addScore(s, p, -Math.min(6, s.players[p].score), 'cursed card'); if (s.over) return; }
    if (!noCrib(s) && has(s.crib)) { notes.push(`The cursed ${s.cursed} is in the crib: ${name(owner)} loses 6.`); addScore(s, owner, -Math.min(6, s.players[owner].score), 'cursed card in the crib'); if (s.over) return; }
  }
  if (m.pot) {
    s.pot = s.pot || 0;
    for (const p of order) if (s.players[p].score > 0) { addScore(s, p, -1, 'ante to the pot'); s.pot++; }
    const tot = order.map((p) => res[p].total), hi = Math.max(...tot), his = order.filter((p) => res[p].total === hi);
    if (hi > 0 && his.length === 1 && s.pot > 0) {
      notes.push(`Winner's Pot: ${name(his[0])} takes ${s.pot}.`); const won = s.pot; s.pot = 0;
      addScore(s, his[0], won, "winner's pot"); if (s.over) return;
    } else notes.push(`Winner's Pot: no single best hand, the pot (${s.pot}) rolls over.`);
  }
  for (const p of steals) {
    const others = order.filter((q) => q !== p), max = Math.max(...others.map((q) => s.players[q].score));
    const v = others.find((q) => s.players[q].score === max), take = Math.min(5, s.players[v].score);
    addScore(s, v, -take, 'wheel steal'); if (!s.over) addScore(s, p, take, 'wheel steal');
    if (s.over) return;
  }
  for (const p of order) {
    // In a sudden end the non-dealers still peg this hand; the dealer has 0 anyway.
    if (m.blackhole && inHole(s.players[p].score)) { notes.push(`${name(p)} is in a black hole and cannot count a hand.`); log(s, notes[notes.length - 1]); continue; }
    addScore(s, p, res[p].total, 'hand');
    if (s.over) return;
    if (res[p].total === 0) { zeroPen(p, 'hand'); if (s.over) return; }
    if (m.slots && res[p].total >= 12) { spinSlot(s, p, `a hand of ${res[p].total}`); if (s.over) return; }
  }
  if (noCrib(s)) return;
  const ladies = m.blacklady ? s.crib.filter((c) => c.startsWith('QS')).length : 0;
  if (ladies) {
    notes.push(`The Black Lady is in the crib: ${name(owner)} loses ${5 * ladies}.`);
    addScore(s, owner, -5 * ladies, 'Black Lady in the crib');
    if (s.over) return;
  }
  if (hasPerk(s, owner, 'cribshark') && C > 0) { addScore(s, owner, 3, 'Crib Shark'); if (s.over) return; }
  if (!steal) {
    if (m.blackhole && inHole(s.players[owner].score)) { notes.push(`${name(owner)} is in a black hole and cannot count the crib.`); return; }
    if (C === 0) { zeroPen(owner, 'crib'); if (s.over) return; }
    if (m.rockcrib) { notes.push(`Rock the Crib: the crib counts against ${name(owner)}.`); addScore(s, owner, -C, 'crib, Rock the Crib'); }
    else addScore(s, owner, C, 'crib');
    return;
  }
  if (D0 && C === 0) {
    s.over = true; s.sudden = true; s.phase = 'over';
    const nd = order.filter((p) => p !== D);
    const max = Math.max(...nd.map((p) => s.players[p].score));
    s.winners = nd.filter((p) => s.players[p].score === max);
    notes.push(`${name(D)}'s hand and crib both scored 0: the game ends. The dealer cannot win.`);
    log(s, notes[notes.length - 1]);
  } else if (D0) {
    notes.push(`${name(D)}'s hand scored 0: the crib counts double.`);
    addScore(s, D, 2 * C, 'double crib');
    for (const z of Z) {
      if (s.over) break;
      notes.push(`${name(z)} also scored 0: loses double the crib.`);
      addScore(s, z, -2 * C, 'lost double crib');
    }
  } else if (Z.length) {
    for (const z of Z) {
      if (s.over) break;
      if (C > 0) { notes.push(`${name(z)} scored 0 and steals the crib.`); addScore(s, z, C, 'stolen crib'); }
      else { notes.push(`${name(z)} scored 0 and stole an empty crib: -19.`); addScore(s, z, -19, 'stole an empty crib'); }
    }
    notes.push(`${name(D)} gets nothing from the crib.`);
  } else if (C > 0) {
    addScore(s, D, C, 'crib');
  } else {
    const card = flipTop();
    const pts = rankOf(card) * (isRed(card) ? 1 : -1);
    s.show.crib.flip = card;
    notes.push(`Empty crib: ${name(D)} flips the top card for ${pts > 0 ? '+' : ''}${pts}.`);
    addScore(s, D, pts, 'empty crib flip');
  }
}

// ---------- Legacy campaigns ----------
// A fixed number of hands (laps x players, so everyone deals equally often) in which the game changes permanently.
// Every player owns a suit (a colour with two players). Scoring with your own suit pays a small capped bonus.
// After each hand everyone changes a card permanently: boost one of their own (it pays them when someone else plays it),
// recruit a card into their suit, turn a rival's card wild, or tear one up. Ownership of a card only ever changes
// through its suit. At the end of each lap the player in last place picks 1 of 3 permanent rule changes. Each hand has
// a mission, shown before the discard, that earns an extra pick. From the second lap a lap can open with an event.
// Competitive: highest total wins. Co-op: one shared total has to keep up with a rising goal, and each miss adds a scar.
const legOn = (s) => !!(s.cfg.legacy && s.cfg.legacy.kind !== 'off');
export const LEG_SCARS = ['cursed', 'quake', 'polter', 'back10', 'nineteen'];
export const LEG_RULES = {
  wildfives: ['Wild Fives', 'Every five is wild: it counts as every player’s own suit.'],
  loyaljacks: ['Loyal Jacks', 'A jack of your own suit in your hand scores 1 at the show, whatever the starter is.'],
  hometurf: ['Home Turf', 'When the starter is your own suit you score 2.'],
  suitaces: ['Suit Aces', 'Playing an ace of your own suit pegs 1.'],
  trespass: ['Trespass', 'When you score in pegging with a card of another player’s suit, that player pegs 1.'],
  deeproots: ['Deep Roots', 'The own-suit bonus at the show can reach 4 instead of 3.'],
  tithe: ['Tithe', 'Whoever owns the crib scores 1 for each card of their own suit in it, up to 2.'],
  stairs: ['Stairs', 'In pegging, a card one rank above or below the card just played scores 1, whatever the count. Ace is low only.'],
  oddseven: ['Odds and Evens', 'Your hand scores +4 if all four kept cards are odd ranks or all are even (J counts as 11, Q 12, K 13). Not scored in the crib.'],
  handduel: ['Hand Duel', 'After each deal, the highest hand takes 2 points from the lowest. A tie for highest or lowest changes nothing.'],
  gods: ['The Gods', 'Four Gods join the deck, one in each suit. A God ranks above the King, so Queen, King, God is a run, and it counts 15: one God is a fifteen by itself.'],
  jokers: ['Jokers', 'Two jokers join the deck. At the show a joker counts as whichever card scores most; in pegging it becomes the best-scoring rank.'],
  pot: ['Winner’s Pot', 'Every hand that scores pays 1 into a pot, and the best hand outright takes it. If the best hands tie, the pot rolls over.'],
  twodecks: ['Second Deck', 'Withdrawn: a second deck does not work with card ownership yet, so this rule does nothing.'], // kept so a campaign that already chose it still loads; never offered
  trump: ['Trump Starter', 'The starter’s suit is trump. A flush in trump scores double, and hitting 15 or the count limit with a trump pegs 1 extra.'],
  open: ['Open Crib', 'Everyone’s crib discards are shown face up once they are all in.'],
  noregrets: ['No Regrets', 'The starter is turned up before anyone discards.'],
  royal: ['Royal Decrees', 'Playing a King skips the next player. Playing a Queen reverses the play order (3 or 4 players).'],
  ghost: ['Ghost Faces', 'Kings, Queens and Jacks count 0 in pegging. They still count 10 at the show.'],
  bust: ['Bust', 'When no card fits you may play over the limit instead of saying go. A bust costs you the overshoot.'],
  twocuts: ['Two Cut Cards', 'Two starters are cut and both count for every hand and the crib.'],
  hotsuit: ['Hot Suit', 'A random suit is hot each hand, shown once pegging starts. Every hot-suit card you play scores 1.'],
};
export const LEG_EVENTS = {
  revolution: ['Cribbage Revolution', 'Unless the condition is met this round, every suit passes to the next player at the end of it. Boosts, recruits and wilds stay on the cards.'],
  wildfives: ['Wild Fives', 'For this round, every five is wild and counts as every player’s own suit.'],
  highstakes: ['High Stakes', 'For this round, the own-suit bonus limits are doubled.'],
  reset: ['Clean Slate', 'This round no card belongs to anyone: no tolls, no boost payouts, and suit powers and signature cards do nothing.\nFrom the next round on, suits no longer own cards. The first player to score in pegging with an unclaimed card owns it for the rest of the campaign.\nSignature cards go back to their owners and boost stars stay on the cards. Earlier recruits and wild cards are undone.'],
  wildrank: ['Wild Rank', 'For this round, every card of one rank is wild: it counts as every player’s own suit and has no owner.'],
  topsy: ['Topsy-Turvy', 'For this round, the best hand and the worst hand swap their show points. A tie at either end changes nothing.'],
  passleft: ['Pass Left', 'For this round, everyone passes one card to the player on their left before discarding.'],
  hothands: ['Hot Hands', 'For this round, just before the show one random card from each kept hand jumps to the next player.'],
  countdown: ['Countdown', 'For this round, the count runs down from the limit to 0 instead of up.'],
  roulette: ['Crib Roulette', 'For this round, nobody knows whose crib it is: the owner is drawn at random at the show.'],
  rockcrib: ['Rock the Crib', 'For this round, crib points are subtracted from the crib owner’s score instead of added.'],
  mystery: ['Mystery Card', 'For this round, everyone is dealt one extra card face down. Nobody sees it until the show, where it joins their hand.'],
  poison: ['Poison Rank', 'For this round, each hand has a poison rank: every card of it in your hand at the show costs 3.'],
  gamble: ['Double or Nothing', 'For this round, before the show you may gamble your hand on the top card of the deck: red doubles it, black scores nothing.'],
  smallhand: ['Short Hands', 'For this round, everyone is dealt five cards: keep three and peg to the limit once.'],
  passcrib: ['Pass the Crib', 'For this round, everyone is dealt 8 cards: keep 4 and pass 4 to the next player as their crib. There is no dealer’s crib.'],
  bighand: ['Long Hands', 'For this round, everyone is dealt seven cards and keeps five.'],
  banned: ['Banned Rank', 'For this round, one rank cannot be played in pegging. Those cards still count at the show.'],
  firsts: ['First of Its Kind', 'For this round, the first card of each rank played in pegging scores 1 extra.'],
  limbo: ['Limbo', 'For this round, the lowest hand at the show scores 10 extra. A tie for lowest pays nobody.'],
  hill: ['King of the Hill', 'For this round, it is the leader against the rest. If the leader has the best hand outright they score 6. If not, every other player scores 3.'],
  giveaway: ['Giveaway', 'For this round, what you score in pegging goes to every other player instead of you.'],
  openhand: ['Open Hands', 'For this round, everyone pegs with their hand face up.'],
  lowround: ['Slow Lane', 'Whoever scores the fewest points over this round scores 15 at the end of it. A tie pays nobody.'],
  pact: ['The Pact', 'A goal for the whole table: the hands counted at the shows this round must add up to the goal.\nKeep it and a sealed box opens, or everyone gets 5 coins if none can. Break it and a harsh rule joins the campaign.'],
  second: ['Second Place Wins', 'This is the last round, and the game is won by whoever finishes second.'],
  bowser: ['Coin Revolution', 'The leader is also the richest, so every coin is pooled and shared out evenly.'],
  boom: ['Boom Time', 'For this round, every coin earned is doubled.'],
};
// Each suit is a faction with its own power, which grows through three levels.
export const LEG_POWERS = {
  S: ['Thieves', (l, co) => `${co ? `When you peg a pair or a run by playing a spade, you score ${l} extra` : `When you peg a pair or a run by playing a spade, you steal ${l} from the leading rival`} (twice a hand at most). A hand with a pair that uses a spade scores ${l} at the show.`],
  H: ['Guardians', (l) => `The first ${l} point${l === 1 ? '' : 's'} you would lose each hand ${l === 1 ? 'is' : 'are'} blocked. A hand holding two or more hearts scores ${l} at the show.`],
  D: ['Merchants', (l) => `Making the count 15 by playing a diamond pays ${l} extra. A hand with two or more fifteens that use a diamond scores ${l} at the show.`],
  C: ['Saboteurs', (l) => `When you play a club and the next player has to say go, you score ${l} (twice a hand at most). A hand holding a club scores ${l} at the show if it beats the next player’s hand.`],
};
const SIG_PTS = 5, SIG_CAP = 3, SIG_CAP_MIN = 4, SHARP = 2; // SHARP: what a sharpened talent adds each time it pays
// Sealed boxes: everyone can see what opens each one, nobody can see what is inside until it opens.
const BOX_CONDS = {
  bighand: (s) => `A hand scores ${s.players.length === 2 ? 16 : 14} or more at the show`,
  twowins: (s) => (s.leg.kind === 'coop' ? 'The team has won two games' : 'A player has won two games'),
  level3: () => 'A suit power reaches level 3',
  wilds: () => 'Three cards have been turned wild',
  finale: () => 'The final game of the campaign begins',
  fullset: () => 'A player holds four talents',
  rich: () => 'A player holds 25 coins',
  zero: () => 'A hand scores 0 at the show',
  skunk: () => 'A game is won by 15 points or more',
  trophies: () => 'Three trophies have been won',
};
// [name, what it does, what must have arrived for it to work]
const BOX_ITEMS = {
  jokers: ['The Jesters', 'Two jokers join the deck for the rest of the campaign.'],
  gods: ['The Pantheon', 'Four Gods join the deck for the rest of the campaign, one in each suit. A God ranks above the King and counts 15: one God is a fifteen by itself.'],
  vault: ['The Vault', 'A pot now sits on the table: every hand that scores pays 1 into it, and the best hand outright takes it. If the best hands tie, it rolls over.'],
  second: ['The Second Seal', 'Each player’s other five becomes a signature card too.', 'sig'],
  mastery: ['Mastery', 'Every suit power rises a level at once, and powers can now be trained to level 4.', 'powers'],
  heirloom: ['The Heirloom', 'The signature card of the player at the bottom of the standings evolves at once.', 'sig'],
  cache: ['The Cache', 'Supplies for everyone: each player makes an extra permanent change.', 'suits'],
  atlas: ['The Atlas', 'Everyone can hold one more talent.', 'draft'],
  lostrule: ['The Lost Rule', 'A rule nobody chose is now in force for the rest of the campaign.'],
  forge: ['The Forge', `Every talent held right now is sharpened: it pays ${SHARP} more.`, 'draft'],
  mint: ['The Mint', 'Tolls pay 1 coin more from now on.', 'suits'],
  treasury: ['The Treasury', 'The player in last place takes 12 coins. Everyone else takes 4.'],
  masks: ['The Masks', 'Every suit passes to the next player, with everything that has been done to its cards.', 'suits'],
  bounty: ['The Bounty Board', 'Completing a mission now also pays 3 coins.', 'missions'],
  hourglass: ['The Hourglass', 'Dealer’s choice is free from now on.', 'starter'],
  scribe: ['The Scribe', 'One card of each player’s suit gains a second value. Whoever holds it may flip their hand to use it.', 'suits'],
};
const BOX_COOP = { conds: ['bighand', 'twowins', 'level3', 'wilds'], items: ['jokers', 'vault', 'second', 'mastery', 'heirloom'] };
function legBoxInit(s) {
  // Co-op keeps its five boxes, the last of which opens with the finale. A competitive campaign draws five triggers and
  // five contents from the larger sets, so a second campaign holds different surprises; what is still sealed opens with the finale.
  if (!legComp(s)) { const items = shuffle(BOX_COOP.items.slice()); return shuffle(BOX_COOP.conds.slice()).concat(['finale']).map((cond, i) => ({ cond, item: items[i], open: 0 })); }
  const items = shuffle(Object.keys(BOX_ITEMS).filter((k) => k !== 'cache' && k !== 'treasury')), conds = shuffle(['bighand', 'twowins', 'fullset', 'rich', 'zero', 'skunk', 'trophies', 'level3']);
  return conds.slice(0, 5).map((cond, i) => ({ cond, item: items[i], open: 0 }));
}
function legQueue(s, pi, set) {
  const L = s.leg;
  const pre = s.phase !== 'show' || L.starting; // choices opened as a hand starts are made before the discard
  if (!L.pick) { L.pick = { q: {}, setup: pre }; }
  if (pre) L.pick.setup = true;
  if (!L.pick.q[pi]) L.pick.q[pi] = [];
  L.pick.q[pi].push(set);
  if (s.players[pi].bot) while (L.pick.q[pi].length) { const f = legFront(s, pi); if (!f) break; L.pick.q[pi].shift(); if (f.opts.length) legApply(s, pi, f.opts[rnd(f.opts.length)]); }
}
// The Heirloom: a signature card, not yet evolved, held by the lowest player in the standings. Co-op signature cards have no ability to evolve.
function legHeirCard(s) {
  const L = s.leg, c = L.camp, key = (i) => (c ? c.wins[i] * 100000 + c.points[i] : 0) * 1000 + s.players[i].score;
  if (!legComp(s)) return null;
  const low = s.players.map((_, i) => i).sort((x, y) => key(x) - key(y) || x - y)[0];
  return Object.keys(L.sig).find((x) => legOwnerOf(s, x) === low && (L.sig[x].stars || 0) < 3) || null;
}
function legOpenBox(s, box, why = '') {
  const L = s.leg, n = s.players.length, co = L.kind === 'coop';
  let item = box.item;
  const ruleKey = item === 'lostrule' ? shuffle(legRuleKeys(s))[0] : null;
  if ((item === 'jokers' && (s.cfg.mods.jokers || s.cfg.mods.jokerzero || s.cfg.mode === 'shotgun')) || (item === 'vault' && s.cfg.mods.pot) || (item === 'gods' && s.cfg.mods.gods)
    || (BOX_ITEMS[item][2] && !legHas(s, BOX_ITEMS[item][2])) || (item === 'lostrule' && !ruleKey) || (item === 'forge' && !L.talents.some((t) => t.length))
    || (item === 'second' && SUITS4.filter((x) => !L.sig['5' + x]).length < n) // a second signature each needs enough unsigned fives
    || (item === 'heirloom' && !legHeirCard(s))) item = box.item = legComp(s) && !legHas(s, 'suits') ? 'treasury' : 'cache'; // something that always works
  box.open = legGameNo(s); box.hand = s.handNo;
  let extra = '';
  if (item === 'jokers') s.cfg.mods.jokers = true;
  else if (item === 'gods') s.cfg.mods.gods = true;
  else if (item === 'vault') s.cfg.mods.pot = true;
  else if (item === 'mastery') { L.maxLvl = 4; for (const su of Object.keys(L.pw)) L.pw[su] = Math.min(4, L.pw[su] + 1); }
  box.why = why || BOX_CONDS[box.cond](s) + '.';
  if (item === 'atlas') L.slots = L.slots.map((x) => x + 1);
  else if (item === 'forge') { L.talents.forEach((t, i) => { for (const k of t) L.sharp[i][k] = 1; }); }
  else if (item === 'mint' || item === 'bounty' || item === 'hourglass') L.flags[item] = true;
  else if (item === 'lostrule') { const [name, desc] = LEG_RULES[ruleKey]; if (MOD_KEYS.includes(ruleKey)) s.cfg.mods[ruleKey] = true; else L.flags[ruleKey] = true; L.rules.push({ key: ruleKey, by: -1, hand: s.handNo, game: legGameNo(s) }); extra = `\n\n${name}: ${desc}`; }
  else if (item === 'treasury') { const low = s.players.map((_, i) => i).sort((a, b) => s.players[a].score - s.players[b].score || (s.players[a].coins || 0) - (s.players[b].coins || 0) || a - b)[0]; s.players.forEach((p, i) => { p.coins = (p.coins || 0) + (i === low ? 12 : 4); }); extra = `\n\n${s.players[low].name} takes 12.`; }
  else if (item === 'masks') { for (const su of SUITS4) if (L.suitOwner[su] != null) L.suitOwner[su] = (L.suitOwner[su] + 1) % n; extra = '\n\n' + s.players.map((p, i) => `${p.name} now owns ${legSuitsText(s, i)}.`).join('\n'); }
  else if (item === 'scribe') { const got = []; s.players.forEach((p, i) => { const c = shuffle(legCards(s).filter((x) => legOwnerOf(s, x) === i && !L.sig[x] && !L.alt[x] && !L.torn.includes(x)))[0]; if (!c) return; let rk; do { rk = RCH[rnd(13)]; } while (rk === c[0]); L.alt[c] = rk; got.push(`The ${cardName(c)} can also be ${/^[A8]/.test(RANK_NAMES[RCH.indexOf(rk) + 1]) ? 'an' : 'a'} ${RANK_NAMES[RCH.indexOf(rk) + 1]}.`); }); extra = got.length ? '\n\n' + got.join('\n') : ''; }
  if (item === 'heirloom') { const c = legHeirCard(s), sg = L.sig[c]; sg.stars = Math.max(3, sg.stars || 0); extra = `\n\n${s.players[legOwnerOf(s, c)].name}’s ${cardName(c)} evolves: ${LEG_ABIL[sg.ab || 'bank'][1]}`; }
  legBook(s, `A sealed box opens (${box.why.replace(/\.$/, '')}): ${BOX_ITEMS[item][0]}. ${BOX_ITEMS[item][1]}${extra.replace(/\n+/g, ' ')}`);
  pushFx(s, 'box', `A sealed box opens: ${BOX_ITEMS[item][0]}`, `Trigger: ${box.why}\n\n${BOX_ITEMS[item][1]}${extra}`);
  if (item === 'second') for (let i = 0; i < n; i++) legQueue(s, i, { type: 'sig' });
  if (item === 'cache') { const taken = new Set(); for (let i = 0; i < n; i++) { const set = legCardSet(s, i, ['recruit', 'train', 'boost'], 'The Cache: an extra permanent change', taken); if (set.opts.length) legQueue(s, i, set); } }
}
function legBoxCheck(s, ev = {}) {
  const L = s.leg; if (!L.boxes || L.boxBusy || !legHas(s, 'boxes')) return;
  L.boxBusy = true;
  const c = L.camp, pv = c && c.prev, gap = (x) => { const a = x.scores.slice().sort((p, q) => q - p); return a.length > 1 ? a[0] - a[1] : 0; };
  const finale = !!c && c.game >= c.games, who = (f) => { const i = s.players.findIndex(f); return i < 0 ? 'A player' : s.players[i].name; };
  const test = {
    bighand: () => !!ev.bighand,
    twowins: () => !!c && (L.kind === 'coop' ? c.teamWins >= 2 : c.wins.some((w) => w >= 2)),
    level3: () => Object.values(L.pw).some((l) => l >= 3),
    wilds: () => Object.values(L.conv).filter((x) => x === 'W').length >= 3,
    finale: () => finale,
    fullset: () => L.talents.some((t) => t.length >= TALENT_SLOTS),
    rich: () => s.players.some((p) => (p.coins || 0) >= 25),
    zero: () => !!ev.zero,
    skunk: () => !!ev.start && !!pv && pv.winners.length === 1 && gap(pv) >= 15,
    trophies: () => Object.keys(L.trophies).length >= 3,
  };
  const why = {
    bighand: () => { const h = s.show ? s.show.hands.reduce((a, x) => (x.total > a.total ? x : a)) : null; return h ? `${s.players[h.p].name} scored ${h.total} at the show.` : ''; },
    twowins: () => (L.kind === 'coop' ? 'the team has won two games.' : `${s.players[c.wins.findIndex((w) => w >= 2)].name} has won two games.`),
    level3: () => { const lv = Object.keys(L.pw).find((su) => L.pw[su] >= 3); return `the ${LEG_POWERS[lv][0]}${L.suitOwner[lv] != null ? ` of ${s.players[L.suitOwner[lv]].name}` : ''} reached level 3.`; },
    wilds: () => 'three cards have been turned wild.', finale: () => 'the final game has begun.',
    fullset: () => `${who((_, i) => L.talents[i].length >= TALENT_SLOTS)} holds four talents.`,
    rich: () => `${who((p) => (p.coins || 0) >= 25)} holds 25 coins.`,
    zero: () => { const h = s.show ? s.show.hands.find((x) => x.total === 0) : null; return h ? `${s.players[h.p].name}’s hand scored 0.` : 'a hand scored 0.'; },
    skunk: () => `${s.players[pv.winners[0]].name} won the last game by ${gap(pv)}.`,
    trophies: () => 'three trophies have been won.',
  };
  // In a competitive campaign whatever is still sealed opens when the final game begins.
  if (legComp(s) && finale && ev.start) for (const b of L.boxes) if (!b.open && !test[b.cond]()) legOpenBox(s, b, 'the final game has begun.');
  for (const b of L.boxes) if (!b.open && test[b.cond]()) legOpenBox(s, b, why[b.cond]());
  L.boxBusy = false;
}
// ----- Competitive Legacy opens a chapter at a time, starting from plain cribbage -----
// Game 1 begins as plain cribbage. Chapter 1 opens once everyone has dealt, and chapters 2 to 4 open with games 2 to 4,
// so nothing changes in the middle of a round. Coins always come first and talents second; the rest is shuffled for
// each campaign, with suits never later than the things that use them.
const LEG_FEATS = ['coins', 'auction', 'starter', 'draft', 'missions', 'suits', 'powers', 'sig', 'boxes', 'twists'];
const LEG_RIDERS = ['auction', 'starter', 'missions']; // arrive with a bigger thing and are not named in the chapter's title
export const LEG_CHAPTERS = 4;
function legNewPlan() {
  for (;;) {
    const rest = shuffle(['suits', 'powers', 'sig', 'boxes', 'twists']);
    const plan = [['coins', 'auction', 'starter'], ['draft', 'missions', rest[0]], rest.slice(1, 3), rest.slice(3, 5)], at = (f) => plan.findIndex((c) => c.includes(f));
    if (at('suits') > at('powers') || at('suits') > at('sig') || at('boxes') > 2) continue; // boxes need time to open before the finale
    for (const c of plan) c.sort((a, b) => (b === 'suits') - (a === 'suits'));
    return plan;
  }
}
const legChapOf = (s, f) => s.leg.plan.findIndex((c) => c.includes(f)) + 1 || 99; // the chapter it arrives in
const legChapTitle = (feats) => { const a = feats.filter((f) => !LEG_RIDERS.includes(f)).map((f) => LEG_NEW[f][0]); return a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]; };
const legChapWhen = (i) => (i === 0 ? 'Opens in game 1, once everyone has dealt' : `Opens with game ${i + 1}`);
const LEG_COOP_HAS = { suits: 1, powers: 1, missions: 1, sig: 1, boxes: 1, twists: 1 };
const SR_COST = 2, PURSE = 3;
const LEG_NEW = {
  coins: ['Coins', 'Pegging now pays coins. Only the show scores points, and the most points wins the game. Coins left after a game are spent in the shop.'],
  auction: ['The redraw auction', 'After each deal everyone bids coins in secret. The one highest bidder pays and may swap any of their cards for new ones. If the top bids tie, nobody pays or swaps.'],
  starter: ['Dealer’s choice', `The dealer may pay ${SR_COST} coins to turn a new starter, once a hand.`],
  draft: ['Talents', 'After each round, buy one talent from the row: a scoring rule of your own that pays points at the show. A talent is yours for the campaign.\nYou hold four. After that a new one costs double and replaces one you have.\nWhoever completed the most missions that round picks first, then last place.'],
  missions: ['Missions', 'Each hand has a mission, shown before the discard.'],
  suits: ['Suits', 'Every player now owns a suit, and its cards are marked with their colour.\nWhenever another player plays a card of your suit, you collect a toll of 1 coin.'],
  powers: ['Suit powers', 'Every suit is now a faction with a power. It pays points at the show and does something in pegging. The shop can train it.'],
  sig: ['Signature cards', `The five of your suit is now your signature card. Choose its ability, which works every time you play it. After three uses it evolves.\nA rival who scores ${SIG_CAP_MIN} or more in one play with your five captures it for ${SIG_CAP} coins. It then does nothing until you play it again or the game ends.`],
  boxes: ['The sealed boxes', 'Five sealed boxes wait on the table. You can see what opens each one, not what is inside. Any still sealed open when the final game begins.'],
  twists: ['Twists', 'From the second round of a game, each round has a twist, chosen by the player in last place. After each game, that player also changes a rule for the rest of the campaign.'],
};
export const LEG_ABIL = {
  double: ['Gambler', 'Triples the coins if the play scores (four times once evolved). Nothing if it does not.'],
  rob: ['Robber', 'Steals 2 coins from the richest rival (3 once evolved).'],
  bank: ['Banker', 'Pays 3 coins (5 once evolved).'],
};
const legComp = (s) => s.leg.kind === 'comp';
export const legHas = (s, f) => (legComp(s) ? s.leg.chap >= legChapOf(s, f) : !!LEG_COOP_HAS[f]);
const legCoinsOn = (s) => !!s.leg && legComp(s) && legHas(s, 'coins');
function legCoin(s, pi, pts, why, parts = null) {
  const p = s.players[pi];
  if (pts > 0 && s.leg.event && s.leg.event.key === 'boom') pts *= 2;
  if (pts > 0 && legBurden(s, pi, 'debt') && s.leg.burden.left > 0) { const t = Math.min(pts, s.leg.burden.left); s.leg.burden.left -= t; pts -= t; log(s, `${p.name} forfeits ${t} coin${t === 1 ? '' : 's'} to the Debt.`); if (!pts) return; }
  p.coins = Math.max(0, (p.coins || 0) + pts); if (p.coins >= 30) legTrophy(s, pi, 'moneybags');
  log(s, `${p.name} ${pts > 0 ? '+' : ''}${pts} coin${Math.abs(pts) === 1 ? '' : 's'} (${why})`);
  pop(s, pi, pts, why, true, parts);
}
const legRichest = (s, pi) => { const max = Math.max(...s.players.map((p, i) => (i === pi ? -1 : p.coins || 0))); return max > 0 ? s.players.findIndex((p, i) => i !== pi && (p.coins || 0) === max) : -1; };
// A chapter opens: its new things are announced together, once.
function legOpenChapter(s) {
  const L = s.leg, n = s.players.length, co = false, feats = L.plan[L.chap], no = ++L.chap, lines = [];
  for (const f of feats) {
    const extra = f === 'suits' ? s.players.map((p, i) => `${p.name} owns ${legSuitsText(s, i)}.`).join('\n') : '';
    // Everyone sees what everyone can do. With two players each picks a power next, and the picks are announced together.
    const pows = f !== 'powers' ? '' : n === 2 ? 'Each player now picks one of their two suits as their power suit.' : s.players.flatMap((p, i) => legSuitsOf(s, i).filter((su) => L.pw[su]).map((su) => `${p.name} has the ${LEG_POWERS[su][0]} ${SUIT_SYM[su]}: ${LEG_POWERS[su][1](L.pw[su], co)}`)).join('\n');
    legBook(s, `Chapter ${no}: ${LEG_NEW[f][0]}. ${LEG_NEW[f][1].replace(/\n/g, ' ')}${extra ? ' ' + extra.replace(/\n/g, ' ') : ''}`);
    lines.push(`${LEG_NEW[f][0].toUpperCase()}\n${LEG_NEW[f][1]}${extra ? '\n' + extra : ''}${pows ? '\n' + pows : ''}`);
  }
  pushFx(s, 'chapter', `Chapter ${no}: ${legChapTitle(feats)}`, lines.join('\n\n'));
  if (feats.includes('powers') && n === 2) for (let i = 0; i < n; i++) legQueue(s, i, legPowerSet(s, i, co));
  if (feats.includes('sig')) for (let i = 0; i < n; i++) legQueue(s, i, { type: 'sig' });
}
const legPowerSet = (s, i, co) => ({ type: 'power', title: 'Choose which of your two suits is your power suit', opts: legSuitsOf(s, i).map((su) => ({ k: 'power', suit: su, name: LEG_POWERS[su][0], desc: LEG_POWERS[su][1](1, co) })) });
const legAbSet = (card) => ({ type: 'ab', title: 'Choose an ability for your signature card', card, opts: Object.keys(LEG_ABIL).map((ab) => ({ k: 'ab', ab, card, name: LEG_ABIL[ab][0], desc: LEG_ABIL[ab][1] })) });

// The redraw auction: one secret bid each after the deal. The single highest bidder pays and swaps cards.
function legBotBid(s, i) {
  const p = s.players[i], c = p.coins || 0; if (!c) return 0;
  const good = legScoringCards(p.hand, null).length;
  return good <= 2 ? Math.min(c, 1 + rnd(Math.max(3, Math.ceil(c / 2)))) : rnd(4) === 0 ? 1 : 0; // richer bots bid more for a bad hand
}
function legAuctionStart(s) {
  if (!legOn(s) || !legComp(s) || !legHas(s, 'auction') || s.leg.aucDone === s.handNo) return false;
  const L = s.leg; L.aucDone = s.handNo; L.aucLast = null;
  if (!s.players.some((p) => (p.coins || 0) > 0)) return false;
  L.auc = { stage: 'bid', bids: {}, winner: null };
  s.players.forEach((p, i) => { if (legBurden(s, i, 'nobid') || !(p.coins > 0)) L.auc.bids[i] = 0; else if (p.bot) L.auc.bids[i] = legBotBid(s, i); });
  return !legAucResolve(s);
}
function legAucResolve(s) {
  const L = s.leg, A = L.auc, n = s.players.length;
  if (!A) return true;
  if (A.stage !== 'bid' || Object.keys(A.bids).length < n) return false;
  const top = Math.max(...Object.values(A.bids)), who = Object.keys(A.bids).map(Number).filter((i) => A.bids[i] === top);
  const line = s.players.map((p, i) => `${p.name} ${A.bids[i]}`).join(', ');
  if (top === 0 || who.length > 1) {
    L.aucLast = `Bids: ${line}. ${top === 0 ? 'Nobody bid' : 'The top bids tied'}, so nobody redraws.`;
    log(s, 'Redraw auction. ' + L.aucLast); pushToast(s, '🔨', top === 0 ? 'Redraw auction: nobody bid' : 'Redraw auction: the top bids tied, nobody redraws'); L.auc = null; return true;
  }
  const w = who[0]; s.players[w].coins -= top; legRecAdd(s, 'spent', w, top); A.winner = w; A.stage = 'redraw';
  L.aucLast = `Bids: ${line}. ${s.players[w].name} pays ${top} and may redraw.`;
  log(s, 'Redraw auction. ' + L.aucLast); pushToast(s, '🔨', `${s.players[w].name} wins the redraw for ${top} coin${top === 1 ? '' : 's'}`);
  if (s.players[w].bot) { const p = s.players[w], keep = legScoringCards(p.hand, null); legRedraw(s, w, p.hand.filter((c) => !keep.includes(c))); return true; }
  return false;
}
function legRedraw(s, pi, cards) {
  const p = s.players[pi], out = [...new Set(Array.isArray(cards) ? cards : [])].filter((c) => p.hand.includes(c) && c !== p.blind).slice(0, Math.max(0, s.deck.length - 8));
  for (const c of out) p.hand.splice(p.hand.indexOf(c), 1); // one copy each: a second deck can deal the same card twice
  for (let k = 0; k < out.length; k++) p.hand.push(s.deck.shift());
  s.leg.aucLast += ` ${p.name} swapped ${out.length} card${out.length === 1 ? '' : 's'}.`;
  log(s, `${p.name} redraws ${out.length} card${out.length === 1 ? '' : 's'}.`); pushToast(s, '🔄', `${p.name} redraws ${out.length} card${out.length === 1 ? '' : 's'}`);
  s.leg.auc = null;
}
const legAucEnd = (s) => { s.phase = 'discard'; preDiscard(s); };
export function applyLegBid(s, pi, n) {
  useGame(s);
  const A = s.leg && s.leg.auc;
  if (s.phase !== 'legauc' || !A || A.stage !== 'bid') return 'No auction is open.';
  if (pi in A.bids) return 'You have already bid.';
  n = Math.floor(Number(n));
  if (!(n >= 0) || n > (s.players[pi].coins || 0)) return 'Bid between 0 and the coins you have.';
  A.bids[pi] = n;
  if (legAucResolve(s)) legAucEnd(s);
  return null;
}
export function applyRedraw(s, pi, cards) {
  useGame(s);
  const A = s.leg && s.leg.auc;
  if (s.phase !== 'legauc' || !A || A.stage !== 'redraw' || A.winner !== pi) return 'You did not win the redraw.';
  legRedraw(s, pi, cards); legAucEnd(s);
  return null;
}
// Two-faced cards: before discarding, a player may flip their whole hand, so every two-faced card they hold uses
// its second value for this hand's pegging and show. Cards keep the way up they were given when they leave the hand.
const legTwoFaced = (s, pi) => s.players[pi].hand.filter((c) => s.leg.alt[c]);
const legCanFlip = (s, pi) => !!s.leg && s.phase === 'discard' && pi >= 0 && !s.players[pi].discarded && legTwoFaced(s, pi).length > 0;
function legSetFlip(s, pi, on) {
  const L = s.leg; L.flipBy[pi] = on;
  for (const c of legTwoFaced(s, pi)) { if (on) L.face[c] = L.alt[c]; else delete L.face[c]; }
}
export function applyFlip(s, pi) {
  useGame(s);
  if (!legCanFlip(s, pi)) return 'You can only flip a hand that holds a two-faced card, before you discard.';
  legSetFlip(s, pi, !s.leg.flipBy[pi]);
  log(s, `${s.players[pi].name} ${s.leg.flipBy[pi] ? 'flips their hand' : 'turns their hand back'}.`);
  return null;
}
// A bot flips when its hand scores more that way.
function legBotFlips(s) {
  s.players.forEach((p, i) => {
    if (!p.bot || !legCanFlip(s, i)) return;
    const a = legScoringCards(p.hand, null).length; legSetFlip(s, i, true); const b = legScoringCards(p.hand, null).length;
    if (b <= a) legSetFlip(s, i, false); else log(s, `${p.name} flips their hand.`);
  });
}
const legSrCost = (s) => (s.leg.flags.hourglass || legBoon(s, s.dealer, 'freecut') ? 0 : SR_COST);
// Dealer's choice: pay to turn a new starter before pegging begins.
function legStarterHold(s) {
  if (!legOn(s) || !legComp(s) || !legHas(s, 'starter')) return false;
  const L = s.leg; if (L.srDone === s.handNo) return false; L.srDone = s.handNo;
  const p = s.players[s.dealer];
  if (!s.starter || (p.coins || 0) < legSrCost(s) || s.deck.length < 4) return false;
  if (p.bot) { if (legScoringCards(p.hand, s.starter).length <= legScoringCards(p.hand, null).length && rnd(5) < 3) legStarterRedraw(s); return false; }
  L.sr = { p: s.dealer }; s.phase = 'legstart';
  return true;
}
function legStarterRedraw(s) {
  const p = s.players[s.dealer], old = s.starter;
  const cost = legSrCost(s);
  p.coins -= cost; s.starter = s.deck.shift();
  log(s, `${p.name} pays ${cost} coins: the starter ${cardName(old)} is replaced by the ${cardName(s.starter)}.`); pushToast(s, '🔄', `${p.name} pays ${cost} coins for a new starter: ${cardName(s.starter)}`);
}
export function applyStarter(s, pi, yes) {
  useGame(s);
  const L = s.leg;
  if (s.phase !== 'legstart' || !L || !L.sr || L.sr.p !== pi) return 'That is the dealer’s choice.';
  if (yes) legStarterRedraw(s);
  L.sr = null; startPeg(s);
  return null;
}
const legPhasePending = (s) => { const L = s.leg; if (s.phase === 'legstart') return L.sr ? [L.sr.p] : []; const A = L.auc; if (!A) return []; return A.stage === 'bid' ? s.players.map((_, i) => i).filter((i) => !(i in A.bids)) : [A.winner]; };
// A seat that has become a bot (its player left) must not hold the table up.
export function legBotAct(s, pi) {
  useGame(s);
  if (!s.leg) return false;
  if (s.phase === 'legauc') return applyLegBid(s, pi, 0) === null || applyRedraw(s, pi, []) === null;
  if (s.phase === 'legstart') return applyStarter(s, pi, false) === null;
  if (legPending(s).includes(pi)) { legForce(s, pi); return true; }
  return false;
}
// The draft: one shared row, last place first.
// What a talent looks at. `kept` is the cards held, and `crib` the crib if it has been scored.
function legTalentView(s, pi, kept, starter, guess = false) {
  const real = kept.filter((c) => RCH.includes(c[0]) && SUIT_SYM[c[1]]), r = real.map(rankOf), all = real.concat(starter && RCH.includes(starter[0]) && SUIT_SYM[starter[1]] ? [starter] : []);
  const have = Array(16).fill(0); all.forEach((c) => have[rankOf(c)]++);
  let runs = 0, len = 0, ways = 1; for (let v = 1; v <= 14; v++) { if (have[v]) { len++; ways *= have[v]; } else { if (len >= 3) runs += ways; len = 0; ways = 1; } }
  const o = { crib: false, fivePlus: false, trump: false }, plain = guess ? 0 : core(real, null, o).total, sh = s.show, cribOn = !guess && sh && sh.crib;
  // Pass the Crib: your crib is the one passed to you, and the crib you made is the other player's.
  const pc = cribOn && s.cfg.mods.passcrib, spd = (i) => (sh.hands.find((h) => h.p === i) || {}).speedScore || 0;
  const own = real.filter((c) => legOwns(s, pi, c)).length;
  return {
    r, s: real.map((c) => c[1]), n: real.length, runs, pairs: legPairs(real, starter).length, fifteens: legFifteens(real, starter).length, plain,
    total: guess ? core(real, null, o).total : ((sh && sh.hands.find((h) => h.p === pi)) || { total: 0 }).total,
    own, rival: real.filter((c) => { const w = legOwnerOf(s, c); return w !== null && w !== pi; }).length, coins: s.players[pi].coins || 0, players: s.players.length,
    cribMine: pc ? true : cribOn ? (sh.crib.owner != null ? sh.crib.owner : s.dealer) === pi : false, cribTotal: pc ? spd(pi) : cribOn ? sh.crib.total : 99, gave: pc ? spd((pi + 1) % s.players.length) : null, guess,
  };
}
const legTalentPay = (s, pi, key, x) => { const v = TALENTS[key][2](x); return v ? v + (s.leg.sharp[pi][key] ? SHARP : 0) : 0; }; // a sharpened talent pays more
const legTalentPts = (s, pi, kept, list) => { if (!list.length) return 0; const x = legTalentView(s, pi, kept, null, true); return list.reduce((a, k) => a + legTalentPay(s, pi, k, x), 0); };
// Sample deals for judging talents. Every four cards that could be kept are scored once, with what each talent would
// add, so comparing many sets of talents afterwards is only adding up.
export function legDeals(s, pi, n = 40) {
  const size = s.players.length === 2 ? 6 : 5, keys = Object.keys(TALENTS);
  return Array.from({ length: n }, () => combos(shuffle(REAL.slice()).slice(0, size), 4).map((k) => { const x = legTalentView(s, pi, k, null, true); return { base: x.total, add: Object.fromEntries(keys.map((key) => [key, legTalentPay(s, pi, key, x)])) }; }));
}
export const legTalentWorth = (list, deals) => deals.reduce((a, d) => a + Math.max(...d.map((k) => list.reduce((v, key) => v + k.add[key], k.base))), 0) / deals.length;
const legTalentKinds = (s) => Object.keys(TALENTS).filter((k) => (!TALENTS[k][3] || legHas(s, TALENTS[k][3])) && !s.leg.talents.some((t) => t.includes(k))); // nobody else has it: a talent belongs to one player
// At the end of a round: a talent each and one over. Half the time the purse takes the place of one.
function legDraftOpen(s) {
  const L = s.leg, n = s.players.length;
  const row = shuffle(legTalentKinds(s)).slice(0, n + 1).map((key) => ({ k: 'talent', key }));
  if (rnd(2) === 0) row[row.length < n + 1 ? row.length : 0] = { k: 'purse', n: PURSE };
  const order = s.players.map((_, i) => i).sort((a, b) => (L.missions[b] || 0) - (L.missions[a] || 0) || s.players[a].score - s.players[b].score || (s.players[a].coins || 0) - (s.players[b].coins || 0) || a - b);
  order.sort((a, b) => (legBoon(s, b, 'firstpick') ? 1 : 0) - (legBoon(s, a, 'firstpick') ? 1 : 0)); // a stable sort: boon holders move to the front, in the order they had
  if (L.burden && L.burden.key === 'lastpick') { const i = order.indexOf(L.burden.p); if (i >= 0) order.push(order.splice(i, 1)[0]); }
  L.draft = { row: shuffle(row).map((o) => ({ ...o, by: null })), order, turn: 0 }; L.missions = {};
  legDraftBots(s);
}
const legDraftTurn = (s) => { const D = s.leg.draft; return D && D.turn < D.order.length ? D.order[D.turn] : -1; };
const legTalFull = (s, pi) => pi >= 0 && s.leg.talents[pi].length >= s.leg.slots[pi];
// A talent costs more each game and with more players. Replacing one you hold costs double: a build is meant to last.
export const legDraftCost = (s, o, pi = -1) => (o.k === 'purse' ? 0 : Math.ceil(Math.min(4, 1 + (s.leg.camp ? s.leg.camp.game : 3)) * (s.players.length - 1) * (legTalFull(s, pi) ? 2 : 1) * (pi >= 0 && s.leg.known && s.leg.known[pi] && s.leg.known[pi].includes(o.key) ? 0.5 : 1))); // a talent you held before the Collapse costs half to learn again
const legDraftCan = (s, pi, o) => !!o && o.by === null && (s.players[pi].coins || 0) >= legDraftCost(s, o, pi);
// Taking a talent. A full hand of talents must give one up: `drop` says which.
function legTakeTalent(s, pi, key, drop) {
  const L = s.leg, T = L.talents[pi], p = s.players[pi], name = TALENTS[key][0];
  if (T.length < L.slots[pi]) { T.push(key); legChange(s, `${p.name} learns ${name}: ${TALENTS[key][1](s.players.length)}`); if (T.length >= TALENT_SLOTS) legTrophy(s, pi, 'collector'); return null; }
  if (!T.includes(drop)) return 'Choose a talent to give up.';
  T.splice(T.indexOf(drop), 1, key); delete L.sharp[pi][drop];
  legChange(s, `${p.name} swaps ${TALENTS[drop][0]} for ${name}: ${TALENTS[key][1](s.players.length)}`); return null;
}
// The best use of a talent for a bot: what it adds a hand, and which one it would replace.
function legBotTalent(s, pi, key, deals) {
  const T = s.leg.talents[pi], now = legTalentWorth(T, deals);
  if (T.length < s.leg.slots[pi]) return { gain: legTalentWorth(T.concat(key), deals) - now, drop: null };
  return T.map((d) => ({ drop: d, gain: legTalentWorth(T.filter((x) => x !== d).concat(key), deals) - now })).sort((a, b) => b.gain - a.gain)[0];
}
export function legBotDraft(s, pi) {
  const D = s.leg.draft, deals = legDeals(s, pi); let best = { idx: -1, v: legTalFull(s, pi) ? 0.9 : 0.35, drop: null }; // a swap has to be clearly better
  D.row.forEach((o, idx) => {
    if (!legDraftCan(s, pi, o)) return;
    const t = o.k === 'purse' ? { gain: 0.06 * s.players.reduce((a, p, j) => a + (j === pi ? 0 : Math.min(PURSE, p.coins || 0)), 0) + 0.3, drop: null } : legBotTalent(s, pi, o.key, deals), v = t.gain + rnd(100) / 1000;
    if (v > best.v) best = { idx, v, drop: t.drop };
  });
  return best;
}
function legDraftTake(s, pi, idx, drop = null) {
  const L = s.leg, D = L.draft, o = D && D.row[idx], p = s.players[pi];
  if (!D || legDraftTurn(s) !== pi) return 'It is not your pick.';
  if (idx !== -1) {
    if (!o || o.by !== null) return 'That has been taken.';
    if ((p.coins || 0) < legDraftCost(s, o, pi)) return `That costs ${legDraftCost(s, o, pi)} coins.`;
    if (o.k === 'purse') {
      // The purse is filled by the other players; Guardians can block some of it.
      const from = [];
      s.players.forEach((q, j) => { const want = j === pi ? 0 : Math.min(PURSE, q.coins || 0), got = want ? legShield(s, j, want) : 0; if (got > 0) { q.coins -= got; p.coins += got; from.push(`${got} from ${q.name}`); } });
      legChange(s, `${p.name} takes the purse: ${from.length ? from.join(', ') : 'nobody had any coins'}.`);
    } else { const cost = legDraftCost(s, o, pi), err = legTakeTalent(s, pi, o.key, drop); if (err) return err; p.coins -= cost; }
    o.by = pi;
  } else log(s, `${p.name} passes in the draft.`);
  D.turn++;
  return null;
}
function legDraftBots(s) {
  const D = s.leg.draft;
  while (D && legDraftTurn(s) >= 0 && s.players[legDraftTurn(s)].bot) { const i = legDraftTurn(s), b = legBotDraft(s, i); legDraftTake(s, i, b.idx, b.drop); }
}
// Make a waiting player's choices for them: the first offer, or the bot's pick in the draft.
function legForce(s, pi) {
  const L = s.leg; let guard = 0;
  while (legPending(s).includes(pi) && guard++ < 20) {
    if (L.pick && L.pick.q[pi] && L.pick.q[pi].length) applyLegacy(s, pi, 0, true);
    else if (L.shop && !L.shop.done[pi]) { legShopDone(s, pi); legReveal(s); }
    else if (legDraftTurn(s) === pi) { const b = legBotDraft(s, pi); legDraftTake(s, pi, b.idx, b.drop); legDraftBots(s); legBoxCheck(s); legReveal(s); }
    else break;
  }
}
// A signature card is played by the owner of its suit (competitive): ability, stars, evolution, winning it back.
function legSigPlay(s, pi, card, sg, pts) {
  const L = s.leg, p = s.players[pi];
  if (sg.captured) { sg.captured = false; legBook(s, `${p.name} plays ${sg.name} and wins it back from capture.`); pop(s, pi, 0, `wins back ${sg.name}`); return; }
  const ev = (sg.stars || 0) >= 3, ab = sg.ab || 'bank';
  if (ab === 'double') { const sum = pts.reduce((a, x) => a + x[1], 0); if (sum <= 0) return; pts.push([`♛ ${LEG_ABIL[ab][0]}`, ev ? sum * 3 : sum * 2]); }
  else if (ab === 'rob') { const v = legRichest(s, pi), take = v >= 0 ? Math.min(ev ? 3 : 2, s.players[v].coins) : 0, got = take ? legShield(s, v, take) : 0; if (got <= 0) return; s.players[v].coins -= got; pop(s, v, -got, 'stolen by the Robber', true); legRecAdd(s, 'stolen', v, got); pts.push([`♛ ${LEG_ABIL[ab][0]}`, got]); }
  else pts.push([`♛ ${LEG_ABIL[ab][0]}`, ev ? 5 : 3]);
  sg.stars = (sg.stars || 0) + 1;
  if (sg.stars === 3) { legBook(s, `${sg.name} earns its third star and evolves.`); pop(s, pi, 0, `${sg.name} evolves: stronger from now on`); }
}

// Events that switch an existing variant on for one hand.
const LEG_EVENT_MODS = { passleft: 'pass', hothands: 'hothands', countdown: 'countdown', roulette: 'roulette', rockcrib: 'rockcrib', mystery: 'mystery', poison: 'poison', gamble: 'double', passcrib: 'passcrib' };
const LEG_EVENT_MODES = { smallhand: 'five', bighand: 'seven' };
// A variant can be switched on mid-campaign only if it is off and would not knock out anything already in force.
function legCanMod(s, key) {
  if (s.cfg.mods[key]) return false;
  const t = cleanCfg({ ...s.cfg, mods: { ...s.cfg.mods, [key]: true } });
  return !!t.mods[key] && MOD_KEYS.every((k) => k === key || !!t.mods[k] === !!s.cfg.mods[k]);
}
function legCanMode(s, mode) {
  if (s.cfg.mode !== 'standard') return false;
  const t = cleanCfg({ ...s.cfg, mode });
  return MOD_KEYS.every((k) => !!t.mods[k] === !!s.cfg.mods[k]);
}
// The winner of a campaign game carries a burden through the next one, chosen by the player who came last.
const LEG_BURDENS = {
  debt: ['Debt', 'The first 4 coins they earn this game are forfeited.', 'coins'],
  nobid: ['Gagged', 'They cannot bid in the redraw auction this game.', 'auction'],
  lastpick: ['Back of the Queue', 'They pick last in every draft this game.', 'draft'],
  nopower: ['Disarmed', 'Their suit power is switched off for the first lap of this game.', 'powers'],
  doubletoll: ['Toll Road', 'They pay a toll of 2 coins, not 1, whenever they play another player’s card this game.', 'suits'],
};
const legBurden = (s, pi, key) => { const b = s.leg.burden; return !!b && b.p === pi && b.key === key; };
function legBurdenOffer(s) {
  const L = s.leg, pv = L.camp && L.camp.prev;
  if (!legComp(s) || s.handNo !== 1 || !pv || !pv.winners || pv.winners.length !== 1) return;
  const w = pv.winners[0], n = s.players.length, min = Math.min(...pv.scores.filter((_, i) => i !== w));
  const who = pv.scores.findIndex((x, i) => i !== w && x === min);
  const keys = shuffle(Object.keys(LEG_BURDENS).filter((k) => legHas(s, LEG_BURDENS[k][2]))).slice(0, 3);
  if (who < 0 || who >= n || !keys.length) return;
  legQueue(s, who, { type: 'burden', title: `${s.players[w].name} won the last game: choose their burden for this one`, opts: keys.map((key) => ({ k: 'burden', key, target: w, name: LEG_BURDENS[key][0], desc: LEG_BURDENS[key][1] })) });
}
// Placing in the last game: the runner-up takes coins, and everyone further back chooses a boon for this one.
const RUNNER_UP = 3;
const LEG_BOONS = {
  headstart: ['Head Start', 'Start this game 4 points up.', 'coins'],
  windfall: ['Windfall', 'Take 6 coins now.', 'coins'],
  firstpick: ['Front of the Queue', 'You pick first in every draft this game.', 'draft'],
  freecut: ['Dealer’s Friend', 'Your dealer’s choice is free this game.', 'starter'],
};
const legBoon = (s, pi, key) => !!(s.leg.boons && s.leg.boons[pi] === key);
function legBoonOffer(s) {
  const L = s.leg, pv = L.camp && L.camp.prev, n = s.players.length;
  if (!legComp(s) || s.handNo !== 1 || !pv || !pv.winners || !pv.scores || pv.scores.length !== n) return;
  const rest = pv.scores.map((_, i) => i).filter((i) => !pv.winners.includes(i)).sort((a, b) => pv.scores[b] - pv.scores[a] || a - b);
  if (rest.length >= 2 && legHas(s, 'coins')) { const r = rest.shift(); legCoin(s, r, RUNNER_UP, 'runner-up in the last game'); legBook(s, `${s.players[r].name} was the runner-up in the last game and takes ${RUNNER_UP} coins.`); }
  for (const i of rest) {
    const keys = shuffle(Object.keys(LEG_BOONS).filter((k) => legHas(s, LEG_BOONS[k][2]))).slice(0, 3);
    if (keys.length) legQueue(s, i, { type: 'boon', title: 'You finished behind in the last game: choose a boon for this one', opts: keys.map((key) => ({ k: 'boon', key, name: LEG_BOONS[key][0], desc: LEG_BOONS[key][1] })) });
  }
}
const LEG_PICKS = {
  train: 'Train your suit: its power permanently goes up a level.',
  boost: 'Boost: whenever another player plays this card, its suit’s owner pegs 1 (2 if boosted twice).',
  recruit: 'Recruit: this card permanently joins your suit.',
  wild: 'Turn wild: both cards permanently count as every player’s own suit, so their owners lose the edge.',
  tear: 'Tear up: this card is removed from every future deal.',
};
const MAX_TORN = 6, BOOST_CAP = 4, SUITS4 = ['S', 'H', 'D', 'C'];
const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const cardName = (c) => (c[0] === 'T' ? '10' : c[0]) + (SUIT_SYM[c[1]] || '');
// The shop: between the games of a competitive campaign everyone spends what they have left. All players see the same
// shelf, and buy at the same time. Prices rise with the table size and each game, as coins do. Coins not spent go with them into the next game.
const LEG_SHOP = {
  sharpen: ['Sharpen a talent', 6, `One of your talents pays ${SHARP} more each time it pays, permanently.`, 'draft'],
  slot: ['Broad mind', 9, 'Hold one more talent, permanently.', 'draft'],
  train: ['Train your suit', 5, '', 'powers'],
  recruit: ['Recruit', 4, 'They join your suit permanently.', 'suits'],
  star: ['Polish', 4, 'Your signature card gains a star permanently. It evolves at three.', 'sig'],
};
const legSharpable = (s, pi) => s.leg.talents[pi].filter((k) => !s.leg.sharp[pi][k]);
const legOwnSig = (s, pi) => Object.keys(s.leg.sig).find((c) => legOwnerOf(s, c) === pi && (s.leg.sig[c].stars || 0) < 3);
const legTrainSuit = (s, pi) => SUITS4.find((x) => legPower(s, pi, x) && s.leg.pw[x] < s.leg.maxLvl);
function legShopOpen(s) {
  const L = s.leg, n = s.players.length;
  if (!legComp(s) || !L.camp || L.camp.game < 2 || !s.players.some((p) => p.coins > 0)) return;
  // Everything on the shelf lasts for the campaign. All of it is always for sale once its chapter has opened.
  const kinds = Object.keys(LEG_SHOP).filter((k) => legHas(s, LEG_SHOP[k][3])), used = new Set(), items = {};
  if (!kinds.length) return;
  const deck = shuffle(legCards(s).filter((c) => !L.torn.includes(c) && !L.sig[c] && legSuit(s, c) !== 'W' && (c[0] !== '5' || legHas(s, 'sig'))));
  s.players.forEach((_, i) => {
    const mine = (c) => legOwnerOf(s, c) === i;
    const take = (k, ok) => { const a = []; for (const c of deck) if (a.length < k && !used.has(c) && ok(c, a)) { a.push(c); used.add(c); } return a; };
    items[i] = kinds.map((k) => ({ k, cards: k === 'recruit' ? take(3, (c) => !mine(c)) : [], cost: LEG_SHOP[k][1] + (n - 2) * 3 + (L.camp.game - 2) * (n - 1), got: false }));
  });
  L.shop = { items, done: {} };
  s.players.forEach((p, i) => { if (p.bot) {
      const worth = { slot: legTalFull(s, i) ? 3 : 0.5, sharpen: 5, train: 5, recruit: 2, star: 1.5 };
      for (const o of items[i].slice().sort((a, b) => worth[b.k] - worth[a.k])) { if (!legShopNo(s, i, o)) legBuy(s, i, items[i].indexOf(o), o.k === 'sharpen' ? legBotSharpen(s, i) : null); }
      legShopDone(s, i);
    } else if (!(p.coins > 0)) legShopDone(s, i); });
}
// The talent a bot sharpens: the one that pays most often in sample deals.
function legBotSharpen(s, pi) {
  const deals = legDeals(s, pi, 24), T = legSharpable(s, pi), all = s.leg.talents[pi];
  const hits = Object.fromEntries(T.map((k) => [k, 0]));
  for (const d of deals) { const best = d.reduce((a, k) => { const v = all.reduce((x, key) => x + k.add[key], k.base); return v > a.v ? { v, k } : a; }, { v: -1, k: null }).k; for (const k of T) if (best.add[k]) hits[k]++; }
  return T.sort((a, b) => hits[b] - hits[a])[0] || null;
}
// Why a player cannot buy something, or an empty string.
function legShopNo(s, pi, o) {
  if (o.got) return 'Bought.';
  if (o.k === 'train' && !legTrainSuit(s, pi)) return 'Your suit has nothing to train.';
  if (o.k === 'star' && !legOwnSig(s, pi)) return 'You have no signature card to improve.';
  if (o.k === 'recruit' && !o.cards.length) return 'No card is available.';
  if (o.k === 'sharpen' && !legSharpable(s, pi).length) return s.leg.talents[pi].length ? 'Every talent you hold is sharpened.' : 'You have no talent yet.';
  if (o.k === 'slot' && s.leg.slots[pi] > TALENT_SLOTS + 1) return 'You cannot hold any more.';
  return s.players[pi].coins < o.cost ? 'Not enough coins.' : '';
}
function legBuy(s, pi, idx, drop = null) {
  const L = s.leg, S = L.shop, p = s.players[pi], o = S && S.items[pi] && S.items[pi][idx];
  if (!o || S.done[pi]) return 'The shop is closed.';
  const no = legShopNo(s, pi, o); if (no) return no;
  if (o.k === 'sharpen' && !legSharpable(s, pi).includes(drop)) return 'Choose a talent to sharpen.';
  p.coins -= o.cost; o.got = true;
  if (o.k === 'recruit') for (const card of o.cards) legApply(s, pi, { k: 'recruit', card });
  else if (o.k === 'sharpen') { L.sharp[pi][drop] = 1; legChange(s, `${p.name} sharpens ${TALENTS[drop][0]}: it now pays ${SHARP} more.`); }
  else if (o.k === 'slot') { L.slots[pi]++; legChange(s, `${p.name} can now hold ${L.slots[pi]} talents.`); }
  else if (o.k === 'train') legApply(s, pi, { k: 'train', suit: legTrainSuit(s, pi) });
  else if (o.k === 'star') { const c = legOwnSig(s, pi), sg = L.sig[c]; sg.stars = (sg.stars || 0) + 1; legChange(s, `${p.name} polishes the ${cardName(c)}${sg.stars >= 3 ? ', and it evolves' : ''}.`); }
  return null;
}
function legShopDone(s, pi) {
  const S = s.leg.shop; if (!S) return 'The shop is closed.';
  S.done[pi] = true;
  if (s.players.every((_, i) => S.done[i])) s.leg.shop = null;
  return null;
}
export function applyShop(s, pi, msg) {
  useGame(s);
  if (!legOn(s) || !s.leg.shop) return 'The shop is closed.';
  const err = 'buy' in msg ? legBuy(s, pi, msg.buy | 0, msg.drop) : legShopDone(s, pi);
  if (!err) { legBoxCheck(s); legReveal(s); }
  return err;
}
function legInit(s, carry) {
  const n = s.players.length, so = {}, c = carry && carry.suitOwner ? carry : null;
  if (n === 2) { const r = rnd(2); so.H = r; so.D = r; so.S = 1 - r; so.C = 1 - r; }
  else shuffle(SUITS4.slice()).forEach((su, i) => { if (i < n) so[su] = i; });
  s.leg = {
    kind: s.cfg.legacy.kind, total: s.cfg.legacy.laps * n, suitOwner: so, conv: {}, boost: {}, torn: [], rules: [], flags: {}, scars: [], hist: [], book: [],
    mission: null, done: {}, event: null, revDone: false, pegB: {}, inc: {}, notes: [], pick: null, camp: carry && carry.camp ? carry.camp : null,
    pw: {}, sig: {}, setup: false, pwUse: {}, shield: {}, boxes: null, maxLvl: 3, heir: null, changes: [],
    chap: carry && carry.camp ? (c ? c.chap || 0 : 0) : LEG_CHAPTERS, plan: c && c.plan ? c.plan.map((x) => x.slice()) : legNewPlan(), draft: null, auc: null, sr: null, inShow: false, aucLast: null, lastSig: {},
    alt: c && c.alt ? { ...c.alt } : {}, face: {}, flipBy: {},
    rec: c && c.rec ? JSON.parse(JSON.stringify(c.rec)) : null,
    reset: c && c.reset ? { ...c.reset } : null, claim: c && c.claim ? { ...c.claim } : {}, resetDone: !!(c && c.resetDone),
    trophies: c && c.trophies ? JSON.parse(JSON.stringify(c.trophies)) : {}, mGame: {},
    colDone: !!(c && c.colDone), col: c && c.col ? JSON.parse(JSON.stringify(c.col)) : null, deck: c && c.deck ? c.deck.slice() : null, known: c && c.known ? c.known.map((x) => x.slice()) : null,
  };
  s.players.forEach((p, i) => { p.coins = c && c.coins && legComp(s) ? c.coins[i] || 0 : 0; });
  s.leg.perks = {}; s.leg.shop = null; s.leg.missions = {}; s.leg.extra = [];
  s.leg.talents = s.players.map((_, i) => (c && c.talents && c.talents[i] ? c.talents[i].slice() : [])); s.leg.slots = s.players.map((_, i) => (c && c.slots ? c.slots[i] : TALENT_SLOTS));
  s.leg.sharp = s.players.map((_, i) => (c && c.sharp && c.sharp[i] ? { ...c.sharp[i] } : {}));
  if (n > 2) for (const su of Object.keys(so)) s.leg.pw[su] = 1; // with two players each picks one of their two suits
  const L = s.leg;
  if (c) {
    // A later game of a saved campaign: everything that was changed permanently comes back.
    Object.assign(L, { suitOwner: { ...c.suitOwner }, conv: { ...c.conv }, boost: { ...c.boost }, torn: c.torn.slice(), rules: c.rules.slice(), flags: { ...c.flags }, scars: c.scars.slice(), book: c.book.slice(), revDone: !!c.revDone, pw: { ...(c.pw || L.pw) }, sig: JSON.parse(JSON.stringify(c.sig || {}, (k, v) => (k === 'captured' ? false : v))), setup: !!c.setup, boxes: c.boxes ? JSON.parse(JSON.stringify(c.boxes)) : null, maxLvl: c.maxLvl || 3, heir: c.heir == null ? null : c.heir });
    for (const b of L.boxes || []) if (b.open && !b.old) { if (b.item === 'jokers') s.cfg.mods.jokers = true; if (b.item === 'gods') s.cfg.mods.gods = true; if (b.item === 'vault') s.cfg.mods.pot = true; }
    for (const r of L.rules) if (MOD_KEYS.includes(r.key)) s.cfg.mods[r.key] = true;
    for (const x of L.scars) if (MOD_KEYS.includes(x.key)) s.cfg.mods[x.key] = true;
    if (L.deck) { if (L.deck.some(isJoker)) s.cfg.mods.jokers = true; if (L.deck.some((x) => x[0] === 'G')) s.cfg.mods.gods = true; }
  }
  log(s, `Legacy ${L.kind === 'coop' ? 'co-op' : 'competitive'}${L.camp ? `, game ${L.camp.game} of ${L.camp.games}` : ''}: ${L.total} hands, ${s.cfg.legacy.laps} deals each.`);
  if (!c && legHas(s, 'suits')) s.players.forEach((p, i) => legBook(s, `${p.name} owns ${legSuitsText(s, i)}.`));
  if (!L.boxes && L.camp) L.boxes = legBoxInit(s); // boxes belong to a saved campaign
}
// What a campaign keeps between games.
export function legCarry(s) {
  const L = s.leg;
  return { talents: L.talents.map((x) => x.slice()), slots: L.slots.slice(), coins: s.players.map((p) => p.coins || 0), suitOwner: { ...L.suitOwner }, conv: { ...L.conv }, boost: { ...L.boost }, torn: L.torn.slice(), rules: L.rules.slice(), flags: { ...L.flags }, scars: L.scars.slice(), book: L.book.slice(-300), revDone: L.revDone, pw: { ...L.pw }, sig: JSON.parse(JSON.stringify(L.sig)), setup: L.setup, boxes: L.boxes ? JSON.parse(JSON.stringify(L.boxes)) : null, maxLvl: L.maxLvl, chap: L.chap, plan: L.plan.map((x) => x.slice()), sharp: L.sharp.map((x) => ({ ...x })), trophies: JSON.parse(JSON.stringify(L.trophies)), reset: L.reset ? { ...L.reset } : null, claim: { ...L.claim }, resetDone: L.resetDone, alt: { ...L.alt }, rec: JSON.parse(JSON.stringify(legRec(s))), colDone: !!L.colDone, col: L.colDone && L.col ? JSON.parse(JSON.stringify(L.col)) : null, deck: L.deck ? L.deck.slice() : null, known: L.known ? L.known.map((x) => x.slice()) : null };
}
const legMore = (s) => !!(s.leg.camp && s.leg.camp.game < s.leg.camp.games); // another game of the campaign follows this one
const legBook = (s, text) => { s.leg.book.push({ game: s.leg.camp ? s.leg.camp.game : 0, hand: s.handNo, text }); log(s, text); };
const legChange = (s, text) => { legBook(s, text); s.leg.changes.push(text); };
// One reveal for everything the table changed after a hand, once the last pick is in.
// Smaller news slides in at the side of the table and leaves by itself; only new rules, boxes and events stop play.
const legNews = (s, title, text) => pushFx(s, 'news', title, text);
function legReveal(s) {
  const L = s.leg;
  if (!L.changes.length || legPending(s).length) return;
  // Who has which power matters to everyone, so that one is shown in full.
  if (L.changes.some((x) => / has the \w+ [♠♥♦♣]: /.test(x))) pushFx(s, 'legacy', 'Suit powers', L.changes.join('\n')); else legNews(s, 'What changed', L.changes.join('\n'));
  L.changes = [];
}
const legSuitsOf = (s, pi) => SUITS4.filter((su) => s.leg.suitOwner[su] === pi);
const legSuitsText = (s, pi) => { const m = legSuitsOf(s, pi); return m.length === 2 ? (m.includes('H') ? 'the red suits ♥♦' : 'the black suits ♠♣') : m.map((x) => SUIT_SYM[x]).join(''); };
const legWildFives = (s) => !!(s.leg.flags.wildfives || (s.leg.event && s.leg.event.key === 'wildfives'));
// The suit a card counts as: 'W' is wild (everyone's), otherwise a suit letter. Jokers have none.
export function legSuit(s, c) {
  const L = s.leg, cv = L.conv[c];
  if (cv === 'W') return 'W';
  if (L.sig[c]) return cv || c[1]; // a signature card is never made wild by a rule or an event
  if (SUIT_SYM[c[1]] && rankOf(c) === 5 && legWildFives(s)) return 'W';
  if (L.event && L.event.key === 'wildrank' && SUIT_SYM[c[1]] && RCH[rankOf(c) - 1] === L.event.rank) return 'W';
  return cv || c[1];
}
// After the Clean Slate event, suits no longer own cards: a card belongs to whoever claimed it (L.claim).
// During the event's own hand nothing belongs to anyone.
const legBlank = (s) => !!(s.leg.reset && s.leg.reset.stage === 'blank');
const legOwnerOf = (s, c) => {
  const L = s.leg;
  if (L.reset) { if (legBlank(s) || legSuit(s, c) === 'W') return null; const o = L.claim[c]; return o == null ? null : o; }
  const o = L.suitOwner[legSuit(s, c)]; return o == null ? null : o;
};
const legOwns = (s, pi, c) => { const su = legSuit(s, c); if (s.leg.reset) return !legBlank(s) && (su === 'W' || s.leg.claim[c] === pi); return su === 'W' || s.leg.suitOwner[su] === pi; };
const legCaps = (s) => { const d = s.leg.event && s.leg.event.key === 'highstakes' ? 2 : 1; return { peg: 2 * d, show: (s.leg.flags.deeproots ? 4 : 3) * d }; };
// Two-player hands score more (six cards dealt, half the deck is your colour), so the goal per player is higher.
// The power suits a player commands right now, and whether a card belongs to one of them.
const legPower = (s, pi, su) => (legHas(s, 'powers') && s.leg.suitOwner[su] === pi && s.leg.pw[su] && !(legBurden(s, pi, 'nopower') && s.handNo <= s.players.length) ? s.leg.pw[su] : 0);
const legIs = (s, c, su, pi) => { const x = legSuit(s, c); if (s.leg.reset) return !legBlank(s) && (x === 'W' || s.leg.claim[c] === pi); return x === su || x === 'W'; }; // does this card count for the power of suit `su` held by player pi
// The campaign leader coming into this game: most wins, then most points. Nobody if it is level.
function legLeader(s) {
  const c = s.leg.camp; if (!c || c.game < 2 || s.leg.kind === 'coop') return null;
  const key = (i) => c.wins[i] * 100000 + c.points[i], best = Math.max(...s.players.map((_, i) => key(i))), who = s.players.map((_, i) => i).filter((i) => key(i) === best);
  return who.length === 1 ? who[0] : null;
}
// Trophies: campaign-long feats in a competitive campaign. The first player to do each one holds it for good, and every
// trophy held is a point to start each later game with.
const LEG_TROPHIES = {
  highroller: ['High Roller', (n) => `Score ${n === 2 ? 20 : 18} or more with a hand at the show`],
  bigplay: ['Big Play', () => 'Score 6 or more with one card in pegging'],
  cribking: ['Crib Keeper', () => 'Score 10 or more with your own crib'],
  missionrun: ['On a Mission', () => 'Complete three missions in one game'],
  collector: ['Collector', () => 'Hold four talents'],
  moneybags: ['Moneybags', () => 'Hold 30 coins'],
  captor: ['Captor', () => 'Capture a signature card'],
  sweep: ['Clean Sweep', () => 'Win a game by 15 points or more'],
  underdog: ['Against the Odds', () => 'Win a game while carrying a burden'],
};
function legTrophy(s, pi, key) {
  const L = s.leg;
  if (!legComp(s) || !L.camp || L.trophies[key]) return;
  L.trophies[key] = { p: pi, game: L.camp.game };
  const name = LEG_TROPHIES[key][0], p = s.players[pi];
  legBook(s, `${p.name} wins the ${name} trophy: ${LEG_TROPHIES[key][1](s.players.length).toLowerCase()}.`);
  legNews(s, `Trophy: ${name}`, `${p.name} is the first to ${LEG_TROPHIES[key][1](s.players.length).toLowerCase()}.\nThey start every later game 1 point up.`);
  pushToast(s, '🏆', `${p.name} wins the ${name} trophy`);
}
const legTrophyView = (s, got) => Object.entries(LEG_TROPHIES).map(([key, [name, desc]]) => ({ key, name, desc: desc(s.players.length), by: got[key] ? got[key].p : null, game: got[key] ? got[key].game : null }));
const legChapView = (plan, chap) => Array.from({ length: LEG_CHAPTERS }, (_, i) => (plan && i < chap ? { open: true, title: legChapTitle(plan[i]), items: plan[i].map((f) => ({ name: LEG_NEW[f][0], desc: LEG_NEW[f][1] })) } : { open: false, when: legChapWhen(i) }));
// The Collapse as a player sees it: sealed until its game, then the choosing, then what came of it.
function legColView(s, pi) {
  const L = s.leg, c = L.camp, game = legColGame(c); if (!c || !game) return null;
  const C = L.col, nm = (i) => s.players[i].name, out = { game, done: !!L.colDone, now: s.phase === 'collapse' };
  if (C && C.disaster) out.disaster = { name: COL_DISASTERS[C.disaster][0], desc: COL_DISASTERS[C.disaster][legComp(s) ? 1 : 2] };
  if (C && C.chosen) out.packs = C.chosen.map((x) => ({ name: COL_PACKS[x.key].name, by: x.p }));
  if (C && C.scav && C.scav.length) out.scav = C.scav.map((k) => COL_PACKS[k].name);
  if (C && C.gone) out.gone = C.gone;
  if (C && C.before && L.colDone) { out.before = C.before; out.salvage = C.salvage; }
  if (c.halved) out.halved = c.halved;
  if (L.deck) out.deck = legDeckNow(s);
  if (out.now && C) {
    out.stage = C.stage; out.chooser = C.chooser;
    if (C.budget) { out.left = C.left.slice(); out.fin = C.fin.slice(); }
    if (C.stage === 'packs') { out.toPick = C.left2.slice(); const w = s.players.map((_, i) => i).filter((i) => legColWait(s, i)); out.turn = w.length ? w[0] : -1; }
    out.waiting = s.players.map((_, i) => i).filter((i) => legColWait(s, i)).map(nm);
  }
  return out;
}
// What the campaign page shows between games: chapters and trophies, from what the last game left behind.
export function legCampView(carry, n) {
  const c = carry || {};
  return { chapters: legChapView(c.plan, c.chap || 0), trophies: legTrophyView({ players: { length: n } }, c.trophies || {}), sealed: c.boxes ? c.boxes.filter((b) => !b.open).length : null };
}
// The same for either kind of campaign: whether the Collapse has happened, and what it left.
export function legCampCol(carry, camp) {
  const c = carry || {}, game = legColGame(camp); if (!game) return null;
  return { game, done: !!c.colDone, disaster: c.col && c.col.disaster ? COL_DISASTERS[c.col.disaster][0] : null, cards: c.deck ? c.deck.length : null, gone: c.col && c.col.gone ? c.col.gone : [] };
}
// Campaign records for the epilogue.
const legRec = (s) => (s.leg.rec || (s.leg.rec = { play: null, hand: null, stolen: {}, spent: {} }));
const legRecAdd = (s, key, pi, n) => { const r = legRec(s)[key]; r[pi] = (r[pi] || 0) + n; };
// The story of a finished campaign: who ended up with what, and the records set along the way.
export function legEpilogue(s) {
  const L = s.leg, nm = (i) => (i == null || i < 0 || !s.players[i] ? null : s.players[i].name), R = legRec(s), top = (o) => { const e2 = Object.entries(o).sort((a, b) => b[1] - a[1])[0]; return e2 && e2[1] > 0 ? { who: nm(+e2[0]), n: e2[1] } : null; };
  const terr = s.players.map(() => 0); let free = 0, wild = 0;
  for (const c of legCards(s)) { if (L.torn.includes(c)) continue; if (legSuit(s, c) === 'W') { wild++; continue; } const o = legOwnerOf(s, c); if (o === null) free++; else terr[o]++; }
  return {
    talents: s.players.map((p, i) => ({ who: p.name, list: L.talents[i].map((k) => TALENTS[k][0] + (L.sharp[i][k] ? ' (sharpened)' : '')) })),
    trophies: Object.entries(L.trophies).map(([k, v]) => ({ name: LEG_TROPHIES[k][0], who: nm(v.p), game: v.game })),
    territory: terr, free, wild, torn: L.torn.length, cleanSlate: !!L.reset,
    powers: SUITS4.filter((su) => L.pw[su]).map((su) => ({ suit: su, name: LEG_POWERS[su][0], lvl: L.pw[su], owner: nm(L.suitOwner[su]) })),
    sigs: Object.entries(L.sig).map(([c, v]) => ({ card: c, name: v.name, by: v.by, owner: nm(legOwnerOf(s, c)), stars: v.stars || 0, caps: v.caps || 0, ab: v.ab && LEG_ABIL[v.ab] ? LEG_ABIL[v.ab][0] : null })),
    rules: L.rules.map((r) => ({ name: LEG_RULES[r.key][0], by: r.by < 0 ? 'A sealed box' : nm(r.by), game: r.game || null })),
    boxes: (L.boxes || []).filter((b) => b.open).map((b) => ({ name: BOX_ITEMS[b.item][0], game: b.open })), sealed: (L.boxes || []).filter((b) => !b.open).length,
    records: { play: R.play, hand: R.hand, stolen: top(R.stolen), spent: top(R.spent) },
  };
}
const legGameNo = (s) => (s.leg.camp ? s.leg.camp.game : 1);
function legUse(s, pi, key, max = 2) { const L = s.leg, k = key + pi; if ((L.pwUse[k] || 0) >= max) return false; L.pwUse[k] = (L.pwUse[k] || 0) + 1; return true; }
// Guardians: called before points are taken away. Returns the points still lost.
function legShield(s, pi, loss) {
  const L = s.leg, lvl = legPower(s, pi, 'H'); if (!lvl) return loss;
  const left = lvl - (L.shield[pi] || 0), blocked = Math.min(left, loss);
  if (blocked <= 0) return loss;
  L.shield[pi] = (L.shield[pi] || 0) + blocked;
  log(s, `${s.players[pi].name}'s Guardians block ${blocked}.`); pushToast(s, '🛡️', `${s.players[pi].name}'s Guardians block ${blocked}`);
  return loss - blocked;
}
// Saboteurs: the player after a club has to say go.
function legGo(s, pi) {
  if (!legOn(s)) return;
  const pg = s.peg, lastPlay = pg.seq[pg.seq.length - 1];
  if (!lastPlay || lastPlay.p === pi || pg.passed.length !== 1) return;
  const lvl = legPower(s, lastPlay.p, 'C');
  if (lvl && legIs(s, lastPlay.card, 'C', lastPlay.p) && legUse(s, lastPlay.p, 'C')) { addScore(s, lastPlay.p, lvl, 'Saboteurs'); pushToast(s, '♣', `Saboteurs: ${s.players[lastPlay.p].name} scores ${lvl}`); }
}
// Start of a campaign: with two players choose a power suit, and everyone's own five becomes their signature card.
function legSetup(s) {
  const L = s.leg, n = s.players.length, q = {};
  L.setup = true;
  for (let i = 0; i < n; i++) {
    q[i] = [];
    if (n === 2) q[i].push(legPowerSet(s, i, L.kind === 'coop'));
    q[i].push({ type: 'sig' });
  }
  L.pick = { q, setup: true };
  for (let i = 0; i < n; i++) if (s.players[i].bot) while (q[i].length) { const set = legFront(s, i); if (!set) break; q[i].shift(); if (set.opts.length) legApply(s, i, set.opts[rnd(set.opts.length)]); }
  legReveal(s);
}
// The five a player signs: the one of their own suit (with two suits, the power suit first).
function legSignCard(s, pi) {
  const L = s.leg, free = SUITS4.filter((u) => !L.sig['5' + u]), mine = free.filter((u) => L.suitOwner[u] === pi).sort((a, b) => (L.pw[b] || 0) - (L.pw[a] || 0));
  const u = mine[0] || free[0]; if (!u) return null; // nothing left to sign
  const card = '5' + u;
  // It is the owner's from now on, whatever was done to it before.
  L.torn = L.torn.filter((c) => c !== card); delete L.conv[card];
  if (L.reset) L.claim[card] = pi; else if (L.suitOwner[u] !== pi) { const own = legSuitsOf(s, pi)[0]; if (own) L.conv[card] = own; }
  L.sig[card] = { name: `${s.players[pi].name}'s ${cardName(card)}`, by: s.players[pi].name, stars: 0, captured: false, ab: legComp(s) ? 'bank' : null };
  if (!legComp(s)) legChange(s, `The ${cardName(card)} is ${s.players[pi].name}'s signature card.`);
  return card;
}
// The set a player is choosing from. Signing needs no choice, so it happens here and leaves only the ability to pick.
function legFront(s, pi) {
  const L = s.leg, q = L.pick && L.pick.q[pi];
  while (q && q.length && q[0].type === 'sig') { q.shift(); const card = legSignCard(s, pi); if (card && legComp(s)) q.unshift(legAbSet(card)); }
  return (q && q[0]) || null;
}
// How much more a rebuilt deck is asked for in co-op: it goes by how much of the deck is fives, tens, court cards and
// jokers (a plain deck is 38%), and the Collapse's own game asks a little less while the team finds its feet.
function legDeckAsk(s) {
  const L = s.leg; if (!L.deck) return 1;
  const d = L.deck, rich = d.reduce((a, c) => a + (isJoker(c) ? 2 : [5, 10, 11, 12, 13].includes(RCH.indexOf(c[0]) + 1) ? 1 : 0), 0) / d.length;
  return Math.max(1, Math.min(1.25, 1.05 + 0.4 * (rich - 0.2) - (L.camp && L.camp.game === legColGame(L.camp) ? 0.09 : 0)));
}
export const legQuota = (s, j) => Math.round(s.players.length * ((s.players.length === 2 ? 14.8 : 10.6) + Math.min(j, 5) * 0.8 + (legGameNo(s) - 1) * 0.4) * legDeckAsk(s)); // a rebuilt deck can score more, so it asks for more // later games ask for more, because the deck has grown stronger
export const legGoal = (s, k) => { let g = 0; for (let j = 1; j <= k; j++) g += legQuota(s, j); return g; };
const teamTotal = (s) => s.players.reduce((a, p) => a + p.score, 0);
function legMissionText(m) {
  return { run3: 'Peg a run of 3 or more', pair: 'Peg a pair', count: `Land the count on exactly ${m.n}`, limit: `Hit the pegging limit exactly (normally ${m.n})`, hand: `Score ${m.n} or more with your hand at the show` }[m.key];
}
function legMissionDone(s, pi) {
  const L = s.leg; if (!L.mission || L.done[pi]) return;
  L.done[pi] = true;
  L.missions[pi] = (L.missions[pi] || 0) + 1;
  L.mGame[pi] = (L.mGame[pi] || 0) + 1; if (L.mGame[pi] >= 3) legTrophy(s, pi, 'missionrun');
  if (L.flags.bounty && legCoinsOn(s)) legCoin(s, pi, 3, 'mission bounty');
  const prize = legComp(s) ? 'moves up the order for the next talent' : 'earns an extra pick';
  log(s, `${s.players[pi].name} completes the mission and ${prize}.`);
  pushToast(s, '🎯', `${s.players[pi].name} completes the mission and ${prize}`);
}
// Start of a hand: reset the caps, reveal the mission, and maybe open the lap with an event.
// ================= The Collapse =================
// Two thirds of the way through a campaign a disaster destroys most of what was built: the deck, who owns which card,
// the rules, the talents. What each player had is weighed and part of its worth comes back as salvage to spend on the
// rebuild; then the deck is rebuilt pack by pack, and a card belongs to whoever brought it. The games after it count double.
export const legColGame = (c) => (c && c.col && c.games >= 3 ? Math.floor((c.games * 2) / 3) + 1 : 0); // only campaigns started with it have it
const COL_PACKS = (() => {
  const P = {}, four = (ch, tail = '') => SUITS4.map((su) => ch + su + tail);
  for (let r = 1; r <= 13; r++) P['r' + r] = { name: RANK_NAMES[r] + 's', cards: four(RCH[r - 1]) };
  P.fives2 = { name: 'More Fives', cards: four('5', '1'), note: 'A second set of fives.' };
  P.jacks2 = { name: 'More Jacks', cards: four('J', '1'), note: 'A second set of Jacks.' };
  P.gods = { name: 'The Gods', cards: four('G'), note: 'They rank above the King and count 15.' };
  P.jokers = { name: 'The Jokers', cards: ['X1', 'X2'], note: 'Two jokers. They belong to nobody.' };
  return P;
})();
const COL_STRONG = ['r5', 'r10', 'r11', 'r12', 'r13', 'fives2', 'jokers']; // the packs everyone wants use two of your picks
const legPackCost = (key) => (COL_STRONG.includes(key) ? 2 : 1);
const COL_MIN = 40; // a deck smaller than this is topped up with packs nobody chose
const COL_DISASTERS = {
  fire: ['The Fire', 'Every talent burns. Nobody can keep one.', 'Every suit power burns back to its first level. None can be kept.'],
  flood: ['The Flood', 'The deck is washed thin: fewer packs come back.', 'The deck is washed thin: fewer packs come back.'],
  plague: ['The Plague', 'Every coin is lost, salvage cannot become coins, and everything in the rebuild costs 1 more.', 'Everything in the rebuild costs 1 more, and salvage left over is lost.'],
};
const legColBase = (n, flood) => (flood ? { 2: 5, 3: 3, 4: 2 } : { 2: 6, 3: 4, 4: 3 })[n] || 3; // picks each, fewer after the Flood; a strong pack uses two of them
const legColWait = (s, i) => !!(s.leg.pick && s.leg.pick.q[i] && s.leg.pick.q[i].length);
// A card now belongs to this player: by claim after the Clean Slate, otherwise by joining their suit.
function legGive(s, c, pi) {
  const L = s.leg; if (isJoker(c)) return;
  if (L.reset) { L.claim[c] = pi; return; }
  const mine = legSuitsOf(s, pi); if (!mine.length) return;
  if (mine.includes(c[1])) delete L.conv[c]; else L.conv[c] = mine.find((su) => L.pw[su]) || mine[0];
}
// The cards in play once the deck has been rebuilt; a rule or a box opened later can still add jokers or Gods.
const legDeckNow = (s) => { const d = s.leg.deck.slice(); if ((s.cfg.mods.jokers || s.cfg.mods.jokerzero) && !d.some(isJoker)) d.push('X1', 'X2'); if (s.cfg.mods.gods && !d.some((c) => c[0] === 'G')) d.push(...SUITS4.map((su) => 'G' + su)); return d; };
const legCards = (s) => (s.leg.deck ? legDeckNow(s).filter((c) => !isJoker(c)) : REAL);
function legCollapseHold(s) {
  const L = s.leg, c = L.camp;
  if (s.handNo !== 0 || !c || L.colDone || c.game !== legColGame(c)) return false;
  if (!L.col) legCollapseBegin(s);
  legCollapseRun(s);
  return !L.colDone;
}
function legCollapseBegin(s) {
  const L = s.leg, c = L.camp, n = s.players.length, co = !legComp(s);
  // The campaign standings, worst first: placing points (wins in co-op), then points, then the later seat.
  const st = c.score || c.wins;
  const order = s.players.map((_, i) => i).sort((a, b) => (st[a] || 0) - (st[b] || 0) || (c.points[a] || 0) - (c.points[b] || 0) || b - a);
  let chooser = order[0];
  if (co) { const pv = c.prev && c.prev.scores && c.prev.scores.length === n ? c.prev.scores : null; if (pv) chooser = pv.indexOf(Math.min(...pv)); }
  L.col = { stage: 'disaster', order, chooser, disaster: null, pos: 0, chosen: [], scav: [] };
  s.phase = 'collapse';
  const text = 'Most of what was built is about to be destroyed: the deck, who owns which card, the rules' + (co ? ' and the suit powers.' : ', the talents and half of every purse.') + `\nWhat ${co ? 'the team' : 'you'} had is weighed, and part of its worth comes back as salvage for the rebuild.\n${s.players[chooser].name}${co ? '' : ', last in the campaign,'} chooses the disaster.`;
  const hv = c.halved && s.players[c.halved.p] ? `${s.players[c.halved.p].name}’s lead in the campaign is halved: ${c.halved.from} placing points become ${c.halved.to}.` : '';
  legBook(s, `The Collapse. ${hv ? hv + ' ' : ''}${s.players[chooser].name} chooses the disaster.`); pushFx(s, 'legacy', 'The Collapse', text + (hv ? '\n' + hv : ''));
}
const legColValue = (x) => x.talents.length * 2 + Object.keys(x.sharp).length + x.slots * 2 + Object.values(x.pw).reduce((a, v) => a + v, 0) + x.stars + Math.floor(x.recruits / 3);
function legCollapseDestroy(s) {
  const L = s.leg, C = L.col, n = s.players.length, co = !legComp(s), dis = C.disaster, nm = (i) => s.players[i].name;
  const sigOwner = {}; for (const c of Object.keys(L.sig)) sigOwner[c] = legOwnerOf(s, c);
  C.lost = s.players.map((p, i) => {
    const mine = legSuitsOf(s, i), pw = {}; for (const su of mine) if ((L.pw[su] || 0) > 1) pw[su] = L.pw[su] - 1;
    const recruits = L.reset ? Object.keys(L.claim).filter((c) => L.claim[c] === i && !L.sig[c]).length : Object.entries(L.conv).filter(([c, v]) => v !== 'W' && mine.includes(v) && !mine.includes(c[1]) && !L.sig[c]).length;
    const stars = Object.keys(sigOwner).filter((c) => sigOwner[c] === i).reduce((a, c) => a + (L.sig[c].stars || 0), 0);
    return { talents: L.talents[i].slice(), sharp: { ...L.sharp[i] }, slots: Math.max(0, L.slots[i] - TALENT_SLOTS), pw, recruits, stars };
  });
  C.value = C.lost.map(legColValue);
  { const own = s.players.map(() => 0); let wild = 0, free = 0; for (const c of REAL) { if (L.torn.includes(c)) continue; if (legSuit(s, c) === 'W') { wild++; continue; } const o = legOwnerOf(s, c); if (o == null) free++; else own[o]++; }
    C.before = { players: s.players.map((p, i) => ({ talents: C.lost[i].talents.map((k) => TALENTS[k][0] + (C.lost[i].sharp[k] ? ' (sharpened)' : '')), slots: L.slots[i], powers: legSuitsOf(s, i).filter((su) => L.pw[su]).map((su) => ({ suit: su, lvl: L.pw[su] })), cards: own[i], coins: p.coins || 0 })), wild, free, torn: L.torn.length, rules: L.rules.map((r) => (LEG_RULES[r.key] ? LEG_RULES[r.key][0] : r.key)), scars: L.scars.length }; }
  const relief = (i) => (i === C.order[0] ? 6 : i === C.order[n - 1] ? 2 : 4);
  const pool = 6 + Math.ceil(C.value.reduce((a, v) => a + v, 0) / 2); // co-op: one pool, shared out evenly, and what does not divide goes to whoever chose the disaster
  C.budget = co ? s.players.map((_, i) => Math.floor(pool / n) + (i === C.chooser ? pool % n : 0)) : s.players.map((_, i) => relief(i) + Math.ceil(C.value[i] / 2));
  C.left = C.budget.slice(); C.fin = s.players.map(() => false); C.extra = s.players.map(() => 0); C.ruled = s.players.map(() => 0); C.keptTal = s.players.map(() => 0); C.keptSlot = s.players.map(() => 0);
  C.oldRules = [...new Set(L.rules.map((r) => r.key))].filter((k) => LEG_RULES[k] && k !== 'jokers' && k !== 'gods');
  // What was lost, for the history book.
  s.players.forEach((p, i) => {
    const x = C.lost[i], bits = [];
    if (x.talents.length) bits.push(x.talents.map((k) => TALENTS[k][0] + (x.sharp[k] ? ' (sharpened)' : '')).join(', '));
    if (x.slots) bits.push('a fifth talent slot'); for (const su of Object.keys(x.pw)) bits.push(`${SUIT_SYM[su]} power at level ${x.pw[su] + 1}`);
    if (x.recruits) bits.push(`${x.recruits} recruited card${x.recruits === 1 ? '' : 's'}`);
    legBook(s, `Lost in the Collapse, ${p.name}: ${bits.length ? bits.join('; ') : 'nothing built yet'}. Salvage: ${C.budget[i]}${co ? ', a share of the team’s' : ''}.`);
  });
  if (L.rules.length || L.scars.length) legBook(s, `Lifted by the Collapse: ${[L.rules.map((r) => (LEG_RULES[r.key] ? LEG_RULES[r.key][0] : r.key)).join(', '), L.scars.length ? `${L.scars.length} scar${L.scars.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', and ')}.`);
  // The wipe.
  L.known = L.talents.map((x) => x.slice());
  L.talents = s.players.map(() => []); L.sharp = s.players.map(() => ({})); L.slots = s.players.map(() => TALENT_SLOTS);
  for (const su of Object.keys(L.pw)) if (L.pw[su] > 1) L.pw[su] = 1;
  L.conv = {}; L.boost = {}; L.alt = {}; L.torn = []; L.claim = {};
  for (const r of [...L.rules, ...L.scars]) { if (MOD_KEYS.includes(r.key)) s.cfg.mods[r.key] = false; else delete L.flags[r.key]; }
  L.rules = []; L.scars = []; s.cfg.mods.jokers = false; s.cfg.mods.gods = false;
  for (const b of L.boxes || []) if (b.open) b.old = true; // what an opened box put in the deck went with the deck
  for (const c of Object.keys(sigOwner)) if (sigOwner[c] != null) legGive(s, c, sigOwner[c]); // a signature card stays with whoever holds it
  if (!co) s.players.forEach((p) => { p.coins = dis === 'plague' ? 0 : Math.floor((p.coins || 0) / 2); });
  const D = COL_DISASTERS[dis];
  legBook(s, `${D[0]}: ${D[co ? 2 : 1]}`);
  pushFx(s, 'legacy', D[0], `${D[co ? 2 : 1]}\n` + (co ? 'The team’s salvage is shared out: ' : '') + s.players.map((p, i) => `${p.name}: ${C.budget[i]} salvage`).join(' · '));
}
// What a player can still buy with their salvage. The last entry is always Finish.
function legSalvOpts(s, i) {
  const L = s.leg, C = L.col, n = s.players.length, co = !legComp(s), dis = C.disaster, plus = dis === 'plague' ? 1 : 0, left = C.left[i], out = [];
  const add = (what, key, cost, name, desc) => { if (cost + plus <= left) out.push({ k: 'salv', what, key, sp: cost + plus, name: `${name} (${cost + plus})`, desc }); };
  const x = C.lost[i], leader = !co && i === C.order[n - 1];
  if (!co && dis !== 'fire' && !(leader && C.keptTal[i] >= 1)) for (const t of x.talents) if (!L.talents[i].includes(t)) add('talent', t, 3, `Keep ${TALENTS[t][0]}`, TALENTS[t][1](n) + (x.sharp[t] ? ' It stays sharpened.' : ''));
  if (!co && x.slots > C.keptSlot[i]) add('slot', '', 2, 'Keep your fifth talent slot', 'Hold one more talent.');
  if (!(co && dis === 'fire')) for (const su of Object.keys(x.pw)) if (x.pw[su] > 0) add('pw', `${i}:${su}`, 2, `Keep a level of ${SUIT_SYM[su]} power`, `Your ${SUIT_SYM[su]} power goes back up one level.`);
  if (dis !== 'flood' && C.extra[i] < 1) add('pack', '', 4, 'An extra pack', 'Choose one more pack when the deck is rebuilt.');
  if (C.ruled[i] < 1) for (const key of C.oldRules.filter((k) => !L.flags[k] && !s.cfg.mods[k] && (!MOD_KEYS.includes(k) || legCanMod(s, k))).slice(0, 3)) add('rule', key, 2, `Restore ${LEG_RULES[key][0]}`, LEG_RULES[key][1]);
  out.push({ k: 'salv', what: 'finish', key: '', sp: 0, name: 'Finish', desc: !left ? 'Nothing is left to spend.' : dis === 'plague' ? `The ${left} salvage left is lost.` : co ? `The team starts this game ${left} point${left === 1 ? '' : 's'} up.` : `Turn the ${left} salvage left into ${left * 2} coins.` });
  return out;
}
function legSalvBuy(s, i, o) {
  const L = s.leg, C = L.col, p = s.players[i], co = !legComp(s);
  if (o.what === 'finish') {
    C.fin[i] = true; const left = C.left[i]; C.left[i] = 0;
    if (left && C.disaster !== 'plague') { if (co) { p.score += left; legBook(s, `The team starts ${left} point${left === 1 ? '' : 's'} up from salvage.`); } else { p.coins = (p.coins || 0) + left * 2; legBook(s, `${p.name} turns ${left} salvage into ${left * 2} coins.`); } }
    return;
  }
  C.left[i] -= o.sp;
  if (o.what === 'talent') { L.talents[i].push(o.key); C.keptTal[i]++; if (C.lost[i].sharp[o.key]) L.sharp[i][o.key] = 1; legBook(s, `${p.name} saves ${TALENTS[o.key][0]} from the Collapse.`); }
  else if (o.what === 'slot') { L.slots[i]++; C.keptSlot[i]++; legBook(s, `${p.name} keeps a fifth talent slot.`); }
  else if (o.what === 'pw') { const [q, su] = o.key.split(':'); C.lost[+q].pw[su]--; L.pw[su] = (L.pw[su] || 1) + 1; legBook(s, `${co ? 'The team' : p.name} keeps a level of ${SUIT_SYM[su]} power.`); }
  else if (o.what === 'pack') { C.extra[i]++; legBook(s, `${co ? 'The team' : p.name} buys an extra pack for the rebuild.`); }
  else if (o.what === 'rule') { C.ruled[i]++; if (MOD_KEYS.includes(o.key)) s.cfg.mods[o.key] = true; else L.flags[o.key] = true; L.rules.push({ key: o.key, by: i, hand: 0, game: L.camp ? L.camp.game : 0 }); legBook(s, `${p.name} restores a rule: ${LEG_RULES[o.key][0]}.`); }
}
// A bot saves what it built before anything else, then takes a pack.
const legSalvBot = (opts) => { for (const w of ['talent', 'pack', 'slot', 'pw', 'rule', 'finish']) { const o = opts.find((x) => x.what === w); if (o) return o; } return opts[opts.length - 1]; };
function legPackOpts(s, i) {
  const C = s.leg.col;
  return C.avail.filter((key) => legPackCost(key) <= C.left2[i]).map((key) => { const P = COL_PACKS[key], two = legPackCost(key) === 2; return { k: 'pack', key, name: P.name + (two ? ' (2 picks)' : ''), desc: (P.cards.length === 2 ? '' : P.cards.map(cardName).join(' ')) + (P.note ? (P.cards.length === 2 ? '' : '\n') + P.note : '') }; });
}
function legPackTake(s, i, key) {
  const C = s.leg.col; if (!C.avail.includes(key) || legPackCost(key) > C.left2[i]) return;
  C.avail = C.avail.filter((k) => k !== key); C.chosen.push({ key, p: i }); C.left2[i] -= legPackCost(key); C.pos++;
  legBook(s, `${s.players[i].name} brings ${COL_PACKS[key].name} into the new deck.`);
}
const legPackBot = (s, i) => { const C = s.leg.col, w = { r5: 14, r10: 11.5, r11: 11.5, r12: 11.5, r13: 11.5, fives2: 10.5, jokers: 10.5 }; return C.avail.filter((k) => legPackCost(k) <= C.left2[i]).map((k) => ({ k, v: ((w[k] || 3) + rnd(500) / 100) / legPackCost(k) })).sort((a, b) => b.v - a.v)[0].k; }; // a strong pack has to be worth two ordinary ones
function legCollapseBuild(s) {
  const L = s.leg, C = L.col, cards = [];
  for (const x of C.chosen) for (const c of COL_PACKS[x.key].cards) { cards.push(c); if (!L.sig[c]) legGive(s, c, x.p); }
  for (const c of Object.keys(L.sig)) if (!cards.includes(c)) cards.push(c); // a signature card always comes back
  const spare = shuffle(C.avail.filter((k) => /^r\d+$/.test(k)));
  while (cards.length < COL_MIN && spare.length) { const k = spare.shift(); C.scav.push(k); C.avail = C.avail.filter((z) => z !== k); for (const c of COL_PACKS[k].cards) if (!cards.includes(c)) cards.push(c); }
  L.deck = cards; s.cfg.mods.jokers = cards.some(isJoker); s.cfg.mods.gods = cards.some((c) => c[0] === 'G');
  const gone = Object.keys(COL_PACKS).filter((k) => /^r\d+$/.test(k) && C.avail.includes(k)).map((k) => COL_PACKS[k].name);
  const by = s.players.map((p, i) => { const m = C.chosen.filter((x) => x.p === i).map((x) => COL_PACKS[x.key].name); return m.length ? `${p.name}: ${m.join(', ')}` : ''; }).filter(Boolean);
  const text = `${cards.length} cards.\n${by.join('\n')}` + (C.scav.length ? `\nScavenged, for their suits: ${C.scav.map((k) => COL_PACKS[k].name).join(', ')}` : '') + (gone.length ? `\nGone for the rest of the campaign: ${gone.join(', ')}` : '') + '\nGames from here on count double.';
  legBook(s, `The deck is rebuilt: ${text.replace(/\n/g, ' ')}`); pushFx(s, 'legacy', 'The deck is rebuilt', text);
  C.stage = 'done'; L.colDone = true; L.col = { stage: 'done', disaster: C.disaster, chosen: C.chosen, scav: C.scav, gone, before: C.before, salvage: C.budget };
}
// Move the Collapse on as far as it can go without a person's answer.
function legCollapseRun(s) {
  const L = s.leg, n = s.players.length;
  for (let guard = 0; guard < 600 && L.col && !L.colDone; guard++) {
    const C = L.col;
    if (C.stage === 'disaster') {
      if (!C.disaster) {
        if (legColWait(s, C.chooser)) return;
        const co = !legComp(s);
        legQueue(s, C.chooser, { type: 'disaster', title: 'Choose the disaster', opts: Object.keys(COL_DISASTERS).map((key) => ({ k: 'disaster', key, name: COL_DISASTERS[key][0], desc: COL_DISASTERS[key][co ? 2 : 1] })) });
        if (!C.disaster) return;
      }
      legCollapseDestroy(s); C.stage = 'salvage'; continue;
    }
    if (C.stage === 'salvage') {
      let waiting = false, moved = false;
      for (let i = 0; i < n; i++) {
        if (C.fin[i]) continue;
        const opts = legSalvOpts(s, i), set = { type: 'salvage', title: `Spend your salvage: ${C.left[i]} left`, opts };
        if (opts.length === 1 || s.players[i].bot) { if (legColWait(s, i)) L.pick.q[i].length = 0; legSalvBuy(s, i, opts.length === 1 ? opts[0] : legSalvBot(opts)); moved = true; continue; }
        if (legColWait(s, i)) L.pick.q[i][0] = set; else legQueue(s, i, set); // what is on offer can change when somebody else buys, so it is set out afresh
        waiting = true;
      }
      if (moved) continue;
      if (waiting) return;
      const base = legColBase(n, C.disaster === 'flood');
      C.left2 = s.players.map((_, i) => base + C.extra[i] + (legComp(s) && i === C.order[0] && C.disaster !== 'flood' ? 1 : 0)); C.avail = Object.keys(COL_PACKS); C.stage = 'packs'; C.pos = 0; // last place brings one more pack, unless the Flood took it
      continue;
    }
    if (C.stage === 'packs') {
      let i = -1; for (let j = 0; j < n; j++) { const q = C.order[(C.pos + j) % n]; if (C.avail.some((k) => legPackCost(k) <= C.left2[q])) { i = q; C.pos += j; break; } }
      if (i < 0) { legCollapseBuild(s); return; }
      if (legColWait(s, i)) return;
      if (s.players[i].bot) { legPackTake(s, i, legPackBot(s, i)); continue; }
      legQueue(s, i, { type: 'packs', title: `Rebuild the deck: ${C.left2[i]} pick${C.left2[i] === 1 ? '' : 's'} left. What you bring is yours.`, opts: legPackOpts(s, i) }); return;
    }
    return;
  }
}
function legStartHand(s) {
  const L = s.leg, n = s.players.length, k = s.handNo;
  L.starting = true;
  for (const k of Object.keys(L.face)) delete L.face[k]; L.flipBy = {}; // every card starts the hand on its own value
  const newRound = (k - 1) % n === 0; // a twist lasts the round, so that everyone deals under it once
  if (newRound) legEndEvent(s);
  if (newRound && L.reset && L.reset.stage === 'blank') { L.reset.stage = 'open'; legBook(s, 'The land grab begins: score in pegging with an unclaimed card to own it.'); pushFx(s, 'legacy', 'The land grab begins', 'Suits no longer own cards.\nThe first player to score in pegging with an unclaimed card owns it for the rest of the campaign.\nYour suit power now works on any card you own.'); }
  L.pegB = {}; L.inc = {}; L.done = {}; L.pick = null; L.draft = null; L.pwUse = {}; L.shield = {}; L.inShow = false; L.auc = null; L.sr = null; L.mission = null;
  if (legComp(s)) {
    if (!L.camp) { if (!L.setup) legSetup(s); } // a one-off game has everything from the first hand
    else { const want = L.camp.game >= 2 ? Math.min(LEG_CHAPTERS, L.camp.game) : k > n ? 1 : 0; while (L.chap < want) legOpenChapter(s); }
  } else if (!L.setup) legSetup(s);
  if (k === 1 && L.flags.pactbox) { delete L.flags.pactbox; const b = legHas(s, 'boxes') ? (L.boxes || []).find((x) => !x.open) : null; if (b) legOpenBox(s, b, 'the table kept the Pact in the last game.'); }
  if (k === 1 && legHas(s, 'boxes')) legBoxCheck(s, { start: true });
  if (k === 1 && legComp(s) && L.camp && L.camp.game > 1) s.players.forEach((p, i) => { const t = Object.values(L.trophies).filter((x) => x.p === i).length; if (t) { p.score += t; log(s, `${p.name} starts ${t} point${t === 1 ? '' : 's'} up for ${t === 1 ? 'a trophy' : `${t} trophies`}.`); } });
  if (k === 1) { L.burden = null; L.boons = {}; legBurdenOffer(s); legBoonOffer(s); legShopOpen(s); }
  const lim = s.cfg.mode === 'nine' ? 51 : 31;
  if (legHas(s, 'missions')) {
    const keys = ['run3', 'pair', 'count', 'limit', 'hand'], key = keys[rnd(keys.length)];
    L.mission = { key, n: key === 'count' ? 16 + rnd(lim - 18) : key === 'limit' ? lim : key === 'hand' ? (s.cfg.mode === 'five' ? 6 : 10) : 0 };
    L.mission.text = legMissionText(L.mission);
  }
  if (newRound) L.event = null; else if (L.event) legEventHand(s);
  if (legHas(s, 'twists') && k > 1 && newRound && k <= L.total) {
    const pool = legEventPool(s), nx = L.nextEv; L.nextEv = null;
    const ev = { key: nx && pool.includes(nx.key) ? nx.key : pool[rnd(pool.length)], met: false };
    if (nx && ev.key === nx.key) ev.by = nx.by;
    if (ev.key === 'revolution') {
      L.revDone = true;
      const min = Math.min(...s.players.map((p) => p.score)), lows = s.players.map((p, i) => (p.score === min ? i : -1)).filter((i) => i >= 0);
      if (lows.length === 1 && rnd(2) && L.kind !== 'coop') { ev.cond = 'lastwins'; ev.who = lows[0]; ev.condText = `${s.players[lows[0]].name}, in last place, has the best hand outright at a show this round`; }
      else { ev.cond = 'limit'; ev.need = n === 4 ? 3 : 2; ev.hits = 0; ev.condText = `the pegging limit (normally ${lim}) is hit exactly ${ev.need} times this round`; }
    }
    if (ev.key === 'reset') { // signature cards keep their owners; everything else starts unclaimed after this round
      L.resetDone = true; const keep = {}; for (const c of Object.keys(L.sig)) { const o = legOwnerOf(s, c); if (o !== null) keep[c] = o; }
      L.conv = {}; L.claim = keep; L.reset = { stage: 'blank' };
    }
    if (LEG_EVENT_MODS[ev.key]) { s.cfg.mods[LEG_EVENT_MODS[ev.key]] = true; L.temp = { mods: [LEG_EVENT_MODS[ev.key]] }; }
    if (LEG_EVENT_MODES[ev.key]) { L.temp = { mode: s.cfg.mode }; s.cfg.mode = LEG_EVENT_MODES[ev.key]; }
    if (ev.key === 'banned') { ev.rankN = 1 + rnd(13); ev.note = ` This round it is every ${RANK_NAMES[ev.rankN]}.`; }
    if (ev.key === 'hill') { ev.who = legLeadNow(s); ev.note = ` The leader is ${s.players[ev.who].name}.`; }
    if (ev.key === 'lowround') ev.start = s.players.map((p) => p.score);
    if (ev.key === 'pact') { ev.goal = Math.round((PACT_GOAL[n] || 34 * n) * (L.deck ? 1.3 : 1)); ev.sum = 0; ev.note = ` The goal is ${ev.goal}.`; }
    if (ev.key === 'bowser') {
      const pot = s.players.reduce((a, p) => a + (p.coins || 0), 0), each = Math.floor(pot / n), order = s.players.map((_, i) => i).sort((a, b) => s.players[a].score - s.players[b].score || a - b);
      s.players.forEach((p) => { p.coins = each; }); for (let j = 0; j < pot - each * n; j++) s.players[order[j]].coins++; // what is left over goes to the players at the back
      ev.note = ' ' + s.players.map((p) => `${p.name} ${p.coins}`).join(', ') + '.';
    }
    if (ev.key === 'wildrank') { ev.rank = 'A23456789TJQK'[rnd(13)]; ev.note = ` This round it is every ${RANK_NAMES[RCH.indexOf(ev.rank) + 1]}.`; }
    L.event = ev;
    const text = LEG_EVENTS[ev.key][1] + (ev.note || '') + (ev.condText ? ` Condition: ${ev.condText}.` : ''), by = ev.by != null ? ` Chosen by ${s.players[ev.by].name}.` : '';
    legBook(s, `Event: ${LEG_EVENTS[ev.key][0]}. ${text}${by}`);
    pushFx(s, 'legacy', `Event: ${LEG_EVENTS[ev.key][0]}`, text + (by ? '\n' + by.trim() : ''));
  }
  L.starting = false;
}
const PACT_GOAL = { 2: 34, 3: 64, 4: 113 }; // what the hands of a round add up to about half the time
// The leader right now: most points, then most coins, then the earlier seat.
const legLeadNow = (s) => s.players.map((_, i) => i).sort((a, b) => s.players[b].score - s.players[a].score || (s.players[b].coins || 0) - (s.players[a].coins || 0) || a - b)[0];
// A twist ends with its round: whatever it switched on goes off again.
function legEndEvent(s) { const L = s.leg; if (L.temp) { for (const k of L.temp.mods || []) s.cfg.mods[k] = false; if (L.temp.mode) s.cfg.mode = L.temp.mode; L.temp = null; } }
// A later hand of the same round: the twist carries on, and what it counts hand by hand starts again.
function legEventHand(s) {
  const ev = s.leg.event; delete ev.seen;
  if (ev.key === 'hill') { ev.who = legLeadNow(s); ev.note = ` The leader is ${s.players[ev.who].name}.`; }
}
// The twists that could open the next round, judged without the twist of the round just played. Some are listed more than once: they come up more often.
function legEventPool(s) {
  const L = s.leg, mods = s.cfg.mods, mode = s.cfg.mode, t = L.temp, co = L.kind === 'coop';
  if (t) { s.cfg.mods = { ...mods }; for (const k of t.mods || []) s.cfg.mods[k] = false; if (t.mode) s.cfg.mode = t.mode; }
  const pool = [legComp(s) ? 'boom' : 'highstakes', 'wildrank', 'banned', 'firsts'];
  if (!co) pool.push('limbo', 'hill');
  if (legComp(s)) {
    const n = s.players.length, k0 = L.starting ? s.handNo : s.handNo + 1;
    pool.push('giveaway', 'openhand', 'lowround', 'pact');
    if (n >= 3 && k0 + n > L.total) pool.push('second', 'second'); // only in the last round of a game
    if (legCoinsOn(s)) {
      const sc = s.players.map((p) => p.score), cn = s.players.map((p) => p.coins || 0), ld = sc.indexOf(Math.max(...sc)), rich = cn.indexOf(Math.max(...cn));
      if (ld === rich && sc.filter((x) => x === sc[ld]).length === 1 && cn.filter((x) => x === cn[rich]).length === 1 && cn[rich] >= 6) pool.push('bowser', 'bowser');
    }
  }
  if (!L.revDone) pool.push('revolution', 'revolution', 'revolution'); if (legComp(s) && !L.resetDone) pool.push('reset', 'reset', 'reset');
  if (legComp(s)) pool.push('topsy');
  const room = L.deck ? legDeckNow(s).length : 99, np = s.players.length; // a rebuilt deck can be too thin for the twists that deal more cards
  for (const [ek, mk] of Object.entries(LEG_EVENT_MODS)) if (legCanMod(s, mk) && !(ek === 'passcrib' && np * 8 + 10 > room) && !(ek === 'mystery' && np * 7 + 10 > room)) pool.push(ek);
  for (const [ek, md] of Object.entries(LEG_EVENT_MODES)) if (legCanMode(s, md) && !(ek === 'bighand' && np * 7 + 10 > room)) pool.push(ek);
  if (t) { s.cfg.mods = mods; s.cfg.mode = mode; }
  return pool;
}
const legBanned = (s) => (s.leg && s.leg.event && s.leg.event.key === 'banned' ? s.leg.event.rankN : 0);
// Suit owners earn at most BOOST_CAP a hand from boosted cards and Trespass.
function legPay(s, owner, pts, why) {
  const L = s.leg, g = Math.min(pts, BOOST_CAP - (L.inc[owner] || 0));
  if (g <= 0 || s.over) return 0;
  L.inc[owner] = (L.inc[owner] || 0) + g; addScore(s, owner, g, why);
  return g;
}
// A card is played in pegging. `pts` is the list of things the play scored; own-suit extras are added to it.
function legPlay(s, pi, card, pts) {
  if (!legOn(s)) return;
  const L = s.leg, pg = s.peg, scored = pts.length > 0, owner = legOwnerOf(s, card), F = L.flags;
  if (L.mission) {
    const m = L.mission;
    if ((m.key === 'run3' && pts.some((x) => /^run/.test(x[0]))) || (m.key === 'pair' && pts.some((x) => /pair|of a kind/.test(x[0]))) || (m.key === 'count' && pg.count === m.n) || (m.key === 'limit' && pg.count === s.limit)) legMissionDone(s, pi);
  }
  if (L.event && L.event.cond === 'limit' && pg.count === s.limit) { L.event.hits = (L.event.hits || 0) + 1; if (L.event.hits >= (L.event.need || 1)) L.event.met = true; }
  if (L.event && L.event.key === 'firsts' && !isJoker(card)) { const sn = (L.event.seen = L.event.seen || {}), r = rankOf(card); if (!sn[r]) { sn[r] = 1; pts.push([`first ${RANK_NAMES[r]}`, 1]); } }
  const co = L.kind === 'coop', sp = legPower(s, pi, 'S'), dm = legPower(s, pi, 'D'), sg = L.sig[card];
  if (sp && legIs(s, card, 'S', pi) && pts.some((x) => /^run|pair|of a kind/.test(x[0])) && legUse(s, pi, 'S')) {
    if (co) pts.push(['Thieves', sp]);
    else {
      const v = legRichest(s, pi), take = v >= 0 ? Math.min(sp, s.players[v].coins) : 0, got = take ? legShield(s, v, take) : 0;
      if (got > 0) { s.players[v].coins -= got; legRecAdd(s, 'stolen', v, got); log(s, `${s.players[v].name} -${got} coin${got === 1 ? '' : 's'} (Thieves)`); pop(s, v, -got, 'stolen by Thieves', true); pts.push(['Thieves', got]); pushToast(s, '♠', `Thieves: ${s.players[pi].name} steals ${got} coin${got === 1 ? '' : 's'} from ${s.players[v].name}`); }
    }
  }
  if (dm && legIs(s, card, 'D', pi) && pg.count === 15 && pts.length) pts.push(['Merchants', dm]);
  if (sg && legComp(s)) { if (legHas(s, 'sig') && legOwnerOf(s, card) === pi) legSigPlay(s, pi, card, sg, pts); }
  else if (sg && legOwnerOf(s, card) === pi) pts.push(['♛ signature card', SIG_PTS]);
  if (co && scored && legOwns(s, pi, card) && (L.pegB[pi] || 0) < legCaps(s).peg) { L.pegB[pi] = (L.pegB[pi] || 0) + 1; pts.push(['own suit', 1]); }
  if (F.suitaces && rankOf(card) === 1 && legOwns(s, pi, card)) pts.push(['suit ace', 1]);
  if (owner !== null && owner !== pi) {
    if (legComp(s) && legHas(s, 'suits')) legCoin(s, owner, 1 + (legBurden(s, pi, 'doubletoll') ? 1 : 0) + (L.flags.mint ? 1 : 0), `toll on the ${cardName(card)}`);
    if (L.boost[card]) { const g = legPay(s, owner, L.boost[card], 'boosted card'); if (g) pushToast(s, '⭐', `${s.players[pi].name} plays the boosted ${cardName(card)}: ${s.players[owner].name} gets ${g}`); }
    if (F.trespass && scored) legPay(s, owner, 1, 'trespass');
    // Capture: a rival who scores in pegging with your signature card silences it until you next play it, or the game ends.
    if (legComp(s) && legHas(s, 'sig') && sg && !sg.captured && pts.reduce((a, x) => a + x[1], 0) >= SIG_CAP_MIN) {
      sg.captured = true; legTrophy(s, pi, 'captor'); sg.caps = (sg.caps || 0) + 1; legCoin(s, pi, SIG_CAP, `captured ${sg.name}`);
      const me = s.players[pi].name, him = s.players[owner].name;
      legBook(s, `${me} captures ${sg.name} (${cardName(card)}) from ${him}.`);
    }
  }
  if (L.reset && L.reset.stage === 'open' && scored && owner === null && SUIT_SYM[card[1]] && legSuit(s, card) !== 'W' && L.claim[card] == null) {
    L.claim[card] = pi; log(s, `${s.players[pi].name} claims the ${cardName(card)}.`); pushToast(s, '🚩', `${s.players[pi].name} claims the ${cardName(card)}`);
  }
  { const sum = pts.reduce((a, x) => a + x[1], 0), R = legRec(s); if (sum >= 6) legTrophy(s, pi, 'bigplay'); if (sum > 0 && (!R.play || sum > R.play.n)) R.play = { who: s.players[pi].name, n: sum, card: cardName(card), game: legGameNo(s), what: pts.map((x) => x[0]).join(', ') }; }
}
function legFifteens(kept, starter) {
  const R = 'A23456789TJQK', ok = (c) => c && R.includes(c[0]) && SUIT_SYM[c[1]], all = kept.filter(ok).concat(starter && ok(starter) ? [starter] : []), out = [];
  for (let m = 1; m < 1 << all.length; m++) { const sub = all.filter((_, i) => m & (1 << i)); if (sub.reduce((a, c) => a + valOf(c), 0) === 15) out.push(sub); }
  return out;
}
function legPairs(kept, starter) {
  const ok = (c) => c && RCH.includes(c[0]) && SUIT_SYM[c[1]], all = kept.filter(ok).concat(starter && ok(starter) ? [starter] : []);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => rankOf(a) === rankOf(b)).map((b) => [a, b]));
}
// Which cards of a hand take part in a fifteen, pair, run, flush or nobs (with the starter).
export function legScoringCards(kept, starter) {
  const R = 'A23456789TJQK', ok = (c) => c && R.includes(c[0]) && SUIT_SYM[c[1]];
  const hand = kept.filter(ok), all = starter && ok(starter) ? hand.concat([starter]) : hand.slice();
  const rk = (c) => rankOf(c), vl = (c) => (rk(c) === 14 ? 15 : Math.min(10, rk(c))), hit = new Set(), n = all.length;
  let best = 0; const runs = [];
  for (let m = 1; m < 1 << n; m++) {
    const sub = all.filter((_, i) => m & (1 << i));
    if (sub.reduce((a, c) => a + vl(c), 0) === 15) sub.forEach((c) => hit.add(c));
    if (sub.length === 2 && rk(sub[0]) === rk(sub[1])) sub.forEach((c) => hit.add(c));
    if (sub.length >= 3) { const r = sub.map(rk); if (new Set(r).size === r.length && Math.max(...r) - Math.min(...r) === r.length - 1) { runs.push(sub); best = Math.max(best, sub.length); } }
  }
  for (const r of runs) if (r.length === best) r.forEach((c) => hit.add(c));
  if (hand.length >= 4 && hand.every((c) => c[1] === hand[0][1])) hand.forEach((c) => hit.add(c));
  if (starter && ok(starter)) for (const c of hand) if (rankOf(c) === 11 && c[1] === starter[1]) hit.add(c);
  return hand.filter((c) => hit.has(c));
}
function legOffer(s, pi, kind, taken) {
  const L = s.leg, live = shuffle(legCards(s).filter((c) => !L.torn.includes(c) && !taken.has(c)));
  if (kind === 'train') { const su = SUITS4.filter((x) => legPower(s, pi, x) && L.pw[x] < L.maxLvl && !taken.has('train' + x)); if (!su.length) return legOffer(s, pi, 'boost', taken); taken.add('train' + su[0]); const nl = L.pw[su[0]] + 1; return { k: 'train', suit: su[0], name: `Train the ${LEG_POWERS[su[0]][0]} to level ${nl}`, desc: `For the rest of the campaign: ${LEG_POWERS[su[0]][1](nl, L.kind === 'coop')}` }; }
  const own = (c) => legOwnerOf(s, c), wild = (c) => legSuit(s, c) === 'W', sig = (c) => !!L.sig[c];
  const c = kind === 'boost' ? live.find((x) => !wild(x) && own(x) === pi && (L.boost[x] || 0) < 2)
    : kind === 'recruit' ? live.find((x) => !sig(x) && L.conv[x] !== 'W' && s.leg.suitOwner[L.conv[x] || x[1]] !== pi)
    : live.find((x) => !sig(x) && !wild(x) && own(x) !== null && own(x) !== pi);
  if (!c) return null;
  taken.add(c);
  // Turning wild hits two of a rival's cards at once: it is the tool of the players who did not win the hand.
  if (kind === 'wild') { const c2 = live.find((x) => !taken.has(x) && !sig(x) && !wild(x) && own(x) !== null && own(x) !== pi); if (c2) taken.add(c2); return { k: kind, card: c, card2: c2 || null, desc: LEG_PICKS[kind] }; }
  return { k: kind, card: c, desc: LEG_PICKS[kind] };
}
// Rules that could still be switched on. The ones about suits wait for suits.
const LEG_SUIT_RULES = ['wildfives', 'loyaljacks', 'hometurf', 'suitaces', 'trespass', 'tithe'];
const legRuleKeys = (s) => Object.keys(LEG_RULES).filter((x) => !s.leg.flags[x] && !s.cfg.mods[x] && !(legComp(s) && x === 'deeproots') && x !== 'twodecks' && (!LEG_SUIT_RULES.includes(x) || legHas(s, 'suits')) && (!MOD_KEYS.includes(x) || legCanMod(s, x)));
const legCardSet = (s, pi, kinds, title, taken) => ({ type: 'card', title, opts: kinds.map((k) => legOffer(s, pi, k, taken)).filter(Boolean) });
function legApply(s, pi, o) {
  const L = s.leg, p = s.players[pi], nm = o.card ? cardName(o.card) : '';
  if (o.k === 'rule') {
    const [name, desc] = LEG_RULES[o.key];
    if (MOD_KEYS.includes(o.key)) s.cfg.mods[o.key] = true; else L.flags[o.key] = true;
    L.rules.push({ key: o.key, by: pi, hand: s.handNo, game: legGameNo(s) });
    legBook(s, `${p.name}, in last place, makes a permanent rule change: ${name}. ${desc}`);
    pushFx(s, 'legacy', `${p.name} changes the rules: ${name}`, desc + ' This lasts for the rest of the campaign.');
    return;
  }
  if (o.k === 'event') { L.nextEv = { key: o.key, by: pi }; return; }
  if (o.k === 'twoface') { if (L.torn.includes(o.card)) return; L.alt[o.card] = o.rank; legChange(s, `${p.name} writes a second value on the ${nm}: it can also be ${/^[A8]/.test(RANK_NAMES[RCH.indexOf(o.rank) + 1]) ? 'an' : 'a'} ${RANK_NAMES[RCH.indexOf(o.rank) + 1]}.`); return; }
  if (o.k === 'disaster') { L.col.disaster = o.key; return; }
  if (o.k === 'salv') { const now = legSalvOpts(s, pi).find((x) => x.what === o.what && x.key === o.key); if (now) legSalvBuy(s, pi, now); return; } // only what is still on offer
  if (o.k === 'pack') { legPackTake(s, pi, o.key); return; }
  if (o.k === 'boon') {
    const b = LEG_BOONS[o.key]; (L.boons = L.boons || {})[pi] = o.key;
    if (o.key === 'headstart') p.score += 4; if (o.key === 'windfall') legCoin(s, pi, 6, 'Windfall');
    legBook(s, `${p.name} takes a boon for this game: ${b[0]}. ${b[1]}`); legNews(s, `${p.name}’s boon: ${b[0]}`, b[1]); return;
  }
  if (o.k === 'burden') { const b = LEG_BURDENS[o.key]; L.burden = { p: o.target, key: o.key, by: pi, left: 4 }; legBook(s, `${p.name} gives ${s.players[o.target].name} a burden for this game: ${b[0]}. ${b[1]}`); pushFx(s, 'legacy', `${s.players[o.target].name}’s burden: ${b[0]}`, `Chosen by ${p.name}, who came last in the previous game.\n${b[1]}`); return; }
  if (o.k === 'power') { L.pw[o.suit] = 1; legChange(s, `${p.name} has the ${LEG_POWERS[o.suit][0]} ${SUIT_SYM[o.suit]}: ${LEG_POWERS[o.suit][1](1, !legComp(s))}`); return; }
  if (o.k === 'train') { L.pw[o.suit] = Math.min(L.maxLvl, (L.pw[o.suit] || 1) + 1); legChange(s, `${p.name} trains the ${LEG_POWERS[o.suit][0]} (${SUIT_SYM[o.suit]}) to level ${L.pw[o.suit]}.`); return; }
  if (o.k === 'ab') { const sg = L.sig[o.card]; if (sg) { sg.ab = o.ab; legChange(s, `${sg.name} is a ${LEG_ABIL[o.ab][0]}: ${LEG_ABIL[o.ab][1]}`); } return; }
  // Picks made in the same hand can collide (the card was torn up first): the later pick is lost.
  if (L.torn.includes(o.card)) { log(s, `${p.name}'s pick came too late: the ${nm} is gone.`); return; }
  const owner = legOwnerOf(s, o.card), whose = owner !== null && owner !== pi ? `${s.players[owner].name}'s ` : 'the ';
  if (o.k === 'boost') { L.boost[o.card] = Math.min(2, (L.boost[o.card] || 0) + 1); legChange(s, `${p.name} boosts the ${nm}: it pays ${L.boost[o.card]}${legComp(s) ? ' coin' + (L.boost[o.card] === 1 ? '' : 's') : ''} when another player plays it.`); }
  else if (o.k === 'recruit') { if (L.reset) { L.claim[o.card] = pi; legChange(s, `${p.name} takes ${whose}${nm}.`); } else { L.conv[o.card] = legSuitsOf(s, pi)[0]; legChange(s, `${p.name} recruits ${whose}${nm} into ${legSuitsText(s, pi)}.`); } }
  else if (o.k === 'wild') { L.conv[o.card] = 'W'; const two = o.card2 && !L.torn.includes(o.card2) && !L.sig[o.card2]; if (two) L.conv[o.card2] = 'W'; legChange(s, `${p.name} turns ${whose}${nm}${two ? ' and ' + cardName(o.card2) : ''} wild.`); }
  else if (o.k === 'tear') { L.torn.push(o.card); delete L.conv[o.card]; delete L.boost[o.card]; delete L.claim[o.card]; legChange(s, `${p.name} tears up ${whose}${nm} permanently.`); }
}
export function legPending(s) {
  const L = s.leg; if (!L) return [];
  if (L.pick) for (const i of Object.keys(L.pick.q)) legFront(s, +i);
  const out = L.pick ? Object.keys(L.pick.q).map(Number).filter((i) => L.pick.q[i].length) : [];
  if (L.shop) s.players.forEach((_, i) => { if (!L.shop.done[i] && !out.includes(i)) out.push(i); });
  const t = s.phase === 'show' ? legDraftTurn(s) : -1;
  if (t >= 0 && !out.includes(t)) out.push(t);
  return out;
}
export function legacyAfter(s) {
  useGame(s);
  if (!legOn(s) || s.over || s.phase !== 'show') return;
  const L = s.leg, n = s.players.length, k = s.handNo, last = k >= L.total && !legMore(s), co = L.kind === 'coop', F = L.flags, caps = legCaps(s);
  for (const i of legPending(s)) legForce(s, i);
  L.pick = null; L.draft = null; L.notes = []; L.extra = [];
  const comp = legComp(s);
  const note = (pi, pts, why) => { addScore(s, pi, pts, why); L.notes.push(`${s.players[pi].name}: +${pts} ${why}`); L.extra.push({ p: pi, n: pts, why }); };
  const tot = s.show.hands.map((h) => h.total), hi = Math.max(...tot), lo = Math.min(...tot);
  const own4 = (h) => h.total - (h.speedFrom != null ? h.speedScore : 0); // the hand without a crib passed to it
  { const R = legRec(s), bh = s.show.hands.reduce((a, h) => (own4(h) > own4(a) ? h : a)), bn = own4(bh); if (bn > 0 && (!R.hand || bn > R.hand.n)) R.hand = { who: s.players[bh.p].name, n: bn, game: legGameNo(s) }; }
  const winners = s.show.hands.filter((h) => h.total === hi).map((h) => h.p);
  if (comp) { for (const h of s.show.hands) { if (own4(h) >= (n === 2 ? 20 : 18)) legTrophy(s, h.p, 'highroller'); if (h.speedFrom != null && h.speedScore >= 10) legTrophy(s, h.p, 'cribking'); } const cr = s.show.crib; if (cr && cr.owner != null && cr.total >= 10) legTrophy(s, cr.owner, 'cribking'); }
  // Own-suit bonuses at the show.
  s.players.forEach((p, i) => {
    const kept = p.kept || [], mine = legScoringCards(kept, s.starter).filter((c) => legOwns(s, i, c)).length;
    if (mine && !comp) note(i, Math.min(mine, caps.show), `own suit (${mine} scoring card${mine === 1 ? '' : 's'}${mine > caps.show ? ', limit ' + caps.show : ''})`);
    // Each suit power pays its level at the show, on a condition met in about three hands in ten, so the four are worth the same.
    const hl = legPower(s, i, 'H'), dl = legPower(s, i, 'D'), tl = legPower(s, i, 'S'), cl0 = legPower(s, i, 'C'), handOf = (x) => (s.show.hands.find((h) => h.p === x) || { total: 0 }).total;
    if (tl && legPairs(kept, s.starter).some((sub) => sub.some((c) => legIs(s, c, 'S', i)))) note(i, tl, 'Thieves (a pair with a spade)');
    if (cl0 && kept.some((c) => legIs(s, c, 'C', i)) && handOf(i) > handOf((i + 1) % n)) note(i, cl0, `Saboteurs (beat ${s.players[(i + 1) % n].name}'s hand)`);
    if (hl && kept.filter((c) => legIs(s, c, 'H', i)).length >= 2) note(i, hl, 'Guardians (two hearts held)');
    if (dl) { const f = legFifteens(kept, s.starter).filter((sub) => sub.some((c) => legIs(s, c, 'D', i))).length; if (f >= 2) note(i, dl, `Merchants (${f} fifteens with a diamond)`); }
    if (F.loyaljacks) { const j = kept.filter((c) => rankOf(c) === 11 && legOwns(s, i, c)).length; if (j) note(i, j, 'loyal jacks'); }
    if (F.hometurf && s.starter && SUIT_SYM[s.starter[1]] && legOwns(s, i, s.starter)) note(i, 2, 'home turf');
  });
  if (comp) s.players.forEach((p, i) => { if (!L.talents[i].length) return; const x = legTalentView(s, i, p.kept || [], s.starter); for (const key of L.talents[i]) { const v = legTalentPay(s, i, key, x); if (v) note(i, v, TALENTS[key][0] + (L.sharp[i][key] ? ', sharpened' : '')); } });
  // Bounty: beat the campaign leader's hand.
  const cl = legLeader(s);
  if (cl !== null && !co && !comp) { const lt = (s.show.hands.find((h) => h.p === cl) || {}).total; if (lt != null) for (const h of s.show.hands) if (h.p !== cl && h.total > lt) note(h.p, 2, `bounty (beat ${s.players[cl].name}'s hand)`); }
  if (F.tithe && s.crib && s.crib.length) {
    const co2 = s.show.crib && s.show.crib.owner != null ? s.show.crib.owner : s.dealer, t = Math.min(2, s.crib.filter((c) => legOwns(s, co2, c)).length);
    if (t) note(co2, t, 'tithe');
  }
  if (L.mission && L.mission.key === 'hand') for (const h of s.show.hands) if (own4(h) >= L.mission.n) legMissionDone(s, h.p);
  // Events that resolve at the show.
  const ev = L.event;
  if (ev && ev.key === 'limbo') { const lows = s.show.hands.filter((h) => h.total === lo); if (lows.length === 1) note(lows[0].p, 10, 'Limbo (lowest hand)'); else L.notes.push('Limbo: a tie for the lowest hand, so nobody scores it.'); }
  if (ev && ev.key === 'hill' && s.players[ev.who]) {
    if (winners.length === 1 && winners[0] === ev.who) note(ev.who, 6, 'King of the Hill (best hand)');
    else s.players.forEach((_, i) => { if (i !== ev.who) note(i, 3, 'King of the Hill (leader beaten)'); });
  }
  if (ev && ev.key === 'topsy' && hi > lo) {
    const top = s.show.hands.filter((h) => h.total === hi), bot = s.show.hands.filter((h) => h.total === lo);
    if (top.length === 1 && bot.length === 1) {
      const d = hi - lo, a = top[0].p, b = bot[0].p;
      addScore(s, a, -d, 'topsy-turvy'); addScore(s, b, d, 'topsy-turvy');
      L.notes.push(`Topsy-Turvy: ${s.players[a].name} (${hi}) and ${s.players[b].name} (${lo}) swap their hand points.`);
    }
  }
  const roundEnd = k % n === 0; // a twist is settled when its round ends
  let pactBox = null;
  if (ev && ev.key === 'pact') {
    ev.sum += tot.reduce((a, x) => a + x, 0);
    if (!roundEnd) L.notes.push(`The Pact: ${ev.sum} of ${ev.goal} so far.`);
    else if (ev.sum >= ev.goal) {
      const box = legHas(s, 'boxes') ? (L.boxes || []).find((b) => !b.open) : null;
      legBook(s, `The Pact is kept: ${ev.sum} against a goal of ${ev.goal}.`);
      if (box && !last) pactBox = box; // opened below, once this hand's other choices are set out
      else if (box && legMore(s)) { L.flags.pactbox = true; legNews(s, 'The Pact is kept', `The hands added up to ${ev.sum}, against a goal of ${ev.goal}. A sealed box opens when the next game begins.`); }
      else { s.players.forEach((_, i) => legCoin(s, i, 5, 'the Pact kept')); legNews(s, 'The Pact is kept', `The hands added up to ${ev.sum}, against a goal of ${ev.goal}. Everyone gets 5 coins.`); }
    } else {
      const pool = LEG_SCARS.filter((x) => !s.cfg.mods[x] && legCanMod(s, x));
      if (pool.length) { const key = pool[rnd(pool.length)], nm = LEG_RULES[key] ? LEG_RULES[key][0] : key; s.cfg.mods[key] = true; L.scars.push({ key, hand: k }); legBook(s, `The Pact is broken: ${ev.sum} against a goal of ${ev.goal}. ${nm} is on for the rest of the campaign.`); pushFx(s, 'legacy', 'The Pact is broken', `The hands added up to ${ev.sum}, short of ${ev.goal}.\n${nm} is now on for the rest of the campaign.${LEG_RULES[key] ? '\n' + LEG_RULES[key][1] : ''}`); }
      else { s.players.forEach((_, i) => legCoin(s, i, -3, 'the Pact broken')); legBook(s, `The Pact is broken: ${ev.sum} against a goal of ${ev.goal}. Everyone loses 3 coins.`); legNews(s, 'The Pact is broken', `The hands added up to ${ev.sum}, short of ${ev.goal}. Everyone loses 3 coins.`); }
    }
  }
  if (ev && ev.key === 'lowround' && roundEnd) {
    const gain = s.players.map((p, i) => p.score - ev.start[i]), min = Math.min(...gain), lows = gain.map((g, i) => (g === min ? i : -1)).filter((i) => i >= 0);
    if (lows.length === 1) note(lows[0], 15, `Slow Lane (fewest points this round: ${min})`); else L.notes.push('Slow Lane: a tie for the fewest points this round, so nobody scores it.');
  }
  if (ev && ev.key === 'revolution' && ev.cond === 'lastwins' && winners.length === 1 && winners[0] === ev.who && hi > lo) ev.met = true;
  if (ev && ev.key === 'revolution' && roundEnd) {
    if (ev.met) { legBook(s, 'The revolution is put down: suits stay where they are.'); legNews(s, 'Revolution averted', 'The condition was met. Every suit stays with its owner.'); }
    else {
      for (const su of SUITS4) if (L.suitOwner[su] != null) L.suitOwner[su] = (L.suitOwner[su] + 1) % n;
      const text = s.players.map((p, i) => `${p.name} now owns ${legSuitsText(s, i)}`).join('. ') + '.';
      legBook(s, 'Cribbage Revolution! ' + text); pushFx(s, 'legacy', 'Cribbage Revolution!', 'The condition was not met, so every suit passes to the next player. ' + text);
    }
  }
  if (co) {
    const team = teamTotal(s), goal = legGoal(s, k), met = team >= goal;
    L.hist.push({ hand: k, team, goal, met });
    log(s, `Team total ${team} against a goal of ${goal}: ${met ? 'on track' : 'behind'}.`);
    if (!met && !last) {
      const pool = LEG_SCARS.filter((x) => !s.cfg.mods[x]);
      if (pool.length) { const key = pool[rnd(pool.length)]; s.cfg.mods[key] = true; L.scars.push({ key, hand: k }); legBook(s, `The team fell behind and gains a scar: ${key} is on for the rest of the campaign.`); pushFx(s, 'legacy', 'The team gains a scar', `The team is behind its goal, so the ${key} rule is now on for the rest of the campaign. Look it up in the Legacy panel.`); }
    }
  }
  if (last) return;
  const q = {}, taken = new Set(), can = L.torn.length < MAX_TORN;
  for (let i = 0; i < n; i++) q[i] = [];
  // End of a lap: the player in last place makes a permanent rule change.
  // In a campaign that is the end of each game; in a one-off game, the end of each lap.
  if (legHas(s, 'twists') && (L.camp ? k >= L.total : k % n === 0)) {
    const ht = (i) => { const h = s.show.hands.find((x) => x.p === i); return h ? h.total : 0; };
    const ch = s.players.map((_, i) => i).sort((a, b) => s.players[a].score - s.players[b].score || ht(a) - ht(b) || a - b)[0];
    const opts = shuffle(legRuleKeys(s)).slice(0, 3).map((key) => ({ k: 'rule', key, name: LEG_RULES[key][0], desc: LEG_RULES[key][1] }));
    if (opts.length) q[ch].push({ type: 'rule', title: co ? 'The team is yours to steer: make a permanent rule change' : 'You are in last place: make a permanent rule change', opts });
  }
  // The next round has a twist: the player in last place chooses it from two.
  if (legHas(s, 'twists') && k % n === 0 && k + 1 <= L.total) {
    const ht = (i) => { const h = s.show.hands.find((x) => x.p === i); return h ? h.total : 0; };
    const ch = s.players.map((_, i) => i).sort((a, b) => s.players[a].score - s.players[b].score || ht(a) - ht(b) || a - b)[0];
    const keys = []; for (const key of shuffle(legEventPool(s))) if (!keys.includes(key) && keys.length < 2) keys.push(key);
    if (keys.length === 2) q[ch].push({ type: 'event', title: co ? 'Choose the twist for the next round' : 'You are in last place: choose the twist for the next round', opts: keys.map((key) => ({ k: 'event', key, name: LEG_EVENTS[key][0], desc: LEG_EVENTS[key][1] })) });
  }
  if (comp) { if (legHas(s, 'draft') && k % n === 0) legDraftOpen(s); } // once a round, so everyone has dealt once since the last
  else for (const h of s.show.hands) {
    const win = h.total === hi;
    const kinds = co ? (win ? ['recruit', 'train', 'boost'] : ['boost', 'boost']) : win ? ['recruit', 'train', 'boost'] : h.total === lo && can ? ['boost', 'wild', 'tear'] : ['boost', 'wild', 'boost'];
    q[h.p].push(legCardSet(s, h.p, kinds, win ? 'Best hand: make a permanent change' : 'Make a permanent change', taken));
  }
  if (!comp) for (let i = 0; i < n; i++) if (L.done[i]) q[i].push(legCardSet(s, i, ['recruit', 'train', 'boost'], 'Mission complete: an extra pick', taken));
  for (let i = 0; i < n; i++) q[i] = q[i].filter((x) => x.opts.length);
  L.pick = { q };
  for (let i = 0; i < n; i++) if (s.players[i].bot) while (q[i].length) { const set = q[i].shift(); legApply(s, i, set.opts[rnd(set.opts.length)]); }
  if (pactBox && !pactBox.open) legOpenBox(s, pactBox, 'the table kept the Pact.');
  if (legHas(s, 'boxes')) legBoxCheck(s, { bighand: hi >= (n === 2 ? 16 : 14), zero: lo === 0 });
  legReveal(s);
}
export function applyLegacy(s, pi, idx, force = false, drop = null) {
  useGame(s);
  if (!legOn(s)) return 'No pick is open.';
  const q0 = s.leg.pick && s.leg.pick.q[pi];
  if ((!q0 || !q0.length) && s.phase === 'show' && s.leg.draft) { const err = legDraftTake(s, pi, idx | 0, drop); if (err) return err; legDraftBots(s); legBoxCheck(s); legReveal(s); return null; }
  if (!s.leg.pick) return 'No pick is open.';
  if (s.phase !== 'show' && !s.leg.pick.setup && !force) return 'No pick is open.';
  const q = s.leg.pick.q[pi];
  if (!q || !q.length) return 'You have no pick to make.';
  const set = legFront(s, pi);
  if (!set) return null;
  if (!set.opts.length) { q.shift(); return null; }
  const o = set.opts[idx | 0];
  if (!o || idx < 0) return 'That is not on offer.';
  q.shift(); legApply(s, pi, o);
  if (s.phase === 'collapse') { legCollapseRun(s); if (s.leg.colDone) startHand(s); return null; }
  legBoxCheck(s); legReveal(s);
  return null;
}
// Placing in a finished game, 0 for first: the winners, then the rest by score (coins split a tie). Equal players share the higher place.
export function legPlaces(scores, winners, coins) {
  const key = (i) => (winners.includes(i) ? 1e12 : 0) + scores[i] * 1e5 + (coins ? coins[i] : 0);
  return scores.map((_, i) => scores.filter((_, j) => key(j) > key(i)).length);
}
function legFinish(s) {
  const L = s.leg, second = !!(L.event && L.event.key === 'second');
  legEndEvent(s);
  s.over = true; s.phase = 'over';
  if (L.kind === 'coop') {
    const team = teamTotal(s), goal = legGoal(s, L.total);
    s.winners = team >= goal ? s.players.map((_, i) => i) : [];
    legBook(s, `Game over. Team total ${team} against a goal of ${goal}: ${s.winners.length ? 'the team wins!' : 'the team falls short.'}`);
  } else {
    const marks = [...new Set(s.players.map((p) => p.score))].sort((a, b) => b - a), max = second && marks.length > 1 ? marks[1] : marks[0], tied = s.players.map((p, i) => (p.score === max ? i : -1)).filter((i) => i >= 0);
    const rich = Math.max(...tied.map((i) => s.players[i].coins || 0));
    s.winners = legCoinsOn(s) ? tied.filter((i) => (s.players[i].coins || 0) === rich) : tied;
    s.places = legPlaces(s.players.map((p) => p.score), s.winners, legCoinsOn(s) ? s.players.map((p) => p.coins || 0) : null);
    legBook(s, `Game over. ${s.winners.map((i) => s.players[i].name).join(' and ')} win${s.winners.length > 1 ? '' : 's'} with ${max}${tied.length > s.winners.length ? ', ahead on coins' : ''}${second && marks.length > 1 ? `: second place wins, behind ${marks[0]}` : ''}.`);
    if (s.winners.length === 1 && !second) { const w = s.winners[0], next = Math.max(...s.players.map((p, i) => (i === w ? -1e9 : p.score))); if (max - next >= 15) legTrophy(s, w, 'sweep'); if (L.burden && L.burden.p === w) legTrophy(s, w, 'underdog'); }
  }
}

export function nextHand(s) {
  useGame(s);
  if (s.phase !== 'show' || s.over) return;
  if (legOn(s)) {
    { let guard = 0; while (legPending(s).length && guard++ < 40) legForce(s, legPending(s)[0]); } // anyone who never picked gets a default
    if (s.handNo >= s.leg.total) { legFinish(s); return; }
  }
  if (s.cfg.mods.tornado && s.handNo % 4 === 0 && s.players.length > 1) {
    const sc = s.players.map((x) => x.score), pv = s.players.map((x) => x.prev), n = s.players.length;
    s.players.forEach((x, i) => { x.score = sc[(i + n - 1) % n]; x.prev = pv[(i + n - 1) % n]; });
    log(s, 'Tornado! Every score moves to the next player: ' + s.players.map((x) => `${x.name} ${x.score}`).join(', ') + '.');
    pushFx(s, 'tornado', 'Tornado!', 'Every score moves one seat to the left: ' + s.players.map((x) => `${x.name} ${x.score}`).join(', ') + '.');
  }
  s.dealer = (s.dealer + 1) % s.players.length;
  startHand(s);
}

// ---------- per-player view ----------
// Enhancements a player may see: their own hand, anything already played, and everything at the show.
function visibleEnh(s, pi, showing) {
  const out = {};
  if (!s.enh) return out;
  const see = (c) => { if (s.enh[c]) out[c] = s.enh[c]; };
  if (pi >= 0) s.players[pi].hand.forEach((c) => { if (c !== s.players[pi].blind) see(c); });
  if (s.peg) s.peg.table.forEach((e) => see(e.card));
  if (showing) { s.players.forEach((p) => p.kept.forEach(see)); s.crib.forEach(see); }
  return out;
}

export function pendingPlayers(s) {
  useGame(s);
  const all = s.players.map((_, i) => i);
  if (s.phase === 'rps') return all.filter((i) => !(i in s.rps));
  if (s.phase === 'auction') return all.filter((i) => !(i in s.bids));
  if (s.phase === 'draft') return [s.draftOrder[s.draftTurn]];
  if (s.phase === 'wheel') return all.filter((i) => !(i in s.wheel));
  if (s.phase === 'pass') return all.filter((i) => !s.players[i].passCard);
  if (s.phase === 'discard') { const pend = all.filter((i) => !s.players[i].discarded); return speedoOn(s) && pend.length === 2 ? [1 - s.dealer] : pend; }
  if (s.phase === 'gift') return all.filter((i) => !(i in s.giftPick));
  if (s.phase === 'draw') return all.filter((i) => !(i in s.drawn));
  if (s.phase === 'vote') return s.vote ? voters(s).filter((i) => !(i in s.vote.votes)) : [];
  if (s.phase === 'legauc' || s.phase === 'legstart') return legPhasePending(s);
  if (s.phase === 'collapse') return legPending(s);
  if (s.phase === 'show' && s.leg && (s.leg.pick || s.leg.draft)) return legPending(s);
  if (s.phase === 'pick') return [s.dealer];
  if (s.phase === 'peg') return [s.peg.turn];
  if (s.phase === 'gamble') return all.filter((i) => !(i in s.gamble));
  if (s.phase === 'cut') return all.filter((i) => !(i in s.cutPick));
  return [];
}

function legView(s, pi) {
  const L = s.leg, k = s.handNo, set = pi >= 0 ? legFront(s, pi) : null, caps = legCaps(s), co = L.kind === 'coop', comp = !co;
  const H = (f) => legHas(s, f), suitsOn = H('suits'), D = L.draft, A = L.auc;
  const feats = comp ? L.plan.flat().filter(H).map((f) => ({ key: f, name: LEG_NEW[f][0], desc: LEG_NEW[f][1] })) : [];
  const talent = (key) => ({ key, name: TALENTS[key][0], desc: TALENTS[key][1](s.players.length) });
  const held = (key, i) => ({ ...talent(key), sharp: L.sharp[i][key] ? SHARP : 0 });
  const dItem = (o, i) => ({ i, k: o.k, key: o.key, title: o.k === 'purse' ? 'The purse' : TALENTS[o.key][0], desc: o.k === 'purse' ? `Take ${PURSE} coins from every other player.` : talent(o.key).desc, by: o.by, can: pi >= 0 && legDraftCan(s, pi, o), cost: legDraftCost(s, o, pi) });
  return {
    kind: L.kind, laps: s.cfg.legacy.laps, total: L.total, hand: k, camp: L.camp, torn: L.torn.slice(), scars: L.scars.slice(), hist: L.hist.slice(),
    alt: { ...L.alt }, canFlip: legCanFlip(s, pi), flipped: !!L.flipBy[pi],
    reset: L.reset ? L.reset.stage : null, claim: L.reset ? { ...L.claim } : null,
    comp, chap: L.chap, chapters: comp && L.camp ? legChapView(L.plan, L.chap) : [], collapse: legColView(s, pi), feats, has: Object.fromEntries(LEG_FEATS.map((f) => [f, H(f)])), more: comp && L.chap < LEG_CHAPTERS,
    trophies: comp && L.camp ? legTrophyView(s, L.trophies) : [], sharp: comp ? L.sharp.map((x) => ({ ...x })) : [], capMin: SIG_CAP_MIN,
    coins: comp && H('coins') ? s.players.map((p) => p.coins || 0) : null, srCost: legSrCost(s),
    auc: s.phase === 'legauc' && A ? { stage: A.stage, bid: pi in A.bids ? A.bids[pi] : null, winner: A.winner, waiting: legPhasePending(s).map((i) => s.players[i].name) } : null, aucLast: L.aucLast,
    sr: s.phase === 'legstart' && L.sr ? { p: L.sr.p } : null,
    draft: D && s.phase === 'show' ? { row: D.row.map(dItem), order: D.order.slice(), turn: legDraftTurn(s), cost: legDraftCost(s, {}, pi) } : null,
    talents: comp ? L.talents.map((t, i) => t.map((key) => held(key, i))) : null, slots: L.slots.slice(), extra: L.extra.slice(), nextDraft: comp && H('draft') ? (s.players.length - (k % s.players.length)) % s.players.length : null,
    suitOwner: suitsOn ? { ...L.suitOwner } : {}, conv: { ...L.conv }, boost: { ...L.boost }, wildFives: legWildFives(s), wildRank: L.event && L.event.key === 'wildrank' ? L.event.rank : null, caps,
    boons: Object.entries(L.boons || {}).map(([i, key]) => ({ p: +i, name: LEG_BOONS[key][0], desc: LEG_BOONS[key][1] })),
    burden: L.burden ? { p: L.burden.p, by: L.burden.by, name: LEG_BURDENS[L.burden.key][0], desc: LEG_BURDENS[L.burden.key][1] } : null,
    suits: s.players.map((_, i) => (suitsOn ? legSuitsOf(s, i) : [])),
    rules: L.rules.map((r) => ({ ...r, name: LEG_RULES[r.key][0], desc: LEG_RULES[r.key][1] })),
    mission: L.mission ? { text: L.mission.text, done: Object.keys(L.done).map(Number) } : null,
    event: L.event ? { name: LEG_EVENTS[L.event.key][0], desc: LEG_EVENTS[L.event.key][1] + (L.event.note || '') + (L.event.condText ? ` Condition: ${L.event.condText}.` : '') } : null,
    notes: L.notes.slice(), book: L.book.slice(-20), picks: LEG_PICKS,
    team: co ? teamTotal(s) : null, goal: co ? legGoal(s, k) : null, finalGoal: co ? legGoal(s, L.total) : null,
    boxes: H('boxes') ? (L.boxes || []).map((b) => (b.open ? { cond: BOX_CONDS[b.cond](s), open: b.open, why: b.why || '', name: BOX_ITEMS[b.item][0], desc: BOX_ITEMS[b.item][1] } : { cond: BOX_CONDS[b.cond](s), open: 0 })) : [],
    maxLvl: L.maxLvl, leader: comp ? null : legLeader(s), finale: !!(L.camp && L.camp.game >= L.camp.games),
    powers: H('powers') ? SUITS4.filter((su) => L.pw[su]).map((su) => ({ suit: su, owner: L.suitOwner[su], lvl: L.pw[su], name: LEG_POWERS[su][0], desc: LEG_POWERS[su][1](L.pw[su], co) + (L.reset ? ' Since the Clean Slate, this works with any card you own, whatever its suit.' : '') })) : [],
    sig: H('sig') ? Object.fromEntries(Object.entries(L.sig).map(([c, v]) => [c, { name: v.name, by: v.by, stars: v.stars || 0, captured: !!v.captured, ab: comp && v.ab ? LEG_ABIL[v.ab][0] : null, abDesc: comp && v.ab ? LEG_ABIL[v.ab][1] : null }])) : {}, sigPts: SIG_PTS,
    pick: set && (s.phase === 'show' || L.pick.setup) ? { type: set.type, title: set.title, opts: set.opts, more: L.pick.q[pi].length - 1 } : null,
    shop: L.shop ? { done: pi < 0 || !!L.shop.done[pi], waiting: s.players.filter((_, i) => !L.shop.done[i]).map((p) => p.name), items: pi < 0 ? [] : L.shop.items[pi].map((o, i) => {
      const tr = o.k === 'train' ? legTrainSuit(s, pi) : null, no = legShopNo(s, pi, o);
      const names = o.cards.map(cardName), list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      return { i, k: o.k, cards: o.cards, cost: o.cost, got: o.got, no, title: list ? `${LEG_SHOP[o.k][0]} the ${list}` : LEG_SHOP[o.k][0],
        choose: o.k === 'sharpen' && !o.got ? legSharpable(s, pi).map(talent) : null,
        desc: tr && !o.got ? `${LEG_POWERS[tr][0]} to level ${L.pw[tr] + 1}: ${LEG_POWERS[tr][1](L.pw[tr] + 1, co)}` : LEG_SHOP[o.k][2] };
    }) } : null,
    perks: {},
    waiting: s.phase === 'show' || (L.pick && L.pick.setup) || L.shop ? legPending(s).filter((i) => i !== pi).map((i) => s.players[i].name) : [],
  };
}

export function viewFor(s, pi) {
  useGame(s);
  const me = pi >= 0 ? s.players[pi] : null;
  const showing = s.phase === 'show' || (s.phase === 'over' && s.show);
  const myTurn = s.phase === 'peg' && me && s.peg.turn === pi;
  const hide = (c) => (me && c === me.blind ? '??' : c);
  const playable = myTurn ? me.hand.filter((c) => canPlayCard(s, c, me.blind)) : [];
  const canBust = myTurn && s.cfg.mods.bust && !playable.length;
  const hideStarter = s.event === 'blackout' && s.phase === 'peg' && !(s.cfg.mode === 'nine' && pi === s.dealer);
  const view = {
    phase: s.phase, handNo: s.handNo, dealer: s.dealer, limit: s.limit, cfg: s.cfg, me: pi,
    players: s.players.map((p, i) => ({ name: p.name, bot: p.bot, score: p.score, prev: p.prev || 0, cards: p.hand.length, open: s.phase === 'peg' && s.leg && s.leg.event && s.leg.event.key === 'openhand' && i !== pi ? p.hand.map((c) => (c === p.blind ? '??' : c)) : null,
      role: s.cfg.mods.teams && s.players.length === 4 ? (i % 2 ? 'Team 2' : 'Team 1') : s.captain != null && s.cfg.mods.captain ? (i === s.captain ? `Captain, to ${goalOf(s, i)}` : 'Crew') : '' })),
    needGift: s.phase === 'gift' && !!me && !(pi in s.giftPick), gift: s.gift && pi >= 0 ? s.gift[pi] || null : null,
    needDraw: s.phase === 'draw' && !!me && !(pi in s.drawn), drawRound: s.phase === 'draw' ? s.drawRound || 1 : 0, speed: me ? (s.cfg.mods.passcrib ? me.gave : me.speed) || null : null, speedFor: me && s.cfg.mods.passcrib && me.gave ? (pi + 1) % s.players.length : -1,
    benched: me && s.phase === 'peg' && legBanned(s) ? me.kept.filter((c) => !me.hand.includes(c) && !isJoker(c) && rankOf(c) === legBanned(s)) : null,
    vote: s.phase === 'vote' && s.vote ? { round: s.vote.round, need: pi >= 0 && voters(s).includes(pi) && !(pi in s.vote.votes) } : null,
    pending: pendingPlayers(s),
    hand: me ? me.hand.map(hide) : [],
    need: s.phase === 'discard' && me && !me.discarded && !(speedoOn(s) && pi === s.dealer && !s.players[1 - pi].discarded) ? discardNeed(s, pi) : null,
    needPass: s.phase === 'pass' && !!me && !me.passCard,
    cribCount: s.crib.length,
    openCrib: s.cfg.mods.open && s.phase !== 'discard' && s.phase !== 'pass' ? s.cribFrom : null,
    starter: hideStarter ? null : s.starter, starter2: hideStarter ? null : s.starter2, cut2: hideStarter ? null : s.cut2 || null, blackout: hideStarter,
    mystery: !!(me && me.mystery),
    side: s.phase === 'pick' && pi === s.dealer ? s.side : null,
    sideCount: s.side.length,
    peg: s.peg ? { count: s.peg.count, seq: s.peg.seq.map((e) => ({ p: e.p, card: e.card, as: isJoker(e.card) ? e.rank || 0 : undefined })), prev: s.peg.prev && !s.peg.seq.length ? s.peg.prev.map((e) => ({ p: e.p, card: e.card, as: isJoker(e.card) ? e.rank || 0 : undefined })) : null, table: s.peg.table, turn: s.peg.turn, dir: s.peg.dir, bomb: s.peg.bomb } : null,
    playable: playable.map(hide),
    canGo: canBust,
    bustable: canBust ? me.hand.filter((c) => c !== me.blind) : [],
    poison: s.poison, magic: s.magic || 0, toasts: s.toasts || [], cursed: s.cursed || null, pot: s.cfg.mods.pot ? s.pot || 0 : 0, hotSuit: s.phase === 'peg' ? s.hotSuit || null : null, snap: !!s.snap && s.phase === 'peg',
    boss: s.boss ? { name: BOSSES[s.boss][0], text: BOSSES[s.boss][1] } : null,
    catalog: { perks: s.cfg.mods.shop ? PERKS : null, bosses: s.cfg.mods.boss ? BOSSES : null, enhance: s.cfg.mods.enhance ? ENHANCE : null, maxPerks: MAX_PERKS },
    enh: visibleEnh(s, pi, showing),
    shop: s.cfg.mods.shop ? { coins: s.players.map((p) => p.coins || 0), perks: s.players.map((p) => (p.perks || []).map((x) => x.key)), offers: s.phase === 'show' && me && s.shop ? s.shop[pi] || [] : [] } : null,
    levels: s.cfg.mods.levels ? s.players.map((p) => p.levels || {}) : null,
    tokens: s.cfg.mods.tokens && me ? me.tokens || {} : null, again: !!(s.peg && s.peg.again === pi && pi >= 0),
    slots: s.slots || [], fx: s.fx || [], hot: s.hot == null ? -1 : s.hot, meteor: s.meteor || 0,
    cribOwner: s.cribOwner == null ? -1 : s.cribOwner,
    needBid: s.phase === 'auction' && !!me && !(pi in s.bids), maxBid: me ? Math.min(10, me.score) : 0,
    draftRow: s.phase === 'draft' ? s.draftRow : null, draftTurn: s.phase === 'draft' ? s.draftOrder[s.draftTurn] : -1,
    wheelAsk: s.phase === 'wheel' && me && !(pi in s.wheel) ? previewFor(s, pi) : null,
    whack: s.whack ? { id: s.whack.id, card: s.whack.card } : null, bonus: me ? me.bonus || [] : [],
    trivia: s.trivia ? { id: s.trivia.id, cards: s.trivia.cards, options: s.trivia.options, asker: s.trivia.asker, can: pi >= 0 && pi !== s.trivia.asker && !s.trivia.wrong.includes(pi) } : null,
    critter: s.critter ? { id: s.critter.id, kind: s.critter.kind, tapped: s.critter.kind === 'gold' && s.critter.tapped.includes(pi) } : null,
    event: s.event ? { name: EVENTS[s.event][0], text: EVENTS[s.event][1] } : null,
    needRps: s.phase === 'rps' && !!me && !(pi in s.rps), rps: s.rpsShown || null,
    cut: s.phase === 'cut' && me && !(pi in s.cutPick) ? { cards: me.kept, options: cutOptions(s, pi) } : null,
    gamble: s.phase === 'gamble' && me && !(pi in s.gamble) ? previewFor(s, pi) : null,
    show: showing ? s.show : null,
    legacy: legOn(s) ? legView(s, pi) : null,
    pops: s.pops && s.pops.hand === s.handNo && (s.phase === 'peg' || s.phase === 'show' || s.over) ? s.pops : null,
    log: s.log.slice(-40), ready: s.ready, over: s.over, winners: s.winners, places: s.places || null, sudden: s.sudden,
  };
  if (view.legacy) {
    // Which cards are flipped is only told for cards this player can already see, so a flip never gives a hidden card away.
    const L = s.leg, seen = JSON.stringify({ ...view, legacy: null, log: null }), face = {};
    for (const c of Object.keys(L.face)) if (seen.includes('"' + c + '"')) face[c] = L.face[c];
    view.legacy.face = face;
  }
  return view;
}

// ---------- bots ----------
function combos(arr, k) {
  const out = [];
  const rec = (start, pick) => {
    if (pick.length === k) { out.push(pick.slice()); return; }
    for (let i = start; i < arr.length; i++) { pick.push(arr[i]); rec(i + 1, pick); pick.pop(); }
  };
  rec(0, []);
  return out;
}
function cribHeur(cards) {
  let h = 0;
  for (const c of cards) { if (isJoker(c)) h += 4; else if (rankOf(c) === 5) h += 1; }
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (isJoker(a) || isJoker(b)) continue;
    if (rankOf(a) === rankOf(b)) h += 2;
    if (valOf(a) + valOf(b) === 15) h += 2;
    if (Math.abs(rankOf(a) - rankOf(b)) === 1) h += 0.5;
  }
  return h;
}
function keepValue(cards, o, poison) {
  const real = cards.filter((c) => !isJoker(c));
  return core(real, null, o).total + 5 * (cards.length - real.length) - 3 * (poison ? real.filter((c) => rankOf(c) === poison).length : 0);
}

export function botDiscard(s, pi) {
  useGame(s);
  const p = s.players[pi], need = discardNeed(s, pi), nine = s.cfg.mode === 'nine';
  const sign = (s.cfg.mods.roulette ? 0 : pi === (s.cribOwner != null ? s.cribOwner : s.dealer) ? 1 : -1) * (s.cfg.mods.rockcrib ? -1 : 1);
  const o = { crib: false, fivePlus: nine, trump: false, poker: s.cfg.mods.poker };
  const out = need.crib + need.side;
  // Limbo: now and then a bot goes for the lowest hand instead.
  const evk = s.leg && s.leg.event ? s.leg.event.key : '', top = evk === 'second' && legLeadNow(s) === pi && s.players.filter((x) => x.score === p.score).length === 1; // the leader no longer wants points
  if (!need.side && ((evk === 'limbo' || evk === 'lowround') ? rnd(100) < 35 : top && rnd(100) < 70)) {
    let low = null;
    for (const d of combos(p.hand.filter((c) => c !== p.blind), out)) { if (!tossOk(s, pi, d)) continue; const v = keepValue(p.hand.filter((c) => !d.includes(c)), o, s.poison) + rnd(100) / 1000; if (!low || v < low.v) low = { v, crib: d, side: undefined }; }
    if (low) return low;
  }
  if (need.pass != null) {
    // Pass the Crib: keep the best four, and mind what the other four are worth to whoever gets them.
    const friend = mates(s, pi).includes(need.pass) || (s.leg && s.leg.kind === 'coop');
    let bk = null;
    for (const k of combos(p.hand, 4)) {
      if (p.blind && !k.includes(p.blind)) continue;
      const give = p.hand.filter((c) => !k.includes(c));
      const v = keepValue(k, o, s.poison) + (s.leg && s.leg.talents && s.leg.kind === 'comp' ? legTalentPts(s, pi, k, s.leg.talents[pi]) : 0)
        + (friend ? 0.9 : -0.9) * (scoreShow(give.filter((c) => !isJoker(c)), null, { crib: true }).total + 5 * give.filter(isJoker).length) + rnd(100) / 1000;
      if (!bk || v > bk.v) bk = { v, give };
    }
    return { crib: [], side: undefined, sides: bk.give };
  }
  if (need.speed) {
    // Super Speed Crib: forced crib cards first, then the best playing hand, then the best speed crib from what is left.
    const f = forcedRanks(s.cfg.mods), open = p.hand.filter((c) => c !== p.blind);
    const crib = open.filter((c) => !isJoker(c) && f.includes(rankOf(c))).slice(0, 2);
    let bk = null;
    for (const k of combos(p.hand.filter((c) => !crib.includes(c)), 4)) {
      if (p.blind && !k.includes(p.blind)) continue;
      const v = keepValue(k, o, s.poison) + rnd(100) / 1000;
      if (!bk || v > bk.v) bk = { v, k };
    }
    const rest = open.filter((c) => !crib.includes(c) && !bk.k.includes(c));
    let bs = null;
    for (const q of combos(rest, 4)) { const v = scoreShow(q, null, { crib: true }).total + rnd(100) / 1000; if (!bs || v > bs.v) bs = { v, q }; }
    return { crib: crib.concat(rest.filter((c) => !bs.q.includes(c))), side: undefined, sides: bs.q };
  }
  let best = null;
  for (const d of combos(p.hand.filter((c) => c !== p.blind), out)) {
    const kept = p.hand.filter((c) => !d.includes(c));
    const kv = keepValue(kept, o, s.poison) + (s.leg && s.leg.talents && s.leg.kind === 'comp' ? legTalentPts(s, pi, kept, s.leg.talents[pi]) : 0);
    if (!need.side) {
      if (!tossOk(s, pi, d)) continue;
      const v = kv + sign * cribHeur(d) + rnd(100) / 1000;
      if (!best || v > best.v) best = { v, crib: d, side: undefined };
    } else {
      for (const sd of d) {
        const crib = d.filter((c) => c !== sd);
        if (!tossOk(s, pi, crib)) continue;
        let v = kv + sign * cribHeur(crib) + rnd(100) / 1000;
        if (sign > 0 && !isJoker(sd)) v += 0.3 * (core(kept.filter((c) => !isJoker(c)), sd, o).total - core(kept.filter((c) => !isJoker(c)), null, o).total);
        if (!best || v > best.v) best = { v, crib, side: sd };
      }
    }
  }
  return best;
}
export function botPass(s, pi) {
  useGame(s);
  const p = s.players[pi], o = { crib: false, fivePlus: s.cfg.mode === 'nine', trump: false, poker: s.cfg.mods.poker };
  let best = null;
  for (const c of p.hand) {
    if (c === p.blind) continue;
    const v = keepValue(p.hand.filter((x) => x !== c), o, s.poison) + rnd(100) / 1000;
    if (!best || v > best.v) best = { v, card: c };
  }
  return best.card;
}
export function botBid(s, pi) { return Math.min(s.players[pi].score, 10, rnd(4) + (pi === s.dealer ? 0 : rnd(2))); }
export function botDraft(s, pi) {
  const p = s.players[pi], o = { crib: false, fivePlus: s.cfg.mode === 'nine', trump: false, poker: s.cfg.mods.poker };
  let best = null;
  for (const c of s.draftRow) { const v = keepValue(p.hand.concat(c), o, s.poison) + rnd(100) / 1000; if (!best || v > best.v) best = { v, card: c }; }
  return best.card;
}
export function botWheel(s, pi) { return previewFor(s, pi).total <= 3; }
export function botCut(s, pi) {
  const o = cutOptions(s, pi), low = s.cfg.mods.lowball;
  return (low ? o[0].total <= o[1].total : o[0].total >= o[1].total) ? o[0].starter : o[1].starter;
}
export function botGamble(s, pi) {
  const t = previewFor(s, pi).total;
  return s.cfg.mods.lowball ? t > 6 : t <= 4;
}
export function botPick(s, pi) {
  useGame(s);
  const p = s.players[pi];
  let best = null;
  for (const c of s.side) {
    const v = scoreShow(p.hand, c, { crib: false, fivePlus: true, trump: s.cfg.mods.trump, poker: s.cfg.mods.poker }).total + (rankOf(c) === 11 ? 2 : 0);
    if (!best || v > best.v) best = { v, card: c };
  }
  return best.card;
}
export function botPlay(s, pi) {
  useGame(s);
  const p = s.players[pi], pg = s.peg;
  let best = null;
  for (const c of p.hand) {
    if (!canPlayCard(s, c, p.blind)) continue;
    const cp = cardPeg(s, c);
    const e = { p: pi, card: c, rank: cp.rank, val: cp.val };
    pg.seq.push(e); pg.count += cp.val;
    const pts = pegPoints(s, e).reduce((a, x) => a + x[1], 0);
    const after = pg.count;
    pg.seq.pop(); pg.count -= cp.val;
    let v = pts * 10 + cp.val * 0.1 + rnd(100) / 1000;
    if (after === 5 || after === s.limit - 10) v -= 3;
    if (s.cfg.mods.lowball || (s.leg && s.leg.event && s.leg.event.key === 'giveaway')) v = -pts * 10 + cp.val * 0.1;
    if (!best || v > best.v) best = { v, card: c };
  }
  return best ? best.card : null;
}
