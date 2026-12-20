// Golf Scramble: add golfers with a rank (5 = strongest), an optional "top player" flag, an optional
// "long hitter" flag and driving distance, and
// optional partners who must play together, then split them into balanced teams, or into
// 2v2 / 3v3 games with two evenly matched teams per bay. Saved in this browser and synced with ☁ Sync.
const Golf = (() => {
  const KEY = "golf-scramble-v1";
  // Rank 5 = single handicap … 1 = 30+. Edit or remove any of them in the Regulars list.
  const STARTING_REGULARS = [
    { name: "Renell", rank: 5, top: false, long: true },
    { name: "Bryan", rank: 4, top: false },
    { name: "Curtis", rank: 2, top: false },
    { name: "Peter", rank: 3, top: false },
    { name: "Tom", rank: 3, top: false },
    { name: "Lao", rank: 3, top: false },
    { name: "Jordyn", rank: 4, top: false, long: true },
    { name: "Nathan", rank: 3, top: false },
    { name: "Chris R.", rank: 5, top: false, long: true },
    { name: "Chris", rank: 5, top: false, long: true },
    { name: "Ty", rank: 3, top: false },
    { name: "Brett", rank: 5, top: false, long: true, ace: true },
    { name: "Kevin", rank: 5, top: false, long: true },
    { name: "Bob", rank: 3, top: false },
    { name: "Matt", rank: 5, top: false, long: true },
    { name: "Tito Boy", rank: 4, top: false, long: true },
  ];
  // Added later: put into lists that already started (without touching anyone already there).
  const LATER_REGULARS = [
    { name: "Alina", rank: 5, top: false, leader: true },
    { name: "Brad", rank: 3, top: false },
    { name: "Brad S.", rank: 3, top: false },
    { name: "Chell", rank: 1, top: false },
  ];
  // First visit: start with the scramble's regulars. Lists started before the Ace option existed:
  // Brett becomes the ace and the other 5s stop being top players (only if they were still as first saved).
  function updateRegulars(s) {
    if (!s.regularsStarted) return mergeRegulars(s.regulars || [], [...STARTING_REGULARS, ...LATER_REGULARS]);
    let regs = s.regulars || [];
    if ((s.regularsSeed || 1) < 2) for (const r of regs) {
      if (r.name === "Brett" && r.top) { r.top = false; r.ace = true; }
      if (["Renell", "Chris R.", "Kevin", "Matt"].includes(r.name) && r.top && r.rank === 5) r.top = false;
    }
    if ((s.regularsSeed || 1) < 3) regs = mergeRegulars(regs, LATER_REGULARS);
    if ((s.regularsSeed || 1) < 4) for (const r of regs) if (r.name === "Chel") r.name = "Chell"; // spelling fix
    return regs;
  }
  const mergeRegulars = (mine, extra) => [...mine, ...extra.filter((e) => !mine.some((m) => m.name.toLowerCase() === e.name.toLowerCase()))]
    .sort((a, b) => a.name.localeCompare(b.name));
  const RANKS = { 1: "1 · 30+ handicap", 2: "2", 3: "3 · ~20 handicap", 4: "4", 5: "5 · 10 or less" };
  const MODES = { teams: "Teams", bay2: "2v2 bays", bay3: "3v3 bays" };
  // Rough driving distance (yards) for a rank, used when a player's distance isn't filled in;
  // long hitters without a distance get +30.
  const DRIVE_BY_RANK = { 1: 170, 2: 190, 3: 210, 4: 230, 5: 250 };
  const driveOf = (p) => p.drive || DRIVE_BY_RANK[p.rank] + (p.long ? 30 : 0);
  const GROUP_COLORS = ["#1c5fbf", "#7a2fa8", "#c8641e", "#0f8b8d", "#b0306a", "#5b6b12"];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  let state = load();
  let editing = null;
  let readOnly = false;
  let mounted = false;

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return normalize({}); }
  }
  function normalize(s) {
    // regulars: golfers who come most weeks, kept between games so they can be added with one tap.
    // The first time, the list starts with the scramble's regulars.
    return { players: s.players || [], regulars: updateRegulars(s), regularsStarted: true, regularsSeed: 4, teamCount: s.teamCount || 2, mode: MODES[s.mode] ? s.mode : "teams",
      result: s.result || (s.teams ? { mode: "teams", teams: s.teams, bays: null } : null) };
  }
  // notify=false for data that came from the cloud, so it isn't treated as a new edit.
  function save(notify = true) {
    if (readOnly) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
    if (notify) window.dispatchEvent(new Event("data-changed"));
  }

  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Partners ----------
  // Players who must play together share a `group` id.
  const groupOf = (name) => state.players.find((p) => p.name === name)?.group;
  const mates = (p) => p.group ? state.players.filter((q) => q.group === p.group && q !== p) : [];
  function groupLabels() {
    const ids = [...new Set(state.players.map((p) => p.group).filter(Boolean))];
    return Object.fromEntries(ids.map((g, i) => [g, { letter: String.fromCharCode(65 + (i % 26)), color: GROUP_COLORS[i % GROUP_COLORS.length] }]));
  }
  // A group that is down to one player isn't a group any more.
  function tidyGroups() {
    const counts = {};
    for (const p of state.players) if (p.group) counts[p.group] = (counts[p.group] || 0) + 1;
    for (const p of state.players) if (p.group && counts[p.group] < 2) delete p.group;
  }

  // ---------- Building teams ----------
  const split = (n, count) => Array.from({ length: count }, (_, i) => Math.floor(n / count) + (i < n % count ? 1 : 0));

  // Team sizes for a format: N teams, or as many full teams of 2 / 3 as possible (leftover
  // players make some teams one bigger — never a team smaller than the format).
  function sizesFor(mode, n) {
    if (mode === "teams") return split(n, Math.max(2, Math.min(state.teamCount, n)));
    const s = mode === "bay2" ? 2 : 3;
    return split(n, Math.max(2, Math.floor(n / s)));
  }
  // Which teams share a bay: biggest teams together, two per bay; with an odd number of
  // teams the last bay has three (e.g. 2v2v2).
  function bayLayout(sizes) {
    const order = sizes.map((_, i) => i).sort((a, b) => sizes[b] - sizes[a]);
    const bays = [];
    for (let k = 0; k < order.length; k += 2) bays.push(order.slice(k, k + 2));
    if (bays.length > 1 && bays[bays.length - 1].length === 1) bays[bays.length - 2].push(bays.pop()[0]);
    return bays;
  }

  // Splits players into teams of the given sizes. Partners stay together; top players are spread
  // one per team first; everyone else goes strongest-first to the team furthest below its fair
  // share; then whole units (a single player or a set of partners) are swapped between teams while
  // that narrows the gap between the strongest and weakest team's average rank.
  function buildTeams(players, sizes, warnings, bays = null) {
    const count = sizes.length;
    const biggest = Math.max(...sizes);
    // An ace counts as stronger than a 5 and is spread out like a top player.
    const eff = (p) => (p.ace ? 6.5 : p.rank);
    const rank = (u) => u.reduce((s, p) => s + eff(p), 0);
    const tops = (u) => u.filter((p) => p.top || p.ace).length;
    const leads = (u) => u.filter((p) => p.leader).length;
    const longs = (u) => u.filter((p) => p.long).length;

    const groups = new Map();
    let units = [];
    for (const p of players) {
      if (!p.group) { units.push([p]); continue; }
      if (!groups.has(p.group)) { groups.set(p.group, []); units.push(groups.get(p.group)); }
      groups.get(p.group).push(p);
    }
    units = units.flatMap((u) => {
      if (u.length <= biggest) return [u];
      warnings.push(`${u.map((p) => p.name).join(" + ")} can't all fit on one team of ${biggest}, so they were split up.`);
      return Array.from({ length: Math.ceil(u.length / biggest) }, (_, i) => u.slice(i * biggest, (i + 1) * biggest));
    });

    const teams = sizes.map(() => []); // each team is a list of units
    const size = (t) => t.reduce((s, u) => s + u.length, 0);
    const total = (t) => t.reduce((s, u) => s + rank(u), 0);
    const teamTops = (t) => t.reduce((s, u) => s + tops(u), 0);
    const teamLongs = (t) => t.reduce((s, u) => s + longs(u), 0);
    const teamLeads = (t) => t.reduce((s, u) => s + leads(u), 0);
    function place(u) {
      const open = teams.map((t, i) => ({ i, room: sizes[i] - size(t) })).filter((x) => x.room >= u.length);
      if (!open.length) { // no team has room for the whole unit (rare): seat them one by one
        warnings.push(`${u.map((p) => p.name).join(" + ")} couldn't fit on one team, so they were split up.`);
        for (const p of u) place([p]);
        return;
      }
      const best = open.sort((a, b) =>
        (tops(u) ? teamTops(teams[a.i]) - teamTops(teams[b.i]) : 0) ||
        (leads(u) ? teamLeads(teams[a.i]) - teamLeads(teams[b.i]) : 0) ||
        (longs(u) ? teamLongs(teams[a.i]) - teamLongs(teams[b.i]) : 0) ||
        total(teams[a.i]) / sizes[a.i] - total(teams[b.i]) / sizes[b.i] ||
        b.room - a.room || Math.random() - 0.5)[0];
      teams[best.i].push(u);
    }
    // Units with a top player first (to spread them), then long hitters, then partners (harder to fit), then strongest.
    shuffle(units)
      .sort((a, b) => (tops(b) > 0) - (tops(a) > 0) || (leads(b) > 0) - (leads(a) > 0) || (longs(b) > 0) - (longs(a) > 0) || b.length - a.length || rank(b) / b.length - rank(a) / a.length)
      .forEach(place);

    const avg = (t) => total(t) / Math.max(size(t), 1);
    // In a scramble everyone plays the best drive, so each team's longest drive matters most, then the average.
    // 60 yards of difference counts about the same as 1 rank.
    const members = (t) => t.flat();
    const best = (t) => Math.max(...members(t).map(driveOf), 0);
    const avgDrive = (t) => members(t).reduce((s, p) => s + driveOf(p), 0) / Math.max(size(t), 1);
    const range = (vals) => Math.max(...vals) - Math.min(...vals);
    const gap = (ids) => range(ids.map((i) => avg(teams[i]))) +
      range(ids.map((i) => best(teams[i]))) / 60 + range(ids.map((i) => avgDrive(teams[i]))) / 120;
    // Teams: gap between the strongest and weakest team. Bays: the biggest gap inside any bay
    // (then the total, so every bay gets as even as it can).
    const all = teams.map((_, i) => i);
    // Rules that come before evenness: an ace's team gets at least 2 players ranked 1–2 (as many as there are),
    // and every team gets a leader when there are enough leaders.
    const everyone = teams.flat(2);
    const lowCount = everyone.filter((p) => !p.ace && p.rank <= 2).length;
    const aceCount = everyone.filter((p) => p.ace).length;
    const lowsPerAce = aceCount ? Math.min(2, Math.floor(lowCount / aceCount), Math.min(...sizes) - 1) : 0; // a 2-player team only has room for 1
    const leaderRule = everyone.filter((p) => p.leader).length >= count;
    const rules = () => teams.reduce((pen, t) => {
      const ppl = t.flat(), aces = ppl.filter((p) => p.ace).length;
      const lows = ppl.filter((p) => !p.ace && p.rank <= 2).length;
      return pen + Math.max(0, aces * lowsPerAce - lows) + (leaderRule && !ppl.some((p) => p.leader) ? 1 : 0);
    }, 0);
    const even = bays
      ? () => { const g = bays.map(gap); return Math.max(...g) * 1000 + g.reduce((a, b) => a + b, 0) + gap(all) / 1000; }
      : () => gap(all);
    const spread = () => rules() * 1e7 + even();
    for (let round = 0; round < 200; round++) {
      let low = spread(), swap = null;
      for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++)
        for (let x = 0; x < teams[i].length; x++) for (let y = 0; y < teams[j].length; y++) {
          const u = teams[i][x], v = teams[j][y];
          if (u.length !== v.length || tops(u) !== tops(v) || longs(u) !== longs(v) || (!leaderRule && leads(u) !== leads(v)) ||
              rank(u) === rank(v) && u.reduce((a, p) => a + driveOf(p), 0) === v.reduce((a, p) => a + driveOf(p), 0)) continue;
          teams[i][x] = v; teams[j][y] = u;
          const s = spread();
          if (s < low - 1e-9) { low = s; swap = [i, x, j, y]; }
          teams[i][x] = u; teams[j][y] = v;
        }
      // Bays: also try moving a whole team into another bay (swapping it with a same-size team).
      if (bays) for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
        if (sizes[i] !== sizes[j] || bays.some((b) => b.includes(i) && b.includes(j))) continue;
        [teams[i], teams[j]] = [teams[j], teams[i]];
        const s = spread();
        if (s < low - 1e-9) { low = s; swap = [i, null, j, null]; }
        [teams[i], teams[j]] = [teams[j], teams[i]];
      }
      if (!swap) break;
      const [i, x, j, y] = swap;
      if (x === null) [teams[i], teams[j]] = [teams[j], teams[i]];
      else [teams[i][x], teams[j][y]] = [teams[j][y], teams[i][x]];
    }
    return teams.map((t) => t.flat());
  }


  // ---------- Page ----------
  function mount() {
    $("#golfView").innerHTML = `
      <header>
        <h1>⛳ Golf Scramble</h1>
        <p class="sub">Add your golfers, rank them 1–5 (5 = strongest), then split them into balanced teams or 2v2 / 3v3 bay games.</p>
        <div class="stats" id="golfStats"></div>
      </header>
      <main class="biz">
        <div class="golf-steps" id="golfSteps" role="tablist">
          <button type="button" data-step="0" class="active">① Players <span id="golfStepCount"></span></button>
          <button type="button" data-step="1">② Teams</button>
        </div>
        <div class="golf-cols" id="golfCols">
          <section class="panel">
            <div class="golf-panel-head"><h2>Players</h2>
              <button type="button" id="golfNew" class="golf-new">🆕 New game</button></div>
            <div id="golfRegulars"></div>
            <form id="golfForm" class="golf-form">
              <label>Name <input name="name" placeholder="e.g. Sam" autocomplete="off" required></label>
              <label>Rank <select name="rank" required>
                <option value="">Pick…</option>
                ${[5, 4, 3, 2, 1].map((r) => `<option value="${r}">${RANKS[r]}</option>`).join("")}
              </select></label>
              <label class="golf-partner">🔗 Same team as <select name="partner"></select></label>
              <label class="golf-drive">🏌️ Driving distance <span class="golf-yd"><input type="number" name="drive" min="50" max="450" step="5" inputmode="numeric" placeholder="optional"> yd</span></label>
              <div class="golf-checks">
                <label class="golf-top"><input type="checkbox" name="top"> <span>⭐ Top player</span></label>
                <label class="golf-top"><input type="checkbox" name="long"> <span>💥 Long hitter</span></label>
                <label class="golf-top"><input type="checkbox" name="leader"> <span>🎖️ Leader</span></label>
                <label class="golf-top"><input type="checkbox" name="ace"> <span>👑 Ace <small class="meta">(better than every 5)</small></span></label>
                <label class="golf-top"><input type="checkbox" name="regular" checked> <span>📒 Save to regulars</span></label>
              </div>
              <div class="golf-form-actions">
                <button class="primary" id="golfAdd">Add player</button>
                <button type="button" id="golfCancel" hidden>Cancel</button>
              </div>
            </form>
            <p class="golf-toast" id="golfToast" aria-live="polite"></p>
            <p class="meta">🔗 Partners always end up on the same team. ⭐ Top players, 🎖️ leaders and 💥 long hitters are spread across teams (every team gets a leader when there are enough), and driving distances are evened out. 👑 An ace counts as stronger than a 5 and always gets 2 players ranked 1–2. All optional — without a distance, one is guessed from the rank.</p>
            <p class="sync-err" id="golfMsg"></p>
            <div id="golfList"></div>
            <button type="button" class="golf-next" id="golfNext">🏌️ Make teams →</button>
          </section>
          <section class="panel">
            <div class="golf-teams-head">
              <h2>Teams</h2>
              <div class="golf-modes" role="tablist">${Object.entries(MODES)
                .map(([k, v]) => `<button type="button" data-mode="${k}">${v}</button>`).join("")}</div>
              <label id="golfCountWrap">How many <select id="golfCount">${Array.from({ length: 11 }, (_, i) => i + 2)
                .map((n) => `<option value="${n}">${n} teams</option>`).join("")}</select></label>
              <span class="meta" id="golfPlan"></span>
              <button class="primary" id="golfGenerate">🏌️ Make teams</button>
              <button type="button" id="golfCopy">Copy</button>
            </div>
            <p class="sync-err" id="golfWarn"></p>
            <div id="golfTeams"></div>
          </section>
        </div>
      </main>`;
    $("#golfForm").addEventListener("submit", submit);
    $("#golfCancel").addEventListener("click", stopEdit);
    $("#golfCount").addEventListener("change", (e) => { state.teamCount = +e.target.value; save(); render(); });
    $(".golf-modes").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mode]");
      if (b && !readOnly) { state.mode = b.dataset.mode; save(); render(); }
    });
    $("#golfGenerate").addEventListener("click", generate);
    // Phones: Players and Teams are two screens side by side — swipe or tap the steps.
    const cols = $("#golfCols");
    const goStep = (i) => { cols.scrollTo({ left: i * cols.clientWidth, behavior: "smooth" }); $("#golfSteps").scrollIntoView({ behavior: "smooth", block: "start" }); };
    $("#golfSteps").addEventListener("click", (e) => { const b = e.target.closest("[data-step]"); if (b) goStep(+b.dataset.step); });
    cols.addEventListener("scroll", () => {
      const i = Math.round(cols.scrollLeft / Math.max(cols.clientWidth, 1));
      document.querySelectorAll("#golfSteps button").forEach((b) => b.classList.toggle("active", +b.dataset.step === i));
    }, { passive: true });
    $("#golfNext").addEventListener("click", () => { generate(); if (state.result) goStep(1); });
    $("#golfCopy").addEventListener("click", copyTeams);
    $("#golfList").addEventListener("click", (e) => {
      const row = e.target.closest("[data-i]");
      if (!row || readOnly) return;
      const i = +row.dataset.i;
      if (e.target.closest(".golf-edit")) startEdit(i);
      if (e.target.closest(".golf-del")) {
        state.players.splice(i, 1);
        tidyGroups();
        state.result = null;
        if (editing === i) stopEdit(); else if (editing > i) editing--;
        save(); render();
      }
    });
    // New game: clear this week's players and teams; regulars stay.
    $("#golfNew").addEventListener("click", () => {
      if (readOnly || !state.players.length && !state.result) return;
      if (!confirm("Start a new game? This clears this week's players and teams. Your regulars stay saved.")) return;
      state.players = []; state.result = null; stopEdit(); msg(""); save(); render();
    });
    $("#golfRegulars").addEventListener("click", (e) => {
      if (readOnly) return;
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.regdel != null) {
        const r = state.regulars[+b.dataset.regdel];
        if (confirm(`Remove ${r.name} from your regulars? (They stay in this week's game if they're in it.)`)) {
          if (editingReg === +b.dataset.regdel) stopEdit();
          state.regulars.splice(+b.dataset.regdel, 1); save(); render();
        }
        return;
      }
      if (b.dataset.regedit != null) return startEditRegular(+b.dataset.regedit);
      if (b.dataset.reg != null) {
        const r = state.regulars[+b.dataset.reg];
        if (inGame(r.name)) return;
        state.players.push(playerFrom(r)); state.result = null; save(); render();
      }
      if (b.id === "golfAddAll") {
        const add = state.regulars.filter((r) => !inGame(r.name));
        if (!add.length) return;
        state.players.push(...add.map(playerFrom)); state.result = null; save(); render();
      }
      if (b.id === "golfRegEdit") { regEditing = !regEditing; render(); }
    });
  }

  // ---------- Regulars ----------
  let regEditing = false;
  let editingReg = null; // index of the regular being edited in the form (not part of this game's list)
  function startEditRegular(i) {
    stopEdit();
    editingReg = i;
    const f = $("#golfForm"), r = state.regulars[i];
    f.name.value = r.name; f.rank.value = r.rank; f.top.checked = !!r.top; f.long.checked = !!r.long; f.drive.value = r.drive || "";
    f.ace.checked = !!r.ace; f.leader.checked = !!r.leader;
    f.regular.checked = true; f.regular.disabled = true;
    $("#golfAdd").textContent = "Save regular";
    $("#golfCancel").hidden = false;
    f.classList.add("editing");
    msg(`Editing ${r.name} in your regulars${inGame(r.name) ? " (also updates them in this game)" : ""}.`);
    f.scrollIntoView({ behavior: "smooth", block: "center" });
    f.name.focus({ preventScroll: true });
  }
  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const inGame = (name) => state.players.some((p) => sameName(p.name, name));
  const regularIndex = (name) => state.regulars.findIndex((r) => sameName(r.name, name));
  const flagsOf = (x) => ({ top: !!x.top, ...(x.long && { long: true }), ...(x.ace && { ace: true }), ...(x.leader && { leader: true }) });
  const formFlags = (f) => flagsOf({ top: f.top.checked, long: f.long.checked, ace: f.ace.checked, leader: f.leader.checked });
  const badges = (x) => `${x.ace ? " 👑" : ""}${x.top ? " ⭐" : ""}${x.leader ? " 🎖️" : ""}${x.long ? " 💥" : ""}`;
  const playerFrom = (r) => ({ name: r.name, rank: r.rank, ...flagsOf(r), ...(r.drive && { drive: r.drive }) });
  // Add or update a regular (renaming keeps the same entry).
  function saveRegular(p, oldName = p.name) {
    const entry = { name: p.name, rank: p.rank, ...flagsOf(p), ...(p.drive && { drive: p.drive }) };
    const i = regularIndex(oldName) >= 0 ? regularIndex(oldName) : regularIndex(p.name);
    if (i >= 0) state.regulars[i] = entry; else state.regulars.push(entry);
    state.regulars.sort((a, b) => a.name.localeCompare(b.name));
  }
  function renderRegulars() {
    const R = state.regulars;
    if (readOnly) { $("#golfRegulars").innerHTML = ""; return; }
    const waiting = R.filter((r) => !inGame(r.name)).length;
    $("#golfRegulars").innerHTML = `<div class="golf-regs">
      <div class="golf-regs-head"><b>📒 Regulars</b><span class="meta">${R.length ? (regEditing ? "Tap a name to edit, ✕ to remove" : "Tap a name to add them to this game") : ""}</span>
        ${R.length ? `<span class="golf-regs-btns">${waiting && !regEditing ? `<button type="button" id="golfAddAll">＋ Add all (${waiting})</button>` : ""}
          <button type="button" id="golfRegEdit">${regEditing ? "Done" : "Edit list"}</button></span>` : ""}</div>
      ${R.length ? `<div class="golf-reg-list ${regEditing ? "editing" : ""}">${R.map((r, i) => {
        const here = inGame(r.name);
        if (regEditing) return `<span class="golf-reg editable${editingReg === i ? " current" : ""}">
          <button type="button" data-regedit="${i}" class="golf-reg-name"><span class="golf-rank r${r.rank}">${r.rank}</span>${esc(r.name)}${badges(r)} ✏️</button>
          <button type="button" data-regdel="${i}" class="golf-reg-x" aria-label="Remove ${esc(r.name)} from regulars">✕</button></span>`;
        return `<button type="button" class="golf-reg ${here && !regEditing ? "here" : ""}" data-reg="${i}" ${here && !regEditing ? 'aria-disabled="true"' : ""}>
          <span class="golf-rank r${r.rank}">${r.rank}</span>${esc(r.name)}${badges(r)}
          <span class="golf-reg-mark">${regEditing ? "✕" : here ? "✓" : "＋"}</span></button>`;
      }).join("")}</div>`
      : `<p class="meta">No regulars yet. Add a player below with "📒 Save to regulars" ticked and they'll be here next week.</p>`}
    </div>`;
  }

  function msg(text) { $("#golfMsg").textContent = text || ""; }

  function partnerOptions(selfName, chosen) {
    $("#golfForm").partner.innerHTML = `<option value="">Nobody</option>` + state.players
      .filter((p) => p.name !== selfName)
      .map((p) => `<option value="${esc(p.name)}" ${p.name === chosen ? "selected" : ""}>${esc(p.name)}${mates(p).length ? ` (with ${esc(mates(p).map((m) => m.name).join(", "))})` : ""}</option>`)
      .join("");
  }

  function submit(e) {
    e.preventDefault();
    const f = e.target;
    const name = f.name.value.trim();
    const rank = +f.rank.value;
    if (!name || !rank) return msg("Add a name and pick a rank.");
    if (editingReg != null) { // editing a saved regular
      const clash = state.regulars.findIndex((r, i) => i !== editingReg && sameName(r.name, name));
      if (clash >= 0) return msg(`${name} is already one of your regulars.`);
      const d = Math.round(+f.drive.value) || 0;
      if (d && (d < 50 || d > 450)) return msg("Driving distance should be in yards (e.g. 230).");
      const old = state.regulars[editingReg];
      const entry = { name, rank, ...formFlags(f), ...(d && { drive: d }) };
      const gi = state.players.findIndex((p) => sameName(p.name, old.name));
      if (gi >= 0) { state.players[gi] = { ...entry, ...(state.players[gi].group && { group: state.players[gi].group }) }; state.result = null; }
      state.regulars[editingReg] = entry;
      state.regulars.sort((a, b) => a.name.localeCompare(b.name));
      stopEdit(); msg(`Saved ${name} ✓`); save(); render();
      return;
    }
    const dupe = state.players.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
    if (dupe >= 0 && dupe !== editing) return msg(`${name} is already on the list.`);
    const old = editing != null ? state.players[editing] : null;
    const drive = Math.round(+f.drive.value) || 0;
    if (drive && (drive < 50 || drive > 450)) return msg("Driving distance should be in yards (e.g. 230).");
    const player = { name, rank, ...formFlags(f), ...(drive && { drive }) };
    const partner = f.partner.value;
    if (partner) {
      // Join the partner's group, or start a new one with them.
      const p = state.players.find((q) => q.name === partner);
      p.group ||= `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      player.group = p.group;
    }
    if (old) state.players[editing] = player; else state.players.push(player);
    // Keep regulars up to date (rank, distance…), or save a new one.
    if (f.regular.checked) saveRegular(player, old?.name);
    tidyGroups();
    state.result = null;
    stopEdit();
    msg("");
    save(); render();
    // Quick entry: a little slide + "added" note, ready for the next name.
    if (!old) {
      f.classList.remove("added"); void f.offsetWidth; f.classList.add("added");
      const t = $("#golfToast"); t.textContent = `✓ ${name} added — next player`; t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
    }
    f.name.focus();
  }

  function startEdit(i) {
    editing = i;
    const f = $("#golfForm"), p = state.players[i];
    f.name.value = p.name; f.rank.value = p.rank; f.top.checked = p.top; f.long.checked = !!p.long; f.drive.value = p.drive || "";
    f.ace.checked = !!p.ace; f.leader.checked = !!p.leader;
    f.regular.checked = regularIndex(p.name) >= 0;
    partnerOptions(p.name, mates(p)[0]?.name || "");
    $("#golfAdd").textContent = "Save changes";
    $("#golfCancel").hidden = false;
    f.classList.add("editing");
    f.name.focus();
  }
  function stopEdit() {
    editing = null;
    editingReg = null;
    const f = $("#golfForm");
    f.reset();
    f.regular.disabled = false;
    partnerOptions("", "");
    $("#golfAdd").textContent = "Add player";
    $("#golfCancel").hidden = true;
    f.classList.remove("editing");
  }

  function generate() {
    const n = state.players.length;
    const min = state.mode === "teams" ? 2 : 4;
    if (n < min) return msg(`Add at least ${min} players first.`);
    const sizes = sizesFor(state.mode, n);
    const bays = state.mode === "teams" ? null : bayLayout(sizes);
    const warnings = [];
    const teams = buildTeams(state.players, sizes, warnings, bays);
    const tops = state.players.filter((p) => p.top).length;
    if (tops && tops < teams.length) warnings.push(`Only ${tops} top player${tops > 1 ? "s" : ""} for ${teams.length} teams — some teams won't have one.`);
    const aces = state.players.filter((p) => p.ace), lows = state.players.filter((p) => !p.ace && p.rank <= 2);
    if (aces.length && lows.length < aces.length * 2)
      warnings.push(`👑 ${aces.map((p) => p.name).join(" & ")} should get 2 players ranked 1–2, but there ${lows.length === 1 ? "is only 1" : `are only ${lows.length}`} in this game.`);
    const leaders = state.players.filter((p) => p.leader).length;
    if (leaders && leaders < teams.length) warnings.push(`Only ${leaders} leader${leaders > 1 ? "s" : ""} for ${teams.length} teams — some teams won't have one.`);
    const longs = state.players.filter((p) => p.long).length;
    if (longs && longs < teams.length) warnings.push(`Only ${longs} long hitter${longs > 1 ? "s" : ""} for ${teams.length} teams — some teams won't have one.`);
    state.result = { mode: state.mode, teams, bays, warnings };
    msg("");
    save(); render();
  }

  const avgOf = (t) => t.reduce((s, p) => s + p.rank, 0) / t.length;
  const line = (t) => t.map((p) => `${p.name}${badges(p)} (${p.rank}${p.drive ? `, ${p.drive} yd` : ""})`).join(", ");
  const longest = (t) => Math.max(...t.map(driveOf));
  const avgDriveOf = (t) => t.reduce((s, p) => s + driveOf(p), 0) / t.length;
  const guessed = (t) => t.some((p) => !p.drive);
  const yd = (v, t) => `${guessed(t) ? "~" : ""}${Math.round(v)} yd`;
  function teamsText() {
    const r = state.result;
    if (!r) return "";
    if (!r.bays) return r.teams.map((t, i) => `Team ${i + 1}: ${line(t)}`).join("\n");
    return r.bays.map((ids, k) => `Bay ${k + 1}: ${ids.map((i) => line(r.teams[i])).join("  vs  ")}`).join("\n");
  }
  async function copyTeams() {
    if (!state.result) return msg("Make teams first.");
    try { await navigator.clipboard.writeText(teamsText()); msg(""); alert("Teams copied — paste them in a message."); }
    catch { prompt("Copy the teams:", teamsText()); }
  }

  function planText() {
    const n = state.players.length;
    if (state.mode === "teams" || n < 4) return "";
    const sizes = sizesFor(state.mode, n);
    const bays = bayLayout(sizes);
    const shapes = {};
    for (const ids of bays) { const s = ids.map((i) => sizes[i]).join("v"); shapes[s] = (shapes[s] || 0) + 1; }
    return `${n} players → ${bays.length} bay${bays.length > 1 ? "s" : ""}: ${Object.entries(shapes).map(([s, c]) => `${c > 1 ? c + "× " : ""}${s}`).join(" + ")}`;
  }

  function teamCard(t, title, labels) {
    return `<div class="golf-team">
        <div class="golf-team-head"><b>${title}</b>
          <span class="meta">${t.length} players · avg ${avgOf(t).toFixed(1)}${t.some((p) => p.top) ? " · ⭐" : ""}${t.some((p) => p.long) ? ` · 💥${t.filter((p) => p.long).length > 1 ? "×" + t.filter((p) => p.long).length : ""}` : ""}</span></div>
        <div class="meta golf-drive-line">🏌️ longest drive ${yd(longest(t), t.filter((p) => driveOf(p) === longest(t)))} · avg ${yd(avgDriveOf(t), t)}</div>
        <ol>${[...t].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name)).map((p) => `<li>
          <span class="golf-rank r${p.rank}">${p.rank}</span> ${esc(p.name)}${badges(p)}${p.drive ? ` <span class="meta">${p.drive} yd</span>` : ""}${groupChip(p, labels)}</li>`).join("")}</ol>
      </div>`;
  }
  function groupChip(p, labels) {
    const g = p.group && labels[p.group];
    return g ? ` <span class="golf-group" style="background:${g.color}" title="Partners: ${esc([p, ...mates(p)].map((m) => m.name).join(", "))}">🔗${g.letter}</span>` : "";
  }

  function render() {
    if (!mounted) return;
    const P = state.players;
    const labels = groupLabels();
    const tops = P.filter((p) => p.top).length;
    const avg = P.length ? P.reduce((s, p) => s + p.rank, 0) / P.length : 0;
    const r = state.result;
    $("#golfStats").innerHTML = [
      [P.length, "Players"], [tops, "⭐ Top players"], [P.filter((p) => p.long).length, "💥 Long hitters"], [Object.keys(labels).length, "🔗 Partner groups"],
      [P.length ? avg.toFixed(1) : "—", "Average rank"], [r ? (r.bays ? `${r.bays.length} bays` : r.teams.length) : "—", r?.bays ? "Games" : "Teams made"],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
    if (editing == null) partnerOptions("", $("#golfForm").partner.value);
    $("#golfCount").value = state.teamCount;
    document.querySelectorAll(".golf-modes button").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));
    $("#golfCountWrap").hidden = state.mode !== "teams";
    $("#golfPlan").textContent = planText();

    renderRegulars();
    $("#golfNew").hidden = readOnly;
    $("#golfStepCount").textContent = P.length ? `(${P.length})` : "";
    $("#golfNext").hidden = readOnly || P.length < 2;
    $("#golfList").innerHTML = P.length ? `
      <div class="golf-list">${P.map((p, i) => `
        <div class="golf-row" data-i="${i}">
          <span class="golf-rank r${p.rank}" title="Rank ${p.rank}">${p.rank}</span>
          <span class="golf-name">${esc(p.name)}${badges(p)}${p.drive ? ` <span class="meta">${p.drive} yd</span>` : ""}${groupChip(p, labels)}${regularIndex(p.name) >= 0 ? ' <span class="golf-reg-badge" title="Saved in your regulars">📒</span>' : ""}</span>
          <button type="button" class="golf-edit">Edit</button>
          <button type="button" class="golf-del" aria-label="Remove ${esc(p.name)}">✕</button>
        </div>`).join("")}
      </div>`
      : `<p class="meta">No players yet — add everyone, then make teams.</p>`;

    $("#golfWarn").innerHTML = (r?.warnings || []).map(esc).join("<br>");
    if (!r) {
      const need = state.mode === "teams" ? 2 : 4;
      $("#golfTeams").innerHTML = `<p class="meta">${P.length < need ? `Add at least ${need} players.` : "Pick a format, then press Make teams."}</p>`;
      return;
    }
    const avgs = r.teams.map(avgOf);
    if (!r.bays) {
      const spread = Math.max(...avgs) - Math.min(...avgs);
      const drives = r.teams.map(longest), dgap = Math.max(...drives) - Math.min(...drives);
      $("#golfTeams").innerHTML = `
        <p class="golf-balance ${spread <= 0.5 ? "pos" : "warn"}">${spread <= 0.5 ? "✓ Balanced" : "≈ Close"} — average ranks within ${spread.toFixed(1)} of each other, longest drives within ${Math.round(dgap)} yd.
          Press Make teams again for a different mix.</p>
        <div class="golf-teams">${r.teams.map((t, i) => teamCard(t, `Team ${i + 1}`, labels)).join("")}</div>`;
      return;
    }
    const gaps = r.bays.map((ids) => { const a = ids.map((i) => avgs[i]); return Math.max(...a) - Math.min(...a); });
    const worst = Math.max(...gaps);
    const dworst = Math.max(...r.bays.map((ids) => { const d = ids.map((i) => longest(r.teams[i])); return Math.max(...d) - Math.min(...d); }));
    $("#golfTeams").innerHTML = `
      <p class="golf-balance ${worst <= 0.5 ? "pos" : "warn"}">${worst <= 0.5 ? "✓ Even games" : "≈ Close games"} — in every bay the teams' average ranks are within ${worst.toFixed(1)} and longest drives within ${Math.round(dworst)} yd.
        Press Make teams again for a different mix.</p>
      <div class="golf-bays">${r.bays.map((ids, k) => `
        <div class="golf-bay">
          <div class="golf-bay-head"><b>Bay ${k + 1}</b><span class="meta">${ids.map((i) => r.teams[i].length).join("v")}${gaps[k] <= 0.5 ? " · even" : ` · gap ${gaps[k].toFixed(1)}`}</span></div>
          <div class="golf-bay-teams">${ids.map((i, j) => teamCard(r.teams[i], `Team ${"ABC"[j]}`, labels)).join(`<span class="golf-vs">vs</span>`)}</div>
        </div>`).join("")}
      </div>`;
  }

  return {
    getData: () => state,
    setData(data, ro) {
      readOnly = ro;
      state = normalize(data || {});
      if (!ro) save(false);
      render();
    },
    show() {
      document.title = "Golf Scramble";
      if (!mounted) { mount(); mounted = true; }
      render();
    },
  };
})();
