# Stav smyčky: ui

## Úkol

.tasks/demo-ui.md

## Hotovo

- happy-dom v devDependencies; qrcode-generator 2.0.4 v src/ui/vendor/qrcode.js + LICENSE (vendor bez toFixed/parseFloat/Math.round).
- src/ui/app.js (createApp), src/ui/main.js, src/ui/styles.css, index.html, sw.js.
- tests/ui/app.test.js (11 testů, všech 6 scénářů z bodu 10 + úložiště, poškozený Bill, položka bez lidí, sw.js precache, grep toFixed/parseFloat), tests/ui/fakeApi.js (falešné api).

## Poslední běh testů

`npx vitest run tests/ui`: Test Files 1 passed (1), Tests 11 passed (11), 0 skipped.
`grep -nE "toFixed|parseFloat" src/ui/*.js`: nic.

## Co padá a proč

- `npm test` tu padá kvůli chybějícímu src/splitBill.js (očekávané, řeší sloučení).

- Kouřový test v headless Chrome (390×844, kopie stromu ve scratchpadu, falešné api jako splitBill.js): všechny 4 obrazovky prošly, fokus a text v poli „Zaplatíme celkem“ zůstávají při psaní, režim Celkem ukáže „111,00 Kč · 8,6 %“, vykreslené 2 QR, žádná chyba JS.

## Další krok

- Orchestrátor: sloučit s demo/splitbill, `npm test`, prohlížeč s příkladem „Sleva“ z kap. 6 (435,54 / 368,94 / 393,42 Kč), reviewer.

## Pokusy o aktuální krok

1 / 3 (krok hotový)
