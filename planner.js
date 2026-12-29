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
(function (globalObject) {
  'use strict';

  const gameData = typeof module !== 'undefined' && module.exports ? require('./data.js') : GAME_DATA;
  const MATERIALS = ['satin', 'threads', 'artisanVisions'];
  const TROOP_TYPES = ['infantry', 'archer', 'cavalry'];

  // ---- Level lists -----------------------------------------------------------
  // Position 0 means "nothing yet". Each entry has the cost of the step from
  // the entry before it. Stages get a name such as "Gold T3 0★ + 2/5".

  function buildList(levelData, splitFrom) {
    const levels = [Object.assign({ name: 'None', cost: {}, stat: 0, points: 0, set: 0, base: -1 }, levelData.first)];
    levelData.items.forEach((row, rowIndex) => {
      const previous = levels[levels.length - 1];
      const stageCount = rowIndex >= splitFrom ? gameData.stages : 1;
      for (let stage = 1; stage <= stageCount; stage++) {
        const cost = {};
        for (const material in row.cost) cost[material] = row.cost[material] / stageCount;
        const isFullLevel = stage === stageCount;
        levels.push({
          name: isFullLevel ? row.name : previous.name + ' + ' + stage + '/' + stageCount,
          cost,
          stat: previous.stat + ((row.stat - previous.stat) * stage) / stageCount,
          points: previous.points + (row.points * stage) / stageCount, // Total base points.
          set: isFullLevel ? row.set : previous.set,
          base: isFullLevel ? rowIndex : rowIndex - 1, // Row in GAME_DATA, for the icon.
          full: isFullLevel,
        });
      }
    });
    levels[0].full = true;
    return levels;
  }

  const GEAR = buildList(
    {
      items: gameData.gear.map(([name, satin, threads, artisanVisions, stat, set], rowIndex) => ({
        name,
        points: gameData.gearPoints[rowIndex],
        cost: { satin, threads, artisanVisions },
        stat,
        set,
      })),
    },
    gameData.gear.findIndex(row => row[0] === gameData.gearStagesFrom),
  );

  const CHARMS = buildList(
    {
      items: gameData.charms.map(([charmBooks, charmDesigns, stat], rowIndex) => ({
        name: 'Level ' + (rowIndex + 1),
        points: gameData.charmPoints[rowIndex],
        cost: { charmBooks, charmDesigns },
        stat,
        set: 0,
      })),
    },
    gameData.charmStagesFrom - 1,
  );

  const MAX_INFUSION = gameData.infusionSatin.length;
  function infusionCost(level) {
    const satin = gameData.infusionSatin[level - 1];
    return { satin, threads: satin / 100, artisanVisions: satin / 500 };
  }

  const indexOf = (levels, name) => levels.findIndex(level => level.name === name);

  // ---- Stats -----------------------------------------------------------------

  const pieceStat = (state, piece) => GEAR[state.gear[piece]].stat * (1 + (state.infusion[piece] * gameData.infusionStat) / 100);

  // The 3-piece bonus (defense) uses the third-highest tier, and the 6-piece
  // bonus (attack) the lowest tier.
  function setBonus(state) {
    const setBonuses = state.gear.map(level => GEAR[level].set).sort((first, second) => second - first);
    return { defense: setBonuses[2], attack: setBonuses[5] };
  }

  // The part of the score that these stats give. The score is a sum of
  // logarithms, so gear (attack, defense) and charms (lethality, health) each
  // have their own part.
  const GEAR_STATS = ['attack', 'defense'],
    CHARM_STATS = ['lethality', 'health'];
  function scoreOf(stats, statNames, aim) {
    let sum = 0,
      totalWeight = 0;
    for (const troopType of TROOP_TYPES) {
      totalWeight += aim.weight[troopType];
      for (const statName of statNames)
        sum += aim.weight[troopType] * Math.log(1 + Math.max(0, aim.other[troopType][statName] + stats[troopType][statName]) / 100);
    }
    return totalWeight > 0 ? (100 * sum) / (2 * totalWeight) : 0;
  }

  // Event points of all gear and Infusion levels together.
  const gearPoints = (state, event) =>
    event.gear * state.gear.reduce((sum, level, piece) => sum + GEAR[level].points + gameData.infusionPoints[state.infusion[piece]], 0);

  const charmPoints = (state, event) => event.charms * state.charms.reduce((sum, level) => sum + CHARMS[level].points, 0);

  // What the best order must raise: event points or score.
  const gearWorth = (state, types, aim) => (aim.event ? gearPoints(state, aim.event) : scoreOf(statsByType(state, types), GEAR_STATS, aim));
  const charmWorth = (state, types, aim) =>
    aim.event ? charmPoints(state, aim.event) : scoreOf(statsByType(state, types), CHARM_STATS, aim);

  // The bonuses from gear and charms for each troop type, in %.
  function statsByType(state, types) {
    const bonus = setBonus(state),
      stats = {};
    for (const troopType of TROOP_TYPES) stats[troopType] = { attack: bonus.attack, defense: bonus.defense, lethality: 0, health: 0 };
    types.forEach((troopType, piece) => {
      stats[troopType].attack += pieceStat(state, piece);
      stats[troopType].defense += pieceStat(state, piece);
      for (let charm = piece * 3; charm < piece * 3 + 3; charm++) {
        stats[troopType].lethality += CHARMS[state.charms[charm]].stat;
        stats[troopType].health += CHARMS[state.charms[charm]].stat;
      }
    });
    return stats;
  }

  const copyState = state => ({
    gear: state.gear.slice(),
    infusion: state.infusion.slice(),
    charms: state.charms.slice(),
  });

  // ---- Steps -----------------------------------------------------------------
  // A step: { track: 'gear' | 'infusion' | 'charms', index: piece or charm, to: level }.

  function stepCost(step) {
    if (step.track === 'infusion') return infusionCost(step.to);
    return (step.track === 'gear' ? GEAR : CHARMS)[step.to].cost;
  }

  // Do the step in `state`. Returns the step with its cost and its gain.
  function applyStep(state, step, types, aim) {
    const worth = step.track === 'charms' ? charmWorth : gearWorth;
    const before = worth(state, types, aim);
    state[step.track][step.index] = step.to;
    return Object.assign({ cost: stepCost(step), gain: worth(state, types, aim) - before }, step);
  }

  // The score and the event points that a change of levels gives.
  function compare(from, to, types, aim, event) {
    const strengthAim = { ...aim, event: null };
    return {
      gearScore: gearWorth(to, types, strengthAim) - gearWorth(from, types, strengthAim),
      charmScore: charmWorth(to, types, strengthAim) - charmWorth(from, types, strengthAim),
      points: gearPoints(to, event) + charmPoints(to, event) - gearPoints(from, event) - charmPoints(from, event),
    };
  }

  // Turn a list of wishes [{ track, index, to }] into single steps.
  // Returns { steps, rows }. rows has the start level and the cost of each wish.
  function expandList(wishes, start, types, aim) {
    const state = copyState(start),
      steps = [],
      rows = [];
    for (const wish of wishes) {
      const from = state[wish.track][wish.index],
        cost = {};
      for (let to = from + 1; to <= wish.to; to++) {
        const step = applyStep(state, { track: wish.track, index: wish.index, to }, types, aim);
        for (const material in step.cost) cost[material] = (cost[material] || 0) + step.cost[material];
        steps.push(step);
      }
      rows.push({ from, cost });
    }
    return { steps, rows };
  }

  // One number for the price of gear steps: the amount of satin, where threads
  // count 100 and artisan visions 500. From Gold T3 on, and for Infusion, the
  // game uses (almost) exactly this ratio.
  const price = cost => Math.max(cost.satin || 0, (cost.threads || 0) * 100, (cost.artisanVisions || 0) * 500);

  // Best gear steps for a budget (see price). Always takes the move with the
  // highest gain for its price. A move is one step, or the steps that lift the
  // best 3 or all 6 pieces to the next set bonus.
  function bestGear(start, budget, maxInfusion, types, aim) {
    const state = copyState(start),
      steps = [];
    let left = budget;
    for (;;) {
      const currentWorth = gearWorth(state, types, aim),
        moves = [];
      for (let piece = 0; piece < state.gear.length; piece++) {
        if (state.gear[piece] + 1 < GEAR.length) moves.push([{ track: 'gear', index: piece, to: state.gear[piece] + 1 }]);
        if (state.gear[piece] > 0 && state.infusion[piece] < maxInfusion)
          moves.push([{ track: 'infusion', index: piece, to: state.infusion[piece] + 1 }]);
      }
      const piecesByLevel = state.gear.map((level, piece) => piece).sort((first, second) => state.gear[second] - state.gear[first]);
      for (const pieceCount of [3, 6]) {
        const tier = GEAR[state.gear[piecesByLevel[pieceCount - 1]]].set;
        const goalLevel = GEAR.findIndex(level => level.set > tier);
        if (goalLevel < 0) continue;
        const move = [];
        for (const piece of piecesByLevel.slice(0, pieceCount))
          for (let to = state.gear[piece] + 1; to <= goalLevel; to++) move.push({ track: 'gear', index: piece, to });
        moves.push(move);
      }
      let bestMove = null,
        bestRate = 0;
      for (const move of moves) {
        const movePrice = move.reduce((sum, step) => sum + price(stepCost(step)), 0);
        if (movePrice > left) continue;
        const trial = { gear: state.gear.slice(), infusion: state.infusion.slice(), charms: state.charms };
        for (const step of move) trial[step.track][step.index] = step.to;
        const rate = (gearWorth(trial, types, aim) - currentWorth) / movePrice;
        if (rate > bestRate + 1e-12) {
          bestMove = move;
          bestRate = rate;
        }
      }
      if (!bestMove) break;
      for (const plannedStep of bestMove) {
        const step = applyStep(state, plannedStep, types, aim);
        left -= price(step.cost);
        steps.push(step);
      }
    }
    return { steps, state, left };
  }

  // Best charm steps in order: highest gain for each book and design together.
  function bestCharms(start, count, types, aim) {
    const state = copyState(start),
      steps = [];
    while (steps.length < count) {
      const currentWorth = charmWorth(state, types, aim);
      let bestStep = null,
        bestRate = 0;
      state.charms.forEach((level, charm) => {
        if (level + 1 >= CHARMS.length) return;
        const { cost } = CHARMS[level + 1],
          trial = { ...state, charms: state.charms.slice() };
        trial.charms[charm] = level + 1;
        const rate = (charmWorth(trial, types, aim) - currentWorth) / (cost.charmBooks + cost.charmDesigns);
        if (rate > bestRate + 1e-12) {
          bestRate = rate;
          bestStep = { track: 'charms', index: charm, to: level + 1 };
        }
      });
      if (!bestStep) break;
      steps.push(applyStep(state, bestStep, types, aim));
    }
    return { steps, state };
  }

  const api = {
    MATERIALS,
    TROOP_TYPES,
    GEAR,
    CHARMS,
    MAX_INFUSION,
    indexOf,
    infusionCost,
    stepCost,
    price,
    setBonus,
    compare,
    statsByType,
    expandList,
    bestGear,
    bestCharms,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalObject.Planner = api;
})(this);
