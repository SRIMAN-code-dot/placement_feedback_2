const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const cfg = require('./config/env');
const { requireCustomHeader } = require('./middleware/csrf');
const { notFoundApi, errorHandler } = require('./middleware/errorHandler');

const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const catalogRoutes = require('./routes/catalog.routes');
const internshipRoutes = require('./routes/internships.routes');
const adminRoutes = require('./routes/admin.routes');

async function createApp({ httpServer, enableVite = !cfg.IS_PROD } = {}) {
  const app = express();
  let viteServer = null;

  if (cfg.TRUST_PROXY) {
    app.set('trust proxy', /^\d+$/.test(cfg.TRUST_PROXY) ? Number(cfg.TRUST_PROXY) : cfg.TRUST_PROXY);
  }
  app.disable('x-powered-by');

  let useViteDev = false;
  if (enableVite) {
    try {
      const { createServer } = await import('vite');
      viteServer = await createServer({
        configFile: path.join(cfg.FRONTEND_DIR, 'vite.config.js'),
        root: cfg.FRONTEND_DIR,
        server: {
          middlewareMode: true,
          hmr: httpServer ? { server: httpServer } : false,
          allowedHosts: true,
        },
        appType: 'spa',
      });
      useViteDev = true;
    } catch (err) {
      console.warn('[App] Vite dev middleware unavailable, falling back to built frontend/dist:', err.message);
    }
  }

  const scriptSrc = ["'self'", "'wasm-unsafe-eval'", 'https://accounts.google.com/gsi/client'];
  const connectSrc = ["'self'", 'https://accounts.google.com/gsi/'];
  if (useViteDev) {
    scriptSrc.push("'unsafe-inline'");
    connectSrc.push('ws:', 'wss:');
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': scriptSrc,
          'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
          'img-src': [
            "'self'", 'data:', 'blob:', 'https://*.googleusercontent.com',
            'https://internshala-uploads.internshala.com', 'https://www.rubrik.com/images/favicon/',
            'https://d8it4huxumps7.cloudfront.net/images/partners/', 'https://www.gatewaysoftwaresolutions.com/assets/',
            'https://www.nitk.ac.in/design-system/images/', 'https://www.codizious.com/img/',
            'https://www.gunadhyasoft.com/assets/images/logo/',
            'https://cdn.prod.website-files.com/634fc5026f66af518e897c77/',
            'https://cdnmediaassets.eurofins.com/eurofins-corporate/',
          ],
          'font-src': ["'self'", 'data:'],
          'connect-src': connectSrc,
          'worker-src': ["'self'", 'blob:'],
          'object-src': ["'self'"],
          'frame-src': ["'self'", 'https://accounts.google.com/gsi/'],
          'frame-ancestors': ["'self'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  require('./services/observability')(app);
  app.use('/api', require('./middleware/capacity'));
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use('/api', requireCustomHeader);

  app.use('/api', healthRoutes);
  app.use('/api', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api', internshipRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', notFoundApi);

  if (useViteDev && viteServer) {
    app.use(viteServer.middlewares);
  } else if (fs.existsSync(cfg.FRONTEND_DIST_DIR)) {
    app.use(
      express.static(cfg.FRONTEND_DIST_DIR, {
        maxAge: cfg.IS_PROD ? '1h' : 0,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.woff2') || filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.set('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    const indexHtml = path.join(cfg.FRONTEND_DIST_DIR, 'index.html');
    app.get(/^(?!\/api).*/, (req, res, next) => {
      if (!fs.existsSync(indexHtml)) return next();
      return res.sendFile(indexHtml);
    });
  }

  app.use(errorHandler);

  return {
    app,
    async close() {
      if (viteServer) await viteServer.close();
    },
  };
}

module.exports = { createApp };
