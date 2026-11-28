// Room logic: lobby, seats, options, and routing player actions to the engine.
import { newGame, cleanCfg, defaultCfg, applyDiscard, applyPick, applyPlay, nextHand, viewFor, botDiscard, botPick, botPlay } from './engine.js';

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
export function handle(room, pid, msg, connected) {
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
  if (g.phase === 'discard') return g.players.some((p) => p.bot && !p.discarded);
  if (g.phase === 'pick') return g.players[g.dealer].bot;
  if (g.phase === 'peg') return g.players[g.peg.turn].bot;
  return false;
}

// Perform one bot step. Returns true if something happened.
export function botStep(room) {
  const g = room.game;
  if (!needsBot(room)) return false;
  if (g.phase === 'discard') {
    g.players.forEach((p, i) => {
      if (p.bot && !p.discarded && g.phase === 'discard') { const d = botDiscard(g, i); applyDiscard(g, i, d.crib, d.side); }
    });
    return true;
  }
  if (g.phase === 'pick') { applyPick(g, g.dealer, botPick(g, g.dealer)); return true; }
  if (g.phase === 'peg') { const t = g.peg.turn; applyPlay(g, t, botPlay(g, t)); return true; }
  return false;
}

export function stateFor(room, pid, connected) {
  const i = seatOf(room, pid);
  return {
    t: 'state', you: pid, code: room.code, host: hostId(room, connected), cfg: room.cfg,
    seats: room.seats.map((x) => ({ name: x.name, bot: x.bot, you: x.id === pid, on: x.bot || connected.includes(x.id) })),
    game: room.game ? viewFor(room.game, i) : null,
  };
}
