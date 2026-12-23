import assert from 'node:assert/strict';
import {identityResponse} from '../../src/core/features/identity';
import {ownerSigninDigest} from '@runeditrun/rer/internal/modules/operator-auth/owner-signin-grant.mjs';
import type {PlatformBindings} from '../../src/core/platform/assets';

type Sign = (typ: string, claims: object) => Promise<string>;
const cookiesOf = (response: Response) => response.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');

/** The Business's side of an Open: its one-time grant in the store, and the two form posts the owner's browser makes. */
export async function businessOpenPosts(bindings: PlatformBindings, sign: Sign | null, {ownerId = 'business-owner', cookie = '', claims = {}}: {ownerId?: string; cookie?: string; claims?: object} = {}) {
  const origin = bindings.AUTH_ORIGIN!, issuer = bindings.RER_OWNER_CLAIM_ISSUER!, id = `business_open:${crypto.randomUUID()}`;
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), now = Date.now(), iat = Math.floor(now / 1000);
  await bindings.DB.prepare(`INSERT INTO oa_business_opens(id,token_hash,operator_id,operator_version,created_at,expires_at,issuer_origin,tool_origin)
    SELECT ?,?,o.id,o.version,?,?,?,? FROM oa_operators o JOIN oa_bootstrap b ON b.singleton=1 AND b.claim_id=o.id`)
    .bind(id, await ownerSigninDigest(token), now, now + 60_000, issuer, origin).run();
  const signed: Record<string, string> = sign ? {signed: await sign('rer-business-open+jwt', {v: 1, iss: issuer, aud: origin, installationId: bindings.RER_OWNER_CLAIM_INSTALLATION_ID,
    sub: ownerId, jti: id, iat, exp: iat + 60, ...claims})} : {};
  const post = async (path: string, from: string, fields: Record<string, string>, cookies: string) => (await identityResponse(new Request(origin + path, {method: 'POST',
    headers: {Origin: from, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/x-www-form-urlencoded', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', ...(cookies ? {Cookie: cookies} : {})},
    body: new URLSearchParams({...fields, ...signed})}), bindings, {ownerClaimed: async () => true}))!;
  return {
    begin: () => post('/auth/business-open', issuer, {token}, ''),
    complete: (first: Response) => post('/auth/owner-signin', origin, {businessOpen: id}, [cookiesOf(first), cookie].filter(Boolean).join('; ')),
  };
}

/** The cookies of an owner who just opened Orbit from the Business. */
export async function openedFromBusiness(bindings: PlatformBindings, sign: Sign | null, options: Parameters<typeof businessOpenPosts>[2] = {}) {
  const open = await businessOpenPosts(bindings, sign, options), first = await open.begin();
  assert.equal(first.status, 200, await first.clone().text());
  const done = await open.complete(first);
  assert.equal(done.status, 303, await done.clone().text());
  return cookiesOf(done);
}
