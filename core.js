// Логика без интерфейса: даты, «выполнено ли», серии, XP, уровни, ачивки.
// Всё считается из журнала state.log, поэтому снятая галочка честно убирает XP.

// ---------- Даты (ключ дня — строка "2026-11-27") ----------
function dateKey(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function parseKey(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(k, n) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
function dow(k) { return parseKey(k).getDay(); }            // 0 = Вс ... 6 = Сб
function weekStart(k) { return addDays(k, -((dow(k) + 6) % 7)); } // неделя с понедельника
function todayKey() { return dateKey(new Date()); }

function toMin(t, overnight) {
  const [h, m] = t.split(":").map(Number);
  let v = h * 60 + m;
  if (overnight && v < 720) v += 1440; // 00:30 после полуночи = 24:30 этого вечера
  return v;
}

// ---------- Привычка в конкретный день ----------
function getVal(state, k, id) {
  const day = state.log[k];
  return day ? day[id] : undefined;
}

function applicable(h, k) {
  if (h.type === "time") return !!(h.targets && h.targets[dow(k)]);
  return !h.days || h.days.includes(dow(k));
}

function isDone(h, v, k) {
  if (v == null) return false;
  switch (h.type) {
    case "check": return v === true;
    case "number": return typeof v === "number" && v >= h.target;
    case "time": {
      const t = h.targets && h.targets[dow(k)];
      if (!t || typeof v !== "string") return false;
      return toMin(v, h.overnight) <= toMin(t, h.overnight);
    }
    case "macros": {
      const m = h.macros;
      return v.kcal > 0 && v.kcal >= m.kcal * 0.85 && v.kcal <= m.kcal * 1.05 && (v.protein || 0) >= m.protein * 0.9;
    }
    case "workout": return !!(v && v.kind);
  }
  return false;
}

function doneOn(state, h, k) { return isDone(h, getVal(state, k, h.id), k); }

function weekCount(state, h, wk) {
  let n = 0;
  for (let i = 0; i < 7; i++) if (doneOn(state, h, addDays(wk, i))) n++;
  return n;
}

// Дневной прогресс: только ежедневные привычки, которые нужны в этот день
function dayStats(state, k) {
  let total = 0, done = 0;
  for (const h of state.habits) {
    if (h.weekly || !applicable(h, k)) continue;
    total++;
    if (doneOn(state, h, k)) done++;
  }
  return { total, done };
}
function isPerfect(state, k) {
  const s = dayStats(state, k);
  return s.total > 0 && s.done === s.total;
}

function firstKey(state) {
  const keys = Object.keys(state.log).sort();
  return keys.length ? keys[0] : todayKey();
}

// ---------- Серии ----------
function streakDaily(state, h, today) {
  let k = today;
  if (applicable(h, k) && !doneOn(state, h, k)) k = addDays(k, -1); // сегодня ещё не вечер — не обрываем
  const first = firstKey(state);
  let n = 0;
  while (k >= first) {
    if (applicable(h, k)) {
      if (doneOn(state, h, k)) n++;
      else break;
    }
    k = addDays(k, -1);
  }
  return n;
}
function bestStreakDaily(state, h, today) {
  let best = 0, cur = 0;
  for (let k = firstKey(state); k <= today; k = addDays(k, 1)) {
    if (!applicable(h, k)) continue;
    if (doneOn(state, h, k)) { cur++; best = Math.max(best, cur); }
    else if (k !== today) cur = 0;
  }
  return best;
}
function streakWeekly(state, h, today) {
  let wk = weekStart(today);
  if (weekCount(state, h, wk) < h.weekly) wk = addDays(wk, -7);
  const first = weekStart(firstKey(state));
  let n = 0;
  while (wk >= first && weekCount(state, h, wk) >= h.weekly) { n++; wk = addDays(wk, -7); }
  return n;
}

// ---------- XP и уровни ----------
const XP_HABIT = 10, XP_PERFECT = 50, XP_WEEKLY = 100;

function computeXP(state) {
  let xp = 0;
  const weeks = new Set();
  for (const k of Object.keys(state.log)) {
    weeks.add(weekStart(k));
    for (const h of state.habits) {
      if (!h.weekly && !applicable(h, k)) continue;
      if (doneOn(state, h, k)) xp += XP_HABIT;
    }
    if (isPerfect(state, k)) xp += XP_PERFECT;
  }
  for (const wk of weeks) {
    for (const h of state.habits) if (h.weekly && weekCount(state, h, wk) >= h.weekly) xp += XP_WEEKLY;
  }
  return xp;
}

const TITLES = [
  [1, "Новобранец"], [2, "Оруженосец"], [3, "Странник"], [4, "Следопыт"], [5, "Страж"],
  [6, "Рыцарь"], [7, "Охотник на чудовищ"], [8, "Мастер клинка"], [9, "Магистр"],
  [10, "Хранитель"], [12, "Архимаг"], [15, "Легенда"], [20, "Бессмертный"],
];
function xpNeed(level) { return 50 * level * (level - 1); } // 2 → 100, 3 → 300, 5 → 1000, 10 → 4500
function levelOf(xp) {
  let level = 1;
  while (xp >= xpNeed(level + 1)) level++;
  let title = TITLES[0][1];
  for (const [l, t] of TITLES) if (level >= l) title = t;
  return { level, title, cur: xp - xpNeed(level), span: xpNeed(level + 1) - xpNeed(level) };
}

// ---------- Тренировки: рекорды ----------
function workoutEntries(state, h) {
  return Object.keys(state.log).sort()
    .map((k) => ({ k, v: getVal(state, k, h.id) }))
    .filter((e) => e.v && e.v.kind);
}
function exerciseKey(name) { return name.trim().toLowerCase(); }
function countPRs(state) {
  const h = state.habits.find((x) => x.type === "workout");
  if (!h) return 0;
  const best = {};
  let prs = 0;
  for (const e of workoutEntries(state, h)) {
    for (const ex of e.v.exercises || []) {
      const key = exerciseKey(ex.name || "");
      const w = Number(ex.weight) || 0;
      if (!key || !w) continue;
      if (best[key] != null && w > best[key]) prs++;
      if (best[key] == null || w > best[key]) best[key] = w;
    }
  }
  return prs;
}

// ---------- Ачивки ----------
function aggregate(state, today) {
  const byId = (id) => state.habits.find((h) => h.id === id);
  const sum = (id) => {
    let s = 0;
    for (const k of Object.keys(state.log)) { const v = getVal(state, k, id); if (typeof v === "number") s += v; }
    return s;
  };
  const doneCount = (id) => {
    const h = byId(id);
    if (!h) return 0;
    return Object.keys(state.log).filter((k) => doneOn(state, h, k)).length;
  };
  const best = (id) => { const h = byId(id); return h && !h.weekly ? bestStreakDaily(state, h, today) : 0; };
  const weeksMet = (id) => {
    const h = byId(id);
    if (!h || !h.weekly) return 0;
    const weeks = new Set(Object.keys(state.log).map(weekStart));
    return [...weeks].filter((wk) => weekCount(state, h, wk) >= h.weekly).length;
  };

  let totalDone = 0, perfect = 0;
  for (const k of Object.keys(state.log)) {
    for (const h of state.habits) if ((h.weekly || applicable(h, k)) && doneOn(state, h, k)) totalDone++;
    if (isPerfect(state, k)) perfect++;
  }
  let bestAny = 0;
  for (const h of state.habits) if (!h.weekly) bestAny = Math.max(bestAny, bestStreakDaily(state, h, today));
  const wh = state.habits.find((h) => h.type === "workout");

  return {
    totalDone, perfect, bestAny,
    steps: best("steps"), water: sum("water"), reading: sum("reading") / 60,
    wake: doneCount("wake"), english: best("english"), python: weeksMet("python"),
    workouts: wh ? workoutEntries(state, wh).length : 0,
    prs: countPRs(state), level: levelOf(computeXP(state)).level,
  };
}

const ACHIEVEMENTS = [
  { id: "first", icon: "👣", name: "Первый шаг", desc: "Первая отметка", get: (a) => [a.totalDone, 1] },
  { id: "perfect1", icon: "⭐", name: "Идеальный день", desc: "Все привычки дня выполнены", get: (a) => [a.perfect, 1] },
  { id: "perfect7", icon: "🌟", name: "Семь звёзд", desc: "7 идеальных дней", get: (a) => [a.perfect, 7] },
  { id: "perfect30", icon: "👑", name: "Король дисциплины", desc: "30 идеальных дней", get: (a) => [a.perfect, 30] },
  { id: "streak7", icon: "🔥", name: "В ритме", desc: "Серия 7 дней по любой привычке", get: (a) => [a.bestAny, 7] },
  { id: "streak30", icon: "⚔️", name: "Железная воля", desc: "Серия 30 дней", get: (a) => [a.bestAny, 30] },
  { id: "streak100", icon: "🐉", name: "Победитель дракона", desc: "Серия 100 дней", get: (a) => [a.bestAny, 100] },
  { id: "steps7", icon: "🥾", name: "Ходок", desc: "10 000 шагов 7 дней подряд", get: (a) => [a.steps, 7] },
  { id: "steps30", icon: "🗺️", name: "Путь до Мордора", desc: "10 000 шагов 30 дней подряд", get: (a) => [a.steps, 30] },
  { id: "water100", icon: "🌊", name: "Водная стихия", desc: "Выпито 100 литров", get: (a) => [a.water, 100] },
  { id: "work10", icon: "🛡️", name: "Закалка", desc: "10 тренировок", get: (a) => [a.workouts, 10] },
  { id: "work50", icon: "⚒️", name: "Кузница", desc: "50 тренировок", get: (a) => [a.workouts, 50] },
  { id: "work100", icon: "🏰", name: "Стальной", desc: "100 тренировок", get: (a) => [a.workouts, 100] },
  { id: "pr1", icon: "📈", name: "Новый рекорд", desc: "Побит личный рекорд веса", get: (a) => [a.prs, 1] },
  { id: "pr10", icon: "🏆", name: "Рекордсмен", desc: "10 личных рекордов", get: (a) => [a.prs, 10] },
  { id: "wake20", icon: "🐦", name: "Ранняя пташка", desc: "20 подъёмов вовремя", get: (a) => [a.wake, 20] },
  { id: "read30", icon: "📚", name: "Книжный червь", desc: "30 часов чтения", get: (a) => [a.reading, 30] },
  { id: "python4", icon: "🐍", name: "Заклинатель змей", desc: "4 недели с целью по Python", get: (a) => [a.python, 4] },
  { id: "english30", icon: "🌍", name: "Polyglot", desc: "Английский 30 дней подряд", get: (a) => [a.english, 30] },
  { id: "level5", icon: "🗡️", name: "Страж", desc: "Достигнут 5 уровень", get: (a) => [a.level, 5] },
  { id: "level10", icon: "🔮", name: "Хранитель", desc: "Достигнут 10 уровень", get: (a) => [a.level, 10] },
];

function computeAchievements(state, today) {
  const a = aggregate(state, today);
  return ACHIEVEMENTS.map((x) => {
    const [cur, target] = x.get(a);
    return { ...x, cur: Math.min(cur, target), target, done: cur >= target };
  });
}

if (typeof module !== "undefined") {
  module.exports = { dateKey, addDays, weekStart, applicable, isDone, dayStats, streakDaily, bestStreakDaily,
    streakWeekly, computeXP, levelOf, computeAchievements, countPRs, weekCount };
}
