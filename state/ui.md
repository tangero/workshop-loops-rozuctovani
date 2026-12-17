# Stav smyčky: ui

## Úkol

.tasks/demo-ui.md

## Hotovo

- happy-dom v devDependencies; qrcode-generator 2.0.4 v src/ui/vendor/qrcode.js + LICENSE (vendor bez toFixed/parseFloat/Math.round).
- src/ui/app.js (createApp), src/ui/main.js, src/ui/styles.css, index.html, sw.js (precache + stale-while-revalidate, včetně src/splitBill.js).
- tests/ui/app.test.js (11 testů), tests/ui/fakeApi.js (falešné api).
- Větev demo/splitbill sloučená do demo/ui (merge commit bez konfliktů, logika ze splitbill, UI z ui).
- Ověření v headless Chrome (Playwright, kanál chrome) se SKUTEČNOU logikou src/splitBill.js, případ „Sleva“ z kap. 6:
  Anna (plátce), Bára, Cyril; účet CZ6508000000192000145399; položky Svíčková 289 (A), Sýr 245 (B), Burger 279 (C), Pivo 118 (C), Kofola 49 (B), Víno 230 (A×2, B×1), Hranolky 79 (A, B, C); sleva 200 Kč; 10 %.
  - Obrazovka 2: „Součet: 1 289,00 Kč“, „Po slevě: 1 089,00 Kč“.
  - Obrazovka 3: „Spropitné: 108,90 Kč“, pole Zaplatíme celkem „1 197,90“.
  - Obrazovka 4: Bára → Anna 368,94 Kč, Cyril → Anna 393,42 Kč, „Anna platí kartou. Podíl pro informaci: 435,54 Kč“, Celkem k zaplacení 1 197,90 Kč; u obou karet vykreslený QR (SVG 260×260), payload `SPD*1.0*ACC:CZ6508000000192000145399*AM:368.94|393.42*CC:CZK*MSG:Utrata 17.12.2026`; rozpad Báry sedí na 368,94 Kč.
  - Šířka 390 px i 1280 px: žádné horizontální přetečení na žádné ze 4 obrazovek; konzole bez chyb a varování, žádné neúspěšné požadavky.

- Kolo 3 review (REJECT): název položky zkracován na 40 znaků po znacích (ne UTF-16), bez `maxlength`, zkrácení i při načtení z úložiště. Ostatní nálezy (kontrakt, KONTRAKT rozhodnutí v testech, DOM háčky v tests/ui, seed fast-check) zapsány do „Rozpory po kole 3 review“ v briefu.

## Poslední běh testů

Po opravě kola 3: `npm test`: Test Files 5 passed (5), Tests 174 passed (174). Typová kontrola z CLAUDE.md: exit 0. `grep -nE "toFixed|parseFloat" src/ui/*.js`: nic.

## Co padá a proč

- nic.

## Další krok

- Orchestrátor: rozhodnout Rozpory kola 3 (mimo rozsah větve: spec, kontrakt, testy), znovu reviewer, pak draft PR (nemergovat).

## Pokusy o aktuální krok

Oprava po review: 1 / 3 (zbylé nálezy nejdou opravit kódem UI, čekají na rozhodnutí)
