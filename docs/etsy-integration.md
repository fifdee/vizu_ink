# Oferty cyfrowe Etsy w Vizu

Vizu zapisuje projekty ofert w bazie Django. Kreator działa pod `#listings`, a połączenie sklepu pod `#shops`. Generator mockupów pozostaje dostępny osobno i jest również używany w kreatorze.

## Proces sprzedawcy

1. **Product files:** do 5 plików sprzedawanych klientowi, maksymalnie 20 MB każdy. Uwagi produktu pozwalają podać zawartość ZIP/PDF, rozmiary i potwierdzone warunki licencji. Obraz referencyjny służy do analizy i renderowania.
2. **Mockups & photos:** wygenerowanie mockupów z istniejących szablonów albo przesłanie własnych zdjęć. Można użyć obrazu referencyjnego jako zdjęcia, wybrać okładkę i edytować teksty alternatywne. Obecny kreator obsługuje maksymalnie 20 zdjęć.
3. **Listing details:** Gemini analizuje do 2 obrazów referencyjnych (lub plików PNG/JPG produktu, jeśli brak osobnych referencji) oraz 2 zdjęć oferty. Jedno wywołanie modelu proponuje treść, kategorię i podstawowe atrybuty; wartości atrybutów są dopasowywane do dozwolonych identyfikatorów Etsy na serwerze. Proponuje tytuł, opis, tagi, formaty/materiały, cenę w walucie sklepu, kategorię, atrybuty oraz teksty alternatywne. Propozycje są osobno zapisane i automatycznie wprowadzane do formularza. Wszystkie pola można poprawić. Sprzedawca potwierdza autorstwo i czas powstania; AI nie ustala praw do sprzedaży. Język tekstu należy dopasować do języka ofert sklepu.
4. **Review & send:** podgląd danych i plików, potwierdzenie praw i poprawności oferty, następnie utworzenie **szkicu** w Etsy. Vizu wysyła dane, zdjęcia, atrybuty i pliki do pobrania. Publikacja odbywa się później w panelu Etsy. Aplikacja nie wysyła `state=active`.

Obsługiwane są gotowe pliki do natychmiastowego pobrania. Nie ma fizycznej wysyłki, wariantów, personalizacji ani plików wykonywanych na zamówienie. Frontend pakuje pojedynczy SVG do ZIP bez zmiany bajtów oryginału. PNG do mockupów jest osobną kopią. Frontend rozpakowuje obrazy z ZIP do podglądów; oryginalny ZIP jest zachowany. AI widzi te obrazy, ale nie weryfikuje całej zawartości archiwum ani licencji; dodatkowe fakty podaje sprzedawca w uwagach. Limity i formaty plików wynikają z [pomocy Etsy dotyczącej ofert cyfrowych](https://help.etsy.com/hc/en-us/articles/115015628347-How-to-Manage-Your-Digital-Listings).

## Rejestracja aplikacji Etsy

Vizu jest aplikacją dla wielu sprzedawców: zarejestruj **Personal App**, a przed szerszym udostępnieniem uzyskaj **Commercial Access**. Seller App jest przeznaczona wyłącznie dla sklepu właściciela aplikacji. Zakres dopuszczonego testowania zależy od przyznanego dostępu. [Aktualna ścieżka rejestracji i warunki Etsy](https://developers.etsy.com/documentation/).

W [Apps You've Made](https://www.etsy.com/developers/your-apps) dodaj dokładny adres przekierowania backendu, np. `https://api.vizu.ink/api/commerce/etsy/callback/` — domena musi odpowiadać rzeczywistemu wdrożeniu. Można użyć `https://vizu.ink/api/commerce/etsy/callback/`, jeśli frontend przekazuje `/api/` do backendu. Ustaw ten sam adres w `ETSY_REDIRECT_URI`. Końcowy ukośnik ma znaczenie. Ustaw `FRONTEND_URL=https://vizu.ink`.

Połączenie używa OAuth Authorization Code z PKCE S256 i zakresów `shops_r listings_r listings_w`. Stan wygasa po 10 minutach, jest jednorazowy i związany z przeglądarką przez ciasteczko HttpOnly. Mostek `/begin/` ustawia ciasteczko przy nawigacji na domenę API, co nie wymaga cookies stron trzecich w zapytaniach AJAX. [Dokumentacja OAuth Etsy](https://developers.etsy.com/documentation/essentials/authentication/).

## Zmienne backendu

| Zmienna | Znaczenie |
| --- | --- |
| `ETSY_API_KEY` | Keystring aplikacji Etsy; wyłącznie na backendzie. |
| `ETSY_SHARED_SECRET` | Shared secret aplikacji. Żądania Etsy wysyłają `x-api-key: keystring:sharedsecret`. |
| `ETSY_REDIRECT_URI` | Dokładnie zarejestrowany adres HTTPS kończący się `/api/commerce/etsy/callback/`. HTTP dopuszczone tylko przy `DEBUG=True`. |
| `ETSY_TOKEN_ENCRYPTION_KEY` | Stały klucz Fernet do szyfrowania tokenów i weryfikatorów PKCE. |
| `ETSY_PRIVATE_BUCKET_NAME` | Osobny, prywatny bucket R2 dla plików produktów, referencji i zdjęć roboczych. |
| `VIZU_R2_ACCESS_KEY_ID`, `VIZU_R2_SECRET_ACCESS_KEY`, `VIZU_R2_ACCOUNT_ID` | Istniejące poświadczenia R2 z dostępem do nowego prywatnego bucketu. |
| `VIZU_GOOGLE_API_KEY` | Istniejący klucz Gemini używany do sugestii AI. |
| `ETSY_AI_MODEL` | Domyślnie `gemini-3.1-flash-lite`; można ustawić zgodny model obsługujący obrazy i JSON Schema. |
| `FRONTEND_URL` | Docelowy adres aplikacji po zakończeniu połączenia sklepu. |

Format nagłówka aplikacji jest zgodny z [aktualnymi wymaganiami żądań Etsy](https://developers.etsy.com/documentation/essentials/requests/). Tokeny OAuth i klucz aplikacji nigdy nie trafiają do frontendu ani odpowiedzi API Vizu.

Klucz Fernet wygeneruj jednorazowo w bezpiecznym terminalu:

```bash
python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'
```

Zapisz go w sekretach wdrożenia i kopii zapasowej. Nie zmieniaj przy każdym restarcie. Zmiana klucza bez migracji zaszyfrowanych wartości wymaga ponownego połączenia sklepów. Nie zapisuj poświadczeń w repozytorium ani zmiennych `VITE_*`.

Prywatny bucket musi mieć wyłączony publiczny dostęp, adres `r2.dev` i publiczne domeny. Nie może być tym samym bucketem co publiczne szablony `VIZU_R2_BUCKET_NAME`. Kod nie generuje publicznych URL do plików produktu: pobieranie odbywa się przez uwierzytelniony endpoint, który sprawdza właściciela. W lokalnym trybie DEBUG można pominąć bucket; pliki trafią do ignorowanego `backend/private_uploads/`, poza `MEDIA_ROOT`. W produkcji brak prywatnego bucketu blokuje upload.

## Uruchomienie i wdrożenie

Z katalogu `backend`, po ustawieniu zmiennych:

```bash
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
python serve.py
```

`serve.py` uruchamia Gunicorn na `$PORT` (domyślnie 8000). Proces kolejki `commerce_worker` uruchamia tylko wtedy, gdy środowisko usługi zawiera `ETSY_API_KEY`, `ETSY_SHARED_SECRET`, `ETSY_TOKEN_ENCRYPTION_KEY` i `ETSY_PRIVATE_BUCKET_NAME`. Usługi korzystające z tego samego obrazu bez konfiguracji Etsy nie przejmują zadań ofert. Bezpośrednie uruchomienie `commerce_worker` także sprawdza konfigurację Etsy i prywatnego magazynu przed dostępem do kolejki. Docker, Procfile i Railway korzystają z tego samego punktu startu. Gdy któryś proces zakończy się błędem, usługa kończy się z błędem, aby nadzorca wdrożenia mógł ją zrestartować. Railway wykonuje migracje przez `preDeployCommand`, po buildzie i przed uruchomieniem aplikacji. Dla wielu instancji należy użyć PostgreSQL; lokalny SQLite nadaje się do jednej instancji.

### Konkretna konfiguracja dla vizu.ink na Railway

W projekcie Railway **vizu-ink** wybierz środowisko **production**, następnie usługę **backend → Variables** (katalog źródłowy `/backend`, domena `api.vizu.ink`).

```dotenv
ETSY_API_KEY=<Keystring z aplikacji Etsy>
ETSY_SHARED_SECRET=<Shared Secret z aplikacji Etsy>
ETSY_REDIRECT_URI=https://vizu.ink/api/commerce/etsy/callback/
ETSY_TOKEN_ENCRYPTION_KEY=<stały klucz Fernet wygenerowany poleceniem powyżej>
ETSY_PRIVATE_BUCKET_NAME=vizu-private-products
FRONTEND_URL=https://vizu.ink
DEBUG=False
```

`vizu-private-products` to proponowana nazwa — najpierw utwórz taki prywatny bucket w Cloudflare R2 albo podaj rzeczywistą nazwę innego prywatnego bucketu. Istniejące zmienne `VIZU_R2_ACCOUNT_ID`, `VIZU_R2_ACCESS_KEY_ID` i `VIZU_R2_SECRET_ACCESS_KEY` muszą pozwalać backendowi czytać, zapisywać i usuwać obiekty w tym buckecie. Zachowaj dotychczasowy publiczny `VIZU_R2_BUCKET_NAME` dla szablonów. Ustaw `VIZU_GOOGLE_API_KEY`, jeśli jeszcze go nie ma. `ETSY_AI_MODEL` jest opcjonalne i ma wartość domyślną opisaną w tabeli.

W usłudze **frontendu → Variables** ustaw:

```dotenv
VITE_API_URL=/api
BACKEND_URL=https://api.vizu.ink
BACKEND_INTERNAL_URL=http://vizuink.railway.internal:8080
```

`BACKEND_URL` określa publiczny host backendu, bez końcówki `/api`. `BACKEND_INTERNAL_URL` kieruje żądania Express bezpośrednio do backendu w prywatnej sieci Railway, zachowując nagłówek Host `api.vizu.ink` i przekazany protokół HTTPS. Dzięki temu żądania nie przechodzą drugi raz przez Cloudflare. Adres prywatny i port zweryfikowano w ustawieniach usługi backend; przy zmianie nazwy usługi lub portu trzeba je zaktualizować. Nie ustawiaj adresu prywatnego w `VITE_API_URL`, ponieważ przeglądarka nie ma dostępu do sieci Railway. Sekrety Etsy, Gemini i R2 dodaje się wyłącznie do backendu.

W **backend → Settings → Networking** port docelowy domeny `api.vizu.ink` musi odpowiadać portowi Gunicorna z logów startowych (obecnie **8080**). Sam status udanego wdrożenia nie sprawdza tej zgodności. Błąd Cloudflare 502 może wskazywać niewłaściwy port, a błąd 1000 przy wejściu przez frontend może wynikać z ponownego przekazania żądania przez Cloudflare. Sprawdź `/api/health/` i listę szablonów w przeglądarce po wdrożeniu.

W **Settings** backendu sprawdź Root Directory `/backend` i Config File `/backend/railway.toml`. Frontend powinien korzystać z katalogu `/frontend` oraz `/frontend/railway.toml`. Konfiguracja backendu w repozytorium ustawia Dockerfile, start `python serve.py` i migracje `python manage.py migrate --noinput` jako krok pre-deploy. [Dokumentacja konfiguracji Railway](https://docs.railway.com/config-as-code/reference).

Po zapisaniu zmiennych zastosuj zmiany i wykonaj redeploy obu usług. `VITE_API_URL` jest osadzany podczas budowania frontendu, więc wymaga nowego buildu. W panelu aplikacji Etsy zarejestruj **dokładnie** `https://vizu.ink/api/commerce/etsy/callback/`, a potem otwórz **Connected shops** w Vizu i połącz sklep. Proxy `/api/` musi kierować do backendu bez blokady ze strony dodatkowego WAF.

Punkt wejścia `generator_script/main.py` uruchamia wspólne polecenie Django `generate_template`, domyślnie dla 5 szablonów, z opcjami `--count` oraz `--dry-run`. Nie wymaga sekretów Etsy; wymaga obecności katalogu `backend`. Weryfikacja Railway 9 września 2026 wykazała jednak, że usługa **generator_script** ma obecnie katalog `/backend` i start `python serve.py`, bez harmonogramu cron. Nie wykonuje więc tego punktu wejścia. Nie należy dodawać do niej ustawień Etsy tylko po to, aby naprawić oferty: kolejkę ofert obsługuje skonfigurowana usługa **backend**.

Podczas pracy z przeładowaniem Django uruchom osobno dwa terminale:

```bash
python manage.py runserver
python manage.py commerce_worker
```

Kolejka przechowuje zadania w bazie, a nie w pamięci procesu HTTP. Nie wymaga Redis ani Celery. Bez workera zadania pozostają w kolejce. `python manage.py commerce_worker --once` przetwarza jedno zadanie i kończy pracę. Frontend uruchamia się standardowo przez `npm run dev` lub `npm run build` i `npm start`.

## Przerwania i ponawianie

- Każdy zapis formularza wymaga aktualnej rewizji projektu; starsza karta nie nadpisze nowej wersji.
- Ponowne kliknięcie wysyłania zwraca to samo zadanie. Po utworzeniu szkicu zapisywany jest `etsy_listing_id`.
- Po częściowym przesłaniu zdjęć lub plików wznowienie najpierw sprawdza stan w Etsy i identyfikuje już przesłane zasoby. Nie tworzy nowej oferty. Nie edytuj galerii ani plików bezpośrednio w Etsy, dopóki wysyłanie nie zostanie ukończone.
- Po błędzie można poprawić dane opisu, ceny lub kategorii i wznowić aktualizację istniejącego szkicu. Pliki i kolejność zdjęć pozostają wtedy zamrożone.
- Jeśli odpowiedź na samo utworzenie oferty zaginęła i nie znamy ID, automatyczne ponowienie jest zablokowane. Sprzedawca odnajduje szkic w Etsy i podaje jego ID. Vizu weryfikuje sklep, stan, tytuł i opis. Jeśli nie da się znaleźć szkicu, potrzebne jest sprawdzenie przez operatora lub wsparcie Etsy; aplikacja nie zakłada, że timeout oznacza brak utworzenia oferty.
- Zadanie bez aktualizacji blokady przez 10 minut przechodzi do stanu wymagającego sprawdzenia. AI można wtedy ponownie otworzyć bez ID Etsy.
- Odłączenie sklepu usuwa lokalne tokeny; pełne odwołanie zgody jest dostępne w ustawieniach konta Etsy. Usunięcie projektu w Vizu nie usuwa utworzonego szkicu Etsy.

Backend ogranicza sugestie AI do 10 żądań na godzinę na konto oraz operacje zapisu do 120 na godzinę. Odczyty postępu i zdjęć nie zużywają limitu zapisu. Ceny AI są szacunkami, a wywołania Gemini mogą generować koszty po skonfigurowaniu integracji.

## Weryfikacja

```bash
# backend
DEBUG=True DATABASE_URL=sqlite:///:memory: python manage.py test
python manage.py makemigrations --check --dry-run

# frontend
npm test
npm run build
```

Testy używają atrap granic Etsy i Gemini. Obejmują PKCE, jednorazowy stan i powiązanie przeglądarki, rotację tokenów, własność plików, walidację, rewizje, kolejkę, wznowienia i formularz DOM. Nie tworzą ofert ani nie wykonują płatnej analizy obrazów.

Po dodaniu prawdziwych poświadczeń konieczny jest test integracyjny na sklepie uprawnionym przez Etsy: połączenie, przesłanie małego produktu testowego jako szkic, sprawdzenie pobieranych plików, zdjęć i kategorii, a następnie weryfikacja ponowienia po kontrolowanej awarii. Integracja nie ma trybu udającego udane połączenie.

Kontrakt API oparto na [oficjalnej specyfikacji OpenAPI](https://www.etsy.com/openapi/generated/oas/3.0.0.json) i [przewodniku tworzenia ofert](https://developers.etsy.com/documentation/tutorials/listings/), sprawdzonych 9 września 2026. Kategorie i atrybuty pobierane są dynamicznie (cache 24 godziny). Lista `when_made`, dozwolone formaty i ograniczenia API powinny być aktualizowane wraz ze zmianami Etsy.

## Szybkość i uproszczony kreator

PNG/JPG przesłane jako pliki do sprzedaży są automatycznie dostępne do renderowania. ZIP i SVG otrzymują podglądy przygotowane we frontendzie. PDF i inne niegraficzne załączniki są pokazywane jako kafelki plików. Przyciski zastosowań, formatów i stylów zapisują się w `product_keywords`. Zastosowania (np. T-shirt) służą do rekomendowania szablonów po tagach i nie oznaczają fizycznego produktu w ofercie. Kolejne mockupy są zapisywane i pokazywane w galerii z paskiem postępu. Opcje dodatkowe są domyślnie zwinięte; wymagane atrybuty Etsy pozostają widoczne.

Domyślny model to `gemini-3.1-flash-lite` z minimalnym poziomem thinking, jednym wywołaniem i ograniczeniem odpowiedzi do 1800 tokenów. Według [cennika Google](https://ai.google.dev/gemini-api/docs/pricing) ceny standardowe to 0,25 USD / milion tokenów wejściowych i 1,50 USD / milion tokenów wyjściowych (stan sprawdzony 10 września 2026). Krótszy opis i równoległe przygotowanie obrazów ograniczają koszt oraz czas. Jeśli Railway ma jawne `ETSY_AI_MODEL`, zastępuje ono domyślny model z kodu.

5 sekund to cel czasowy, nie gwarantowany limit dostawcy. Wynik zapisuje `duration_ms` i nazwę modelu, aby umożliwić pomiary. Kolejka jest sprawdzana co 250 ms, a interfejs odświeża status AI co 700 ms. Przy przekroczeniu czasu usługi wynik nadal jest odbierany; nie przerywamy poprawnej generacji po 5 sekundach.

### Shop reassignment and listing previews

Only active Etsy connections reserve a shop ID. Disconnecting clears the tokens and releases that shop for a new Vizu account; previous drafts remain private to their original owner. Migration `0003_active_shop_connection` also releases reservations left by older disconnected records.

Listings support 20 gallery images (Etsy Open API reference: https://developers.etsy.com/documentation/reference). Automatic mockups cycle through uploaded PNG/JPEG product images; when there are none, they use the supplied reference images. A single-design override remains available.

Image blobs are cached in browser Cache Storage, scoped by Vizu user and immutable asset ID. The cache is limited to 100 images / 80 MiB and cleared on sign-out. Disabled or full browser storage falls back to authenticated downloads. The server remains the source of truth; the first visit on another device still needs to download the images. Pending previews show a loading placeholder rather than a broken-image icon.


## Automatyczne podglądy plików produktu

Sekcja „Your design for mockups” została usunięta. Miniatury są częścią sekcji plików produktu oraz źródłami w kroku mockupów. ZIP pozostaje bajtowo identyczny; jego SVG/PNG/JPEG/WebP/GIF/BMP są odczytywane w przeglądarce i konwertowane do przezroczystych kopii PNG. Pojedynczy SVG jest pakowany do ZIP, ponieważ Etsy nie przyjmuje SVG jako bezpośredniego pliku kupującego. Wewnątrz ZIP pozostaje niezmieniony SVG.

Kopie PNG są zapisane jako prywatne `reference` z relacją `source` i ścieżką `source_path`. Nie są plikami dostarczanymi kupującemu. Oryginał ma `preview_entries` do pokazania również plików bez wizualnego podglądu. Usunięcie oryginału usuwa powiązane referencje i ich pliki. Wznowienie „Prepare previews” pomija już zapisane podglądy; przy błędzie oryginalny plik zostaje zachowany.

Limity podglądów: 100 plików na archiwum, 20 MB na rozpakowywany obraz i 100 MB rozpakowanych obrazów łącznie. ZIP-y z hasłem, wieloczęściowe i ZIP64 nie są obsługiwane w podglądzie. Zagnieżdżone archiwa pozostają kafelkami, bez rekurencyjnego rozpakowywania. Skrypty i zasoby zewnętrzne są usuwane wyłącznie z kopii SVG przeznaczonej do renderowania. SVG korzystające z zewnętrznych fontów/obrazów mogą wymagać osadzenia zasobów lub zamiany tekstu na krzywe.

Testy obejmują zachowanie oryginalnych bajtów ZIP/SVG, rozpakowanie plików z folderów, sanitację SVG, zatrzymanie nadmiernej dekompresji, powiązanie referencji z właściwym szkicem, trwałość listy plików i usuwanie kopii wraz ze źródłem. Lokalna próba wizualnego uruchomienia HTML w przeglądarce narzędziowej została zablokowana przez jej politykę adresów `file://`; nie stanowi to wyniku testu konwersji w Safari.

### Browser-generated listing video

New listings default to `video_enabled=true`. The wizard has five steps: Product files, Mockups & photos, Listing video, Listing details, and Review & send. The dedicated Listing video step contains the switch, retry button, and saved preview. After the user completes Mockups & photos, the browser records a silent 7-second H.264 MP4 at 1080 × 1080 with gentle zoom and crossfades. Up to five evenly spaced gallery photos are used, including the cover and last photo. Photos fit within the frame without cropping the product. Keep the tab visible during recording; interruptions produce a retryable error. Browsers without MP4 MediaRecorder support offer an explicit opt-out instead of uploading WebM under an MP4 filename.

Mockup batches never regenerate the video. Entering the video step reuses a video matching the current gallery signature; changed galleries generate a replacement only after leaving the photos step. Recording failures stay on the video step for retry or opt-out. Migration `0009_listing_video_step` moves existing details/review drafts from steps 3/4 to 4/5.

Videos are private `ListingAsset(kind='video')` records, cached locally like gallery photos. The gallery signature includes ordered image IDs and checksums. Uploads and Etsy submission reject stale signatures. Regeneration replaces the previous video only after validation and storage succeed. Buyer download files are unchanged. Previously sent or in-flight Etsy drafts retain their previous no-video behavior during migration.

The backend image includes `ffprobe` (from the `ffmpeg` OS package) solely to validate uploads: silent H.264 MP4, 6–8 seconds, 500–1920 px, maximum 20 MB. Rendering remains entirely in the frontend. No additional environment variables or AI calls are needed.

Etsy upload uses `POST /shops/{shop_id}/listings/{listing_id}/videos` with multipart `name` and `video`, and verifies `GET /listings/{listing_id}/videos`. Saved video IDs and a durable upload-start marker prevent duplicate uploads after lost responses. Processing videos keep the draft resumable until Etsy reports `active`. If an upload outcome is unknown and Etsy still returns no video, Vizu stops instead of blindly creating another upload; check the Etsy draft before further recovery.

Validation (2026-09-11): real browser MP4 recording and playback succeeded in Safari (6.997–7.013 seconds, 1080 × 1080, about 1.6 MB) and recording succeeded in the in-app browser (7.008 seconds, about 2 MB). A real H.264 MP4 also passed backend ffprobe validation. Automated coverage includes default/disabled behavior, preview reuse, failure recovery, stale galleries, file validation, processing state and recovery after a lost Etsy upload response. Etsy API behavior was tested with a simulated transport; a real Etsy video upload was not performed in this check. To repeat browser checks, run Vite and open `/tests/listing-video-smoke.html` (not included in the production build).

References: [Etsy listing video requirements](https://help.etsy.com/hc/en-us/articles/360053206073-How-to-Add-Listing-Videos), [Etsy Open API reference](https://developers.etsy.com/documentation/reference/).

### Diagnosing Etsy rejections

After deploying the backend, retry the failed draft to capture fresh diagnostics. The saved error now names the failed step and includes Etsy's structured rejection message, HTTP status, request method/path and a `ref` identifier. Existing saved errors are not changed until the next attempt.

Search the backend/commerce-worker logs for that `ref`. `Etsy request failed` records the request encoding, submitted field names and sanitized provider reason. `Etsy submission failed` links the same reference to the Vizu draft, Etsy shop/listing IDs and checkpoint, including when a rejected creation clears its checkpoint afterward. If Etsy sends no structured error, the message explicitly says so.

Diagnostics exclude request bodies, file bytes, URL query strings and raw response bodies. OAuth `error` and `error_description` are included after redaction, while credential fields remain private. Known credentials and echoed title, description, alt text and filename are redacted before provider messages are bounded to 800 characters and stripped of control characters. No automatic mutation retries are added.

Failures at `/v3/public/oauth/token` happen during shop authorization, before the pending listing request is sent. They are labeled as authorization failures and do not mark listing creation as uncertain. Token exchange and refresh send the `x-api-key: keystring:sharedsecret` header as well as the form body required by [Etsy authentication](https://developers.etsy.com/documentation/essentials/authentication/). An `invalid_grant` response calls for reconnecting the shop; `invalid_client` calls for checking application credentials.

### Temporary PostgreSQL outages

The continuous commerce worker discards failed connections and retries polling after 1, 2, 4, 8, 16 and then at most 30 seconds for Django `OperationalError`/`InterfaceError`. Successful polling resets the delay. SIGTERM/SIGINT interrupts the wait. `--once` still exits with an error so scripts cannot mistake failure for success. Unexpected programming exceptions still propagate.

Retries do not clear claimed jobs or checkpoints. A task interrupted after claiming remains locked until the existing stale-job recovery marks it uncertain for reconciliation. A lost database connection must not cause another Etsy listing to be created automatically. The first connection failure logs a warning, sustained failures log periodic errors, and recovery logs an informational message, without raw connection strings. Database connections are reused for up to 60 seconds with health checks; PostgreSQL connection attempts default to a 10-second timeout.

A PostgreSQL disconnect trace alone cannot identify whether the database restarted, a process crashed, or infrastructure briefly lost connectivity. Correlate the Sentry event timestamp with Railway PostgreSQL logs and metrics before attributing the underlying cause.
