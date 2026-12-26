// Cloudflare Worker: serves the page (static assets) and one Durable Object per game room.
import { DurableObject } from 'cloudflare:workers';
import { newRoom, handle, settle, needsBot, botStep, stateFor, armClock, fireClock } from './room.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOT_DELAY_MS = 1100;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/new') {
      const a = new Uint8Array(4);
      crypto.getRandomValues(a);
      const code = Array.from(a, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
      return Response.json({ code });
    }
    if (url.pathname === '/ws') {
      const code = (url.searchParams.get('room') || '').toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return new Response('Bad room code', { status: 400 });
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    // The page's "ping" is answered without waking the room (see the page's ping()).
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async load() {
    if (!this.room) this.room = (await this.ctx.storage.get('room')) || null;
    return this.room;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pid: null, code: (url.searchParams.get('room') || '').toUpperCase() });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  connected(except) {
    const ids = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = ws.deserializeAttachment();
      if (a && a.pid && !ids.includes(a.pid)) ids.push(a.pid);
    }
    return ids;
  }

  async webSocketMessage(ws, raw) {
    if (raw === 'ping') return ws.send('pong');
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    const att = ws.deserializeAttachment() || {};
    let room = await this.load();
    if (msg.t === 'join') {
      const pid = String(msg.id || '').slice(0, 40);
      if (!/^[a-z0-9-]{8,40}$/i.test(pid)) return ws.send(JSON.stringify({ t: 'error', msg: 'Bad player id.' }));
      if (!room) {
        if (!msg.create) return ws.send(JSON.stringify({ t: 'error', msg: 'No room with that code.', fatal: true }));
        room = this.room = newRoom(att.code);
      }
      // A new table's random code can match an old table. The page then asks for another code.
      else if (msg.create && !room.seats.some((x) => x.id === pid)) return ws.send(JSON.stringify({ t: 'error', msg: 'That table code is in use.', taken: true }));
      att.pid = pid;
      ws.serializeAttachment(att);
    }
    if (!room || !att.pid) return;
    // A page that has waited too long for a bot asks for the timer to be set again, if it was lost.
    if (msg.t === 'poke') { if ((await this.ctx.storage.getAlarm()) == null) await this.sync(); return; }
    const con = this.connected();
    const err = handle(room, att.pid, msg, con);
    if (err) ws.send(JSON.stringify({ t: 'error', msg: err }));
    await this.sync();
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch {}
    if (await this.load()) await this.sync(ws);
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }

  async alarm() {
    const room = await this.load();
    if (!room) return;
    if (!this.connected().length) return;
    // The alarm serves two timers: the Countdown Clock and the bots' thinking delay.
    if (!fireClock(room, Date.now())) botStep(room);
    await this.sync();
  }

  // Save, send everyone their own view, and schedule the next bot move if one is due.
  async sync(except) {
    const room = this.room, con = this.connected(except), now = Date.now();
    settle(room, con);
    const clockDue = con.length ? armClock(room, now) : null;
    await this.ctx.storage.put('room', room);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = ws.deserializeAttachment();
      if (!a || !a.pid) continue;
      try { ws.send(JSON.stringify(stateFor(room, a.pid, con, now))); } catch {}
    }
    let next = con.length && needsBot(room) ? now + BOT_DELAY_MS : null;
    if (clockDue && (!next || clockDue < next)) next = clockDue;
    if (next) await this.ctx.storage.setAlarm(next);
  }
}
