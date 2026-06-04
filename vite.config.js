const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-eval' blob: https://overlay.localhost:18200",
  "connect-src 'self' http://localhost:8169 ws://localhost:8169 https://desktop.enhancelabs.ai:15123 wss://desktop.enhancelabs.ai:15123 https://overlay.localhost:18200"
].join("; ");

export default {
  server: {
    host: "127.0.0.1",
    port: 4257,
    strictPort: true
  },
  plugins: [
    {
      name: "platform-smoke-csp",
      configureServer(server) {
        server.middlewares.use((_, res, next) => {
          res.setHeader("Content-Security-Policy", csp);
          res.setHeader("X-Platform-Smoke-CSP", "strict-enough");
          next();
        });
      }
    }
  ]
};

