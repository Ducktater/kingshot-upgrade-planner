// Troop training (third tab). The tab switch is in tg.js.
// Costs and times are in data.js (GAME_DATA.troops), defaults in config.js.
(function () {
    'use strict';

    const findElement = selector => document.querySelector(selector);
    const defaultValues = CONFIG.troopTraining;
    const { t10, t11, costCutPerLevel, maxTrainingLevel, power, minBuildingLevel, kvk } = GAME_DATA.troops;
    const STORE_KEY = 'kingshotUpgrades.troopTraining';
    const MAX_NUMBER = 1e9;

    // The same order as in the game.
    const TYPES = [
        { id: 'infantry', name: 'Infantry', building: 'Barracks' },
        { id: 'cavalry', name: 'Cavalry', building: 'Stable' },
        { id: 'archer', name: 'Archers', building: 'Range' },
    ];
    const MAX_BUILDING_LEVEL = power.t11.length - 1;
    const SPEEDUPS = [
        { id: 'troopSpeedups', name: 'Troop speedups' },
        { id: 'generalSpeedups', name: 'General speedups' },
    ];
    const TIME_UNITS = ['days', 'hours', 'minutes'];

    function createElement(tag, attributes, ...children) {
        const element = document.createElement(tag);
        for (const name in attributes || {}) element.setAttribute(name, attributes[name]);
        element.append(...children);
        return element;
    }

    // ---- Saved values (localStorage) -----------------------------------------
    const toNumber = (value, max = MAX_NUMBER) => Math.min(max, Math.max(0, Number(value) || 0));
    const toWhole = (value, max) => Math.floor(toNumber(value, max));

    // Makes a complete, valid set of values. Missing values come from config.js.
    function complete(saved) {
        const pick = (group, keys, max) =>
            Object.fromEntries(keys.map(key => [key, toWhole(saved[group]?.[key] ?? defaultValues[group][key], max)]));
        const typeIds = TYPES.map(type => type.id);
        const buildingLevel = pick('buildingLevel', typeIds, MAX_BUILDING_LEVEL);
        for (const id of typeIds) buildingLevel[id] = Math.max(minBuildingLevel, buildingLevel[id]);
        return {
            buildingLevel,
            t10: pick('t10', typeIds),
            trainingLevel: pick('trainingLevel', typeIds, maxTrainingLevel),
            trainingSpeed: toNumber(saved.trainingSpeed ?? defaultValues.trainingSpeed),
            troopSpeedups: pick('troopSpeedups', TIME_UNITS),
            generalSpeedups: pick('generalSpeedups', TIME_UNITS),
            boosts: defaultValues.boosts.map(boost => boost.id).filter(id => Array.isArray(saved.boosts) && saved.boosts.includes(id)),
        };
    }

    function loadFromLocalStorage() {
        try {
            return complete(JSON.parse(localStorage.getItem(STORE_KEY)) || {});
        } catch (error) {
            return complete({}); // No storage or bad data: use config.js.
        }
    }

    function saveToLocalStorage() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(storage));
        } catch (error) {
            /* Storage blocked. */
        }
    }

    let storage = loadFromLocalStorage();

    // ---- Calculation -----------------------------------------------------------
    const totalSpeed = () =>
        defaultValues.boosts.reduce(
            (sum, boost) => sum + (storage.boosts.includes(boost.id) ? boost.speed : 0),
            storage.trainingSpeed,
        );
    // The speed factor in hundredths of a %, so the division below stays exact.
    const speedFactor = () => 10000 + Math.round(totalSpeed() * 100);

    const minutesFor = baseSeconds => Math.ceil((baseSeconds * 10000) / (speedFactor() * 60));
    const troopsIn = (minutes, baseSeconds) => Math.floor((minutes * 60 * speedFactor()) / (baseSeconds * 10000));

    const trainCost = (type, count) => {
        const percent = 100 - costCutPerLevel * storage.trainingLevel[type];
        return t11.costs[type].map(cost => Math.ceil((cost * count * percent) / 100));
    };
    const promoteCost = (type, count) => trainCost(type, count).map((cost, column) => cost - t10.costs[type][column] * count);

    const trainPower = (type, count) => power.t11[storage.buildingLevel[type]] * count;
    const promotePower = (type, count) => trainPower(type, count) - power.t10[storage.buildingLevel[type]] * count;

    const addCosts = rows => rows.reduce((sum, row) => sum.map((value, column) => value + row[column]), [0, 0, 0, 0]);
    const toMinutes = time => time.days * 1440 + time.hours * 60 + time.minutes;

    function calculate() {
        const baseSeconds = t11.seconds - t10.seconds;
        const promotions = TYPES.map(type => ({
            type,
            count: storage.t10[type.id],
            cost: promoteCost(type.id, storage.t10[type.id]),
            power: promotePower(type.id, storage.t10[type.id]),
            minutes: minutesFor(storage.t10[type.id] * baseSeconds),
        }));
        const count = promotions.reduce((sum, row) => sum + row.count, 0);
        const needed = minutesFor(count * baseSeconds);

        const owned = { troop: toMinutes(storage.troopSpeedups), general: toMinutes(storage.generalSpeedups) };
        const usedTroop = Math.min(needed, owned.troop);
        const usedGeneral = Math.min(needed - usedTroop, owned.general);
        const train = minutes => {
            const trained = troopsIn(minutes, t11.seconds);
            return {
                minutes,
                count: trained,
                cost: trainCost('infantry', trained),
                power: trainPower('infantry', trained),
                points: trained * kvk.t11,
            };
        };
        return {
            promotions,
            total: {
                count,
                cost: addCosts(promotions.map(row => row.cost)),
                power: promotions.reduce((sum, row) => sum + row.power, 0),
                minutes: needed,
                points: count * (kvk.t11 - kvk.t10),
            },
            usedTroop,
            usedGeneral,
            missing: needed - usedTroop - usedGeneral,
            extraTroop: train(owned.troop - usedTroop),
            extraGeneral: train(owned.general - usedGeneral),
        };
    }

    // ---- Results ---------------------------------------------------------------
    const RESOURCES = [
        { name: 'Bread', icon: 'bread.webp' },
        { name: 'Wood', icon: 'wood.webp' },
        { name: 'Stone', icon: 'stone.webp' },
        { name: 'Iron', icon: 'iron.webp' },
    ];
    const formatNumber = number => number.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const formatTime = minutes =>
        formatNumber(Math.floor(minutes / 1440)) + 'd ' + Math.floor((minutes % 1440) / 60) + 'h ' + (minutes % 60) + 'm';
    function formatAmount(number) {
        if (number < 1e6) return formatNumber(number);
        const [divisor, unit] = number >= 1e9 ? [1e9, 'B'] : [1e6, 'M'];
        return formatNumber(number / divisor) + unit;
    }

    const costList = cost =>
        createElement(
            'div',
            { class: 'costs' },
            ...RESOURCES.map((resource, column) =>
                createElement(
                    'span',
                    { class: 'with-icon', title: resource.name + ': ' + formatNumber(cost[column]) },
                    createElement('img', { src: 'icons/items/' + resource.icon, alt: resource.name, class: 'icon' }),
                    formatAmount(cost[column]),
                ),
            ),
        );

    function details(rows) {
        const list = createElement('dl');
        for (const [label, value, className] of rows)
            list.append(createElement('dt', null, label), createElement('dd', className ? { class: className } : null, value));
        return list;
    }

    const gainRows = row => [
        ['Power', '+' + formatNumber(row.power)],
        ['KvK points on day 4', formatNumber(row.points)],
    ];

    function promotionCard(result) {
        const rows = [
            ['Troop speedups used', formatTime(result.usedTroop)],
            ['General speedups used', formatTime(result.usedGeneral)],
        ];
        if (result.missing > 0) rows.push(['Speedups you still need', formatTime(result.missing), 'warn']);
        rows.push(...gainRows(result.total));
        return createElement(
            'div',
            { class: 'panel card main' },
            createElement('h3', null, 'Promote all T10 to T11'),
            createElement('div', { class: 'big' }, formatTime(result.total.minutes)),
            createElement('div', { class: 'split muted' }, 'of speedups for ' + formatNumber(result.total.count) + ' troops'),
            costList(result.total.cost),
            details(rows),
        );
    }

    const extraCard = (title, extra) =>
        createElement(
            'div',
            { class: 'panel card' },
            createElement('h3', null, title),
            createElement('div', { class: 'big' }, formatNumber(extra.count)),
            createElement('div', { class: 'split muted' }, 'new T11 infantry'),
            costList(extra.cost),
            details([['Speedups left after the promotions', formatTime(extra.minutes)], ...gainRows(extra)]),
        );

    const costRow = (name, row, className) =>
        createElement(
            'tr',
            className ? { class: className } : null,
            createElement('td', null, name),
            createElement('td', { class: 'num' }, formatNumber(row.count)),
            ...row.cost.map(cost => createElement('td', { class: 'num', title: formatNumber(cost) }, formatAmount(cost))),
            createElement('td', { class: 'num' }, formatTime(row.minutes)),
        );

    const gainRow = (name, row, className) =>
        createElement(
            'tr',
            className ? { class: className } : null,
            createElement('td', null, name),
            createElement('td', { class: 'num' }, '+' + formatNumber(row.power)),
            createElement('td', { class: 'num' }, formatNumber(row.points)),
        );

    function render() {
        const result = calculate();
        findElement('#troops-speed-total').textContent = 'Total: +' + formatNumber(totalSpeed()) + '% speed.';
        findElement('#troops-results').replaceChildren(
            promotionCard(result),
            extraCard('With the remaining troop speedups', result.extraTroop),
            extraCard('With the remaining general speedups', result.extraGeneral),
        );
        findElement('#troops-costs tbody').replaceChildren(
            ...result.promotions.map(row => costRow(row.type.name + ' T10 → T11', row)),
            costRow('All promotions', result.total, 'best'),
            costRow('New T11 infantry, troop speedups', result.extraTroop),
            costRow('New T11 infantry, general speedups', result.extraGeneral),
        );
        const gains = [result.total, result.extraTroop, result.extraGeneral];
        const sumOf = getValue => gains.reduce((sum, row) => sum + getValue(row), 0);
        findElement('#troops-points tbody').replaceChildren(
            gainRow('All promotions', result.total),
            gainRow('New T11 infantry, troop speedups', result.extraTroop),
            gainRow('New T11 infantry, general speedups', result.extraGeneral),
            gainRow(
                'Total',
                { power: sumOf(row => row.power), points: sumOf(row => row.points) },
                'best',
            ),
        );
        findElement('#troops-points-note').hidden = result.missing === 0;
    }

    // ---- Inputs ----------------------------------------------------------------
    function update() {
        saveToLocalStorage();
        render();
    }

    // A whole-number field that writes to storage[group][key].
    function numberInput(group, key, label) {
        const input = createElement('input', { type: 'number', min: 0, max: MAX_NUMBER, step: 1, 'aria-label': label });
        input.value = storage[group][key];
        input.addEventListener('input', () => {
            storage[group][key] = toWhole(input.value);
            update();
        });
        return input;
    }

    // A list of levels that writes to storage[group][type].
    function levelSelect(group, type, label, first, last, optionText) {
        const select = createElement('select', { 'aria-label': label });
        for (let level = first; level <= last; level++) select.add(new Option(optionText(level), level));
        select.value = storage[group][type.id];
        select.addEventListener('change', () => {
            storage[group][type.id] = Number(select.value);
            update();
        });
        return select;
    }

    const trainingLevelSelect = type =>
        levelSelect(
            'trainingLevel',
            type,
            'Truegold Training level, ' + type.name,
            0,
            maxTrainingLevel,
            level => 'Level ' + level + (level ? ' (−' + level * costCutPerLevel + '% cost)' : ''),
        );
    const buildingLevelSelect = type =>
        levelSelect('buildingLevel', type, type.building + ' level', minBuildingLevel, MAX_BUILDING_LEVEL, level => 'TG' + level);

    function boostCheckbox(boost) {
        const checkbox = createElement('input', { type: 'checkbox' });
        checkbox.checked = storage.boosts.includes(boost.id);
        checkbox.addEventListener('change', () => {
            storage.boosts = storage.boosts.filter(id => id !== boost.id).concat(checkbox.checked ? boost.id : []);
            update();
        });
        return createElement('label', { class: 'check' }, checkbox, boost.name + ': +' + boost.speed + '% speed');
    }

    function fillInputs() {
        findElement('#troops-own tbody').replaceChildren(
            ...TYPES.map(type =>
                createElement(
                    'tr',
                    null,
                    createElement(
                        'td',
                        null,
                        createElement(
                            'span',
                            { class: 'with-icon' },
                            createElement('img', { src: 'icons/items/' + type.id + '.png', alt: '', class: 'icon' }),
                            type.name,
                        ),
                    ),
                    createElement('td', { class: 'num' }, numberInput('t10', type.id, 'T10 troops, ' + type.name)),
                    createElement('td', { class: 'num' }, trainingLevelSelect(type)),
                    createElement('td', { class: 'num' }, buildingLevelSelect(type)),
                ),
            ),
        );
        findElement('#troops-speedups tbody').replaceChildren(
            ...SPEEDUPS.map(speedup =>
                createElement(
                    'tr',
                    null,
                    createElement('td', null, speedup.name),
                    ...TIME_UNITS.map(unit =>
                        createElement('td', { class: 'num' }, numberInput(speedup.id, unit, speedup.name + ', ' + unit)),
                    ),
                ),
            ),
        );
        findElement('#troops-speed').value = storage.trainingSpeed;
        findElement('#troops-boosts').replaceChildren(...defaultValues.boosts.map(boostCheckbox));
    }

    findElement('#troops-speed').addEventListener('input', event => {
        storage.trainingSpeed = toNumber(event.target.value);
        update();
    });
    findElement('#troops-reset').addEventListener('click', () => {
        try {
            localStorage.removeItem(STORE_KEY);
        } catch (error) {
            /* Storage blocked. */
        }
        storage = complete({});
        fillInputs();
        render();
    });

    fillInputs();
    render();
})();
