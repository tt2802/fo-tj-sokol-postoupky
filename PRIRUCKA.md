# 📚 Příručka správce webu – TJ Sokol Postoupky

Vítej! Tady návod jak editovat obsah webu pomocí administrace.

---

## 🔓 Přihlášení do administrace

1. Jdi na adresu: `https://tvůj-web.cz/admin/`
2. Klikni na "Přihlásit přes GitHub"
3. Povolí se ti přístup (musíš mít přístup k repozitáři na GitHubu)

---

## 🌍 Kdy se změna projeví na veřejném webu

Administrace používá redakční workflow pro všechny kolekce:

1. **Uložit** vytvoří koncept v samostatné větvi a pull request. Koncept lze
   znovu otevřít v části **Schvalování**; sám o sobě nespustí nasazení.
2. Po zveřejnění Decap sloučí změnu do větve `main`.
3. Automaticky se spustí GitHub Actions workflow (`Deploy to GitHub Pages`)
   a nasadí web.

Od zveřejnění to obvykle trvá **1–3 minuty** (někdy déle podle fronty GitHubu).
Koncept není soukromý: vidí jej lidé s přístupem k repozitáři a v případě
veřejného repozitáře může být jeho větev a pull request veřejně dostupný.
K vytvoření a sloučení pull requestu je potřeba odpovídající oprávnění.

Lokální Decap proxy podporuje redakční workflow pouze v režimu `git` a při
uložení může zahrnout všechny změny v daném repozitáři. Testujte proto jen
v oddělené lokální kopii; výchozí režim `fs` koncepty nepodporuje.

> Admin nyní automaticky obnovuje data mezi záložkami (hráči/zápasy) po uložení. Pokud máš otevřených více oken adminu, synchronizují se průběžně.

Pokud změna není vidět:

- zkontroluj záložku **Actions** na GitHubu (zda deploy doběhl úspěšně),
- obnov stránku na webu přes `Ctrl + F5` (tvrdý refresh),
- ověř, že byl obsah opravdu uložený (v adminu i na GitHubu v historii commitů).

---

## ⚽ Tabulka mužů z Fotbal.cz

Automatická aktualizace je vypnutá: Fotbal.cz při ověření z GitHub Actions
vrátil HTTP 403. Web nyní zobrazuje ručně spravovanou tabulku. Upravuje se
v administraci v **Zápasy → Tabulka soutěže** nebo přímo v souboru
`src/_data/league_table.json`. Údaje včetně pořadí, odehraných zápasů a bodů
se nepřepočítávají: po každém kole zapište všechny hodnoty podle oficiální
tabulky a řádky seřaďte ve správném pořadí. Skóre tvoří `goalsFor` a
`goalsAgainst`. Do `verifiedAt` zapište datum ověření celé tabulky ve formátu
`RRRR-MM-DD`, jinak pole ponechte prázdné nebo jej vymažte. Neověřená data
nemají na webu uvedené datum ověření.

Ruční volba **sync_standings** ve workflow **Deploy to GitHub Pages** zůstává
pro pozdější ověření přístupu; dokud zdroj přístup nepovolí, nespouštějte ji.
Při chybě importu workflow skončí chybou a data i zveřejněný web zůstanou
beze změny. Běžné nasazení bez této volby synchronizaci nevyžaduje.

Zdroj, sezonu, přesný název soutěže a očekávaný počet týmů lze změnit v
administraci v **Nastavení → Zdroj tabulky mužů** nebo v
`src/_data/leagueSyncConfig.json`. Počet 10 vychází ze současných ručních dat
a před případným spuštěním je nutné jej ověřit na Fotbal.cz. Konfiguraci je třeba při
změně soutěže či sezony upravit společně. Při úspěšném ručním importu se
stejný datový soubor nahradí ověřenými daty; při chybě zůstane beze změny.
Pro běžnou ruční úpravu sezony a odkazu upravte přímo tabulku v administraci.

Pro obnovení automatizace nejprve požádejte FAČR nebo OFS o schválený export
a podmínky jeho použití. Současný skript je určen pro stránku Fotbal.cz, nikoli
libovolný export, a jeho parser byl testován jen na modelových datech. Nový
zdroj bude nutné zapojit a před zapnutím plánu ručně ověřit v GitHub Actions
včetně pořadí, všech týmů, zápasů, skóre a bodů. Ochranu zdroje neobcházejte.

Administrace při problému se zpracováním změny uložení zastaví; zkontrolujte
chybové hlášení a případně obnovte stránku. Ukazatel **Stav** může uvádět
„Stav nelze ověřit“, pokud nejsou dostupné informace z GitHubu nebo webu.

---

## 📰 Novinky – Jak napsat článek

1. V adminu klkni na: **Novinky**
2. Klikni **Nová novinka** (zelené tlačítko)
3. Vyplň:
   - **Titulek** – nadpis články, např. "Frajer vítězství 3:2 nad Hulínem"
   - **Datum** – kdy byl článek napsán
   - **Perex** – krátký úryvek (bude se zobrazovat v seznamu)
   - **Typ novinky** – report, pozvánka nebo běžná novinka
   - **Odehraný zápas** – u reportu zvol zápas pro automatické zobrazení týmů, data a výsledku
   - **Propojené album** – volitelně vyber již uložené album; není-li vybrán vlastní náhledový obrázek, použije se jeho úvodní fotka
   - Osnovu můžeš vložit v editoru obsahu přes **Přidat součástku**
   - **Obsah** – celý text, můžeš používat **Markdown**:
     - `# Nadpis`  
     - `**tučný text**`
     - `[odkaz](https://example.com)`
     - `![obrázek](https://example.com/foto.jpg)`

4. Ulož koncept a po kontrole jej zveřejni podle postupu výše.

---

## 👥 Hráči – Jak přidat hráče

### Muži

1. Jdi na: **Data** → **Hráči** → **Muži**
2. Klikni **Přidat** (bílé tlačítko)
3. Vyplň:
   - **Jméno** – jméno hráče (povinné)
   - **Číslo** – číslo dresu (např. 7)
   - **Pozice** – vyber: Brankář, Obránce, Záložník, Útočník
   - **Fotka** – klikni na fotku a nahraj z počítače
4. Klikni **Uložit**

### Mládež – Dorostenci, Starší žáci, atd.

1. Jdi na: **Data** → **Hráči** → **Mládež – [KATEGORIE]**
2. Postup je stejný jako u Mužů
3. Je oddělená sekce pro každou věkovou kategorii

Po zveřejnění změn se na hráče v soupisce dá kliknout a otevřít jeho profil.
U mužů se statistiky počítají ze sestav a událostí zadaných u odehraných zápasů;
u mládeže zatím statistiky nejsou dostupné. Adresa profilu vychází ze jména,
takže po jeho změně se změní i odkaz. Jména v jedné soupisce musí mít odlišné
adresy i po odstranění diakritiky, jinak sestavení webu upozorní na duplicitu.

---

## 🏆 Zápasy – Jak přidat zápas

1. Jdi na: **Data** → **Zápasy**
2. Klikni **Přidat zápas** (bílé tlačítko)
3. Vyplň:
   - **Tým** – vyber "Muži" nebo "Mládež"
   - **Sezóna** – např. "2025/2026"
   - **Soutěž** – název soutěže, např. "1. Divize"
   - **Kolo** – např. "18. kolo" (nepovinn)
   - **Datum** – přinesení data zápasu
   - **Čas** – začátek zápasu, např. "16:30"
   - **Jsme doma** – zatrhni, pokud hraji doma v Postoupkách
   - **Místo** – kde se zápas koná, např. "Sokolovna Postoupky"
   - **Domácí** – název domácího týmu, např. "Sokol Postoupky"
   - **Hosté** – název hostujícího týmu, např. "Hulín"
   - **Skóre domácí** / **Skóre hosté** – až se zápas hraje, vyplň výsledek (números)
   - **Rozhodčí** – jméno rozhodčího (pokud víš)
   - **Report** – krátký popis průběhu zápasu (nepovinné)
   - **Video URL** – odkaz na video z YouTubu, Facebooku nebo `.mp4` soubor

4. Klikni **Uložit**

> **Tip:** Video URL se automaticky vloží do stránky zápasu a přehraje se odpovídajícím způsobem (YouTube iframe, MP4 video, atd.)

---

## 🎭 Realizační tým – Trenéři, fyzio, atd.

1. Jdi na: **Data** → **Realizační tým**
2. Klikni **Přidat osobu**
3. Vyplň:
   - **Jméno**
   - **Role** – např. "Trenér", "Asistent", "Fyzioterapeut"
   - **Telefon** – tel. číslo (nepovinné)
   - **Email** – emailová adresa (nepovinné)
   - **Fotka** – profilovka (nepovinné)
4. Klikni **Uložit**

---

## 📸 Galerie – Alba fotek

V nabídce **Média** můžeš založit složku, vybrat ji a nahrát více fotek nebo
celou složku z počítače. Označené fotky přesuneš výběrem cílové složky a
tlačítkem **Přesunout označené**. Složky jsou pouze uspořádáním v administraci:
adresy existujících fotek se nemění. Stejný správce se otevírá při výběru fotky
do článku i alba. Fotky nahrané ve správci médií se uloží okamžitě a mohou být
veřejně dostupné ještě před zveřejněním článku. Smazání souboru může rozbít
odkazy na webu. Výběr složky z počítače vyžaduje Chrome nebo Edge.
Nová fotka se v náhledu článku může objevit až po dokončení nasazení webu.
Pokud správce hlásí, že seznam složek na GitHubu ještě chybí, založí se při
první změně. Samotné fotky tím nejsou dotčeny.
Tlačítko **Vybrat vše zobrazené** vybere obrázky odpovídající složce a hledání;
počet označených zahrnuje i ty, které aktuální filtr skrývá. Přejmenování mění
pouze název ve správci, nikoli název souboru ani jeho adresu. Prázdný název
vrátí zobrazení původního názvu souboru.

1. Jdi na: **Data** → **Galerie**
2. Klikni **Přidat album**
3. Vyplň:
   - **Název alba** – např. "Meziligový turnaj 2026"
   - **Datum** – kdy byla fotka pořízena
   - **Adresa alba** – u nového alba může zůstat prázdná; při uložení se vytvoří podle názvu. U zveřejněného alba ji neměň.
   - **Úvodní fotka** – hlavní fotka alba
   - **Rychlé přidání více fotek** – v knihovně vyber fotografie a potvrď výběr; jednotlivé fotky lze také přidávat do seznamu **Fotky**
   - **Vybrat složku fotek** – na počítači v Chrome nebo Edge vyber celou složku. Fotky z ní i z podsložek se připraví do alba; ostatní soubory se přeskočí. Složky se na webu nevytvoří. Vyčkej na dokončení a pak album ulož.
4. Ulož koncept a po kontrole jej zveřejni.

Fotky připravené tlačítkem **Vybrat složku fotek** v editoru alba patří
ke konceptu a ve správci **Média** se objeví až po zveřejnění alba. Pokud je
potřebuješ používat hned i jinde, nahraj je nejprve přes **Média**.

Používej JPG, PNG nebo WebP. Soubory HEIC/HEIF z iPhonu nejprve převeď na
JPG. Velké fotografie před nahráním zmenši; web originály při nahrání nezmenšuje.
Na mobilu zatím není ověřen spolehlivý hromadný výběr, případně přidávej fotky
jednotlivě.

> Fotky se budou zobrazovat na stránce `/galerie/`

---

## 🤝 Partneři – Sponzoři

1. Jdi na: **Data** → **Partneři**
2. Klikni **Přidat partnera**
3. Vyplň:
   - **Název** – jméno firmy, např. "Stavební firma ABC"
   - **Logo** – logo firmy (nepovinné)
   - **Odkaz** – www stránka partnera, např. "https://abc.cz"
4. Klikni **Uložit**

---

## 📍 Kontakty – Adresy a tréninky

1. Jdi na: **Data** → **Kontakty**
2. Vyplň:
   - **Adresa** – fyzická adresa klubu
   - **Mapa URL** – odkaz z Google Map (nepovinné)
   - **Kontaktní osoby** – klikni **Přidat osobu** pro vedoucího, hospodáře, atd.
   - **Tréninky** – klikni **Přidat trénink** pro každý tým:
     - Tým: "Muži"
     - Den: "Středa"
     - Čas: "18:00–19:30"
     - Místo: "Sokolovna Postoupky"
3. Klikni **Uložit**

---

## 📚 Kategorie mládeže

1. Jdi na: **Data** → **Kategorie mládeže**
2. Zde vidíš seznam všech věkových kategorií: Dorostenci, Starší žáci, atd.
3. Pokud chceš přidat novou kategorii, klikni **Přidat kategorii**
4. Vyplň:
   - **ID** – interní identifikátor, bez mezer, bez háčků, např. "dorostenci"
   - **Název** – např. "Dorostenci"
   - **Zkratka** – např. "U19"

---

## ⚙️ Globální nastavení

1. Jdi na: **Data** → (plán budoucího rozšíření – dál se týká generálních obecných nastavení webu - URL klubu, jméno klubu, fotka na social media, atd.)

---

## 💡 Tipy

✅ **Vždy klikni Uložit**, jinak se změny neuloží!  
✅ **Fotky** – Používej JPG nebo PNG, maximálně ~2 MB  
✅ **Video** – Nejjednodušší je YouTube odkaz, ale jde i `.mp4`  
✅ **Markdown v novinkách** – Můžeš psát **tučný**, *kurzívu*, seznamy, atd.
✅ **Zatím nelze** – Mazat členy, aby se neztratila data. Pokud potřebuješ smazat, piš správcovi.

---

## ❓ Pomoc a problémy

- Admin se **načítá pomalu**? Obnoví si stránku (F5)
- **Nemůžu nahrát fotku**? Zkontroluj velikost (max 2 MB) a formát (JPG, PNG)
- **Změny se neukazují na webu**? Může trvat pár minut, až se web znovu vygeneneruje a publikuje
- **Zapomenuté heslo?** Napiš správcovi na mail 📧

---

**Hodně štěstí s editací! 🎉**
