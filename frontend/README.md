# Vizu - Frontend (JavaScript + Tailwind)

## Wymagania
- Node.js 18+
- npm 9+

## Instalacja

### 1. Instaluj dependencies
```bash
npm install
```

### 2. Skonfiguruj zmienne środowiskowe
```bash
cp .env.example .env.local
# Edytuj .env.local - VITE_API_URL=http://localhost:8000/api
```

### 3. Uruchom serwer deweloperski
```bash
npm run dev
```

Aplikacja będzie dostępna na: http://localhost:5173

## Build dla produkcji

```bash
npm run build
npm run preview
```

## Struktura

- `src/components/` - Komponenty UI
  - `common/` - Współdzielone komponenty (Navbar, Footer)
  - `auth/` - Logowanie i rejestracja
  - `admin/` - Komponenty administratora
  - `user/` - Komponenty użytkownika
  - `generator/` - Generator mockupów
- `src/services/` - Serwisy API
- `src/stores/` - Stan aplikacji (Zustand)
- `src/utils/` - Funkcje pomocnicze
- `src/styles/` - Style CSS (Tailwind)

## Dostępne skrypty

- `npm run dev` - Serwer deweloperski
- `npm run build` - Build dla produkcji
- `npm run preview` - Podgląd buildu
- `npm run test` - Testy (wkrótce)
