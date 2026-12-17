# Stav smyčky: split

## Úkol

`.tasks/demo-splitbill.md` (větev `demo/splitbill`)

## Hotovo

- Krok 1: `parseAmount`, `formatCzk`, `toIban`, `spdPayload`.
- Kroky 2–4: `computeBill` (kontroly vstupu se všemi chybami najednou, přesný výpočet v BigInt, metoda největšího zbytku, převody, `TIP_OVER_30`).
- Krok 5: `breakdown` a `formatTipPercent`, testy v `tests/extras.test.ts`.
- Kolo 1 reviewera: REJECT, nálezy se týkaly testů z `main` a specu, zapsané v „Rozpory“.
- Kolo 2 reviewera: REJECT. Opraveno v rozsahu briefu: z `tests/extras.test.ts` odebrány aserce mimo spec a brief (`breakdown` pro neznámou osobu → `null`, neměnnost vstupu). Ostatní nálezy (NBSP před „Kč“, limit 40 znaků u položky bez chybového kódu v kontraktu, `Settings` a exporty v kontraktu, KONTRAKT rozhodnutí a příklad „Návrh“ v testech z `main`, generátor do 40 položek, I10/I11, seed fast-check) kódem opravit nejdou a jsou s odůvodněním v „Rozpory“. `src/splitBill.js` beze změny.

## Poslední běh testů

`npm test`: 4 soubory, 163 passed, 0 failed, 0 skipped. `tsc` bez chyby, grep na `toFixed|parseFloat|Math.round` nic nenašel, `git diff main -- tests ':!tests/extras.test.ts'` je prázdný, `git diff main --stat` jen povolené 4 soubory.

## Co padá a proč

- Testy nepadají. Review blokují nálezy, které jde vyřešit jen změnou specu, kontraktu nebo testů na `main`.

## Další krok

- Rozhodnutí vlastníka k „Rozpory“ (spec, nebo testy a kontrakt na `main`). Potom znovu spustit `reviewer`.

## Pokusy o aktuální krok

2 / 3 (stop condition 5, review: kolo 2 REJECT, v kódu opravitelné nálezy opraveny)
