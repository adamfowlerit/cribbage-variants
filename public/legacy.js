/* The Legacy screen: a desktop-only card table and campaign page for Legacy games.
   It draws the same state the ordinary page gets, and uses that page's helpers (cardHtml, phasePrompt, handCards, send...). */
/* global $, S, LEG, LEGME, PCOL, MODES, MODS, SUIT, SUITSYM, SUITCH, RANKS, esc, cardHtml, cardTip, legCard, cardText, backHtml, bindGame, tableStatus, phasePrompt, handCards, sortHand, sel:writable, selKey:writable, handOrder, pushCfg, send, code, render */
let LEGUI = false; // true while the Legacy screen is showing
let aucSel = [], aucHand = '';
const LEG_MINW = 1000;
let legPrev = null, legTab = 'rules';

const LEG_SUITPATH = {
  S: 'M16 2C20 9 30 13 30 20.2A6.4 6.4 0 0 1 18 23.4Q18.6 27.4 22 30H10Q13.4 27.4 14 23.4A6.4 6.4 0 0 1 2 20.2C2 13 12 9 16 2Z',
  H: 'M16 29C6 20.6 2 15.6 2 10.4A7.1 7.1 0 0 1 16 8.2A7.1 7.1 0 0 1 30 10.4C30 15.6 26 20.6 16 29Z',
  D: 'M16 2Q21 10 27 16Q21 22 16 30Q11 22 5 16Q11 10 16 2Z',
  C: 'M16 2.6A6.6 6.6 0 0 1 21.6 12.7A6.6 6.6 0 1 1 18.1 22.9Q18.6 27.4 22 30H10Q13.4 27.4 13.9 22.9A6.6 6.6 0 1 1 10.4 12.7A6.6 6.6 0 0 1 16 2.6Z',
};
const legSuit = (su, cls = '') => `<svg class="su ${cls}" viewBox="0 0 32 32" aria-hidden="true"><path d="${LEG_SUITPATH[su]}"/></svg>`;
const PIPAT = (() => {
  const L = 31, R = 69, M = 50, four = [[L, 30], [R, 30], [L, 110], [R, 110]], six = four.concat([[L, 70], [R, 70]]), eight = [[L, 28], [R, 28], [L, 56], [R, 56], [L, 84], [R, 84], [L, 112], [R, 112]];
  return { A: [[M, 70]], 2: [[M, 30], [M, 110]], 3: [[M, 30], [M, 70], [M, 110]], 4: four, 5: four.concat([[M, 70]]), 6: six, 7: six.concat([[M, 50]]), 8: six.concat([[M, 50], [M, 90]]), 9: eight.concat([[M, 70]]), T: eight.concat([[M, 42], [M, 98]]) };
})();
// The middle of a full-size card: real pips for number cards, a framed double-ended letter for the court.
function legFace(r, su) {
  const p = LEG_SUITPATH[su], pip = (x, y, k) => `<path d="${p}" transform="translate(${x} ${y}) ${y > 71 ? 'rotate(180) ' : ''}scale(${k}) translate(-16 -16)"/>`;
  if (PIPAT[r]) return `<svg class="cf" viewBox="0 0 100 140" aria-hidden="true">${PIPAT[r].map(([x, y]) => pip(x, y, r === 'A' ? 1.5 : 0.66)).join('')}</svg>`;
  const crown = { K: 'M36 40l5-14 9 9 9-9 5 14z', Q: 'M37 40l3-11 5 6 5-9 5 9 5-6 3 11z', J: 'M38 40q2-12 14-12 10 0 14-7-1 13-12 14 4 2 8 5z', G: 'M50.0 18.0L52.1 24.9L58.5 21.5L55.1 27.9L62.0 30.0L55.1 32.1L58.5 38.5L52.1 35.1L50.0 42.0L47.9 35.1L41.5 38.5L44.9 32.1L38.0 30.0L44.9 27.9L41.5 21.5L47.9 24.9z' }[r];
  const half = `<path class="cr" d="${crown}"/><text x="50" y="66" text-anchor="middle">${r}</text>${pip(30, 57, 0.4)}`;
  return `<svg class="cf court" viewBox="0 0 100 140" aria-hidden="true"><rect class="fr" x="21" y="17" width="58" height="106" rx="4"/><path class="wash" d="M21 17H79V60L21 80Z"/><path class="ln" d="M21 80L79 60"/>${half}<g transform="rotate(180 50 70)">${half}</g></svg>`;
}
const LEGART = {
  box: `<svg class="chest" viewBox="0 0 160 130" aria-hidden="true"><ellipse cx="80" cy="120" rx="62" ry="7" fill="#000" opacity=".45"/><path class="glow" d="M30 62L6 0H154L130 62Z"/><g class="lid"><path d="M24 62V44Q24 20 48 20H112Q136 20 136 44V62Z" fill="#5a351a" stroke="#c79a4b" stroke-width="3"/><path d="M52 21V62M108 21V62" stroke="#c79a4b" stroke-width="6"/></g><path d="M24 62H136V116H24Z" fill="#6b4021" stroke="#c79a4b" stroke-width="3"/><path d="M52 62V116M108 62V116" stroke="#c79a4b" stroke-width="6"/><g class="lock"><rect x="68" y="56" width="24" height="26" rx="4" fill="#ecd092" stroke="#7a5520" stroke-width="2"/><path d="M80 65v8" stroke="#3a2410" stroke-width="4" stroke-linecap="round"/></g></svg>`,
  legacy: `<svg class="scroll" viewBox="0 0 120 90" aria-hidden="true"><path d="M20 12H100V78H20Z" fill="#ead9b5"/><path d="M12 6H108Q114 6 114 12T108 18H12Q6 18 6 12T12 6ZM12 72H108Q114 72 114 78T108 84H12Q6 84 6 78T12 72Z" fill="#d6bf90" stroke="#9a7a45" stroke-width="1.5"/><path d="M32 30H88M32 40H88M32 50H66" stroke="#7a6038" stroke-width="2.5" stroke-linecap="round"/><g class="seal"><circle cx="84" cy="57" r="11" fill="#9b2d24" stroke="#6d1a14" stroke-width="2"/><path d="M84 50l2 5 5 .4-4 3.4 1.4 5-4.4-2.8-4.4 2.8 1.4-5-4-3.4 5-.4z" fill="#d8786c"/></g></svg>`,
};
LEGART.chapter = LEGART.legacy;
// A chapter's announcement: each new thing under its own name.
const legChapterHtml = (text) => text.split('\n\n').map((b) => { const [h, ...rest] = b.split('\n'); return `<div class="chp"><h4>${esc(h.charAt(0) + h.slice(1).toLowerCase())}</h4>${rest.map((x) => `<p>${legSay(x)}</p>`).join('')}</div>`; }).join('');
// The four chapters as seals: an open one shows its name, a sealed one says only when it opens.
const legSeals = (chs0, col) => { const chs = col ? chs0.concat([{ open: col.done, title: 'The Collapse' + (col.disaster ? ': ' + (col.disaster.name || col.disaster) : ''), when: `Comes with game ${col.game}`, col: 1 }]) : chs0; return legSeals0(chs); };
const legSeals0 = (chs) => `<div class="chs">${chs.map((c, i) => `<span class="ch ${c.open ? 'open' : ''}" title="${esc(c.open ? `Chapter ${i + 1}: ${c.title}` : `Chapter ${i + 1} is sealed. ${c.when}.`)}"><i>${i + 1}</i><b>${c.open ? esc(c.title) : 'Sealed'}</b><small>${c.open ? '' : esc(c.when)}</small></span>`).join('')}</div>`;
const legTrophies = (list, name) => list.map((t) => `<p class="tr ${t.by === null ? '' : 'won'}" ${t.by === null ? '' : `style="--oc:${PCOL[t.by]}"`}><i class="cup"></i><span><b>${esc(t.name)}</b> ${esc(t.desc)}.</span>${t.by === null ? '' : `<em>${name(t.by)}, game ${t.game}</em>`}</p>`).join('');
const LEGCHEST = (open) => `<svg class="mini" viewBox="0 0 32 28" aria-hidden="true"><path d="${open ? 'M3 13L6 2H26L29 13Z' : 'M3 13V9Q3 4 8 4H24Q29 4 29 9V13Z'}" fill="${open ? '#3a2210' : '#6b4021'}" stroke="#c79a4b" stroke-width="1.6"/><path d="M3 13H29V26H3Z" fill="#6b4021" stroke="#c79a4b" stroke-width="1.6"/>${open ? '' : '<rect x="13" y="11" width="6" height="7" rx="1.4" fill="#ecd092"/>'}</svg>`;

// Cards nobody can click become spans, so their explanations show on hover (a disabled button swallows the mouse).
const legSpan = (h) => h.replace(/<button ((?:title="[^"]*" )?class="card[^>]*?) disabled([^>]*)>([\s\S]*?)<\/button>/g, '<span $1$2>$3</span>');
// A row of cards that overlaps only as much as it has to.
const legRow = (html, n, cls) => `<div class="cards fit ${cls}" style="--n:${n};--m:${Math.max(1, n - 1)}">${html}</div>`;
const lc = (c, cls = '', extra = '') => legSpan(cardHtml(c, cls, extra, 'disabled'));
const legName = (i) => esc(S.game.players[i].name);
const legDot = (i) => `<i class="dt" style="--oc:${PCOL[i]}"></i>`;
const legPips = (l, max) => `<span class="lv" title="Level ${l} of ${max}">${'<i class="on"></i>'.repeat(l)}${'<i></i>'.repeat(Math.max(0, max - l))}</span>`;
const legSay = (t) => esc(t).replace(/([♠♥♦♣])/g, '<span class="gl">$1</span>');

// ---------- the ordinary lobby's way in ----------
function legLobbyCard(host) {
  const c = S.camp, going = c && !c.done && c.played > 0, small = window.innerWidth < LEG_MINW;
  return `<div class="panel legdoor"><div class="grow"><h2>Legacy Game</h2><p class="sub">${going ? `A ${c.kind === 'coop' ? 'co-op' : 'competitive'} campaign is saved at this table. Game ${c.played + 1} of ${c.games} is next.` : 'A campaign of 5 games with one deck. Cards, suits and rules change as you play, and the changes stay. Desktop only.'}</p></div>${host ? `<button data-l="enter" ${small ? 'disabled' : ''}>${going ? 'Continue the campaign' : 'Legacy Game'}</button>` : ''}${small ? `<p class="sub">Your window is too narrow for the Legacy table. It needs ${LEG_MINW} px.</p>` : ''}</div>`;
}

// ---------- drawing ----------
const legOn = () => !!(code && S && (S.game ? S.game.legacy : S.cfg.legacy && S.cfg.legacy.kind !== 'off'));
// Returns true when it has drawn the page.
function legRender(app) {
  const on = legOn(), was = LEGUI;
  LEGUI = on && window.innerWidth >= LEG_MINW;
  document.body.classList.toggle('ord', !on); // the ordinary screens: table.js and table.css
  if (!on) { legPrev = null; legTip(null); return false; }
  if (!LEGUI) {
    app.innerHTML = `<div class="narrow"><h1>Legacy</h1><p>The Legacy table is made for a desktop window at least ${LEG_MINW} px wide. This one is ${window.innerWidth} px.</p><p>Widen the window, or open table <b>${esc(S.code)}</b> on a computer and join with the same name.</p><button class="ghost" data-a="leave">Leave the table</button></div><div id="conn"></div>`;
    return true;
  }
  const before = was ? legSnap() : new Map(), keep = {};
  app.querySelectorAll('[data-keep]').forEach((el) => { keep[el.dataset.keep] = el.scrollTop; });
  app.innerHTML = S.game ? legTable() : legCampaign();
  app.querySelectorAll('[data-keep]').forEach((el) => { el.scrollTop = keep[el.dataset.keep] || 0; });
  const lg = $('log'); if (lg) lg.scrollTop = lg.scrollHeight;
  legFit();
  legMove(before);
  legMoney();
  legTip(null);
  const d = $('legbook'); if (d.open) { if (S.game) legBookFill(); else d.close(); }
  return true;
}

// ---------- the table ----------
function legTable() {
  const g = S.game, L = g.legacy, me = g.me;
  bindGame(g);
  const key = g.handNo + ':' + g.phase;
  if (key !== selKey) { sel = {}; selKey = key; }
  const rivals = g.players.map((_, i) => i).filter((i) => i !== me);
  // Seats run clockwise from the player on your left.
  if (me >= 0) rivals.sort((a, b) => ((a - me + g.players.length) % g.players.length) - ((b - me + g.players.length) % g.players.length));
  const wide = g.phase === 'show' || g.over;
  return `<div class="tbl ${wide && g.show ? 'bare' : ''}">
  ${legTop(g)}
  <aside class="side left" data-keep="l">${legLeft(g)}</aside>
  <main class="play">
    ${wide && g.show ? '' : `<div class="rivals">${rivals.map((i) => legPlate(g, i)).join('')}</div>`}
    <section class="stage" data-keep="s">${legStage(g)}</section>
    ${legRail(g)}
    ${me >= 0 ? legSeat(g) : '<div class="seat0"><p class="say">You are watching this game.</p></div>'}
  </main>
  <aside class="side right">${legRight(g)}</aside></div>`;
}
function legTop(g) {
  const L = g.legacy, c = L.camp, bits = tableStatus(g);
  const games = c ? Array.from({ length: c.games }, (_, i) => { const r = S.camp && S.camp.results[i], now = i + 1 === c.game && !r; const who = r ? r.winners : []; return `<i class="gm ${now ? 'now' : r ? 'done' : ''}" style="${who.length ? `--oc:${L.comp ? PCOL[who[0]] : '#7dbd68'}` : ''}" title="Game ${i + 1}: ${r ? (who.length ? 'won by ' + who.map(legName).join(' and ') : 'the team lost') : now ? 'being played' : i + 1 === c.games ? 'the finale, counts double' : L.collapse && i + 1 >= L.collapse.game ? 'after the Collapse, counts double' : 'to come'}">${i + 1}</i>`; }).join('') : '';
  return `<header class="top"><div class="games">${games}</div><b class="ttl">${c ? `Game ${c.game} of ${c.games}` : 'Legacy'}</b><span class="hno">${g.phase === 'collapse' ? 'Before the first deal' : `Hand ${L.hand} of ${L.total}`}${MODES[g.cfg.mode] && g.cfg.mode !== 'standard' ? `, ${MODES[g.cfg.mode][0]}` : ''}</span>${L.finale ? '<span class="chip gold">Finale: counts double</span>' : ''}${bits.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}<span class="sp"></span><span id="conn"></span><span class="cd" title="Table code">${esc(S.code)}</span><button class="ghost" data-l="book" data-tab="rules">Rules</button><button class="ghost" data-l="book" data-tab="deck">Deck</button><button class="ghost" data-l="book" data-tab="history">History</button><button class="ghost" data-a="abandon">${S.host === S.you ? 'Abandon game' : 'Leave'}</button></header>`;
}
function legPlate(g, i) {
  const L = g.legacy, me = g.me, p = g.players[i], act = !g.over && g.pending.includes(i), suits = L.suits[i] || [], pw = L.powers.filter((x) => x.owner === i);
  const owned = L.reset ? Object.values(L.claim || {}).filter((x) => x === i).length : 0;
  const med = suits.length ? suits.map((x) => legSuit(x)).join('') : `<span>${esc(p.name.replace(/^Bot /, '').slice(0, 1).toUpperCase())}</span>`;
  const chips = [
    i === g.dealer && '<span class="chip gold" title="Dealer: the crib is theirs">Dealer</span>',
    L.leader === i && '<span class="chip gold" title="Leads the campaign. Beat their hand at the show for 2.">Bounty</span>',
    L.burden && L.burden.p === i && `<span class="chip wax" title="${esc(L.burden.name + ': ' + L.burden.desc)}">${esc(L.burden.name)}</span>`,
    ...(L.boons || []).filter((x) => x.p === i).map((x) => `<span class="chip gold" title="${esc(x.name + ': ' + x.desc)}">${esc(x.name)}</span>`),
    ...((L.perks || {})[i] || []).map((x) => `<span class="chip" title="${esc(x.desc)}">${esc(x.name)}</span>`),
    L.reset && owned > 0 && `<span class="chip">${owned} card${owned === 1 ? '' : 's'}</span>`,
    g.peg && g.phase === 'peg' && g.peg.bomb === i && '<span class="chip wax">Bomb</span>', g.hot === i && '<span class="chip wax">Hot seat</span>',
    p.role && `<span class="chip">${esc(p.role)}</span>`,
  ].filter(Boolean).join('');
  return `<div class="plate ${act ? 'act' : ''} ${i === me ? 'mine' : ''}" data-seat="${i}" style="--oc:${PCOL[i]}">
    <div class="candle ${act ? 'lit' : ''}" title="${act ? 'The table is waiting for ' + (i === me ? 'you' : esc(p.name)) : ''}"><i class="fl"></i><i class="wx"></i></div>
    <div class="med m${suits.length}" title="${suits.length ? `${i === me ? 'Your' : esc(p.name) + "'s"} suit${suits.length > 1 ? 's' : ''}` : esc(p.name)}">${med}</div>
    <div class="who1"><b class="nm">${esc(p.name)}</b>${i !== me && L.talents && L.talents[i].length ? `<div class="rt" title="${esc(L.talents[i].map((t) => `${t.name}${t.sharp ? ' (sharpened)' : ''}: ${t.desc}`).join(' | '))}">${L.talents[i].map((t) => esc(t.name)).join(', ')}</div>` : ''}<div class="chips">${chips}</div>${pw.map((x) => `<div class="pw" title="${esc(x.desc)}">${esc(x.name)} ${legPips(x.lvl, L.maxLvl)}</div>`).join('')}</div>
    <div class="pts" title="Points"><b data-fl="s${i}">${p.score}</b><span>point${p.score === 1 ? '' : 's'}</span></div>
    ${L.coins ? `<div class="purse" data-coin="${i}" title="Coins: earned in pegging, spent on the auction, the draft and the starter, then in the shop between games."><i class="cn"></i><b data-fl="s_c${i}">${L.coins[i]}</b></div>` : ''}
    ${i !== me && p.open && p.open.length && !g.over ? `<div class="fan open">${p.open.map((c) => (c === '??' ? '<i></i>' : `<b class="${/[HD]$/.test(c.slice(0, 2)) ? 'rd' : ''}">${esc(cardText(c))}</b>`)).join('')}</div>` : i !== me && p.cards && !g.over && g.phase !== 'show' ? `<div class="fan" title="${p.cards} card${p.cards === 1 ? '' : 's'} in hand">${'<i></i>'.repeat(p.cards)}</div>` : ''}</div>`;
}
// The scoring board's track, cut into the table edge: one lane a player, a front and a back peg.
function legRail(g) {
  const L = g.legacy, team = !L.comp, lanes = team ? [{ s: L.team, prev: L.team, c: '#e9c46a', n: 'Team' }] : g.players.map((p, i) => ({ s: p.score, prev: p.prev, c: PCOL[i], n: p.name, i }));
  const top = Math.max(team ? L.finalGoal : 0, ...lanes.map((x) => x.s)), step = top < 120 ? 1 : top < 240 ? 2 : 5, len = Math.max(60, Math.ceil((top / step + 1) / 30) * 30), W = 960, x0 = 26, sp = (W - 52) / (len + Math.floor((len - 1) / 5) * 0.45), lh = lanes.length > 2 ? 12 : 15, H = 20 + lanes.length * lh + 5;
  const at = (k) => (k <= 0 ? x0 - 12 : x0 + (k - 0.5) * sp + Math.floor((k - 0.01) / 5) * sp * 0.45), hx = (n) => at(n / step), y = (k) => 19 + k * lh + lh / 2, r = Math.min(3, sp * 0.24);
  let o = '';
  const lab = len > 60 ? 10 : 5;
  for (let k = lab; k <= len; k += lab) o += `<text x="${at(k)}" y="13">${k * step}</text>`;
  lanes.forEach((l, k) => { for (let n = 0; n <= len; n++) o += `<circle class="h" cx="${at(n).toFixed(1)}" cy="${y(k)}" r="${r.toFixed(1)}"/>`; });
  const flag = (n, t, c) => `<g transform="translate(${hx(n).toFixed(1)} 0)"><path d="M0 11V${H - 4}" stroke="${c}" stroke-width="1.6"/><path d="M0 11h9l-3 3.4 3 3.4h-9z" fill="${c}"/><title>${t}</title></g>`;
  if (team) o += flag(L.goal, `Goal so far: ${L.goal}`, '#e0604a') + flag(L.finalGoal, `Goal at the end: ${L.finalGoal}`, '#f3e3bd');
  lanes.forEach((l, k) => {
    for (let n = l.prev + step; n < l.s; n += step) o += `<circle cx="${hx(n).toFixed(1)}" cy="${y(k)}" r="${(r * 0.72).toFixed(1)}" fill="${l.c}" opacity=".7"/>`;
    if (l.prev !== l.s) o += `<circle cx="${hx(l.prev).toFixed(1)}" cy="${y(k)}" r="${r + 1.4}" fill="${l.c}" opacity=".5"/>`;
    o += `<g data-fl="p${k}"><circle cx="${hx(l.s).toFixed(1)}" cy="${y(k) + 1.4}" r="${r + 2.4}" fill="#000" opacity=".5"/><circle cx="${hx(l.s).toFixed(1)}" cy="${y(k)}" r="${r + 2.3}" fill="${l.c}" stroke="#fff4d8" stroke-width="1.1"/><title>${esc(l.n)}: ${l.s}</title></g>`;
  });
  return `<div class="rail"><svg viewBox="0 0 ${W} ${H}" role="img" ${step > 1 ? `data-tip="Each hole is ${step} points"` : ''} aria-label="Points: ${lanes.map((l) => esc(l.n) + ' ' + l.s).join(', ')}">${o}</svg>${team ? `<p class="goal">Team total <b>${L.team}</b>. Goal so far <b>${L.goal}</b>, at the end <b>${L.finalGoal}</b>. ${L.team >= L.goal ? 'On track.' : 'Behind.'}</p>` : ''}</div>`;
}
// ---------- the middle of the table ----------
const legSlip = (cls, inner, attrs = '') => (attrs ? `<button class="slip ${cls}" ${attrs}>${inner}</button>` : `<div class="slip ${cls}">${inner}</div>`);
const legPartsTxt = (parts) => (parts.length ? parts.map((p) => `${esc(p[0])} ${p[1]}`).join(' · ') : 'Nothing');
// Pegging scores beside the count. A score stays until the next card, or for two seconds if the next card comes sooner.
let legPopSeen = { id: '', t: 0 };
const legPopId = (g) => `${S.code}:${g.legacy && g.legacy.camp ? g.legacy.camp.game : 0}:${g.handNo}:${g.pops.id}`;
function legPopOn(g) {
  if (!g.pops || !g.pops.list.length) return false;
  const id = legPopId(g), now = Date.now();
  if (g.pops.live && legPopSeen.id !== id) legPopSeen = { id, t: now };
  return g.pops.live || (legPopSeen.id === id && now - legPopSeen.t < 2000);
}
const legWhy = (w) => legSay(w.charAt(0).toUpperCase() + w.slice(1));
function legPops(g) {
  if (!legPopOn(g)) return '<div class="pops"></div>';
  const fresh = Date.now() - legPopSeen.t < 60, list = g.pops.list.slice().sort((a, b) => !!b.main - !!a.main), lead = list[0].p, left = 2000 - (Date.now() - legPopSeen.t), id = legPopId(g);
  if (!g.pops.live) setTimeout(() => { if (legPopSeen.id === id) document.querySelectorAll('.pops > *').forEach((e) => e.remove()); document.querySelectorAll('.pl.hit').forEach((e) => { if (legPopSeen.id === id) e.classList.remove('hit'); }); }, Math.max(0, left));
  return `<div class="pops ${fresh ? 'fresh' : ''} ${list.length > 3 ? 'many' : ''}" role="status">${list.map((x, i) => `<div class="ppt ${x.n < 0 ? 'loss' : ''}" style="--oc:${PCOL[x.p]};--k:${i}"><b>${x.n ? `${x.n > 0 ? '+' : '−'}${Math.abs(x.n)}${x.coin ? '<i class="cn"></i>' : ''}` : '♛'}</b><span>${i === 0 || x.p !== lead ? `<em>${legName(x.p)}</em> ` : ''}${legWhy(x.why)}</span></div>`).join('')}</div>`;
}
function legStage(g) {
  const L = g.legacy || {}, me = g.me; // an ordinary game has no Legacy part
  if (g.phase === 'show' || g.over) return legShow(g);
  if (g.phase === 'collapse') return legCollapse(g);
  if (L.pick) return legPick(g);
  if (L.shop) return legShopHtml(g);
  if (L.auc) return legAuction(g);
  if (L.sr) return legDealers(g);
  if (g.wheelAsk || g.gamble) { const a = g.wheelAsk || g.gamble; return `<div class="ask"><h2>Your hand is worth ${a.total}</h2><div class="cards">${a.cards.map((c) => lc(c)).join('')}<span class="gap1"></span>${lc(a.starter)}</div><p class="say">${legPartsTxt(a.parts)}</p></div>`; }
  if (g.cut) return `<div class="ask"><h2>Choose your starter</h2><div class="cards">${g.cut.cards.map((c) => lc(c, 'sm')).join('')}</div><div class="slips">${g.cut.options.map((o) => `<div class="slip pick1"><span class="cards">${legSpan(cardHtml(o.starter, 'can', '', 'data-a="cut"'))}</span><b>${o.total} point${o.total === 1 ? '' : 's'}</b><span>${legPartsTxt(o.parts)}</span></div>`).join('')}</div></div>`;
  if (g.draftRow) return `<div class="ask"><h2>${g.draftTurn === me ? 'Take a card from the row' : `${legName(g.draftTurn)} is picking`}</h2><div class="cards">${g.draftRow.map((c) => (g.draftTurn === me ? cardHtml(c, 'can', '', 'data-a="draft"') : lc(c))).join('')}</div></div>`;
  if (g.side) return `<div class="ask"><h2>Pick the starter</h2><div class="cards">${g.side.map((c) => cardHtml(c, 'can', '', 'data-a="pick"')).join('')}</div></div>`;
  const starters = [g.starter, g.starter2, g.cut2].filter(Boolean), crib = g.cribOwner >= 0 ? g.cribOwner : g.dealer;
  const left = `<div class="spot" id="legdeck"><div class="lbl">Starter</div><div class="cards">${starters.length ? starters.map((c) => lc(c)).join('') : '<span class="card back deckb"></span>'}</div>${g.blackout ? '<div class="lbl">Hidden: Blackout</div>' : ''}${g.gift ? `<div class="lbl">Your own starter</div><div class="cards">${lc(g.gift, 'sm')}</div>` : ''}</div>`;
  const opened = g.openCrib ? g.openCrib.reduce((a, x) => a + x.cards.length, 0) : 0;
  const right = g.cfg.mods.passcrib ? `<div class="spot crib"><div class="lbl">Pass the Crib</div><div class="cards"><span class="slot">No dealer’s crib</span></div></div>` : `<div class="spot crib"><div class="lbl">${g.cfg.mods.roulette ? 'The crib' : crib === me ? 'Your crib' : `${legName(crib)}’s crib`}</div><div class="cards ${opened ? '' : 'heap'}">${g.openCrib ? g.openCrib.map((x) => x.cards.map((c) => lc(c, 'sm', `<span class="who" style="background:${PCOL[x.p]};color:#111">${legName(x.p)}</span>`)).join('')).join('') : ''}${g.cribCount ? '<span class="card back"></span>'.repeat(g.cribCount - opened) : '<span class="slot">Empty</span>'}</div>${g.sideCount && (g.phase === 'pick' || g.phase === 'discard') ? `<div class="lbl">Side cards: ${g.sideCount}</div>` : ''}</div>`;
  let mid;
  if (g.peg && g.phase === 'peg') {
    const live = g.peg.seq.length > 0, list = live ? g.peg.seq : g.peg.prev || [], cd = g.cfg.mods.countdown, hit = new Set(legPopOn(g) ? g.pops.list.flatMap((x) => x.cards) : []);
    mid = `<div class="count1"><div class="cl"></div><div class="cm"><b data-fl="scount">${cd ? g.limit - g.peg.count : g.peg.count}</b><span>${cd ? 'counting down to 0' : 'of ' + g.limit}</span>${g.cfg.mods.royal && g.players.length > 2 ? `<span class="chip">Order ${g.peg.dir > 0 ? '→' : '←'}</span>` : ''}</div>${legPops(g)}</div>
      <div class="pile ${live ? '' : 'old'}">${list.map((e) => `<div class="pl ${hit.has(e.card) ? 'hit' : ''}" data-p="${e.p}" style="--oc:${PCOL[e.p]}">${lc(e.card, '', e.as !== undefined ? `<span class="bd">= ${['0', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][e.as]}</span>` : '')}<span class="by">${legName(e.p)}</span></div>`).join('')}</div>${!live && list.length ? `<p class="say dimmer">Last count, now cleared. ${legName(list[list.length - 1].p)} played the final card.</p>` : ''}`;
  } else {
    mid = `<div class="hush"><h2>Hand ${L.hand || g.handNo}</h2><p>${g.dealer === me ? 'You dealt.' : legName(g.dealer) + ' dealt.'}</p><div class="pins">${L.mission ? `<div class="slip pin"><small>Mission</small><b>${esc(L.mission.text)}</b></div>` : ''}${L.event ? `<div class="slip pin ev"><small>Event</small><b>${esc(L.event.name)}</b>${L.event.desc.length < 130 ? `<span>${legSay(L.event.desc)}</span>` : ''}</div>` : ''}</div>${L.waiting && L.waiting.length && L.hand === 1 ? `<p class="say">Waiting for ${esc(L.waiting.join(' and '))} to make their opening choices.</p>` : ''}</div>`;
  }
  return `<div class="mid3">${left}<div class="cen">${mid}</div>${right}</div>${g.event || g.rps ? `<p class="say">${g.event && (g.legacy || g.phase !== 'peg') ? `<b>${esc(g.event.name)}.</b> ${esc(g.event.text)} ` : ''}${g.rps ? 'Throws: ' + g.rps.map((v, i) => `${legName(i)} ${{ r: 'rock', p: 'paper', s: 'scissors' }[v]}`).join(', ') + '.' : ''}</p>` : ''}`;
}
// One permanent change offered as a slip of parchment. The whole slip is the button.
const TALART = { runner: '3 4 5', twins: '8 8', abacus: '15', small: 'A 2 3', court: 'J Q K', middle: '6 7 8', brush: '♥♥♥', rainbow: '♠♥♣♦', monochrome: '♥♦', even: '2 4 6', odd: '3 5 7', light: '20', underdog: '4', gambler: '+4', patriot: '', poacher: '', hoarder: '', raider: '', crib: '' };
function legTalArt(k) {
  const mine = S.game && S.game.me >= 0 ? S.game.legacy.suits[S.game.me] || [] : [], cn = '<i class="cn"></i>', bk = '<span class="card sm back"></span>';
  if (k === 'patriot') return mine.length ? mine.map((x) => legSuit(x)).join('') : '★';
  if (k === 'poacher') return ['S', 'H', 'C', 'D'].filter((x) => !mine.includes(x)).slice(0, 3).map((x) => legSuit(x)).join('');
  if (k === 'hoarder') return cn + cn + cn;
  if (k === 'raider' || k === 'crib') return bk + bk;
  return `<i class="ta ${/[♠♥♣♦]/.test(TALART[k]) ? 'gl' : ''}">${TALART[k] || '★'}</i>`;
}
function legOffer(o, on, taken, name) {
  const art = o.k === 'talent' ? `<span class="big tal">${legTalArt(o.key)}</span>` : o.card ? `<span class="cards">${lc(o.card, 'mid1')}${o.card2 ? lc(o.card2, 'mid1') : ''}</span>` : o.k === 'purse' ? '<span class="big coins3"><i class="cn"></i><i class="cn"></i><i class="cn"></i></span>' : o.suit ? `<span class="big">${legSuit(o.suit)}</span>` : o.k === 'train' ? `<span class="big up">${S.game.me >= 0 && (LEG.suits[S.game.me] || [])[0] ? legSuit(LEG.suits[S.game.me][0]) : ''}</span>` : '';
  const verb = { recruit: 'Recruit', boost: 'Boost', tear: 'Tear up', wild: 'Turn wild', train: 'Train', twoface: 'Write on it', purse: 'Take the coins', ab: 'Choose', rule: 'Make it the rule', event: 'Choose this twist', burden: 'Give this burden', boon: 'Take this boon', disaster: 'Choose it', pack: 'Bring it', salv: 'Choose', power: 'Choose', talent: legFull() ? 'Replace one' : 'Learn it' }[o.k] || 'Take';
  const body = `${art}<b>${legSay(name)}</b><span class="ds">${legSay(o.desc || '')}</span>`;
  if (taken !== undefined) return legSlip('offer taken', `${body}<em style="--oc:${PCOL[taken]}">Taken by ${legName(taken)}</em>`);
  return on ? legSlip(`offer k-${o.k}`, `${body}<em>${verb}${o.cost ? ` <i class="cn"></i>${o.cost}` : ''}</em>`, o.k === 'talent' && legFull() ? `data-l="swap" data-k="idx" data-i="${o.i}"` : `data-a="legacy" data-i="${o.i}"`) : legSlip(`offer off k-${o.k}`, `${body}${o.cost ? `<em class="dear"><i class="cn"></i>${o.cost}</em>` : ''}`);
}
// The Collapse: the disaster, then salvage, then the deck rebuilt pack by pack.
// What this game is worth in the campaign: double for the finale and for every game from the Collapse on.
const legWorth = () => { const L = S.game.legacy, c = L.camp; return c && (c.game >= c.games || (L.collapse && c.game >= L.collapse.game)) ? 2 : 1; };
function legCollapse(g) {
  const L = g.legacy, C = L.collapse || {}, me = g.me, stage = { disaster: 'Choosing the disaster', salvage: 'Spending salvage', packs: 'Rebuilding the deck' }[C.stage] || '';
  const packs = C.packs && C.packs.length ? `<div class="colpk"><small>The new deck so far</small>${C.packs.map((x) => `<i style="--oc:${PCOL[x.by]}" title="Brought by ${legName(x.by)}">${esc(x.name)}</i>`).join('')}</div>` : '';
  const who = C.waiting && C.waiting.length ? `Waiting for ${esc(C.waiting.join(' and '))}.` : '';
  const mine = L.pick ? '' : C.toPick && me >= 0 && C.toPick[me] ? `You have <b>${C.toPick[me]}</b> pick${C.toPick[me] === 1 ? '' : 's'} left. ` : '';
  return `<div class="ask col"><h2>The Collapse${C.disaster ? `: ${esc(C.disaster.name)}` : ''}</h2><p class="say">${C.disaster ? legSay(C.disaster.desc) + ' ' : ''}${stage ? `<b>${stage}.</b> ` : ''}${mine}${L.pick ? '' : who}</p>${packs}</div>${L.pick ? legPick(g) : ''}`;
}
function legPick(g) {
  const P = g.legacy.pick, NM = { boost: 'Boost this card', recruit: 'Recruit this card', tear: 'Tear this card up' };
  return `<div class="ask"><h2>${legSay(P.title)}</h2>${P.more ? `<p class="say">${P.more} more choice${P.more === 1 ? '' : 's'} after this.</p>` : ''}<div class="slips ${P.opts.length > 5 ? 'many' : ''}">${P.opts.map((o, i) => legOffer({ ...o, i, desc: `${o.desc || ''}` }, true, undefined, o.name || (o.k === 'wild' ? (o.card2 ? 'Turn these cards wild' : 'Turn this card wild') : NM[o.k] || o.k))).join('')}</div></div>`;
}
// With a full set of talents, a new one means giving one up: which one is asked before anything is sent.
let legSwap = null;
const legFull = () => { const g = S.game, L = g.legacy; return g.me >= 0 && L.talents && L.talents[g.me].length >= L.slots[g.me]; };
function legSwapHtml(g, o) {
  if (o.choose) return `<div class="ask"><h2>Sharpen which talent?</h2><p class="say">${legSay(o.desc)}</p><div class="acts"><button class="ghost" data-l="noswap">Go back</button></div><div class="slips">${o.choose.map((t) => legSlip('offer', `<span class="big tal">${legTalArt(t.key)}</span><b>${esc(t.name)}</b><span class="ds">${legSay(t.desc)}</span><em>Sharpen <i class="cn"></i>${o.cost}</em>`, `data-l="drop" data-k="${t.key}"`)).join('')}</div></div>`;
  return `<div class="ask"><h2>Give up which talent?</h2><p class="say">You hold ${g.legacy.slots[g.me]}, the most you can, so this one costs double. ${esc(o.title)} will replace it: ${legSay(o.desc)}</p><div class="acts"><button class="ghost" data-l="noswap">Go back</button></div><div class="slips">${g.legacy.talents[g.me].map((t) => legSlip('offer', `<span class="big tal">${legTalArt(t.key)}</span><b>${esc(t.name)}</b><span class="ds">${legSay(t.desc)}</span><em>Give up</em>`, `data-l="drop" data-k="${t.key}"`)).join('')}</div></div>`;
}
function legDraft(g) {
  const L = g.legacy, D = L.draft, mine = D.turn === g.me && g.me >= 0;
  if (mine && legSwap && legSwap.k === 'idx' && D.row[legSwap.i] && D.row[legSwap.i].by === null) return legSwapHtml(g, D.row[legSwap.i]);
  return `<div class="ask draft"><h2>${D.turn < 0 ? 'Everyone has chosen' : mine ? 'Choose a talent' : `${legName(D.turn)} is choosing a talent`}</h2><p class="say order">${D.order.map((i, k) => `<span class="${i === D.turn ? 'on' : ''}">${legDot(i)}${legName(i)}</span>`).join('<i class="ar">›</i>')}</p>${mine ? `<div class="acts"><span class="say">You have ${L.coins[g.me]} coin${L.coins[g.me] === 1 ? '' : 's'} and ${L.talents[g.me].length} of ${L.slots[g.me]} talents. ${legFull() ? 'A new one replaces one you hold, at double the price.' : 'A talent is yours for the campaign.'}</span><button class="ghost" data-a="legacy" data-i="-1">Pass</button></div>` : ''}<div class="slips">${D.row.map((o) => legOffer(o, mine && o.can && o.by === null, o.by === null ? undefined : o.by, o.title)).join('')}</div></div>`;
}
// The shop between games: buy as much as you can afford, then leave.
function legShopHtml(g) {
  const L = g.legacy, H = L.shop, c = g.me >= 0 ? L.coins[g.me] : 0;
  if (H.done) return `<div class="ask"><h2>The shop</h2><p class="say">Waiting for ${esc(H.waiting.join(' and '))} to finish shopping.</p></div>`;
  if (legSwap && legSwap.k === 'buy' && H.items[legSwap.i] && !H.items[legSwap.i].no && H.items[legSwap.i].choose) return legSwapHtml(g, H.items[legSwap.i]);
  const pic = (o) => (o.key ? `<span class="big tal">${legTalArt(o.key)}</span>` : o.cards.length ? `<span class="cards n${o.cards.length}">${o.cards.map((c) => lc(c, 'mid1')).join('')}</span>` : `<span class="big">${o.k === 'train' ? legSuit((L.suits[g.me] || ['S'])[0]) : o.k === 'star' ? '<i class="bt">★</i>' : LEGSHOPART[o.k] || ''}</span>`);
  return `<div class="ask shop"><h2>The shop</h2><p class="say">Everything here lasts the campaign. Coins you keep come with you.</p><div class="acts"><span class="say">You have <b>${c}</b> coin${c === 1 ? '' : 's'}.</span><button data-a="shopdone">Leave the shop</button></div><div class="slips">${H.items.map((o) => { const body = `${pic(o)}<b>${legSay(o.title)}</b><span class="ds">${legSay(o.desc)}</span>`; return o.no ? legSlip(`offer ${o.got ? 'got' : 'off'}`, `${body}<em class="dear" title="${esc(o.no)}">${o.got ? 'Bought' : `<i class="cn"></i>${o.cost}`}</em>`) : legSlip('offer', `${body}<em>Buy <i class="cn"></i>${o.cost}</em>`, o.choose ? `data-l="swap" data-k="buy" data-i="${o.i}"` : `data-a="shopbuy" data-i="${o.i}"`); }).join('')}</div></div>`;
}
const LEGSHOPART = {
  slot: '<i class="bt">+1</i>',
  sharpen: '<i class="bt">+2</i>',
  toll: '<svg viewBox="0 0 60 50" aria-hidden="true"><path d="M8 48V14h8v34M12 20l44 6v6L12 26z" fill="#7a4a1c"/><circle cx="12" cy="9" r="6" fill="#c99c4c"/><path d="M26 22l6 1v6l-6-1zM40 24l6 1v6l-6-1z" fill="#f4e7c8"/></svg>',
  front: '<svg viewBox="0 0 60 50" aria-hidden="true"><path d="M10 46V22h12v24M24 46V8h13v38M39 46V30h12v16" fill="#7a4a1c"/><path d="M28 5l2.5-4L33 5z" fill="#c99c4c"/></svg>',
  guard: '<svg viewBox="0 0 60 50" aria-hidden="true"><rect x="8" y="8" width="44" height="34" rx="4" fill="#7a4a1c"/><rect x="13" y="13" width="34" height="24" rx="2" fill="none" stroke="#c99c4c" stroke-width="2.5"/><circle cx="30" cy="25" r="7" fill="#c99c4c"/><path d="M30 20v10M25 25h10" stroke="#7a4a1c" stroke-width="2"/><path d="M13 42v5h7v-5M40 42v5h7v-5" fill="#7a4a1c"/></svg>',
};
function legAuction(g) {
  const L = g.legacy, A = L.auc, me = g.me;
  if (A.stage === 'bid') {
    if (me < 0 || A.bid !== null) return `<div class="ask"><h2>The redraw auction</h2>${A.bid !== null ? `<p class="sealed">You bid <b>${A.bid}</b></p>` : ''}<p class="say">Waiting for ${esc(A.waiting.join(' and '))}.</p></div>`;
    const c = L.coins[me];
    return `<div class="ask"><h2>The redraw auction</h2><p class="say">Bid in secret. The one highest bidder pays, then swaps any number of cards. If the top bids tie, nobody redraws and nobody pays.</p><div class="bids"><button class="ghost" data-a="aucbid" data-n="0">Pass</button>${Array.from({ length: Math.min(c, 14) }, (_, n) => `<button class="cn bid" data-a="aucbid" data-n="${n + 1}" aria-label="Bid ${n + 1}">${n + 1}</button>`).join('')}</div><p class="say dimmer">You have ${c} coin${c === 1 ? '' : 's'}.</p></div>`;
  }
  if (A.winner !== me) return `<div class="ask"><h2>The redraw auction</h2><p class="say">${esc(L.aucLast || '')}</p><p class="say">${legName(A.winner)} is choosing cards to swap.</p></div>`;
  return `<div class="ask"><h2>You won the redraw</h2><p class="say">Click the cards in your hand that you want to swap. You must keep whatever you draw.</p><button data-a="aucgo">${aucSel.length ? `Swap ${aucSel.length} card${aucSel.length === 1 ? '' : 's'}` : 'Keep them all'}</button></div>`;
}
function legDealers(g) {
  const L = g.legacy, mine = L.sr.p === g.me;
  return `<div class="ask"><h2>Dealer’s choice</h2><div class="cards">${lc(g.starter)}</div>${mine ? `<p class="say">Pay ${L.srCost} coins to turn a new starter? You must keep the new one.</p><div class="acts"><button class="ghost" data-a="srno">Keep it</button><button data-a="sryes">Pay ${L.srCost} and redraw</button></div>` : `<p class="say">${legName(L.sr.p)} may pay ${L.srCost} coins to turn a new starter.</p>`}</div>`;
}
const legSuitsIn = (L, i) => (L.suits[i] || []).map((x) => legSuit(x, 'in')).join('');
function legShow(g) {
  const L = g.legacy || { suits: [], waiting: [] }, me = g.me;
  let head = '';
  if (g.over) {
    const w = g.winners.map(legName), c = L.camp;
    head = `<div class="victory"><h1>${L.kind === 'coop' ? (g.winners.length ? 'The team wins this game' : 'The team falls short') : g.winners.length > 1 ? `${w.join(' and ')} tie` : `${w[0]} wins`}</h1>${c ? `${L.comp && g.places ? `<p class="say">Placing points${legWorth() > 1 ? ' (double)' : ''}: ${g.players.map((_, i) => i).sort((a, b) => g.places[a] - g.places[b]).map((i) => `${legName(i)} <b>+${(g.players.length - g.places[i]) * legWorth()}</b>`).join(', ')}.</p>` : ''}<p class="say">${c.game < c.games ? `Game ${c.game} of ${c.games} is done. The next game starts from this deck.` : 'That was the last game of the campaign.'}</p>` : g.sudden ? '<p class="say">Sudden end: the dealer’s hand and crib both scored 0.</p>' : ''}${S.host === S.you ? `<button data-a="lobby">${c ? 'To the campaign page' : 'Back to the lobby'}</button>` : '<p class="say">Waiting for the host.</p>'}</div>`;
  }
  let res = '';
  if (g.show) {
    const best = Math.max(...g.show.hands.map((h) => h.total + (L.extra || []).filter((x) => x.p === h.p).reduce((a, x) => a + x.n, 0)));
    const ps = (n) => `${n} point${Math.abs(n) === 1 ? '' : 's'}`, got = (n) => `<strong>${g.show.reference ? 'Worth ' + ps(n) : (n >= 0 ? '+' : '−') + ps(Math.abs(n))}</strong>`;
    const ex = (i) => (L.extra || []).filter((x) => x.p === i), sum = (h, i) => h.total + (i >= 0 ? ex(i).reduce((a, x) => a + x.n, 0) : 0);
    const one = (title, col, h, i) => `<div class="res ${i >= 0 && sum(h, i) === best && best > 0 ? 'best' : ''} ${i >= 0 && g.pending.includes(i) && !g.over ? 'act' : ''}" style="--oc:${col}" ${i >= 0 ? `data-seat="${i}"` : ''}><div class="rh"><b>${title}</b>${i >= 0 && L.coins ? `<span class="rc" data-coin="${i}" title="Coins"><i class="cn"></i><b data-fl="s_c${i}">${L.coins[i]}</b></span>` : ''}</div>${i >= 0 && !g.legacy ? `<div class="chips">${ordChips(g, i)}${ordGaps(g, i)}</div>` : ''}${legRow(h.cards.map((c) => lc(c, 'sm', c === h.mystery ? '<span class="who">mystery</span>' : h.bonus && h.bonus.includes(c) ? '<span class="who">bonus</span>' : '')).join(''), h.cards.length, 'tight')}${h.speed && h.speed.length ? `<p>${h.speedFrom != null ? `Crib from ${legName(h.speedFrom)}: ${h.speedScore}` : `Speed crib ${h.speedScore}`}, included above</p>${legRow(h.speed.map((c) => lc(c, 'sm')).join(''), h.speed.length, 'tight')}` : ''}<p>${legPartsTxt(h.parts)}${i >= 0 ? ex(i).map((x) => ` · <b class="xt">${legSay(x.why.replace(/ \(.*/, ''))} ${x.n}</b>`).join('') : ''}${h.wild && h.wild.length ? ` · Joker as ${h.wild.map(cardText).join(', ')}` : ''}${h.gambleCard ? ` · Gamble card ${cardText(h.gambleCard)}` : ''}</p><div class="tot1">${got(sum(h, i))}${i >= 0 ? `<span class="pts"><b data-fl="s${i}">${g.players[i].score}</b> total</span>` : ''}</div></div>`;
    const cr = g.show.crib, st = [...new Set(g.show.hands.map((h) => h.starter).concat(cr.starter ? [cr.starter] : []))];
    res = `<div class="shows"><div class="res st"><div class="rh"><b>Starter</b></div><div class="cards tight">${st.map((c) => lc(c, 'sm')).join('')}</div></div>${g.show.hands.map((h) => one(`${legSuitsIn(L, h.p)}${legName(h.p)}`, PCOL[h.p], h, h.p)).join('')}${cr.cards.length || cr.total ? one(`${legName(cr.owner)}’s crib`, '#c79a4b', cr, -1) : ''}</div>${g.show.reference && !cr.notes.length ? '<p class="say dimmer">The game ended during pegging, so these hands are only for reference.</p>' : ''}${cr.flip ? `<p class="say">Top card: ${esc(cardText(cr.flip))}</p>` : ''}${cr.notes.length ? `<p class="say cnotes">${cr.notes.map(esc).join(' ')}</p>` : ''}`;
  }
  let next = '';
  if (!g.over) {
    if (L.pick) next = legPick(g);
    else if (L.draft) next = legDraft(g);
    if (!L.pick && L.waiting.length && !L.draft) next += `<p class="say">Waiting for ${esc(L.waiting.join(' and '))} to pick.</p>`;
    const [, action] = phasePrompt(g), busy = L.pick || (L.draft && L.draft.turn >= 0) || L.waiting.length;
    if (me >= 0 && !busy) next = `<div class="acts nexth">${action}</div>` + next + (g.legacy ? '' : ordShop(g)); // above the draft row, so it is always in view
  }
  return `<div class="showing">${head}${res}${next}</div>`;
}
// ---------- your seat ----------
let TAL = null; import('./talents.js' + ((document.currentScript && document.currentScript.src.match(/\?.*/)) || [''])[0]).then((m) => { TAL = m.TALENTS; }).catch(() => {}); // the same scoring the server uses
// Which of your talents the cards you are keeping already earn, before the starter. Null while you are still choosing.
function legLit(g) {
  const L = g.legacy, me = g.me; if (!TAL || g.phase !== 'discard' || !g.need) return null;
  const kept = g.hand.filter((c) => !sel[c]); if (kept.length !== g.hand.length - (g.need.crib + (g.need.side || 0)) || kept.length === g.hand.length) return null;
  const real = kept.filter((c) => 'SHDC'.includes(c[1])), rk = (c) => 'A23456789TJQKG'.indexOf((L.face && L.face[c]) || c[0]) + 1, r = real.map(rk), have = Array(16).fill(0); r.forEach((v) => have[v]++);
  let runs = 0, len = 0, ways = 1, fifteens = 0, pairs = 0; for (let v = 1; v <= 14; v++) if (have[v]) { len++; ways *= have[v]; pairs += have[v] * (have[v] - 1) / 2; } else { if (len >= 3) runs += ways; len = 0; ways = 1; }
  for (let m = 1; m < 1 << r.length; m++) if (r.reduce((a, v, i) => a + (m & (1 << i) ? (v === 14 ? 15 : Math.min(10, v)) : 0), 0) === 15) fifteens++;
  const ow = real.map((c) => legCard(c)), x = { r, s: real.map((c) => c[1]), n: real.length, runs, pairs, fifteens, total: 99, plain: 99, own: ow.filter((o) => o && (o.wild || o.owner === me)).length, rival: ow.filter((o) => o && !o.wild && o.owner !== null && o.owner !== me).length, coins: L.coins ? L.coins[me] : 0, players: g.players.length, cribMine: false, cribTotal: 99, guess: false };
  return Object.fromEntries(L.talents[me].map((t) => { const v = TAL[t.key] ? TAL[t.key][2](x) : 0; return [t.key, v ? v + (t.sharp || 0) : 0]; }));
}
function legMyTalents(g) {
  const L = g.legacy; if (!L.talents || !L.has.draft) return '';
  const lit = legLit(g), T = L.talents[g.me];
  return `<div class="tals">${T.map((t) => `<span class="tl ${lit && lit[t.key] ? 'lit' : ''} ${t.sharp ? 'shp' : ''}" title="${esc(t.desc + (t.sharp ? ` Sharpened: pays ${t.sharp} more.` : ''))}"><b>${esc(t.name)}</b>${lit && lit[t.key] ? `<i>+${lit[t.key]}</i>` : t.sharp ? '<i class="sh">◆</i>' : ''}</span>`).join('')}${Array.from({ length: Math.max(0, L.slots[g.me] - T.length) }, () => '<span class="tl none" title="An empty place for a talent. One can be bought at the end of each round.">Empty</span>').join('')}</div>`;
}
function legSeat(g) {
  const L = g.legacy, me = g.me;
  if (g.phase === 'show' || g.over) return g.show ? '' : `<div class="seat0 short">${legPlate(g, me)}</div>`;
  if (g.phase === 'collapse') return `<div class="seat0 short">${legPlate(g, me)}</div>`; // no cards until the deck is rebuilt
  if (L.shop && !L.pick) return `<div class="seat0 short">${legPlate(g, me)}</div>`; // the new hand waits until you leave the shop
  let [prompt, action] = phasePrompt(g), cards = handCards(g);
  if (L.pick) { prompt = 'Choose above.'; action = ''; } // a pending choice comes before the auction and the starter
  else if (L.auc && L.auc.stage !== 'bid' && L.auc.winner === me) {
    const key = g.hand.slice().sort().join(); if (key !== aucHand) { aucHand = key; aucSel = []; }
    cards = handOrder(g.hand).map((c) => cardHtml(c, aucSel.includes(c) ? 'sel' : '', aucSel.includes(c) ? '<span class="bd">SWAP</span>' : '', 'data-a="aucsel"')).join('');
    prompt = 'Click the cards to swap.';
  } else if (L.auc) prompt = L.auc.bid === null ? 'Place your bid.' : 'Waiting for the other bids.';
  else if (L.sr) prompt = L.sr.p === me ? 'Keep the starter, or pay for a new one?' : `${legName(L.sr.p)} is deciding on the starter.`;
  if (L.canFlip) action += ` <button class="ghost flipb" data-a="flip" title="${esc(`You hold ${g.hand.filter((c) => L.alt[c]).map(cardNameJs).join(', ')}. ${L.flipped ? 'They count as their second value this hand.' : 'Flip to use their second value this hand.'} The choice locks when you discard.`)}">${L.flipped ? 'Turn hand back' : 'Flip hand'}</button>`;
  const mine = g.pending.includes(me), n = g.hand.length + g.bonus.length + (g.mystery && !g.show ? 1 : 0);
  return `<div class="seat0"><div class="mycol">${legMyTalents(g)}${legPlate(g, me)}</div><div class="handw"><div class="todo ${mine ? 'act' : ''}"><p>${prompt}</p><div class="acts">${action}</div>${g.hand.length > 1 ? `<button class="lnk" data-a="sort" aria-pressed="${sortHand}">${sortHand ? 'Sorted by rank' : 'Sort by rank'}</button>` : ''}</div>
    <div class="hrow">${legRow(legSpan(cards), n, 'hand')}${g.speed && g.speed.length ? `<div class="spd"><span class="lbl">${g.speedFor >= 0 ? `Crib for ${legName(g.speedFor)}` : 'Speed crib'}</span>${legRow(g.speed.map((c) => lc(c, 'sm')).join(''), g.speed.length, 'tight')}</div>` : ''}${g.benched && g.benched.length ? `<div class="spd"><span class="lbl">Banned: counts at the show</span>${legRow(g.benched.map((c) => lc(c, 'sm')).join(''), g.benched.length, 'tight')}</div>` : ''}</div></div></div>`;
}
// ---------- the side columns ----------
const legHead = (t, sub = '') => `<h3>${t}${sub ? ` <small>${sub}</small>` : ''}</h3>`;
function legLeft(g) {
  const L = g.legacy, c = L.camp, co = L.kind === 'coop';
  let h = '';
  if (c) h += legHead('Campaign') + (co ? `<p class="ln">Team wins <b>${c.teamWins || 0}</b> of ${c.col ? 4 : 3} needed.</p>${L.collapse ? `<p class="ln quiet">${L.collapse.done ? `After ${esc(L.collapse.disaster ? L.collapse.disaster.name : 'the Collapse')}: games count double.` : `Something is coming with game ${L.collapse.game}.`}</p>` : ''}` : `<div class="stand">${g.players.map((p, i) => ({ i, s: (c.score || c.wins)[i], w: c.wins[i], t: c.points[i] })).sort((a, b) => b.s - a.s || b.t - a.t).map((x) => `<div>${legDot(x.i)}<span>${legName(x.i)}</span><b class="cs" title="${x.s} placing points, ${x.w} game${x.w === 1 ? '' : 's'} won">${x.s}</b></div>`).join('')}</div>`);
  if (L.boxes.length) h += legHead('Sealed boxes') + L.boxes.map((b) => `<div class="bx ${b.open ? 'open' : ''}" title="${b.open ? esc((b.why ? `Trigger: ${b.why} | ` : '') + b.desc) : 'What is inside stays secret until it opens.'}">${LEGCHEST(b.open)}<span>${b.open ? `<b>${esc(b.name)}</b> Opened in game ${b.open}.` : `Opens when ${esc(b.cond.charAt(0).toLowerCase() + b.cond.slice(1))}.`}</span></div>`).join('');
  const sigs = Object.entries(L.sig);
  if (sigs.length) h += legHead('Signature cards') + sigs.map(([k, v]) => { const o = legCard(k), ow = o && o.owner !== null ? o.owner : null; return `<div class="sg ${v.captured ? 'used' : ''}" title="${esc(cardTip(k))}">${lc(k, 'sm').replace(/title="[^"]*"/, '')}<span><b>${esc(v.name)}</b>${v.ab ? `${esc(v.ab)} <i class="strs">${'★'.repeat(Math.min(3, v.stars))}${'☆'.repeat(Math.max(0, 3 - v.stars))}</i>` : ''}${v.captured ? '<small>Captured</small>' : ''}</span></div>`; }).join('');
  if (L.kind === 'coop' && L.scars.length) h += legHead('Scars') + L.scars.map((o) => { const m = MODS.find((x) => x[0] === o.key) || [0, o.key, '']; return `<p class="ln" title="${esc(m[2])}"><b>${esc(m[1])}</b> since hand ${o.hand}</p>`; }).join('');
  if (L.chapters.length) { const won = L.trophies.filter((t) => t.by !== null).length; h += legHead('Chapters') + legSeals(L.chapters, L.collapse) + (L.feats.length ? '' : '<p class="ln quiet">This is plain cribbage. Chapter 1 opens once everyone has dealt.</p>') + `<p class="ln trl" title="${esc(L.trophies.map((t) => `${t.name}: ${t.desc}${t.by === null ? '' : ` (${g.players[t.by].name})`}`).join(' | '))}"><i class="cup"></i>Trophies: <b>${won}</b> of ${L.trophies.length} won. See the rules.</p>`; }
  return h;
}
function legRight(g) {
  const L = g.legacy, me = g.me, mine = me >= 0 ? L.suits[me] || [] : [], ended = g.phase === 'show' || g.over;
  let h = '';
  const note = (cls, small, title, text, tip = '') => `<div class="note ${cls}" ${tip ? `title="${esc(tip)}"` : ''}><small>${small}</small>${title ? `<b>${title}</b>` : ''}${text ? `<span>${text}</span>` : ''}</div>`;
  if (ended) {
    const now = L.book.filter((b) => b.hand === L.hand && L.hand > 0 && (!L.camp || b.game === L.camp.game)).map((b) => b.text);
    if (now.length) h += legHead('Changed this hand') + now.map((x) => `<p class="ln">${legSay(x)}</p>`).join('');
    if (L.notes.length) h += legHead(L.comp ? 'Coins and bonuses' : 'Bonus points') + L.notes.map((x) => `<p class="ln">${legSay(x)}</p>`).join('');
  }
  if (L.mission) h += note('mi', 'Mission', esc(L.mission.text), L.mission.done.length ? `Done by ${L.mission.done.map(legName).join(', ')}.` : L.comp ? 'Do it to pick a talent sooner.' : 'Do it for an extra pick.');
  if (L.has.draft && L.nextDraft !== null && !ended) h += note('', 'Talents', '', L.nextDraft ? `The next choice is ${L.nextDraft === 1 ? 'after the next hand' : `in ${L.nextDraft + 1} hands`}.` : 'Choose one after this hand.');
  if (L.event) h += note('ev', 'Event', esc(L.event.name), legSay(L.event.desc));
  for (const x of L.boons || []) h += note('bu', x.p === me ? 'Your boon' : `${legName(x.p)}’s boon`, esc(x.name), legSay(x.desc));
  if (L.burden) h += note('bu', L.burden.p === me ? 'Your burden' : `${legName(L.burden.p)}’s burden`, esc(L.burden.name), legSay(L.burden.desc), `Chosen by ${g.players[L.burden.by].name}.`);
  if (L.reset) h += note('ev', L.reset === 'blank' ? 'Clean Slate' : 'Land grab', '', L.reset === 'blank' ? 'No card belongs to anyone this hand.' : 'Score in pegging with an unclaimed card to own it. Owners collect 1 coin when others play their cards.');
  else if (mine.length) h += note('ys', 'Your suit', mine.map((x) => `<i class="ms" style="--oc:${PCOL[me]}">${legSuit(x)}</i>`).join(''), L.comp ? 'Pays you 1 coin when another player plays it.' : `+1 each time it scores, up to ${L.caps.peg} in pegging and ${L.caps.show} at the show.`);
  for (const p of L.powers) if (p.owner === me && me >= 0) h += note('po', `Your power, level ${p.lvl}`, esc(p.name), legSay(p.desc));
  if (L.wildFives || L.wildRank) h += note('ev', 'Wild cards', L.wildRank ? `${esc(RANKS['A23456789TJQK'.indexOf(L.wildRank) + 1] || L.wildRank)} are wild` : 'Fives are wild', 'They count as every suit, so nobody owns them.');
  if (L.leader !== null && L.leader !== undefined) h += note('', 'Bounty', '', L.leader === me ? 'You lead the campaign. Any hand that beats yours at the show scores 2.' : `Beat ${legName(L.leader)}’s hand at the show for 2.`);
  if (L.rules.length) h += legHead('Rules in force') + `<div class="rl">${L.rules.map((r) => `<span class="chip" title="${esc(r.desc)}">${esc(r.name)}</span>`).join('')}</div>`;
  if (L.aucLast && !L.auc && !ended) h += `<p class="ln">${esc(L.aucLast)}</p>`;
  return `<div class="notes" data-keep="r">${h}</div><div class="talk">${legHead('Table talk')}<div class="tlog" id="log">${g.log.map((l) => `<div>${legSay(l)}</div>`).join('')}</div></div>`;
}
// ---------- the book: rules, the whole deck, and the history ----------
function legBookFill() {
  const g = S.game, L = g.legacy, b = $('legbookBody');
  document.querySelectorAll('#legbook [data-tab]').forEach((x) => x.setAttribute('aria-selected', x.dataset.tab === legTab));
  const top = b.scrollTop, p = (t, d) => `<p><b>${legSay(t)}</b> ${legSay(d)}</p>`;
  if (legTab === 'rules') {
    const on = MODS.filter(([k]) => g.cfg.mods[k]);
    b.innerHTML = `<div class="cols">${`<section><h3>The base game</h3>${p(MODES[g.cfg.mode][0] + '.', MODES[g.cfg.mode][1])}</section>`}
      ${L.chapters.length ? `<section><h3>Chapters</h3>${L.chapters.map((c, i) => (c.open ? `<h4>Chapter ${i + 1}: ${esc(c.title)}</h4>${c.items.map((f) => p(f.name + '.', f.desc)).join('')}` : `<h4>Chapter ${i + 1}</h4><p><i>Sealed. ${esc(c.when)}.</i></p>`)).join('')}</section><section><h3>Trophies</h3><p>The first player to do each of these holds it for the campaign, and starts every later game 1 point up.</p>${legTrophies(L.trophies, legName)}</section>` : L.feats.length ? `<section><h3>In this game</h3>${L.feats.map((f) => p(f.name + '.', f.desc)).join('')}</section>` : ''}
      ${L.talents && L.talents.some((t) => t.length) ? `<section><h3>Talents</h3>${g.players.map((x, i) => L.talents[i].map((t) => `<p>${legDot(i)}<b>${esc(t.name)}</b> (${legName(i)}). ${legSay(t.desc)}</p>`).join('')).join('')}</section>` : ''}
      ${L.collapse && L.collapse.done ? `<section><h3>The Collapse</h3>${p((L.collapse.disaster ? L.collapse.disaster.name : 'The Collapse') + '.', `${L.collapse.disaster ? L.collapse.disaster.desc + ' ' : ''}The deck was rebuilt from packs, and a card belongs to whoever brought it. Games now count double. A talent you held before costs half to learn again.`)}${g.players.map((x, i) => { const m = (L.collapse.packs || []).filter((k) => k.by === i).map((k) => k.name); return m.length ? p(x.name + ' brought', m.join(', ') + '.') : ''; }).join('')}${L.collapse.scav ? p('Scavenged.', L.collapse.scav.join(', ') + '. These belong to their suits.') : ''}${L.collapse.gone && L.collapse.gone.length ? p('Gone.', L.collapse.gone.join(', ') + '.') : ''}</section>` : L.collapse ? `<section><h3>Still sealed</h3>${p('Game ' + L.collapse.game + '.', 'Something is coming. Games from then on count double.')}</section>` : ''}
      ${L.rules.length ? `<section><h3>Rules you have changed</h3>${L.rules.map((r) => p(r.name + '.', `${r.desc} ${r.by < 0 ? 'From a sealed box' : `Chosen by ${g.players[r.by].name}`}.`)).join('')}</section>` : ''}
      ${on.length ? `<section><h3>Variants in play</h3>${on.map(([, n, d]) => p(n + '.', d)).join('')}</section>` : ''}
      ${L.powers.length ? `<section><h3>Suit powers</h3>${L.powers.map((x) => `<p>${legSuit(x.suit, 'in')} <b>${esc(x.name)}</b>, level ${x.lvl}${x.owner != null ? `, held by ${legName(x.owner)}` : ''}. ${legSay(x.desc)}</p>`).join('')}</section>` : ''}
      ${Object.keys(L.sig).length ? `<section><h3>Signature cards</h3>${Object.entries(L.sig).map(([c, v]) => p(`${v.name}.`, v.ab ? `${v.ab}: ${v.abDesc}` : `Scores ${L.sigPts} every time its owner plays it.`)).join('')}</section>` : ''}</div>`;
  } else if (legTab === 'deck') {
    const T = new Set(L.torn), own = g.players.map(() => 0); let wild = 0, free = 0;
    const cell = (c) => { if (T.has(c)) return `<span class="torn" title="${esc(cardNameJs(c))}: torn up">${cardNameJs(c)}</span>`; const o = legCard(c); if (o.wild) wild++; else if (o.owner !== null) own[o.owner]++; else free++; return lc(c, 'sm'); };
    const built = L.collapse && L.collapse.deck, RO = 'A23456789TJQKG';
    const rows = built ? ['S', 'H', 'C', 'D'].map((u) => `<div class="dr">${built.filter((c) => c[1] === u && c[0] !== 'X').sort((a, b) => RO.indexOf(a[0]) - RO.indexOf(b[0])).map(cell).join('')}</div>`).join('') + (built.some((c) => c[0] === 'X') ? `<div class="dr">${built.filter((c) => c[0] === 'X').map((c) => lc(c, 'sm')).join('')}</div>` : '')
      : ['S', 'H', 'C', 'D'].map((u) => `<div class="dr">${('A23456789TJQK' + (g.cfg.mods.gods ? 'G' : '')).split('').map((r) => cell(r + u)).join('')}</div>`).join('');
    b.innerHTML = `<div class="deckall">${rows}</div><p class="tally">${L.has.suits || !L.comp ? g.players.map((x, i) => `<span>${legDot(i)}${legName(i)} ${own[i]}</span>`).join('') + (wild ? `<span>Wild ${wild}</span>` : '') + (free ? `<span>Unowned ${free}</span>` : '') + (T.size ? `<span>Torn up ${T.size}</span>` : '') : 'Nobody owns any cards yet.'}</p>${built ? `<p class="say">The deck was rebuilt after the Collapse: ${built.length} cards.${L.collapse.gone && L.collapse.gone.length ? ` There are no ${esc(L.collapse.gone.join(', '))}.` : ''}</p>` : ''}<p class="say">Hover over a card to see everything that has happened to it.</p>`;
  } else b.innerHTML = (L.collapse && L.collapse.before ? (() => { const B = L.collapse.before, su = (x) => legSuit(x.suit, 'in') + ' level ' + x.lvl;
      return `<section class="before"><h3>Before the Collapse</h3><div class="bf">${B.players.map((x, i) => `<div style="--oc:${PCOL[i]}"><b>${legDot(i)}${legName(i)}</b><p>${x.talents.length ? esc(x.talents.join(', ')) : 'No talents'}${x.slots > 4 ? ', with a fifth slot' : ''}.</p>${x.powers.length ? `<p>Power: ${x.powers.map(su).join(', ')}.</p>` : ''}<p>${x.cards} cards owned${L.comp ? `, ${x.coins} coins` : ''}.</p>${L.collapse.salvage ? `<p class="sv">Salvage: ${L.collapse.salvage[i]}</p>` : ''}</div>`).join('')}</div><p class="say">${B.rules.length ? `Rules in force: ${esc(B.rules.join(', '))}. ` : ''}${B.scars ? `${B.scars} scar${B.scars === 1 ? '' : 's'}. ` : ''}${B.wild ? `${B.wild} wild cards. ` : ''}${B.torn ? `${B.torn} torn up. ` : ''}${L.collapse.halved ? `${legName(L.collapse.halved.p)}’s lead was halved: ${L.collapse.halved.from} placing points became ${L.collapse.halved.to}.` : ''}</p></section>`; })() : '') + (L.book.length ? `<ol class="hist">${L.book.slice().reverse().map((x) => `<li><small>${x.game ? `Game ${x.game}${x.hand ? ', hand ' + x.hand : ''}` : x.hand ? 'Hand ' + x.hand : 'Start'}</small><span>${legSay(x.text)}</span></li>`).join('')}</ol>` : '<p>Nothing has changed yet.</p>');
  b.scrollTop = top;
}

// ---------- the campaign page (before, between and after games) ----------
function legCampaign() {
  const c = S.camp, host = S.host === S.you, cfg = S.cfg, dis = host ? '' : 'disabled', going = c && !c.done && c.played > 0, done = c && c.done, kind = c && !c.done && c.played ? c.kind : cfg.legacy.kind, laps = cfg.legacy.laps, n = S.seats.length;
  LEG = null;
  const on = MODS.filter(([k]) => cfg.mods[k]).map((x) => x[1]);
  const seats = S.seats.map((x, i) => `<div class="st1" style="--oc:${PCOL[i]}"><span class="med"><span>${esc(x.name.replace(/^Bot /, '').slice(0, 1).toUpperCase())}</span></span><b>${esc(x.name)}</b><small>${x.you ? 'You' : x.bot ? 'Bot' : x.on ? 'Ready' : 'Offline'}</small>${host && !x.you && !going ? `<button class="lnk" data-a="remove" data-i="${i}">Remove</button>` : ''}</div>`).join('') + (going ? '' : Array.from({ length: 4 - n }, () => (host ? '<button class="st1 free" data-a="addbot">Add a bot</button>' : '<div class="st1 free">Empty seat</div>')).join(''));
  const colG = !c ? 4 : c.collapse ? c.collapse.game : 0, dbl = (i) => i === 4 || (colG && i + 1 >= colG); // a new campaign has the Collapse; one saved before it does not
  const track = Array.from({ length: 5 }, (_, i) => { const r = c && c.results[i], next = !done && i === (c ? c.played : 0), w = r ? r.winners : []; return `<div class="gc ${r ? 'done' : next ? 'next' : ''}" style="${r && w.length ? `--oc:${c.kind === 'coop' ? '#7dbd68' : PCOL[w[0]]}` : ''}"><i>${i + 1}</i><b>${r ? (c.kind === 'coop' ? (w.length ? 'Won' : 'Lost') : w.map((k) => esc(S.seats[k] ? S.seats[k].name : '?')).join(' and ')) : i === 4 ? 'Finale' : colG && i + 1 === colG ? 'Sealed' : next ? 'Next' : ''}</b><small>${r ? r.scores.join(' · ') + (dbl(i) ? ' · double' : '') : dbl(i) ? 'counts double' : ''}</small></div>`; }).join('');
  const choice = (k, t, d) => `<button class="slip mode ${kind === k ? 'on' : ''}" data-l="kind" data-k="${k}" ${dis} aria-pressed="${kind === k}"><b>${t}</b><span>${d}</span></button>`;
  let mid;
  if (done) mid = `<div class="victory"><h1>${c.kind === 'coop' ? (c.champs.length ? 'The team won the campaign' : 'The team lost the campaign') : c.champs.map((i) => esc(S.seats[i] ? S.seats[i].name : '?')).join(' and ') + ' won the campaign'}</h1>${c.kind === 'coop' ? '' : `<p class="say">Placing points: ${S.seats.map((x, i) => i).sort((a, b) => c.score[b] - c.score[a] || c.points[b] - c.points[a]).map((i) => `${esc(S.seats[i].name)} <b>${c.score[i]}</b>`).join(', ')}.</p>`}</div>${c.epi ? legEpilogue(c, S.seats.map((x) => esc(x.name))) : ''}`;
  else if (going) mid = `<div class="midrow"><div class="slip stands"><small>Standings</small>${c.kind === 'coop' ? `<p>The team has <b>${c.teamWins}</b> of the ${c.need || 3} wins it needs.</p>` : ''}<table><tr><th></th>${c.kind === 'coop' ? '' : '<th>Placing</th><th>Wins</th>'}<th>Pegged</th></tr>${S.seats.map((x, i) => ({ x, i })).sort((a, b) => c.score[b.i] - c.score[a.i] || c.points[b.i] - c.points[a.i]).map(({ x, i }) => `<tr><td>${legDot(i)}${esc(x.name)}</td>${c.kind === 'coop' ? '' : `<td><b>${c.score[i]}</b></td><td>${c.wins[i]}</td>`}<td>${c.points[i]}</td></tr>`).join('')}</table>${c.kind === 'coop' ? '' : `<p>Each game pays by place: ${Array.from({ length: c.n }, (_, k) => c.n - k).join(', ')}. Highest placing total takes the campaign.</p>`}</div>${c.chapters ? `<div class="slip chbox"><small>Chapters</small>${legSeals(c.chapters, c.collapse)}${c.sealed ? `<p>${c.sealed} sealed box${c.sealed === 1 ? '' : 'es'} still to open.</p>` : ''}</div><div class="slip trbox"><small>Trophies</small><div class="trs">${legTrophies(c.trophies, (i) => esc(S.seats[i] ? S.seats[i].name : '?'))}</div></div>` : ''}</div>${c.collapse ? `<p class="say colnote">${c.collapse.done ? `After ${esc(c.collapse.disaster || 'the Collapse')} the deck has ${c.collapse.cards} cards${c.collapse.gone.length ? `, with no ${esc(c.collapse.gone.join(', '))}` : ''}. Games now count double.${c.halved ? ` ${esc(S.seats[c.halved.p] ? S.seats[c.halved.p].name : '?')}’s lead was halved: ${c.halved.from} placing points became ${c.halved.to}.` : ''}` : `Something is coming with game ${c.collapse.game}. Games from then on count double.`}</p>` : ''}<p class="say">The campaign is saved at this table. Come back any time with code <b>${esc(S.code)}</b> and the same names.</p>`;
  else mid = `<div class="slips two">${choice('comp', 'Competitive', 'Starts as plain cribbage. A sealed chapter opens with each game and adds something new. Collect talents, your own scoring rules, and build your hands around them. After game 3 something breaks, and games 4 and 5 count double. Every game pays by place, and the highest total takes the campaign.')}${choice('coop', 'Co-op', 'Everyone plays against a rising goal, with everything in play from the first hand. Falling behind leaves scars. After game 3 something breaks, and games 4 and 5 count double. The team needs 4 wins.')}</div>`;
  return `<div class="camp"><header class="top"><span class="cd" title="Table code">${esc(S.code)}</span><button class="ghost" data-a="copy">Copy invite link</button><span class="sp"></span><span id="conn"></span>${host ? '<button class="ghost" data-l="exit">Ordinary game</button>' : ''}<button class="ghost" data-a="leave">Leave</button></header>
  <main data-keep="c" class="${going ? 'mid-c' : done ? 'end-c' : ''}"><h1 class="mast">Legacy</h1><p class="say lead">Five games with one deck. What changes stays changed.</p>${S.note ? `<p class="note1">${esc(S.note)}</p>` : ''}
  <div class="track">${track}</div>${mid}
  <div class="seats1">${seats}</div>
  <div class="goes">${done ? `<div class="seg" role="group" aria-label="Kind of campaign">${[['comp', 'Competitive'], ['coop', 'Co-op']].map(([k, t]) => `<button data-l="kind" data-k="${k}" class="${kind === k ? 'on' : ''}" aria-pressed="${kind === k}" ${dis}>${t}</button>`).join('')}</div>` : ''}${`<div class="seg" role="group" aria-label="Deals each"><span>Deals each</span>${[2, 3, 4].map((t) => `<button data-l="laps" data-k="${t}" class="${laps === t ? 'on' : ''}" aria-pressed="${laps === t}" ${dis}>${t}</button>`).join('')}<span>${n > 1 ? `${laps * n} hands a game` : ''}</span></div>`}${host ? `<button class="go1" data-a="start" ${n < 2 ? 'disabled' : ''}>${done ? 'Start a new campaign' : `Start game ${c ? c.played + 1 : 1}`}</button>` : '<p class="say">Waiting for the host to start.</p>'}</div>
  ${host && n < 2 ? '<p class="say">You need at least 2 players. Add a bot or send the invite link.</p>' : ''}
  ${on.length || cfg.mode !== 'standard' ? `<p class="say vars">${cfg.mode !== 'standard' ? `Playing ${esc(MODES[cfg.mode][0])}. ` : ''}${on.length ? `Variants also on: ${on.map(esc).join(', ')}. ${host ? '<button class="lnk" data-a="clearmods">Turn them off</button>' : ''}` : ''}</p>` : ''}
  ${host && c && !c.done && c.played ? '<button class="lnk ab" data-a="campreset">Abandon this campaign</button>' : ''}</main></div>`;
}
function legEpilogue(c, names) {
  const e = c.epi, R = e.records, sec = (t, x) => (x ? `<section class="slip"><small>${t}</small>${x}</section>` : ''), li = (b, t) => `<p><b>${b}</b> ${t}</p>`;
  const recs = [R.play && li('Biggest play.', `${esc(R.play.who)}, ${R.play.n} with the ${legSay(R.play.card)} in game ${R.play.game}. ${legSay(R.play.what)}`), R.hand && li('Best hand.', `${esc(R.hand.who)}, ${R.hand.n} in game ${R.hand.game}.`), R.stolen && li('Most stolen from.', `${esc(R.stolen.who)}, ${R.stolen.n} coins.`), R.spent && li('Biggest bidder.', `${esc(R.spent.who)}, ${R.spent.n} coins.`)].filter(Boolean).join('');
  return `<div class="epi">${sec('The final deck', `<div class="terr">${names.map((_, i) => `<i style="flex:${e.territory[i]};background:${PCOL[i]}"></i>`).join('')}<i style="flex:${e.free + e.wild + e.torn};background:rgba(0,0,0,.18)"></i></div>${names.map((x, i) => `<p>${legDot(i)}${x} <b>${e.territory[i]}</b> cards</p>`).join('')}<p>${e.free} unowned, ${e.wild} wild, ${e.torn} torn up${e.cleanSlate ? ', after a Clean Slate' : ''}.</p>`)}
  ${sec('Talents', (e.talents || []).filter((t) => t.list.length).map((t) => li(`${esc(t.who)}.`, t.list.map(esc).join(', '))).join(''))}
  ${sec('Trophies', (e.trophies || []).map((t) => li(`${esc(t.name)}.`, `${esc(t.who || '?')}, game ${t.game}.`)).join(''))}
  ${sec('Records', recs)}
  ${sec('Signature cards', e.sigs.map((x) => li(`${legSay(x.name)}.`, `${x.ab ? esc(x.ab) + '.' : ''}${x.owner && x.owner !== x.by ? ` Ended with ${esc(x.owner)}.` : ''}${x.ab ? ` Used ${x.stars}, captured ${x.caps}.` : ''}`)).join(''))}
  ${sec('Suit powers', e.powers.map((p) => `<p>${legSuit(p.suit, 'in')} <b>${esc(p.name)}</b> level ${p.lvl}${p.owner ? `, held by ${esc(p.owner)}` : ''}.</p>`).join(''))}
  ${sec('Rules changed', e.rules.map((x) => li(`${esc(x.name)}.`, `${esc(x.by || '?')}${x.game ? `, after game ${x.game}` : ''}.`)).join(''))}
  ${sec('Sealed boxes', e.boxes.map((x) => li(`${esc(x.name)}.`, `Opened in game ${x.game}.`)).join('') + (e.sealed ? `<p>${e.sealed} never opened.</p>` : ''))}</div>`;
}

// ---------- side news ----------
// Small slips that slide in over the left column and leave by themselves. Resting the mouse on one keeps it.
function legNews(f) {
  const box = $('legnews'), e = document.createElement('div'); e.className = 'nw';
  e.innerHTML = `<b>${legSay(f.title)}</b>${f.text.split('\n').filter(Boolean).map((x) => `<p>${legSay(x)}</p>`).join('')}`;
  box.appendChild(e); while (box.children.length > 3) box.firstChild.remove();
  let over = false, t; const go = () => { if (over) return; e.classList.add('out'); setTimeout(() => e.remove(), 350); };
  const wait = () => { clearTimeout(t); t = setTimeout(go, Math.min(14000, 4500 + f.text.length * 28)); };
  e.onmouseenter = () => { over = true; }; e.onmouseleave = () => { over = false; wait(); }; e.onclick = () => e.remove(); wait();
}
// ---------- movement ----------
const legStill = () => !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches;
function legSnap() {
  const m = new Map();
  document.querySelectorAll('#app [data-fl]').forEach((el) => { m.set(el.dataset.fl, m.has(el.dataset.fl) ? null : { r: el.getBoundingClientRect(), t: el.textContent }); });
  return m;
}
// Cards slide from where they were. A new card comes from where it belongs: a rival's plate, or the deck.
function legMove(before) {
  if (legStill() || !before.size) return;
  const seen = new Set(), box = (q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect(); };
  let k = 0;
  document.querySelectorAll('#app [data-fl]').forEach((el) => {
    const id = el.dataset.fl; if (seen.has(id)) return; seen.add(id);
    let a = before.get(id); if (a === null) return;
    if (id[0] === 's') { if (a && a.t !== el.textContent) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' }); return; }
    const b = el.getBoundingClientRect(); let from = a && a.r, delay = 0, fresh = !a;
    if (fresh) {
      if (id[0] !== 'c' || el.closest('dialog')) return;
      const pl = el.closest('.pl');
      from = pl ? box(`[data-seat="${pl.dataset.p}"]`) : el.closest('.hand') ? box('#legdeck') || box('.rivals') : null;
      delay = pl ? 0 : Math.min(k++, 9) * 60;
      if (!from) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, fill: 'backwards', delay: Math.min(k, 12) * 25 }); return; }
    }
    let dx = from.left + from.width / 2 - b.left - b.width / 2, dy = from.top + from.height / 2 - b.top - b.height / 2;
    if (Math.abs(dx) + Math.abs(dy) < 3) return;
    const svg = el.ownerSVGElement;
    if (svg) { const sc = svg.viewBox.baseVal.width / (svg.getBoundingClientRect().width || 1); el.animate([{ transform: `translate(${dx * sc}px,${dy * sc}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.3,.8,.3,1)' }); return; }
    const sc = fresh ? 0.6 : Math.max(0.3, Math.min(2.4, from.width / (b.width || 1)));
    el.style.zIndex = 5;
    el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(${fresh ? -9 : 0}deg)`, opacity: fresh ? 0.2 : 1 }, { opacity: 1, offset: 0.35 }, { transform: 'none' }], { duration: 380, delay, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }).onfinish = () => { el.style.zIndex = ''; };
  });
}
// The middle of the table shrinks to fit when it has more to show than room, such as four players in a short window.
function legFit() {
  const st = document.querySelector('.tbl .stage');
  if (!st) return;
  for (let k = 0, f = 1; k < 3; k++) {
    const over = st.scrollHeight / (st.clientHeight || 1);
    if (over <= 1.01) break;
    f = Math.max(0.7, (f / over) * 0.985); st.style.fontSize = f + 'em';
    if (f === 0.7) break;
  }
}
// Coins fly from whoever lost them to whoever gained them; otherwise to or from the middle of the table.
function legMoney() {
  const g = S.game, c = g && g.legacy.coins, was = legPrev;
  legPrev = g ? { coins: c && c.slice(), score: g.players.map((p) => p.score), id: `${S.code}:${g.legacy.camp ? g.legacy.camp.game : 0}` } : null;
  if (!was || !g || was.id !== legPrev.id || legStill()) return;
  const at = (q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const mid = at('.stage') || [innerWidth / 2, innerHeight / 2], seat = (i) => at(`[data-coin="${i}"]`) || mid;
  g.players.forEach((p, i) => { const d = p.score - was.score[i]; if (d) { const q = at(`[data-seat="${i}"] .pts`); if (q) legFloat(`${d > 0 ? '+' : ''}${d}`, q); } });
  if (g.pops && g.pops.live && !g.over && g.phase === 'show' && legPopSeen.id !== legPopId(g)) {
    legPopSeen = { id: legPopId(g), t: Date.now() };
    g.pops.list.forEach((x, k) => { const q = at(x.coin ? `[data-coin="${x.p}"]` : `[data-seat="${x.p}"] .pts`); if (q && x.coin && x.n) setTimeout(() => legFloat(`${x.n > 0 ? '+' : '−'}${Math.abs(x.n)} ${x.why}`, q, 'say2'), k * 350); });
  }
  if (!c || !was.coins) return;
  const give = [], take = [];
  c.forEach((v, i) => { const d = v - was.coins[i]; for (let k = 0; k < Math.min(8, Math.abs(d)); k++) (d < 0 ? give : take).push(i); });
  let k = 0;
  while ((give.length || take.length) && k < 16) { const a = give.length ? seat(give.shift()) : mid, b = take.length ? seat(take.shift()) : mid; legCoin(a, b, k++ * 70); }
}
function legCoin(a, b, delay) {
  const e = document.createElement('i'); e.className = 'cn flying'; e.style.left = a[0] + 'px'; e.style.top = a[1] + 'px'; $('legfly').appendChild(e);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  e.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { opacity: 1, offset: 0.12 }, { transform: `translate(calc(-50% + ${dx / 2}px),calc(-50% + ${dy / 2 - 46}px)) scale(1.25)`, offset: 0.5 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`, opacity: 1 }], { duration: 720, delay, easing: 'ease-in-out', fill: 'both' }).onfinish = () => e.remove();
}
function legFloat(t, q, cls = '') {
  const e = document.createElement('b'); e.className = 'floatpt ' + cls; e.textContent = t; e.style.left = q[0] + 'px'; e.style.top = q[1] + 'px'; $('legfly').appendChild(e);
  e.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-110%) scale(1.2)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-220%)', opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = () => e.remove();
}

// ---------- hover notes ----------
function legTip(el, x, y) {
  const t = document.getElementById('legtip'); if (!t) return;
  if (!el) { t.hidden = true; t.src = null; return; }
  const host = el.closest('dialog') || document.body; if (t.parentNode !== host) host.appendChild(t); // an open window covers everything outside it
  if (t.src !== el) { t.src = el; t.innerHTML = el.dataset.tip.split(' | ').map((p) => `<p>${legSay(p)}</p>`).join(''); }
  t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 16)) + 'px'; t.style.top = (y + 20 + h > innerHeight ? Math.max(8, y - h - 14) : y + 20) + 'px';
}
document.addEventListener('mousemove', (ev) => {
  if (!ev.target.closest || !matchMedia('(hover:hover)').matches) return;
  const el = ev.target.closest('[title],[data-tip]');
  if (el && el.hasAttribute('title')) { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) el.dataset.tip = t; }
  legTip(el && el.dataset.tip ? el : null, ev.clientX, ev.clientY);
});
document.addEventListener('mouseleave', () => legTip(null));

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-l]'); if (!el || !S) return;
  const a = el.dataset.l, laps = (S.cfg.legacy && S.cfg.legacy.laps) || 2;
  if (a === 'enter') { pushCfg((c) => { c.legacy = { kind: S.camp && !S.camp.done && S.camp.played ? S.camp.kind : 'comp', laps }; }); render(); }
  else if (a === 'exit') { pushCfg((c) => { c.legacy = { kind: 'off', laps }; }); render(); }
  else if (a === 'kind') { pushCfg((c) => { c.legacy = { kind: el.dataset.k, laps }; }); render(); }
  else if (a === 'laps') { pushCfg((c) => { c.legacy = { kind: c.legacy.kind, laps: +el.dataset.k }; }); render(); }
  else if (a === 'book') { legTab = el.dataset.tab; const d = $('legbook'); if (!d.open) d.showModal(); legBookFill(); $('legbookBody').scrollTop = 0; }
  else if (a === 'swap') { legSwap = { k: el.dataset.k, i: +el.dataset.i }; render(); }
  else if (a === 'noswap') { legSwap = null; render(); }
  else if (a === 'drop') { send({ t: 'legacy', [legSwap.k]: legSwap.i, drop: el.dataset.k }); legSwap = null; }
  else if (a === 'shut') $('legbook').close();
});
// Redraw when the window crosses the minimum width, in the lobby or in a Legacy game.
let legWide = window.innerWidth >= LEG_MINW;
window.addEventListener('resize', () => { const w = window.innerWidth >= LEG_MINW; if ((w !== legWide || !w) && S && (!S.game || S.game.legacy)) render(); legWide = w; });
