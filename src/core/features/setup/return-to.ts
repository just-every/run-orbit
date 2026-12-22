import { safeReturnTo } from '@runeditrun/rer/modules/operator-auth';

const app = /^\/app(?:[/?#]|$)/;

/** The Orbit page a person was opening when first-run setup stopped them. Anything else opens the app. */
export function setupReturnTo(value: unknown): string {
  const path = safeReturnTo(value);
  return app.test(path) ? path : '/app';
}

/** The setup page, remembering where the person was going. */
export function setupHref(returnTo: string, error?: string): string {
  const query = new URLSearchParams({ ...(error ? { error } : {}), ...(returnTo === '/app' ? {} : { returnTo }) }).toString();
  return query ? `/setup?${query}` : '/setup';
}
