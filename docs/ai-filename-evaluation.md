# Nazwy plików a sugestie AI — 11 września 2026

Usunięto oryginalne nazwy wszystkich plików (download, reference i listing photo) z danych przekazywanych do modelu. Nazwy nie wpływają również na ranking kandydatów kategorii Etsy. AI otrzymuje obraz, neutralny identyfikator zdjęcia, techniczne metadane plików oraz notatki i słowa kluczowe podane przez sprzedawcę.

Opis zawiera teraz podsumowanie, np. `1 × PNG (1024 × 1024 px)`, zamiast nazwy pliku. Wymiary dodajemy tylko wtedy, gdy są dostępne w metadanych. Samo rozszerzenie/typ pliku nie oznacza żadnej licencji, DPI ani zawartości ZIP. Oryginalne nazwy pozostają na liście załączników i w plikach przekazywanych do Etsy.

## Test rzeczywistego modelu

Trzy wywołania `gemini-3.1-flash-lite` na tej samej grafice botanicznej i tym samym mockupie, z nazwami wszystkich załączników ustawionymi kolejno na:

1. `botanical.png`
2. `6e2af714_random_773.png`
3. `commercial_license_300dpi_wedding_svg.png`

We wszystkich trzech wynikach tytuły i opisy dotyczą roślinnej grafiki PNG. Żaden nie zawiera oryginalnej nazwy, obietnicy SVG, 300 DPI ani licencji komercyjnej. Każdy zawiera podsumowanie `1 × PNG (1024 × 1024 px)` i właściwy opis zdjęcia. Różnice stylistyczne pomiędzy odpowiedziami są naturalną zmiennością modelu, nie dowodem wpływu nazw: oddzielny test jednostkowy potwierdza identyczne tekstowe wejście modelu po zmianach nazw.

Pełne odpowiedzi: [ai-filename-evaluation-results.json](ai-filename-evaluation-results.json). Są to rzeczywiste wywołania Gemini z kontrolowaną taksonomią testową, bez publikowania ofert Etsy.

Powtórzenie: `python backend/manage.py evaluate_listing_ai --filename-variants --output output/ai-filename-evaluation`.

Dotychczasowych opisów sprzedawców nie zmieniamy automatycznie; nowa zasada obowiązuje przy kolejnej generacji sugestii.
