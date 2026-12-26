/* The ordinary game's three screens: the front page, the lobby and the table. They share the Legacy screen's look
   (legacy.css, with table.css for the differences) and its drawing helpers (legacy.js), and work down to phone width. */
/* global recentTables, S, code, PCOL, MODES, MODS, RANKS, esc, cardHtml, cardText, bindGame, tableStatus, phasePrompt, handCards, sortHand, sel:writable, selKey:writable, boardHtml, ringGaps, selBar, randN, myName, render, legSpan, legRow, lc, legName, legDot, legStage, legSay, legHead, legLobbyCard */

// ---------- the front page ----------
function homeHtml() {
  const pre = (location.hash || '').replace('#', '').toUpperCase().slice(0, 4);
  const side = [['squares', 'Cribbage Squares', 'Fill a 4 by 4 grid, alone'], ['solitaire', 'Cribbage Solitaire', 'Hand and crib, alone'], ['dummy', 'Defeat Dummy Dealer', 'Beat a dealer who never thinks'], ['tabletop', 'Table Top Cribbage', 'Against the computer'], ['cribbeach', 'Cribbeach', 'Two players, one screen']];
  const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
  const back = recentTables().filter((x) => x.c !== pre);
  return `<div class="lob home"><header class="lhead"><h1>Cribbage Variants</h1></header><p class="say">2 to 4 players. Bots can fill empty seats.</p>
  <section class="bx1"><label class="fld"><span>Your name</span><input type="text" id="name" maxlength="16" value="${esc(myName)}" placeholder="Name" autocomplete="nickname"></label>
    <div class="ways"><button class="go1" data-a="create">Create a table</button><span class="or">or join one</span><span class="jn"><input type="text" id="joincode" maxlength="4" placeholder="CODE" aria-label="Table code" autocapitalize="characters" autocomplete="off" value="${esc(pre)}"><button class="ghost" data-a="join">Join</button></span></div>
    ${back.length ? `<div class="rcs"><span>Go back to</span>${back.map((x) => `<button class="ghost" data-a="rejoin" data-code="${x.c}"><b class="cd">${x.c}</b><small>${esc(x.w)}, ${ago(x.t)}</small></button>`).join('')}</div>` : ''}</section>
  <section class="bx1"><h2>Side games</h2><div class="sgs">${side.map(([f, n, d]) => `<a href="/${f}.html"><b>${n}</b><span>${d}</span></a>`).join('')}</div></section>
  <div id="conn"></div></div>`;
}

// ---------- the lobby ----------
const GROUPS = [
  ['The deal and the discard', 'pass blind draft drawcrib drawcrib2 superspeed passcrib mystery eightdecks tossfives seveneights handduel'],
  ['The starter', 'trump doublecut twocuts threecut choosecut noregrets oneeyed'],
  ['The crib', 'steal open roulette auction pickcrib speedo speedcrib cribraid rockcrib nineteen back10 nullpoint'],
  ['Pegging', 'goalposts countdown bust ghost aces tens magic sevens doublepairs streak finish stairs hotsuit gopoints gotax contemplation royal quake clock'],
  ['Taking from other players', 'thief bomb bounty dice trivia polter pairswap magnet jumpjack hothands rps'],
  ['Scoring hands', 'poker colours royals blacklady oddseven threeruns thirtyone poison cursed double levels jokers jokerzero'],
  ['The board and winning', 'springs blackhole stinkhole lowball rubberband underdog tornado meteor pot teams captain'],
  ['Events, luck and shops', 'chaos slots wheel boss hotseat shop enhance tokens'],
].map(([n, k]) => [n, k.split(' ')]);
{ const placed = new Set(GROUPS.flatMap((x) => x[1])), rest = MODS.map((m) => m[0]).filter((k) => !placed.has(k)); if (rest.length) GROUPS.push(['Others', rest]); }
let lobQ = '', lobOpen = new Set();
const modOff = (cfg, k, stdOnly) => (stdOnly && cfg.mode === 'nine') || (k === 'roulette' && (cfg.mods.steal || cfg.mods.auction)) || (k === 'auction' && cfg.mods.steal) || (k === 'gopoints' && cfg.mods.gotax);
function variantsHtml(cfg, host) {
  const tile = ([k, n, d, stdOnly]) => { const off = modOff(cfg, k, stdOnly); return `<label class="vt ${cfg.mods[k] ? 'on' : ''} ${off ? 'off' : ''}"><input type="checkbox" data-mod="${k}" ${cfg.mods[k] ? 'checked' : ''} ${!host || off ? 'disabled' : ''}><span><b>${n}</b>${stdOnly ? ' <span class="chip">Not in Nine-card</span>' : ''}<small>${d}</small></span></label>`; };
  const q = lobQ.trim().toLowerCase();
  if (q) {
    const hit = MODS.filter(([, n, d]) => (n + ' ' + d).toLowerCase().includes(q)).sort((a, b) => b[1].toLowerCase().includes(q) - a[1].toLowerCase().includes(q));
    return `<p class="say left">${hit.length ? `${hit.length} found` : `Nothing matches “${esc(lobQ.trim())}”.`}</p><div class="vgrid">${hit.map(tile).join('')}</div>`;
  }
  return GROUPS.map(([name, keys]) => {
    const list = MODS.filter((m) => keys.includes(m[0])), on = list.filter((m) => cfg.mods[m[0]]).length, open = lobOpen.has(name);
    return `<div class="vg ${open ? 'open' : ''}"><button class="vh" data-a="grp" data-k="${name}" aria-expanded="${open}"><b>${name}</b><span>${on ? `<i class="chip gold">${on} on</i>` : ''}${list.length}</span></button>${open ? `<div class="vgrid">${list.map(tile).join('')}</div>` : ''}</div>`;
  }).join('');
}
function lobbyHtml() {
  const host = S.host === S.you, cfg = S.cfg, dis = host ? '' : 'disabled', full = S.seats.length >= 4;
  const seats = Array.from({ length: 4 }, (_, i) => S.seats[i]).map((x, i) => (x
    ? `<div class="ls" style="--oc:${PCOL[i]}"><i class="med">${esc(x.name.replace(/^Bot /, '').slice(0, 1).toUpperCase())}</i><b>${esc(x.name)}</b>${x.you ? '<span class="chip gold">You</span>' : x.bot ? '<span class="chip">Bot</span>' : ''}${!x.on ? '<span class="chip wax">Offline</span>' : ''}${host && !x.you ? `<button class="lnk" data-a="remove" data-i="${i}" aria-label="Remove ${esc(x.name)}">Remove</button>` : ''}</div>`
    : i === S.seats.length && host && !full ? `<button class="ls free" data-a="addbot">Add a bot</button>` : '<div class="ls free">Empty seat</div>')).join('');
  const modes = Object.entries(MODES).map(([k, v]) => `<label class="sgm ${cfg.mode === k ? 'on' : ''}"><input type="radio" name="mode" value="${k}" ${cfg.mode === k ? 'checked' : ''} ${dis}>${v[0].replace(' (the old game)', '')}</label>`).join('');
  return `<div class="lob"><header class="lhead"><h1>Cribbage Variants</h1><span class="sp"></span><span id="conn"></span><button class="ghost" data-a="leave">Leave</button></header>
  <div class="lcols"><div class="lc1">
    <section class="bx1 inv"><div><small>Table code</small><b class="cd">${esc(S.code)}</b></div><button class="ghost" data-a="copy">Copy invite link</button></section>
    <section class="bx1"><h2>Players</h2><div class="lss">${seats}</div></section>
    <div class="lgo">${host ? `<button class="go1" data-a="start" ${S.seats.length < 2 ? 'disabled' : ''}>Start game</button>${S.seats.length < 2 ? '<p class="say">Add a bot or invite someone first.</p>' : ''}` : '<p class="say">Waiting for the host to start the game.</p>'}</div>
    ${legLobbyCard(host)}
  </div><div class="lc2">
    <section class="bx1"><div class="hd"><h2>Game</h2><label class="fld in">Play to <select id="target" ${dis}>${[31, 61, 121, 181, 241].map((t) => `<option ${cfg.target === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="sgw">${modes}</div><p class="say left">${MODES[cfg.mode][1]}</p></section>
    <section class="bx1"><div class="hd"><h2>Variants</h2>${host ? `<span class="fld in rnd"><button class="ghost" data-a="randmods" title="Switches every variant off, then turns on this many at random.">Pick at random</button><input type="number" id="randn" min="0" max="${MODS.length}" value="${randN}" aria-label="How many to pick"></span>` : '<span class="say">Only the host can change these.</span>'}</div>
      <input type="search" id="lobq" placeholder="Search ${MODS.length} variants" aria-label="Search variants" value="${esc(lobQ)}" autocomplete="off">
      ${selBar(cfg, host)}<div id="vlist">${variantsHtml(cfg, host)}</div></section>
  </div></div></div>`;
}
document.addEventListener('input', (ev) => { if (ev.target.id === 'lobq' && S) { lobQ = ev.target.value; document.getElementById('vlist').innerHTML = variantsHtml(S.cfg, S.host === S.you); } });

// ---------- the table ----------
// Small labels for a player: dealer, role, hazards, perks and hand levels.
function ordChips(g, i) {
  const p = g.players[i], host = S.host === S.you, lv = g.levels ? Object.entries(g.levels[i]).filter(([, v]) => v) : [];
  return [
    i === g.dealer && '<span class="chip gold" title="Dealer">Dealer</span>', p.role && `<span class="chip">${esc(p.role)}</span>`,
    g.peg && g.phase === 'peg' && g.peg.bomb === i && '<span class="chip wax">Bomb</span>', g.hot === i && '<span class="chip wax">Hot seat</span>',
    g.shop && `<span class="chip">${g.shop.coins[i]} coin${g.shop.coins[i] === 1 ? '' : 's'}</span>`,
    g.shop && g.shop.perks[i].length && `<span class="chip" title="${esc(g.shop.perks[i].map((k) => `${g.catalog.perks[k][0]}: ${g.catalog.perks[k][2]}`).join(' | '))}">${g.shop.perks[i].length} perk${g.shop.perks[i].length === 1 ? '' : 's'}</span>`,
    ...lv.map(([k, v]) => `<span class="chip" title="${esc(k)} score ${v} extra in this hand">${esc(k)} ${v}</span>`),
    !S.seats[i].on && `<span class="chip wax">Offline</span>${host ? ` <button class="lnk" data-a="botify" data-i="${i}">Make bot</button>` : ''}`,
  ].filter(Boolean).join('');
}
function ordGaps(g, i) {
  if (!g.cfg.mods.springs || g.over) return '';
  const r = ringGaps(g.players[i].score, g.cfg.target);
  return `<span class="gps">${r.spring ? `<i class="up" title="Points to the next spring">▲${r.spring}</i>` : ''}${r.pit ? `<i class="dn" title="Points to the next pit">▼${r.pit}</i>` : ''}</span>`;
}
function ordPlate(g, i) {
  const p = g.players[i], act = !g.over && g.pending.includes(i);
  return `<div class="plate ${act ? 'act' : ''} ${i === g.me ? 'mine' : ''}" data-seat="${i}" style="--oc:${PCOL[i]}">
    <div class="candle ${act ? 'lit' : ''}"><i class="fl"></i><i class="wx"></i></div><div class="med"><span>${esc(p.name.replace(/^Bot /, '').slice(0, 1).toUpperCase())}</span></div>
    <div class="who1"><b class="nm">${esc(p.name)}</b><div class="chips">${ordChips(g, i)}</div></div>
    <div class="pts"><b data-fl="s${i}">${p.score}</b>${ordGaps(g, i) || `<span>of ${g.cfg.target}</span>`}</div>
    ${i !== g.me && p.cards && !g.over && g.phase !== 'show' ? `<div class="fan" title="${p.cards} card${p.cards === 1 ? '' : 's'} in hand">${'<i></i>'.repeat(p.cards)}</div>` : ''}</div>`;
}
function ordShop(g) {
  if (!g.shop || g.phase !== 'show' || g.me < 0) return '';
  const coins = g.shop.coins[g.me], mine = g.shop.perks[g.me], full = mine.length >= g.catalog.maxPerks;
  return `<div class="ask"><h2>Perk shop</h2><p class="say">You have <b>${coins}</b> coin${coins === 1 ? '' : 's'} and ${mine.length} of ${g.catalog.maxPerks} perks${mine.length ? `: ${mine.map((k) => esc(g.catalog.perks[k][0])).join(', ')}` : ''}.</p>${g.shop.offers.length ? `<div class="slips">${g.shop.offers.map((k) => { const v = g.catalog.perks[k]; return `<button class="slip offer" data-a="buy" data-k="${k}" ${coins >= v[1] && !full ? '' : 'disabled'}><b>${esc(v[0])}</b><span class="ds">${esc(v[2])}</span><em>Buy for ${v[1]}</em></button>`; }).join('')}</div>` : '<p class="say">Nothing left on offer this hand.</p>'}</div>`;
}
function ordSeat(g) {
  const me = g.me;
  if (me < 0) return '<p class="say watch">You are watching this game.</p>';
  if (g.phase === 'show' || g.over) return g.show ? '' : `<div class="seat0 short">${ordPlate(g, me)}</div>`;
  const [prompt, action] = phasePrompt(g), n = g.hand.length + g.bonus.length + (g.mystery && !g.show ? 1 : 0), asked = g.wheelAsk || g.gamble; // those two show the whole hand in the middle
  return `<div class="seat0"><div class="mycol">${ordPlate(g, me)}</div><div class="handw"><div class="todo ${g.pending.includes(me) ? 'act' : ''}"><p>${prompt}</p><div class="acts">${action}</div>${g.hand.length > 1 && !asked ? `<button class="lnk" data-a="sort" aria-pressed="${sortHand}">${sortHand ? 'Sorted by rank' : 'Sort by rank'}</button>` : ''}</div>
    ${asked ? '' : `<div class="hrow">${n ? legRow(legSpan(handCards(g)), n, n > 6 ? 'hand long' : 'hand') : ''}${g.speed && g.speed.length ? `<div class="spd"><span class="lbl">${g.speedFor >= 0 ? `Crib for ${legName(g.speedFor)}` : 'Speed crib'}</span>${legRow(g.speed.map((c) => lc(c, 'sm')).join(''), g.speed.length, 'tight')}</div>` : ''}</div>`}</div></div>`;
}
function ordSide(g) {
  const note = (cls, small, title, text) => `<div class="note ${cls}"><small>${small}</small><b>${title}</b>${text ? `<span>${text}</span>` : ''}</div>`;
  const on = MODS.filter(([k]) => g.cfg.mods[k]);
  return `${boardHtml(g)}<div class="notes" data-keep="r">${g.boss ? note('ev', 'Boss hand', esc(g.boss.name), `${esc(g.boss.text)} The best hand wins 5.`) : ''}${g.event ? note('ev', 'Event', esc(g.event.name), esc(g.event.text)) : ''}${g.cfg.mods.springs ? '<p class="ln">Green rings are springs (+5), red rings are pits (−5).</p>' : ''}${on.length ? `<div class="rl">${on.map(([, n, d]) => `<span class="chip" title="${esc(d)}">${esc(n)}</span>`).join('')}</div>` : ''}</div>
  <div class="talk">${legHead('Table talk')}<div class="tlog" id="log">${g.log.map((l) => `<div>${legSay(l)}</div>`).join('')}</div></div>`;
}
function tableHtml() {
  const g = S.game, me = g.me, n = g.players.length;
  bindGame(g);
  const key = g.handNo + ':' + g.phase;
  if (key !== selKey) { sel = {}; selKey = key; if (window.innerWidth < 900) window.scrollTo(0, 0); } // on a phone the play area is the first screen
  const rivals = g.players.map((_, i) => i).filter((i) => i !== me), bare = g.show && (g.phase === 'show' || g.over);
  if (me >= 0) rivals.sort((a, b) => ((a - me + n) % n) - ((b - me + n) % n)); // clockwise from the player on your left
  return `<div class="tbl ordt ${bare ? 'bare' : ''} p${n}"><header class="top"><b class="ttl">Hand ${g.handNo}</b><span class="hno">${MODES[g.cfg.mode][0].replace(' (the old game)', '')} to ${g.cfg.target}</span>${tableStatus(g).map((x) => `<span class="chip">${esc(x)}</span>`).join('')}<span class="sp"></span><span id="conn"></span><span class="cd" title="Table code">${esc(S.code)}</span><button class="ghost" data-a="rules">Rules</button><button class="ghost" data-a="abandon">${S.host === S.you ? 'Abandon game' : 'Leave'}</button></header>
  <main class="play">${bare ? '' : `<div class="rivals">${rivals.map((i) => ordPlate(g, i)).join('')}</div>`}<section class="stage" data-keep="s">${legStage(g)}</section>${ordSeat(g)}</main>
  <aside class="side right">${ordSide(g)}</aside></div>`;
}
