# Vizu — E-commerce Automation

Vizu helps sellers prepare digital products and Etsy listings. The listing wizard combines private download files, mockup generation, AI suggestions, and draft creation in a connected Etsy shop. Sellers review and publish the draft in Etsy.

The template editor and standalone mockup generator support layers, masks, transformations, image export, and generation history.

## Architecture

- **Frontend:** JavaScript, Vite, Tailwind CSS, Canvas, and Three.js. An Express server serves the production build and proxies API and SEO page requests to the backend.
- **Backend:** Django and Django REST Framework. The `authentication`, `mockups`, `generated`, `common`, `subscriptions`, and `commerce` apps manage profiles, templates, saved generations, reports, subscriptions, listing drafts, and Etsy connections.
- **Authentication:** `dj-rest-auth`, `django-allauth`, and JWT, configured in [settings.py](backend/mockup_generator/settings.py).
- **Storage:** PostgreSQL, or SQLite for local development, with template images in Cloudflare R2. Templates use signed upload URLs. Digital product files use separate private storage with authenticated access.
- **Integrations:** Gemini, Runware, and Fal for image processing; Stripe for payments; AWS SES for email.

Dependency declarations are maintained in [requirements.txt](backend/requirements.txt) and [package.json](frontend/package.json). Exact frontend dependency versions are recorded in [package-lock.json](frontend/package-lock.json).

## Getting Started

- [Backend installation, configuration, and tests](backend/README.md)
- [Etsy integration, private storage, and the listing queue](docs/etsy-integration.md)
- [Frontend installation, builds, and tests](frontend/README.md)

The backend runs on port **8000** by default, and Vite runs on **5173**. Start with the environment variable examples in [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example). Backend integration settings are loaded by `backend/mockup_generator/settings.py`.

[docker-compose.yml](docker-compose.yml) defines local PostgreSQL, backend, and frontend services. Each application directory contains its Dockerfile, Procfile, and Railway/Nixpacks configuration.

When using Django's development server, run `python manage.py commerce_worker` in a separate terminal from the `backend` directory to process AI and listing submission jobs. In production, `python serve.py` starts the worker alongside HTTP when the required Etsy and private storage configuration is present.

## Code Map

| Area | Location |
| --- | --- |
| Browser routing | `frontend/src/App.js` |
| Etsy listings, shop connections, and the wizard | `frontend/src/components/commerce/`, `backend/apps/commerce/` |
| Mockup generation and export | `frontend/src/components/generator/MockupGenerator.js` |
| Template editing | `frontend/src/components/admin/` |
| Mask editor | `frontend/src/components/editor/MaskEditor/` |
| Rendering and transformations | `frontend/src/services/`: `mockupRenderer.js`, `transformEngine.js`, `renderingUtils.js` |
| Shared geometry and image loading | `frontend/src/utils/`: `geometry.js`, `images.js` |
| API client, sessions, and uploads | `frontend/src/services/`: `api.js`, `auth.js`, `authStorage.js`, `mockupApi.js` |
| Image history | `frontend/src/services/GenerationHistoryService.js` |
| API and SEO page routing | `backend/mockup_generator/urls.py` |
| Template models, serializers, and generation | `backend/apps/mockups/` |
| R2 utilities | `backend/apps/common/utils/r2.py` |

Mask and transformation settings are stored in `MockupLayer.config_json`. Backend models and serializers define the data structure; keep documentation aligned with those definitions rather than duplicating their implementation.

## Deployment and Generated Files

The backend rebuilds `staticfiles/` with `python manage.py collectstatic --noinput` during the Docker image build or Nixpacks build phase. Railway runs database migrations through `preDeployCommand` before starting the service.

Do not commit collected static files, `frontend/dist/`, installed dependencies, local databases, or `.env` files.

## Automated Template Generation

Run `python manage.py generate_template` from the `backend` directory to generate templates automatically. This requires configured integrations and the `GENERATOR_ADMIN_EMAIL` and `GENERATOR_ADMIN_PASSWORD` credentials. Generation may incur charges from external APIs.

[generator_script/main.py](generator_script/main.py) provides an entry point for scheduled execution, including Railway cron jobs. It delegates to the shared Django command, defaults to five templates, and accepts `--count` and `--dry-run` options. Deploy it with the sibling `backend` directory available.

Interactive and scheduled generation share the Runware requests in [runware.py](backend/apps/mockups/runware.py). Base images use GPT-Image-2.6 Sunburst (`openai:gpt-image@2.6-sunburst`); mask preparation uses P-Image-Edit (`prunaai:2@1`) with turbo enabled. Gemini prompt preparation and Fal SeedVR upscaling remain separate steps. These models are selected explicitly, with no automatic model substitution.

GPT Image 1.5 (`openai:4@1`) was [retired by Runware on December 1, 2026](https://runware.ai/docs/changelog). Runware failures now identify the step, model, HTTP status when available, and task UUID. Slow requests are polled using the same task UUID rather than starting another paid generation.

## License

MIT License.

## Author

Mockup Generator Team
