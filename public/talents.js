// Shared: the server scores with this file, and the page uses it to light up talents as you choose cards.
// Talents: personal scoring rules in competitive Legacy. Each player holds a few, and they pay points at the show, so
// they change which cards are worth keeping. The points are tuned so that a player who keeps cards with a talent in
// mind earns about the same from any of them (see the balance test in test/legacy.test.mjs).
//
// Each entry: [name, description, score(x), what must have arrived first]. x describes one hand at the show:
//   r ranks of the cards held (1-13), s their suits, n how many; pairs, runs, fifteens counted with the starter;
//   total the hand's score, plain the score without the starter; own and rival how many held cards belong to you or
//   to another player; coins; players; cribMine and cribTotal. When a bot is choosing its cards, `guess` is true.
const count = (a, f) => a.filter(f).length;
const most = (a) => Math.max(0, ...['S', 'H', 'D', 'C'].map((u) => count(a, (x) => x === u)));
const pts = (n) => `${n} extra point${n === 1 ? '' : 's'}`;
export const TALENTS = {
  runner: ['Runner', () => `Each run scores ${pts(3)}.`, (x) => x.runs * 3],
  twins: ['Twins', () => `Each pair scores ${pts(2)}.`, (x) => x.pairs * 2],
  abacus: ['Abacus', () => 'Two or more fifteens score 2 extra points.', (x) => (x.fifteens >= 2 ? 2 : 0)],
  small: ['Small Fry', () => 'Two or more cards of 3 or lower in your hand score 4. Aces count.', (x) => (count(x.r, (v) => v <= 3) >= 2 ? 4 : 0)],
  court: ['Royal Court', () => 'Two or more jacks, queens or kings in your hand score 5.', (x) => (count(x.r, (v) => v >= 11) >= 2 ? 5 : 0)],
  middle: ['Middle Child', () => 'Two or more 6s, 7s or 8s in your hand score 5.', (x) => (count(x.r, (v) => v >= 6 && v <= 8) >= 2 ? 5 : 0)],
  brush: ['Paintbrush', () => 'Three cards of one suit in your hand score 5.', (x) => (most(x.s) >= 3 ? 5 : 0)],
  rainbow: ['Rainbow', () => 'All four suits in your hand score 6.', (x) => (new Set(x.s).size >= 4 ? 6 : 0)],
  monochrome: ['Monochrome', () => 'A hand all red or all black scores 5.', (x) => (x.n >= 3 && [0, x.s.length].includes(count(x.s, (u) => u === 'H' || u === 'D')) ? 5 : 0)],
  even: ['Even Keel', () => 'Three or more even cards in your hand score 5.', (x) => (count(x.r, (v) => v <= 10 && v % 2 === 0) >= 3 ? 5 : 0)],
  odd: ['Odd One In', () => 'Three or more odd cards in your hand score 5. Aces count, jacks and kings do not.', (x) => (count(x.r, (v) => v <= 10 && v % 2 === 1) >= 3 ? 5 : 0)],
  light: ['Featherweight', () => 'A hand whose cards add up to 20 or less scores 4.', (x) => (x.n >= 3 && x.r.reduce((a, v) => a + (v === 14 ? 15 : Math.min(10, v)), 0) <= 20 ? 4 : 0)],
  underdog: ['Underdog', () => 'A hand worth 4 or less scores 6 extra points.', (x) => (x.guess ? (x.total <= 2 ? 3 : 0) : x.total <= 4 ? 6 : 0)],
  gambler: ['Opportunist', () => 'If the starter adds 4 or more to your hand, score 4 extra points.', (x) => (x.guess ? 1 : x.total - x.plain >= 4 ? 4 : 0)],
  patriot: ['Patriot', () => 'Each card of your own in your hand scores 1.', (x) => x.own, 'suits'],
  poacher: ['Poacher', (n) => `Three or more rival cards in your hand score ${6 - n}.`, (x) => (x.rival >= 3 ? 6 - x.players : 0), 'suits'],
  hoarder: ['Hoarder', () => 'Score 1 for every 10 coins you hold, up to 3.', (x) => Math.min(3, Math.floor(x.coins / 10))],
  raider: ['Crib Raider', () => 'When another player’s crib is worth 4 or less, score 4.', (x) => (x.guess ? 1 : (x.gave != null ? x.gave <= 4 : !x.cribMine && x.cribTotal <= 4) ? 4 : 0)],
  crib: ['Crib Keeper', (n) => `When your own crib is worth 4 or more, score ${n * 2}.`, (x) => (x.guess ? 1 : x.cribMine && x.cribTotal >= 4 ? x.players * 2 : 0)],
};
export const TALENT_SLOTS = 4;
