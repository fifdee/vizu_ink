# Google Drive delivery

The seller selects Etsy files or Google Drive delivery in step 1. With Drive, Vizu stores original downloads in a dedicated product folder under `Vizu.ink`, shares only that product folder for anyone-with-link read access, and uploads `Your-downloads.pdf` to Etsy instead of the originals. The PDF includes the shop name, a thank-you message, a folder link and individual download links. Etsy listing photos/video continue to work normally.

Limits for Drive delivery: 25 files, 500 MiB per file, 2 GiB per listing. Files over 20 MiB upload directly to a temporary private R2 object, bypassing the frontend proxy. The server copies and validates that object before associating it with a listing, so a reusable upload URL cannot overwrite the final original. Large archives are not expanded in the browser; add smaller visual product files or listing photos for AI and mockups. Standalone SVG files remain original SVGs on Drive (Etsy-only delivery still ZIPs them).

## Google Cloud setup

1. In the Google Cloud project, enable **Google Drive API**.
2. Configure the OAuth consent screen for Vizu.ink with homepage `https://vizu.ink`, privacy page `https://vizu.ink/#privacy-policy`, support email and verified domain. Choose External for public access. In Testing, add each test seller to Test users.
3. Add the single scope `https://www.googleapis.com/auth/drive.file`. Vizu does not request full-drive or Gmail access.
4. Create **OAuth client ID → Web application**. Set the authorized redirect URI exactly to `https://vizu.ink/api/commerce/drive/callback/`.
5. For public launch, change the consent screen publishing status to Production and complete any Google-requested branding verification. External apps left in Testing normally have refresh tokens that expire after seven days for this scope.

## Railway variables

Set these on the **backend** service (and a separate commerce worker service if introduced), not in frontend/Vite public variables:

| Variable | Value |
| --- | --- |
| `GOOGLE_DRIVE_CLIENT_ID` | Web OAuth client ID from Google Cloud |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Its client secret |
| `GOOGLE_DRIVE_REDIRECT_URI` | `https://vizu.ink/api/commerce/drive/callback/` |
| `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` | Optional stable Fernet key; defaults to the existing `ETSY_TOKEN_ENCRYPTION_KEY` |

Do not rotate the encryption key without migrating stored ciphertext. No service account is needed; each seller connects their own Drive through Connections. Google credentials have no defaults and the feature remains visibly unconfigured until they are supplied.

## Private R2 bucket

The existing `ETSY_PRIVATE_BUCKET_NAME` must remain private. Add/merge a CORS rule allowing origin `https://vizu.ink`, method `PUT`, and headers `Content-Type` (or `*`); add localhost only to a development bucket. Direct upload URLs expire after 30 minutes. Add a lifecycle rule expiring objects with prefix `pending-products/` after one day. Preserve other CORS/lifecycle rules. Final objects under `products/` must not use this expiry rule.

## Persistence and recovery

Google-generated IDs are saved before creating folders/files. A retry checks the same IDs, sizes and SHA-256 metadata instead of duplicating completed uploads. Transfer completion is checked against Google's MD5 checksum. Etsy's uncertain draft-creation state remains protected from duplicate creation. Once Drive preparation starts, product files and delivery mode are frozen. Disconnecting or deleting a Vizu draft does not remove already shared Drive products, protecting existing purchases.

The PDF links do not use expiring presigned URLs. They have no configured expiry but require the seller to retain the files, Google account and sharing permissions. Google storage quotas, account/domain sharing restrictions and download throttling still apply. Anyone possessing a product link can forward it. This is link delivery, not per-buyer DRM.

Original files must be the seller's own eligible digital products. Vizu uploads a PDF as Etsy's downloadable file; it does not publish the Etsy draft automatically.

## Validation

Run `pip install -r backend/requirements-dev.txt`, then `python backend/manage.py test apps.commerce --noinput`. Tests cover OAuth state/PKCE/browser binding, scope denial, encrypted refresh, disconnect protection, account pinning, immutable direct uploads, delivery limits, resumable Drive transfer, PDF links/Unicode/pagination, and sending only the delivery PDF to Etsy. Live OAuth/upload still requires Google Cloud credentials and a seller consenting through the browser.

Sources: [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads), [Google OAuth web flow](https://developers.google.com/identity/protocols/oauth2/web-server), [sharing permissions](https://developers.google.com/workspace/drive/api/guides/manage-sharing), [Etsy digital listings](https://help.etsy.com/hc/en-us/articles/115015628347-How-to-Manage-Your-Digital-Listings).
