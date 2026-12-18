import assert from 'node:assert/strict';
import { newGame, cleanCfg, MOD_KEYS, LEG_ENVELOPES, LEG_SCARS, nextHand, viewFor, pendingPlayers, applyLegacy, legPending, legGoal } from '../src/engine.js';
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
      for (const c of g.leg.torn) assert.ok(!all.includes(c), 'torn card ' + c + ' came back');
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
    assert.ok(o.k === 'tear' ? g.leg.torn.includes(o.card) : g.leg.stick[o.card] === o.type);
    assert.equal(handle(room, 'h0', { t: 'legacy', idx: 0 }, ['h0']), 'You have already picked.');
  }
  assert.equal(handle(room, 'h0', { t: 'ready' }, ['h0']), null);
}
console.log('legacy ok:', done, 'fuzz games');
