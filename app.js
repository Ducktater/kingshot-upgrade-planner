// Page logic: input forms, runs the solver, shows results.
// The planning itself is in planner.js, the exchanges are in solver.js.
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
    harvestChests: 'Harvest Custom Chests',
    winterWishes: 'Winter Wishes',
  };
  const TYPE_NAMES = { infantry: 'Infantry', archer: 'Archer', cavalry: 'Cavalry' };
  const ITEM_ICONS = {
    satin: 'satin.webp',
    threads: 'gilded-threads.webp',
    artisanVisions: 'artisans-vision.webp',
    charmBooks: 'charm-guide.webp',
    charmDesigns: 'charm-design.webp',
    warChantChests: 'war-chant-chest.png',
    allianceTokens: 'championship-badge.webp',
    relicCoins: 'relic-coin.png',
    tidalStones: 'tidal-stone.webp',
    trialCrystals: 'trial-crystal.webp',
    winterWishes: 'winter-credit.webp',
  };
  const itemName = item => NAMES[item] || item;
  // The same order as in the game: cavalry, infantry, archer.
  const TYPE_ORDER = ['cavalry', 'infantry', 'archer'];
  // Known items first, in this order. Other items from config.js follow.
  const KNOWN_ORDER = [
    'dragonEssence',
    'warChantChests',
    'allianceTokens',
    'relicCoins',
    'tidalStones',
    'trialCrystals',
    'charmDesigns',
    'charmBooks',
    'artisanVisions',
    'threads',
    'satin',
    'harvestChests',
  ];
  const inventoryOrder = () =>
    KNOWN_ORDER.filter(item => item in settings.inventory).concat(
      Object.keys(settings.inventory).filter(item => !KNOWN_ORDER.includes(item)),
    );

  const findElement = selector => document.querySelector(selector);
  const formatNumber = number => number.toLocaleString('en-US');
  // A score difference as growth in %.
  const formatGrowth = score => '+' + (100 * (Math.exp(score / 100) - 1)).toFixed(2) + '%';

  // ---- Saved values (localStorage) ----------------------------------------
  // On load, saved values win over config.js.
  // Inventory: config.js values are used only for items that have no saved value.
  const STORE_KEY = 'kingshotUpgrades.inventory';
  const SETUP_KEY = 'kingshotUpgrades.setup';
  const OLD_KEYS = ['kingshotUpgrades.charmLevels', 'kingshotUpgrades.gearLevels']; // From older versions.

  function readSaved(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (error) {
      return null;
    }
  }
  function writeSaved(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      /* Storage blocked. */
    }
  }

  function loadInventory() {
    const inventory = structuredClone(CONFIG.inventory),
      saved = readSaved(STORE_KEY);
    if (saved && typeof saved === 'object') {
      for (const item in inventory) if (Number.isFinite(saved[item]) && saved[item] >= 0) inventory[item] = Math.floor(saved[item]);
    }
    return inventory;
  }
  const saveInventory = () => writeSaved(STORE_KEY, settings.inventory);

  // The setup: levels, importance, Infusion, modes and lists. Levels are kept
  // as names, so that they stay correct if data.js changes.
  const MODES = ['auto', 'list'];
  const STATS = [
    ['attack', 'Attack'],
    ['defense', 'Defense'],
    ['lethality', 'Lethality'],
    ['health', 'Health'],
  ];
  const GOALS = { strength: 'Strength', points: 'KvK points' };
  const EVENTS = [1, 2, 3, 4, 5]; // The events that the projection shows.
  const isGear = name => Planner.indexOf(Planner.GEAR, name) >= 0,
    isCharm = name => Planner.indexOf(Planner.CHARMS, name) >= 0;
  const isCount = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

  function loadSetup(saved) {
    const loaded = structuredClone({
      pieces: CONFIG.pieces,
      report: CONFIG.report,
      importance: CONFIG.importance,
      goal: CONFIG.goal,
      income: {},
      projectEvent: 2,
      gearMode: CONFIG.gearMode,
      charmMode: CONFIG.charmMode,
      gearList: CONFIG.gearList,
      charmList: CONFIG.charmList,
    });
    if (!saved || typeof saved !== 'object') return loaded;
    // Take each saved value only when it is valid.
    loaded.pieces.forEach((piece, pieceIndex) => {
      const savedPiece = Array.isArray(saved.pieces) && saved.pieces[pieceIndex];
      if (!savedPiece) return;
      if (isGear(savedPiece.gear)) piece.gear = savedPiece.gear;
      if (isCount(savedPiece.infusion, Planner.MAX_INFUSION)) piece.infusion = savedPiece.infusion;
      piece.charms = piece.charms.map((charm, charmIndex) =>
        Array.isArray(savedPiece.charms) && isCharm(savedPiece.charms[charmIndex]) ? savedPiece.charms[charmIndex] : charm,
      );
    });
    for (const troopType of Planner.TROOP_TYPES)
      if (saved.importance && isCount(saved.importance[troopType], 1000)) loaded.importance[troopType] = saved.importance[troopType];
    // Income per event. Only the items that you typed. See incomeOf.
    for (const item in settings.inventory) if (saved.income && isCount(saved.income[item], 1e9)) loaded.income[item] = saved.income[item];
    if (EVENTS.includes(saved.projectEvent)) loaded.projectEvent = saved.projectEvent;
    for (const troopType of Planner.TROOP_TYPES)
      for (const [statName] of STATS) {
        const value = saved.report && saved.report[troopType] && saved.report[troopType][statName];
        if (Number.isFinite(value) && value >= 0) loaded.report[troopType][statName] = value;
      }
    if (saved.goal in GOALS) loaded.goal = saved.goal;
    if (MODES.includes(saved.gearMode)) loaded.gearMode = saved.gearMode;
    if (MODES.includes(saved.charmMode)) loaded.charmMode = saved.charmMode;
    const lastPiece = loaded.pieces.length - 1;
    if (Array.isArray(saved.gearList)) {
      loaded.gearList = saved.gearList.filter(
        wish =>
          wish &&
          isCount(wish.piece, lastPiece) &&
          (wish.track === 'gear' ? isGear(wish.to) : wish.track === 'infusion' && isCount(wish.to, Planner.MAX_INFUSION)),
      );
    }
    if (Array.isArray(saved.charmList)) {
      loaded.charmList = saved.charmList.filter(
        wish => wish && isCount(wish.piece, lastPiece) && isCount(wish.charm, 2) && isCharm(wish.to),
      );
    }
    return loaded;
  }
  const saveSetup = () => writeSaved(SETUP_KEY, setup);

  let settings = structuredClone(CONFIG);
  settings.inventory = loadInventory();
  let setup = loadSetup(readSaved(SETUP_KEY));

  // ---- Setup in the form that planner.js uses ------------------------------

  // Piece numbers in the order of the game.
  const pieceOrder = () =>
    TYPE_ORDER.flatMap(troopType => setup.pieces.map((piece, index) => index).filter(index => setup.pieces[index].type === troopType));

  const pieceTypes = () => setup.pieces.map(piece => piece.type);
  const weights = () => Object.fromEntries(Planner.TROOP_TYPES.map(troopType => [troopType, setup.importance[troopType] / 100]));
  const kvkEvent = () => GAME_DATA.events.kvk;
  // The bonuses that do not come from gear and charms: report minus gear and charms.
  function otherBonuses() {
    const fromGearAndCharms = Planner.statsByType(currentState(), pieceTypes()),
      bonuses = {};
    for (const troopType of Planner.TROOP_TYPES) {
      bonuses[troopType] = {};
      for (const [statName] of STATS)
        bonuses[troopType][statName] = setup.report[troopType][statName] - fromGearAndCharms[troopType][statName];
    }
    return bonuses;
  }
  const currentAim = () => ({
    weight: weights(),
    other: otherBonuses(),
    event: setup.goal === 'points' ? kvkEvent() : null,
  });
  const currentState = () => ({
    gear: setup.pieces.map(piece => Planner.indexOf(Planner.GEAR, piece.gear)),
    infusion: setup.pieces.map(piece => piece.infusion),
    charms: setup.pieces.flatMap(piece => piece.charms.map(charm => Planner.indexOf(Planner.CHARMS, charm))),
  });
  const gearWish = wish => ({
    track: wish.track,
    index: wish.piece,
    to: wish.track === 'gear' ? Planner.indexOf(Planner.GEAR, wish.to) : wish.to,
  });
  const charmWish = wish => ({
    track: 'charms',
    index: wish.piece * 3 + wish.charm,
    to: Planner.indexOf(Planner.CHARMS, wish.to),
  });

  // ---- Small page helpers ---------------------------------------------------

  function createElement(tag, attributes, ...children) {
    const element = document.createElement(tag);
    for (const name in attributes || {}) {
      if (name === 'class') element.className = attributes[name];
      else element.setAttribute(name, attributes[name]);
    }
    for (const child of children) if (child != null) element.append(child);
    return element;
  }

  function toWholeNumber(value, min) {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(min, number) : min;
  }

  function numberInput(value, onChange, min = 0) {
    const input = createElement('input', { type: 'number', min, step: 1 });
    input.value = value;
    input.addEventListener('input', () => {
      onChange(toWholeNumber(input.value, min));
      schedule();
    });
    return input;
  }

  // options: [[value, text]] or { group: [[value, text]] }.
  function select(options, value, label, onChange) {
    const dropdown = createElement('select', { 'aria-label': label });
    const addOptions = (parent, choices) =>
      choices.forEach(([optionValue, text]) => parent.append(createElement('option', { value: optionValue }, text)));
    if (Array.isArray(options)) addOptions(dropdown, options);
    else
      for (const groupName in options) {
        const group = createElement('optgroup', { label: groupName });
        addOptions(group, options[groupName]);
        dropdown.append(group);
      }
    dropdown.value = String(value);
    dropdown.addEventListener('change', () => onChange(dropdown.value));
    return dropdown;
  }

  // ---- Icons ------------------------------------------------------------------

  const iconImage = (file, isBig) => createElement('img', { src: 'icons/' + file, alt: '', class: 'icon' + (isBig ? ' big' : '') });
  const itemIcon = item => (ITEM_ICONS[item] ? iconImage('items/' + ITEM_ICONS[item]) : null);
  const withIcon = item => createElement('span', { class: 'with-icon' }, itemIcon(item), itemName(item));
  const isUseUp = item => (settings.useUp || []).includes(item);
  const useUpTag = item =>
    isUseUp(item) ? createElement('span', { class: 'use-up', title: 'Temporary currency (useUp in config.js)' }, 'use up') : null;

  function gearIcon(piece, level, isBig) {
    const levelData = Planner.GEAR[level];
    if (levelData.base < 0) return iconImage('items/' + setup.pieces[piece].type + '.png', isBig);
    const match = /^(\w+)(?: T(\d))? (\d)★$/.exec(GAME_DATA.gear[levelData.base][0]);
    return iconImage(
      'gear/' + setup.pieces[piece].art + '_' + match[1].toLowerCase() + '_t' + (match[2] || 0) + '_s' + match[3] + '.webp',
      isBig,
    );
  }
  // Gear icon with the Infusion frame of the game, and the level in a badge.
  // Infusion level 0, or no gear: no frame and no badge.
  function infusedIcon(piece, level, infusion, isBig) {
    const icon = createElement('span', { class: 'infused' + (isBig ? ' big' : '') }, gearIcon(piece, level, isBig));
    if (infusion <= 0 || Planner.GEAR[level].base < 0) return icon;
    const [, color, picture] = GAME_DATA.infusionFrames.find(([lastLevel]) => infusion <= lastLevel);
    icon.title = 'Infusion level ' + infusion;
    if (picture) {
      icon.classList.add('framed');
      icon.append(createElement('img', { src: 'icons/infusion/' + picture, alt: '', class: 'frame' }));
    }
    icon.append(createElement('span', { class: 'lv ' + color }, 'Lv. ' + infusion));
    return icon;
  }
  function charmIcon(piece, level) {
    const levelData = Planner.CHARMS[level],
      type = setup.pieces[piece].type;
    if (levelData.base < 0) return iconImage('items/' + type + '.png');
    return iconImage('charms/' + (type === 'archer' ? 'archery' : type) + '_lvl' + (levelData.base + 1) + '.webp');
  }

  const costText = cost =>
    createElement(
      'span',
      { class: 'costs' },
      ...Object.keys(cost)
        .filter(item => cost[item] > 0)
        .map(item => createElement('span', { class: 'with-icon', title: itemName(item) }, itemIcon(item), formatNumber(cost[item]))),
    );

  // ---- Input forms ---------------------------------------------------------

  function renderInventory() {
    findElement('#inventory').replaceChildren(
      ...inventoryOrder().map(item =>
        createElement(
          'label',
          null,
          createElement('span', null, withIcon(item), useUpTag(item)),
          numberInput(settings.inventory[item], amount => {
            settings.inventory[item] = amount;
            saveInventory();
            renderIncome();
          }),
        ),
      ),
    );
  }

  function renderImportance() {
    findElement('#importance').replaceChildren(
      ...TYPE_ORDER.map(troopType =>
        createElement(
          'label',
          null,
          createElement('span', { class: 'with-icon' }, iconImage('items/' + troopType + '.png'), TYPE_NAMES[troopType]),
          numberInput(setup.importance[troopType], value => {
            setup.importance[troopType] = Math.min(1000, value);
            saveSetup();
          }),
        ),
      ),
    );
  }

  // Levels of one list as dropdown options, highest useful level last.
  const levelOptions = (levels, from) => levels.map((level, index) => [level.name, level.name, index]).filter(option => option[2] >= from);
  const infusionOptions = from => {
    const options = [];
    for (let level = from; level <= CONFIG.maxInfusion; level++) options.push([level, level === 0 ? 'None' : 'Level ' + level]);
    return options;
  };

  // A change of the current levels also changes what the lists can offer.
  // The totals from the battle report follow the levels.
  function levelsChanged() {
    const oldStats = Planner.statsByType(shownState, pieceTypes()),
      newStats = Planner.statsByType(currentState(), pieceTypes());
    for (const troopType of Planner.TROOP_TYPES)
      for (const [statName] of STATS) {
        setup.report[troopType][statName] = Math.max(
          0,
          Math.round(10 * (setup.report[troopType][statName] + newStats[troopType][statName] - oldStats[troopType][statName])) / 10,
        );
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
    const state = currentState();
    shownState = state;
    findElement('#pieces').replaceChildren(
      ...pieceOrder().map(pieceIndex => {
        const piece = setup.pieces[pieceIndex];
        return createElement(
          'div',
          { class: 'piece' },
          infusedIcon(pieceIndex, state.gear[pieceIndex], state.infusion[pieceIndex], true),
          createElement(
            'div',
            { class: 'piece-levels' },
            createElement('strong', null, piece.name),
            createElement(
              'label',
              null,
              'Level',
              select(levelOptions(Planner.GEAR, 0), piece.gear, piece.name + ' level', value => {
                piece.gear = value;
                levelsChanged();
              }),
            ),
            createElement(
              'label',
              null,
              'Infusion',
              select(infusionOptions(0), piece.infusion, piece.name + ' Infusion', value => {
                piece.infusion = Number(value);
                levelsChanged();
              }),
            ),
          ),
          createElement(
            'div',
            { class: 'piece-charms' },
            ...piece.charms.map((charm, charmIndex) =>
              createElement(
                'div',
                null,
                charmIcon(pieceIndex, state.charms[pieceIndex * 3 + charmIndex]),
                select(levelOptions(Planner.CHARMS, 0), charm, piece.name + ' charm ' + (charmIndex + 1), value => {
                  piece.charms[charmIndex] = value;
                  levelsChanged();
                }),
              ),
            ),
          ),
        );
      }),
    );
  }

  function renderStats() {
    const stats = Planner.statsByType(currentState(), pieceTypes());
    findElement('#my-stats tbody').replaceChildren(
      ...TYPE_ORDER.map(troopType =>
        createElement(
          'tr',
          null,
          createElement('td', null, iconImage('items/' + troopType + '.png'), TYPE_NAMES[troopType]),
          ...STATS.map(([statName]) => createElement('td', { class: 'num' }, '+' + stats[troopType][statName].toFixed(1) + '%')),
        ),
      ),
    );
  }

  function renderReport() {
    findElement('#report tbody').replaceChildren(
      ...TYPE_ORDER.map(troopType =>
        createElement(
          'tr',
          null,
          createElement('td', null, iconImage('items/' + troopType + '.png'), TYPE_NAMES[troopType]),
          ...STATS.map(([statName, heading]) => {
            const input = createElement('input', {
              type: 'number',
              min: 0,
              step: 0.1,
              'aria-label': TYPE_NAMES[troopType] + ' ' + heading,
            });
            input.value = setup.report[troopType][statName];
            input.addEventListener('input', () => {
              setup.report[troopType][statName] = Math.max(0, Number(input.value) || 0);
              saveSetup();
              schedule();
            });
            return createElement('td', null, input);
          }),
        ),
      ),
    );
  }

  // ---- Goal ------------------------------------------------------------------

  function renderGoal() {
    const buttons = Object.keys(GOALS).map(goal => {
      const button = createElement('button', { type: 'button', 'aria-pressed': String(goal === setup.goal) }, GOALS[goal]);
      button.addEventListener('click', () => {
        setup.goal = goal;
        saveSetup();
        renderGoal();
        compute();
      });
      return button;
    });
    findElement('#goal').replaceChildren(...buttons);
    findElement('#goal-hint').textContent =
      setup.goal === 'points'
        ? 'Goal: the most KvK points. Importance has no effect.'
        : 'Goal: the strongest troops in battle (attack × lethality and defense × health). KvK points have no effect.';
  }

  // ---- Lists of next upgrades -------------------------------------------------

  const MODE_TEXT = {
    auto: [
      'Best order',
      'The page picks the upgrades with the most strength (or KvK points, see Results) for their price, in small stages. For gear, it compares normal upgrades with Infusion.',
    ],
    list: ['My own list', 'The page buys the upgrades in this order, as far as your materials go. It can stop at a small stage.'],
  };

  function renderMode(selector, current, setMode) {
    findElement(selector).replaceChildren(
      ...MODES.map(mode => {
        const button = createElement('button', { type: 'button', 'aria-pressed': String(mode === current) }, MODE_TEXT[mode][0]);
        button.addEventListener('click', () => {
          setMode(mode);
          saveSetup();
          renderLists();
          schedule();
        });
        return button;
      }),
    );
  }

  // One table of wishes. kind: 'gear' or 'charm'.
  function renderList(kind) {
    const isGearList = kind === 'gear';
    const wishList = isGearList ? setup.gearList : setup.charmList;
    const targetSteps = isGearList ? setup.gearList.map(gearWish) : wishList.map(charmWish);
    const { rows } = Planner.expandList(targetSteps, currentState(), pieceTypes(), currentAim());
    const changed = () => {
      saveSetup();
      renderList(kind);
      schedule();
    };
    const upgradeChoices = {};
    pieceOrder().forEach(pieceIndex => {
      const piece = setup.pieces[pieceIndex];
      upgradeChoices[piece.name] = isGearList
        ? [
            [pieceIndex + ':gear', piece.name + ' – level'],
            [pieceIndex + ':infusion', piece.name + ' – Infusion'],
          ]
        : piece.charms.map((charm, charmIndex) => [pieceIndex + ':' + charmIndex, piece.name + ' – charm ' + (charmIndex + 1)]);
    });

    const tableBody = findElement('#' + kind + '-list tbody');
    tableBody.replaceChildren();
    wishList.forEach((wish, rowIndex) => {
      const { from, cost } = rows[rowIndex],
        levels = isGearList ? Planner.GEAR : Planner.CHARMS;
      const isInfusion = wish.track === 'infusion';
      const upgradeSelect = select(
        upgradeChoices,
        wish.piece + ':' + (isGearList ? wish.track : wish.charm),
        'Upgrade ' + (rowIndex + 1),
        value => {
          const [piece, choice] = value.split(':');
          wish.piece = Number(piece);
          if (isGearList) wish.track = choice;
          else wish.charm = Number(choice);
          // Start with the next full level of the new choice.
          wish.to = null;
          wish.to = nextTarget(kind, wish, rowIndex);
          changed();
        },
      );
      const options = isInfusion ? infusionOptions(from + 1) : levelOptions(levels, from + 1);
      const reached = targetSteps[rowIndex].to <= from;
      if (reached) options.unshift([wish.to, (isInfusion ? 'Level ' : '') + wish.to]);
      const targetSelect = select(options, wish.to, 'Target of upgrade ' + (rowIndex + 1), value => {
        wish.to = isInfusion ? Number(value) : value;
        changed();
      });
      const makeButton = (text, label, onClick) => {
        const button = createElement('button', { type: 'button', title: label, 'aria-label': label + ' ' + (rowIndex + 1) }, text);
        button.addEventListener('click', () => {
          onClick();
          changed();
        });
        return button;
      };
      const upButton = makeButton('↑', 'Move up', () => {
        wishList.splice(rowIndex - 1, 0, wishList.splice(rowIndex, 1)[0]);
      });
      upButton.disabled = rowIndex === 0;
      // Old icon → new icon. For Infusion, the badge shows the level.
      const iconOf = level =>
        isInfusion
          ? infusedIcon(wish.piece, currentState().gear[wish.piece], level)
          : isGearList
            ? gearIcon(wish.piece, level)
            : charmIcon(wish.piece, level);
      const icons = reached ? [iconOf(from)] : [iconOf(from), '→', iconOf(targetSteps[rowIndex].to)];
      tableBody.append(
        createElement(
          'tr',
          null,
          createElement('td', null, createElement('span', { class: 'icon-step' }, ...icons)),
          createElement('td', null, upgradeSelect),
          createElement('td', null, isInfusion ? 'Level ' + from : levels[from].name),
          createElement('td', null, targetSelect),
          createElement('td', null, reached ? 'Already reached' : costText(cost)),
          createElement(
            'td',
            null,
            createElement(
              'span',
              { class: 'row-buttons' },
              upButton,
              makeButton('✕', 'Remove', () => {
                wishList.splice(rowIndex, 1);
              }),
            ),
          ),
        ),
      );
    });
  }

  // The next full level for row r, after the rows above it.
  function nextTarget(kind, wish, rowIndex) {
    const state = currentState();
    const stepsAbove =
      kind === 'gear' ? setup.gearList.slice(0, rowIndex).map(gearWish) : setup.charmList.slice(0, rowIndex).map(charmWish);
    for (const step of stepsAbove) state[step.track][step.index] = Math.max(state[step.track][step.index], step.to);
    if (kind === 'gear' && wish.track === 'infusion') return Math.min(CONFIG.maxInfusion, state.infusion[wish.piece] + 1);
    const levels = kind === 'gear' ? Planner.GEAR : Planner.CHARMS;
    const currentLevel = kind === 'gear' ? state.gear[wish.piece] : state.charms[wish.piece * 3 + wish.charm];
    const nextFullLevel = levels.findIndex((level, index) => index > currentLevel && level.full);
    return levels[nextFullLevel < 0 ? currentLevel : nextFullLevel].name;
  }

  // A new row copies the piece or charm of the last row.
  function addRow(kind) {
    const wishList = kind === 'gear' ? setup.gearList : setup.charmList,
      lastWish = wishList[wishList.length - 1];
    const wish =
      kind === 'gear'
        ? { piece: lastWish ? lastWish.piece : 0, track: lastWish ? lastWish.track : 'gear', to: null }
        : { piece: lastWish ? lastWish.piece : 0, charm: lastWish ? lastWish.charm : 0, to: null };
    wish.to = nextTarget(kind, wish, wishList.length);
    wishList.push(wish);
    saveSetup();
    renderList(kind);
    schedule();
  }

  function renderLists() {
    renderMode('#gear-mode', setup.gearMode, mode => {
      setup.gearMode = mode;
    });
    renderMode('#charm-mode', setup.charmMode, mode => {
      setup.charmMode = mode;
    });
    findElement('#gear-hint').textContent = MODE_TEXT[setup.gearMode][1];
    findElement('#charm-hint').textContent = MODE_TEXT[setup.charmMode][1];
    findElement('#gear-list-box').hidden = setup.gearMode !== 'list';
    findElement('#charm-list-box').hidden = setup.charmMode !== 'list';
    renderList('gear');
    renderList('charm');
  }

  function renderExchanges() {
    const tableBody = findElement('#exchanges tbody');
    tableBody.replaceChildren();
    for (const key in settings.exchanges) {
      const exchange = settings.exchanges[key];
      const limitKey = exchange.maxTimes != null ? 'maxTimes' : exchange.maxGive != null ? 'maxGive' : null;
      const unit = limitKey === 'maxTimes' ? 'times' : limitKey ? itemName(exchange.from) + ' given' : '';
      const limit = limitKey
        ? numberInput(exchange[limitKey], value => {
            exchange[limitKey] = value;
          })
        : createElement('span', { class: 'muted' }, 'No limit');
      const givesSeveralItems = exchange.get !== null && typeof exchange.get === 'object';
      // An exchange that gives several items gets one input per item.
      const amountInput = givesSeveralItems
        ? createElement(
            'div',
            { class: 'multi-get' },
            ...Object.keys(exchange.get).map(item =>
              createElement(
                'label',
                null,
                itemName(item),
                numberInput(exchange.get[item], value => {
                  exchange.get[item] = value;
                }),
              ),
            ),
          )
        : numberInput(exchange.get, value => {
            exchange.get = value;
          });
      tableBody.append(
        createElement(
          'tr',
          null,
          createElement(
            'td',
            null,
            withIcon(exchange.from),
            ' → ',
            ...Object.keys(Solver.outputs(exchange)).flatMap((item, index) => (index ? [' + ', withIcon(item)] : [withIcon(item)])),
          ),
          createElement(
            'td',
            { class: 'num' },
            numberInput(
              exchange.give,
              value => {
                exchange.give = value;
              },
              1,
            ),
          ),
          createElement('td', { class: 'num' }, amountInput),
          createElement('td', { class: 'num' }, limit),
          createElement('td', { class: 'muted' }, unit),
        ),
      );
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
  // With continueAfterList, the page continues with the best order after your own list ends.
  function planInput(state, inventory, continueAfterList) {
    const types = pieceTypes(),
      aim = currentAim();
    // More steps than you can pay: each other item could also become satin.
    const largeBudget = 3 * Planner.price(inventory) + 2000000;
    const bestGear = from => Planner.bestGear(from, largeBudget, CONFIG.maxInfusion, types, aim).steps;
    const bestCharms = from => Planner.bestCharms(from, 100, types, aim).steps;
    const stepsFromList = (wishes, continueWith) => {
      const { steps: listSteps } = Planner.expandList(wishes, state, types, aim);
      return continueAfterList ? listSteps.concat(continueWith(stateAfter(state, listSteps))) : listSteps;
    };
    const gear = (setup.gearMode === 'auto' ? bestGear(state) : stepsFromList(setup.gearList.map(gearWish), bestGear)).slice(0, 600);
    const charms = setup.charmMode === 'auto' ? bestCharms(state) : stepsFromList(setup.charmList.map(charmWish), bestCharms);
    const toSolverLevel = step => ({ ...step.cost, gain: step.gain });
    return {
      steps: { gear, charms },
      input: {
        inventory,
        savePriority: settings.savePriority,
        useUp: settings.useUp,
        exchanges: settings.exchanges,
        gearLevels: gear.map(toSolverLevel),
        charmLevels: charms.map(toSolverLevel),
      },
    };
  }

  // The levels after these steps.
  function stateAfter(state, doneSteps) {
    const newState = structuredClone(state);
    for (const step of doneSteps) newState[step.track][step.index] = step.to;
    return newState;
  }
  const boughtSteps = (allSteps, plan) => allSteps.gear.slice(0, plan.gear).concat(allSteps.charms.slice(0, plan.charms));

  // ---- Results -------------------------------------------------------------

  // Old icon → new icon. One icon if both are the same picture.
  const iconStep = (fromIcon, toIcon) =>
    createElement('span', { class: 'icon-step' }, fromIcon, ...(fromIcon.src === toIcon.src ? [] : ['→', toIcon]));

  // The bought steps, added up for each piece or charm: icons and text.
  function boughtList(purchasedSteps) {
    const state = currentState(),
      totals = new Map();
    for (const step of purchasedSteps) {
      const key = step.track + step.index;
      if (!totals.has(key))
        totals.set(key, {
          track: step.track,
          index: step.index,
          from: state[step.track][step.index],
          to: step.to,
        });
      totals.get(key).to = step.to;
    }
    const order = pieceOrder();
    const positionOf = upgrade =>
      upgrade.track === 'charms' ? order.indexOf(Math.floor(upgrade.index / 3)) * 3 + (upgrade.index % 3) : order.indexOf(upgrade.index);
    return [...totals.values()]
      .sort((first, second) => (second.track > first.track) - (second.track < first.track) || positionOf(first) - positionOf(second))
      .map(upgrade => {
        if (upgrade.track === 'charms') {
          const pieceIndex = Math.floor(upgrade.index / 3);
          return createElement(
            'li',
            null,
            iconStep(charmIcon(pieceIndex, upgrade.from), charmIcon(pieceIndex, upgrade.to)),
            setup.pieces[pieceIndex].name +
              ' charm ' +
              ((upgrade.index % 3) + 1) +
              ': ' +
              Planner.CHARMS[upgrade.from].name +
              ' → ' +
              Planner.CHARMS[upgrade.to].name,
          );
        }
        const isInfusion = upgrade.track === 'infusion';
        return createElement(
          'li',
          null,
          isInfusion
            ? createElement(
                'span',
                { class: 'icon-step' },
                infusedIcon(upgrade.index, state.gear[upgrade.index], upgrade.from),
                '→',
                infusedIcon(upgrade.index, state.gear[upgrade.index], upgrade.to),
              )
            : iconStep(gearIcon(upgrade.index, upgrade.from), gearIcon(upgrade.index, upgrade.to)),
          setup.pieces[upgrade.index].name +
            ': ' +
            (isInfusion
              ? 'Infusion ' + upgrade.from + ' → ' + upgrade.to
              : Planner.GEAR[upgrade.from].name + ' → ' + Planner.GEAR[upgrade.to].name),
        );
      });
  }

  function card(title, plan, isMain, sure) {
    const gearSteps = steps.gear.slice(0, plan.gear),
      charmSteps = steps.charms.slice(0, plan.charms);
    const state = currentState();
    const difference = Planner.compare(state, stateAfter(state, gearSteps.concat(charmSteps)), pieceTypes(), currentAim(), kvkEvent());
    const strengthText = formatGrowth(difference.gearScore + difference.charmScore) + ' strength',
      pointsText = '+' + formatNumber(Math.round(difference.points)) + ' KvK points';
    const byPoints = setup.goal === 'points';
    const cardElement = createElement('div', { class: 'panel card' + (isMain ? ' main' : '') });
    cardElement.append(
      createElement('h3', null, title),
      createElement('div', { class: 'big' }, byPoints ? pointsText : strengthText),
      createElement('div', { class: 'split muted' }, byPoints ? strengthText : pointsText),
      createElement(
        'div',
        { class: 'split muted' },
        'Strength: gear ' + formatGrowth(difference.gearScore) + ', charms ' + formatGrowth(difference.charmScore),
      ),
    );
    if (!plan.exact || !sure) {
      cardElement.append(
        createElement(
          'div',
          { class: 'muted' },
          'Note: the calculation stopped early. This plan is valid, but a slightly better plan can exist.',
        ),
      );
    }

    cardElement.append(createElement('h4', null, 'Upgrades to buy'));
    const upgradeItems = boughtList(gearSteps.concat(charmSteps));
    cardElement.append(
      upgradeItems.length ? createElement('ul', { class: 'buy' }, ...upgradeItems) : createElement('div', { class: 'muted' }, 'None.'),
    );

    cardElement.append(createElement('h4', null, 'Exchanges, in this order'));
    if (plan.exchanges.length === 0) {
      cardElement.append(createElement('div', { class: 'muted' }, 'No exchanges needed.'));
    } else {
      const exchangeList = createElement('ol');
      for (const exchange of plan.exchanges) {
        const receivedItems = Object.keys(exchange.get).filter(item => exchange.get[item] > 0);
        exchangeList.append(
          createElement(
            'li',
            null,
            itemIcon(exchange.from),
            formatNumber(exchange.give) + ' ' + itemName(exchange.from) + ' → ',
            ...receivedItems
              .flatMap((item, index) => [index ? ' + ' : null, itemIcon(item), formatNumber(exchange.get[item]) + ' ' + itemName(item)])
              .filter(Boolean),
            createElement('span', { class: 'muted' }, ' (' + formatNumber(exchange.times) + '×)'),
          ),
        );
      }
      cardElement.append(exchangeList);
    }

    cardElement.append(createElement('h4', null, 'Left over after all upgrades'));
    const leftoverTable = createElement(
      'table',
      null,
      createElement(
        'tr',
        null,
        createElement('th', null, 'Item'),
        createElement('th', { class: 'num' }, 'Now'),
        createElement('th', { class: 'num' }, 'After'),
      ),
    );
    for (const item of inventoryOrder()) {
      leftoverTable.append(
        createElement(
          'tr',
          null,
          createElement('td', null, withIcon(item), useUpTag(item)),
          createElement('td', { class: 'num' }, formatNumber(settings.inventory[item])),
          createElement('td', { class: 'num' }, formatNumber(plan.final[item])),
        ),
      );
    }
    cardElement.append(leftoverTable);
    return cardElement;
  }

  function renderTradeoff(rows, best) {
    findElement('#tradeoff-gain').textContent = GOALS[setup.goal];
    findElement('#tradeoff tbody').replaceChildren(
      ...rows.map(row =>
        createElement(
          'tr',
          row.charms === best.charms && row.gear === best.gear ? { class: 'best' } : null,
          ...[row.charms, row.gear, setup.goal === 'points' ? '+' + formatNumber(Math.round(row.gain)) : formatGrowth(row.gain)].map(
            value => createElement('td', { class: 'num' }, String(value)),
          ),
        ),
      ),
    );
  }

  // ---- Projection: your gear after more events ------------------------------------

  // What you earn before each next event: the number you typed, or else the
  // amount in "What I own". Temporary currencies do not come back.
  const incomeDefault = item => (isUseUp(item) ? 0 : settings.inventory[item]);
  const incomeOf = item => (item in setup.income ? setup.income[item] : incomeDefault(item));

  function renderIncome() {
    findElement('#income').replaceChildren(
      ...inventoryOrder().map(item => {
        const input = createElement('input', {
          type: 'number',
          min: 0,
          step: 1,
          placeholder: incomeDefault(item),
        });
        if (item in setup.income) input.value = setup.income[item];
        input.addEventListener('input', () => {
          if (input.value === '') delete setup.income[item];
          else setup.income[item] = Math.min(1e9, toWholeNumber(input.value, 0));
          saveSetup();
          schedule();
        });
        return createElement('label', null, createElement('span', null, withIcon(item), useUpTag(item)), input);
      }),
    );
  }

  let projectedEvents = []; // projectedEvents[number]: { state, sure } after that event.

  // Plan the next events one by one. Event 1 is the plan "Best mix".
  function project(plan, sure) {
    projectedEvents = [{ state: currentState(), sure: true }];
    const planNext = (eventNumber, allSteps, eventPlan, eventSure) => {
      const state = stateAfter(projectedEvents[eventNumber - 1].state, boughtSteps(allSteps, eventPlan));
      projectedEvents[eventNumber] = {
        state,
        sure: projectedEvents[eventNumber - 1].sure && eventSure && eventPlan.exact,
      };
      renderProjection();
      if (eventNumber === EVENTS[EVENTS.length - 1]) return;
      const inventory = {};
      for (const item in settings.inventory) inventory[item] = (isUseUp(item) ? 0 : eventPlan.final[item]) + incomeOf(item);
      const nextJob = planInput(state, inventory, true);
      runSolver(
        { ...nextJob.input, bestOnly: true },
        result => planNext(eventNumber + 1, nextJob.steps, result.combined, result.sure),
        message => {
          findElement('#project-status').textContent = 'Error: ' + message;
        },
      );
    };
    planNext(1, steps, plan, sure);
  }

  function renderProjection() {
    findElement('#project-events').replaceChildren(
      ...EVENTS.map(eventNumber => {
        const button = createElement(
          'button',
          { type: 'button', 'aria-pressed': String(eventNumber === setup.projectEvent) },
          'After ' + eventNumber + (eventNumber === 1 ? ' event' : ' events'),
        );
        button.addEventListener('click', () => {
          setup.projectEvent = eventNumber;
          saveSetup();
          renderProjection();
        });
        return button;
      }),
    );
    const projected = projectedEvents[setup.projectEvent],
      current = currentState();
    findElement('#project-status').textContent = !projected
      ? 'Calculating…'
      : projected.sure
        ? ''
        : 'Note: a calculation stopped early. The real result can be slightly better.';
    findElement('#projection').hidden = !projected;
    if (!projected) return;
    const { state } = projected;
    const change = (from, to) => (from === to ? to : createElement('span', null, from + ' → ', createElement('strong', null, to)));
    const levelName = (levels, index) => levels[index].name.replace('Level ', '');
    findElement('#project-pieces').replaceChildren(
      ...pieceOrder().map(pieceIndex =>
        createElement(
          'div',
          { class: 'piece' },
          infusedIcon(pieceIndex, state.gear[pieceIndex], state.infusion[pieceIndex], true),
          createElement(
            'div',
            { class: 'piece-levels' },
            createElement('strong', null, setup.pieces[pieceIndex].name),
            createElement(
              'div',
              null,
              change(levelName(Planner.GEAR, current.gear[pieceIndex]), levelName(Planner.GEAR, state.gear[pieceIndex])),
            ),
            createElement('div', null, 'Infusion ', change(String(current.infusion[pieceIndex]), String(state.infusion[pieceIndex]))),
          ),
          createElement(
            'div',
            { class: 'piece-charms' },
            ...[0, 1, 2]
              .map(offset => pieceIndex * 3 + offset)
              .map(charmIndex =>
                createElement(
                  'div',
                  null,
                  charmIcon(pieceIndex, state.charms[charmIndex]),
                  createElement(
                    'div',
                    null,
                    change(levelName(Planner.CHARMS, current.charms[charmIndex]), levelName(Planner.CHARMS, state.charms[charmIndex])),
                  ),
                ),
              ),
          ),
        ),
      ),
    );
    // Total bonuses, as in a battle report.
    const currentStats = Planner.statsByType(current, pieceTypes()),
      newStats = Planner.statsByType(state, pieceTypes());
    findElement('#project-stats tbody').replaceChildren(
      ...TYPE_ORDER.map(troopType =>
        createElement(
          'tr',
          null,
          createElement('td', null, iconImage('items/' + troopType + '.png'), TYPE_NAMES[troopType]),
          ...STATS.map(([statName]) =>
            createElement(
              'td',
              { class: 'num' },
              change(
                '+' + setup.report[troopType][statName].toFixed(1) + '%',
                '+' +
                  (setup.report[troopType][statName] + newStats[troopType][statName] - currentStats[troopType][statName]).toFixed(1) +
                  '%',
              ),
            ),
          ),
        ),
      ),
    );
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

  let useWorker =
    typeof Worker === 'function' && typeof Blob === 'function' && typeof URL === 'function' && typeof URL.createObjectURL === 'function';
  let worker = null; // The worker, kept for the next calculation.
  let workerUrl = null; // Blob URL of the worker code.
  let running = false; // True while the worker calculates.
  let jobNumber = 0; // Number of the latest calculation.
  let startTime = 0; // Start time of the latest calculation.

  // The worker code: the solver from solver.js, plus a message handler.
  // The page makes it from the solver source text, so no extra file must
  // load. Browsers can block worker files on a page opened from file://.
  function workerSource() {
    return (
      '(' +
      KingshotSolverModule.toString() +
      ')(self);\n' +
      'self.onmessage = function (message) {\n' +
      '  var id = message.data.id;\n' +
      '  try { self.postMessage({ id: id, result: Solver.solve(message.data.input) }); }\n' +
      '  catch (error) { self.postMessage({ id: id, error: String((error && error.message) || error) }); }\n' +
      '};\n'
    );
  }

  let pendingAnswer = null; // { done, fail }: what to do with the answer of the worker.

  function startWorker() {
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
    const newWorker = new Worker(workerUrl);
    newWorker.onmessage = message => {
      if (newWorker !== worker || message.data.id !== jobNumber) return; // Result of an old calculation.
      running = false;
      if (message.data.error != null) pendingAnswer.fail(message.data.error);
      else pendingAnswer.done(message.data.result);
    };
    newWorker.onerror = error => {
      // The worker did not start, or it failed. Use the page from now on.
      if (error && error.preventDefault) error.preventDefault();
      if (newWorker !== worker) return;
      stopWorker();
      useWorker = false;
      compute();
    };
    return newWorker;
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
    const section = findElement('#results-section');
    if (stale) section.setAttribute('data-stale', '');
    else section.removeAttribute('data-stale');
  }

  function showError(message) {
    const errorBox = findElement('#error');
    errorBox.textContent = 'Error: ' + message;
    errorBox.hidden = false;
    findElement('#status').textContent = '';
  }

  function showResults(result) {
    findElement('#results').replaceChildren(
      card('Best mix', result.combined, true, result.sure),
      card('Charms first, then gear', result.charmsFirst, false, result.sure),
      card('Gear first, then charms', result.gearFirst, false, result.sure),
    );
    renderTradeoff(result.tradeoff, result.combined);
    setStale(false);
    findElement('#status').textContent = 'Calculated in ' + Math.round(performance.now() - startTime) + ' ms.';
    project(result.combined, result.sure);
  }

  function compute() {
    clearTimeout(timer);
    cancel();
    findElement('#error').hidden = true;
    setStale(true);
    jobNumber++;
    startTime = performance.now();
    projectedEvents = [];
    renderProjection();
    findElement('#status').textContent = 'Calculating…';
    const firstJob = planInput(currentState(), settings.inventory, false);
    steps = firstJob.steps;
    runSolver(firstJob.input, showResults, showError);
  }

  // Run the solver. Then call done(result) or fail(message).
  function runSolver(input, done, fail) {
    if (useWorker) {
      try {
        if (!worker) worker = startWorker();
        pendingAnswer = { done, fail };
        worker.postMessage({ id: jobNumber, input });
        running = true;
        return;
      } catch (error) {
        // No worker possible here. Use the page from now on.
        stopWorker();
        useWorker = false;
      }
    }
    let result;
    try {
      result = Solver.solve(input);
    } catch (error) {
      fail(error.message);
      return;
    }
    done(result);
  }

  let timer = null;
  function schedule() {
    clearTimeout(timer);
    cancel();
    setStale(true);
    findElement('#status').textContent = 'Waiting for changes to stop…';
    timer = setTimeout(compute, DEBOUNCE_MS);
  }

  findElement('#add-gear').addEventListener('click', () => addRow('gear'));
  findElement('#add-charm').addEventListener('click', () => addRow('charm'));

  findElement('#reset').addEventListener('click', () => {
    try {
      for (const key of [STORE_KEY, SETUP_KEY, ...OLD_KEYS]) localStorage.removeItem(key);
    } catch (error) {
      /* Storage blocked. */
    }
    settings = structuredClone(CONFIG);
    setup = loadSetup(null);
    renderInputs();
    compute();
  });

  renderInputs();
  compute();
})();
