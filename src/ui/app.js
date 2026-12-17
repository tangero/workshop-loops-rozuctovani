// UI appky Rozúčtování. Žádný výpočet nad penězi: částky převádí
// api.parseAmount, zobrazuje api.formatCzk a vše ostatní počítá api.computeBill.
import qrcode from "./vendor/qrcode.js";

const BILL_KEY = "rozuctovani.bill";
const SETTINGS_KEY = "rozuctovani.settings";
const MAX_PEOPLE = 30;
const MAX_ITEMS = 100;
const MAX_NAME = 30;
const MAX_ITEM_NAME = 40;

/** Název položky zkrácený na 40 znaků (kap. 4.3), počítáno po znacích, ne po UTF-16 jednotkách. */
function clampItemName(v) {
  const chars = [...String(v)];
  return chars.length > MAX_ITEM_NAME ? chars.slice(0, MAX_ITEM_NAME).join("") : String(v);
}

const MSG_AMOUNT = "Zadejte částku v korunách, třeba 59,50.";
const MSG_DUPLICATE = "Jméno už u stolu je, přidejte třeba iniciálu.";
const MSG_NO_IBAN = "Pro QR platbu doplňte číslo účtu plátce.";
const MSG_TIP_WARNING = "Spropitné je přes 30 %. Je to správně?";

const SCREENS = [
  { n: 1, title: "Kdo je u stolu" },
  { n: 2, title: "Co jste měli" },
  { n: 3, title: "Spropitné" },
  { n: 4, title: "Kdo komu pošle" },
];

const TIP_OPTIONS = [
  { label: "Bez", tip: { mode: "none" } },
  { label: "5 %", tip: { mode: "percent", p: 5 } },
  { label: "10 %", tip: { mode: "percent", p: 10 } },
  { label: "15 %", tip: { mode: "percent", p: 15 } },
];

/**
 * @param {HTMLElement} root
 * @param {{ computeBill: Function, parseAmount: Function, formatCzk: Function,
 *           toIban: Function, spdPayload: Function, breakdown: Function,
 *           formatTipPercent: Function }} api
 * @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem?: (k: string) => void }} storage
 * @param {{ now?: () => Date }} [options]
 */
export function createApp(root, api, storage, options = {}) {
  const now = options.now || (() => new Date());
  const doc = root.ownerDocument || document;

  // ---------- úložiště ----------
  function read(key) {
    try {
      const raw = storage && storage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  function write(key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      // Úložiště nejde, appka funguje dál bez paměti.
    }
  }
  function remove(key) {
    try {
      if (typeof storage.removeItem === "function") storage.removeItem(key);
      else storage.setItem(key, "null");
    } catch {
      // nic
    }
  }

  function loadSettings() {
    const s = read(SETTINGS_KEY);
    return {
      account: s && typeof s.account === "string" ? s.account : "",
      payerName: s && typeof s.payerName === "string" ? s.payerName : "",
    };
  }

  function validBill(b) {
    try {
      return (
        b &&
        typeof b === "object" &&
        Array.isArray(b.people) &&
        b.people.every((p) => p && typeof p.id === "string" && typeof p.name === "string") &&
        typeof b.payerId === "string" &&
        Array.isArray(b.items) &&
        b.items.every(
          (i) => i && typeof i.id === "string" && Number.isInteger(i.price) && i.weights && typeof i.weights === "object",
        ) &&
        Number.isInteger(b.discount) &&
        b.tip &&
        typeof b.tip.mode === "string"
      );
    } catch {
      return false;
    }
  }

  let idCounter = 0;
  function newId(prefix) {
    idCounter += 1;
    return prefix + now().getTime().toString(36) + "-" + idCounter.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function newBill() {
    const people = [];
    let payerId = "";
    if (settings.payerName) {
      const id = newId("p");
      people.push({ id, name: settings.payerName });
      payerId = id;
    }
    /** @type {any} */
    const b = { people, payerId, items: [], discount: 0, tip: { mode: "none" } };
    if (settings.account) b.account = settings.account;
    return b;
  }

  let settings = loadSettings();
  let bill = (() => {
    const b = read(BILL_KEY);
    if (!validBill(b)) return newBill();
    for (const it of b.items) {
      if (typeof it.name !== "string" || !it.name.trim()) delete it.name;
      else it.name = clampItemName(it.name);
    }
    return b;
  })();

  function save() {
    const payer = bill.people.find((p) => p.id === bill.payerId);
    if (payer) settings.payerName = payer.name;
    write(BILL_KEY, bill);
    write(SETTINGS_KEY, settings);
  }

  // ---------- texty polí (oddělené od Bill) ----------
  function amountText(h) {
    if (!Number.isInteger(h) || h <= 0) return "";
    return String(api.formatCzk(h))
      .replace(/\s*Kč\s*$/, "")
      .replace(/[\u00A0\u202F]/g, " ")
      .trim();
  }

  const ui = {
    screen: 1,
    newName: "",
    nameError: "",
    priceText: /** @type {Record<string,string>} */ ({}),
    discountText: "",
    totalText: "",
    accountText: "",
    openItem: /** @type {string|null} */ (null),
    openCard: /** @type {string|null} */ (null),
    lastPersonId: /** @type {string|null} */ (null),
  };

  function initTexts() {
    ui.priceText = {};
    for (const it of bill.items) ui.priceText[it.id] = amountText(it.price);
    ui.discountText = amountText(bill.discount);
    ui.totalText = bill.tip.mode === "total" ? amountText(bill.tip.total) : "";
    ui.accountText = bill.account || "";
    ui.newName = "";
    ui.nameError = "";
    ui.openItem = null;
    ui.openCard = null;
    ui.lastPersonId = null;
  }
  initTexts();

  // ---------- výpočet (jen přes api) ----------
  function safeCompute(b) {
    try {
      return api.computeBill(b);
    } catch {
      return { ok: false, errors: [] };
    }
  }
  function parse(text) {
    try {
      return api.parseAmount(String(text));
    } catch {
      return null;
    }
  }
  function ibanOf(text) {
    if (!text) return null;
    try {
      return api.toIban(String(text));
    } catch {
      return null;
    }
  }

  function priceInvalid(id) {
    return parse(ui.priceText[id] ?? "") === null;
  }
  function discountInvalid() {
    return ui.discountText.trim() !== "" && parse(ui.discountText) === null;
  }
  function totalInvalid() {
    return bill.tip.mode === "total" && parse(ui.totalText) === null;
  }
  function hasParseErrors() {
    return bill.items.some((i) => priceInvalid(i.id)) || discountInvalid() || totalInvalid();
  }

  // Součet položek a částku po slevě UI nesčítá samo: zeptá se computeBill
  // na pomocný účet s jedním člověkem, který měl všechno.
  function amounts() {
    const P = "__soucet__";
    const mk = (items, discount) => ({
      people: [{ id: P, name: "Součet" }],
      payerId: P,
      items,
      discount,
      tip: { mode: "none" },
    });
    let items = bill.items
      .filter((it) => Number.isInteger(it.price) && it.price > 0)
      .map((it) => ({ id: it.id, price: it.price, weights: { [P]: 1 } }));
    let complete = items.length === bill.items.length;
    if (!items.length) return { subtotal: null, base: null, complete: false };
    let r = safeCompute(mk(items, 0));
    if (!r.ok) {
      const bad = new Set((r.errors || []).map((e) => e.itemId).filter(Boolean));
      items = items.filter((i) => !bad.has(i.id));
      complete = false;
      if (!items.length) return { subtotal: null, base: null, complete };
      r = safeCompute(mk(items, 0));
      if (!r.ok) return { subtotal: null, base: null, complete };
    }
    let base = null;
    if (complete) {
      const r2 = safeCompute(mk(items, bill.discount));
      if (r2.ok) base = r2.base;
    }
    return { subtotal: r.subtotal, base, complete };
  }

  function czk(h) {
    return api.formatCzk(h);
  }

  function errorText(e, am) {
    switch (e.code) {
      case "NO_PEOPLE":
        return "Přidejte aspoň jednoho člověka.";
      case "TOO_MANY_PEOPLE":
        return "Nejvýš 30 lidí.";
      case "EMPTY_NAME":
        return "Jméno je povinné.";
      case "NAME_TOO_LONG":
        return "Jméno může mít nejvýš 30 znaků.";
      case "DUPLICATE_NAME":
        return MSG_DUPLICATE;
      case "PAYER_INVALID":
        return "Vyberte, kdo platí.";
      case "NO_ITEMS":
        return "Přidejte aspoň jednu položku.";
      case "TOO_MANY_ITEMS":
        return "Nejvýš 100 položek.";
      case "INVALID_PRICE":
        return "Cena musí být mezi 0,01 Kč a 99 999,99 Kč.";
      case "ITEM_NO_PEOPLE":
        return "Položka nemá nikoho. Ťukněte na jméno.";
      case "INVALID_WEIGHT":
        return "Násobek musí být 1 až 9.";
      case "UNKNOWN_PERSON":
        return "Položka má násobek u člověka, který u stolu není.";
      case "INVALID_DISCOUNT":
        return MSG_AMOUNT;
      case "DISCOUNT_TOO_HIGH":
        return am.subtotal !== null
          ? `Sleva musí být menší než součet položek (${czk(am.subtotal)}).`
          : "Sleva musí být menší než součet položek.";
      case "INVALID_TIP":
        return "Vyberte spropitné.";
      case "TOTAL_BELOW_BASE":
        return am.base !== null
          ? `Celkem nemůže být méně než účet bez spropitného (${czk(am.base)}).`
          : "Celkem nemůže být méně než účet bez spropitného.";
      case "TOTAL_ABOVE_DOUBLE":
        return "Spropitné by bylo vyšší než celý účet.";
      default:
        return "Zkontrolujte zadání.";
    }
  }

  /** Aktuální stav: výsledek, chyby a hlášky pro jednotlivá místa. */
  function state() {
    const result = safeCompute(bill);
    const am = amounts();
    const errors = result.ok ? [] : result.errors || [];
    // Chyby, které už hlásí kontrola zápisu částky, neopakujeme.
    const shown = errors.filter((e) => {
      if (e.code === "INVALID_PRICE" && e.itemId && priceInvalid(e.itemId)) return false;
      if ((e.code === "INVALID_DISCOUNT" || e.code === "DISCOUNT_TOO_HIGH") && discountInvalid()) return false;
      if ((e.code === "TOTAL_BELOW_BASE" || e.code === "TOTAL_ABOVE_DOUBLE") && totalInvalid()) return false;
      return true;
    });
    const messages = [];
    for (const it of bill.items) if (priceInvalid(it.id)) messages.push(MSG_AMOUNT);
    if (discountInvalid()) messages.push(MSG_AMOUNT);
    if (totalInvalid()) messages.push(MSG_AMOUNT);
    for (const e of shown) messages.push(errorText(e, am));
    if (!result.ok && !messages.length) messages.push("Zkontrolujte zadání.");
    const canCompute = !!result.ok && !hasParseErrors();
    return { result, am, errors: shown, messages: [...new Set(messages)], canCompute };
  }

  // ---------- DOM ----------
  function h(tag, props, ...children) {
    const el = doc.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "text") el.textContent = String(v);
        else if (k === "class") el.className = v;
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (k === "value") el.value = v;
        else if (k === "checked") el.checked = !!v;
        else if (k === "disabled") el.disabled = !!v;
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.append(typeof c === "string" ? doc.createTextNode(c) : c);
    }
    return el;
  }

  /** Funkce, které po každé změně přepíšou jen závislé části obrazovky. */
  let derived = [];
  function derive(el, fn) {
    derived.push((st) => fn(el, st));
    return el;
  }

  function update() {
    const st = state();
    for (const fn of derived) fn(st);
  }

  function changed(full) {
    save();
    if (full) render();
    else update();
  }

  function render() {
    const active = doc.activeElement;
    const key = active && root.contains(active) ? active.getAttribute("data-key") : null;
    let sel = null;
    if (key && "selectionStart" in active) {
      try {
        sel = [active.selectionStart, active.selectionEnd];
      } catch {
        sel = null;
      }
    }

    derived = [];
    const st = state();
    if (ui.screen === 4 && !st.canCompute) ui.screen = 3;
    if (ui.screen > 1 && !bill.people.length) ui.screen = 1;

    root.replaceChildren(
      h("div", { class: "app" }, nav(st), h("main", { class: "screen", "data-screen": String(ui.screen) }, screenView())),
    );
    update();

    if (key) {
      const el = [...root.querySelectorAll("[data-key]")].find((e) => e.getAttribute("data-key") === key);
      if (el && typeof el.focus === "function") {
        el.focus();
        if (sel && typeof el.setSelectionRange === "function") {
          try {
            el.setSelectionRange(sel[0], sel[1]);
          } catch {
            // nic
          }
        }
      }
    }
  }

  function go(n) {
    ui.screen = n;
    ui.openCard = null;
    render();
    try {
      root.scrollIntoView?.({ block: "start" });
    } catch {
      // nic
    }
  }

  function nav() {
    return h(
      "nav",
      { class: "steps", "aria-label": "Kroky" },
      SCREENS.map((s) => {
        const btn = h("button", {
          type: "button",
          class: "step",
          "data-key": "step-" + s.n,
          "aria-current": ui.screen === s.n ? "step" : null,
          text: `${s.n}. ${s.title}`,
          onclick: () => go(s.n),
        });
        return derive(btn, (el, st) => {
          el.disabled = s.n > 1 && (!bill.people.length || (s.n === 4 && !st.canCompute));
        });
      }),
    );
  }

  function screenView() {
    switch (ui.screen) {
      case 1:
        return peopleScreen();
      case 2:
        return itemsScreen();
      case 3:
        return tipScreen();
      default:
        return resultScreen();
    }
  }

  function errorNote(filter) {
    return derive(h("div", { class: "errors", role: "alert" }), (el, st) => {
      const msgs = [...new Set(st.errors.filter(filter).map((e) => errorText(e, st.am)))];
      el.replaceChildren(...msgs.map((m) => h("p", { class: "error", text: m })));
    });
  }

  // ---------- obrazovka 1 ----------
  function addPerson() {
    const name = ui.newName.trim();
    if (!name) {
      ui.nameError = "Jméno je povinné.";
    } else if ([...name].length > MAX_NAME) {
      ui.nameError = "Jméno může mít nejvýš 30 znaků.";
    } else if (bill.people.some((p) => p.name.trim().toLocaleLowerCase("cs") === name.toLocaleLowerCase("cs"))) {
      ui.nameError = MSG_DUPLICATE;
    } else if (bill.people.length >= MAX_PEOPLE) {
      ui.nameError = "Nejvýš 30 lidí";
    } else {
      const id = newId("p");
      bill.people.push({ id, name });
      if (!bill.people.some((p) => p.id === bill.payerId)) bill.payerId = id;
      ui.newName = "";
      ui.nameError = "";
    }
    changed(true);
  }

  function removePerson(id) {
    bill.people = bill.people.filter((p) => p.id !== id);
    for (const it of bill.items) delete it.weights[id];
    if (bill.payerId === id) bill.payerId = bill.people.length ? bill.people[0].id : "";
    if (ui.lastPersonId === id) ui.lastPersonId = null;
    changed(true);
  }

  function peopleScreen() {
    const full = bill.people.length >= MAX_PEOPLE;
    const accountHint = derive(h("p", { class: "hint", "aria-live": "polite" }), (el) => {
      const t = ui.accountText.trim();
      if (!t) el.textContent = "Bez čísla účtu se výsledek ukáže, ale bez QR platby.";
      else if (ibanOf(t)) el.textContent = "Účet je v pořádku.";
      else el.textContent = "Číslo účtu nesedí. Zadejte třeba 19-2000145399/0800 nebo IBAN CZ…";
      el.className = t && !ibanOf(t) ? "hint error" : "hint";
    });

    return h(
      "section",
      null,
      h("h1", { text: "Kdo je u stolu" }),
      bill.people.length
        ? h(
            "ul",
            { class: "people" },
            bill.people.map((p) =>
              h(
                "li",
                { class: "person" },
                h(
                  "label",
                  { class: "payer" },
                  h("input", {
                    type: "radio",
                    name: "payer",
                    "data-key": "payer-" + p.id,
                    checked: bill.payerId === p.id,
                    onchange: () => {
                      bill.payerId = p.id;
                      changed(true);
                    },
                  }),
                  h("span", { class: "person-name", text: p.name }),
                  bill.payerId === p.id ? h("span", { class: "badge", text: "platí" }) : null,
                ),
                h("button", {
                  type: "button",
                  class: "secondary small",
                  "data-key": "remove-" + p.id,
                  "aria-label": `Odebrat ${p.name}`,
                  text: "Odebrat",
                  onclick: () => removePerson(p.id),
                }),
              ),
            ),
          )
        : h("p", { class: "hint", text: "Zatím tu nikdo není. Přidejte aspoň jednoho člověka." }),
      h(
        "form",
        {
          class: "add-person",
          onsubmit: (ev) => {
            ev.preventDefault();
            addPerson();
          },
        },
        h("label", { for: "new-name", text: "Jméno" }),
        h(
          "div",
          { class: "row" },
          h("input", {
            id: "new-name",
            name: "new-name",
            "data-key": "new-name",
            type: "text",
            autocomplete: "off",
            enterkeyhint: "done",
            placeholder: "Třeba Anna",
            value: ui.newName,
            oninput: (ev) => {
              ui.newName = ev.target.value;
            },
          }),
          h("button", { type: "submit", "data-key": "add-person", text: "Přidat", disabled: full }),
        ),
        full ? h("p", { class: "hint", text: "Nejvýš 30 lidí" }) : null,
        ui.nameError ? h("p", { class: "error", role: "alert", text: ui.nameError }) : null,
      ),
      errorNote((e) =>
        ["NO_PEOPLE", "TOO_MANY_PEOPLE", "EMPTY_NAME", "NAME_TOO_LONG", "DUPLICATE_NAME", "PAYER_INVALID"].includes(e.code),
      ),
      h("label", { for: "account", text: "Číslo účtu plátce" }),
      h("input", {
        id: "account",
        name: "account",
        "data-key": "account",
        type: "text",
        inputmode: "text",
        autocomplete: "off",
        placeholder: "19-2000145399/0800",
        value: ui.accountText,
        oninput: (ev) => {
          ui.accountText = ev.target.value;
          const iban = ibanOf(ui.accountText.trim());
          if (iban) {
            bill.account = iban;
            settings.account = iban;
          } else {
            delete bill.account;
          }
          changed(false);
        },
      }),
      accountHint,
      h(
        "div",
        { class: "actions" },
        h("button", {
          type: "button",
          "data-key": "next-1",
          text: "Dál",
          disabled: !bill.people.length,
          onclick: () => go(2),
        }),
      ),
    );
  }

  // ---------- obrazovka 2 ----------
  function setWeight(item, pid, w) {
    const prev = item.weights[pid] || 0;
    if (w > 0) item.weights[pid] = w;
    else delete item.weights[pid];
    if (prev === 0 && w > 0) ui.lastPersonId = pid;
  }

  function addItem() {
    if (bill.items.length >= MAX_ITEMS) return;
    const id = newId("i");
    const weights = {};
    if (bill.items.length && ui.lastPersonId && bill.people.some((p) => p.id === ui.lastPersonId)) {
      weights[ui.lastPersonId] = 1;
    }
    bill.items.push({ id, price: 0, weights });
    ui.priceText[id] = "";
    changed(true);
    const el = root.querySelector(`[data-key="price-${id}"]`);
    if (el) el.focus();
  }

  function itemCard(item, index) {
    const open = ui.openItem === item.id;
    const card = h(
      "li",
      { class: "item" },
      h(
        "div",
        { class: "row" },
        h("input", {
          type: "text",
          class: "item-name",
          "data-key": "name-" + item.id,
          "aria-label": `Název položky ${index + 1}`,
          placeholder: "Název (nepovinný)",
          value: item.name || "",
          oninput: (ev) => {
            const v = clampItemName(ev.target.value);
            if (v !== ev.target.value) ev.target.value = v;
            if (v.trim()) item.name = v;
            else delete item.name;
            changed(false);
          },
        }),
        h(
          "span",
          { class: "price" },
          h("input", {
            type: "text",
            inputmode: "decimal",
            class: "item-price",
            "data-key": "price-" + item.id,
            "aria-label": `Cena položky ${index + 1}`,
            placeholder: "0,00",
            autocomplete: "off",
            value: ui.priceText[item.id] ?? "",
            oninput: (ev) => {
              ui.priceText[item.id] = ev.target.value;
              const p = parse(ev.target.value);
              item.price = p === null ? 0 : p;
              changed(false);
            },
          }),
          h("span", { class: "unit", text: "Kč" }),
        ),
      ),
      h(
        "div",
        { class: "chips" },
        bill.people.map((p) => {
          const w = item.weights[p.id] || 0;
          return h("button", {
            type: "button",
            class: "chip",
            "data-key": `chip-${item.id}-${p.id}`,
            "aria-pressed": w > 0 ? "true" : "false",
            text: w > 1 ? `${p.name} ×${w}` : p.name,
            onclick: () => {
              // 0 → 1 → 2 → 3 → 0, váhy 4–9 se ťuknutím vrátí na 0.
              setWeight(item, p.id, w >= 3 ? 0 : w + 1);
              changed(true);
            },
          });
        }),
        h("button", {
          type: "button",
          class: "chip all",
          "data-key": "all-" + item.id,
          text: "Všichni",
          onclick: () => {
            for (const p of bill.people) item.weights[p.id] = 1;
            changed(true);
          },
        }),
      ),
      h(
        "div",
        { class: "row item-tools" },
        h("button", {
          type: "button",
          class: "secondary small",
          "data-key": "detail-" + item.id,
          "aria-expanded": open ? "true" : "false",
          text: open ? "Zavřít detail" : "Detail",
          onclick: () => {
            ui.openItem = open ? null : item.id;
            render();
          },
        }),
        h("button", {
          type: "button",
          class: "secondary small",
          "data-key": "remove-item-" + item.id,
          text: "Odebrat položku",
          onclick: () => {
            bill.items = bill.items.filter((i) => i.id !== item.id);
            delete ui.priceText[item.id];
            if (ui.openItem === item.id) ui.openItem = null;
            changed(true);
          },
        }),
      ),
      open
        ? h(
            "div",
            { class: "detail" },
            h("p", { class: "hint", text: "Násobek 1–9 pro každého, kdo položku měl. 0 = neměl." }),
            bill.people.map((p) =>
              h(
                "label",
                { class: "weight-row" },
                h("span", { text: p.name }),
                h(
                  "select",
                  {
                    "data-key": `weight-${item.id}-${p.id}`,
                    "aria-label": `Násobek pro ${p.name}`,
                    onchange: (ev) => {
                      setWeight(item, p.id, Number(ev.target.value));
                      changed(true);
                    },
                  },
                  ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((v) =>
                    h("option", { value: v, text: v, selected: String(item.weights[p.id] || 0) === v }),
                  ),
                ),
              ),
            ),
          )
        : null,
      derive(h("div", { class: "errors", role: "alert" }), (el, st) => {
        const msgs = [];
        if (priceInvalid(item.id)) msgs.push(MSG_AMOUNT);
        for (const e of st.errors) if (e.itemId === item.id) msgs.push(errorText(e, st.am));
        el.replaceChildren(...[...new Set(msgs)].map((m) => h("p", { class: "error", text: m })));
      }),
    );
    return derive(card, (el, st) => {
      const incomplete = !Object.keys(item.weights).length || st.errors.some((e) => e.itemId === item.id);
      el.className = incomplete ? "item incomplete" : "item";
    });
  }

  function itemsScreen() {
    const full = bill.items.length >= MAX_ITEMS;
    return h(
      "section",
      null,
      h("h1", { text: "Co jste měli" }),
      bill.items.length
        ? h("ol", { class: "items" }, bill.items.map(itemCard))
        : h("p", { class: "hint", text: "Přidejte první položku z účtenky." }),
      h(
        "div",
        { class: "actions" },
        h("button", {
          type: "button",
          class: "secondary",
          "data-key": "add-item",
          text: "Přidat položku",
          disabled: full,
          onclick: addItem,
        }),
        full ? h("p", { class: "hint", text: "Nejvýš 100 položek" }) : null,
      ),
      errorNote((e) => ["NO_ITEMS", "TOO_MANY_ITEMS"].includes(e.code)),
      derive(h("p", { class: "sum" }), (el, st) => {
        el.textContent = st.am.subtotal !== null ? `Součet: ${czk(st.am.subtotal)}` : "Součet: zatím nic";
      }),
      h("label", { for: "discount", text: "Sleva na celý účet" }),
      h(
        "span",
        { class: "price" },
        h("input", {
          id: "discount",
          type: "text",
          inputmode: "decimal",
          "data-key": "discount",
          placeholder: "0,00",
          autocomplete: "off",
          value: ui.discountText,
          oninput: (ev) => {
            ui.discountText = ev.target.value;
            if (ui.discountText.trim() === "") bill.discount = 0;
            else {
              const p = parse(ui.discountText);
              bill.discount = p === null ? 0 : p;
            }
            changed(false);
          },
        }),
        h("span", { class: "unit", text: "Kč" }),
      ),
      derive(h("div", { class: "errors", role: "alert" }), (el, st) => {
        const msgs = [];
        if (discountInvalid()) msgs.push(MSG_AMOUNT);
        for (const e of st.errors)
          if (e.code === "INVALID_DISCOUNT" || e.code === "DISCOUNT_TOO_HIGH") msgs.push(errorText(e, st.am));
        el.replaceChildren(...[...new Set(msgs)].map((m) => h("p", { class: "error", text: m })));
      }),
      derive(h("p", { class: "sum after-discount" }), (el, st) => {
        const show = bill.discount > 0 && !discountInvalid() && st.am.base !== null;
        el.hidden = !show;
        el.textContent = show ? `Po slevě: ${czk(st.am.base)}` : "";
      }),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "secondary", "data-key": "back-2", text: "Zpět", onclick: () => go(1) }),
        h("button", { type: "button", "data-key": "next-2", text: "Dál", onclick: () => go(3) }),
      ),
    );
  }

  // ---------- obrazovka 3 ----------
  function sameTip(a, b) {
    return a.mode === b.mode && (a.mode !== "percent" || a.p === b.p);
  }

  function tipScreen() {
    const st0 = state();
    const totalValue =
      bill.tip.mode === "total" ? ui.totalText : st0.result.ok ? amountText(st0.result.total) : "";
    return h(
      "section",
      null,
      h("h1", { text: "Spropitné" }),
      h(
        "div",
        { class: "tip-options", role: "group", "aria-label": "Spropitné" },
        TIP_OPTIONS.map((o) =>
          derive(
            h("button", {
              type: "button",
              class: "tip-option",
              "data-key": "tip-" + o.label,
              text: o.label,
              onclick: () => {
                bill.tip = { ...o.tip };
                ui.totalText = "";
                changed(true);
              },
            }),
            (el) => el.setAttribute("aria-pressed", sameTip(bill.tip, o.tip) ? "true" : "false"),
          ),
        ),
      ),
      h("label", { for: "total", text: "Zaplatíme celkem" }),
      h(
        "span",
        { class: "price" },
        h("input", {
          id: "total",
          type: "text",
          inputmode: "decimal",
          "data-key": "total",
          autocomplete: "off",
          placeholder: "0,00",
          value: totalValue,
          // V režimech Bez a Procento pole ukazuje P; první psaní ho celé přepíše.
          onfocus: (ev) => {
            if (bill.tip.mode !== "total") {
              try {
                ev.target.select();
              } catch {
                // nic
              }
            }
          },
          oninput: (ev) => {
            ui.totalText = ev.target.value;
            const p = parse(ui.totalText);
            bill.tip = { mode: "total", total: p === null ? 0 : p };
            changed(false);
          },
        }),
        h("span", { class: "unit", text: "Kč" }),
      ),
      derive(h("div", { class: "errors", role: "alert" }), (el, st) => {
        const msgs = [];
        if (totalInvalid()) msgs.push(MSG_AMOUNT);
        for (const e of st.errors)
          if (["INVALID_TIP", "TOTAL_BELOW_BASE", "TOTAL_ABOVE_DOUBLE"].includes(e.code)) msgs.push(errorText(e, st.am));
        el.replaceChildren(...[...new Set(msgs)].map((m) => h("p", { class: "error", text: m })));
      }),
      derive(h("p", { class: "tip-info" }), (el, st) => {
        if (!st.result.ok) {
          el.hidden = true;
          el.textContent = "";
          return;
        }
        el.hidden = false;
        let text = `Spropitné: ${czk(st.result.tip)}`;
        if (bill.tip.mode === "total") {
          try {
            text += ` · ${api.formatTipPercent(st.result.tip, st.result.base)}`;
          } catch {
            // bez procenta
          }
        }
        el.textContent = text;
      }),
      derive(h("p", { class: "warning", role: "status" }), (el, st) => {
        const warn = st.result.ok && (st.result.warnings || []).includes("TIP_OVER_30");
        el.hidden = !warn;
        el.textContent = warn ? MSG_TIP_WARNING : "";
      }),
      derive(h("div", { class: "summary-errors", role: "alert" }), (el, st) => {
        if (st.canCompute) {
          el.replaceChildren();
          return;
        }
        el.replaceChildren(
          h("p", { class: "hint", text: "Než to spočítáme, opravte:" }),
          h("ul", null, st.messages.map((m) => h("li", { class: "error", text: m }))),
        );
      }),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "secondary", "data-key": "back-3", text: "Zpět", onclick: () => go(2) }),
        derive(
          h("button", {
            type: "button",
            class: "primary",
            "data-key": "compute",
            "data-action": "compute",
            text: "Spočítat",
            onclick: () => {
              if (state().canCompute) go(4);
            },
          }),
          (el, st) => {
            el.disabled = !st.canCompute;
          },
        ),
      ),
    );
  }

  // ---------- obrazovka 4 ----------
  function qrBlock(amount) {
    const iban = ibanOf(bill.account || "");
    if (!iban) return h("p", { class: "no-qr", text: MSG_NO_IBAN });
    let payload;
    try {
      payload = api.spdPayload({ iban, amount, date: now() });
      const qr = qrcode(0, "M");
      qr.addData(payload);
      qr.make();
      const box = h("div", { class: "qr", "data-payload": payload, role: "img", "aria-label": "QR platba" });
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
      return box;
    } catch {
      return h("p", { class: "error", text: "QR platbu se nepodařilo vytvořit." });
    }
  }

  function breakdownView(personId) {
    let b = null;
    try {
      b = api.breakdown(bill, personId);
    } catch {
      b = null;
    }
    const rows = [];
    if (b) {
      for (const row of b.items || []) {
        const idx = bill.items.findIndex((i) => i.id === row.itemId);
        const item = idx >= 0 ? bill.items[idx] : null;
        const name = row.name || (item && item.name) || `Položka ${idx >= 0 ? idx + 1 : ""}`.trim();
        const label = row.shared
          ? `${name} (podíl na sdílené${row.weight > 1 ? `, ×${row.weight}` : ""})`
          : row.weight > 1
            ? `${name} ×${row.weight}`
            : name;
        rows.push([label, czk(row.amount)]);
      }
      if (b.discount) rows.push(["Sleva", czk(b.discount)]);
      if (b.tip) rows.push(["Spropitné", czk(b.tip)]);
    }
    return h(
      "div",
      { class: "breakdown" },
      rows.length
        ? h(
            "table",
            null,
            h(
              "tbody",
              null,
              rows.map(([l, a]) => h("tr", null, h("th", { scope: "row", text: l }), h("td", { class: "amount", text: a }))),
            ),
          )
        : null,
      h("p", { class: "note", text: "Závazná je celková částka." }),
    );
  }

  function resultScreen() {
    const st = state();
    const r = st.result;
    if (!r.ok) {
      return h("section", null, h("h1", { text: "Kdo komu pošle" }), h("p", { class: "error", text: "Výsledek zatím nejde spočítat." }));
    }
    const nameOf = (id) => (bill.people.find((p) => p.id === id) || { name: "" }).name;
    const payerName = nameOf(bill.payerId);
    const payerShare = r.shares.find((s) => s.personId === bill.payerId);
    const sending = new Set(r.transfers.map((t) => t.from));
    const nobody = r.shares.filter((s) => s.personId !== bill.payerId && !sending.has(s.personId));

    return h(
      "section",
      null,
      h("h1", { text: "Kdo komu pošle" }),
      h(
        "dl",
        { class: "totals" },
        h("dt", { text: "Celkem k zaplacení" }),
        h("dd", { class: "amount", text: czk(r.total) }),
        h("dt", { text: "Spropitné" }),
        h("dd", { class: "amount", text: czk(r.tip) }),
      ),
      r.transfers.length
        ? h(
            "ul",
            { class: "cards" },
            r.transfers.map((t) => {
              const open = ui.openCard === t.from;
              return h(
                "li",
                { class: "card", "data-person": t.from },
                h(
                  "button",
                  {
                    type: "button",
                    class: "card-head",
                    "data-key": "card-" + t.from,
                    "aria-expanded": open ? "true" : "false",
                    onclick: () => {
                      ui.openCard = open ? null : t.from;
                      render();
                    },
                  },
                  h("span", { class: "who", text: nameOf(t.from) }),
                  h("span", { class: "to", text: `→ ${nameOf(t.to)}` }),
                  h("span", { class: "amount big", text: czk(t.amount) }),
                ),
                qrBlock(t.amount),
                open ? breakdownView(t.from) : h("p", { class: "hint", text: "Ťukněte na jméno pro rozpad." }),
              );
            }),
          )
        : h("p", { class: "all-payer", text: `Celý účet platí ${payerName}, nikdo nic neposílá.` }),
      payerShare
        ? h(
            "p",
            { class: "payer-share" },
            `${payerName} platí kartou. Podíl pro informaci: `,
            h("span", { class: "amount", text: czk(payerShare.amount) }),
          )
        : null,
      nobody.length
        ? h(
            "ul",
            { class: "zero" },
            nobody.map((s) => h("li", { text: `${nameOf(s.personId)}: nic neplatí` })),
          )
        : null,
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "secondary", "data-key": "back-4", text: "Zpět", onclick: () => go(3) }),
        h("button", {
          type: "button",
          class: "secondary",
          "data-key": "new-bill",
          text: "Nový účet",
          onclick: () => {
            remove(BILL_KEY);
            bill = newBill();
            initTexts();
            write(SETTINGS_KEY, settings);
            go(1);
          },
        }),
      ),
    );
  }

  render();

  return {
    /** Pro testy a ladění: kopie aktuálního účtu. */
    getBill: () => JSON.parse(JSON.stringify(bill)),
    render,
  };
}
