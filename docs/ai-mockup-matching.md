# Mockup matching evaluation — 2026-09-13

Real Gemini 3.1 Flash Lite calls through the production listing pipeline, using four original synthetic fixtures and fixed Etsy taxonomy. No Etsy publication or production account changes. Source-only evaluation reproduces analysis before mockup generation.

| Product | Recommended products | Duration |
| --- | --- | --- |
| Botanical wall art | frame, poster | 2345 ms |
| Space wall art | frame, poster | 2129 ms |
| Typography for apparel | t-shirt | 2449 ms |
| Botanical ZIP with preview | poster, frame | 2462 ms |

All calls returned valid listing data and canonical mockup tags. The model identified the visible motifs and typography, kept physical products out of the purchase contents, and preserved uncertainty about the ZIP contents. The ZIP description still suggests personal use without a confirmed license; sellers should review license wording. Latencies exclude queue waiting and real Etsy taxonomy network requests and are not a production SLA.

An initial four-case evaluation with gallery mockups took 2778–3286 ms but suggested overly broad additional applications. The final prompt prioritizes explicit intended uses and only the strongest matching products. It also avoids vague resolution claims.

Template metadata now uses the same canonical product vocabulary and stores product tags before scene tags. Existing templates are not bulk-retagged. Listing Etsy SEO tags remain separate from internal mockup matching tags.

Validation: 68 backend commerce tests (67 suite tests plus the added template-tagging integration test), 32 frontend commerce tests, production build. Coverage includes automatic analysis, unchanged-input reuse, retaining stage 2, quota enforcement, checkbox persistence, creator/date defaults and template ranking.

Reproduce: `python backend/manage.py evaluate_listing_ai --source-only --output output/ai-mockup-matching` with the configured Gemini key. Full reviewed results: `ai-mockup-matching-results.json`.
