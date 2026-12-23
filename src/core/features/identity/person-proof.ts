import { AuthError } from '@runeditrun/rer/modules/operator-auth';
import { openFrom } from '@runeditrun/rer/internal/modules/operator-auth/accounts/open-cookie.mjs';
import type { OrbitIdentity } from './auth';
import { identityMailProvider } from './mail';
import type { PlatformBindings } from '../../platform/assets';

const FRESH = 10 * 60_000;

/**
 * Whether a session shows that its person is there. The installation claim, `rer signin` and the owner key show only
 * that somebody holds the deployment, and an agent can. What the person showed is in their own browser: in the session
 * token after a mailed link or an identity provider, in the Business's signed statement after an Open. The store can end
 * the answer and never give it.
 */
export async function provesPerson(identity: OrbitIdentity, request: Request): Promise<boolean> {
  const session = await identity.session(request);
  if (!session) return false;
  if (await identity.store.showedPerson(request, session.operator.id)) return true;
  const open = identity.openProof && session.operator.role === 'owner' && await openFrom({ hash: identity.hash }, request, session);
  return !!open && await identity.openProof!.verify(open.signed, { openId: open.openId, at: Math.floor(session.createdAt / 1000) }) !== null;
}

/**
 * The one question before a session makes something that outlives it, such as a key for an agent: a fresh confirmation,
 * or a sign-in in the last ten minutes that showed the person. An owner no mail reaches has none to give and is not asked.
 */
export async function provenNow(identity: OrbitIdentity, bindings: PlatformBindings, request: Request): Promise<boolean> {
  const session = await identity.session(request);
  if (!session) return false;
  if (!mailReaches(identity, bindings)) return true;
  return session.createdAt >= identity.clock() - FRESH && await provesPerson(identity, request) || await freshProof(identity, request);
}

/** Whether this session confirmed itself in the last ten minutes. */
export async function freshProof(identity: OrbitIdentity, request: Request): Promise<boolean> {
  try { await identity.auth.requireStepUp(request, 'credentials:mint'); return true; }
  catch (error) { if (error instanceof AuthError && error.code === 'step_up_required') return false; throw error; }
}

/** Local and demo mail is written down and reaches nobody. */
export const mailReaches = ({ config, mail }: OrbitIdentity, bindings: PlatformBindings) =>
  Boolean(mail && config.MAIL_FROM) && !config.local && bindings.RER_DEMO !== '1' && identityMailProvider(bindings) !== 'development';
