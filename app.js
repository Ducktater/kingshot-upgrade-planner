// Page logic: builds the input forms from CONFIG, runs the solver, shows results.
(function () {
  'use strict';

  const NAMES = {
    dragonEssence: 'Dragon Essence',
    charmDesigns: 'Charm Designs',
    charmBooks: 'Charm Books',
    artisanVisions: 'Artisan Visions',
    threads: 'Threads',
    satin: 'Satin',
    warChantChests: 'War Chant Custom Chests',
    allianceTokens: 'Alliance Championship Tokens',
    relicCoins: 'Swordland Relic Coins',
    tidalStones: 'Tidal Stones',
    trialCrystals: 'Trial Crystals',
    harvestChests: 'Harvest Custom Chests'
  };
  const name = k => NAMES[k] || k;
  // Known items first, in this order. Other items from config.js follow.
  const KNOWN_ORDER = ['dragonEssence', 'warChantChests', 'allianceTokens', 'relicCoins', 'tidalStones', 'trialCrystals',
    'charmDesigns', 'charmBooks', 'artisanVisions', 'threads', 'satin', 'harvestChests'];
  const invOrder = () => KNOWN_ORDER.filter(k => k in cfg.inventory)
    .concat(Object.keys(cfg.inventory).filter(k => !KNOWN_ORDER.includes(k)));
  const CHARM_COLS = ['charmBooks', 'charmDesigns'];
  const GEAR_COLS = ['satin', 'threads', 'artisanVisions'];

  const $ = sel => document.querySelector(sel);
  const fmt = n => n.toLocaleString('en-US');
  // ---- Saved values (localStorage) ----------------------------------------
  // The page saves "What I own", the charm levels and the gear levels in the
  // browser. On load, saved values win.
  // Inventory: config.js values are used only for items that have no saved value.
  // Levels: a saved list replaces the full config.js list.
  const STORE_KEY = 'kingshotUpgrades.inventory';
  const LEVEL_STORE_KEYS = {
    charmLevels: 'kingshotUpgrades.charmLevels',
    gearLevels: 'kingshotUpgrades.gearLevels',
  };

  function loadInventory() {
    const inv = structuredClone(CONFIG.inventory);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        for (const k in inv) {
          if (Number.isFinite(saved[k]) && saved[k] >= 0) inv[k] = Math.floor(saved[k]);
        }
      }
    } catch (e) { /* No storage or bad data: use config.js. */ }
    return inv;
  }

  function saveInventory() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg.inventory)); } catch (e) { /* Storage blocked. */ }
  }

  // A saved level row is valid when it has a text name and a whole number >= 0
  // for each cost column.
  function validLevel(lv, cols) {
    return lv !== null && typeof lv === 'object' && typeof lv.level === 'string'
      && cols.every(k => Number.isFinite(lv[k]) && lv[k] >= 0);
  }

  function loadLevels(listKey, cols) {
    try {
      const saved = JSON.parse(localStorage.getItem(LEVEL_STORE_KEYS[listKey]) || 'null');
      if (Array.isArray(saved) && saved.every(lv => validLevel(lv, cols))) {
        // Keep only the known columns, so stray keys do not reach the solver.
        return saved.map(lv => {
          const row = { level: lv.level };
          for (const k of cols) row[k] = Math.floor(lv[k]);
          return row;
        });
      }
    } catch (e) { /* No storage or bad data: use config.js. */ }
    return structuredClone(CONFIG[listKey]);
  }

  function saveLevels(listKey) {
    try { localStorage.setItem(LEVEL_STORE_KEYS[listKey], JSON.stringify(cfg[listKey])); } catch (e) { /* Storage blocked. */ }
  }

  function clearSaved() {
    try {
      localStorage.removeItem(STORE_KEY);
      for (const k in LEVEL_STORE_KEYS) localStorage.removeItem(LEVEL_STORE_KEYS[k]);
    } catch (e) { /* Storage blocked. */ }
  }

  let cfg = structuredClone(CONFIG);
  cfg.inventory = loadInventory();
  cfg.charmLevels = loadLevels('charmLevels', CHARM_COLS);
  cfg.gearLevels = loadLevels('gearLevels', GEAR_COLS);

  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of children) e.append(c);
    return e;
  }

  function toInt(v, min) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(min, n) : min;
  }

  function numInput(value, onChange, min = 0) {
    const i = el('input', { type: 'number', min, step: 1 });
    i.value = value;
    i.addEventListener('input', () => { onChange(toInt(i.value, min)); schedule(); });
    return i;
  }

  // ---- Input forms ---------------------------------------------------------

  function renderInventory() {
    const box = $('#inventory');
    box.replaceChildren();
    for (const k of invOrder()) {
      box.append(el('label', null, name(k), numInput(cfg.inventory[k], v => { cfg.inventory[k] = v; saveInventory(); })));
    }
  }

  // Editable table of upgrade levels (charms or gear), one row per level.
  function renderLevels(tableSel, listKey, cols) {
    const t = $(tableSel);
    const levels = cfg[listKey];
    const save = () => saveLevels(listKey);
    t.replaceChildren(el('tr', null,
      el('th', null, 'Level'),
      ...cols.map(k => el('th', { class: 'num' }, name(k))),
      el('th')));
    levels.forEach((lv, i) => {
      const name = el('input', { class: 'text', type: 'text' });
      name.value = lv.level;
      name.addEventListener('input', () => { lv.level = name.value; save(); schedule(); });
      const del = el('button', { type: 'button', title: 'Remove this level', 'aria-label': 'Remove level ' + lv.level }, '✕');
      del.addEventListener('click', () => { levels.splice(i, 1); save(); renderLevels(tableSel, listKey, cols); schedule(); });
      t.append(el('tr', null,
        el('td', null, name),
        ...cols.map(k => el('td', { class: 'num' }, numInput(lv[k], v => { lv[k] = v; save(); }))),
        el('td', null, del)));
    });
  }

  function addLevel(tableSel, listKey, cols) {
    const levels = cfg[listKey];
    const last = levels[levels.length - 1];
    const next = { level: String(last ? toInt(last.level, 0) + 1 : 1) };
    for (const k of cols) next[k] = last ? last[k] : 0;
    levels.push(next);
    saveLevels(listKey);
    renderLevels(tableSel, listKey, cols);
    schedule();
  }

  const renderCharms = () => renderLevels('#charms', 'charmLevels', CHARM_COLS);
  const renderGear = () => renderLevels('#gear', 'gearLevels', GEAR_COLS);

  function renderExchanges() {
    const t = $('#exchanges');
    t.replaceChildren(el('tr', null,
      el('th', null, 'Exchange'),
      el('th', { class: 'num' }, 'Give'),
      el('th', { class: 'num' }, 'Get'),
      el('th', { class: 'num' }, 'Limit'),
      el('th')));
    for (const key in cfg.exchanges) {
      const ex = cfg.exchanges[key];
      const limitKey = ex.maxTimes != null ? 'maxTimes' : ex.maxGive != null ? 'maxGive' : null;
      const unit = limitKey === 'maxTimes' ? 'times' : limitKey ? name(ex.from) + ' given' : '';
      const limit = limitKey
        ? numInput(ex[limitKey], v => { ex[limitKey] = v; })
        : el('span', { class: 'muted' }, 'No limit');
      const multi = ex.get !== null && typeof ex.get === 'object';
      // An exchange that gives several items gets one input per item.
      const get = multi
        ? el('div', { class: 'multi-get' }, ...Object.keys(ex.get).map(k =>
            el('label', null, name(k), numInput(ex.get[k], v => { ex.get[k] = v; }))))
        : numInput(ex.get, v => { ex.get = v; });
      t.append(el('tr', null,
        el('td', null, name(ex.from) + ' → ' + Object.keys(Solver.outputs(ex)).map(name).join(' + ')),
        el('td', { class: 'num' }, numInput(ex.give, v => { ex.give = v; }, 1)),
        el('td', { class: 'num' }, get),
        el('td', { class: 'num' }, limit),
        el('td', { class: 'muted' }, unit)));
    }
  }

  function renderInputs() {
    renderInventory();
    renderCharms();
    renderGear();
    renderExchanges();
  }

  // ---- Results -------------------------------------------------------------

  function levelText(what, levels, n) {
    if (n === 0) return 'no ' + what + ' levels';
    const first = levels[0].level, last = levels[n - 1].level;
    return n === 1 ? what + ' level ' + first : what + ' levels ' + first + '–' + last;
  }

  function card(title, plan, main) {
    const total = plan.charms + plan.gear;
    const c = el('div', { class: 'panel card' + (main ? ' main' : '') });
    c.append(
      el('h3', null, title),
      el('div', { class: 'big' }, total + (total === 1 ? ' upgrade' : ' upgrades')),
      el('div', { class: 'split muted' },
        levelText('charm', cfg.charmLevels, plan.charms) + ' + ' + levelText('gear', cfg.gearLevels, plan.gear)));
    // Currencies you own (or that the plan uses): how much the plan uses.
    for (const k of shownSources()) {
      c.append(el('div', null, name(k) + ' used: ' + fmt(plan.used[k]) + ' of ' + fmt(cfg.inventory[k])));
    }

    c.append(el('h4', null, 'Exchanges, in this order'));
    if (plan.exchanges.length === 0) {
      c.append(el('div', { class: 'muted' }, 'No exchanges needed.'));
    } else {
      const ol = el('ol');
      for (const x of plan.exchanges) {
        const got = Object.keys(x.get).filter(k => x.get[k] > 0).map(k => fmt(x.get[k]) + ' ' + name(k)).join(' + ');
        ol.append(el('li', null,
          fmt(x.give) + ' ' + name(x.from) + ' → ' + got,
          el('span', { class: 'muted' }, ' (' + fmt(x.times) + '×)')));
      }
      c.append(ol);
    }

    c.append(el('h4', null, 'Left over after all upgrades'));
    const t = el('table', null, el('tr', null,
      el('th', null, 'Item'), el('th', { class: 'num' }, 'Now'), el('th', { class: 'num' }, 'After')));
    for (const k of invOrder()) {
      t.append(el('tr', null,
        el('td', null, name(k)),
        el('td', { class: 'num' }, fmt(cfg.inventory[k])),
        el('td', { class: 'num' }, fmt(plan.final[k]))));
    }
    c.append(t);
    return c;
  }

  // Source currencies (not used by upgrades directly) that you own.
  let lastSources = [];
  const shownSources = () => lastSources.filter(k => cfg.inventory[k] > 0);

  function renderTradeoff(rows, best) {
    const t = $('#tradeoff');
    const src = shownSources();
    t.replaceChildren(el('tr', null,
      el('th', { class: 'num' }, 'Charm levels'),
      el('th', { class: 'num' }, 'Gear levels'),
      el('th', { class: 'num' }, 'Total'),
      ...src.map(k => el('th', { class: 'num' }, name(k) + ' used'))));
    for (const r of rows) {
      const isBest = r.charms === best.charms && r.gear === best.gear;
      t.append(el('tr', isBest ? { class: 'best' } : null,
        el('td', { class: 'num' }, String(r.charms)),
        el('td', { class: 'num' }, String(r.gear)),
        el('td', { class: 'num' }, String(r.total)),
        ...src.map(k => el('td', { class: 'num' }, fmt(r.used[k])))));
    }
  }

  // ---- Calculation ---------------------------------------------------------
  // After a change, the page waits DEBOUNCE_MS for more changes. Then the
  // solver runs.
  // The solver runs in a Web Worker (a background thread), so the page does
  // not hang. A new change stops a running calculation, so the page never
  // shows results for old inputs.
  // If the browser cannot run a worker, the solver runs on the page itself.
  // Then the page hangs while the solver runs.
  const DEBOUNCE_MS = 1000;

  let useWorker = typeof Worker === 'function' && typeof Blob === 'function'
    && typeof URL === 'function' && typeof URL.createObjectURL === 'function';
  let worker = null;     // The worker, kept for the next calculation.
  let workerUrl = null;  // Blob URL of the worker code.
  let running = false;   // True while the worker calculates.
  let job = 0;           // Number of the latest calculation.
  let t0 = 0;            // Start time of the latest calculation.

  // The worker code: the solver from solver.js, plus a message handler.
  // The page makes it from the solver source text, so no extra file must
  // load. Browsers can block worker files on a page opened from file://.
  function workerSource() {
    return '(' + KingshotSolverModule.toString() + ')(self);\n'
      + 'self.onmessage = function (e) {\n'
      + '  var id = e.data.id;\n'
      + '  try { self.postMessage({ id: id, res: Solver.solve(e.data.cfg) }); }\n'
      + '  catch (err) { self.postMessage({ id: id, error: String((err && err.message) || err) }); }\n'
      + '};\n';
  }

  function startWorker() {
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
    const w = new Worker(workerUrl);
    w.onmessage = e => {
      if (w !== worker || e.data.id !== job) return; // Result of an old calculation.
      running = false;
      if (e.data.error != null) showError(e.data.error);
      else showResults(e.data.res);
    };
    w.onerror = e => {
      // The worker did not start, or it failed. Use the page from now on.
      if (e && e.preventDefault) e.preventDefault();
      if (w !== worker) return;
      stopWorker();
      useWorker = false;
      compute();
    };
    return w;
  }

  function stopWorker() {
    if (worker) worker.terminate();
    worker = null;
    running = false;
  }

  // Stop a calculation that runs now. An idle worker stays for the next one.
  function cancel() {
    if (running) stopWorker();
  }

  // Dim the results while they do not match the inputs.
  function setStale(stale) {
    const s = $('#results-section');
    if (stale) s.setAttribute('data-stale', '');
    else s.removeAttribute('data-stale');
  }

  function showError(msg) {
    const err = $('#error');
    err.textContent = 'Error: ' + msg;
    err.hidden = false;
    $('#status').textContent = '';
  }

  function showResults(res) {
    lastSources = res.sources;
    $('#results').replaceChildren(
      card('Best mix', res.combined, true),
      card('Charms only', res.charmsOnly),
      card('Gear only', res.gearOnly));
    renderTradeoff(res.tradeoff, res.combined);
    setStale(false);
    $('#status').textContent = 'Calculated in ' + Math.round(performance.now() - t0) + ' ms.';
  }

  function compute() {
    clearTimeout(timer);
    cancel();
    $('#error').hidden = true;
    setStale(true);
    job++;
    t0 = performance.now();
    if (useWorker) {
      try {
        if (!worker) worker = startWorker();
        worker.postMessage({ id: job, cfg });
        running = true;
        $('#status').textContent = 'Calculating…';
        return;
      } catch (e) {
        // No worker possible here. Use the page from now on.
        stopWorker();
        useWorker = false;
      }
    }
    let res;
    try {
      res = Solver.solve(cfg);
    } catch (e) {
      showError(e.message);
      return;
    }
    showResults(res);
  }

  let timer = null;
  function schedule() {
    clearTimeout(timer);
    cancel();
    setStale(true);
    $('#status').textContent = 'Waiting for changes to stop…';
    timer = setTimeout(compute, DEBOUNCE_MS);
  }

  $('#add-charm-level').addEventListener('click', () => addLevel('#charms', 'charmLevels', CHARM_COLS));
  $('#add-gear-level').addEventListener('click', () => addLevel('#gear', 'gearLevels', GEAR_COLS));

  $('#reset').addEventListener('click', () => {
    clearSaved();
    cfg = structuredClone(CONFIG);
    renderInputs();
    compute();
  });

  renderInputs();
  compute();
})();
