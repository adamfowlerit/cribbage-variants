// Room logic: lobby, seats, options, and routing player actions to the engine.
import { applyShop, newGame, cleanCfg, defaultCfg, applyDiscard, applyPick, applyPlay, applyPass, applyGo, applyGamble, applyVote, applyDraw, applyGift, applyCatch, tickCritter, applyBid, applyDraft, applyWheel, applyWhack, applyAnswer, applyTimeout, applyToken, applyBuy, applyLegacy, legPending, legCarry, legEpilogue, legCampView, applyFlip, useGame, applyLegBid, applyRedraw, applyStarter, legBotAct, botBid, botDraft, botWheel, applyRps, applySnap, applyCut, botCut, nextHand, viewFor, pendingPlayers, botDiscard, botPick, botPlay, botPass, botGamble, legCampCol, legColGame, legPlaces } from './engine.js';

const BOT_NAMES = ['Bot Ada', 'Bot Bix', 'Bot Cy'];

export function newRoom(code) {
  return { code, seats: [], cfg: defaultCfg(), game: null };
}

const seatOf = (room, pid) => room.seats.findIndex((x) => x.id === pid);

// The host is the first connected human in seat order.
export function hostId(room, connected) {
  const h = room.seats.find((x) => !x.bot && connected.includes(x.id));
  return h ? h.id : null;
}

function cleanName(n) {
  n = String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return n || 'Player';
}

// Returns an error string for the sender, or null.
const GAME_ACTIONS = ['vote', 'draw', 'gift', 'discard', 'pick', 'play', 'pass', 'go', 'gamble', 'cut', 'rps', 'snap', 'bid', 'draft', 'wheel'];
// Competitive campaigns from before chapters cannot carry on under the new rules, so they end here.
export function migrate(room) {
  const oldGame = room.game && room.game.leg && room.game.leg.kind === 'comp' && !room.game.leg.plan, c = room.camp;
  if (!oldGame && !(c && c.kind === 'comp' && !c.done && c.carry && !c.carry.plan)) return;
  if (oldGame) room.game = null;
  room.camp = null; room.note = 'Legacy now opens in chapters, so the campaign saved at this table has ended.';
}
export function handle(room, pid, msg, connected) {
  migrate(room);
  useGame(room.game);
  const err = handleInner(room, pid, msg, connected);
  campRecord(room);
  // A successful game action may make the gopher appear, or run down its time.
  if (!err && room.game && GAME_ACTIONS.includes(msg.t)) tickCritter(room.game);
  return err;
}
function handleInner(room, pid, msg, connected) {
  const g = room.game, i = seatOf(room, pid), isHost = hostId(room, connected) === pid;
  if (g && i >= 0 && g.phase !== 'show' && GAME_ACTIONS.includes(msg.t) && legPending(g).includes(i)) return 'Make your Legacy choices first.';
  if (g && i >= 0 && GAME_ACTIONS.includes(msg.t) && (g.phase === 'legauc' || g.phase === 'legstart' || g.phase === 'collapse')) return g.phase === 'collapse' ? 'The Collapse comes first.' : g.phase === 'legauc' ? 'The redraw auction comes first.' : 'The dealer is deciding about the starter.';
  switch (msg.t) {
    case 'join': {
      const name = cleanName(msg.name);
      if (i >= 0) {
        room.seats[i].name = name;
        if (g && !room.seats[i].bot) g.players[i].name = name;
        return null;
      }
      // Coming back on another device: the same name takes back a seat nobody is sitting in.
      const back = g || campStarted(room) ? room.seats.findIndex((x) => !x.bot && x.name.toLowerCase() === name.toLowerCase() && !connected.includes(x.id)) : -1;
      if (back >= 0) { room.seats[back].id = pid; return null; }
      if (g) return null; // spectator
      if (campStarted(room)) return 'A campaign is in progress at this table. Join with the same name as before to take your seat back.';
      if (room.seats.length >= 4) return 'The table is full (4 seats).';
      room.seats.push({ id: pid, name, bot: false });
      return null;
    }
    case 'config':
      if (!isHost || g) return 'Only the host can change options before the game starts.';
      room.cfg = cleanCfg(msg.cfg);
      if (campStarted(room) && room.cfg.legacy.kind !== 'off') room.cfg.legacy.kind = room.camp.kind; // locked while a campaign is running, though the table can still play an ordinary game
      return null;
    case 'addBot': {
      if (!isHost || g) return 'Only the host can add bots before the game starts.';
      if (campStarted(room)) return 'A campaign is in progress. Abandon it first to change the seats.';
      if (room.seats.length >= 4) return 'The table is full (4 seats).';
      const used = room.seats.map((x) => x.name);
      const name = BOT_NAMES.find((b) => !used.includes(b)) || 'Bot';
      room.seats.push({ id: 'bot-' + name, name, bot: true });
      return null;
    }
    case 'removeSeat': {
      if (!isHost || g) return 'Only the host can remove seats before the game starts.';
      if (campStarted(room)) return 'A campaign is in progress. Abandon it first to change the seats.';
      const k = msg.seat | 0;
      if (!room.seats[k] || room.seats[k].id === pid) return 'Cannot remove that seat.';
      room.seats.splice(k, 1);
      return null;
    }
    case 'leave':
      if (g || i < 0) return null;
      room.seats.splice(i, 1);
      return null;
    case 'start':
      if (!isHost || g) return 'Only the host can start the game.';
      if (room.seats.length < 2) return 'You need at least 2 seats. Add a bot or invite a player.';
      room.cfg = cleanCfg(room.cfg);
      room.note = null;
      if (room.cfg.legacy.kind !== 'off') {
        // A Legacy game is one game of a saved campaign. The table code is the campaign code.
        const n = room.seats.length;
        if (!campActive(room) || room.camp.n !== n) room.camp = { kind: room.cfg.legacy.kind, n, games: CAMP_GAMES, played: 0, wins: Array(n).fill(0), score: Array(n).fill(0), points: Array(n).fill(0), teamWins: 0, results: [], carry: null, done: false, champs: [], col: true }; // col: this campaign has the Collapse
        const c = room.camp;
        room.cfg.legacy.kind = c.kind;
        campTally(c);
        // With two players the Collapse also halves the leader's lead, so either of the double games can decide the campaign.
        if (c.col && n === 2 && c.kind === 'comp' && !c.halved && c.played + 1 === legColGame(c) && c.score[0] !== c.score[1]) { const p = c.score[0] > c.score[1] ? 0 : 1, from = c.score[p], cut = Math.ceil((from - c.score[1 - p]) / 2); c.halved = { p, from, to: from - cut, cut, game: c.played + 1 }; campTally(c); }
        room.game = newGame(room.cfg, room.seats, { ...(c.carry || {}), camp: { game: c.played + 1, games: c.games, wins: c.wins.slice(), score: c.score.slice(), points: c.points.slice(), teamWins: c.teamWins, prev: c.results.length ? c.results[c.results.length - 1] : null, col: !!c.col, halved: c.halved || null } });
      } else room.game = newGame(room.cfg, room.seats);
      return null;
    case 'campReset':
      if (!isHost || g) return 'Only the host can abandon the campaign, from the lobby.';
      room.camp = null;
      return null;
    case 'discard':
      if (!g || i < 0) return 'You are not in this game.';
      return applyDiscard(g, i, msg.crib, msg.side, msg.sides);
    case 'pass':
      if (!g || i < 0) return 'You are not in this game.';
      return applyPass(g, i, msg.card);
    case 'go':
      if (!g || i < 0) return 'You are not in this game.';
      return applyGo(g, i);
    case 'legacy':
      if (!g || i < 0) return 'You are not in this game.';
      if ('flip' in msg) return applyFlip(g, i);
      if ('bid' in msg) return applyLegBid(g, i, msg.bid);
      if ('redraw' in msg) return applyRedraw(g, i, msg.redraw);
      if ('buy' in msg || 'shopDone' in msg) return applyShop(g, i, msg);
      if ('starter' in msg) return applyStarter(g, i, !!msg.starter);
      return applyLegacy(g, i, msg.idx, false, msg.drop);
    case 'buy':
      if (!g || i < 0) return 'You are not in this game.';
      return applyBuy(g, i, msg.key);
    case 'token':
      if (!g || i < 0) return 'You are not in this game.';
      return applyToken(g, i, msg.kind, msg.card);
    case 'bid':
      if (!g || i < 0) return 'You are not in this game.';
      return applyBid(g, i, msg.amt);
    case 'draft':
      if (!g || i < 0) return 'You are not in this game.';
      return applyDraft(g, i, msg.card);
    case 'wheel':
      if (!g || i < 0) return 'You are not in this game.';
      return applyWheel(g, i, msg.yes);
    case 'whack':
      if (!g || i < 0) return 'You are not in this game.';
      return applyWhack(g, i, msg.id);
    case 'answer':
      if (!g || i < 0) return 'You are not in this game.';
      return applyAnswer(g, i, msg.id, msg.val);
    case 'catch':
      if (!g || i < 0) return 'You are not in this game.';
      return applyCatch(g, i, msg.id);
    case 'rps':
      if (!g || i < 0) return 'You are not in this game.';
      return applyRps(g, i, msg.v);
    case 'snap':
      if (!g || i < 0) return 'You are not in this game.';
      return applySnap(g, i);
    case 'cut':
      if (!g || i < 0) return 'You are not in this game.';
      return applyCut(g, i, msg.card);
    case 'draw':
      if (!g || i < 0) return 'You are not in this game.';
      return applyDraw(g, i, msg.cards);
    case 'gift':
      if (!g || i < 0) return 'You are not in this game.';
      return applyGift(g, i, msg.card);
    case 'vote':
      if (!g || i < 0) return 'You are not in this game.';
      return applyVote(g, i, msg.yes);
    case 'gamble':
      if (!g || i < 0) return 'You are not in this game.';
      return applyGamble(g, i, msg.yes);
    case 'pick':
      if (!g || i < 0) return 'You are not in this game.';
      return applyPick(g, i, msg.card);
    case 'play':
      if (!g || i < 0) return 'You are not in this game.';
      return applyPlay(g, i, msg.card);
    case 'ready':
      if (!g || i < 0 || g.phase !== 'show') return null;
      if (legPending(g).includes(i)) return 'Make your legacy pick first.';
      if (!g.ready.includes(i)) g.ready.push(i);
      return null;
    case 'botify': {
      if (!isHost || !g) return 'Only the host can do that during a game.';
      const k = msg.seat | 0, st = room.seats[k];
      if (!st || st.bot) return 'Cannot do that.';
      if (connected.includes(st.id)) return 'That player is still connected.';
      st.bot = true; g.players[k].bot = true; g.players[k].name += ' (bot)';
      return null;
    }
    case 'lobby':
      if (!isHost || !g) return 'Only the host can abandon the game.';
      room.game = null;
      return null;
    default:
      return 'Unknown message.';
  }
}

// Advance things that do not need a human: next hand once everyone is ready.
// Bumped with every release. The page carries the same value and offers a reload when the two differ,
// so a tab left open never runs old screens against new rules.
export const VERSION = '2027-01-01c';
const CAMP_GAMES = 5;
const campActive = (room) => !!(room.camp && !room.camp.done);
const campStarted = (room) => campActive(room) && room.camp.played > 0;
// A finished Legacy game is written into the campaign once: the result, and everything changed for good.
// A campaign's standings, worked out again from its results. Competitive: every game pays by place (as many points as there are
// players for first, one fewer for each place down), and a game after the Collapse, or the finale, pays double. Wins are counted too.
export function campTally(c) {
  const n = c.n, worth = (r, k) => r.worth || (k + 1 >= c.games || (c.double && k + 1 >= c.double) ? 2 : 1);
  c.wins = Array(n).fill(0); c.score = Array(n).fill(0); c.teamWins = 0;
  const cut = (k) => { const h = c.halved; if (!h || c.kind !== 'comp' || n !== 2 || (h.game || 4) !== k + 1) return; const d = h.cut != null ? h.cut : Math.ceil((c.score[h.p] - c.score[1 - h.p]) / 2); c.score[h.p] -= Math.max(0, d); };
  c.results.forEach((r, k) => {
    cut(k);
    if (c.kind === 'coop') { if (r.winners.length) c.teamWins += worth(r, k); return; }
    const pl = r.places || legPlaces(r.scores, r.winners, null);
    for (let i = 0; i < n; i++) c.score[i] += (n - pl[i]) * worth(r, k);
    for (const w of r.winners) c.wins[w]++;
  });
  cut(c.results.length);
}
export function campRecord(room) {
  const g = room.game, c = room.camp;
  if (!g || !g.over || !g.leg || !c || g.campRec || !g.leg.camp) return;
  g.campRec = true;
  c.played++;
  g.players.forEach((p, i) => { c.points[i] += p.score; });
  const worth = c.played >= c.games || g.leg.colDone ? 2 : 1; // the finale counts double, and so does every game after the Collapse
  c.double = c.double || (g.leg.colDone ? c.played : 0); // the first game that counted double
  c.results.push({ game: c.played, scores: g.players.map((p) => p.score), winners: g.winners.slice(), worth, ...(g.places ? { places: g.places.slice() } : {}) });
  campTally(c);
  c.carry = legCarry(g);
  if (c.played >= c.games) {
    c.done = true; c.epi = legEpilogue(g);
    if (c.kind === 'coop') c.champs = c.teamWins >= (c.col ? 4 : 3) ? g.players.map((_, i) => i) : []; // more than half of what the games were worth
    else { const key = (i) => c.score[i] * 100000 + c.points[i], best = Math.max(...g.players.map((_, i) => key(i))); c.champs = g.players.map((_, i) => i).filter((i) => key(i) === best); }
    const text = c.kind === 'coop' ? `The campaign is over: the team won ${c.teamWins} of ${c.games} games and ${c.champs.length ? 'wins' : 'loses'} the campaign.` : `The campaign is over: ${c.champs.map((i) => g.players[i].name).join(' and ')} win${c.champs.length > 1 ? '' : 's'} it with ${c.score[c.champs[0]]} placing points.`;
    c.carry.book.push({ game: c.played, hand: g.handNo, text });
  }
}

export function settle(room, connected) {
  useGame(room.game);
  campRecord(room);
  const g = room.game;
  if (!g || g.phase !== 'show') return;
  const humans = room.seats.map((x, i) => (!x.bot && connected.includes(x.id) ? i : -1)).filter((i) => i >= 0);
  if (humans.length && humans.every((i) => g.ready.includes(i))) { nextHand(g); campRecord(room); }
}

export function needsBot(room) {
  useGame(room.game);
  const g = room.game;
  if (!g || g.over) return false;
  return pendingPlayers(g).some((i) => g.players[i].bot);
}

// Perform one bot step. Returns true if something happened.
export function botStep(room) {
  useGame(room.game);
  const g = room.game;
  if (!needsBot(room)) return false;
  const phase = g.phase;
  if (g.leg) { const stuck = pendingPlayers(g).find((i) => g.players[i].bot && (phase === 'legauc' || phase === 'legstart' || (phase === 'show' && legPending(g).includes(i)))); if (stuck != null) return legBotAct(g, stuck); }
  // Bots go for the gopher too: each one that has not tapped the golden gopher has an even chance per step.
  if (g.critter) {
    const id = g.critter.id, gold = g.critter.kind === 'gold';
    g.players.forEach((p, i) => { if (p.bot && g.critter && g.critter.id === id && Math.random() < (gold ? 0.5 : 0.2)) applyCatch(g, i, id); });
    if (g.over) return true;
  }
  // Bots also whack the pop-up card and answer trivia now and then.
  const bots = g.players.map((p, i) => (p.bot ? i : -1)).filter((i) => i >= 0);
  if (g.whack && Math.random() < 0.25) applyWhack(g, bots[0], g.whack.id);
  if (g.trivia) for (const i of bots) {
    const t = g.trivia;
    if (!t || i === t.asker || t.wrong.includes(i) || Math.random() > 0.25) continue;
    const wrongs = t.options.filter((v) => v !== t.answer);
    applyAnswer(g, i, t.id, Math.random() < 0.6 ? t.answer : wrongs[Math.floor(Math.random() * wrongs.length)]);
    if (g.over) return true;
  }
  // Bots sometimes win the snap.
  if (phase === 'peg' && g.snap && Math.random() < 0.4) { applySnap(g, g.players.findIndex((p) => p.bot)); if (g.over) return true; }
  for (const i of pendingPlayers(g)) {
    if (!g.players[i].bot || g.phase !== phase) continue;
    if (phase === 'auction') applyBid(g, i, botBid(g, i));
    else if (phase === 'draft') applyDraft(g, i, botDraft(g, i));
    else if (phase === 'wheel') applyWheel(g, i, botWheel(g, i));
    else if (phase === 'rps') applyRps(g, i, 'rps'[Math.floor(Math.random() * 3)]);
    else if (phase === 'pass') applyPass(g, i, botPass(g, i));
    else if (phase === 'discard') { const d = botDiscard(g, i); applyDiscard(g, i, d.crib, d.side, d.sides); }
    else if (phase === 'pick') applyPick(g, i, botPick(g, i));
    else if (phase === 'gamble') applyGamble(g, i, botGamble(g, i));
    else if (phase === 'cut') applyCut(g, i, botCut(g, i));
    else if (phase === 'draw') applyDraw(g, i, []);
    else if (phase === 'gift') { const h = g.players[i].hand.filter((c) => c !== g.players[i].blind); applyGift(g, i, h[Math.floor(Math.random() * h.length)]); }
    else if (phase === 'vote') applyVote(g, i, Math.random() < 0.7);
    else if (phase === 'peg') { const c = botPlay(g, i); if (c) applyPlay(g, i, c); else applyGo(g, i); }
  }
  tickCritter(g);
  return true;
}

// Countdown Clock: ten seconds for a human to play a card in pegging.
const CLOCK_MS = 10000;
function clockKey(room) {
  const g = room.game;
  if (!g || g.over || g.phase !== 'peg' || !g.cfg.mods.clock || g.players[g.peg.turn].bot) return null;
  return [g.handNo, g.peg.table.length, g.peg.turn, g.peg.passed.length, g.peg.count].join(':');
}
// Start (or keep) the clock for the current turn. Returns when it runs out, or null if no clock is running.
export function armClock(room, now) {
  const k = clockKey(room);
  if (!k) { room.clock = null; return null; }
  if (!room.clock || room.clock.key !== k) room.clock = { key: k, due: now + CLOCK_MS };
  return room.clock.due;
}
export function fireClock(room, now) {
  useGame(room.game);
  const k = clockKey(room);
  if (!k || !room.clock || room.clock.key !== k || now < room.clock.due) return false;
  applyTimeout(room.game);
  tickCritter(room.game);
  return true;
}

function campOld(room) { if (room.camp && !room.camp.score) campTally(room.camp); }
export function stateFor(room, pid, connected, now) {
  useGame(room.game); campOld(room);
  const i = seatOf(room, pid);
  return {
    t: 'state', you: pid, code: room.code, host: hostId(room, connected), cfg: room.cfg,
    seats: room.seats.map((x) => ({ name: x.name, bot: x.bot, you: x.id === pid, on: x.bot || connected.includes(x.id) })),
    v: VERSION, note: room.note || null,
    game: room.game ? viewFor(room.game, i) : null,
    camp: room.camp ? { kind: room.camp.kind, n: room.camp.n, games: room.camp.games, played: room.camp.played, wins: room.camp.wins, score: room.camp.score || room.camp.wins, points: room.camp.points, teamWins: room.camp.teamWins, results: room.camp.results, epi: room.camp.epi || null, done: room.camp.done, champs: room.camp.champs, ...(room.camp.kind === 'comp' ? legCampView(room.camp.carry, room.camp.n) : {}), collapse: legCampCol(room.camp.carry, room.camp), double: room.camp.double || 0, need: room.camp.col ? 4 : 3, halved: room.camp.halved || null } : null,
    clockMs: room.clock && now ? Math.max(0, room.clock.due - now) : null,
  };
}
