import assert from 'node:assert/strict';
import { core, fastTotal, mkDeck, rankOf, suitOf, SUITS, scoreShow, newGame, applyDiscard, applyPick, applyPlay, nextHand, botDiscard, botPick, botPlay, MOD_KEYS, cleanCfg, viewFor } from '../src/engine.js';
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
    const o = { crib: k % 2 === 0, fivePlus: hn > 4, trump: k % 3 === 0, poker: k % 2 === 1 };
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
    assert.equal(total, g.cfg.mods.jokers ? 54 : 52, 'card conservation');
    if (g.phase === 'peg' || g.phase === 'show') assert.equal(g.crib.length, g.cfg.mode === 'nine' ? 2 * n : 4);
    for (let i = 0; i < n; i++) JSON.stringify(viewFor(g, i));
  }
  assert.ok(g.winners.length >= 1);
  return g;
}

function setupSeats(n) { return Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot: true })); }
let games = 0, sudden = 0, hands = 0;
for (let k = 0; k < 600; k++) {
  const n = 2 + (k % 3);
  const mods = {};
  for (const m of MOD_KEYS) mods[m] = Math.random() < 0.4;
  const cfg = { mode: k % 4 === 0 ? 'nine' : 'standard', target: [61, 121, 241][k % 3], mods };
  const room = newRoom('T');
  room.seats = setupSeats(n).map((x, i) => ({ ...x, id: 'b' + i }));
  room.cfg = cleanCfg(cfg);
  room.game = newGame(room.cfg, room.seats);
  const g = room.game;
  let guard = 0;
  while (!g.over) {
    if (++guard > 50000) throw new Error('no finish ' + JSON.stringify(cfg));
    if (needsBot(room)) botStep(room);
    else if (g.phase === 'show') { hands++; nextHand(g); }
    else throw new Error('stuck in ' + g.phase + ' ' + JSON.stringify(cfg));
    for (const p of g.players) assert.ok(p.score >= 0 && Number.isInteger(p.score));
    if (g.phase === 'peg' || g.phase === 'show') {
      assert.equal(g.crib.length, g.cfg.mode === 'nine' ? 2 * n : 4, 'crib size');
      assert.ok(g.peg.count <= g.limit);
    }
    for (let i = -1; i < n; i++) JSON.stringify(viewFor(g, i));
  }
  assert.ok(g.winners.length >= 1, 'has winner');
  if (g.sudden) { sudden++; assert.ok(!g.winners.includes(g.dealer)); }
  else if (!g.cfg.mods.lowball) assert.ok(g.players[g.winners[0]].score >= g.cfg.target);
  games++;
}
console.log(`ok: ${games} games, ${hands} hands, ${sudden} sudden ends`);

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
  assert.equal(g.peg.count, 14); assert.equal(g.players[1].score, 2);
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
console.log('all tests passed');
