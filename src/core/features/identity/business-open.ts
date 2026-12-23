import { AuthError, securityHeaders } from '@runeditrun/rer/modules/operator-auth';
import { businessOpen } from '@runeditrun/rer/internal/modules/operator-auth/accounts/business-open.mjs';
import { MAX_STATEMENT, openCookie } from '@runeditrun/rer/internal/modules/operator-auth/accounts/open-cookie.mjs';
import { constantEqual } from '@runeditrun/rer/internal/modules/operator-auth/crypto.mjs';
import { requirePost } from '@runeditrun/rer/internal/modules/operator-auth/http.mjs';
import { pageResponse } from '@runeditrun/rer/internal/modules/operator-auth/page.mjs';
import { publicRateLimit } from '../../platform/public-rate-limit';
import type { OrbitIdentity } from './auth';
import { guard, LIFETIME, ownerFence, readSessionToken, sha256, version, type OrbitPerson } from './store';

export const BUSINESS_OPEN_PATH = '/auth/business-open';
interface Grant { id: string; token_hash: string; operator_id: string; operator_version: number; issuer_origin: string; tool_origin: string; created_at: number; expires_at: number }
const invalid = () => new AuthError('invalid_or_expired', 400);

/**
 * The owner opens Orbit from the Business it is linked to. The Business writes a one-time grant into oa_business_opens
 * and posts it here. Base answers that first post; the second, from Orbit's own page, begins the owner's session.
 */
export function businessOpenResponse(request: Request, identity: OrbitIdentity): Promise<Response> {
  const { config, clock, store, hash, openProof } = identity;
  return opened(identity, async () => {
    const limited = request.method === 'POST' ? await publicRateLimit(store.db, request, clock()) : null;
    return limited ?? businessOpen({ clock, sessions: { hash }, ...(openProof ? { businessOpenProof: openProof } : {}),
      config: { origin: config.origin, local: config.local === true, secure: config.origin.startsWith('https://') },
      store: { first: (sql: string, args: unknown[] = []) => store.db.prepare(sql).bind(...args).first() },
    }).begin(request);
  });
}

/** The second post, at /auth/owner-signin. The caller has read the form and applied the shared limit. */
export function completeBusinessOpen(request: Request, input: Record<string, unknown>, identity: OrbitIdentity): Promise<Response> {
  const { config, clock, store, hash, openProof } = identity, { db } = store;
  return opened(identity, async () => {
    requirePost(request, config);
    const { businessOpen: id, signed, ...others } = input, now = clock();
    if (typeof id !== 'string' || Object.keys(others).length || signed !== undefined && (typeof signed !== 'string' || signed.length > MAX_STATEMENT)
      || !config.origin.startsWith('https://') || config.local) throw invalid();
    const grant = await db.prepare(`SELECT g.* FROM oa_business_opens g JOIN operators o ON o.id=g.operator_id
      WHERE g.id=? AND g.tool_origin=? AND g.consumed_at IS NULL AND g.operator_version=${version('o')} AND o.setup_owner=1 AND o.status='active'
      AND typeof(g.created_at)='integer' AND typeof(g.expires_at)='integer' AND g.created_at<=? AND g.expires_at>? AND g.expires_at-g.created_at BETWEEN 1 AND 60000`)
      .bind(id, config.origin, now, now).first<Grant>();
    // Base's first answer left this proof in the browser that carried the grant, so a copied form is worth nothing.
    const name = `__Host-business-open-${id.slice('business_open:'.length)}=`;
    const proofs = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(name));
    if (!grant || proofs.length !== 1 || !constantEqual(proofs[0]!.slice(name.length), await hash('business-open', JSON.stringify([grant.id, grant.token_hash,
      grant.operator_id, grant.operator_version, grant.issuer_origin, grant.tool_origin, grant.created_at, grant.expires_at])))) throw invalid();
    const current = await store.read(request, now);
    if (current && current.operator.id !== grant.operator_id) throw new AuthError('account_mismatch', 403);
    if (signed !== undefined) {
      const open = await openProof?.verify(signed as string, { openId: grant.id, at: Math.floor(now / 1000) });
      if (!open || open.iss !== grant.issuer_origin || open.aud !== config.origin) throw invalid();
    }
    const person = await store.person("o.id=? AND o.setup_owner=1 AND o.status='active'", grant.operator_id) as OrbitPerson | null;
    if (!person || person.version !== grant.operator_version) throw invalid();
    const result = await store.issue({ person, kind: 'native', now, returnTo: '/app', statements: [
      guard(db, ownerFence({ operator: person })),
      db.prepare('UPDATE oa_business_opens SET consumed_at=? WHERE id=? AND token_hash=? AND consumed_at IS NULL AND expires_at>?').bind(now, grant.id, grant.token_hash, now),
      guard(db, { sql: 'changes()=1', args: [] }),
      db.prepare("INSERT INTO identity_audit(action,operator_id,value,created_at) VALUES('owner:business-open',?,?,?)").bind(person.id, grant.id, now),
    ] });
    if (!result) throw invalid();
    const headers = new Headers({ ...securityHeaders(), Location: result.returnTo });
    headers.append('Set-Cookie', result.cookie);
    if (typeof signed === 'string') {
      const token = readSessionToken(new Request(config.origin, { headers: { cookie: result.cookie.split(';', 1)[0]! } }))!;
      headers.append('Set-Cookie', await openCookie({ config: { sessionMaxSeconds: LIFETIME.native / 1000 }, hash }, { hash: await sha256(token) }, grant.id, signed));
    }
    return new Response(null, { status: 303, headers });
  }, request.headers.get('sec-fetch-dest') === 'document');
}

/** A person who pressed Open reads why it did not work; everybody else gets the code. */
async function opened(identity: OrbitIdentity, answer: () => Promise<Response>, page = true): Promise<Response> {
  try { return await answer(); }
  catch (error) {
    if (!(error instanceof AuthError) || !page || error.code === 'not_found' || error.code === 'method_not_allowed') throw error;
    const other = error.code === 'account_mismatch';
    return pageResponse({ branding: identity.auth.presentation, status: error.status, heading: other ? 'You are signed in as somebody else' : 'Orbit could not be opened',
      content: other ? '<p>Your account has not changed. To open Orbit as the owner, sign out here first and open it again from the Business.</p><p><a href="/app">Go to your account</a></p>'
        : '<p>Go back to the Business and press Open again.</p>' });
  }
}
