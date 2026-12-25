/** Legal tab ids + policy version, kept apart from the full legal texts
 * (src/data/legalPolicies.ts) so they stay out of the first-load bundle. */
export type LegalTabId = 'terms' | 'privacy' | 'cookies' | 'payment';
export const CURRENT_POLICY_VERSION = '2026-12-v3';
