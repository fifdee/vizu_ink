import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createBackendProxy } from '../backendProxy.js';
import { paginationPath } from '../src/services/pagination.js';

async function listen(t, handler) {
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    return `http://127.0.0.1:${server.address().port}`;
}

test('private proxy preserves the public Django host, HTTPS, paths, auth and OAuth cookies', async t => {
    const upstream = await listen(t, (req, res) => {
        res.setHeader('Set-Cookie', 'etsy_oauth=test; HttpOnly; Secure; SameSite=Lax; Path=/api/commerce/etsy/');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ url: req.url, headers: req.headers }));
    });
    const app = express();
    app.use(createBackendProxy('https://api.vizu.ink', upstream));
    const origin = await listen(t, app);
    const response = await fetch(`${origin}/api/mockups/?page=2&search=mug`, {
        headers: { 'X-Forwarded-Proto': 'https', Authorization: 'Bearer test', Cookie: 'etsy_oauth=test' },
    });
    const data = await response.json();
    assert.equal(data.url, '/api/mockups/?page=2&search=mug');
    assert.equal(data.headers.host, 'api.vizu.ink');
    assert.equal(data.headers['x-forwarded-proto'], 'https');
    assert.equal(data.headers.authorization, 'Bearer test');
    assert.equal(data.headers.cookie, 'etsy_oauth=test');
    assert.match(response.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
});

test('public proxy remains usable without private networking', async t => {
    const upstream = await listen(t, (req, res) => res.end(req.headers.host));
    const app = express();
    app.use(createBackendProxy(upstream));
    const origin = await listen(t, app);
    assert.equal(await (await fetch(`${origin}/api/health/`)).text(), new URL(upstream).host);
});

test('pagination keeps every next page on the configured API despite upstream hostnames', () => {
    for (const prefix of ['https://api.vizu.ink/api', 'http://vizuink.railway.internal:8080/api', '/api', '']) {
        assert.equal(paginationPath(`${prefix}/mockups/?page=2&search=mug`, '/mockups/'), '/mockups/?page=2&search=mug');
    }
    assert.equal(paginationPath('https://api.vizu.ink/api/admin/mockups/?page=3', '/admin/mockups/'), '/admin/mockups/?page=3');
    assert.throws(() => paginationPath('https://unrelated.test/api/auth/user/', '/mockups/'), /Invalid pagination/);
});
