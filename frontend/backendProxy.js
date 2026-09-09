import { createProxyMiddleware } from 'http-proxy-middleware';

export function createBackendProxy(backendUrl, internalUrl) {
    const publicOrigin = new URL(backendUrl);
    return createProxyMiddleware({
        target: internalUrl || backendUrl,
        // Keep Django's allowed public host when connecting over Railway's private network.
        changeOrigin: !internalUrl,
        ...(internalUrl ? { headers: { host: publicOrigin.host } } : {}),
        logger: console,
        secure: true,
    });
}
