// Вкладка «Тренировки»: план на будущие дни, рост весов, рекорды, история.
// Использует общие функции из core.js и app.js (openSheet, commit, bars, fmt, esc, num...).

let trainEx = null;          // выбранное упражнение для графика
let trainMetric = "weight";  // weight | e1rm | volume

function workoutHabit() { return state.habits.find((h) => h.type === "workout"); }
function kindLabel(id) { const k = WORKOUT_KINDS.find((x) => x.id === id); return k ? k.label : ""; }

// Расчётный одноповторный максимум (формула Эпли): сколько ты поднял бы на 1 раз
function e1rm(w, reps) { return reps > 1 ? w * (1 + reps / 30) : w; }

// По каждой тренировке — метрики упражнения
function exerciseSeries(name) {
  const h = workoutHabit();
  if (!h) return [];
  const key = exerciseKey(name);
  const out = [];
  for (const e of workoutEntries(state, h)) {
    const sets = (e.v.exercises || []).filter((x) => exerciseKey(x.name || "") === key && x.weight);
    if (!sets.length) continue;
    out.push({
      k: e.k,
      weight: Math.max(...sets.map((x) => x.weight)),
      e1rm: Math.max(...sets.map((x) => e1rm(x.weight, x.reps || 1))),
      volume: sets.reduce((s, x) => s + (x.sets || 1) * (x.reps || 1) * x.weight, 0),
    });
  }
  return out;
}

function sessionVolume(v) {
  return (v.exercises || []).reduce((s, x) => s + (x.sets || 1) * (x.reps || 1) * (x.weight || 0), 0);
}

function trainProgressView() {
  const h = workoutHabit();
  if (!h) return `<div class="card">Добавь привычку с типом «Тренировка» во вкладке ⚙️.</div>`;
  const today = todayKey();
  const entries = workoutEntries(state, h);

  // --- Рост в упражнении ---
  const names = exerciseNames();
  if (!trainEx || !names.includes(trainEx)) trainEx = names[0] || null;
  let progress = `<p class="muted small">Записывай упражнения с весом — здесь появится график роста.</p>`;
  if (trainEx) {
    const s = exerciseSeries(trainEx);
    const first = s[0], lastS = s[s.length - 1];
    const best = s.length ? Math.max(...s.map((x) => x.weight)) : 0;
    const delta = first && lastS ? lastS.weight - first.weight : 0;
    const labels = { weight: "Макс. вес, кг", e1rm: "Расчётный максимум на 1 раз, кг", volume: "Объём: подходы × повторы × вес, кг" };
    const pts = s.slice(-20).map((x) => ({ label: parseKey(x.k).getDate() + "." + (parseKey(x.k).getMonth() + 1), v: Math.round(x[trainMetric]) }));
    progress = `
      <select class="select" data-act="train-ex">${names.map((n) => `<option ${n === trainEx ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <div class="chips">${Object.keys(labels).map((m) =>
        `<button class="chip ${m === trainMetric ? "on" : ""}" data-act="train-metric" data-m="${m}">${{ weight: "Вес", e1rm: "1ПМ", volume: "Объём" }[m]}</button>`).join("")}</div>
      <div class="stats4">
        <div class="card stat"><b>${fmt(best)}</b><small>рекорд, кг</small></div>
        <div class="card stat"><b>${delta > 0 ? "+" : ""}${fmt(delta)}</b><small>кг с первой записи</small></div>
        <div class="card stat"><b>${s.length}</b><small>тренировок с ним</small></div>
      </div>
      <p class="small muted">${labels[trainMetric]}</p>
      ${pts.length > 1 ? line(pts, (v) => fmt(v)) : `<p class="muted small">Нужно минимум 2 тренировки с этим упражнением.</p>`}`;
  }

  // --- Рекорды по всем упражнениям ---
  const prs = names.map((n) => {
    const s = exerciseSeries(n);
    if (!s.length) return null;
    const bestS = s.reduce((a, b) => (b.weight > a.weight ? b : a));
    return { n, best: bestS.weight, k: bestS.k, gain: bestS.weight - s[0].weight };
  }).filter(Boolean).sort((a, b) => b.best - a.best);

  // --- Тоннаж по неделям ---
  const weeks = []; for (let i = 7; i >= 0; i--) weeks.push(addDays(weekStart(today), -7 * i));
  const tonnage = weeks.map((wk) => {
    let s = 0;
    for (let i = 0; i < 7; i++) { const v = getVal(state, addDays(wk, i), h.id); if (v && v.kind) s += sessionVolume(v); }
    return { v: Math.round(s), label: parseKey(wk).getDate() + "." + (parseKey(wk).getMonth() + 1) };
  });

  const history = entries.slice(-8).reverse();

  return `
    <h2>Рост весов</h2>
    <div class="card">${progress}</div>

    <h2>Личные рекорды</h2>
    <div class="card">${prs.length ? `<table class="tbl"><tr><th>Упражнение</th><th>Рекорд</th><th>Рост</th></tr>${prs.map((p) =>
      `<tr><td>${esc(p.n)}</td><td><b>${fmt(p.best)} кг</b><small class="muted">${parseKey(p.k).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}</small></td><td class="${p.gain > 0 ? "okc" : ""}">${p.gain > 0 ? "+" : ""}${fmt(p.gain)} кг</td></tr>`).join("")}</table>`
      : `<p class="muted small">Пока нет записей с весом.</p>`}</div>

    <h2>Тоннаж по неделям</h2>
    <div class="card"><p class="small muted">Сколько килограммов ты поднял за неделю (подходы × повторы × вес)</p>${bars(tonnage, 0)}</div>

    <h2>Последние тренировки</h2>
    <div class="list">${history.length ? history.map((e) => `<div class="card"><b>${parseKey(e.k).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" })} · ${kindLabel(e.v.kind)}</b>
      <small class="muted">${(e.v.exercises || []).map((x) => `${esc(x.name)} ${x.sets || "?"}×${x.reps || "?"}${x.weight ? `×${fmt(x.weight)}` : ""}`).join(" · ")}${e.v.minutes ? ` · ${e.v.minutes} мин` : ""}${e.v.note ? ` · ${esc(e.v.note)}` : ""}</small></div>`).join("")
      : `<div class="card muted small">Тренировок пока нет.</div>`}</div>`;
}


function trainPlanView() {
  const h = workoutHabit();
  const today = todayKey();
  // --- План на 2 недели ---
  let plan = "";
  for (let i = 0; i < 14; i++) {
    const k = addDays(today, i);
    const p = state.plans[k], v = getVal(state, k, h.id);
    const d = parseKey(k);
    const mark = v && v.kind ? "✅" : p ? kindLabel(p.kind).split(" ")[0] : "+";
    plan += `<button class="pday ${i === 0 ? "today" : ""} ${p ? "has" : ""} ${v && v.kind ? "did" : ""}" data-act="plan" data-k="${k}">
      <small>${DOW[d.getDay()]}</small><b>${d.getDate()}</b><span>${mark}</span></button>`;
  }
  const upcoming = Object.keys(state.plans).filter((k) => k >= today).sort().slice(0, 5);

  return `
    <h2>План на 2 недели</h2>
    <div class="pstrip">${plan}</div>
    <p class="small muted">Нажми на день, чтобы запланировать тренировку. В этот день на экране «Сегодня» упражнения подставятся из плана.</p>
    ${upcoming.length ? `<div class="list">${upcoming.map((k) => {
      const p = state.plans[k];
      return `<div class="card hrow" data-act="plan" data-k="${k}"><div class="htext"><b>${parseKey(k).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" })} · ${kindLabel(p.kind)}</b>
        <small class="muted">${(p.exercises || []).map((x) => esc(x.name) + (x.weight ? ` ${fmt(x.weight)} кг` : "")).join(", ") || esc(p.note || "без упражнений")}</small></div></div>`;
    }).join("")}</div>` : ""}

    <button class="btn" data-act="schedule">📅 Составить график на недели</button>

    <h2>Мои программы</h2>
    <p class="small muted">Веса подставятся из твоих прошлых тренировок.</p>
    ${programCards()}`;
}

// Шторка тренировки — общая для записи и для плана
function workoutSheet({ title, initial, hint, onSave, onClear, planMode }) {
  const w = initial || { kind: "", exercises: [] };
  const rows = (w.exercises && w.exercises.length ? w.exercises : [{}, {}, {}]).map(exRow).join("");
  openSheet(title, `
    ${hint ? `<p class="small hint">${hint}</p>` : ""}
    <div class="chips" id="kinds">${WORKOUT_KINDS.map((x) =>
      `<button class="chip ${w.kind === x.id ? "on" : ""}" data-act="kind" data-k="${x.id}">${x.label}</button>`).join("")}</div>
    <div class="chips"><button class="chip" data-act="copylast">↺ Как в прошлый раз</button>
      ${state.programs.map((d) => `<button class="chip" data-act="fillprog" data-p="${d.id}">📚 ${esc(d.title)}</button>`).join("")}
      ${planMode ? "" : `<button class="chip" data-act="saveprog">💾 Сохранить как программу</button>`}</div>
    <p class="muted small">Упражнения: подходы × повторы × вес. Для кардио — минуты и заметка.</p>
    <div id="exrows">${rows}</div>
    <button class="chip pick-toggle" data-act="pick-open">📚 Выбрать из базы</button>
    <div id="picker" hidden></div>
    <datalist id="exnames">${[...new Set([...exerciseNames(), ...EXERCISES.map((e) => e.name)])].map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
    <button class="chip" data-act="addex">+ упражнение</button>
    <div class="grid2">
      <label>Минуты <input id="f-min" inputmode="numeric" value="${w.minutes || ""}" placeholder="0"></label>
      <label>Заметка <input id="f-note" value="${esc(w.note || "")}" placeholder="наклон 12, скорость 5"></label>
    </div>
    ${planMode ? `<label class="check"><input type="checkbox" id="f-repeat"> Повторить этот план ещё 3 недели (тот же день недели)</label>` : ""}`,
    () => {
      const kind = ($("#kinds .chip.on") || {}).dataset;
      if (!kind) { toast("Выбери тип тренировки"); return false; }
      const exercises = [...document.querySelectorAll("#exrows .exrow")].map((r) => ({
        name: $(".ex-name", r).value.trim(), sets: num($(".ex-sets", r).value), reps: num($(".ex-reps", r).value), weight: num($(".ex-weight", r).value),
      })).filter((e) => e.name);
      const repeat = planMode && $("#f-repeat") && $("#f-repeat").checked;
      onSave({ kind: kind.k, exercises, minutes: num($("#f-min").value), note: $("#f-note").value.trim() }, repeat);
    },
    onClear);
}

// Запись тренировки за день (вызывается с экрана «Сегодня»)
function openWorkout(h, k, v) {
  const plan = state.plans[k];
  workoutSheet({
    title: `${h.emoji} Тренировка`,
    initial: v || (plan ? JSON.parse(JSON.stringify(plan)) : null),
    hint: !v && plan ? "📋 Подставлено из плана — поправь веса и повторы, если сделал иначе." : "",
    onSave: (w) => commit(() => setVal(k, h.id, w)),
    onClear: v ? () => commit(() => setVal(k, h.id, null)) : null,
  });
}

function openPlan(k, preset) {
  const p = state.plans[k];
  workoutSheet({
    title: `📋 План на ${parseKey(k).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" })}`,
    initial: preset || (p ? JSON.parse(JSON.stringify(p)) : null),
    hint: preset && p ? "⚠️ На этот день уже был план — он заменится при сохранении." : "",
    planMode: true,
    onSave: (w, repeat) => commit(() => {
      state.plans[k] = w;
      if (repeat) for (let i = 1; i <= 3; i++) state.plans[addDays(k, 7 * i)] = JSON.parse(JSON.stringify(w));
    }),
    onClear: p ? () => commit(() => { delete state.plans[k]; }) : null,
  });
}

function copyLastWorkout() {
  const h = workoutHabit();
  const sel = ($("#kinds .chip.on") || {}).dataset;
  const all = h ? workoutEntries(state, h) : [];
  const pool = sel ? all.filter((e) => e.v.kind === sel.k) : all;
  const src = pool[pool.length - 1];
  if (!src) { toast(sel ? "Тренировок этого типа ещё не было" : "Тренировок ещё не было"); return; }
  document.querySelectorAll("#kinds .chip").forEach((c) => c.classList.toggle("on", c.dataset.k === src.v.kind));
  $("#exrows").innerHTML = (src.v.exercises && src.v.exercises.length ? src.v.exercises : [{}]).map(exRow).join("");
  $("#f-min").value = src.v.minutes || "";
  $("#f-note").value = src.v.note || "";
  toast("Скопировано из тренировки " + parseKey(src.k).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }));
}

// ---------- Подвкладки: План / Прогресс / База ----------
let trainSub = "plan";
let libGroup = "all";
let libQuery = "";

function trainView() {
  if (!workoutHabit()) return `<div class="card">Добавь привычку с типом «Тренировка» во вкладке ⚙️.</div>`;
  const subs = [["plan", "📋 План"], ["progress", "📈 Прогресс"], ["library", "📚 База"]];
  return `<div class="subtabs">${subs.map(([id, t]) =>
    `<button class="${trainSub === id ? "on" : ""}" data-act="train-sub" data-s="${id}">${t}</button>`).join("")}</div>
    ${trainSub === "plan" ? trainPlanView() : trainSub === "progress" ? trainProgressView() : libraryView()}`;
}

// ---------- Программа ----------
function lastWeight(name) {
  const s = exerciseSeries(name);
  return s.length ? s[s.length - 1].weight : null;
}
function programById(id) { return state.programs.find((x) => x.id === id); }
function programWorkout(id) {
  const d = programById(id);
  return { kind: d.kind || "strength", note: d.title,
    exercises: d.items.map((x) => ({ name: x.name, sets: x.sets, reps: x.reps, weight: lastWeight(x.name) || x.weight || null })) };
}
function programCards() {
  return `<div class="list">${state.programs.map((d) => `<div class="card">
    <div class="hrow"><div class="grow"><b>${esc(d.title)}</b> <small class="muted">${kindLabel(d.kind || "strength")}${d.focus ? " · " + esc(d.focus) : ""}</small></div>
      <button class="icon s" data-act="prog-edit" data-p="${d.id}" aria-label="Изменить программу">✎</button></div>
    <div class="prog-list">${d.items.map((x) => {
      const ex = findExercise(x.name), w = lastWeight(x.name);
      return `<button class="prow" data-act="exinfo" data-n="${esc(x.name)}">${ex ? pictogram(ex.pattern, 44) : `<span class="emoji">🏋️</span>`}
        <span class="grow">${esc(x.name)}<small class="muted">${x.sets || "?"} × ${x.reps || "?"}${w ? ` · последний раз ${fmt(w)} кг` : ""}</small></span>${ex ? `<span class="muted">ⓘ</span>` : ""}</button>`;
    }).join("") || `<p class="small muted">Без упражнений</p>`}</div>
    <div class="row">
      <button class="btn ghost" data-act="prog-plan" data-p="${d.id}">📋 На дату</button>
      <button class="btn" data-act="prog-today" data-p="${d.id}">▶️ Сегодня</button>
    </div></div>`).join("")}</div>
    <button class="btn ghost" data-act="prog-new">+ Новая программа</button>
    <div class="card small muted">Для похудения с сохранением силы: тяжёлые базовые упражнения 4–8 повторов, вспомогательные 10–15. Когда сделал все подходы на верхней границе повторов — в следующий раз добавь 2,5 кг (5 кг для ног).</div>`;
}
function planProgram(id) {
  // ближайший день без тренировки и без плана, начиная с завтра
  let k = addDays(todayKey(), 1);
  const h = workoutHabit();
  for (let i = 0; i < 14 && (state.plans[k] || getVal(state, k, h.id)); i++) k = addDays(k, 1);
  openSheet("📋 Когда?", `<label>Дата <input id="pp-date" type="date" value="${k}" min="${todayKey()}"></label>`, () => {
    const date = $("#pp-date").value || k;
    setTimeout(() => openPlan(date, programWorkout(id)), 0); // откроем шторку плана после закрытия этой
  });
}

// ---------- База упражнений ----------
function libraryView() {
  return `
    <input id="ex-search" type="search" placeholder="🔍 Поиск: присед, жим, спина..." value="${esc(libQuery)}">
    <div class="chips">${[["all", "Все"], ...MUSCLE_GROUPS.map((g) => [g.id, g.label])].map(([id, t]) =>
      `<button class="chip ${libGroup === id ? "on" : ""}" data-act="lib-group" data-g="${id}">${t}</button>`).join("")}</div>
    <div class="list" id="lib-list">${libraryList()}</div>
    <p class="small muted">Схемы показывают положение тела в ключевой точке движения. Сомневаешься в технике — попроси тренера в зале посмотреть первый подход.</p>`;
}
function libraryList() {
  const q = libQuery.trim().toLowerCase();
  const list = EXERCISES.filter((e) => (libGroup === "all" || e.group === libGroup) &&
    (!q || (e.name + " " + e.muscles + " " + e.equipment).toLowerCase().includes(q)));
  if (!list.length) return `<div class="card muted small">Ничего не нашлось.</div>`;
  return list.map((e) => {
    const w = lastWeight(e.name);
    return `<button class="card exitem" data-act="exinfo" data-n="${esc(e.name)}">${pictogram(e.pattern, 64)}
      <span class="grow"><b>${esc(e.name)}</b><small class="muted">${esc(e.muscles)}</small>
      <small class="muted">${esc(e.equipment)} · ${esc(e.reps)}${w ? ` · твой вес ${fmt(w)} кг` : ""}</small></span></button>`;
  }).join("");
}
function openExercise(name) {
  const e = findExercise(name);
  if (!e) return;
  const s = exerciseSeries(e.name);
  const best = s.length ? Math.max(...s.map((x) => x.weight)) : null;
  openSheet(esc(e.name), `
    <div class="center">${pictogram(e.pattern, 220)}</div>
    <p class="small"><b>Мышцы:</b> ${esc(e.muscles)}<br><b>Нужно:</b> ${esc(e.equipment)}<br><b>Подходы × повторы:</b> ${esc(e.reps)}</p>
    ${best ? `<p class="small hint">Твой рекорд: <b>${fmt(best)} кг</b> · последний раз ${fmt(s[s.length - 1].weight)} кг · записей: ${s.length}</p>` : ""}
    <h3>Как выполнять</h3>
    <ol class="steps">${e.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
    <h3>Частые ошибки</h3>
    <ul class="steps bad">${e.mistakes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <p class="small hint">💡 ${esc(e.tip)}</p>`, () => {}, null, "Закрыть");
}

function fillProgram(id) {
  const w = programWorkout(id);
  document.querySelectorAll("#kinds .chip").forEach((c) => c.classList.toggle("on", c.dataset.k === w.kind));
  $("#exrows").innerHTML = w.exercises.map(exRow).join("");
  $("#f-note").value = w.note;
}

// Подключаемся к общему обработчику кнопок (он определён в body.js)
const _extraActBase = extraAct;
extraAct = function (act, el) {
  switch (act) {
    case "train-sub": trainSub = el.dataset.s; render(); window.scrollTo(0, 0); break;
    case "lib-group": libGroup = el.dataset.g; render(); break;
    case "exinfo": openExercise(el.dataset.n); break;
    case "fillprog": fillProgram(el.dataset.p); break;
    case "prog-plan": planProgram(el.dataset.p); break;
    case "prog-today": {
      const h = workoutHabit(), k = todayKey();
      const v = getVal(state, k, h.id);
      if (v && !confirm("Сегодня тренировка уже записана. Заменить её программой?")) break;
      workoutSheet({ title: `${h.emoji} Тренировка сегодня`, initial: programWorkout(el.dataset.p),
        hint: "Веса — с прошлого раза. Поправь, что сделал иначе, и сохрани.",
        onSave: (w) => commit(() => setVal(k, h.id, w)) });
      break;
    }
    default: _extraActBase(act, el);
  }
};
// Живой поиск без перерисовки всей страницы (чтобы клавиатура не пряталась)
document.addEventListener("input", (e) => {
  if (e.target.id === "ex-search") { libQuery = e.target.value; $("#lib-list").innerHTML = libraryList(); }
});

// ---------- Выбор упражнений из базы внутри окна тренировки ----------
let pickGroup = "all";
let pickQuery = "";

function rowNames() {
  return [...document.querySelectorAll("#exrows .ex-name")].map((i) => exerciseKey(i.value)).filter(Boolean);
}
function pickerList() {
  const q = pickQuery.trim().toLowerCase();
  const chosen = rowNames();
  const list = EXERCISES.filter((e) => (pickGroup === "all" || e.group === pickGroup) &&
    (!q || (e.name + " " + e.muscles).toLowerCase().includes(q)));
  if (!list.length) return `<p class="muted small">Ничего не нашлось.</p>`;
  return list.map((e) => {
    const on = chosen.includes(exerciseKey(e.name));
    const w = lastWeight(e.name);
    return `<button class="pick ${on ? "on" : ""}" data-act="pick-ex" data-n="${esc(e.name)}">${pictogram(e.pattern, 40)}
      <span class="grow">${esc(e.name)}<small class="muted">${esc(e.reps)}${w ? ` · ${fmt(w)} кг` : ""}</small></span>
      <span class="pickmark">${on ? "✓" : "+"}</span></button>`;
  }).join("");
}
function drawPicker() {
  const p = $("#picker");
  p.hidden = false;
  p.innerHTML = `
    <input id="pick-search" type="search" placeholder="🔍 Поиск упражнения" value="${esc(pickQuery)}">
    <div class="chips">${[["all", "Все"], ...MUSCLE_GROUPS.map((g) => [g.id, g.label])].map(([id, t]) =>
      `<button class="chip ${pickGroup === id ? "on" : ""}" data-act="pick-group" data-g="${id}">${t}</button>`).join("")}</div>
    <div id="pick-list" class="pick-list">${pickerList()}</div>`;
  $(".pick-toggle").textContent = "Скрыть базу";
}
// «3–4 × 5–8» → подходы 3, повторы 5 (берём нижнюю границу — от неё растём)
function defaultSetsReps(repsText) {
  const m = repsText.match(/(\d+)[^×]*×\s*(\d+)/);
  return m ? { sets: +m[1], reps: +m[2] } : {};
}
function pickExercise(name) {
  const e = findExercise(name);
  if (!e) return;
  const key = exerciseKey(e.name);
  const rows = [...document.querySelectorAll("#exrows .exrow")];
  const existing = rows.find((r) => exerciseKey($(".ex-name", r).value) === key);
  if (existing) { existing.remove(); toast(`Убрано: ${e.name}`); }
  else {
    const sr = defaultSetsReps(e.reps);
    const html = exRow({ name: e.name, sets: sr.sets, reps: sr.reps, weight: lastWeight(e.name) });
    const empty = rows.find((r) => !$(".ex-name", r).value.trim());
    if (empty) empty.outerHTML = html;
    else $("#exrows").insertAdjacentHTML("beforeend", html);
    // строку под планку и прогулку фермера не превращаем в «кг»: веса нет — поле просто пустое
    if (!$("#kinds .chip.on")) document.querySelectorAll("#kinds .chip").forEach((c) => c.classList.toggle("on", c.dataset.k === "strength"));
    toast(`Добавлено: ${e.name}`);
  }
  $("#pick-list").innerHTML = pickerList();
}

const _extraActPick = extraAct;
extraAct = function (act, el) {
  switch (act) {
    case "pick-open": {
      const p = $("#picker");
      if (p.hidden) drawPicker();
      else { p.hidden = true; el.textContent = "📚 Выбрать из базы"; }
      break;
    }
    case "pick-group": pickGroup = el.dataset.g; drawPicker(); break;
    case "pick-ex": pickExercise(el.dataset.n); break;
    case "delex": {
      el.closest(".exrow").remove();
      if ($("#pick-list")) $("#pick-list").innerHTML = pickerList();
      break;
    }
    default: _extraActPick(act, el);
  }
};
document.addEventListener("input", (e) => {
  if (e.target.id === "pick-search") { pickQuery = e.target.value; $("#pick-list").innerHTML = pickerList(); }
});

// ---------- Редактор своих программ ----------
function readRows() {
  return [...document.querySelectorAll("#exrows .exrow")].map((r) => ({
    name: $(".ex-name", r).value.trim(), sets: num($(".ex-sets", r).value), reps: num($(".ex-reps", r).value), weight: num($(".ex-weight", r).value),
  })).filter((e) => e.name);
}
function openProgramEditor(id) {
  const p = id ? programById(id) : null;
  const d = p ? JSON.parse(JSON.stringify(p)) : { id: "p" + Date.now(), title: "", focus: "", kind: "strength", items: [] };
  const rows = (d.items.length ? d.items : [{}, {}, {}]).map(exRow).join("");
  openSheet(p ? "✎ Программа" : "Новая программа", `
    <label>Название <input id="pg-title" value="${esc(d.title)}" placeholder="Например: Верх тела"></label>
    <label>Описание <input id="pg-focus" value="${esc(d.focus || "")}" placeholder="необязательно: акцент, заметка"></label>
    <div class="chips" id="kinds">${WORKOUT_KINDS.map((x) =>
      `<button class="chip ${d.kind === x.id ? "on" : ""}" data-act="kind" data-k="${x.id}">${x.label}</button>`).join("")}</div>
    <p class="muted small">Упражнения: подходы × повторы. Вес можно не указывать — при тренировке подставится последний.</p>
    <div id="exrows">${rows}</div>
    <button class="chip pick-toggle" data-act="pick-open">📚 Выбрать из базы</button>
    <div id="picker" hidden></div>
    <button class="chip" data-act="addex">+ упражнение вручную</button>
    <datalist id="exnames">${[...new Set([...exerciseNames(), ...EXERCISES.map((e) => e.name)])].map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
    ${p ? `<button class="btn danger" data-act="prog-del" data-p="${p.id}">Удалить программу</button>` : ""}`,
    () => {
      const title = $("#pg-title").value.trim();
      if (!title) { toast("Введи название программы"); return false; }
      const kind = ($("#kinds .chip.on") || { dataset: { k: "strength" } }).dataset.k;
      const items = readRows();
      if (!items.length && kind === "strength") { toast("Добавь хотя бы одно упражнение"); return false; }
      const prog = { id: d.id, title, focus: $("#pg-focus").value.trim(), kind, items };
      commit(() => {
        const i = state.programs.findIndex((x) => x.id === prog.id);
        if (i >= 0) state.programs[i] = prog; else state.programs.push(prog);
      });
    });
}
function saveWorkoutAsProgram() {
  const items = readRows();
  if (!items.length) { toast("Сначала добавь упражнения"); return; }
  const title = prompt("Название новой программы:", "Моя программа");
  if (!title) return;
  const kind = ($("#kinds .chip.on") || { dataset: { k: "strength" } }).dataset.k;
  state.programs.push({ id: "p" + Date.now(), title: title.trim(), focus: "", kind, items: items.map((x) => ({ name: x.name, sets: x.sets, reps: x.reps })) });
  save();
  toast(`💾 Программа «${title.trim()}» сохранена`);
}

// ---------- Конструктор графика ----------
function scheduleOptions(selected) {
  const opts = [["", "— отдых"], ...state.programs.map((p) => ["p:" + p.id, "📚 " + p.title]),
    ["k:cardio", "🏃 Кардио"], ["k:cross", "🔥 Кросс"], ["k:arms", "🦾 Руки"]];
  return opts.map(([v, t]) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(t)}</option>`).join("");
}
function openSchedule() {
  const today = todayKey();
  const start = dow(today) === 1 ? today : addDays(weekStart(today), 7); // ближайший понедельник
  const tpl = state.schedule || {};
  openSheet("📅 График тренировок", `
    <p class="small muted">Выбери, что делать в каждый день недели. План заполнится на выбранное число недель — потом любой день можно поправить вручную.</p>
    <div class="sched">${DOW_ORDER.map((d) => `<label class="srow"><span>${DOW[d]}</span>
      <select class="select s-day" data-d="${d}">${scheduleOptions(tpl[d] || "")}</select></label>`).join("")}</div>
    <div class="grid2">
      <label>Начать с <input id="s-start" type="date" value="${start}" min="${today}"></label>
      <label>Недель <select id="s-weeks" class="select">${[1, 2, 3, 4, 6, 8].map((n) => `<option ${n === (tpl.weeks || 4) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    </div>
    <label class="check"><input type="checkbox" id="s-over"> Заменить дни, где план уже есть</label>`,
    () => {
      const choice = {};
      document.querySelectorAll(".s-day").forEach((el) => { choice[+el.dataset.d] = el.value; });
      const weeks = +$("#s-weeks").value, from = $("#s-start").value || start, over = $("#s-over").checked;
      if (!Object.values(choice).some(Boolean)) { toast("Выбери хотя бы один день"); return false; }
      let made = 0, skipped = 0;
      commit(() => {
        state.schedule = Object.assign({}, choice, { weeks });
        for (let i = 0; i < weeks * 7; i++) {
          const k = addDays(from, i), c = choice[dow(k)];
          if (!c) continue;
          if (state.plans[k] && !over) { skipped++; continue; }
          state.plans[k] = c.startsWith("p:") ? programWorkout(c.slice(2)) : { kind: c.slice(2), exercises: [], note: "" };
          made++;
        }
      });
      toast(`📅 Запланировано: ${made}${skipped ? ` · пропущено занятых дней: ${skipped}` : ""}`);
    });
}

const _extraActProg = extraAct;
extraAct = function (act, el) {
  switch (act) {
    case "prog-new": openProgramEditor(null); break;
    case "prog-edit": openProgramEditor(el.dataset.p); break;
    case "prog-del": {
      const p = programById(el.dataset.p);
      if (p && confirm(`Удалить программу «${p.title}»? Уже запланированные тренировки останутся.`)) {
        closeSheet();
        commit(() => { state.programs = state.programs.filter((x) => x.id !== p.id); });
      }
      break;
    }
    case "saveprog": saveWorkoutAsProgram(); break;
    case "schedule": openSchedule(); break;
    default: _extraActProg(act, el);
  }
};
