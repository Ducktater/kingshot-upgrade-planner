// TG → TTG planner (second tab), plus the tab switch.
// Projects when you reach the TG and TTG goals with each strategy in
// CONFIG.tgPlanner. The projection uses the expected TTG of each conversion.
(function () {
    'use strict';

    const findElement = selector => document.querySelector(selector);

    // ---- Tabs ----------------------------------------------------------------
    const TAB_KEY = 'kingshotUpgrades.tab';
    const TABS = [
        { button: '#tab-btn-upgrades', panel: '#tab-upgrades' },
        { button: '#tab-btn-tg', panel: '#tab-tg' },
        { button: '#tab-btn-troops', panel: '#tab-troops' },
    ];

    function showTab(panelSelector) {
        for (const tab of TABS) {
            const isSelected = tab.panel === panelSelector;
            findElement(tab.button).setAttribute('aria-selected', String(isSelected));
            findElement(tab.panel).hidden = !isSelected;
        }
        try {
            localStorage.setItem(TAB_KEY, panelSelector);
        } catch (error) {
            /* Storage blocked. */
        }
    }

    for (const tab of TABS) findElement(tab.button).addEventListener('click', () => showTab(tab.panel));
    try {
        const saved = localStorage.getItem(TAB_KEY);
        if (TABS.some(tab => tab.panel === saved)) showTab(saved);
    } catch (error) {
        /* Storage blocked: keep the first tab. */
    }

    // ---- Settings --------------------------------------------------------------
    const plannerSettings = CONFIG.tgPlanner;
    const STORE_KEY = 'kingshotUpgrades.tgPlanner';
    const MAX_DAYS = 3650; // Stop the projection after 10 years.
    const WEEK_MAX = plannerSettings.tiers.reduce((sum, tier) => sum + tier.count, 0);

    // Work in hundredths of TTG, so sums of 1.45 and 2.15 stay exact.
    const tiers = plannerSettings.tiers.map(tier => ({
        count: tier.count,
        cost: tier.cost,
        expectedTtgHundredths: Math.round(100 * tier.rewards.reduce((sum, [ttg, chance]) => sum + ttg * chance, 0)),
        chance: tier.rewards.reduce((sum, [, chance]) => sum + chance, 0),
    }));

    // The tier for this conversion of the week. conversionNumber starts at 0.
    function tierOf(conversionNumber) {
        let first = 0;
        for (const tier of tiers) {
            if (conversionNumber < first + tier.count) return tier;
            first += tier.count;
        }
        return null; // No conversions left this week.
    }

    // ---- Dates -----------------------------------------------------------------
    const today = () => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    };
    const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
    const mondayOf = date => addDays(date, -((date.getDay() + 6) % 7));
    const toIsoDate = date =>
        date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    function parseIso(text) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
        return match ? new Date(+match[1], +match[2] - 1, +match[3]) : null;
    }
    const longDate = date =>
        date.toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });

    // ---- Numbers ---------------------------------------------------------------
    const formatNumber = number => (Math.round(number * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const formatTtg = hundredths => (hundredths / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    function createElement(tag, attributes, ...children) {
        const element = document.createElement(tag);
        for (const name in attributes || {}) {
            if (name === 'class') element.className = attributes[name];
            else element.setAttribute(name, attributes[name]);
        }
        for (const child of children) element.append(child);
        return element;
    }

    // ---- Saved values (localStorage) -----------------------------------------
    const NUM_KEYS = ['tg', 'ttg', 'income', 'goalTg', 'goalTtg'];
    const defaults = () => ({
        tg: plannerSettings.owned.tg,
        ttg: plannerSettings.owned.ttg,
        income: plannerSettings.dailyIncome,
        goalTg: plannerSettings.goal.tg,
        goalTtg: plannerSettings.goal.ttg,
        speed: plannerSettings.constructionSpeed,
        bonuses: [],
        incomeIn: true,
        convDone: true,
        view: plannerSettings.strategies[0].id,
    });

    function loadFromLocalStorage() {
        const loaded = defaults();
        try {
            const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
            if (saved && typeof saved === 'object') {
                for (const key of NUM_KEYS) if (Number.isFinite(saved[key]) && saved[key] >= 0) loaded[key] = Math.floor(saved[key]);
                if (Number.isFinite(saved.speed) && saved.speed >= 0) loaded.speed = saved.speed;
                if (Array.isArray(saved.bonuses))
                    loaded.bonuses = plannerSettings.constructionBonuses.map(bonus => bonus.id).filter(id => saved.bonuses.includes(id));
                if (plannerSettings.strategies.some(strategy => strategy.id === saved.view)) loaded.view = saved.view;
                // The two checkboxes belong to the day they were saved. On a new day
                // they go back to checked.
                const stamp = typeof saved.stamp === 'string' ? parseIso(saved.stamp) : null;
                if (stamp && toIsoDate(stamp) === toIsoDate(today())) {
                    if (typeof saved.incomeIn === 'boolean') loaded.incomeIn = saved.incomeIn;
                    if (typeof saved.convDone === 'boolean') loaded.convDone = saved.convDone;
                }
            }
        } catch (error) {
            /* No storage or bad data: use config.js. */
        }
        return loaded;
    }

    function saveToLocalStorage() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ ...storage, stamp: toIsoDate(today()) }));
        } catch (error) {
            /* Storage blocked. */
        }
    }

    let storage = loadFromLocalStorage();

    // ---- Projection ------------------------------------------------------------
    const targetOn = (strategy, date) => (date.getDay() === 1 ? strategy.monday : strategy.otherDays);

    // Conversions done this week before today, if you followed the strategy
    // since Monday.
    function doneBeforeToday(strategy, start) {
        let count = 0;
        for (let date = mondayOf(start); date < start; date = addDays(date, 1)) count += targetOn(strategy, date);
        return Math.min(count, WEEK_MAX);
    }

    // Runs one strategy day by day from today. Returns one row per day.
    function simulate(strategy) {
        const start = today();
        const goalTtg = storage.goalTtg * 100;
        let tg = storage.tg,
            ttg = storage.ttg * 100;
        let weekConversions = doneBeforeToday(strategy, start);
        if (storage.convDone) weekConversions = Math.min(weekConversions + targetOn(strategy, start), WEEK_MAX);
        let totalSpent = 0,
            totalConversions = 0,
            totalExtra = 0,
            shortDays = 0,
            ttgDate = null,
            goalDate = null;
        // True from the first moment TG is at or above the TG goal. Only used by
        // strategies with extraAboveGoal.
        let tgGoalReached = false,
            tgGoalDate = null;
        const rows = [];

        for (let day = 0; day < MAX_DAYS; day++) {
            const date = addDays(start, day);
            const monday = date.getDay() === 1;
            if (day > 0 && monday) weekConversions = 0;
            const skipToday = day === 0 && storage.convDone; // Today's conversions are already done.
            let doneToday = 0;
            const income = day === 0 && storage.incomeIn ? 0 : storage.income;
            tg += income;

            const notes = [];
            if (strategy.extraAboveGoal && !tgGoalReached && tg >= storage.goalTg) {
                tgGoalReached = true;
                tgGoalDate = date;
                notes.push('TG goal reached: from now on TG stays at or above ' + formatNumber(storage.goalTg));
            }
            // The lowest TG a conversion may leave.
            const lowestTg = tgGoalReached ? storage.goalTg : 0;

            // Cost of the next conversion, or null when none is left this week.
            const nextCost = () => {
                const tier = tierOf(weekConversions);
                return tier
                    ? {
                          tier,
                          cost: doneToday === 0 ? tier.cost * (1 - plannerSettings.firstOfDayDiscount) : tier.cost,
                      }
                    : null;
            };

            const target = skipToday ? 0 : targetOn(strategy, date);
            let conversions = 0,
                extra = 0,
                spent = 0,
                gained = 0,
                stopReason = '';
            if (skipToday) notes.push("Today's conversions are already done");
            while (ttg < goalTtg && doneToday < target) {
                const next = nextCost();
                if (!next) {
                    stopReason = 'No conversions left this week';
                    break;
                }
                if (tg - next.cost < lowestTg) {
                    stopReason = tgGoalReached ? 'TG would drop below the goal' : 'Not enough TG';
                    break;
                }
                tg -= next.cost;
                ttg += next.tier.expectedTtgHundredths;
                spent += next.cost;
                gained += next.tier.expectedTtgHundredths;
                weekConversions++;
                doneToday++;
                conversions++;
            }
            // Extra conversions with the TG above the goal.
            if (tgGoalReached && !stopReason && !skipToday) {
                while (ttg < goalTtg) {
                    const next = nextCost();
                    if (!next || tg - next.cost < lowestTg) break;
                    tg -= next.cost;
                    ttg += next.tier.expectedTtgHundredths;
                    spent += next.cost;
                    gained += next.tier.expectedTtgHundredths;
                    weekConversions++;
                    doneToday++;
                    conversions++;
                    extra++;
                }
            }
            if (stopReason) shortDays++;
            totalSpent += spent;
            totalConversions += conversions;
            totalExtra += extra;

            if (stopReason) notes.push(stopReason + ' (' + conversions + ' of ' + target + ' done)');
            if (extra) notes.push(plural(extra, 'extra conversion', 'extra conversions'));
            if (!ttgDate && ttg >= goalTtg) {
                ttgDate = date;
                notes.push('TTG goal reached');
            }
            const isDone = ttg >= goalTtg && tg >= storage.goalTg;
            if (isDone) {
                goalDate = date;
                notes.push('Both goals reached');
            }

            rows.push({
                date,
                monday,
                income,
                conversions,
                spent,
                gained,
                tg,
                ttg,
                notes,
                milestone: notes.some(note => note.includes('reached')),
            });
            if (isDone) break;
        }
        return {
            strategy,
            rows,
            ttgDate,
            goalDate,
            tgGoalDate,
            totalSpent,
            totalConversions,
            totalExtra,
            shortDays,
        };
    }

    // One full week from Monday with enough TG: conversions, TG cost, TTG.
    function weekProfile(strategy) {
        let weekConversions = 0,
            cost = 0,
            ttg = 0,
            conversions = 0;
        for (let day = 0; day < 7; day++) {
            const target = day === 0 ? strategy.monday : strategy.otherDays;
            for (let conversion = 0; conversion < target; conversion++) {
                const tier = tierOf(weekConversions);
                if (!tier) break;
                cost += conversion === 0 ? tier.cost * (1 - plannerSettings.firstOfDayDiscount) : tier.cost;
                ttg += tier.expectedTtgHundredths;
                weekConversions++;
                conversions++;
            }
        }
        return { conversions, cost, ttg };
    }

    // ---- Results ---------------------------------------------------------------
    const plural = (number, one, many) => formatNumber(number) + ' ' + (number === 1 ? one : many);
    const strategyText = strategy =>
        'Monday: ' +
        plural(strategy.monday, 'conversion', 'conversions') +
        '. Other days: ' +
        plural(strategy.otherDays, 'conversion', 'conversions') +
        '.' +
        (strategy.extraAboveGoal ? ' When TG reaches its goal: extra conversions while TG stays at or above the goal.' : '');

    function card(result, fastest) {
        const strategy = result.strategy;
        const cardElement = createElement('div', { class: 'panel card' + (fastest ? ' main' : '') });
        const heading = createElement('h3', null, strategy.name);
        if (fastest) heading.append(createElement('span', { class: 'tag' }, 'Fastest'));
        cardElement.append(heading, createElement('div', { class: 'muted' }, strategyText(strategy)));

        if (result.goalDate) {
            const days = result.rows.length - 1;
            cardElement.append(
                createElement('div', { class: 'big' }, longDate(result.goalDate)),
                createElement(
                    'div',
                    { class: 'split muted' },
                    days === 0 ? 'Today' : 'In ' + plural(days, 'day', 'days') + ' (' + formatNumber(days / 7) + ' weeks)',
                ),
            );
        } else {
            cardElement.append(
                createElement('div', { class: 'big' }, 'Not in 10 years'),
                createElement('div', { class: 'split muted' }, 'Check the daily income and the goals.'),
            );
        }

        const fullWeek = weekProfile(strategy);
        const details = createElement('dl');
        const addRow = (label, value, className) =>
            details.append(createElement('dt', null, label), createElement('dd', className ? { class: className } : null, value));
        addRow('TTG goal reached', result.ttgDate ? longDate(result.ttgDate) : 'Not in 10 years');
        if (strategy.extraAboveGoal) addRow('TG goal first reached', result.tgGoalDate ? longDate(result.tgGoalDate) : 'Not in 10 years');
        addRow(
            'Conversions',
            formatNumber(result.totalConversions) + (strategy.extraAboveGoal ? ' (' + formatNumber(result.totalExtra) + ' extra)' : ''),
        );
        addRow('TG spent', formatNumber(result.totalSpent));
        addRow(
            'One full week',
            formatNumber(fullWeek.conversions) +
                ' conversions, ' +
                formatNumber(fullWeek.cost) +
                ' TG, ≈ ' +
                formatTtg(fullWeek.ttg) +
                ' TTG',
        );
        addRow('TG income per week', formatNumber(storage.income * 7));
        if (result.shortDays > 0) addRow('Days cut short', plural(result.shortDays, 'day', 'days') + ' (see the timeline)', 'warn');
        cardElement.append(details);
        return cardElement;
    }

    // ---- Costs of the goals ----------------------------------------------------
    const RESOURCES = ['bread', 'wood', 'stone', 'iron'];
    const TG_COLUMN = 4,
        TTG_COLUMN = 5,
        MINUTES_COLUMN = 6; // Places in a cost row of data.js, after the 4 resources.
    const addCosts = rows => rows.reduce((sum, row) => sum.map((value, column) => value + row[column]), [0, 0, 0, 0, 0, 0, 0]);

    // The total cost of all buildings of this goal, from TG8.
    const goalCost = goal =>
        addCosts(
            Object.entries(goal.upgrades).flatMap(([key, level]) => {
                const { levels } = GAME_DATA.buildings[key];
                return Object.keys(levels)
                    .filter(levelNumber => levelNumber <= level)
                    .map(levelNumber => levels[levelNumber]);
            }),
        );

    function formatAmount(number) {
        const [divisor, unit] = number >= 1e9 ? [1e9, 'B'] : [1e6, 'M'];
        return (number / divisor).toLocaleString('en-US', { maximumFractionDigits: 2 }) + unit;
    }

    // The speed boost and the active bonuses together.
    function buildSpeed() {
        const active = plannerSettings.constructionBonuses.filter(bonus => storage.bonuses.includes(bonus.id));
        return {
            speed: active.reduce((sum, bonus) => sum + (bonus.speed || 0), storage.speed),
            timeFactor: active.reduce((factor, bonus) => factor * (1 - (bonus.timeCut || 0) / 100), 1),
        };
    }

    // The speed divides the base time. Then a time cut (Double Time) applies.
    function formatTime(baseMinutes) {
        const { speed, timeFactor } = buildSpeed();
        const minutes = Math.round((baseMinutes * timeFactor) / (1 + speed / 100));
        return Math.floor(minutes / 1440) + 'd ' + Math.floor((minutes % 1440) / 60) + 'h ' + (minutes % 60) + 'm';
    }

    const costRow = (firstCell, cost, className) =>
        createElement(
            'tr',
            className ? { class: className } : null,
            createElement('td', null, firstCell),
            ...RESOURCES.map((resource, column) => createElement('td', { class: 'num' }, formatAmount(cost[column]))),
            createElement('td', { class: 'num' }, formatNumber(cost[TG_COLUMN])),
            createElement('td', { class: 'num' }, formatNumber(cost[TTG_COLUMN])),
            createElement('td', { class: 'num' }, formatTime(cost[MINUTES_COLUMN])),
        );

    function renderBonuses() {
        findElement('#tg-bonuses').replaceChildren(
            ...plannerSettings.constructionBonuses.map(bonus => {
                const checkbox = createElement('input', { type: 'checkbox' });
                checkbox.checked = storage.bonuses.includes(bonus.id);
                checkbox.addEventListener('change', () => {
                    storage.bonuses = storage.bonuses.filter(id => id !== bonus.id).concat(checkbox.checked ? bonus.id : []);
                    saveToLocalStorage();
                    renderCosts();
                });
                return createElement(
                    'label',
                    { class: 'check' },
                    checkbox,
                    bonus.name + (bonus.speed ? ': +' + bonus.speed + '% speed' : ': −' + bonus.timeCut + '% time'),
                );
            }),
        );
    }

    function renderCosts() {
        const { speed, timeFactor } = buildSpeed();
        findElement('#tg-speed-total').textContent =
            'Total: +' +
            formatNumber(speed) +
            '% speed' +
            (timeFactor < 1 ? ', then −' + formatNumber(100 * (1 - timeFactor)) + '% time.' : '.');
        const selected = CONFIG.goals[findElement('#ddlTgGoal').value];
        findElement('#tg-goal-costs tbody').replaceChildren(
            ...Object.values(CONFIG.goals).map(goal => costRow(goal.description, goalCost(goal), goal === selected ? 'best' : '')),
        );
    }

    function renderTimeline(result) {
        const newRows = document.createDocumentFragment();
        for (const row of result.rows) {
            const className = [row.monday ? 'week-start' : '', row.milestone ? 'milestone' : ''].filter(Boolean).join(' ');
            newRows.append(
                createElement(
                    'tr',
                    className ? { class: className } : null,
                    createElement('td', null, longDate(row.date)),
                    createElement('td', { class: 'num' }, formatNumber(row.conversions)),
                    createElement('td', { class: 'num' }, formatNumber(row.income)),
                    createElement('td', { class: 'num' }, formatNumber(row.spent)),
                    createElement('td', { class: 'num' }, formatTtg(row.gained)),
                    createElement('td', { class: 'num' }, formatNumber(row.tg)),
                    createElement('td', { class: 'num' }, formatTtg(row.ttg)),
                    createElement('td', { class: 'note' }, row.notes.join('. ')),
                ),
            );
        }
        findElement('#tg-timeline tbody').replaceChildren(newRows);
        findElement('#tg-timeline-note').textContent =
            result.strategy.name +
            ': ' +
            strategyText(result.strategy) +
            ' A thick line marks the start of a new week. Balances are at the end of each day.';
    }

    function renderView() {
        const viewButtons = findElement('#tg-view');
        viewButtons.replaceChildren();
        for (const strategy of plannerSettings.strategies) {
            const button = createElement('button', { type: 'button', 'aria-pressed': String(strategy.id === storage.view) }, strategy.name);
            button.addEventListener('click', () => {
                storage.view = strategy.id;
                saveToLocalStorage();
                render();
            });
            viewButtons.append(button);
        }
    }

    function checkConfig() {
        for (let index = 0; index < tiers.length; index++) {
            if (Math.abs(tiers[index].chance - 1) > 1e-9)
                return (
                    'In config.js, the chances of tier ' + (index + 1) + ' add up to ' + tiers[index].chance + '. They must add up to 1.'
                );
        }
        return null;
    }

    function render() {
        const errorText = checkConfig();
        findElement('#tg-error').hidden = !errorText;
        findElement('#tg-error').textContent = errorText ? 'Error: ' + errorText : '';

        const currentDate = today();
        findElement('#tg-today').textContent =
            'Today is ' + longDate(currentDate) + '. This week started on ' + longDate(mondayOf(currentDate)) + '.';

        renderCosts();
        const results = plannerSettings.strategies.map(simulate);
        const reached = results.filter(result => result.goalDate);
        const fastest = reached.length ? reached.reduce((first, second) => (second.goalDate < first.goalDate ? second : first)) : null;
        findElement('#tg-results').replaceChildren(...results.map(result => card(result, result === fastest)));
        renderView();
        renderTimeline(results.find(result => result.strategy.id === storage.view) || results[0]);
    }

    // ---- Inputs ----------------------------------------------------------------
    const FIELDS = {
        '#tg-own-tg': 'tg',
        '#tg-own-ttg': 'ttg',
        '#tg-income': 'income',
        '#tg-goal-tg': 'goalTg',
        '#tg-goal-ttg': 'goalTtg',
    };

    function fillInputs() {
        for (const selector in FIELDS) findElement(selector).value = storage[FIELDS[selector]];
        findElement('#tg-speed').value = storage.speed;
        renderBonuses();
        findElement('#tg-income-in').checked = storage.incomeIn;
        findElement('#tg-conv-done').checked = storage.convDone;
        constructSelect();
    }

    function constructSelect() {
        const select = document.getElementById('ddlTgGoal');
        let selectedValue = 'custom';

        // Clear all existing options
        select.replaceChildren();

        Object.entries(CONFIG.goals).forEach(([key, goal]) => {
            const option = new Option(goal.description, key);
            select.add(option);

            if (goal.tg === storage.goalTg && goal.ttg === storage.goalTtg) {
                selectedValue = key;
            }
        });

        select.add(new Option('Custom', 'custom'));
        select.value = selectedValue;
    }

    for (const selector in FIELDS) {
        findElement(selector).addEventListener('input', event => {
            const number = Math.floor(Number(event.target.value));
            storage[FIELDS[selector]] = Number.isFinite(number) ? Math.max(0, number) : 0;
            constructSelect();
            saveToLocalStorage();
            render();
        });
    }
    findElement('#tg-speed').addEventListener('input', event => {
        storage.speed = Math.max(0, Number(event.target.value) || 0);
        saveToLocalStorage();
        renderCosts();
    });
    findElement('#tg-income-in').addEventListener('change', event => {
        storage.incomeIn = event.target.checked;
        saveToLocalStorage();
        render();
    });
    findElement('#tg-conv-done').addEventListener('change', event => {
        storage.convDone = event.target.checked;
        saveToLocalStorage();
        render();
    });
    findElement('#tg-reset').addEventListener('click', () => {
        try {
            localStorage.removeItem(STORE_KEY);
        } catch (error) {
            /* Storage blocked. */
        }
        storage = defaults();
        fillInputs();
        render();
    });
    findElement('#ddlTgGoal').addEventListener('change', event => {
        const selectedGoal = CONFIG.goals[event.target.selectedOptions[0].value];
        if (!selectedGoal) return;

        storage.goalTg = selectedGoal.tg;
        storage.goalTtg = selectedGoal.ttg;
        document.getElementById('tg-goal-tg').value = selectedGoal.tg;
        document.getElementById('tg-goal-ttg').value = selectedGoal.ttg;

        saveToLocalStorage();
        render();
    });

    fillInputs();
    render();
})();
