// @vitest-environment happy-dom
import { describe, test, expect, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../../src/ui/app.js";
import { makeApi, memoryStorage, VALID_IBAN } from "./fakeApi.js";

const NOW = () => new Date(2026, 11, 17, 19, 30);
const SETTINGS_KEY = "rozuctovani.settings";
const BILL_KEY = "rozuctovani.bill";

let root;
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById("app");
});

function text() {
  return root.textContent.replace(/\s+/g, " ");
}
function button(label) {
  const b = [...root.querySelectorAll("button")].find((el) => el.textContent.trim() === label);
  if (!b) throw new Error(`Tlačítko „${label}“ nenalezeno`);
  return b;
}
function type(el, value) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function addPerson(name) {
  type(root.querySelector("#new-name"), name);
  root.querySelector("form.add-person").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}
function heading() {
  return root.querySelector("h1").textContent;
}
function lastItem() {
  const items = root.querySelectorAll("li.item");
  return items[items.length - 1];
}
function chip(item, name) {
  return [...item.querySelectorAll("button.chip")].find((b) => b.textContent.split(" ×")[0] === name);
}
function addItem(price, names) {
  button("Přidat položku").click();
  const item = lastItem();
  type(item.querySelector(".item-price"), price);
  // zrušit předvýběr (1 → 2 → 3 → 0), pokud nepatří k zadaným jménům
  for (const b of [...lastItem().querySelectorAll('button.chip[aria-pressed="true"]')]) {
    const name = b.textContent.split(" ×")[0];
    if (!names.includes(name)) for (let i = 0; i < 3; i++) chip(lastItem(), name).click();
  }
  for (const n of names) if (chip(lastItem(), n).getAttribute("aria-pressed") !== "true") chip(lastItem(), n).click();
}

/** Anna (plátce, z Settings), Bára, Cyril; 3 položky, volitelně účet. */
function setupBill({ account = true, api = makeApi(), storage } = {}) {
  storage ??= memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ payerName: "Anna", account: account ? VALID_IBAN : "" }) });
  const app = createApp(root, api, storage, { now: NOW });
  addPerson("Bára");
  addPerson("Cyril");
  button("Dál").click();
  addItem("230", ["Anna", "Bára"]);
  addItem("1 000", ["Bára", "Cyril"]);
  addItem("59,50", ["Anna"]);
  return { app, storage };
}

describe("UI appky", () => {
  test("průchod všemi čtyřmi obrazovkami", () => {
    const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ payerName: "Anna", account: "" }) });
    const app = createApp(root, makeApi(), storage, { now: NOW });

    // 1. Kdo je u stolu
    expect(heading()).toBe("Kdo je u stolu");
    expect(text()).toContain("Anna");
    expect(root.querySelector('input[name="payer"]:checked')).not.toBeNull();
    addPerson("Bára");
    addPerson("Cyril");
    addPerson("bára");
    expect(text()).toContain("Jméno už u stolu je, přidejte třeba iniciálu.");
    expect(root.querySelectorAll("li.person")).toHaveLength(3);
    type(root.querySelector("#account"), "19-2000145399/0800");
    expect(app.getBill().account).toBe(VALID_IBAN);
    expect(JSON.parse(storage.data[SETTINGS_KEY]).account).toBe(VALID_IBAN);
    button("Dál").click();

    // 2. Co jste měli
    expect(heading()).toBe("Co jste měli");
    button("Přidat položku").click();
    expect(lastItem().querySelectorAll('button.chip[aria-pressed="true"]')).toHaveLength(0);
    type(lastItem().querySelector(".item-price"), "1 000");
    chip(lastItem(), "Anna").click();
    chip(lastItem(), "Bára").click();
    chip(lastItem(), "Bára").click();
    expect(chip(lastItem(), "Bára").textContent).toBe("Bára ×2");
    button("Přidat položku").click();
    // předvybraný je ten, koho uživatel naposledy přidal k předchozí položce
    const pressed = [...lastItem().querySelectorAll('button.chip[aria-pressed="true"]')].map((b) => b.textContent);
    expect(pressed).toEqual(["Bára"]);
    // nová položka bez ceny průběžný součet neschová
    expect(text()).toContain("Součet: 1 000,00 Kč");
    type(lastItem().querySelector(".item-price"), "289");
    lastItem().querySelector("button.chip.all").click();
    expect(lastItem().querySelectorAll('button.chip[aria-pressed="true"]')).toHaveLength(3);
    expect(text()).toContain("Součet: 1 289,00 Kč");
    type(root.querySelector("#discount"), "200");
    expect(text()).toContain("Po slevě: 1 089,00 Kč");
    button("Dál").click();

    // 3. Spropitné
    expect(heading()).toBe("Spropitné");
    button("10 %").click();
    expect(button("10 %").getAttribute("aria-pressed")).toBe("true");
    expect(button("Spočítat").disabled).toBe(false);
    button("Spočítat").click();

    // 4. Kdo komu pošle
    expect(heading()).toBe("Kdo komu pošle");
    const cards = root.querySelectorAll("li.card");
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain("→ Anna");
    expect(root.querySelectorAll(".qr svg")).toHaveLength(2);
    expect(root.querySelector(".qr").getAttribute("data-payload")).toMatch(/^SPD\*1\.0\*ACC:CZ\d+\*AM:\d+\.\d{2}\*CC:CZK\*MSG:Utrata 17\.12\.2026$/);
    cards[0].querySelector(".card-head").click();
    expect(text()).toContain("Závazná je celková částka.");
    expect(text()).toContain("−12,34 Kč");

    // zpět jde kdykoli a změna se přepočítá
    button("Zpět").click();
    expect(heading()).toBe("Spropitné");
    button("1. Kdo je u stolu").click();
    expect(heading()).toBe("Kdo je u stolu");
    button("4. Kdo komu pošle").click();
    expect(heading()).toBe("Kdo komu pošle");
  });

  test("chyba z computeBill: Spočítat je neaktivní a hláška je vidět", () => {
    setupBill();
    button("Dál").click();
    type(root.querySelector("#total"), "3 000");
    expect(button("Spočítat").disabled).toBe(true);
    expect(text()).toContain("Spropitné by bylo vyšší než celý účet.");
    expect(button("4. Kdo komu pošle").disabled).toBe(true);

    type(root.querySelector("#total"), "100");
    expect(button("Spočítat").disabled).toBe(true);
    expect(text()).toContain("Celkem nemůže být méně než účet bez spropitného (1 289,50 Kč).");

    type(root.querySelector("#total"), "12,345");
    expect(button("Spočítat").disabled).toBe(true);
    expect(text()).toContain("Zadejte částku v korunách, třeba 59,50.");

    // chyba z computeBill, kterou UI samo nezná
    const api = makeApi({ computeBill: () => ({ ok: false, errors: [{ code: "DISCOUNT_TOO_HIGH" }] }) });
    root.innerHTML = "";
    createApp(root, api, memoryStorage(), { now: NOW });
    addPerson("Anna");
    button("3. Spropitné").click();
    expect(button("Spočítat").disabled).toBe(true);
    expect(text()).toContain("Sleva musí být menší než součet položek");
  });

  test("každá částka ve výsledku končí na „Kč“", () => {
    setupBill();
    button("Dál").click();
    button("15 %").click();
    button("Spočítat").click();
    for (const head of root.querySelectorAll(".card-head")) head.click();
    // otevřít všechny karty (každý klik překreslí, proto znovu podle indexu)
    const n = root.querySelectorAll(".card-head").length;
    for (let i = 0; i < n; i++) {
      const head = root.querySelectorAll(".card-head")[i];
      if (head.getAttribute("aria-expanded") !== "true") head.click();
    }
    expect(root.querySelectorAll(".breakdown").length).toBeGreaterThan(0);
    const amounts = root.querySelectorAll(".amount");
    expect(amounts.length).toBeGreaterThan(4);
    for (const el of amounts) expect(el.textContent.trim()).toMatch(/\d,\d{2}\u00A0Kč$/);
    const t = root.querySelector("main").textContent;
    const numbers = [...t.matchAll(/\d[\d\u00A0]*,\d{2}(?!\d)(.{0,3})/g)];
    expect(numbers.length).toBeGreaterThan(4);
    for (const m of numbers) expect(m[1].startsWith("\u00A0Kč")).toBe(true);
  });

  test("bez platného účtu je místo QR text a žádný QR", () => {
    setupBill({ account: false });
    button("1. Kdo je u stolu").click();
    type(root.querySelector("#account"), "123/0000");
    button("4. Kdo komu pošle").click();
    expect(heading()).toBe("Kdo komu pošle");
    expect(root.querySelectorAll("li.card").length).toBeGreaterThan(0);
    expect(root.querySelectorAll(".qr, svg")).toHaveLength(0);
    const notes = [...root.querySelectorAll(".no-qr")].map((e) => e.textContent);
    expect(notes.length).toBe(root.querySelectorAll("li.card").length);
    for (const n of notes) expect(n).toBe("Pro QR platbu doplňte číslo účtu plátce.");
  });

  test("storage, jehož getItem a setItem vyhazují, appku neshodí", () => {
    const broken = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => createApp(root, makeApi(), broken, { now: NOW })).not.toThrow();
    expect(heading()).toBe("Kdo je u stolu");
    addPerson("Anna");
    addPerson("Bára");
    button("Dál").click();
    addItem("100", ["Anna", "Bára"]);
    button("Dál").click();
    button("Spočítat").click();
    expect(heading()).toBe("Kdo komu pošle");
    expect(text()).toContain("50,00 Kč");
    expect(() => button("Nový účet").click()).not.toThrow();
    expect(heading()).toBe("Kdo je u stolu");
  });

  test("psaní do pole „Zaplatíme celkem“ přepne na režim Celkem", () => {
    const { app } = setupBill();
    button("Dál").click();
    button("5 %").click();
    const field = root.querySelector("#total");
    // v režimu Procento pole jen ukazuje P
    expect(field.value).toBe("1 353,98");
    field.focus();
    type(field, "1 400");
    expect(app.getBill().tip).toEqual({ mode: "total", total: 140000 });
    for (const b of root.querySelectorAll(".tip-option")) expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(text()).toContain("8,6 %");
    // pole se při psaní nepřekreslí, takže fokus i text zůstanou
    expect(root.querySelector("#total")).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("1 400");
    button("Bez").click();
    expect(app.getBill().tip).toEqual({ mode: "none" });
    expect(root.querySelector("#total").value).toBe("1 289,50");
  });
});

describe("úložiště a doplňky", () => {
  test("Bill a Settings se ukládají, Nový účet smaže jen Bill", () => {
    const { storage } = setupBill();
    expect(JSON.parse(storage.data[BILL_KEY]).items).toHaveLength(3);
    // po znovunačtení se účet obnoví
    root.innerHTML = "";
    const again = createApp(root, makeApi(), storage, { now: NOW });
    expect(again.getBill().items).toHaveLength(3);
    button("4. Kdo komu pošle").click();
    button("Nový účet").click();
    expect(storage.data[BILL_KEY]).toBeUndefined();
    expect(JSON.parse(storage.data[SETTINGS_KEY])).toEqual({ account: VALID_IBAN, payerName: "Anna" });
    expect(text()).toContain("Anna");
    expect(root.querySelector("#account").value).toBe(VALID_IBAN);
  });

  test("poškozený uložený Bill appku neshodí", () => {
    const storage = memoryStorage({ [BILL_KEY]: "{nejde", [SETTINGS_KEY]: '{"payerName": 5}' });
    expect(() => createApp(root, makeApi(), storage, { now: NOW })).not.toThrow();
    expect(heading()).toBe("Kdo je u stolu");
  });

  test("odebrání osoby zvýrazní položku bez lidí a zablokuje Spočítat", () => {
    setupBill();
    button("1. Kdo je u stolu").click();
    root.querySelector('button[aria-label="Odebrat Anna"]').click();
    expect(root.querySelector('input[name="payer"]:checked').closest("li").textContent).toContain("Bára");
    button("2. Co jste měli").click();
    expect(root.querySelectorAll("li.item.incomplete")).toHaveLength(1);
    button("3. Spropitné").click();
    expect(button("Spočítat").disabled).toBe(true);
  });

  test("sw.js cachuje všechny statické soubory", () => {
    const sw = readFileSync("sw.js", "utf8");
    const walk = (dir) =>
      readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
    for (const f of [...walk("src/ui"), "index.html", "src/splitBill.js"]) expect(sw).toContain(`"${f}"`);
  });

  test("v src/ui není toFixed ani parseFloat", () => {
    for (const f of readdirSync("src/ui").filter((f) => f.endsWith(".js"))) {
      expect(readFileSync(join("src/ui", f), "utf8")).not.toMatch(/toFixed|parseFloat/);
    }
  });
});
