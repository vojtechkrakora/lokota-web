---
name: zizkova-200-update
description: Aktualizuje průběžné výsledky Žižkovy 200 pro rok 2026 z dodaného XLSX do přehledového Excelu, webových kategorií, kvalifikace a článku. Použij při dodání Zapis-zizkovka-2026*.xlsx nebo žádosti přidat dvojice do tohoto turnaje, i když uživatel přiloží jen soubor. Historické ročníky a přehledové sešity bez listu ZÁPIS sem nepatří.
---

# Žižkova 200 – průběžné výsledky

Pracuj v existujícím projektu /Users/vk/git/lokota-web. Převod zajišťuje hotový příkaz; znovu nevytvářej převodní kód ani nečti staré jednorázové skripty v .cache. Podrobnosti čti v [projektovém návodu](/Users/vk/git/lokota-web/docs/zizkova-200-update.md) pouze při chybě nebo neobvyklém zadání.

## Běžná dávka

- Dodaný zápis v kontextu aktualizace turnaje použij jako vstup. Zkontroluj stručný stav Gitu, dostupnost souboru a použij Node z .nvmrc. Pro požadovanou aktualizaci spusť rovnou:

```sh
npm run zizkova:update -- "<absolutní cesta k dodanému XLSX>" --write
```

- Skript aktualizuje přehled, úplná pořadí kategorií, samostatnou kvalifikaci, zdrojové soubory a první trojici/počty v článku. Sám ověřuje součty a obsahová schémata, zálohuje výstupy a zapisuje krátkou evidenci. Přečti stručný JSON report, nikoliv celé výsledkové soubory.
- Při „Beze změn“ skonči bez nového commitu, přepisování souborů nebo dalších testů.
- Neznámé kategorie vyřeš podle ověřených údajů; pokud chybějí, polož jeden společný dotaz na vypsaná jména. Příkaz zopakuj s výslovnými --man/--woman. Neodhaduj kategorii podle příjmení. Neúplné dvojice nech vynechané podle reportu. --allow-removals použij jen pro uživatelem potvrzené odstranění startů.
- Při chybě součtů nebo formátu nezveřejňuj částečný výsledek; stručně vypiš konkrétní problém ze skriptu. Nespouštěj stále stejný chybný vstup bez jeho opravy.

## Zveřejnění a úsporné ověření

Pokud zveřejnění zahrnuje aktuální zadání nebo dosavadní autorizace v konverzaci, pokračuj commitem/pushem přes existující GitHub/Cloudflare Pages. Nežádej znovu o již udělené oprávnění. Samotná dostupnost skillu nezakládá nové oprávnění publikovat jiné změny.

Zkontroluj a zahrň jen související schválené změny; zachovej jiné rozpracované soubory i nesouvisející části docs/tasks.md. Nepoužívej git add . nad rozpracovaným projektem. Po úspěchu běžné CI/Pages ověř jedním krátkým veřejným načtením aktuální počet a nové dvojice v úplných kategoriích; kvalifikace se řídí příznaky Ano u obou hráčů, nikoliv samotnou kategorií. HTML parsuj lokálně a vypiš jen stručný výsledek.

U obsahové dávky stačí kontroly vestavěné do příkazu, normální CI a tato krátká kontrola produkce. Neopakuj lokální plný build, testovací sadu nástroje, viewportové matice ani screenshoty, pokud se nemění kód/zobrazení nebo se neobjevila konkrétní závada. Nezakládej pro každou dávku nové požadavky/návrh/úkol; evidenci připravuje skript.

Odpověz krátce: co přibylo, aktuální počet dvojic a odkaz na výsledky/přehled. Rozliš připravenou lokální změnu od skutečně ověřeného nasazení.
