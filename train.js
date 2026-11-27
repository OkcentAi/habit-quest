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

function trainView() {
  const h = workoutHabit();
  if (!h) return `<div class="card">Добавь привычку с типом «Тренировка» во вкладке ⚙️.</div>`;
  const today = todayKey();
  const entries = workoutEntries(state, h);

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
    <h2>План на 2 недели</h2>
    <div class="pstrip">${plan}</div>
    <p class="small muted">Нажми на день, чтобы запланировать тренировку. В этот день на экране «Сегодня» упражнения подставятся из плана.</p>
    ${upcoming.length ? `<div class="list">${upcoming.map((k) => {
      const p = state.plans[k];
      return `<div class="card hrow" data-act="plan" data-k="${k}"><div class="htext"><b>${parseKey(k).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" })} · ${kindLabel(p.kind)}</b>
        <small class="muted">${(p.exercises || []).map((x) => esc(x.name) + (x.weight ? ` ${fmt(x.weight)} кг` : "")).join(", ") || esc(p.note || "без упражнений")}</small></div></div>`;
    }).join("")}</div>` : ""}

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

// Шторка тренировки — общая для записи и для плана
function workoutSheet({ title, initial, hint, onSave, onClear, planMode }) {
  const w = initial || { kind: "", exercises: [] };
  const rows = (w.exercises && w.exercises.length ? w.exercises : [{}, {}, {}]).map(exRow).join("");
  openSheet(title, `
    ${hint ? `<p class="small hint">${hint}</p>` : ""}
    <div class="chips" id="kinds">${WORKOUT_KINDS.map((x) =>
      `<button class="chip ${w.kind === x.id ? "on" : ""}" data-act="kind" data-k="${x.id}">${x.label}</button>`).join("")}</div>
    <div class="chips"><button class="chip" data-act="copylast">↺ Как в прошлый раз</button></div>
    <p class="muted small">Упражнения: подходы × повторы × вес. Для кардио — минуты и заметка.</p>
    <div id="exrows">${rows}</div>
    <datalist id="exnames">${exerciseNames().map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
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

function openPlan(k) {
  const p = state.plans[k];
  workoutSheet({
    title: `📋 План на ${parseKey(k).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" })}`,
    initial: p ? JSON.parse(JSON.stringify(p)) : null,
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
