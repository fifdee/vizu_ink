import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Determine Backend URL
// Prioritize BACKEND_URL, fallback to VITE_API_URL (stripping /api if present), then localhost
let backendUrl = process.env.BACKEND_URL || process.env.VITE_API_URL || 'http://localhost:8000';

// If URL ends with /api, strip it to get the root (because templates are at root)
if (backendUrl.endsWith('/api')) {
    backendUrl = backendUrl.slice(0, -4);
} else if (backendUrl.endsWith('/api/')) {
    backendUrl = backendUrl.slice(0, -5);
}

// Remove trailing slash if present for consistency
if (backendUrl.endsWith('/')) {
    backendUrl = backendUrl.slice(0, -1);
}

const BACKEND_URL = backendUrl;

console.log(`Starting frontend server...`);
console.log(`- Port: ${PORT}`);
console.log(`- Backend Root: ${BACKEND_URL}`);

// Middleware: Enforce trailing slash for SEO routes (Templates)
app.use((req, res, next) => {
    if (req.path.startsWith('/templates') && !req.path.endsWith('/')) {
        const query = req.url.slice(req.path.length);
        res.redirect(301, req.path + '/' + query);
        return;
    }
    next();
});

// Proxy Configuration
const seoProxy = createProxyMiddleware({
    target: BACKEND_URL,
    changeOrigin: true,
    logger: console,
    // Ensure we don't verify SSL if internal/self-signed (optional, but safe for some setups)
    secure: false
});

// Custom Proxy Routing to prevent path stripping
app.use((req, res, next) => {
    const path = req.path;
    const shouldProxy = path.startsWith('/templates') ||
        path.startsWith('/api') ||
        path === '/sitemap.xml' ||
        path === '/robots.txt';

    if (shouldProxy) {
        return seoProxy(req, res, next);
    }
    next();
});

// Serve Static Files
app.use(express.static(path.join(__dirname, 'dist')));

// SPA Fallback: Serve index.html for any other route
app.get(/.*/, (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
