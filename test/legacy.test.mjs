import assert from 'node:assert/strict';
import { newGame, cleanCfg, MOD_KEYS, LEG_RULES, LEG_SCARS, LEG_POWERS, legCarry, applyGo, nextHand, viewFor, applyLegacy, legPending, legGoal, legacyAfter, applyPlay, legSuit, legScoringCards } from '../src/engine.js';
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/room.js';
assert.ok(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').includes(`const CLIENT_V = '${VERSION}';`), 'the page and the server carry the same version');
import { newRoom, handle, botStep, needsBot, settle, stateFor } from '../src/room.js';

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
  const max = Math.max(...g.players.map((p) => p.score));
  assert.deepEqual(g.winners, g.players.map((p, i) => (p.score === max ? i : -1)).filter((i) => i >= 0));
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
// ---- rules of the suit system ----
const mk = (kind, hands, so, pw) => {
  const g = newGame(cleanCfg({ legacy: { kind, laps: 2 }, mods: {} }), seats(hands.length, false));
  g.dealer = hands.length - 1; g.starter = '2C'; g.phase = 'peg'; g.poison = 0; g.gamble = null; g.limit = 31; g.event = null; g.hot = -1; g.magic = 0; g.meteor = 0; g.wheel = null; g.cribOwner = null; g.cursed = null; g.draftRow = [];
  hands.forEach((h, i) => { g.players[i].hand = h.split(' '); g.players[i].kept = h.split(' '); g.players[i].score = 20; g.players[i].blind = null; });
  g.crib = '3C 3D 6C 9S'.split(' '); g.peg = { count: 0, seq: [], table: [], turn: 0, dir: 1, passed: [], bomb: -1 };
  g.leg.suitOwner = so || { H: 0, D: 0, S: 1, C: 1 }; g.leg.pegB = {}; g.leg.inc = {}; g.leg.done = {}; g.leg.event = null; g.leg.mission = { key: 'pair', n: 0, text: 'Peg a pair' };
  g.leg.pw = pw || {}; g.leg.pick = null; g.leg.setup = true; g.leg.sig = {}; g.leg.pwUse = {}; g.leg.shield = {};
  return g;
};
{ // own suit pegging bonus: only when the play scores, at most twice a hand
  const g = mk('comp', ['5H 4H', 'TS 9C']);
  applyPlay(g, 0, '5H'); assert.equal(g.players[0].score, 20, 'no score, no bonus');
  applyPlay(g, 1, 'TS'); assert.equal(g.players[1].score, 23, 'fifteen 2 + own suit 1');
  const h = mk('comp', ['5H 4H', 'TS 9C']); h.leg.pegB = { 1: 2 }; applyPlay(h, 0, '5H'); applyPlay(h, 1, 'TS'); assert.equal(h.players[1].score, 22, 'capped');
  const r = mk('comp', ['5H 4H', 'TD 9C']); applyPlay(r, 0, '5H'); applyPlay(r, 1, 'TD'); assert.equal(r.players[1].score, 22, 'a rival suit earns no bonus');
}
{ // boost pays the suit owner when another player plays the card; recruit and wild move ownership through the suit
  const g = mk('comp', ['KS 4H', '8D 9C']); g.leg.boost['8D'] = 2;
  applyPlay(g, 0, 'KS'); applyPlay(g, 1, '8D'); assert.equal(g.players[0].score, 22);
  const o = mk('comp', ['8D 4H', 'KS 9C']); o.leg.boost['8D'] = 1; applyPlay(o, 0, '8D'); assert.equal(o.players[0].score, 20, 'your own boosted card pays nothing when you play it');
  const r = mk('comp', ['KS 4H', '8D 9C']); r.leg.boost['8D'] = 1; r.leg.conv['8D'] = 'S'; applyPlay(r, 0, 'KS'); applyPlay(r, 1, '8D');
  assert.equal(r.players[0].score, 20, 'recruited: the boost now belongs to the new suit owner'); assert.equal(legSuit(r, '8D'), 'S');
  const w = mk('comp', ['5H 4H', 'TD 9C']); w.leg.conv.TD = 'W'; w.leg.boost.TD = 1; applyPlay(w, 0, '5H'); applyPlay(w, 1, 'TD');
  assert.equal(w.players[1].score, 23, 'a wild card counts as your suit'); assert.equal(w.players[0].score, 20, 'a wild card has no owner to pay');
}
{ // mission: peg a pair earns an extra pick; the count mission too
  const g = mk('comp', ['8H 4H', '8S 9C']); applyPlay(g, 0, '8H'); applyPlay(g, 1, '8S'); assert.deepEqual(g.leg.done, { 1: true });
  const c = mk('comp', ['8H 4H', '9S 9C']); c.leg.mission = { key: 'count', n: 17, text: '' }; applyPlay(c, 0, '8H'); applyPlay(c, 1, '9S'); assert.deepEqual(c.leg.done, { 1: true });
}
{ // show: own-suit bonus is capped at 3, every player gets a pick, mission adds a second, picks change the cards for good
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); g.phase = 'show'; g.handNo = 1; g.starter = 'KH'; g.leg.done = { 1: true };
  g.show = { hands: [{ p: 0, total: 14, cards: [] }, { p: 1, total: 2, cards: [] }], crib: { owner: 1 } };
  legacyAfter(g);
  assert.equal(g.players[0].score, 23, 'four scoring own-suit cards, capped at 3'); assert.equal(g.players[1].score, 20);
  const q = g.leg.pick.q; assert.deepEqual(q[0].map((x) => x.opts.map((o) => o.k).join()), ['recruit,boost,boost']);
  assert.deepEqual(q[1].map((x) => x.opts.map((o) => o.k).join()), ['boost,wild,tear', 'recruit,boost,boost']);
  const cards = [...q[0], ...q[1]].flatMap((x) => x.opts.flatMap((o) => [o.card, o.card2].filter(Boolean))); assert.equal(new Set(cards).size, cards.length, 'no card offered twice');
  const [rec, bo] = q[0][0].opts, wi = q[1][0].opts[1]; assert.notEqual(g.leg.suitOwner[rec.card[1]], 0); assert.equal(g.leg.suitOwner[bo.card[1]], 0); assert.equal(g.leg.suitOwner[wi.card[1]], 0); assert.ok(wi.card2 && g.leg.suitOwner[wi.card2[1]] === 0 && wi.card2 !== wi.card, 'wild hits two rival cards');
  assert.equal(applyLegacy(g, 0, 9), 'That is not on offer.'); assert.equal(applyLegacy(g, 0, 0), null); assert.ok(['H', 'D'].includes(g.leg.conv[rec.card]));
  assert.equal(applyLegacy(g, 0, 0), 'You have no pick to make.');
  const v = viewFor(g, 1).legacy; assert.equal(v.pick.more, 1); assert.equal(v.pick.type, 'card'); assert.deepEqual(v.waiting, []);
  const t = q[1][0].opts[2]; assert.equal(applyLegacy(g, 1, 2), null); assert.ok(g.leg.torn.includes(t.card)); assert.deepEqual(legPending(g), [1]);
  assert.equal(applyLegacy(g, 1, 2), null); assert.deepEqual(legPending(g), []);
  { const x = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); x.phase = 'show'; x.handNo = 1; x.starter = 'KH'; x.show = { hands: [{ p: 0, total: 14, cards: [] }, { p: 1, total: 2, cards: [] }], crib: { owner: 1 } }; legacyAfter(x); const w = x.leg.pick.q[1][0].opts[1]; applyLegacy(x, 1, 1); assert.equal(x.leg.conv[w.card], 'W'); assert.equal(x.leg.conv[w.card2], 'W'); }
}
{ // end of a lap: last place overall picks 1 of 3 permanent rules, and everyone is told in a popup
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); g.phase = 'show'; g.handNo = 2; g.players[1].score = 5; g.fx = [];
  g.show = { hands: [{ p: 0, total: 6, cards: [] }, { p: 1, total: 6, cards: [] }], crib: { owner: 1 } };
  legacyAfter(g);
  const set = g.leg.pick.q[1][0]; assert.equal(set.type, 'rule'); assert.equal(set.opts.length, 3); assert.ok(!g.leg.pick.q[0].some((x) => x.type === 'rule'));
  const key = set.opts[1].key; assert.equal(applyLegacy(g, 1, 1), null);
  assert.ok(MOD_KEYS.includes(key) ? g.cfg.mods[key] : g.leg.flags[key]); assert.deepEqual(g.leg.rules.map((r) => [r.key, r.by]), [[key, 1]]);
  assert.ok(g.fx.some((f) => /changes the rules/.test(f.title))); assert.equal(viewFor(g, 0).legacy.rules[0].name, LEG_RULES[key][0]);
}
{ // rules: wild fives, home turf, loyal jacks, suit aces, trespass, tithe
  const g = mk('comp', ['5S 4H', 'TD 9C']); g.leg.flags.wildfives = true; assert.equal(legSuit(g, '5S'), 'W'); assert.equal(legSuit(g, '4S'), 'S');
  const a = mk('comp', ['AH 4H', 'TD 9C']); a.leg.flags.suitaces = true; applyPlay(a, 0, 'AH'); assert.equal(a.players[0].score, 21);
  const t = mk('comp', ['5S 4H', 'TS 9C']); t.leg.flags.trespass = true; applyPlay(t, 1 - 1, '5S'); t.peg.turn = 0; t.players[0].hand.push('TC'); applyPlay(t, 1, 'TS');
  const s2 = mk('comp', ['JH 3D 8H QD', '2S 4S 8C QC']); s2.phase = 'show'; s2.handNo = 1; s2.starter = '6H'; s2.leg.flags.loyaljacks = true; s2.leg.flags.hometurf = true; s2.leg.flags.tithe = true; s2.crib = ['3C', '9S', 'KS', '2H'];
  s2.show = { hands: [{ p: 0, total: 0, cards: [] }, { p: 1, total: 0, cards: [] }], crib: { owner: 1 } };
  legacyAfter(s2);
  assert.equal(s2.players[0].score, 20 + 1 + 1 + 2, 'own suit 1 (nobs jack) + loyal jack 1 + home turf 2'); assert.equal(s2.players[1].score, 20 + 2, 'tithe capped at 2');
}
{ // revolution: suits pass on unless the condition is met
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD', 'AC 2C 3C 9C'], { H: 0, S: 1, C: 2 }); g.phase = 'show'; g.handNo = 1; g.starter = 'KD';
  g.leg.event = { key: 'revolution', cond: 'limit', met: false };
  g.show = { hands: [{ p: 0, total: 6, cards: [] }, { p: 1, total: 4, cards: [] }, { p: 2, total: 3, cards: [] }], crib: { owner: 2 } };
  legacyAfter(g); assert.deepEqual(g.leg.suitOwner, { H: 1, S: 2, C: 0 });
  const h = mk('comp', ['5H 5D', '2S 4S']); h.phase = 'show'; h.handNo = 1; h.leg.event = { key: 'revolution', cond: 'limit', met: true };
  h.show = { hands: [{ p: 0, total: 6, cards: [] }, { p: 1, total: 4, cards: [] }], crib: { owner: 1 } }; legacyAfter(h); assert.equal(h.leg.suitOwner.H, 0);
}
{ // a human must finish every pick before readying
  const room = newRoom('H'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Bo', bot: true, id: 'b1' }];
  room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats);
  const g = room.game; let guard = 0;
  while (g.phase !== 'show' && ++guard < 5000) {
    const left = g.players.reduce((a, p) => a + p.hand.length, 0);
    if (g.phase === 'peg' && left === 1 && g.players[0].hand.length === 1) { assert.equal(applyPlay(g, 0, g.players[0].hand[0]), null); continue; } // the human plays the last card as a human
    if (g.phase === 'peg' && left === 1) { botStep(room); continue; }
    g.players[0].bot = true; botStep(room); g.players[0].bot = false;
  }
  assert.equal(g.phase, 'show'); assert.deepEqual(legPending(g), [0]);
  assert.match(handle(room, 'h0', { t: 'ready' }, ['h0']) || '', /legacy pick/);
  while (legPending(g).length) assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, ['h0']), null);
  assert.equal(handle(room, 'h0', { t: 'ready' }, ['h0']), null);
}
{ // the host can abandon a game that is still running; others cannot
  const room = newRoom('A'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Gu', bot: false, id: 'g1' }];
  room.game = newGame(cleanCfg({}), room.seats);
  assert.match(handle(room, 'g1', { t: 'lobby' }, ['h0', 'g1']), /host/); assert.ok(room.game);
  assert.equal(handle(room, 'h0', { t: 'lobby' }, ['h0', 'g1']), null); assert.equal(room.game, null);
}

// ---- suit powers and signature cards ----
{ // setup: two players choose a power suit, then name a signature card of it; discards wait for that
  const room = newRoom('S'); room.seats = [{ name: 'Hu', bot: false, id: 'h0' }, { name: 'Bo', bot: true, id: 'b1' }];
  room.cfg = cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }); room.game = newGame(room.cfg, room.seats);
  const g = room.game, con = ['h0'];
  assert.deepEqual(legPending(g), [0]); assert.equal(Object.keys(g.leg.pw).length, 1, 'the bot has chosen'); assert.equal(Object.keys(g.leg.sig).length, 1);
  assert.match(handle(room, 'h0', { t: 'discard', crib: g.players[0].hand.slice(0, 2) }, con), /Legacy choices first/);
  let v = viewFor(g, 0).legacy.pick; assert.equal(v.type, 'power'); assert.equal(v.opts.length, 2);
  const su = v.opts[1].suit; assert.equal(handle(room, 'h0', { t: 'legacy', idx: 1 }, con), null); assert.equal(g.leg.pw[su], 1);
  v = viewFor(g, 0).legacy.pick; assert.equal(v.type, 'sig'); assert.equal(v.opts.length, 3); assert.ok(v.opts.every((o) => o.card[1] === su));
  assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0, name: '  <b>Old Faithful</b> the very long name here ' }, con), null);
  const sg = g.leg.sig[v.opts[0].card]; assert.ok(sg && sg.name.length <= 20 && !/[<>]/.test(sg.name)); assert.deepEqual(legPending(g), []);
  assert.equal(viewFor(g, 1).legacy.powers.length, 2); assert.equal(Object.keys(viewFor(g, 1).legacy.sig).length, 2);
}
{ const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(3)); assert.equal(Object.keys(g.leg.pw).length, 3); assert.equal(Object.keys(g.leg.sig).length, 3); }
{ // Thieves steal from the leader on a pair; Guardians block it
  const g = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2 }); applyPlay(g, 0, '8H'); applyPlay(g, 1, '8S');
  assert.equal(g.players[0].score, 18); assert.equal(g.players[1].score, 20 + 2 + 2 + 1, 'pair 2 + stolen 2 + own suit 1');
  const h = mk('comp', ['8H 4H', '8S 9C'], null, { S: 2, H: 1 }); applyPlay(h, 0, '8H'); applyPlay(h, 1, '8S');
  assert.equal(h.players[0].score, 19, 'one point blocked'); assert.equal(h.players[1].score, 20 + 2 + 1 + 1);
  const c = mk('coop', ['8H 4H', '8S 9C'], null, { S: 3 }); applyPlay(c, 0, '8H'); applyPlay(c, 1, '8S'); assert.equal(c.players[0].score, 20); assert.equal(c.players[1].score, 20 + 2 + 3 + 1);
}
{ // Merchants: fifteen made with a diamond; Saboteurs: next player says go after a club
  const g = mk('comp', ['5D 4H', 'TS 9C'], null, { D: 2 }); applyPlay(g, 1 - 1, '5D'); g.peg.turn = 1; applyPlay(g, 1, 'TS'); assert.equal(g.players[1].score, 23, 'the rival made the fifteen with a spade: no Merchants');
  const m = mk('comp', ['TH 4H', '5S 9C'], { S: 0, C: 0, H: 1, D: 1 }, { D: 2 }); m.players[1].hand = ['5D', '9C']; applyPlay(m, 0, 'TH'); applyPlay(m, 1, '5D'); assert.equal(m.players[1].score, 20 + 2 + 2 + 1, 'fifteen 2 + Merchants 2 + own suit 1');
  const s = mk('comp', ['KH 9D', 'KC QS'], null, { C: 2 }); s.peg.count = 12; s.peg.turn = 1; s.players[0].hand = ['KH']; s.players[1].hand = ['KC', 'QS'];
  applyPlay(s, 1, 'KC'); assert.equal(s.players[1].score, 20 + 2 + 1, 'Saboteurs 2 when the next player has to say go, then 1 for the go');
}
{ // show: Guardians with two hearts, Merchants per fifteen with a diamond (capped at level + 1)
  const g = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD'], null, { H: 2, D: 1 }); g.phase = 'show'; g.handNo = 1; g.starter = 'KS';
  g.show = { hands: [{ p: 0, total: 14, cards: [] }, { p: 1, total: 2, cards: [] }], crib: { owner: 1 } }; legacyAfter(g);
  assert.equal(g.players[0].score, 20 + 3 + 2 + 2, 'own suit 3 + Guardians 2 + Merchants capped at 2');
  assert.deepEqual(g.leg.pick.q[0][0].opts.map((o) => o.k), ['recruit', 'train', 'boost']);
  const tr = g.leg.pick.q[0][0].opts[1]; assert.equal(applyLegacy(g, 0, 1), null); assert.equal(g.leg.pw[tr.suit], tr.suit === 'H' ? 3 : 2);
}
{ // signature card: 5 once a game for the owner of its suit, protected from wild, recruit and tear
  const g = mk('comp', ['7H 4H', 'TS 9C']); g.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 0 }; g.fx = [];
  applyPlay(g, 0, '7H'); assert.equal(g.players[0].score, 25); assert.ok(g.fx.some((f) => /Old Faithful/.test(f.title)));
  const h = mk('comp', ['7H 4H', 'TS 9C']); h.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 1 }; applyPlay(h, 0, '7H'); assert.equal(h.players[0].score, 20, 'already used this game');
  const r = mk('comp', ['TS 4H', '7H 9C']); r.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: 0 }; applyPlay(r, 0, 'TS'); applyPlay(r, 1, '7H'); assert.equal(r.players[1].score, 20, 'a rival gets nothing from it');
  for (let k = 0; k < 40; k++) { const x = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD']); for (const c of ['AH', '2H', '3H', '4H', '6H', '7H', '8H', '9H', 'TH', 'JH', 'QH', 'KH', '5H']) x.leg.sig[c] = { name: 'n', by: 'b', used: 0 };
    x.phase = 'show'; x.handNo = 1; x.show = { hands: [{ p: 0, total: 1, cards: [] }, { p: 1, total: 9, cards: [] }], crib: { owner: 1 } }; legacyAfter(x);
    for (const set of x.leg.pick.q[1]) for (const o of set.opts) if (['wild', 'tear', 'recruit'].includes(o.k)) { assert.notEqual(o.card[1], 'H'); if (o.card2) assert.notEqual(o.card2[1], 'H'); } }
}

// ---- sealed boxes, bounty, reveal ----
{ // boxes: five per campaign, contents hidden until open; each kind of content works
  const camp = { game: 2, games: 5, wins: [1, 0], points: [60, 50], teamWins: 0 };
  const g = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2), { camp });
  assert.equal(g.leg.boxes.length, 5); assert.equal(g.leg.boxes[4].cond, 'finale'); assert.equal(new Set(g.leg.boxes.map((b) => b.item)).size, 5);
  const v = viewFor(g, 0).legacy.boxes; assert.ok(v.every((b) => b.cond.length > 5 && !b.open && !('name' in b) && !('desc' in b)), 'contents stay secret');
  assert.equal(viewFor(g, 0).legacy.leader, 0);
  const one = newGame(cleanCfg({ legacy: { kind: 'comp', laps: 2 }, mods: {} }), seats(2)); assert.equal(one.leg.boxes, null, 'a one-off game has no boxes');
  for (const item of ['jokers', 'vault', 'second', 'mastery', 'heirloom', 'cache']) {
    const x = mk('comp', ['5H 5D TH JD', '2S 4S 8C QD'], null, { H: 1, S: 3 }); x.leg.camp = { ...camp }; x.fx = [];
    x.leg.boxes = [{ cond: 'level3', item: item === 'cache' ? 'vault' : item, open: 0 }]; if (item === 'cache') x.cfg.mods.pot = true;
    x.phase = 'show'; x.handNo = 1; x.starter = 'KS'; x.players.forEach((p) => { p.bot = true; });
    x.show = { hands: [{ p: 0, total: 14, cards: [] }, { p: 1, total: 2, cards: [] }], crib: { owner: 1 } }; legacyAfter(x);
    const b = x.leg.boxes[0]; assert.equal(b.open, 2); assert.equal(b.item, item); assert.ok(x.fx.some((f) => f.icon === 'box'));
    if (item === 'jokers') assert.ok(x.cfg.mods.jokers); if (item === 'vault') assert.ok(x.cfg.mods.pot);
    if (item === 'second') assert.equal(Object.keys(x.leg.sig).length, 2);
    if (item === 'mastery') { assert.equal(x.leg.maxLvl, 4); assert.ok(x.leg.pw.S === 4 && x.leg.pw.H >= 2); }
    if (item === 'heirloom') assert.equal(x.leg.heir, 1);
    const vb = viewFor(x, 0).legacy.boxes[0]; assert.ok(vb.open && vb.name && vb.desc);
  }
}
{ // heirloom: the signature card works once a hand
  const g = mk('comp', ['7H 4H', 'TS 9C']); g.leg.camp = { game: 3, games: 5, wins: [0, 2], points: [1, 2], teamWins: 0 }; g.leg.heir = 0; g.handNo = 2; g.leg.sig['7H'] = { name: 'Old Faithful', by: 'B0', used: '3:1' };
  applyPlay(g, 0, '7H'); assert.equal(g.players[0].score, 25); assert.equal(g.leg.sig['7H'].used, '3:2');
}
{ // bounty: beating the campaign leader's hand pays 2; one reveal lists every change once all picks are in
  const g = mk('comp', ['2H 4D 8H QD', '2S 4S 8C QC']); g.leg.camp = { game: 2, games: 5, wins: [1, 0], points: [60, 50], teamWins: 0 }; g.phase = 'show'; g.handNo = 1; g.starter = 'KS'; g.fx = [];
  g.show = { hands: [{ p: 0, total: 4, cards: [] }, { p: 1, total: 9, cards: [] }], crib: { owner: 1 } }; legacyAfter(g);
  assert.equal(g.players[1].score, 22, 'bounty'); assert.equal(g.players[0].score, 20);
  assert.ok(!g.fx.some((f) => f.title === 'Changed for good'), 'no reveal while picks are open');
  applyLegacy(g, 0, 0); assert.ok(!g.fx.some((f) => f.title === 'Changed for good')); applyLegacy(g, 1, 0);
  const rv = g.fx.filter((f) => f.title === 'Changed for good'); assert.equal(rv.length, 1); assert.equal(rv[0].text.split('\n').length, 2); assert.deepEqual(g.leg.changes, []);
}

// ---- saved campaign: five games on one table, everything changed for good carries over ----
for (const kind of ['comp', 'coop']) {
  const room = newRoom('CAMP'); const con = ['h0'];
  assert.equal(handle(room, 'h0', { t: 'join', id: 'h0', name: 'Adam' }, con), null);
  assert.equal(handle(room, 'h0', { t: 'addBot' }, con), null); assert.equal(handle(room, 'h0', { t: 'addBot' }, con), null);
  assert.equal(handle(room, 'h0', { t: 'config', cfg: { legacy: { kind, laps: 2 }, mods: {} } }, con), null);
  let prev = null;
  for (let gm = 1; gm <= 5; gm++) {
    assert.equal(handle(room, 'h0', { t: 'start' }, con), null);
    const g = room.game; assert.deepEqual([g.leg.camp.game, g.leg.camp.games], [gm, 5]);
    if (prev) { // the deck and rules come back exactly as the last game left them
      assert.deepEqual(g.leg.suitOwner, prev.suitOwner); assert.deepEqual(g.leg.conv, prev.conv); assert.deepEqual(g.leg.boost, prev.boost); assert.deepEqual(g.leg.torn, prev.torn);
      for (const su of Object.keys(prev.pw)) assert.ok(g.leg.pw[su] >= prev.pw[su], 'powers carry over'); for (const c of Object.keys(prev.sig)) assert.ok(g.leg.sig[c], 'signature cards carry over');
      assert.deepEqual(g.leg.boxes.map((x) => x.cond), prev.boxes.map((x) => x.cond)); prev.boxes.forEach((x, i) => { if (x.open) assert.deepEqual(g.leg.boxes[i], x, 'an open box stays as it was'); });
      assert.ok(legPending(g).every((i) => g.leg.pick.q[i].every((set) => set.title.startsWith('The '))), 'the opening choices only happen once');
      while (legPending(g).length) handle(room, 'h0', { t: 'legacy', idx: 0 }, con);
      assert.deepEqual(g.leg.rules, prev.rules); for (const r of prev.rules) assert.ok(MOD_KEYS.includes(r.key) ? g.cfg.mods[r.key] : g.leg.flags[r.key]);
      assert.equal(g.leg.rules.length, gm - 1, 'one rule change after each game but the last'); assert.ok(g.leg.book.length >= prev.book.length);
    }
    let guard = 0;
    while (!g.over && ++guard < 60000) { g.players[0].bot = true; if (needsBot(room)) botStep(room); else if (g.phase === 'show') { handle(room, 'h0', { t: 'ready' }, con); settle(room, con); } g.players[0].bot = false; }
    assert.ok(g.over); settle(room, con); settle(room, con);
    assert.equal(room.camp.played, gm, 'recorded exactly once'); prev = room.camp.carry;
    assert.equal(stateFor(room, 'h0', con, 0).camp.results.length, gm);
    // a different device takes the seat back by name while the first one is away
    if (gm === 2) { assert.equal(handle(room, 'zz999999', { t: 'join', id: 'zz999999', name: 'adam' }, []), null); assert.equal(room.seats[0].id, 'zz999999'); room.seats[0].id = 'h0'; assert.match(handle(room, 'yy888888', { t: 'join', id: 'yy888888', name: 'Eve' }, con) || 'spectator', /campaign|spectator/); }
    assert.equal(handle(room, 'h0', { t: 'lobby' }, con), null);
    if (gm < 5) { assert.match(handle(room, 'h0', { t: 'addBot' }, con), /campaign is in progress/); handle(room, 'h0', { t: 'config', cfg: { legacy: { kind: 'off', laps: 2 }, mods: {} } }, con); assert.equal(room.cfg.legacy.kind, kind, 'kind is locked'); }
  }
  const c = room.camp; assert.ok(c.done); assert.equal(c.results.length, 5); assert.equal(c.carry.rules.length, 4);
  assert.equal(c.carry.boxes.length, 5); assert.ok(c.carry.boxes.find((b) => b.cond === 'finale').open === 5, 'the last box opens in the finale');
  { const last = c.results[4], sum = kind === 'comp' ? c.wins.reduce((a, b) => a + b, 0) : c.teamWins, plain = c.results.reduce((a, r) => a + (kind === 'comp' ? r.winners.length : r.winners.length ? 1 : 0), 0); assert.equal(sum, plain + (kind === 'comp' ? last.winners.length : last.winners.length ? 1 : 0), 'the finale counts double'); }
  if (kind === 'comp') { assert.ok(c.wins.reduce((a, b) => a + b, 0) >= 5); assert.ok(c.champs.length >= 1); const w = Math.max(...c.wins); assert.ok(c.champs.every((i) => c.wins[i] === w)); }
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
  assert.equal(carry.boxes.find((b) => b.cond === 'finale').open, 5); opened += carry.boxes.filter((b) => b.open).length; camps++;
  for (const l of Object.values(carry.pw)) assert.ok(l >= 1 && l <= carry.maxLvl);
}
console.log('boxes opened per campaign:', (opened / camps).toFixed(1), 'of 5');
console.log('legacy ok:', done, 'fuzz games; co-op bot wins', coopWins, 'of 60');
