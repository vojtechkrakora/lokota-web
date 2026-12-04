# Dokončení SEO opravy

T-53/T-54, 4. 12. 2026. Hlavní adresa je **https://ikuzelky.cz/**. Změny aplikace se projeví až po publikaci přes stávající GitHub/Cloudflare Pages workflow. Tento dokument není potvrzení nasazení ani provedených změn účtu.

## Cloudflare Pages

V projektu **lokota-web** ponechte produkční větev **main**, stávající build a výstup dist. Produkční canonical je nyní přímo v konfiguraci projektu, takže chybějící či stará proměnná SITE_ORIGIN už nepřesměruje metadata na pages.dev. Pro pořádek nastavte Production SITE_ORIGIN na **https://ikuzelky.cz**; Preview ji nepotřebuje. Nezadávejte hash jednotlivého deploymentu.

Po nasazení zkontrolujte domovskou stránku, článek, sitemap a robots.txt. Na klubové doméně nesmí být plošný X-Robots-Tag: noindex ani HTML noindex; canonical a og:url musí používat přesnou klubovou URL. Sitemap má obsahovat všechny veřejné HTML stránky kromě 404. Na stabilní i hashované pages.dev adrese má zůstat HTTP noindex. Náhledy větví navíc obsahují HTML noindex a nemají položky v sitemap. Robots dovoluje procházení i na náhledech, aby vyhledávač přečetl noindex.

Cloudflare může doplňovat robots.txt vlastními pravidly. Po nasazení ověřte, že běžný Googlebot není blokovaný, původní obecné Disallow: / zmizelo a produkční odkaz na sitemap zůstává. Zákazy trénovacích robotů lze zachovat. Pokud se stále vrací stará odpověď, nejdříve prověřte deployment a cache/Transform Rules; nepřidávejte konfliktní plošné pravidlo pro odstranění všech robots hlaviček, které by odstranilo ochranu náhledů.

## Oprava www a přesměrování

CLI Wrangler v tomto pracovním prostředí není přihlášené; úpravy účtu dosud nebyly provedeny. Při kontrole vracely A/AAAA dotazy pro www SERVFAIL a CNAME ukazoval na nefunkční noproxy_5f0726185f46b.ikuzelky.cz. Před editací ověřte aktuální záznamy v účtu. Zachovejte MX, TXT, e-mailové a ostatní nesouvisející záznamy.

1. V zóně **ikuzelky.cz → DNS → Records** opravte existující záznam www (nevytvářejte duplicitní záznam stejného jména): **CNAME**, Name **www**, Target **ikuzelky.cz**, Proxy status **Proxied**, TTL **Auto**. Tím bude www zpracovávat Cloudflare; následující pravidlo ho přesměruje před přístupem k Pages. Zkontrolujte aktivní Universal SSL certifikát pokrývající www.
2. V **Rules → Redirect Rules → Create rule → Single Redirect** nastavte název **WWW na hlavní klubovou doménu**, vlastní podmínku `(http.host eq "www.ikuzelky.cz")`, dynamický cíl `concat("https://ikuzelky.cz", http.request.uri.path)`, stav **301** a **Preserve query string: Enabled**. Zkontrolujte pořadí ostatních pravidel a uložte/nasaďte. Podmínka míří pouze na www, takže nepřesměrovává hlavní doménu sama na sebe. Pro tento postup není nutné přidávat www jako druhou Pages custom domain.
3. Ověřte HTTP i HTTPS varianty: například www adresa s cestou `/zizkova-200/archiv/` a query `?seo=kontrola` musí skončit na stejné cestě a query pod https://ikuzelky.cz, bez smyčky. Počítejte s propagací DNS a případným předchozím HTTP→HTTPS pravidlem; finální odpověď má být 200.

Doménové přesměrování nelze přidat do Pages _redirects: tento formát zdrojovou doménu nepodporuje. Nevytvářejte kvůli tomu nový Worker. Staré konkrétní adresy přesměrujte až podle jejich skutečného obsahu a důkazů ze Search Console či odkazů, ne plošně na úvod.

## Google Search Console

Provedení vyžaduje přihlášení vlastníka nebo oprávněného uživatele; projekt nemá připojený Search Console účet ani token. Tajné údaje neposílejte do chatu ani do Gitu.

1. Otevřete [Search Console](https://search.google.com/search-console/) a vyberte existující službu ikuzelky.cz. Pokud neexistuje, přidejte doménovou službu **ikuzelky.cz** a dokončete ověření DNS TXT hodnotou vygenerovanou Googlem; žádnou hodnotu nevymýšlejte.
2. Teprve po ověřeném nasazení opravy otevřete **Soubory Sitemap** a odešlete **https://ikuzelky.cz/sitemap.xml**. Zkontrolujte úspěšné načtení.
3. V **Kontrole URL** zkontrolujte https://ikuzelky.cz/ a jeden aktuální článek. Spusťte **Test živé adresy URL**, ověřte povolené procházení/indexaci a správný uživatelem deklarovaný canonical, potom **Požádat o indexování**. Googlem zvolený canonical se může aktualizovat až po novém procházení.
4. V přehledu **Indexování stránek** sledujte důvody noindex, blokování robots, alternativní canonical, chyby serveru a 404. U opravené skupiny použijte ověření opravy, pokud je dostupné. Z reálných starých URL připravte cílená přesměrování na odpovídající obsah.
5. V **Výkonu** sledujte dotazy kuželky tábor / kuzelky tabor / ikuzelky a jejich zobrazení/kliknutí. Změny nejsou okamžité; Google uvádí dny až týdny a nezaručuje přijetí ani pozici.

Ve spravovaných klubových profilech (například Google Business Profile a Firmy.cz) sjednoťte web na https://ikuzelky.cz/. Úpravy cizích profilů vyžadují oprávněný účet. Kontaktní údaje webu zůstávají do ověření beze změny; strukturovaná data obsahují pouze známé jméno klubu, vlastní logo, URL a skutečné údaje článků.

## Ověření ze skriptů

Použijte připnutý Node a běžné příkazy `npm run verify`, `npm run build` a `npm run test:editorial`. Lokální build záměrně zůstává noindex. Produkční kontext je CF_PAGES=1, CF_PAGES_BRANCH=main a čerstvá live sportovní příprava z běžného buildu. Výstupní kontrola odmítne chybný canonical, rozporná robots pravidla, neúplnou sitemap či chybějící strukturované údaje domovské stránky/článků.

Ověřená dokumentace: [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/), [omezení redirects](https://developers.cloudflare.com/pages/configuration/redirects/), [Single Redirect](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/create-dashboard/), [Google: nová indexace](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).
