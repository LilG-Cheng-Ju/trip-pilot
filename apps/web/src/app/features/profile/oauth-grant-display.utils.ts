import { TranslationKey } from '../../core/i18n/messages.en';

export type GrantBrandKind = 'gemini' | 'chatgpt' | 'claude' | 'generic';

export interface OAuthScopeSummaryEntry {
  readonly key: string;
  readonly labelKey: TranslationKey | null;
  readonly fallbackLabel?: string;
}

/** Infer a known AI platform brand icon from the OAuth client's self-reported client_name. */
export function resolveGrantBrandKind(clientName: string): GrantBrandKind {
  const normalized = clientName.trim().toLowerCase();
  if (normalized.includes('claude') || normalized.includes('anthropic')) {
    return 'claude';
  }
  if (normalized.includes('chatgpt') || normalized.includes('openai')) {
    return 'chatgpt';
  }
  if (normalized.includes('gemini') || normalized.includes('google')) {
    return 'gemini';
  }
  return 'generic';
}

/**
 * Collapse granular read/write OAuth scopes into a calm, domain-level summary
 * (e.g., trips:read + trips:write -> "Trips (Edit)") while preserving unknown scopes.
 */
export function summarizeOAuthScopes(
  scopes: readonly string[],
): readonly OAuthScopeSummaryEntry[] {
  const set = new Set(scopes);
  const entries: OAuthScopeSummaryEntry[] = [];

  if (set.has('trips:write')) {
    entries.push({ key: 'trips', labelKey: 'profile.oauthScopeTripsEdit' });
  } else if (set.has('trips:read')) {
    entries.push({ key: 'trips', labelKey: 'profile.oauthScopeTripsRead' });
  }

  if (set.has('expenses:write')) {
    entries.push({ key: 'expenses', labelKey: 'profile.oauthScopeExpensesEdit' });
  } else if (set.has('expenses:read')) {
    entries.push({ key: 'expenses', labelKey: 'profile.oauthScopeExpensesRead' });
  }

  if (set.has('stats:read')) {
    entries.push({ key: 'stats', labelKey: 'profile.oauthScopeStatsRead' });
  }

  const known = new Set([
    'trips:read',
    'trips:write',
    'expenses:read',
    'expenses:write',
    'stats:read',
  ]);
  for (const scope of scopes) {
    if (!known.has(scope)) {
      entries.push({ key: scope, labelKey: null, fallbackLabel: scope });
    }
  }

  return entries;
}
