# Úkol: demo/ui

- **Větev:** `demo/ui`
- **Worktree:** `/Users/patrickzandl/GitHub/webinar-77/workshop-loops-rozuctovani-ui`
- **Souběžně:** `demo/splitbill` staví `src/splitBill.js`. V této větvi neexistuje a nesmíš ji vytvářet ani napodobovat.

## Kontext

Statická webová appka pro český trh rozdělí účet v restauraci. Jeden zaplatí kartou, ostatní mu pošlou podíl QR platbou. Bez serveru, na jednom telefonu.

- Jediný zdroj pravdy je `spec.md`, hlavně kap. 1.4 (přepínání spropitného a hlášky), 1.8 (kdy se výpočet spouští), 3.1 a 3.2 (limity 30/100), 4.1–4.8 a 5. Hlášky ber ze specu doslova.
- Kontrakt výpočetních funkcí je v `tests/contract.ts`. Přečti ho celý.
- Logika navíc poskytne dvě funkce (kontrakt je nezná):
  - `breakdown(bill, personId)` → `null` nebo `{ items: [{ itemId, name?, weight, shared, amount }], discount, tip }`; `discount` je záporný, všechno v haléřích zaokrouhlené pro zobrazení.
  - `formatTipPercent(tip, base)` → např. `"8,6 %"`.

## Cíl

1. `src/ui/app.js` exportuje `createApp(root, api, storage, options?)`: `root` je DOM element, `api` objekt se sedmi funkcemi výše, `storage` má `getItem`/`setItem` jako `localStorage`, `options.now` vrací `Date` (pro testy).
2. `src/ui/main.js`: `import * as api from "../splitBill.js"`, zavolá `createApp(document.getElementById("app"), api, window.localStorage)` a zaregistruje service worker.
3. `index.html` v kořeni: `lang="cs"`, viewport pro telefon, `<div id="app">`, `<script type="module" src="src/ui/main.js">`.
4. `sw.js` v kořeni: po prvním načtení appka funguje offline (cache všech statických souborů).
5. `src/ui/styles.css`: čitelné na telefonu, velké dotykové plochy.
6. Čtyři obrazovky podle kap. 4.1, mezi nimi jde kdykoli zpět, každá změna přepočítá:
   - **Kdo je u stolu:** jména (kap. 4.2 včetně hlášky o duplicitě), plátce, číslo účtu (kap. 4.7, předvyplněné ze `Settings`).
   - **Co jste měli:** položky s cenou a lidmi, ťuknutí na jméno 0 → 1 → 2 → 3 → 0, detail položky pro váhy 4–9, „Všichni“, předvýběr podle kap. 4.3, průběžný součet, pole „Sleva na celý účet“ a řádek „Po slevě: …“.
   - **Spropitné:** Bez / 5 / 10 / 15 %, pole „Zaplatíme celkem“ podle pravidel přepínání v kap. 1.4, upozornění nad 30 %, v režimu Celkem procento přes `api.formatTipPercent`.
   - **Kdo komu pošle:** karty podle kap. 4.6 včetně rozpadu z `api.breakdown`, věty „Závazná je celková částka.“, „nic neplatí“ a „Celý účet platí {jméno}, nikdo nic neposílá.“.
7. Částky převádí `api.parseAmount`, zobrazuje `api.formatCzk`, výsledek a chyby počítá `api.computeBill`. UI samo nic nepočítá. Při `ok: false` je Spočítat neaktivní a u problému je česká hláška.
8. QR kód z `api.spdPayload(...)` vykresli knihovnou `qrcode-generator` (MIT) vloženou jako soubor do `src/ui/vendor/` i s licencí, žádná CDN. Text získej z `node_modules` po instalaci, nebo ho stáhni z npm registru. Když `api.toIban` vrátí `null`, místo QR zobraz přesně: „Pro QR platbu doplňte číslo účtu plátce.“
9. `Bill` a `Settings` ulož do `storage` jako JSON, každé čtení a zápis v `try/catch`. „Nový účet“ smaže `Bill`, `Settings` nechá.
10. Testy v `tests/ui/*.test.js` s `// @vitest-environment happy-dom` na začátku každého souboru (žádný globální vitest config). `happy-dom` přidej do `devDependencies`. V testech předávej **falešné `api`**. Pokryj:
    - průchod všemi čtyřmi obrazovkami,
    - chybu z `computeBill` (neaktivní Spočítat a viditelná hláška),
    - každá částka ve výsledku končí na „Kč“,
    - bez platného účtu text z bodu 8 a žádný QR,
    - `storage`, jehož `getItem` a `setItem` vyhazují, appku neshodí,
    - přepnutí na režim Celkem psaním do pole „Zaplatíme celkem“.

### Pravidla

- V `src/ui/` žádná aritmetika nad penězi, žádné `toFixed` ani `parseFloat`.
- Nečti větve `origin/feature/ui` ani `origin/fix/splitbill` (vzorová řešení) a nečti `tests/helpers/oracle.ts`.
- Měnit smíš jen `index.html`, `sw.js`, `src/ui/**`, `tests/ui/**`, `package.json`, `package-lock.json`, `state/ui.md` a tento soubor. `state/split.md` patří druhé větvi.
- `npm test` tu padá kvůli chybějícímu `src/splitBill.js`. To je v pořádku. Spouštěj `npx vitest run tests/ui`.
- Po každém kroku přepiš `state/ui.md`: co je hotové, reálný souhrn testů, co padá, další krok, počet pokusů.
- Commituj průběžně. Nepushuj, nemerguj, nepracuj na `main`.

## Hotovo (stop condition)

1. `npx vitest run tests/ui`: 0 failed, 0 skipped, všech šest scénářů z bodu 10.
2. `grep -nE "toFixed|parseFloat" src/ui/*.js` nic nenajde.
3. Po sloučení s `demo/splitbill` (dělá orchestrátor) projde celý `npm test` a appka v prohlížeči projde čtyři obrazovky s příkladem „Sleva“ z kap. 6: podíly 435,54 / 368,94 / 393,42 Kč a vykreslený QR.
4. Agent `reviewer` vrátil na sloučeném stromu `VERDICT: PASS`.

**Pojistka:** když jeden krok neprojde ani po 3 pokusech, skonči, commitni, co máš, a zapiš to do `state/ui.md` a „Rozpory“.

## Rozpory

Žádný test ani spec si neodporují. Místa, která spec neřeší a UI je rozhodlo (k potvrzení):

- **Součty bez aritmetiky v UI:** `BillError` nenese částky, ale hlášky z kap. 1.4 a 1.8 potřebují S₀ a S („… (1 289,00 Kč)“) a obrazovka 2 průběžný součet. UI je nesčítá: zavolá `api.computeBill` na pomocný účet s jedním člověkem, který má váhu 1 u každé položky s platnou cenou, `tip: none`; `subtotal` = S₀, s reálnou slevou `base` = S. Kdyby logika vracela S₀/S i v `ok: false`, šlo by to zjednodušit.
- **Ťuknutí na váhu 4–9** (nastavenou v detailu) vrátí váhu na 0, cyklus 0 → 1 → 2 → 3 → 0 zůstává.
- **Settings:** `account` se zapíše jen když `toIban` vrátí IBAN; `payerName` se při každém uložení nastaví na jméno aktuálního plátce.
- **Hlášky pro kódy bez textu ve specu** (NO_PEOPLE, EMPTY_NAME, INVALID_PRICE, ITEM_NO_PEOPLE, …) jsou formulované v UI (`errorText` v `src/ui/app.js`). Doslovné ze specu: duplicita jména, 4.4, sleva, Celkem pod/nad, 30 %, bez účtu, „Celý účet platí…“, „nic neplatí“, „Závazná je celková částka.“
- **Neplatný zápis částky** (např. „12,345“) se hlásí textem z kap. 4.4 u pole a blokuje Spočítat; do `Bill` se v tu chvíli uloží 0 (cena) nebo poslední stav (sleva 0, Celkem 0) a odpovídající chyba z `computeBill` se nezobrazuje dvakrát.

### Rozpory po kole 3 review (REJECT na sloučeném stromu)

Opraveno kódem v `src/ui/app.js`:

- **Limit 40 znaků u názvu položky (kap. 4.3):** UI zkracuje název po znacích (code points), ne po UTF-16 jednotkách; atribut `maxlength` (počítá UTF-16) odstraněn, aby šlo zadat 40 znaků i s emoji. Název delší než 40 znaků načtený z úložiště se při startu zkrátí. Kontrakt (`tests/contract.ts`) pro to chybový kód nemá, takže UI hlídá limit samo; zkrácení nemění žádnou částku.

Kódem opravit nejde (týká se testů, kontraktu nebo specu, které tato větev nesmí měnit). K rozhodnutí autora specu a testů:

1. **`breakdown` a `formatTipPercent` chybí v `tests/contract.ts`; `Settings` z kap. 5 v kontraktu není; chybí chybový kód pro název položky nad 40 znaků.** Kontrakt je mimo rozsah briefu. Návrh: doplnit do kontraktu i do specu (kap. 4.6 tvar rozpadu, kap. 1.4 formát procenta, kap. 5 `Settings`).
2. **`input-output.test.ts:26,51,72-80,113` a `edge-cases.test.ts:167`** předepisují rozhodnutí označená KONTRAKT, která spec neříká (např. `cz65…` malými písmeny se přijme, „Šárka“ ≠ „Sarka“ jako duplicita). Testy se nesmí měnit; návrh: dopsat tato rozhodnutí do specu (kap. 4.2, 4.7).
3. **`extras.test.ts:44-80`** předepisuje tvar rozpadu (`weight`, `shared`, `null` pro neplatný účet, pravidlo `Object.is(-0)`) odkazem na brief, ne na spec; **`extras.test.ts:88`** tolerance `items.length + 2` není ze specu. Návrh: tvar rozpadu a toleranci zaokrouhlení zapsat do kap. 4.6.
4. **`tests/ui/app.test.js`** používá DOM id a třídy (`#new-name`, `#discount`, `#total`, `#account`, `.item-price`, `form.add-person`, `li.card`, `.card-head`, `.qr[data-payload]`, `aria-label="Odebrat Anna"`) a texty („Součet:“, „Bára ×2“, „Přidat položku“, „Dál“, „Zpět“), které spec nedefinuje. Jsou to háčky testů této větve na její vlastní DOM, ne požadavky na jiné implementace; orchestrátor zakázal měnit existující testy. Návrh: buď do kap. 4.1–4.6 doplnit popisky tlačítek a formát „jméno ×váha“, nebo testy přepsat na role a popisky (`getByRole`) v dalším kole se svolením.
5. **Bod 9 (seed fast-check):** testy nečtou `FC_SEED`, chyba z vlastnostního testu proto není reprodukovatelná z logu. Oprava patří do `tests/` (mimo rozsah).

### Rozpory po kole 4 review (REJECT na sloučeném stromu)

Opraveno v rozsahu briefu (`tests/ui/**`, nový soubor, existující testy beze změny):

- **„UI testy běží jen proti stubu `fakeApi.js`“ (ke zvážení):** přidán `tests/ui/sleva.test.js`, který spouští UI se SKUTEČNÝM `src/splitBill.js` a ověřuje jen čísla ze specu: kap. 6 „Sleva“ (součet 1 289,00 Kč, po slevě 1 089,00 Kč, T = 108,90 Kč, P = 1 197,90 Kč, podíly 435,54 / 368,94 / 393,42 Kč, dvě karty bez plátce podle kap. 1.7, dva vykreslené QR s `AM:368.94` a `AM:393.42`), kap. 1.4 (hláška „Celkem nemůže být méně než účet bez spropitného (1 089,00 Kč).“) a kap. 6 „Sleva a Celkem“ (Celkem 1 100 Kč je platné, T = 11,00 Kč). Bod 10 briefu („v testech předávej falešné api“) tím platí pro `app.test.js`; tento soubor je záměrně integrační. Názvy položek (Svíčková, Sýr, …) spec neuvádí, jsou jen popisky; ceny a váhy dávají spec. součet 1 289,00 Kč a víno Anna 2×, Bára 1×.

Kódem v této větvi opravit nejde (beze změny proti kolu 3, viz body 1–5 výše). Shrnutí pro autora specu a testů:

1. **Bod 7, kontrakt:** `breakdown`, `formatTipPercent` a `Settings` chybí v `tests/contract.ts`, hlavička kontraktu je zastaralá. `tests/contract.ts` tato větev měnit nesmí. Návrh: doplnit typy do kontraktu a tvar rozpadu (kap. 4.6), formát procenta (kap. 1.4) a `Settings` (kap. 5) do specu.
2. **Bod 8, KONTRAKT rozhodnutí v `input-output.test.ts` a `edge-cases.test.ts`** (úvodní nuly „007“, příliš velké číslo → null, nezlomitelná mezera před „Kč“, IBAN malými písmeny, víc chyb najednou, Šárka ≠ Sarka; délka jména 30 znaků ve specu je). Testy jsou předem psané a nesmí se měnit. Návrh: dopsat rozhodnutí do kap. 4.2, 4.4, 4.5, 4.7 a 1.8, nebo je z testů vyřadit. Rozhodne autor specu.
3. **Bod 8, `extras.test.ts`** (null pro neplatný účet, prázdný rozpad, „0,0 %“ pro base 0) patří větvi `demo/splitbill`, ne UI. Návrh: zapsat tvar a okrajové případy `breakdown`/`formatTipPercent` do specu, nebo tyto aserce odstranit ve větvi splitbill.
4. **Bod 8, `tests/ui/app.test.js`** (fokus při psaní, součet při položce bez ceny, DOM háčky) testuje chování této větve, které spec nepředepisuje. Orchestrátor zakázal měnit existující testy; nový `sleva.test.js` přidává ověření proti specu, staré aserce neodstraňuje. Návrh: buď je ponechat jako testy implementace (ne specu), nebo je se svolením zúžit.
5. **Bod 9, seed fast-check:** property testy v `tests/invariants.test.ts` nečtou `FC_SEED`; oprava patří do `tests/` mimo tuto větev.
