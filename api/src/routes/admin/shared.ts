import { Hono } from 'hono';
import { hasEffectivePermission } from '../../security';
import type {
  AppVariables,
  AuthUser,
  Env,
} from '../../types';

export type AdminRouter = Hono<{ Bindings: Env; Variables: AppVariables }>;

export function hasPerm(user: AuthUser, perm: string): boolean {
  return hasEffectivePermission(user, perm);
}
