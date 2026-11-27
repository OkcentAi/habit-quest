// Интерфейс трекера. Логика — в core.js, стартовые привычки — в defaults.js.
const KEY = "habit-tracker-v1";
const DOW = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const DOW_ORDER = [1, 2, 3, 4, 5, 6, 0]; // показываем неделю с понедельника

let state = loadState();
let view = "today";
let curDay = todayKey();
let statHabitId = null;
let statExercise = null;
let sheet = null; // открытая шторка: { render, save }

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.habits) && s.log && typeof s.log === "object") return withDefaults(s);
  } catch (e) {}
  return withDefaults({ habits: JSON.parse(JSON.stringify(DEFAULT_HABITS)), log: {} });
}
// Новые разделы данных: планы тренировок, вес/замеры, профиль
function withDefaults(s) {
  s.plans = s.plans || {};
  s.body = s.body || {};
  s.profile = s.profile || {};
  if (!s.programs && typeof PROGRAM !== "undefined") s.programs = PROGRAM.map(programFromTemplate);
  return s;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
}

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (n) => Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
const num = (s) => { const v = parseFloat(String(s).replace(",", ".")); return isNaN(v) ? null : v; };
const habit = (id) => state.habits.find((h) => h.id === id);

// ---------- Запись значений + уведомления об ачивках ----------
function snapshot() {
  const xp = computeXP(state);
  return { level: levelOf(xp).level, ach: computeAchievements(state, todayKey()).filter((a) => a.done).map((a) => a.id) };
}
function commit(change) {
  const before = snapshot();
  change();
  save();
  const after = snapshot();
  const fresh = after.ach.filter((id) => !before.ach.includes(id));
  const msgs = fresh.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id); return `${a.icon} Ачивка: ${a.name}`; });
  if (after.level > before.level) msgs.unshift(`⚔️ Новый уровень ${after.level}: ${levelOf(computeXP(state)).title}!`);
  if (msgs.length) toast(msgs.join("<br>"));
  render();
}
function setVal(k, id, v) {
  if (v == null || v === "" || (typeof v === "number" && isNaN(v))) {
    if (state.log[k]) {
      delete state.log[k][id];
      if (!Object.keys(state.log[k]).length) delete state.log[k];
    }
  } else {
    if (!state.log[k]) state.log[k] = {};
    state.log[k][id] = v;
  }
}
function toast(html) {
  const t = $("#toast");
  t.innerHTML = html;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3500);
}

// ---------- Общий каркас ----------
function render() {
  const xp = computeXP(state);
  const L = levelOf(xp);
  const pct = Math.round((L.cur / L.span) * 100);
  $("#app").innerHTML = `
    <header class="hero">
      <div class="lvl"><span class="badge">${L.level}</span><div class="grow"><b>${esc(L.title)}</b><small>${fmt(xp)} XP · до уровня ${L.level + 1}: ${fmt(L.span - L.cur)}</small></div>
        <button class="icon s" data-act="view" data-v="ach" aria-label="Ачивки">🏆</button>
        <button class="icon s" data-act="view" data-v="habits" aria-label="Настройка привычек">⚙️</button></div>
      <div class="xpbar"><i style="width:${pct}%"></i></div>
    </header>
    <main>${({ today: todayView, train: trainView, body: bodyView, stats: statsView, ach: achView, habits: habitsView })[view]()}</main>
    <nav class="tabs">
      ${[["today", "📅", "Сегодня"], ["train", "🏋️", "Тренировки"], ["body", "⚖️", "Тело"], ["stats", "📈", "Статистика"]]
        .map(([id, ic, t]) => `<button data-act="view" data-v="${id}" class="${view === id ? "on" : ""}"><span>${ic}</span>${t}</button>`).join("")}
    </nav>`;
}

// ---------- Сегодня ----------
function todayView() {
  const k = curDay, today = todayKey();
  const label = k === today ? "Сегодня" : k === addDays(today, -1) ? "Вчера" : "";
  const dateStr = parseKey(k).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  const ds = dayStats(state, k);
  const pct = ds.total ? Math.round((ds.done / ds.total) * 100) : 0;
  const list = state.habits.filter((h) => h.weekly ? (!h.days || h.days.includes(dow(k))) : applicable(h, k));

  return `
    <div class="daynav">
      <button class="icon" data-act="day" data-n="-1" aria-label="Предыдущий день">‹</button>
      <div class="center"><b>${label || dateStr}</b>${label ? `<small>${dateStr}</small>` : ""}</div>
      <button class="icon" data-act="day" data-n="1" ${k >= today ? "disabled" : ""} aria-label="Следующий день">›</button>
    </div>
    <div class="ring card">
      <div class="ringval" style="--p:${pct}"><span>${pct}%</span></div>
      <div><b>${ds.done} из ${ds.total}</b> ежедневных привычек<br><small class="muted">${pct === 100 ? "⭐ Идеальный день! +50 XP" : "Отмечай по ходу дня"}</small></div>
    </div>
    <div class="list">${list.map((h) => card(h, k)).join("")}</div>`;
}

function subline(h, k) {
  const today = todayKey();
  if (h.weekly) {
    const n = weekCount(state, h, weekStart(k));
    return `${n} из ${h.weekly} на неделе${n >= h.weekly ? " ✅" : ""}`;
  }
  const s = streakDaily(state, h, k <= today ? k : today);
  return s ? `🔥 ${s} ${plural(s, "день", "дня", "дней")} подряд` : "";
}
function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

function card(h, k) {
  const v = getVal(state, k, h.id);
  const done = isDone(h, v, k);
  const sub = subline(h, k);
  let body = "", side = "";

  if (h.type === "check") {
    side = `<button class="chk ${done ? "on" : ""}" data-act="toggle" data-id="${h.id}" aria-label="Отметить">${done ? "✓" : ""}</button>`;
  } else if (h.type === "number") {
    const cur = typeof v === "number" ? v : 0;
    const p = Math.min(100, Math.round((cur / h.target) * 100));
    body = `<div class="prog"><i style="width:${p}%"></i></div><small>${fmt(cur)} / ${fmt(h.target)} ${esc(h.unit || "")}</small>`;
    side = (h.quick || []).slice(0, 2).map((q) => `<button class="mini" data-act="add" data-id="${h.id}" data-n="${q}">+${fmt(q)}</button>`).join("");
  } else if (h.type === "time") {
    const t = h.targets[dow(k)];
    body = `<small>${v ? `в ${v}` : "не отмечено"} · цель до ${t}</small>`;
    side = `<span class="pill ${done ? "ok" : v ? "bad" : ""}">${v || "—"}</span>`;
  } else if (h.type === "macros") {
    const m = h.macros, c = v || {};
    const p = Math.min(100, Math.round(((c.kcal || 0) / m.kcal) * 100));
    body = `<div class="prog"><i style="width:${p}%"></i></div>
      <small>${fmt(c.kcal || 0)} / ${fmt(m.kcal)} ккал · Б ${fmt(c.protein || 0)} Ж ${fmt(c.fat || 0)} У ${fmt(c.carbs || 0)}</small>`;
  } else if (h.type === "workout") {
    const kind = v && WORKOUT_KINDS.find((x) => x.id === v.kind);
    const plan = state.plans[k];
    body = `<small>${kind ? `${kind.label}${v.exercises && v.exercises.length ? ` · ${v.exercises.length} упр.` : ""}${v.minutes ? ` · ${v.minutes} мин` : ""}`
      : plan ? `📋 по плану: ${kindLabel(plan.kind)}${plan.exercises && plan.exercises.length ? ` · ${plan.exercises.length} упр.` : ""}` : "не было"}</small>`;
  }

  const open = `data-act="${h.type === "check" ? "toggle" : "open"}" data-id="${h.id}"`;
  return `<div class="card habit ${done ? "done" : ""}">
    <div class="hmain" ${open}>
      <span class="emoji">${esc(h.emoji)}</span>
      <div class="htext"><b>${esc(h.name)}</b>${sub ? `<small class="muted">${sub}</small>` : ""}${body}</div>
    </div>
    <div class="hside">${side}${h.type !== "check" && done ? `<span class="tick">✓</span>` : ""}</div>
  </div>`;
}

// ---------- Шторки ввода ----------
function openSheet(title, html, onSave, onClear, saveLabel) {
  sheet = { onSave, onClear };
  $("#sheet").innerHTML = `<div class="backdrop" data-act="close"></div>
    <div class="panel"><h3>${title}</h3>${html}
      <div class="row">
        ${onClear ? `<button class="btn ghost" data-act="clear">Сбросить</button>` : ""}
        <button class="btn" data-act="save">${saveLabel || "Сохранить"}</button>
      </div>
    </div>`;
  $("#sheet").classList.add("show");
  const first = $("#f-num");
  if (first) setTimeout(() => first.focus(), 50);
}
function closeSheet() { sheet = null; $("#sheet").classList.remove("show"); $("#sheet").innerHTML = ""; }

function openHabit(h, k) {
  const v = getVal(state, k, h.id);
  const clear = () => commit(() => setVal(k, h.id, null));
  if (h.type === "number") {
    openSheet(`${h.emoji} ${esc(h.name)}`, `
      <label>Сколько (${esc(h.unit || "")}), цель ${fmt(h.target)}
        <input id="f-num" type="text" inputmode="decimal" value="${typeof v === "number" ? v : ""}" placeholder="0"></label>
      <div class="chips">${(h.quick || []).map((q) => `<button class="chip" data-act="plus" data-n="${q}">+${fmt(q)}</button>`).join("")}</div>`,
      () => commit(() => setVal(k, h.id, num($("#f-num").value))), clear);
  } else if (h.type === "time") {
    openSheet(`${h.emoji} ${esc(h.name)}`, `
      <label>Во сколько? Цель — до ${h.targets[dow(k)]}
        <input id="f-time" type="time" value="${v || ""}"></label>
      <div class="chips"><button class="chip" data-act="now">Сейчас</button></div>`,
      () => commit(() => setVal(k, h.id, $("#f-time").value || null)), clear);
  } else if (h.type === "macros") {
    const m = h.macros, c = v || {};
    const f = (id, label, val, goal) => `<label>${label} <small class="muted">цель ${fmt(goal)}</small>
      <input id="f-${id}" type="text" inputmode="decimal" value="${val != null ? val : ""}" placeholder="0"></label>`;
    openSheet(`${h.emoji} Итого за день`, `<div class="grid2">
      ${f("kcal", "Калории", c.kcal, m.kcal)}${f("protein", "Белки, г", c.protein, m.protein)}
      ${f("fat", "Жиры, г", c.fat, m.fat)}${f("carbs", "Углеводы, г", c.carbs, m.carbs)}</div>
      <p class="muted small">Засчитывается: калории 85–105% от цели и белок от 90%.</p>`,
      () => commit(() => {
        const r = { kcal: num($("#f-kcal").value) || 0, protein: num($("#f-protein").value) || 0,
          fat: num($("#f-fat").value) || 0, carbs: num($("#f-carbs").value) || 0 };
        setVal(k, h.id, r.kcal || r.protein || r.fat || r.carbs ? r : null);
      }), clear);
  } else if (h.type === "workout") {
    openWorkout(h, k, v);
  }
}

function exerciseNames() {
  const h = state.habits.find((x) => x.type === "workout");
  const names = new Set();
  if (h) for (const e of workoutEntries(state, h)) for (const ex of e.v.exercises || []) if (ex.name) names.add(ex.name.trim());
  return [...names].sort();
}
function exRow(ex = {}) {
  return `<div class="exrow">
    <input class="ex-name" list="exnames" placeholder="Упражнение" value="${esc(ex.name || "")}">
    <input class="ex-sets" inputmode="numeric" placeholder="подх." value="${ex.sets || ""}">
    <input class="ex-reps" inputmode="numeric" placeholder="повт." value="${ex.reps || ""}">
    <input class="ex-weight" inputmode="decimal" placeholder="кг" value="${ex.weight || ""}">
    <button class="exdel" data-act="delex" aria-label="Удалить упражнение">✕</button>
  </div>`;
}
// ---------- Статистика ----------
function statsView() {
  const today = todayKey();
  const xp = computeXP(state);
  const a = aggregate(state, today);
  if (!statHabitId || !habit(statHabitId)) statHabitId = state.habits[0] && state.habits[0].id;
  const h = habit(statHabitId);

  return `
    <div class="stats4">
      <div class="card stat"><b>${fmt(xp)}</b><small>XP всего</small></div>
      <div class="card stat"><b>${a.perfect}</b><small>идеальных дней</small></div>
      <div class="card stat"><b>${a.totalDone}</b><small>отметок</small></div>
      <div class="card stat"><b>${a.bestAny}</b><small>лучшая серия</small></div>
    </div>
    <h2>Последние 12 недель</h2>
    <div class="card">${heatmap(today)}</div>
    <h2>По привычке</h2>
    <select class="select" data-act="stat-habit">${state.habits.map((x) =>
      `<option value="${x.id}" ${x.id === statHabitId ? "selected" : ""}>${esc(x.emoji)} ${esc(x.name)}</option>`).join("")}</select>
    ${h ? habitStats(h, today) : ""}`;
}

function heatmap(today) {
  const start = addDays(weekStart(today), -77);
  let cells = "";
  for (let i = 0; i < 84; i++) {
    const k = addDays(start, i);
    if (k > today) { cells += `<i class="hm none"></i>`; continue; }
    const s = dayStats(state, k);
    const lvl = !s.total || !state.log[k] ? 0 : Math.ceil((s.done / s.total) * 4);
    cells += `<i class="hm l${lvl}" title="${k}: ${s.done}/${s.total}"></i>`;
  }
  return `<div class="heat">${cells}</div>
    <div class="legend muted small">меньше <i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i> больше</div>`;
}

function last(n, today) { const r = []; for (let i = n - 1; i >= 0; i--) r.push(addDays(today, -i)); return r; }

function habitStats(h, today) {
  const days = last(30, today);
  let head = "";
  if (h.weekly) {
    const weeks = []; for (let i = 7; i >= 0; i--) weeks.push(addDays(weekStart(today), -7 * i));
    const counts = weeks.map((wk) => weekCount(state, h, wk));
    const met = counts.filter((c) => c >= h.weekly).length;
    head = `<div class="stats4">
      <div class="card stat"><b>${counts[counts.length - 1]}/${h.weekly}</b><small>эта неделя</small></div>
      <div class="card stat"><b>${streakWeekly(state, h, today)}</b><small>недель подряд с целью</small></div>
      <div class="card stat"><b>${met}/8</b><small>недель с целью</small></div></div>
      <div class="card"><p class="small muted">Раз в неделю, последние 8 недель</p>
      ${bars(counts.map((c, i) => ({ v: c, label: parseKey(weeks[i]).getDate() + "." + (parseKey(weeks[i]).getMonth() + 1) })), h.weekly)}</div>`;
  } else {
    const app = days.filter((k) => applicable(h, k));
    const done = app.filter((k) => doneOn(state, h, k)).length;
    head = `<div class="stats4">
      <div class="card stat"><b>${app.length ? Math.round((done / app.length) * 100) : 0}%</b><small>за 30 дней</small></div>
      <div class="card stat"><b>${streakDaily(state, h, today)}</b><small>серия сейчас</small></div>
      <div class="card stat"><b>${bestStreakDaily(state, h, today)}</b><small>лучшая серия</small></div></div>`;
  }

  if (h.type === "number") {
    const vals = days.map((k) => ({ v: getVal(state, k, h.id) || 0, label: parseKey(k).getDate() }));
    const filled = vals.filter((x) => x.v);
    const avg = filled.length ? filled.reduce((s, x) => s + x.v, 0) / filled.length : 0;
    return head + `<div class="card"><p class="small muted">30 дней · в среднем ${fmt(Math.round(avg * 100) / 100)} ${esc(h.unit || "")} · линия — цель</p>${bars(vals, h.target)}</div>`;
  }
  if (h.type === "time") {
    const pts = days.map((k) => { const v = getVal(state, k, h.id); return { label: parseKey(k).getDate(), v: v ? toMin(v, h.overnight) : null }; });
    return head + `<div class="card"><p class="small muted">Время по дням, 30 дней · ниже — раньше</p>${line(pts, (m) => {
      const mm = ((m % 1440) + 1440) % 1440; return String(Math.floor(mm / 60)).padStart(2, "0") + ":" + String(mm % 60).padStart(2, "0");
    })}</div>`;
  }
  if (h.type === "macros") {
    const vals = days.map((k) => ({ v: (getVal(state, k, h.id) || {}).kcal || 0, label: parseKey(k).getDate() }));
    const f = days.map((k) => getVal(state, k, h.id)).filter((x) => x && x.kcal);
    const avg = (key) => f.length ? Math.round(f.reduce((s, x) => s + (x[key] || 0), 0) / f.length) : 0;
    return head + `<div class="card"><p class="small muted">Калории, 30 дней · линия — цель ${fmt(h.macros.kcal)}</p>${bars(vals, h.macros.kcal)}
      <p class="small">В среднем: <b>${fmt(avg("kcal"))}</b> ккал · Б ${avg("protein")} · Ж ${avg("fat")} · У ${avg("carbs")}</p></div>`;
  }
  if (h.type === "workout") return head + workoutStats(h);
  return head + `<div class="card"><p class="small muted">30 дней</p><div class="strip">${days.map((k) =>
    `<i class="${!applicable(h, k) ? "na" : doneOn(state, h, k) ? "yes" : "no"}" title="${k}"></i>`).join("")}</div></div>`;
}

function workoutStats(h) {
  const entries = workoutEntries(state, h);
  const kinds = {};
  for (const e of entries) kinds[e.v.kind] = (kinds[e.v.kind] || 0) + 1;
  const names = exerciseNames();
  if (!statExercise || !names.includes(statExercise)) statExercise = names[0] || null;
  let prog = `<p class="muted small">Записывай упражнения с весом — здесь появится график роста.</p>`;
  if (statExercise) {
    const key = exerciseKey(statExercise);
    const pts = [];
    for (const e of entries) {
      const ws = (e.v.exercises || []).filter((x) => exerciseKey(x.name || "") === key && x.weight).map((x) => x.weight);
      if (ws.length) pts.push({ label: parseKey(e.k).getDate() + "." + (parseKey(e.k).getMonth() + 1), v: Math.max(...ws) });
    }
    const best = pts.length ? Math.max(...pts.map((p) => p.v)) : 0;
    prog = `<select class="select" data-act="stat-ex">${names.map((n) => `<option ${n === statExercise ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <p class="small">Рекорд: <b>${fmt(best)} кг</b> · личных рекордов всего: ${countPRs(state)}</p>
      ${pts.length > 1 ? line(pts.slice(-20), (v) => fmt(v) + " кг") : `<p class="muted small">Нужно минимум 2 тренировки с этим упражнением.</p>`}`;
  }
  return `<div class="card"><p class="small">Всего тренировок: <b>${entries.length}</b></p>
      <p class="small muted">${WORKOUT_KINDS.map((k) => `${k.label}: ${kinds[k.id] || 0}`).join(" · ")}</p></div>
    <h2>Рост в упражнении</h2><div class="card">${prog}</div>`;
}

// Простые SVG-графики без библиотек
function bars(vals, target) {
  const W = 300, H = 120, pad = 14;
  const max = Math.max(target || 0, ...vals.map((x) => x.v), 1) * 1.1;
  const bw = (W - pad) / vals.length;
  const y = (v) => H - pad - (v / max) * (H - pad - 4);
  let s = "";
  vals.forEach((x, i) => {
    const hgt = H - pad - y(x.v);
    const ok = target && x.v >= target;
    s += `<rect x="${pad + i * bw + 1}" y="${y(x.v)}" width="${Math.max(bw - 2, 1)}" height="${hgt}" rx="2" class="${ok ? "b-ok" : "b"}"/>`;
    if (vals.length <= 10 || i % 5 === 0) s += `<text x="${pad + i * bw + bw / 2}" y="${H - 2}" class="ax" text-anchor="middle">${x.label}</text>`;
  });
  if (target) s += `<line x1="${pad}" x2="${W}" y1="${y(target)}" y2="${y(target)}" class="tgt"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${s}</svg>`;
}
function line(pts, fmtY) {
  const W = 300, H = 130, padL = 42, padB = 14;
  const vals = pts.filter((p) => p.v != null).map((p) => p.v);
  if (!vals.length) return `<p class="muted small">Пока нет данных.</p>`;
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i) => padL + (i / Math.max(pts.length - 1, 1)) * (W - padL - 6);
  const y = (v) => 6 + (1 - (v - min) / span) * (H - padB - 12);
  let d = "", dots = "";
  pts.forEach((p, i) => {
    if (p.v == null) return;
    d += (d ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1);
    dots += `<circle cx="${x(i)}" cy="${y(p.v)}" r="3" class="dot"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">
    <text x="2" y="${y(max) + 4}" class="ax">${fmtY(max)}</text><text x="2" y="${y(min) + 4}" class="ax">${fmtY(min)}</text>
    <path d="${d}" class="ln"/>${dots}
    <text x="${padL}" y="${H - 2}" class="ax">${pts[0].label}</text><text x="${W - 6}" y="${H - 2}" class="ax" text-anchor="end">${pts[pts.length - 1].label}</text>
  </svg>`;
}

// ---------- Ачивки ----------
function achView() {
  const list = computeAchievements(state, todayKey());
  const got = list.filter((a) => a.done).length;
  return `<h2>Ачивки: ${got} из ${list.length}</h2>
    <div class="achs">${list.map((a) => `<div class="card ach ${a.done ? "got" : ""}">
      <span class="aicon">${a.icon}</span><b>${esc(a.name)}</b><small class="muted">${esc(a.desc)}</small>
      ${a.done ? `<small class="okc">Получено</small>` : `<div class="prog"><i style="width:${Math.round((a.cur / a.target) * 100)}%"></i></div><small class="muted">${fmt(Math.floor(a.cur * 10) / 10)} / ${fmt(a.target)}</small>`}
    </div>`).join("")}</div>
    <div class="card small muted">Как копится XP: +${XP_HABIT} за каждую выполненную привычку, +${XP_PERFECT} за идеальный день, +${XP_WEEKLY} за выполненную недельную цель.</div>`;
}

// ---------- Привычки (настройка) ----------
const TYPE_LABELS = { check: "✅ Галочка", number: "🔢 Число с целью", time: "⏰ Время", macros: "🍽 КБЖУ", workout: "🏋️ Тренировка" };

function freqText(h) {
  if (h.type === "time") return DOW_ORDER.filter((d) => h.targets[d]).map((d) => `${DOW[d]} ${h.targets[d]}`).join(", ");
  const days = h.days || ALL_DAYS;
  const dtxt = days.length === 7 ? "каждый день" : DOW_ORDER.filter((d) => days.includes(d)).map((d) => DOW[d]).join(", ");
  return h.weekly ? `${h.weekly} раз в неделю` : dtxt;
}

function habitsView() {
  return `<h2>Мои привычки</h2>
    <div class="list">${state.habits.map((h, i) => `<div class="card hrow">
      <span class="emoji">${esc(h.emoji)}</span>
      <div class="htext"><b>${esc(h.name)}</b><small class="muted">${TYPE_LABELS[h.type]} · ${freqText(h)}${h.target ? ` · цель ${fmt(h.target)} ${esc(h.unit || "")}` : ""}</small></div>
      <button class="icon s" data-act="up" data-i="${i}" ${i === 0 ? "disabled" : ""} aria-label="Выше">↑</button>
      <button class="icon s" data-act="edit" data-id="${h.id}" aria-label="Изменить">✎</button>
    </div>`).join("")}</div>
    <button class="btn" data-act="new">+ Новая привычка</button>
    <h2>Резервная копия</h2>
    <div class="card small">Данные хранятся только в этом браузере. Если очистить данные сайта, они пропадут — время от времени скачивай копию.</div>
    <div class="row">
      <button class="btn ghost" data-act="export">⬇️ Скачать копию</button>
      <button class="btn ghost" data-act="import">⬆️ Загрузить копию</button>
    </div>
    <input type="file" id="importfile" accept="application/json,.json" hidden>
    <button class="btn danger" data-act="reset">Сбросить всё</button>`;
}

function editHabit(h) {
  const isNew = !h;
  const d = h ? JSON.parse(JSON.stringify(h)) : { id: "h" + Date.now(), emoji: "⭐", name: "", type: "check", days: ALL_DAYS.slice() };
  editHabit.draft = d;
  drawEditor(isNew);
}
function drawEditor(isNew) {
  const d = editHabit.draft;
  const days = d.days || ALL_DAYS;
  let extra = "";
  if (d.type === "number") {
    extra = `<div class="grid2">
      <label>Цель <input id="e-target" inputmode="decimal" value="${d.target != null ? d.target : ""}"></label>
      <label>Единица <input id="e-unit" value="${esc(d.unit || "")}" placeholder="мин, л, раз"></label></div>
      <label>Быстрые кнопки через запятую <input id="e-quick" value="${(d.quick || []).join(", ")}" placeholder="15, 30"></label>`;
  } else if (d.type === "time") {
    const t = d.targets || [null, "07:00", "07:00", "07:00", "07:00", "07:00", null];
    extra = `<p class="small muted">Время-цель по дням (пусто — в этот день не нужно)</p>
      <div class="grid7">${DOW_ORDER.map((i) => `<label class="tiny">${DOW[i]}<input type="time" class="e-t" data-d="${i}" value="${t[i] || ""}"></label>`).join("")}</div>
      <label class="check"><input type="checkbox" id="e-over" ${d.overnight ? "checked" : ""}> Время после полуночи считается этим же вечером (для отбоя)</label>`;
  } else if (d.type === "macros") {
    const m = d.macros || { kcal: 2000, protein: 150, fat: 60, carbs: 200 };
    extra = `<div class="grid2">${[["kcal", "Калории"], ["protein", "Белки"], ["fat", "Жиры"], ["carbs", "Углеводы"]].map(([k, l]) =>
      `<label>${l} <input class="e-m" data-k="${k}" inputmode="decimal" value="${m[k]}"></label>`).join("")}</div>`;
  }
  const freq = d.type === "time" ? "" : `
    <p class="small muted">В какие дни показывать</p>
    <div class="chips">${DOW_ORDER.map((i) => `<button class="chip ${days.includes(i) ? "on" : ""}" data-act="eday" data-d="${i}">${DOW[i]}</button>`).join("")}</div>
    <label>Цель раз в неделю <small class="muted">(пусто — каждый отмеченный день)</small>
      <input id="e-weekly" inputmode="numeric" value="${d.weekly || ""}" placeholder="например 3"></label>`;

  openSheet(isNew ? "Новая привычка" : "Изменить привычку", `
    <div class="grid2 g-emoji">
      <label>Иконка <input id="e-emoji" value="${esc(d.emoji)}" maxlength="4"></label>
      <label>Название <input id="e-name" value="${esc(d.name)}" placeholder="Например: Медитация"></label>
    </div>
    <label>Тип <select id="e-type" class="select" data-act="etype">${Object.entries(TYPE_LABELS).map(([k, l]) =>
      `<option value="${k}" ${d.type === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    ${freq}${extra}
    <label>Заметка <input id="e-note" value="${esc(d.note || "")}" placeholder="необязательно"></label>
    ${isNew ? "" : `<button class="btn danger" data-act="delhabit">Удалить привычку</button>`}`,
    () => saveEditor(isNew));
}
function readEditor() {
  const d = editHabit.draft;
  d.emoji = $("#e-emoji").value.trim() || "⭐";
  d.name = $("#e-name").value.trim();
  d.note = $("#e-note").value.trim();
  if ($("#e-weekly")) d.weekly = num($("#e-weekly").value) || undefined;
  if (d.type === "number" && $("#e-target")) {
    d.target = num($("#e-target").value);
    d.unit = $("#e-unit").value.trim();
    d.quick = $("#e-quick").value.split(",").map(num).filter((x) => x);
  }
  if (d.type === "time" && $(".e-t")) {
    d.targets = [null, null, null, null, null, null, null];
    document.querySelectorAll(".e-t").forEach((el) => { d.targets[+el.dataset.d] = el.value || null; });
    d.overnight = $("#e-over").checked;
  }
  if (d.type === "macros" && $(".e-m")) {
    d.macros = {};
    document.querySelectorAll(".e-m").forEach((el) => { d.macros[el.dataset.k] = num(el.value) || 0; });
  }
}
function saveEditor(isNew) {
  readEditor();
  const d = editHabit.draft;
  if (!d.name) { toast("Введи название"); return false; }
  if (d.type === "number" && !d.target) { toast("Укажи цель — число больше нуля"); return false; }
  if (d.type === "time" && !d.targets.some(Boolean)) { toast("Укажи время хотя бы для одного дня"); return false; }
  if (d.type !== "time" && (!d.days || !d.days.length)) { toast("Выбери хотя бы один день"); return false; }
  if (d.type === "macros" && !d.macros) d.macros = { kcal: 2000, protein: 150, fat: 60, carbs: 200 };
  if (d.weekly === undefined) delete d.weekly;
  commit(() => {
    if (isNew) state.habits.push(d);
    else state.habits[state.habits.findIndex((x) => x.id === d.id)] = d;
  });
}

// ---------- Резервная копия ----------
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `habits-backup-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = JSON.parse(r.result);
      if (!Array.isArray(s.habits) || typeof s.log !== "object") throw new Error("bad");
      if (!confirm("Заменить текущие данные загруженной копией?")) return;
      state = withDefaults(s);
      save();
      toast("✅ Копия загружена");
      render();
    } catch (e) { toast("❌ Это не похоже на копию трекера"); }
  };
  r.readAsText(file);
}

// ---------- События ----------
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const act = el.dataset.act, id = el.dataset.id;
  switch (act) {
    case "view": view = el.dataset.v; if (view === "today") curDay = todayKey(); render(); window.scrollTo(0, 0); break;
    case "day": shiftDay(+el.dataset.n); break;
    case "toggle": commit(() => setVal(curDay, id, getVal(state, curDay, id) === true ? null : true)); break;
    case "add": { const cur = getVal(state, curDay, id) || 0; commit(() => setVal(curDay, id, Math.round((cur + +el.dataset.n) * 100) / 100)); break; }
    case "open": openHabit(habit(id), curDay); break;
    case "close": closeSheet(); break;
    case "save": if (sheet && sheet.onSave() !== false) closeSheet(); break;
    case "clear": if (sheet && sheet.onClear) { const f = sheet.onClear; closeSheet(); f(); } break;
    case "plus": { const i = $("#f-num"); i.value = Math.round(((num(i.value) || 0) + +el.dataset.n) * 100) / 100; break; }
    case "now": { const d = new Date(); $("#f-time").value = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); break; }
    case "kind": document.querySelectorAll("#kinds .chip").forEach((c) => c.classList.toggle("on", c === el)); break;
    case "addex": $("#exrows").insertAdjacentHTML("beforeend", exRow()); break;
    case "new": editHabit(null); break;
    case "edit": editHabit(habit(id)); break;
    case "up": { const i = +el.dataset.i; [state.habits[i - 1], state.habits[i]] = [state.habits[i], state.habits[i - 1]]; save(); render(); break; }
    case "eday": {
      readEditor();
      const d = editHabit.draft, day = +el.dataset.d;
      d.days = (d.days || ALL_DAYS.slice()).includes(day) ? d.days.filter((x) => x !== day) : [...(d.days || []), day];
      drawEditor(!habit(d.id));
      break;
    }
    case "delhabit": {
      const d = editHabit.draft;
      if (confirm(`Удалить «${d.name}»? Отметки по ней останутся в копии, но пропадут из статистики.`)) {
        closeSheet();
        commit(() => { state.habits = state.habits.filter((x) => x.id !== d.id); });
      }
      break;
    }
    case "export": exportData(); break;
    case "import": $("#importfile").click(); break;
    case "reset":
      if (confirm("Точно удалить все привычки и отметки? Это нельзя отменить.")) {
        state = withDefaults({ habits: JSON.parse(JSON.stringify(DEFAULT_HABITS)), log: {} });
        save(); render();
      }
      break;
    default: if (typeof extraAct === "function") extraAct(act, el);
  }
});

document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.dataset.act === "stat-habit") { statHabitId = el.value; render(); }
  else if (el.dataset.act === "stat-ex") { statExercise = el.value; render(); }
  else if (el.dataset.act === "etype") {
    readEditor();
    editHabit.draft.type = el.value;
    drawEditor(!habit(editHabit.draft.id));
  } else if (el.id === "importfile" && el.files[0]) { importData(el.files[0]); el.value = ""; }
  else if (typeof extraChange === "function") extraChange(el);
});

// ---------- Свайпы между днями: экран едет за пальцем ----------
let drag = null;
const mainEl = () => $("main");

document.addEventListener("touchstart", (e) => {
  if (view !== "today" || sheet || e.touches.length !== 1 || drag && drag.busy) return;
  drag = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), dx: 0, lock: null };
}, { passive: true });

document.addEventListener("touchmove", (e) => {
  if (!drag || drag.busy) return;
  const dx = e.touches[0].clientX - drag.x, dy = e.touches[0].clientY - drag.y;
  if (!drag.lock && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) drag.lock = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
  if (drag.lock !== "h") return;
  drag.dx = dx;
  // В будущее нельзя: тянется «с сопротивлением»
  const blocked = dx < 0 && curDay >= todayKey();
  const d = blocked ? dx / 4 : dx;
  const m = mainEl();
  m.style.transition = "none";
  m.style.transform = `translateX(${d}px)`;
  m.style.opacity = String(1 - Math.min(Math.abs(d) / window.innerWidth, 0.35));
}, { passive: true });

document.addEventListener("touchend", () => {
  if (!drag || drag.busy) return;
  const { dx, lock, t } = drag;
  if (lock !== "h") { drag = null; return; }
  const w = window.innerWidth;
  const speed = Math.abs(dx) / Math.max(Date.now() - t, 1); // пикселей в мс
  const n = dx < 0 ? 1 : -1;
  const allowed = addDays(curDay, n) <= todayKey();
  if (allowed && (Math.abs(dx) > w * 0.25 || (speed > 0.5 && Math.abs(dx) > 40))) slideTo(n);
  else snapBack();
});

const EASE = "cubic-bezier(.22,.8,.3,1)";
function snapBack() {
  const m = mainEl();
  m.style.transition = `transform .3s ${EASE}, opacity .3s`;
  m.style.transform = "translateX(0)";
  m.style.opacity = "1";
  drag = null;
}
function slideTo(n) {
  const next = addDays(curDay, n);
  if (next > todayKey()) { snapBack(); return; }
  drag = Object.assign(drag || {}, { busy: true });
  const w = window.innerWidth;
  let m = mainEl();
  // 1. текущий день уезжает
  m.style.transition = `transform .22s ${EASE}, opacity .22s`;
  m.style.transform = `translateX(${n > 0 ? -w : w}px)`;
  m.style.opacity = "0";
  setTimeout(() => {
    curDay = next;
    render();
    // 2. новый день выезжает с другой стороны
    m = mainEl();
    m.style.transition = "none";
    m.style.transform = `translateX(${n > 0 ? w * 0.35 : -w * 0.35}px)`;
    m.style.opacity = "0";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      m.style.transition = `transform .32s ${EASE}, opacity .32s`;
      m.style.transform = "translateX(0)";
      m.style.opacity = "1";
      setTimeout(() => { drag = null; }, 320);
    }));
  }, 210);
}
function shiftDay(n) {
  if (addDays(curDay, n) > todayKey()) { nudge(); return; }
  slideTo(n);
}
function nudge() {
  const m = mainEl();
  m.classList.remove("nudge");
  void m.offsetWidth; // перезапуск анимации
  m.classList.add("nudge");
}

// Если приложение открыто через полночь — переключиться на новый день
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && view === "today" && curDay < todayKey() && !sheet) { curDay = todayKey(); render(); }
});

render();
