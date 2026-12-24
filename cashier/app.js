(() => {
  "use strict";
  const API_BASE = String(window.BARAMEEL_API_BASE || "").replace(/\/$/, "");
  const PUBLIC_KEY = String(window.BARAMEEL_SUPABASE_PUBLISHABLE_KEY || "");
  const SESSION_KEY = "barameel.cashier.session.v1";
  const DRAFT_KEY = "barameel.cashier.draft.v1";
  const ORDER_KEY = "barameel.cashier.issued-order.v1";
  const $ = (id) => document.getElementById(id);
  const readSession = () => { try { return sessionStorage.getItem(SESSION_KEY) || ""; } catch { return ""; } };
  const writeSession = (value) => { try { sessionStorage.setItem(SESSION_KEY, value); } catch {} };
  const removeSession = () => { try { sessionStorage.removeItem(SESSION_KEY); } catch {} };
  const fmt = (n, digits = 2) => Number(n || 0).toLocaleString("en-EG", { minimumFractionDigits: 0, maximumFractionDigits: digits });
  const money = (n) => "EGP " + fmt(n, 2);
  const byId = (id) => $(id);
  const setText = (id, value) => { document.querySelectorAll('[id="' + id + '"]').forEach(el => { el.textContent = value == null ? "" : String(value); }); };
  const parseNum = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const saveDraft = (data) => { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch {} };
  const loadDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; } };
  const saveIssued = (data) => { try { sessionStorage.setItem(ORDER_KEY, JSON.stringify(data)); } catch {} };
  const loadIssued = () => { try { return JSON.parse(sessionStorage.getItem(ORDER_KEY) || "null"); } catch { return null; } };
  const clearDraft = () => { try { sessionStorage.removeItem(DRAFT_KEY); } catch {} };
  const clearIssued = () => { try { sessionStorage.removeItem(ORDER_KEY); } catch {} };

  async function post(url, payload, token = "") {
    const headers = { "Content-Type": "application/json", "apikey": PUBLIC_KEY };
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      const error = new Error(data.message || data.code || "REQUEST_FAILED");
      error.code = data.code || "REQUEST_FAILED";
      error.status = response.status;
      throw error;
    }
    return data;
  }
  async function api(action, payload = {}) {
    const token = readSession();
    if (!token) throw Object.assign(new Error("SESSION_REQUIRED"), { code: "SESSION_REQUIRED" });
    return post(API_BASE + "/cashier-api", { action, ...payload }, token);
  }
  async function authApi(action, payload = {}, token = "") {
    return post(API_BASE + "/cashier-auth", { action, ...payload }, token || readSession());
  }
  function notice(el, message, kind = "error") {
    if (!el) return;
    el.textContent = message || "";
    el.style.color = kind === "success" ? "#14744f" : kind === "warning" ? "#946200" : "#bd251b";
  }
  function friendly(code) {
    const map = {
      SESSION_REQUIRED: "PLEASE LOG IN AGAIN.",
      SESSION_INVALID: "YOUR SESSION EXPIRED. PLEASE LOG IN AGAIN.",
      CASHIER_DISABLED: "THIS CASHIER ACCOUNT HAS BEEN DISABLED.",
      INVALID_CREDENTIALS: "INCORRECT CASHIER CODE OR PIN.",
      RATE_LIMITED: "TOO MANY ATTEMPTS. TRY AGAIN IN 15 MINUTES.",
      SHIFT_ALREADY_ACTIVE: "YOU ALREADY HAVE AN OPEN SHIFT.",
      SHIFT_NOT_ACTIVE: "START A SHIFT BEFORE CREATING AN ORDER.",
      NOTEBOOK_REQUIRED: "ENTER AT LEAST ONE NOTEBOOK SERIAL.",
      ORDER_SERIAL_NOT_NEXT: "THE NEXT PAPER ORDER NUMBER MUST CONTINUE THE LAST USED SERIAL.",
      NOTEBOOK_ALREADY_IN_USE: "THIS NOTEBOOK IS ALREADY IN USE BY ANOTHER OPEN SHIFT.",
      NOTEBOOK_NOT_ASSIGNED: "SELECT A NOTEBOOK ASSIGNED TO THIS SHIFT.",
      ITEM_INVALID: "ONE OF THE ITEMS IS UNAVAILABLE. REFRESH THE SCREEN.",
      ORDER_ITEMS_REQUIRED: "ADD AT LEAST ONE ITEM TO THE ORDER.",
      PAYMENT_BELOW_DUE: "CASH RECEIVED IS LESS THAN THE AMOUNT DUE.",
      ORDER_EXPIRED: "THIS CUSTOMER ORDER HAS EXPIRED. SCAN A NEW QR.",
      ORDER_NOT_PENDING: "THIS QR ORDER IS NO LONGER PENDING.",
      ORDER_NOT_FOUND: "ORDER NOT FOUND.",
      CUSTOMER_QR_INVALID: "THIS IS NOT A BARAMEEL CUSTOMER QR.",
      CUSTOMER_NOT_FOUND: "CUSTOMER CODE NOT FOUND.",
      CUSTOMER_QR_MISMATCH: "THE MARKS QR DOES NOT MATCH THIS CUSTOMER ORDER.",
      MARKS_RATE_NOT_CONFIGURED: "MARKS CONVERSION IS NOT CONFIGURED."
    };
    return map[code] || String(code || "REQUEST_FAILED").replaceAll("_", " ");
  }
  async function ensureSession() {
    try {
      const result = await api("me");
      if (result.shift) return result;
      return result;
    } catch (error) {
      removeSession();
      location.replace("./index.html?expired=1");
      throw error;
    }
  }
  async function logout() {
    const token = readSession();
    try { if (token) await authApi("logout", {}, token); } catch {}
    removeSession();
    clearDraft();
    clearIssued();
    location.replace("./index.html");
  }
  function bindLogout() {
    document.querySelectorAll("[data-logout]").forEach(button => button.addEventListener("click", logout));
  }
  function bindDeviceClock(elementId, includeDate = false) {
    const el = $(elementId);
    if (!el) return;
    const update = () => {
      const now = new Date();
      el.textContent = includeDate
        ? now.toLocaleString("en-EG", { dateStyle: "medium", timeStyle: "short" })
        : now.toLocaleTimeString("en-EG", { hour: "2-digit", minute: "2-digit" });
    };
    update();
    window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  }

  // Small, local arcade-style UI sounds. Audio starts only after an explicit user gesture.
  let cashierAudioContext = null;
  function playArcadeSound(kind = "select", level = 1) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!cashierAudioContext) cashierAudioContext = new AudioContextClass();
      const ctx = cashierAudioContext;
      const play = () => {
        if (kind === "cancel") {
          const osc = ctx.createOscillator(), gain = ctx.createGain(), start = ctx.currentTime;
          osc.type = "triangle";
          osc.frequency.setValueAtTime(620, start);
          osc.frequency.exponentialRampToValueAtTime(185, start + 0.19);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.16, start + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.21);
          osc.connect(gain); gain.connect(ctx.destination); osc.start(start); osc.stop(start + 0.23);
          return;
        }
        const pitch = Math.min(1.16, 1 + Math.max(0, Number(level || 1) - 1) * 0.035);
        [[620 * pitch, 0], [930 * pitch, 0.045]].forEach(([frequency, delay]) => {
          const osc = ctx.createOscillator(), gain = ctx.createGain(), start = ctx.currentTime + delay;
          osc.type = "square"; osc.frequency.setValueAtTime(frequency, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.12, start + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);
          osc.connect(gain); gain.connect(ctx.destination); osc.start(start); osc.stop(start + 0.11);
        });
      };
      if (ctx.state === "suspended") ctx.resume().then(play).catch(() => {});
      else play();
    } catch {}
  }

  // One clear arcade click for all cashier controls. Item cards already play their own quantity tone.
  document.addEventListener("click", (event) => {
    const control = event.target.closest("button, [role='button']");
    if (!control || control.disabled || control.closest(".pos-item-button")) return;
    playArcadeSound("tap");
  }, true);

  // Login screen
  const loginForm = $("loginForm");
  if (loginForm) {
    const pin = $("pin");
    const toggle = $("togglePin");
    if (toggle && pin) toggle.addEventListener("click", () => {
      pin.type = pin.type === "password" ? "text" : "password";
      toggle.textContent = pin.type === "password" ? "◉" : "◎";
    });
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $("loginButton");
      const message = $("loginError");
      notice(message, "");
      button.disabled = true;
      const label = button.querySelector("span");
      if (label) label.textContent = "CHECKING...";
      try {
        const result = await authApi("login", {
          cashier_code: $("cashierCode").value.trim().toLowerCase(),
          pin: pin.value.trim()
        }, "");
        writeSession(result.session_token);
        // Always show Shift Start after login. Cache-bust the route to avoid stale redirects.
        location.assign("./shift-start.html?from=login&screen=shift-start-v12&t=" + Date.now());
      } catch (error) {
        notice(message, friendly(error.code || error.message));
        pin.value = "";
        pin.focus();
      } finally {
        button.disabled = false;
        if (label) label.textContent = "LOG IN";
      }
    });
    const params = new URLSearchParams(location.search);
    if (params.get("expired")) notice($("loginError"), "YOUR SESSION ENDED. PLEASE LOG IN AGAIN.", "warning");
  }

  // Shift start — the visible serial is always the next printed order number.
  const shiftStartForm = $("shiftStartForm");
  if (shiftStartForm) {
    bindLogout();
    const notebookRows = $("notebookRows");
    const changeNotebookButton = $("addNotebook");
    const actionLabel = $("notebookActionLabel");
    const serialCaption = $("shiftSerialCaption");
    const errorEl = $("shiftStartError");
    let activeShift = null;
    let currentExpectedOrderNo = "";
    let forceNotebookChange = false;
    function renderFirstOrderInput(value = "", readOnly = false) {
      notebookRows.innerHTML = "";
      const row = document.createElement("div");
      row.className = "notebook-row";
      const input = document.createElement("input");
      input.id = "firstOrderNumber"; input.className = "input"; input.type = "text";
      input.inputMode = "numeric"; input.pattern = "[0-9]*"; input.placeholder = "";
      input.autocomplete = "off"; input.enterKeyHint = "done"; input.maxLength = 18;
      input.value = value; input.readOnly = readOnly;
      input.addEventListener("input", () => { input.value = input.value.replace(/[^0-9]/g, "").slice(0, 18); });
      input.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); input.blur(); } });
      row.append(input); notebookRows.append(row); return input;
    }
    renderFirstOrderInput();
    if (changeNotebookButton) changeNotebookButton.addEventListener("click", () => {
      if (!activeShift) return;
      forceNotebookChange = true;
      const input = $("firstOrderNumber");
      if (!input) return;
      input.value = currentExpectedOrderNo;
      if (actionLabel) actionLabel.textContent = "NEW NOTEBOOK • NEXT ORDER SERIAL";
      input.focus();
    });
    (async () => {
      try {
        const me = await ensureSession();
        setText("cashierName", me.cashier.name.toUpperCase());
        if (me.shift) {
          activeShift = me.shift;
          bindDeviceClock("shiftStartTime", true);
          currentExpectedOrderNo = String(me.shift.current_order_no || "").trim();
          renderFirstOrderInput(currentExpectedOrderNo, true);
          if (serialCaption) serialCaption.textContent = "NEXT ORDER NUMBER";
          if (changeNotebookButton) changeNotebookButton.disabled = false;
          if (actionLabel) actionLabel.textContent = "ADD NEW PAPER BOOK";
          notice(errorEl, "");
        } else {
          bindDeviceClock("shiftStartTime", true);
          const suggested = me.recommended_first_order_no == null ? "" : String(me.recommended_first_order_no);
          renderFirstOrderInput(suggested, false);
          if (serialCaption) serialCaption.textContent = "FIRST ORDER NUMBER";
          if (changeNotebookButton) changeNotebookButton.disabled = true;
          if (actionLabel) actionLabel.textContent = "ENTER FIRST ORDER NUMBER";
        }
      } catch (error) { notice(errorEl, friendly(error.code || error.message)); }
    })();
    shiftStartForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (event.submitter && event.submitter.id !== "startShiftButton") return;
      if (!event.submitter && document.activeElement?.matches("#notebookRows input")) return;
      notice(errorEl, "");
      const firstOrderNo = String($("firstOrderNumber")?.value || "").trim();
      const button = $("startShiftButton");
      if (!/^[1-9][0-9]{0,17}$/.test(firstOrderNo) || Number(firstOrderNo) > 9223372036854775758) {
        notice(errorEl, "ENTER A VALID FIRST ORDER NUMBER (DIGITS ONLY).");
        $("firstOrderNumber")?.focus();
        return;
      }
      button.disabled = true;
      try {
        if (activeShift) {
          if (firstOrderNo !== currentExpectedOrderNo) throw Object.assign(new Error("ORDER_SERIAL_NOT_NEXT"), { code: "ORDER_SERIAL_NOT_NEXT" });
          if (forceNotebookChange) {
            await api("add_notebook", { serial: firstOrderNo });
          }
          location.replace("./pos.html"); return;
        }
        const floatValue = window.prompt("OPENING CASH FLOAT (EGP)", $("openingFloat").value || "0");
        if (floatValue === null) return;
        if (!/^\d+(?:\.\d{1,2})?$/.test(floatValue.trim())) { notice(errorEl, "ENTER A VALID OPENING CASH AMOUNT."); return; }
        $("openingFloat").value = floatValue.trim();
        await api("start_shift", { opening_float: parseNum($("openingFloat").value), notebooks: [firstOrderNo] });
        location.replace("./pos.html");
      } catch (error) { notice(errorEl, friendly(error.code || error.message)); }
      finally { button.disabled = false; }
    });
  }

  // POS / CD system / QR scan
  const posRoot = $("posRoot");
  if (posRoot) {
    bindLogout();
    let me = null, catalog = [], rate = 10, cart = {}, activeTab = "cd", activeFamily = "", pendingOrder = null, redeemCustomer = null, scanner = null;
    const familyOrder = ["C","F","G","K","R","V","T","M","S","D"];
    const familyTitle = {C:"CORN DOGS",F:"FRIED STUFFED BURGERS",G:"MAGMA",K:"KIKO & CARGO",R:"WRAPS",V:"FRIES",T:"TAMTAM",M:"DESSERT",S:"SOFT SERVE",D:"DRINKS"};
    const cashInput = $("cashReceived"), discountInput = $("discountEgp");
    const itemGrid = $("itemGrid"), qrPanel = $("qrPanel");
    function currentItems() {
      if (activeTab === "qr" && pendingOrder) return pendingOrder.items || [];
      return catalog.filter(item => Number(cart[item.code] || 0) > 0).map(item => ({
        code: item.code, item_code: item.code, name: item.name, name_ar: item.name_ar,
        qty: Number(cart[item.code]), unit_egp: Number(item.price_egp), unit_marks: Number(item.marks),
        line_egp: Number(item.price_egp) * Number(cart[item.code]),
        line_marks: Number(item.marks) * Number(cart[item.code])
      }));
    }
    function totals() {
      const lines = currentItems();
      const qty = lines.reduce((n, x) => n + Number(x.qty || 0), 0);
      const egp = lines.reduce((n, x) => n + Number(x.line_egp ?? Number(x.unit_egp || 0) * Number(x.qty || 0)), 0);
      const marks = lines.reduce((n, x) => n + Number(x.line_marks ?? Number(x.unit_marks || 0) * Number(x.qty || 0)), 0);
      const discount = activeTab === "qr" ? Math.max(0, Math.min(parseNum(discountInput?.value), egp)) : 0;
      const redeemCap = Math.floor(Math.max(0, egp - discount) * rate * 0.15);
      const redeemMarks = redeemCustomer ? Math.min(Number(redeemCustomer.marks || 0), redeemCap) : 0;
      const redeemEgp = Math.round((redeemMarks / rate) * 100) / 100;
      const due = Math.max(0, egp - discount - redeemEgp);
      const paid = Math.max(0, parseNum(cashInput?.value));
      return { lines, qty, egp, marks, discount, redeemMarks, redeemEgp, due, paid, change: Math.max(0, paid - due) };
    }
    function renderTotals() {
      const t = totals();
      setText("totalMarks", fmt(t.marks, 2) + " MARKS");
      setText("totalEgp", money(t.egp));
      setText("totalQty", fmt(t.qty, 0));
      setText("posCartTotals", fmt(t.qty,0) + " ITEMS");
      setText("posTotalQty", fmt(t.qty,0));
      setText("posTotalMarks", fmt(t.marks,0));
      setText("posTotalEgp", money(t.egp));
      setText("posReviewCount", fmt(t.qty,0) + " ITEMS　→");
      setText("redeemValue", t.redeemMarks > 0 ? (fmt(t.redeemMarks, 0) + " MARKS = " + money(t.redeemEgp)) : "NO MARKS REDEEMED");
      setText("amountDue", money(t.due));
      setText("changeValue", money(t.change));
      const redeemArea = $("redeemSummary");
      if (redeemArea) redeemArea.classList.toggle("hidden", !redeemCustomer);
      const paymentWarning = $("paymentWarning");
      if (paymentWarning) paymentWarning.textContent = t.paid < t.due ? "CASH RECEIVED IS BELOW THE AMOUNT DUE." : "";
      const reviewButton = $("reviewOrderButton");
      if (reviewButton) reviewButton.disabled = t.qty < 1;
    }
    const familyColors = {C:"#c92d3b",F:"#f2a51e",G:"#30343a",K:"#1599a2",R:"#235d91",V:"#f05a20",T:"#a52e58",M:"#17734d",S:"#16865a",D:"#208b95"};
    function renderCatalog() {
      itemGrid.innerHTML = "";
      const grouped = new Map();
      for (const item of catalog) {
        const family = String(item.code || "").charAt(0).toUpperCase();
        if (!family) continue;
        if (!grouped.has(family)) grouped.set(family, []);
        grouped.get(family).push(item);
      }
      const availableFamilies = familyOrder.filter(family => grouped.has(family));
      if (!activeFamily || !grouped.has(activeFamily)) activeFamily = availableFamilies[0] || "";
      const familyNav = $("familyTabs");
      if (familyNav) {
        familyNav.innerHTML = "";
        for (const family of availableFamilies) {
          const tab = document.createElement("button");
          tab.type = "button";
          tab.className = "pos-family-tab" + (family === activeFamily ? " active" : "");
          tab.style.setProperty("--family-color", familyColors[family] || "#14234f");
          const label = document.createElement("strong");
          label.textContent = family;
          const count = document.createElement("small");
          count.textContent = grouped.get(family).length;
          tab.append(label, count);
          tab.setAttribute("aria-label", (familyTitle[family] || family) + ", " + count.textContent + " items");
          tab.addEventListener("click", () => { activeFamily = family; renderCatalog(); });
          familyNav.append(tab);
        }
      }
      if (!activeFamily || !grouped.has(activeFamily)) return;
      const items = grouped.get(activeFamily);
      const family = activeFamily;
      const group = document.createElement("section");
      group.className = "pos-family-group";
      group.dataset.family = family;
      const heading = document.createElement("div");
      heading.className = "pos-family-heading";
      heading.style.setProperty("--family-color", familyColors[family] || "#082d48");
      const code = document.createElement("span");
      code.className = "pos-family-code";
      code.textContent = family;
      const title = document.createElement("h2");
      title.textContent = familyTitle[family] || ("FAMILY " + family);
      const count = document.createElement("small");
      count.textContent = items.length + " ITEMS";
      heading.append(code, title, count);
      const cards = document.createElement("div");
      cards.className = "pos-family-items";
      for (const item of items) {
        const qty = Number(cart[item.code] || 0);
        const card = document.createElement("article");
        card.className = "pos-item-card" + (qty ? " selected" : "");
        card.style.setProperty("--family-color", familyColors[family] || "#082d48");
        const add = document.createElement("button");
        add.type = "button";
        add.className = "pos-item-add";
        add.setAttribute("aria-label", "Add one " + item.name);
        const top = document.createElement("span");
        top.className = "pos-item-topline";
        const itemCode = document.createElement("strong");
        itemCode.className = "pos-item-code";
        itemCode.textContent = item.code;
        const price = document.createElement("strong");
        price.className = "pos-item-price";
        price.textContent = fmt(item.marks, 0) + " MARKS";
        top.append(itemCode, price);
        const name = document.createElement("span");
        name.className = "pos-item-name";
        name.textContent = item.name || item.name_ar || item.code;
        const egp = document.createElement("span");
        egp.className = "pos-item-egp";
        egp.textContent = money(item.price_egp);
        add.append(top, name, egp);
        add.addEventListener("click", () => {
          cart[item.code] = Math.min(99, Number(cart[item.code] || 0) + 1);
          playArcadeSound("select", cart[item.code]);
          renderCatalog();
          renderTotals();
        });
        const controls = document.createElement("div");
        controls.className = "pos-qty-controls";
        const minus = document.createElement("button");
        minus.type = "button";
        minus.className = "pos-qty-button minus";
        minus.textContent = "−";
        minus.disabled = qty <= 0;
        minus.setAttribute("aria-label", "Remove one " + item.name);
        minus.addEventListener("click", () => {
          const next = Math.max(0, Number(cart[item.code] || 0) - 1);
          if (next) cart[item.code] = next; else delete cart[item.code];
          playArcadeSound("cancel");
          renderCatalog(); renderTotals();
        });
        const value = document.createElement("strong");
        value.className = "pos-qty-value";
        value.textContent = String(qty);
        const plus = document.createElement("button");
        plus.type = "button";
        plus.className = "pos-qty-button plus";
        plus.textContent = "+";
        plus.disabled = qty >= 99;
        plus.setAttribute("aria-label", "Add one " + item.name);
        plus.addEventListener("click", () => {
          cart[item.code] = Math.min(99, Number(cart[item.code] || 0) + 1);
          playArcadeSound("select", cart[item.code]);
          renderCatalog(); renderTotals();
        });
        controls.append(minus, value, plus);
        card.append(add, controls);
        cards.append(card);
      }
      group.append(heading, cards);
      itemGrid.append(group);
    }
    function setTab(tab) {
      activeTab = tab;
      $("cdTab").classList.toggle("active", tab === "cd");
      $("qrTab").classList.toggle("active", tab === "qr");
      $("cdPanel").classList.toggle("hidden", tab !== "cd");
      $("qrPanel").classList.toggle("hidden", tab !== "qr");
      if (tab === "qr") setTimeout(() => startScanner("orderScanner", onOrderQr), 50);
      else stopScanner();
      renderTotals();
    }
    async function loadQrOrder(value) {
      const result = await api("load_qr_order", { qr_value: value });
      pendingOrder = result.order;
      if (redeemCustomer && redeemCustomer.id !== pendingOrder.customer_id) redeemCustomer = null;
      $("qrOrderLoaded").classList.add("hidden");
      renderTotals();
    }
    async function onOrderQr(value) {
      try {
        setText("qrScanMessage", "CHECKING CUSTOMER ORDER...");
        await loadQrOrder(value);
        setText("qrScanMessage", "");
        $("orderDetectedNumber").textContent = "ORDER #" + pendingOrder.order_no;
        $("orderDetectedItems").textContent = pendingOrder.items_qty + " ITEMS";
        $("orderDetectedModal").classList.add("show");
      } catch (error) {
        setText("qrScanMessage", friendly(error.code || error.message));
        if (activeTab === "qr") setTimeout(() => startScanner("orderScanner", onOrderQr), 500);
      }
    }
    function openModal(id) { $(id).classList.add("show"); }
    function closeModal(id) { $(id).classList.remove("show"); stopScanner(); }
    async function processMarksQr(value) {
      try {
        const result = await api("lookup_marks", { qr_value: value });
        if (activeTab === "qr" && pendingOrder && result.customer.id !== pendingOrder.customer_id) {
          throw Object.assign(new Error("CUSTOMER_QR_MISMATCH"), { code: "CUSTOMER_QR_MISMATCH" });
        }
        redeemCustomer = { ...result.customer, marks: result.marks, value_egp: result.value_egp };
        setText("redeemCustomerName", result.customer.name);
        setText("redeemCustomerBalance", fmt(result.marks,0) + " MARKS");
        const current = totals();
        const maxMarks = Math.min(Number(result.marks || 0), Math.floor(Math.max(0, current.egp - current.discount) * rate * 0.15));
        setText("redeemCustomerValue", fmt(maxMarks,0) + " MARKS  /  " + money(maxMarks / rate));
        $("redeemConfirm").disabled = result.marks <= 0;
        $("redeemResult").classList.remove("hidden");
        renderTotals();
        stopScanner();
      } catch (error) {
        notice($("redeemMessage"), friendly(error.code || error.message));
      }
    }
    async function startScanner(containerId, callback) {
      const host = $(containerId);
      if (!host || scanner) return;
      const fallback = $(containerId + "Fallback");
      let accepted = false;
      const onSuccess = decoded => {
        if (accepted) return;
        accepted = true;
        const value = String(decoded || "").trim();
        void stopScanner().then(() => { if (value) callback(value); });
      };
      if (fallback) fallback.textContent = "POINT THE RED LINE AT THE CUSTOMER QR.";
      if (!window.Html5Qrcode) {
        if (fallback) fallback.textContent = "QR READER UNAVAILABLE — CHECK YOUR CONNECTION.";
        return;
      }
      try {
        const formats = window.Html5QrcodeSupportedFormats
          ? [Html5QrcodeSupportedFormats.QR_CODE]
          : undefined;
        scanner = new Html5Qrcode(containerId, { formatsToSupport: formats, verbose: false });
        const config = {
          fps: 30,
          qrbox: (w, h) => {
            const size = Math.max(180, Math.min(320, Math.floor(Math.min(w, h) * .82)));
            return { width: size, height: size };
          },
          aspectRatio: 1,
          disableFlip: false,
          videoConstraints: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            advanced: [{ focusMode: "continuous" }]
          }
        };
        await scanner.start({ facingMode: "environment" }, config, onSuccess, () => {});
        if (fallback) fallback.textContent = "SCANNING — MOVE THE QR THROUGH THE RED LINE.";
      } catch (error) {
        const reason = String(error?.name || error?.message || "").toLowerCase();
        if (fallback) fallback.textContent =
          reason.includes("permission") || reason.includes("denied")
            ? "CAMERA PERMISSION BLOCKED — ALLOW CAMERA ACCESS IN BROWSER SETTINGS."
            : "QR SCANNER COULD NOT START — USE THE MANUAL ORDER CODE.";
        await stopScanner();
      }
    }
    async function stopScanner() {
      if (!scanner) return;
      const current = scanner; scanner = null;
      try { await current.stop(); } catch {}
      try { await current.clear(); } catch {}
    }
    async function openRedeem() {
      $("redeemMessage").textContent = "";
      $("redeemResult").classList.add("hidden");
      openModal("redeemModal");
      setTimeout(() => startScanner("marksScanner", processMarksQr), 80);
    }
    function makeDraft() {
      const t = totals();
      const previousDraft = loadDraft();
      const retainedPaid = cashInput ? t.paid : Number(previousDraft?.paid_egp || 0);
      return {
        method: activeTab,
        shift_id: me.shift.id,
        notebook_serial: me.shift.current_notebook || $("notebookSelect").value,
        items: t.lines.map(x => ({ code: x.code || x.item_code, qty: Number(x.qty) })),
        lines: t.lines,
        paid_egp: retainedPaid,
        discount_egp: t.discount,
        redeem_player_id: redeemCustomer?.id || null,
        redeem_customer: redeemCustomer,
        totals: t,
        order_id: activeTab === "qr" ? pendingOrder?.id : null,
        pending_order: pendingOrder
      };
    }
    $("cdTab").addEventListener("click", () => setTab("cd"));
    $("qrTab").addEventListener("click", () => setTab("qr"));
    $("redeemButton").addEventListener("click", openRedeem);
    $("redeemCancel").addEventListener("click", () => closeModal("redeemModal"));
    $("redeemConfirm").addEventListener("click", () => { closeModal("redeemModal"); renderTotals(); });
    $("redeemClear").addEventListener("click", () => { redeemCustomer = null; closeModal("redeemModal"); renderTotals(); });
    $("redeemManualButton").addEventListener("click", () => processMarksQr($("redeemManual").value.trim()));
    $("orderManualButton").addEventListener("click", () => onOrderQr($("orderManual").value.trim()));
    $("orderDetectedOk").addEventListener("click", () => {
      if (!pendingOrder) return;
      $("orderDetectedModal").classList.remove("show");
      const draft = makeDraft();
      if (!draft.items.length) return;
      saveDraft(draft);
      location.href = "./review-order.html";
    });
    ["input","change"].forEach(evt => {
      if (cashInput) cashInput.addEventListener(evt, renderTotals);
      if (discountInput) discountInput.addEventListener(evt, renderTotals);
    });
    $("reviewOrderButton").addEventListener("click", () => {
      const draft = makeDraft();
      if (!draft.items.length) return;
      saveDraft(draft);
      location.href = "./review-order.html";
    });
    $("addNotebookQuick").addEventListener("click", async () => {
      const serial = prompt("NEW NOTEBOOK SERIAL");
      if (!serial) return;
      try { await api("add_notebook", { serial }); location.reload(); }
      catch (error) { alert(friendly(error.code || error.message)); }
    });
    $("shiftEndButton").addEventListener("click", () => location.href = "./shift-end.html");

    (async () => {
      try {
        me = await ensureSession();
        if (!me.shift) { location.replace("./shift-start.html"); return; }
        setText("cashierBadge", me.cashier.name.toUpperCase());
        bindDeviceClock("shiftStarted", false);
        const select = $("notebookSelect");
        const currentBook = (me.shift.notebooks || []).find(book => book.is_current) || (me.shift.notebooks || [])[0] || null;
        const currentNotebook = String(me.shift.current_notebook || currentBook?.notebook_serial || "");
        select.innerHTML = "";
        if (currentNotebook) {
          const option = document.createElement("option");
          option.value = currentNotebook; option.textContent = currentNotebook;
          select.append(option); select.value = currentNotebook;
        }
        select.hidden = true;
        const nestedBook = currentBook?.notebooks ? (Array.isArray(currentBook.notebooks) ? currentBook.notebooks[0] : currentBook.notebooks) : null;
        const firstOrderNo = Number(nestedBook?.serial || currentNotebook || 0);
        const nextPaperNo = Number(me.shift.current_paper_no || nestedBook?.next_paper_no || 1);
        const nextPrintedOrderNo = Number(me.shift.current_order_no || (firstOrderNo ? firstOrderNo + nextPaperNo - 1 : 0));
        setText("currentOrderNumber", nextPrintedOrderNo > 0 ? fmt(nextPrintedOrderNo, 0) : "—");
        const list = await api("items");
        catalog = list.items || []; rate = Number(list.marks_per_egp || 10);
        const savedDraft = loadDraft();
        if (savedDraft && savedDraft.shift_id === me.shift.id) {
          if (savedDraft.method === "cd") {
            cart = {};
            (savedDraft.items || []).forEach(item => { cart[item.code] = Number(item.qty || 0); });
          }
          if (savedDraft.paid_egp != null && cashInput) cashInput.value = String(savedDraft.paid_egp);
          if (savedDraft.discount_egp != null && discountInput) discountInput.value = String(savedDraft.discount_egp);
          if (savedDraft.redeem_customer) redeemCustomer = savedDraft.redeem_customer;
          if (savedDraft.method === "qr" && savedDraft.pending_order) pendingOrder = savedDraft.pending_order;
        } else if (savedDraft) {
          clearDraft();
        }
        renderCatalog(); renderTotals();
        const initial = savedDraft?.method || sessionStorage.getItem("barameel.cashier.tab.v1") || "cd";
        setTab(initial === "qr" ? "qr" : "cd");
      } catch {}
    })();
  }

  // Review order
  const reviewRoot = $("reviewRoot");
  if (reviewRoot) {
    bindLogout();

    // Customer QR preview only. This screen intentionally does not query or change
    // the customer's wallet; marks integration will be added in a later phase.
    const customerQrModal = $("reviewCustomerQrModal");
    const customerQrMessage = $("reviewCustomerQrMessage");
    let customerQrScanner = null;
    const stopCustomerQrScanner = async () => {
      if (!customerQrScanner) return;
      const active = customerQrScanner;
      customerQrScanner = null;
      try { await active.stop(); } catch {}
      try { await active.clear(); } catch {}
    };
    const showCustomerQrValue = async (value) => {
      const clean = String(value || "").trim();
      if (!clean) return;
      await stopCustomerQrScanner();
      const result = $("reviewCustomerQrResult");
      result.textContent = clean;
      result.classList.remove("hidden");
      notice(customerQrMessage, "CUSTOMER QR CAPTURED — WALLET NOT ACCESSED.", "success");
    };
    const startCustomerQrScanner = async () => {
      await stopCustomerQrScanner();
      $("reviewCustomerQrResult").classList.add("hidden");
      $("reviewCustomerQrResult").textContent = "";
      $("reviewCustomerScannerFallback").textContent = "ALLOW CAMERA ACCESS TO SCAN THE CUSTOMER QR.";
      notice(customerQrMessage, "");
      if (!window.Html5Qrcode) {
        $("reviewCustomerScannerFallback").textContent = "CAMERA SCANNER UNAVAILABLE — ENTER THE QR VALUE BELOW.";
        return;
      }
      try {
        customerQrScanner = new Html5Qrcode("reviewCustomerScanner");
        const cameras = await Html5Qrcode.getCameras();
        const camera = cameras.find(c => /back|rear|environment/i.test(c.label));
        if (camera) {
          await customerQrScanner.start(camera.id, { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 },
            decoded => { void showCustomerQrValue(decoded); }, () => {});
        } else {
          await customerQrScanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 },
            decoded => { void showCustomerQrValue(decoded); }, () => {});
        }
      } catch {
        await stopCustomerQrScanner();
        $("reviewCustomerScannerFallback").textContent = "ALLOW CAMERA ACCESS OR ENTER THE QR VALUE BELOW.";
      }
    };
    $("reviewCustomerQrButton").addEventListener("click", () => {
      customerQrModal.classList.add("show");
      customerQrModal.setAttribute("aria-hidden", "false");
      void startCustomerQrScanner();
    });
    $("reviewCustomerQrClose").addEventListener("click", async () => {
      await stopCustomerQrScanner();
      customerQrModal.classList.remove("show");
      customerQrModal.setAttribute("aria-hidden", "true");
    });
    $("reviewCustomerQrRescan").addEventListener("click", () => { void startCustomerQrScanner(); });
    $("reviewCustomerQrManualButton").addEventListener("click", () => {
      void showCustomerQrValue($("reviewCustomerQrManual").value);
    });
    customerQrModal.addEventListener("click", async event => {
      if (event.target === customerQrModal) {
        await stopCustomerQrScanner();
        customerQrModal.classList.remove("show");
        customerQrModal.setAttribute("aria-hidden", "true");
      }
    });
    const draft = loadDraft();
    if (!draft) { location.replace("./pos.html"); }
    else {
      const paidInput = $("reviewCashReceived");
      if (paidInput) paidInput.value = String(draft.paid_egp || "");
      const render = () => {
        const lines = draft.lines || [];
        $("reviewLines").innerHTML = lines.map(line => {
          const code = String(line.code || line.item_code || "").replaceAll("<","&lt;");
          return '<div class="order-line"><span>' + code + '</span><span>× ' + fmt(line.qty,0) + '</span></div>';
        }).join("");
        const t = draft.totals || {};
        setText("reviewOrderKind", draft.method === "qr" ? "QR CUSTOMER ORDER" : "CD SYSTEM ORDER");
        setText("reviewQty", fmt(t.qty || draft.items.reduce((n,x)=>n+Number(x.qty||0),0),0));
        // The artwork already prints MARKS in its labels; render numeric values only.
        setText("reviewMarks", fmt(Math.max(0,Number(t.marks||0)-Number(t.redeemMarks||0)),0));
        setText("reviewSubtotal", fmt(t.marks,0));
        setText("reviewDiscount", money(t.discount));
        setText("reviewRedeem", fmt(t.redeemMarks,0));
        updateReviewPayment();
      };
      const updateReviewPayment = () => {
        const t = draft.totals || {};
        const due = Math.max(0, Number(t.egp || 0) - Number(draft.discount_egp ?? t.discount ?? 0) - Number(t.redeemEgp || 0));
        const paid = Math.max(0, parseNum(paidInput?.value));
        const change = Math.max(0, paid - due);
        draft.paid_egp = paid;
        t.due = due; t.paid = paid; t.change = change; draft.totals = t;
        // EGP is already printed in the artwork beside these live values.
        setText("reviewDue", fmt(due,2));
        setText("reviewPaid", fmt(paid,2));
        setText("reviewChange", fmt(change,2));
        $("issueOrderButton").disabled = paid < due;
      };
      if (paidInput) paidInput.addEventListener("input", () => {
        updateReviewPayment();
        saveDraft(draft);
      });
      render();

      // Fetch the next printed order number and paper index from the active notebook.
      let paperSequence = null;
      const showPaperSequence = (orderNo, paperNo) => {
        paperSequence = { order_no: Number(orderNo), paper_no: Number(paperNo) };
        setText("reviewOrderNo", fmt(paperSequence.order_no,0));
        setText("reviewPaperNo", "");
      };
      (async () => {
        try {
          const identity = await ensureSession();
          if (!identity.shift) {
            location.replace("./shift-start.html");
            return;
          }
          const books = identity.shift.notebooks || [];
          const wantedSerial = String(draft.notebook_serial || identity.shift.current_notebook || "");
          const book = books.find(x => x.notebook_serial === wantedSerial && x.is_current)
            || books.find(x => x.is_current)
            || books.find(x => x.notebook_serial === wantedSerial)
            || books[0];
          const bookMeta = book?.notebooks
            ? (Array.isArray(book.notebooks) ? book.notebooks[0] : book.notebooks)
            : null;
          const firstOrderNo = Number(bookMeta?.serial || book?.notebook_serial || wantedSerial);
          const paperNo = Number(bookMeta?.next_paper_no || identity.shift.current_paper_no || 1);
          if (firstOrderNo > 0 && paperNo >= 1) {
            draft.notebook_serial = String(book?.notebook_serial || wantedSerial);
            showPaperSequence(firstOrderNo + paperNo - 1, paperNo);
          } else {
            paperSequence = null;
            setText("reviewOrderNo", "—");
            setText("reviewPaperNo", "");
          }
        } catch (error) {
          notice($("reviewError"), friendly(error.code || error.message));
        }
      })();

      const skipPaperButton = $("skipPaperButton");
      if (skipPaperButton) skipPaperButton.addEventListener("click", async () => {
        if (!paperSequence || skipPaperButton.disabled) return;
        const skippedOrderNo = paperSequence.order_no;
        const skippedPaperNo = paperSequence.paper_no;
        if (!confirm("Skip damaged order number " + skippedOrderNo + "? This number will not be reused.")) return;
        skipPaperButton.disabled = true;
        notice($("reviewError"), "");
        try {
          const result = await api("skip_paper_form", {
            notebook_serial: draft.notebook_serial,
            reason: "DAMAGED_FORM"
          });
          if (result.next_order_no != null) {
            showPaperSequence(result.next_order_no, result.next_paper_no);
            notice($("reviewError"), "ORDER NUMBER " + skippedOrderNo + " SKIPPED. NEXT ORDER: " + result.next_order_no + ".", "success");
          } else {
            paperSequence = null;
            setText("reviewOrderNo", "—");
            skipPaperButton.disabled = true;
            notice($("reviewError"), "UNABLE TO DETERMINE THE NEXT ORDER NUMBER.", "warning");
          }
        } catch (error) {
          notice($("reviewError"), friendly(error.code || error.message));
          skipPaperButton.disabled = false;
        }
      });

      $("editOrderButton").addEventListener("click", () => location.href = "./pos.html");
      $("cancelOrderButton").addEventListener("click", async () => {
        if (!confirm("CANCEL THIS ORDER?")) return;
        playArcadeSound("cancel");
        const button = $("cancelOrderButton");
        button.disabled = true;
        try {
          if (draft.method === "qr" && draft.order_id) {
            await api("cancel_qr_order", { order_id: draft.order_id });
          } else {
            await api("cancel_cd_order", { items: draft.items });
          }
          clearDraft();
          location.replace("./pos.html");
        } catch (error) {
          notice($("reviewError"), friendly(error.code || error.message));
          button.disabled = false;
        }
      });
      $("issueOrderButton").addEventListener("click", async () => {
        const button = $("issueOrderButton"), message = $("reviewError");
        notice(message, "");
        button.disabled = true; button.textContent = "ISSUING...";
        try {
          let result;
          if (draft.method === "qr") {
            result = await api("finalize_qr_order", {
              order_id: draft.order_id,
              notebook_serial: draft.notebook_serial,
              paid_egp: draft.paid_egp,
              discount_egp: draft.discount_egp,
              redeem_player_id: draft.redeem_player_id
            });
          } else {
            result = await api("create_cd_order", {
              notebook_serial: draft.notebook_serial,
              items: draft.items,
              paid_egp: draft.paid_egp,
              discount_egp: draft.discount_egp,
              redeem_player_id: draft.redeem_player_id
            });
          }
          if (!result.ok) throw Object.assign(new Error(result.code || "ORDER_ISSUE_FAILED"), { code: result.code });
          const full = await api("order", { order_id: result.order_id });
          saveIssued(full.order);
          clearDraft();
          location.replace("./order-slip.html");
        } catch (error) {
          notice(message, friendly(error.code || error.message));
          button.disabled = false; button.textContent = "ISSUE ORDER";
        }
      });
    }
  }

  // Order slip
  const slipRoot = $("slipRoot");
  if (slipRoot) {
    bindLogout();
    const issued = loadIssued();
    if (!issued) location.replace("./pos.html");
    else {
      setText("slipOrderNo", fmt(issued.printed_order_no || issued.order_no,0));
      setText("slipPaperNo", "");
      setText("slipNotebook", issued.notebook_serial);
      setText("slipTotalQty", fmt(issued.items_qty,0));
      setText("slipTotalMarks", fmt(issued.total_marks,0));
      const slipRows = $("slipLines");
      slipRows.replaceChildren();
      const items = issued.items || [];
      slipRows.style.setProperty("--slip-row-count", String(Math.max(1, Math.min(8, items.length))));
      items.forEach(item => {
        const row = document.createElement("div"); row.className = "slip-row";
        const itemCell = document.createElement("div"); itemCell.className = "slip-item-cell";
        const check = document.createElement("span"); check.className = "slip-item-check"; check.setAttribute("aria-hidden","true");
        const code = document.createElement("strong"); code.className = "slip-item-code"; code.textContent = String(item.item_code || item.code || "");
        const name = document.createElement("span"); name.className = "slip-item-name"; name.textContent = String(item.name || item.commercial_name || "");
        itemCell.append(check,code,name);
        const qtyCell = document.createElement("div"); qtyCell.className = "slip-item-qty"; qtyCell.textContent = fmt(item.qty,0);
        row.append(itemCell,qtyCell); slipRows.append(row);
      });
      $("newOrderButton").addEventListener("click", () => {
        clearDraft(); clearIssued(); cartCleanup(); location.replace("./pos.html");
      });
      $("backToPosButton").addEventListener("click", () => location.href = "./pos.html");
    }
  }

  function cartCleanup() { try { sessionStorage.removeItem("barameel.cashier.cart.v1"); } catch {} }

  // Shift end / cash reconciliation
  const shiftEndRoot = $("shiftEndRoot");
  if (shiftEndRoot) {
    bindLogout();
    let summary = null;
    const denominations = [200,100,50,20,10,5,1];
    function cashCount() {
      const result = {};
      let total = 0;
      denominations.forEach(d => {
        const count = Math.max(0, Math.floor(parseNum($("cash" + d)?.value)));
        result[String(d)] = count;
        total += d * count;
      });
      setText("countedCash", money(total));
      return { counts: result, total };
    }
    function renderWithdrawals(rows) {
      $("withdrawalRows").innerHTML = "";
      for (const row of rows || []) {
        const div = document.createElement("div"); div.className = "withdrawal-row";
        const reason = document.createElement("input"); reason.className = "input"; reason.value = row.reason; reason.readOnly = true;
        const amount = document.createElement("input"); amount.className = "input"; amount.value = fmt(row.amount_egp,2); amount.readOnly = true;
        const remove = document.createElement("button"); remove.className = "delete-row"; remove.textContent = "✓"; remove.disabled = true;
        div.append(reason,amount,remove); $("withdrawalRows").append(div);
      }
    }
    async function refreshSummary() {
      summary = await api("summary");
      const s = summary;
      const identity = await api("me");
      setText("shiftCashier", identity.cashier?.name || "");
      setText("shiftStartedAt", new Date(s.shift.started_at).toLocaleString("en-EG"));
      setText("shiftDuration", Math.max(0,Math.round((Date.now()-new Date(s.shift.started_at).getTime())/60000)) + " MIN");
      const firstPrintedNo = s.first_order_no ?? s.shift.first_order_no;
      const lastPrintedNo = s.last_order_no ?? s.shift.last_order_no;
      setText("shiftOrderRangeStart", firstPrintedNo == null ? "—" : fmt(firstPrintedNo,0));
      setText("shiftOrderRangeEnd", lastPrintedNo == null ? "—" : fmt(lastPrintedNo,0));
      const bookList = s.notebooks || [];
      setText("shiftNotebookLabel", bookList.length ? bookList[bookList.length - 1] : "—");
      setText("issuedOrders", fmt(s.issued_orders,0));
      setText("cancelledOrders", fmt(s.cancelled_orders,0));
      setText("totalItems", fmt(s.total_items,0));
      setText("totalMarks", fmt(s.total_marks,0));
      setText("totalDue", money(s.total_due_egp));
      setText("totalReceived", money(s.total_received_egp));
      setText("totalChange", money(s.total_change_egp));
      setText("openingFloat", money(s.opening_float_egp));
      setText("totalWithdrawals", money(s.total_withdrawals_egp));
      renderWithdrawals(s.withdrawals);
      calculate();
    }
    function calculate() {
      if (!summary) return;
      const cash = cashCount();
      const net = cash.total - Number(summary.opening_float_egp || 0) - Number(summary.total_withdrawals_egp || 0);
      const expected = Number(summary.expected_sales_cash_egp || 0);
      const difference = net - expected;
      setText("netCash", money(net));
      setText("expectedCash", money(expected));
      setText("cashDifference", money(difference));
      const diff = $("cashDifference");
      if (diff) diff.style.color = Math.abs(difference) < 0.01 ? "#14744f" : "#ba251b";
      return { cash, net, expected, difference };
    }
    denominations.forEach(d => $("cash" + d).addEventListener("input", () => { calculate(); $("calculatedFlag").dataset.done = "0"; }));
    $("addWithdrawalButton").addEventListener("click", async () => {
      const reason = $("withdrawalReason").value.trim();
      const amount = parseNum($("withdrawalAmount").value);
      notice($("withdrawalError"), "");
      try {
        await api("withdraw", { reason, amount_egp: amount });
        $("withdrawalReason").value = ""; $("withdrawalAmount").value = "";
        await refreshSummary();
      } catch (error) { notice($("withdrawalError"), friendly(error.code || error.message)); }
    });
    $("calculateCashButton").addEventListener("click", () => {
      const result = calculate();
      $("calculatedFlag").dataset.done = "1";
      notice($("cashCalcMessage"), "TOTALS CALCULATED. CHECK THE DIFFERENCE BEFORE ENDING THE SHIFT.", "success");
      setText("cashDifference", money(result.difference));
    });
    $("endShiftButton").addEventListener("click", async () => {
      const check = $("confirmCashMatch").checked;
      const calc = calculate();
      if (!check || $("calculatedFlag").dataset.done !== "1") {
        notice($("shiftEndError"), "CALCULATE TOTALS AND CONFIRM THE CASH COUNT FIRST.");
        return;
      }
      if (!confirm("END THIS SHIFT? YOU CANNOT ADD ORDERS AFTER CLOSING.")) return;
      $("endShiftButton").disabled = true;
      try {
        await api("end_shift", {
          cash_count: calc.cash.counts,
          cash_counted_egp: calc.cash.total,
          notes: "Cash difference: " + calc.difference.toFixed(2) + " EGP"
        });
        removeSession(); clearDraft(); clearIssued();
        location.replace("./index.html?shift=ended");
      } catch (error) {
        notice($("shiftEndError"), friendly(error.code || error.message));
        $("endShiftButton").disabled = false;
      }
    });
    refreshSummary().catch(error => notice($("shiftEndError"), friendly(error.code || error.message)));
  }

  // Owner console — independent from cashier sessions.
  const ownerLoginForm = $("ownerLoginForm");
  if (ownerLoginForm) {
    let supa = null, ownerToken = "", currentCashiers = [], currentItems = [];
    const ownerFunction = API_BASE + "/cashier-owner";
    function ownerClient() {
      if (!window.supabase?.createClient) throw new Error("SUPABASE_CLIENT_NOT_LOADED");
      if (!supa) supa = window.supabase.createClient(window.BARAMEEL_SUPABASE_URL, PUBLIC_KEY);
      return supa;
    }
    async function ownerRequest(action, payload = {}) {
      const response = await post(ownerFunction, { action, ...payload }, ownerToken);
      return response;
    }
    function showOwnerPanel(email) {
      $("ownerLoginPanel").classList.add("hidden");
      $("ownerPanel").classList.remove("hidden");
      setText("ownerEmail", email || "OWNER");
      loadOwnerData();
    }
    async function signInOwner(event) {
      event.preventDefault();
      notice($("ownerLoginError"), "");
      const btn = $("ownerLoginButton"); btn.disabled = true;
      const email = $("ownerEmailInput").value.trim();
      const password = $("ownerPasswordInput").value;
      const activationCode = $("ownerBootstrapCode").value.trim();
      try {
        const client = ownerClient();
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error || !data.session) {
          notice($("ownerLoginError"), "EMAIL OR SUPABASE PASSWORD IS INCORRECT. USE THE PASSWORD OF THIS AUTH ACCOUNT, NOT A CASHIER PIN.", "error");
          return;
        }
        ownerToken = data.session.access_token;
        let ownerStatus = null;
        try {
          ownerStatus = await ownerRequest("status");
        } catch (statusError) {
          if (statusError.code !== "OWNER_ONLY") throw statusError;
        }
        if (ownerStatus?.owner) {
          showOwnerPanel(ownerStatus.email || data.user.email);
          return;
        }
        if (!activationCode) {
          notice($("ownerLoginError"), "EMAIL AND PASSWORD ARE CORRECT. THIS ACCOUNT IS NOT AN OWNER YET. ENTER THE ONE-TIME ACTIVATION CODE BELOW TO REGISTER IT.", "warning");
          return;
        }
        try {
          await ownerRequest("claim", { bootstrap_code: activationCode });
          $("ownerBootstrapCode").value = "";
          showOwnerPanel(data.user.email);
        } catch (claimError) {
          if (claimError.code === "OWNER_BOOTSTRAP_INVALID" || claimError.code === "OWNER_ALREADY_CONFIGURED") {
            notice($("ownerLoginError"), "THE ACTIVATION CODE IS INVALID, EXPIRED OR ALREADY USED. ONLY THE FIRST OWNER CAN CLAIM IT.", "error");
          } else {
            notice($("ownerLoginError"), "OWNER ACTIVATION FAILED: " + friendly(claimError.code || claimError.message), "error");
          }
        }
      } catch (error) {
        notice($("ownerLoginError"), "COULD NOT VERIFY OWNER ACCESS. " + friendly(error.code || error.message), "error");
      } finally { btn.disabled = false; }
    }
    ownerLoginForm.addEventListener("submit", signInOwner);

    async function loadCashiers() {
      const r = await ownerRequest("list_cashiers"); currentCashiers = r.cashiers || [];
      $("cashierTableBody").innerHTML = currentCashiers.map(c => '<tr><td>'+c.display_name+'</td><td>'+c.cashier_code+'</td><td>'+(c.is_active?'ACTIVE':'DISABLED')+'</td><td><button class="secondary small-button" data-edit-cashier="'+c.id+'">EDIT</button> <button class="danger small-button" data-toggle-cashier="'+c.id+'" data-active="'+(!c.is_active)+'">'+(c.is_active?'DISABLE':'ENABLE')+'</button></td></tr>').join("");
      $("cashierTableBody").querySelectorAll("[data-edit-cashier]").forEach(button => button.addEventListener("click", () => {
        const c = currentCashiers.find(x => x.id === button.dataset.editCashier);
        $("cashierId").value = c.id; $("cashierNameInput").value = c.display_name;
        $("cashierCodeInput").value = c.cashier_code; $("cashierPinInput").value = "";
        setText("cashierFormTitle","EDIT CASHIER — LEAVE PIN BLANK TO KEEP IT");
      }));
      $("cashierTableBody").querySelectorAll("[data-toggle-cashier]").forEach(button => button.addEventListener("click", async () => {
        await ownerRequest("set_cashier_active",{cashier_id:button.dataset.toggleCashier,is_active:button.dataset.active==="true"});
        await loadCashiers();
      }));
    }
    async function loadItems() {
      const r = await ownerRequest("list_items"); currentItems = r.items || [];
      $("itemsTableBody").innerHTML = currentItems.map(i => '<tr><td>'+i.code+'</td><td>'+i.name+'</td><td>'+fmt(i.marks,0)+'</td><td>'+money(i.price_egp)+'</td><td>'+(i.active?'ACTIVE':'INACTIVE')+'</td><td><button class="secondary small-button" data-edit-item="'+i.code+'">EDIT</button> <button class="danger small-button" data-toggle-item="'+i.code+'" data-active="'+(!i.active)+'">'+(i.active?'DISABLE':'ENABLE')+'</button></td></tr>').join("");
      $("itemsTableBody").querySelectorAll("[data-edit-item]").forEach(button => button.addEventListener("click", () => {
        const item = currentItems.find(x => x.code === button.dataset.editItem);
        $("itemCodeInput").value = item.code; $("itemNameInput").value = item.name;
        $("itemArabicInput").value = item.name_ar || ""; $("itemFamilyInput").value = item.family || "";
        $("itemFamilyNameInput").value = item.family_name || ""; $("itemMarksInput").value = item.marks;
        $("itemSortInput").value = item.sort_order; setText("itemFormTitle","EDIT ITEM");
      }));
      $("itemsTableBody").querySelectorAll("[data-toggle-item]").forEach(button => button.addEventListener("click", async () => {
        await ownerRequest("set_item_active",{code:button.dataset.toggleItem,active:button.dataset.active==="true"});
        await loadItems();
      }));
    }
    async function loadOwnerData() {
      try { await Promise.all([loadCashiers(),loadItems()]); }
      catch (error) { notice($("ownerPanelError"), error.code || error.message); }
    }
    $("cashierForm").addEventListener("submit", async event => {
      event.preventDefault();
      try {
        await ownerRequest("save_cashier",{
          cashier_id:$("cashierId").value||null,
          display_name:$("cashierNameInput").value.trim(),
          cashier_code:$("cashierCodeInput").value.trim().toLowerCase(),
          pin:$("cashierPinInput").value.trim()||null
        });
        $("cashierForm").reset(); $("cashierId").value=""; setText("cashierFormTitle","ADD CASHIER");
        await loadCashiers(); notice($("ownerPanelError"),"CASHIER SAVED.","success");
      } catch(error) { notice($("ownerPanelError"),error.code||error.message); }
    });
    $("clearCashierForm").addEventListener("click",()=>{$("cashierForm").reset();$("cashierId").value="";setText("cashierFormTitle","ADD CASHIER");});
    $("itemForm").addEventListener("submit",async event=>{
      event.preventDefault();
      try {
        await ownerRequest("save_item",{
          code:$("itemCodeInput").value.trim().toUpperCase(),name:$("itemNameInput").value.trim(),
          name_ar:$("itemArabicInput").value.trim(),family:$("itemFamilyInput").value.trim().toUpperCase(),
          family_name:$("itemFamilyNameInput").value.trim(),marks:parseNum($("itemMarksInput").value),
          sort_order:parseNum($("itemSortInput").value),active:true
        });
        $("itemForm").reset(); setText("itemFormTitle","ADD / UPDATE ITEM");
        await loadItems(); notice($("ownerPanelError"),"ITEM SAVED.","success");
      } catch(error) { notice($("ownerPanelError"),error.code||error.message); }
    });
    $("clearItemForm").addEventListener("click",()=>{$("itemForm").reset();setText("itemFormTitle","ADD / UPDATE ITEM");});
    $("ownerLogout").addEventListener("click",async()=>{try{await ownerClient().auth.signOut();}catch{}location.reload();});
    document.querySelectorAll("[data-owner-tab]").forEach(button=>button.addEventListener("click",()=>{
      const target=button.dataset.ownerTab;
      document.querySelectorAll("[data-owner-tab]").forEach(b=>b.classList.toggle("active",b===button));
      $("ownerCashiers").classList.toggle("hidden",target!=="cashiers");
      $("ownerItems").classList.toggle("hidden",target!=="items");
      $("ownerAudit").classList.toggle("hidden",target!=="audit");
      if(target==="audit") loadAudit();
    }));
    async function loadAudit(){
      try{
        const r=await ownerRequest("list_audit");
        $("auditRows").innerHTML=(r.events||[]).map(e=>'<tr><td>'+new Date(e.created_at).toLocaleString()+'</td><td>'+e.event_type+'</td><td>'+JSON.stringify(e.details||{})+'</td></tr>').join("");
      }catch(error){notice($("ownerPanelError"),error.code||error.message);}
    }
  }
})();
