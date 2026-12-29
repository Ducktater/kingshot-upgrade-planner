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
// Levels must be done in order: "c charm levels" means the first c levels.
// Each level is { gain, ...cost for each item }. gain is the stat score (or
// the event points) of the level. The best plan has the highest total gain.
// Works in the browser (window.Solver), in a Web Worker (self.Solver) and in
// Node (module.exports).
//
// The code is one named function, so that app.js can copy its source text
// into a Web Worker (see startWorker in app.js). Keep everything the solver
// needs inside this function.
function KingshotSolverModule(root) {
  'use strict';

  const EPS = 1e-9;          // Smallest number the simplex treats as non-zero.
  const INT_EPS = 1e-6;      // How close to a whole number counts as whole.
  // Step limits for branch and bound. Each limit is tried with every branching
  // order in BRANCH_ORDERS before the next, larger limit.
  const NODE_LIMITS = [1000, 5000, 15000];
  const NOT_COST = new Set(['level', 'gain']); // Level fields that are not a cost.

  // How many times an exchange may run. No limit set means no limit.
  function lotCap(ex) {
    let cap;
    if (ex.maxTimes != null) cap = ex.maxTimes;
    else if (ex.maxGive != null) cap = Math.floor(ex.maxGive / ex.give);
    else return Infinity;
    return Math.max(0, Math.floor(cap));
  }

  // The items one exchange gives, as { item: amount }.
  function outputs(ex) {
    if (ex.get !== null && typeof ex.get === 'object') return ex.get;
    return { [ex.to]: ex.get };
  }

  // ---- Linear program (simplex) ------------------------------------------

  // Minimise cost·x with x >= 0 and rows: [{ a: [...], op: '>=' | '<=', b }].
  // Returns { x } or null if no x meets all rows. Two-phase simplex method.
  function simplex(cost, rowsIn, n) {
    const rows = [];
    for (const r of rowsIn) {
      let s = 0;
      for (let j = 0; j < n; j++) s = Math.max(s, Math.abs(r.a[j]));
      if (s === 0) {
        // A row with no variables: true or false on its own.
        if (r.op === '>=' ? r.b > INT_EPS : r.b < -INT_EPS) return null;
        continue;
      }
      let a = r.a.map(v => v / s), b = r.b / s, op = r.op;
      if (b < 0) { a = a.map(v => -v); b = -b; op = op === '>=' ? '<=' : '>='; }
      rows.push({ a, b, op });
    }
    const m = rows.length;
    const nArt = rows.filter(r => r.op === '>=').length;
    const N = n + m + nArt;        // Columns: variables, slacks, artificials.
    const T = [], basis = [];
    let k = 0, bMax = 1;
    rows.forEach((r, i) => {
      const t = new Float64Array(N + 1);
      for (let j = 0; j < n; j++) t[j] = r.a[j];
      t[n + i] = r.op === '<=' ? 1 : -1;
      if (r.op === '>=') { t[n + m + k] = 1; basis.push(n + m + k); k++; }
      else basis.push(n + i);
      t[N] = r.b;
      bMax = Math.max(bMax, r.b);
      T.push(t);
    });

    function pivot(r, c) {
      const pr = T[r], pv = pr[c];
      for (let j = 0; j <= N; j++) pr[j] /= pv;
      for (const t of T.concat([obj])) {
        if (t === pr) continue;
        const f = t[c];
        if (Math.abs(f) > 0) for (let j = 0; j <= N; j++) t[j] -= f * pr[j];
      }
      basis[r] = c;
    }

    // Pivot until no column can lower the objective. Uses the most negative
    // reduced cost, and Bland's rule (no cycling) after many steps.
    function run(limitCol) {
      for (let iter = 0; iter < 50000; iter++) {
        const bland = iter > 2000;
        let c = -1;
        for (let j = 0; j < limitCol; j++) {
          if (obj[j] < -EPS && (c < 0 || (!bland && obj[j] < obj[c]))) {
            c = j;
            if (bland) break;
          }
        }
        if (c < 0) return true;
        let r = -1, best = Infinity;
        for (let i = 0; i < m; i++) {
          if (T[i][c] > EPS) {
            const q = T[i][N] / T[i][c];
            if (q < best - EPS || (Math.abs(q - best) <= EPS && basis[i] < basis[r])) { best = q; r = i; }
          }
        }
        if (r < 0) return false; // Unbounded. Cannot happen with these costs.
        pivot(r, c);
      }
      throw new Error('Simplex did not finish.');
    }

    // Phase 1: find a start point (all artificials at zero).
    let obj = new Float64Array(N + 1);
    for (let j = n + m; j < N; j++) obj[j] = 1;
    T.forEach((t, i) => {
      if (basis[i] >= n + m) for (let j = 0; j <= N; j++) obj[j] -= t[j];
    });
    run(N);
    if (-obj[N] > 1e-7 * bMax) return null;
    // Move artificials out of the basis where possible.
    for (let i = 0; i < m; i++) {
      if (basis[i] < n + m) continue;
      for (let j = 0; j < n + m; j++) {
        if (Math.abs(T[i][j]) > EPS) { pivot(i, j); break; }
      }
    }

    // Phase 2: minimise the real cost. Artificial columns stay out.
    obj = new Float64Array(N + 1);
    for (let j = 0; j < n; j++) obj[j] = cost[j];
    T.forEach((t, i) => {
      const cb = basis[i] < n ? cost[basis[i]] : 0;
      if (cb) for (let j = 0; j <= N; j++) obj[j] -= cb * t[j];
    });
    if (!run(n + m)) throw new Error('Linear program is unbounded.');

    const x = new Array(n).fill(0);
    T.forEach((t, i) => { if (basis[i] < n) x[basis[i]] = Math.max(0, t[N]); });
    return { x };
  }

  // ---- Integer program (branch and bound) --------------------------------

  const dot = (a, x) => a.reduce((s, v, j) => s + v * x[j], 0);

  // Minimise cost·x over whole numbers x with 0 <= x <= hi and the rows.
  // With firstOnly, stop at the first whole-number solution.
  // start (optional): a known whole-number solution that meets all rows. The
  // search then only looks for better ones.
  // Returns { x, obj, exact } or null (no solution). exact is false when the
  // search stopped early: then x is valid, but a better solution can exist.
  // x is null when the search stopped before it found any solution.
  function intSolve(costIn, rows, n, hi, firstOnly, start) {
    const intCost = costIn.every(Number.isInteger);
    // Divide whole-number costs by their common divisor. Then every possible
    // objective value is a whole number apart, which lets the search skip
    // more branches (for example, Dragon Essence costs 40 and 80 become 1 and 2).
    const div = intCost ? costIn.reduce((d, v) => gcd(d, Math.abs(v)), 0) || 1 : 1;
    const cost = costIn.map(v => v / div);
    // The largest amount that each variable moves in any row.
    const size = cost.map((_, j) => rows.reduce((m, r) => Math.max(m, Math.abs(r.a[j])), 0));
    let best = start ? { x: start, obj: dot(cost, start) } : null;
    // Which fractional variable to branch on first: the highest score wins
    // (d = distance from a whole number). No order is fast for every case: one
    // can need 20 steps where another needs more than 20000. So try them in
    // turn. Each try keeps the best solution of the tries before it.
    const BRANCH_ORDERS = [
      (j, d) => size[j] + d,                 // Largest amounts first.
      (j, d) => size[j] + d - cost[j] * 1e6, // Cheapest first, then largest.
      (j, d) => size[j] * d,
      (j, d) => d,                           // Furthest from a whole number.
    ];
    // A search for any solution (firstOnly) runs many times, so it stops earlier.
    for (const limit of firstOnly ? NODE_LIMITS.slice(0, 2) : NODE_LIMITS) {
      for (const score of BRANCH_ORDERS) {
        if (search(score, limit)) return best && { x: best.x, obj: best.obj * div, exact: true };
      }
    }
    if (!best) return { x: null, exact: false };
    return { x: best.x, obj: best.obj * div, exact: false };

    // One try. Returns true when it is complete, so that `best` is proven.
    function search(score, limit) {
      let nodes = 0;
      const stack = [{ lo: new Array(n).fill(0), hi: hi.slice() }];
      while (stack.length) {
        const nd = stack.pop();
        if (++nodes > limit) return false;
        // Shift the variables so that each one starts at 0: x = lo + y.
        const lrows = rows.map(r => ({ a: r.a, op: r.op, b: r.b - dot(r.a, nd.lo) }));
        for (let j = 0; j < n; j++) {
          if (!Number.isFinite(nd.hi[j])) continue;
          const a = new Array(n).fill(0);
          a[j] = 1;
          lrows.push({ a, op: '<=', b: nd.hi[j] - nd.lo[j] });
        }
        const sol = simplex(cost, lrows, n);
        if (!sol) continue;
        const x = sol.x.map((v, j) => v + nd.lo[j]);
        const obj = dot(cost, x);
        if (best) {
          const bound = intCost ? Math.ceil(obj - INT_EPS) : obj;
          if (bound >= best.obj - (intCost ? 0 : EPS)) continue;
        }
        // Branch on the fractional variable with the highest score.
        let jb = -1, top = 0;
        for (let j = 0; j < n; j++) {
          const d = Math.abs(x[j] - Math.round(x[j]));
          if (d <= INT_EPS) continue;
          const sc = score(j, d);
          if (jb < 0 || sc > top) { top = sc; jb = j; }
        }
        if (jb < 0) {
          const xi = x.map(Math.round);
          if (!rows.every(r => r.op === '>=' ? dot(r.a, xi) >= r.b - INT_EPS : dot(r.a, xi) <= r.b + INT_EPS)) {
            throw new Error('Rounding error in the solver.');
          }
          best = { x: xi, obj: dot(cost, xi) };
          if (firstOnly) return true;
          continue;
        }
        const f = Math.floor(x[jb]);
        const down = { lo: nd.lo, hi: nd.hi.slice() };
        down.hi[jb] = f;
        const up = { lo: nd.lo.slice(), hi: nd.hi };
        up.lo[jb] = f + 1;
        const okUp = up.lo[jb] <= up.hi[jb];
        // Push the closer side last, so it runs first.
        if (x[jb] - f < 0.5) { if (okUp) stack.push(up); stack.push(down); }
        else { stack.push(down); if (okUp) stack.push(up); }
      }
      return true;
    }
  }

  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  // ---- Model -------------------------------------------------------------

  function levelCostItems(cfg) {
    const s = new Set();
    for (const lv of cfg.charmLevels.concat(cfg.gearLevels)) {
      for (const k in lv) if (!NOT_COST.has(k)) s.add(k);
    }
    return s;
  }

  // Items that no upgrade uses directly (Dragon Essence, chests, coins...).
  function sourceItems(cfg) {
    const cost = levelCostItems(cfg);
    return Object.keys(cfg.inventory).filter(k => !cost.has(k));
  }

  function buildModel(cfg) {
    const items = Object.keys(cfg.inventory);
    const has = new Set(items);
    for (const k of levelCostItems(cfg)) {
      if (!has.has(k)) throw new Error('Upgrade cost uses "' + k + '", which is not in inventory.');
    }
    const cost = levelCostItems(cfg);
    for (const k of cfg.useUp || []) {
      if (!has.has(k)) throw new Error('useUp in config.js has "' + k + '", which is not in inventory.');
      if (cost.has(k)) throw new Error('useUp in config.js has "' + k + '", but upgrades need that item.');
    }
    const exs = [];
    for (const key in cfg.exchanges) {
      const ex = cfg.exchanges[key];
      const out = outputs(ex);
      if (!has.has(ex.from)) throw new Error('Exchange ' + key + ' takes "' + ex.from + '", which is not in inventory.');
      for (const o in out) {
        if (!has.has(o)) throw new Error('Exchange ' + key + ' gives "' + o + '", which is not in inventory.');
      }
      if (!(ex.give > 0)) throw new Error('Exchange ' + key + ' must take at least 1 item.');
      exs.push({ key, from: ex.from, give: ex.give, out, cap: lotCap(ex) });
    }
    return { items, exs, hi: exs.map(e => e.cap) };
  }

  function needs(cfg, c, g) {
    const need = {};
    for (const lv of cfg.charmLevels.slice(0, c).concat(cfg.gearLevels.slice(0, g))) {
      for (const k in lv) if (!NOT_COST.has(k)) need[k] = (need[k] || 0) + lv[k];
    }
    return need;
  }

  // One rule per item: inventory + exchanges >= cost of the levels.
  function itemRows(cfg, model, c, g) {
    const need = needs(cfg, c, g);
    return model.items.map(item => ({
      a: model.exs.map(e => (e.out[item] || 0) - (e.from === item ? e.give : 0)),
      op: '>=',
      b: (need[item] || 0) - cfg.inventory[item],
    }));
  }

  // The order of goals after "highest gain": spend as much as possible of
  // each item in useUp (temporary currencies). Then spend as little as possible of
  // each item in savePriority (first item first), then of the other source
  // items, then do as few exchanges as possible.
  function stageCosts(cfg, model) {
    const useUp = cfg.useUp || [], order = [];
    for (const k of (cfg.savePriority || []).concat(sourceItems(cfg))) {
      if (!useUp.includes(k) && !order.includes(k) && model.exs.some(e => e.from === k)) order.push(k);
    }
    const spend = (item, sign) => model.exs.map(e => (e.from === item ? sign * e.give : 0));
    // The least of a negative amount is the most spent.
    const stages = useUp.filter(k => model.exs.some(e => e.from === k)).map(k => spend(k, -1))
      .concat(order.map(k => spend(k, 1)));
    stages.push(model.exs.map(() => 1));
    return stages;
  }

  // ---- Plan --------------------------------------------------------------

  // Put the exchange counts x in a working order, and replay them on the
  // inventory to check that no item goes below zero.
  function buildPlan(cfg, model, c, g, x) {
    const inv = Object.assign({}, cfg.inventory);
    const sources = new Set(sourceItems(cfg));
    // Exchanges from source items first, then the others.
    const order = model.exs.map((e, j) => j)
      .sort((p, q) => (sources.has(model.exs[q].from) - sources.has(model.exs[p].from)) || p - q);
    const pending = x.slice();
    const exchanges = [];
    let progress = true;
    while (progress) {
      progress = false;
      for (const j of order) {
        const e = model.exs[j];
        if (pending[j] <= 0) continue;
        if (x[j] > e.cap) throw new Error('Plan breaks the limit of exchange ' + e.key);
        const t = Math.min(pending[j], Math.floor(inv[e.from] / e.give));
        if (t <= 0) continue;
        inv[e.from] -= t * e.give;
        const get = {};
        for (const o in e.out) { inv[o] += t * e.out[o]; get[o] = t * e.out[o]; }
        pending[j] -= t;
        progress = true;
        exchanges.push({ key: e.key, times: t, from: e.from, give: t * e.give, get });
      }
    }
    if (pending.some(p => p > 0)) throw new Error('Plan cannot be put in a working order.');

    const levels = cfg.charmLevels.slice(0, c).map(lv => ['charm', lv])
      .concat(cfg.gearLevels.slice(0, g).map(lv => ['gear', lv]));
    for (const [what, lv] of levels) {
      for (const k in lv) {
        if (NOT_COST.has(k)) continue;
        inv[k] -= lv[k];
        if (inv[k] < 0) throw new Error('Plan runs out of ' + k + ' at a ' + what + ' level');
      }
    }

    const used = {};
    for (const k of sources) used[k] = 0;
    model.exs.forEach((e, j) => { if (e.from in used) used[e.from] += x[j] * e.give; });
    return { charms: c, gear: g, exchanges, final: inv, used };
  }

  // ---- Main --------------------------------------------------------------

  function solve(cfg) {
    const model = buildModel(cfg);
    const n = model.exs.length;
    const zero = new Array(n).fill(0);
    const C = cfg.charmLevels.length, G = cfg.gearLevels.length;

    const memo = new Map();
    let sure = true; // False when a search for a solution stopped early.
    // Any solution for c charm and g gear levels, or null if none is found.
    function feasible(c, g) {
      const key = c + ',' + g;
      if (!memo.has(key)) {
        let r = intSolve(zero, itemRows(cfg, model, c, g), n, model.hi, true);
        if (r && !r.x) { sure = false; r = null; }
        memo.set(key, r);
      }
      return memo.get(key);
    }

    // The cheapest plan for c charm and g gear levels: one goal at a time,
    // and each goal keeps the result of the goals before it.
    const stages = stageCosts(cfg, model);
    function plan(c, g) {
      const rows = itemRows(cfg, model, c, g);
      let sol = feasible(c, g), exact = true;
      if (!sol) throw new Error('No plan for ' + c + ' charm and ' + g + ' gear levels.');
      for (const cost of stages) {
        sol = intSolve(cost, rows, n, model.hi, false, sol.x);
        if (!sol.exact) exact = false;
        rows.push({ a: cost, op: '<=', b: sol.obj });
      }
      return Object.assign(buildPlan(cfg, model, c, g, sol.x), { exact, gain: gainOf(c, g) });
    }

    // Fewer levels never cost more. So for each charm count, the most gear
    // levels can only go down as the charm count goes up. Find it by halving.
    const frontier = [];
    let g = G;
    for (let c = 0; c <= C; c++) {
      if (!feasible(c, g)) {
        if (!feasible(c, 0)) break;
        let lo = 0, hi = g; // lo is possible, hi is not.
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (feasible(c, mid)) lo = mid; else hi = mid;
        }
        g = lo;
      }
      frontier.push({ c, g });
    }

    // Rank: highest gain, then more charm levels.
    const sums = list => list.reduce((s, lv) => (s.push(s[s.length - 1] + lv.gain), s), [0]);
    const charmGain = sums(cfg.charmLevels), gearGain = sums(cfg.gearLevels);
    const gainOf = (c, g) => charmGain[c] + gearGain[g];
    let best = frontier[0];
    for (const f of frontier) {
      if (gainOf(f.c, f.g) >= gainOf(best.c, best.g) - EPS) best = f;
    }

    const plans = new Map();
    const getPlan = (c, g) => {
      const key = c + ',' + g;
      if (!plans.has(key)) plans.set(key, plan(c, g));
      return plans.get(key);
    };

    // The projection of later events needs only the best plan.
    if (cfg.bestOnly) return { combined: getPlan(best.c, best.g), sure };

    const tradeoff = frontier.map(f => ({ charms: f.c, gear: f.g, gain: gainOf(f.c, f.g) }));
    const maxC = frontier[frontier.length - 1].c, maxG = frontier[0].g;
    return {
      combined: getPlan(best.c, best.g),
      // As many charm levels as possible, then gear with the rest. And the
      // other way around.
      charmsFirst: getPlan(maxC, frontier[frontier.length - 1].g),
      gearFirst: getPlan(Math.max(...frontier.filter(f => f.g === maxG).map(f => f.c)), maxG),
      tradeoff,
      sure,
      sources: sourceItems(cfg),
    };
  }

  const api = { solve, lotCap, outputs, sourceItems, simplex, intSolve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Solver = api;
}
KingshotSolverModule(this);
