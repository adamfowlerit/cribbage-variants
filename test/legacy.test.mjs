import assert from 'node:assert/strict';
import { newGame, cleanCfg, MOD_KEYS, LEG_ENVELOPES, LEG_SCARS, LEG_TRIGGERS, nextHand, viewFor, pendingPlayers, applyLegacy, legPending, legGoal, legacyAfter, applyPlay } from '../src/engine.js';
import { newRoom, handle, botStep, needsBot } from '../src/room.js';

for (const k of [...LEG_ENVELOPES, ...LEG_SCARS]) assert.ok(MOD_KEYS.includes(k), 'known mod ' + k);
const seats = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot, id: 'b' + i }));
const run = (cfg, n, check) => {
  const room = newRoom('T'); room.seats = seats(n); room.cfg = cleanCfg(cfg); room.game = newGame(room.cfg, room.seats);
  const g = room.game, dealers = [], seen = new Set(); let guard = 0;
  while (!g.over) {
    if (++guard > 60000) throw new Error('no finish');
    if (needsBot(room)) botStep(room);
    else if (g.phase === 'show') nextHand(g);
    else throw new Error('stuck ' + g.phase);
    if (g.handNo && !seen.has(g.handNo)) { seen.add(g.handNo); dealers.push(g.dealer); }
    if (g.phase === 'peg' || g.phase === 'discard') {
      const all = g.deck.concat(...g.players.map((p) => p.hand), g.crib);
      for (const c of g.leg.torn) { assert.ok(!all.includes(c), 'torn card ' + c + ' came back'); assert.ok(!g.leg.own[c], 'torn card still owned'); }
      for (const [c, ty] of Object.entries(g.leg.stick)) if (all.includes(c)) assert.equal(g.enh[c], ty, 'sticker kept on ' + c);
    }
    for (let i = -1; i < n; i++) JSON.stringify(viewFor(g, i));
    if (check) check(g);
  }
  return g;
};
// config cleaning
assert.equal(cleanCfg({ legacy: { kind: 'coop', laps: 9 }, mods: { teams: true, shop: true } }).legacy.laps, 2);
assert.equal(cleanCfg({ legacy: { kind: 'coop', laps: 3 }, mods: { teams: true, shop: true } }).mods.teams, false);
assert.equal(cleanCfg({ legacy: { kind: 'x' } }).legacy.kind, 'off');
// competitive: equal deals, highest total wins
for (const [n, laps] of [[2, 3], [3, 2], [4, 2], [2, 4]]) {
  const g = run({ mode: 'standard', legacy: { kind: 'comp', laps }, mods: {} }, n);
  assert.equal(g.handNo, n * laps); assert.equal(g.phase, 'over');
  const cnt = {}; // dealer rotates one seat each hand, so each seat deals exactly `laps` times
  for (let h = 0; h < n * laps; h++) { const d = (g.leg.firstDealer ?? 0); }
  const max = Math.max(...g.players.map((p) => p.score));
  assert.deepEqual(g.winners, g.players.map((p, i) => (p.score === max ? i : -1)).filter((i) => i >= 0));
  assert.ok(g.leg.opened.length >= 1 || n * laps < 4);
}
// dealer fairness via recorded dealers
{ const g = run({ mode: 'standard', legacy: { kind: 'comp', laps: 3 }, mods: {} }, 3);
  // re-run with tracking
  const room = newRoom('T'); room.seats = seats(3); room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 3 }, mods: {} }); room.game = newGame(room.cfg, room.seats);
  const gg = room.game, d = {}; let last = 0;
  while (!gg.over) { if (gg.handNo !== last) { last = gg.handNo; d[gg.dealer] = (d[gg.dealer] || 0) + 1; } if (needsBot(room)) botStep(room); else nextHand(gg); }
  assert.deepEqual(Object.values(d), [3, 3, 3]); }
// co-op: everyone wins or loses together, scars only when behind
for (let k = 0; k < 40; k++) {
  const n = 2 + (k % 3), g = run({ mode: 'standard', legacy: { kind: 'coop', laps: 2 }, mods: {} }, n);
  const team = g.players.reduce((a, p) => a + p.score, 0), goal = legGoal(g, g.leg.total);
  assert.equal(g.winners.length, team >= goal ? n : 0);
  const miss = g.leg.hist.filter((h, i) => !h.met && i < g.leg.total - 1).length;
  assert.ok(g.leg.scars.length <= miss && (g.leg.scars.length === miss || LEG_SCARS.every((x) => g.cfg.mods[x])), 'scars match misses');
}
// fuzz: random variants on top
let done = 0;
for (let k = 0; k < 300; k++) {
  const n = 2 + (k % 3), mods = {}; for (const m of MOD_KEYS) mods[m] = Math.random() < 0.3;
  const g = run({ mode: ['standard', 'nine', 'five', 'seven', 'shotgun'][k % 5], legacy: { kind: k % 2 ? 'coop' : 'comp', laps: 2 + (k % 3) }, mods }, n);
  if (g.handNo !== n * g.cfg.legacy.laps) console.log(JSON.stringify({ k, n, hand: g.handNo, laps: g.cfg.legacy.laps, sudden: g.sudden, mode: g.cfg.mode, log: g.log.slice(-3) })); assert.equal(g.handNo, n * g.cfg.legacy.laps); done++;
}
// humans must pick before readying; a pick changes the deck for good
{
  const room = newRoom('H'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Bo', bot: true, id: 'b1' }];
  room.cfg = cleanCfg({ legacy: { kind: 'coop', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats);
  const g = room.game; let guard = 0;
  while (g.phase !== 'show' && ++guard < 5000) { if (g.phase === 'discard' || g.phase === 'peg') { /* play human via bot logic */ g.players[0].bot = true; botStep(room); g.players[0].bot = false; } else botStep(room); }
  assert.equal(g.phase, 'show');
  const pend = legPending(g);
  if (pend.includes(0)) {
    assert.match(handle(room, 'h0', { t: 'ready' }, ['h0']) || '', /legacy pick/);
    assert.equal(viewFor(g, 0).legacy.pick.length >= 2, true);
    assert.equal(handle(room, 'h0', { t: 'legacy', idx: 9 }, ['h0']), 'That is not on offer.');
    const o = viewFor(g, 0).legacy.pick[0];
    assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, ['h0']), null);
    assert.ok(o.k === 'tear' ? g.leg.torn.includes(o.card) : o.k === 'claim' ? g.leg.own[o.card] && g.leg.own[o.card].name === o.name : g.leg.stick[o.card] === o.type);
    assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, ['h0']), 'You have already picked.');
  }
  assert.equal(handle(room, 'h0', { t: 'ready' }, ['h0']), null);
}

// ---- ownership rules ----
const mk = (kind, hands) => {
  const g = newGame(cleanCfg({ legacy: { kind, laps: 2 }, mods: {} }), seats(hands.length));
  g.dealer = hands.length - 1; g.starter = '2C'; g.phase = 'peg'; g.poison = 0; g.gamble = null; g.limit = 31; g.event = null; g.hot = -1; g.magic = 0; g.meteor = 0; g.wheel = null; g.cribOwner = null; g.cursed = null; g.draftRow = [];
  hands.forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 20; g.players[i].blind = null; });
  g.crib = '3C 3D 6C 9S'.split(' '); g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [], bomb: -1 }; g.leg.inc = {}; g.leg.env = [];
  return g;
};
const own = (g, c, o) => { g.leg.own[c] = { owner: 0, name: 'Old Faithful', power: 'royalty', plays: 0, pts: 0, since: 1, rival: null, ...o }; };
{ // royalty pays the owner when a rival plays the card, not when the owner does
  const g = mk('comp', ['KS 4H', '8D 9C']); own(g, '8D');
  applyPlay(g, 0, 'KS'); applyPlay(g, 1, '8D');
  assert.equal(g.players[0].score, 22, 'owner paid 2'); assert.equal(g.leg.own['8D'].plays, 1); assert.deepEqual(g.leg.own['8D'].rival, { p: 1, hand: g.handNo });
  const h = mk('comp', ['8D 4H', 'KS 9C']); own(h, '8D'); applyPlay(h, 0, '8D'); assert.equal(h.players[0].score, 20, 'no royalty for your own card');
}
{ // trap costs the rival 1
  const g = mk('comp', ['KS 4H', '8D 9C']); own(g, '8D', { power: 'trap' }); applyPlay(g, 0, 'KS'); applyPlay(g, 1, '8D');
  assert.equal(g.players[1].score, 19); assert.equal(g.players[0].score, 20);
}
{ // owners can only earn so much in one hand
  const g = mk('comp', ['KS 4H', '8D 9C']); own(g, '8D'); g.leg.inc = { 0: 5 }; applyPlay(g, 0, 'KS'); applyPlay(g, 1, '8D');
  assert.equal(g.players[0].score, 21, 'capped at 6 a hand');
}
{ // show: toll, trap, steal, book, envelope trigger
  const g = mk('comp', ['KS 4H 5S 6S', '8D 9C 2H 3H']); g.phase = 'show'; g.handNo = 2;
  own(g, '8D'); own(g, '5S', { owner: 1, power: 'trap', name: 'Rusty' }); own(g, '4H', { rival: { p: 1, hand: 2 } });
  g.show = { hands: [{ p: 0, total: 3, cards: [] }, { p: 1, total: 14, cards: [] }], crib: { owner: 0 } };
  g.leg.env = [{ key: 'stairs', trig: 'zero' }, { key: 'pot', trig: 'big' }];
  legacyAfter(g);
  assert.equal(g.players[0].score, 20 + 1 - 1, 'toll +1 for 8D in a rival hand, trap -1 for 5S'); assert.equal(g.players[1].score, 20 + 0);
  assert.equal(g.leg.own['4H'].owner, 1, 'stolen'); assert.equal(g.leg.steals, 1);
  assert.equal(g.cfg.mods.pot, true, 'envelope opens on the trigger'); assert.equal(g.cfg.mods.stairs, false);
  assert.ok(g.leg.book.some((b) => /steals/.test(b.text)) && g.leg.book.some((b) => /envelope/.test(b.text)));
  const v = viewFor(g, 0).legacy; assert.ok(v.own['8D'] && v.book.length >= 2 && Array.isArray(v.sealed));
}
{ // claiming and naming, and no two cards share a name
  const g = mk('comp', ['KS 4H 5S 6S', '8D 9C 2H 3H']); g.phase = 'show'; g.handNo = 2; g.players[0].bot = false; g.players[1].bot = false;
  g.show = { hands: [{ p: 0, total: 9, cards: [] }, { p: 1, total: 2, cards: [] }], crib: { owner: 0 } };
  legacyAfter(g);
  const o = g.leg.pick.offers[0]; assert.equal(o.length, 3); assert.deepEqual(o.map((x) => x.k), ['claim', 'claim', 'sticker']); assert.deepEqual(o.slice(0, 2).map((x) => x.power), ['royalty', 'trap']);
  assert.deepEqual(g.leg.pick.offers[1].map((x) => x.k + (x.power ? ':' + x.power : '')), ['claim:jackpot', 'tear', 'tear']);
  const all = [...o, ...g.leg.pick.offers[1]].map((x) => x.card); assert.equal(new Set(all).size, all.length, 'no card offered twice in one hand');
  assert.equal(applyLegacy(g, 0, 0), null); const c = o[0]; assert.equal(g.leg.own[c.card].owner, 0); assert.equal(g.leg.own[c.card].name, c.name);
}
{ // three players: the middle player still gets a pick; jackpot pays 3
  const g = mk('comp', ['KS 4H', '8D 9C', '2S 3S']); g.phase = 'show'; g.handNo = 2; g.players.forEach((p) => { p.bot = false; });
  g.show = { hands: [{ p: 0, total: 9, cards: [] }, { p: 1, total: 5, cards: [] }, { p: 2, total: 1, cards: [] }], crib: { owner: 0 } };
  legacyAfter(g);
  assert.deepEqual(Object.keys(g.leg.pick.offers).sort(), ['0', '1', '2']); assert.equal(g.leg.pick.offers[1].every((x) => x.k === 'sticker'), true);
  const j = mk('comp', ['KS 4H', '8D 9C']); own(j, '8D', { power: 'jackpot' }); applyPlay(j, 0, 'KS'); applyPlay(j, 1, '8D'); assert.equal(j.players[0].score, 23);
}
{ // co-op: team-owned cards, ward at the show, scars curse a card
  const g = mk('coop', ['KS 4H 5S 6S', '8D 9C 2H 3H']); g.phase = 'show'; g.handNo = 1;
  own(g, '4H', { owner: -1, power: 'ward' }); own(g, '8D', { owner: -1, power: 'teamroyalty' });
  g.show = { hands: [{ p: 0, total: 3, cards: [] }, { p: 1, total: 4, cards: [] }], crib: { owner: 1 } };
  g.players.forEach((p) => { p.score = 5; });
  legacyAfter(g);
  assert.ok(g.players[0].score >= 6, 'ward adds 1'); assert.equal(g.leg.hist[0].met, false);
  assert.ok(Object.values(g.leg.own).some((o) => o.power === 'cursed'), 'a behind team curses a card');
  const h = mk('coop', ['KS 4H', '8D 9C']); own(h, '8D', { owner: -1, power: 'teamroyalty' }); applyPlay(h, 0, 'KS'); applyPlay(h, 1, '8D'); assert.equal(h.players[1].score, 21);
}
{ // trigger table is complete
  for (const k of Object.keys(LEG_TRIGGERS)) assert.ok(LEG_TRIGGERS[k].length > 5);
}
console.log('legacy ok:', done, 'fuzz games');
{ // the host can abandon a game that is still running; others cannot
  const room = newRoom('A'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Gu', bot: false, id: 'g1' }];
  room.game = newGame(cleanCfg({}), room.seats);
  assert.match(handle(room, 'g1', { t: 'lobby' }, ['h0', 'g1']), /host/); assert.ok(room.game);
  assert.equal(handle(room, 'h0', { t: 'lobby' }, ['h0', 'g1']), null); assert.equal(room.game, null);
}
