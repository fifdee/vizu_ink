# Mockup Generator - Aplikacja Web

## Opis

Aplikacja webowa do tworzenia i generowania mockupów produktów z zaawansowanymi transformacjami geometrycznymi. Umożliwia administratorom tworzenie szablonów mockupów z konfiguracją transformacji, a użytkownikom generowanie realistycznych mockupów swoich produktów.

## Stack Technologiczny

- **Backend:** Django + Django Rest Framework (DRF)
- **Frontend:** JavaScript + Tailwind CSS
- **Baza danych:** PostgreSQL
- **Hosting:** Railway (frontend, backend, baza danych)
- **Autentykacja:** Django Authentication System (JWT tokens)
- **Optymalizacja obrazów:** Pillow + WebP
- **Transformacje:** Biblioteka perspective-transform
- **Lokalne testowanie:** Django development server + Vite dev server

## Główne Funkcjonalności

### Administrator/Moderator
- ✅ Tworzenie nowych base mockup (upload + konfiguracja)
- ✅ Edycja własnych mockupów
- ✅ Usuwanie własnych mockupów
- ✅ Ustalanie statusu publicznego mockupu
- ✅ Przeglądanie wszystkich mockupów
- ✅ Generowanie product mockup

### Zwykły Użytkownik
- ❌ Tworzenie mockupów
- ❌ Edycja mockupów
- ❌ Usuwanie mockupów
- ✅ Przeglądanie publicznych mockupów
- ✅ Generowanie product mockup z publicznych mockupów

## Architektura Systemu

### Przepływ Danych

```
┌──────────────┐
│  Użytkownik  │
└──────┬───────┘
       │ HTTP Requests (JWT Token)
       ▼
┌─────────────────┐
│  Frontend (JS)  │
│  - Tailwind CSS │
│  - Vanilla JS   │
└──────┬──────────┘
       │ API Calls
       ▼
┌─────────────────┐    ┌──────────────────┐
│  Django + DRF   │    │  PostgreSQL DB   │
│  - REST API     │◄──►│  - mockups       │
│  - JWT Auth     │    │  - users         │
│  - Permissions  │    │  - generated     │
└──────┬──────────┘    └────────┬─────────┘
       │
       │ Sprawdzenie uprawnień
       ▼
    ┌──────────┐
    │ Django   │
    │ Permissions│
    └────┬─────┘
       │
       ├─ Admin ──────────┐
       │                  │
       ▼                  ▼
┌─────────────┐    ┌──────────────┐
│  CREATE     │    │  VIEW ONLY   │
│  mockup     │    │  public      │
│  + config   │    │  mockups     │
└─────────────┘    └──────────────┘
```

### Optymalizacja Obrazów

#### Base Mockups (Backend - Django)
- **Maksymalny rozmiar:** 2048x2048 px
- **Format:** WebP (kompresja ~80-85%)
- **Zachowanie:** Aspect ratio
- **Miniaturki:** Automatyczne generowanie 200x200px (Pillow)
- **Storage:** Local/Cloud storage (zależne od deployment)

#### Product Mockups (Frontend)
- **Generowanie:** Lokalne (Canvas API)
- **Format:** WebP/PNG do pobrania
- **Transformacje:** Perspektywa, trapez, krzywizna, 3D
- **Transfer:** Tylko konfiguracja (nie product image)

## Struktura Projektu

```
mockup-generator/
│
├── backend/                     # Django + DRF Backend
│   ├── manage.py
│   ├── requirements.txt
│   ├── mockup_generator/        # Django project
│   │   ├── __init__.py
│   │   ├── settings.py
│   │   ├── urls.py
│   │   ├── wsgi.py
│   │   └── asgi.py
│   │
│   ├── apps/
│   │   ├── authentication/     # JWT Auth
│   │   │   ├── models.py
│   │   │   ├── serializers.py
│   │   │   ├── views.py
│   │   │   └── urls.py
│   │   │
│   │   ├── mockups/            # Mockups management
│   │   │   ├── models.py
│   │   │   ├── serializers.py
│   │   │   ├── views.py
│   │   │   ├── urls.py
│   │   │   └── permissions.py
│   │   │
│   │   └── generated/          # Generated mockups
│   │       ├── models.py
│   │       ├── serializers.py
│   │       ├── views.py
│   │       └── urls.py
│   │
│   ├── media/                   # Uploaded files
│   └── static/                  # Static files
│
└── frontend/                    # JavaScript + Tailwind
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    │
    ├── src/
    │   ├── main.js
    │   ├── App.js
    │   │
    │   ├── components/
    │   │   ├── common/
    │   │   │   ├── Navbar.js
    │   │   │   ├── Footer.js
    │   │   │   └── ProtectedRoute.js
    │   │   │
    │   │   ├── auth/
    │   │   │   ├── Login.js
    │   │   │   ├── Register.js
    │   │   │   └── AuthForm.js
    │   │   │
    │   │   ├── admin/
    │   │   │   ├── AdminDashboard.js
    │   │   │   ├── MockupCreator.js
    │   │   │   ├── MockupEditor.js
    │   │   │   └── MockupListAdmin.js
    │   │   │
    │   │   ├── user/
    │   │   │   ├── Dashboard.js
    │   │   │   ├── MockupListPublic.js
    │   │   │   └── MockupPreview.js
    │   │   │
    │   │   ├── generator/
    │   │   │   ├── CanvasEditor.js
    │   │   │   ├── PolygonSelector.js
    │   │   │   ├── TransformPanel.js
    │   │   │   └── ProductGenerator.js
    │   │   └── forms/
    │   │       ├── FileUpload.js
    │   │       └── FormHelpers.js
    │   │
    │   ├── services/
    │   │   ├── api.js           # HTTP client
    │   │   ├── auth.js          # JWT token management
    │   │   ├── mockupApi.js
    │   │   ├── adminApi.js
    │   │   └── transformEngine.js
    │   │
    │   ├── stores/
    │   │   ├── authStore.js     # Zustand store
    │   │   ├── mockupStore.js
    │   │   └── uiStore.js
    │   │
    │   ├── utils/
    │   │   ├── imageProcessor.js
    │   │   ├── fileHandler.js
    │   │   ├── validators.js
    │   │   └── helpers.js
    │   │
    │   └── styles/
    │       ├── index.css
    │       └── components.css
    │
    └── public/                   # Static assets
        ├── images/
        └── icons/
```

## Schemat Bazy Danych (PostgreSQL + Django ORM)

### Tabela: `user_profiles`
```python
class UserProfile(models.Model):
    USER_ROLES = [
        ('admin', 'Administrator'),
        ('user', 'User'),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    username = models.CharField(max_length=150, unique=True)
    role = models.CharField(max_length=10, choices=USER_ROLES, default='user')
    full_name = models.CharField(max_length=255, blank=True)
    avatar_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
```

### Tabela: `mockups`
```python
class Mockup(models.Model):
    creator = models.ForeignKey(User, on_delete=models.CASCADE, related_name='mockups')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    base_image = models.ImageField(upload_to='mockups/base/')
    base_image_url = models.URLField()
    config_json = models.JSONField()  # Store polygon points and transform config
    thumbnail = models.ImageField(upload_to='mockups/thumbnails/', blank=True, null=True)
    is_public = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
```

### Tabela: `generated_mockups`
```python
class GeneratedMockup(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='generated_mockups')
    mockup = models.ForeignKey(Mockup, on_delete=models.CASCADE, related_name='generated')
    # Stored only as metadata - actual product images are generated in browser
    generation_config = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
```

### Django Permissions (zamiast RLS)

#### Model Permissions
- **user_profiles:** Odczytywane przez właściciela i adminów
- **mockups:**
  - Publiczne: odczyt dla wszystkich
  - Prywatne: odczyt tylko dla właściciela i adminów
  - Modyfikacja: tylko właściciel i admini
- **generated_mockups:**
  - Odczyt tylko dla właściciela
  - Tworzenie: dla wszystkich zalogowanych użytkowników

## Kluczowe Moduły

### Backend (Django + DRF)

#### 1. Authentication App
- **JWT Token Authentication:** `djangorestframework-simplejwt`
- **Register/Login:** Custom views lub djoser
- **User Profiles:** Profile creation and management
- **Permissions:** Custom permission classes

#### 2. Mockups App
- **Model:** Mockup with image upload
- **Serializers:** Validation and transformation
- **Viewsets:** CRUD operations z permissions
- **Permissions:**
  - `IsAdminOrOwner` - pełny dostęp
  - `IsPublicOrOwnerReadOnly` - publiczny odczyt
- **Image Processing:** Pillow-based optimization

#### 3. Generated App
- **Tracking:** Stats and metadata only
- **No Storage:** Actual images generated in browser

### Frontend (JavaScript + Tailwind)

#### 1. Auth Service (`src/services/auth.js`)
- JWT token storage (localStorage)
- Automatic token refresh
- User role checking
- API request interceptor

#### 2. Mockup API Service (`src/services/mockupApi.js`)
- CRUD operations through DRF endpoints
- File upload with progress
- Image optimization checks
- Permission-based UI rendering

#### 3. Transform Engine (`src/services/transformEngine.js`)
- Canvas-based transformations
- **Perspective:** 4-point transformation
- **Trapezoid:** Rectangle distortion
- **Curvature:** Convex/concave bending
- **3D Rotations:** Perspective rotation

#### 4. Local Mockup Generator (`src/components/generator/ProductGenerator.js`)
- Apply polygons masks
- Geometric transformations
- Composition with base mockup
- Export to WebP/PNG

## Workflow

### Administrator
1. **Logowanie (JWT)** → JWT token stored in localStorage
2. **Panel Admina** - widzi menu administracyjne (role: admin)
3. **Tworzenie mockupu (DRF API):**
   - Upload obrazu → POST `/api/admin/mockups/` (automatyczna optymalizacja w backend)
   - Zaznaczenie obszaru (polygon tool w frontend)
   - Konfiguracja transformacji (JSON)
   - POST z `config_json`, `base_image`, `is_public`
4. **Mockup dostępny** dla wszystkich użytkowników jeśli `is_public=true`

### Zwykły Użytkownik
1. **Logowanie (JWT)** → JWT token stored in localStorage
2. **Dashboard** - przeglądanie publicznych mockupów (GET `/api/mockups/`)
3. **Generowanie product mockups:**
   - Upload product image (localnie w przeglądarce)
   - GET `/api/mockups/public` - pobierz dostępne mockupy
   - Lokalne generowanie (Canvas API)
   - Pobieranie wyników (browser download)

## Struktura JSON (Konfiguracja Mockupu)

```json
{
  "mockupId": "tshirt-front-001",
  "name": "Koszulka z przodu",
  "baseImage": "base-mockup.webp",
  "mask": {
    "type": "polygon",
    "points": [
      {"x": 120, "y": 80},
      {"x": 380, "y": 95},
      {"x": 420, "y": 280},
      {"x": 80, "y": 270}
    ]
  },
  "transform": {
    "type": "perspective",
    "sourcePoints": [
      {"x": 0, "y": 0},
      {"x": 300, "y": 0},
      {"x": 300, "y": 200},
      {"x": 0, "y": 200}
    ],
    "targetPoints": [
      {"x": 120, "y": 80},
      {"x": 380, "y": 95},
      {"x": 420, "y": 280},
      {"x": 80, "y": 270}
    ]
  },
  "outputSize": {"width": 500, "height": 400}
}
```

## Optymalizacja i Wydajność

### Base Mockups
| Metryka | Przed | Po | Oszczędność |
|---------|-------|----|-----------|
| Rozmiar pliku | ~5-10 MB (PNG/JPG) | ~500KB-2MB (WebP) | 60-80% |
| Wymiary | Dowolne | Max 2048x2048 | - |
| Czas ładowania | 3-5s | <1s | ~70% |

### Product Mockups
- **Generowanie lokalne:** Brak opóźnień sieciowych
- **Prywatność:** Obrazy nie opuszczają przeglądarki
- **Kontrola:** Użytkownik decyduje co pobrać

## Deployment (Railway)

### Backend (Django)
1. **Create project** on Railway
2. **Connect repository** with backend folder
3. **Environment Variables:**
   - `DATABASE_URL` - PostgreSQL connection string (Railway provides)
   - `SECRET_KEY` - Django secret key
   - `DEBUG=False`
   - `ALLOWED_HOSTS=your-app.railway.app`
   - `CORS_ALLOWED_ORIGINS=https://your-frontend.railway.app`
4. **Build command:** (Railway auto-detects Python)
5. **Start command:** `gunicorn mockup_generator.wsgi:application`

### Frontend (JavaScript)
1. **Create new project** on Railway
2. **Connect repository** with frontend folder
3. **Environment Variables:**
   - `VITE_API_URL=https://your-backend.railway.app/api`
4. **Build command:** `npm run build`
5. **Start command:** `npx serve -s dist`

### PostgreSQL Database (Railway)
- **Auto-provisioned** when connecting backend
- **Automatic migrations** via Django migrations

### Automatyczny Deployment
- Push do `main` → produkcja (oba serwisy)
- Push do branch → preview deployment

## Bezpieczeństwo

### 1. Django Permissions
- Model-level permissions (IsAuthenticated, IsAdminUser)
- Object-level permissions (IsOwnerOrReadOnly)
- JWT token validation

### 2. Autentykacja
- **JWT Tokens:** `djangorestframework-simplejwt`
- **Refresh tokens:** Automatic rotation
- **Password hashing:** PBKDF2 (Django default)

### 3. Walidacja (Backend)
- **Typ pliku:** image/jpeg, image/png, image/webp
- **Rozmiar pliku:** Max 10MB
- **Wymiary:** Max 2048x2048 px
- **SQL Injection:** Django ORM (parameterized queries)

### 4. CORS
- Django CORS middleware
- Frontend domain whitelisted
- Credentials only for same-origin

### 5. CSRF Protection
- Django CSRF tokens for authenticated requests
- Exemptions for stateless JWT API
- SameSite cookies configuration

## Zależności

### Backend (requirements.txt)
```
Django==5.0.1
djangorestframework==3.14.0
djangorestframework-simplejwt==5.3.0
django-cors-headers==4.3.1
Pillow==10.2.0
psycopg2-binary==2.9.9
gunicorn==21.2.0
dj-database-url==2.1.0
```

### Frontend (package.json)
```json
{
  "dependencies": {
    "axios": "^1.6.5",
    "zustand": "^4.4.7",
    "perspective-transform": "^1.1.2",
    "tailwindcss": "^3.4.1"
  },
  "devDependencies": {
    "vite": "^5.0.0",
    "autoprefixer": "^10.4.16",
    "postcss": "^8.4.33",
    "@vitejs/plugin-legacy": "^5.2.0"
  }
}
```

## API Endpoints (DRF)

### Authentication
- `POST /api/auth/register/` - Rejestracja
- `POST /api/auth/token/` - Logowanie (JWT access + refresh)
- `POST /api/auth/token/refresh/` - Refresh token
- `GET /api/auth/user/` - Profile użytkownika

### Mockups (Public)
- `GET /api/mockups/` - Lista publicznych mockupów
- `GET /api/mockups/{id}/` - Szczegóły mockupu

### Mockups (Admin only)
- `GET /api/admin/mockups/` - Wszystkie mockupy
- `POST /api/admin/mockups/` - Utwórz mockup
- `PUT /api/admin/mockups/{id}/` - Aktualizuj mockup
- `DELETE /api/admin/mockups/{id}/` - Usuń mockup

### Generated Mockups
- `POST /api/generated/` - Zapisz metadane generowania (opcjonalne)
- `GET /api/generated/` - Lista własnych generowań

## Przykłady Użycia

### Backend (Django DRF)

#### Tworzenie Base Mockupu (Admin)
```python
# serializers.py
class MockupSerializer(serializers.ModelSerializer):
    class Meta:
        model = Mockup
        fields = '__all__'

    def validate_base_image(self, value):
        # Walidacja rozmiaru i typu
        if value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError("File too large")
        return value

# views.py
class MockupViewSet(viewsets.ModelViewSet):
    serializer_class = MockupSerializer
    permission_classes = [IsAdminUser]

    def create(self, request, *args, **kwargs):
        # Automatyczna optymalizacja obrazu
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Procesowanie obrazu (resize, kompresja WebP)
        instance = serializer.save(creator=request.user)
        optimize_image(instance.base_image.path)

        return Response(serializer.data, status=status.HTTP_201_CREATED)
```

#### Frontend - Upload Mockupu (Admin)
```javascript
// src/services/adminApi.js
import api from './api';

export const createMockup = async (formData) => {
  const token = localStorage.getItem('access_token');

  const response = await api.post('/admin/mockups/', formData, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'multipart/form-data'
    },
    onUploadProgress: (progressEvent) => {
      const progress = Math.round(
        (progressEvent.loaded * 100) / progressEvent.total
      );
      console.log(`Upload progress: ${progress}%`);
    }
  });

  return response.data;
};

// Użycie w komponencie
const handleCreateMockup = async (file, config) => {
  const formData = new FormData();
  formData.append('name', 'Koszulka z przodu');
  formData.append('description', 'Mockup koszulki z przodu');
  formData.append('base_image', file);
  formData.append('config_json', JSON.stringify(config));
  formData.append('is_public', true);

  const mockup = await createMockup(formData);
  console.log('Created:', mockup);
};
```

### Frontend (JavaScript)

#### Logowanie (JWT)
```javascript
// src/services/auth.js
import api from './api';

export const login = async (email, password) => {
  const response = await api.post('/auth/token/', { email, password });

  const { access, refresh } = response.data;
  localStorage.setItem('access_token', access);
  localStorage.setItem('refresh_token', refresh);

  // Ustaw domyślny header dla wszystkich requestów
  api.defaults.headers.common['Authorization'] = `Bearer ${access}`;

  return response.data;
};

export const logout = () => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  delete api.defaults.headers.common['Authorization'];
};
```

#### Generowanie Product Mockupu (User)
```javascript
// src/components/generator/ProductGenerator.js
import { transformEngine } from '../../services/transformEngine';

const generateMockup = async (productFile, mockupConfig) => {
  // 1. Załaduj product image
  const productImage = await loadImage(productFile);

  // 2. Zastosuj maskę polygon
  const maskedProduct = await transformEngine.applyMask(
    productImage,
    mockupConfig.mask.points
  );

  // 3. Zastosuj transformację
  const transformedProduct = await transformEngine.applyTransform(
    maskedProduct,
    mockupConfig.transform
  );

  // 4. Złoż z base mockup
  const finalImage = await transformEngine.compose(
    mockupConfig.baseImage,
    transformedProduct
  );

  // 5. Eksportuj
  const blob = await transformEngine.exportToWebP(finalImage);
  return blob;
};

// Użycie
const handleGenerate = async () => {
  const productFile = document.getElementById('product-file').files[0];
  const selectedMockups = mockupStore.mockups;

  for (const mockup of selectedMockups) {
    const blob = await generateMockup(productFile, mockup.config_json);

    // Pobierz plik
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mockup-${mockup.name}.webp`;
    a.click();
  }
};
```

#### Walidacja pliku (Frontend)
```javascript
// src/utils/validators.js
export const validateImageFile = (file) => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const maxSize = 10 * 1024 * 1024; // 10MB

  if (!allowedTypes.includes(file.type)) {
    throw new Error('Unsupported file type');
  }

  if (file.size > maxSize) {
    throw new Error('File too large');
  }

  return true;
};
```

## Lokalne Testowanie

### Wymagania
- Python 3.11+
- Node.js 18+
- PostgreSQL 14+ (lub Docker)

### Setup Backend

```bash
# 1. Przejdź do folderu backend
cd backend

# 2. Utwórz virtual environment
python -m venv venv
source venv/bin/activate  # Linux/Mac
# lub
venv\Scripts\activate  # Windows

# 3. Instaluj dependencies
pip install -r requirements.txt

# 4. Skonfiguruj zmienne środowiskowe
cp .env.example .env
# Edytuj .env - DATABASE_URL do PostgreSQL

# 5. Uruchom migracje
python manage.py migrate

# 6. Utwórz superusera
python manage.py createsuperuser

# 7. Uruchom serwer (port 8000)
python manage.py runserver
```

### Setup Frontend

```bash
# 1. Przejdź do folderu frontend
cd frontend

# 2. Instaluj dependencies
npm install

# 3. Skonfiguruj zmienne środowiskowe
cp .env.example .env.local
# Edytuj .env.local - VITE_API_URL=http://localhost:8000/api

# 4. Uruchom serwer dev (port 5173)
npm run dev
```

### Docker (Alternatywa)

```bash
# Uruchom cały stack z Docker Compose
docker-compose up -d

# Backend: http://localhost:8000
# Frontend: http://localhost:5173
# PostgreSQL: localhost:5432
```

### Testowanie

1. **Backend Tests**
```bash
cd backend
python manage.py test
```

2. **Frontend Tests**
```bash
cd frontend
npm run test
```

3. **Manuelle Testowanie**
- Otwórz `http://localhost:5173`
- Zarejestruj nowego użytkownika
- Ustaw rolę admin w admin panel (`http://localhost:8000/admin`)
- Testuj tworzenie mockupów i generowanie

## Możliwe Rozszerzenia

1. **Batch Processing** - Generowanie wielu product images jednocześnie
2. **Szablony** - Predefiniowane transformacje dla różnych kategorii
3. **Filtry** - Kolory, jasność, kontrast aplikowane do mockupów
4. **Multi-size Export** - Eksport w różnych rozdzielczościach
5. **Cloud Storage** - Integracja z AWS S3, Google Cloud Storage
6. **Social Login** - Google OAuth, GitHub, Facebook
7. **Watermark** - Automatyczne dodawanie znaku wodnego
8. **API Public** - Public REST API dla zewnętrznych aplikacji
9. **Pricing** - Plan freemium z limitami generowania
10. **Analytics** - Statystyki użycia mockupów

## Licencja

MIT License - zobacz plik LICENSE

## Autor

Mockup Generator Team

## Kontakt

- GitHub: [repo-url]
- Email: support@mockupgenerator.com
