# Stav smyčky: split

## Úkol

`.tasks/demo-splitbill.md` (větev `demo/splitbill`)

## Hotovo

- Krok 1: `parseAmount`, `formatCzk`, `toIban`, `spdPayload`.
- Kroky 2–4: `computeBill` (kontroly vstupu se všemi chybami najednou, přesný výpočet v BigInt se společným jmenovatelem, metoda největšího zbytku, převody, `TIP_OVER_30`).
- Krok 5: `breakdown` a `formatTipPercent`, testy v `tests/extras.test.ts` (17 testů včetně hraničního případu „Sleva“: Anna −72,72 Kč).
- Stop condition 1–4 ověřené: `npm test` zelený bez skip/only/todo, `tsc` bez chyby, žádné `toFixed`/`parseFloat`/`Math.round`, diff proti `main` jen v povolených souborech, existující testy beze změny.

## Poslední běh testů

`npm test`: 4 soubory, 164 passed, 0 failed, 0 skipped.

## Co padá a proč

- nic

## Další krok

- Stop condition 5: review agentem `reviewer` (dělá orchestrátor).

## Pokusy o aktuální krok

1 / 3 (krok 5: první běh padal na chybě v ručně spočteném očekávání testu a na obyčejné mezeře místo NBSP v testu; opraveno v testu, ne v implementaci)
