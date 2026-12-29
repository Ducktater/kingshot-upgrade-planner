// TG → TTG planner (second tab), plus the tab switch.
// Projects when you reach the TG and TTG goals with each strategy in
// CONFIG.tgPlanner. The projection uses the expected TTG of each conversion.
(function () {
    'use strict';

    const $ = sel => document.querySelector(sel);

    // ---- Tabs ----------------------------------------------------------------
    const TAB_KEY = 'kingshotUpgrades.tab';
    const TABS = [
        { btn: '#tab-btn-upgrades', panel: '#tab-upgrades' },
        { btn: '#tab-btn-tg', panel: '#tab-tg' },
    ];

    function showTab(panelSel) {
        for (const t of TABS) {
            const on = t.panel === panelSel;
            $(t.btn).setAttribute('aria-selected', String(on));
            $(t.panel).hidden = !on;
        }
        try { localStorage.setItem(TAB_KEY, panelSel); } catch (e) { /* Storage blocked. */ }
    }

    for (const t of TABS) $(t.btn).addEventListener('click', () => showTab(t.panel));
    try {
        const saved = localStorage.getItem(TAB_KEY);
        if (TABS.some(t => t.panel === saved)) showTab(saved);
    } catch (e) { /* Storage blocked: keep the first tab. */ }

    // ---- Settings --------------------------------------------------------------
    const P = CONFIG.tgPlanner;
    const STORE_KEY = 'kingshotUpgrades.tgPlanner';
    const MAX_DAYS = 3650; // Stop the projection after 10 years.
    const WEEK_MAX = P.tiers.reduce((s, t) => s + t.count, 0);

    // Work in hundredths of TTG, so sums of 1.45 and 2.15 stay exact.
    const tiers = P.tiers.map(t => ({
        count: t.count,
        cost: t.cost,
        ev100: Math.round(100 * t.rewards.reduce((s, [ttg, p]) => s + ttg * p, 0)),
        chance: t.rewards.reduce((s, [, p]) => s + p, 0),
    }));

    // The tier for conversion number n of the week (n starts at 0).
    function tierOf(n) {
        let first = 0;
        for (const t of tiers) {
            if (n < first + t.count) return t;
            first += t.count;
        }
        return null; // No conversions left this week.
    }

    // ---- Dates -----------------------------------------------------------------
    const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    function parseIso(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
    }
    const longDate = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

    // ---- Numbers ---------------------------------------------------------------
    const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const fmtTtg = h => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    function el(tag, attrs, ...children) {
        const e = document.createElement(tag);
        for (const k in attrs || {}) {
            if (k === 'class') e.className = attrs[k];
            else e.setAttribute(k, attrs[k]);
        }
        for (const c of children) e.append(c);
        return e;
    }

    // ---- Saved values (localStorage) -----------------------------------------
    const NUM_KEYS = ['tg', 'ttg', 'income', 'goalTg', 'goalTtg'];
    const defaults = () => ({
        tg: P.owned.tg, ttg: P.owned.ttg, income: P.dailyIncome,
        goalTg: P.goal.tg, goalTtg: P.goal.ttg,
        speed: P.constructionSpeed, bonuses: [], incomeIn: true, convDone: true, view: P.strategies[0].id,
    });

    function loadFromLocalStorage() {
        const s = defaults();
        try {
            const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
            if (saved && typeof saved === 'object') {
                for (const k of NUM_KEYS) if (Number.isFinite(saved[k]) && saved[k] >= 0) s[k] = Math.floor(saved[k]);
                if (Number.isFinite(saved.speed) && saved.speed >= 0) s.speed = saved.speed;
                if (Array.isArray(saved.bonuses)) s.bonuses = P.constructionBonuses.map(b => b.id).filter(id => saved.bonuses.includes(id));
                if (P.strategies.some(x => x.id === saved.view)) s.view = saved.view;
                // The two checkboxes belong to the day they were saved. On a new day
                // they go back to checked.
                const stamp = typeof saved.stamp === 'string' ? parseIso(saved.stamp) : null;
                if (stamp && iso(stamp) === iso(today())) {
                    if (typeof saved.incomeIn === 'boolean') s.incomeIn = saved.incomeIn;
                    if (typeof saved.convDone === 'boolean') s.convDone = saved.convDone;
                }
            }
        } catch (e) { /* No storage or bad data: use config.js. */ }
        return s;
    }

    function saveToLocalStorage() {
        try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...storage, stamp: iso(today()) })); } catch (e) { /* Storage blocked. */ }
    }

    let storage = loadFromLocalStorage();

    // ---- Projection ------------------------------------------------------------
    const targetOn = (strat, d) => (d.getDay() === 1 ? strat.monday : strat.otherDays);

    // Conversions done this week before today, if you followed the strategy
    // since Monday.
    function doneBeforeToday(strat, start) {
        let n = 0;
        for (let d = mondayOf(start); d < start; d = addDays(d, 1)) n += targetOn(strat, d);
        return Math.min(n, WEEK_MAX);
    }

    // Runs one strategy day by day from today. Returns one row per day.
    function simulate(strat) {
        const start = today();
        const goalTtg = storage.goalTtg * 100;
        let tg = storage.tg, ttg = storage.ttg * 100;
        let week = doneBeforeToday(strat, start);
        if (storage.convDone) week = Math.min(week + targetOn(strat, start), WEEK_MAX);
        let spentAll = 0, convAll = 0, extraAll = 0, shortDays = 0, ttgDate = null, goalDate = null;
        // True from the first moment TG is at or above the TG goal. Only used by
        // strategies with extraAboveGoal.
        let tgHit = false, tgHitDate = null;
        const rows = [];

        for (let i = 0; i < MAX_DAYS; i++) {
            const d = addDays(start, i);
            const monday = d.getDay() === 1;
            if (i > 0 && monday) week = 0;
            const skipToday = i === 0 && storage.convDone; // Today's conversions are already done.
            let doneToday = 0;
            const income = i === 0 && storage.incomeIn ? 0 : storage.income;
            tg += income;

            const notes = [];
            if (strat.extraAboveGoal && !tgHit && tg >= storage.goalTg) {
                tgHit = true; tgHitDate = d;
                notes.push('TG goal reached: from now on TG stays at or above ' + fmt(storage.goalTg));
            }
            // The lowest TG a conversion may leave.
            const floor = tgHit ? storage.goalTg : 0;

            // Cost of the next conversion, or null when none is left this week.
            const nextCost = () => {
                const t = tierOf(week);
                return t ? { t, cost: doneToday === 0 ? t.cost * (1 - P.firstOfDayDiscount) : t.cost } : null;
            };

            const target = skipToday ? 0 : targetOn(strat, d);
            let conv = 0, extra = 0, spent = 0, gained = 0, stop = '';
            if (skipToday) notes.push("Today's conversions are already done");
            while (ttg < goalTtg && doneToday < target) {
                const n = nextCost();
                if (!n) { stop = 'No conversions left this week'; break; }
                if (tg - n.cost < floor) { stop = tgHit ? 'TG would drop below the goal' : 'Not enough TG'; break; }
                tg -= n.cost; ttg += n.t.ev100; spent += n.cost; gained += n.t.ev100;
                week++; doneToday++; conv++;
            }
            // Extra conversions with the TG above the goal.
            if (tgHit && !stop && !skipToday) {
                while (ttg < goalTtg) {
                    const n = nextCost();
                    if (!n || tg - n.cost < floor) break;
                    tg -= n.cost; ttg += n.t.ev100; spent += n.cost; gained += n.t.ev100;
                    week++; doneToday++; conv++; extra++;
                }
            }
            if (stop) shortDays++;
            spentAll += spent; convAll += conv; extraAll += extra;

            if (stop) notes.push(stop + ' (' + conv + ' of ' + target + ' done)');
            if (extra) notes.push(plural(extra, 'extra conversion', 'extra conversions'));
            if (!ttgDate && ttg >= goalTtg) { ttgDate = d; notes.push('TTG goal reached'); }
            const done = ttg >= goalTtg && tg >= storage.goalTg;
            if (done) { goalDate = d; notes.push('Both goals reached'); }

            rows.push({ d, monday, income, conv, spent, gained, tg, ttg, notes, milestone: notes.some(n => n.includes('reached')) });
            if (done) break;
        }
        return { strat, rows, ttgDate, goalDate, tgHitDate, spentAll, convAll, extraAll, shortDays };
    }

    // One full week from Monday with enough TG: conversions, TG cost, TTG.
    function weekProfile(strat) {
        let week = 0, cost = 0, ttg = 0, conv = 0;
        for (let day = 0; day < 7; day++) {
            const target = day === 0 ? strat.monday : strat.otherDays;
            for (let k = 0; k < target; k++) {
                const t = tierOf(week);
                if (!t) break;
                cost += k === 0 ? t.cost * (1 - P.firstOfDayDiscount) : t.cost;
                ttg += t.ev100; week++; conv++;
            }
        }
        return { conv, cost, ttg };
    }

    // ---- Results ---------------------------------------------------------------
    const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many);
    const stratText = s => 'Monday: ' + plural(s.monday, 'conversion', 'conversions')
        + '. Other days: ' + plural(s.otherDays, 'conversion', 'conversions') + '.'
        + (s.extraAboveGoal ? ' When TG reaches its goal: extra conversions while TG stays at or above the goal.' : '');

    function card(res, fastest) {
        const s = res.strat;
        const c = el('div', { class: 'panel card' + (fastest ? ' main' : '') });
        const h = el('h3', null, s.name);
        if (fastest) h.append(el('span', { class: 'tag' }, 'Fastest'));
        c.append(h, el('div', { class: 'muted' }, stratText(s)));

        if (res.goalDate) {
            const days = res.rows.length - 1;
            c.append(
                el('div', { class: 'big' }, longDate(res.goalDate)),
                el('div', { class: 'split muted' }, days === 0
                    ? 'Today'
                    : 'In ' + plural(days, 'day', 'days') + ' (' + fmt(days / 7) + ' weeks)'));
        } else {
            c.append(el('div', { class: 'big' }, 'Not in 10 years'),
                el('div', { class: 'split muted' }, 'Check the daily income and the goals.'));
        }

        const p = weekProfile(s);
        const dl = el('dl');
        const row = (k, v, cls) => dl.append(el('dt', null, k), el('dd', cls ? { class: cls } : null, v));
        row('TTG goal reached', res.ttgDate ? longDate(res.ttgDate) : 'Not in 10 years');
        if (s.extraAboveGoal) row('TG goal first reached', res.tgHitDate ? longDate(res.tgHitDate) : 'Not in 10 years');
        row('Conversions', fmt(res.convAll) + (s.extraAboveGoal ? ' (' + fmt(res.extraAll) + ' extra)' : ''));
        row('TG spent', fmt(res.spentAll));
        row('One full week', fmt(p.conv) + ' conversions, ' + fmt(p.cost) + ' TG, ≈ ' + fmtTtg(p.ttg) + ' TTG');
        row('TG income per week', fmt(storage.income * 7));
        if (res.shortDays > 0) row('Days cut short', plural(res.shortDays, 'day', 'days') + ' (see the timeline)', 'warn');
        c.append(dl);
        return c;
    }

    // ---- Costs of the goals ----------------------------------------------------
    const RESOURCES = ['bread', 'wood', 'stone', 'iron'];
    const TG = 4, TTG = 5, MINUTES = 6; // Places in a cost row of data.js, after the 4 resources.
    const addCosts = rows => rows.reduce((sum, r) => sum.map((v, i) => v + r[i]), [0, 0, 0, 0, 0, 0, 0]);

    // The total cost of all buildings of this goal, from TG8.
    const goalCost = goal => addCosts(Object.entries(goal.upgrades).flatMap(([key, level]) => {
        const { levels } = GAME_DATA.buildings[key];
        return Object.keys(levels).filter(l => l <= level).map(l => levels[l]);
    }));

    function fmtAmount(n) {
        const [div, unit] = n >= 1e9 ? [1e9, 'B'] : [1e6, 'M'];
        return (n / div).toLocaleString('en-US', { maximumFractionDigits: 2 }) + unit;
    }

    // The speed boost and the active bonuses together.
    function buildSpeed() {
        const active = P.constructionBonuses.filter(b => storage.bonuses.includes(b.id));
        return {
            speed: active.reduce((sum, b) => sum + (b.speed || 0), storage.speed),
            timeFactor: active.reduce((f, b) => f * (1 - (b.timeCut || 0) / 100), 1),
        };
    }

    // The speed divides the base time. Then a time cut (Double Time) applies.
    function fmtTime(baseMinutes) {
        const { speed, timeFactor } = buildSpeed();
        const m = Math.round(baseMinutes * timeFactor / (1 + speed / 100));
        return Math.floor(m / 1440) + 'd ' + Math.floor(m % 1440 / 60) + 'h ' + (m % 60) + 'm';
    }

    const costHead = () => el('tr', null, el('th', null, 'Goal'),
        ...RESOURCES.map(r => {
            const name = r[0].toUpperCase() + r.slice(1);
            return el('th', { class: 'num' }, el('img', { src: 'icons/items/' + r + '.webp', alt: '', class: 'icon' }), name);
        }),
        el('th', { class: 'num' }, 'TG'), el('th', { class: 'num' }, 'TTG'), el('th', { class: 'num' }, 'Build time'));
    const costRow = (first, c, cls) => el('tr', cls ? { class: cls } : null, el('td', null, first),
        ...RESOURCES.map((r, i) => el('td', { class: 'num' }, fmtAmount(c[i]))),
        el('td', { class: 'num' }, fmt(c[TG])), el('td', { class: 'num' }, fmt(c[TTG])), el('td', { class: 'num' }, fmtTime(c[MINUTES])));

    function renderBonuses() {
        $('#tg-bonuses').replaceChildren(...P.constructionBonuses.map(b => {
            const box = el('input', { type: 'checkbox' });
            box.checked = storage.bonuses.includes(b.id);
            box.addEventListener('change', () => {
                storage.bonuses = storage.bonuses.filter(id => id !== b.id).concat(box.checked ? b.id : []);
                saveToLocalStorage();
                renderCosts();
            });
            return el('label', { class: 'check' }, box, b.name + (b.speed ? ': +' + b.speed + '% speed' : ': −' + b.timeCut + '% time'));
        }));
    }

    function renderCosts() {
        const { speed, timeFactor } = buildSpeed();
        $('#tg-speed-total').textContent = 'Total: +' + fmt(speed) + '% speed'
            + (timeFactor < 1 ? ', then −' + fmt(100 * (1 - timeFactor)) + '% time.' : '.');
        const selected = CONFIG.goals[$('#ddlTgGoal').value];
        $('#tg-goal-costs').replaceChildren(costHead(), ...Object.values(CONFIG.goals).map(g =>
            costRow(g.description, goalCost(g), g === selected ? 'best' : '')));
    }

    function renderTimeline(res) {
        const t = $('#tg-timeline');
        t.replaceChildren(el('tr', null,
            el('th', null, 'Date'),
            el('th', { class: 'num' }, 'Conversions'),
            el('th', { class: 'num' }, 'TG income'),
            el('th', { class: 'num' }, 'TG spent'),
            el('th', { class: 'num' }, 'TTG gained'),
            el('th', { class: 'num' }, 'TG'),
            el('th', { class: 'num' }, 'TTG'),
            el('th', null, 'Note')));
        const frag = document.createDocumentFragment();
        for (const r of res.rows) {
            const cls = [r.monday ? 'week-start' : '', r.milestone ? 'milestone' : ''].filter(Boolean).join(' ');
            frag.append(el('tr', cls ? { class: cls } : null,
                el('td', null, longDate(r.d)),
                el('td', { class: 'num' }, fmt(r.conv)),
                el('td', { class: 'num' }, fmt(r.income)),
                el('td', { class: 'num' }, fmt(r.spent)),
                el('td', { class: 'num' }, fmtTtg(r.gained)),
                el('td', { class: 'num' }, fmt(r.tg)),
                el('td', { class: 'num' }, fmtTtg(r.ttg)),
                el('td', { class: 'note' }, r.notes.join('. '))));
        }
        t.append(frag);
        $('#tg-timeline-note').textContent = res.strat.name + ': ' + stratText(res.strat)
            + ' A thick line marks the start of a new week. Balances are at the end of each day.';
    }

    function renderView() {
        const box = $('#tg-view');
        box.replaceChildren();
        for (const s of P.strategies) {
            const b = el('button', { type: 'button', 'aria-pressed': String(s.id === storage.view) }, s.name);
            b.addEventListener('click', () => { storage.view = s.id; saveToLocalStorage(); render(); });
            box.append(b);
        }
    }

    function checkConfig() {
        for (let i = 0; i < tiers.length; i++) {
            if (Math.abs(tiers[i].chance - 1) > 1e-9) return 'In config.js, the chances of tier ' + (i + 1) + ' add up to ' + tiers[i].chance + '. They must add up to 1.';
        }
        return null;
    }

    function render() {
        const err = checkConfig();
        $('#tg-error').hidden = !err;
        $('#tg-error').textContent = err ? 'Error: ' + err : '';

        const now = today();
        $('#tg-today').textContent = 'Today is ' + longDate(now) + '. This week started on ' + longDate(mondayOf(now)) + '.';

        renderCosts();
        const results = P.strategies.map(simulate);
        const reached = results.filter(r => r.goalDate);
        const best = reached.length ? reached.reduce((a, b) => (b.goalDate < a.goalDate ? b : a)) : null;
        $('#tg-results').replaceChildren(...results.map(r => card(r, r === best)));
        renderView();
        renderTimeline(results.find(r => r.strat.id === storage.view) || results[0]);
    }

    // ---- Inputs ----------------------------------------------------------------
    const FIELDS = {
        '#tg-own-tg': 'tg', '#tg-own-ttg': 'ttg', '#tg-income': 'income',
        '#tg-goal-tg': 'goalTg', '#tg-goal-ttg': 'goalTtg',
    };

    function fillInputs() {
        for (const selector in FIELDS) $(selector).value = storage[FIELDS[selector]];
        $('#tg-speed').value = storage.speed;
        renderBonuses();
        $('#tg-income-in').checked = storage.incomeIn;
        $('#tg-conv-done').checked = storage.convDone;
        constructSelect();
    }

    function constructSelect(){
        const select = document.getElementById('ddlTgGoal');
        let selectedValue = 'custom';

        // Clear all existing options
        select.replaceChildren();

        Object.entries(CONFIG.goals).forEach(([key, goal]) => {
            const option = new Option(goal.description, key);
            select.add(option);

            if(goal.tg === storage.goalTg && goal.ttg === storage.goalTtg){
                selectedValue = key;
            }
        });
 
        select.add(new Option('Custom', 'custom'));
        select.value = selectedValue;
    }

    for (const selector in FIELDS) {
        $(selector).addEventListener('input', e => {
            const n = Math.floor(Number(e.target.value));
            storage[FIELDS[selector]] = Number.isFinite(n) ? Math.max(0, n) : 0;
            constructSelect();
            saveToLocalStorage();
            render();
        });
    }
    $('#tg-speed').addEventListener('input', e => {
        storage.speed = Math.max(0, Number(e.target.value) || 0);
        saveToLocalStorage();
        renderCosts();
    });
    $('#tg-income-in').addEventListener('change', e => { storage.incomeIn = e.target.checked; saveToLocalStorage(); render(); });
    $('#tg-conv-done').addEventListener('change', e => { storage.convDone = e.target.checked; saveToLocalStorage(); render(); });
    $('#tg-reset').addEventListener('click', () => {
        try { localStorage.removeItem(STORE_KEY); } catch (e) { /* Storage blocked. */ }
        storage = defaults();
        fillInputs();
        render();
    });
    $('#ddlTgGoal').addEventListener('change', e => { 
        const selectedGoal = CONFIG.goals[e.target.selectedOptions[0].value];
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
