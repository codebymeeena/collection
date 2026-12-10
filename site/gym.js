// Gym: plans workouts from which muscles are rested and what equipment you have, suggests weights
// from your history, logs sets, tracks progress and lets you swap any exercise for a similar one.
// Exercises, pictures and instructions: free-exercise-db (github.com/yuhonas/free-exercise-db), public domain.
// Weights are stored in kg and shown in your chosen unit. Saved in this browser and synced with ☁ Sync.
const Gym = (() => {
  const KEY = "gym-v1";
  const IMG = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";
  const KG_PER_LB = 0.45359237;
  const MUSCLES = ["chest", "shoulders", "triceps", "biceps", "forearms", "lats", "middle back", "traps", "lower back",
    "abdominals", "quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors", "neck"];
  const SPLITS = {
    push: { label: "Push", muscles: ["chest", "shoulders", "triceps"], force: "push" },
    pull: { label: "Pull", muscles: ["lats", "middle back", "biceps", "traps"], force: "pull" },
    legs: { label: "Legs", muscles: ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"] },
    upper: { label: "Upper body", muscles: ["chest", "lats", "shoulders", "middle back", "biceps", "triceps"] },
    lower: { label: "Lower body", muscles: ["quadriceps", "hamstrings", "glutes", "calves", "lower back", "abdominals"] },
    full: { label: "Full body", muscles: ["chest", "lats", "quadriceps", "hamstrings", "shoulders", "abdominals"] },
    abs: { label: "Abs & core", muscles: ["abdominals"] },
    cardio: { label: "Cardio", muscles: [] },
  };
  // Cardio machines / activities, in the order they're suggested; "auto" takes the one done longest ago.
  const CARDIO = ["Running_Treadmill", "Walking_Treadmill", "Stairmaster", "Bicycling_Stationary", "Elliptical_Trainer",
    "Rowing_Stationary", "Jogging_Treadmill", "Recumbent_Bike", "Step_Mill", "Rope_Jumping", "Trail_Running_Walking", "Bicycling"];
  // Held for time rather than counted (the "reps" column becomes seconds).
  const HOLDS = new Set(["Plank", "Side_Bridge"]);
  const EQUIPMENT = ["barbell", "dumbbell", "cable", "machine", "body only", "e-z curl bar", "kettlebells", "bands",
    "medicine ball", "exercise ball", "foam roll", "other"];
  // [sets, reps] for big multi-joint moves and for single-joint moves.
  const GOALS = {
    strength: { label: "Get stronger", compound: [5, 5], isolation: [3, 8] },
    muscle: { label: "Build muscle", compound: [4, 8], isolation: [3, 12] },
    endurance: { label: "Endurance / tone", compound: [3, 15], isolation: [3, 15] },
  };
  const LEVELS = { beginner: ["beginner"], intermediate: ["beginner", "intermediate"], advanced: ["beginner", "intermediate", "expert"] };
  const WELL_KNOWN = /bench press|squat|deadlift|row|pulldown|pull-?up|chin-?up|shoulder press|military press|overhead press|lunge|leg press|curl|extension|lateral raise|fly|flye|dip|push-?up|hip thrust|calf raise|plank|crunch|shrug|face pull/i;
  // Everyday gym staples get picked first, like a coach would.
  const STAPLES = new Set(["Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", "Incline Dumbbell Press",
    "Barbell Incline Bench Press - Medium Grip", "Dumbbell Flyes", "Incline Dumbbell Flyes", "Cable Crossover", "Pushups",
    "Dips - Chest Version", "Dips - Triceps Version", "Machine Bench Press", "Leverage Chest Press", "Standing Military Press",
    "Barbell Shoulder Press", "Dumbbell Shoulder Press", "Seated Dumbbell Press", "Arnold Dumbbell Press", "Side Lateral Raise",
    "Cable Seated Lateral Raise", "Front Dumbbell Raise", "Reverse Flyes", "Reverse Machine Flyes", "Face Pull", "Triceps Pushdown",
    "Triceps Pushdown - Rope Attachment", "EZ-Bar Skullcrusher", "Close-Grip Barbell Bench Press", "Lying Triceps Press",
    "Pullups", "Chin-Up", "Wide-Grip Lat Pulldown", "Close-Grip Front Lat Pulldown", "Bent Over Barbell Row",
    "One-Arm Dumbbell Row", "Bent Over Two-Dumbbell Row", "Seated Cable Rows", "T-Bar Row with Handle", "Inverted Row",
    "Barbell Curl", "Dumbbell Bicep Curl", "Hammer Curls", "EZ-Bar Curl", "Preacher Curl", "Incline Dumbbell Curl",
    "Barbell Shrug", "Dumbbell Shrug", "Barbell Squat", "Front Squat (Clean Grip)", "Goblet Squat", "Leg Press", "Hack Squat",
    "Smith Machine Squat", "Barbell Deadlift", "Romanian Deadlift", "Stiff-Legged Barbell Deadlift", "Barbell Lunge",
    "Dumbbell Lunges", "Barbell Walking Lunge", "Dumbbell Step Ups", "Split Squat with Dumbbells", "Barbell Hip Thrust",
    "Lying Leg Curls", "Seated Leg Curl", "Leg Extensions", "Glute Ham Raise", "Standing Calf Raises", "Seated Calf Raise",
    "Thigh Abductor", "Thigh Adductor", "Hyperextensions (Back Extensions)", "Plank", "Crunches", "Cable Crunch", "Hanging Leg Raise",
    "Russian Twist", "Dead Bug", "Reverse Crunch", "Ab Crunch Machine", "Sit-Up", "Flat Bench Lying Leg Raise",
    "Oblique Crunches - On The Floor", "Air Bike", "Ab Roller", "Side Bridge", "Decline Crunch", "Cable Reverse Crunch"]);
  // abs: add an abs finisher; cardio: "off" / "before" (warm-up) / "after", for cardioMin minutes on cardioEx.
  const DEFAULTS = { units: "lb", goal: "muscle", level: "intermediate", minutes: 60,
    abs: true, cardio: "after", cardioMin: 15, cardioEx: "auto",
    equipment: ["barbell", "dumbbell", "cable", "machine", "body only", "e-z curl bar"] };

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cap = (s) => String(s).replace(/\b\w/g, (c) => c.toUpperCase());
  let db = [], byId = {};
  let st = load();
  let view = "workout";
  let mounted = false, readOnly = false;
  let restTimer = null;

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return normalize({}); }
  }
  function normalize(s) {
    return { settings: { ...DEFAULTS, ...(s.settings || {}) }, current: s.current || null, history: s.history || [], body: s.body || [] };
  }
  // notify=false for data that came from the cloud, so it isn't treated as a new edit.
  function save(notify = true) {
    if (readOnly) return;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
    if (notify) window.dispatchEvent(new Event("data-changed"));
  }

  // ---------- Units ----------
  const lb = () => st.settings.units === "lb";
  const toShow = (kg) => (kg == null || kg === "" ? "" : Math.round((lb() ? kg / KG_PER_LB : kg) * 10) / 10);
  const toKg = (v) => (v === "" || v == null || isNaN(+v) ? null : lb() ? +v * KG_PER_LB : +v);
  const roundShow = (kg) => { const step = lb() ? 5 : 2.5; return Math.round(toShow(kg) / step) * step; };
  const unit = () => st.settings.units;
  const KM_PER_MI = 1.609344;
  const dUnit = () => (lb() ? "mi" : "km");
  const toDist = (km) => (km == null || km === "" ? "" : Math.round((lb() ? km / KM_PER_MI : km) * 100) / 100);
  const toKm = (v) => (v === "" || v == null || isNaN(+v) ? null : lb() ? +v * KM_PER_MI : +v);
  const isCardio = (e) => e?.c === "cardio";

  // ---------- Exercise picking ----------
  const usable = (e, anyEquipment = false) =>
    ["strength", "powerlifting"].includes(e.c) && LEVELS[st.settings.level].includes(e.l) &&
    (anyEquipment || st.settings.equipment.includes(e.e));
  const timesDone = (id) => st.history.reduce((t, w) => t + (w.exercises.some((x) => x.ex === id) ? 1 : 0), 0);
  const lastWorkoutIds = () => new Set((st.history[0]?.exercises || []).map((x) => x.ex));
  const bodyweight = (e) => e.e === "body only";
  const scheme = (e) => GOALS[st.settings.goal][e.m === "isolation" ? "isolation" : "compound"];
  // Main exercises: about one per 10 minutes, after taking out the cardio and abs time.
  const extraMin = () => (st.settings.cardio !== "off" ? st.settings.cardioMin : 0) + (st.settings.abs ? 6 : 0);
  const exCount = () => Math.max(3, Math.min(8, Math.round((st.settings.minutes - extraMin()) / 10)));

  // How rested each muscle is (0–100). Every logged set tires its main muscles (secondary ones half as
  // much); the more sets, the longer the muscle takes to recover (1 to 4 days).
  function recovery() {
    const tired = {}, now = Date.now();
    for (const w of st.history) {
      const hours = (now - Date.parse(w.date)) / 36e5;
      for (const x of w.exercises) {
        const e = byId[x.ex];
        if (!e || isCardio(e)) continue;
        for (const [list, weight] of [[e.p, 1], [e.s, 0.5]]) for (const m of list) {
          const sets = x.sets.length * weight;
          const need = 24 + 6 * Math.min(sets, 12);
          tired[m] = (tired[m] || 0) + Math.max(0, 1 - hours / need) * Math.min(sets / 8, 1);
        }
      }
    }
    return Object.fromEntries(MUSCLES.map((m) => [m, Math.round(100 * (1 - Math.min(1, tired[m] || 0)))]));
  }
  const avg = (list) => list.reduce((a, b) => a + b, 0) / Math.max(list.length, 1);
  // Push / pull / legs: the most rested; if all are fresh, the one done longest ago.
  function autoSplit() {
    const rec = recovery();
    const lastDone = (k) => st.history.find((w) => w.split === k)?.date || "";
    return ["push", "pull", "legs"]
      .map((k) => ({ k, score: avg(SPLITS[k].muscles.slice(0, 3).map((m) => rec[m])) }))
      .sort((a, b) => (Math.abs(b.score - a.score) > 5 ? b.score - a.score : lastDone(a.k).localeCompare(lastDone(b.k))))[0].k;
  }

  function score(e, wantCompound, recent) {
    return (wantCompound ? (e.m === "compound" ? 3 : 0) : e.m === "isolation" ? 1.5 : 0) +
      (STAPLES.has(e.n) ? 4 : WELL_KNOWN.test(e.n) ? 1 : 0) + Math.min(timesDone(e.id), 3) * 0.7 - (recent.has(e.id) ? 1.2 : 0) +
      (e.l === "beginner" ? 0.3 : 0) - (e.n.length > 32 ? 1 : 0) + Math.random() * 1.4;
  }
  // Fills the workout: compounds first, spread round-robin over the split's muscles, most rested first.
  function pickCardio() {
    if (st.settings.cardioEx !== "auto" && byId[st.settings.cardioEx]) return byId[st.settings.cardioEx];
    const ok = CARDIO.filter((id) => byId[id] && (LEVELS[st.settings.level].includes(byId[id].l) || id === "Walking_Treadmill"));
    const last = (id) => st.history.find((w) => w.exercises.some((x) => x.ex === id))?.date || "";
    return byId[ok.slice(0, 6).sort((a, b) => last(a).localeCompare(last(b)))[0]];
  }
  // Abs: favourites first, never one already in the workout.
  function pickAbs(n, taken) {
    const recent = lastWorkoutIds();
    return db.filter((e) => e.p[0] === "abdominals" && usable(e) && !taken.some((t) => t.id === e.id))
      .sort((a, b) => score(b, false, recent) - score(a, false, recent)).slice(0, n);
  }
  function plan(split) {
    const s = st.settings;
    if (split === "cardio") return [pickCardio()].filter(Boolean);
    if (split === "abs") return pickAbs(Math.max(4, Math.min(6, Math.round(s.minutes / 10))), []);
    const main = planMain(split);
    const abs = s.abs ? pickAbs(Math.max(0, 2 - main.filter((e) => e.p[0] === "abdominals").length), main) : [];
    const cardio = s.cardio !== "off" ? [pickCardio()].filter(Boolean) : [];
    return s.cardio === "before" ? [...cardio, ...main, ...abs] : [...main, ...abs, ...cardio];
  }
  function planMain(split) {
    const rec = recovery(), recent = lastWorkoutIds();
    const muscles = [...SPLITS[split].muscles].sort((a, b) => rec[b] - rec[a]);
    const count = exCount(), chosen = [];
    for (let i = 0; chosen.length < count && i < count * 4; i++) {
      const m = muscles[i % muscles.length];
      const wantCompound = chosen.length < Math.ceil(count / 2);
      const force = SPLITS[split].force;
      const pick = db.filter((e) => e.p[0] === m && usable(e) && !chosen.includes(e) && (!force || e.f === force))
        .sort((a, b) => score(b, wantCompound, recent) - score(a, wantCompound, recent))[0];
      if (pick) chosen.push(pick);
    }
    return chosen.sort((a, b) => (b.m === "compound") - (a.m === "compound"));
  }

  // Sessions of an exercise, newest first.
  const sessions = (id) => st.history.flatMap((w) => w.exercises.filter((x) => x.ex === id).map((x) => ({ date: w.date, sets: x.sets })));
  const e1rm = (s) => (s.w ? s.w * (1 + s.r / 30) : 0); // Epley estimate of a one-rep max
  // Weight for a target of `reps`: from your best recent sets, +2.5% when you hit every rep last time.
  function suggest(e, reps) {
    if (bodyweight(e)) return null;
    const past = sessions(e.id).slice(0, 3).filter((s) => s.sets.some((x) => x.w));
    if (!past.length) return null;
    let show = roundShow(Math.max(...past.flatMap((s) => s.sets.map(e1rm))) / (1 + reps / 30));
    // Hit every rep last time → go up one step (5 lb / 2.5 kg) from your heaviest set.
    const top = Math.max(...past[0].sets.map((x) => x.w || 0));
    if (past[0].sets.every((x) => x.r >= reps)) show = Math.max(show, roundShow(top) + (lb() ? 5 : 2.5));
    return toKg(show);
  }
  function exerciseEntry(e) {
    if (isCardio(e)) {
      const last = sessions(e.id)[0]?.sets[0];
      const min = st.settings.cardioMin;
      return { ex: e.id, cardio: true, sets: [{ min, km: last?.km ?? null, done: false }] };
    }
    if (e.p[0] === "abdominals") {
      const hold = HOLDS.has(e.id);
      return { ex: e.id, reps: hold ? 30 : 15, hold, sets: Array.from({ length: 3 }, () => ({ w: null, r: hold ? 30 : 15, done: false })) };
    }
    const [sets, reps] = scheme(e);
    const w = suggest(e, reps);
    return { ex: e.id, reps, sets: Array.from({ length: sets }, () => ({ w, r: reps, done: false })) };
  }
  function startWorkout(split) {
    st.current = { split, started: new Date().toISOString(), exercises: [] };
    st.current.exercises = plan(split).map((e) => {
      const x = exerciseEntry(e);
      if (x.cardio && split === "cardio") x.sets[0].min = Math.max(20, st.settings.minutes - 15);
      return x;
    });
    save(); render();
  }

  // Swaps: same main muscle first, then overlapping muscles, same kind of move and equipment you have.
  function replacements(id, anyEquipment) {
    const e = byId[id], inWorkout = new Set(st.current?.exercises.map((x) => x.ex));
    if (isCardio(e)) return db.filter((c) => isCardio(c) && c.id !== id && !inWorkout.has(c.id))
      .sort((a, b) => (CARDIO.indexOf(a.id) + 1 || 99) - (CARDIO.indexOf(b.id) + 1 || 99));
    const s = (c) => (c.p[0] === e.p[0] ? 4 : 0) + c.p.filter((m) => e.p.includes(m)).length +
      0.5 * c.s.filter((m) => e.s.includes(m)).length + (c.m === e.m ? 1 : 0) + (c.f === e.f ? 0.5 : 0) +
      (STAPLES.has(c.n) ? 1 : 0) + Math.min(timesDone(c.id), 3) * 0.3;
    return db.filter((c) => c.id !== id && !inWorkout.has(c.id) && c.p.some((m) => e.p.includes(m)) && usable(c, anyEquipment))
      .sort((a, b) => s(b) - s(a)).slice(0, 24);
  }

  // ---------- Page ----------
  async function loadDb() {
    if (db.length) return;
    const data = await fetch("data/exercises.json").then((r) => r.json());
    db = data.exercises;
    byId = Object.fromEntries(db.map((e) => [e.id, e]));
  }

  function mount() {
    $("#gymView").innerHTML = `
      <header>
        <h1>🏋️ Gym</h1>
        <p class="sub">Workouts planned around what's rested and the equipment you have — log your sets and watch your progress.</p>
        <div class="tabs gym-tabs" id="gymTabs">
          <button data-v="workout">Workout</button><button data-v="body">Body weight</button><button data-v="recovery">Recovery</button>
          <button data-v="progress">Progress</button><button data-v="library">Exercises</button><button data-v="settings">Settings</button>
        </div>
      </header>
      <main class="biz" id="gymMain"></main>
      <dialog id="gymDialog" class="gym-dialog"></dialog>
      <div id="gymRest" class="gym-rest" hidden></div>
      <p class="meta gym-credit">Exercise pictures and instructions: <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (public domain). Weight suggestions are estimates — lift what feels safe.</p>`;
    $("#gymTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) { view = b.dataset.v; render(); } });
    $("#gymView").addEventListener("click", onClick);
    $("#gymView").addEventListener("change", onChange);
    $("#gymDialog").addEventListener("click", (e) => { if (e.target.id === "gymDialog") e.target.close(); });
  }

  function render() {
    if (!mounted) return;
    document.querySelectorAll("#gymTabs button").forEach((b) => b.classList.toggle("active", b.dataset.v === view));
    const main = $("#gymMain");
    if (!db.length) { main.innerHTML = `<p class="meta">Loading exercises…</p>`; return; }
    main.innerHTML = { workout: workoutView, body: bodyView, recovery: recoveryView, progress: progressView, library: libraryView, settings: settingsView }[view]();
  }

  const pic = (e, i = 0, cls = "gym-pic") => `<img class="${cls}" loading="${cls === "gym-big" ? "eager" : "lazy"}" src="${IMG}${encodeURI(e.id)}/${i}.jpg" alt="${esc(e.n)}" data-act="flip" data-id="${esc(e.id)}" data-i="${i}">`;
  const chips = (e) => `<span class="chip">${esc(cap(e.e))}</span>${e.p.map((m) => `<span class="chip gym-m">${esc(cap(m))}</span>`).join("")}`;

  function workoutView() {
    const w = st.current;
    if (!w) {
      const rec = recovery(), auto = autoSplit();
      return `<section class="panel">
          <h2>Start a workout</h2>
          <p class="meta">Suggested today: <b>${SPLITS[auto].label}</b> — your most rested muscles. ${exCount()} exercises${st.settings.abs ? " + abs" : ""}${st.settings.cardio !== "off" ? ` + ${st.settings.cardioMin} min cardio` : ""} (~${st.settings.minutes} min), goal: ${GOALS[st.settings.goal].label.toLowerCase()}.</p>
          <div class="gym-addons">
            <button data-act="toggle-abs" class="gym-pill ${st.settings.abs ? "on" : ""}">${st.settings.abs ? "✓" : "+"} Abs finisher</button>
            <button data-act="toggle-cardio" class="gym-pill ${st.settings.cardio !== "off" ? "on" : ""}">${st.settings.cardio !== "off" ? "✓" : "+"} Cardio ${st.settings.cardio !== "off" ? `${st.settings.cardioMin} min ${st.settings.cardio === "before" ? "first" : "after"}` : ""}</button>
            ${st.settings.cardio !== "off" ? `<button data-act="cardio-when" class="gym-pill">⇅ ${st.settings.cardio === "before" ? "Move to end" : "Do it first"}</button>` : ""}
          </div>
          <div class="gym-splits">${Object.entries(SPLITS).map(([k, s]) => `
            <button data-act="start" data-split="${k}" class="${k === auto ? "primary" : ""}">
              <b>${k === "abs" ? "🔥 " : k === "cardio" ? "🏃 " : ""}${s.label}${k === auto ? " ⭐" : ""}</b><span class="meta">${k === "cardio" ? "Cardio only" : `${Math.round(avg(s.muscles.map((m) => rec[m])))}% rested`}</span></button>`).join("")}
          </div>
        </section>
        ${st.history.length ? `<section class="panel"><h2>Last workout</h2>${historyCard(st.history[0])}</section>` : ""}`;
    }
    const done = w.exercises.reduce((t, x) => t + x.sets.filter((s) => s.done).length, 0);
    const total = w.exercises.reduce((t, x) => t + x.sets.length, 0);
    return `<section class="panel gym-head">
        <div><h2>${esc(SPLITS[w.split]?.label || "Workout")}</h2><span class="meta">${done} of ${total} sets done · started ${new Date(w.started).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></div>
        <button data-act="finish" class="primary">Finish</button><button data-act="discard">Discard</button>
      </section>
      ${w.exercises.map((x, i) => exerciseCard(x, i)).join("")}
      <button data-act="add" class="gym-add">+ Add an exercise</button>`;
  }

  function cardioCard(x, i, e) {
    const best = sessions(e.id)[0];
    const lastTxt = best ? best.sets.map((s) => cardioText(s)).join(", ") : "";
    return `<section class="panel gym-ex gym-cardio" data-i="${i}">
      <div class="gym-ex-top">
        ${pic(e)}
        <div class="gym-ex-info">
          <b class="gym-ex-name" data-act="info" data-id="${esc(e.id)}">🏃 ${esc(e.n)}</b>
          <div class="chips"><span class="chip gym-m">Cardio</span><span class="chip">${esc(cap(e.e))}</span></div>
          <span class="meta">${lastTxt ? `last time: ${lastTxt}` : "Log minutes, and distance if the machine shows it"}</span>
          <div class="gym-ex-actions"><button data-act="replace">⇄ Change</button><button data-act="info" data-id="${esc(e.id)}">ⓘ How to</button><button data-act="remove" aria-label="Remove exercise">🗑</button></div>
        </div>
      </div>
      <table class="gym-sets"><tr><th></th><th>Minutes</th><th>Distance (${dUnit()})</th><th></th></tr>
        ${x.sets.map((s, j) => `<tr class="${s.done ? "done" : ""}" data-j="${j}">
          <td>${x.sets.length > 1 ? j + 1 : ""}</td>
          <td><div class="gym-step"><button data-act="step" data-f="min" data-d="-1" aria-label="Less time">−</button><input type="number" inputmode="numeric" min="0" step="1" data-f="min" value="${s.min ?? ""}"><button data-act="step" data-f="min" data-d="1" aria-label="More time">+</button></div></td>
          <td><div class="gym-step"><button data-act="step" data-f="km" data-d="-1" aria-label="Less distance">−</button><input type="number" inputmode="decimal" min="0" step="any" data-f="km" value="${s.km == null ? "" : toDist(s.km)}" placeholder="—"><button data-act="step" data-f="km" data-d="1" aria-label="More distance">+</button></div></td>
          <td><button data-act="tick" class="gym-tick" aria-label="Done">${s.done ? "✓" : "○"}</button></td></tr>`).join("")}
      </table>
      <div class="gym-set-btns"><button data-act="addset">+ Another round</button>${x.sets.length > 1 ? `<button data-act="delset">− Round</button>` : ""}</div>
    </section>`;
  }
  const cardioText = (s) => `${s.min || 0} min${s.km ? ` · ${toDist(s.km)} ${dUnit()}` : ""}`;
  function exerciseCard(x, i) {
    const e = byId[x.ex];
    if (!e) return "";
    if (x.cardio) return cardioCard(x, i, e);
    const bw = bodyweight(e);
    const best = sessions(e.id)[0];
    return `<section class="panel gym-ex" data-i="${i}">
      <div class="gym-ex-top">
        ${pic(e)}
        <div class="gym-ex-info">
          <b class="gym-ex-name" data-act="info" data-id="${esc(e.id)}">${esc(e.n)}</b>
          <div class="chips">${chips(e)}</div>
          <span class="meta">${x.sets.length} × ${x.reps}${x.hold ? " sec" : ""}${best ? ` · last time: ${best.sets.map((s) => `${s.w ? toShow(s.w) + unit() + " × " : ""}${s.r}`).join(", ")}` : " · first time — pick a weight you can do with good form"}</span>
          <div class="gym-ex-actions"><button data-act="replace">⇄ Replace</button><button data-act="info" data-id="${esc(e.id)}">ⓘ How to</button><button data-act="remove" aria-label="Remove exercise">🗑</button></div>
        </div>
      </div>
      <table class="gym-sets"><tr><th>Set</th><th>${bw ? `Added (${unit()})` : `Weight (${unit()})`}</th><th>${x.hold ? "Seconds" : "Reps"}</th><th></th></tr>
        ${x.sets.map((s, j) => `<tr class="${s.done ? "done" : ""}" data-j="${j}">
          <td>${j + 1}</td>
          <td><div class="gym-step"><button data-act="step" data-f="w" data-d="-1" aria-label="Less weight">−</button><input type="number" inputmode="decimal" min="0" step="any" data-f="w" value="${s.w == null ? "" : toShow(s.w)}" placeholder="${bw ? "—" : unit()}"><button data-act="step" data-f="w" data-d="1" aria-label="More weight">+</button></div></td>
          <td><div class="gym-step"><button data-act="step" data-f="r" data-d="-1" aria-label="Fewer reps">−</button><input type="number" inputmode="numeric" min="0" step="1" data-f="r" value="${s.r ?? ""}"><button data-act="step" data-f="r" data-d="1" aria-label="More reps">+</button></div></td>
          <td><button data-act="tick" class="gym-tick" aria-label="Set done">${s.done ? "✓" : "○"}</button></td></tr>`).join("")}
      </table>
      <div class="gym-set-btns"><button data-act="addset">+ Set</button>${x.sets.length > 1 ? `<button data-act="delset">− Set</button>` : ""}</div>
    </section>`;
  }

  function recoveryView() {
    const rec = recovery();
    return `<section class="panel"><h2>Muscle recovery</h2>
      <p class="meta">How rested each muscle is, from the sets you've logged. Muscles under ~70% are still recovering.</p>
      ${MUSCLES.map((m) => `<div class="bar-row"><span>${cap(m)}</span><b>${rec[m]}%</b></div>
        <div class="bar gym-rec ${rec[m] >= 80 ? "ok" : rec[m] >= 50 ? "mid" : "low"}"><i style="width:${rec[m]}%"></i></div>`).join("")}
    </section>`;
  }

  // ---------- Progress ----------
  const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const volume = (w) => w.exercises.reduce((t, x) => t + x.sets.reduce((a, s) => a + (s.w || 0) * (s.r || 0), 0), 0);
  function progressView() {
    const H = st.history;
    if (!H.length) return `<section class="panel"><p class="meta">Finish a workout and your progress shows up here.</p></section>`;
    const weeks = Array.from({ length: 8 }, (_, k) => { const s = weekStart(Date.now()); s.setDate(s.getDate() - 7 * (7 - k)); return s; });
    const perWeek = weeks.map((s) => { const e = new Date(s); e.setDate(e.getDate() + 7);
      const ws = H.filter((w) => new Date(w.date) >= s && new Date(w.date) < e); return { s, n: ws.length, v: ws.reduce((t, w) => t + volume(w), 0), c: ws.reduce((t, w) => t + cardioMin(w), 0) }; });
    const monthAgo = Date.now() - 30 * 864e5;
    const prs = {};
    for (const w of H) for (const x of w.exercises) for (const s of x.sets) {
      const v = e1rm(s);
      if (v && (!prs[x.ex] || v > prs[x.ex].v)) prs[x.ex] = { v, s, date: w.date };
    }
    const done = [...new Set(H.flatMap((w) => w.exercises.map((x) => x.ex)))].filter((id) => byId[id]);
    const pick = done.includes(progressEx) ? progressEx : done.find((id) => sessions(id).some((s) => s.sets.some((x) => x.w))) || done[0];
    return `<div class="stats">
        <div class="stat"><b>${H.length}</b><span>Workouts</span></div>
        <div class="stat"><b>${H.filter((w) => Date.parse(w.date) > monthAgo).length}</b><span>Last 30 days</span></div>
        <div class="stat"><b>${perWeek[7].n}</b><span>This week</span></div>
        <div class="stat"><b>${Math.round(toShow(perWeek[7].v)).toLocaleString()}</b><span>Volume this week (${unit()})</span></div>
        <div class="stat"><b>${perWeek[7].c} min</b><span>Cardio this week</span></div>
      </div>
      ${perWeek.some((p) => p.c) ? `<section class="panel"><h2>🏃 Weekly cardio</h2><p class="meta">Minutes of cardio per week.</p>
        ${bars(perWeek.map((p) => ({ label: p.s.toLocaleDateString("en-CA", { month: "short", day: "numeric" }), v: p.c })))}</section>` : ""}
      <section class="panel"><h2>Weekly volume</h2><p class="meta">Total weight lifted (weight × reps) per week, ${unit()}.</p>
        ${bars(perWeek.map((p) => ({ label: p.s.toLocaleDateString("en-CA", { month: "short", day: "numeric" }), v: toShow(p.v) || 0 })))}</section>
      <section class="panel"><h2>Exercise progress</h2>
        <select data-act="progress-ex" class="gym-select">${done.map((id) => `<option value="${esc(id)}" ${id === pick ? "selected" : ""}>${esc(byId[id].n)}</option>`).join("")}</select>
        ${pick ? exerciseProgress(pick) : ""}</section>
      <section class="panel"><h2>🏆 Personal records</h2><p class="meta">Best estimated one-rep max per exercise.</p>
        <table class="biz-table">${Object.entries(prs).filter(([id]) => byId[id]).sort((a, b) => b[1].v - a[1].v).slice(0, 12)
          .map(([id, p]) => `<tr><td>${esc(byId[id].n)}</td><td>${toShow(p.s.w)} ${unit()} × ${p.s.r}</td><td>≈ ${Math.round(toShow(p.v))} ${unit()}</td><td class="meta">${p.date.slice(0, 10)}</td></tr>`).join("") ||
          `<tr><td class="meta">Log some weighted sets to see records.</td></tr>`}</table></section>
      <section class="panel"><h2>History</h2>${H.slice(0, 20).map(historyCard).join("")}</section>`;
  }
  let progressEx = null;
  const cardioMin = (w) => w.exercises.reduce((t, x) => t + (isCardio(byId[x.ex]) ? x.sets.reduce((a, s) => a + (s.min || 0), 0) : 0), 0);
  function exerciseProgress(id) {
    const ss = sessions(id).slice().reverse();
    if (isCardio(byId[id])) {
      const dist = ss.some((s) => s.sets.some((x) => x.km));
      return `<p class="meta">${dist ? `Distance per session (${dUnit()})` : "Minutes per session"}.</p>${line(ss.map((s) => ({ label: s.date.slice(5, 10),
        v: dist ? Math.round(toDist(s.sets.reduce((a, x) => a + (x.km || 0), 0)) * 100) / 100 : s.sets.reduce((a, x) => a + (x.min || 0), 0) })))}`;
    }
    const weighted = ss.some((s) => s.sets.some((x) => x.w));
    const pts = ss.map((s) => ({ label: s.date.slice(5, 10), v: weighted ? Math.round(toShow(Math.max(...s.sets.map(e1rm)))) : Math.max(...s.sets.map((x) => x.r)) }));
    return `<p class="meta">${weighted ? `Estimated one-rep max per session (${unit()})` : "Best reps per session"}.</p>${line(pts)}`;
  }
  function historyCard(w) {
    return `<details class="gym-hist"><summary><b>${esc(SPLITS[w.split]?.label || "Workout")}</b> · ${new Date(w.date).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" })}
      <span class="meta">· ${w.exercises.length} exercises · ${w.exercises.reduce((t, x) => t + x.sets.length, 0)} sets${w.minutes ? ` · ${w.minutes} min` : ""}</span></summary>
      <ul>${w.exercises.map((x) => `<li>${esc(byId[x.ex]?.n || x.ex)}: ${isCardio(byId[x.ex]) ? x.sets.map(cardioText).join(", ") : x.sets.map((s) => `${s.w ? toShow(s.w) + " × " : ""}${s.r}`).join(", ")}</li>`).join("")}</ul></details>`;
  }

  // Small charts (SVG): bars for weekly volume, a line for exercise progress.
  function bars(pts) {
    const max = Math.max(...pts.map((p) => p.v), 1), W = 320, H = 120, bw = W / pts.length;
    return `<svg class="gym-chart" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Weekly volume">${pts.map((p, i) => {
      const h = (p.v / max) * H;
      return `<rect x="${i * bw + 4}" y="${H - h}" width="${bw - 8}" height="${Math.max(h, p.v ? 2 : 0)}" rx="3"><title>${p.label}: ${p.v.toLocaleString()}</title></rect>
        <text x="${i * bw + bw / 2}" y="${H + 13}" text-anchor="middle">${esc(p.label)}</text>`;
    }).join("")}</svg>`;
  }
  function line(pts) {
    if (pts.length < 2) return `<p class="meta">Log this exercise in ${2 - pts.length} more workout${pts.length ? "" : "s"} to see a trend. ${pts[0] ? `So far: ${pts[0].v}.` : ""}</p>`;
    const W = 320, H = 120, lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v)), span = hi - lo || 1;
    const xy = pts.map((p, i) => [12 + (i * (W - 24)) / (pts.length - 1), 10 + (H - 20) * (1 - (p.v - lo) / span)]);
    return `<svg class="gym-chart gym-line" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Progress">
      <polyline points="${xy.map((c) => c.join(",")).join(" ")}" fill="none"/>
      ${xy.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.5"><title>${pts[i].label}: ${pts[i].v}</title></circle>`).join("")}
      <text x="12" y="${H + 13}">${esc(pts[0].label)}</text><text x="${W - 12}" y="${H + 13}" text-anchor="end">${esc(pts[pts.length - 1].label)}</text>
      <text x="${W - 12}" y="12" text-anchor="end">best ${hi}</text></svg>`;
  }

  // ---------- Body weight ----------
  // Entries: [{d: "YYYY-MM-DD", kg}], newest first, one per day. The trend line is a 7-day average,
  // which smooths out day-to-day water swings so you can see where your weight is really heading.
  let bodyRange = 90;
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const dayMs = (d) => Date.parse(d + "T12:00:00");
  const fmtW = (kg) => (kg == null ? "—" : `${(Math.round(toShow(kg) * 10) / 10).toFixed(1)} ${unit()}`);
  const signed = (kg) => { const v = Math.round(toShow(kg) * 10) / 10; return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(1)} ${unit()}`; };
  // Average of the entries in the 7 days up to `ms`.
  function trendAt(ms) {
    const near = st.body.filter((b) => dayMs(b.d) <= ms && dayMs(b.d) > ms - 7 * 864e5);
    return near.length ? avg(near.map((b) => b.kg)) : null;
  }
  function bodyView() {
    const B = st.body, last = B[0], goal = st.settings.goalWeight;
    const now = last ? dayMs(last.d) : Date.now();
    const trend = trendAt(now);
    const ago = (days) => { const t = trendAt(now - days * 864e5); return trend != null && t != null ? signed(trend - t) : "—"; };
    const first = B[B.length - 1];
    const toGo = goal && trend != null ? goal - trend : null;
    return `<section class="panel gym-bw-form">
        <h2>⚖️ Log your weight</h2>
        <div class="gym-bw-row">
          <input type="date" id="bwDate" value="${today()}" max="${today()}">
          <div class="gym-step gym-bw-step"><button data-act="bw-step" data-d="-1" aria-label="Less">−</button>
            <input type="number" id="bwVal" inputmode="decimal" step="any" min="0" placeholder="${unit()}" value="${last ? Math.round(toShow(last.kg) * 10) / 10 : ""}">
            <button data-act="bw-step" data-d="1" aria-label="More">+</button></div>
          <button class="primary" data-act="bw-save">Save</button>
        </div>
        <p class="meta">Weigh in at the same time each day (e.g. mornings) for the clearest trend. Saving the same day again replaces it.</p>
      </section>
      ${B.length ? `<div class="stats">
        <div class="stat"><b>${fmtW(last.kg)}</b><span>Latest (${new Date(dayMs(last.d)).toLocaleDateString("en-CA", { month: "short", day: "numeric" })})</span></div>
        <div class="stat"><b>${fmtW(trend)}</b><span>7-day average</span></div>
        <div class="stat"><b>${ago(7)}</b><span>This week</span></div>
        <div class="stat"><b>${ago(30)}</b><span>30 days</span></div>
        <div class="stat"><b>${first !== last ? signed(last.kg - first.kg) : "—"}</b><span>Since start</span></div>
        ${toGo != null ? `<div class="stat"><b>${Math.abs(toShow(toGo)) < 0.5 ? "🎉 Reached" : signed(toGo).replace("+", "")}</b><span>To goal (${fmtW(goal)})</span></div>` : ""}
      </div>
      <section class="panel"><div class="gym-bw-head"><h2>Trend</h2>
        <div class="gym-range">${[[30, "1M"], [90, "3M"], [365, "1Y"], [0, "All"]].map(([d, l]) => `<button data-act="bw-range" data-d="${d}" class="${bodyRange === d ? "active" : ""}">${l}</button>`).join("")}</div></div>
        ${weightChart()}
        <p class="meta"><span class="gym-key dot"></span> weigh-ins <span class="gym-key ln"></span> 7-day average${goal ? ` <span class="gym-key goal"></span> goal` : ""}</p>
      </section>` : `<section class="panel"><p class="meta">Log your first weigh-in above and your trend shows up here.</p></section>`}
      <section class="panel"><h2>🎯 Goal weight</h2>
        <div class="gym-bw-row"><input type="number" id="bwGoal" inputmode="decimal" step="any" min="0" placeholder="Goal (${unit()})" value="${goal ? Math.round(toShow(goal) * 10) / 10 : ""}">
        <button data-act="bw-goal">Set goal</button>${goal ? `<button data-act="bw-goal-clear">Clear</button>` : ""}</div></section>
      ${B.length ? `<section class="panel"><h2>Weigh-ins</h2><table class="biz-table gym-bw-list">
        ${B.slice(0, 10).map((b, i) => bwRow(b, B[i + 1])).join("")}</table>
        ${B.length > 10 ? `<details class="gym-hist"><summary>Show older weigh-ins (${Math.min(B.length, 120) - 10})</summary><table class="biz-table gym-bw-list">
          ${B.slice(10, 120).map((b, i) => bwRow(b, B[i + 11])).join("")}</table></details>` : ""}
        ${B.length > 120 ? `<p class="meta">Showing the latest 120 of ${B.length}.</p>` : ""}</section>` : ""}`;
  }
  function bwRow(b, prev) {
    return `<tr><td>${new Date(dayMs(b.d)).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</td>
          <td><b>${fmtW(b.kg)}</b></td><td class="meta">${prev ? signed(b.kg - prev.kg) : ""}</td>
          <td><button data-act="bw-del" data-d="${b.d}" aria-label="Delete">🗑</button></td></tr>`;
  }
  function weightChart() {
    const end = dayMs(st.body[0].d), start = bodyRange ? end - bodyRange * 864e5 : dayMs(st.body[st.body.length - 1].d);
    const pts = st.body.filter((b) => dayMs(b.d) >= start).reverse();
    if (!pts.length) return `<p class="meta">No weigh-ins in this range.</p>`;
    const goal = st.settings.goalWeight;
    const trend = pts.map((b) => ({ t: dayMs(b.d), v: trendAt(dayMs(b.d)) }));
    const vals = pts.map((b) => b.kg).concat(goal ? [goal] : []);
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max((hi - lo) * 0.12, 0.5);
    const W = 320, H = 140, x0 = 30, span = Math.max(end - start, 864e5);
    const X = (t) => x0 + ((t - start) / span) * (W - x0 - 8), Y = (v) => 8 + (H - 16) * (1 - (v - lo + pad) / (hi - lo + 2 * pad));
    const ticks = [lo, (lo + hi) / 2, hi].map((v) => `<text x="${x0 - 4}" y="${Y(v) + 3}" text-anchor="end">${Math.round(toShow(v))}</text><line x1="${x0}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>`).join("");
    const lbl = (t) => new Date(t).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
    return `<svg class="gym-chart gym-bw-chart" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Body weight trend">
      ${ticks}
      ${goal ? `<line x1="${x0}" x2="${W - 8}" y1="${Y(goal)}" y2="${Y(goal)}" class="goal"/>` : ""}
      ${pts.map((b) => `<circle cx="${X(dayMs(b.d))}" cy="${Y(b.kg)}" r="2.6" class="pt"><title>${b.d}: ${fmtW(b.kg)}</title></circle>`).join("")}
      ${trend.length > 1 ? `<polyline points="${trend.map((p) => `${X(p.t)},${Y(p.v)}`).join(" ")}" class="avg" fill="none"/>` : ""}
      <text x="${x0}" y="${H + 14}">${lbl(start)}</text><text x="${W - 8}" y="${H + 14}" text-anchor="end">${lbl(end)}</text></svg>`;
  }
  function saveWeight() {
    const d = $("#bwDate").value || today(), kg = toKg($("#bwVal").value);
    if (!kg || kg <= 0) return alert("Enter your weight first.");
    if (d > today()) return alert("That date is in the future.");
    st.body = st.body.filter((b) => b.d !== d).concat({ d, kg: Math.round(kg * 1000) / 1000 }).sort((a, b) => b.d.localeCompare(a.d));
    save(); render();
  }

  // ---------- Library & settings ----------
  let libQuery = "", libMuscle = "", libEquip = "";
  function libraryView() {
    const q = libQuery.toLowerCase();
    const list = db.filter((e) => (!q || e.n.toLowerCase().includes(q)) && (!libMuscle || e.p.includes(libMuscle)) && (!libEquip || e.e === libEquip))
      .sort((a, b) => STAPLES.has(b.n) - STAPLES.has(a.n) || WELL_KNOWN.test(b.n) - WELL_KNOWN.test(a.n) || a.n.localeCompare(b.n));
    return `<section class="panel">
      <div class="gym-filters">
        <input type="search" data-act="lib-q" placeholder="Search ${db.length} exercises…" value="${esc(libQuery)}">
        <select data-act="lib-m"><option value="">All muscles</option>${MUSCLES.map((m) => `<option value="${m}" ${m === libMuscle ? "selected" : ""}>${cap(m)}</option>`).join("")}</select>
        <select data-act="lib-e"><option value="">All equipment</option>${EQUIPMENT.map((m) => `<option value="${m}" ${m === libEquip ? "selected" : ""}>${cap(m)}</option>`).join("")}</select>
      </div>
      <p class="meta">${list.length} exercises</p>
      <div class="gym-lib">${list.slice(0, 60).map((e) => `<button class="gym-lib-item" data-act="info" data-id="${esc(e.id)}">${pic(e, 0, "gym-thumb")}<span><b>${esc(e.n)}</b><span class="meta">${esc(cap(e.p.join(", ")))} · ${esc(cap(e.e))}</span></span></button>`).join("")}</div>
      ${list.length > 60 ? `<p class="meta">Showing 60 — search or filter to narrow it down.</p>` : ""}</section>`;
  }
  function settingsView() {
    const s = st.settings;
    const radio = (name, opts) => Object.entries(opts).map(([k, v]) =>
      `<label class="gym-radio"><input type="radio" name="${name}" value="${k}" data-act="set" ${String(s[name]) === k ? "checked" : ""}> ${esc(v)}</label>`).join("");
    return `<section class="panel gym-settings">
      <h2>Goal</h2>${radio("goal", Object.fromEntries(Object.entries(GOALS).map(([k, g]) => [k, `${g.label} (${g.compound[0]}×${g.compound[1]})`])))}
      <h2>Experience</h2>${radio("level", { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" })}
      <h2>Workout length</h2>${radio("minutes", { 30: "30 min (3 exercises)", 45: "45 min (4–5)", 60: "60 min (6)", 75: "75 min (7–8)" })}
      <h2>Abs</h2>${radio("abs", { true: "Add an abs finisher (2 exercises)", false: "No abs finisher" })}
      <h2>Cardio</h2>${radio("cardio", { after: "After lifting", before: "Before lifting (warm-up)", off: "No cardio" })}
      <h2>Cardio time</h2>${radio("cardioMin", { 10: "10 min", 15: "15 min", 20: "20 min", 30: "30 min" })}
      <h2>Cardio machine</h2><select data-act="cardio-ex" class="gym-select"><option value="auto">Mix it up (rotate)</option>${CARDIO.filter((id) => byId[id]).map((id) => `<option value="${id}" ${s.cardioEx === id ? "selected" : ""}>${esc(byId[id].n)}</option>`).join("")}</select>
      <h2>Units</h2>${radio("units", { lb: "Pounds (lb)", kg: "Kilograms (kg)" })}
      <h2>Equipment you have</h2>
      <div class="gym-equip">${EQUIPMENT.map((q) => `<label class="gym-radio"><input type="checkbox" data-act="equip" value="${q}" ${s.equipment.includes(q) ? "checked" : ""}> ${cap(q)}</label>`).join("")}</div>
    </section>`;
  }

  // ---------- Dialogs ----------
  function openInfo(id) {
    const e = byId[id];
    $("#gymDialog").innerHTML = `<div class="gym-dlg">
      <div class="gym-dlg-head"><h2>${esc(e.n)}</h2><button data-act="close">✕</button></div>
      <div class="gym-pics">${pic(e, 0, "gym-big")}${pic(e, 1, "gym-big")}</div>
      <div class="chips">${chips(e)}${e.s.length ? `<span class="meta">also works ${esc(e.s.join(", "))}</span>` : ""}</div>
      <ol>${e.i.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
      ${st.current && !st.current.exercises.some((x) => x.ex === id) ? `<button class="primary" data-act="add-this" data-id="${esc(id)}">Add to workout</button>` : ""}</div>`;
    $("#gymDialog").showModal();
  }
  let replacing = null, replaceAll = false;
  function openReplace(i) {
    replacing = i;
    const cur = byId[st.current.exercises[i].ex];
    const list = replacements(cur.id, replaceAll);
    $("#gymDialog").innerHTML = `<div class="gym-dlg">
      <div class="gym-dlg-head"><h2>Replace ${esc(cur.n)}</h2><button data-act="close">✕</button></div>
      <label class="gym-radio"><input type="checkbox" data-act="replace-all" ${replaceAll ? "checked" : ""}> Include equipment I don't have</label>
      <div class="gym-lib">${list.map((e) => `<button class="gym-lib-item" data-act="swap" data-id="${esc(e.id)}">${pic(e, 0, "gym-thumb")}
        <span><b>${esc(e.n)}</b><span class="meta">${esc(cap(e.p.join(", ")))} · ${esc(cap(e.e))}${timesDone(e.id) ? " · done before" : ""}</span></span></button>`).join("") ||
        `<p class="meta">No similar exercises with your equipment — tick the box above.</p>`}</div></div>`;
    if (!$("#gymDialog").open) $("#gymDialog").showModal();
  }
  function openAdd() {
    replacing = null;
    const rec = recovery(), inW = new Set(st.current.exercises.map((x) => x.ex));
    const list = db.filter((e) => usable(e) && !inW.has(e.id)).sort((a, b) => avg(b.p.map((m) => rec[m])) - avg(a.p.map((m) => rec[m])) || WELL_KNOWN.test(b.n) - WELL_KNOWN.test(a.n));
    $("#gymDialog").innerHTML = `<div class="gym-dlg">
      <div class="gym-dlg-head"><h2>Add an exercise</h2><button data-act="close">✕</button></div>
      <input type="search" data-act="add-q" placeholder="Search…" class="gym-select">
      <div class="gym-lib" id="gymAddList">${addItems(list.slice(0, 40))}</div></div>`;
    $("#gymDialog").showModal();
  }
  const addItems = (list) => list.map((e) => `<button class="gym-lib-item" data-act="add-this" data-id="${esc(e.id)}">${pic(e, 0, "gym-thumb")}<span><b>${esc(e.n)}</b><span class="meta">${esc(cap(e.p.join(", ")))} · ${esc(cap(e.e))}</span></span></button>`).join("");

  // ---------- Rest timer ----------
  function startRest(seconds) {
    clearInterval(restTimer);
    const end = Date.now() + seconds * 1000, box = $("#gymRest");
    const tick = () => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      box.hidden = false;
      box.innerHTML = `⏱ Rest <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}</b> <button data-act="rest-plus">+30s</button><button data-act="rest-skip">Skip</button>`;
      if (!left) { clearInterval(restTimer); box.innerHTML = `💪 Rest over — next set!`; setTimeout(() => { box.hidden = true; }, 3000); navigator.vibrate?.(300); }
    };
    tick();
    restTimer = setInterval(tick, 1000);
    box.dataset.end = end;
  }

  // ---------- Events ----------
  function onClick(ev) {
    const b = ev.target.closest("[data-act]");
    if (!b || (readOnly && !["flip", "info", "close", "bw-range"].includes(b.dataset.act))) return;
    const card = b.closest(".gym-ex"), i = card ? +card.dataset.i : null;
    const x = i != null ? st.current.exercises[i] : null;
    switch (b.dataset.act) {
      case "start": return startWorkout(b.dataset.split);
      case "flip": { const n = b.dataset.i === "0" ? 1 : 0; b.dataset.i = n; b.src = `${IMG}${encodeURI(b.dataset.id)}/${n}.jpg`; return; }
      case "info": return openInfo(b.dataset.id);
      case "close": return $("#gymDialog").close();
      case "replace": return openReplace(i);
      case "swap": {
        const old = st.current.exercises[replacing];
        const fresh = exerciseEntry(byId[b.dataset.id]);
        if (!fresh.cardio && !old.cardio) fresh.sets = fresh.sets.slice(0, 1).concat(Array(Math.max(old.sets.length - 1, 0)).fill(0).map(() => ({ ...fresh.sets[0] })));
        st.current.exercises[replacing] = fresh;
        $("#gymDialog").close(); save(); return render();
      }
      case "add": return openAdd();
      case "add-this":
        st.current.exercises.push(exerciseEntry(byId[b.dataset.id]));
        $("#gymDialog").close(); save(); render();
        return document.querySelector(".gym-ex:last-of-type")?.scrollIntoView({ behavior: "smooth" });
      case "remove": if (confirm(`Remove ${byId[x.ex].n}?`)) { st.current.exercises.splice(i, 1); save(); render(); } return;
      case "addset": x.sets.push({ ...(x.sets[x.sets.length - 1] || (x.cardio ? { min: st.settings.cardioMin, km: null } : { w: null, r: x.reps })), done: false }); save(); return render();
      case "toggle-abs": st.settings.abs = !st.settings.abs; save(); return render();
      case "toggle-cardio": st.settings.cardio = st.settings.cardio === "off" ? "after" : "off"; save(); return render();
      case "cardio-when": st.settings.cardio = st.settings.cardio === "before" ? "after" : "before"; save(); return render();
      case "delset": x.sets.pop(); save(); return render();
      case "step": {
        // − / + buttons: 5 lb or 2.5 kg for weight, 1 for reps.
        const s = x.sets[+b.closest("tr").dataset.j], d = +b.dataset.d;
        if (b.dataset.f === "min") { s.min = Math.max(0, (s.min || 0) + d); save(); return render(); }
        if (b.dataset.f === "km") { s.km = toKm(Math.max(0, Math.round(((+toDist(s.km) || 0) + d * 0.1) * 10) / 10)) || null; save(); return render(); }
        if (b.dataset.f === "w") {
          const step = lb() ? 5 : 2.5;
          const cur = s.w == null ? 0 : toShow(s.w);
          s.w = toKg(Math.max(0, Math.round((cur + d * step) / step) * step)) || null;
        } else s.r = Math.max(0, (s.r || 0) + d);
        // Carry a changed weight down to the sets after it that aren't done yet.
        if (b.dataset.f === "w") x.sets.slice(+b.closest("tr").dataset.j + 1).forEach((n) => { if (!n.done) n.w = s.w; });
        save(); return render();
      }
      case "tick": {
        const s = x.sets[+b.closest("tr").dataset.j];
        s.done = !s.done;
        save(); render();
        if (s.done && !x.cardio) startRest(byId[x.ex].m === "isolation" ? 60 : 90);
        return;
      }
      case "finish": return finish();
      case "discard": if (confirm("Discard this workout? Nothing from it will be saved.")) { st.current = null; save(); render(); } return;
      case "rest-plus": { clearInterval(restTimer); return startRest(Math.round((+$("#gymRest").dataset.end - Date.now()) / 1000) + 30); }
      case "rest-skip": clearInterval(restTimer); $("#gymRest").hidden = true; return;
      case "bw-save": return saveWeight();
      case "bw-step": {
        const box = $("#bwVal"), step = lb() ? 0.2 : 0.1;
        box.value = Math.max(0, Math.round(((+box.value || 0) + +b.dataset.d * step) * 10) / 10);
        return;
      }
      case "bw-range": bodyRange = +b.dataset.d; return render();
      case "bw-del": if (confirm("Delete this weigh-in?")) { st.body = st.body.filter((x) => x.d !== b.dataset.d); save(); render(); } return;
      case "bw-goal": { const g = toKg($("#bwGoal").value); st.settings.goalWeight = g > 0 ? g : null; save(); return render(); }
      case "bw-goal-clear": st.settings.goalWeight = null; save(); return render();
    }
  }
  function onChange(ev) {
    const t = ev.target, act = t.dataset.act;
    if (t.dataset.f) {
      const card = t.closest(".gym-ex"), s = st.current.exercises[+card.dataset.i].sets[+t.closest("tr").dataset.j];
      if (t.dataset.f === "w") s.w = toKg(t.value);
      else if (t.dataset.f === "min") s.min = t.value === "" ? null : Math.max(0, Math.round(+t.value));
      else if (t.dataset.f === "km") s.km = toKm(t.value);
      else s.r = t.value === "" ? null : Math.max(0, Math.round(+t.value));
      return save();
    }
    if (act === "set") {
      st.settings[t.name] = ["minutes", "cardioMin"].includes(t.name) ? +t.value : t.name === "abs" ? t.value === "true" : t.value;
      save(); return render();
    }
    if (act === "cardio-ex") { st.settings.cardioEx = t.value; return save(); }
    if (act === "equip") {
      st.settings.equipment = [...document.querySelectorAll('[data-act="equip"]:checked')].map((c) => c.value);
      return save();
    }
    if (act === "progress-ex") { progressEx = t.value; return render(); }
    if (act === "replace-all") { replaceAll = t.checked; return openReplace(replacing); }
    if (act === "lib-m") { libMuscle = t.value; return render(); }
    if (act === "lib-e") { libEquip = t.value; return render(); }
  }
  document.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.id === "bwVal" && !readOnly) saveWeight(); });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset?.act === "lib-q") {
      libQuery = t.value; render();
      const box = document.querySelector('[data-act="lib-q"]'); box.focus(); box.setSelectionRange(t.value.length, t.value.length);
    }
    if (t.dataset?.act === "add-q") {
      const q = t.value.toLowerCase(), inW = new Set(st.current.exercises.map((x) => x.ex));
      $("#gymAddList").innerHTML = addItems(db.filter((e) => !inW.has(e.id) && e.n.toLowerCase().includes(q)).slice(0, 40));
    }
  });

  function finish() {
    const w = st.current;
    const exercises = w.exercises.map((x) => ({ ex: x.ex, sets: x.cardio
        ? x.sets.filter((s) => s.done && s.min > 0).map((s) => ({ min: s.min, km: s.km || null }))
        : x.sets.filter((s) => s.done && s.r > 0).map((s) => ({ w: s.w, r: s.r })) }))
      .filter((x) => x.sets.length);
    if (!exercises.length) return alert("Tick ✓ the sets you've done first (or Discard the workout).");
    const left = w.exercises.reduce((t, x) => t + x.sets.filter((s) => !s.done).length, 0);
    if (left && !confirm(`${left} set${left > 1 ? "s aren't" : " isn't"} ticked — finish anyway? Only ticked sets are saved.`)) return;
    st.history.unshift({ id: Date.now().toString(36), date: new Date().toISOString(), split: w.split,
      minutes: Math.round((Date.now() - Date.parse(w.started)) / 60000), exercises });
    st.current = null;
    clearInterval(restTimer); $("#gymRest").hidden = true;
    view = "progress";
    save(); render();
  }

  return {
    getData: () => st,
    setData(data, ro) {
      readOnly = ro;
      st = normalize(data || {});
      if (!ro) save(false);
      render();
    },
    async show() {
      document.title = "Gym";
      if (!mounted) { mount(); mounted = true; }
      render();
      try { await loadDb(); } catch { $("#gymMain").innerHTML = `<p class="sync-err">Couldn't load the exercise list.</p>`; return; }
      render();
    },
  };
})();
