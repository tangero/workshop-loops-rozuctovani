# Stav smyčky: split

## Úkol

`.tasks/demo-splitbill.md` (větev `demo/splitbill`)

## Hotovo

- Krok 1: `parseAmount`, `formatCzk`, `toIban`, `spdPayload`.
- Kroky 2–4: `computeBill` (kontroly vstupu se všemi chybami najednou, přesný výpočet v BigInt se společným jmenovatelem, metoda největšího zbytku, převody, `TIP_OVER_30`).
- Krok 5: `breakdown` a `formatTipPercent`, testy v `tests/extras.test.ts` (17 testů včetně hraničního případu „Sleva“: Anna −72,72 Kč).
- Stop condition 1–4 ověřené: `npm test` zelený bez skip/only/todo, `tsc` bez chyby, žádné `toFixed`/`parseFloat`/`Math.round`, diff proti `main` jen v povolených souborech, existující testy beze změny.

- Kolo 1 reviewera: `VERDICT: REJECT` (bod 3: slabé I10/I11 a generátor pod limit 100 položek; bod 8: testy předepisují chování mimo spec). Všechny nálezy se týkají testů z `main`, `tests/helpers/` nebo specu, popř. rozhodnutí v `tests/extras.test.ts`, která spec neupravuje. Kódem opravit nejdou a `src/splitBill.js` se nezměnil. Nálezy jsou s odůvodněním a doporučením zapsané v „Rozpory“ v briefu.

## Poslední běh testů

`npm test`: 4 soubory, 164 passed, 0 failed, 0 skipped. `tsc` bez chyby, grep na `toFixed|parseFloat|Math.round` nic nenašel, `git diff main -- tests ':!tests/extras.test.ts'` je prázdný.

## Co padá a proč

- Testy nepadají. Blokuje review: nálezy, které jde vyřešit jen změnou specu nebo testů na `main`.

## Další krok

- Rozhodnutí vlastníka k oddílu „Rozpory“: doplnit spec, nebo upravit testy na `main`. Potom znovu spustit agenta `reviewer`.

## Pokusy o aktuální krok

1 / 3 (stop condition 5, review: kolo 1 REJECT, v kódu není co opravit)
