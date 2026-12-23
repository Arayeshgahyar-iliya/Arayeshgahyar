import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { registerAdminDashboardRoutes } from './admin/dashboard';
import { registerAdminSalonRoutes } from './admin/salons';
import { registerAdminSalonOperationRoutes } from './admin/salonOperations';
import { registerAdminNeighborhoodRoutes } from './admin/neighborhoods';
import { registerAdminPartnerRoutes } from './admin/partners';
import { registerAdminStoreRoutes } from './admin/store';
import { registerAdminPaymentRoutes } from './admin/payments';
import { registerAdminSupportRoutes } from './admin/support';
import { registerAdminSettingsRoutes } from './admin/settings';
import { registerAdminSeoRoutes } from './seo';

export function buildAdminRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  registerAdminDashboardRoutes(router);
  registerAdminSalonRoutes(router);
  registerAdminSalonOperationRoutes(router);
  registerAdminNeighborhoodRoutes(router);
  registerAdminPartnerRoutes(router);
  registerAdminStoreRoutes(router);
  registerAdminPaymentRoutes(router);
  registerAdminSupportRoutes(router);
  registerAdminSettingsRoutes(router);
  registerAdminSeoRoutes(router);

  return router;
}
