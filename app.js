// Page logic: input forms, runs the solver, shows results.
// The planning itself is in planner.js, the exchanges are in solver.js.
(function () {
  'use strict';

  const P = Planner;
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
    harvestChests: 'Harvest Custom Chests',
    winterWishes: 'Winter Wishes',
  };
  const TYPE_NAMES = { infantry: 'Infantry', archer: 'Archer', cavalry: 'Cavalry' };
  const ITEM_ICONS = {
    satin: 'satin.webp', threads: 'gilded-threads.webp', artisanVisions: 'artisans-vision.webp',
    charmBooks: 'charm-guide.webp', charmDesigns: 'charm-design.webp',
    warChantChests: 'war-chant-chest.png', allianceTokens: 'championship-badge.webp', relicCoins: 'relic-coin.png',
    tidalStones: 'tidal-stone.webp', trialCrystals: 'trial-crystal.webp', winterWishes: 'winter-credit.webp',
  };
  const name = k => NAMES[k] || k;
  // The same order as in the game: cavalry, infantry, archer.
  const TYPE_ORDER = ['cavalry', 'infantry', 'archer'];
  // Known items first, in this order. Other items from config.js follow.
  const KNOWN_ORDER = ['dragonEssence', 'warChantChests', 'allianceTokens', 'relicCoins', 'tidalStones', 'trialCrystals',
    'charmDesigns', 'charmBooks', 'artisanVisions', 'threads', 'satin', 'harvestChests'];
  const invOrder = () => KNOWN_ORDER.filter(k => k in cfg.inventory)
    .concat(Object.keys(cfg.inventory).filter(k => !KNOWN_ORDER.includes(k)));

  const $ = sel => document.querySelector(sel);
  const fmt = n => n.toLocaleString('en-US');
  // A score difference as growth in %.
  const grow = n => '+' + (100 * (Math.exp(n / 100) - 1)).toFixed(2) + '%';

  // ---- Saved values (localStorage) ----------------------------------------
  // On load, saved values win over config.js.
  // Inventory: config.js values are used only for items that have no saved value.
  const STORE_KEY = 'kingshotUpgrades.inventory';
  const SETUP_KEY = 'kingshotUpgrades.setup';
  const OLD_KEYS = ['kingshotUpgrades.charmLevels', 'kingshotUpgrades.gearLevels']; // From older versions.

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* Storage blocked. */ }
  }

  function loadInventory() {
    const inv = structuredClone(CONFIG.inventory), saved = read(STORE_KEY);
    if (saved && typeof saved === 'object') {
      for (const k in inv) if (Number.isFinite(saved[k]) && saved[k] >= 0) inv[k] = Math.floor(saved[k]);
    }
    return inv;
  }
  const saveInventory = () => write(STORE_KEY, cfg.inventory);

  // The setup: levels, importance, Infusion, modes and lists. Levels are kept
  // as names, so that they stay correct if data.js changes.
  const MODES = ['auto', 'list'];
  const STATS = [['attack', 'Attack'], ['defense', 'Defense'], ['lethality', 'Lethality'], ['health', 'Health']];
  const GOALS = { strength: 'Strength', points: 'KvK points' };
  const EVENTS = [1, 2, 3, 4, 5]; // The events that the projection shows.
  const isGear = v => P.indexOf(P.GEAR, v) >= 0, isCharm = v => P.indexOf(P.CHARMS, v) >= 0;
  const isCount = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

  function loadSetup(saved) {
    const s = structuredClone({
      pieces: CONFIG.pieces, report: CONFIG.report, importance: CONFIG.importance, goal: CONFIG.goal, income: {}, projectEvent: 2,
      gearMode: CONFIG.gearMode, charmMode: CONFIG.charmMode, gearList: CONFIG.gearList, charmList: CONFIG.charmList,
    });
    if (!saved || typeof saved !== 'object') return s;
    // Take each saved value only when it is valid.
    s.pieces.forEach((p, i) => {
      const q = Array.isArray(saved.pieces) && saved.pieces[i];
      if (!q) return;
      if (isGear(q.gear)) p.gear = q.gear;
      if (isCount(q.infusion, P.MAX_INFUSION)) p.infusion = q.infusion;
      p.charms = p.charms.map((c, j) => Array.isArray(q.charms) && isCharm(q.charms[j]) ? q.charms[j] : c);
    });
    for (const t of P.TYPES) if (saved.importance && isCount(saved.importance[t], 1000)) s.importance[t] = saved.importance[t];
    // Income per event. Only the items that you typed. See incomeOf.
    for (const k in cfg.inventory) if (saved.income && isCount(saved.income[k], 1e9)) s.income[k] = saved.income[k];
    if (EVENTS.includes(saved.projectEvent)) s.projectEvent = saved.projectEvent;
    for (const t of P.TYPES) for (const [k] of STATS) {
      const v = saved.report && saved.report[t] && saved.report[t][k];
      if (Number.isFinite(v) && v >= 0) s.report[t][k] = v;
    }
    if (saved.goal in GOALS) s.goal = saved.goal;
    if (MODES.includes(saved.gearMode)) s.gearMode = saved.gearMode;
    if (MODES.includes(saved.charmMode)) s.charmMode = saved.charmMode;
    const n = s.pieces.length - 1;
    if (Array.isArray(saved.gearList)) {
      s.gearList = saved.gearList.filter(w => w && isCount(w.piece, n)
        && (w.track === 'gear' ? isGear(w.to) : w.track === 'infusion' && isCount(w.to, P.MAX_INFUSION)));
    }
    if (Array.isArray(saved.charmList)) {
      s.charmList = saved.charmList.filter(w => w && isCount(w.piece, n) && isCount(w.charm, 2) && isCharm(w.to));
    }
    return s;
  }
  const saveSetup = () => write(SETUP_KEY, setup);

  let cfg = structuredClone(CONFIG);
  cfg.inventory = loadInventory();
  let setup = loadSetup(read(SETUP_KEY));

  // ---- Setup in the form that planner.js uses ------------------------------

  // Piece numbers in the order of the game.
  const pieceOrder = () => TYPE_ORDER.flatMap(t => setup.pieces.map((p, i) => i).filter(i => setup.pieces[i].type === t));

  const types = () => setup.pieces.map(p => p.type);
  const weights = () => Object.fromEntries(P.TYPES.map(t => [t, setup.importance[t] / 100]));
  const event = () => GAME_DATA.events.kvk;
  // The bonuses that do not come from gear and charms: report minus gear and charms.
  function otherBonuses() {
    const mine = P.statsByType(state(), types()), out = {};
    for (const t of P.TYPES) {
      out[t] = {};
      for (const [k] of STATS) out[t][k] = setup.report[t][k] - mine[t][k];
    }
    return out;
  }
  const aim = () => ({ weight: weights(), other: otherBonuses(), event: setup.goal === 'points' ? event() : null });
  const state = () => ({
    gear: setup.pieces.map(p => P.indexOf(P.GEAR, p.gear)),
    infusion: setup.pieces.map(p => p.infusion),
    charms: setup.pieces.flatMap(p => p.charms.map(c => P.indexOf(P.CHARMS, c))),
  });
  const gearWish = w => ({ track: w.track, i: w.piece, to: w.track === 'gear' ? P.indexOf(P.GEAR, w.to) : w.to });
  const charmWish = w => ({ track: 'charms', i: w.piece * 3 + w.charm, to: P.indexOf(P.CHARMS, w.to) });

  // ---- Small page helpers ---------------------------------------------------

  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of children) if (c != null) e.append(c);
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

  // options: [[value, text]] or { group: [[value, text]] }.
  function select(options, value, label, onChange) {
    const s = el('select', { 'aria-label': label });
    const add = (box, list) => list.forEach(([v, text]) => box.append(el('option', { value: v }, text)));
    if (Array.isArray(options)) add(s, options);
    else for (const g in options) { const o = el('optgroup', { label: g }); add(o, options[g]); s.append(o); }
    s.value = String(value);
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  // ---- Icons ------------------------------------------------------------------

  const img = (src, big) => el('img', { src: 'icons/' + src, alt: '', class: 'icon' + (big ? ' big' : '') });
  const itemIcon = k => (ITEM_ICONS[k] ? img('items/' + ITEM_ICONS[k]) : null);
  const withIcon = k => el('span', { class: 'with-icon' }, itemIcon(k), name(k));
  const isUseUp = k => (cfg.useUp || []).includes(k);
  const useUpTag = k => (isUseUp(k) ? el('span', { class: 'use-up', title: 'Temporary currency (useUp in config.js)' }, 'use up') : null);

  function gearIcon(piece, level, big) {
    const l = P.GEAR[level];
    if (l.base < 0) return img('items/' + setup.pieces[piece].type + '.png', big);
    const m = /^(\w+)(?: T(\d))? (\d)★$/.exec(GAME_DATA.gear[l.base][0]);
    return img('gear/' + setup.pieces[piece].art + '_' + m[1].toLowerCase() + '_t' + (m[2] || 0) + '_s' + m[3] + '.webp', big);
  }
  // Gear icon with the Infusion level in a badge. Level 0 has no badge.
  const infusedIcon = (piece, level, infusion, big) => el('span', { class: 'infused' }, gearIcon(piece, level, big),
    infusion > 0 ? el('span', { class: 'lv' }, 'Lv. ' + infusion) : '');
  function charmIcon(piece, level) {
    const l = P.CHARMS[level], type = setup.pieces[piece].type;
    if (l.base < 0) return img('items/' + type + '.png');
    return img('charms/' + (type === 'archer' ? 'archery' : type) + '_lvl' + (l.base + 1) + '.webp');
  }

  const costText = cost => el('span', { class: 'costs' }, ...Object.keys(cost).filter(k => cost[k] > 0)
    .map(k => el('span', { class: 'with-icon', title: name(k) }, itemIcon(k), fmt(cost[k]))));

  // ---- Input forms ---------------------------------------------------------

  function renderInventory() {
    $('#inventory').replaceChildren(...invOrder().map(k =>
      el('label', null, el('span', null, withIcon(k), useUpTag(k)), numInput(cfg.inventory[k], v => { cfg.inventory[k] = v; saveInventory(); renderIncome(); }))));
  }

  function renderImportance() {
    $('#importance').replaceChildren(...TYPE_ORDER.map(t =>
      el('label', null, el('span', { class: 'with-icon' }, img('items/' + t + '.png'), TYPE_NAMES[t]),
        numInput(setup.importance[t], v => { setup.importance[t] = Math.min(1000, v); saveSetup(); }))));
  }

  // Levels of one list as dropdown options, highest useful level last.
  const levelOptions = (list, from) => list.map((l, i) => [l.name, l.name, i]).filter(o => o[2] >= from);
  const infusionOptions = from => {
    const o = [];
    for (let l = from; l <= CONFIG.maxInfusion; l++) o.push([l, l === 0 ? 'None' : 'Level ' + l]);
    return o;
  };

  // A change of the current levels also changes what the lists can offer.
  // The totals from the battle report follow the levels.
  function levelsChanged() {
    const old = P.statsByType(shownState, types()), now = P.statsByType(state(), types());
    for (const t of P.TYPES) for (const [k] of STATS) {
      setup.report[t][k] = Math.max(0, Math.round(10 * (setup.report[t][k] + now[t][k] - old[t][k])) / 10);
    }
    renderReport();
    saveSetup();
    renderPieces();
    renderLists();
    renderStats();
    schedule();
  }

  let shownState = null; // The levels that the page shows now.
  function renderPieces() {
    const st = state();
    shownState = st;
    $('#pieces').replaceChildren(...pieceOrder().map(i => {
      const p = setup.pieces[i];
      return el('div', { class: 'piece' },
        infusedIcon(i, st.gear[i], st.infusion[i], true),
        el('div', { class: 'piece-levels' },
          el('strong', null, p.name),
          el('label', null, 'Level', select(levelOptions(P.GEAR, 0), p.gear, p.name + ' level', v => { p.gear = v; levelsChanged(); })),
          el('label', null, 'Infusion', select(infusionOptions(0), p.infusion, p.name + ' Infusion', v => { p.infusion = Number(v); levelsChanged(); }))),
        el('div', { class: 'piece-charms' }, ...p.charms.map((c, j) => el('div', null,
          charmIcon(i, st.charms[i * 3 + j]),
          select(levelOptions(P.CHARMS, 0), c, p.name + ' charm ' + (j + 1), v => { p.charms[j] = v; levelsChanged(); })))));
    }));
  }

  function renderStats() {
    const s = P.statsByType(state(), types());
    $('#my-stats').replaceChildren(
      el('tr', null, el('th', null, 'Troops'), ...STATS.map(([, h]) => el('th', { class: 'num' }, h))),
      ...TYPE_ORDER.map(t => el('tr', null,
        el('td', null, img('items/' + t + '.png'), TYPE_NAMES[t]),
        ...STATS.map(([k]) => el('td', { class: 'num' }, '+' + s[t][k].toFixed(1) + '%')))));
  }

  function renderReport() {
    $('#report').replaceChildren(
      el('tr', null, el('th', null, 'Troops'), ...STATS.map(([, h]) => el('th', null, h))),
      ...TYPE_ORDER.map(t => el('tr', null,
        el('td', null, img('items/' + t + '.png'), TYPE_NAMES[t]),
        ...STATS.map(([k, h]) => {
          const i = el('input', { type: 'number', min: 0, step: 0.1, 'aria-label': TYPE_NAMES[t] + ' ' + h });
          i.value = setup.report[t][k];
          i.addEventListener('input', () => { setup.report[t][k] = Math.max(0, Number(i.value) || 0); saveSetup(); schedule(); });
          return el('td', null, i);
        }))));
  }

  // ---- Goal ------------------------------------------------------------------

  function renderGoal() {
    const buttons = Object.keys(GOALS).map(g => {
      const b = el('button', { type: 'button', 'aria-pressed': String(g === setup.goal) }, GOALS[g]);
      b.addEventListener('click', () => { setup.goal = g; saveSetup(); renderGoal(); compute(); });
      return b;
    });
    $('#goal').replaceChildren(...buttons);
    $('#goal-hint').textContent = setup.goal === 'points'
      ? 'Goal: the most KvK points. Importance has no effect.'
      : 'Goal: the strongest troops in battle (attack × lethality and defense × health). KvK points have no effect.';
  }

  // ---- Lists of next upgrades -------------------------------------------------

  const MODE_TEXT = {
    auto: ['Best order', 'The page picks the upgrades with the most strength (or KvK points, see Results) for their price, in small stages. For gear, it compares normal upgrades with Infusion.'],
    list: ['My own list', 'The page buys the upgrades in this order, as far as your materials go. It can stop at a small stage.'],
  };

  function renderMode(sel, current, set) {
    $(sel).replaceChildren(...MODES.map(m => {
      const b = el('button', { type: 'button', 'aria-pressed': String(m === current) }, MODE_TEXT[m][0]);
      b.addEventListener('click', () => { set(m); saveSetup(); renderLists(); schedule(); });
      return b;
    }));
  }

  // One table of wishes. kind: 'gear' or 'charm'.
  function renderList(kind) {
    const gear = kind === 'gear';
    const list = gear ? setup.gearList : setup.charmList;
    const wishes = gear ? setup.gearList.map(gearWish) : list.map(charmWish);
    const { rows } = P.expandList(wishes, state(), types(), aim());
    const changed = () => { saveSetup(); renderList(kind); schedule(); };
    const items = {};
    pieceOrder().forEach(i => {
      const p = setup.pieces[i];
      items[p.name] = gear
        ? [[i + ':gear', p.name + ' – level'], [i + ':infusion', p.name + ' – Infusion']]
        : p.charms.map((c, j) => [i + ':' + j, p.name + ' – charm ' + (j + 1)]);
    });

    const table = $('#' + kind + '-list');
    table.replaceChildren(el('tr', null, ...['', 'Upgrade', 'From', 'To', 'Cost', ''].map(h => el('th', null, h))));
    list.forEach((w, r) => {
      const { from, cost } = rows[r], levels = gear ? P.GEAR : P.CHARMS;
      const inf = w.track === 'infusion';
      const what = select(items, w.piece + ':' + (gear ? w.track : w.charm), 'Upgrade ' + (r + 1), v => {
        const [piece, x] = v.split(':');
        w.piece = Number(piece);
        if (gear) w.track = x; else w.charm = Number(x);
        // Start with the next full level of the new choice.
        w.to = null;
        w.to = nextTarget(kind, w, r);
        changed();
      });
      const options = inf ? infusionOptions(from + 1) : levelOptions(levels, from + 1);
      const reached = wishes[r].to <= from;
      if (reached) options.unshift([w.to, (inf ? 'Level ' : '') + w.to]);
      const to = select(options, w.to, 'Target of upgrade ' + (r + 1), v => { w.to = inf ? Number(v) : v; changed(); });
      const button = (text, label, onClick) => {
        const b = el('button', { type: 'button', title: label, 'aria-label': label + ' ' + (r + 1) }, text);
        b.addEventListener('click', () => { onClick(); changed(); });
        return b;
      };
      const up = button('↑', 'Move up', () => { list.splice(r - 1, 0, list.splice(r, 1)[0]); });
      up.disabled = r === 0;
      // Old icon → new icon. For Infusion, the badge shows the level.
      const iconOf = level => (inf ? infusedIcon(w.piece, state().gear[w.piece], level) : gear ? gearIcon(w.piece, level) : charmIcon(w.piece, level));
      const icons = reached ? [iconOf(from)] : [iconOf(from), '→', iconOf(wishes[r].to)];
      table.append(el('tr', null,
        el('td', null, el('span', { class: 'icon-step' }, ...icons)),
        el('td', null, what),
        el('td', null, inf ? 'Level ' + from : levels[from].name),
        el('td', null, to),
        el('td', null, reached ? 'Already reached' : costText(cost)),
        el('td', null, el('span', { class: 'row-buttons' }, up, button('✕', 'Remove', () => { list.splice(r, 1); })))));
    });
  }

  // The next full level for row r, after the rows above it.
  function nextTarget(kind, w, r) {
    const st = state();
    const above = kind === 'gear' ? setup.gearList.slice(0, r).map(gearWish) : setup.charmList.slice(0, r).map(charmWish);
    for (const a of above) st[a.track][a.i] = Math.max(st[a.track][a.i], a.to);
    if (kind === 'gear' && w.track === 'infusion') return Math.min(CONFIG.maxInfusion, st.infusion[w.piece] + 1);
    const levels = kind === 'gear' ? P.GEAR : P.CHARMS;
    const now = kind === 'gear' ? st.gear[w.piece] : st.charms[w.piece * 3 + w.charm];
    const next = levels.findIndex((l, i) => i > now && l.full);
    return levels[next < 0 ? now : next].name;
  }

  // A new row copies the piece or charm of the last row.
  function addRow(kind) {
    const list = kind === 'gear' ? setup.gearList : setup.charmList, last = list[list.length - 1];
    const w = kind === 'gear'
      ? { piece: last ? last.piece : 0, track: last ? last.track : 'gear', to: null }
      : { piece: last ? last.piece : 0, charm: last ? last.charm : 0, to: null };
    w.to = nextTarget(kind, w, list.length);
    list.push(w);
    saveSetup();
    renderList(kind);
    schedule();
  }

  function renderLists() {
    renderMode('#gear-mode', setup.gearMode, m => { setup.gearMode = m; });
    renderMode('#charm-mode', setup.charmMode, m => { setup.charmMode = m; });
    $('#gear-hint').textContent = MODE_TEXT[setup.gearMode][1];
    $('#charm-hint').textContent = MODE_TEXT[setup.charmMode][1];
    $('#gear-list-box').hidden = setup.gearMode !== 'list';
    $('#charm-list-box').hidden = setup.charmMode !== 'list';
    renderList('gear');
    renderList('charm');
  }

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
        el('td', null, withIcon(ex.from), ' → ', ...Object.keys(Solver.outputs(ex)).flatMap((k, i) => (i ? [' + ', withIcon(k)] : [withIcon(k)]))),
        el('td', { class: 'num' }, numInput(ex.give, v => { ex.give = v; }, 1)),
        el('td', { class: 'num' }, get),
        el('td', { class: 'num' }, limit),
        el('td', { class: 'muted' }, unit)));
    }
  }

  function renderInputs() {
    renderGoal();
    renderInventory();
    renderImportance();
    renderPieces();
    renderLists();
    renderStats();
    renderReport();
    renderExchanges();
    renderIncome();
  }

  // ---- Job for the solver --------------------------------------------------------
  // The solver gets the single steps in order, and buys as many as it can.

  let steps = { gear: [], charms: [] }; // Steps of the latest calculation.

  // The steps to try and the solver input, for these levels and this inventory.
  // With goOn, the page continues with the best order after your own list ends.
  function planInput(st, inventory, goOn) {
    const t = types(), w = aim();
    // More steps than you can pay: each other item could also become satin.
    const much = 3 * P.price(inventory) + 2000000;
    const bestGear = from => P.bestGear(from, much, CONFIG.maxInfusion, t, w).steps;
    const bestCharms = from => P.bestCharms(from, 100, t, w).steps;
    const own = (list, best) => {
      const { steps: first } = P.expandList(list, st, t, w);
      return goOn ? first.concat(best(after(st, first))) : first;
    };
    const gear = (setup.gearMode === 'auto' ? bestGear(st) : own(setup.gearList.map(gearWish), bestGear)).slice(0, 600);
    const charms = setup.charmMode === 'auto' ? bestCharms(st) : own(setup.charmList.map(charmWish), bestCharms);
    const plain = s => ({ ...s.cost, gain: s.gain });
    return {
      steps: { gear, charms },
      input: { inventory, savePriority: cfg.savePriority, useUp: cfg.useUp, exchanges: cfg.exchanges,
        gearLevels: gear.map(plain), charmLevels: charms.map(plain) },
    };
  }

  // The levels after these steps.
  function after(st, list) {
    const n = structuredClone(st);
    for (const s of list) n[s.track][s.i] = s.to;
    return n;
  }
  const boughtSteps = (all, plan) => all.gear.slice(0, plan.gear).concat(all.charms.slice(0, plan.charms));

  // ---- Results -------------------------------------------------------------

  // Old icon → new icon. One icon if both are the same picture.
  const iconStep = (from, to) => el('span', { class: 'icon-step' }, from, ...(from.src === to.src ? [] : ['→', to]));

  // The bought steps, added up for each piece or charm: icons and text.
  function bought(list) {
    const st = state(), sum = new Map();
    for (const s of list) {
      const key = s.track + s.i;
      if (!sum.has(key)) sum.set(key, { track: s.track, i: s.i, from: st[s.track][s.i], to: s.to });
      sum.get(key).to = s.to;
    }
    const order = pieceOrder();
    const place = b => (b.track === 'charms' ? order.indexOf(Math.floor(b.i / 3)) * 3 + b.i % 3 : order.indexOf(b.i));
    return [...sum.values()].sort((a, b) => (b.track > a.track) - (b.track < a.track) || place(a) - place(b)).map(b => {
      if (b.track === 'charms') {
        const p = Math.floor(b.i / 3);
        return el('li', null, iconStep(charmIcon(p, b.from), charmIcon(p, b.to)), setup.pieces[p].name + ' charm ' + (b.i % 3 + 1) + ': '
          + P.CHARMS[b.from].name + ' → ' + P.CHARMS[b.to].name);
      }
      const inf = b.track === 'infusion';
      return el('li', null, inf ? el('span', { class: 'icon-step' }, infusedIcon(b.i, st.gear[b.i], b.from), '→', infusedIcon(b.i, st.gear[b.i], b.to))
        : iconStep(gearIcon(b.i, b.from), gearIcon(b.i, b.to)), setup.pieces[b.i].name + ': '
        + (inf ? 'Infusion ' + b.from + ' → ' + b.to : P.GEAR[b.from].name + ' → ' + P.GEAR[b.to].name));
    });
  }

  function card(title, plan, main, sure) {
    const gear = steps.gear.slice(0, plan.gear), charms = steps.charms.slice(0, plan.charms);
    const now = state();
    const d = P.compare(now, after(now, gear.concat(charms)), types(), aim(), event());
    const strength = grow(d.gearScore + d.charmScore) + ' strength', points = '+' + fmt(Math.round(d.points)) + ' KvK points';
    const byPoints = setup.goal === 'points';
    const c = el('div', { class: 'panel card' + (main ? ' main' : '') });
    c.append(
      el('h3', null, title),
      el('div', { class: 'big' }, byPoints ? points : strength),
      el('div', { class: 'split muted' }, byPoints ? strength : points),
      el('div', { class: 'split muted' }, 'Strength: gear ' + grow(d.gearScore) + ', charms ' + grow(d.charmScore)));
    if (!plan.exact || !sure) {
      c.append(el('div', { class: 'muted' }, 'Note: the calculation stopped early. This plan is valid, but a slightly better plan can exist.'));
    }

    c.append(el('h4', null, 'Upgrades to buy'));
    const list = bought(gear.concat(charms));
    c.append(list.length ? el('ul', { class: 'buy' }, ...list) : el('div', { class: 'muted' }, 'None.'));

    c.append(el('h4', null, 'Exchanges, in this order'));
    if (plan.exchanges.length === 0) {
      c.append(el('div', { class: 'muted' }, 'No exchanges needed.'));
    } else {
      const ol = el('ol');
      for (const x of plan.exchanges) {
        const got = Object.keys(x.get).filter(k => x.get[k] > 0);
        ol.append(el('li', null,
          itemIcon(x.from), fmt(x.give) + ' ' + name(x.from) + ' → ',
          ...got.flatMap((k, i) => [i ? ' + ' : null, itemIcon(k), fmt(x.get[k]) + ' ' + name(k)]).filter(Boolean),
          el('span', { class: 'muted' }, ' (' + fmt(x.times) + '×)')));
      }
      c.append(ol);
    }

    c.append(el('h4', null, 'Left over after all upgrades'));
    const t = el('table', null, el('tr', null,
      el('th', null, 'Item'), el('th', { class: 'num' }, 'Now'), el('th', { class: 'num' }, 'After')));
    for (const k of invOrder()) {
      t.append(el('tr', null,
        el('td', null, withIcon(k), useUpTag(k)),
        el('td', { class: 'num' }, fmt(cfg.inventory[k])),
        el('td', { class: 'num' }, fmt(plan.final[k]))));
    }
    c.append(t);
    return c;
  }

  function renderTradeoff(rows, best) {
    $('#tradeoff').replaceChildren(el('tr', null,
      ...['Charm steps', 'Gear steps', setup.goal === 'points' ? 'KvK points' : 'Strength'].map(h => el('th', { class: 'num' }, h))),
    ...rows.map(r => el('tr', r.charms === best.charms && r.gear === best.gear ? { class: 'best' } : null,
      ...[r.charms, r.gear, setup.goal === 'points' ? '+' + fmt(Math.round(r.gain)) : grow(r.gain)].map(v => el('td', { class: 'num' }, String(v))))));
  }

  // ---- Projection: your gear after more events ------------------------------------

  // What you earn before each next event: the number you typed, or else the
  // amount in "What I own". Temporary currencies do not come back.
  const incomeDefault = k => (isUseUp(k) ? 0 : cfg.inventory[k]);
  const incomeOf = k => (k in setup.income ? setup.income[k] : incomeDefault(k));

  function renderIncome() {
    $('#income').replaceChildren(...invOrder().map(k => {
      const i = el('input', { type: 'number', min: 0, step: 1, placeholder: incomeDefault(k) });
      if (k in setup.income) i.value = setup.income[k];
      i.addEventListener('input', () => {
        if (i.value === '') delete setup.income[k]; else setup.income[k] = Math.min(1e9, toInt(i.value, 0));
        saveSetup();
        schedule();
      });
      return el('label', null, el('span', null, withIcon(k), useUpTag(k)), i);
    }));
  }

  let events = []; // events[n]: { st, sure } after event n.

  // Plan the next events one by one. Event 1 is the plan "Best mix".
  function project(plan, sure) {
    events = [{ st: state(), sure: true }];
    const next = (n, all, p, ok) => {
      const st = after(events[n - 1].st, boughtSteps(all, p));
      events[n] = { st, sure: events[n - 1].sure && ok && p.exact };
      renderProjection();
      if (n === EVENTS[EVENTS.length - 1]) return;
      const inventory = {};
      for (const k in cfg.inventory) inventory[k] = (isUseUp(k) ? 0 : p.final[k]) + incomeOf(k);
      const job = planInput(st, inventory, true);
      ask({ ...job.input, bestOnly: true }, r => next(n + 1, job.steps, r.combined, r.sure),
        msg => { $('#project-status').textContent = 'Error: ' + msg; });
    };
    next(1, steps, plan, sure);
  }

  function renderProjection() {
    $('#project-events').replaceChildren(...EVENTS.map(n => {
      const b = el('button', { type: 'button', 'aria-pressed': String(n === setup.projectEvent) }, 'After ' + n + (n === 1 ? ' event' : ' events'));
      b.addEventListener('click', () => { setup.projectEvent = n; saveSetup(); renderProjection(); });
      return b;
    }));
    const e = events[setup.projectEvent], now = state();
    $('#project-status').textContent = !e ? 'Calculating…'
      : e.sure ? '' : 'Note: a calculation stopped early. The real result can be slightly better.';
    $('#projection').hidden = !e;
    if (!e) return;
    const { st } = e;
    const change = (from, to) => (from === to ? to : el('span', null, from + ' → ', el('strong', null, to)));
    const level = (list, i) => list[i].name.replace('Level ', '');
    $('#project-pieces').replaceChildren(...pieceOrder().map(i => el('div', { class: 'piece' },
      infusedIcon(i, st.gear[i], st.infusion[i], true),
      el('div', { class: 'piece-levels' },
        el('strong', null, setup.pieces[i].name),
        el('div', null, change(level(P.GEAR, now.gear[i]), level(P.GEAR, st.gear[i]))),
        el('div', null, 'Infusion ', change(String(now.infusion[i]), String(st.infusion[i])))),
      el('div', { class: 'piece-charms' }, ...[0, 1, 2].map(j => i * 3 + j).map(c => el('div', null,
        charmIcon(i, st.charms[c]),
        el('div', null, change(level(P.CHARMS, now.charms[c]), level(P.CHARMS, st.charms[c])))))))));
    // Total bonuses, as in a battle report.
    const a = P.statsByType(now, types()), b = P.statsByType(st, types());
    $('#project-stats').replaceChildren(
      el('tr', null, el('th', null, 'Total bonus'), ...STATS.map(([, h]) => el('th', { class: 'num' }, h))),
      ...TYPE_ORDER.map(t => el('tr', null,
        el('td', null, img('items/' + t + '.png'), TYPE_NAMES[t]),
        ...STATS.map(([k]) => el('td', { class: 'num' }, change('+' + setup.report[t][k].toFixed(1) + '%',
          '+' + (setup.report[t][k] + b[t][k] - a[t][k]).toFixed(1) + '%'))))));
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

  let asked = null; // { done, fail }: what to do with the answer of the worker.

  function startWorker() {
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
    const w = new Worker(workerUrl);
    w.onmessage = e => {
      if (w !== worker || e.data.id !== job) return; // Result of an old calculation.
      running = false;
      if (e.data.error != null) asked.fail(e.data.error);
      else asked.done(e.data.res);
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
    $('#results').replaceChildren(
      card('Best mix', res.combined, true, res.sure),
      card('Charms first, then gear', res.charmsFirst, false, res.sure),
      card('Gear first, then charms', res.gearFirst, false, res.sure));
    renderTradeoff(res.tradeoff, res.combined);
    setStale(false);
    $('#status').textContent = 'Calculated in ' + Math.round(performance.now() - t0) + ' ms.';
    project(res.combined, res.sure);
  }

  function compute() {
    clearTimeout(timer);
    cancel();
    $('#error').hidden = true;
    setStale(true);
    job++;
    t0 = performance.now();
    events = [];
    renderProjection();
    $('#status').textContent = 'Calculating…';
    const first = planInput(state(), cfg.inventory, false);
    steps = first.steps;
    ask(first.input, showResults, showError);
  }

  // Run the solver. Then call done(result) or fail(message).
  function ask(input, done, fail) {
    if (useWorker) {
      try {
        if (!worker) worker = startWorker();
        asked = { done, fail };
        worker.postMessage({ id: job, cfg: input });
        running = true;
        return;
      } catch (e) {
        // No worker possible here. Use the page from now on.
        stopWorker();
        useWorker = false;
      }
    }
    let res;
    try {
      res = Solver.solve(input);
    } catch (e) {
      fail(e.message);
      return;
    }
    done(res);
  }

  let timer = null;
  function schedule() {
    clearTimeout(timer);
    cancel();
    setStale(true);
    $('#status').textContent = 'Waiting for changes to stop…';
    timer = setTimeout(compute, DEBOUNCE_MS);
  }

  $('#add-gear').addEventListener('click', () => addRow('gear'));
  $('#add-charm').addEventListener('click', () => addRow('charm'));

  $('#reset').addEventListener('click', () => {
    try { for (const k of [STORE_KEY, SETUP_KEY, ...OLD_KEYS]) localStorage.removeItem(k); } catch (e) { /* Storage blocked. */ }
    cfg = structuredClone(CONFIG);
    setup = loadSetup(null);
    renderInputs();
    compute();
  });

  renderInputs();
  compute();
})();
