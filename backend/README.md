# Mockup Generator - Backend (Django + DRF)

## Wymagania
- Python 3.11+
- PostgreSQL 14+ (lub Docker)

## Instalacja

### 1. Stwórz virtual environment
```bash
python -m venv venv
source venv/bin/activate  # Linux/Mac
# lub
venv\Scripts\activate  # Windows
```

### 2. Instaluj dependencies
```bash
pip install -r requirements.txt
```

### 3. Skonfiguruj zmienne środowiskowe
```bash
cp .env.example .env
# Edytuj .env - ustaw DATABASE_URL
```

### 4. Uruchom migracje
```bash
python manage.py makemigrations
python manage.py migrate
```

### 5. Utwórz superusera
```bash
python manage.py createsuperuser
```

### 6. Uruchom serwer
```bash
python manage.py runserver
```

## Docker

```bash
# Build i uruchom
docker-compose up -d

# Zobacz logi
docker-compose logs -f backend
```

## API Endpoints

### Authentication
- `POST /api/auth/register/` - Rejestracja
- `POST /api/auth/token/` - Logowanie (JWT access + refresh)
- `POST /api/auth/token/refresh/` - Refresh token
- `GET /api/auth/user/` - Profile użytkownika

### Mockups
- `GET /api/mockups/` - Lista publicznych mockupów
- `GET /api/mockups/{id}/` - Szczegóły mockupu
- `GET /api/admin/mockups/` - Wszystkie mockupy (admin)
- `POST /api/admin/mockups/` - Utwórz mockup (admin)
- `PUT /api/admin/mockups/{id}/` - Aktualizuj mockup (admin)
- `DELETE /api/admin/mockups/{id}/` - Usuń mockup (admin)

### Generated
- `GET /api/generated/` - Lista własnych generowań
