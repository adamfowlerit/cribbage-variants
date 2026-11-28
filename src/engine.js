// Cribbage engine with variant options. Pure logic: no network, no storage.
export const SUITS = ['S', 'H', 'D', 'C'];
const RCH = 'A23456789TJQK';

export function mkDeck(jokers) {
  const d = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) d.push(RCH[r - 1] + s);
  if (jokers) d.push('X1', 'X2');
  return d;
}
const REAL = mkDeck(false);
export const isJoker = (c) => c[0] === 'X';
export const rankOf = (c) => (isJoker(c) ? 0 : RCH.indexOf(c[0]) + 1);
export const suitOf = (c) => (isJoker(c) ? null : c[1]);
export const valOf = (c) => Math.min(10, rankOf(c));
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

export const MOD_KEYS = ['steal', 'open', 'trump', 'doublecut', 'jokers', 'springs', 'royal', 'poker', 'lowball', 'goalposts'];
export const STANDARD_ONLY = ['steal', 'doublecut', 'goalposts'];

export function defaultCfg() {
  const mods = {};
  for (const k of MOD_KEYS) mods[k] = false;
  return { mode: 'standard', target: 121, mods };
}
export function cleanCfg(c) {
  const d = defaultCfg();
  if (c && (c.mode === 'standard' || c.mode === 'nine')) d.mode = c.mode;
  if (c && [61, 121, 241].includes(c.target)) d.target = c.target;
  for (const k of MOD_KEYS) d.mods[k] = !!(c && c.mods && c.mods[k]);
  if (d.mode === 'nine') for (const k of STANDARD_ONLY) d.mods[k] = false;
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

  const rc = new Array(15).fill(0);
  for (const c of all) rc[rankOf(c)]++;
  let pr = 0;
  for (let r = 1; r <= 13; r++) pr += rc[r] * (rc[r] - 1);
  add('Pairs', pr);

  let runs = 0, r = 1;
  while (r <= 13) {
    if (!rc[r]) { r++; continue; }
    let len = 0, prod = 1;
    while (r <= 13 && rc[r]) { len++; prod *= rc[r]; r++; }
    if (len >= 3) runs += len * prod;
  }
  add('Runs', runs);

  let fl = 0, fs = null;
  if (o.fivePlus) {
    const sc = {};
    for (const c of cards) sc[suitOf(c)] = (sc[suitOf(c)] || 0) + 1;
    for (const s in sc) if (sc[s] >= 5 && sc[s] > fl) { fl = sc[s]; fs = s; }
    if (fl && starter && suitOf(starter) === fs) fl++;
  } else if (cards.length >= 4) {
    const s0 = suitOf(cards[0]);
    if (cards.every((c) => suitOf(c) === s0)) {
      const sm = !!starter && suitOf(starter) === s0;
      if (o.crib) { if (sm) { fl = cards.length + 1; fs = s0; } }
      else { fl = cards.length + (sm ? 1 : 0); fs = s0; }
    }
  }
  if (fl && o.trump && starter && fs === suitOf(starter)) add('Trump flush', fl * 2);
  else add('Flush', fl);

  if (starter && cards.some((c) => rankOf(c) === 11 && suitOf(c) === suitOf(starter))) add('Nobs', 1);

  if (o.poker) {
    let sf = false;
    for (const s of SUITS) {
      const has = new Array(15).fill(false);
      for (const c of all) if (suitOf(c) === s) has[rankOf(c)] = true;
      let len = 0;
      for (let q = 1; q <= 13; q++) { len = has[q] ? len + 1 : 0; if (len >= 5) sf = true; }
    }
    let quad = false, trip = 0, pairRanks = 0;
    for (let q = 1; q <= 13; q++) { if (rc[q] >= 4) quad = true; if (rc[q] >= 3) trip++; if (rc[q] >= 2) pairRanks++; }
    if (sf) add('Straight flush bonus', 10);
    else if (quad) add('Four of a kind bonus', 8);
    else if (trip >= 1 && pairRanks >= 2) add('Full house bonus', 4);
  }
  return { total, parts };
}

// Allocation-free total, used when trying joker substitutions. Must match core().
const _dp = new Int32Array(16), _rc = new Int32Array(15), _sc = new Int32Array(4), _sm = new Int32Array(4);
export function fastTotal(R, S, n, hn, o) {
  const hasSt = hn < n, st = n - 1;
  let total = 0;
  _dp.fill(0); _dp[0] = 1; _rc.fill(0); _sc.fill(0); _sm.fill(0);
  for (let i = 0; i < n; i++) {
    const v = R[i] > 10 ? 10 : R[i];
    for (let t = 15; t >= v; t--) _dp[t] += _dp[t - v];
    _rc[R[i]]++;
    _sm[S[i]] |= 1 << R[i];
    if (i < hn) _sc[S[i]]++;
  }
  total += _dp[15] * 2;
  let quad = false, trip = 0, pairRanks = 0, r = 1;
  for (let q = 1; q <= 13; q++) {
    const c = _rc[q];
    total += c * (c - 1);
    if (c >= 4) quad = true;
    if (c >= 3) trip++;
    if (c >= 2) pairRanks++;
  }
  while (r <= 13) {
    if (!_rc[r]) { r++; continue; }
    let len = 0, prod = 1;
    while (r <= 13 && _rc[r]) { len++; prod *= _rc[r]; r++; }
    if (len >= 3) total += len * prod;
  }
  let fl = 0, fs = -1;
  if (o.fivePlus) {
    for (let x = 0; x < 4; x++) if (_sc[x] >= 5 && _sc[x] > fl) { fl = _sc[x]; fs = x; }
    if (fl && hasSt && S[st] === fs) fl++;
  } else if (hn >= 4 && _sc[S[0]] === hn) {
    const sm = hasSt && S[st] === S[0];
    if (o.crib) { if (sm) { fl = hn + 1; fs = S[0]; } }
    else { fl = hn + (sm ? 1 : 0); fs = S[0]; }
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
  if (!idx.length && !sj) return core(arr, starter, o);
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

export function newGame(cfg, seats) {
  const s = {
    cfg: cleanCfg(cfg),
    players: seats.map((x) => ({ name: x.name, bot: !!x.bot, score: 0, hand: [], kept: [], discarded: false })),
    dealer: rnd(seats.length),
    handNo: 0, phase: 'discard', deck: [], crib: [], cribFrom: [], side: [],
    starter: null, starter2: null, limit: 31, peg: null, show: null,
    log: [], ready: [], over: false, winners: [], sudden: false,
  };
  log(s, `${s.players[s.dealer].name} deals first.`);
  startHand(s);
  return s;
}

export function discardNeed(s) {
  if (s.cfg.mode === 'nine') return { crib: 2, side: 1 };
  return { crib: s.players.length === 2 ? 2 : 1, side: 0 };
}

function startHand(s) {
  const n = s.players.length, nine = s.cfg.mode === 'nine';
  s.handNo++;
  s.deck = shuffle(mkDeck(s.cfg.mods.jokers));
  s.crib = []; s.cribFrom = []; s.side = [];
  s.starter = null; s.starter2 = null; s.show = null; s.ready = []; s.peg = null;
  const per = nine ? 9 : n === 2 ? 6 : 5;
  for (const p of s.players) { p.hand = s.deck.splice(0, per); p.kept = []; p.discarded = false; }
  if (!nine && n === 3) s.crib.push(s.deck.shift());
  s.limit = nine ? 51 : 31;
  if (s.cfg.mods.goalposts && !nine) {
    s.limit = [21, 31, 41][rnd(3)];
    log(s, `Moving Goalposts: the count goes to ${s.limit} this hand.`);
  }
  s.phase = 'discard';
  log(s, `Hand ${s.handNo}: ${s.players[s.dealer].name} is dealer.`);
}

function addScore(s, pi, pts, why) {
  if (s.over || !pts) return;
  const p = s.players[pi];
  let ns = Math.max(0, p.score + pts);
  log(s, `${p.name} ${pts > 0 ? '+' : ''}${pts} (${why})`);
  if (s.cfg.mods.springs && ns > 0 && ns < s.cfg.target) {
    if (ns % 11 === 0) { log(s, `${p.name} lands on ${ns}: spring, +5.`); ns += 5; }
    else if (ns % 13 === 0) { log(s, `${p.name} lands on ${ns}: pit, -5.`); ns = Math.max(0, ns - 5); }
  }
  p.score = ns;
  if (ns >= s.cfg.target) {
    s.over = true; s.phase = 'over';
    if (s.cfg.mods.lowball) {
      const min = Math.min(...s.players.map((x) => x.score));
      s.winners = s.players.map((x, i) => (x.score === min ? i : -1)).filter((i) => i >= 0);
      log(s, `${p.name} reached ${s.cfg.target}. Lowball: lowest score wins.`);
    } else {
      s.winners = [pi];
      log(s, `${p.name} wins!`);
    }
  }
}

function heels(s, card) {
  if (card && rankOf(card) === 11) addScore(s, s.dealer, 2, 'his heels');
}

export function applyDiscard(s, pi, crib, side) {
  if (s.phase !== 'discard') return 'Not the discard phase.';
  const p = s.players[pi];
  if (!p || p.discarded) return 'Already discarded.';
  const need = discardNeed(s);
  crib = Array.isArray(crib) ? crib : [];
  const all = crib.concat(need.side ? [side] : []);
  if (crib.length !== need.crib) return `Choose ${need.crib} card(s) for the crib.`;
  if (new Set(all).size !== all.length || all.some((c) => !p.hand.includes(c))) return 'Invalid cards.';
  p.hand = p.hand.filter((c) => !all.includes(c));
  p.discarded = true;
  s.crib.push(...crib);
  s.cribFrom.push({ p: pi, cards: crib });
  if (need.side) s.side.push(side);
  if (s.players.every((x) => x.discarded)) {
    if (s.cfg.mode === 'nine') {
      s.phase = 'pick';
      log(s, `${s.players[s.dealer].name} picks the starter from the side cards.`);
    } else {
      s.starter = s.deck.shift();
      if (s.cfg.mods.doublecut) s.starter2 = s.deck.shift();
      heels(s, s.starter);
      if (!s.over) heels(s, s.starter2);
      if (!s.over) startPeg(s);
    }
  }
  return null;
}

export function applyPick(s, pi, card) {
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
  for (const p of s.players) p.kept = p.hand.slice();
  s.peg = { count: 0, seq: [], table: [], turn: (s.dealer + 1) % s.players.length, dir: 1, passed: [] };
  s.phase = 'peg';
}

function cardPeg(s, c) {
  if (!isJoker(c)) return { rank: rankOf(c), val: valOf(c) };
  const q = s.peg.seq;
  if (!q.length) return { rank: null, val: 0 };
  const l = q[q.length - 1];
  return { rank: l.rank, val: l.val };
}
export function canPlayCard(s, c) { return s.peg.count + cardPeg(s, c).val <= s.limit; }

// Points for the card just pushed onto the sequence.
function pegPoints(s, e) {
  const pg = s.peg, q = pg.seq, out = [];
  if (e.val > 0) {
    let hit = false;
    if (pg.count === 15) { out.push(['fifteen', 2]); hit = true; }
    if (s.cfg.mode === 'nine' && pg.count === 31) { out.push(['thirty-one', 2]); hit = true; }
    if (pg.count === s.limit) { out.push([String(s.limit), 2]); hit = true; }
    if (hit && s.cfg.mods.trump && s.starter && suitOf(e.card) && suitOf(e.card) === suitOf(s.starter)) out.push(['trump', 1]);
  }
  if (e.rank !== null) {
    let k = 1;
    while (q.length - 1 - k >= 0 && q[q.length - 1 - k].rank === e.rank) k++;
    if (k >= 2) out.push([k === 2 ? 'pair' : `${k} of a kind`, k * (k - 1)]);
    for (let len = q.length; len >= 3; len--) {
      const rs = q.slice(q.length - len).map((x) => x.rank);
      if (rs.some((x) => x === null) || new Set(rs).size !== len) continue;
      if (Math.max(...rs) - Math.min(...rs) === len - 1) { out.push([`run of ${len}`, len]); break; }
    }
  }
  return out;
}

export function applyPlay(s, pi, card) {
  if (s.phase !== 'peg') return 'Not the pegging phase.';
  const pg = s.peg, p = s.players[pi];
  if (pg.turn !== pi) return 'Not your turn.';
  if (!p.hand.includes(card)) return 'Invalid card.';
  const cp = cardPeg(s, card);
  if (pg.count + cp.val > s.limit) return 'That card takes the count over the limit.';
  p.hand = p.hand.filter((c) => c !== card);
  const e = { p: pi, card, rank: cp.rank, val: cp.val };
  pg.seq.push(e); pg.table.push({ p: pi, card }); pg.count += cp.val;
  const pts = pegPoints(s, e);
  const total = pts.reduce((a, x) => a + x[1], 0);
  if (total) addScore(s, pi, total, pts.map((x) => x[0]).join(' + '));
  if (s.over) return null;
  let skip = false;
  if (s.cfg.mods.royal && !isJoker(card)) {
    if (rankOf(card) === 13) skip = true;
    if (rankOf(card) === 12 && s.players.length > 2) { pg.dir = -pg.dir; log(s, `Queen: play order reverses.`); }
  }
  if (pg.count === s.limit) resetSeq(s);
  advance(s, pi, skip);
  return null;
}

function resetSeq(s) { s.peg.count = 0; s.peg.seq = []; s.peg.passed = []; }

function advance(s, from, skip) {
  const n = s.players.length, pg = s.peg;
  let skipped = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) {
      const q = (((from + pg.dir * i) % n) + n) % n;
      const P = s.players[q];
      if (!P.hand.length || pg.passed.includes(q)) continue;
      if (P.hand.some((c) => canPlayCard(s, c))) {
        if (skip) { skip = false; skipped = true; log(s, `King: ${P.name} is skipped.`); continue; }
        pg.turn = q;
        return;
      }
      pg.passed.push(q);
      log(s, `${P.name} says go.`);
    }
    if (!skipped) break;
    skipped = false;
  }
  if (pg.seq.length) {
    const last = pg.seq[pg.seq.length - 1].p;
    const anyLeft = s.players.some((x) => x.hand.length);
    addScore(s, last, 1, anyLeft ? 'go' : 'last card');
    if (s.over) return;
    resetSeq(s);
    if (anyLeft) return advance(s, last, false);
  }
  if (s.players.some((x) => x.hand.length)) return advance(s, from, false);
  doShow(s);
}

function doShow(s) {
  const n = s.players.length, m = s.cfg.mods, nine = s.cfg.mode === 'nine';
  const starters = [s.starter].concat(s.starter2 ? [s.starter2] : []);
  const sc = (cards, crib) => {
    let best = null;
    for (const st of starters) {
      const r = scoreShow(cards, st, { crib, fivePlus: nine, trump: m.trump, poker: m.poker });
      r.starter = st;
      if (!best || r.total > best.total) best = r;
    }
    return best;
  };
  const order = [];
  for (let i = 1; i <= n; i++) order.push((s.dealer + i) % n);
  const res = {};
  for (const p of order) res[p] = sc(s.players[p].kept, false);
  const cr = sc(s.crib, true);
  const notes = [];
  s.show = {
    hands: order.map((p) => ({ p, cards: s.players[p].kept, ...res[p] })),
    crib: { cards: s.crib.slice(), ...cr, notes, flip: null },
  };
  s.phase = 'show';
  const D = s.dealer, C = cr.total, name = (i) => s.players[i].name;
  const steal = m.steal && !nine;
  const Z = order.filter((p) => p !== D && res[p].total === 0);
  const D0 = res[D].total === 0;
  for (const p of order) {
    // In a sudden end the non-dealers still peg this hand; the dealer has 0 anyway.
    addScore(s, p, res[p].total, 'hand');
    if (s.over) return;
  }
  if (!steal) { addScore(s, D, C, 'crib'); return; }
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
    const card = s.deck.find((c) => !isJoker(c));
    const pts = rankOf(card) * (isRed(card) ? 1 : -1);
    s.show.crib.flip = card;
    notes.push(`Empty crib: ${name(D)} flips the top card for ${pts > 0 ? '+' : ''}${pts}.`);
    addScore(s, D, pts, 'empty crib flip');
  }
}

export function nextHand(s) {
  if (s.phase !== 'show' || s.over) return;
  s.dealer = (s.dealer + 1) % s.players.length;
  startHand(s);
}

// ---------- per-player view ----------
export function viewFor(s, pi) {
  const me = pi >= 0 ? s.players[pi] : null;
  const showing = s.phase === 'show' || (s.phase === 'over' && s.show);
  return {
    phase: s.phase, handNo: s.handNo, dealer: s.dealer, limit: s.limit, cfg: s.cfg, me: pi,
    players: s.players.map((p) => ({ name: p.name, bot: p.bot, score: p.score, cards: p.hand.length, discarded: p.discarded })),
    hand: me ? me.hand : [],
    need: s.phase === 'discard' && me && !me.discarded ? discardNeed(s) : null,
    cribCount: s.crib.length,
    openCrib: s.cfg.mods.open && s.phase !== 'discard' ? s.cribFrom : null,
    starter: s.starter, starter2: s.starter2,
    side: s.phase === 'pick' && pi === s.dealer ? s.side : null,
    sideCount: s.side.length,
    peg: s.peg ? { count: s.peg.count, seq: s.peg.seq.map((e) => ({ p: e.p, card: e.card })), table: s.peg.table, turn: s.peg.turn, dir: s.peg.dir } : null,
    playable: s.phase === 'peg' && me && s.peg.turn === pi ? me.hand.filter((c) => canPlayCard(s, c)) : [],
    show: showing ? s.show : null,
    log: s.log.slice(-40), ready: s.ready, over: s.over, winners: s.winners, sudden: s.sudden,
  };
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
function keepValue(cards, o) {
  const real = cards.filter((c) => !isJoker(c));
  return core(real, null, o).total + 5 * (cards.length - real.length);
}

export function botDiscard(s, pi) {
  const p = s.players[pi], need = discardNeed(s), nine = s.cfg.mode === 'nine';
  const sign = pi === s.dealer ? 1 : -1;
  const o = { crib: false, fivePlus: nine, trump: false, poker: s.cfg.mods.poker };
  const out = need.crib + need.side;
  let best = null;
  for (const d of combos(p.hand, out)) {
    const kept = p.hand.filter((c) => !d.includes(c));
    const kv = keepValue(kept, o);
    if (!need.side) {
      const v = kv + sign * cribHeur(d) + rnd(100) / 1000;
      if (!best || v > best.v) best = { v, crib: d, side: undefined };
    } else {
      for (const sd of d) {
        const crib = d.filter((c) => c !== sd);
        let v = kv + sign * cribHeur(crib) + rnd(100) / 1000;
        if (sign > 0 && !isJoker(sd)) v += 0.3 * (core(kept.filter((c) => !isJoker(c)), sd, o).total - core(kept.filter((c) => !isJoker(c)), null, o).total);
        if (!best || v > best.v) best = { v, crib, side: sd };
      }
    }
  }
  return best;
}
export function botPick(s, pi) {
  const p = s.players[pi];
  let best = null;
  for (const c of s.side) {
    const v = scoreShow(p.hand, c, { crib: false, fivePlus: true, trump: s.cfg.mods.trump, poker: s.cfg.mods.poker }).total + (rankOf(c) === 11 ? 2 : 0);
    if (!best || v > best.v) best = { v, card: c };
  }
  return best.card;
}
export function botPlay(s, pi) {
  const p = s.players[pi], pg = s.peg;
  let best = null;
  for (const c of p.hand) {
    if (!canPlayCard(s, c)) continue;
    const cp = cardPeg(s, c);
    const e = { p: pi, card: c, rank: cp.rank, val: cp.val };
    pg.seq.push(e); pg.count += cp.val;
    const pts = pegPoints(s, e).reduce((a, x) => a + x[1], 0);
    const after = pg.count;
    pg.seq.pop(); pg.count -= cp.val;
    let v = pts * 10 + cp.val * 0.1 + rnd(100) / 1000;
    if (after === 5 || after === s.limit - 10) v -= 3;
    if (s.cfg.mods.lowball) v = -pts * 10 + cp.val * 0.1;
    if (!best || v > best.v) best = { v, card: c };
  }
  return best ? best.card : null;
}
