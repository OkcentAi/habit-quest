// Вкладка «Тело»: профиль, вес и замеры, оценка состояния, отчёт для Claude.

const BODY_FIELDS = [
  { id: "weight", label: "Вес", unit: "кг" },
  { id: "waist", label: "Талия", unit: "см" },
  { id: "belly", label: "Живот (по пупку)", unit: "см" },
  { id: "chest", label: "Грудь", unit: "см" },
  { id: "hips", label: "Бёдра (ягодицы)", unit: "см" },
  { id: "arm", label: "Бицепс", unit: "см" },
  { id: "thigh", label: "Бедро", unit: "см" },
  { id: "neck", label: "Шея", unit: "см" },
  { id: "fat", label: "Жир (весы/калипер)", unit: "%" },
];
let bodyMetric = "weight";

function bodySeries(field) {
  return Object.keys(state.body).sort().filter((k) => state.body[k][field] != null).map((k) => ({ k, v: state.body[k][field] }));
}
function latest(field) { const s = bodySeries(field); return s.length ? s[s.length - 1] : null; }
function valueAgo(field, days) {
  const lim = addDays(todayKey(), -days);
  const s = bodySeries(field).filter((x) => x.k <= lim);
  return s.length ? s[s.length - 1] : null;
}

// Наклон линии тренда (метод наименьших квадратов), ед./день
function slope(points) {
  if (points.length < 3) return null;
  const t0 = parseKey(points[0].k).getTime();
  const xs = points.map((p) => (parseKey(p.k).getTime() - t0) / 86400000), ys = points.map((p) => p.v);
  if (xs[xs.length - 1] - xs[0] < 7) return null; // нужен разброс хотя бы в неделю
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let num_ = 0, den = 0;
  for (let i = 0; i < n; i++) { num_ += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den ? num_ / den : null;
}

// % жира по формуле ВМС США (по шее, талии, росту; для женщин — ещё бёдра)
function navyFat(p, b) {
  if (!p.height || !b.waist || !b.neck) return null;
  if (p.sex === "f") {
    if (!b.hips) return null;
    return 495 / (1.29579 - 0.35004 * Math.log10(b.waist + b.hips - b.neck) + 0.221 * Math.log10(p.height)) - 450;
  }
  if (b.waist <= b.neck) return null;
  return 495 / (1.0324 - 0.19077 * Math.log10(b.waist - b.neck) + 0.15456 * Math.log10(p.height)) - 450;
}

function avgOver(days, getter) {
  const vals = days.map(getter).filter((v) => v != null && !isNaN(v));
  return vals.length ? { avg: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length } : null;
}

// ---------- Оценка состояния ----------
function health() {
  const today = todayKey();
  const p = state.profile || {};
  const d7 = last(7, today), d28 = last(28, today);
  const food = state.habits.find((h) => h.type === "macros");
  const wh = workoutHabit();
  const w = latest("weight");
  const items = [];
  const add = (level, icon, title, text) => items.push({ level, icon, title, text });

  // Темп изменения веса
  const wPts = bodySeries("weight").filter((x) => x.k >= addDays(today, -28));
  const sl = slope(wPts);
  let perWeek = null;
  if (sl != null && w) {
    perWeek = sl * 7;
    const pct = (perWeek / w.v) * 100;
    const t = `${perWeek > 0 ? "+" : ""}${fmt(Math.round(perWeek * 100) / 100)} кг в неделю (${pct > 0 ? "+" : ""}${fmt(Math.round(pct * 100) / 100)}% веса)`;
    if (pct < -1) add("bad", "⚠️", "Вес уходит слишком быстро", `${t}. Больше 1% в неделю — риск терять мышцы. Добавь калорий, особенно белка.`);
    else if (pct <= -0.25) add("ok", "📉", "Отличный темп похудения", `${t}. Это здоровый темп: уходит жир, мышцы сохраняются.`);
    else if (pct <= 0.15) add("mid", "⏸️", "Вес стоит", `${t}. Для похудения нужен дефицит побольше: −100…200 ккал или +2–3 тыс. шагов. Если растут рабочие веса — возможно, жир уходит, а мышцы растут, смотри на талию.`);
    else add("mid", "📈", "Вес растёт", `${t}. При цели похудеть проверь, всё ли съеденное записываешь.`);
  } else add("na", "⚖️", "Темп веса", "Взвешивайся хотя бы 3 раза за 1–4 недели — утром натощак, после туалета. Тогда появится тренд.");

  // Калории и белок
  const kcal7 = food && avgOver(d7, (k) => { const v = getVal(state, k, food.id); return v && v.kcal ? v.kcal : null; });
  if (kcal7 && food) {
    const diff = Math.round(((kcal7.avg - food.macros.kcal) / food.macros.kcal) * 100);
    add(Math.abs(diff) <= 10 ? "ok" : "mid", "🍽", "Калории", `В среднем ${fmt(Math.round(kcal7.avg))} ккал за ${kcal7.n} дн. — ${diff >= 0 ? "+" : ""}${diff}% от цели ${fmt(food.macros.kcal)}.`);
    const prot = avgOver(d7, (k) => { const v = getVal(state, k, food.id); return v && v.kcal ? v.protein : null; });
    if (prot && w) {
      const gkg = prot.avg / w.v;
      add(gkg >= 1.6 ? "ok" : gkg >= 1.2 ? "mid" : "bad", "🥩", "Белок",
        `${fmt(Math.round(prot.avg))} г в день = ${fmt(Math.round(gkg * 10) / 10)} г на кг веса. ${gkg >= 1.6 ? "Достаточно, чтобы сохранять мышцы на дефиците." : "На дефиците стоит держать 1,6–2,2 г на кг, иначе часть веса уйдёт из мышц."}`);
    }
    // Реальный расход: сколько съел минус сколько «ушло» с весом (1 кг жира ≈ 7700 ккал)
    const kcal28 = avgOver(d28, (k) => { const v = getVal(state, k, food.id); return v && v.kcal ? v.kcal : null; });
    if (sl != null && kcal28 && kcal28.n >= 14) {
      const tdee = Math.round(kcal28.avg - sl * 7700);
      add("info", "🔥", "Твой реальный расход", `≈ ${fmt(tdee)} ккал в день — посчитано по твоей еде и изменению веса за 4 недели. Дефицит сейчас ≈ ${fmt(Math.round(tdee - kcal28.avg))} ккал.`);
    }
  } else add("na", "🍽", "Питание", "Отмечай КБЖУ на экране «Сегодня» — появится анализ калорий и белка.");

  // Тренировки
  if (wh) {
    const weeks = [1, 2, 3, 4].map((i) => weekCount(state, wh, addDays(weekStart(today), -7 * i)));
    const avgW = weeks.reduce((a, b) => a + b, 0) / 4;
    const goal = wh.weekly || 5;
    const recentPR = (() => {
      const best = {}; let n = 0;
      for (const e of workoutEntries(state, wh)) for (const ex of e.v.exercises || []) {
        const key = exerciseKey(ex.name || ""), wt = ex.weight || 0;
        if (!key || !wt) continue;
        if (best[key] != null && wt > best[key] && e.k >= addDays(today, -30)) n++;
        if (best[key] == null || wt > best[key]) best[key] = wt;
      }
      return n;
    })();
    add(avgW >= goal * 0.8 ? "ok" : avgW >= goal * 0.5 ? "mid" : "bad", "🏋️", "Регулярность тренировок",
      `${fmt(Math.round(avgW * 10) / 10)} в неделю за прошлые 4 недели при цели ${goal}. Рекордов за 30 дней: ${recentPR}.${recentPR === 0 && avgW > 0 ? " Сила стоит — на дефиците это нормально, главное не терять веса." : ""}`);
  }

  // Активность и восстановление
  const steps = state.habits.find((h) => h.id === "steps");
  const st = steps && avgOver(d7, (k) => getVal(state, k, steps.id));
  if (st) add(st.avg >= steps.target ? "ok" : st.avg >= steps.target * 0.7 ? "mid" : "bad", "👣", "Шаги", `В среднем ${fmt(Math.round(st.avg))} в день за ${st.n} дн.`);
  const bed = state.habits.find((h) => h.id === "bedtime");
  if (bed) {
    const app = d7.filter((k) => applicable(bed, k) && getVal(state, k, bed.id));
    if (app.length) {
      const ok = app.filter((k) => doneOn(state, bed, k)).length;
      add(ok / app.length >= 0.7 ? "ok" : "mid", "🌙", "Сон", `Вовремя лёг ${ok} из ${app.length} отмеченных вечеров. Недосып мешает худеть: растёт аппетит, хуже восстановление.`);
    }
  }
  const water = state.habits.find((h) => h.id === "water");
  const wa = water && avgOver(d7, (k) => getVal(state, k, water.id));
  if (wa) add(wa.avg >= water.target * 0.9 ? "ok" : "mid", "💧", "Вода", `В среднем ${fmt(Math.round(wa.avg * 10) / 10)} л в день.`);

  // Тело
  if (p.height && w) {
    const bmi = w.v / (p.height / 100) ** 2;
    add(bmi < 25 ? "ok" : bmi < 30 ? "mid" : "bad", "📏", "Индекс массы тела", `${fmt(Math.round(bmi * 10) / 10)}. Норма 18,5–25. Для людей с мышцами ИМТ завышает — смотри ещё на талию.`);
  }
  const waist = latest("waist");
  if (p.height && waist) {
    const r = waist.v / p.height;
    add(r < 0.5 ? "ok" : r < 0.6 ? "mid" : "bad", "🎯", "Талия к росту", `${fmt(Math.round(r * 100) / 100)}. Меньше 0,5 — здоровый уровень жира на животе. Лучший показатель прогресса для живота.`);
  }
  return { items, perWeek };
}

// ---------- Вкладка ----------
function bodyView() {
  const p = state.profile || {};
  const w = latest("weight");
  const ago7 = valueAgo("weight", 7), ago30 = valueAgo("weight", 30), first = bodySeries("weight")[0];
  const dlt = (a) => (w && a ? Math.round((w.v - a.v) * 10) / 10 : null);
  const sgn = (x) => (x == null ? "—" : (x > 0 ? "+" : "") + fmt(x));
  const navy = navyFat(p, Object.assign({}, ...Object.keys(state.body).sort().map((k) => state.body[k])));
  const hl = health();

  // График выбранного показателя + скользящее среднее за 7 записей для веса
  const series = bodySeries(bodyMetric).slice(-60);
  const f = BODY_FIELDS.find((x) => x.id === bodyMetric);
  const pts = series.map((x) => ({ label: parseKey(x.k).getDate() + "." + (parseKey(x.k).getMonth() + 1), v: x.v }));

  // Таблица замеров: первый → последний
  const rows = BODY_FIELDS.map((fl) => {
    const s = bodySeries(fl.id);
    if (!s.length) return "";
    const d = Math.round((s[s.length - 1].v - s[0].v) * 10) / 10;
    const good = fl.id === "arm" || fl.id === "chest" ? d > 0 : d < 0;
    return `<tr><td>${fl.label}</td><td>${fmt(s[0].v)}</td><td><b>${fmt(s[s.length - 1].v)}</b></td>
      <td class="${d === 0 ? "" : good ? "okc" : "badc"}">${d > 0 ? "+" : ""}${fmt(d)} ${fl.unit}</td></tr>`;
  }).join("");

  return `
    ${!p.height ? `<div class="card hint">Заполни профиль — рост нужен для ИМТ, талии к росту и % жира. <button class="btn" data-act="profile">Заполнить профиль</button></div>` : ""}
    <div class="stats4">
      <div class="card stat"><b>${w ? fmt(w.v) : "—"}</b><small>вес, кг</small></div>
      <div class="card stat"><b>${sgn(dlt(ago7))}</b><small>за неделю</small></div>
      <div class="card stat"><b>${sgn(dlt(ago30))}</b><small>за месяц</small></div>
      <div class="card stat"><b>${sgn(dlt(first))}</b><small>с начала</small></div>
      ${p.goalWeight && w ? `<div class="card stat"><b>${fmt(Math.round((w.v - p.goalWeight) * 10) / 10)}</b><small>до цели ${fmt(p.goalWeight)} кг</small></div>` : ""}
      ${navy ? `<div class="card stat"><b>${fmt(Math.round(navy * 10) / 10)}%</b><small>жир по замерам</small></div>` : ""}
    </div>
    <div class="row">
      <button class="btn" data-act="measure">+ Вес и замеры</button>
      <button class="btn ghost" data-act="profile">👤 Профиль</button>
    </div>

    <h2>Динамика</h2>
    <select class="select" data-act="body-metric">${BODY_FIELDS.map((x) => `<option value="${x.id}" ${x.id === bodyMetric ? "selected" : ""}>${x.label}</option>`).join("")}</select>
    <div class="card">${pts.length > 1 ? line(pts, (v) => fmt(Math.round(v * 10) / 10) + " " + f.unit) : `<p class="muted small">Нужно минимум 2 записи «${f.label}».</p>`}</div>

    ${rows ? `<h2>Замеры: было → стало</h2><div class="card"><table class="tbl"><tr><th></th><th>Было</th><th>Стало</th><th>Разница</th></tr>${rows}</table></div>` : ""}

    <h2>Состояние</h2>
    <p class="small muted">Считается по твоим данным за последние 1–4 недели. Это ориентир, а не медицинский диагноз: при проблемах со здоровьем — к врачу.</p>
    <div class="list">${hl.items.map((x) => `<div class="card health ${x.level}"><span class="emoji">${x.icon}</span><div class="htext"><b>${x.title}</b><small>${x.text}</small></div></div>`).join("")}</div>
    <button class="btn ghost" data-act="report">🤖 Отчёт для Claude</button>
    <p class="small muted">Соберёт все данные в текст — пришли его Claude, и он разберёт подробно и даст рекомендации.</p>

    <h2>Как мерить правильно</h2>
    <div class="card small">Вес — утром натощак, после туалета, 2–7 раз в неделю: смотри на тренд, а не на отдельные дни (вода даёт ±1 кг). Замеры — раз в 1–2 недели, утром, сантиметровой лентой на выдохе, всегда в одних и тех же точках.</div>`;
}

function openMeasure() {
  const k = todayKey();
  const cur = state.body[k] || {};
  const prev = {};
  for (const fl of BODY_FIELDS) { const l = latest(fl.id); if (l) prev[fl.id] = l.v; }
  openSheet("⚖️ Вес и замеры", `
    <label>Дата <input id="m-date" type="date" value="${k}" max="${k}"></label>
    <p class="small muted">Заполни только то, что мерил. Серым — прошлое значение.</p>
    <div class="grid2">${BODY_FIELDS.map((fl) => `<label>${fl.label}, ${fl.unit}
      <input class="m-f" data-f="${fl.id}" inputmode="decimal" value="${cur[fl.id] != null ? cur[fl.id] : ""}" placeholder="${prev[fl.id] != null ? fmt(prev[fl.id]) : ""}"></label>`).join("")}</div>`,
    () => {
      const date = $("#m-date").value || k;
      const entry = {};
      document.querySelectorAll(".m-f").forEach((el) => { const v = num(el.value); if (v != null) entry[el.dataset.f] = v; });
      commit(() => {
        if (Object.keys(entry).length) state.body[date] = Object.assign({}, state.body[date], entry);
      });
    },
    state.body[k] ? () => commit(() => { delete state.body[k]; }) : null);
}

function openProfile() {
  const p = state.profile || {};
  openSheet("👤 Профиль", `
    <div class="grid2">
      <label>Рост, см <input id="p-height" inputmode="numeric" value="${p.height || ""}"></label>
      <label>Возраст <input id="p-age" inputmode="numeric" value="${p.age || ""}"></label>
      <label>Пол <select id="p-sex" class="select"><option value="m" ${p.sex !== "f" ? "selected" : ""}>Мужской</option><option value="f" ${p.sex === "f" ? "selected" : ""}>Женский</option></select></label>
      <label>Цель по весу, кг <input id="p-goal" inputmode="decimal" value="${p.goalWeight || ""}"></label>
    </div>`,
    () => commit(() => {
      state.profile = { height: num($("#p-height").value), age: num($("#p-age").value), sex: $("#p-sex").value, goalWeight: num($("#p-goal").value) };
    }));
}

// ---------- Отчёт для Claude ----------
function buildReport() {
  const today = todayKey();
  const p = state.profile || {};
  const L = [];
  L.push(`Отчёт Habit Quest на ${today}. Цель: снизить жир (живот), сохранить и нарастить силу.`);
  L.push(`Профиль: рост ${p.height || "?"} см, возраст ${p.age || "?"}, пол ${p.sex === "f" ? "ж" : "м"}, цель по весу ${p.goalWeight || "?"} кг.`);
  const food = state.habits.find((h) => h.type === "macros");
  if (food) L.push(`Цель КБЖУ: ${food.macros.kcal} ккал, Б ${food.macros.protein}, Ж ${food.macros.fat}, У ${food.macros.carbs}.`);

  L.push("", "Вес и замеры (дата: значения):");
  const bk = Object.keys(state.body).sort().slice(-20);
  for (const k of bk) L.push(`${k}: ` + BODY_FIELDS.filter((f) => state.body[k][f.id] != null).map((f) => `${f.label.toLowerCase()} ${state.body[k][f.id]}${f.unit}`).join(", "));
  if (!bk.length) L.push("нет данных");

  L.push("", "Последние 14 дней (питание, шаги, вода, сон):");
  for (const k of last(14, today)) {
    const parts = [];
    if (food) { const v = getVal(state, k, food.id); if (v && v.kcal) parts.push(`${v.kcal} ккал Б${v.protein} Ж${v.fat} У${v.carbs}`); }
    for (const id of ["steps", "water", "wake", "bedtime", "reading"]) { const v = getVal(state, k, id); if (v != null) parts.push(`${id} ${v}`); }
    if (parts.length) L.push(`${k}: ${parts.join(", ")}`);
  }

  const wh = workoutHabit();
  if (wh) {
    L.push("", "Тренировки за 4 недели:");
    for (const e of workoutEntries(state, wh).filter((e) => e.k >= addDays(today, -28)))
      L.push(`${e.k} ${kindLabel(e.v.kind).replace(/^\S+\s/, "")}: ` + ((e.v.exercises || []).map((x) => `${x.name} ${x.sets || "?"}x${x.reps || "?"}x${x.weight || 0}кг`).join("; ") || "") + (e.v.minutes ? ` ${e.v.minutes} мин` : "") + (e.v.note ? ` (${e.v.note})` : ""));
  }

  L.push("", "Привычки за 4 недели (выполнено / нужно):");
  for (const h of state.habits) {
    if (h.weekly) {
      const c = [1, 2, 3, 4].map((i) => weekCount(state, h, addDays(weekStart(today), -7 * i)));
      L.push(`${h.name}: по неделям ${c.join(", ")} из ${h.weekly}`);
    } else {
      const d = last(28, today).filter((k) => applicable(h, k));
      L.push(`${h.name}: ${d.filter((k) => doneOn(state, h, k)).length} / ${d.length}`);
    }
  }

  L.push("", "Автоматическая оценка приложения:");
  for (const x of health().items) L.push(`- ${x.title}: ${x.text}`);
  L.push("", "Проанализируй моё состояние: темп похудения, питание, тренировки и восстановление. Что улучшить в первую очередь?");
  return L.join("\n");
}

function openReport() {
  const text = buildReport();
  openSheet("🤖 Отчёт для Claude", `
    <p class="small muted">Скопируй и пришли в чат с Claude.</p>
    <textarea id="r-text" readonly>${esc(text)}</textarea>
    <button class="btn" data-act="copyreport">📋 Скопировать</button>`, () => {}, null, "Закрыть");
}
function copyReport() {
  const ta = $("#r-text");
  const done = () => toast("✅ Скопировано");
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand("copy"); done(); });
  else { ta.select(); document.execCommand("copy"); done(); }
}

// ---------- Обработчики, которые не знает app.js ----------
function extraAct(act, el) {
  switch (act) {
    case "plan": openPlan(el.dataset.k); break;
    case "copylast": copyLastWorkout(); break;
    case "train-metric": trainMetric = el.dataset.m; render(); break;
    case "measure": openMeasure(); break;
    case "profile": openProfile(); break;
    case "report": openReport(); break;
    case "copyreport": copyReport(); break;
  }
}
function extraChange(el) {
  if (el.dataset.act === "train-ex") { trainEx = el.value; render(); }
  else if (el.dataset.act === "body-metric") { bodyMetric = el.value; render(); }
}
