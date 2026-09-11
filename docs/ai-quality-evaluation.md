# Test jakości sugestii Etsy — 11 września 2026

Model: `gemini-3.1-flash-lite`, minimal thinking. Wykonano 12 rzeczywistych wywołań Gemini: cztery przypadki w trzech seriach (bazowa, poprawki, końcowa). Nie publikowano ani nie tworzono ofert Etsy. Wszystkie grafiki i uproszczone mockupy są oryginalnymi, deterministycznymi materiałami testowymi.

**Aktualizacja:** obowiązkowe nazwy plików zostały następnie zastąpione podsumowaniem formatów, liczby i znanych wymiarów. Zobacz [test niezależności od nazw plików](ai-filename-evaluation.md).

## Zakres i ograniczenia

Wywołano produkcyjną funkcję `generate_suggestions`: przygotowanie obrazów, prompt, JSON Schema, normalizację i walidację pól. Test używa dwóch kontrolowanych kategorii testowych oraz pustych definicji atrybutów, bez odczytu Etsy. Nie weryfikuje trafności wyboru spośród całej taksonomii, obowiązkowych atrybutów konkretnej kategorii, publikacji, kolejki produkcyjnej ani opóźnień sieci użytkownika. Kontrola limitu i kolejki jest objęta oddzielnymi testami backendu.

## Wyniki końcowej serii

| Przypadek | Czas całej funkcji | Tokeny wejścia | Tokeny wyjścia i myślenia | Szacowany koszt API |
|---|---:|---:|---:|---:|
| botanical | 2.611 s | 2823 | 453 | $0.001385 |
| space | 2.876 s | 2817 | 524 | $0.001490 |
| typography | 2.614 s | 2823 | 467 | $0.001406 |
| unknown_bundle | 2.453 s | 2816 | 467 | $0.001404 |

Średnio **2.639 s** i **$0.001422 / generację**, czyli **$0.1422 / 100 generacji**. Obliczenie z rzeczywistych liczników użycia i standardowych stawek $0,25/M wejścia oraz $1,50/M wyjścia: [cennik Google](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite). Nie jest to pomiar rachunku ani średnia całej produkcji; nie obejmuje hostingu, podatków i wcześniejszych serii testu.

## Ocena jakości

- **Botanika:** poprawnie rozpoznane trzy łodygi, owalne zielone liście, neutralne tło; trafny tytuł i opis zdjęcia w ramce.
- **Kosmos:** rozpoznany żółty półksiężyc, planeta z pierścieniem, krzyżykowe gwiazdy i granatowe tło; poprawnie zachowane wymiary PNG.
- **Typografia na koszulce:** dokładnie odczytany napis „SLOW DAYS GOOD COFFEE”; opis jasno wyklucza sprzedaż fizycznej koszulki.
- **Nieznana zawartość ZIP:** rozpoznany wygląd podglądu, wskazany rzeczywisty plik ZIP i niepotwierdzona zawartość; nie dopisano liczby plików, DPI ani formatów wewnątrz archiwum.
- Wszystkie cztery wyniki przeszły walidację pól; tytuły mają do 140 znaków, po 13 tagów do 20 znaków i opis alternatywny właściwego zdjęcia.

W serii bazowej model pomijał niektóre nazwy plików, sugerował `is_supply=true` bez potwierdzenia i raz sugerował, że nieznany ZIP zawiera grafikę z podglądu. Dodano manifest faktycznych plików oraz formaty wynikające z uploadu, pozostawiono `is_supply` jako fakt potwierdzany przez sprzedawcę, doprecyzowano prompt ZIP/PDF oraz powiązano identyfikatory zdjęć w schemacie odpowiedzi.

Ocena: użyteczny punkt wyjścia do oferty po tych poprawkach, nadal wymagający przeglądu. Tagi bywają ogólne (np. „boho”, „nursery”), kategoria może wymagać korekty, a cena pozostaje estymacją bez danych rynkowych. Model nie analizuje zawartości archiwum; sprzedawca musi uzupełnić tę wiedzę. Cztery przypadki nie dowodzą stałego czasu poniżej 5 s.

Pełne końcowe odpowiedzi i liczniki są w [ai-evaluation-results.json](ai-evaluation-results.json).

## Darmowy limit

Free: 10 **udanych** generacji na miesiąc kalendarzowy UTC. Zadanie rezerwuje miejsce przed rozpoczęciem; błąd je zwalnia. Zużycie pozostaje po usunięciu szkicu. Płatne plany nie podlegają temu limitowi Free; nadal obowiązuje ograniczenie częstotliwości żądań. Rejestr użycia przechowuje model, czas i liczniki tokenów udanych wyników. Nie jest pełnym rejestrem kosztów dostawcy: błędne lub przerwane wywołania także mogą być płatne.

## Powtórzenie testu

Z katalogu głównego projektu, z kluczem `VIZU_GOOGLE_API_KEY` w lokalnym, ignorowanym przez Git pliku `backend/.env`:

```sh
python backend/manage.py evaluate_listing_ai --output output/ai-evaluation
```

Opcja `--fixtures-only` tworzy grafiki bez wywoływania API. Komenda nie zapisuje rekordów w bazie i nie korzysta z danych klientów.
