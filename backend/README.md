# Vizu — backend

Wymagany Python 3.11+. Backend korzysta z Django i Django REST Framework. Lokalnie można używać SQLite lub PostgreSQL.

## Instalacja i uruchomienie

Z katalogu `backend`:

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Na Windows środowisko aktywuje `venv\Scripts\activate`. Skonfiguruj `.env`, w szczególności `SECRET_KEY`, `DATABASE_URL` i wymagane integracje. Dla SQLite można użyć `DATABASE_URL=sqlite:///db.sqlite3`.

```bash
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Dla sugestii AI i wysyłania ofert uruchom w drugim terminalu `python manage.py commerce_worker`. Produkcyjny `python serve.py` uruchamia HTTP i worker razem. [Konfiguracja integracji Etsy](../docs/etsy-integration.md).

Backend działa na `http://localhost:8000`. Szczegółowe ustawienia R2, AI, Stripe i poczty są w `mockup_generator/settings.py`.

## Weryfikacja

```bash
python manage.py check
python manage.py test
```

Testy obejmują serializatory szablonów, ulubione, uprawnienia do zgłoszeń, routing logowania oraz generowanie obrazów z atrapami usług zewnętrznych. Django tworzy osobną bazę testową. Aby użyć SQLite w pamięci na Linux/macOS:

```bash
DEBUG=True DATABASE_URL=sqlite:///:memory: python manage.py test
```

## Pliki statyczne i wdrożenie

```bash
python manage.py collectstatic --noinput
```

Polecenie odtwarza `staticfiles/` z zasobów zainstalowanych aplikacji Django oraz opcjonalnego katalogu `static/`. Wynik jest ignorowany przez Git. Dockerfile i `nixpacks.toml` wykonują ten krok podczas budowania; konfiguracja Railway wykonuje migracje przez preDeployCommand przed startem usługi.

## Główne endpointy

- `GET /api/health/` — stan usługi.
- `POST /api/auth/login/`, `POST /api/auth/registration/`, `GET /api/auth/user/` — logowanie, rejestracja i profil przez `dj-rest-auth`.
- `POST /api/auth/token/refresh/` — odświeżenie JWT.
- `/api/mockups/`, `/api/my-mockups/`, `/api/admin/mockups/` — publiczne, własne i administracyjne szablony.
- `/api/commerce/etsy/`, `/api/commerce/listings/` — połączenie Etsy, projekty ofert, prywatne pliki i zadania AI/wysyłania.
- `/api/generated/` — zapisane generowania użytkownika.
- `/api/subscriptions/` — plany, status i obsługa subskrypcji.
- `/templates/`, `/templates/<slug>/`, `/sitemap.xml`, `/robots.txt` — strony i zasoby SEO.

Pełny routing jest w `mockup_generator/urls.py` i plikach `urls.py` aplikacji.

## Narzędzia administracyjne

`python manage.py generate_template --help` opisuje automatyczne tworzenie szablonów. Wymaga danych administratora i skonfigurowanych usług AI/R2.

Skrypty `approve_admin_templates.py` i `fix_cors.py` służą do ręcznych operacji administracyjnych; nie są częścią startu aplikacji.
