import { escapeHtml } from '../content/model';
import { publicProductConfig } from '../../app/mounts/public-config';
import { AuthError, createAuthHandler, createOperatorAuth, createOwnerKeyHandler, createSignInHandler, OWNER_KEY_PATH, OWNER_KEY_SIGNIN_PATH, ownerSigninRequest, securityHeaders, type AuthConfig, type MailSender } from '@runeditrun/rer/modules/operator-auth';
import { devAdmitted } from '@runeditrun/rer/modules/operator-auth/dev-admission';
import { hashToken, markedFor } from '@runeditrun/rer/internal/modules/operator-auth/crypto.mjs';
import { clearedOpenCookie } from '@runeditrun/rer/internal/modules/operator-auth/accounts/open-cookie.mjs';
import { businessOpenProof } from '../../../owner-claim/business-open.mjs';
import { installationTrust } from '../agent-door/installation-trust';
import { BUSINESS_OPEN_PATH, businessOpenResponse } from './business-open';
import { freshProof } from './person-proof';
import { ownerMailProofResponse } from './owner-mail-proof';
import { createDependencies } from '@runeditrun/rer/modules/dependencies';
import { identityMailSender } from './mail';
export { identityMailSender } from './mail';
import type { PlatformBindings } from '../../platform/assets';
import { createNativeAccounts } from './accounts';
import { createNativeProofs } from './proofs';
import { sessionStore, type Keyed } from './store';
import {OwnerClaimError} from '@runeditrun/rer/modules/owner-claim';
import {ownerClaimResponse} from './owner-claim';
import {ownerSigninResponse} from './owner-signin';
import {demoSignIn} from './demo-signin';
import {clientNetwork} from '../../platform/public-rate-limit';
import { pageResponse } from '@runeditrun/rer/internal/modules/operator-auth/page.mjs';

export const clientIp = (local: boolean) => (request: Request) => local ? 'loopback' : clientNetwork(request.headers.get('CF-Connecting-IP') ?? '');

const signInBranding = { productName: publicProductConfig.name, accentColor: '#16171d', signInPath: '/signin', theme: '/orbit-auth.css' };

/** Base operator-auth settings from the installation's bindings; null until the installation is configured. */
export function identityConfig(bindings: PlatformBindings, sender: MailSender | undefined = identityMailSender(bindings)): AuthConfig | null {
  const local = bindings.AUTH_LOCAL === 'true';
  if (!bindings.AUTH_ORIGIN || !bindings.SESSION_SECRET || !bindings.OWNER_EMAIL) return null;
  return {
    origin: new URL(bindings.AUTH_ORIGIN).origin, local,
    OWNER_EMAIL: bindings.OWNER_EMAIL.trim().toLowerCase(), SESSION_SECRET: bindings.SESSION_SECRET, SETUP_TOKEN: bindings.SETUP_TOKEN,
    ...(sender && bindings.MAIL_FROM ? { MAIL_FROM: bindings.MAIL_FROM } : {}),
    branding: signInBranding,
    linkSeconds: 15 * 60, limitWindowSeconds: 15 * 60, dependencies: true,
  };
}

// Only the dev entry point installs this adapter. A session-bound local proof may
// authorize Base's session lookup. The original request goes to every other auth operation.
let localSessionRequest: ((request: Request) => Promise<Request>) | undefined;
export function registerLocalSessionRequest(adapter?: typeof localSessionRequest) {
  localSessionRequest = adapter;
}

/** Base operator-auth composed over Orbit's native operators, sessions and proofs for one request. */
export function createOrbitIdentity(bindings: PlatformBindings, options: { waitUntil?: (promise: Promise<unknown>) => void; clock?: () => number; mailSender?: MailSender } = {}) {
  const mail = options.mailSender ?? identityMailSender(bindings), config = identityConfig(bindings, mail);
  if (!config) return null;
  const hash: Keyed = (purpose, value) => hashToken(config.SESSION_SECRET, purpose, value);
  const clock = options.clock ?? Date.now, store = sessionStore(bindings.DB, { devAdmitted, hash });
  const accounts = createNativeAccounts(store, { clock });
  const hostedOwnerEmail = !config.local && bindings.RER_DEMO !== '1' ? config.OWNER_EMAIL : undefined;
  // The link being confirmed says itself that it was mailed to its person; one written into the store by hand does not.
  let confirming: unknown;
  const mailed = (person: string) => markedFor(hash, 'link:' + person, confirming);
  const base = createOperatorAuth({
    db: bindings.DB, config, accounts, proofs: createNativeProofs(store, hostedOwnerEmail, mailed), clientIp: clientIp(config.local === true), clock,
    ...(mail ? { mailSender: mail } : {}), ...(options.waitUntil ? { waitUntil: options.waitUntil } : {}),
  });
  const sessionRequest = async (request: Request) => localSessionRequest ? localSessionRequest(request) : request;
  const auth = {
    ...base,
    getSession: async (request: Request) => base.getSession(await sessionRequest(request)),
    confirmLink: (request: Request, input: { token: string }) => { confirming = input?.token; return base.confirmLink(request, input); },
  };
  return { auth, accounts, store, config, clock, mail, hash,
    /** The admitted session together with its digest, which only the server uses. */
    session: async (request: Request) => await auth.getSession(request) ? store.read(await sessionRequest(request), clock()) : null,
    /** Checks what a linked Business signs about its owner; an unlinked installation has none. */
    get openProof() {
      const trust = installationTrust(bindings);
      return trust && businessOpenProof({ db: bindings.DB, trust });
    } };
}
export type OrbitIdentity = NonNullable<ReturnType<typeof createOrbitIdentity>>;

// PUBLIC-003: before an installation has its sign-in settings the page says so; the auth API refuses.
/** A sign-in page with no way in yet: it says why and presents no credential field (PUBLIC-003). */
const noWayIn = (message: string, method = 'GET'): Promise<Response> => pageResponse({ branding: signInBranding, heading: 'Sign in', content: `<p role="alert">${message}</p><p><a href="/auth/owner-key/signin">Sign in with your owner key</a></p><p><a href="/">Home</a></p>`, method });
const unconfigured = (path: string) => path === '/signin'
  ? noWayIn('Sign-in is not configured for this installation yet. Ask the person who runs it to finish its setup.')
  : Response.json({ error: 'auth_unconfigured' }, { status: 503, headers: securityHeaders() });
/** Signing out also drops what a Business signed about the last Open in this browser. */
function withOpenCleared(response: Response) {
  if (response.ok || response.status === 303) response.headers.append('Set-Cookie', clearedOpenCookie);
  return response;
}
const formPost = (request: Request) => (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase() === 'application/x-www-form-urlencoded';

/**
 * Orbit's identity front door: the shared sign-in page, Base's /auth routes,
 * provider linking under /.well-known, and sign-out. Null for other paths.
 */
export async function identityResponse(request: Request, bindings: PlatformBindings, options: { waitUntil?: (promise: Promise<unknown>) => void; clock?: () => number; ownerClaimed: () => Promise<boolean>; mailSender?: MailSender }): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (path !== '/signin' && !path.startsWith('/auth/') && !path.startsWith('/.well-known/rer-')) return null;
  try {
    const identity = createOrbitIdentity(bindings, options);
    if (!identity) return unconfigured(path);
    const proof = await ownerMailProofResponse(request, { bindings, identity });
    if (proof) return proof;
    const { auth, config } = identity;
    if (bindings.RER_DEMO === '1' && (path === '/signin' && request.method === 'GET' || path === '/auth/demo/enter')) return await demoSignIn(request, identity);
    if (path === '/auth/owner-claim') return await ownerClaimResponse(request, bindings, identity);
    // The owner opens Orbit from the Business it is linked to; the second step is a post to /auth/owner-signin.
    if (path === BUSINESS_OPEN_PATH) return await businessOpenResponse(request, identity);
    if (path === '/auth/owner-signin') return await ownerSigninResponse(request, identity);
    // The owner key (Base): the signed-in owner makes it at /auth/owner-key and signs in with it at /auth/owner-key/signin,
    // with mail off and no rer signin link, through the same owner grant /auth/owner-signin consumes.
    if (path === OWNER_KEY_PATH || path === OWNER_KEY_SIGNIN_PATH) return await createOwnerKeyHandler({ db: bindings.DB, config: { origin: config.origin, local: config.local, branding: { ...auth.presentation } },
      async owner(request) { const session = await auth.getSession(request); return session?.operator.role === 'owner' && session.operator.status === 'active' ? session.operator.id : null; },
      freshProof: request => freshProof(identity, request), mailedProof: Boolean(identity.mail && config.MAIL_FROM), clock: identity.clock,
      record: ({ id, action, now }) => bindings.DB.prepare('INSERT INTO identity_audit(action,operator_id,value,created_at) SELECT ?,operator_id,id,? FROM oa_owner_signins WHERE id=?').bind(action, now, id),
      signIn: (request, token) => ownerSigninResponse(ownerSigninRequest(request, token), identity) })(request);
    // PUBLIC-003: without sign-in mail and no linked provider there is no way in, so the page
    // says so and presents no credential field (Base's page always offers the email form).
    if (path === '/signin' && ['GET', 'HEAD'].includes(request.method) && !config.MAIL_FROM && !(await auth.providers?.list() ?? []).some(p => p.visible)) {
      const refusedProvider=['oidc_admission_denied','oidc_provider_required','oidc_sign_in_disabled'].includes(new URL(request.url).searchParams.get('notice')??'');
      // Mail off (MAIL_PROVIDER=none): the owner's way in is a one-time link from `rer signin`.
      const mailOff=bindings.MAIL_PROVIDER?.trim()==='none';
      return noWayIn((refusedProvider?'Provider sign-in was refused. ':'')+(mailOff?`Sign-in email is off for ${escapeHtml(publicProductConfig.name)}. Its owner signs in with their owner key.`:'Sign-in email is not available right now. Ask the person who runs this app to check its mail settings.'), request.method);
    }
    // Links from Orbit's retired sign-in engine cannot be redeemed; offer a new one.
    if (path === '/auth/verify') return new Response(null, { status: 303, headers: { ...securityHeaders(), Location: '/signin' } });
    // A sign-out form posted before hydration gets the sign-in page back; scripts get Base's 204.
    if (path === '/auth/signout' && request.method === 'POST' && formPost(request)) {
      const result = await auth.signOut(request);
      return withOpenCleared(new Response(null, { status: 303, headers: { ...securityHeaders(), 'Set-Cookie': result.cookie, Location: '/signin?notice=signed_out' } }));
    }
    if (path === '/auth/signout') return withOpenCleared((await createAuthHandler(auth)(request))!);
    const dependencies = await createDependencies({ db: bindings.DB, origin: config.origin, name: publicProductConfig.name, provider: bindings.IDENTITY_PROVIDER, local: config.local, auth }).handle(request);
    return dependencies ?? await createSignInHandler(auth, {
      setup: async () => bindings.SETUP_TOKEN && !await options.ownerClaimed() ? { instructions: 'Use the setup token from your installation to claim the first owner.' } : null,
    })(request) ?? await createAuthHandler(auth)(request);
  } catch (error) {
    const known = error instanceof AuthError || error instanceof OwnerClaimError;
    return Response.json({ error: known ? error.code : 'auth_unavailable' }, { status: known ? error.status : 503, headers: securityHeaders() });
  }
}
