import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8000';

console.log(`Starting frontend server...`);
console.log(`- Port: ${PORT}`);
console.log(`- Backend: ${BACKEND_URL}`);

// Proxy SEO routes to Backend
const seoProxy = createProxyMiddleware({
    target: BACKEND_URL,
    changeOrigin: true,
    logger: console
});

app.use('/templates', seoProxy);
app.use('/sitemap.xml', seoProxy);
app.use('/robots.txt', seoProxy);
app.use('/api', seoProxy); // Keep API proxying just in case

// Serve Static Files
app.use(express.static(path.join(__dirname, 'dist')));

// SPA Fallback: Serve index.html for any other route
app.get(/.*/, (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
