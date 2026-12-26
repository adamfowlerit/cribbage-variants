// Plays whole games against the locally running server with two "human" sockets and one bot.
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const base = process.argv[2] || 'ws://127.0.0.1:8787';
const http = base.replace('ws', 'http');
async function game(cfg, label) {
  const { code } = await (await fetch(http + '/api/new')).json();
  const mk = (id, name, create) => new Promise((res) => {
    const ws = new WebSocket(`${base}/ws?room=${code}`); const c = { ws, id, name, S: null, errs: [] };
    ws.on('open', () => { ws.send(JSON.stringify({ t: 'join', id, name, create })); });
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'error') c.errs.push(m.msg); else { c.S = m; c.on && c.on(m); } if (!c.done) { c.done = true; res(c); } });
  });
  // joining a room that does not exist is refused
  const ghost = await mk('ghost-12345678', 'Ghost', false); assert.ok(ghost.errs[0].includes('No room')); ghost.ws.close();
  const a = await mk('aaaaaaaa-1111', 'Adam', true);
  const b = await mk('bbbbbbbb-2222', 'Sam', false);
  const send = (c, o) => c.ws.send(JSON.stringify(o));
  send(b, { t: 'start' }); // non-host cannot start
  send(a, { t: 'addBot' }); send(a, { t: 'config', cfg }); send(a, { t: 'start' });
  let hands = 0;
  const act = (c) => (m) => {
    const g = m.game; if (!g) return;
    // hidden information: a view never contains another player's cards during play
    assert.ok(!('deck' in g) && !('crib' in g));
    if (g.phase !== 'pick' || g.me !== g.dealer) assert.equal(g.side, null);
    const key = g.handNo + g.phase + (g.needGift ? 'G' : '') + (g.vote ? 'v' + g.vote.round + g.vote.need : '') + (g.needDraw ? 'w' : '') + (g.peg ? g.peg.table.length + ':' + g.peg.count + ':' + g.peg.turn : '') + g.ready.length + (g.need ? 'n' : '') + (g.needPass ? 'p' : '') + (g.gamble ? 'g' : '') + (g.cut ? 'c' : '') + (g.needRps ? 'r' : '') + (g.needBid ? 'b' : '') + (g.draftTurn >= 0 ? 'd' + g.draftTurn + ':' + g.draftRow.length : '') + (g.wheelAsk ? 'w' : '') + (g.canGo ? 'go' : '');
    const open = g.hand.filter((x) => x !== '??');
    // Reaction extras are tracked on their own, so they never cause a card to be sent twice.
    if (g.critter && !g.critter.tapped && c.caught !== g.critter.id) { c.caught = g.critter.id; send(c, { t: 'catch', id: g.critter.id }); }
    if (g.snap && c === b && c.snapAt !== g.peg.table.length) { c.snapAt = g.peg.table.length; send(c, { t: 'snap' }); }
    if (g.whack && c.whacked !== g.whack.id) { c.whacked = g.whack.id; send(c, { t: 'whack', id: g.whack.id }); }
    if (g.trivia && g.trivia.can && c.answered !== g.trivia.id) { c.answered = g.trivia.id; send(c, { t: 'answer', id: g.trivia.id, val: g.trivia.options[0] }); }
    if (c.last === key) return; c.last = key;
    if (g.phase === 'auction' && g.needBid) send(c, { t: 'bid', amt: Math.min(g.maxBid, c === a ? 2 : 1) });
    else if (g.phase === 'draft' && g.draftTurn === g.me) send(c, { t: 'draft', card: g.draftRow[0] });
    else if (g.phase === 'wheel' && g.wheelAsk) send(c, { t: 'wheel', yes: true });
    else if (g.phase === 'rps' && g.needRps) send(c, { t: 'rps', v: 'rps'[g.handNo % 3] });
    else if (g.phase === 'vote' && g.vote && g.vote.need && c.voted !== g.handNo + ':' + g.vote.round) { c.voted = g.handNo + ':' + g.vote.round; c.last = null; send(c, { t: 'vote', yes: g.handNo % 2 === 0 }); }
    else if (g.phase === 'gift' && g.needGift) send(c, { t: 'gift', card: open[0] });
    else if (g.phase === 'draw' && g.needDraw) send(c, { t: 'draw', cards: c === a ? open.slice(0, 2) : [] });
    else if (g.phase === 'pass' && g.needPass) send(c, { t: 'pass', card: open[0] });
    else if (g.phase === 'cut' && g.cut) send(c, { t: 'cut', card: g.cut.options[g.handNo % 2].starter });
    else if (g.phase === 'gamble' && g.gamble) send(c, { t: 'gamble', yes: g.gamble.total < 4 });
    else if (g.phase === 'discard' && g.need) send(c, { t: 'discard', crib: open.slice(0, g.need.crib), side: g.need.side ? open[g.need.crib] : undefined, sides: open.slice(g.need.crib, g.need.crib + g.need.side) });
    else if (g.phase === 'pick' && g.side) send(c, { t: 'pick', card: g.side[0] });
    else if (g.phase === 'peg' && g.peg.turn === g.me && g.tokens && g.tokens.again && c === a) { c.last = null; send(c, { t: 'token', kind: 'again' }); }
    else if (g.phase === 'peg' && g.peg.turn === g.me && g.tokens && g.tokens.swap && c === b && g.hand.filter((x) => x !== '??').length) { c.last = null; send(c, { t: 'token', kind: 'swap', card: g.hand.filter((x) => x !== '??')[0] }); }
    else if (g.phase === 'peg' && g.peg.turn === g.me && g.tokens && g.tokens.recut && c === b) { c.last = null; send(c, { t: 'token', kind: 'recut' }); }
    else if (g.phase === 'peg' && g.peg.turn === g.me) { if (g.canGo) send(c, g.bustable.length && g.handNo % 2 ? { t: 'play', card: g.bustable[0] } : { t: 'go' }); else { assert.ok(g.playable.length > 0, 'has a playable card on own turn'); send(c, { t: 'play', card: g.playable[0] }); } }
    else if (g.phase === 'show' && g.shop && g.shop.offers.length === 3 && g.shop.offers.some((k) => g.catalog.perks[k][1] <= g.shop.coins[g.me]) && g.shop.perks[g.me].length < 4 && c.boughtHand !== g.handNo) { c.boughtHand = g.handNo; c.last = null; send(c, { t: 'buy', key: g.shop.offers.find((k) => g.catalog.perks[k][1] <= g.shop.coins[g.me]) }); }
    else if (g.phase === 'show' && !g.ready.includes(g.me)) { if (c === a) hands = g.handNo; send(c, { t: 'ready' }); }
  };
  a.on = act(a); b.on = act(b);
  if (a.S) a.on(a.S); if (b.S) b.on(b.S);
  const t0 = Date.now();
  await new Promise((res, rej) => { const h = setInterval(() => { if (a.S.game && a.S.game.over) { clearInterval(h); res(); } if (Date.now() - t0 > 240000) { clearInterval(h); console.log(JSON.stringify({ errsA: a.errs, errsB: b.errs, pending: a.S.game.pending, peg: a.S.game.peg, a: [a.S.game.hand, a.S.game.playable, a.S.game.canGo, a.last], b: [b.S.game.hand, b.S.game.playable, b.S.game.canGo, b.last] })); rej(new Error(label + ' timed out in phase ' + (a.S.game && a.S.game.phase) + ' hand ' + (a.S.game && a.S.game.handNo))); } }, 200); });
  assert.ok(b.errs.some((e) => /host/.test(e)), 'non-host start refused');
  const real = a.errs.filter((e) => e !== 'Too slow.' && e !== 'You cannot answer this one.' && e !== 'Not your turn.'); // losing a race for Snap or the gopher is not a fault
  assert.equal(real.length, 0, 'host saw no errors: ' + real.join('; '));
  // reconnect keeps the seat and state
  b.ws.close(); await new Promise((r) => setTimeout(r, 300));
  const b2 = await mk('bbbbbbbb-2222', 'Sam', false);
  assert.equal(b2.S.game.me, 1); assert.ok(b2.S.game.over);
  const g = a.S.game;
  console.log(`${label}: finished in ${hands + 1} hands, scores ${g.players.map((p) => p.name + ' ' + p.score).join(', ')}, winner ${g.winners.map((i) => g.players[i].name).join('+')}${g.sudden ? ' (sudden end)' : ''}`);
  a.ws.close(); b2.ws.close();
}
// Every game takes about half a minute. A third argument such as 8-15 plays only those games (counting from 1).
const GAMES = [
  [{ mode: 'standard', target: 61, mods: { steal: true, trump: true, royal: true, springs: true, doublecut: true } }, 'standard + steal/trump/royal/springs'],
  [{ mode: 'nine', target: 121, mods: { jokers: true, poker: true, open: true } }, 'nine-card + jokers/poker/open'],
  [{ mode: 'standard', target: 61, mods: { countdown: true, bust: true, thief: true, ghost: true, bomb: true, pass: true, roulette: true, blind: true, double: true, poison: true } }, 'standard + all ten new variants'],
  [{ mode: 'nine', target: 121, mods: { bust: true, pass: true, blind: true, double: true, poison: true, bomb: true } }, 'nine-card + bust/pass/blind/double/poison/bomb'],
  [{ mode: 'standard', target: 61, mods: { jokers: true, sevens: true, doublepairs: true, tens: true, aces: true, streak: true, finish: true, underdog: true, colours: true, blacklady: true, royals: true } }, 'standard + jokers and the third batch'],
  [{ mode: 'standard', target: 61, mods: { rps: true, snap: true, chaos: true, magic: true, doublecut: true } }, 'standard + crazy rules and double cut'],
  [{ mode: 'standard', target: 61, mods: { gopher: true, snap: true, mystery: true, chaos: true, slots: true } }, 'standard + gopher, mystery card, chaos, slots'],
  [{ mode: 'standard', target: 61, mods: { auction: true, draft: true, hotseat: true, bounty: true, clock: true, wheel: true, dice: true, whack: true, trivia: true, meteor: true } }, 'standard + fourth batch'],
  [{ mode: 'nine', target: 121, mods: { draft: true, wheel: true, whack: true, trivia: true, meteor: true, auction: true } }, 'nine-card + draft/wheel/whack/trivia/meteor/auction'],
  [{ mode: 'standard', target: 61, mods: { tokens: true, bust: true } }, 'standard + power tokens'],
  [{ mode: 'standard', target: 61, mods: { shop: true, enhance: true, levels: true, boss: true } }, 'standard + perk shop, enhanced cards, levels, bosses'],
  [{ mode: 'standard', target: 61, mods: { nineteen: true, back10: true, nullpoint: true, threeruns: true, noregrets: true, blackhole: true, rubberband: true, stinkhole: true, rockcrib: true, gopoints: true, oneeyed: true, twocuts: true } }, 'standard + published variants'],
  [{ mode: 'standard', target: 61, mods: { thirtyone: true, contemplation: true, captain: true, threecut: true } }, 'standard + cribbage 31, contemplation, captain, three cut'],
  [{ mode: 'standard', target: 61, mods: { speedcrib: true, drawcrib: true } }, 'standard + speed crib, draw cribbage'],
  [{ mode: 'standard', target: 61, mods: { drawcrib2: true } }, 'standard + double draw cribbage'],
  [{ mode: 'standard', target: 61, mods: { pairswap: true, magnet: true, jumpjack: true, hothands: true, cribraid: true } }, 'standard + pair swap/magnet/jumping jack/hot hands/crib raid'],
  [{ mode: 'standard', target: 61, mods: { cursed: true, quake: true, tornado: true, polter: true, pot: true } }, 'standard + cursed/earthquake/tornado/poltergeist/pot'],
  [{ mode: 'standard', target: 61, mods: { stairs: true, oddseven: true, handduel: true, hotsuit: true, gotax: true } }, 'standard + stairs/odds-evens/duel/hot suit/go tax'],
  [{ mode: 'standard', target: 61, mods: { superspeed: true } }, 'standard + super speed crib'],
  [{ mode: 'standard', target: 61, mods: { jokerzero: true } }, 'standard + zero jokers'],
  [{ mode: 'five', target: 61, mods: {} }, 'five-card'],
  [{ mode: 'seven', target: 61, mods: {} }, 'seven-card'],
  [{ mode: 'shotgun', target: 31, mods: {} }, 'shotgun'],
];
const [from, to] = (process.argv[3] || `1-${GAMES.length}`).split('-').map(Number);
for (const [cfg, label] of GAMES.slice(from - 1, to)) await game(cfg, label);
console.log('ws tests passed');
process.exit(0);
