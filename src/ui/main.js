import * as api from "../splitBill.js";
import { createApp } from "./app.js";

let storage = null;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}
// Když úložiště nejde, appka funguje dál, jen si nic nepamatuje (spec kap. 7).
const fallback = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

createApp(document.getElementById("app"), api, storage || fallback);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
