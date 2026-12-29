// Planning logic: levels, stat scores and the best order of upgrades.
// Works in the browser (window.Planner) and in Node (module.exports).
//
// Words used here:
//   step:  the smallest thing the game lets you buy: one stage of a gear or
//          charm level, or one Infusion level.
//   state: { gear: [level per piece], infusion: [...], charms: [level per charm] }
//          Gear and charm levels are positions in GEAR and CHARMS below.
//          Charms 0-2 belong to piece 0, charms 3-5 to piece 1, and so on.
//   score: the strength of your troops. In battle, attack x lethality is the
//          offense, and defense x health is the defense. For each troop type:
//          strength = square root of (offense x defense). The score is
//          100 x the logarithm of that, as an average over the troop types by
//          importance. So 1% extra counts for more on a stat that is low, and
//          the best order keeps the stats close together.
//   aim:   { weight, other, event }. weight is the importance of each troop type.
//          other has the bonuses of each troop type that do not come from gear
//          and charms, in %. Without event, the best order gives the highest
//          score. With event (a row of GAME_DATA.events), the most event points.
(function (root) {
  'use strict';

  const DATA = typeof module !== 'undefined' && module.exports ? require('./data.js') : GAME_DATA;
  const MATS = ['satin', 'threads', 'artisanVisions'];
  const TYPES = ['infantry', 'archer', 'cavalry'];

  // ---- Level lists -----------------------------------------------------------
  // Position 0 means "nothing yet". Each entry has the cost of the step from
  // the entry before it. Stages get a name such as "Gold T3 0★ + 2/5".

  function buildList(rows, splitFrom) {
    const list = [Object.assign({ name: 'None', cost: {}, stat: 0, points: 0, set: 0, base: -1 }, rows.first)];
    rows.items.forEach((r, i) => {
      const prev = list[list.length - 1];
      const n = i >= splitFrom ? DATA.stages : 1;
      for (let s = 1; s <= n; s++) {
        const cost = {};
        for (const k in r.cost) cost[k] = r.cost[k] / n;
        const done = s === n;
        list.push({
          name: done ? r.name : prev.name + ' + ' + s + '/' + n,
          cost,
          stat: prev.stat + (r.stat - prev.stat) * s / n,
          points: prev.points + r.points * s / n, // Total base points.
          set: done ? r.set : prev.set,
          base: done ? i : i - 1, // Row in GAME_DATA, for the icon.
          full: done,
        });
      }
    });
    list[0].full = true;
    return list;
  }

  const GEAR = buildList({
    items: DATA.gear.map(([name, satin, threads, artisanVisions, stat, set], i) =>
      ({ name, points: DATA.gearPoints[i], cost: { satin, threads, artisanVisions }, stat, set })),
  }, DATA.gear.findIndex(r => r[0] === DATA.gearStagesFrom));

  const CHARMS = buildList({
    items: DATA.charms.map(([charmBooks, charmDesigns, stat], i) =>
      ({ name: 'Level ' + (i + 1), points: DATA.charmPoints[i], cost: { charmBooks, charmDesigns }, stat, set: 0 })),
  }, DATA.charmStagesFrom - 1);

  const MAX_INFUSION = DATA.infusionSatin.length;
  function infusionCost(level) {
    const satin = DATA.infusionSatin[level - 1];
    return { satin, threads: satin / 100, artisanVisions: satin / 500 };
  }

  const indexOf = (list, name) => list.findIndex(l => l.name === name);

  // ---- Stats -----------------------------------------------------------------

  const pieceStat = (st, i) => GEAR[st.gear[i]].stat * (1 + st.infusion[i] * DATA.infusionStat / 100);

  // The 3-piece bonus (defense) uses the third-highest tier, and the 6-piece
  // bonus (attack) the lowest tier.
  function setBonus(st) {
    const s = st.gear.map(g => GEAR[g].set).sort((a, b) => b - a);
    return { defense: s[2], attack: s[5] };
  }

  // The part of the score that these stats give. The score is a sum of
  // logarithms, so gear (attack, defense) and charms (lethality, health) each
  // have their own part.
  const GEAR_STATS = ['attack', 'defense'], CHARM_STATS = ['lethality', 'health'];
  function scoreOf(stats, keys, aim) {
    let sum = 0, all = 0;
    for (const t of TYPES) {
      all += aim.weight[t];
      for (const k of keys) sum += aim.weight[t] * Math.log(1 + Math.max(0, aim.other[t][k] + stats[t][k]) / 100);
    }
    return all > 0 ? 100 * sum / (2 * all) : 0;
  }

  // Event points of all gear and Infusion levels together.
  const gearPoints = (st, event) => event.gear
    * st.gear.reduce((sum, g, i) => sum + GEAR[g].points + DATA.infusionPoints[st.infusion[i]], 0);

  const charmPoints = (st, event) => event.charms * st.charms.reduce((sum, c) => sum + CHARMS[c].points, 0);

  // What the best order must raise: event points or score.
  const gearWorth = (st, types, aim) => (aim.event ? gearPoints(st, aim.event) : scoreOf(statsByType(st, types), GEAR_STATS, aim));
  const charmWorth = (st, types, aim) => (aim.event ? charmPoints(st, aim.event) : scoreOf(statsByType(st, types), CHARM_STATS, aim));

  // The bonuses from gear and charms for each troop type, in %.
  function statsByType(st, types) {
    const set = setBonus(st), out = {};
    for (const t of TYPES) out[t] = { attack: set.attack, defense: set.defense, lethality: 0, health: 0 };
    types.forEach((t, i) => {
      out[t].attack += pieceStat(st, i);
      out[t].defense += pieceStat(st, i);
      for (let c = i * 3; c < i * 3 + 3; c++) {
        out[t].lethality += CHARMS[st.charms[c]].stat;
        out[t].health += CHARMS[st.charms[c]].stat;
      }
    });
    return out;
  }

  const copy = st => ({ gear: st.gear.slice(), infusion: st.infusion.slice(), charms: st.charms.slice() });

  // ---- Steps -----------------------------------------------------------------
  // A step: { track: 'gear' | 'infusion' | 'charms', i: piece or charm, to: level }.

  function stepCost(s) {
    if (s.track === 'infusion') return infusionCost(s.to);
    return (s.track === 'gear' ? GEAR : CHARMS)[s.to].cost;
  }

  // Do the step in `st`. Returns the step with its cost and its gain.
  function apply(st, s, types, aim) {
    const worth = s.track === 'charms' ? charmWorth : gearWorth;
    const before = worth(st, types, aim);
    st[s.track][s.i] = s.to;
    return Object.assign({ cost: stepCost(s), gain: worth(st, types, aim) - before }, s);
  }

  // The score and the event points that a change of levels gives.
  function compare(from, to, types, aim, event) {
    const score = { ...aim, event: null };
    return {
      gearScore: gearWorth(to, types, score) - gearWorth(from, types, score),
      charmScore: charmWorth(to, types, score) - charmWorth(from, types, score),
      points: gearPoints(to, event) + charmPoints(to, event) - gearPoints(from, event) - charmPoints(from, event),
    };
  }

  // Turn a list of wishes [{ track, i, to }] into single steps.
  // Returns { steps, rows }. rows has the start level and the cost of each wish.
  function expandList(list, start, types, aim) {
    const st = copy(start), steps = [], rows = [];
    for (const w of list) {
      const from = st[w.track][w.i], cost = {};
      for (let to = from + 1; to <= w.to; to++) {
        const s = apply(st, { track: w.track, i: w.i, to }, types, aim);
        for (const k in s.cost) cost[k] = (cost[k] || 0) + s.cost[k];
        steps.push(s);
      }
      rows.push({ from, cost });
    }
    return { steps, rows };
  }

  // One number for the price of gear steps: the amount of satin, where threads
  // count 100 and artisan visions 500. From Gold T3 on, and for Infusion, the
  // game uses (almost) exactly this ratio.
  const price = c => Math.max(c.satin || 0, (c.threads || 0) * 100, (c.artisanVisions || 0) * 500);

  // Best gear steps for a budget (see price). Always takes the move with the
  // highest gain for its price. A move is one step, or the steps that lift the
  // best 3 or all 6 pieces to the next set bonus.
  function bestGear(start, budget, maxInfusion, types, aim) {
    const st = copy(start), steps = [];
    let left = budget;
    for (;;) {
      const now = gearWorth(st, types, aim), moves = [];
      for (let i = 0; i < st.gear.length; i++) {
        if (st.gear[i] + 1 < GEAR.length) moves.push([{ track: 'gear', i, to: st.gear[i] + 1 }]);
        if (st.gear[i] > 0 && st.infusion[i] < maxInfusion) moves.push([{ track: 'infusion', i, to: st.infusion[i] + 1 }]);
      }
      const order = st.gear.map((g, i) => i).sort((a, b) => st.gear[b] - st.gear[a]);
      for (const n of [3, 6]) {
        const tier = GEAR[st.gear[order[n - 1]]].set;
        const goal = GEAR.findIndex(l => l.set > tier);
        if (goal < 0) continue;
        const move = [];
        for (const i of order.slice(0, n)) for (let to = st.gear[i] + 1; to <= goal; to++) move.push({ track: 'gear', i, to });
        moves.push(move);
      }
      let best = null, bestRate = 0;
      for (const m of moves) {
        const p = m.reduce((s, x) => s + price(stepCost(x)), 0);
        if (p > left) continue;
        const t = { gear: st.gear.slice(), infusion: st.infusion.slice(), charms: st.charms };
        for (const x of m) t[x.track][x.i] = x.to;
        const rate = (gearWorth(t, types, aim) - now) / p;
        if (rate > bestRate + 1e-12) { best = m; bestRate = rate; }
      }
      if (!best) break;
      for (const x of best) {
        const s = apply(st, x, types, aim);
        left -= price(s.cost);
        steps.push(s);
      }
    }
    return { steps, state: st, left };
  }

  // Best charm steps in order: highest gain for each book and design together.
  function bestCharms(start, count, types, aim) {
    const st = copy(start), steps = [];
    while (steps.length < count) {
      const now = charmWorth(st, types, aim);
      let best = null, bestRate = 0;
      st.charms.forEach((c, i) => {
        if (c + 1 >= CHARMS.length) return;
        const { cost } = CHARMS[c + 1], t = { ...st, charms: st.charms.slice() };
        t.charms[i] = c + 1;
        const rate = (charmWorth(t, types, aim) - now) / (cost.charmBooks + cost.charmDesigns);
        if (rate > bestRate + 1e-12) { bestRate = rate; best = { track: 'charms', i, to: c + 1 }; }
      });
      if (!best) break;
      steps.push(apply(st, best, types, aim));
    }
    return { steps, state: st };
  }

  const api = {
    MATS, TYPES, GEAR, CHARMS, MAX_INFUSION, indexOf, infusionCost, stepCost, price, setBonus,
    compare, statsByType, expandList, bestGear, bestCharms,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planner = api;
})(this);
