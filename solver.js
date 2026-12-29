// Upgrade solver. Finds the best mix of charm and gear upgrades.
//
// The solver treats the task as an integer linear program:
//   - One whole-number variable per exchange: how many times you do it.
//   - One rule per item: what you own, plus what the exchanges give, minus
//     what the exchanges take, must cover the cost of the chosen levels.
//   - Each exchange has a limit (maxTimes or maxGive).
// A small simplex method with branch and bound solves it exactly. So any
// exchange in config.js works, also exchanges that give several items.
//
// Levels must be done in order: "5 charm levels" means the first 5 levels.
// Each level is { gain, ...cost for each item }. gain is the stat score (or
// the event points) of the level. The best plan has the highest total gain.
// Works in the browser (window.Solver), in a Web Worker (self.Solver) and in
// Node (module.exports).
//
// The code is one named function, so that app.js can copy its source text
// into a Web Worker (see startWorker in app.js). Keep everything the solver
// needs inside this function.
function KingshotSolverModule(globalObject) {
  'use strict';

  const EPSILON = 1e-9; // Smallest number the simplex treats as non-zero.
  const WHOLE_NUMBER_TOLERANCE = 1e-6; // How close to a whole number counts as whole.
  // Step limits for branch and bound. Each limit is tried with every branching
  // order in BRANCH_ORDERS before the next, larger limit.
  const NODE_LIMITS = [1000, 5000, 15000];
  const NOT_COST = new Set(['level', 'gain']); // Level fields that are not a cost.

  // How many times an exchange may run. No limit set means no limit.
  function exchangeLimit(exchange) {
    let limit;
    if (exchange.maxTimes != null) limit = exchange.maxTimes;
    else if (exchange.maxGive != null) limit = Math.floor(exchange.maxGive / exchange.give);
    else return Infinity;
    return Math.max(0, Math.floor(limit));
  }

  // The items one exchange gives, as { item: amount }.
  function outputs(exchange) {
    if (exchange.get !== null && typeof exchange.get === 'object') return exchange.get;
    return { [exchange.to]: exchange.get };
  }

  // ---- Linear program (simplex) ------------------------------------------

  // Find the values (0 or more) with the lowest total cost that meet all rows.
  // A row: { coefficients: [...], operator: '>=' | '<=', limit }.
  // Returns { values }, or null if no values meet all rows. Two-phase simplex method.
  function simplex(costs, inputRows, variableCount) {
    const rows = [];
    for (const row of inputRows) {
      let scale = 0;
      for (let column = 0; column < variableCount; column++) scale = Math.max(scale, Math.abs(row.coefficients[column]));
      if (scale === 0) {
        // A row with no variables: true or false on its own.
        if (row.operator === '>=' ? row.limit > WHOLE_NUMBER_TOLERANCE : row.limit < -WHOLE_NUMBER_TOLERANCE) return null;
        continue;
      }
      let coefficients = row.coefficients.map(value => value / scale),
        limit = row.limit / scale,
        operator = row.operator;
      if (limit < 0) {
        coefficients = coefficients.map(value => -value);
        limit = -limit;
        operator = operator === '>=' ? '<=' : '>=';
      }
      rows.push({ coefficients, limit, operator });
    }
    const rowCount = rows.length;
    const artificialCount = rows.filter(row => row.operator === '>=').length;
    const columnCount = variableCount + rowCount + artificialCount; // Columns: variables, slacks, artificials.
    const tableau = [],
      basis = [];
    let artificialIndex = 0,
      largestLimit = 1;
    rows.forEach((row, rowIndex) => {
      const tableauRow = new Float64Array(columnCount + 1);
      for (let column = 0; column < variableCount; column++) tableauRow[column] = row.coefficients[column];
      tableauRow[variableCount + rowIndex] = row.operator === '<=' ? 1 : -1;
      if (row.operator === '>=') {
        tableauRow[variableCount + rowCount + artificialIndex] = 1;
        basis.push(variableCount + rowCount + artificialIndex);
        artificialIndex++;
      } else basis.push(variableCount + rowIndex);
      tableauRow[columnCount] = row.limit;
      largestLimit = Math.max(largestLimit, row.limit);
      tableau.push(tableauRow);
    });

    function pivot(pivotRow, pivotColumn) {
      const pivotValues = tableau[pivotRow],
        pivotValue = pivotValues[pivotColumn];
      for (let column = 0; column <= columnCount; column++) pivotValues[column] /= pivotValue;
      for (const tableauRow of tableau.concat([objective])) {
        if (tableauRow === pivotValues) continue;
        const factor = tableauRow[pivotColumn];
        if (Math.abs(factor) > 0) for (let column = 0; column <= columnCount; column++) tableauRow[column] -= factor * pivotValues[column];
      }
      basis[pivotRow] = pivotColumn;
    }

    // Pivot until no column can lower the objective. Uses the most negative
    // reduced cost, and Bland's rule (no cycling) after many steps.
    function minimise(usableColumns) {
      for (let iteration = 0; iteration < 50000; iteration++) {
        const useBlandRule = iteration > 2000;
        let pivotColumn = -1;
        for (let column = 0; column < usableColumns; column++) {
          if (objective[column] < -EPSILON && (pivotColumn < 0 || (!useBlandRule && objective[column] < objective[pivotColumn]))) {
            pivotColumn = column;
            if (useBlandRule) break;
          }
        }
        if (pivotColumn < 0) return true;
        let pivotRow = -1,
          bestRatio = Infinity;
        for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
          if (tableau[rowIndex][pivotColumn] > EPSILON) {
            const ratio = tableau[rowIndex][columnCount] / tableau[rowIndex][pivotColumn];
            if (ratio < bestRatio - EPSILON || (Math.abs(ratio - bestRatio) <= EPSILON && basis[rowIndex] < basis[pivotRow])) {
              bestRatio = ratio;
              pivotRow = rowIndex;
            }
          }
        }
        if (pivotRow < 0) return false; // Unbounded. Cannot happen with these costs.
        pivot(pivotRow, pivotColumn);
      }
      throw new Error('Simplex did not finish.');
    }

    // Phase 1: find a start point (all artificials at zero).
    let objective = new Float64Array(columnCount + 1);
    for (let column = variableCount + rowCount; column < columnCount; column++) objective[column] = 1;
    tableau.forEach((tableauRow, rowIndex) => {
      if (basis[rowIndex] >= variableCount + rowCount)
        for (let column = 0; column <= columnCount; column++) objective[column] -= tableauRow[column];
    });
    minimise(columnCount);
    if (-objective[columnCount] > 1e-7 * largestLimit) return null;
    // Move artificials out of the basis where possible.
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      if (basis[rowIndex] < variableCount + rowCount) continue;
      for (let column = 0; column < variableCount + rowCount; column++) {
        if (Math.abs(tableau[rowIndex][column]) > EPSILON) {
          pivot(rowIndex, column);
          break;
        }
      }
    }

    // Phase 2: minimise the real cost. Artificial columns stay out.
    objective = new Float64Array(columnCount + 1);
    for (let column = 0; column < variableCount; column++) objective[column] = costs[column];
    tableau.forEach((tableauRow, rowIndex) => {
      const basisCost = basis[rowIndex] < variableCount ? costs[basis[rowIndex]] : 0;
      if (basisCost) for (let column = 0; column <= columnCount; column++) objective[column] -= basisCost * tableauRow[column];
    });
    if (!minimise(variableCount + rowCount)) throw new Error('Linear program is unbounded.');

    const values = new Array(variableCount).fill(0);
    tableau.forEach((tableauRow, rowIndex) => {
      if (basis[rowIndex] < variableCount) values[basis[rowIndex]] = Math.max(0, tableauRow[columnCount]);
    });
    return { values };
  }

  // ---- Integer program (branch and bound) --------------------------------

  const dotProduct = (coefficients, values) => coefficients.reduce((sum, coefficient, index) => sum + coefficient * values[index], 0);

  // Find the whole numbers with the lowest total cost, from 0 to upperLimits,
  // that meet all rows.
  // With firstOnly, stop at the first whole-number solution.
  // start (optional): a known whole-number solution that meets all rows. The
  // search then only looks for better ones.
  // Returns { values, objective, exact } or null (no solution). exact is false when the
  // search stopped early: then values is valid, but a better solution can exist.
  // values is null when the search stopped before it found any solution.
  function solveWholeNumbers(inputCosts, rows, variableCount, upperLimits, firstOnly, start) {
    const costsAreWhole = inputCosts.every(Number.isInteger);
    // Divide whole-number costs by their common divisor. Then every possible
    // objective value is a whole number apart, which lets the search skip
    // more branches (for example, Dragon Essence costs 40 and 80 become 1 and 2).
    const divisor = costsAreWhole ? inputCosts.reduce((common, value) => greatestCommonDivisor(common, Math.abs(value)), 0) || 1 : 1;
    const costs = inputCosts.map(value => value / divisor);
    // The largest amount that each variable moves in any row.
    const largestAmounts = costs.map((cost, variable) =>
      rows.reduce((largest, row) => Math.max(largest, Math.abs(row.coefficients[variable])), 0),
    );
    let bestSolution = start ? { values: start, objective: dotProduct(costs, start) } : null;
    // Which fractional variable to branch on first: the highest score wins
    // (distance = distance from a whole number). No order is fast for every case: one
    // can need 20 steps where another needs more than 20000. So try them in
    // turn. Each try keeps the best solution of the tries before it.
    const BRANCH_ORDERS = [
      (variable, distance) => largestAmounts[variable] + distance, // Largest amounts first.
      (variable, distance) => largestAmounts[variable] + distance - costs[variable] * 1e6, // Cheapest first, then largest.
      (variable, distance) => largestAmounts[variable] * distance,
      (variable, distance) => distance, // Furthest from a whole number.
    ];
    // A search for any solution (firstOnly) runs many times, so it stops earlier.
    for (const limit of firstOnly ? NODE_LIMITS.slice(0, 2) : NODE_LIMITS) {
      for (const score of BRANCH_ORDERS) {
        if (search(score, limit))
          return (
            bestSolution && {
              values: bestSolution.values,
              objective: bestSolution.objective * divisor,
              exact: true,
            }
          );
      }
    }
    if (!bestSolution) return { values: null, exact: false };
    return { values: bestSolution.values, objective: bestSolution.objective * divisor, exact: false };

    // One try. Returns true when it is complete, so that `bestSolution` is proven.
    function search(score, limit) {
      let nodeCount = 0;
      const stack = [{ lowerLimits: new Array(variableCount).fill(0), upperLimits: upperLimits.slice() }];
      while (stack.length) {
        const node = stack.pop();
        if (++nodeCount > limit) return false;
        // Shift the variables so that each one starts at 0:
        // value = lower limit + shifted value.
        const nodeRows = rows.map(row => ({
          coefficients: row.coefficients,
          operator: row.operator,
          limit: row.limit - dotProduct(row.coefficients, node.lowerLimits),
        }));
        for (let variable = 0; variable < variableCount; variable++) {
          if (!Number.isFinite(node.upperLimits[variable])) continue;
          const coefficients = new Array(variableCount).fill(0);
          coefficients[variable] = 1;
          nodeRows.push({
            coefficients,
            operator: '<=',
            limit: node.upperLimits[variable] - node.lowerLimits[variable],
          });
        }
        const solution = simplex(costs, nodeRows, variableCount);
        if (!solution) continue;
        const values = solution.values.map((value, variable) => value + node.lowerLimits[variable]);
        const objective = dotProduct(costs, values);
        if (bestSolution) {
          const bound = costsAreWhole ? Math.ceil(objective - WHOLE_NUMBER_TOLERANCE) : objective;
          if (bound >= bestSolution.objective - (costsAreWhole ? 0 : EPSILON)) continue;
        }
        // Branch on the fractional variable with the highest score.
        let branchVariable = -1,
          highestScore = 0;
        for (let variable = 0; variable < variableCount; variable++) {
          const distance = Math.abs(values[variable] - Math.round(values[variable]));
          if (distance <= WHOLE_NUMBER_TOLERANCE) continue;
          const variableScore = score(variable, distance);
          if (branchVariable < 0 || variableScore > highestScore) {
            highestScore = variableScore;
            branchVariable = variable;
          }
        }
        if (branchVariable < 0) {
          const wholeValues = values.map(Math.round);
          if (
            !rows.every(row =>
              row.operator === '>='
                ? dotProduct(row.coefficients, wholeValues) >= row.limit - WHOLE_NUMBER_TOLERANCE
                : dotProduct(row.coefficients, wholeValues) <= row.limit + WHOLE_NUMBER_TOLERANCE,
            )
          ) {
            throw new Error('Rounding error in the solver.');
          }
          bestSolution = { values: wholeValues, objective: dotProduct(costs, wholeValues) };
          if (firstOnly) return true;
          continue;
        }
        const wholePart = Math.floor(values[branchVariable]);
        const lowerNode = { lowerLimits: node.lowerLimits, upperLimits: node.upperLimits.slice() };
        lowerNode.upperLimits[branchVariable] = wholePart;
        const upperNode = { lowerLimits: node.lowerLimits.slice(), upperLimits: node.upperLimits };
        upperNode.lowerLimits[branchVariable] = wholePart + 1;
        const upperNodeIsPossible = upperNode.lowerLimits[branchVariable] <= upperNode.upperLimits[branchVariable];
        // Push the closer side last, so it runs first.
        if (values[branchVariable] - wholePart < 0.5) {
          if (upperNodeIsPossible) stack.push(upperNode);
          stack.push(lowerNode);
        } else {
          stack.push(lowerNode);
          if (upperNodeIsPossible) stack.push(upperNode);
        }
      }
      return true;
    }
  }

  function greatestCommonDivisor(first, second) {
    while (second) [first, second] = [second, first % second];
    return first;
  }

  // ---- Model -------------------------------------------------------------

  function levelCostItems(input) {
    const items = new Set();
    for (const level of input.charmLevels.concat(input.gearLevels)) {
      for (const item in level) if (!NOT_COST.has(item)) items.add(item);
    }
    return items;
  }

  // Items that no upgrade uses directly (Dragon Essence, chests, coins...).
  function sourceItems(input) {
    const costItems = levelCostItems(input);
    return Object.keys(input.inventory).filter(item => !costItems.has(item));
  }

  function buildModel(input) {
    const items = Object.keys(input.inventory);
    const knownItems = new Set(items);
    for (const item of levelCostItems(input)) {
      if (!knownItems.has(item)) throw new Error('Upgrade cost uses "' + item + '", which is not in inventory.');
    }
    const costItems = levelCostItems(input);
    for (const item of input.useUp || []) {
      if (!knownItems.has(item)) throw new Error('useUp in config.js has "' + item + '", which is not in inventory.');
      if (costItems.has(item)) throw new Error('useUp in config.js has "' + item + '", but upgrades need that item.');
    }
    const exchanges = [];
    for (const key in input.exchanges) {
      const exchange = input.exchanges[key];
      const gives = outputs(exchange);
      if (!knownItems.has(exchange.from)) throw new Error('Exchange ' + key + ' takes "' + exchange.from + '", which is not in inventory.');
      for (const item in gives) {
        if (!knownItems.has(item)) throw new Error('Exchange ' + key + ' gives "' + item + '", which is not in inventory.');
      }
      if (!(exchange.give > 0)) throw new Error('Exchange ' + key + ' must take at least 1 item.');
      exchanges.push({
        key,
        from: exchange.from,
        give: exchange.give,
        gives,
        maxRuns: exchangeLimit(exchange),
      });
    }
    return { items, exchanges, upperLimits: exchanges.map(exchange => exchange.maxRuns) };
  }

  function costOfLevels(input, charmCount, gearCount) {
    const totalCost = {};
    for (const level of input.charmLevels.slice(0, charmCount).concat(input.gearLevels.slice(0, gearCount))) {
      for (const item in level) if (!NOT_COST.has(item)) totalCost[item] = (totalCost[item] || 0) + level[item];
    }
    return totalCost;
  }

  // One rule per item: inventory + exchanges >= cost of the levels.
  function itemRows(input, model, charmCount, gearCount) {
    const totalCost = costOfLevels(input, charmCount, gearCount);
    return model.items.map(item => ({
      coefficients: model.exchanges.map(exchange => (exchange.gives[item] || 0) - (exchange.from === item ? exchange.give : 0)),
      operator: '>=',
      limit: (totalCost[item] || 0) - input.inventory[item],
    }));
  }

  // The order of goals after "highest gain": spend as much as possible of
  // each item in useUp (temporary currencies). Then spend as little as possible of
  // each item in savePriority (first item first), then of the other source
  // items, then do as few exchanges as possible.
  function stageCosts(input, model) {
    const useUp = input.useUp || [],
      itemsToSave = [];
    for (const item of (input.savePriority || []).concat(sourceItems(input))) {
      if (!useUp.includes(item) && !itemsToSave.includes(item) && model.exchanges.some(exchange => exchange.from === item))
        itemsToSave.push(item);
    }
    const spend = (item, sign) => model.exchanges.map(exchange => (exchange.from === item ? sign * exchange.give : 0));
    // The least of a negative amount is the most spent.
    const stages = useUp
      .filter(item => model.exchanges.some(exchange => exchange.from === item))
      .map(item => spend(item, -1))
      .concat(itemsToSave.map(item => spend(item, 1)));
    stages.push(model.exchanges.map(() => 1));
    return stages;
  }

  // ---- Plan --------------------------------------------------------------

  // Put the exchange counts in a working order, and replay them on the
  // inventory to check that no item goes below zero.
  function buildPlan(input, model, charmCount, gearCount, exchangeCounts) {
    const inventory = Object.assign({}, input.inventory);
    const sources = new Set(sourceItems(input));
    // Exchanges from source items first, then the others.
    const order = model.exchanges
      .map((exchange, index) => index)
      .sort((first, second) => sources.has(model.exchanges[second].from) - sources.has(model.exchanges[first].from) || first - second);
    const pending = exchangeCounts.slice();
    const exchanges = [];
    let progress = true;
    while (progress) {
      progress = false;
      for (const index of order) {
        const exchange = model.exchanges[index];
        if (pending[index] <= 0) continue;
        if (exchangeCounts[index] > exchange.maxRuns) throw new Error('Plan breaks the limit of exchange ' + exchange.key);
        const times = Math.min(pending[index], Math.floor(inventory[exchange.from] / exchange.give));
        if (times <= 0) continue;
        inventory[exchange.from] -= times * exchange.give;
        const received = {};
        for (const item in exchange.gives) {
          inventory[item] += times * exchange.gives[item];
          received[item] = times * exchange.gives[item];
        }
        pending[index] -= times;
        progress = true;
        exchanges.push({
          key: exchange.key,
          times,
          from: exchange.from,
          give: times * exchange.give,
          get: received,
        });
      }
    }
    if (pending.some(count => count > 0)) throw new Error('Plan cannot be put in a working order.');

    const levels = input.charmLevels
      .slice(0, charmCount)
      .map(level => ['charm', level])
      .concat(input.gearLevels.slice(0, gearCount).map(level => ['gear', level]));
    for (const [kind, level] of levels) {
      for (const item in level) {
        if (NOT_COST.has(item)) continue;
        inventory[item] -= level[item];
        if (inventory[item] < 0) throw new Error('Plan runs out of ' + item + ' at a ' + kind + ' level');
      }
    }

    const used = {};
    for (const item of sources) used[item] = 0;
    model.exchanges.forEach((exchange, index) => {
      if (exchange.from in used) used[exchange.from] += exchangeCounts[index] * exchange.give;
    });
    return { charms: charmCount, gear: gearCount, exchanges, final: inventory, used };
  }

  // ---- Main --------------------------------------------------------------

  function solve(input) {
    const model = buildModel(input);
    const variableCount = model.exchanges.length;
    const zeroCosts = new Array(variableCount).fill(0);
    const charmLevelCount = input.charmLevels.length,
      gearLevelCount = input.gearLevels.length;

    const knownSolutions = new Map();
    let sure = true; // False when a search for a solution stopped early.
    // Any solution for this number of charm and gear levels, or null if none is found.
    function feasible(charmCount, gearCount) {
      const key = charmCount + ',' + gearCount;
      if (!knownSolutions.has(key)) {
        let solution = solveWholeNumbers(zeroCosts, itemRows(input, model, charmCount, gearCount), variableCount, model.upperLimits, true);
        if (solution && !solution.values) {
          sure = false;
          solution = null;
        }
        knownSolutions.set(key, solution);
      }
      return knownSolutions.get(key);
    }

    // The cheapest plan for this number of charm and gear levels: one goal at a time,
    // and each goal keeps the result of the goals before it.
    const stages = stageCosts(input, model);
    function plan(charmCount, gearCount) {
      const rows = itemRows(input, model, charmCount, gearCount);
      let solution = feasible(charmCount, gearCount),
        exact = true;
      if (!solution) throw new Error('No plan for ' + charmCount + ' charm and ' + gearCount + ' gear levels.');
      for (const costs of stages) {
        solution = solveWholeNumbers(costs, rows, variableCount, model.upperLimits, false, solution.values);
        if (!solution.exact) exact = false;
        rows.push({ coefficients: costs, operator: '<=', limit: solution.objective });
      }
      return Object.assign(buildPlan(input, model, charmCount, gearCount, solution.values), {
        exact,
        gain: gainOf(charmCount, gearCount),
      });
    }

    // Fewer levels never cost more. So for each charm count, the most gear
    // levels can only go down as the charm count goes up. Find it by halving.
    const combinations = [];
    let gearCount = gearLevelCount;
    for (let charmCount = 0; charmCount <= charmLevelCount; charmCount++) {
      if (!feasible(charmCount, gearCount)) {
        if (!feasible(charmCount, 0)) break;
        let possible = 0,
          impossible = gearCount; // Known to work, known not to work.
        while (impossible - possible > 1) {
          const middle = (possible + impossible) >> 1;
          if (feasible(charmCount, middle)) possible = middle;
          else impossible = middle;
        }
        gearCount = possible;
      }
      combinations.push({ charmCount, gearCount });
    }

    // Rank: highest gain, then more charm levels.
    const runningTotals = levels => levels.reduce((totals, level) => (totals.push(totals[totals.length - 1] + level.gain), totals), [0]);
    const charmGain = runningTotals(input.charmLevels),
      gearGain = runningTotals(input.gearLevels);
    const gainOf = (charmCount, gearCount) => charmGain[charmCount] + gearGain[gearCount];
    let best = combinations[0];
    for (const combination of combinations) {
      if (gainOf(combination.charmCount, combination.gearCount) >= gainOf(best.charmCount, best.gearCount) - EPSILON) best = combination;
    }

    const plans = new Map();
    const getPlan = (charmCount, gearCount) => {
      const key = charmCount + ',' + gearCount;
      if (!plans.has(key)) plans.set(key, plan(charmCount, gearCount));
      return plans.get(key);
    };

    // The projection of later events needs only the best plan.
    if (input.bestOnly) return { combined: getPlan(best.charmCount, best.gearCount), sure };

    const tradeoff = combinations.map(combination => ({
      charms: combination.charmCount,
      gear: combination.gearCount,
      gain: gainOf(combination.charmCount, combination.gearCount),
    }));
    const mostCharms = combinations[combinations.length - 1].charmCount,
      mostGear = combinations[0].gearCount;
    return {
      combined: getPlan(best.charmCount, best.gearCount),
      // As many charm levels as possible, then gear with the rest. And the
      // other way around.
      charmsFirst: getPlan(mostCharms, combinations[combinations.length - 1].gearCount),
      gearFirst: getPlan(
        Math.max(...combinations.filter(combination => combination.gearCount === mostGear).map(combination => combination.charmCount)),
        mostGear,
      ),
      tradeoff,
      sure,
      sources: sourceItems(input),
    };
  }

  const api = { solve, exchangeLimit, outputs, sourceItems, simplex, solveWholeNumbers };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalObject.Solver = api;
}
KingshotSolverModule(this);
