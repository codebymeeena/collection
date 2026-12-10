// Wonton business tracker. A price list ("menu") holds each kind you sell — pork or chicken, frozen or
// cooked — with its own price and how it's sold (per dozen, half dozen, bag…). An order can have several
// kinds; each line keeps the price it was sold at, so changing the menu never rewrites old sales.
// Grocery receipts are split into food, supplies & containers, and other costs.
// Saved in this browser and synced with ☁ Sync.
const Dumplings = (() => {
  const KEY = "dumpling-business-v1";
  const DEFAULT_PRICE = 10;
  const FILLINGS = ["Pork", "Chicken", "Shrimp", "Beef", "Veggie", "Mixed"];
  const STYLES = ["Frozen", "Cooked"];
  // How a menu item is sold, and how many dozen that is (for "dozens sold" / cost per dozen).
  const UNITS = { "dozen": 1, "half dozen": 0.5, "piece": 1 / 12, "bag": null, "container": null, "tray": null };
  const COSTS = { food: "Food / groceries", supplies: "Supplies & containers", other: "Other (gas, equipment…)" };
  const CHANNELS = ["In person", "Instagram", "Facebook / Marketplace", "Text / iMessage", "Snapchat", "TikTok", "Friends & family", "Other"];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cad = (v) => (v < 0 ? "−" : "") + "CA$" + Math.abs(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  const round2 = (v) => Math.round(v * 100) / 100;
  const num = (n) => +(+n).toFixed(2);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let st = load();
  let filter = "all";
  let editing = null;
  let totalTouched = false; // true once the total has been typed by hand (e.g. a discount)
  let readOnly = false, mounted = false;

  const itemName = (i) => [i.filling, i.style && i.style.toLowerCase()].filter(Boolean).join(" · ") || "Wontons";
  const perUnit = (u) => `per ${u}`;
  const qtyText = (qty, unit) => `${num(qty)} ${unit === "piece" ? (qty === 1 ? "piece" : "pieces") : unit === "half dozen" ? `× half dozen` : unit + (qty !== 1 && !["dozen"].includes(unit) ? "s" : "")}`;
  function defaultMenu(price = DEFAULT_PRICE) {
    return ["Pork", "Chicken"].flatMap((f) => STYLES.map((s) => ({ id: `${f}-${s}`.toLowerCase(), filling: f, style: s, unit: "dozen", price })));
  }
  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return normalize({}); }
  }
  function normalize(d) {
    return {
      menu: Array.isArray(d.menu) && d.menu.length ? d.menu : defaultMenu(d.price > 0 ? +d.price : DEFAULT_PRICE),
      entries: Array.isArray(d.entries) ? d.entries : [],
    };
  }
  // notify=false for data that came from the cloud, so it isn't treated as a new edit.
  function save(notify = true) {
    if (readOnly) return;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {
      alert("Couldn't save in this browser (private window?). Use Backup so you don't lose it.");
    }
    if (notify) window.dispatchEvent(new Event("data-changed"));
  }

  // Orders: lines [{item, filling, style, unit, qty, price}]. The first version stored one flavour,
  // qty (dozens) and price per order.
  const linesOf = (e) => e.lines?.length ? e.lines
    : [{ item: "", filling: e.flavour || "", style: "", unit: "dozen", qty: e.qty || 0, price: e.price || 0 }];
  const dozensOf = (l) => (UNITS[l.unit] != null ? l.qty * UNITS[l.unit] : 0);
  const orderDozens = (e) => linesOf(e).reduce((t, l) => t + dozensOf(l), 0);
  const listTotal = (e) => round2(linesOf(e).reduce((t, l) => t + l.qty * l.price, 0));
  // Costs: parts {food, supplies, other}. The first version stored one category per expense.
  const OLD_CATS = { Ingredients: "food", Wrappers: "food", Packaging: "supplies" };
  const partsOf = (e) => e.parts || { [OLD_CATS[e.category] || "other"]: e.amount };
  const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
  const sales = () => st.entries.filter((e) => e.type === "sale");
  const expenses = () => st.entries.filter((e) => e.type === "expense");
  const unpaid = () => sales().filter((e) => !e.paid);
  const newest = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  const opt = (list, sel) => list.map((v) => `<option ${v === sel ? "selected" : ""}>${esc(v)}</option>`).join("");

  function mount() {
    $("#dumplingsView").innerHTML = `
      <header>
        <h1>🥟 Wonton Sales</h1>
        <p class="sub">Set a price for each kind, log orders and groceries — profit is worked out for you.</p>
        <div class="stats" id="dmpStats"></div>
      </header>
      <main class="biz">
        <section class="panel">
          <div class="biz-head"><h2>🏷️ Menu & prices</h2>
            <div class="biz-actions"><button type="button" id="dmpAddItem">+ Add a kind</button></div></div>
          <p class="meta">Each kind has its own price and how it's sold. New orders use these prices; changing one doesn't touch past orders.</p>
          <div id="dmpMenu" class="dmp-menu"></div>
        </section>
        <div class="biz-forms">
          <form class="panel" id="dmpSaleForm">
            <h2>💰 I sold wontons</h2>
            <label>Date <input type="date" name="date" required></label>
            <div class="row">
              <label>Customer's name <input name="customer" placeholder="e.g. Sam" autocomplete="off"></label>
              <label>Ordered via <select name="via"><option value="">—</option>${opt(CHANNELS)}</select></label>
            </div>
            <div class="biz-lines">
              <span class="biz-lines-head">🥟 What they got</span>
              <div id="dmpLines"></div>
              <button type="button" id="dmpAddLine" class="biz-add-line">+ Add another kind</button>
            </div>
            <label>Total (CA$) <input type="number" name="amount" min="0" step="0.01" required>
              <span class="meta dmp-hint" id="dmpTotalHint"></span></label>
            <label class="dmp-check"><input type="checkbox" name="paid" checked> Paid already</label>
            <label>Notes <input name="note" placeholder="e.g. pickup Saturday" autocomplete="off"></label>
            <button class="primary">Add sale</button>
          </form>
          <form class="panel" id="dmpExpenseForm">
            <h2>🛒 I bought groceries / supplies</h2>
            <label>Date <input type="date" name="date" required></label>
            <label>Store / what <input name="desc" placeholder="e.g. T&T — pork, wrappers, containers"></label>
            <p class="meta dmp-split-help">Split the receipt — fill in whichever apply:</p>
            ${Object.entries(COSTS).map(([k, l]) => `<label>${l} (CA$) <input type="number" name="${k}" min="0" step="0.01" placeholder="0.00"></label>`).join("")}
            <p class="meta" id="dmpExpTotal"></p>
            <button class="primary">Add expense</button>
          </form>
        </div>
        <section class="panel" id="dmpBreakdown"></section>
        <section class="panel">
          <div class="biz-head">
            <h2>History</h2>
            <div class="tabs" id="dmpFilter">
              <button data-f="all" class="active">All</button>
              <button data-f="sale">Sales</button>
              <button data-f="expense">Expenses</button>
              <button data-f="unpaid">Not paid</button>
            </div>
            <div class="biz-actions">
              <button type="button" id="dmpCsv">Download CSV</button>
              <button type="button" id="dmpBackup">Backup</button>
              <label class="import">Restore<input id="dmpRestore" type="file" accept="application/json" hidden></label>
            </div>
          </div>
          <div id="dmpList"></div>
        </section>
      </main>`;
    const sf = $("#dmpSaleForm"), ef = $("#dmpExpenseForm");
    resetSaleForm();
    resetExpenseForm();
    // Menu: edits save straight away.
    $("#dmpAddItem").addEventListener("click", () => {
      st.menu.push({ id: uid(), filling: "Pork", style: "Frozen", unit: "dozen", price: DEFAULT_PRICE });
      save(); renderMenu(); refreshLineOptions();
    });
    $("#dmpMenu").addEventListener("change", (e) => {
      const row = e.target.closest("[data-item]"), item = st.menu.find((i) => i.id === row?.dataset.item);
      if (!item || !e.target.name) return;
      item[e.target.name] = e.target.name === "price" ? Math.max(0, round2(+e.target.value || 0)) : e.target.value;
      save(); renderMenu(); refreshLineOptions();
    });
    $("#dmpMenu").addEventListener("click", (e) => {
      const row = e.target.closest("[data-item]");
      if (!row || !e.target.closest(".del")) return;
      const item = st.menu.find((i) => i.id === row.dataset.item);
      if (st.menu.length === 1) return alert("Keep at least one kind on the menu.");
      if (!confirm(`Remove ${itemName(item)} from the menu? Past orders keep it.`)) return;
      st.menu = st.menu.filter((i) => i !== item);
      save(); renderMenu(); refreshLineOptions();
    });
    // Order lines.
    $("#dmpAddLine").addEventListener("click", () => { addLine(); updateTotal(); });
    $("#dmpLines").addEventListener("change", (e) => {
      const div = e.target.closest(".dmp-line");
      if (e.target.matches(".l-item")) { // picking a kind fills in its current price
        const item = st.menu.find((i) => i.id === e.target.value);
        if (item) div.querySelector(".l-price").value = item.price;
        lineUnit(div);
      }
      updateTotal();
    });
    $("#dmpLines").addEventListener("input", updateTotal);
    $("#dmpLines").addEventListener("click", (e) => {
      const div = e.target.closest(".dmp-line");
      if (!div) return;
      const step = e.target.closest("[data-step]");
      if (step) { const q = div.querySelector(".l-qty"); q.value = Math.max(0.5, (+q.value || 0) + +step.dataset.step); updateTotal(); }
      if (e.target.closest(".line-del")) {
        div.remove();
        if (!$("#dmpLines").children.length) addLine();
        $("#dmpLines").classList.toggle("multi", $("#dmpLines").children.length > 1);
        updateTotal();
      }
    });
    sf.amount.addEventListener("input", () => { totalTouched = true; updateTotal(); });
    sf.addEventListener("submit", (e) => submit(e, "sale"));
    ef.addEventListener("submit", (e) => submit(e, "expense"));
    ef.addEventListener("input", expenseTotal);
    $("#dmpFilter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-f]");
      if (!b) return;
      filter = b.dataset.f;
      $("#dmpFilter").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
      renderList();
    });
    $("#dmpList").addEventListener("click", (e) => {
      const row = e.target.closest("[data-id]");
      if (!row || readOnly) return;
      const entry = st.entries.find((x) => x.id === row.dataset.id);
      if (e.target.matches(".del") && confirm(`Delete "${title(entry)}" (${cad(entry.amount)})?`)) {
        st.entries = st.entries.filter((x) => x !== entry);
        save(); render();
      }
      if (e.target.matches(".edit")) startEdit(entry);
      if (e.target.matches(".mark-paid")) { entry.paid = true; save(); render(); }
    });
    $("#dmpCsv").addEventListener("click", downloadCsv);
    $("#dmpBackup").addEventListener("click", () =>
      download(`wonton-sales-${today()}.json`, JSON.stringify(st, null, 1), "application/json"));
    $("#dmpRestore").addEventListener("change", restore);
  }

  // ---------- Menu ----------
  function renderMenu() {
    $("#dmpMenu").innerHTML = st.menu.map((i) => `
      <div class="dmp-item" data-item="${esc(i.id)}">
        <select name="filling" aria-label="Filling">${opt([...new Set([...FILLINGS, i.filling])], i.filling)}</select>
        <select name="style" aria-label="Frozen or cooked">${opt(STYLES, i.style)}</select>
        <label class="dmp-money">CA$<input type="number" name="price" min="0" step="0.01" value="${i.price}" aria-label="Price"></label>
        <select name="unit" aria-label="Sold per">${Object.keys(UNITS).map((u) => `<option value="${u}" ${u === i.unit ? "selected" : ""}>${perUnit(u)}</option>`).join("")}</select>
        <button type="button" class="del" aria-label="Remove">✕</button>
      </div>`).join("");
  }

  // ---------- Order lines ----------
  function itemOptions(sel, line) {
    const opts = st.menu.map((i) => `<option value="${esc(i.id)}" ${i.id === sel ? "selected" : ""}>${esc(itemName(i))} — ${cad(i.price)} ${perUnit(i.unit)}</option>`);
    // A kind that's no longer on the menu (editing an older order) stays pickable.
    if (line && !st.menu.some((i) => i.id === sel)) opts.unshift(`<option value="" selected>${esc(itemName(line))} (${line.unit})</option>`);
    return opts.join("");
  }
  function addLine(line) {
    const first = st.menu[0];
    const l = line || { item: first.id, qty: 1, price: first.price, unit: first.unit };
    const div = document.createElement("div");
    div.className = "dmp-line";
    if (line) div.dataset.old = JSON.stringify(line);
    div.innerHTML = `<select class="l-item" aria-label="Kind">${itemOptions(l.item, line)}</select>
      <div class="dmp-line-row">
        <span class="dmp-step"><button type="button" data-step="-1" aria-label="Less">−</button>
          <input type="number" class="l-qty" min="0.5" step="0.5" value="${l.qty}" inputmode="decimal" aria-label="How many">
          <button type="button" data-step="1" aria-label="More">+</button></span>
        <span class="meta l-unit"></span>
        <label class="dmp-money">@ CA$<input type="number" class="l-price" min="0" step="0.01" value="${l.price}" aria-label="Price each"></label>
        <button type="button" class="line-del" aria-label="Remove">✕</button>
      </div>`;
    $("#dmpLines").append(div);
    $("#dmpLines").classList.toggle("multi", $("#dmpLines").children.length > 1);
    lineUnit(div);
  }
  function lineUnit(div) {
    const item = st.menu.find((i) => i.id === div.querySelector(".l-item").value);
    const old = div.dataset.old && JSON.parse(div.dataset.old);
    div.querySelector(".l-unit").textContent = (item?.unit || old?.unit || "dozen") === "dozen" ? "dozen" : `× ${item?.unit || old?.unit}`;
  }
  function refreshLineOptions() {
    document.querySelectorAll("#dmpLines .dmp-line").forEach((div) => {
      const sel = div.querySelector(".l-item"), v = sel.value;
      sel.innerHTML = itemOptions(v || st.menu[0].id, div.dataset.old && !v ? JSON.parse(div.dataset.old) : null);
      lineUnit(div);
    });
    updateTotal();
  }
  function readLines() {
    return [...document.querySelectorAll("#dmpLines .dmp-line")].map((div) => {
      const id = div.querySelector(".l-item").value, item = st.menu.find((i) => i.id === id);
      const base = item ? { item: item.id, filling: item.filling, style: item.style, unit: item.unit } : JSON.parse(div.dataset.old || "{}");
      return { item: base.item || "", filling: base.filling || "", style: base.style || "", unit: base.unit || "dozen",
        qty: +div.querySelector(".l-qty").value || 0, price: round2(+div.querySelector(".l-price").value || 0) };
    }).filter((l) => l.qty > 0);
  }
  function updateTotal() {
    const f = $("#dmpSaleForm"), lines = readLines();
    const calc = round2(lines.reduce((t, l) => t + l.qty * l.price, 0));
    if (!totalTouched) f.amount.value = calc.toFixed(2);
    const diff = round2(+f.amount.value - calc);
    $("#dmpTotalHint").textContent = lines.map((l) => `${num(l.qty)} × ${cad(l.price)}`).join(" + ") + ` = ${cad(calc)}` +
      (totalTouched && diff ? ` · ${diff < 0 ? "discount" : "extra"} ${cad(Math.abs(diff))}` : "");
  }
  function resetSaleForm() {
    const f = $("#dmpSaleForm");
    f.reset();
    f.date.value = today();
    f.paid.checked = true;
    $("#dmpLines").innerHTML = "";
    addLine();
    totalTouched = false;
    updateTotal();
  }
  function resetExpenseForm() {
    const f = $("#dmpExpenseForm");
    f.reset();
    f.date.value = today();
    expenseTotal();
  }
  function expenseTotal() {
    const f = $("#dmpExpenseForm"), t = Object.keys(COSTS).reduce((s, k) => s + (+f[k].value || 0), 0);
    $("#dmpExpTotal").textContent = t ? `Receipt total: ${cad(t)}` : "";
  }

  const kindsText = (e) => linesOf(e).map((l) => `${qtyText(l.qty, l.unit)} ${itemName(l).toLowerCase()}`).join(" + ");
  const title = (e) => e.type === "sale" ? kindsText(e) || "Wontons"
    : e.desc || Object.entries(partsOf(e)).filter(([, v]) => v).map(([k]) => COSTS[k].split(" (")[0]).join(" + ");

  function submit(e, type) {
    e.preventDefault();
    const f = e.target;
    const base = { id: editing?.id || uid(), type, date: f.date.value };
    let entry;
    if (type === "sale") {
      const lines = readLines();
      if (!lines.length) return alert("Add what they got first.");
      entry = { ...base, amount: round2(+f.amount.value), lines, customer: f.customer.value.trim(), via: f.via.value,
        paid: f.paid.checked, note: f.note.value.trim() };
    } else {
      const parts = Object.fromEntries(Object.keys(COSTS).map((k) => [k, round2(+f[k].value || 0)]).filter(([, v]) => v > 0));
      const amount = round2(Object.values(parts).reduce((a, b) => a + b, 0));
      if (!amount) return alert("Enter at least one amount.");
      entry = { ...base, desc: f.desc.value.trim(), parts, amount };
    }
    if (editing) st.entries = st.entries.map((x) => (x.id === editing.id ? entry : x));
    else st.entries.push(entry);
    save();
    stopEdit();
    type === "sale" ? resetSaleForm() : resetExpenseForm();
    render();
  }
  function startEdit(entry) {
    stopEdit();
    editing = entry;
    const f = entry.type === "sale" ? $("#dmpSaleForm") : $("#dmpExpenseForm");
    f.date.value = entry.date;
    if (entry.type === "sale") {
      f.customer.value = entry.customer || ""; f.via.value = entry.via || ""; f.paid.checked = !!entry.paid; f.note.value = entry.note || "";
      $("#dmpLines").innerHTML = "";
      linesOf(entry).forEach((l) => addLine(l));
      f.amount.value = entry.amount.toFixed(2);
      totalTouched = listTotal(entry) !== entry.amount;
      updateTotal();
    } else {
      f.desc.value = entry.desc || "";
      const parts = partsOf(entry);
      for (const k of Object.keys(COSTS)) f[k].value = parts[k] || "";
      expenseTotal();
    }
    f.classList.add("editing");
    f.querySelector("button.primary").textContent = "Save changes";
    const c = Object.assign(document.createElement("button"), { type: "button", className: "cancel", textContent: "Cancel" });
    c.addEventListener("click", () => { stopEdit(); entry.type === "sale" ? resetSaleForm() : resetExpenseForm(); });
    f.append(c);
    f.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function stopEdit() {
    editing = null;
    for (const [id, label] of [["#dmpSaleForm", "Add sale"], ["#dmpExpenseForm", "Add expense"]]) {
      const f = $(id);
      f.classList.remove("editing");
      f.querySelector("button.primary").textContent = label;
      f.querySelector(".cancel")?.remove();
    }
  }

  // ---------- Summary ----------
  function render() {
    if (!mounted) return;
    const made = sum(sales()), spent = sum(expenses());
    const food = expenses().reduce((t, e) => t + (partsOf(e).food || 0), 0);
    const dozens = sales().reduce((t, e) => t + orderDozens(e), 0);
    const month = today().slice(0, 7), inMonth = (e) => e.date.startsWith(month);
    const monthProfit = sum(sales().filter(inMonth)) - sum(expenses().filter(inMonth));
    const owed = sum(unpaid());
    $("#dmpStats").innerHTML = [
      [cad(made - spent), "Profit (all time)", made - spent < 0 ? "neg" : "pos"],
      [cad(made), "Made from sales"],
      [cad(spent), "Spent (all costs)"],
      [num(dozens), "Dozens sold"],
      [dozens ? cad(food / dozens) : "—", "Food cost per dozen"],
      [dozens ? cad((made - spent) / dozens) : "—", "Profit per dozen", made - spent < 0 ? "neg" : "pos"],
      [cad(monthProfit), "Profit this month", monthProfit < 0 ? "neg" : "pos"],
      ...(owed ? [[cad(owed), `Not paid yet (${unpaid().length})`, "neg"]] : []),
    ].map(([v, l, cls]) => `<div class="stat ${cls || ""}"><b>${v}</b><span>${l}</span></div>`).join("");
    renderMenu();
    renderBreakdown(spent);
    renderList();
  }

  // Each line's share of its order's money (so discounts are spread fairly over the kinds in it).
  function eachLine(fn) {
    for (const e of sales()) {
      const list = listTotal(e), lines = linesOf(e);
      for (const l of lines) fn(l, e, list ? (e.amount * l.qty * l.price) / list : e.amount / lines.length);
    }
  }
  function renderBreakdown(spent) {
    const groups = (key) => {
      const out = {};
      eachLine((l, e, money) => { const g = (out[key(l)] ||= { made: 0, dozens: 0, qty: 0, unit: l.unit }); g.made += money; g.dozens += dozensOf(l); g.qty += l.qty; });
      return Object.entries(out).sort(([, a], [, b]) => b.made - a.made);
    };
    const byKind = groups((l) => `${itemName(l)} · ${perUnit(l.unit)}`);
    const byFilling = groups((l) => l.filling || "Not set");
    const byStyle = groups((l) => l.style || "Not set");
    const madeTotal = sum(sales());
    const parts = {};
    for (const e of expenses()) for (const [k, v] of Object.entries(partsOf(e))) parts[k] = (parts[k] || 0) + v;
    const byVia = {};
    for (const e of sales()) { const g = (byVia[e.via || "Not set"] ||= { count: 0, made: 0 }); g.count++; g.made += e.amount; }
    const customers = {};
    for (const e of sales().filter((x) => x.customer)) {
      const g = (customers[e.customer.trim().toLowerCase()] ||= { name: e.customer.trim(), count: 0, made: 0, dozens: 0 });
      g.count++; g.made += e.amount; g.dozens += orderDozens(e);
    }
    const months = {};
    for (const e of st.entries) {
      const m = (months[e.date.slice(0, 7)] ||= { made: 0, food: 0, supplies: 0, other: 0, dozens: 0 });
      if (e.type === "sale") { m.made += e.amount; m.dozens += orderDozens(e); }
      else for (const [k, v] of Object.entries(partsOf(e))) m[k] += v;
    }
    const bar = (label, value, pct) => `<div class="bar-row"><span>${esc(label)}</span><b>${value}</b></div>
      <div class="bar"><i style="width:${Math.round(pct)}%"></i></div>`;
    const moneyBars = (rows, extra) => rows.map(([k, v]) => bar(k, `${extra(v)}${cad(v.made)}`, madeTotal ? (100 * v.made) / madeTotal : 0)).join("");
    const amountOf = (v) => (v.dozens ? `${num(v.dozens)} dz · ` : `${qtyText(v.qty, v.unit)} · `);
    const maxVia = Math.max(0, ...Object.values(byVia).map((v) => v.made));
    const top = Object.values(customers).sort((a, b) => b.made - a.made).slice(0, 8);
    const none = `<p class="meta">No sales yet.</p>`;
    $("#dmpBreakdown").innerHTML = `
      <div class="biz-cols">
        <div><h2>Best sellers</h2>${byKind.length ? moneyBars(byKind, amountOf) : none}</div>
        <div><h2>Pork vs chicken</h2>${byFilling.length ? moneyBars(byFilling, amountOf) : none}
          <h2 class="dmp-sub">Frozen vs cooked</h2>${byStyle.length ? moneyBars(byStyle, amountOf) : none}</div>
        <div><h2>Where the money went</h2>
          ${spent ? Object.entries(COSTS).filter(([k]) => parts[k]).map(([k, l]) => bar(l, cad(parts[k]), (100 * parts[k]) / spent)).join("") : `<p class="meta">No expenses yet.</p>`}
          <h2 class="dmp-sub">Where orders come from</h2>
          ${Object.keys(byVia).length ? Object.entries(byVia).sort(([, a], [, b]) => b.made - a.made)
            .map(([k, v]) => bar(k, `${v.count} order${v.count > 1 ? "s" : ""} · ${cad(v.made)}`, maxVia ? (100 * v.made) / maxVia : 0)).join("") : none}</div>
        ${!readOnly && top.length ? `<div><h2>Top customers</h2><table class="biz-table">
          <tr><th>Customer</th><th>Orders</th><th>Dozens</th><th>Spent</th></tr>
          ${top.map((v) => `<tr><td>${esc(v.name)}</td><td>${v.count}</td><td>${num(v.dozens)}</td><td>${cad(v.made)}</td></tr>`).join("")}</table></div>` : ""}
      </div>
      ${Object.keys(months).length ? `<h2 class="dmp-months">By month</h2><div class="dmp-scroll"><table class="biz-table">
        <tr><th>Month</th><th>Dozens</th><th>Made</th><th>Food</th><th>Supplies</th><th>Other</th><th>Profit</th></tr>
        ${Object.entries(months).sort(([a], [b]) => b.localeCompare(a)).map(([m, v]) => { const p = v.made - v.food - v.supplies - v.other;
          return `<tr><td>${new Date(m + "-15").toLocaleDateString("en-CA", { month: "short", year: "numeric" })}</td>
          <td>${num(v.dozens)}</td><td>${cad(v.made)}</td><td>${cad(v.food)}</td><td>${cad(v.supplies)}</td><td>${cad(v.other)}</td>
          <td class="${p < 0 ? "neg" : "pos"}">${cad(p)}</td></tr>`; }).join("")}</table></div>` : ""}`;
  }

  function details(e) {
    if (e.type === "expense") {
      const parts = partsOf(e);
      return Object.entries(COSTS).filter(([k]) => parts[k]).map(([k, l]) => `${esc(l.split(" (")[0])} ${cad(parts[k])}`).join(" · ");
    }
    const bits = [linesOf(e).map((l) => `${num(l.qty)} × ${cad(l.price)}`).join(" + ")];
    if (listTotal(e) !== e.amount) bits.push(e.amount < listTotal(e) ? "discount" : "extra");
    if (!readOnly && (e.customer || e.via)) bits.push(`👤 ${[e.customer, e.via].filter(Boolean).map(esc).join(" · ")}`);
    if (!readOnly && e.note) bits.push(`📝 ${esc(e.note)}`);
    if (!e.paid) bits.push(`<b class="neg">not paid yet</b>`);
    return bits.join(" · ");
  }
  const entryRow = (e) => `
      <div class="biz-entry ${e.type}${e.type === "sale" && !e.paid ? " dmp-unpaid" : ""}" data-id="${esc(e.id)}">
        <span class="date">${esc(e.date)}</span>
        <span class="what"><b>${esc(title(e))}</b><span class="meta">${details(e)}</span></span>
        <span class="amt">${e.type === "sale" ? "+" : "−"}${cad(e.amount).replace("−", "")}</span>
        ${e.type === "sale" && !e.paid ? `<button class="mark-paid" title="Mark as paid">✓ Paid</button>` : ""}
        <button class="edit" title="Edit">Edit</button>
        <button class="del" title="Delete">✕</button>
      </div>`;
  function renderList() {
    const list = st.entries.filter((e) => filter === "all" || (filter === "unpaid" ? e.type === "sale" && !e.paid : e.type === filter)).sort(newest);
    $("#dmpList").innerHTML = list.length ? list.map(entryRow).join("")
      : `<p class="meta">${filter === "unpaid" ? "Everyone has paid 🎉" : "Nothing here yet — add a sale or an expense above."}</p>`;
  }

  function download(name, text, type) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click();
  }
  function downloadCsv() {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Type", "What", "Dozens", "Food (CAD)", "Supplies & containers (CAD)", "Other (CAD)", "Amount (CAD)", "Paid", "Customer", "Ordered via", "Notes"],
      ...[...st.entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
        if (e.type === "sale") return [e.date, "Sale", linesOf(e).map((l) => `${num(l.qty)} ${l.unit} ${itemName(l)} @ ${l.price}`).join("; "),
          num(orderDozens(e)), "", "", "", e.amount, e.paid ? "Yes" : "No", e.customer, e.via, e.note];
        const p = partsOf(e);
        return [e.date, "Expense", e.desc, "", -(p.food || 0), -(p.supplies || 0), -(p.other || 0), -e.amount, "", "", "", ""];
      })];
    download(`wonton-sales-${today()}.csv`, rows.map((r) => r.map(q).join(",")).join("\n"), "text/csv");
  }
  async function restore(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.entries)) throw new Error();
      if (st.entries.length && !confirm(`Replace your ${st.entries.length} entries with the ${data.entries.length} in this backup?`)) return;
      st = normalize(data);
      save(); render(); resetSaleForm();
    } catch { alert("That file isn't a wonton sales backup."); }
  }

  return {
    getData: () => st,
    setData(data, ro) {
      readOnly = ro;
      st = normalize(data || {});
      if (!ro) save(false);
      if (mounted) { if (!editing) resetSaleForm(); render(); }
    },
    show() {
      if (!mounted) { mount(); mounted = true; }
      document.title = "Wonton Sales";
      render();
    },
  };
})();
