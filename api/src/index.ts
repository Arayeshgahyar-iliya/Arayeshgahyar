import { Hono } from 'hono';
import { buildAdminRoutes } from './routes/admin';
import { buildAuthRoutes } from './routes/auth';
import { buildBarberRoutes } from './routes/barber';
import { buildMediaRoutes } from './routes/media';
import { buildOwnerRoutes } from './routes/owner';
import { buildPublicRoutes } from './routes/public';
import { buildPublicSeoRoutes } from './routes/seo';
import { buildTelegramRoutes } from './routes/telegram';
import { attachAuthContext, csrfOriginGuard } from './security';
import type { AppVariables, Env } from './types';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>().basePath('/api/v1');

app.use('*', csrfOriginGuard);
app.use('*', attachAuthContext);

app.route('/auth', buildAuthRoutes());
app.route('/media', buildMediaRoutes());
app.route('/barber', buildBarberRoutes());
app.route('/admin', buildAdminRoutes());
app.route('/owner', buildOwnerRoutes());
app.route('/telegram', buildTelegramRoutes());
app.route('/seo', buildPublicSeoRoutes());
app.route('/', buildPublicRoutes());

app.onError((error, c) => {
  console.error('Worker error:', error instanceof Error ? error.name : 'unknown');
  return c.json({ error: 'server_error', message: 'خطای داخلی سرور رخ داد.' }, 500);
});

export default app;
