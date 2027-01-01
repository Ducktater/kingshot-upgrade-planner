// =====================================================================
//  KINGSHOT UPGRADE PLANNER - SETTINGS
//
//  Edit the numbers in this file, save it, then reload index.html.
//  You can also change every number on the page itself.
//  - "What I own", your levels and your lists on the page are saved in the
//    browser (localStorage). The page uses the saved values. The values
//    below are used only when nothing is saved.
//  - Upgrade costs and stats are in data.js.
//  - Changes to exchanges on the page are temporary.
//  Click "Reset to config.js" to delete the saved values and load this
//  file again.
// =====================================================================

const CONFIG = {

  // ---- What you own now ----------------------------------------------
  inventory: {
    //dragonEssence:  0,
    charmDesigns:   5,
    charmBooks:     74,
    artisanVisions: 678,
    threads:        3442,
    satin:          282000,
    warChantChests: 12,      // War Chant Custom Chests
    allianceTokens: 0,       // Alliance Championship Tokens
    relicCoins:     0,       // Swordland Relic Coins
    tidalStones:    0,       // Tidal Stones
    trialCrystals:  0,       // Trial Crystals
    winterWishes:   0,       // Winter Wishes
  },

  // ---- Temporary currencies: use up everything ---------------------------
  // Currencies that disappear soon. Every plan exchanges as much of them as
  // possible, also when the upgrades do not need it. The extra materials stay
  // in "Left over". Use this only for currencies that you exchange, not for
  // materials such as satin. savePriority below ignores these currencies.
  useUp: [
    'winterWishes',
  ],

  // ---- Which currencies to keep ------------------------------------------
  // Many plans can give the same upgrades. Then the calculator spends as
  // little as possible of the first currency in this list, then of the
  // second, and so on. Put the currency you value most at the top.
  savePriority: [
    'trialCrystals',
    'allianceTokens',
    //'dragonEssence',
    'warChantChests',
    'relicCoins',
    'tidalStones',
    'winterWishes',
  ],

  // ---- Goal of the plans --------------------------------------------------
  // 'strength': the strongest troops in battle. 'points': the most KvK points.
  goal: 'strength',

  // ---- What you have now ------------------------------------------------
  // You normally change this on the page. The page saves it in the browser.
  // These values are used only when nothing is saved.
  // gear:     level name from data.js. Stages: 'Gold T3 0★ + 2/5'.
  // infusion: Infusion level (0 = none).
  // charms:   the 3 charms of the piece, for example 'Level 8 + 1/5'.
  pieces: [
    { name: 'Infantry Coat',  type: 'infantry', art: 'infantry_gear_1', gear: 'Gold T3 0★', infusion: 0, charms: ['Level 9', 'Level 8', 'Level 8'] },
    { name: 'Infantry Pants', type: 'infantry', art: 'infantry_gear_2', gear: 'Gold T3 0★', infusion: 0, charms: ['Level 8', 'Level 8', 'Level 8'] },
    { name: 'Archer Ring',    type: 'archer',   art: 'archery_gear_1',  gear: 'Gold T3 0★', infusion: 0, charms: ['Level 8', 'Level 8', 'Level 8'] },
    { name: 'Archer Scepter', type: 'archer',   art: 'archery_gear_2',  gear: 'Gold T3 0★', infusion: 0, charms: ['Level 8', 'Level 8', 'Level 8'] },
    { name: 'Cavalry Crown',  type: 'cavalry',  art: 'cavalry_gear_1',  gear: 'Gold T3 0★', infusion: 0, charms: ['Level 6', 'Level 6', 'Level 6'] },
    { name: 'Cavalry Amulet', type: 'cavalry',  art: 'cavalry_gear_2',  gear: 'Gold T3 0★', infusion: 0, charms: ['Level 6', 'Level 6', 'Level 6'] },
  ],

  // Your total bonuses, in %, from "Bonus Details" in a battle report. The
  // page needs them for the strength (attack x lethality, defense x health).
  report: {
    infantry: { attack: 1429.4, defense: 1449.9, lethality: 1068.1, health: 1040.2 },
    cavalry:  { attack: 1418.9, defense: 1413.4, lethality: 1093.7, health: 909.8 },
    archer:   { attack: 1491.4, defense: 1461.9, lethality: 1316.6, health: 883.2 },
  },

  // How much each troop type counts for the strength, in %.
  importance: { infantry: 100, archer: 100, cavalry: 50 },

  // The highest Infusion level that the page may plan. The game opens levels
  // 1-50 first, and 10 more levels every 84 days (up to 100).
  maxInfusion: 50,

  // How the page picks upgrades: 'auto' (best order) or 'list' (your own list).
  gearMode: 'auto',
  charmMode: 'list',

  // Your own lists, in order. track: 'gear' or 'infusion' (then "to" is a number). piece: 0-5, charm: 0-2 (position in "pieces").
  gearList: [
    { piece: 0, track: 'gear', to: 'Gold T3 1★' },
    { piece: 1, track: 'gear', to: 'Gold T3 1★' },
    { piece: 2, track: 'gear', to: 'Gold T3 1★' },
    { piece: 3, track: 'gear', to: 'Gold T3 1★' },
    { piece: 0, track: 'gear', to: 'Gold T3 2★' },
    { piece: 1, track: 'gear', to: 'Gold T3 2★' },
    { piece: 2, track: 'gear', to: 'Gold T3 2★' },
    { piece: 3, track: 'gear', to: 'Gold T3 2★' },
    { piece: 0, track: 'gear', to: 'Gold T3 3★' },
    { piece: 1, track: 'gear', to: 'Gold T3 3★' },
  ],
  charmList: [
    { piece: 0, charm: 1, to: 'Level 9' },
    { piece: 0, charm: 2, to: 'Level 9' },
    { piece: 1, charm: 0, to: 'Level 9' },
    { piece: 1, charm: 1, to: 'Level 9' },
    { piece: 1, charm: 2, to: 'Level 9' },
    { piece: 0, charm: 0, to: 'Level 10' },
    { piece: 0, charm: 1, to: 'Level 10' },
    { piece: 0, charm: 2, to: 'Level 10' },
    { piece: 1, charm: 0, to: 'Level 10' },
    { piece: 1, charm: 1, to: 'Level 10' },
    { piece: 1, charm: 2, to: 'Level 10' },
  ],

  // ---- Exchanges ---------------------------------------------------------
  // from:     the item you give.
  // give:     how many "from" items one exchange takes.
  // to, get:  the item you get, and how many one exchange gives.
  //           For an exchange that gives more than one item, leave out
  //           "to" and write the items in get, for example:
  //           get: { artisanVisions: 1, threads: 4, satin: 400 }
  // maxGive:  the most "from" items you can put into this exchange in total.
  // maxTimes: the most times you can do this exchange.
  // No maxGive and no maxTimes: no limit (only what you own limits it).
  // You can add new exchanges. Each item name must also be in inventory.
  exchanges: {
    booksToDesigns:   { from: 'charmBooks',     to: 'charmDesigns',   give: 2,  get: 1,     maxGive: 1000 },
    visionsToThreads: { from: 'artisanVisions', to: 'threads',        give: 1,  get: 3,     maxGive: 500 },
    visionsToSatin:   { from: 'artisanVisions', to: 'satin',          give: 1,  get: 300,   maxGive: 500 },
    // The game has 2 rates for threads and satin to visions: first 5 cheap ones, then 50 normal ones.
    threadsToVisionsCheap: { from: 'threads',   to: 'artisanVisions', give: 5,  get: 1,     maxTimes: 5 },
    satinToVisionsCheap:   { from: 'satin',     to: 'artisanVisions', give: 500, get: 1,    maxTimes: 5 },
    threadsToVisions: { from: 'threads',        to: 'artisanVisions', give: 10, get: 1,     maxTimes: 50 },
    threadsToSatin:   { from: 'threads',        to: 'satin',          give: 1,  get: 50,    maxGive: 1000 },
    satinToVisions:   { from: 'satin',          to: 'artisanVisions', give: 1000, get: 1,   maxTimes: 50 },
    satinToThreads:   { from: 'satin',          to: 'threads',        give: 200, get: 1,    maxTimes: 500 },

    // essenceToVisions: { from: 'dragonEssence',  to: 'artisanVisions', give: 40, get: 20,    maxTimes: 100 },
    // essenceToThreads: { from: 'dragonEssence',  to: 'threads',        give: 40, get: 100,   maxTimes: 100 },
    // essenceToSatin:   { from: 'dragonEssence',  to: 'satin',          give: 40, get: 10000, maxTimes: 100 },
    // essenceToDesigns: { from: 'dragonEssence',  to: 'charmDesigns',   give: 80, get: 32,    maxTimes: 100 },
    // essenceToBooks:   { from: 'dragonEssence',  to: 'charmBooks',     give: 80, get: 32,    maxTimes: 100 },

    chestToVisions:   { from: 'warChantChests', to: 'artisanVisions', give: 1,  get: 6 },
    chestToDesigns:   { from: 'warChantChests', to: 'charmDesigns',   give: 1,  get: 4 },
    chestToBooks:     { from: 'warChantChests', to: 'charmBooks',     give: 1,  get: 4 },

    // harvestChestToVisions:   { from: 'harvestChests', to: 'artisanVisions', give: 1,  get: 5 },
    // harvestChestToVisions:   { from: 'harvestChests', to: 'threads', give: 1,  get: 25 },
    // harvestChestToVisions:   { from: 'harvestChests', to: 'satin', give: 1,  get: 2500 },
    // harvestChestToDesigns:   { from: 'harvestChests', to: 'charmDesigns',   give: 1,  get: 4 },
    // harvestChestToBooks:     { from: 'harvestChests', to: 'charmBooks',     give: 1,  get: 4 },

    winterWishesToVisions:   { from: 'winterWishes', to: 'artisanVisions', give: 11,  get: 1, maxTimes: 1800 },
    winterWishesToBundle:    { from: 'winterWishes', give: 28, get: { artisanVisions: 1, threads: 4, satin: 400 }, maxTimes: 720 },
    winterWishesToDesigns:   { from: 'winterWishes', to: 'charmDesigns',   give: 12,  get: 1 },
    winterWishesToBooks:     { from: 'winterWishes', to: 'charmBooks',     give: 12,  get: 1 },

    tokensToSatin:    { from: 'allianceTokens', to: 'satin',          give: 1,   get: 1, maxTimes: 10000 },
    tokensToThreads:  { from: 'allianceTokens', to: 'threads',        give: 100, get: 1, maxTimes: 100 },
    tokensToVisions:  { from: 'allianceTokens', to: 'artisanVisions', give: 500, get: 1, maxTimes: 5 },

    coinsToSatin:     { from: 'relicCoins',     to: 'satin',          give: 1,   get: 1, maxTimes: 5000 },
    coinsToThreads:   { from: 'relicCoins',     to: 'threads',        give: 100, get: 1, maxTimes: 50 },
    coinsToVisions:   { from: 'relicCoins',     to: 'artisanVisions', give: 500, get: 1, maxTimes: 30 },
    coinsToDesigns:   { from: 'relicCoins',     to: 'charmDesigns',   give: 500, get: 1, maxTimes: 50 },
    coinsToBooks:     { from: 'relicCoins',     to: 'charmBooks',     give: 500, get: 1, maxTimes: 25 },

    stonesToSatin:    { from: 'tidalStones',    to: 'satin',          give: 1,   get: 1, maxTimes: 2500 },
    stonesToThreads:  { from: 'tidalStones',    to: 'threads',        give: 100, get: 1, maxTimes: 25 },
    stonesToVisions:  { from: 'tidalStones',    to: 'artisanVisions', give: 500, get: 1, maxTimes: 15 },
    stonesToDesigns:  { from: 'tidalStones',    to: 'charmDesigns',   give: 500, get: 1, maxTimes: 20 },
    stonesToBooks:    { from: 'tidalStones',    to: 'charmBooks',     give: 500, get: 1, maxTimes: 10 },

    crystalsToDesigns:{ from: 'trialCrystals',  to: 'charmDesigns',   give: 250, get: 1, maxTimes: 40 },
    crystalsToBooks:  { from: 'trialCrystals',  to: 'charmBooks',     give: 250, get: 1, maxTimes: 40 },
    crystalsToBundle: { from: 'trialCrystals',  give: 500, get: { artisanVisions: 1, threads: 4, satin: 400 }, maxTimes: 20 },
  },

  // upgrades: the TG level that each building must reach, starting from TG8.
  // The page uses it for the resources and the build time (costs in data.js).
  goals: {
    tg9:            { tg: 1260, ttg: 180, description: 'TG9',
      upgrades: { townCenter: 9 } },
    tg9withTroops:  { tg: 2961, ttg: 417, description: 'TG9 with troops',
      upgrades: { townCenter: 9, barracks: 9, range: 9, stable: 9 } },
    tg10:           { tg: 4851, ttg: 880, description: 'TG10',
      upgrades: { townCenter: 10, embassy: 9, barracks: 9, range: 9, stable: 9 } },
    tg10Inf:        { tg: 5557, ttg: 1067, description: 'TG10 + inf',
      upgrades: { townCenter: 10, embassy: 9, barracks: 10, range: 9, stable: 9 } },
    tg10InfArch:    { tg: 6263, ttg: 1254, description: 'TG10 + inf and archers',
      upgrades: { townCenter: 10, embassy: 9, barracks: 10, range: 10, stable: 9 } },
    tg10withTroops: { tg: 6969, ttg: 1441, description: 'TG 10 with all troops',
      upgrades: { townCenter: 10, embassy: 9, barracks: 10, range: 10, stable: 10 } },
    complete:       { tg: 9767, ttg: 2050, description: 'TG 10 everything',
      upgrades: { townCenter: 10, embassy: 10, barracks: 10, range: 10, stable: 10, infirmary: 10, commandCenter: 10, warAcademy: 10 } },
  },

  // ---- TG → TTG planner (second tab) ---------------------------------------
  // The values on the page are saved in the browser. The values below are
  // used only when nothing is saved, or after "Reset to config.js" on that tab.
  tgPlanner: {
    owned:       { tg: 0, ttg: 0 },      // What you own now.
    constructionSpeed: 0,                // Your construction speed boost, in %, without the bonuses below.

    // Temporary construction bonuses. Each one has a checkbox on the page.
    // speed:   % that is added to the construction speed boost.
    // timeCut: % that is cut from the build time, after the speed.
    // Minister: 10, or 15 under a High King.
    // Pet: 5, 7, 9, 12 or 15, for skill level 1 to 5.
    constructionBonuses: [
      { id: 'kingdom',    name: 'Kingdom (Groundworks)',     speed: 10 },
      { id: 'minister',   name: 'Minister (Chief Minister)', speed: 10 },
      { id: 'pet',        name: 'Pet (Gray Wolf)',           speed: 15 },
      { id: 'doubleTime', name: 'Double Time',               timeCut: 20 },
    ],
    dailyIncome: 45,                     // TG you get each day.
    goal:        { tg: 6969, ttg: 1441 },

    // The conversion tiers. The tier count resets every Monday at 00:00.
    // count:   how many conversions this tier has each week.
    // cost:    TG for one conversion.
    // rewards: [TTG you get, chance]. The chances of a tier must add up to 1.
    tiers: [
      { count: 20, cost: 20, rewards: [[1, 0.65], [2, 0.25], [3, 0.10]] },
      { count: 20, cost: 50, rewards: [[2, 0.85], [3, 0.15]] },
      { count: 20, cost: 100, rewards: [[3, 0.85], [4, 0.125], [5, 0.02], [6, 0.005]] },
      { count: 20, cost: 130, rewards: [[3, 0.75], [4, 0.15], [5, 0.05], [6, 0.03], [7, 0.01], [8, 0.005], [9, 0.005]] },
    ],

    // The first conversion of each day costs this much less (0.5 = 50% off).
    firstOfDayDiscount: 0.5,

    // Conversions per day for each strategy.
    // extraAboveGoal: true = when TG has reached the TG goal, do extra
    //   conversions each day while TG stays at or above the goal. From then
    //   on, no conversion (planned or extra) may take TG below the goal.
    strategies: [
      { id: 'A', name: 'Strategy A', monday: 1,  otherDays: 1, extraAboveGoal: true },
      { id: 'B', name: 'Strategy B', monday: 14, otherDays: 1, extraAboveGoal: true },
      { id: 'C', name: 'Strategy C', monday: 20, otherDays: 1, extraAboveGoal: true },
      { id: 'D', name: 'Strategy D', monday: 34, otherDays: 1, extraAboveGoal: true },
    ],
  },

  // ---- Troop training (third tab) ------------------------------------------
  // The values on the page are saved in the browser. The values below are
  // used only when nothing is saved, or after "Reset to config.js" on that tab.
  troopTraining: {
    t10:           { infantry: 0, cavalry: 0, archer: 0 },   // T10 troops you have.
    trainingLevel: { infantry: 0, cavalry: 0, archer: 0 },   // Truegold Infantry/Cavalry/Archer Training, 0-10.
    buildingLevel: { infantry: 8, cavalry: 8, archer: 8 },   // TG level of the Barracks, Stable and Range, 5-10.
    trainingSpeed: 0,                                        // Your training speed, in %, without the boosts below.
    troopSpeedups:   { days: 0, hours: 0, minutes: 0 },
    generalSpeedups: { days: 0, hours: 0, minutes: 0 },

    // The boosts with a checkbox. speed: % that is added to the training speed.
    // Noble Advisor: 50, or 75 under a High King.
    boosts: [
      { id: 'king',        name: 'King boost (Mobilize)',             speed: 30 },
      { id: 'appointment', name: 'Appointment boost (Noble Advisor)', speed: 50 },
    ],
  },
};

CONFIG.tgPlanner.goal = CONFIG.goals.tg10;