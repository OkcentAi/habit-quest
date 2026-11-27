// Стартовый набор привычек. После первого запуска они сохраняются в браузере,
// дальше их можно менять прямо в приложении (вкладка «Привычки»).
//
// Поля привычки:
//   type    — check (галочка) | number (число с целью) | time (время) | macros (КБЖУ) | workout (тренировка)
//   days    — в какие дни показывать: 0 = Вс, 1 = Пн ... 6 = Сб (для time вместо этого — targets)
//   weekly  — недельная цель (сколько раз в неделю). Если нет — привычка ежедневная по days
//   target, unit, quick — для number: цель, единица, быстрые кнопки
//   targets — для time: время-цель по дням недели [Вс, Пн, Вт, Ср, Чт, Пт, Сб], null = в этот день не нужно
//   overnight — для time: время после полуночи (00:00–11:59) считается тем же вечером
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const DEFAULT_HABITS = [
  { id: "wake", emoji: "🌅", name: "Подъём", type: "time",
    targets: [null, "06:30", "06:30", "06:30", "06:30", "06:30", null], overnight: false,
    note: "По будням до 06:30, в выходные — спи сколько хочешь" },
  { id: "exercise", emoji: "🤸", name: "Зарядка", type: "check", days: ALL_DAYS, note: "Каждый день, даже в выходные" },
  { id: "vitamins", emoji: "💊", name: "Витамины", type: "check", days: ALL_DAYS,
    note: "За завтраком: Animal Flex, витамин D, омега-3, креатин" },
  { id: "workout", emoji: "🏋️", name: "Тренировка", type: "workout", days: ALL_DAYS, weekly: 5,
    note: "3 силовые, 1 кардио, 1 кросс. Воскресенье — отдых (можно руки)" },
  { id: "steps", emoji: "👣", name: "Шаги", type: "number", days: ALL_DAYS, target: 10000, unit: "шагов", quick: [1000, 5000] },
  { id: "water", emoji: "💧", name: "Вода", type: "number", days: ALL_DAYS, target: 3, unit: "л", quick: [0.25, 0.5] },
  { id: "food", emoji: "🍽", name: "КБЖУ", type: "macros", days: ALL_DAYS,
    macros: { kcal: 2000, protein: 160, fat: 60, carbs: 200 },
    note: "Засчитывается: калории 85–105% от цели и белок от 90%" },
  { id: "english", emoji: "🇬🇧", name: "Английский", type: "check", days: ALL_DAYS },
  { id: "python", emoji: "🐍", name: "Python", type: "check", days: ALL_DAYS, weekly: 3 },
  { id: "claude", emoji: "🤖", name: "Занятие с Claude", type: "check", days: ALL_DAYS, weekly: 4,
    note: "3 раза в будни и 1 длинное в выходной" },
  { id: "guitar", emoji: "🎸", name: "Гитара", type: "check", days: ALL_DAYS, weekly: 3, note: "Игра и обучение" },
  { id: "stretch", emoji: "🧘", name: "Растяжка", type: "check", days: [6], note: "По субботам" },
  { id: "reading", emoji: "📖", name: "Чтение", type: "number", days: ALL_DAYS, target: 60, unit: "мин", quick: [15, 30],
    note: "Перед сном" },
  { id: "bedtime", emoji: "🌙", name: "Отбой", type: "time",
    targets: ["23:00", "23:00", "23:00", "23:00", "23:00", "01:00", "01:00"], overnight: true,
    note: "Будни до 23:00, в пятницу и субботу до 01:00" },
];

const WORKOUT_KINDS = [
  { id: "strength", label: "💪 Силовая" },
  { id: "cardio", label: "🏃 Кардио" },
  { id: "cross", label: "🔥 Кросс" },
  { id: "arms", label: "🦾 Руки" },
  { id: "other", label: "✨ Другое" },
];
