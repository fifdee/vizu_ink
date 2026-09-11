# Vizu: pozycjonowanie, SEO i wejście do produktu

Stan analizy: 11 września 2026. Strona pozostaje po angielsku, zgodnie z dotychczasowym interfejsem i międzynarodową grupą sprzedawców Etsy.

## Decyzja

Główny przekaz: **od pliku cyfrowego do sprawdzonego szkicu oferty Etsy**. Mockupy są częścią tego procesu oraz samodzielnym narzędziem pozyskiwania użytkowników. Obietnica dotyczy przygotowania ofert: nie automatycznej realizacji zamówień, wzrostu sprzedaży, gwarancji pozycji w Etsy ani automatycznej publikacji.

Obecny produkt obsługuje digital downloads. Strona nie reklamuje nieistniejącego importu całego sklepu, obsługi produktów fizycznych, analityki sprzedaży, automatycznych cen ani masowego publikowania.

## Konkurencja

| Narzędzie | Co eksponuje w oficjalnych materiałach | Wniosek dla Vizu |
|---|---|---|
| [Vela](https://getvela.com/help/post/ai-tools) | AI w edytorze zbiorczym, profile AI i porównywanie propozycji z oryginałem. [Import CSV](https://getvela.com/help/post/csv) służy także tworzeniu ofert. | Nie przedstawiać samego pisania tytułów jako unikalnej funkcji. Pokazać kompletny proces od pliku i mockupów. |
| [Listadum](https://www.listadum.com/features) | Zarządzanie ofertami, oceny SEO, wykrywanie problemów i edycja wspierana przez AI. | Vizu powinno jasno wskazywać, że obecnie przygotowuje nowe szkice, a nie zastępuje panel analityczny całego sklepu. |
| [Alura](https://help.alura.io/en/articles/5397025-getting-started-with-listing-helper) | Listing Helper rekomenduje poprawki ofert według praktyk opisanych przez Etsy. | Sugerowane treści powinny być edytowalne; nie dodawać pozornego wyniku „SEO 100/100” bez wiarygodnej metodologii. |
| [EverBee](https://www.everbee.io/) | Badanie produktów, słów kluczowych i trendów. | To sąsiadujący etap pracy. W obecnym produkcie nie obiecywać danych o popycie ani estymacji konkurencyjnej sprzedaży. |
| [Printify](https://printify.com/sell-on-etsy-drop-shipping/) | Projektowanie produktów POD, mockupy i integracja z Etsy. | Komunikować rzeczywistą specjalizację Vizu: pliki cyfrowe i oferty digital downloads. |

To przegląd publicznych deklaracji funkcji, nie płatny test wszystkich narzędzi ani pełny audyt ich możliwości. Nie użyto niezweryfikowanych danych o ruchu, konwersji ani wolumenie słów kluczowych.

## Co zostało zmienione

- Publiczna strona główna opisuje cztery etapy pracy i zawiera pytania o konto, publikację, pliki i AI. Jej treść jest obecna w HTML zwracanym przez serwer; nie wymaga wykonania JavaScriptu.
- Ten sam moduł treści zasila HTML generowany podczas builda i widok aplikacji. Nie ma osobnej, rozjeżdżającej się wersji dla botów.
- Edytory i renderer są ładowane po wejściu do danej funkcji. Publiczna strona nie pobiera od razu silnika mockupów.
- Title, description, Open Graph, Twitter i podstawowy SoftwareApplication JSON-LD opisują aktualny produkt. Nie dodano fikcyjnych ocen, cen ani rekomendacji.
- Canonical i sitemap wskazują vizu.ink; sitemap zawiera stronę główną i bibliotekę szablonów. Strony szablonów zachowują publiczne adresy `/templates/.../`.
- Nieistniejące ścieżki zwracają HTTP 404 zamiast kopii strony głównej z HTTP 200. Robots wskazuje publiczną mapę i wyłącza API oraz administrację.
- Trasy robocze, logowanie i cennik pod fragmentem URL nie są traktowane jak osobne strony docelowe SEO. Ich widok ustawia noindex; główna treść marketingowa jest pod `/`.
- Gość ma publiczny nagłówek, dostęp do cennika, szablonów i próbnego generatora. Zapis ofert i połączenie Etsy wymagają konta. Free obejmuje 10 udanych generacji AI miesięcznie i ręczną edycję; płatne plany nie mają tego limitu Free. Nie pokazujemy gościowi pustego panelu sprzedawcy.
- Po zalogowaniu: Etsy workspace → design tools → account. Menu mobilne jest dialogiem z obsługą klawiatury. Lista szkiców pokazuje rzeczywisty stan połączenia sklepu.

Google zaleca czytelne linki, właściwe statusy HTTP i rozważenie renderowania wstępnego dla aplikacji JS: [JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics). Fragmenty `#...` nie powinny stanowić kanonicznych adresów stron: [canonical](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).

## Kierunki treści i pomiaru

Priorytet intencji, bez przypisywania im nieznanych wolumenów:

1. `Etsy listing tool for digital downloads` — strona główna, aktualna funkcjonalność i CTA utworzenia konta.
2. `create Etsy digital download listing` — przyszły rzeczowy poradnik z rzeczywistymi ekranami, obsługą plików, ograniczeniami i listą kontroli przed wysłaniem.
3. `Etsy listing mockups`, `mockup templates for Etsy sellers` — istniejąca biblioteka i opisy użytecznych szablonów.
4. `AI Etsy listing description` — poradnik pokazujący dane wejściowe, wynik i konieczność weryfikacji; bez obietnic gwarantowanego rankingu.

Nie tworzyć dziesiątek cienkich stron o tej samej treści. Kolejne publiczne materiały powinny mieć własne ścieżki URL, canonical i rzeczywistą wartość dla sprzedawcy.

Po wdrożeniu należy zgłosić `https://vizu.ink/sitemap.xml` w Google Search Console i kontrolować indeksację strony głównej oraz szablonów. Dostęp do Search Console i historyczne wyniki wyszukiwania nie były dostępne w tej sesji, więc dokument nie przedstawia fikcyjnych wyników audytu ruchu.

Mierzyć przejścia: wejście → próba mockupów / rejestracja → pierwszy szkic → połączenie Etsy → poprawnie wysłany szkic. To plan pomiaru, nie deklaracja wdrożenia dodatkowego śledzenia użytkowników. Nie dodano nowych skryptów analitycznych ani marketingowych.
