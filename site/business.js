// Binder painting business tracker: supply costs in, binder sales out, profit.
// Everything is saved in this browser (localStorage); Backup / Restore move it between devices.
const Business = (() => {
  const KEY = "binder-business-v1";
  const BINDER_TYPES = ["4-pocket", "9-pocket", "12-pocket"];
  const BRANDS = ["Vault X", "Ultra PRO", "Ultimate Guard", "Dragon Shield", "Gamegenic", "BCW", "Monster Protectors", "Card Guard", "Amazon / no brand", "Other"];
  const COLOURS = ["Black", "White", "Grey", "Blue", "Navy", "Red", "Pink", "Purple", "Green", "Yellow", "Orange", "Brown", "Clear", "Multicolour"];
  const pocketsField = `<label>Pockets <select name="binderType">${BINDER_TYPES.map((t) => `<option ${t === "9-pocket" ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
  const toploaderField = `<label>Top loader <select name="toploader"><option value="">No</option><option value="yes">Yes</option></select></label>`;
  const brandField = `<label>Brand <select name="brand"><option value="">—</option>${BRANDS.map((b) => `<option>${b}</option>`).join("")}</select></label>`;
  const binderFields = `<div class="row">${pocketsField}${toploaderField}</div><div class="row">${brandField}`;
  const colourField = `<label>Colour <input name="color" list="bizColours" placeholder="e.g. Black" autocomplete="off"></label>`;
  // "Black 9-pocket" — what a binder is, for lists and labels.
  // Older entries stored "Top loader" (or 16/20-pocket) as the binder type.
  const isToploader = (e) => !!e.toploader || e.binderType === "Top loader";
  const pockets = (e) => (e.binderType === "Top loader" ? "" : e.binderType || "");
  // What a binder is, from a purchase (or the details an older sale was saved with).
  const binderLabel = (b) => [b.brand, b.color, pockets(b), isToploader(b) && "top loader"].filter(Boolean).join(" ");
  const binderType = (b) => [pockets(b) || "Pockets not set", isToploader(b) && "top loader"].filter(Boolean).join(" · ");
  const title = (e) => e.desc || (e.category === "Binders" && binderLabel(e) ? `${binderLabel(e)} binder${e.qty > 1 ? "s" : ""}` : e.category);
  const CATEGORIES = ["Binders", "Markers", "Paint & brushes", "Shipping & fees", "Other supplies"];
  const CHANNELS = ["Instagram", "Facebook / Marketplace", "TikTok", "Snapchat", "Text / iMessage", "Discord", "Kijiji", "In person", "Other"];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cad = (v) => (v < 0 ? "−" : "") + "CA$" + Math.abs(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  let entries = load();
  let orders = loadOrders(); // custom-order queue, see "Custom orders" below
  let filter = "all";
  let editing = null;
  let readOnly = false;

  function loadOrders() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}").orders || []; } catch { return []; }
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}").entries || []; } catch { return []; }
  }
  // notify=false for data that came from the cloud, so it isn't treated as a new edit.
  function save(notify = true) {
    if (readOnly) return;
    try { localStorage.setItem(KEY, JSON.stringify({ entries, orders })); } catch {
      alert("Couldn't save in this browser (private window?). Use Backup so you don't lose it.");
    }
    if (notify) window.dispatchEvent(new Event("data-changed"));
  }
  const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
  const sales = () => entries.filter((e) => e.type === "sale");
  const expenses = () => entries.filter((e) => e.type === "expense");

  // An order (sale) has one or more binder lines: { from: purchase id, own: true if the customer
  // brought it, qty }. Older sales stored a single binderFrom / ownBinder for all their binders.
  // A purchase of 3 binders for CA$60 costs CA$20 per binder sold from it; their own binder costs 0.
  const OWN = "own";
  const unitCost = (x) => x.amount / Math.max(x.qty, 1);
  const linesOf = (sale) => sale.lines?.length ? sale.lines
    : [{ from: sale.binderFrom || "", own: !!sale.ownBinder, qty: sale.qty || 1 }];
  const lineBuy = (line) => line.from && entries.find((x) => x.id === line.from && x.type === "expense");
  const lineCost = (line) => (line.own ? 0 : lineBuy(line) ? unitCost(lineBuy(line)) * line.qty : null);
  const saleCost = (sale) => {
    const costs = linesOf(sale).map(lineCost).filter((c) => c != null);
    return costs.length ? costs.reduce((a, b) => a + b, 0) : null;
  };
  // Pockets / colour / brand of one line: its purchase, or what an older unlinked sale was saved with.
  const lineDetails = (line, sale) => lineBuy(line) || (line.own ? {} : sale);
  const lineLabel = (line, sale) => line.own ? "their own binder" : binderLabel(lineDetails(line, sale));
  const salesFrom = (buy) => sales().filter((x) => linesOf(x).some((l) => l.from === buy.id));
  const usedFrom = (buy, except) => sales().filter((x) => x.id !== except)
    .reduce((t, x) => t + linesOf(x).filter((l) => l.from === buy.id).reduce((a, l) => a + l.qty, 0), 0);
  const who = (e) => [e.customer, e.via].filter(Boolean).join(" · ");
  function mount() {
    $("#businessView").innerHTML = `
      <header>
        <h1>Binder Business</h1>
        <p class="sub">Log what you spend on supplies and what you make from binders — profit is worked out for you.</p>
        <div class="stats" id="bizStats"></div>
      </header>
      <main class="biz">
        <section class="panel biz-orders" id="bizOrders"></section>
        <div class="biz-forms">
          <form class="panel" id="saleForm">
            <h2>💰 I sold a binder</h2>
            <label>Date <input type="date" name="date" required></label>
            <label>What did you make? <input name="desc" placeholder="e.g. Zoro binder" required></label>
            <div class="row">
              <label>Customer's name <input name="customer" placeholder="e.g. Sam" autocomplete="off"></label>
              <label>Messaged on <select name="via"><option value="">—</option>${CHANNELS.map((c) => `<option>${c}</option>`).join("")}</select></label>
            </div>
            <label>Their username / contact <input name="handle" placeholder="e.g. @sam.cards" autocomplete="off"></label>
            <div class="biz-lines">
              <span class="biz-lines-head">🔗 Binders in this order <span class="meta">— which binder and how many</span></span>
              <div id="saleLines"></div>
              <button type="button" id="addLine" class="biz-add-line">+ Add another binder</button>
            </div>
            <label>Paid for the whole order (CA$) <input type="number" name="amount" min="0" step="0.01" placeholder="0.00" required></label>
            <button class="primary">Add sale</button>
          </form>
          <form class="panel" id="expenseForm">
            <h2>🛒 I bought supplies</h2>
            <label>Date <input type="date" name="date" required></label>
            <label>Type <select name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select></label>
            <label class="not-binder">What <input name="desc" placeholder="e.g. Posca 12-pack"></label>
            <div class="binder-only">${binderFields}${colourField}</div></div>
            <div class="row">
              <label>Quantity <input type="number" name="qty" min="1" step="1" value="1" required></label>
              <label>Cost (CA$) <input type="number" name="amount" min="0" step="0.01" placeholder="0.00" required></label>
            </div>
            <button class="primary">Add expense</button>
          </form>
          <datalist id="bizColours">${COLOURS.map((c) => `<option value="${c}">`).join("")}</datalist>
        </div>
        <section class="panel" id="bizBreakdown"></section>
        <section class="panel">
          <div class="biz-head">
            <h2>History</h2>
            <div class="tabs" id="bizFilter">
              <button data-f="all" class="active">All</button>
              <button data-f="sale">Sales</button>
              <button data-f="expense">Expenses</button>
              <button data-f="binders">By binder</button>
              <button data-f="supplies">By supplies</button>
            </div>
            <div class="biz-actions">
              <button type="button" id="bizCsv">Download CSV</button>
              <button type="button" id="bizBackup">Backup</button>
              <label class="import">Restore<input id="bizRestore" type="file" accept="application/json" hidden></label>
            </div>
          </div>
          <div id="bizList"></div>
        </section>
        <p class="meta">Saved in this browser only. Tap <b>Backup</b> now and then (or before switching phone/computer) and <b>Restore</b> it on the other device.</p>
      </main>`;
    for (const f of ["#saleForm", "#expenseForm"]) $(f).date.value = today();
    $("#saleForm").addEventListener("submit", (e) => submit(e, "sale"));
    $("#expenseForm").addEventListener("submit", (e) => submit(e, "expense"));
    // Pockets / colour only matter for binder purchases.
    $("#expenseForm").category.addEventListener("change", showBinderFields);
    showBinderFields();
    // Binder lines: add, remove, and show what each picked binder is.
    $("#addLine").addEventListener("click", () => addLine());
    $("#saleLines").addEventListener("change", (e) => { const l = e.target.closest(".biz-line"); if (l) lineInfo(l); });
    $("#saleLines").addEventListener("click", (e) => {
      if (!e.target.closest(".line-del")) return;
      e.target.closest(".biz-line").remove();
      if (!$("#saleLines").children.length) addLine();
      $("#saleLines").classList.toggle("multi", $("#saleLines").children.length > 1);
    });
    $("#bizFilter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-f]");
      if (!b) return;
      filter = b.dataset.f;
      $("#bizFilter").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
      renderList();
    });
    $("#bizList").addEventListener("click", (e) => {
      const row = e.target.closest("[data-id]");
      if (!row) return;
      const entry = entries.find((x) => x.id === row.dataset.id);
      const linked = entry.type === "expense" ? salesFrom(entry).length : 0;
      const order = entry.orderId && orders.find((o) => o.id === entry.orderId);
      if (e.target.matches(".del") && confirm(`Delete "${title(entry)}" (${cad(entry.amount)})?` +
          (linked ? `\n${linked} sale${linked > 1 ? "s are" : " is"} linked to it and will be unlinked.` : "") +
          (order && order.status !== "done" ? `\nIts custom order for ${order.customer || "this customer"} will be removed from the queue too.` : ""))) {
        if (order) orders = orders.filter((o) => o !== order);
        for (const x of salesFrom(entry)) {
        x.lines = linesOf(x).map((l) => (l.from === entry.id ? { ...l, from: "" } : l));
        delete x.binderFrom;
      }
        entries = entries.filter((x) => x !== entry);
        save();
        render();
      }
      if (e.target.matches(".edit")) startEdit(entry);
    });
    $("#bizCsv").addEventListener("click", downloadCsv);
    $("#bizBackup").addEventListener("click", () =>
      download(`binder-business-${today()}.json`, JSON.stringify({ entries, orders }, null, 1), "application/json"));
    $("#bizRestore").addEventListener("change", restore);
    mountOrders();
  }

  function submit(e, type) {
    e.preventDefault();
    const f = e.target;
    const entry = {
      id: editing?.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      type,
      date: f.date.value,
      // Binder purchases are described by their pockets / top loader / brand / colour instead.
      desc: type === "expense" && f.category.value === "Binders" ? "" : f.desc.value.trim(),
      category: type === "sale" ? "Binder sale" : f.category.value,
      // Older sales keep the binder details they were saved with.
      ...(type === "sale" && editing && {
        binderType: editing.binderType, toploader: editing.toploader, brand: editing.brand, color: editing.color,
        orderId: editing.orderId,
      }),
      ...(type === "expense" && f.category.value === "Binders" && {
        binderType: f.binderType.value,
        toploader: f.toploader.value === "yes" || undefined,
        brand: f.brand.value || undefined,
        color: f.color.value.trim() || undefined,
      }),
      ...(type === "sale" && {
        customer: f.customer.value.trim(),
        via: f.via.value,
        handle: f.handle.value.trim(),
        lines: readLines(),
      }),
      qty: type === "sale" ? readLines().reduce((t, l) => t + l.qty, 0) : Math.max(1, Math.floor(+f.qty.value) || 1),
      amount: Math.round((+f.amount.value || 0) * 100) / 100,
    };
    if (editing) entries = entries.map((x) => (x.id === editing.id ? entry : x));
    else entries.push(entry);
    stopEdit();
    f.reset();
    f.date.value = today();
    showBinderFields();
    if (type === "sale") setLines();
    save();
    render();
  }

  function startEdit(entry) {
    stopEdit();
    editing = entry;
    const f = entry.type === "sale" ? $("#saleForm") : $("#expenseForm");
    f.date.value = entry.date;
    f.desc.value = entry.desc;
    if (f.qty) f.qty.value = entry.qty;
    f.amount.value = entry.amount;
    if (f.category) { f.category.value = entry.category; showBinderFields(); fillBinder(f, entry); }
    if (entry.type === "sale") {
      f.customer.value = entry.customer || "";
      f.via.value = entry.via || "";
      f.handle.value = entry.handle || "";
      setLines(linesOf(entry), entry.id);
    }
    f.classList.add("editing");
    f.querySelector("button.primary").textContent = "Save changes";
    f.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  // Choices for one binder line: their own binder, then purchases with binders left, then used-up ones.
  // `left` counts exclude the order being edited, so its own binders don't count against it.
  function lineOptions(selected, saleId) {
    const buys = expenses().filter((x) => x.category === "Binders" || x.id === selected)
      .map((x) => ({ x, left: x.qty - usedFrom(x, saleId) }))
      .sort((a, b) => (b.left > 0) - (a.left > 0) || b.x.date.localeCompare(a.x.date));
    return `<option value="">Not linked</option><option value="${OWN}" ${selected === OWN ? "selected" : ""}>🙋 Customer brought their own binder</option>` +
      buys.map(({ x, left }) => `<option value="${esc(x.id)}" ${x.id === selected ? "selected" : ""}>${esc(x.date)} · ${esc([binderLabel(x), x.desc].filter(Boolean).join(" — ") || x.category)} · ${cad(unitCost(x))} each · ${left > 0 ? `${left} of ${x.qty} left` : "all used"}</option>`).join("") +
      (buys.length ? "" : `<option value="" disabled>Log a binder purchase under “I bought supplies” first</option>`);
  }
  function addLine(line = { from: "", own: false, qty: 1 }, saleId = editing?.id) {
    const div = document.createElement("div");
    div.className = "biz-line";
    div.innerHTML = `<select class="line-from" aria-label="Binder used">${lineOptions(line.own ? OWN : line.from || "", saleId)}</select>
      <input class="line-qty" type="number" min="1" step="1" value="${line.qty || 1}" aria-label="How many">
      <button type="button" class="line-del" aria-label="Remove this binder">✕</button>
      <p class="meta line-info"></p>`;
    $("#saleLines").append(div);
    $("#saleLines").classList.toggle("multi", $("#saleLines").children.length > 1);
    lineInfo(div);
  }
  function setLines(lines = [{ from: "", own: false, qty: 1 }], saleId = null) {
    $("#saleLines").innerHTML = "";
    for (const l of lines) addLine(l, saleId);
  }
  function readLines() {
    return [...$("#saleLines").children].map((d) => {
      const v = d.querySelector(".line-from").value;
      return { from: v && v !== OWN ? v : "", own: v === OWN, qty: Math.max(1, Math.floor(+d.querySelector(".line-qty").value) || 1) };
    });
  }
  // Refresh each line's choices (e.g. after a purchase is added) without losing what's picked.
  function refreshLines() {
    for (const d of $("#saleLines").children) {
      const sel = d.querySelector(".line-from"), v = sel.value;
      sel.innerHTML = lineOptions(v, editing?.id);
      sel.value = v;
      lineInfo(d);
    }
  }
  // Under each line: what that binder is and what it cost.
  function lineInfo(div) {
    const v = div.querySelector(".line-from").value;
    const buy = v && v !== OWN && entries.find((x) => x.id === v);
    div.querySelector(".line-info").textContent = buy ? `${binderLabel(buy) || "Binder"} · ${cad(unitCost(buy))} each` :
      v === OWN ? "They supplied this binder — no binder cost." : "Pick the binder you bought, to track its cost and details.";
  }
  // Puts a binder's pockets / top loader / brand / colour into a form (keeping odd old values selectable).
  function fillBinder(f, e) {
    const keep = (sel, value) => {
      if (value && ![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
      sel.value = value || sel.options[0].value;
    };
    keep(f.binderType, pockets(e) || "9-pocket");
    f.toploader.value = isToploader(e) ? "yes" : "";
    keep(f.brand, e.brand || "");
    f.color.value = e.color || "";
  }
  function showBinderFields() {
    const binders = $("#expenseForm").category.value === "Binders";
    $("#expenseForm .binder-only").hidden = !binders;
    $("#expenseForm .not-binder").hidden = binders;
  }
  function stopEdit() {
    editing = null;
    for (const [sel, label] of [["#saleForm", "Add sale"], ["#expenseForm", "Add expense"]]) {
      $(sel).classList.remove("editing");
      $(sel).querySelector("button.primary").textContent = label;
    }
  }

  function render() {
    const made = sum(sales());
    const spent = sum(expenses());
    const binders = sales().reduce((t, e) => t + e.qty, 0);
    const month = today().slice(0, 7);
    const inMonth = (e) => e.date.startsWith(month);
    const monthProfit = sum(sales().filter(inMonth)) - sum(expenses().filter(inMonth));
    $("#bizStats").innerHTML = [
      [cad(made - spent), "Profit (all time)", made - spent < 0 ? "neg" : "pos"],
      [cad(made), "Made from binders"],
      [cad(spent), "Spent on supplies"],
      [binders, "Binders sold"],
      [binders ? cad(made / binders) : "—", "Average per binder"],
      [cad(monthProfit), "Profit this month", monthProfit < 0 ? "neg" : "pos"],
      ...orderStats(),
    ].map(([v, l, cls]) => `<div class="stat ${cls || ""}"><b>${v}</b><span>${l}</span></div>`).join("");
    if (!$("#saleLines").children.length) setLines(); else refreshLines();
    renderOrders();
    renderBreakdown(spent);
    renderList();
  }

  function renderBreakdown(spent) {
    const byCat = CATEGORIES.map((c) => [c, sum(expenses().filter((e) => e.category === c))]).filter(([, v]) => v > 0);
    const months = {};
    for (const e of entries) {
      const m = (months[e.date.slice(0, 7)] ||= { made: 0, spent: 0 });
      e.type === "sale" ? (m.made += e.amount) : (m.spent += e.amount);
    }
    const monthRows = Object.entries(months).sort(([a], [b]) => b.localeCompare(a));
    const types = {};
    // Each binder line counts on its own; an order's money is shared out by number of binders.
    const eachLine = (fn) => { for (const e of sales()) for (const l of linesOf(e)) fn(l, e, (e.amount * l.qty) / Math.max(e.qty, 1)); };
    eachLine((l, e, made) => {
      const t = (types[l.own ? "Their own binder" : binderType(lineDetails(l, e))] ||= { count: 0, made: 0 });
      t.count += l.qty;
      t.made += made;
    });
    const typeRows = Object.entries(types).sort(([, a], [, b]) => b.made - a.made);
    const colours = {};
    eachLine((l, e, made) => {
      const c = (colours[l.own ? "Their own binder" : lineDetails(l, e).color || "Not set"] ||= { count: 0, made: 0 });
      c.count += l.qty;
      c.made += made;
    });
    const colourRows = Object.entries(colours).sort(([, a], [, b]) => b.count - a.count || b.made - a.made);
    const channels = {};
    for (const e of sales()) {
      const c = (channels[e.via || "Not set"] ||= { count: 0, made: 0 });
      c.count += 1;
      c.made += e.amount;
    }
    const channelRows = Object.entries(channels).sort(([, a], [, b]) => b.made - a.made);
    $("#bizBreakdown").innerHTML = `
      <div class="biz-cols">
        <div>
          <h2>Where the money went</h2>
          ${byCat.length ? byCat.map(([c, v]) => `
            <div class="bar-row"><span>${c}</span><b>${cad(v)}</b></div>
            <div class="bar"><i style="width:${(v / spent) * 100}%"></i></div>`).join("") : `<p class="meta">No expenses yet.</p>`}
        </div>
        <div>
          <h2>Sales by pockets</h2>
          ${typeRows.length ? `<table class="biz-table"><tr><th>Pockets</th><th>Sold</th><th>Made</th><th>Avg each</th></tr>
            ${typeRows.map(([t, v]) => `<tr><td>${esc(t)}</td><td>${v.count}</td><td>${cad(v.made)}</td><td>${cad(v.made / v.count)}</td></tr>`).join("")}
            </table>` : `<p class="meta">No sales yet.</p>`}
        </div>
        <div>
          <h2>Sales by colour</h2>
          ${colourRows.length ? `<table class="biz-table"><tr><th>Colour</th><th>Sold</th><th>Made</th></tr>
            ${colourRows.map(([c, v]) => `<tr><td>${esc(c)}</td><td>${v.count}</td><td>${cad(v.made)}</td></tr>`).join("")}
            </table>` : `<p class="meta">No sales yet.</p>`}
        </div>
        <div>
          <h2>Where customers came from</h2>
          ${channelRows.length ? `<table class="biz-table"><tr><th>Messaged on</th><th>Sales</th><th>Made</th></tr>
            ${channelRows.map(([c, v]) => `<tr><td>${esc(c)}</td><td>${v.count}</td><td>${cad(v.made)}</td></tr>`).join("")}
            </table>` : `<p class="meta">No sales yet.</p>`}
        </div>
        <div>
          <h2>By month</h2>
          ${monthRows.length ? `<table class="biz-table"><tr><th>Month</th><th>Made</th><th>Spent</th><th>Profit</th></tr>
            ${monthRows.map(([m, v]) => `<tr><td>${new Date(m + "-15").toLocaleDateString("en-CA", { month: "short", year: "numeric" })}</td>
              <td>${cad(v.made)}</td><td>${cad(v.spent)}</td><td class="${v.made - v.spent < 0 ? "neg" : "pos"}">${cad(v.made - v.spent)}</td></tr>`).join("")}
            </table>` : `<p class="meta">Nothing logged yet.</p>`}
        </div>
      </div>`;
  }

  const newest = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  const entryRow = (e) => `
      <div class="biz-entry ${e.type}" data-id="${esc(e.id)}">
        <span class="date">${esc(e.date)}</span>
        <span class="what"><b>${esc(title(e))}</b>
          <span class="meta">${e.type === "sale" ? saleDetails(e) : buyDetails(e)}</span></span>
        <span class="amt">${e.type === "sale" ? "+" : "−"}${cad(e.amount).replace("−", "")}</span>
        <button class="edit" title="Edit">Edit</button>
        <button class="del" title="Delete">✕</button>
      </div>`;

  function renderList() {
    if (filter === "binders") return renderByBinder();
    if (filter === "supplies") return renderBySupplies();
    const list = entries.filter((e) => filter === "all" || e.type === filter).sort(newest);
    $("#bizList").innerHTML = list.length ? list.map(entryRow).join("") : `<p class="meta">Nothing here yet — add a sale or an expense above.</p>`;
  }

  // One card per binder purchase: the orders that used its binders, what those binders brought in
  // (an order's money shared out by number of binders) and the profit after their cost.
  // Then the customer's-own and not-linked binders.
  function renderByBinder() {
    const cards = [];
    const orderRow = (sale, line, money, cost) => `
      <div class="biz-group-row">
        <span class="date">${esc(sale.date)}</span>
        <span class="what">${esc(sale.desc)}${!readOnly && sale.customer ? ` <span class="meta">· ${esc(sale.customer)}</span>` : ""}</span>
        <span class="meta">${line.qty} binder${line.qty > 1 ? "s" : ""}</span>
        <span class="amt pos">+${cad(money)}</span>
        ${cost != null ? `<span class="meta biz-group-profit">profit ${cad(money - cost)}</span>` : `<span></span>`}
      </div>`;
    const group = (head, rows, foot) => `<div class="biz-group">${head}${rows.join("") ||
      `<p class="meta biz-group-empty">No orders have used these yet.</p>`}${foot}</div>`;
    const linesWhere = (test) => sales().sort(newest).flatMap((sale) => linesOf(sale).filter(test)
      .map((line) => ({ sale, line, money: (sale.amount * line.qty) / Math.max(sale.qty, 1) })));

    for (const buy of expenses().filter((x) => x.category === "Binders").sort(newest)) {
      const used = linesWhere((l) => l.from === buy.id);
      const money = used.reduce((t, u) => t + u.money, 0);
      const count = used.reduce((t, u) => t + u.line.qty, 0);
      const cost = unitCost(buy) * count;
      cards.push(group(
        `<div class="biz-group-head" data-id="${esc(buy.id)}">
          <div><b>${esc(title(buy))}</b>
            <span class="meta">bought ${esc(buy.date)} · ${buy.qty} for ${cad(buy.amount)} (${cad(unitCost(buy))} each) · ${count} used, ${Math.max(buy.qty - count, 0)} left</span></div>
          <button class="edit" title="Edit">Edit</button><button class="del" title="Delete">✕</button>
        </div>`,
        used.map((u) => orderRow(u.sale, u.line, u.money, unitCost(buy) * u.line.qty)),
        count ? `<div class="biz-group-foot">Made ${cad(money)} from ${count} binder${count > 1 ? "s" : ""} · cost ${cad(cost)} ·
          profit <b class="${money - cost < 0 ? "neg" : "pos"}">${cad(money - cost)}</b></div>` : ""));
    }
    const own = linesWhere((l) => l.own);
    if (own.length) {
      const money = own.reduce((t, u) => t + u.money, 0);
      cards.push(group(`<div class="biz-group-head"><div><b>🙋 Customer's own binders</b><span class="meta">no binder cost</span></div></div>`,
        own.map((u) => orderRow(u.sale, u.line, u.money, 0)),
        `<div class="biz-group-foot">Made <b class="pos">${cad(money)}</b> from ${((n) => `${n} binder${n > 1 ? "s" : ""}`)(own.reduce((t, u) => t + u.line.qty, 0))}</div>`));
    }
    const loose = linesWhere((l) => !l.own && !lineBuy(l));
    if (loose.length) cards.push(group(`<div class="biz-group-head"><div><b>Not linked to a purchase</b>
        <span class="meta">edit these orders and pick the binder to see their profit</span></div></div>`,
      loose.map((u) => orderRow(u.sale, u.line, u.money, null)), ""));
    $("#bizList").innerHTML = cards.join("") || `<p class="meta">No binders yet — log a binder purchase under “I bought supplies”.</p>`;
  }

  // Everything except binders, grouped by type with a total for each.
  function renderBySupplies() {
    const groups = CATEGORIES.filter((c) => c !== "Binders")
      .map((c) => ({ c, items: expenses().filter((x) => x.category === c).sort(newest) }))
      .filter((g) => g.items.length)
      .sort((a, b) => sum(b.items) - sum(a.items));
    $("#bizList").innerHTML = groups.length ? groups.map(({ c, items }) => `
      <div class="biz-group">
        <div class="biz-group-head"><div><b>${esc(c)}</b><span class="meta">${items.length} purchase${items.length > 1 ? "s" : ""}</span></div>
          <b class="neg">−${cad(sum(items))}</b></div>
        ${items.map(entryRow).join("")}
      </div>`).join("") : `<p class="meta">No supplies yet (other than binders).</p>`;
  }

  function saleDetails(e) {
    const lines = linesOf(e);
    const what = lines.map((l) => (l.own ? `${l.qty} × their own binder`
      : lineLabel(l, e) ? `${l.qty} × ${esc(lineLabel(l, e))} binder${l.qty > 1 ? "s" : ""}` : `${l.qty} binder${l.qty > 1 ? "s" : ""}`));
    const bits = [lines.length > 1 ? `${e.qty} binders: ${what.join(" + ")}` : what[0]];
    const order = e.orderId && orders.find((o) => o.id === e.orderId);
    if (order) bits.push(order.status === "done" ? "🎨 custom order · paid in full"
      : `🎨 custom order · deposit so far, ${cad(order.price - order.deposit)} more at pickup (${order.status === "ready" ? "waiting for pickup" : "in the queue"})`);
    // Customer details stay private on view-only share links.
    if (!readOnly && (e.customer || e.via || e.handle))
      bits.push(`👤 ${[e.customer, e.via, e.handle].filter(Boolean).map(esc).join(" · ")}`);
    const cost = saleCost(e);
    const unknown = lines.some((l) => lineCost(l) == null);
    if (cost != null) bits.push(`<span class="biz-link">🔗 binder${e.qty > 1 ? "s" : ""} ${cad(cost)}${unknown ? " + unlinked" : ""} → profit <b class="${e.amount - cost < 0 ? "neg" : "pos"}">${cad(e.amount - cost)}</b>${unknown ? " (before unlinked binders)" : ""}</span>`);
    return bits.join(" · ");
  }
  function buyDetails(e) {
    const bits = [`${esc(e.category)}${e.qty > 1 ? ` · ×${e.qty}` : ""}`];
    const used = salesFrom(e);
    if (used.length) bits.push(`<span class="biz-link">🔗 used for ${usedFrom(e)} of ${e.qty}${readOnly ? "" : `: ${used.map((x) => esc(x.customer || x.desc)).join(", ")}`}</span>`);
    return bits.join(" · ");
  }

  function download(name, text, type) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click();
  }
  function downloadCsv() {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["Date", "Type", "Category", "Pockets", "Top loader", "Brand", "Colour", "Description", "Quantity", "Amount (CAD)",
      "Customer", "Messaged on", "Username / contact", "Binder used", "Binder cost (CAD)", "Profit on sale (CAD)"],
      ...[...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
        const sale = e.type === "sale", cost = sale ? saleCost(e) : null;
        // Binder columns: the purchase's own details, or each line of an order joined with " + ".
        const parts = sale ? linesOf(e).map((l) => (l.own ? null : lineDetails(l, e))) : e.category === "Binders" ? [e] : [];
        const col = (fn) => parts.map((b) => (b ? fn(b) : "own")).join(" + ");
        return [e.date, sale ? "Sale" : "Expense", e.category, col((b) => pockets(b)), col((b) => (isToploader(b) ? "Yes" : "No")), col((b) => b.brand || ""),
          col((b) => b.color || ""), title(e), e.qty, (sale ? 1 : -1) * e.amount,
          sale ? e.customer || "" : "", sale ? e.via || "" : "", sale ? e.handle || "" : "",
          sale ? linesOf(e).map((l) => `${l.qty} × ${l.own ? "customer's own binder" : lineBuy(l) ? `${lineBuy(l).date} ${title(lineBuy(l))}` : "not linked"}`).join("; ") : "",
          cost != null ? cost.toFixed(2) : "", cost != null ? (e.amount - cost).toFixed(2) : ""];
      })];
    download(`binder-business-${today()}.csv`, rows.map((r) => r.map(q).join(",")).join("\n"), "text/csv");
  }
  async function restore(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.entries)) throw new Error();
      if (entries.length && !confirm(`Replace your ${entries.length} entries with the ${data.entries.length} in this backup?`)) return;
      entries = data.entries;
      orders = Array.isArray(data.orders) ? data.orders : [];
      save();
      render();
    } catch { alert("That file isn't a binder business backup."); }
  }

  // ---------- Custom orders ----------
  // An order goes queue → ready (painted, waiting for pickup) → done (picked up).
  // Placing it records a sale for the deposit (half the price by default); pickup raises that sale to the
  // full price, so the second half lands in your profit when they collect it.
  const TAKES = [["1d", "1 day", 1], ["3d", "2–3 days", 3], ["1w", "About a week", 7], ["2w", "About 2 weeks", 14],
    ["3w", "About 3 weeks", 21], ["1m", "About a month", 30]];
  const takeDays = (k) => (TAKES.find((t) => t[0] === k) || TAKES[2])[2];
  const takeLabel = (k) => (TAKES.find((t) => t[0] === k) || TAKES[2])[1];
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA"); };
  const nice = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  const daysFrom = (d) => Math.round((Date.parse(d + "T12:00:00") - Date.parse(today() + "T12:00:00")) / 864e5);
  let orderEditing = null, orderFormOpen = false;
  const orderSale = (o) => entries.find((x) => x.id === o.saleId);
  const byAdded = (a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id);
  // Queue position: `seq` starts from the order date (so it's "first come, first served") and ↑ / ↓ swap it.
  const seqFor = (created) => Date.parse(created + "T12:00:00") + (Date.now() % 100000) / 1000;
  const queue = () => orders.filter((o) => o.status === "queue").sort((a, b) => (a.seq ?? seqFor(a.created)) - (b.seq ?? seqFor(b.created)) || byAdded(a, b));
  // Waiting for pickup: soonest pickup date first, then ones without a date.
  const ready = () => orders.filter((o) => o.status === "ready")
    .sort((a, b) => (a.pickupOn || "9999").localeCompare(b.pickupOn || "9999") || (a.doneOn || "").localeCompare(b.doneOn || "") || byAdded(a, b));
  const collected = (o) => (o.status === "done" ? o.price : o.deposit);
  // Painting one at a time, in the order they came in: each starts when the one before is estimated done.
  function estimates() {
    let start = today();
    const out = {};
    for (const o of queue()) {
      const s = o.created > start ? o.created : start;
      out[o.id] = addDays(s, takeDays(o.takes));
      start = out[o.id];
    }
    return out;
  }
  function orderStats() {
    const q = queue().length, r = ready().length;
    const owed = orders.filter((o) => o.status !== "done").reduce((t, o) => t + o.price - o.deposit, 0);
    return [
      ...(q ? [[q, "In the queue"]] : []),
      ...(r ? [[r, "Waiting for pickup"]] : []),
      ...(owed ? [[cad(owed), "Still to collect"]] : []),
    ];
  }

  function mountOrders() {
    const box = $("#bizOrders");
    box.addEventListener("click", onOrderClick);
    box.addEventListener("change", (e) => {
      const f = e.target.form;
      if (!f || f.id !== "orderForm") return;
      if (e.target.name === "from") {
        const buy = entries.find((x) => x.id === e.target.value && x.type === "expense");
        if (buy) fillBinder(f, buy);
        f.querySelector(".order-binder").hidden = e.target.value === OWN;
        orderInfo(f);
      }
      if (e.target.name === "price" || e.target.name === "depositPaid") orderMoney(f, e.target.name === "price");
    });
    // Pickup date right on an order card.
    box.addEventListener("change", (e) => {
      if (readOnly || !e.target.matches(".order-pickup-input")) return;
      const o = orders.find((x) => x.id === e.target.closest("[data-order]")?.dataset.order);
      if (!o) return;
      o.pickupOn = e.target.value;
      save(); render();
    });
    box.addEventListener("input", (e) => {
      const f = e.target.form;
      if (f?.id !== "orderForm") return;
      if (e.target.name === "price") orderMoney(f, true);
      if (e.target.name === "deposit") { f.dataset.depositTouched = "1"; orderMoney(f, false); }
    });
    box.addEventListener("submit", (e) => { if (e.target.id === "orderForm") submitOrder(e); });
  }
  // Deposit = half the price, unless you typed your own.
  function orderMoney(f, fromPrice) {
    const price = +f.price.value || 0;
    if (fromPrice && !f.dataset.depositTouched) f.deposit.value = price ? (Math.round(price * 50) / 100).toFixed(2) : "";
    const dep = f.depositPaid.checked ? +f.deposit.value || 0 : 0;
    f.querySelector(".order-money").textContent = price
      ? `Now: ${cad(dep)} · at pickup: ${cad(Math.max(price - dep, 0))}` : "Enter the full price for this binder.";
  }
  function orderInfo(f) {
    const v = f.from.value, buy = v && v !== OWN && entries.find((x) => x.id === v);
    f.querySelector(".order-from-info").textContent = buy ? `Uses a binder you bought · ${cad(unitCost(buy))} each — its cost comes off the profit.`
      : v === OWN ? "They're bringing their own binder — no binder cost." : "Optional: pick a binder from your supplies to track its cost.";
  }

  function orderForm(o) {
    const takeOpts = TAKES.map(([k, l]) => `<option value="${k}" ${k === (o?.takes || "1w") ? "selected" : ""}>${l}</option>`).join("");
    return `<form class="biz-forms-inline ${o ? "editing" : ""}" id="orderForm">
      <div class="row">
        <label>Customer's name <input name="customer" placeholder="e.g. Sam" autocomplete="off" required></label>
        <label>Messaged on <select name="via"><option value="">—</option>${CHANNELS.map((c) => `<option>${c}</option>`).join("")}</select></label>
      </div>
      <label>Their username / contact <input name="handle" placeholder="e.g. @sam.cards" autocomplete="off"></label>
      <label>Custom art — what are you painting? <textarea name="art" rows="2" placeholder="e.g. Gear 5 Luffy on the front, Zoro on the back, red sky" required></textarea></label>
      <fieldset class="order-fs"><legend>📒 Binder</legend>
        <label>From my supplies <select name="from">${lineOptions(o ? (o.own ? OWN : o.from || "") : "", o?.saleId)}</select>
          <span class="meta order-from-info"></span></label>
        <div class="order-binder">${binderFields}${colourField}</div></div>
      </fieldset>
      <div class="row">
        <label>Full price (CA$) <input type="number" name="price" min="0" step="0.01" placeholder="0.00" required></label>
        <label>Deposit now (CA$) <input type="number" name="deposit" min="0" step="0.01" placeholder="half"></label>
      </div>
      <label class="dmp-check"><input type="checkbox" name="depositPaid" checked> They paid the deposit</label>
      <p class="meta order-money"></p>
      <div class="row">
        <label>How long it takes <select name="takes">${takeOpts}</select></label>
        <label>They want it by <input type="date" name="wantBy"></label>
      </div>
      <label>Pickup date <span class="meta">(when they're coming to get it — add or change it any time)</span><input type="date" name="pickupOn"></label>
      <label>Order date <input type="date" name="created" required></label>
      <div class="row order-btns"><button class="primary">${o ? "Save order" : "Add to queue"}</button><button type="button" data-oact="close">Cancel</button></div>
    </form>`;
  }
  function openOrderForm(o = null) {
    orderEditing = o;
    orderFormOpen = true;
    renderOrders();
    const f = $("#orderForm");
    f.created.value = o?.created || today();
    if (o) {
      o._created = o.created;
      f.customer.value = o.customer || ""; f.via.value = o.via || ""; f.handle.value = o.handle || ""; f.art.value = o.art || "";
      fillBinder(f, o);
      f.price.value = o.price; f.deposit.value = o.deposit; f.dataset.depositTouched = "1";
      f.depositPaid.checked = o.deposit > 0 || !o.price; f.takes.value = o.takes; f.wantBy.value = o.wantBy || ""; f.pickupOn.value = o.pickupOn || "";
    }
    f.querySelector(".order-binder").hidden = f.from.value === OWN;
    orderInfo(f);
    orderMoney(f, false);
    f.scrollIntoView({ behavior: "smooth", block: "start" });
    f.customer.focus({ preventScroll: true });
  }
  function submitOrder(e) {
    e.preventDefault();
    const f = e.target, v = f.from.value, buy = v && v !== OWN && entries.find((x) => x.id === v);
    const price = Math.round((+f.price.value || 0) * 100) / 100;
    const deposit = f.depositPaid.checked ? Math.min(price, Math.round((+f.deposit.value || 0) * 100) / 100) : 0;
    const binder = v === OWN ? {} : buy ? { binderType: buy.binderType, toploader: buy.toploader, brand: buy.brand, color: buy.color }
      : { binderType: f.binderType.value, toploader: f.toploader.value === "yes" || undefined, brand: f.brand.value || undefined, color: f.color.value.trim() || undefined };
    const o = Object.assign(orderEditing || { id: "o" + Date.now().toString(36), status: "queue" }, {
      customer: f.customer.value.trim(), via: f.via.value, handle: f.handle.value.trim(), art: f.art.value.trim(),
      from: buy ? v : "", own: v === OWN, ...binder, price, deposit, takes: f.takes.value, wantBy: f.wantBy.value, pickupOn: f.pickupOn.value, created: f.created.value,
    });
    if (!orderEditing || o.seq == null || orderEditing._created !== o.created) o.seq = seqFor(o.created);
    delete o._created;
    if (!orderEditing) orders.push(o);
    syncOrderSale(o);
    orderEditing = null;
    orderFormOpen = false;
    save();
    render();
  }
  // Keeps the order's sale in step with it: the deposit until pickup, then the full price.
  function syncOrderSale(o) {
    let sale = orderSale(o);
    if (!sale) { sale = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: "sale", category: "Binder sale" }; entries.push(sale); o.saleId = sale.id; }
    Object.assign(sale, {
      date: o.created, desc: o.art, customer: o.customer, via: o.via, handle: o.handle, orderId: o.id,
      lines: [{ from: o.from || "", own: !!o.own, qty: 1 }], qty: 1, amount: collected(o),
      binderType: o.binderType, toploader: o.toploader, brand: o.brand, color: o.color,
    });
  }

  function onOrderClick(e) {
    const b = e.target.closest("[data-oact]");
    if (!b || readOnly && b.dataset.oact !== "toggle-done") return;
    const o = orders.find((x) => x.id === b.closest("[data-order]")?.dataset.order);
    switch (b.dataset.oact) {
      case "new": return openOrderForm();
      case "close": if (orderEditing) delete orderEditing._created; orderEditing = null; orderFormOpen = false; return renderOrders();
      case "edit": return openOrderForm(o);
      case "done": o.status = "ready"; o.doneOn = today(); break;
      case "undo": o.status = "queue"; delete o.doneOn; break;
      case "pickup":
        if (!confirm(`${o.customer || "They"} picked up and paid the rest (${cad(o.price - o.deposit)})?`)) return;
        o.status = "done"; o.pickedOn = today();
        break;
      case "unpickup": o.status = "ready"; delete o.pickedOn; break;
      case "up": case "down": {
        const q = queue(), i = q.indexOf(o), j = i + (b.dataset.oact === "up" ? -1 : 1);
        if (j < 0 || j >= q.length) return;
        for (const x of q) x.seq ??= seqFor(x.created);
        [q[i].seq, q[j].seq] = [q[j].seq, q[i].seq];
        if (q[i].seq === q[j].seq) q[j === i - 1 ? i : j].seq += 0.001;
        save(); return render();
      }
      case "cancel": {
        const sale = orderSale(o);
        if (!confirm(`Cancel ${o.customer || "this"} order?`)) return;
        const keep = o.deposit > 0 && confirm(`Keep the ${cad(o.deposit)} deposit as income? (OK = keep it, Cancel = refund / remove it)`);
        if (sale) {
          if (keep) { sale.desc = `${o.art} (cancelled — deposit kept)`; delete sale.orderId; sale.amount = o.deposit; }
          else entries = entries.filter((x) => x !== sale);
        }
        orders = orders.filter((x) => x !== o);
        save(); return render();
      }
      default: return;
    }
    syncOrderSale(o);
    save();
    render();
  }

  function orderCard(o, est, n) {
    const binder = o.own ? "their own binder" : binderLabel(o) || "binder";
    const due = o.wantBy ? daysFrom(o.wantBy) : null;
    const flags = [];
    const pu = o.pickupOn ? daysFrom(o.pickupOn) : null;
    if (o.status !== "done" && o.pickupOn) {
      if (o.status === "ready") {
        if (pu < 0) flags.push(`<b class="neg">📅 pickup was ${nice(o.pickupOn)} — ${-pu} day${pu === -1 ? "" : "s"} ago</b>`);
        else if (pu <= 1) flags.push(`<b class="order-soon">📅 Pickup ${pu ? "tomorrow" : "today"}</b>`);
      } else if (pu < 0) flags.push(`<b class="neg">📅 pickup date passed — not done yet</b>`);
      else if (o.status === "queue" && est > o.pickupOn) flags.push(`<b class="neg">⚠ may not be done by pickup (${nice(o.pickupOn)})</b>`);
      else if (pu <= 2) flags.push(`<b class="order-soon">📅 Pickup ${pu ? (pu === 1 ? "tomorrow" : "in 2 days") : "today"} — still to paint</b>`);
    }
    if (o.status === "queue" && o.wantBy) {
      if (due < 0) flags.push(`<b class="neg">⏰ ${-due} day${due === -1 ? "" : "s"} past their date</b>`);
      else if (est > o.wantBy) flags.push(`<b class="neg">⚠ may not be ready by ${nice(o.wantBy)}</b>`);
      else if (due <= 3) flags.push(`<b class="order-soon">Due ${due ? `in ${due} day${due > 1 ? "s" : ""}` : "today"}</b>`);
    }
    const who = readOnly ? `Order ${n}` : esc(o.customer || "Customer") + (o.via || o.handle ? ` <span class="meta">· ${esc([o.via, o.handle].filter(Boolean).join(" · "))}</span>` : "");
    const money = o.status === "done" ? `paid in full ${cad(o.price)}`
      : `${cad(o.deposit)} deposit · <b>${cad(o.price - o.deposit)} due at pickup</b> · ${cad(o.price)} total`;
    const btns = readOnly ? "" : {
      queue: `<button class="primary" data-oact="done">✓ Done</button><button data-oact="edit">Edit</button>
        <button data-oact="up" aria-label="Move up">↑</button><button data-oact="down" aria-label="Move down">↓</button><button data-oact="cancel" class="order-x">Cancel order</button>`,
      ready: `<button class="primary" data-oact="pickup">🤝 Picked up & paid</button><button data-oact="undo">↩ Back to queue</button><button data-oact="edit">Edit</button>`,
      done: `<button data-oact="unpickup">↩ Not picked up yet</button>`,
    }[o.status];
    return `<div class="order-card ${o.status}" data-order="${esc(o.id)}">
      ${o.status === "queue" ? `<span class="order-n">${n}</span>` : ""}
      <div class="order-main">
        <div class="order-who"><b>${who}</b></div>
        <div class="order-art">🎨 ${esc(o.art)}</div>
        <div class="meta">📒 ${esc(binder)} · ${money}</div>
        <div class="meta">Added ${nice(o.created)} · takes ${takeLabel(o.takes).toLowerCase()}
          ${o.status === "queue" ? ` · est. done <b>${nice(est)}</b>` : o.status === "ready" ? ` · done ${nice(o.doneOn)}` : ` · picked up ${nice(o.pickedOn)}`}
          ${o.wantBy ? ` · wanted by <b>${nice(o.wantBy)}</b>` : ""}</div>
        ${o.status === "done" ? "" : readOnly ? (o.pickupOn ? `<div class="meta">📅 Pickup ${nice(o.pickupOn)}</div>` : "")
          : `<label class="order-pickup">📅 Pickup <input type="date" class="order-pickup-input" value="${esc(o.pickupOn || "")}" aria-label="Pickup date">${o.pickupOn ? "" : ` <span class="meta">not set</span>`}</label>`}
        ${flags.length ? `<div class="order-flags">${flags.join(" ")}</div>` : ""}
        <div class="order-actions">${btns}</div>
      </div></div>`;
  }
  function renderOrders() {
    const box = $("#bizOrders");
    if (!box) return;
    const q = queue(), r = ready(), est = estimates();
    const recent = orders.filter((o) => o.status === "done").sort((a, b) => (b.pickedOn || "").localeCompare(a.pickedOn || "")).slice(0, 10);
    box.innerHTML = `
      <div class="biz-head"><h2>🎨 Custom orders</h2>
        ${readOnly || orderFormOpen ? "" : `<div class="biz-actions"><button class="primary" data-oact="new">+ New custom order</button></div>`}</div>
      ${orderFormOpen ? orderForm(orderEditing) : ""}
      <h3 class="order-h">🖌️ Queue <span class="meta">${q.length ? `${q.length} to paint · in the order they came in` : ""}</span></h3>
      ${q.length ? q.map((o, i) => orderCard(o, est[o.id], i + 1)).join("") : `<p class="meta">Nothing in the queue${readOnly ? "" : " — tap “New custom order” to add one"}.</p>`}
      <h3 class="order-h">📦 Waiting for pickup <span class="meta">${r.length ? `${r.length} · ${cad(r.reduce((t, o) => t + o.price - o.deposit, 0))} to collect` : ""}</span></h3>
      ${r.length ? r.map((o) => orderCard(o)).join("") : `<p class="meta">Nothing waiting — tap ✓ Done on an order when it's painted.</p>`}
      ${recent.length ? `<details class="order-recent"><summary>✅ Picked up recently (${recent.length})</summary>${recent.map((o) => orderCard(o)).join("")}</details>` : ""}`;
  }

  let mounted = false;
  return {
    getOrders: () => orders,
    setOrders(list, ro) {
      readOnly = ro;
      orders = Array.isArray(list) ? list : [];
      if (!ro) save(false);
      if (mounted) render();
    },
    getEntries: () => entries,
    setEntries(list, ro) {
      readOnly = ro;
      entries = Array.isArray(list) ? list : [];
      if (!ro) save(false);
      if (mounted) render();
    },
    show() {
      if (!mounted) { mount(); mounted = true; }
      document.title = "Binder Business";
      render();
    },
  };
})();
