# Vizu — frontend

Wymagany Node.js 20+ i npm. Aplikacja korzysta z JavaScript, Vite, Tailwind CSS i Three.js.

## Instalacja i uruchomienie

Z katalogu `frontend`:

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Ustaw `VITE_API_URL` w `.env.local`, np. `http://localhost:8000/api`. Vite działa na `http://localhost:5173`.

## Weryfikacja

```bash
npm test
npm run build
```

Testy korzystają z wbudowanego `node:test`. Obejmują geometrię, maski i luminancję, ładowanie obrazów, obsługę sesji oraz uploady. Moduły API są uruchamiane w izolowanym kontekście VM z atrapami sieci; testy nie wywołują zewnętrznych usług. Flaga `--experimental-vm-modules` w skrypcie testowym umożliwia izolację modułów ES.

## Produkcja

```bash
npm run build
npm start
```

Build trafia do `dist/`. `server.js` serwuje pliki i przekazuje ścieżki `/api`, `/templates`, `/sitemap.xml` i `/robots.txt` do backendu. Adres backendu ustala kolejno z `BACKEND_URL`, `VITE_API_URL` lub wartości `http://localhost:8000`. Port serwera określa `PORT` (domyślnie 3000).

`npm run preview` służy do lokalnego podglądu buildu Vite. Publiczne zasoby aplikacji znajdują się w `public/images/`; nie przechowujemy tam nieużywanych bibliotek ani modeli.

## Struktura

- `src/components/` — komponenty interfejsu i edytor masek.
- `src/services/` — API, renderowanie, sesja, subskrypcje i historia w IndexedDB.
- `src/utils/` — wspólna geometria, obrazy oraz komunikaty interfejsu.
- `src/styles/` — style Tailwind.
- `tests/` — testy regresji.

## Oferty Etsy

Zalogowany użytkownik rozpoczyna pracę w `#listings`. Kreator `#listings/<uuid>` prowadzi przez pliki, mockupy, dane AI i przegląd. Połączenie sklepu jest w `#shops`. [Konfiguracja backendu Etsy](../docs/etsy-integration.md). Testy DOM kreatora używają jsdom; nie wywołują rzeczywistego Etsy ani Gemini.
