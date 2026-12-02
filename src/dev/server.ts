// Local dev identity. LOCAL-ONLY: vite.config.ts loads this entry for `vite dev`
// alone; the deployed main (src/core/app/worker.ts) never imports it, and
// `rer build` refuses output that contains this layer's marker.
import worker, { runtimeBindings } from '../core/app/worker';
import { cliSession } from './cli-session';
import {localSignIn} from './sign-in';
import {identityConfig, registerLocalSessionRequest} from '../core/features/identity/auth';
import {acceptLocalInvitation} from './invitation';
import {isScopedSessionLookup, localSessionRequest, scopedSessionResponse} from './scoped-session';
import {acceptPendingInvitations} from './pending-invitation';
import { devGate, devNotFound, isLoopbackHost, safeReturnTo } from '@runeditrun/rer/modules/operator-auth';
import { registerDevAdmission, devAdmitted } from '@runeditrun/rer/modules/operator-auth/dev-admission';
// @ts-expect-error Base's dev persona exchange is plain ESM.
import { redeemPersona } from '@runeditrun/rer/internal/modules/operator-auth/dev/persona-entry.mjs';
import { decorateLabel } from '@runeditrun/rer/modules/demo/label';
import { clearSessionCookie, sessionStore, sha256 } from '../core/features/identity/store';
import { createId } from '../core/shared/ids';
import type { PlatformBindings } from '../core/platform/assets';

export const DEV_LAYER_MARKER = 'rer-dev-layer:local-only-never-deploy';
const headers = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'x-rer-dev-layer': DEV_LAYER_MARKER };
const text = (status: number, body: string) => new Response(body, { status, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });

/**
 * Orbit's real roles as dev personas at `<as>@dev.localhost`, created only here:
 * a native full operator who sells, and an invited collaborator with the
 * read-only analyst profile, whose field access the owner controls.
 */
const PERSONAS = [
  { as: 'seller', role: 'admin', displayName: 'Dev seller' },
  { as: 'collaborator', role: 'member', displayName: 'Dev collaborator', profile: 'analyst' },
] as const;

type PersonaGrant = { as: string; email: string | null; expires: number; signature: string };
type DevGate = NonNullable<ReturnType<typeof devGate>>;

function managedInstallation(env: PlatformBindings & { RER_INSTALLATION_ID?: string; RER_MANAGEMENT_ORIGIN?: string }) {
  if (!env.RER_INSTALLATION_ID || !env.RER_MANAGEMENT_ORIGIN) return false;
  try { return !isLoopbackHost(new URL(env.RER_MANAGEMENT_ORIGIN).hostname); } catch { return true; }
}

async function identity(env: PlatformBindings) {
  const store = sessionStore(env.DB, { devAdmitted });
  const owner = (await store.person("o.setup_owner=1 AND o.status='active'"))?.email;
  const known=(await env.DB.prepare("SELECT email,display_name FROM operators WHERE status='active' AND setup_owner=0 AND email NOT IN('seller@dev.localhost','collaborator@dev.localhost') ORDER BY display_name,email").all<{email:string;display_name:string}>()).results;
  const everyone = () => [...(owner ? [{ as: 'owner', email: owner, role: 'owner', displayName:'Owner' }] : []), ...PERSONAS.map(p => ({ as: p.as, email: `${p.as}@dev.localhost`, role: p.role, displayName:p.as==='collaborator'?'Analyst collaborator':'Seller' })), ...known.map(person=>({as:person.email,email:person.email,displayName:person.display_name}))];
  return {
    store, everyone,
    list: () => [...everyone(), { as: 'signed-out' }],

  };
}

/** Creates a persona once, through the same tables and triggers Orbit's own invitations use. */
async function provision(db: D1Database, persona: typeof PERSONAS[number]) {
  const email = `${persona.as}@dev.localhost`, now = new Date().toISOString(), id = createId();
  const absent = 'NOT EXISTS(SELECT 1 FROM operators WHERE email=?)';
  if (!('profile' in persona)) {
    await db.prepare(`INSERT INTO operators(id,email,display_name,status,created_at,updated_at) SELECT ?,?,?,'active',?,? WHERE ${absent} AND EXISTS(SELECT 1 FROM access_workspaces)`)
      .bind(id, email, persona.displayName, now, now, email).run();
    return;
  }
  // A collaborator is recorded before its operator row, then accepts its invitation.
  await db.batch([
    db.prepare(`INSERT INTO access_collaborators(operator_id,invited_at) SELECT ?,? WHERE ${absent} AND EXISTS(SELECT 1 FROM access_workspaces)`).bind(id, now, email),
    db.prepare("INSERT INTO operators(id,email,display_name,status,created_at,updated_at) SELECT ?,?,?,'active',?,? WHERE EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=?)").bind(id, email, persona.displayName, now, now, id),
    db.prepare(`INSERT INTO access_invitations(id,workspace_id,email,role,invited_by,token_hash,expires_at,accepted_by,revoked_at,created_at)
      SELECT ?,w.id,?,?,(SELECT id FROM operators WHERE setup_owner=1),?,?,?,NULL,? FROM access_workspaces w WHERE EXISTS(SELECT 1 FROM operators WHERE id=?)`)
      .bind(crypto.randomUUID(), email, persona.profile, await sha256(crypto.randomUUID()), new Date(Date.now() + 86_400_000).toISOString(), id, now, id),
    db.prepare("INSERT INTO access_memberships(workspace_id,operator_id,role,status,created_at) SELECT w.id,?,?,'active',? FROM access_workspaces w WHERE EXISTS(SELECT 1 FROM operators WHERE id=?)").bind(id, persona.profile, now, id),
  ]);
}

async function enter(request: Request, env: PlatformBindings, gate: DevGate, grant?: PersonaGrant) {
  if (!grant && request.method !== 'GET') return text(405, 'Method not allowed');
  const url = new URL(request.url), as = grant?.as ?? url.searchParams.get('as') ?? 'owner', reply = new Headers(headers);
  // A harness presenting the key header also receives the browser cookie.
  if (!grant && !(request.headers.get('cookie') ?? '').includes(`${gate.cookieName}=`)) reply.append('set-cookie', await gate.setCookie());
  const { store, everyone } = await identity(env), now = Date.now();
  const chosen = everyone().find(entry => entry.as === as);
  if (grant && grant.email !== (as === 'signed-out' ? null : chosen?.email)) return devNotFound();
  if (as === 'signed-out') {
    await store.revokeToken(request, now);
    reply.append('set-cookie', clearSessionCookie());
    reply.set('location', '/');
    return new Response(null, { status: 303, headers: reply });
  }
  if (!chosen) return devNotFound();
  const declared = PERSONAS.find(entry => entry.as === as);
  if (declared) await provision(env.DB, declared);
  const person = await store.person('lower(o.email)=?', chosen.email);
  if (!person) return text(409, 'The owner that rer setup claimed is not in this database. Run rer setup.');
  if (person.status !== 'active') return text(403, `${as} is not an active operator in this workspace.`);
  const returnTo = grant ? '/app' : safeReturnTo(url.searchParams.get('returnTo')), destination = new URL(returnTo, url.origin);
  // An explicit invitation link is accepted by its landing page after sign-in.
  const invitationLanding = destination.pathname === '/app/access' && destination.searchParams.has('invitation');
  if (!declared && as !== 'owner' && !invitationLanding) await acceptPendingInvitations(env.DB, person.id);
  const existing = await store.read(request, now);
  if (grant || existing?.kind !== 'dev' || existing.operatorId !== person.id) {
    const issued = await store.issue({ person, kind: 'dev', now, freshProof: true });
    if (!issued) return text(409, 'The operator changed while signing in. Try again.');
    if (grant) return scopedSessionResponse(url.origin, gate, issued.cookie, returnTo);
    reply.append('set-cookie', issued.cookie);
  }
  reply.set('location', returnTo);
  return new Response(null, { status: 303, headers: reply });
}

export default {
  ...worker,
  async fetch(request: Request, original: PlatformBindings, execution: ExecutionContext): Promise<Response> {
    const env = runtimeBindings(original) as PlatformBindings & { RER_INSTALLATION_ID?: string; RER_MANAGEMENT_ORIGIN?: string }, path = new URL(request.url).pathname;
    if (managedInstallation(env)) {
      // Never admit a dev credential beside a managed installation.
      registerDevAdmission(null);
      registerLocalSessionRequest();
      if (env.RER_DEV_IDENTITY !== 'off') return text(503, 'Dev identity refuses to run beside RER_INSTALLATION_ID with a non-loopback RER_MANAGEMENT_ORIGIN. Remove those bindings from local settings or use rer dev --login.');
      return path === '/auth/dev/enter' || path === '/__dev/personas' || path === '/auth/local/cli-session' ? devNotFound() : worker.fetch(request, original, execution);
    }
    const gate = devGate({ key: env.RER_DEV_KEY, origin: env.AUTH_ORIGIN ?? '', local: env.AUTH_LOCAL === 'true' });
    registerDevAdmission(gate ? (r: Request) => isScopedSessionLookup(r) || gate.admits(r) : null);
    const localIdentity = gate && env.RER_DEV_IDENTITY !== 'off';
    registerLocalSessionRequest(localIdentity ? r => localSessionRequest(r, env, gate) : undefined);
    if (localIdentity && path === '/__dev/key') {
      const config = identityConfig(env);
      if (!config) return devNotFound();
      // The runtime supports the redeemer option ahead of the package's declaration.
      // @ts-expect-error Orbit uses the same scoped link exchange as Base's dev entry.
      return await gate.exchange(request, config.branding, {
        redeemPersona: (grant: PersonaGrant) => redeemPersona(request, grant, {
          key: env.RER_DEV_KEY, origin: config.origin, context: () => ({ config }),
          enter: () => enter(request, env, gate, grant),
        }),
      }) as Response;
    }
    if (path === '/auth/local/invitation') return localIdentity ? acceptLocalInvitation(request, env, gate) : devNotFound();
    if (path === '/auth/local/cli-session') return gate && env.RER_DEV_IDENTITY !== 'off' ? cliSession(request, env) : devNotFound();
    if (path === '/auth/dev/enter' || path === '/__dev/personas') {
      if (!gate || env.RER_DEV_IDENTITY === 'off' || !await gate.admits(request)) return devNotFound();
      return path === '/__dev/personas' ? Response.json((await identity(env)).list(), { headers }) : enter(request, env, gate);
    }
    if (path === '/signin' && gate && env.RER_DEV_IDENTITY !== 'off' && ['GET','HEAD','POST'].includes(request.method)) {
      return decorateLabel(await localSignIn(request,env,gate,async()=>(await identity(env)).everyone()), env.RER_DEMO === '1' ? 'Demo' : 'Dev');
    }
    const response = await worker.fetch(request, original, execution);
    if (!gate || request.method !== 'GET' || path.startsWith('/__dev/')) return response;
    return decorateLabel(response, env.RER_DEMO === '1' ? 'Demo' : 'Dev');
  },
} satisfies ExportedHandler<PlatformBindings>;
