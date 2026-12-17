// @vitest-environment happy-dom
// UI se SKUTEČNOU logikou (src/splitBill.js), ne s falešným api.
// Očekávané hodnoty jsou jen ty, které spec uvádí v kap. 6, případ „Sleva“,
// a v kap. 1.4 (hláška s částkou po slevě).
import { test, expect, beforeEach } from "vitest";
import { createApp } from "../../src/ui/app.js";
import * as api from "../../src/splitBill.js";

const NOW = () => new Date(2026, 11, 17, 19, 30);
const memoryStorage = (data = {}) => ({
  data,
  getItem: (k) => (k in data ? data[k] : null),
  setItem: (k, v) => {
    data[k] = String(v);
  },
});

let root;
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById("app");
});

// \s pokrývá i nezlomitelnou mezeru, takže se porovnává s obyčejnou
const text = () => root.textContent.replace(/\s+/g, " ");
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
const lastItem = () => [...root.querySelectorAll("li.item")].at(-1);
const chip = (name) => [...lastItem().querySelectorAll("button.chip")].find((b) => b.textContent.split(" ×")[0] === name);
/** Přidá položku a nastaví váhy přesně podle `weights` (ťuknutí 0 → 1 → 2 → 3 → 0). */
function addItem(name, price, weights) {
  button("Přidat položku").click();
  type(lastItem().querySelector(".item-name"), name);
  type(lastItem().querySelector(".item-price"), price);
  for (const person of ["Anna", "Bára", "Cyril"]) {
    const want = weights[person] ?? 0;
    for (let i = 0; i < 4 && weightOf(person) !== want; i++) chip(person).click();
    expect(weightOf(person)).toBe(want);
  }
}
function weightOf(person) {
  const b = chip(person);
  if (b.getAttribute("aria-pressed") !== "true") return 0;
  const m = b.textContent.match(/×(\d)/);
  return m ? Number(m[1]) : 1;
}

function sleva() {
  createApp(root, api, memoryStorage(), { now: NOW });
  addPerson("Anna");
  addPerson("Bára");
  addPerson("Cyril");
  type(root.querySelector("#account"), "19-2000145399/0800");
  button("Dál").click();
  // součet 1 289,00 Kč, víno Anna 2× a Bára 1× (kap. 6)
  addItem("Svíčková", "289", { Anna: 1 });
  addItem("Sýr", "245", { Bára: 1 });
  addItem("Burger", "279", { Cyril: 1 });
  addItem("Pivo", "118", { Cyril: 1 });
  addItem("Kofola", "49", { Bára: 1 });
  addItem("Víno", "230", { Anna: 2, Bára: 1 });
  addItem("Hranolky", "79", { Anna: 1, Bára: 1, Cyril: 1 });
  expect(text()).toContain("1 289,00 Kč");
  type(root.querySelector("#discount"), "200");
  expect(text()).toContain("1 089,00 Kč");
  button("Dál").click();
}

test("kap. 6 „Sleva“ se skutečnou logikou: S, T, P a podíly 435,54 / 368,94 / 393,42 Kč", () => {
  sleva();
  button("10 %").click();
  expect(text()).toContain("108,90 Kč"); // T
  expect(button("Spočítat").disabled).toBe(false);
  button("Spočítat").click();

  const main = text();
  expect(main).toContain("1 197,90 Kč"); // P
  expect(main).toContain("435,54 Kč"); // Anna, plátce, jen pro informaci
  const cards = [...root.querySelectorAll("li.card")];
  expect(cards).toHaveLength(2); // plátce sám sobě nic neposílá (kap. 1.7)
  const byName = Object.fromEntries(cards.map((c) => [c.textContent.includes("Bára") ? "Bára" : "Cyril", c.textContent.replace(/\s+/g, " ")]));
  expect(byName["Bára"]).toContain("368,94 Kč");
  expect(byName["Cyril"]).toContain("393,42 Kč");

  // QR z api.spdPayload, vykreslený, s částkou podílu
  const qrs = [...root.querySelectorAll(".qr")];
  expect(qrs).toHaveLength(2);
  for (const q of qrs) expect(q.querySelector("svg")).not.toBeNull();
  const amounts = qrs.map((q) => q.getAttribute("data-payload").match(/\*AM:([\d.]+)\*/)[1]).sort();
  expect(amounts).toEqual(["368.94", "393.42"]);
});

test("kap. 1.4 se skutečnou logikou: Celkem pod částkou po slevě blokuje Spočítat", () => {
  sleva();
  type(root.querySelector("#total"), "1 000");
  expect(button("Spočítat").disabled).toBe(true);
  expect(text()).toContain("Celkem nemůže být méně než účet bez spropitného (1 089,00 Kč).");
  // kap. 6 „Sleva a Celkem“: 1 100 Kč je v mezích, T = 11,00 Kč
  type(root.querySelector("#total"), "1 100");
  expect(button("Spočítat").disabled).toBe(false);
  expect(text()).toContain("11,00 Kč");
});
