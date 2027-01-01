import assert from 'node:assert/strict';
import { legDraftCost, legColGame, discardNeed, applyStarter, newGame, cleanCfg, MOD_KEYS, LEG_RULES, LEG_SCARS, LEG_POWERS, legCarry, pendingPlayers, applyRedraw, applyFlip, useGame, rankOf, scoreShow, applyDiscard, applyGo, nextHand, viewFor, applyShop, applyLegacy, legPending, legGoal, legacyAfter, applyPlay, legSuit, legScoringCards } from '../src/engine.js';
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/room.js';
assert.ok(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').includes(`const CLIENT_V = '${VERSION}';`), 'the page and the server carry the same version');
for (const f of ['legacy.js', 'legacy.css', 'table.js', 'table.css']) assert.ok(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').includes(`${f}?v=${VERSION}"`), f + ' is fetched afresh with each version');
import { newRoom, handle, botStep, needsBot, settle, stateFor, campTally } from '../src/room.js';
import { legPlaces } from '../src/engine.js';

for (const k of LEG_SCARS) assert.ok(MOD_KEYS.includes(k), 'known mod ' + k);
const seats = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot, id: 'b' + i }));
const run = (cfg, n) => {
  const room = newRoom('T'); room.seats = seats(n); room.cfg = cleanCfg(cfg); room.game = newGame(room.cfg, room.seats);
  const g = room.game, deals = {}; let guard = 0, seen = 0;
  while (!g.over) {
    if (++guard > 60000) throw new Error('no finish');
    if (g.handNo !== seen) { seen = g.handNo; deals[g.dealer] = (deals[g.dealer] || 0) + 1; assert.ok(g.leg.mission && g.leg.mission.text, 'a mission every hand'); }
    if (needsBot(room)) botStep(room);
    else if (g.phase === 'show') nextHand(g);
    else throw new Error('stuck ' + g.phase);
    if (g.phase === 'peg' || g.phase === 'discard') {
      const all = g.deck.concat(...g.players.map((p) => p.hand), g.crib);
      for (const c of g.leg.torn) { assert.ok(!all.includes(c), 'torn card came back'); assert.ok(!g.leg.conv[c] && !g.leg.boost[c]); }
    }
    for (let i = -1; i < n; i++) JSON.stringify(viewFor(g, i));
  }
  g._deals = deals;
  return g;
};
// config cleaning
assert.equal(cleanCfg({ legacy: { kind: 'coop', laps: 9 }, mods: { teams: true } }).legacy.laps, 2);
assert.equal(cleanCfg({ legacy: { kind: 'coop', laps: 3 }, mods: { teams: true, shop: true } }).mods.teams, false);
assert.equal(cleanCfg({ legacy: { kind: 'x' } }).legacy.kind, 'off');
// suits: two players get a colour each, three or four get a suit each
for (let k = 0; k < 30; k++) for (const n of [2, 3, 4]) {
  const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n)), so = g.leg.suitOwner;
  if (n === 2) { assert.equal(so.H, so.D); assert.equal(so.S, so.C); assert.notEqual(so.H, so.S); }
  else { assert.equal(Object.keys(so).length, n); assert.equal(new Set(Object.values(so)).size, n); }
  assert.equal(viewFor(g, 0).legacy.suits.length, n);
}
// scoring-card helper
assert.deepEqual(legScoringCards(['5H', 'TS', '2C', '9D'], 'KC').sort(), ['5H', 'TS'].sort()); // 5+10, 5+K
assert.deepEqual(legScoringCards(['3H', '4S', '5C', '9D'], 'KC').sort(), ['3H', '4S', '5C'].sort()); // run, 5+K
assert.deepEqual(legScoringCards(['2H', '4H', '8H', 'QH'], 'KC').sort(), ['2H', '4H', '8H', 'QH'].sort()); // flush
assert.deepEqual(legScoringCards(['JH', '2S', '8C', 'QD'], '4H'), ['JH']); // nobs
assert.deepEqual(legScoringCards(['AH', '3S', '8C', 'QD'], '9H'), []);
// competitive: equal deals, highest total wins, one rule change per finished lap except the last
for (const [n, laps] of [[2, 3], [3, 2], [4, 2], [2, 4]]) {
  const g = run({ mode: 'standard', legacy: { kind: 'comp', laps }, mods: {} }, n);
  assert.equal(g.handNo, n * laps); assert.deepEqual(Object.values(g._deals), Array(n).fill(laps));
  const marks = [...new Set(g.players.map((p) => p.score))].sort((a, b) => b - a), max = g.leg.event && g.leg.event.key === 'second' && marks.length > 1 ? marks[1] : marks[0]; // under Second Place Wins, the runner-up
  const top = g.players.map((p, i) => (p.score === max ? i : -1)).filter((i) => i >= 0), rich = Math.max(...top.map((i) => g.players[i].coins));
  assert.deepEqual(g.winners, top.filter((i) => g.players[i].coins === rich), 'most points wins, coins break a tie');
  assert.equal(g.leg.rules.length, laps - 1, 'one rule change per lap');
}
// co-op: everyone wins or loses together
let coopWins = 0;
for (let k = 0; k < 60; k++) {
  const n = 2 + (k % 3), g = run({ mode: 'standard', legacy: { kind: 'coop', laps: 2 + (k % 2) }, mods: {} }, n);
  const team = g.players.reduce((a, p) => a + p.score, 0), goal = legGoal(g, g.leg.total);
  assert.equal(g.winners.length, team >= goal ? n : 0); if (team >= goal) coopWins++;
}
// fuzz with random variants on top
let done = 0;
for (let k = 0; k < 300; k++) {
  const n = 2 + (k % 3), mods = {}; for (const m of MOD_KEYS) mods[m] = Math.random() < 0.3;
  const g = run({ mode: ['standard', 'nine', 'five', 'seven', 'shotgun'][k % 5], legacy: { kind: k % 2 ? 'coop' : 'comp', laps: 2 + (k % 3) }, mods }, n);
  assert.equal(g.handNo, n * g.cfg.legacy.laps); done++;
}
const botOrHuman = (room, g, con) => {
  while (legPending(g).length && g.phase !== 'legstart' && g.phase !== 'legauc') { const before = JSON.stringify(g.leg.pick && g.leg.pick.q) + legPending(g); handle(room, 'h0', { t: 'legacy', idx: 0 }, con); if (!legPending(g).includes(0)) break; if (before === JSON.stringify(g.leg.pick && g.leg.pick.q) + legPending(g)) { handle(room, 'h0', { t: 'legacy', idx: (g.leg.draft ? g.leg.draft.row.findIndex((o) => o.by === null && o.k !== 'train') : 0) }, con); break; } }
  if (g.phase === 'legauc') { if (g.leg.auc.stage === 'bid') handle(room, 'h0', { t: 'legacy', bid: 0 }, con); else handle(room, 'h0', { t: 'legacy', redraw: [] }, con); return; }
  if (g.phase === 'legstart') { handle(room, 'h0', { t: 'legacy', starter: false }, con); return; }
  if (g.phase === 'show') { if (needsBot(room)) botStep(room); else { handle(room, 'h0', { t: 'ready' }, con); settle(room, con); } return; } // the next hand must start with the human as a human
  g.players[0].bot = true; if (needsBot(room)) botStep(room); else { handle(room, 'h0', { t: 'ready' }, con); settle(room, con); } g.players[0].bot = false;
};
// ---- helpers for rule tests ----
const mk = (kind, hands, so, pw) => {
  const g = newGame(cleanCfg({ legacy: { kind, laps: 2 }, mods: {} }), seats(hands.length, false));
  g.dealer = hands.length - 1; g.starter = '2C'; g.phase = 'peg'; g.poison = 0; g.gamble = null; g.limit = 31; g.event = null; g.hot = -1; g.magic = 0; g.meteor = 0; g.wheel = null; g.cribOwner = null; g.cursed = null; g.draftRow = [];
  hands.forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 20; g.players[i].coins = 5; g.players[i].blind = null; });
  g.crib = '3C 3D 6C 9S'.split(' '); g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [], bomb: -1 };
  const L = g.leg; L.suitOwner = so || { H: 0, D: 0, S: 1, C: 1 }; L.pegB = {}; L.inc = {}; L.done = {}; L.event = null; L.mission = { key: 'pair', n: 0, text: 'Peg a pair' };
  L.pw = pw || {}; L.pick = null; L.draft = null; L.auc = null; L.sr = null; L.inShow = false; L.setup = true; L.sig = {}; L.pwUse = {}; L.shield = {}; L.changes = []; g.fx = [];
  return g;
};
// Everything but the sealed boxes and the twists, as tests of the other parts want it.
const noLate = (g) => { g.leg.plan = [['coins', 'auction', 'starter', 'draft', 'missions', 'suits', 'powers', 'sig'], ['boxes', 'twists'], [], []]; g.leg.chap = 1; };
const nextHandFresh = (g) => { g.phase = 'show'; g.show = { hands: [], crib: {} }; g.handNo = g.leg.total - 2; g.leg.pick = null; g.leg.draft = null; nextHand(g); };
const showOf = (g, totals, cribOwner = totals.length - 1) => { g.phase = 'show'; g.leg.inShow = true; g.show = { hands: totals.map((t, p) => ({ p, total: t, cards: [] })), crib: { owner: cribOwner } }; };

// ================= new twists: banned rank, firsts, limbo, king of the hill, pass the crib, and choosing the twist =================
{ // Banned Rank: those cards sit out the play and still count at the show
  const g = mk('comp', ['8H 8D 4H 5C 2S KD', '8S 9C TC JC 3D QD']); g.phase = 'discard'; g.peg = null; g.crib = []; g.starter = null; g.players.forEach((p) => { p.discarded = false; p.kept = []; });
  g.deck = g.deck.filter((c) => !g.players.some((p) => p.hand.includes(c))); g.leg.event = { key: 'banned', rankN: 8 };
  applyDiscard(g, 0, ['2S', 'KD']); applyDiscard(g, 1, ['3D', 'QD']); if (g.phase === 'legstart') applyStarter(g, g.leg.sr.p, false);
  assert.equal(g.phase, 'peg'); assert.deepEqual(g.players[0].hand, ['4H', '5C']); assert.deepEqual(g.players[0].kept, ['8H', '8D', '4H', '5C']); assert.deepEqual(g.players[1].hand, ['9C', 'TC', 'JC']);
  assert.deepEqual(viewFor(g, 0).benched, ['8H', '8D']); assert.deepEqual(viewFor(g, 1).benched, ['8S']);
  const a = mk('comp', ['8H 8D 8C 8S 2S KD', '4H 9C TC JC 3D QD']); a.phase = 'discard'; a.peg = null; a.crib = []; a.starter = null; a.players.forEach((p) => { p.discarded = false; p.kept = []; });
  a.deck = a.deck.filter((c) => !a.players.some((p) => p.hand.includes(c))); a.leg.event = { key: 'banned', rankN: 8 };
  applyDiscard(a, 0, ['2S', 'KD']); applyDiscard(a, 1, ['3D', 'QD']); if (a.phase === 'legstart') applyStarter(a, a.leg.sr.p, false);
  assert.equal(a.phase, 'peg'); assert.equal(a.peg.turn, 1, 'a player with only banned cards is passed over'); assert.equal(a.players[0].hand.length, 0);
  for (const c of ['4H', '9C', 'TC', 'JC']) assert.equal(applyPlay(a, 1, c), null); assert.equal(a.phase, 'show'); assert.ok(a.show.hands.find((h) => h.p === 0).total >= 12, 'four eights still count');
}
{ // First of Its Kind: the first card of each rank pegs 1 extra
  const base = mk('comp', ['5H 4H', '5S 9C']), g = mk('comp', ['5H 4H', '5S 9C']); g.leg.event = { key: 'firsts' };
  const tot = (x) => x.players.map((p) => p.score + p.coins);
  applyPlay(base, 0, '5H'); applyPlay(g, 0, '5H'); assert.equal(tot(g)[0] - tot(base)[0], 1);
  applyPlay(base, 1, '5S'); applyPlay(g, 1, '5S'); assert.equal(tot(g)[1] - tot(base)[1], 0, 'the second five is not a first');
  applyPlay(base, 0, '4H'); applyPlay(g, 0, '4H'); assert.equal(tot(g)[0] - tot(base)[0], 2);
}
{ // Limbo and King of the Hill settle at the show
  const after = (ev, totals) => { const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); g.handNo = 1; g.starter = 'KD'; g.leg.event = ev; showOf(g, totals); legacyAfter(g); return g.players.map((p) => p.score); };
  const d = (ev, totals) => { const x = after(ev, totals), y = after(null, totals); return x.map((v, i) => v - y[i]); };
  assert.deepEqual(d({ key: 'limbo' }, [12, 2, 6]), [0, 10, 0]); assert.deepEqual(d({ key: 'limbo' }, [12, 2, 2]), [0, 0, 0]);
  assert.deepEqual(d({ key: 'hill', who: 0 }, [12, 2, 6]), [6, 0, 0]); assert.deepEqual(d({ key: 'hill', who: 0 }, [6, 12, 2]), [0, 3, 3]); assert.deepEqual(d({ key: 'hill', who: 0 }, [12, 12, 2]), [0, 3, 3], 'a tie is not the best hand outright');
}
{ // Pass the Crib in a campaign: your crib is the one passed to you, and the hand trophy and mission look at the hand alone
  const go = (s0, s1, tal) => { const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); g.handNo = 1; g.starter = 'KD'; g.cfg.mods.passcrib = true; g.leg.talents = tal; g.leg.mission = { key: 'hand', n: 10, text: '' };
    showOf(g, [8 + s0, 8 + s1]); g.show.hands[0].speedScore = s0; g.show.hands[0].speedFrom = 1; g.show.hands[1].speedScore = s1; g.show.hands[1].speedFrom = 0; const b = g.players.map((p) => p.score); legacyAfter(g); return { g, d: g.players.map((p, i) => p.score - b[i]) }; };
  assert.deepEqual(go(6, 2, [['crib'], []]).d, [4, 0], 'Crib Keeper pays on the crib passed to you'); assert.deepEqual(go(2, 6, [['crib'], []]).d, [0, 0]);
  assert.deepEqual(go(6, 2, [[], ['raider']]).d, [0, 0]); assert.deepEqual(go(2, 6, [[], ['raider']]).d, [0, 4], 'Crib Raider pays when the crib you passed is poor');
  assert.deepEqual(go(6, 6, [[], []]).g.leg.done, {}, 'a hand of 8 with a crib of 6 is not a hand of 10');
}
{ // The player in last place chooses the next round's twist from two
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); g.handNo = 3; g.starter = 'KD'; g.players[1].score = 5; showOf(g, [12, 2, 6]); legacyAfter(g);
  const set = g.leg.pick.q[1].find((x) => x.type === 'event'); assert.ok(set, 'last place is asked'); assert.equal(set.opts.length, 2); assert.notEqual(set.opts[0].key, set.opts[1].key);
  assert.ok(!g.leg.pick.q[0].some((x) => x.type === 'event') && !g.leg.pick.q[2].some((x) => x.type === 'event'));
  while (g.leg.pick.q[1][0].type !== 'event') applyLegacy(g, 1, 0);
  const want = set.opts[1].key; assert.equal(applyLegacy(g, 1, 1), null); assert.equal(g.leg.nextEv.key, want);
  nextHand(g); assert.equal(g.handNo, 4); assert.equal(g.leg.event.key, want); assert.equal(g.leg.event.by, 1); assert.equal(g.leg.nextEv, null);
  assert.ok(g.leg.book.some((b) => /Chosen by B1/.test(b.text || b)));
}
// ================= a twist lasts its round, and the twists that settle at the end of one =================
{ // the same twist runs from the first deal of a round to the last, and whatever it switched on is off again afterwards
  const room = newRoom('RD'); room.seats = seats(3); room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 3 }, mods: {} }); let rounds = 0, temps = 0;
  for (let k = 0; k < 30 && (rounds < 12 || temps < 3); k++) { room.game = newGame(room.cfg, room.seats); const g = room.game; let cur = null;
    while (!g.over) { const h0 = g.handNo; if (needsBot(room)) botStep(room); else nextHand(g); if (g.over || g.handNo === h0) continue;
      if ((g.handNo - 1) % 3 === 0) { cur = g.leg.event ? g.leg.event.key : null; if (g.handNo > 1) { assert.ok(cur, 'every round after the first has a twist'); rounds++; if (g.leg.temp) temps++; } }
      else assert.equal(g.leg.event ? g.leg.event.key : null, cur, 'the twist carries through its round');
      if (g.leg.temp && g.leg.temp.mods) assert.ok(g.cfg.mods[g.leg.temp.mods[0]]); }
    assert.ok(!g.leg.temp, 'the twist is cleared when the game ends'); assert.equal(g.cfg.mode, 'standard'); assert.ok(!g.cfg.mods.passcrib && !g.cfg.mods.pass && !g.cfg.mods.roulette && !g.cfg.mods.mystery); }
  assert.ok(rounds >= 12 && temps >= 3);
}
{ // Giveaway: what a play pegs goes to the other players
  const g = mk('comp', ['5H 4H', '5S 9C', '2D 3D'], { H: 0, S: 1, D: 2 }); g.leg.event = { key: 'giveaway' }; const tot = () => g.players.map((p) => p.score + p.coins), b = tot();
  applyPlay(g, 0, '5H'); applyPlay(g, 1, '5S'); const a = tot(); assert.equal(a[1] - b[1], 0, 'the pair pays its player nothing'); assert.ok(a[0] - b[0] >= 2 && a[2] - b[2] >= 2, 'and 2 to each of the others');
}
{ // Open Hands: everyone else's pegging hand is on show
  const g = mk('comp', ['5H 4H', '5S 9C']); g.leg.event = { key: 'openhand' }; const v = viewFor(g, 0); assert.deepEqual(v.players[1].open, ['5S', '9C']); assert.equal(v.players[0].open, null);
  g.leg.event = null; assert.equal(viewFor(g, 0).players[1].open, null);
}
{ // Second Place Wins
  const fin = (scores, ev) => { const g = mk('comp', ['5H 5D', '2S 4S', 'AC 2C'], { H: 0, S: 1, C: 2 }); g.players.forEach((p, i) => { p.score = scores[i]; }); g.leg.event = ev; g.handNo = g.leg.total; showOf(g, [1, 1, 1]); g.leg.pick = null; g.leg.draft = null; nextHand(g); assert.ok(g.over); return g.winners; };
  assert.deepEqual(fin([30, 20, 10], null), [0]); assert.deepEqual(fin([30, 20, 10], { key: 'second' }), [1]); assert.deepEqual(fin([30, 30, 10], { key: 'second' }), [2], 'two share first, so the next score down is second');
  assert.deepEqual(fin([30, 30, 30], { key: 'second' }), [0, 1, 2]);
}
{ // Slow Lane and the Pact are settled when the round ends
  const low = (hand, ev) => { const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); g.handNo = hand; g.starter = 'KD'; [30, 24, 28].forEach((v, i) => { g.players[i].score = v; }); g.leg.event = ev; showOf(g, [6, 6, 6]); legacyAfter(g); return g.players.map((p) => p.score); };
  const base = low(3, null), ev = () => ({ key: 'lowround', start: [20, 20, 20] });
  assert.deepEqual(low(3, ev()).map((v, i) => v - base[i]), [0, 15, 0]); assert.deepEqual(low(1, ev()).map((v, i) => v - low(1, null)[i]), [0, 0, 0], 'nothing until the round ends');
  const pact = (sum, hand) => { const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); g.handNo = hand; g.starter = 'KD'; g.leg.event = { key: 'pact', goal: 34, sum }; g.leg.boxes = []; showOf(g, [8, 8]); const c = g.players.map((p) => p.coins); legacyAfter(g); return { g, d: g.players.map((p, i) => p.coins - c[i]) }; };
  assert.deepEqual(pact(20, 2).d, [5, 5], 'kept, with no sealed box left: coins for all'); assert.equal(pact(20, 1).g.leg.event.sum, 36);
  const br = pact(5, 2).g; assert.equal(br.leg.scars.length, 1); assert.equal(br.cfg.mods[br.leg.scars[0].key], true, 'broken: a harsh rule joins the campaign');
  const bx = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); bx.leg.total = 6; bx.handNo = 2; bx.starter = 'KD'; bx.leg.event = { key: 'pact', goal: 34, sum: 20 }; showOf(bx, [8, 8]); const sealed = (bx.leg.boxes || []).filter((b) => !b.open).length; legacyAfter(bx);
  if (sealed) assert.equal(bx.leg.boxes.filter((b) => !b.open).length, sealed - 1, 'kept: a sealed box opens');
  const end = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); end.handNo = end.leg.total; end.starter = 'KD'; end.leg.event = { key: 'pact', goal: 34, sum: 20 }; showOf(end, [8, 8]); const s0 = (end.leg.boxes || []).filter((b) => !b.open).length, c0 = end.players.map((p) => p.coins); legacyAfter(end);
  assert.equal((end.leg.boxes || []).filter((b) => !b.open).length, s0, 'on the last hand of all no box opens, so nobody is left with a choice to make'); assert.deepEqual(end.players.map((p, i) => p.coins - c0[i]), [5, 5]); assert.deepEqual(legPending(end), []);
}
{ // Coin Revolution: only on offer when the leader is also the richest, and it shares every coin out
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); g.handNo = 3; g.starter = 'KD'; [40, 20, 10].forEach((v, i) => { g.players[i].score = v; }); [20, 3, 2].forEach((v, i) => { g.players[i].coins = v; });
  showOf(g, [1, 1, 1]); legacyAfter(g); g.leg.pick = null; g.leg.draft = null; g.leg.nextEv = { key: 'bowser', by: 2 }; const pot = g.players.reduce((a, p) => a + p.coins, 0); nextHand(g);
  assert.equal(g.leg.event.key, 'bowser'); assert.equal(g.players.reduce((a, p) => a + p.coins, 0), pot); assert.ok(Math.max(...g.players.map((p) => p.coins)) - Math.min(...g.players.map((p) => p.coins)) <= 1);
  const h = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); h.handNo = 3; h.starter = 'KD'; [40, 20, 10].forEach((v, i) => { h.players[i].score = v; }); [3, 20, 2].forEach((v, i) => { h.players[i].coins = v; });
  showOf(h, [1, 1, 1]); legacyAfter(h); h.leg.pick = null; h.leg.draft = null; h.leg.nextEv = { key: 'bowser', by: 2 }; nextHand(h); assert.notEqual(h.leg.event && h.leg.event.key, 'bowser', 'not when the leader is not the richest');
}
// ================= placing: coins for the runner-up, a boon for everyone further back =================
{
  const start = (n, scores, winners) => { const first = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n)), carry = { ...legCarry(first), chap: 4, boxes: [] };
    return newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n, false), { ...carry, camp: { game: 2, games: 5, wins: scores.map((_, i) => (winners.includes(i) ? 1 : 0)), points: scores, teamWins: 0, prev: { game: 1, scores, winners } } }); };
  const boonSet = (g, i) => (g.leg.pick.q[i] || []).find((x) => x.type === 'boon');
  const a = start(3, [40, 30, 20], [0]), base = start(3, [40, 30, 20], [0]);
  assert.ok(a.leg.book.some((b) => /B1 was the runner-up/.test(b.text || b))); assert.ok(!boonSet(a, 0) && !boonSet(a, 1), 'the winner and the runner-up are not offered one'); assert.ok(boonSet(a, 2), 'third place is');
  assert.equal(boonSet(a, 2).opts.length, 3);
  const two = start(2, [40, 20], [0]); assert.ok(boonSet(two, 1), 'with two players the loser takes a boon'); assert.ok(!two.leg.book.some((b) => /runner-up/.test(b.text || b)));
  const four = start(4, [40, 30, 20, 10], [0]); assert.ok(boonSet(four, 2) && boonSet(four, 3) && !boonSet(four, 1));
  for (const key of ['headstart', 'windfall', 'firstpick', 'freecut']) {
    const g = start(3, [40, 30, 20], [0]); g.leg.pick.q[2] = [{ type: 'boon', title: 't', opts: [{ k: 'boon', key, name: key, desc: '' }] }]; const sc = g.players[2].score, co = g.players[2].coins;
    assert.equal(applyLegacy(g, 2, 0), null); assert.equal(g.leg.boons[2], key); assert.deepEqual(viewFor(g, 0).legacy.boons.map((x) => x.p), [2]);
    assert.equal(g.players[2].score - sc, key === 'headstart' ? 4 : 0); assert.equal(g.players[2].coins - co, key === 'windfall' ? 6 : 0);
    if (key === 'freecut') { g.dealer = 2; assert.equal(viewFor(g, 2).legacy.srCost, 0); g.dealer = 0; assert.ok(viewFor(g, 2).legacy.srCost > 0); }
  }
  assert.deepEqual(start(3, [40, 30, 20], [0]).leg.boons, {}, 'a boon lasts one game');
}
// ================= Placing points =================
{
  assert.deepEqual(legPlaces([60, 50, 40], [0], null), [0, 1, 2]); assert.deepEqual(legPlaces([60, 50, 50], [0], null), [0, 1, 1], 'equal players share the higher place');
  assert.deepEqual(legPlaces([60, 50, 40], [1], null), [1, 0, 2], 'second place wins: the winner is first, then by score'); assert.deepEqual(legPlaces([60, 60, 40, 40], [0], [5, 3, 1, 2]), [0, 1, 3, 2], 'coins split a tie');
  assert.deepEqual(legPlaces([60, 60, 40], [0, 1], null), [0, 0, 2]);
  // Three players over four games, the fourth after the Collapse: 3, 2, 1 a game, then double.
  const c = { kind: 'comp', n: 3, games: 5, double: 4, results: [{ scores: [60, 50, 40], winners: [0] }, { scores: [30, 50, 40], winners: [1] }, { scores: [60, 50, 40], winners: [0] }, { scores: [10, 20, 30], winners: [2], worth: 2, places: [2, 1, 0] }] };
  campTally(c); assert.deepEqual(c.score, [3 + 1 + 3 + 2, 2 + 3 + 2 + 4, 1 + 2 + 1 + 6]); assert.deepEqual(c.wins, [2, 1, 1]);
  // Two players: the lead is halved as the Collapse game starts, and stays cut when the standings are worked out again.
  const d = { kind: 'comp', n: 2, games: 5, double: 4, halved: { p: 0, from: 6, to: 4, cut: 2, game: 4 }, results: [0, 1, 2].map(() => ({ scores: [60, 50], winners: [0] })) };
  campTally(d); assert.deepEqual(d.score, [4, 3]); d.results.push({ scores: [40, 50], winners: [1], worth: 2 }); campTally(d); assert.deepEqual(d.score, [6, 7]);
  // A campaign saved under the old wins scoring is worked out again from its results.
  const old = { kind: 'comp', n: 2, games: 5, wins: [1, 0], halved: { p: 0, from: 3, to: 1 }, double: 4, results: [0, 1, 2].map(() => ({ scores: [60, 50], winners: [0] })) };
  campTally(old); assert.deepEqual(old.score, [4, 3]);
}
// ================= The Collapse =================
{
  assert.equal(legColGame({ games: 5, col: true }), 4); assert.equal(legColGame({ games: 5 }), 0, 'a campaign saved before the Collapse existed carries on without it');
  // A game-4 start with things built: talents, a sharpening, a fifth slot, a rule, coins.
  const start = (n, opts = {}) => {
    const first = newGame(cleanCfg({ legacy: { kind: opts.kind || 'comp', laps: 2 }, mods: {} }), seats(n)), c = legCarry(first);
    Object.assign(c, { chap: 4, boxes: [], talents: [['odd', 'even', 'light', 'middle'], ['brush'], [], []].slice(0, n), sharp: [{ odd: 1 }, {}, {}, {}].slice(0, n), slots: [5, 4, 4, 4].slice(0, n), coins: [21, 10, 7, 3].slice(0, n), rules: [{ key: 'tithe', by: 1, hand: 6, game: 2 }], flags: { tithe: true } });
    const wins = opts.wins || [2, 1, 0, 0].slice(0, n), points = opts.points || [200, 180, 150, 120].slice(0, n);
    return newGame(cleanCfg({ legacy: { kind: opts.kind || 'comp', laps: 2 }, mods: {} }), seats(n, false), { ...c, camp: { game: opts.game || 4, games: 5, wins, points, teamWins: 2, prev: { game: 3, scores: [60, 50, 40, 30].slice(0, n), winners: [0] }, col: opts.col !== false } });
  };
  const front = (g, i) => (g.leg.pick && g.leg.pick.q[i] && g.leg.pick.q[i][0]) || null;
  const pickKey = (g, i, f) => { const set = front(g, i), idx = set.opts.findIndex(f); assert.ok(idx >= 0, 'the option is on offer'); assert.equal(applyLegacy(g, i, idx), null); };
  const finishAll = (g) => { for (let k = 0; k < 400 && g.phase === 'collapse'; k++) { const i = g.players.findIndex((_, j) => front(g, j)); assert.ok(i >= 0, 'someone always has the next choice'); const set = front(g, i); assert.equal(applyLegacy(g, i, set.type === 'salvage' ? set.opts.length - 1 : 0), null); } assert.notEqual(g.phase, 'collapse'); };

  assert.notEqual(start(3, { col: false }).phase, 'collapse'); assert.notEqual(start(3, { game: 3 }).phase, 'collapse'); // only in its own game, and only in a campaign that has it
  const g = start(3);
  assert.equal(g.phase, 'collapse'); assert.equal(g.handNo, 0); g.players.forEach((p) => assert.equal(p.hand.length, 0, 'nothing is dealt until the deck is rebuilt'));
  assert.deepEqual(g.leg.col.order, [2, 1, 0], 'worst in the campaign first'); assert.equal(g.leg.col.chooser, 2);
  assert.deepEqual(pendingPlayers(g), [2]); assert.equal(front(g, 2).type, 'disaster'); assert.equal(front(g, 2).opts.length, 3);
  assert.equal(viewFor(g, 0).legacy.collapse.now, true); JSON.stringify(viewFor(g, 0)); JSON.stringify(viewFor(g, -1));
  pickKey(g, 2, (o) => o.key === 'flood');
  // The wipe, and what the weighing gives back.
  const C = g.leg.col; assert.equal(C.stage, 'salvage');
  assert.deepEqual(g.leg.talents, [[], [], []]); assert.deepEqual(g.leg.slots, [4, 4, 4]); assert.deepEqual(g.leg.rules, []); assert.ok(!g.leg.flags.tithe); assert.deepEqual(g.leg.conv, {});
  assert.deepEqual(g.players.map((p) => p.coins), [10, 5, 3], 'every purse is halved');
  assert.deepEqual(C.value, [4 * 2 + 1 + 2, 2, 0]); assert.deepEqual(C.budget, [2 + 6, 4 + 1, 6 + 0], 'relief by place, plus half of what was built');
  assert.deepEqual(g.leg.known, [['odd', 'even', 'light', 'middle'], ['brush'], []]);
  assert.deepEqual(pendingPlayers(g).sort(), [0, 1, 2]);
  const s0 = front(g, 0); assert.equal(s0.type, 'salvage'); assert.equal(s0.opts.filter((o) => o.what === 'talent').length, 4); assert.ok(!s0.opts.some((o) => o.what === 'pack'), 'the Flood allows no extra pack'); assert.equal(s0.opts[s0.opts.length - 1].what, 'finish');
  pickKey(g, 0, (o) => o.what === 'talent' && o.key === 'odd');
  assert.deepEqual(g.leg.talents[0], ['odd']); assert.equal(g.leg.sharp[0].odd, 1, 'a saved talent keeps its sharpening'); assert.equal(C.left[0], 5);
  assert.ok(!front(g, 0).opts.some((o) => o.what === 'talent'), 'the campaign leader keeps one talent at most'); assert.ok(front(g, 0).opts.some((o) => o.what === 'slot'));
  pickKey(g, 0, (o) => o.what === 'slot'); assert.equal(g.leg.slots[0], 5);
  pickKey(g, 0, (o) => o.what === 'rule' && o.key === 'tithe'); assert.ok(g.leg.flags.tithe); assert.equal(g.leg.rules.length, 1); // with 1 left nothing more can be bought, so it is finished for them
  assert.equal(g.players[0].coins, 12, 'salvage left over becomes coins, 2 each'); assert.equal(front(g, 0), null);
  assert.equal(front(g, 2), null, 'the only rule is back, so the third player has nothing to buy and is finished'); assert.equal(g.players[2].coins, 3 + 12);
  assert.ok(!front(g, 1).opts.some((o) => o.what === 'rule'), 'an offer that somebody else took is withdrawn'); pickKey(g, 1, (o) => o.what === 'talent'); assert.deepEqual(g.leg.talents[1], ['brush']); assert.equal(g.players[1].coins, 5 + 4);
  // The deck, pack by pack: worst place first, three picks each after the Flood, and a strong pack uses two of them.
  assert.equal(g.leg.col.stage, 'packs'); assert.deepEqual(g.leg.col.left2, [3, 3, 3]); assert.deepEqual(pendingPlayers(g), [2]); assert.equal(front(g, 2).opts.length, 17);
  pickKey(g, 2, (o) => o.key === 'r5'); assert.equal(g.leg.col.left2[2], 1, 'the fives cost two picks'); assert.deepEqual(pendingPlayers(g), [1]); assert.ok(!front(g, 1).opts.some((o) => o.key === 'r5'), 'a pack can be brought once');
  pickKey(g, 1, (o) => o.key === 'fives2'); pickKey(g, 0, (o) => o.key === 'gods'); assert.deepEqual(pendingPlayers(g), [2]);
  assert.ok(!front(g, 2).opts.some((o) => ['jokers', 'r10', 'r11', 'r12', 'r13'].includes(o.key)), 'with one pick left the strong packs are out of reach'); assert.ok(front(g, 2).opts.some((o) => o.key === 'jacks2'));
  pickKey(g, 2, (o) => o.key === 'r1'); pickKey(g, 1, (o) => o.key === 'r2'); assert.equal(g.phase, 'collapse'); pickKey(g, 0, (o) => o.key === 'r13');
  assert.notEqual(g.phase, 'collapse'); assert.equal(g.handNo, 1); assert.ok(g.leg.colDone);
  const L = g.leg, D = L.deck;
  for (const c of ['5S', '5S1', 'GH', '2H', 'KD', 'AC']) assert.ok(D.includes(c), c + ' is in the new deck');
  assert.ok(D.length >= 40, 'a thin deck is topped up'); assert.equal(new Set(D).size, D.length); assert.ok(L.col.scav.length >= 3);
  const owner = (c) => { const su = L.conv[c] || c[1]; return L.suitOwner[su]; };
  for (const c of ['5S1', '5H1', '5D1', '5C1', '2S', '2H', '2D', '2C']) assert.equal(owner(c), 1, c + ' belongs to who brought it');
  for (const c of ['GS', 'GH', 'GD', 'GC', 'KS', 'KH', 'KD', 'KC']) assert.equal(owner(c), 0); for (const c of ['AS', 'AH', 'AD', 'AC']) assert.equal(owner(c), 2);
  for (const c of Object.keys(L.sig)) assert.ok(D.includes(c), 'a signature card always comes back');
  assert.ok(!g.cfg.mods.jokers && g.cfg.mods.gods);
  const all = g.players.flatMap((p) => p.hand).concat(g.deck, g.crib, g.starter ? [g.starter] : []); assert.equal(all.length, D.length); for (const c of all) assert.ok(D.includes(c), 'only the rebuilt deck is dealt');
  assert.ok(L.book.some((b) => /Lost in the Collapse, B0: .*Odd/.test(b.text)) && L.book.some((b) => /The deck is rebuilt/.test(b.text)));
  const v = viewFor(g, 0).legacy.collapse; assert.equal(v.done, true); assert.equal(v.deck.length, D.length); assert.equal(v.disaster.name, 'The Flood'); assert.ok(v.gone.length >= 1); assert.equal(v.before.players[0].talents.length, 4); assert.equal(v.before.players[0].coins, 21); assert.deepEqual(v.before.rules, ['Tithe']); assert.deepEqual(v.salvage, [8, 5, 6]);
  { const o = { k: 'talent', key: 'even' }; assert.equal(legDraftCost(g, o, 0) * 2, legDraftCost(g, o, 1), 'a talent held before the Collapse costs half to learn again'); }
  // The next game keeps the deck and does not collapse again.
  const cy = legCarry(g); assert.ok(cy.colDone && cy.deck.length === D.length);
  const g5 = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(3), { ...cy, camp: { game: 5, games: 5, wins: [2, 1, 2], points: [1, 1, 1], teamWins: 0, prev: null, col: true } });
  assert.notEqual(g5.phase, 'collapse'); assert.deepEqual(g5.leg.deck, D); assert.ok(!g5.cfg.mods.jokers && g5.cfg.mods.gods);
  const all5 = g5.players.flatMap((p) => p.hand).concat(g5.deck); for (const c of all5) assert.ok(D.includes(c));

  // The Fire burns every talent; the Plague takes every coin and adds 1 to every price.
  const f = start(3); pickKey(f, 2, (o) => o.key === 'fire'); assert.ok(!front(f, 0).opts.some((o) => o.what === 'talent')); assert.ok(front(f, 0).opts.some((o) => o.what === 'pack'));
  pickKey(f, 0, (o) => o.what === 'pack'); for (let k = 0; k < 30 && f.leg.col.stage === 'salvage'; k++) { const i = f.players.findIndex((_, j) => front(f, j)); pickKey(f, i, (o) => o.what === 'finish'); }
  assert.deepEqual(f.leg.col.left2, [4 + 1, 4, 4 + 1], 'four picks each, one more bought, and one more for last place'); finishAll(f); assert.deepEqual(f.leg.talents, [[], [], []]);
  const pl = start(3); pickKey(pl, 2, (o) => o.key === 'plague'); assert.deepEqual(pl.players.map((p) => p.coins), [0, 0, 0]); assert.equal(front(pl, 0).opts.find((o) => o.what === 'talent').sp, 4);
  pickKey(pl, 0, (o) => o.what === 'finish'); assert.equal(pl.players[0].coins, 0, 'under the Plague salvage cannot become coins'); finishAll(pl);
  // Two and four players, and bots on their own: it always runs through to a dealt hand.
  for (const n of [2, 4]) { const x = start(n); finishAll(x); assert.ok(x.leg.colDone && x.leg.deck.length >= 40); assert.equal(x.handNo, 1); }
  for (let k = 0; k < 12; k++) { const n = 2 + (k % 3), first = newGame(cleanCfg({ legacy: { kind: k % 2 ? 'coop' : 'comp', laps: 2 }, mods: {} }), seats(n)), cy2 = { ...legCarry(first), chap: 4 };
    const b = newGame(cleanCfg({ legacy: { kind: k % 2 ? 'coop' : 'comp', laps: 2 }, mods: {} }), seats(n), { ...cy2, camp: { game: 4, games: 5, wins: Array(n).fill(0), points: Array(n).fill(0), teamWins: 0, prev: { game: 3, scores: Array(n).fill(40), winners: [0] }, col: true } });
    assert.ok(b.leg.colDone, 'bots settle it between themselves'); assert.equal(b.handNo, 1); assert.ok(b.leg.deck.length >= 40); }
  // Whole campaigns at a table: the games after the Collapse count double.
  for (const kind0 of ['comp', 'coop', 'comp2', 'comp2']) {
    const kind = kind0 === 'coop' ? 'coop' : 'comp', room = newRoom('COLL'), con = ['h0'], H = (m) => handle(room, 'h0', m, con), n = kind0 === 'comp' ? 3 : 2;
    H({ t: 'join', id: 'h0', name: 'Adam' }); for (let i = 1; i < n; i++) H({ t: 'addBot' }); H({ t: 'config', cfg: { legacy: { kind, laps: 2 }, mods: {} } });
    for (let gm = 1; gm <= 5; gm++) {
      const w0 = room.camp ? room.camp.score.slice() : null; assert.equal(H({ t: 'start' }), null); const x = room.game; let guard = 0, sawCol = false; const before = room.camp.score.slice(), tw = room.camp.teamWins;
      if (gm === 4 && kind0 === 'comp2') { const hv = room.camp.halved; if (w0[0] === w0[1]) assert.ok(!hv); else { const p = w0[0] > w0[1] ? 0 : 1; const cut = Math.ceil((w0[p] - w0[1 - p]) / 2); assert.deepEqual(hv, { p, from: w0[p], to: w0[p] - cut, cut, game: 4 }, 'with two players the leader’s lead is halved'); assert.equal(before[p], w0[p] - cut); assert.equal(before[1 - p], w0[1 - p]); assert.ok(before[p] - before[1 - p] === Math.floor((w0[p] - w0[1 - p]) / 2)); assert.ok(x.leg.book.some((b) => /lead in the campaign is halved/.test(b.text))); } } else if (gm === 4) assert.ok(!room.camp.halved);
      assert.equal(stateFor(room, 'h0', con, 0).camp.collapse.done, gm > 4);
      while (!x.over) {
        assert.ok(++guard < 40000, 'the game finishes'); JSON.stringify(stateFor(room, 'h0', con, 0));
        if (x.phase === 'collapse') { sawCol = true; assert.match(H({ t: 'discard', crib: [] }) || '', /Collapse comes first|choices first/); const set = x.leg.pick.q[0] && x.leg.pick.q[0][0]; assert.ok(set, 'the human has the next choice'); assert.equal(H({ t: 'legacy', idx: Math.floor(Math.random() * set.opts.length) }), null); continue; }
        const mine = x.leg.pick && (x.leg.pick.q[0] || []).length;
        if (legPending(x).includes(0) && x.phase !== 'show') { H(!mine && x.leg.shop && !x.leg.shop.done[0] ? { t: 'legacy', shopDone: true } : { t: 'legacy', idx: 0 }); continue; }
        x.players[0].bot = true; if (needsBot(room)) botStep(room); else if (x.phase === 'show') { x.players[0].bot = false; H({ t: 'ready' }); settle(room, con); } x.players[0].bot = false;
      }
      settle(room, con); settle(room, con); assert.equal(sawCol, gm === 4, 'the Collapse comes once, with game 4'); assert.equal(!!x.leg.colDone, gm >= 4);
      const worth = gm >= 4 ? 2 : 1;
      if (kind === 'coop') assert.equal(room.camp.teamWins - tw, x.winners.length ? worth : 0); else { assert.equal(x.places.length, n); x.players.forEach((_, i) => assert.equal(room.camp.score[i] - before[i], (n - x.places[i]) * worth, 'a game pays by place')); x.winners.forEach((w) => assert.equal(x.places[w], 0)); }
      if (gm >= 4) assert.equal(room.camp.double, 4);
      H({ t: 'lobby' });
    }
    assert.ok(room.camp.done); if (kind === 'coop') assert.equal(room.camp.champs.length > 0, room.camp.teamWins >= 4);
  }
  // Co-op: one pool, shared out evenly.
  const co = start(2, { kind: 'coop' }); assert.equal(co.phase, 'collapse'); assert.deepEqual(pendingPlayers(co), [1], 'the lowest scorer of the last game chooses'); pickKey(co, 1, (o) => o.key === 'plague');
  assert.ok(co.leg.col.budget[0] >= 3 && co.leg.col.budget[1] >= co.leg.col.budget[0], 'the pool is shared out'); assert.equal(co.leg.col.budget[0] + co.leg.col.budget[1], 6 + Math.ceil(co.leg.col.value.reduce((a, x) => a + x, 0) / 2)); assert.deepEqual(pendingPlayers(co).sort(), [0, 1], 'everyone spends their share'); finishAll(co); assert.ok(co.leg.colDone);
}
// ================= co-op keeps the earlier rules =================
{ // own-suit pegging bonus, boost pays points, mission earns an extra pick
  const g = mk('coop', ['5H 4H', 'TS 9C']); applyPlay(g, 0, '5H'); assert.equal(g.players[0].score, 20); applyPlay(g, 1, 'TS'); assert.equal(g.players[1].score, 23, 'fifteen 2 + own suit 1'); assert.equal(g.players[1].coins, 5, 'no coins in co-op');
  const b = mk('coop', ['KS 4H', '8D 9C']); b.leg.boost['8D'] = 2; applyPlay(b, 0, 'KS'); applyPlay(b, 1, '8D'); assert.equal(b.players[0].score, 22);
  const m = mk('coop', ['8H 4H', '8S 9C']); applyPlay(m, 0, '8H'); applyPlay(m, 1, '8S'); assert.deepEqual(m.leg.done, { 1: true });
}
{ // co-op show: own-suit cap, per-player picks, an extra pick for the mission
  const g = mk('coop', ['5H 5D TH JD', '2S 4S 8C QD']); g.handNo = 1; g.starter = 'KH'; g.leg.done = { 1: true }; showOf(g, [14, 2]); legacyAfter(g);
  assert.equal(g.players[0].score, 23); const q = g.leg.pick.q; assert.deepEqual(q[0].map((x) => x.opts.map((o) => o.k).join()), ['recruit,boost,boost']); assert.deepEqual(q[1].map((x) => x.opts.map((o) => o.k).join()), ['boost,boost', 'recruit,boost,boost']);
  assert.equal(applyLegacy(g, 0, 9), 'That is not on offer.'); assert.equal(applyLegacy(g, 0, 0), null); assert.equal(applyLegacy(g, 0, 0), 'You have no pick to make.');
  assert.ok(!g.fx.some((f) => f.title === 'What changed')); applyLegacy(g, 1, 0); applyLegacy(g, 1, 0); assert.equal(g.fx.filter((f) => f.title === 'What changed').length, 1); assert.deepEqual(g.leg.changes, []);
}
{ // co-op powers and the flat signature card
  const c = mk('coop', ['8H 4H', '8S 9C'], null, { S: 3 }); applyPlay(c, 0, '8H'); applyPlay(c, 1, '8S'); assert.equal(c.players[1].score, 20 + 2 + 3 + 1);
  const s = mk('coop', ['KH 9D', 'KC QS'], null, { C: 2 }); s.peg.count = 12; s.peg.turn = 1; s.players[0].hand = ['KH']; applyPlay(s, 1, 'KC'); assert.equal(s.players[1].score, 23);
  const g = mk('coop', ['7H 4H', 'TS 9C']); g.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 0 }; applyPlay(g, 0, '7H'); assert.equal(g.players[0].score, 25);
}
{ // rules flags and the revolution
  const s2 = mk('coop', ['JH 3D 8H QD', '2S 4S 8C QC']); s2.handNo = 1; s2.starter = '6H'; Object.assign(s2.leg.flags, { loyaljacks: true, hometurf: true, tithe: true }); s2.crib = ['3C', '9S', 'KS', '2H']; showOf(s2, [0, 0]); legacyAfter(s2);
  assert.equal(s2.players[0].score, 24); assert.equal(s2.players[1].score, 22);
  const g = mk('coop', ['5H 5D', '2S 4S', 'AC 2C'], { H: 0, S: 1, C: 2 }); g.handNo = 3; g.leg.event = { key: 'revolution', cond: 'limit', met: false }; showOf(g, [6, 4, 3]); legacyAfter(g); assert.deepEqual(g.leg.suitOwner, { H: 1, S: 2, C: 0 });
}
{ // co-op setup: two players choose a power suit, and their five is signed for them
  const room = newRoom('S'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Bo', bot: true, id: 'b1' }];
  room.cfg = cleanCfg({ legacy: { kind: 'coop', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats); const g = room.game, con = ['h0'];
  assert.deepEqual(legPending(g), [0]); assert.match(handle(room, 'h0', { t: 'discard', crib: g.players[0].hand.slice(0, 2) }, con), /Legacy choices first/);
  assert.equal(viewFor(g, 0).legacy.pick.type, 'power'); handle(room, 'h0', { t: 'legacy', idx: 1 }, con);
  const mine = Object.entries(g.leg.sig).filter(([, v]) => v.by === 'Hu').map(([c]) => c); assert.equal(mine.length, 1); assert.equal(mine[0][0], '5'); assert.equal(g.leg.suitOwner[mine[0][1]], 0); assert.ok(g.leg.pw[mine[0][1]] > 0, 'the five of the power suit');
  assert.deepEqual(legPending(g), [], 'nothing to choose or name');
}
{ // the host can abandon a game that is still running; others cannot
  const room = newRoom('A'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Gu', bot: false, id: 'g1' }]; room.game = newGame(cleanCfg({}), room.seats);
  assert.match(handle(room, 'g1', { t: 'lobby' }, ['h0', 'g1']), /host/); assert.equal(handle(room, 'h0', { t: 'lobby' }, ['h0', 'g1']), null); assert.equal(room.game, null);
}

// ================= competitive: coins, auction, draft, dealer's choice, signature abilities =================
{ // pegging pays coins, the show pays points, and nothing else leaks in
  const g = mk('comp', ['8H 4H', '8S 9C']); applyPlay(g, 0, '8H'); applyPlay(g, 1, '8S');
  assert.equal(g.players[1].coins, 7, 'pair pays 2 coins'); assert.equal(g.players[1].score, 20, 'no points from pegging, no own-suit bonus');
  const s = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); s.handNo = 1; s.starter = 'KH'; showOf(s, [14, 2]); legacyAfter(s);
  assert.equal(s.players[0].score, 20, 'no own-suit or bounty points at the show'); assert.equal(s.leg.notes.length, 0);
  const v = viewFor(s, 0).legacy; assert.deepEqual(v.coins, [5, 5]); assert.equal(v.comp, true); assert.equal(v.leader, null);
}
{ // boosted cards and Thieves move coins; Guardians block a theft
  const b = mk('comp', ['KS 4H', '8D 9C']); b.leg.boost['8D'] = 2; applyPlay(b, 0, 'KS'); assert.equal(b.players[1].coins, 6, 'toll: a rival played your card'); applyPlay(b, 1, '8D'); assert.equal(b.players[0].coins, 8, 'boost 2 + toll 1'); assert.equal(b.players[0].score, 20);
  const w = mk('comp', ['KS 4H', '8D 9C']); w.leg.conv.KS = 'W'; applyPlay(w, 0, 'KS'); assert.equal(w.players[1].coins, 5, 'a wild card pays no toll'); const own = mk('comp', ['KH 4H', '8D 9C']); applyPlay(own, 0, 'KH'); assert.deepEqual(own.players.map((p) => p.coins), [5, 5], 'no toll on your own card');
  const t = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2 }); applyPlay(t, 0, '8H'); applyPlay(t, 1, '8S'); assert.equal(t.players[0].coins, 3); assert.equal(t.players[1].coins, 5 + 2 + 2);
  const h = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2, H: 1 }); applyPlay(h, 0, '8H'); applyPlay(h, 1, '8S'); assert.equal(h.players[0].coins, 4); assert.equal(h.players[1].coins, 5 + 2 + 1);
}
{ // the game is won on points; coins only break a tie
  const room = newRoom('W'); room.seats = seats(2); room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats); const g = room.game;
  while (g.handNo < g.leg.total || g.phase !== 'show') { if (needsBot(room)) botStep(room); else nextHand(g); }
  g.players[0].score = 50; g.players[1].score = 50; g.players[0].coins = 1; g.players[1].coins = 4; nextHand(g); assert.ok(g.over); assert.deepEqual(g.winners, [1]);
}
{ // redraw auction: secret bids, the single highest pays and swaps what they like; ties and zero bids do nothing
  const mkA = () => { const room = newRoom('Q'); room.seats = [{ name: 'A', bot: false, id: 'a' }, { name: 'B', bot: false, id: 'b' }, { name: 'C', bot: true, id: 'c' }]; room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats); const g = room.game; while (legPending(g).length && g.phase !== 'legauc') for (const i of legPending(g)) handle(room, room.seats[i].id, { t: 'legacy', idx: 0 }, ['a', 'b']); return room; };
  let room = mkA(), g = room.game, con = ['a', 'b'];
  assert.equal(g.phase, 'discard', 'no coins yet, so no auction in the first hand'); assert.equal(g.leg.auc, null);
  // second hand with coins
  g.players.forEach((p) => { p.coins = 6; }); g.leg.aucDone = 0; g.phase = 'x';
  const start = () => { g.leg.aucDone = 0; g.leg.auc = null; g.players.forEach((p) => { p.coins = 6; }); g.players[2].bot = false; g.phase = 'legauc'; g.leg.auc = { stage: 'bid', bids: {}, winner: null }; };
  start(); assert.deepEqual(pendingPlayers(g), [0, 1, 2]); assert.match(handle(room, 'a', { t: 'discard', crib: [] }, con), /auction comes first/);
  assert.match(handle(room, 'a', { t: 'legacy', bid: 9 }, con), /Bid between/); assert.equal(handle(room, 'a', { t: 'legacy', bid: 3 }, con), null); assert.match(handle(room, 'a', { t: 'legacy', bid: 1 }, con), /already bid/);
  assert.equal(viewFor(g, 1).legacy.auc.bid, null); assert.equal(viewFor(g, 0).legacy.auc.bid, 3);
  handle(room, 'b', { t: 'legacy', bid: 2 }, con); handle(room, 'c', { t: 'legacy', bid: 0 }, ['a', 'b', 'c']);
  assert.equal(g.leg.auc.stage, 'redraw'); assert.equal(g.leg.auc.winner, 0); assert.deepEqual(g.players.map((p) => p.coins), [3, 6, 6], 'only the winner pays'); assert.deepEqual(pendingPlayers(g), [0]);
  const before = g.players[0].hand.slice(), deck = g.deck.length; assert.match(handle(room, 'b', { t: 'legacy', redraw: [] }, con), /did not win/);
  assert.equal(handle(room, 'a', { t: 'legacy', redraw: before.slice(0, 3).concat(['ZZ']) }, con), null);
  assert.equal(g.players[0].hand.length, before.length); assert.equal(g.deck.length, deck - 3); assert.deepEqual(g.players[0].hand.slice(0, before.length - 3), before.slice(3)); assert.equal(g.phase, 'discard');
  start(); handle(room, 'a', { t: 'legacy', bid: 2 }, con); handle(room, 'b', { t: 'legacy', bid: 2 }, con); handle(room, 'c', { t: 'legacy', bid: 1 }, ['a', 'b', 'c']); assert.equal(g.phase, 'discard'); assert.deepEqual(g.players.map((p) => p.coins), [6, 6, 6], 'a tie costs nobody anything');
  start(); for (const id of ['a', 'b', 'c']) handle(room, id, { t: 'legacy', bid: 0 }, ['a', 'b', 'c']); assert.equal(g.phase, 'discard'); assert.match(g.leg.aucLast, /Nobody bid/);
}
{ // dealer's choice: the dealer may pay 2 coins for a new starter before pegging
  const room = newRoom('D'); room.seats = [{ name: 'A', bot: false, id: 'a' }, { name: 'B', bot: true, id: 'b' }]; room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats);
  const g = room.game, con = ['a']; let seen = 0, guard = 0;
  while (seen < 2 && ++guard < 9000) {
    while (legPending(g).length && g.phase !== 'legstart' && g.phase !== 'legauc') handle(room, 'a', { t: 'legacy', idx: 0 }, con);
    if (g.phase === 'legauc') { if (g.leg.auc.stage === 'bid') handle(room, 'a', { t: 'legacy', bid: 0 }, con); else handle(room, 'a', { t: 'legacy', redraw: [] }, con); continue; }
    if (g.phase === 'legstart') {
      assert.equal(g.dealer, 0); assert.deepEqual(pendingPlayers(g), [0]); assert.ok(viewFor(g, 1).starter, 'everyone sees the starter'); assert.match(handle(room, 'a', { t: 'play', card: g.players[0].hand[0] }, con), /dealer is deciding/);
      const st = g.starter, c0 = g.players[0].coins;
      if (seen === 0) { assert.equal(handle(room, 'a', { t: 'legacy', starter: true }, con), null); assert.notEqual(g.starter, st); assert.equal(g.players[0].coins, c0 - 2); }
      else { assert.equal(handle(room, 'a', { t: 'legacy', starter: false }, con), null); assert.equal(g.starter, st); assert.equal(g.players[0].coins, c0); }
      assert.equal(g.phase, 'peg'); seen++; continue;
    }
    g.players[0].coins = Math.max(g.players[0].coins, 3);
    if (g.over) break;
    if (g.phase === 'discard' && !g.players[0].discarded) { if (!g.players[1].discarded) botStep(room); { const nd = discardNeed(g, 0), h = g.players[0].hand; assert.equal(handle(room, 'a', { t: 'discard', crib: h.slice(0, nd.crib), side: nd.side && !nd.speed ? h[nd.crib] : undefined, sides: nd.speed ? h.slice(nd.crib, nd.crib + nd.side) : [] }, con), null); } continue; } // the human discards last, as a human
    g.players[0].bot = true; if (needsBot(room)) botStep(room); else { handle(room, 'a', { t: 'ready' }, con); settle(room, con); } g.players[0].bot = false;
  }
  assert.equal(seen, 2);
}
{ // talents: once a round, one more than the players on the row, most missions first and then last place
  const open = (hand) => { const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); noLate(g); g.handNo = hand; g.starter = 'KD'; g.players.forEach((p, i) => { p.coins = 9; p.score = 10 + i; }); g.leg.missions = { 2: 2, 1: 1 }; showOf(g, [9, 4, 6]); legacyAfter(g); return g; };
  assert.equal(open(2).leg.draft, null, 'not in the middle of a round');
  const g = open(3), D = g.leg.draft; assert.equal(D.row.length, 4); assert.deepEqual(D.order, [2, 1, 0], 'most missions first'); assert.deepEqual(legPending(g), [2]);
  assert.equal(new Set(D.row.map((o) => o.key || o.k)).size, 4, 'all different');
  D.row = ['runner', 'twins', 'court'].map((key) => ({ k: 'talent', key, by: null })).concat({ k: 'purse', n: 3, by: null });
  assert.equal(applyLegacy(g, 2, 0), null); assert.deepEqual(g.leg.talents[2], ['runner']); assert.equal(g.players[2].coins, 9 - 8, 'with three players a talent costs 8 from game 3');
  assert.equal(applyLegacy(g, 1, 0), 'That has been taken.'); assert.match(applyLegacy(g, 0, 1), /not your pick|no pick/i);
  assert.equal(applyLegacy(g, 1, 3), null); const c = g.players.map((p) => p.coins); assert.equal(c[1] + c[0] + c[2], 9 + 9 + 1, 'the purse only moves coins');
  g.players[0].coins = 1; assert.match(applyLegacy(g, 0, 1), /costs 8 coins/); g.players[0].coins = 9;
  // a build is meant to last: replacing a talent costs double, and what was sharpened goes with the old one
  g.leg.talents[0] = ['small', 'light', 'odd', 'even']; g.leg.sharp[0] = { odd: 1, even: 1 }; assert.match(applyLegacy(g, 0, 1), /costs 16 coins/); assert.equal(viewFor(g, 0).legacy.draft.row[1].cost, 16); assert.equal(viewFor(g, 1).legacy.draft.row[1].cost, 8);
  g.players[0].coins = 20; assert.equal(applyLegacy(g, 0, 1), 'Choose a talent to give up.'); assert.equal(g.players[0].coins, 20, 'nothing is paid until it is settled');
  assert.equal(applyLegacy(g, 0, 1, false, 'odd'), null); assert.deepEqual(g.leg.talents[0], ['small', 'light', 'twins', 'even']); assert.equal(g.players[0].coins, 4); assert.deepEqual(g.leg.sharp[0], { even: 1 }); assert.deepEqual(legPending(g), []);
  assert.deepEqual(viewFor(g, 0).legacy.talents[0].map((t) => t.sharp), [0, 0, 0, 2]); assert.deepEqual(legCarry(g).sharp, g.leg.sharp);
  assert.deepEqual(legCarry(g).talents, g.leg.talents, 'talents last the campaign'); assert.equal(g.fx.filter((f) => f.title === 'What changed' && f.icon === 'news').length, 1);
}
{ // every talent pays what it says, added to the hand at the show
  const pays = (key, hand, starter, want, extra = {}) => { const g = mk('comp', [hand, 'KC QC 9D 8H'], { S: 0, H: 1, D: 1, C: 1 }); noLate(g); g.handNo = 1; g.starter = starter; g.players.forEach((p) => { p.coins = extra.coins || 0; }); g.leg.talents = [[key], []]; showOf(g, [extra.total ?? 8, 3]); if (extra.crib) g.show.crib = { owner: extra.crib[0], total: extra.crib[1], cards: [], parts: [], notes: [] }; legacyAfter(g); assert.equal(g.leg.extra.filter((x) => x.p === 0).reduce((a, x) => a + x.n, 0), want, key); };
  pays('runner', '3S 4H 5D KC', 'KD', 3); pays('runner', '3S 4H 5D 5C', 'KD', 6); pays('twins', '3S 3H 9D KC', 'KD', 4); pays('abacus', '5S JH QD 2C', '3D', 2); pays('abacus', '5S JH 2D 2C', '7D', 0);
  pays('small', 'AS 3H 9D KC', 'KD', 4); pays('small', 'AS 9H 9D KC', '2D', 0); pays('court', 'JS KH 2D 3C', '9D', 5); pays('middle', '6S 8H 2D 3C', '9D', 5); pays('brush', '6S 8S 2S 3C', '9D', 5); pays('rainbow', '6S 8H 2D 3C', '9D', 6);
  pays('monochrome', '6H 8H 2D 3D', '9S', 5); pays('monochrome', '6H 8H 2D 3S', '9S', 0); pays('even', '2S 4H 8D KC', '9S', 5); pays('even', '2S 4H QD KC', '9S', 0); pays('odd', 'AS 3H 9D KC', '2S', 5); pays('light', 'AS 3H 6D KC', '2S', 4); pays('light', '2S 3H 6D KC', '2S', 0);
  pays('underdog', '2S 4H 8D KC', '9S', 6, { total: 4 }); pays('underdog', '2S 4H 8D KC', '9S', 0, { total: 5 }); pays('patriot', '2S 4S 8D KC', '9S', 2); pays('poacher', '2H 4H 8D KS', '9S', 4); pays('hoarder', '2H 4H 8D KS', '9S', 2, { coins: 27 });
  pays('raider', '2H 4H 8D KS', '9S', 4, { crib: [1, 4] }); pays('raider', '2H 4H 8D KS', '9S', 0, { crib: [0, 4] }); pays('crib', '2H 4H 8D KS', '9S', 4, { crib: [0, 4] }); pays('crib', '2H 4H 8D KS', '9S', 0, { crib: [1, 8] });
}
{ // a competitive campaign saved before chapters ends with a note; a co-op one carries on
  for (const [kind, gone] of [['comp', true], ['coop', false]]) {
    const room = newRoom('ABCD'); handle(room, 'h0', { t: 'join', id: 'h0', name: 'Adam' }, ['h0']); room.camp = { kind, n: 1, games: 5, played: 2, wins: [1], points: [30], teamWins: 0, results: [], carry: { suitOwner: {}, coins: [4] }, done: false, champs: [] };
    handle(room, 'h0', { t: 'join', id: 'h0', name: 'Adam' }, ['h0']); assert.equal(room.camp === null, gone, kind); assert.equal(!!stateFor(room, 'h0', ['h0'], 0).note, gone);
  }
}
{ // signature abilities, stars, evolution, capture and winning it back
  const bank = mk('comp', ['7H 4H', 'TS 9C']); bank.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 0, stars: 0, ab: 'bank' }; applyPlay(bank, 0, '7H'); assert.equal(bank.players[0].coins, 8); assert.equal(bank.leg.sig['7H'].stars, 1);
  const again = mk('comp', ['7H 4H', 'TS 9C']); again.leg.sig['7H'] = { name: 'O', by: 'B0', used: 1, stars: 1, ab: 'bank' }; applyPlay(again, 0, '7H'); assert.equal(again.players[0].coins, 8, 'it works every time'); assert.equal(again.leg.sig['7H'].stars, 2);
  const dbl = mk('comp', ['8H 4H', '8S 9C']); dbl.leg.sig['8S'] = { name: 'Twin', by: 'B1', used: 0, stars: 2, ab: 'double' }; applyPlay(dbl, 0, '8H'); applyPlay(dbl, 1, '8S'); assert.equal(dbl.players[1].coins, 5 + 2 + 4); assert.equal(dbl.leg.sig['8S'].stars, 3); assert.ok(dbl.pops.list.some((x) => x.n === 0 && /evolves/.test(x.why))); assert.equal(dbl.fx.length, 0, 'nothing covers the table');
  const ev = mk('comp', ['8H 4H', '8S 9C']); ev.leg.sig['8S'] = { name: 'Twin', by: 'B1', used: 0, stars: 3, ab: 'double' }; applyPlay(ev, 0, '8H'); applyPlay(ev, 1, '8S'); assert.equal(ev.players[1].coins, 5 + 2 + 6, 'evolved: four times');
  const idle = mk('comp', ['7H 4H', 'TS 9C']); idle.leg.sig['7H'] = { name: 'O', by: 'B0', used: 0, stars: 0, ab: 'double' }; applyPlay(idle, 0, '7H'); assert.equal(idle.leg.sig['7H'].stars, 0, 'a Gambler earns nothing from a play that scores nothing');
  const rob = mk('comp', ['7H 4H', 'TS 9C']); rob.leg.sig['7H'] = { name: 'Fingers', by: 'B0', used: 0, stars: 0, ab: 'rob' }; applyPlay(rob, 0, '7H'); assert.deepEqual(rob.players.map((p) => p.coins), [7, 3]);
  const sig7 = () => ({ '7H': { name: 'Old Faithful', by: 'B0', used: 0, stars: 0, ab: 'bank' } });
  // only a play worth 4 or more captures: here an ace, a seven, then the signature seven for a pair and fifteen
  const small = mk('comp', ['8S 4H', '7H 9C']); small.leg.suitOwner = { H: 0, D: 0, S: 0, C: 1 }; small.leg.sig = sig7(); applyPlay(small, 0, '8S'); applyPlay(small, 1, '7H'); assert.ok(!small.leg.sig['7H'].captured, 'fifteen for 2 is not enough'); assert.equal(small.players[1].coins, 5 + 2);
  const cap = mk('comp', ['AH 7S', '7C 9C']); cap.leg.camp = { game: 2, games: 5, wins: [0, 0], points: [0, 0], teamWins: 0 }; cap.leg.sig = { '7S': { name: 'Old Faithful', by: 'B1', used: 0, stars: 0, ab: 'bank' } }; applyPlay(cap, 0, 'AH'); applyPlay(cap, 1, '7C'); applyPlay(cap, 0, '7S');
  assert.equal(cap.players[0].coins, 5 + 4 + 3, 'pair 2 + fifteen 2 + capture 3'); assert.equal(cap.players[0].score, 20, 'no points'); assert.equal(cap.leg.sig['7S'].captured, true); assert.equal(viewFor(cap, 0).legacy.sig['7S'].captured, true); assert.ok(cap.pops.list.some((x) => x.n === 3 && /captured/.test(x.why))); assert.equal(cap.fx.filter((f) => f.icon !== 'news').length, 0);
  assert.deepEqual(cap.leg.trophies.captor, { p: 0, game: 2 }, 'the first capture of the campaign is a trophy'); assert.equal(viewFor(cap, 1).legacy.trophies.find((t) => t.key === 'captor').by, 0);
  const dull = mk('comp', ['KD 4H', '7H 9C']); dull.leg.sig = sig7(); applyPlay(dull, 0, 'KD'); applyPlay(dull, 1, '7H'); assert.ok(!dull.leg.sig['7H'].captured, 'a play that scores nothing captures nothing');
  const held = mk('comp', ['5H 5D TH JD', '7H 4S 8C QD']); held.handNo = 1; held.starter = 'KS'; held.leg.sig = sig7(); showOf(held, [9, 4]); legacyAfter(held); assert.ok(!held.leg.sig['7H'].captured); assert.equal(held.players[1].score, 20, 'holding it at the show does nothing');
  const nxt = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { ...legCarry(cap), camp: { game: 2, games: 5, wins: [1, 0], points: [1, 0], teamWins: 0 } }); assert.equal(nxt.leg.sig['7S'].captured, false, 'a new game frees it'); assert.deepEqual(nxt.leg.trophies, cap.leg.trophies, 'trophies last the campaign');
  const back = mk('comp', ['7H 4H', 'TS 9C']); back.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 0, stars: 0, ab: 'bank', captured: true }; applyPlay(back, 0, '7H'); assert.equal(back.players[0].coins, 5); assert.equal(back.leg.sig['7H'].captured, false);
}
{ // in competitive play your own five is signed for you, and you only choose its ability
  const g = mk('comp', ['5H 5D', '2S 4S'], null, { H: 1, S: 1 }); g.phase = 'discard'; g.leg.pick = { q: { 0: [{ type: 'sig' }], 1: [] }, setup: true };
  const v = viewFor(g, 0).legacy.pick; assert.equal(v.type, 'ab'); assert.equal(v.opts.length, 3); assert.ok(g.leg.sig['5H']); assert.equal(applyLegacy(g, 0, 1), null); assert.equal(g.leg.sig['5H'].ab, 'rob'); assert.deepEqual(legPending(g), []);
}
{ // sealed boxes stay shut until their chapter opens; every kind of content does what it says
  const camp = { game: 2, games: 5, wins: [1, 0], points: [60, 50], teamWins: 0 };
  const early = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { camp: { ...camp, game: 1 } }); assert.equal(early.leg.chap, 0); assert.deepEqual(viewFor(early, 0).legacy.boxes, []);
  assert.equal(early.leg.boxes.length, 5); assert.equal(new Set(early.leg.boxes.map((b) => b.item)).size, 5); assert.equal(new Set(early.leg.boxes.map((b) => b.cond)).size, 5); assert.ok(!early.leg.boxes.some((b) => b.cond === 'finale' || b.item === 'cache' || b.item === 'treasury'));
  const box = (item, prep) => {
    const x = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD'], null, { H: 1, S: 3 }); x.leg.camp = { ...camp };
    x.leg.boxes = [{ cond: 'level3', item, open: 0 }]; x.leg.sig = item === 'heirloom' ? { '5H': { name: 'A', by: 'B0', stars: 1, ab: 'bank' }, '5S': { name: 'B', by: 'B1', stars: 0, ab: 'rob' } } : {};
    x.handNo = 1; x.starter = 'KS'; x.players.forEach((p) => { p.bot = true; }); if (prep) prep(x); showOf(x, [14, 2]); legacyAfter(x);
    assert.equal(x.leg.boxes[0].open, 2); assert.ok(x.fx.some((f) => f.icon === 'box' && /^Trigger: /.test(f.text))); return x;
  };
  for (const item of ['jokers', 'vault', 'second', 'mastery', 'heirloom', 'atlas', 'lostrule', 'forge', 'mint', 'treasury', 'masks', 'bounty', 'hourglass', 'scribe', 'gods']) {
    const x = box(item, (g) => { g.leg.talents = [['runner', 'twins'], ['odd']]; g.players[0].score = 5; }), L = x.leg; assert.equal(L.boxes[0].item, item, item);
    if (item === 'second') { assert.equal(Object.keys(L.sig).length, 2); assert.ok(Object.values(L.sig).every((v) => v.ab)); }
    if (item === 'heirloom') assert.deepEqual(Object.values(L.sig).map((v) => v.stars >= 3), [false, true], 'the lowest player’s card evolves');
    if (item === 'mastery') assert.equal(L.maxLvl, 4);
    if (item === 'atlas') assert.deepEqual(L.slots, [5, 5]);
    if (item === 'lostrule') { assert.equal(L.rules.length, 1); assert.equal(L.rules[0].by, -1); assert.ok(L.flags[L.rules[0].key] || x.cfg.mods[L.rules[0].key]); assert.ok(viewFor(x, 0).legacy.rules[0].name); }
    if (item === 'forge') assert.deepEqual(L.sharp, [{ runner: 1, twins: 1 }, { odd: 1 }]);
    if (item === 'treasury') assert.deepEqual(x.players.map((p) => p.coins), [5 + 12, 5 + 4], 'last place takes the most');
    if (item === 'masks') assert.deepEqual(L.suitOwner, { H: 1, D: 1, S: 0, C: 0 });
    if (item === 'scribe') assert.equal(Object.keys(L.alt).length, 2);
    if (['mint', 'bounty', 'hourglass'].includes(item)) { assert.equal(L.flags[item], true); assert.equal(legCarry(x).flags[item], true, 'it lasts the campaign'); }
  }
  // what the box changed is felt: tolls, missions and the dealer's choice
  const mint = mk('comp', ['8S 4H', '7H 9C']); mint.leg.suitOwner = { H: 0, D: 0, S: 1, C: 1 }; mint.leg.flags.mint = true; applyPlay(mint, 0, '8S'); assert.equal(mint.players[1].coins, 5 + 2, 'a toll of 2');
  const hg = mk('comp', ['8S 4H', '7H 9C']); hg.leg.flags.hourglass = true; assert.equal(viewFor(hg, 0).legacy.srCost, 0);
  // a box whose contents cannot work yet, or would do nothing, becomes one that always works
  assert.equal(box('vault', (g) => { g.cfg.mods.pot = true; }).leg.boxes[0].item, 'cache');
  assert.equal(box('forge').leg.boxes[0].item, 'cache', 'nobody has a talent to sharpen');
  assert.equal(box('mint', (g) => { g.leg.plan = [['coins', 'auction', 'starter', 'draft', 'missions', 'powers', 'boxes'], ['suits', 'sig', 'twists'], [], []]; g.leg.chap = 1; }).leg.boxes[0].item, 'treasury', 'no suits yet');
  // the other triggers
  const trig = (cond, prep, ev) => { const x = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); x.leg.camp = { ...camp }; x.leg.boxes = [{ cond, item: 'atlas', open: 0 }]; x.handNo = 1; x.starter = 'KS'; x.players.forEach((p) => { p.bot = true; }); if (prep) prep(x); showOf(x, ev || [9, 4]); legacyAfter(x); return x.leg.boxes[0]; };
  assert.equal(trig('fullset').open, 0); assert.equal(trig('fullset', (g) => { g.leg.talents[1] = ['runner', 'twins', 'odd', 'even']; }).open, 2);
  assert.equal(trig('rich').open, 0); assert.match(trig('rich', (g) => { g.players[0].coins = 25; }).why, /B0 holds 25 coins/);
  assert.equal(trig('zero').open, 0); assert.match(trig('zero', null, [9, 0]).why, /scored 0/);
  assert.equal(trig('trophies', (g) => { g.leg.trophies = { a: { p: 0, game: 1 }, b: { p: 0, game: 1 } }; }).open, 0); assert.equal(trig('trophies', (g) => { g.leg.trophies = { a: { p: 0, game: 1 }, b: { p: 0, game: 1 }, c: { p: 1, game: 1 } }; }).open, 2);
  // a runaway win opens its box as the next game starts, and the finale opens whatever is still sealed
  const carry = legCarry(mk('comp', ['5H 5D TH JD', '2S 4S 8C QD'])); carry.coins = null;
  const sk = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { ...carry, boxes: [{ cond: 'skunk', item: 'atlas', open: 0 }, { cond: 'rich', item: 'hourglass', open: 0 }], camp: { ...camp, game: 3, prev: { scores: [80, 60], winners: [0] } } });
  assert.deepEqual(sk.leg.boxes.map((b) => b.open), [3, 0]); assert.match(sk.leg.boxes[0].why, /won the last game by 20/);
  const fin = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { ...carry, boxes: [{ cond: 'skunk', item: 'atlas', open: 0 }, { cond: 'rich', item: 'hourglass', open: 0 }], camp: { ...camp, game: 5, prev: { scores: [80, 79], winners: [0] } } });
  assert.deepEqual(fin.leg.boxes.map((b) => b.open), [5, 5], 'nothing stays sealed in the finale'); assert.ok(fin.leg.boxes.every((b) => /final game/.test(b.why)));
  // co-op keeps its own five boxes, the last tied to the finale
  const cb = newGame(cleanCfg({ legacy: { kind: 'coop', laps: 2 }, mods: {} }), seats(2), { camp: { ...camp, game: 1 } }).leg.boxes; assert.equal(cb[4].cond, 'finale'); assert.deepEqual(cb.map((b) => b.item).sort(), ['heirloom', 'jokers', 'mastery', 'second', 'vault']);
}
{ // chapters: a campaign starts as plain cribbage; chapter 1 opens once everyone has dealt, and chapters 2 to 4 with games 2 to 4
  const room = newRoom('G'), con = ['h0'];
  handle(room, 'h0', { t: 'join', id: 'h0', name: 'Adam' }, con); handle(room, 'h0', { t: 'addBot' }, con);
  handle(room, 'h0', { t: 'config', cfg: { legacy: { kind: 'comp', laps: 2 }, mods: {} } }, con);
  assert.equal(stateFor(room, 'h0', con, 0).camp, null);
  let plan = null, chapFx = 0;
  for (let gm = 1; gm <= 5; gm++) {
    handle(room, 'h0', { t: 'start' }, con); const g = room.game; let last = 0, guard = 0, fxSeen = 0;
    while (!g.over && ++guard < 20000) {
      if (g.handNo !== last) {
        last = g.handNo; if (g.leg.shop) { assert.ok(gm > 1); handle(room, 'h0', { t: 'legacy', shopDone: true }, con); assert.equal(g.leg.shop, null); }
        const want = gm === 1 ? (g.handNo > 2 ? 1 : 0) : Math.min(4, gm); assert.equal(g.leg.chap, want, `game ${gm} hand ${g.handNo}`);
        if (!plan) { plan = g.leg.plan.map((x) => x.slice()); const at = (f) => plan.findIndex((c) => c.includes(f)); assert.deepEqual(plan[0], ['coins', 'auction', 'starter']); assert.equal(at('draft'), 1); assert.equal(at('missions'), 1); assert.deepEqual(plan.map((c) => c.length), [3, 3, 2, 2]); assert.equal(new Set(plan.flat()).size, 10); assert.ok(at('suits') <= at('powers') && at('suits') <= at('sig'), 'suits never come after what uses them'); assert.ok(at('boxes') <= 2, 'boxes get time to open'); }
        assert.deepEqual(g.leg.plan, plan, 'the plan is fixed for the campaign');
        const v = viewFor(g, 0).legacy; assert.deepEqual(v.feats.map((f) => f.key), plan.slice(0, want).flat()); assert.deepEqual(v.chapters.map((c) => c.open), [0, 1, 2, 3].map((i) => i < want)); assert.equal(v.more, want < 4);
        assert.ok(v.chapters.every((c) => (c.open ? c.title && c.items.length : /^Opens /.test(c.when) && !c.title)), 'a sealed chapter says when it opens, not what is in it');
        const fx = g.fx.slice(fxSeen).filter((x) => x.icon === 'chapter'); fxSeen = g.fx.length; chapFx += fx.length;
        const opens = (gm === 1 && g.handNo === 3) || (gm >= 2 && gm <= 4 && g.handNo === 1); assert.equal(fx.length, opens ? 1 : 0, 'one announcement for the whole chapter, and nothing in the middle of a round');
        if (opens) { assert.ok(fx[0].title.startsWith(`Chapter ${want}: `)); if (want === 1) assert.equal(fx[0].title, 'Chapter 1: Coins'); for (const f of plan[want - 1]) assert.ok(v.feats.some((x) => x.key === f && fx[0].text.includes(x.name.toUpperCase()))); }
        const sigSet = Object.values(g.leg.sig).some((x) => x.by === 'Adam' && x.ab); // in the Collapse game the ability can already be chosen by the time hand 1 is dealt
        if (opens && plan[want - 1].includes('sig') && !sigSet) { assert.ok(legPending(g).includes(0)); let pk = viewFor(g, 0).legacy.pick, tries = 0; while (pk && pk.type !== 'ab') { assert.ok(++tries < 9, 'stuck on a ' + pk.type + ' choice'); assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, con), null); pk = viewFor(g, 0).legacy.pick; } assert.equal(pk.type, 'ab'); assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, con), null); assert.equal(g.leg.sig[pk.opts[0].card].ab, 'double'); }
        if (want === 0) { assert.equal(v.coins, null); assert.deepEqual(v.suits, [[], []]); assert.deepEqual(legPending(g), []); assert.equal(v.mission, null); assert.deepEqual(v.powers, []); assert.deepEqual(v.sig, {}); assert.equal(v.draft, null); assert.deepEqual(v.boxes, []); }
        if (gm === 5 && g.handNo === 1) assert.ok(g.leg.boxes.every((b) => b.open), 'the finale opens every box');
      }
      botOrHuman(room, g, con);
    }
    if (gm === 1) { assert.equal(g.handNo, 4); assert.ok(g.players.some((p) => p.coins > 0 || p.score > 0)); }
    settle(room, con); handle(room, 'h0', { t: 'lobby' }, con);
    const cv = stateFor(room, 'h0', con, 0).camp; assert.deepEqual(cv.chapters.map((c) => c.open), [0, 1, 2, 3].map((i) => i < Math.min(4, gm)), 'the campaign page shows which chapters are open'); assert.equal(cv.trophies.length, 9);
    assert.deepEqual(cv.trophies.filter((t) => t.by !== null).map((t) => t.key).sort(), Object.keys(room.camp.carry.trophies).sort());
  }
  assert.equal(chapFx, 4); assert.equal(room.camp.carry.chap, 4); assert.ok(Object.keys(room.camp.carry.sig).length >= 2); assert.ok(room.camp.epi.trophies.every((t) => t.name && t.who));
}
{ // hand 1 of a campaign scores like plain cribbage: pegging goes on the one score
  const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2, false), { camp: { game: 1, games: 5, wins: [0, 0], points: [0, 0], teamWins: 0 } });
  assert.equal(g.leg.chap, 0); g.phase = 'peg'; g.limit = 31; g.players[0].hand = ['8H', '4H']; g.players[1].hand = ['8S', '9C']; g.players.forEach((p) => { p.score = 0; }); g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [], bomb: -1 };
  applyPlay(g, 0, '8H'); applyPlay(g, 1, '8S'); assert.equal(g.players[1].score, 2); assert.equal(g.players[1].coins, 0);
}

// ---- saved campaign: five games on one table, everything changed for good carries over ----
for (const kind of ['comp', 'coop']) {
  const room = newRoom('CAMP'); const con = ['h0'];
  assert.equal(handle(room, 'h0', { t: 'join', id: 'h0', name: 'Adam' }, con), null);
  assert.equal(handle(room, 'h0', { t: 'addBot' }, con), null); assert.equal(handle(room, 'h0', { t: 'addBot' }, con), null);
  assert.equal(handle(room, 'h0', { t: 'config', cfg: { legacy: { kind, laps: 2 }, mods: {} } }, con), null);
  let prev = null;
  for (let gm = 1; gm <= 5; gm++) {
    if (room.camp && room.camp.carry) room.camp.carry.coins = null; // no shopping here, so what is compared is only what was carried
    assert.equal(handle(room, 'h0', { t: 'start' }, con), null);
    const g = room.game; assert.deepEqual([g.leg.camp.game, g.leg.camp.games], [gm, 5]);
    room.camp.col = false; // this walk-through checks that everything carries over, so it is a campaign without the Collapse
    if (prev) { // the deck and rules come back exactly as the last game left them
      const quiet = g.leg.boxes.filter((b) => b.open).length === prev.boxes.filter((b) => b.open).length && g.leg.chap === (prev.chap || 0); // a box or a chapter opening as the game starts can change cards at once (signature cards go back to their own suit)
      if (quiet) { assert.deepEqual(g.leg.suitOwner, prev.suitOwner); assert.deepEqual(g.leg.conv, prev.conv); assert.deepEqual(g.leg.boost, prev.boost); assert.deepEqual(g.leg.torn, prev.torn); }
      for (const su of Object.keys(prev.pw)) assert.ok(g.leg.pw[su] >= prev.pw[su], 'powers carry over'); for (const c of Object.keys(prev.sig)) assert.ok(g.leg.sig[c], 'signature cards carry over');
      assert.deepEqual(g.leg.boxes.map((x) => x.cond), prev.boxes.map((x) => x.cond)); prev.boxes.forEach((x, i) => { if (x.open) assert.deepEqual(g.leg.boxes[i], x, 'an open box stays as it was'); });
      if (kind === 'coop') assert.ok(legPending(g).every((i) => g.leg.pick.q[i].every((set) => set.title.startsWith('The '))), 'the opening choices only happen once');
      for (let k = 0; legPending(g).length; k++) { assert.ok(k < 200, 'the opening choices can all be made'); const mine = g.leg.pick && (g.leg.pick.q[0] || []).length; handle(room, 'h0', !mine && g.leg.shop && !g.leg.shop.done[0] ? { t: 'legacy', shopDone: true } : { t: 'legacy', idx: 0 }, con); } // the human may be able to afford the shop, so they close it
      if (quiet) assert.deepEqual(g.leg.rules, prev.rules); else assert.deepEqual(g.leg.rules.slice(0, prev.rules.length), prev.rules); for (const r of prev.rules) assert.ok(MOD_KEYS.includes(r.key) ? g.cfg.mods[r.key] : g.leg.flags[r.key]);
      if (kind === 'coop') assert.equal(g.leg.rules.length, gm - 1, 'one rule change after each game but the last'); else { const tw = g.leg.plan.findIndex((c) => c.includes('twists')) + 1, lost = g.leg.boxes.some((b) => b.open && b.item === 'lostrule') ? 1 : 0; assert.equal(g.leg.rules.length, Math.max(0, gm - tw) + lost, 'competitive: one after each game once twists have arrived, plus the Lost Rule'); assert.equal(g.leg.chap, Math.min(4, gm)); }
      assert.ok(g.leg.book.length >= prev.book.length);
    }
    let guard = 0;
    while (!g.over && ++guard < 60000) { g.players[0].bot = true; if (needsBot(room)) botStep(room); else if (g.phase === 'show') { handle(room, 'h0', { t: 'ready' }, con); settle(room, con); } g.players[0].bot = false; }
    assert.ok(g.over); settle(room, con); settle(room, con);
    assert.equal(room.camp.played, gm, 'recorded exactly once'); prev = room.camp.carry;
    assert.equal(stateFor(room, 'h0', con, 0).camp.results.length, gm);
    // a different device takes the seat back by name while the first one is away
    if (gm === 2) { assert.equal(handle(room, 'zz999999', { t: 'join', id: 'zz999999', name: 'adam' }, []), null); assert.equal(room.seats[0].id, 'zz999999'); room.seats[0].id = 'h0'; assert.match(handle(room, 'yy888888', { t: 'join', id: 'yy888888', name: 'Eve' }, con) || 'spectator', /campaign|spectator/); }
    assert.equal(handle(room, 'h0', { t: 'lobby' }, con), null);
    if (gm < 5) { assert.match(handle(room, 'h0', { t: 'addBot' }, con), /campaign is in progress/); handle(room, 'h0', { t: 'config', cfg: { legacy: { kind: 'coop', laps: 2 }, mods: {} } }, con); assert.equal(room.cfg.legacy.kind, kind, 'kind is locked'); }
  }
  const c = room.camp; assert.ok(c.done); assert.equal(c.results.length, 5);
  { const ep = stateFor(room, 'h0', con, 0).camp.epi; assert.ok(ep); assert.equal(ep.territory.length, 3); assert.equal(ep.territory.reduce((a, b) => a + b, 0) + ep.free + ep.wild + ep.torn, 52); assert.equal(ep.rules.length, c.carry.rules.length); assert.ok(ep.rules.every((x) => x.name && x.by && x.game)); assert.equal(ep.sigs.length, Object.keys(c.carry.sig).length); assert.ok(ep.records.hand && ep.records.hand.n > 0); if (kind === 'comp') assert.ok(ep.records.play && ep.records.play.who); assert.equal(ep.boxes.length + ep.sealed, 5); JSON.stringify(ep); } { const tw = kind === 'comp' ? c.carry.plan.findIndex((x) => x.includes('twists')) + 1 : 1, lost = c.carry.boxes.some((b) => b.open && b.item === 'lostrule') ? 1 : 0; assert.equal(c.carry.rules.length, 5 - tw + lost); }
  assert.equal(c.carry.boxes.length, 5); if (kind === 'coop') assert.ok(c.carry.boxes.find((b) => b.cond === 'finale').open === 5, 'the last box opens in the finale'); else assert.ok(c.carry.boxes.every((b) => b.open), 'the finale leaves nothing sealed');
  if (kind === 'coop') { const last = c.results[4], plain = c.results.reduce((a, r) => a + (r.winners.length ? 1 : 0), 0); assert.equal(c.teamWins, plain + (last.winners.length ? 1 : 0), 'the finale counts double'); }
  if (kind === 'comp') {
    const n = c.n, want = Array(n).fill(0); c.results.forEach((r, k) => { assert.equal(r.worth, k === 4 ? 2 : 1); r.places.forEach((pl, i) => { want[i] += (n - pl) * r.worth; }); r.winners.forEach((w) => assert.equal(r.places[w], 0)); });
    assert.deepEqual(c.score, want, 'every game pays by place, the finale double'); assert.equal(c.wins.reduce((a, b) => a + b, 0), c.results.reduce((a, r) => a + r.winners.length, 0), 'wins are a plain count');
    assert.ok(c.champs.length >= 1); const w = Math.max(...c.score); assert.ok(c.champs.every((i) => c.score[i] === w), 'the best placing total takes the campaign');
  }
  else assert.equal(c.champs.length, c.teamWins >= 3 ? 3 : 0);
  assert.ok(/campaign is over/.test(c.carry.book[c.carry.book.length - 1].text));
  assert.equal(handle(room, 'h0', { t: 'start' }, con), null); assert.equal(room.camp.played, 0, 'a finished campaign makes way for a new one'); assert.equal(room.game.leg.rules.length, 0);
  assert.equal(handle(room, 'h0', { t: 'lobby' }, con), null); assert.equal(handle(room, 'h0', { t: 'campReset' }, con), null); assert.equal(room.camp, null);
}

// ---- campaign fuzz: all-bot campaigns with random variants, every box opened or still sealed without a crash ----
let opened = 0, camps = 0;
for (let k = 0; k < 60; k++) {
  const n = 2 + (k % 3), mods = {}; for (const m of MOD_KEYS) mods[m] = k % 2 ? Math.random() < 0.2 : false;
  const kind = k % 3 === 0 ? 'coop' : 'comp', wins = Array(n).fill(0), points = Array(n).fill(0); let carry = {}, teamWins = 0;
  for (let gm = 1; gm <= 5; gm++) {
    const room = newRoom('F'); room.seats = seats(n); room.cfg = cleanCfg({ mode: ['standard', 'nine', 'five', 'seven', 'shotgun'][k % 5], legacy: { kind, laps: 2 }, mods });
    room.game = newGame(room.cfg, room.seats, { ...carry, camp: { game: gm, games: 5, wins: wins.slice(), points: points.slice(), teamWins } });
    const g = room.game; let guard = 0;
    while (!g.over) { if (++guard > 60000) throw new Error('no finish'); if (needsBot(room)) botStep(room); else if (g.phase === 'show') nextHand(g); else throw new Error('stuck ' + g.phase); for (let i = -1; i < n; i++) JSON.stringify(viewFor(g, i)); }
    assert.deepEqual(legPending(g), []); assert.deepEqual(g.leg.changes, [], 'every change was revealed');
    g.winners.forEach((w) => { wins[w]++; }); if (kind === 'coop' && g.winners.length) teamWins++; g.players.forEach((p, i) => { points[i] += p.score; });
    carry = legCarry(g); JSON.stringify(carry);
  }
  if (kind === 'coop') assert.equal(carry.boxes.find((b) => b.cond === 'finale').open, 5); else assert.ok(carry.boxes.every((b) => b.open)); opened += carry.boxes.filter((b) => b.open).length; camps++;
  for (const l of Object.values(carry.pw)) assert.ok(l >= 1 && l <= carry.maxLvl);
}
console.log('boxes opened per campaign:', (opened / camps).toFixed(1), 'of 5');
{ // Clean Slate: a blank hand, then cards belong to whoever first scores with them in pegging
  const blank = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2 }); blank.leg.sig['8S'] = { name: 'Twin', by: 'B1', used: 0, stars: 0, ab: 'bank' };
  blank.leg.reset = { stage: 'blank' }; blank.leg.claim = { '8S': 1 }; blank.leg.boost['8H'] = 2;
  applyPlay(blank, 0, '8H'); applyPlay(blank, 1, '8S'); assert.deepEqual(blank.players.map((p) => p.coins), [5, 7], 'blank hand: only the pair pays; no toll, boost, power or signature'); assert.deepEqual(blank.leg.claim, { '8S': 1 });
  const g = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2 }); g.leg.reset = { stage: 'open' }; g.leg.claim = {};
  applyPlay(g, 0, '8H'); assert.deepEqual(g.leg.claim, {}, 'a play that scores nothing claims nothing'); applyPlay(g, 1, '8S'); assert.deepEqual(g.leg.claim, { '8S': 1 }); assert.equal(g.players[1].coins, 7);
  const v = viewFor(g, 0).legacy; assert.equal(v.reset, 'open'); assert.deepEqual(v.claim, { '8S': 1 });
  const toll = mk('comp', ['8S 4H', 'KD 9C']); toll.leg.reset = { stage: 'open' }; toll.leg.claim = { '8S': 1, KD: 1 }; applyPlay(toll, 0, '8S'); assert.equal(toll.players[1].coins, 6, 'the claimant collects the toll, whatever the suit'); assert.equal(toll.leg.claim['8S'], 1, 'a claimed card cannot be claimed again');
  const pw = mk('comp', ['8H 4H', '8D 9C'], null, { S: 2 }); pw.leg.reset = { stage: 'open' }; pw.leg.claim = { '8D': 1 }; applyPlay(pw, 0, '8H'); applyPlay(pw, 1, '8D'); assert.equal(pw.players[1].coins, 5 + 2 + 2, 'Thieves work with any card you own'); assert.equal(pw.players[0].coins, 3);
  // the event itself: wipes recruits and wilds, keeps signature owners and boosts, happens once, and opens the next hand
  const room = newRoom('R'); room.seats = seats(3); room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 3 }, mods: {} }); let hit = null;
  for (let k = 0; k < 60 && !hit; k++) { room.game = newGame(room.cfg, room.seats); const x = room.game; x.leg.conv = { '2H': 'W', '3H': 'S' }; x.leg.boost = { '4H': 1 };
    while (!x.over && !hit) { if (needsBot(room)) botStep(room); else nextHand(x); if (x.leg.reset) hit = x; } }
  assert.ok(hit, 'the event turns up'); assert.equal(hit.leg.reset.stage, 'blank'); assert.ok(hit.leg.resetDone); assert.ok(!hit.leg.conv['3H'] && !hit.leg.conv['2H']); assert.equal(hit.leg.boost['4H'], 1);
  assert.ok(Object.keys(hit.leg.claim).length >= 1 && Object.keys(hit.leg.claim).every((c) => hit.leg.sig[c]), 'only signature cards keep an owner (one made wild by a rule has none)');
  const h0 = hit.handNo, step = () => { const h = hit.handNo; while (!hit.over && hit.handNo === h) { if (needsBot(room)) botStep(room); else nextHand(hit); } };
  assert.equal((h0 - 1) % 3, 0, 'it opens a round'); step(); if (!hit.over) { assert.equal(hit.leg.reset.stage, 'blank', 'it lasts the round'); assert.equal(hit.leg.event.key, 'reset'); }
  step(); step(); if (!hit.over) { assert.equal(hit.handNo, h0 + 3); assert.equal(hit.leg.reset.stage, 'open'); const c2 = legCarry(hit); assert.equal(c2.reset.stage, 'open'); assert.ok(c2.resetDone); }
}
{ // new events: wild rank, topsy-turvy, and variants switched on for one hand only
  const w = mk('comp', ['8H 4H', '8S 9C']); w.leg.event = { key: 'wildrank', rank: '8' }; assert.equal(legSuit(w, '8H'), 'W'); assert.equal(legSuit(w, '4H'), 'H'); assert.equal(viewFor(w, 0).legacy.wildRank, '8');
  const t = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); t.handNo = 1; t.starter = 'KD'; t.leg.event = { key: 'topsy' }; showOf(t, [12, 2, 6]); legacyAfter(t);
  assert.deepEqual(t.players.map((p) => p.score), [10, 30, 20], 'best and worst swap their hand points');
  const tie = mk('comp', ['5H 5D', '2S 4S', 'AC 2C'], { H: 0, S: 1, C: 2 }); tie.handNo = 1; tie.leg.event = { key: 'topsy' }; showOf(tie, [12, 2, 2]); legacyAfter(tie); assert.deepEqual(tie.players.map((p) => p.score), [20, 20, 20]);
  const room = newRoom('E'); room.seats = seats(3); room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 4 }, mods: {} }); let seen = 0;
  for (let k = 0; k < 40 && seen < 6; k++) { room.game = newGame(room.cfg, room.seats); const g = room.game;
    while (!g.over) { const tmp = g.leg.temp ? JSON.parse(JSON.stringify(g.leg.temp)) : null, h0 = g.handNo;
      if (tmp) { if (tmp.mods) assert.ok(g.cfg.mods[tmp.mods[0]]); else assert.notEqual(g.cfg.mode, 'standard'); }
      if (needsBot(room)) botStep(room); else nextHand(g);
      if (tmp && g.handNo !== h0 && !g.over) { seen++; if (!(g.leg.temp && g.leg.temp.mods && g.leg.temp.mods[0] === tmp.mods?.[0])) { if (tmp.mods) assert.equal(g.cfg.mods[tmp.mods[0]], false, 'the variant is off again next hand'); } if (!g.leg.temp || !g.leg.temp.mode) assert.equal(g.cfg.mode, 'standard'); } } }
  assert.ok(seen >= 6, 'one-hand variant events turn up');
}
{ // the redraw swaps one copy when a hand holds the same card twice
  const d = mk('comp', ['5H 5H 8C 9C', '2S 4S']); d.phase = 'legauc'; d.leg.auc = { stage: 'redraw', bids: { 0: 1, 1: 0 }, winner: 0 }; d.leg.aucLast = ''; d.deck = ['AS', '2D', '3D', '4D', '5C', '6C', '7C', '8D', '9D', 'TD', 'JD', 'QD'];
  assert.equal(applyRedraw(d, 0, ['5H']), null); assert.deepEqual(d.players[0].hand, ['5H', '8C', '9C', 'AS'], 'only one copy is swapped');
}
{ // winner's burden: last place of the previous game chooses 1 of 3 for its winner; each burden bites
  const first = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2)), carry = { ...legCarry(first), chap: 4, boxes: [] }; // no sealed box, so nothing else opens with the game
  const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2, false), { ...carry, camp: { game: 2, games: 5, wins: [1, 0], points: [40, 20], teamWins: 0, prev: { game: 1, scores: [40, 20], winners: [0] } } });
  assert.ok(legPending(g).includes(1)); const pk = viewFor(g, 1).legacy.pick; assert.equal(pk.type, 'burden'); assert.equal(pk.opts.length, 3); assert.ok(pk.opts.every((o) => o.target === 0 && o.name && o.desc));
  g.fx = []; assert.equal(applyLegacy(g, 1, 0), null); assert.equal(g.leg.burden.p, 0); assert.equal(g.leg.burden.by, 1); assert.ok(g.fx.some((f) => /burden/.test(f.title))); assert.equal(viewFor(g, 0).legacy.burden.name, pk.opts[0].name);
  const tied = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2, false), { ...carry, camp: { game: 2, games: 5, wins: [1, 1], points: [40, 40], teamWins: 0, prev: { game: 1, scores: [40, 40], winners: [0, 1] } } }); assert.ok(!tied.leg.burden && !(tied.leg.pick && tied.leg.pick.q[0] && tied.leg.pick.q[0].some((x) => x.type === 'burden')), 'a tied win carries no burden');
  const debt = mk('comp', ['8H 4H', '8S 9C']); debt.leg.burden = { p: 1, key: 'debt', by: 0, left: 4 }; applyPlay(debt, 0, '8H'); applyPlay(debt, 1, '8S'); assert.equal(debt.players[1].coins, 5); assert.equal(debt.leg.burden.left, 2);
  const toll = mk('comp', ['KS 4H', '8D 9C']); toll.leg.burden = { p: 0, key: 'doubletoll', by: 1, left: 0 }; applyPlay(toll, 0, 'KS'); assert.equal(toll.players[1].coins, 7);
  const np = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2 }); np.handNo = 1; np.leg.burden = { p: 1, key: 'nopower', by: 0, left: 0 }; applyPlay(np, 0, '8H'); applyPlay(np, 1, '8S'); assert.equal(np.players[0].coins, 5, 'no Thieves in the first lap');
  const lp = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); lp.handNo = 3; lp.starter = 'KD'; lp.players[0].score = 1; lp.leg.burden = { p: 0, key: 'lastpick', by: 1, left: 0 }; showOf(lp, [9, 4, 6]); legacyAfter(lp); assert.equal(lp.leg.draft.order[2], 0);
}
{ // two-faced cards: a second value written on a card, used when its holder flips their hand before discarding
  const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2, false)); const L = g.leg;
  while (legPending(g).length) for (const i of legPending(g)) applyLegacy(g, i, 0);
  assert.equal(g.phase, 'discard'); const mine = g.players[0].hand, c = mine[0], other = g.players[1].hand[0];
  assert.match(applyFlip(g, 0), /two-faced/, 'nothing to flip yet'); assert.equal(viewFor(g, 0).legacy.canFlip, false);
  const alt = c[0] === 'K' ? 'A' : 'K'; L.alt[c] = alt; L.alt[other] = '5';
  const before = rankOf(c); assert.equal(viewFor(g, 0).legacy.canFlip, true); assert.equal(applyFlip(g, 0), null);
  assert.equal(rankOf(c), alt === 'K' ? 13 : 1); assert.notEqual(rankOf(c), before); assert.equal(L.face[c], alt); assert.equal(L.face[other], undefined, 'only your own hand flips');
  const v0 = viewFor(g, 0).legacy, v1 = viewFor(g, 1).legacy; assert.equal(v0.face[c], alt); assert.equal(v0.flipped, true); assert.deepEqual(v1.face, {}, 'a rival is not told which hidden card is flipped'); assert.equal(v1.alt[c], alt, 'which cards are two-faced is public');
  assert.equal(applyFlip(g, 0), null); assert.equal(rankOf(c), before); assert.equal(applyFlip(g, 0), null);
  const need = mine.length - 4; assert.equal(applyDiscard(g, 0, mine.filter((x) => x !== c).slice(0, need)), null); assert.match(applyFlip(g, 0), /before you discard/); assert.equal(L.face[c], alt, 'the choice is locked');
  // scoring really uses the flipped value, and another game is not affected
  const s2 = mk('comp', ['5H 6D 9C JS', '2S 4S 8C QD']); s2.leg.alt['6D'] = '5'; assert.equal(scoreShow(['5H', '6D', '9C', 'JS'], 'KD', {}).total, scoreShow(['5H', '6D', '9C', 'JS'], 'KD', {}).total);
  useGame(s2); const plain = scoreShow(['5H', '6D', '9C', 'JS'], 'KD', {}).total; s2.leg.face['6D'] = '5'; const flipped = scoreShow(['5H', '6D', '9C', 'JS'], 'KD', {}).total;
  assert.equal(plain, 4 + 2, 'two fifteens (5+J, 5+K) and 6+9'); assert.equal(flipped, 2 + 8, 'pair of fives, four fifteens');
  const s3 = mk('comp', ['5H 6D', '2S 4S']); useGame(s3); assert.equal(rankOf('6D'), 6, 'flips belong to one game');
  useGame(g); nextHandFresh(g); assert.deepEqual(L.face, {}, 'every card starts the next hand on its own value'); assert.equal(L.alt[c], alt);
  // a card with a second value carries over
  const d = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); d.leg.alt['7C'] = '3'; assert.equal(legCarry(d).alt['7C'], '3');
}
{ // signature cards are always fives, become yours when chosen, and are never wild
  for (const n of [2, 3, 4]) { const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n)); const sg = Object.keys(g.leg.sig); assert.equal(sg.length, n); assert.ok(sg.every((c) => c[0] === '5')); assert.equal(new Set(sg).size, n);
    sg.forEach((c) => { const who = g.players.findIndex((p) => p.name === g.leg.sig[c].by); assert.equal(g.leg.suitOwner[g.leg.conv[c] || c[1]], who, 'the five belongs to the player who signed it'); }); }
  const lost = mk('comp', ['5H 5D', '2S 4S', 'AC 2C'], { H: 0, S: 1, C: 2 }); lost.leg.conv['5H'] = 'S'; lost.leg.conv['5S'] = 'W'; lost.leg.torn = ['5C']; lost.phase = 'discard'; lost.leg.pick = { q: { 0: [{ type: 'sig' }], 1: [{ type: 'sig' }], 2: [{ type: 'sig' }] }, setup: true };
  assert.deepEqual(legPending(lost), [0, 1, 2]); assert.deepEqual(Object.keys(lost.leg.sig).sort(), ['5C', '5H', '5S'], 'always your own five, whatever was done to it');
  assert.deepEqual([lost.leg.conv, lost.leg.torn], [{}, []]);
  const w = mk('comp', ['5H 4H', '5S 9C']); w.leg.flags.wildfives = true; w.leg.sig['5H'] = { name: 'x', by: 'B0', used: 0 }; assert.equal(legSuit(w, '5H'), 'H'); assert.equal(legSuit(w, '5S'), 'W');
}
{ // what the later chapters hold differs between campaigns, and a saved campaign keeps its own plan
  const mkc = (carry) => JSON.stringify(newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), carry).leg.plan);
  const camp = { game: 1, games: 5, wins: [0, 0], points: [0, 0], teamWins: 0 }, seen = new Set(); for (let k = 0; k < 60; k++) seen.add(mkc({ camp })); assert.ok(seen.size > 5);
  const kept = legCarry(newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { camp })); assert.equal(mkc({ ...kept, camp: { ...camp, game: 2 } }), JSON.stringify(kept.plan));
}
console.log('legacy ok:', done, 'fuzz games; co-op bot wins', coopWins, 'of 60');

{ // a table with a campaign under way can play an ordinary game, and then carry on with the campaign
  const room = newRoom('ABCD'), con = ['h0'], H = (m) => handle(room, 'h0', m, con);
  H({ t: 'join', id: 'h0', name: 'Adam' }); H({ t: 'addBot' });
  H({ t: 'config', cfg: { legacy: { kind: 'comp', laps: 2 }, mods: {} } });
  room.camp = { kind: 'comp', n: 2, games: 5, played: 1, wins: [1, 0], points: [30, 20], teamWins: 0, results: [], carry: null, done: false, champs: [] };
  const before = JSON.stringify(room.camp);
  H({ t: 'config', cfg: { legacy: { kind: 'off', laps: 2 }, mods: {} } });
  assert.equal(room.cfg.legacy.kind, 'off');
  assert.equal(H({ t: 'start' }), null); assert.ok(!room.game.leg, 'an ordinary game');
  H({ t: 'lobby' }); assert.equal(JSON.stringify(room.camp), before, 'the campaign is untouched');
  H({ t: 'config', cfg: { legacy: { kind: 'coop', laps: 2 }, mods: {} } });
  assert.equal(room.cfg.legacy.kind, 'comp', 'the kind stays locked');
}

{ // the Second Seal needs an unsigned five for everyone, and an empty signature choice never blocks the game
  for (const n of [2, 3, 4]) {
    const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n));
    g.leg.sig = {}; for (let i = 0; i < n; i++) g.leg.sig['5' + 'SHDC'[i]] = { name: 'x', by: 'y', used: 0, stars: 0 };
    g.phase = 'show'; g.leg.draft = null; g.leg.pick = { q: { 0: [{ type: 'sig' }] }, setup: false }; for (const u of 'SHDC') g.leg.sig['5' + u] ||= { name: 'x', by: 'y', stars: 0 };
    assert.deepEqual(legPending(g), [], 'no fives left: the choice is skipped');
    assert.equal(viewFor(g, 0).legacy.pick, null);
  }
}

{ // the scores shown beside the count are exactly what changed hands in pegging
  let groups = 0, multi = 0, loss = 0;
  for (let r = 0; r < 24; r++) {
    const g = newGame(cleanCfg({ legacy: { kind: r % 4 ? 'comp' : 'coop', laps: 2 }, mods: {} }), seats(2 + (r % 3)));
    g.players.forEach((p) => { p.bot = true; });
    const room = { ...newRoom('ABCD'), game: g, cfg: g.cfg };
    let guard = 0, last = g.pops ? g.pops.id : 0;
    while (!g.over && guard++ < 3000) {
      const peg = g.phase === 'peg', was = g.players.map((p) => [p.score, p.coins || 0]);
      if (!needsBot(room)) { g.phase === 'show' ? nextHand(g) : null; continue; }
      botStep(room);
      if (!peg || g.phase !== 'peg') { last = g.pops ? g.pops.id : 0; continue; } // the final card also counts the hands
      const isNew = g.pops && g.pops.live, moved = g.players.map((p, i) => [p.score - was[i][0], (p.coins || 0) - was[i][1]]);
      const sum = g.players.map(() => [0, 0]); if (isNew) { assert.ok(g.pops.id > last); last = g.pops.id; groups++; if (g.pops.list.length > 1) multi++; for (const x of g.pops.list) { sum[x.p][x.coin ? 1 : 0] += x.n; if (x.n < 0) loss++; assert.ok(x.why); } }
      { const v = viewFor(g, 0).pops; assert.ok(!v || v.hand === g.handNo, 'scores never carry into the next hand'); }
      assert.deepEqual(sum, moved, 'the pop-ups add up to what was scored: ' + JSON.stringify(g.pops));
    }
    assert.ok(g.over);
  }
  assert.ok(groups > 50 && multi > 5, `${groups} groups, ${multi} with several scores`);
}

{ // when suit powers arrive, everyone is told what everyone can do
  const plan = [['coins', 'auction', 'starter'], ['suits', 'powers', 'draft', 'missions'], ['sig', 'boxes'], ['twists']];
  const at = (n) => { const camp = { game: 2, games: 5, wins: Array(n).fill(0), points: Array(n).fill(0), teamWins: 0 }, c = legCarry(newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n, false), { camp: { ...camp, game: 1 } })); return newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(n, false), { ...c, plan, chap: 1, coins: null, camp }); };
  for (const n of [3, 4]) { const f = at(n).fx.find((x) => x.icon === 'chapter'); assert.equal(f.title, 'Chapter 2: Suits, Suit powers and Talents'); for (let i = 0; i < n; i++) assert.match(f.text, new RegExp(`B${i} has the \\w+ [♠♥♦♣]: `)); }
  const g = at(2); assert.equal(viewFor(g, 0).legacy.pick.type, 'power'); applyLegacy(g, 0, 0); applyLegacy(g, 1, 0);
  const f = g.fx.find((x) => x.title === 'Suit powers'); assert.match(f.text, /B0 has the/); assert.match(f.text, /B1 has the/);

}

{ // Guardians can block part of the purse, and passing is free
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD'], null, { H: 2, S: 1 }); noLate(g); g.handNo = 2; g.starter = 'KD'; g.players[0].coins = 5; g.players[1].coins = 1; g.players[0].score = 40; g.players[1].score = 10; showOf(g, [9, 4]); legacyAfter(g);
  assert.deepEqual(legPending(g), [1]); g.leg.draft.row = [{ k: 'purse', n: 3, by: null }, { k: 'talent', key: 'runner', by: null }, { k: 'talent', key: 'twins', by: null }]; g.leg.shield = {};
  assert.match(applyLegacy(g, 1, 1), /costs 4 coins/); assert.equal(viewFor(g, 1).legacy.draft.row[1].can, false); assert.equal(viewFor(g, 1).legacy.draft.row[0].cost, 0);
  assert.equal(applyLegacy(g, 1, 0), null); assert.deepEqual(g.players.map((p) => p.coins), [4, 2], 'level 2 Guardians block 2 of the 3');
  assert.equal(applyLegacy(g, 0, -1), null); assert.deepEqual(legPending(g), []); assert.equal(g.players[0].coins, 4);
}

{ // the shop: coins carry over, everything on the shelf lasts, and what is not spent stays with you
  const camp = { game: 1, games: 5, wins: [0, 0], points: [0, 0], teamWins: 0 }, cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} });
  const first = newGame(cfg, seats(2, false), { camp }); first.leg.chap = 4; first.leg.suitOwner = { H: 0, D: 0, S: 1, C: 1 }; first.leg.pw = { H: 1, S: 1 }; first.leg.sig = { '5H': { name: 'a', by: 'B0', stars: 0, ab: 'bank' }, '5S': { name: 'b', by: 'B1', stars: 2, ab: 'rob' } }; first.leg.boxes = [];
  first.leg.talents = [['runner', 'twins'], []]; first.players[0].coins = 60; first.players[1].coins = 6; const carry = legCarry(first); assert.deepEqual(carry.coins, [60, 6]);
  for (let k = 0; k < 20; k++) {
    const g = newGame(cfg, seats(2, false), { ...carry, camp: { ...camp, game: 2 } }); const S = g.leg.shop; assert.ok(S); assert.deepEqual(legPending(g), [0, 1]);
    assert.deepEqual(S.items[0].map((o) => o.k), ['sharpen', 'slot', 'train', 'recruit', 'star'], 'five lasting things, always the same'); assert.deepEqual(S.items[1].map((o) => o.k), S.items[0].map((o) => o.k));
    const sh = viewFor(g, 0).legacy.shop.items[0]; assert.deepEqual(sh.choose.map((t) => t.key), ['runner', 'twins']); assert.equal(applyShop(g, 0, { buy: 0 }), 'Choose a talent to sharpen.'); assert.equal(g.players[0].coins, 60);
    assert.match(viewFor(g, 1).legacy.shop.items[0].no, /no talent yet/);
    let paid = 0; viewFor(g, 0).legacy.shop.items.forEach((o) => { assert.equal(o.no, '', o.k); assert.equal(applyShop(g, 0, { buy: o.i, drop: 'twins' }), null, o.k); if (o.k === 'recruit') assert.equal(o.cards.length, 3); paid += o.cost; assert.match(applyShop(g, 0, { buy: o.i, drop: 'runner' }), /Bought/); });
    assert.equal(g.players[0].coins, 60 - paid); assert.equal(g.players[0].score, 0);
    assert.deepEqual(g.leg.sharp[0], { twins: 1 }); assert.equal(g.leg.slots[0], 5); assert.equal(g.leg.sig['5H'].stars, 1); assert.equal(g.leg.pw.H, 2); assert.equal(Object.values(g.leg.conv).filter((v) => v === 'H' || v === 'D').length, 3);
    S.items[1].forEach((o, i) => { if (o.cost > 6 && o.k !== 'sharpen') assert.match(applyShop(g, 1, { buy: i }), /Not enough/); });
    assert.equal(applyShop(g, 0, { shopDone: true }), null); assert.match(applyShop(g, 0, { buy: 0 }), /closed/); assert.deepEqual(legPending(g), [1]); assert.equal(applyShop(g, 1, { shopDone: true }), null);
    assert.equal(g.leg.shop, null); assert.deepEqual(legPending(g), []); assert.equal(g.players[1].coins, 6, 'unspent coins stay'); assert.ok(g.fx.some((f) => f.icon === 'news'));
    const c2 = legCarry(g); assert.deepEqual(c2.sharp[0], { twins: 1 }); assert.deepEqual(c2.slots, [5, 4]);
  }
  // a sharpened talent pays 2 more whenever it pays
  const sp = mk('comp', ['2S 3S 4S KC', 'KD QC 9D 8H'], { S: 0, H: 1, D: 1, C: 1 }); noLate(sp); sp.handNo = 1; sp.starter = '9H'; sp.leg.talents = [['runner'], []]; sp.leg.sharp = [{ runner: 1 }, {}]; showOf(sp, [5, 0]); legacyAfter(sp);
  assert.deepEqual(sp.leg.extra.filter((x) => /Runner/.test(x.why)).map((x) => [x.n, x.why]), [[5, 'Runner, sharpened']]);
  assert.equal(newGame(cfg, seats(2, false), { ...carry, coins: undefined, camp: { ...camp, game: 2 } }).leg.shop, null, 'a campaign with no coins yet has no shop');
}
{ // trophies: the first to do each feat holds it for the campaign, and starts every later game a point up for each
  const camp = { game: 2, games: 5, wins: [1, 0], points: [60, 50], teamWins: 0 };
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); noLate(g); g.leg.camp = { ...camp }; g.handNo = 1; g.starter = 'KS'; g.show = null; showOf(g, [20, 21]); g.show.crib = { owner: 1, total: 12 }; legacyAfter(g);
  assert.deepEqual(g.leg.trophies.highroller, { p: 0, game: 2 }, 'only the first to do it'); assert.deepEqual(g.leg.trophies.cribking, { p: 1, game: 2 });
  assert.ok(g.fx.some((f) => f.icon === 'news')); assert.ok(g.leg.book.some((b) => /wins the High Roller trophy/.test(b.text)));
  const v = viewFor(g, 0).legacy.trophies; assert.equal(v.length, 9); assert.equal(v.find((t) => t.key === 'highroller').by, 0); assert.equal(v.find((t) => t.key === 'sweep').by, null); assert.ok(v.every((t) => t.name && t.desc));
  const one = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); one.handNo = 1; one.starter = 'KS'; showOf(one, [20, 21]); legacyAfter(one); assert.deepEqual(one.leg.trophies, {}, 'a one-off game has no trophies'); assert.deepEqual(viewFor(one, 0).legacy.trophies, []);
  const m = mk('comp', ['8S 4H', '7H 9C']); m.leg.camp = { ...camp }; m.players[0].coins = 28; m.leg.suitOwner = { H: 0, D: 0, S: 0, C: 1 }; applyPlay(m, 0, '8S'); applyPlay(m, 1, '7H'); assert.equal(m.leg.trophies.moneybags, undefined); m.players[1].coins = 29; applyPlay(m, 0, '4H'); assert.equal(m.leg.trophies.moneybags, undefined, '29 is not 30');
  const carry = legCarry(g); carry.coins = null;
  const nx = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2, false), { ...carry, camp: { ...camp, game: 3 } }); assert.deepEqual(nx.players.map((p) => p.score), [1, 1], 'a point each for their trophy');
  const fin = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); noLate(fin); fin.leg.camp = { ...camp }; fin.leg.burden = { p: 0, key: 'debt', by: 1, left: 0 }; fin.handNo = fin.leg.total; fin.starter = 'KS'; fin.players[0].score = 60; fin.players[1].score = 30; showOf(fin, [5, 4]); fin.ready = []; nextHand(fin);
  assert.ok(fin.over); assert.equal(fin.leg.trophies.sweep.p, 0); assert.equal(fin.leg.trophies.underdog.p, 0);
}
{ // suit powers pay their level at the show on their own condition
  const g = mk('comp', ['9S 9D 2H KC', '7D 8D 8S 4H', 'TC JC 2C 3S'], { S: 0, D: 1, C: 2, H: 0 }, { S: 2, D: 3, C: 1 }); g.handNo = 1; g.starter = '9H';
  showOf(g, [6, 5, 8]); legacyAfter(g); const n = g.leg.notes.join('|');
  assert.match(n, /\+2 Thieves/); assert.match(n, /\+3 Merchants/); assert.match(n, /\+1 Saboteurs/);
}
{ // a box says what set it off
  const g = mk('comp', ['5H 5D', '2S 4S'], null, { H: 1, S: 1 }); g.handNo = 1; g.starter = 'KD'; g.leg.camp = { game: 2, games: 5, wins: [0, 1], points: [10, 20], teamWins: 0 }; g.leg.boxes = [{ cond: 'bighand', item: 'heirloom', open: 0 }]; g.leg.sig = { '5H': { name: 'Jimmy', by: 'B0', stars: 0, ab: 'bank' } };
  showOf(g, [18, 4]); legacyAfter(g); const f = g.fx.find((x) => x.icon === 'box'); assert.match(f.text, /^Trigger: B0 scored 18 at the show\./); assert.match(f.text, /B0’s 5♥ evolves/);
}
