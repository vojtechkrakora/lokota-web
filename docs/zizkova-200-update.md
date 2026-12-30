# Průběžná aktualizace Žižkovy 200 (2026)

V Codexu je připravený lokální skill **zizkova-200-update**, který tento postup používá při dodání zápisu Žižkovy 200 pro rok 2026. Lze jej vyvolat výslovně pomocí `$zizkova-200-update` spolu se souborem; má povolené také automatické vybrání podle zadání/názvu Excelu. Verzovaný zdroj skillu je v [skills/zizkova-200-update](../skills/zizkova-200-update/SKILL.md), jeho shodná instalovaná kopie v uživatelském adresáři Codex skills. Skill používá tento repozitář a neduplikuje převodní skript.

Pro opakované přidávání výsledků používat připravený příkaz, nikoliv vytvářet nový převodní skript nebo ručně přepisovat pořadí. Zdroj musí být původní XLSX s listem ZÁPIS, nikoliv přehledový sešit. Příkaz se spouští z kořene projektu s projektovou verzí Node z .nvmrc (`nvm use`, pokud používáte nvm) a Pythonem 3.10+.

Náhled změn bez zápisu:

```sh
npm run zizkova:update -- "$HOME/Downloads/Zapis-zizkovka-2026 (4).xlsx"
```

Provedení aktualizace:

```sh
npm run zizkova:update -- "$HOME/Downloads/Zapis-zizkovka-2026 (4).xlsx" --write
```

Název souboru je příklad; použít právě dodaný zápis. Při prvním spuštění se automaticky vytvoří prostředí .cache/zizkova-python a nainstalují dvě připnuté lokální závislosti: openpyxl pro Excel a PyYAML pro Markdown. Web žádnou novou závislost nepotřebuje. Další spuštění prostředí využívají znovu.

Skript:

- ověří úplné dráhy, součty hráčů/dvojic, datum a označení MČR;
- vynechá neúplné a pouze přihlášené dvojice, místo aby chybějící údaje považoval za nuly;
- aktualizuje všech deset listů přehledu, celkové i úplné kategoriální pořadí a samostatnou kvalifikaci;
- upraví počty, první trojici a odkazy v existujícím článku; ruční text mimo označené bloky zůstává zachovaný;
- uloží originál a přehled pod novými názvy s datem a otiskem zdroje, předchozí stažené soubory zachová;
- před přepsáním uloží zálohy změněných souborů a stručný report do .cache/zizkova-updates, přidá krátký záznam do docs/tasks.md;
- při opakovaném dodání stejného zápisu nic nemění.

Výstupní přehled je standardně Downloads/Prehledove_poradi_Zizkovka_2026.xlsx. Jiný cíl lze zadat přes `--overview "vysledky.xlsx"`; pokud dosud neexistuje, šablona i známé kategorie se načtou z posledního zveřejněného přehledu v repozitáři.

Hodnota MČR `nereg` znamená stejně jako `Ne` vynechání z kvalifikace; původní zápis se nemění. Do kvalifikace patří pouze dvojice s `Ano` u obou hráčů.

## Nová jména a opravy

Kategorie jednotlivců se přebírají z dosavadního přehledu. Pořadí slov a velikost písmen nehrají roli. U skutečně neznámých jmen skript vypíše všechny chybějící kategorie a zastaví se. Je nutné je výslovně doplnit, například:

```sh
npm run zizkova:update -- "novy-zapis.xlsx" --write --man "Petr Nový" --woman "Jana Nová"
```

Volby lze opakovat; nová jména pak už zná aktualizovaný přehled. Neodhadovat kategorii jen podle koncovky příjmení. Jména a jejich pořadí na webu zůstávají přesně podle zápisu.

Ztráta dříve dokončené dvojice aktualizaci zastaví. Pokud pořadatel výslovně potvrzuje odstranění startu, lze použít `--allow-removals`. Nesouhlasící nebo chybějící součty vyžadují opravu/přepočet a nové uložení původního Excelu; skript nepřepočítává vzorce místo Excelu a nepřepisuje originál.

## Úsporný postup pro další dávku

1. Spustit příkaz s dodaným zdrojem. U nových jmen doplnit potvrzené kategorie; krátce přečíst přidané/změněné/odstraněné starty v reportu.
2. Provést `--write`. Součty, uložený Excel a skutečná obsahová schémata webu se zkontrolují přímo při přípravě. Nezakládat pro každou dávku nový úkol ani rozsáhlý protokol; stručný záznam doplní skript.
3. Pokud uživatel požaduje zveřejnění, zkontrolovat rozsah změn a publikovat běžným GitHub/Pages postupem. Zachovat jiné rozpracované změny, zejména nesouvisející části docs/tasks.md. Příkaz sám neprovádí commit, push ani nasazení.
4. Nechat proběhnout existující CI a po nasazení krátce ověřit počet dvojic a nové hráče na veřejné stránce. U čistě obsahové dávky neopakovat místní plný build, několik viewportů, screenshoty a rozsáhlé browser testy; jsou potřeba až při změně komponent nebo konkrétní zjištěné závadě.

Skript je záměrně omezený na schválenou šablonu ročníku 2026. U ukončeného turnaje zachovává konečný stav, skrytý archiv zápisů a jediný viditelný aktuální přehled. Aktualizuje také počet různých účastníků v závěrečném článku pomocí existujících ověřených identit; opravená jména vyžadují stejné výslovné --man/--woman jako ostatní neznámá jména. Při změně první trojice nebo jejích individuálních výkonů se zápis zastaví kvůli redakční kontrole závěrečného textu. Generované části článku a ročníku jsou ohraničené komentáři zizkova-results:start/end; poznámky, které mají přežít příští aktualizaci, psát mimo ně.

Základní kontrola samotného nástroje při jeho změně:

```sh
.cache/zizkova-python/bin/python scripts/test-zizkova-update.py
```

Tři cílené kontroly používají již zveřejněné zápisy: opakované spuštění bez změn, přechod 46→48 dvojic a odmítnutí ztráty startů/chybných součtů/neznámých kategorií. Nepouštět je znovu kvůli každým dvěma výsledkům.

Doplňková cílená kontrola při změně interpretace MČR: `.cache/zizkova-python/bin/python scripts/test-zizkova-update.py ImportTests.test_nereg_excludes_qualification_and_unknown_flags_fail`. Ověřuje Ano/Ano, nereg u jednoho i obou hráčů, velikost písmen a odmítnutí neznámé hodnoty.

Závěrečný report neregistrovaných používá pouze výslovné `nereg` / `nereg.` ve sloupci `reg.č.`. Skript toto označení přebírá u dokončených startů do existujícího souboru ověřených identit; příznaky MČR zůstávají samostatné. Do pořadí neregistrovaných dvojic patří dvojice se dvěma takto označenými hráči, mezi jednotlivce každý jejich start.
