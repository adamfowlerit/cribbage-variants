// Room logic: lobby, seats, options, and routing player actions to the engine.
import { newGame, cleanCfg, defaultCfg, applyDiscard, applyPick, applyPlay, applyPass, applyGo, applyGamble, applyCatch, tickCritter, applyRps, applySnap, applyCut, botCut, nextHand, viewFor, pendingPlayers, botDiscard, botPick, botPlay, botPass, botGamble } from './engine.js';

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
const GAME_ACTIONS = ['discard', 'pick', 'play', 'pass', 'go', 'gamble', 'cut', 'rps', 'snap'];
export function handle(room, pid, msg, connected) {
  const err = handleInner(room, pid, msg, connected);
  // A successful game action may make the gopher appear, or run down its time.
  if (!err && room.game && GAME_ACTIONS.includes(msg.t)) tickCritter(room.game);
  return err;
}
function handleInner(room, pid, msg, connected) {
  const g = room.game, i = seatOf(room, pid), isHost = hostId(room, connected) === pid;
  switch (msg.t) {
    case 'join': {
      const name = cleanName(msg.name);
      if (i >= 0) {
        room.seats[i].name = name;
        if (g && !room.seats[i].bot) g.players[i].name = name;
        return null;
      }
      if (g) return null; // spectator
      if (room.seats.length >= 4) return 'The table is full (4 seats).';
      room.seats.push({ id: pid, name, bot: false });
      return null;
    }
    case 'config':
      if (!isHost || g) return 'Only the host can change options before the game starts.';
      room.cfg = cleanCfg(msg.cfg);
      return null;
    case 'addBot': {
      if (!isHost || g) return 'Only the host can add bots before the game starts.';
      if (room.seats.length >= 4) return 'The table is full (4 seats).';
      const used = room.seats.map((x) => x.name);
      const name = BOT_NAMES.find((b) => !used.includes(b)) || 'Bot';
      room.seats.push({ id: 'bot-' + name, name, bot: true });
      return null;
    }
    case 'removeSeat': {
      if (!isHost || g) return 'Only the host can remove seats before the game starts.';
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
      room.game = newGame(room.cfg, room.seats);
      return null;
    case 'discard':
      if (!g || i < 0) return 'You are not in this game.';
      return applyDiscard(g, i, msg.crib, msg.side);
    case 'pass':
      if (!g || i < 0) return 'You are not in this game.';
      return applyPass(g, i, msg.card);
    case 'go':
      if (!g || i < 0) return 'You are not in this game.';
      return applyGo(g, i);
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
      if (!isHost || !g || !g.over) return 'Only the host can return to the lobby after the game ends.';
      room.game = null;
      return null;
    default:
      return 'Unknown message.';
  }
}

// Advance things that do not need a human: next hand once everyone is ready.
export function settle(room, connected) {
  const g = room.game;
  if (!g || g.phase !== 'show') return;
  const humans = room.seats.map((x, i) => (!x.bot && connected.includes(x.id) ? i : -1)).filter((i) => i >= 0);
  if (humans.length && humans.every((i) => g.ready.includes(i))) nextHand(g);
}

export function needsBot(room) {
  const g = room.game;
  if (!g || g.over) return false;
  return pendingPlayers(g).some((i) => g.players[i].bot);
}

// Perform one bot step. Returns true if something happened.
export function botStep(room) {
  const g = room.game;
  if (!needsBot(room)) return false;
  const phase = g.phase;
  // Bots go for the gopher too: each one that has not tapped the golden gopher has an even chance per step.
  if (g.critter) {
    const id = g.critter.id, gold = g.critter.kind === 'gold';
    g.players.forEach((p, i) => { if (p.bot && g.critter && g.critter.id === id && Math.random() < (gold ? 0.5 : 0.2)) applyCatch(g, i, id); });
    if (g.over) return true;
  }
  // Bots sometimes win the snap.
  if (phase === 'peg' && g.snap && Math.random() < 0.4) { applySnap(g, g.players.findIndex((p) => p.bot)); if (g.over) return true; }
  for (const i of pendingPlayers(g)) {
    if (!g.players[i].bot || g.phase !== phase) continue;
    if (phase === 'rps') applyRps(g, i, 'rps'[Math.floor(Math.random() * 3)]);
    else if (phase === 'pass') applyPass(g, i, botPass(g, i));
    else if (phase === 'discard') { const d = botDiscard(g, i); applyDiscard(g, i, d.crib, d.side); }
    else if (phase === 'pick') applyPick(g, i, botPick(g, i));
    else if (phase === 'gamble') applyGamble(g, i, botGamble(g, i));
    else if (phase === 'cut') applyCut(g, i, botCut(g, i));
    else if (phase === 'peg') { const c = botPlay(g, i); if (c) applyPlay(g, i, c); else applyGo(g, i); }
  }
  tickCritter(g);
  return true;
}

export function stateFor(room, pid, connected) {
  const i = seatOf(room, pid);
  return {
    t: 'state', you: pid, code: room.code, host: hostId(room, connected), cfg: room.cfg,
    seats: room.seats.map((x) => ({ name: x.name, bot: x.bot, you: x.id === pid, on: x.bot || connected.includes(x.id) })),
    game: room.game ? viewFor(room.game, i) : null,
  };
}
