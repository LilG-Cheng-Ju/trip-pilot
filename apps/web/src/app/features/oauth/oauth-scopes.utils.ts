import { TranslationKey } from '../../core/i18n/messages.en';

export interface OAuthScopeDescriptor {
  scope: string;
  labelKey: TranslationKey | null;
  descKey: TranslationKey | null;
  icon: string;
  accessLevel: 'read' | 'write';
}

const KNOWN_SCOPES: Readonly<Record<string, Omit<OAuthScopeDescriptor, 'scope'>>> = {
  'trips:read': {
    labelKey: 'oauth.scope.tripsRead.label',
    descKey: 'oauth.scope.tripsRead.desc',
    icon: 'luggage',
    accessLevel: 'read',
  },
  'trips:write': {
    labelKey: 'oauth.scope.tripsWrite.label',
    descKey: 'oauth.scope.tripsWrite.desc',
    icon: 'edit_calendar',
    accessLevel: 'write',
  },
  'expenses:read': {
    labelKey: 'oauth.scope.expensesRead.label',
    descKey: 'oauth.scope.expensesRead.desc',
    icon: 'receipt_long',
    accessLevel: 'read',
  },
  'expenses:write': {
    labelKey: 'oauth.scope.expensesWrite.label',
    descKey: 'oauth.scope.expensesWrite.desc',
    icon: 'payments',
    accessLevel: 'write',
  },
  'stats:read': {
    labelKey: 'oauth.scope.statsRead.label',
    descKey: 'oauth.scope.statsRead.desc',
    icon: 'flight_takeoff',
    accessLevel: 'read',
  },
};

/** Resolve display metadata for a Tripilot OAuth scope with safe fallback for unknown scopes. */
export function describeOAuthScope(scope: string): OAuthScopeDescriptor {
  const known = KNOWN_SCOPES[scope];
  if (known) {
    return { scope, ...known };
  }
  return {
    scope,
    labelKey: null,
    descKey: null,
    icon: 'key',
    accessLevel: scope.endsWith(':write') ? 'write' : 'read',
  };
}
