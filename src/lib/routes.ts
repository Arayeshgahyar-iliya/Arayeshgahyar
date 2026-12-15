/**
 * Centralized non-predictable portal route paths for role-restricted consoles.
 * Avoids exposing common guessable slugs (/admin, /owner, /barber-panel).
 */
export const PORTAL_ROUTES = {
  owner: '/ay-console-9f4k',
  admin: '/ay-ops-7r2v',
  barber: '/ay-studio-4p8w',
} as const;
