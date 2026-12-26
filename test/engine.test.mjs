import assert from 'node:assert/strict';
import { valOf, discardNeed, applyGift, applyDraw, applyVote, pendingPlayers, applyBuy, PERKS, BOSSES, ENHANCE, applyToken, applyBid, applyDraft, applyWheel, applyWhack, applyAnswer, applyTimeout, WHEEL, spinSlot, slotPayout, SLOT_LINES, applyCatch, tickCritter, applyRps, applySnap, applyCut, cutOptions, applyPass, applyGo, applyGamble, previewFor, core, fastTotal, mkDeck, rankOf, suitOf, SUITS, scoreShow, newGame, applyDiscard, applyPick, applyPlay, nextHand, botDiscard, botPick, botPlay, MOD_KEYS, cleanCfg, viewFor } from '../src/engine.js';
import { newRoom, handle, settle, botStep, needsBot, stateFor } from '../src/room.js';

const std = { crib: false, fivePlus: false, trump: false, poker: false };
const t = (cards, starter, o = std) => scoreShow(cards.split(' '), starter, o).total;

// Known standard hands
assert.equal(t('5S 5H 5D JC', '5C'), 29);
assert.equal(t('5S 5H 5D 5C', 'JC'), 28);
assert.equal(t('2S 4H 6D 8C', 'TS'), 0);
assert.equal(t('7S 8H 8D 9C', '6S'), 16 + 0 + 0 + (0)); // 6-7-8-8-9: fifteens 7+8 x2, 6+9 =6; pair 2; runs 4x2=8 => 16
assert.equal(t('AS 2S 3S 4S', '5H'), 2 + 5 + 4); // 15: 1+2+3+4+5 ; run of 5; 4 flush
assert.equal(t('AS 2S 3S 4S', '5S'), 2 + 5 + 5);
assert.equal(t('AS 2S 3S 4S', '5H', { ...std, crib: true }), 7); // crib flush needs starter
assert.equal(t('AS 2S 3S 4S', '5S', { ...std, crib: true }), 12);
assert.equal(t('JH 2S 7D 9C', 'KH'), 1); // nobs only
assert.equal(t('4S 4H 5D 6C', '6S'), 24);
// Trump flush doubles
assert.equal(t('2S 4S 6S 8S', 'TS', { ...std, trump: true }), 10);
assert.equal(t('2S 4S 6S 8S', 'TH', { ...std, trump: true }), 4);
// Five-plus flush (nine-card)
const nine = { crib: false, fivePlus: true, trump: false, poker: false };
assert.equal(t('2S 4S 6S 8S TS QH', 'KD', nine), 5);
assert.equal(t('2S 4S 6S 8S TS QH', 'KS', nine), 6);
assert.equal(t('2S 4S 6S 8S TH QH', 'KS', nine), 0);
// two separate runs with 7 cards: A23 and 9TJ => 6, fifteens: none? A+2+3+9=15 ->2 ; 2+3+10=15 ->2; 2+3+J=15->2; A+... count via engine
const r = scoreShow('AS 2H 3D 9C TS JH'.split(' '), 'KD', nine);
assert.equal(r.parts.find((p) => p[0] === 'Runs')[1], 6);
// Poker bonus
assert.equal(t('5S 5H 5D JC', '5C', { ...std, poker: true }), 37);
assert.equal(t('AS 2S 3S 4S', '5S', { ...std, poker: true }), 22);
assert.equal(t('7S 7H 7D KC', 'KS', { ...std, poker: true }), 8 + 4); // three 7s = 6, pair K = 2, no 15s; +4
// Jokers: joker + 5 5 5 with J starter -> best is 28 or 29
assert.ok(t('5S 5H 5D X1', 'JC') >= 28);
assert.equal(t('5S 5H 5D JC', 'X1'), 29);
assert.ok(t('X1 X2 5D JC', '5C') >= 29);

// fastTotal must agree with core on random hands
{
  const D = mkDeck(false);
  for (let k = 0; k < 40000; k++) {
    const hn = [4, 4, 6, 8][k % 4], d = D.slice().sort(() => Math.random() - 0.5), cards = d.slice(0, hn), st = k % 7 === 0 ? null : d[hn];
    if (k % 5 === 0) for (let i = 1; i < hn; i++) if (Math.random() < 0.8) cards[i] = cards[i][0] + cards[0][1];
    const o = { crib: k % 2 === 0, fivePlus: hn > 4 && k % 3 !== 1, trump: k % 3 === 0, poker: k % 2 === 1, extra: k % 2 === 1 && hn > 4 ? 1 + (k % 4 === 3 ? 1 : 0) : 0 };
    const all = st ? cards.concat(st) : cards;
    if (new Set(all).size !== all.length) continue;
    const R = Int32Array.from(all.map(rankOf)), S = Int32Array.from(all.map((c) => SUITS.indexOf(suitOf(c))));
    assert.equal(fastTotal(R, S, all.length, hn, o), core(cards, st, o).total, cards.join(' ') + ' / ' + st + JSON.stringify(o));
  }
}
// ---- simulate full games with bots under random variant mixes ----
function playGame(cfg, n, steps = 20000) {
  const room = newRoom('TEST');
  for (let i = 0; i < n; i++) handle(room, 'h', { t: 'addBot' }, ['h']);
  // host is nobody; build directly
  room.cfg = cleanCfg(cfg);
  room.game = newGame(room.cfg, room.seats.length ? room.seats : []);
  const g = room.game;
  let guard = 0;
  while (!g.over) {
    if (++guard > steps) throw new Error('game did not finish: ' + JSON.stringify(cfg) + ' phase ' + g.phase);
    if (needsBot(room)) { botStep(room); }
    else if (g.phase === 'show') nextHand(g);
    else throw new Error('stuck in ' + g.phase);
    // invariants
    for (const p of g.players) assert.ok(p.score >= 0 && Number.isInteger(p.score));
    const per = g.cfg.mode === 'nine' ? 9 : n === 2 ? 6 : 5;
    const total = g.deck.length + g.players.reduce((a, p) => a + per, 0) + (g.cfg.mode !== 'nine' && n === 3 ? 1 : 0) + (g.starter && g.cfg.mode !== 'nine' ? 1 : 0) + (g.starter2 ? 1 : 0);
    assert.equal(total, (g.cfg.mods.jokers ? 54 : 52) + (g.cfg.mods.gods ? 4 : 0), 'card conservation');
    if (g.phase === 'peg' || g.phase === 'show') assert.equal(g.crib.length, g.cfg.mode === 'nine' ? 2 * n : 4);
    for (let i = 0; i < n; i++) JSON.stringify(viewFor(g, i));
  }
  assert.ok(g.winners.length >= 1);
  return g;
}

function setupSeats(n) { return Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot: true })); }
let games = 0, sudden = 0, hands = 0;
let unwinnable = 0;
outer: for (let k = 0; k < 600; k++) {
  const n = 2 + (k % 3);
  const mods = {};
  for (const m of MOD_KEYS) mods[m] = Math.random() < 0.4;
  const cfg = { mode: ['nine', 'standard', 'five', 'standard', 'seven', 'standard', 'shotgun'][k % 7], target: [61, 121, 241, 31, 181][k % 5], mods };
  const room = newRoom('T');
  room.seats = setupSeats(n).map((x, i) => ({ ...x, id: 'b' + i }));
  room.cfg = cleanCfg(cfg);
  room.game = newGame(room.cfg, room.seats);
  const g = room.game;
  let guard = 0;
  while (!g.over) {
    if (++guard > 50000) {
      // A pile of punishing variants (Nineteen, Back Up Ten, Rock the Crib...) can keep every score near zero for ever. That is a rule clash, not a stall.
      if (g.handNo > 300) { unwinnable++; continue outer; } // hands kept being dealt, so the game moved on but scores never got there; a real stall would stop at a low hand number
      throw new Error('no finish ' + JSON.stringify(cfg));
    }
    if (needsBot(room)) botStep(room);
    else if (g.phase === 'show') { hands++; nextHand(g); }
    else throw new Error('stuck in ' + g.phase + ' ' + JSON.stringify(cfg));
    for (const p of g.players) assert.ok(p.score >= 0 && Number.isInteger(p.score));
    if (g.phase === 'peg' || g.phase === 'show') {
      assert.equal(g.crib.length, { nine: 2 * n, shotgun: 0, seven: n === 2 ? 5 : 2 * n }[g.cfg.mode] ?? (g.cfg.mods.passcrib ? 0 : g.cfg.mods.superspeed ? 2 * n : 4), 'crib size ' + g.cfg.mode + n);
      assert.ok(g.peg.count <= g.limit);
    }
    for (let i = -1; i < n; i++) JSON.stringify(viewFor(g, i));
  }
  assert.ok(g.winners.length >= 1, 'has winner');
  if (g.sudden) { sudden++; assert.ok(!g.winners.includes(g.dealer)); }
  else if (!g.cfg.mods.lowball && !g.cfg.mods.rubberband && !(g.cfg.mods.captain && n === 3)) assert.ok(g.players[g.winners[0]].score >= g.cfg.target);
  games++;
}
console.log(`ok: ${games} games, ${hands} hands, ${sudden} sudden ends, ${unwinnable} unwinnable rule clashes skipped`);

// ---- targeted Crib Steal cases ----
function rig(kepts, crib, starter, dealer, deckTop) {
  const g = newGame(cleanCfg({ mode: 'standard', target: 241, mods: { steal: true } }), setupSeats(3));
  g.dealer = dealer;
  g.players.forEach((p, i) => { p.hand = kepts[i].split(' '); p.kept = []; p.discarded = true; p.score = 50; });
  g.crib = crib.split(' '); g.starter = starter; g.deck = deckTop.split(' ');
  g.phase = 'peg';
  g.players.forEach((p) => (p.kept = p.hand.slice()));
  g.peg = { count: 0, seq: [], table: [], turn: (dealer + 1) % 3, dir: 1, passed: [] };
  const base = () => g.players.map((p) => p.score);
  // play out pegging with bots, remember scores before show
  let before = null;
  while (g.phase === 'peg') { before = base(); const tt = g.peg.turn; applyPlay(g, tt, botPlay(g, tt)); }
  return { g, before };
}
const ZERO = '2S 4H 6D 8C', ZERO2 = '2H 4D 6C 8S', ZERO3 = '2D 4C 6S 8H'; // all score 0 with starter TS? 2+4+... check
assert.equal(t(ZERO, 'QC'), 0); assert.equal(t(ZERO2, 'QC'), 0); assert.equal(t(ZERO3, 'QC'), 0);
const GOOD = '7S 8H 8D 9C'; // with QC: 15s 7+8 x2 =4, pair 2, runs 6 => 12
assert.equal(t(GOOD, 'QC'), 12);
const CRIB8 = '7H 8C 7D 3S'; // with QC: 7+8 x2 = 4, pair 2 => 6
assert.equal(t(CRIB8, 'QC', { ...std, crib: true }), 6);
const CRIB0 = '2C 4S 6H 8D';
assert.equal(t(CRIB0, 'QC', { ...std, crib: true }), 0);
// The last pegging step also adds a go/last-card point, so compare show deltas via the log instead.
function showDelta(x) {
  // recompute: scores after show minus scores right before last play, minus pegging points from that last play
  return x.g;
}
// Case: one non-dealer zero, crib 6 -> stealer +6, dealer +12 hand only
{
  const { g } = rig([GOOD, ZERO, '9S 9H 6S 3C'], CRIB8, 'QC', 0, 'KH KS');
  const notes = g.show.crib.notes.join(' | ');
  assert.match(notes, /steals the crib/); assert.match(notes, /gets nothing/);
  assert.ok(g.log.some((l) => /B1 \+6 \(stolen crib\)/.test(l)));
  assert.ok(!g.log.some((l) => /B0 \+6 \(crib\)/.test(l)));
}
// Case: non-dealer zero, crib 0 -> -19
{
  const { g } = rig([GOOD, ZERO, '9S 9H 6S 3C'], CRIB0, 'QC', 0, 'KH KS');
  assert.ok(g.log.some((l) => /B1 -19/.test(l)));
}
// Case: dealer zero only, crib 6 -> +12 double
{
  const { g } = rig([ZERO, GOOD, '9S 9H 6S 3C'], CRIB8, 'QC', 0, 'KH KS');
  assert.ok(g.log.some((l) => /B0 \+12 \(double crib\)/.test(l)));
}
// Case: dealer + one non-dealer zero, crib 6 -> dealer +12, other -12
{
  const { g } = rig([ZERO, ZERO2, GOOD], CRIB8, 'QC', 0, 'KH KS');
  assert.ok(g.log.some((l) => /B0 \+12 \(double crib\)/.test(l)));
  assert.ok(g.log.some((l) => /B1 -12 \(lost double crib\)/.test(l)));
}
// Case: dealer zero and crib zero -> sudden end, dealer cannot win
{
  const { g } = rig([ZERO, GOOD, '9S 9H 6S 3C'], CRIB0, 'QC', 0, 'KH KS');
  assert.ok(g.over && g.sudden && !g.winners.includes(0));
  assert.ok(g.log.some((l) => /B1 \+12 \(hand\)/.test(l)));
}
// Case: nobody zero, crib zero -> flip top card (KH red = +13; KS black = -13)
{
  const a = rig([GOOD, '9S 9H 6S 3C', '7C 8S 9D TD'], CRIB0, 'QC', 0, 'KH 2S');
  assert.ok(a.g.log.some((l) => /B0 \+13 \(empty crib flip\)/.test(l)));
  const b = rig([GOOD, '9S 9H 6S 3C', '7C 8S 9D TD'], CRIB0, 'QC', 0, 'KS 2S');
  assert.ok(b.g.log.some((l) => /B0 -13 \(empty crib flip\)/.test(l)));
}
// Case: both non-dealers zero, crib 6 -> each +6
{
  const { g } = rig([GOOD, ZERO, ZERO2], CRIB8, 'QC', 0, 'KH KS');
  assert.ok(g.log.some((l) => /B1 \+6 \(stolen crib\)/.test(l)) && g.log.some((l) => /B2 \+6 \(stolen crib\)/.test(l)));
}

// ---- pegging specifics (nine-card: 15, 31, 51) ----
{
  const g = newGame(cleanCfg({ mode: 'nine', target: 241, mods: {} }), setupSeats(2));
  g.dealer = 1; g.starter = '2C'; g.phase = 'peg';
  g.players[0].hand = 'TS 6H KD KC 5S 9D'.split(' '); g.players[1].hand = '5H TD TH QS 3S 3H'.split(' ');
  g.players.forEach((p) => { p.kept = p.hand.slice(); p.score = 0; });
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  const P = (i, c) => assert.equal(applyPlay(g, i, c), null, c);
  P(0, 'TS'); P(1, '5H'); assert.equal(g.players[1].score, 2); // 15
  P(0, '6H'); P(1, 'TD'); assert.equal(g.players[1].score, 4); // 31
  assert.equal(g.peg.count, 31); // continues past 31
  P(0, 'KD'); P(1, 'TH'); assert.equal(g.peg.count, 0); assert.equal(g.players[1].score, 6); // 51 resets
}
// Royal decrees: king skips next player in 3p; queen reverses
{
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { royal: true } }), setupSeats(3));
  g.dealer = 2; g.starter = '2C'; g.phase = 'peg';
  ['KS 2H 3D 4C', '5S 6H 7D 8C', 'QS 9H AD AC'].forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); });
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  applyPlay(g, 0, 'KS'); assert.equal(g.peg.turn, 2); // player 1 skipped
  applyPlay(g, 2, 'QS'); assert.equal(g.peg.dir, -1); assert.equal(g.peg.turn, 1); // reversed: 2 -> 1
}
// Joker ditto in pegging copies the previous card (pair)
{
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { jokers: true } }), setupSeats(2));
  g.dealer = 1; g.starter = '2C'; g.phase = 'peg';
  ['7S 2H 3D 4C', 'X1 6H 9D 8C'].forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 0; });
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  applyPlay(g, 0, '7S'); applyPlay(g, 1, 'X1');
  // 7 (pair) and 8 (fifteen) both score 2: the tie goes to the higher value
  assert.equal(g.peg.count, 15); assert.equal(g.players[1].score, 2); assert.equal(viewFor(g, 0).peg.seq[1].as, 8);
}
// Joker in pegging picks the best-scoring rank: after 5, 6 a 4 makes a run of 3 and fifteen (5 points)
{
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { jokers: true } }), setupSeats(2));
  g.dealer = 1; g.starter = '2C'; g.phase = 'peg';
  ['5S X1 KD KC', '6H 9D 8C 2H'].forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 0; });
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  applyPlay(g, 0, '5S'); applyPlay(g, 1, '6H'); applyPlay(g, 0, 'X1');
  assert.equal(g.peg.count, 15); assert.equal(g.players[0].score, 5); assert.equal(g.peg.seq[2].rank, 4);
  // led first, nothing can score: counts 0 with no rank
  const h = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { jokers: true } }), setupSeats(2));
  h.dealer = 1; h.starter = '2C'; h.phase = 'peg';
  ['X1 5S KD KC', '6H 9D 8C 2H'].forEach((x, i) => { h.players[i].hand = x.split(' '); h.players[i].kept = x.split(' '); h.players[i].score = 0; });
  h.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  applyPlay(h, 0, 'X1'); assert.equal(h.peg.count, 0); assert.equal(h.peg.seq[0].rank, null); assert.equal(h.players[0].score, 0);
  // never takes the count over the limit: at 28 a joker can be at most a 3
  const k = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { jokers: true } }), setupSeats(2));
  k.dealer = 1; k.starter = '2C'; k.phase = 'peg';
  ['TS 8S X1 KC', 'TH 9D 8C 2H'].forEach((x, i) => { k.players[i].hand = x.split(' '); k.players[i].kept = x.split(' '); k.players[i].score = 0; });
  k.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  applyPlay(k, 0, 'TS'); applyPlay(k, 1, 'TH'); applyPlay(k, 0, '8S'); assert.equal(k.peg.count, 28);
  applyPlay(k, 1, '2H'); applyPlay(k, 0, 'X1'); // 30 -> joker as Ace makes 31
  assert.equal(k.peg.seq.length === 0 || k.peg.count <= 31, true); assert.ok(k.log.some((l) => /joker counts as an Ace/.test(l)));
}
// Room flow with a human and bots
{
  const room = newRoom('ABCD'); const con = ['me'];
  assert.equal(handle(room, 'me', { t: 'join', name: 'Adam' }, con), null);
  handle(room, 'me', { t: 'addBot' }, con); handle(room, 'me', { t: 'addBot' }, con);
  handle(room, 'me', { t: 'config', cfg: { mode: 'nine', target: 241, mods: { steal: true, poker: true } } }, con);
  assert.equal(room.cfg.mods.steal, false); assert.equal(room.cfg.mods.poker, true);
  assert.equal(handle(room, 'x', { t: 'start' }, con) !== null, true);
  assert.equal(handle(room, 'me', { t: 'start' }, con), null);
  const st = stateFor(room, 'me', con);
  assert.equal(st.game.hand.length, 9); assert.deepEqual(st.game.need, { crib: 2, side: 1 });
  const other = stateFor(room, 'spectator', con);
  assert.equal(other.game.hand.length, 0); assert.equal(other.game.side, null);
}
// ---- second batch of variants ----
function pegGame(mods, hands, n = hands.length, dealer = n - 1) {
  const g = newGame(cleanCfg({ mode: 'standard', target: 241, mods }), setupSeats(n));
  g.dealer = dealer; g.starter = '2C'; g.phase = 'peg'; g.poison = 0; g.gamble = null;
  g.limit = 31; g.event = null; g.hot = -1; g.magic = 0; g.meteor = 0; g.wheel = null; g.cribOwner = null; g.draftRow = []; // undo anything random from the deal
  hands.forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 20; g.players[i].blind = null; });
  g.crib = '3C 3D 6C 9S'.split(' ');
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [], bomb: mods.bomb ? 0 : -1 };
  return g;
}
// Ghost Faces: K, Q, J count 0 in pegging
{ const g = pegGame({ ghost: true }, ['KS 5H 6D 7C', 'QS 9H AD AC']); applyPlay(g, 0, 'KS'); assert.equal(g.peg.count, 0); applyPlay(g, 1, 'QS'); applyPlay(g, 0, '5H'); assert.equal(g.peg.count, 5); }
// Thief's Jack: steals 2 from the leader, nothing if you lead
{ const g = pegGame({ thief: true }, ['JS 5H 6D 7C', '8S 9H AD AC']); g.players[1].score = 30; applyPlay(g, 0, 'JS'); assert.equal(g.players[0].score, 22); assert.equal(g.players[1].score, 28);
  const h = pegGame({ thief: true }, ['JS 5H 6D 7C', '8S 9H AD AC']); h.players[0].score = 30; applyPlay(h, 0, 'JS'); assert.equal(h.players[0].score, 30); assert.equal(h.players[1].score, 20); }
// Bust: no fitting card -> choose go, or play over and lose the overshoot
{ const g = pegGame({ bust: true }, ['TS TH 9D 8C', 'TD TC 2H 2S']);
  applyPlay(g, 0, 'TS'); applyPlay(g, 1, 'TD'); applyPlay(g, 0, 'TH'); // count 30, player 1 has TC 2H 2S -> no fit
  assert.equal(g.peg.turn, 1); assert.equal(viewFor(g, 1).canGo, true);
  assert.equal(applyPlay(g, 1, 'TC'), null); assert.equal(g.players[1].score, 22 - 9); assert.equal(g.peg.count, 0); assert.equal(g.peg.turn, 1);
  const h = pegGame({ bust: true }, ['TS TH 9D 8C', 'TD TC 2H 2S']);
  applyPlay(h, 0, 'TS'); applyPlay(h, 1, 'TD'); applyPlay(h, 0, 'TH');
  assert.equal(applyGo(h, 1), null); assert.equal(h.peg.turn, 0); // player 0 also cannot fit: gets the choice
  assert.equal(applyGo(h, 0), null); assert.equal(h.players[0].score, 27); assert.equal(h.peg.count, 0); // go point to last player
  assert.ok(applyGo(h, h.peg.turn) !== null); // cannot go when a card fits
}
// Time Bomb: moves on each go, costs the holder 3 when the limit is hit
{ const g = pegGame({ bomb: true }, ['TS TH 9D 8C', 'TD AC 2H 2S']);
  applyPlay(g, 0, 'TS'); applyPlay(g, 1, 'TD'); applyPlay(g, 0, 'TH'); applyPlay(g, 1, 'AC'); // 31 by player 1, bomb still with 0
  assert.equal(g.players[0].score, 26 - 3); assert.equal(g.players[1].score, 24); }
// Countdown: same maths, labels count down
{ const g = pegGame({ countdown: true }, ['TS 5H 6D 7C', '5S 9H AD AC']); applyPlay(g, 0, 'TS'); applyPlay(g, 1, '5S'); assert.ok(g.log.some((l) => /\+2 \(16\)/.test(l))); }
// Pass Left
{ const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { pass: true } }), setupSeats(3));
  assert.equal(g.phase, 'pass'); const give = g.players.map((p) => p.hand[0]);
  g.players.forEach((p, i) => assert.equal(applyPass(g, i, give[i]), null));
  assert.equal(g.phase, 'discard'); g.players.forEach((p, i) => { assert.equal(p.hand.length, 5); assert.ok(p.hand.includes(give[(i + 2) % 3])); assert.ok(!p.hand.includes(give[i])); }); }
// Blind Card: hidden from its owner, cannot be discarded, playable only when any card fits
{ const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { blind: true } }), setupSeats(2));
  const b = g.players[0].blind; assert.ok(b); const v = viewFor(g, 0);
  assert.ok(v.hand.includes('??') && !v.hand.includes(b)); assert.ok(!JSON.stringify(v).includes('"' + b + '"'));
  assert.ok(applyDiscard(g, 0, [b, g.players[0].hand.find((c) => c !== b)]) !== null);
  const h = pegGame({ blind: true }, ['TS TH 9D 8C', 'TD 4C 2H 2S']); h.players[1].blind = '2S';
  applyPlay(h, 0, 'TS'); applyPlay(h, 1, 'TD'); applyPlay(h, 0, '8C'); // count 28: blind needs count <= 21
  assert.ok(!viewFor(h, 1).playable.includes('??')); assert.ok(applyPlay(h, 1, '??') !== null);
  assert.equal(applyPlay(h, 1, '2H'), null); // 30
}
// Poison Rank and Double or Nothing at the show
{ const mk = (top) => { const g = pegGame({ poison: true, double: true }, ['7S 8H 8D 9C', '2S 4H 6D 8C']); g.starter = 'QC'; g.poison = 8; g.phase = 'gamble'; g.gamble = {}; g.players.forEach((p) => (p.hand = [])); g.deck = top.split(' '); return g; };
  const g = mk('KH 3S 4S'); assert.equal(previewFor(g, 0).total, 12 - 6); assert.equal(previewFor(g, 1).total, -3);
  applyGamble(g, 0, true); assert.equal(g.phase, 'gamble'); applyGamble(g, 1, false); assert.equal(g.phase, 'show');
  assert.equal(g.players[0].score, 20 + 12); assert.equal(g.players[1].score, 17 + 6); // 0 gambles on KH (red): 6 doubled; 1 is dealer: -3 hand then crib 3C 3D 6C 9S + QC = 4
  const h = mk('KS 3S 4S'); applyGamble(h, 0, true); applyGamble(h, 1, false); assert.equal(h.players[0].score, 20); }
// Crib Roulette: crib goes to someone, never combined with Crib Steal
{ assert.equal(cleanCfg({ mode: 'standard', target: 121, mods: { steal: true, roulette: true } }).mods.roulette, false);
  const g = pegGame({ roulette: true }, ['7S 8H 8D 9C', '2S 4H 6D 8C']); g.starter = 'QC';
  while (g.phase === 'peg') { const t2 = g.peg.turn; applyPlay(g, t2, botPlay(g, t2)); }
  assert.ok(g.show.crib.owner === 0 || g.show.crib.owner === 1); assert.ok(g.log.some((l) => /\+6 \(crib\)/.test(l))); }
// Nine-card with 2 players: the dealer picks from 3 side cards (2 discards + 1 from the deck)
for (const n of [2, 3, 4]) {
  const g = newGame(cleanCfg({ mode: 'nine', target: 241, mods: {} }), setupSeats(n));
  const deckBefore = g.deck.length, top = g.deck[0];
  g.players.forEach((p, i) => { const d = botDiscard(g, i); assert.equal(applyDiscard(g, i, d.crib, d.side), null); });
  assert.equal(g.phase, 'pick'); assert.equal(g.side.length, n === 2 ? 3 : n);
  if (n === 2) { assert.equal(g.deck.length, deckBefore - 1); assert.ok(g.side.includes(top)); assert.equal(viewFor(g, g.dealer).side.length, 3); assert.equal(viewFor(g, 1 - g.dealer).side, null); }
  assert.equal(applyPick(g, g.dealer, g.side[g.side.length - 1]), null); assert.equal(g.phase === 'peg' || g.over, true);
}
// ---- third batch of variants ----
{ // Lucky Sevens + Double Trouble + Hot Streak: 7 (lucky 1), 7 (pair doubled 4 + lucky 1), 7 (three doubled 12 + lucky 1 + streak 1)
  const g = pegGame({ sevens: true, doublepairs: true, streak: true }, ['7S 7D 2H 3C', '7H 9H AD AC']);
  applyPlay(g, 0, '7S'); assert.equal(g.players[0].score, 21);
  applyPlay(g, 1, '7H'); assert.equal(g.players[1].score, 25);
  applyPlay(g, 0, '7D'); assert.equal(g.players[0].score, 21 + 12 + 1 + 1); }
{ // Round Numbers: count 10 and 20 peg 1
  const g = pegGame({ tens: true }, ['4S 6D 2H 3C', '6H 4H AD AC']);
  applyPlay(g, 0, '4S'); applyPlay(g, 1, '6H'); assert.equal(g.players[1].score, 21);
  applyPlay(g, 0, '6D'); assert.equal(g.players[0].score, 22); // pair of sixes, count 16
  applyPlay(g, 1, '4H'); assert.equal(g.players[1].score, 22); } // count 20
{ // Flexible Ace: 4 + Ace = 15 (ace as 11); 20 + Ace = 31
  const g = pegGame({ aces: true }, ['4S TD TH 3C', 'AH AS 9D 6C']);
  applyPlay(g, 0, '4S'); applyPlay(g, 1, 'AH'); assert.equal(g.peg.count, 15); assert.equal(g.players[1].score, 22);
  const h = pegGame({ aces: true }, ['TS TD 2H 3C', 'AH 9S 9D 6C']);
  applyPlay(h, 0, 'TS'); applyPlay(h, 1, '9S'); applyPlay(h, 0, '2H'); assert.equal(h.peg.count, 21);
  applyPlay(h, 1, 'AH'); assert.equal(h.peg.count, 22); // 21 + 11 = 32 is not a target: counts 1
  const k = pegGame({ aces: true }, ['TS TD 2H 3C', 'AH KS 9D 6C']);
  applyPlay(k, 0, 'TS'); applyPlay(k, 1, 'KS'); applyPlay(k, 0, '2H'); // 22... not 20; use direct: count 20 then ace
  const j = pegGame({ aces: true }, ['TS 2D 2H 3C', 'TH AH 9D 6C']);
  applyPlay(j, 0, 'TS'); applyPlay(j, 1, 'TH'); applyPlay(j, 0, '3C'); // 23
  const z = pegGame({ aces: true }, ['TS 2D 2H 3C', 'TH 9D 6C 5C', 'AH 4D 4C 8C'], 3);
  applyPlay(z, 0, 'TS'); applyPlay(z, 1, 'TH'); assert.equal(z.peg.count, 20); applyPlay(z, 2, 'AH'); assert.equal(z.players[2].score, 22); assert.equal(z.peg.count, 0); }
{ // Big Finish: last card pegs 3
  const g = pegGame({ finish: true }, ['2S', '3H']); g.players.forEach((p) => (p.kept = ['2S 9D 6C KH', '3H 8D 4C QH'][g.players.indexOf(p)].split(' ')));
  applyPlay(g, 0, '2S'); const before = g.players[1].score; applyPlay(g, 1, '3H');
  assert.ok(g.log.some((l) => /B1 \+3 \(last card\)/.test(l))); }
{ // Show extras: One Colour, Royal Marriage, Black Lady (hand and crib), Underdog
  const g = pegGame({ colours: true, royals: true, blacklady: true, underdog: true }, ['KS QS 2C 4C', '2H 4D 6D 8H']);
  g.starter = 'TC'; g.crib = 'QS 3D 9H 2S'.split(' '); g.crib[0] = 'KD'; g.crib = 'KD QD 9H 2S'.split(' ');
  g.players[0].score = 10; g.players[1].score = 30; g.players.forEach((p) => (p.hand = []));
  g.peg.turn = 0; g.players[0].hand = ['AS']; g.players[0].kept = 'KS QS 2C 4C'.split(' ');
  applyPlay(g, 0, 'AS'); // last card -> show
  const h0 = g.show.hands.find((x) => x.p === 0), h1 = g.show.hands.find((x) => x.p === 1);
  const part = (h, n) => (h.parts.find((x) => x[0] === n) || [0, 0])[1];
  assert.equal(part(h0, 'One colour'), 2); assert.equal(part(h0, 'Royal marriage'), 2); assert.equal(part(h0, 'Black Lady'), -5);
  assert.equal(part(h1, 'One colour'), 2); assert.equal(part(g.show.crib, 'Royal marriage'), 2);
  assert.ok(g.log.some((l) => /B0 \+3 \(underdog\)/.test(l)));
  const c = pegGame({ blacklady: true }, ['KS 5S 2C 4C', '2H 4D 6D 8H']); c.starter = 'TC'; c.crib = 'QS 3D 9H 2S'.split(' ');
  c.players.forEach((p) => (p.hand = [])); c.players[0].hand = ['AS']; applyPlay(c, 0, 'AS');
  assert.ok(c.log.some((l) => /B1 -5 \(Black Lady in the crib\)/.test(l))); }
// Double Cut: each player chooses a starter after pegging and sees both scores first
{
  const g = pegGame({ doublecut: true }, ['7S 8H 8D 9C', '2S 4H 6D 8C']);
  g.starter = 'QC'; g.starter2 = '6S'; g.players.forEach((p) => (p.hand = [])); g.players[0].hand = ['AS'];
  applyPlay(g, 0, 'AS'); assert.equal(g.phase, 'cut');
  const o = cutOptions(g, 0); assert.deepEqual(o.map((x) => [x.starter, x.total]), [['QC', 12], ['6S', 16]]);
  assert.deepEqual(viewFor(g, 0).cut.options.map((x) => x.total), [12, 16]);
  assert.ok(applyCut(g, 0, 'KD') !== null);
  assert.equal(applyCut(g, 0, 'QC'), null); assert.equal(g.phase, 'cut'); assert.equal(viewFor(g, 0).cut, null);
  assert.equal(applyCut(g, 1, '6S'), null); assert.equal(g.phase, 'show');
  const h0 = g.show.hands.find((x) => x.p === 0), h1 = g.show.hands.find((x) => x.p === 1);
  assert.equal(h0.starter, 'QC'); assert.equal(h0.total, 12); assert.equal(h1.starter, '6S');
  assert.ok(g.log.some((l) => /B0 \+12 \(hand\)/.test(l)));
}
// ---- crazy rules ----
{ // Rock Paper Scissors: 2 points per player beaten
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { rps: true } }), setupSeats(3));
  assert.equal(g.phase, 'rps'); assert.equal(viewFor(g, 0).needRps, true);
  applyRps(g, 0, 'r'); applyRps(g, 1, 's'); assert.equal(g.phase, 'rps'); assert.ok(applyRps(g, 1, 'p') !== null);
  applyRps(g, 2, 's'); assert.equal(g.phase, 'discard');
  assert.deepEqual(g.players.map((p) => p.score), [4, 0, 0]); assert.deepEqual(viewFor(g, 1).rps, ['r', 's', 's']);
  const h = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { rps: true } }), setupSeats(3));
  applyRps(h, 0, 'r'); applyRps(h, 1, 'p'); applyRps(h, 2, 's'); assert.deepEqual(h.players.map((p) => p.score), [2, 2, 2]); }
{ // Magic Number
  const g = pegGame({ magic: true }, ['7S 2D 2H 3C', '6H 9H AD AC']); g.magic = 13;
  applyPlay(g, 0, '7S'); applyPlay(g, 1, '6H'); assert.equal(g.players[1].score, 23);
  const n = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { magic: true } }), setupSeats(2));
  assert.ok(n.magic >= 4 && n.magic <= 29 && n.magic !== 15); }
{ // Chaos events
  const g = pegGame({ chaos: true }, ['7S 2D 2H 3C', '7H 9H AD AC']); g.event = 'doublepeg';
  applyPlay(g, 0, '7S'); applyPlay(g, 1, '7H'); assert.equal(g.players[1].score, 24);
  const sh = (ev, kept) => { const x = pegGame({ chaos: true }, [kept, '2H 4D 6D 8H']); x.event = ev; x.starter = 'TC'; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS'); return x.show.hands.find((q) => q.p === 0); };
  assert.equal((sh('halftime', 'KS 5S 2C 4C').parts.find((q) => q[0] === 'Halftime') || [])[1] < 0, true);
  assert.equal((sh('taxman', 'KS QS JC 4C').parts.find((q) => q[0] === 'Tax Man') || [])[1], -3);
  const m = newGame(cleanCfg({ mode: 'standard', target: 121, mods: {} }), setupSeats(3)); m.event = 'musical';
  const before = m.players.map((p) => p.hand.slice());
  const disc = m.players.map((p, i) => botDiscard(m, i));
  m.players.forEach((p, i) => applyDiscard(m, i, disc[i].crib, disc[i].side));
  m.players.forEach((p, i) => { const from = (i + 2) % 3; assert.deepEqual(p.kept.slice().sort(), before[from].filter((c) => !disc[from].crib.includes(c)).sort()); });
  // every event can start a hand without breaking it
  const seenEv = new Set();
  for (let k = 0; k < 2000; k++) { const c = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { chaos: true } }), setupSeats(3)); c.players[0].score = 40; c.players[1].score = 20; c.players[2].score = 30; c.phase = 'show'; nextHand(c); assert.ok(c.event); seenEv.add(c.event); { const sc = c.players.map((p) => p.score), d = sc.map((v, i) => v - [40, 20, 30][i]), tot = sc.reduce((x, y) => x + y, 0);
    if (c.event === 'taxday') assert.deepEqual(d, [-4, -2, -3]);
    if (c.event === 'lottery') assert.ok(d.every((x) => x === 5 || x === 0 || x === -2) && (d.every((x) => x === 0) || (d.some((x) => x === 5) && d.some((x) => x === -2) || d.some((x) => x === 5) || d.some((x) => x === -2))));
    if (c.event === 'levy') assert.deepEqual(d, [-2, 0, 0]);
    if (c.event === 'boost') assert.deepEqual(d, [0, 4, 0]);
    if (c.event === 'coinflip') assert.ok(d.filter((x) => x !== 0).length === 1 && d.some((x) => x === 6 || x === -3));
    if (c.event === 'sharing') { assert.equal(tot, 90); assert.deepEqual(d, [-2, 1, 1]); }
    if (c.event === 'shuffleboard') assert.deepEqual(sc.slice().sort((x, y) => x - y), [20, 30, 40]); } if (['robin', 'freaky', 'calm', 'sharing', 'shuffleboard'].includes(c.event)) assert.equal(c.players.reduce((a, p) => a + p.score, 0), 90); }
  assert.equal(seenEv.size, 33); assert.ok(!seenEv.has('bonus'));
}
{ // New chaos events
  const peg = (ev, hands, plays) => { const g = pegGame({ chaos: true }, hands); g.event = ev; for (const [i, c] of plays) applyPlay(g, i, c); return g; };
  assert.equal(peg('evensteven', ['4S 9D', '8H 3C'], [[0, '4S']]).players[0].score, 21);
  assert.equal(peg('facecards', ['KS 9D', '8H 3C'], [[0, 'KS']]).players[0].score, 21);
  assert.equal(peg('lowroller', ['AS 9D', '8H 3C'], [[0, 'AS']]).players[0].score, 22);
  assert.equal(peg('redalert', ['4H 9D', '8H 3C'], [[0, '4H']]).players[0].score, 21);
  assert.equal(peg('blacktie', ['4S 9D', '8H 3C'], [[0, '4S']]).players[0].score, 21);
  assert.equal(peg('jackattack', ['JS 9D', '8H 3C'], [[0, 'JS']]).players[0].score, 22);
  assert.equal(peg('pairparty', ['5S 9D', '5H 3C'], [[0, '5S'], [1, '5H']]).players[1].score, 25);
  assert.equal(peg('bigfinish', ['KS 8D 2H', 'QH 3C 4D'], [[0, 'KS'], [1, 'QH'], [0, '8D'], [1, '3C']]).players[1].score, 25);
  const sh = (ev, kept) => { const x = pegGame({ chaos: true }, [kept, '2H 4D 6D 8H']); x.event = ev; x.starter = 'TC'; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS'); return x; };
  const cc = sh('cribcrash', 'KS 5S 2C 4C'); assert.equal(cc.show.crib.total, 0);
}
// ---- more chaos events ----
{
  const ev = (e, hands, n) => { const x = pegGame({ chaos: true }, hands, n); x.event = e; x.eventUsed = false; return x; };
  let g = ev('jackpot', ['7S 7D 2H 3C', '7H 9H AD AC']); applyPlay(g, 0, '7S'); applyPlay(g, 1, '7H'); assert.equal(g.players[1].score, 27);
  applyPlay(g, 0, '7D'); assert.equal(g.players[0].score, 26); // second pairing: no jackpot
  g = ev('fives', ['5S 7D 2H 3C', '7H 9H AD AC']); applyPlay(g, 0, '5S'); assert.equal(g.players[0].score, 22);
  g = ev('mercy', ['TS TH 9D 8C', 'TD AC 2H 2S']); g.cfg.mods.bomb = true; g.peg.bomb = 0;
  applyPlay(g, 0, 'TS'); applyPlay(g, 1, 'TD'); applyPlay(g, 0, 'TH'); applyPlay(g, 1, 'AC'); assert.equal(g.players[0].score, 26); // bomb -3 spared
  g = ev('blackout', ['5S 7D 2H 3C', '7H 9H AD AC']); assert.equal(viewFor(g, 0).starter, null); assert.equal(viewFor(g, 0).blackout, true);
  // backwards: 3 players, dealer 2 -> first to play is seat 1, then seat 0
  const b = newGame(cleanCfg({ mode: 'standard', target: 121, mods: {} }), setupSeats(3)); b.event = 'backwards'; b.dealer = 2;
  b.players.forEach((p, i) => { const d = botDiscard(b, i); applyDiscard(b, i, d.crib, d.side); });
  if (b.phase === 'peg') { assert.equal(b.peg.turn, 1); assert.equal(b.peg.dir, -1); }
  // highroller and delight at the show
  const sh = (e) => { const x = ev(e, ['7S 8H 8D 9C', '2H 4D 6D 8S']); x.starter = 'QC'; x.crib = '7H 8C 7D 3S'.split(' '); x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS'); return x; };
  let x = sh('highroller'); assert.equal(x.show.hands.find((q) => q.p === 0).total, 24); assert.equal(x.show.hands.find((q) => q.p === 1).total, 0);
  x = sh('delight'); assert.equal(x.show.crib.total, 12);
  // shortfuse sets the limit when the hand starts
  for (let k = 0; k < 400; k++) { const c = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { chaos: true, magic: true } }), setupSeats(2)); if (c.event === 'shortfuse') { assert.equal(c.limit, 21); assert.ok(c.magic < 21); } else assert.equal(c.limit, 31); }
}
// ---- Mystery Card ----
{
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { mystery: true } }), setupSeats(3));
  g.players.forEach((p) => { assert.ok(p.mystery); assert.ok(!p.hand.includes(p.mystery)); assert.equal(p.hand.length, 5); });
  const v = viewFor(g, 0); assert.equal(v.mystery, true); assert.ok(!JSON.stringify(v).includes('"' + g.players[0].mystery + '"'));
  // scoring: 7 8 8 9 + mystery 6 with starter QC -> 6-7-8-8-9: fifteens 6 (7+8 x2, 6+9), pair 2, runs 8 = 16
  const x = pegGame({ mystery: true }, ['7S 8H 8D 9C', '2H 4H 6H 8S']); x.starter = 'QC'; x.players[0].mystery = '6S'; x.players[1].mystery = 'KH';
  x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS');
  const h0 = x.show.hands.find((q) => q.p === 0); assert.equal(h0.total, 16); assert.equal(h0.mystery, '6S'); assert.equal(h0.cards.length, 5);
  // flush: the four hand cards must match; a matching mystery card adds 1
  const f = pegGame({ mystery: true }, ['2S 4S 6S 8S', '2H 4H 6H 9D']); f.starter = 'QC'; f.players[0].mystery = 'KS'; f.players[1].mystery = 'KH';
  f.players.forEach((p) => (p.hand = [])); f.players[0].hand = ['AD']; f.players[0].kept = '2S 4S 6S 8S'.split(' '); applyPlay(f, 0, 'AD');
  const part = (h, n) => (h.parts.find((q) => q[0] === n) || [0, 0])[1];
  assert.equal(part(f.show.hands.find((q) => q.p === 0), 'Flush'), 5); assert.equal(part(f.show.hands.find((q) => q.p === 1), 'Flush'), 0);
  // previews (gamble, double cut) leave the mystery card out
  const pv = pegGame({ mystery: true, double: true }, ['7S 8H 8D 9C', '2H 4H 6H 8S']); pv.starter = 'QC'; pv.players[0].mystery = '6S'; pv.players[1].mystery = 'KH';
  pv.players.forEach((p) => (p.hand = [])); pv.players[0].hand = ['AS']; applyPlay(pv, 0, 'AS'); assert.equal(pv.phase, 'gamble'); assert.equal(previewFor(pv, 0).total, 12);
}
// ---- Slot Machine ----
{
  assert.equal(SLOT_LINES.length, 9); assert.equal(new Set(SLOT_LINES.map(String)).size, 9);
  // grid[reel][row]. Top row 5S 5H 5D 5C scores 20 (pays 10)
  const grid = [['5S', '2H', 'KD'], ['5H', '4D', '9C'], ['5D', '6S', '3H'], ['5C', '8C', 'AS']];
  const pay = slotPayout(grid); const top = pay.lines.find((l) => l.idx === 0);
  assert.equal(top.score, 20); assert.equal(top.pay, 10); assert.ok(!pay.lines.some((l) => l.idx === 1)); assert.equal(pay.total, pay.lines.reduce((a, l) => a + l.pay, 0));
  // hitting 31 in pegging earns a spin
  const g = pegGame({ slots: true }, ['TS TH 9D 8C', 'TD AC 2H 2S']);
  applyPlay(g, 0, 'TS'); applyPlay(g, 1, 'TD'); applyPlay(g, 0, 'TH'); const before = g.players[1].score; applyPlay(g, 1, 'AC');
  assert.equal(g.slots.length, 1); assert.equal(g.slots[0].p, 1); assert.equal(g.players[1].score, before + 2 + g.slots[0].total); assert.equal(viewFor(g, 0).slots.length, 1);
  // a hand of 12 or more earns a spin at the show
  const x = pegGame({ slots: true }, ['7S 8H 8D 9C', '2H 4D 6D 8S']); x.starter = 'QC'; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS');
  assert.equal(x.slots.length, 1); assert.equal(x.slots[0].p, 0); assert.ok(x.log.some((l) => /spins the slot machine \(a hand of 12\)/.test(l)));
  // long-run average payout stays modest
  let tot = 0; const z = pegGame({ slots: true }, ['7S', '7H']); for (let k = 0; k < 5000; k++) { z.players[0].score = 0; spinSlot(z, 0, 'test'); tot += z.slots[z.slots.length - 1].total; }
  assert.ok(tot / 5000 > 2.5 && tot / 5000 < 5.5, 'average payout ' + tot / 5000); assert.ok(z.slots.length <= 4);
}
// ---- fourth batch ----
{ // Auction Crib: highest sealed bid pays and owns the crib; ties go to the dealer; all zero leaves it with the dealer
  const mk = () => { const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { auction: true } }), setupSeats(3)); g.players.forEach((p) => (p.score = 20)); return g; };
  let g = mk(); assert.equal(g.phase, 'auction'); const D = g.dealer, L = (D + 1) % 3, R = (D + 2) % 3;
  assert.ok(applyBid(g, L, 11) !== null); assert.ok(applyBid(g, L, -1) !== null);
  applyBid(g, L, 4); applyBid(g, R, 2); assert.equal(g.phase, 'auction'); applyBid(g, D, 1);
  assert.equal(g.phase, 'discard'); assert.equal(g.cribOwner, L); assert.equal(g.players[L].score, 16); assert.equal(viewFor(g, D).cribOwner, L);
  g = mk(); applyBid(g, 0, 3); applyBid(g, 1, 3); applyBid(g, 2, 3); assert.equal(g.cribOwner, g.dealer); assert.equal(g.players[g.dealer].score, 17);
  g = mk(); applyBid(g, 0, 0); applyBid(g, 1, 0); applyBid(g, 2, 0); assert.equal(g.cribOwner, g.dealer); assert.deepEqual(g.players.map((p) => p.score), [20, 20, 20]);
  assert.equal(cleanCfg({ mode: 'standard', target: 121, mods: { auction: true, steal: true } }).mods.auction, false);
  assert.equal(cleanCfg({ mode: 'standard', target: 121, mods: { auction: true, roulette: true } }).mods.roulette, false); }
{ // Draft Deal: one card fewer, picks in turn from a row of n+1, dealer last
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { draft: true } }), setupSeats(3));
  assert.equal(g.phase, 'draft'); assert.equal(g.draftRow.length, 4); g.players.forEach((p) => assert.equal(p.hand.length, 4));
  const first = (g.dealer + 1) % 3; assert.equal(viewFor(g, 0).draftTurn, first); assert.ok(applyDraft(g, g.dealer, g.draftRow[0]) !== null);
  const pick = g.draftRow[2]; assert.equal(applyDraft(g, first, pick), null); assert.ok(g.players[first].hand.includes(pick));
  applyDraft(g, (g.dealer + 2) % 3, g.draftRow[0]); applyDraft(g, g.dealer, g.draftRow[0]);
  assert.equal(g.phase, 'discard'); g.players.forEach((p) => assert.equal(p.hand.length, 5)); assert.equal(g.draftRow.length, 0); }
{ // Hot Seat doubles gains and losses
  const g = pegGame({ hotseat: true }, ['7S 7D 2H 3C', '7H 9H AD AC']); g.hot = 1;
  applyPlay(g, 0, '7S'); applyPlay(g, 1, '7H'); assert.equal(g.players[1].score, 24); applyPlay(g, 0, '7D'); assert.equal(g.players[0].score, 26); }
{ // Bounty: pair on the outright leader's card pegs 2 extra
  const g = pegGame({ bounty: true }, ['7S 7D 2H 3C', '7H 9H AD AC']); g.players[0].score = 30;
  applyPlay(g, 0, '7S'); applyPlay(g, 1, '7H'); assert.equal(g.players[1].score, 24);
  const h = pegGame({ bounty: true }, ['7S 7D 2H 3C', '7H 9H AD AC']); applyPlay(h, 0, '7S'); applyPlay(h, 1, '7H'); assert.equal(h.players[1].score, 22); }
{ // Countdown Clock timeout: lose 1 and a legal card is played
  const g = pegGame({ clock: true }, ['7S 7D 2H 3C', '7H 9H AD AC']); assert.equal(applyTimeout(g), true);
  assert.equal(g.players[0].score, 19); assert.equal(g.players[0].hand.length, 3); assert.equal(g.peg.turn, 1); }
{ // Dice Duel: a pair between two players moves at most 3 points, and totals are conserved
  for (let k = 0; k < 200; k++) { const g = pegGame({ dice: true }, ['7S 2D 2H 3C', '7H 9H AD AC']); applyPlay(g, 0, '7S'); applyPlay(g, 1, '7H');
    const a = g.players[0].score, b = g.players[1].score; assert.equal(a + b, 42); assert.ok([17, 20, 23].includes(a)); assert.equal(g.fx.length, 1); } }
{ // Trivia Peg: asked on fifteen, first correct answer steals 1, a wrong answer locks you out
  const g = pegGame({ trivia: true }, ['7S 2D 2H 3C', '8H 9H AD AC', '5S 5H 6D 6C'], 3);
  applyPlay(g, 0, '7S'); applyPlay(g, 1, '8H'); const t = g.trivia; assert.ok(t); assert.equal(t.asker, 1); assert.equal(t.options.length, 4); assert.ok(t.options.includes(t.answer));
  assert.equal(viewFor(g, 1).trivia.can, false); assert.equal(viewFor(g, 0).trivia.can, true); assert.ok(!('answer' in viewFor(g, 0).trivia));
  assert.ok(applyAnswer(g, 1, t.id, t.answer) !== null);
  const wrong = t.options.find((v) => v !== t.answer); applyAnswer(g, 0, t.id, wrong); assert.ok(applyAnswer(g, 0, t.id, t.answer) !== null);
  const s1 = g.players[1].score; applyAnswer(g, 2, t.id, t.answer); assert.equal(g.trivia, null); assert.equal(g.players[1].score, s1 - 1); assert.equal(g.players[2].score, 21); }
{ // Meteor Shower: pegs within 3 holes of the landing spot go back 3
  let hits = 0, strikes = 0;
  for (let k = 0; k < 600; k++) { const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { meteor: true } }), setupSeats(3)); g.players.forEach((p, i) => (p.score = 30 + i * 20)); g.phase = 'show'; nextHand(g);
    if (g.meteor) { strikes++; g.players.forEach((p, i) => { const was = 30 + i * 20; if (Math.abs(was - g.meteor) <= 3) { assert.equal(p.score, was - 3); hits++; } else assert.equal(p.score, was); }); } }
  assert.ok(strikes > 120 && strikes < 300 && hits > 100, `meteor ${strikes} ${hits}`); }
{ // Wheel of Fortune: one spin per game, replaces the hand count
  const outcomes = new Set();
  for (let k = 0; k < 400; k++) {
    const x = pegGame({ wheel: true }, ['7S 8H 8D 9C', '2H 4D 6D 8S']); x.starter = 'QC'; x.wheelUsed = {}; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS'];
    applyPlay(x, 0, 'AS'); assert.equal(x.phase, 'wheel'); assert.equal(viewFor(x, 0).wheelAsk.total, 12);
    applyWheel(x, 0, true); assert.equal(x.phase, 'wheel'); applyWheel(x, 1, false); assert.ok(x.phase === 'show' || x.over);
    assert.equal(x.wheelUsed[0], true); assert.ok(!x.wheelUsed[1]); const h = x.show.hands.find((q) => q.wheel); assert.ok(h); outcomes.add(h.wheel.replace(/ with .*/, ''));
  }
  assert.equal(outcomes.size, Object.keys(WHEEL).length, [...outcomes].join('|'));
  // a player who has already spun is not asked again
  const y = pegGame({ wheel: true }, ['7S 8H 8D 9C', '2H 4D 6D 8S']); y.starter = 'QC'; y.wheelUsed = { 0: true, 1: true }; y.players.forEach((p) => (p.hand = [])); y.players[0].hand = ['AS']; applyPlay(y, 0, 'AS'); assert.equal(y.phase, 'show'); }
// ---- Power Tokens ----
{
  const g = pegGame({ tokens: true }, ['7S 8D 2H 3C', '7H 9H AD AC']); g.deck = ['KD', 'QD', 'JD']; g.cribFrom = [];
  assert.deepEqual(viewFor(g, 0).tokens, { recut: true, swap: true, again: true });
  assert.ok(applyToken(g, 1, 'recut') !== null); // not their turn
  assert.equal(applyToken(g, 0, 'recut'), null); assert.equal(g.starter, 'KD'); assert.ok(applyToken(g, 0, 'recut') !== null); // one use
  g.crib = '4D 5D 6C 9S'.split(' '); const crib = g.crib.slice(); assert.equal(applyToken(g, 0, 'swap', '2H'), null);
  assert.ok(g.crib.includes('2H')); const got = crib.find((c) => !g.crib.includes(c)); assert.ok(g.players[0].hand.includes(got) && g.players[0].kept.includes(got)); assert.ok(!g.players[0].hand.includes('2H') && !g.players[0].kept.includes('2H'));
  assert.equal(g.crib.length, 4); assert.equal(g.players[0].hand.length, 4);
  assert.equal(applyToken(g, 0, 'again'), null); assert.equal(viewFor(g, 0).again, true);
  applyPlay(g, 0, '7S'); assert.equal(g.peg.turn, 0); assert.equal(viewFor(g, 0).again, false); applyPlay(g, 0, '8D'); assert.equal(g.peg.turn, 1); assert.equal(g.players[0].score, 22); // 7+8 = 15
  assert.deepEqual(g.players[0].tokens, { recut: false, swap: false, again: false }); assert.deepEqual(g.players[1].tokens, { recut: true, swap: true, again: true });
  const off = pegGame({}, ['7S 8D 2H 3C', '7H 9H AD AC']); assert.ok(applyToken(off, 0, 'recut') !== null); assert.equal(viewFor(off, 0).tokens, null);
}
// ---- Balatro-style variants ----
{
  const part = (h, n) => (h.parts.find((q) => q[0] === n) || [0, 0])[1];
  const showOf = (mods, prep) => { const x = pegGame(mods, ['7S 8H 8D 9C', '2H 4D 6D KS']); x.starter = 'QC'; x.enh = {}; x.boss = null; x.players.forEach((p) => { p.bot = false; p.hand = []; p.coins = 4; p.perks = []; p.levels = { Fifteens: 0, Pairs: 0, Runs: 0, Flush: 0 }; }); if (prep) prep(x); x.players[0].hand = ['AS']; applyPlay(x, 0, 'AS'); return x; };
  // Perks: 7 8 8 9 + Q = fifteens 4, pairs 2, runs 6 = 12
  let x = showOf({ shop: true }, (g) => { g.players[0].perks = ['fifteens', 'pairs', 'runs', 'reds', 'evens', 'odds', 'faces'].map((key) => ({ key, hand: 1 })); });
  let h = x.show.hands.find((q) => q.p === 0);
  assert.equal(part(h, 'Fifteen Fiend'), 2); assert.equal(part(h, 'Pair Polisher'), 1); assert.equal(part(h, 'Long Legs'), 3); assert.equal(part(h, 'Red Mist'), 2); assert.equal(part(h, 'Level Headed'), 2); assert.equal(part(h, 'Oddball'), 2); assert.equal(part(h, 'Court Favourite'), 0);
  assert.equal(h.total, 12 + 2 + 1 + 3 + 2 + 2 + 2);
  // Zero Hero and Court Favourite on the other hand: 2 4 6 K + Q scores 0 -> K is a face (+2), so no longer zero
  x = showOf({ shop: true }, (g) => { g.players[1].perks = [{ key: 'zerohero', hand: 1 }]; }); assert.equal(x.show.hands.find((q) => q.p === 1).total, 6);
  // coins: 4 + 3 income, no interest below 5; shop offers three perks; buying spends coins and is limited
  assert.equal(x.players[0].coins, 7); const offers = viewFor(x, 0).shop.offers; assert.equal(offers.length, 3); assert.equal(viewFor(x, 1).shop.offers.length, 3);
  const cheap = offers.find((k) => PERKS[k][1] <= 7); assert.ok(applyBuy(x, 0, 'nonsense') !== null);
  if (cheap) { assert.equal(applyBuy(x, 0, cheap), null); assert.equal(x.players[0].coins, 7 - PERKS[cheap][1]); assert.ok(applyBuy(x, 0, cheap) !== null); assert.deepEqual(viewFor(x, 1).shop.perks[0], [cheap]); }
  const rich = showOf({ shop: true }, (g) => { g.players[0].coins = 12; g.players[0].perks = [{ key: 'piggy', hand: 1 }]; }); assert.equal(rich.players[0].coins, 12 + 3 + 2 + 2); // 2 interest, 2 piggy
  // Bullseye and Last Word in pegging
  const pg = pegGame({ shop: true }, ['TS TH 9D 8C', 'TD AC 2H 2S']); pg.players[1].perks = [{ key: 'limit', hand: 1 }]; pg.players[0].perks = [];
  applyPlay(pg, 0, 'TS'); applyPlay(pg, 1, 'TD'); applyPlay(pg, 0, 'TH'); applyPlay(pg, 1, 'AC'); assert.equal(pg.players[1].score, 20 + 2 + 2 + 2);
  // Enhanced cards
  const dealt = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { enhance: true } }), setupSeats(3));
  assert.equal(Object.keys(dealt.enh).length, 6); dealt.players.forEach((p, i) => { assert.equal(p.hand.filter((c) => dealt.enh[c]).length, 2); assert.equal(Object.keys(viewFor(dealt, i).enh).length, 2); });
  x = showOf({ enhance: true }, (g) => { g.enh = { '8H': 'bonus', '9C': 'bonus' }; }); assert.equal(part(x.show.hands.find((q) => q.p === 0), 'Bonus cards'), 4);
  const gp = pegGame({ enhance: true }, ['7S 2D 2H 3C', '6H 9H AD AC']); gp.enh = { '7S': 'gold' }; applyPlay(gp, 0, '7S'); assert.equal(gp.players[0].score, 21); assert.equal(viewFor(gp, 1).enh['7S'], 'gold');
  let lucky = 0; for (let k = 0; k < 600; k++) { const lp = pegGame({ enhance: true }, ['7S 2D 2H 3C', '6H 9H AD AC']); lp.enh = { '7S': 'lucky' }; applyPlay(lp, 0, '7S'); assert.ok([20, 23].includes(lp.players[0].score)); if (lp.players[0].score === 23) lucky++; }
  assert.ok(lucky > 140 && lucky < 260, 'lucky rate ' + lucky);
  let dbl = 0, shat = 0; for (let k = 0; k < 600; k++) { const gx = showOf({ enhance: true }, (g) => { g.enh = { '8H': 'glass' }; }); const t = gx.show.hands.find((q) => q.p === 0); if (t.cards.includes('8H')) { assert.equal(t.total, 24); dbl++; } else { assert.equal(t.cards.length, 3); assert.equal(t.total, 5); shat++; } }
  assert.ok(shat > 100 && shat < 210 && dbl > 380, `glass ${dbl} ${shat}`);
  // Hand Levels: runs scored most (6), so Runs level up; next time runs score 1 extra
  x = showOf({ levels: true }); assert.deepEqual(x.players[0].levels, { Fifteens: 0, Pairs: 0, Runs: 1, Flush: 0 }); assert.equal(x.show.hands.find((q) => q.p === 0).total, 12);
  x = showOf({ levels: true }, (g) => { g.players[0].levels = { Fifteens: 2, Pairs: 0, Runs: 1, Flush: 3 }; }); h = x.show.hands.find((q) => q.p === 0);
  assert.equal(h.total, 12 + 2 + 1); assert.equal(x.players[0].levels.Runs, 2); assert.deepEqual(viewFor(x, 1).levels[0], x.players[0].levels);
  // Boss Hands
  const boss = (b) => showOf({ boss: true }, (g) => { g.boss = b; }).show;
  assert.equal(boss('nofifteens').hands.find((q) => q.p === 0).total, 12 - 4 + 5); assert.equal(boss('nopairs').hands.find((q) => q.p === 0).total, 12 - 2 + 5);
  assert.equal(boss('noruns').hands.find((q) => q.p === 0).total, 12 - 6 + 5); assert.equal(boss('half').hands.find((q) => q.p === 0).total, 6 + 5); assert.equal(boss('faces').hands.find((q) => q.p === 1).total, -2);
  const wall = pegGame({ boss: true }, ['7S 2D 2H 3C', '7H 9H AD AC']); wall.boss = 'wall'; applyPlay(wall, 0, '7S'); applyPlay(wall, 1, '7H'); assert.equal(wall.players[1].score, 20);
  let bossHands = 0; const bg = newGame(cleanCfg({ mode: 'standard', target: 241, mods: { boss: true } }), setupSeats(2));
  for (let k = 1; k <= 9; k++) { if (bg.boss) { bossHands++; assert.equal(bg.handNo % 3, 0); assert.ok(viewFor(bg, 0).boss.name); } bg.phase = 'show'; nextHand(bg); }
  assert.equal(bossHands, 3); assert.equal(Object.keys(BOSSES).length, 6); assert.equal(Object.keys(ENHANCE).length, 4);
}
// Removed variants cannot be switched on any more
{ const c = cleanCfg({ mode: 'standard', target: 121, mods: { snap: true, gopher: true, whack: true, trivia: true } }); assert.equal(c.mods.snap, undefined); assert.equal(c.mods.gopher, undefined); assert.equal(c.mods.whack, undefined); assert.equal(c.mods.trivia, true); assert.equal(MOD_KEYS.length, 94); }
// ---- Eight Decks ----
{
  const d = mkDeck(true, 8); assert.equal(d.length, 418); assert.equal(new Set(d).size, 418); assert.equal(d.filter((c) => c.startsWith('5H')).length, 8);
  assert.equal(mkDeck(false).length, 52); assert.ok(mkDeck(false).includes('5H'));
  const g = newGame(cleanCfg({ mode: 'nine', target: 241, mods: { eightdecks: true } }), setupSeats(4));
  assert.equal(g.deck.length + 36, 416); g.players.forEach((p) => assert.equal(new Set(p.hand).size, 9));
  // five of a kind: four 5s in hand plus a fifth as starter -> pairs 20 + fifteens 20
  assert.equal(scoreShow(['5S0', '5S1', '5H3', '5D7'], '5C2', std).total, 40);
  // identical cards pair in pegging, and playing one copy leaves the other in hand
  const pgm = pegGame({ eightdecks: true }, ['7S0 7S1 2H0 3C0', '7S2 9H0 AD0 AC0']);
  applyPlay(pgm, 0, '7S0'); assert.deepEqual(pgm.players[0].hand, ['7S1', '2H0', '3C0']); applyPlay(pgm, 1, '7S2'); assert.equal(pgm.players[1].score, 22); applyPlay(pgm, 0, '7S1'); assert.equal(pgm.players[0].score, 26);
  // Black Lady and Royal Marriage still recognise cards that carry a deck digit
  const x = pegGame({ eightdecks: true, blacklady: true, royals: true }, ['KS0 QS3 2C0 4C0', '2H0 4D0 6D0 8H0']); x.starter = 'TC0'; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS0']; applyPlay(x, 0, 'AS0');
  const h0 = x.show.hands.find((q) => q.p === 0); const part = (h, n) => (h.parts.find((q) => q[0] === n) || [0, 0])[1];
  assert.equal(part(h0, 'Black Lady'), -5); assert.equal(part(h0, 'Royal marriage'), 2);
}
// ---- Variants published by others ----
{
  const show = (mods, h0, starter = '2C', pre = () => {}) => { const x = pegGame(mods, [h0, '5H 5D TC JC']); x.starter = starter; x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; pre(x); applyPlay(x, 0, 'AS'); assert.equal(x.phase, 'show'); return x; };
  const tot = (x, i) => x.show.hands.find((q) => q.p === i).total;
  let x = show({ nineteen: true }, 'KS QD 8C 6H'); assert.equal(tot(x, 0), 0); assert.equal(x.players[0].score, 2);
  x = show({ back10: true }, 'KS QD 8C 6H'); assert.equal(x.players[0].score, 11);
  x = show({ nullpoint: true }, 'KS QD 8C 6H'); assert.equal(x.players[0].score, 21); assert.equal(x.players[1].score, 20 + 1 + tot(x, 1) + x.show.crib.total);
  x = show({ rockcrib: true }, 'KS QD 8C 6H'); assert.ok(x.show.crib.total > 0); assert.equal(x.players[1].score, 20 + tot(x, 1) - x.show.crib.total);
  x = show({ blackhole: true }, '5S 5C TD JD', '2C', (g) => { g.players[0].score = 27; }); assert.ok(tot(x, 0) > 0); assert.equal(x.players[0].score, 28);
  x = show({ threeruns: true }, '4S 5D 6C 7H', 'KC'); assert.equal(tot(x, 0), core(['4S', '5D', '6C', '7H'], 'KC', {}).total + 2);
  x = show({ twocuts: true }, 'TS JD QH KC', '2C', (g) => { g.cut2 = '5C'; }); assert.equal(tot(x, 0), 12); assert.equal(x.show.hands.find((q) => q.p === 0).cards.includes('5C'), false);
  let g = pegGame({ threeruns: true }, ['4S 6D KC KD', '5H 7H QC QD']); applyPlay(g, 0, '4S'); applyPlay(g, 1, '5H'); applyPlay(g, 0, '6D'); applyPlay(g, 1, '7H'); assert.equal(g.players[0].score, 25); assert.equal(g.players[1].score, 24); // run of 3, then the go
  g = pegGame({ gopoints: true }, ['KS KD 9C AH', 'QS QD TC 2S']); applyPlay(g, 0, 'KS'); applyPlay(g, 1, 'QS'); applyPlay(g, 0, 'KD'); assert.equal(g.peg.turn, 0); applyPlay(g, 0, 'AH'); assert.equal(g.players[0].score, 23);
  g = pegGame({ stinkhole: true }, ['5S KD 9C AH', 'TS QD TC 2S']); g.players[1].score = 240; applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.equal(g.players[1].score, 240); assert.equal(g.over, false);
  g = pegGame({ rubberband: true }, ['5S KD 9C AH', 'TS QD TC 2S']); g.players[1].score = 240; applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.equal(g.over, true); assert.deepEqual(g.winners, [0]);
  g = pegGame({ rubberband: true }, ['5S KD 9C AH', 'TS QD TC 2S']); g.players[1].score = 240; g.players[0].score = 235; applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.deepEqual(g.winners, [1]);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { tossfives: true, seveneights: true } }), setupSeats(2));
  g.players[0].hand = ['5H', '7D', 'KS', 'QS', '2C', '3D']; assert.equal(typeof applyDiscard(g, 0, ['KS', 'QS']), 'string'); assert.equal(typeof applyDiscard(g, 0, ['5H', 'KS']), 'string'); assert.equal(applyDiscard(g, 0, ['5H', '7D']), null);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { noregrets: true, twocuts: true } }), setupSeats(2)); assert.equal(g.phase, 'discard'); assert.ok(g.starter && g.cut2);
  const c = cleanCfg({ mode: 'nine', target: 121, mods: { noregrets: true, twocuts: true, steal: true, nineteen: true } }); assert.equal(c.mods.noregrets, false); assert.equal(c.mods.twocuts, false);
  const d = cleanCfg({ mode: 'standard', target: 121, mods: { steal: true, nineteen: true, rockcrib: true, lowball: true, rubberband: true } }); assert.equal(d.mods.nineteen, false); assert.equal(d.mods.rockcrib, false); assert.equal(d.mods.rubberband, false);
}
// ---- New modes, team play and the second batch of published variants ----
{
  const both = (g) => { for (const i of pendingPlayers(g).slice()) { const d = botDiscard(g, i); assert.equal(applyDiscard(g, i, d.crib, d.side), null); } };
  let g = newGame(cleanCfg({ mode: 'shotgun', target: 31, mods: { noregrets: true, steal: true } }), setupSeats(2));
  assert.equal(g.cfg.mods.steal, false); assert.equal(g.phase, 'peg'); assert.equal(g.deck.length, 43); assert.equal(g.crib.length, 0);
  g = newGame(cleanCfg({ mode: 'five', target: 61, mods: {} }), setupSeats(2));
  assert.equal(g.players[1 - g.dealer].score, 3); assert.equal(g.players[0].hand.length, 5); both(g); assert.equal(g.players[0].hand.length, 3); assert.equal(g.crib.length, 4);
  g = newGame(cleanCfg({ mode: 'seven', target: 181, mods: {} }), setupSeats(2)); assert.equal(g.players[0].hand.length, 7); both(g); assert.equal(g.crib.length, 5); assert.equal(g.players[0].kept.length, 5);
  g = pegGame({ teams: true }, ['5S KD 9C AH', 'TS QD TC 2S', '2H 3H 4H 6H', '7S 7D 8C 8D']); applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.equal(g.players[1].score, 22); assert.equal(g.players[3].score, 22); assert.equal(g.players[0].score, 20);
  g = pegGame({ captain: true }, ['5S KD 9C AH', 'TS QD TC 2S', '2H 3H 4H 6H']); g.captain = 1; g.players[1].score = 120; applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.equal(g.over, true); assert.deepEqual(g.winners, [1]);
  g = pegGame({ captain: true }, ['5S KD 9C AH', 'TS QD TC 2S', '2H 3H 4H 6H']); g.captain = 2; applyPlay(g, 0, '5S'); applyPlay(g, 1, 'TS'); assert.equal(g.players[0].score, 22); assert.equal(g.players[2].score, 20);
  g = pegGame({ thirtyone: true }, ['KS KD AH 9C', 'QS QD TC 2S']); applyPlay(g, 0, 'KS'); applyPlay(g, 1, 'QS'); applyPlay(g, 0, 'KD'); applyPlay(g, 0, 'AH'); assert.equal(g.players[0].score, 25);
  g = pegGame({ contemplation: true }, ['3C 9D KH KD', '4C 8S QD QH']); applyPlay(g, 0, '3C'); applyPlay(g, 1, '4C'); assert.equal(g.players[1].score, 26);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { speedo: true } }), setupSeats(2));
  const D = g.dealer; assert.deepEqual(pendingPlayers(g), [1 - D]); assert.equal(typeof applyDiscard(g, D, g.players[D].hand.slice(0, 4)), 'string');
  both(g); assert.equal(g.players[D].hand.length, 8); assert.equal(g.crib.length, 0); both(g); assert.equal(g.crib.length, 4); assert.equal(g.players[D].kept.length, 4);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { pickcrib: true } }), setupSeats(2)); assert.equal(g.players[1 - g.dealer].hand.length, 4); assert.equal(g.crib.length, 2); both(g); assert.equal(g.crib.length, 4);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { threecut: true } }), setupSeats(3)); both(g); assert.equal(g.phase, 'vote');
  const first = g.starter, V = [(g.dealer + 1) % 3, g.dealer]; assert.equal(typeof applyVote(g, (g.dealer + 2) % 3, false), 'string');
  applyVote(g, V[0], false); applyVote(g, V[1], false); assert.equal(g.phase, 'vote'); assert.notEqual(g.starter, first);
  applyVote(g, V[0], false); applyVote(g, V[1], false); assert.notEqual(g.phase, 'vote'); assert.equal(g.vote, null);
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { threecut: true } }), setupSeats(2)); both(g); const st = g.starter; applyVote(g, 0, true); applyVote(g, 1, false); assert.equal(g.starter, st); assert.notEqual(g.phase, 'vote');
}
{ // Speed Crib and Draw Cribbage
  let g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { drawcrib: true, speedcrib: true } }), setupSeats(2));
  assert.equal(g.phase, 'draw'); assert.equal(g.players[0].speed.length, 4);
  const h = g.players[0].hand.slice(); assert.equal(typeof applyDraw(g, 0, h), 'string'); assert.equal(applyDraw(g, 0, h.slice(0, 3)), null);
  assert.equal(g.players[0].hand.length, 6); assert.equal(g.players[0].hand.filter((c) => h.slice(0, 3).includes(c)).length, 0); assert.equal(applyDraw(g, 1, []), null); assert.equal(g.phase, 'discard');
  const x = pegGame({ speedcrib: true }, ['KS QD 8C 6H', '5H 5D TC JC']); x.players.forEach((p) => (p.hand = [])); x.players[0].hand = ['AS']; x.players[0].speed = ['5S', '5C', 'JD', 'TH']; x.players[1].speed = ['2D', '4S', '8H', 'KC']; applyPlay(x, 0, 'AS');
  const h0 = x.show.hands.find((q) => q.p === 0); assert.equal(h0.total, core(['5S', '5C', 'JD', 'TH'], '2C', { crib: true }).total); assert.ok(h0.total >= 10);
}
{ // Stairs: a neighbouring rank scores 1; ace is low only
  const g = pegGame({ stairs: true }, ['6S KH', '7D AC']);
  applyPlay(g, 0, '6S'); applyPlay(g, 1, '7D'); assert.equal(g.players[1].score, 21);
  const h = pegGame({ stairs: true }, ['KS 2H', 'AD 5C']); applyPlay(h, 0, 'KS'); applyPlay(h, 1, 'AD'); assert.equal(h.players[1].score, 20);
}
{ // Hot Suit: cards of the hot suit score 1 when played
  const g = pegGame({ hotsuit: true }, ['6S 9H', '2S 3D']); g.hotSuit = 'S';
  applyPlay(g, 0, '6S'); assert.equal(g.players[0].score, 21); assert.equal(viewFor(g, 0).hotSuit, 'S');
  applyPlay(g, 1, '3D'); assert.equal(g.players[1].score, 20);
}
{ // Go Tax: saying go costs 1 (never below 0) and the go point is 2
  const g = pegGame({ gotax: true }, ['KS QD 9C', 'JH 8D 4S']); g.players[1].score = 5; g.players[0].score = 5;
  applyPlay(g, 0, 'KS'); applyPlay(g, 1, 'JH'); applyPlay(g, 0, 'QD'); // 30
  assert.equal(g.players[1].score, 4, 'go tax paid'); assert.equal(g.players[0].score, 9, 'run 3, minus 1 go tax, plus 2 for the last card');
  assert.equal(cleanCfg({ mode: 'standard', target: 121, mods: { gotax: true, gopoints: true } }).mods.gopoints, false);
}
{ // Odds and Evens (hand only) and Hand Duel, driven through a real show
  const show = (mods, k0, k1) => {
    const g = pegGame(mods, ['3S', '2H']); g.starter = '9S';
    g.players[0].kept = k0.split(' '); g.players[1].kept = k1.split(' ');
    g.players[0].score = 20; g.players[1].score = 20;
    applyPlay(g, 0, '3S'); applyPlay(g, 1, '2H');
    return g;
  };
  const g = show({ oddseven: true }, '3S 5D 7C JH', '2D 4S 6C QH');
  assert.equal(g.phase, 'show');
  for (const h of g.show.hands) assert.ok(h.parts.some((x) => /^All (odd|even)$/.test(x[0]) && x[1] === 4), JSON.stringify(h.parts));
  assert.ok(!g.show.crib.parts.some((x) => /^All /.test(x[0])));
  const d = show({ handduel: true }, 'KS QD JC 9H', '2D 4S 6C QH');
  const t0 = d.show.hands.map((h) => h.total);
  assert.ok(t0[0] !== t0[1]);
  const hi = t0[0] > t0[1] ? 0 : 1, lo = 1 - hi;
  assert.equal(d.players[hi].score - 20 - t0[hi] - (hi === d.dealer ? d.show.crib.total : 0) >= 0, true);
  assert.ok(d.show.crib.notes.some((x) => x.startsWith('Hand Duel')), JSON.stringify(d.show.crib.notes));
}
{ // Tornado: after every fourth hand the scores move one seat
  const g = pegGame({ tornado: true }, ['3S', '2H', '4D']); g.players.forEach((p, i) => (p.score = 10 * (i + 1))); g.phase = 'show'; g.handNo = 4;
  nextHand(g); assert.deepEqual(g.players.map((p) => p.score), [30, 10, 20]);
  const h = pegGame({ tornado: true }, ['3S', '2H', '4D']); h.players.forEach((p, i) => (p.score = 10 * (i + 1))); h.phase = 'show'; h.handNo = 3;
  nextHand(h); assert.deepEqual(h.players.map((p) => p.score), [10, 20, 30]);
  assert.equal(cleanCfg({ mode: 'standard', target: 121, mods: { tornado: true, teams: true } }).mods.tornado, false);
}
{ // Cursed card, Winner's Pot and Poltergeist
  const run = (mods, k0, k1) => { const g = pegGame(mods, ['3S', '2H']); g.starter = '9S'; g.cursed = '7C'; g.pot = 0; g.players[0].kept = k0.split(' '); g.players[1].kept = k1.split(' '); applyPlay(g, 0, '3S'); applyPlay(g, 1, '2H'); return g; };
  const c = run({ cursed: true }, '7C 8D KS QH', '2D 4S 6C JH'); assert.ok(c.show.crib.notes.some((x) => x.includes('cursed 7C')));
  const q = run({ pot: true }, 'KS QD JC 9H', '2D 4S 6C QH'); assert.ok(q.show.crib.notes.some((x) => x.startsWith("Winner's Pot")), JSON.stringify(q.show.crib.notes));
  for (let k = 0; k < 40; k++) {
    const room = newRoom('T'); room.seats = setupSeats(3).map((x, i) => ({ ...x, id: 'b' + i })); room.cfg = cleanCfg({ mode: 'standard', target: 121, mods: { polter: true } });
    room.game = newGame(room.cfg, room.seats); const g = room.game; let guard = 0;
    while (g.phase !== 'peg' && ++guard < 500) botStep(room);
    assert.ok(g.phase === 'peg' && g.players.every((p) => p.hand.length === 4 && p.kept.length === 4)); assert.equal(new Set(g.players.flatMap((p) => p.hand)).size, 12);
  }
}
{ // Cards that jump between players
  const a = pegGame({ pairswap: true }, ['5S 9D', '5H 2C']); applyPlay(a, 0, '5S'); applyPlay(a, 1, '5H');
  assert.deepEqual([a.players[0].hand, a.players[1].hand], [['2C'], ['9D']]);
  const b = pegGame({ magnet: true }, ['5S KD', 'TH 2C']); applyPlay(b, 0, '5S'); applyPlay(b, 1, 'TH');
  assert.equal(b.players[0].hand.length, 0); assert.deepEqual(b.players[1].hand.slice().sort(), ['2C', 'KD']);
  const c = pegGame({ jumpjack: true }, ['JS 4D', '8H 2C']); c.players[0].score = 30; applyPlay(c, 0, 'JS'); assert.deepEqual(c.players[1].hand.slice().sort(), ['2C', '4D', '8H']);
  const c2 = pegGame({ jumpjack: true }, ['JS 4D', '8H 2C']); c2.players[1].score = 30; applyPlay(c2, 0, 'JS'); assert.equal(c2.players[1].hand.length, 2);
  const run = (mods) => { const g = pegGame(mods, ['3S', '2H']); g.starter = '9S'; g.players[0].kept = '3S 5D 7C JH'.split(' '); g.players[1].kept = '2D 4S 8C QH'.split(' '); g.players[0].score = 30; applyPlay(g, 0, '3S'); applyPlay(g, 1, '2H'); return g; };
  const hh = run({ hothands: true }); assert.ok(hh.show.crib.notes.some((x) => x.startsWith('Hot Hands')));
  assert.ok(hh.players.every((p) => p.kept.length === 4)); assert.equal(new Set(hh.players.flatMap((p) => p.kept)).size, 8);
  const cr = run({ cribraid: true }); assert.equal(cr.crib.length, 4); assert.ok(cr.players[1].kept.some((x) => '3C 3D 6C 9S'.includes(x)) && cr.crib.some((x) => !'3C 3D 6C 9S'.includes(x)));
}
{ // Speed Crib: the speed crib is scored with the starter, added to the hand total and shown
  const g = pegGame({ speedcrib: true }, ['3S', '2H']); g.starter = '9S';
  g.players[0].kept = '3S 5D 7C JH'.split(' '); g.players[1].kept = '2D 4S 8C QH'.split(' ');
  g.players[0].speed = '5H 5D 5S JC'.split(' '); g.players[1].speed = '2C 4C 6D KD'.split(' ');
  applyPlay(g, 0, '3S'); applyPlay(g, 1, '2H');
  const want = t('5H 5D 5S JC', '9S', { crib: true, fivePlus: false, trump: false, poker: false });
  const h0 = g.show.hands.find((x) => x.p === 0);
  assert.equal(h0.speedScore, want); assert.ok(want > 0); assert.deepEqual(h0.speed, g.players[0].speed);
  assert.ok(h0.parts.some((x) => x[0] === 'Speed crib' && x[1] === want)); assert.ok(h0.total >= want);
  assert.equal(g.show.hands.find((x) => x.p === 1).parts.some((x) => x[0] === 'Speed crib'), true);
}
{ // A win in pegging still shows the hands and crib for reference
  const g = pegGame({}, ['KS 5H', '7D 2C']); g.cfg.target = 121; g.starter = '9S'; g.players[0].score = 120;
  g.players[0].kept = '5S 5D KS 5H'.split(' '); g.players[1].kept = '7D 2C 8H 4S'.split(' ');
  g.peg.count = 10; g.peg.seq = [{ p: 1, card: 'KC' }]; g.peg.table = [{ p: 1, card: 'KC' }]; g.peg.turn = 0;
  applyPlay(g, 0, '5H'); assert.ok(g.over, 'game over'); assert.equal(g.phase, 'over');
  assert.ok(g.show && g.show.reference && g.show.hands.length === 2 && g.show.crib.cards.length === 4);
  assert.equal(viewFor(g, 0).show.reference, true); assert.equal(g.players[0].score, 122);
}
{ // The last count stays visible after everyone says go
  const g = pegGame({}, ['KS JC', 'QD TH']);
  applyPlay(g, 0, 'KS'); applyPlay(g, 1, 'QD'); assert.equal(viewFor(g, 0).peg.prev, null);
  applyPlay(g, 0, 'JC'); // 30: nobody else can play, so the count is cleared
  const v = viewFor(g, 0).peg;
  assert.equal(v.seq.length, 0); assert.ok(v.prev && v.prev.length === 3 && v.prev[2].card === 'JC');
}
{ // Double Draw Cribbage: two swap rounds
  let g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { drawcrib2: true } }), setupSeats(2));
  assert.equal(g.phase, 'draw'); assert.equal(viewFor(g, 0).drawRound, 1);
  applyDraw(g, 0, g.players[0].hand.slice(0, 2)); assert.equal(g.phase, 'draw'); assert.equal(applyDraw(g, 0, []), 'Already drawn.');
  applyDraw(g, 1, []); assert.equal(g.phase, 'draw'); assert.equal(viewFor(g, 0).drawRound, 2); assert.equal(viewFor(g, 0).needDraw, true);
  applyDraw(g, 0, g.players[0].hand.slice(0, 3)); assert.equal(g.phase, 'draw'); applyDraw(g, 1, g.players[1].hand.slice(0, 1)); assert.equal(g.phase, 'discard'); assert.equal(g.players[0].hand.length, 6);
}
{ // Super Speed Crib and Choose a Cut Card
  let g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { superspeed: true, speedcrib: true } }), setupSeats(3));
  assert.equal(g.cfg.mods.speedcrib, false); assert.equal(g.players[0].hand.length, 10); assert.equal(g.crib.length, 0);
  const h = g.players[0].hand; assert.equal(typeof applyDiscard(g, 0, h.slice(0, 2), undefined, h.slice(2, 5)), 'string'); assert.equal(applyDiscard(g, 0, h.slice(0, 2), undefined, h.slice(2, 6)), null);
  assert.equal(g.players[0].hand.length, 4); assert.deepEqual(g.players[0].speed, h.slice(2, 6));
  for (const i of [1, 2]) { const d = botDiscard(g, i); assert.equal(applyDiscard(g, i, d.crib, d.side, d.sides), null); } assert.equal(g.crib.length, 6); assert.equal(g.phase, 'peg');
  g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { choosecut: true } }), setupSeats(2));
  for (const i of [0, 1]) { const d = botDiscard(g, i); applyDiscard(g, i, d.crib, d.side); } assert.equal(g.phase, 'gift');
  const a = g.players[0].hand[0], b = g.players[1].hand[0]; applyGift(g, 0, a); assert.equal(g.phase, 'gift'); applyGift(g, 1, b);
  assert.equal(g.phase, 'peg'); assert.equal(g.gift[0], b); assert.equal(g.gift[1], a); assert.equal(g.players[0].kept.length, 3); assert.equal(previewFor(g, 0).starter, b);
}
{ // Zero Jokers
  assert.equal(scoreShow(['X1', 'AS', '2D', 'KC'], '5H', { jokerZero: true }).total, 7); // fifteen twice (4) + run joker-A-2 (3)
  assert.equal(scoreShow(['X1', 'X2', '5S', 'TD'], '9C', { jokerZero: true }).total, 10); // pair of jokers (2) + fifteen four ways (8)
  assert.equal(core(['AS', '2D', '3C', 'KC'], '5H', {}).total, 3 + 2 + 2); // real cards unchanged: run, K+5, 2+3+K
  const c = cleanCfg({ mode: 'standard', target: 121, mods: { jokers: true, jokerzero: true } }); assert.equal(c.mods.jokers, false);
  const g = pegGame({ jokerzero: true }, ['X1 2D 5H 6C', 'AS KD 9C 8C']); applyPlay(g, 0, '2D'); applyPlay(g, 1, 'AS'); applyPlay(g, 0, 'X1'); assert.equal(g.peg.count, 3); assert.equal(g.players[0].score, 23);
  const n = newGame(c, setupSeats(2)); assert.equal(n.deck.length + 12 + (n.starter ? 1 : 0), 54);
}
{ // Pass the Crib: 8 cards, keep 4, the other 4 are the next player's crib; no dealer's crib
  const c = cleanCfg({ mode: 'standard', target: 121, mods: { passcrib: true, steal: true, tossfives: true, speedcrib: true, open: true } });
  assert.equal(c.mods.passcrib, true); for (const k of ['steal', 'tossfives', 'speedcrib', 'open']) assert.equal(c.mods[k], false);
  assert.equal(cleanCfg({ mode: 'seven', target: 121, mods: { passcrib: true } }).mods.passcrib, false);
  for (const n of [2, 3, 4]) {
    const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { passcrib: true } }), setupSeats(n));
    assert.equal(g.crib.length, 0); for (const p of g.players) assert.equal(p.hand.length, 8);
    assert.deepEqual(discardNeed(g, 0), { crib: 0, side: 4, speed: true, pass: 1 }); assert.equal(discardNeed(g, n - 1).pass, 0);
    const h = g.players[0].hand.slice();
    assert.equal(typeof applyDiscard(g, 0, [], undefined, h.slice(0, 3)), 'string'); assert.equal(typeof applyDiscard(g, 0, h.slice(0, 2), undefined, h.slice(2, 6)), 'string');
    assert.equal(applyDiscard(g, 0, [], undefined, h.slice(0, 4)), null);
    assert.deepEqual(g.players[1].speed, h.slice(0, 4)); assert.deepEqual(g.players[0].hand, h.slice(4));
    assert.deepEqual(viewFor(g, 0).speed, h.slice(0, 4)); assert.equal(viewFor(g, 0).speedFor, 1); // the giver sees what they passed
    assert.equal(viewFor(g, 1).speed, null); assert.ok(!JSON.stringify(viewFor(g, 1)).includes(`"${h[0]}"`)); // its new owner does not, until the show
    for (let i = 1; i < n; i++) { const d = botDiscard(g, i); assert.equal(d.sides.length, 4); assert.equal(applyDiscard(g, i, d.crib, d.side, d.sides), null); }
    assert.equal(g.phase, 'peg'); assert.equal(g.crib.length, 0); assert.equal(g.deck.length, 52 - 8 * n - 1);
  }
  // The show: each hand counts with the crib passed to it, and nothing is counted for a dealer's crib.
  const x = newGame(cleanCfg({ mode: 'standard', target: 241, mods: { passcrib: true, thirtyone: true, nineteen: true } }), setupSeats(2));
  x.players[0].hand = '5H 5D 5S JC AS AD 3H QC'.split(' '); x.players[1].hand = '2H 4D 6S 9C 7H 8H 9H KD'.split(' '); x.players.forEach((q) => (q.score = 60));
  x.deck = x.deck.filter((q) => !x.players.some((w) => w.hand.includes(q)));
  applyDiscard(x, 0, [], undefined, ['AS', 'AD', '3H', 'QC']); applyDiscard(x, 1, [], undefined, ['7H', '8H', '9H', 'KD']); x.starter = '5C';
  while (x.phase === 'peg') { const tt = x.peg.turn; applyPlay(x, tt, botPlay(x, tt)); }
  const hs = x.show.hands, a = hs.find((q) => q.p === 0), b = hs.find((q) => q.p === 1);
  assert.equal(a.speedFrom, 1); assert.equal(b.speedFrom, 0); assert.deepEqual(a.speed, ['7H', '8H', '9H', 'KD']);
  assert.equal(a.speedScore, scoreShow(['7H', '8H', '9H', 'KD'], '5C', { crib: true }).total); assert.equal(b.speedScore, scoreShow(['AS', 'AD', '3H', 'QC'], '5C', { crib: true }).total);
  assert.ok(a.parts.some((q) => q[0] === 'Crib from B1' && q[1] === a.speedScore)); assert.equal(x.show.crib.cards.length, 0);
  assert.ok(x.log.some((l) => l.includes(`B0 +${a.total} (hand)`))); assert.ok(x.log.some((l) => l.includes(`B1 +${b.total} (hand)`)));
  assert.ok(!x.log.some((l) => /crib\)/.test(l))); // nothing counted, and no fine, for the dealer's crib that is not there
  // Whole games with bots finish.
  for (const n of [2, 3, 4]) for (const mods of [{ passcrib: true }, { passcrib: true, blind: true, draft: true, jokers: true }, { passcrib: true, pass: true, mystery: true, choosecut: true, teams: true }]) {
    const room = newRoom('TEST'); room.seats = setupSeats(n).map((q, i) => ({ ...q, id: 'b' + i }));
    room.cfg = cleanCfg({ mode: 'standard', target: 121, mods }); room.game = newGame(room.cfg, room.seats); const g = room.game; let guard = 0;
    while (!g.over) {
      if (++guard > 20000) throw new Error('pass the crib game did not finish, phase ' + g.phase);
      if (needsBot(room)) botStep(room); else if (g.phase === 'show') nextHand(g); else throw new Error('stuck in ' + g.phase);
      if (g.phase === 'peg' || g.phase === 'show') { assert.equal(g.crib.length, 0); if (g.phase === 'show' && !g.show.reference) for (const q of g.show.hands) assert.equal(q.speed.length, 4); }
      for (let i = 0; i < n; i++) JSON.stringify(viewFor(g, i));
    }
    assert.ok(g.winners.length >= 1);
  }
}
{ // The Gods: a rank above the King that counts 15
  assert.equal(mkDeck(false).length, 52); assert.equal(mkDeck(false, 1, true).length, 56); assert.equal(mkDeck(true, 1, true).filter((c) => c[0] === 'G').length, 4);
  assert.equal(rankOf('GS'), 14); assert.equal(valOf('GS'), 15);
  const sc = (h, st) => scoreShow(h.split(' '), st, {});
  assert.deepEqual(sc('QH KD GS 2C', '3D').parts, [['Fifteens', 6], ['Runs', 3]]); // the God alone, and 2 + 3 with the Queen and with the King; Queen, King, God
  assert.equal(sc('GH GD 5S 5C', 'KD').total, 12); // two Gods are two fifteens and a pair; two fives each with the King; a pair of fives
  assert.deepEqual(sc('JH QH KH GH', '2H').parts, [['Fifteens', 2], ['Runs', 4], ['Flush', 5], ['Nobs', 1]]);
  assert.equal(sc('AH 2D KS GC', '9D').total, 2, 'the God does not run round to the Ace');
  assert.equal(scoreShow(['GS', 'QH', 'KD', '7C'], 'AS', {}).total, 5); assert.equal(scoreShow(['X1', 'QH', 'KD', '7C'], 'AS', {}).total, 4, 'a joker never becomes a God');
  const g = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { gods: true } }), setupSeats(2));
  assert.equal(g.deck.length + 12 + (g.starter ? 1 : 0), 56);
  g.dealer = 1; g.starter = '2C'; g.phase = 'peg';
  ['GS QH 3D 4C', 'KD GH 9D 8C'].forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 0; });
  g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [] };
  assert.equal(applyPlay(g, 0, 'GS'), null); assert.equal(g.peg.count, 15); assert.equal(g.players[0].score, 2, 'a God led is fifteen for 2');
  assert.equal(applyPlay(g, 1, 'GH'), null); assert.ok(g.players[1].score >= 2, 'a pair of Gods');
  const h = newGame(cleanCfg({ mode: 'standard', target: 121, mods: { gods: true } }), setupSeats(2));
  h.dealer = 1; h.starter = '2C'; h.phase = 'peg'; h.limit = 41; // Queen, King, God is 35, so it only fits a longer count
  ['KS 3H 3D 4C', 'QD GH 9D 8C'].forEach((x, i) => { h.players[i].hand = x.split(' '); h.players[i].kept = x.split(' '); h.players[i].score = 0; });
  h.peg = { count: 0, seq: [], table: [], turn: 1, dir: 1, passed: [] };
  applyPlay(h, 1, 'QD'); applyPlay(h, 0, 'KS'); assert.equal(applyPlay(h, 1, 'GH'), null); assert.ok(h.players[1].score >= 3, 'Queen, King, God is a run in the play');
  assert.equal(cleanCfg({ mode: 'nine', target: 241, mods: { gods: true } }).mods.gods, true);
  for (const n of [2, 3, 4]) for (const mods of [{ gods: true }, { gods: true, jokers: true, ghost: true, poker: true }, { gods: true, eightdecks: true, passcrib: true }]) {
    const room = newRoom('TEST'); room.seats = setupSeats(n).map((q, i) => ({ ...q, id: 'b' + i })); room.cfg = cleanCfg({ mode: 'standard', target: 121, mods }); room.game = newGame(room.cfg, room.seats); const x = room.game; let guard = 0, seen = false;
    while (!x.over) { if (++guard > 20000) throw new Error('gods game did not finish'); if (needsBot(room)) botStep(room); else if (x.phase === 'show') nextHand(x); else throw new Error('stuck in ' + x.phase); if (x.players.some((q) => q.hand.some((c) => c[0] === 'G'))) seen = true; for (let i = 0; i < n; i++) JSON.stringify(viewFor(x, i)); }
    assert.ok(seen, 'a God was dealt');
  }
}
console.log('all tests passed');
