# Stav smyčky: ui

## Úkol

.tasks/demo-ui.md

## Hotovo

- happy-dom v devDependencies; qrcode-generator 2.0.4 v src/ui/vendor/qrcode.js + LICENSE (vendor bez toFixed/parseFloat/Math.round).
- src/ui/app.js (createApp), src/ui/main.js, src/ui/styles.css, index.html, sw.js (precache + stale-while-revalidate, včetně src/splitBill.js).
- tests/ui/app.test.js (11 testů: všech 6 scénářů z bodu 10 + uložení/Nový účet, poškozený Bill, položka bez lidí, sw.js precache, grep toFixed/parseFloat), tests/ui/fakeApi.js (falešné api).
- Kouřový test v headless Chrome (390×844) na kopii stromu ve scratchpadu, kde src/splitBill.js = falešné api (ne skutečná logika): 4 obrazovky prošly, fokus i text v poli „Zaplatíme celkem“ při psaní zůstávají (pole se při fokusu v režimu Bez/Procento celé označí), „Spropitné: 111,00 Kč · 8,6 %“, 2 vykreslené QR; po registraci SW zastaven server a reload: appka naběhla offline, účet obnovený, 2 QR; chyby v konzoli: žádné.

## Poslední běh testů

`npx vitest run tests/ui`: Test Files 1 passed (1), Tests 11 passed (11), 0 skipped.
`grep -nE "toFixed|parseFloat" src/ui/*.js`: nic.
`npm test` jsem nespouštěl: podle briefu tu padá kvůli chybějícímu src/splitBill.js.

## Co padá a proč

- nic v rozsahu této větve.

## Další krok

- Orchestrátor: sloučit s demo/splitbill, `npm test`, prohlížeč s příkladem „Sleva“ z kap. 6 (435,54 / 368,94 / 393,42 Kč) se skutečnou logikou, reviewer.

## Pokusy o aktuální krok

1 / 3 (krok hotový)
