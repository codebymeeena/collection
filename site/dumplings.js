// Dumpling business tracker: orders by the dozen in, ingredient / packaging costs out, profit.
// The price per dozen (CA$10 by default) can be changed any time; each order keeps the price it was
// sold at, so changing it never rewrites old sales. Saved in this browser and synced with ☁ Sync.
const Dumplings = (() => {
  const KEY = "dumpling-business-v1";
  const DEFAULT_PRICE = 10;
  const FLAVOURS = ["Pork & chive", "Pork & cabbage", "Chicken", "Beef", "Shrimp", "Veggie", "Kimchi", "Mixed"];
  const CATEGORIES = ["Ingredients", "Wrappers", "Packaging", "Delivery / gas", "Equipment", "Other"];
  const CHANNELS = ["In person", "Instagram", "Facebook / Marketplace", "Text / iMessage", "Snapchat", "TikTok", "Friends & family", "Other"];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cad = (v) => (v < 0 ? "−" : "") + "CA$" + Math.abs(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  const round2 = (v) => Math.round(v * 100) / 100;
  const dz = (n) => `${+n.toFixed(2)} dozen`;
  let st = load();
  let filter = "all";
  let editing = null;
  let totalTouched = false; // true once the total has been typed by hand (e.g. a discount)
  let readOnly = false, mounted = false;

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return normalize({}); }
  }
  function normalize(d) {
    return { price: d.price > 0 ? +d.price : DEFAULT_PRICE, entries: Array.isArray(d.entries) ? d.entries : [] };
  }
  // notify=false for data that came from the cloud, so it isn't treated as a new edit.
  function save(notify = true) {
    if (readOnly) return;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {
      alert("Couldn't save in this browser (private window?). Use Backup so you don't lose it.");
    }
    if (notify) window.dispatchEvent(new Event("data-changed"));
  }
  const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
  const sales = () => st.entries.filter((e) => e.type === "sale");
  const expenses = () => st.entries.filter((e) => e.type === "expense");
  const unpaid = () => sales().filter((e) => !e.paid);
  const newest = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

  function mount() {
    $("#dumplingsView").innerHTML = `
      <header>
        <h1>🥟 Dumpling Sales</h1>
        <p class="sub">Log orders by the dozen and what you spend on ingredients — profit is worked out for you.</p>
        <div class="stats" id="dmpStats"></div>
      </header>
      <main class="biz">
        <section class="panel dmp-price">
          <div><h2>Price per dozen</h2><span class="meta">New orders start at this price. Changing it doesn't touch past orders.</span></div>
          <form id="dmpPriceForm" class="dmp-price-form">
            <label class="dmp-money">CA$<input type="number" name="price" min="0" step="0.01" required></label>
            <button class="primary">Save</button>
            <button type="button" id="dmpPriceReset">Reset to $${DEFAULT_PRICE}</button>
          </form>
        </section>
        <div class="biz-forms">
          <form class="panel" id="dmpSaleForm">
            <h2>💰 I sold dumplings</h2>
            <label>Date <input type="date" name="date" required></label>
            <div class="row">
              <label>Customer's name <input name="customer" placeholder="e.g. Sam" autocomplete="off"></label>
              <label>Ordered via <select name="via"><option value="">—</option>${CHANNELS.map((c) => `<option>${c}</option>`).join("")}</select></label>
            </div>
            <label>Flavour <input name="flavour" list="dmpFlavours" placeholder="e.g. Pork & chive" autocomplete="off"></label>
            <div class="row">
              <label>Dozens
                <span class="dmp-step"><button type="button" data-step="-1" aria-label="One dozen less">−</button>
                <input type="number" name="qty" min="0.5" step="0.5" value="1" required inputmode="decimal">
                <button type="button" data-step="1" aria-label="One dozen more">+</button></span></label>
              <label>Price per dozen (CA$) <input type="number" name="price" min="0" step="0.01" required></label>
            </div>
            <label>Total (CA$) <input type="number" name="amount" min="0" step="0.01" required>
              <span class="meta dmp-hint" id="dmpTotalHint"></span></label>
            <label class="dmp-check"><input type="checkbox" name="paid" checked> Paid already</label>
            <label>Notes <input name="note" placeholder="e.g. pickup Saturday, frozen" autocomplete="off"></label>
            <button class="primary">Add sale</button>
          </form>
          <form class="panel" id="dmpExpenseForm">
            <h2>🛒 I bought supplies</h2>
            <label>Date <input type="date" name="date" required></label>
            <label>Type <select name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select></label>
            <label>What <input name="desc" placeholder="e.g. 5 lb ground pork, wrappers ×4"></label>
            <label>Cost (CA$) <input type="number" name="amount" min="0" step="0.01" placeholder="0.00" required></label>
            <button class="primary">Add expense</button>
          </form>
          <datalist id="dmpFlavours">${FLAVOURS.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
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
    ef.date.value = today();
    $("#dmpPriceForm").addEventListener("submit", (e) => { e.preventDefault(); setPrice(+e.target.price.value); });
    $("#dmpPriceReset").addEventListener("click", () => setPrice(DEFAULT_PRICE));
    sf.addEventListener("submit", (e) => submit(e, "sale"));
    ef.addEventListener("submit", (e) => submit(e, "expense"));
    // Total = dozens × price, until you type a different total yourself (a discount, a tip…).
    sf.qty.addEventListener("input", updateTotal);
    sf.price.addEventListener("input", updateTotal);
    sf.amount.addEventListener("input", () => { totalTouched = true; updateTotal(); });
    sf.addEventListener("click", (e) => {
      const b = e.target.closest("[data-step]");
      if (!b) return;
      sf.qty.value = Math.max(0.5, (+sf.qty.value || 0) + +b.dataset.step);
      updateTotal();
    });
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
      download(`dumpling-sales-${today()}.json`, JSON.stringify(st, null, 1), "application/json"));
    $("#dmpRestore").addEventListener("change", restore);
  }

  function setPrice(p) {
    if (!(p >= 0)) return;
    st.price = round2(p);
    save();
    // A sale being typed (not edited) picks up the new price straight away.
    if (!editing) { $("#dmpSaleForm").price.value = st.price; updateTotal(); }
    render();
  }
  function updateTotal() {
    const f = $("#dmpSaleForm"), calc = round2((+f.qty.value || 0) * (+f.price.value || 0));
    if (!totalTouched) f.amount.value = calc.toFixed(2);
    const diff = round2(+f.amount.value - calc);
    $("#dmpTotalHint").textContent = `${dz(+f.qty.value || 0)} × ${cad(+f.price.value || 0)} = ${cad(calc)}` +
      (totalTouched && diff ? ` · ${diff < 0 ? "discount" : "extra"} ${cad(Math.abs(diff))}` : "");
  }
  function resetSaleForm() {
    const f = $("#dmpSaleForm");
    f.reset();
    f.date.value = today();
    f.qty.value = 1;
    f.price.value = st.price;
    f.paid.checked = true;
    totalTouched = false;
    updateTotal();
  }

  const title = (e) => e.type === "sale"
    ? `${dz(e.qty)}${e.flavour ? ` ${e.flavour}` : " dumplings"}`
    : e.desc || e.category;

  function submit(e, type) {
    e.preventDefault();
    const f = e.target;
    const base = {
      id: editing?.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      type, date: f.date.value, amount: round2(+f.amount.value),
    };
    const entry = type === "sale"
      ? { ...base, qty: +f.qty.value, price: round2(+f.price.value), flavour: f.flavour.value.trim(),
          customer: f.customer.value.trim(), via: f.via.value, paid: f.paid.checked, note: f.note.value.trim() }
      : { ...base, category: f.category.value, desc: f.desc.value.trim() };
    if (editing) st.entries = st.entries.map((x) => (x.id === editing.id ? entry : x));
    else st.entries.push(entry);
    save();
    stopEdit();
    if (type === "sale") resetSaleForm(); else { f.reset(); f.date.value = today(); }
    render();
  }
  function startEdit(entry) {
    stopEdit();
    editing = entry;
    const f = entry.type === "sale" ? $("#dmpSaleForm") : $("#dmpExpenseForm");
    f.date.value = entry.date;
    f.amount.value = entry.amount.toFixed(2);
    if (entry.type === "sale") {
      f.qty.value = entry.qty; f.price.value = entry.price; f.flavour.value = entry.flavour || "";
      f.customer.value = entry.customer || ""; f.via.value = entry.via || ""; f.paid.checked = !!entry.paid; f.note.value = entry.note || "";
      totalTouched = round2(entry.qty * entry.price) !== entry.amount;
      updateTotal();
    } else { f.category.value = entry.category; f.desc.value = entry.desc || ""; }
    f.classList.add("editing");
    f.querySelector("button.primary").textContent = "Save changes";
    if (!f.querySelector(".cancel")) {
      const c = Object.assign(document.createElement("button"), { type: "button", className: "cancel", textContent: "Cancel" });
      c.addEventListener("click", () => { stopEdit(); entry.type === "sale" ? resetSaleForm() : (f.reset(), (f.date.value = today())); });
      f.append(c);
    }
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

  function render() {
    if (!mounted) return;
    const made = sum(sales()), spent = sum(expenses());
    const dozens = sales().reduce((t, e) => t + e.qty, 0);
    const month = today().slice(0, 7), inMonth = (e) => e.date.startsWith(month);
    const monthProfit = sum(sales().filter(inMonth)) - sum(expenses().filter(inMonth));
    const owed = sum(unpaid());
    $("#dmpStats").innerHTML = [
      [cad(made - spent), "Profit (all time)", made - spent < 0 ? "neg" : "pos"],
      [cad(made), "Made from sales"],
      [cad(spent), "Spent on supplies"],
      [+dozens.toFixed(2), "Dozens sold"],
      [dozens ? cad(spent / dozens) : "—", "Cost per dozen"],
      [dozens ? cad((made - spent) / dozens) : "—", "Profit per dozen", made - spent < 0 ? "neg" : "pos"],
      [cad(monthProfit), "Profit this month", monthProfit < 0 ? "neg" : "pos"],
      ...(owed ? [[cad(owed), `Not paid yet (${unpaid().length})`, "neg"]] : []),
    ].map(([v, l, cls]) => `<div class="stat ${cls || ""}"><b>${v}</b><span>${l}</span></div>`).join("");
    $("#dmpPriceForm").price.value = st.price;
    renderBreakdown(spent);
    renderList();
  }

  function group(list, key, val = (e) => e.amount) {
    const out = {};
    for (const e of list) { const g = (out[key(e)] ||= { count: 0, made: 0, dozens: 0 }); g.count++; g.made += val(e); g.dozens += e.qty || 0; }
    return Object.entries(out);
  }
  function renderBreakdown(spent) {
    const byCat = group(expenses(), (e) => e.category).sort(([, a], [, b]) => b.made - a.made);
    const byFlavour = group(sales(), (e) => e.flavour || "Not set").sort(([, a], [, b]) => b.dozens - a.dozens);
    const byVia = group(sales(), (e) => e.via || "Not set").sort(([, a], [, b]) => b.made - a.made);
    const byCustomer = group(sales().filter((e) => e.customer), (e) => e.customer.trim().toLowerCase()).sort(([, a], [, b]) => b.made - a.made).slice(0, 8);
    const names = Object.fromEntries(sales().filter((e) => e.customer).map((e) => [e.customer.trim().toLowerCase(), e.customer.trim()]));
    const months = {};
    for (const e of st.entries) {
      const m = (months[e.date.slice(0, 7)] ||= { made: 0, spent: 0, dozens: 0 });
      if (e.type === "sale") { m.made += e.amount; m.dozens += e.qty; } else m.spent += e.amount;
    }
    const monthRows = Object.entries(months).sort(([a], [b]) => b.localeCompare(a));
    const bars = (rows, total, label) => rows.map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><b>${label(v)}</b></div>
      <div class="bar"><i style="width:${total ? Math.round((100 * (v.dozens || v.made)) / total) : 0}%"></i></div>`).join("");
    const totalDz = sales().reduce((t, e) => t + e.qty, 0);
    const maxVia = Math.max(...byVia.map(([, v]) => v.made), 0);
    $("#dmpBreakdown").innerHTML = `
      <div class="biz-cols">
        <div><h2>Best sellers</h2>
          ${byFlavour.length ? bars(byFlavour, totalDz, (v) => `${+v.dozens.toFixed(2)} dz · ${cad(v.made)}`) : `<p class="meta">No sales yet.</p>`}</div>
        <div><h2>Where the money went</h2>
          ${byCat.length ? byCat.map(([c, v]) => `<div class="bar-row"><span>${esc(c)}</span><b>${cad(v.made)}</b></div>
            <div class="bar"><i style="width:${spent ? Math.round((100 * v.made) / spent) : 0}%"></i></div>`).join("") : `<p class="meta">No expenses yet.</p>`}</div>
        <div><h2>Where orders come from</h2>
          ${byVia.length ? byVia.map(([c, v]) => `<div class="bar-row"><span>${esc(c)}</span><b>${v.count} order${v.count > 1 ? "s" : ""} · ${cad(v.made)}</b></div>
            <div class="bar"><i style="width:${maxVia ? Math.round((100 * v.made) / maxVia) : 0}%"></i></div>`).join("") : `<p class="meta">No sales yet.</p>`}</div>
        ${!readOnly && byCustomer.length ? `<div><h2>Top customers</h2><table class="biz-table">
          <tr><th>Customer</th><th>Orders</th><th>Dozens</th><th>Spent</th></tr>
          ${byCustomer.map(([k, v]) => `<tr><td>${esc(names[k])}</td><td>${v.count}</td><td>${+v.dozens.toFixed(2)}</td><td>${cad(v.made)}</td></tr>`).join("")}</table></div>` : ""}
      </div>
      ${monthRows.length ? `<h2 class="dmp-months">By month</h2><table class="biz-table">
        <tr><th>Month</th><th>Dozens</th><th>Made</th><th>Spent</th><th>Profit</th></tr>
        ${monthRows.map(([m, v]) => `<tr><td>${new Date(m + "-15").toLocaleDateString("en-CA", { month: "short", year: "numeric" })}</td>
          <td>${+v.dozens.toFixed(2)}</td><td>${cad(v.made)}</td><td>${cad(v.spent)}</td>
          <td class="${v.made - v.spent < 0 ? "neg" : "pos"}">${cad(v.made - v.spent)}</td></tr>`).join("")}</table>` : ""}`;
  }

  function details(e) {
    if (e.type === "expense") return esc(e.category);
    const bits = [`${dz(e.qty)} × ${cad(e.price)}`];
    if (round2(e.qty * e.price) !== e.amount) bits.push(e.amount < e.qty * e.price ? "discount" : "extra");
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
    const rows = [["Date", "Type", "Flavour / category", "Description", "Dozens", "Price per dozen (CAD)", "Amount (CAD)", "Paid", "Customer", "Ordered via", "Notes"],
      ...[...st.entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => e.type === "sale"
        ? [e.date, "Sale", e.flavour, title(e), e.qty, e.price, e.amount, e.paid ? "Yes" : "No", e.customer, e.via, e.note]
        : [e.date, "Expense", e.category, e.desc, "", "", -e.amount, "", "", "", ""])];
    download(`dumpling-sales-${today()}.csv`, rows.map((r) => r.map(q).join(",")).join("\n"), "text/csv");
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
      save(); render();
    } catch { alert("That file isn't a dumpling sales backup."); }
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
      document.title = "Dumpling Sales";
      render();
    },
  };
})();
