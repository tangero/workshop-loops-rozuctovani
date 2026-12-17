# Úkol: demo/splitbill

- **Větev:** `demo/splitbill`
- **Worktree:** `/Users/patrickzandl/GitHub/webinar-77/workshop-loops-rozuctovani-splitbill`
- **Souběžně:** `demo/ui` (worktree `…-ui`) staví rozhraní, které volá funkce z tohoto úkolu.

## Kontext

Statická webová appka pro český trh rozdělí účet v restauraci. Jeden zaplatí kartou, ostatní mu pošlou podíl QR platbou.

- Jediný zdroj pravdy je `spec.md`, hlavně kap. 1 (výpočet), 2 (invarianty), 4.4–4.8 (částky, formát, účet, QR), 5 (datový model) a 6 (hraniční případy).
- Kontrakt je v `tests/contract.ts`. Přečti ho celý.
- Testy jsou napsané předem v `tests/*.test.ts` a teď padají, protože `src/splitBill.js` neexistuje.
- Závislosti jsou nainstalované (`npm ci`).

## Cíl

Vytvořit `src/splitBill.js`: ES modul v čistém JavaScriptu bez závislostí, typy přes JSDoc s `import("../tests/contract.ts")`. Exportuje:

1. Pět funkcí z kontraktu: `computeBill`, `parseAmount`, `formatCzk`, `toIban`, `spdPayload`.
2. Dvě funkce navíc pro rozhraní (kontrakt je nezná, rozhraní je potřebuje, aby samo nepočítalo):
   - `breakdown(bill, personId)` → `null`, když `computeBill(bill).ok` není `true`, jinak
     `{ items: Array<{ itemId: string, name?: string, weight: number, shared: boolean, amount: number }>, discount: number, tip: number }`.
     `amount` je díl osoby na položce `c × w_o / Σw`, `discount` je **záporný** díl slevy `−(D × U_o / S₀)`, `tip` je díl spropitného `T × U_o / S₀`. Každé číslo se z přesného zlomku zaokrouhlí na haléř, polovina nahoru (kap. 4.5, jen pro zobrazení). `items` obsahuje jen položky, kde má osoba váhu, v pořadí `bill.items`; `shared` je `true`, když má položka víc lidí.
   - `formatTipPercent(tip, base)` → text procenta spropitného na 1 desetinné místo, polovina nahoru, s čárkou a nezlomitelnou mezerou před „%“: `formatTipPercent(11100, 129000)` → `"8,6 %"` (kap. 4.5). Počítej v celých číslech.

Postupuj po krocích. Po každém kroku spusť uvedené testy a pokračuj, až když projdou:

1. `parseAmount`, `formatCzk`, `toIban`, `spdPayload` → `npx vitest run tests/input-output.test.ts`.
2. Kontroly vstupu v `computeBill`: všechny chybové kódy z kontraktu, vrací všechny chyby najednou, nikdy nevyhazuje → `npx vitest run tests/edge-cases.test.ts`.
3. Výpočet podle kap. 1.2–1.6 přesně v `BigInt` (zlomky `U_o`, `q_o`), zaokrouhlení metodou největšího zbytku, shoda podle pořadí v `bill.people` → celý `tests/edge-cases.test.ts`.
4. Převody (kap. 1.7) a `TIP_OVER_30` → `npm test`.
5. `breakdown` a `formatTipPercent` s vlastními testy v **novém** souboru `tests/extras.test.ts` (hraniční případ „Sleva“ z kap. 6: Anna má díl slevy, který `formatCzk` ukáže se „−“) → `npm test`.

### Pravidla

- Peníze jsou vždy celá čísla v haléřích. V `src/splitBill.js` nesmí být `toFixed`, `parseFloat` ani `Math.round`.
- **Nečti `tests/helpers/oracle.ts`** a nečti větve `origin/fix/splitbill` ani `origin/feature/ui` (vzorová řešení). Algoritmus ber jen ze `spec.md`.
- Neměň `spec.md`, `package.json`, `package-lock.json`, `tests/contract.ts`, `tests/helpers/`, existující testy ani `.claude/`. Přidat smíš jen `tests/extras.test.ts`.
- Nesahej na `src/ui/`, `index.html`, `sw.js` ani nic mimo tento worktree.
- Když podle tebe test odporuje specu, test neměň a zapiš to do oddílu „Rozpory“ níže.
- Po každém kroku přepiš `state/split.md`: co je hotové, reálný souhrn posledního `npm test`, co padá, další krok, počet pokusů.
- Commituj po každém hotovém kroku. Nepushuj, nemerguj, nepracuj na `main`.

## Hotovo (stop condition)

1. `npm test`: 0 failed, 0 skipped, žádné `.skip`/`.only`/`.todo`.
2. `npx tsc --noEmit --strict --allowJs --checkJs false --target es2022 --module esnext --moduleResolution bundler --skipLibCheck tests/*.ts tests/helpers/*.ts` bez chyby.
3. `grep -nE "toFixed|parseFloat|Math\.round" src/splitBill.js` nic nenajde.
4. `git diff main --stat` ukazuje jen `src/splitBill.js`, `tests/extras.test.ts`, `.tasks/demo-splitbill.md` a `state/split.md`. `git diff main -- tests ':!tests/extras.test.ts'` je prázdný.
5. Agent `reviewer` vrátil `VERDICT: PASS`.

**Pojistka:** když jeden krok neprojde ani po 3 pokusech, skonči. Commitni, co máš, do `state/split.md` a do „Rozpory“ zapiš, který krok, které testy padají a s jakou chybou.

## Rozpory

### Nálezy reviewera (REJECT, kolo 1), které kódem opravit nejde

Implementace projde všemi testy. Všechny blokující nálezy se týkají testů nebo specu, ne `src/splitBill.js`. Podle pravidel briefu testy, `tests/helpers/` ani spec neměním. Rozhodnout musí vlastník.

- **Bod 3, `tests/invariants.test.ts` (z `main`):** I10 jen přeformulovává referenční výpočet (ř. 230–242). I11 připouští D' = D (ř. 250). Varianta „Celkem“ zahazuje zhruba polovinu vzorků a tvrdí víc, než I11 ve specu říká (ř. 263–280). Oprava patří do testu na `main`. Implementace projde i přísnější verzí, protože počítá přesně podle kap. 1.
- **Bod 3, `tests/helpers/arbitraries.ts` (z `main`):** generátor má `maxItems` 40, spec připouští 100 položek. Do `tests/helpers/` brief sahat nedovoluje. Výpočet v BigInt nemá na počtu položek žádnou mez.
- **Bod 8, `tests/input-output.test.ts` (z `main`), ř. 26, 51, 72, 113:** testy předepisují chování, které spec nezapisuje: nuly, `99999999999999999999` → `null`, nezlomitelnou mezeru před „Kč“ a přijetí IBAN psaného malými písmeny. Řešení je doplnit spec (kap. 4.4, 4.5, 4.7), nebo testy upravit na `main`. Kód se řídí testy.
- **Bod 8, `tests/edge-cases.test.ts` (z `main`), ř. 51–60 a 251:** komentáře a příklad „Celkem 1 400 Kč“ odkazují na „stránku Návrh“, která ve specu není. Čísla sedí s výpočtem podle kap. 1. Spec by měl příklad převzít, nebo test odkaz vypustit.
- **Bod 8, `tests/invariants.test.ts` ř. 149–158 (z `main`):** test, že výpočet nemění vstupní objekt, spec nepožaduje. Implementace vstup nemění. Navrhuju to do specu doplnit jako invariant.
- **Bod 8, `tests/extras.test.ts` (z této větve), kolo 2: opraveno.** Z testů jsem odebral aserce na chování, které spec ani brief nepředepisují: `breakdown` pro neznámou osobu → `null` a „nemění vstupní objekt“. Zůstal jen `null` pro neplatný účet, který předepisuje brief. Kód se chová stejně, jen to testy z této větve už nevynucují. Symetrické zaokrouhlení záporného dílu slevy žádný test nevynucuje: příklad „Sleva“ (72,7177… → 72,72) není polovina, takže vyjde stejně při jakémkoli směru. Doporučení pro spec zůstává: do kap. 4.5 doplnit směr u záporných částek, do kap. 4.6 chování rozpadu pro osobu mimo účet.
- **Bod 7, kolo 2: chybí `Settings`, exporty `breakdown` a `formatTipPercent` v kontraktu.** `src/splitBill.js` obě funkce exportuje (ř. 368 a 405). Chybí jen v `tests/contract.ts`, který brief měnit nedovoluje. `Settings` (kap. 5) je úložiště rozhraní, patří do `demo/ui`, ne do výpočtu.
- **Bod 7, kolo 2: název položky nad 40 znaků (kap. 4.3).** Kontrakt pro to nemá chybový kód (`NAME_TOO_LONG` je podle `tests/contract.ts` jen pro jméno osoby nad 30 znaků, kap. 4.2). Nový kód by porušil typ `ErrorCode` v kontraktu a znovupoužití `NAME_TOO_LONG` by bylo neopřené rozhodnutí. Limit je pravidlo zadávání (kap. 4.3) a vymáhá ho rozhraní (`maxlength=40`) ve větvi `demo/ui`. Rozhodnutí vlastníka: buď do kontraktu přidat kód (např. `ITEM_NAME_TOO_LONG`) a test, nebo potvrdit, že jde jen o UI.
- **Bod 7, kolo 2: NBSP před „Kč“.** Kap. 4.5 předepisuje nezlomitelnou mezeru jen jako oddělovač tisíců, ukázka `1 289,00 Kč` má před „Kč“ obyčejnou mezeru. Test `tests/input-output.test.ts:72` (z `main`) vyžaduje NBSP i před „Kč“. Kód se řídí testem, ten měnit nesmím. Spec nebo test musí sjednotit vlastník.
- **Bod 8, kolo 2: `tests/edge-cases.test.ts:167–168` („Šárka“ a „Sarka“ jsou různá jména) a `tests/input-output.test.ts:118–129` (délky čísla účtu a kódu banky)** jsou z `main`, spec je výslovně nemá. Kód se řídí testy, oprava patří do specu nebo testu.
- **Bod 9:** fast-check nemá pevný seed, stabilita je ověřená jen opakovanými zelenými běhy. Seed se nastavuje v testech nebo konfiguraci, ne v implementaci.

### Rozhodnutí tam, kde spec ani brief nic neříkají

- `breakdown`: díl slevy je záporný a „polovina nahoru“ se uplatní na jeho velikost (`−roundHalfUp(D × U_o / S₀)`), tedy symetricky od nuly. Jinak by přesně −0,005 Kč dalo 0,00 Kč místo −0,01 Kč. Spec (kap. 4.5) směr u záporných čísel neurčuje.
- `breakdown` pro osobu, která u stolu není, vrací `null` (stejně jako pro neplatný účet).
- `formatTipPercent` se základem `≤ 0` vrací „0,0 %“ (při platném účtu nenastane, `S > 0`).
- `computeBill`: `tip.total`, které je kladné, ale není celé číslo, hlásí `INVALID_TIP`; záporné `TOTAL_BELOW_BASE` (podle testu). Neznámý režim spropitného hlásí `INVALID_TIP`.
- `toIban`: u IBAN `CZ…` se kromě modulo 97 kontroluje i modulo 11 předčíslí a čísla účtu uvnitř (kap. 4.7 „kontrolní součet“).
