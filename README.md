# Vizu — automatyzacja e-commerce

Portal do przygotowania cyfrowych produktów i ofert Etsy. Kreator łączy prywatne pliki do pobrania, generowanie mockupów, sugestie AI i utworzenie kompletnego szkicu w połączonym sklepie. Edytor szablonów i samodzielny generator zachowują warstwy, maski, transformacje, eksport i historię obrazów.

## Architektura

- **Frontend:** JavaScript, Vite, Tailwind CSS, Canvas i Three.js. Serwer Express obsługuje build produkcyjny oraz przekazuje żądania API i stron SEO do backendu.
- **Backend:** Django i Django REST Framework. Aplikacje `authentication`, `mockups`, `generated`, `common`, `subscriptions` i `commerce` odpowiadają za profile, szablony, zapisane generowania, zgłoszenia, subskrypcje oraz projekty ofert i połączenia Etsy.
- **Logowanie:** `dj-rest-auth`, `django-allauth` i JWT; konfiguracja w `backend/mockup_generator/settings.py`.
- **Dane:** PostgreSQL lub SQLite lokalnie; obrazy szablonów w Cloudflare R2. Szablony korzystają z podpisanych adresów uploadu; pliki sprzedawane w Etsy mają osobny prywatny storage i dostęp po uwierzytelnieniu.
- **Integracje:** Gemini, Runware i Fal do przetwarzania obrazów, Stripe do płatności oraz AWS SES do poczty.

Aktualne wersje zależności znajdują się w [requirements.txt](backend/requirements.txt), [package.json](frontend/package.json) i [package-lock.json](frontend/package-lock.json).

## Uruchomienie

- [Instalacja, konfiguracja i testy backendu](backend/README.md)
- [Konfiguracja Etsy, prywatnego storage i kolejki ofert](docs/etsy-integration.md)
- [Instalacja, build i testy frontendu](frontend/README.md)

Backend działa domyślnie na porcie 8000, a Vite na 5173. Przykładowe zmienne środowiskowe znajdują się w `backend/.env.example` i `frontend/.env.example`; ustawienia integracji odczytuje `backend/mockup_generator/settings.py`.

Plik `docker-compose.yml` opisuje lokalne usługi PostgreSQL, backendu i frontendu. Pliki Dockerfile, Procfile i konfiguracje Railway/Nixpacks znajdują się w katalogach obu aplikacji.

## Mapa kodu

| Obszar | Lokalizacja |
| --- | --- |
| Routing przeglądarki | `frontend/src/App.js` |
| Oferty Etsy, połączenie sklepu i kreator | `frontend/src/components/commerce/`, `backend/apps/commerce/` |
| Generator i eksport | `frontend/src/components/generator/MockupGenerator.js` |
| Edycja szablonów | `frontend/src/components/admin/` |
| Edytor masek | `frontend/src/components/editor/MaskEditor/` |
| Renderowanie i transformacje | `frontend/src/services/mockupRenderer.js`, `transformEngine.js`, `renderingUtils.js` |
| Wspólna geometria i ładowanie obrazów | `frontend/src/utils/geometry.js`, `images.js` |
| Klient API, sesja i uploady | `frontend/src/services/api.js`, `auth.js`, `authStorage.js`, `mockupApi.js` |
| Historia obrazów | `frontend/src/services/GenerationHistoryService.js` |
| Główny routing API i stron SEO | `backend/mockup_generator/urls.py` |
| Modele, serializatory i generowanie szablonów | `backend/apps/mockups/` |
| Obsługa R2 | `backend/apps/common/utils/r2.py` |

Konfiguracje masek i transformacji są przechowywane w `MockupLayer.config_json`. Strukturę danych definiują modele i serializatory backendu; nie należy utrzymywać osobnych kopii ich implementacji w dokumentacji.

## Wdrożenie i pliki generowane

Backend odtwarza `staticfiles/` poleceniem `python manage.py collectstatic --noinput` podczas budowania obrazu Docker lub fazy build Nixpacks. Railway uruchamia migracje przez preDeployCommand przed startem usługi. Wyników `collectstatic`, `frontend/dist/`, zależności, lokalnych baz danych i plików `.env` nie zapisujemy w repozytorium.

Automatyczne tworzenie szablonów obsługuje polecenie Django `python manage.py generate_template`. Wymaga skonfigurowanych integracji i danych administratora `GENERATOR_ADMIN_EMAIL` oraz `GENERATOR_ADMIN_PASSWORD`; może wykonywać płatne wywołania API.

Istniejąca usługa cron Railway `generator_script` korzysta z `generator_script/main.py`. Ten punkt startowy przekazuje wykonanie do wspólnego polecenia Django, zachowując domyślną liczbę 5 szablonów oraz opcje `--count` i `--dry-run`.

## Licencja

MIT License.

## Autor

Mockup Generator Team
