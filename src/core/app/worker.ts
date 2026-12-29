import {processMailchimpDeletions} from '../features/marketing/deletions';
import {processWorkflows} from '../features/workflows/engine';
import {processSlack} from '../features/slack/delivery';
import {dispatchSalesTaskReminders} from '../features/tasks';
import {mailOwnerEnquiries} from '../features/notifications/owner-enquiry-mail';
import { withDemo } from '@runeditrun/rer/modules/demo';
import { expireSignInRows } from '@runeditrun/rer/modules/operator-auth';
import { withFirstRun } from '@runeditrun/rer/modules/first-run';
import { seedDemo, demoOwner } from '../../demo';
import { staticAssetResponse } from '../../base/static-assets';
import { lobbyResponse } from '../../base/lobby';
import { claimedWhen, setupStateResponse } from '../../base/setup-state';
import { identity as editionIdentity } from '../../identity';
import { expireReplayCalls, isAgentDoorPath } from '../../base/modules/agent-door/index.ts';
const claimed = claimedWhen("SELECT 1 FROM operators WHERE setup_owner = 1 AND status = 'active'");
import {pollProviders} from '../features/capture/providers/service';
import {pollCalendarLinks} from '../features/capture/calendar-link/source';
import {receiveRoutedEmail} from '../features/capture/forward/inbound';
import { editorConfigurationResponse, editorOrigin } from "../features/editor/server";
import {embeddingOrigins} from '../features/forms/embedding';
import {archiveImportActive} from '../platform/archive-maintenance';
import {sweepArchiveTrash} from "../features/records/archive-erasure";
import {protectResponse} from "../platform/response-policy";
import {runHostedTimers,runRequestTimers} from "../features/outreach/scheduler";
import {flushStops} from '../features/outreach/company-mail';
import {createCompanyRelay} from '../platform/company-relay';
import {publicRateLimit} from "../platform/public-rate-limit";
import {createSourceSecurity} from "../platform/source-security";
import { createAIProvider } from "../features/assistance/provider";
import { firstRunComplete } from "../features/setup/repository";
import { setupHref, setupReturnTo } from "../features/setup/return-to";
import { companyProfile } from '../features/setup/company-profile';
import { applyCompanyProfile } from '../features/setup/company-repository';
import { companyLobby } from '../features/setup/company-lobby';
import {mailboxTransportResolver} from '../features/outreach/mailbox/transport';
import { createOutboundMail, customerMailStatus } from "../platform/outbound-mail";
import start from "@tanstack/react-start/server-entry";
import { createAssetStore, type PlatformBindings } from "../platform/assets";
import { createApp } from "./app";
import { identityConfig, identityResponse, operatorFromRequest, requireStepUp, SESSION_COOKIE } from "../features/identity";
import { devGate } from "@runeditrun/rer/modules/operator-auth";
import { publicDemoConfig } from "./mounts/public-config.server";
import { invitationLanding } from "../features/access/invitation-landing";
import { collaboratorLanding } from "../features/access/collaborator-home";
import { movedPage } from "./moved-pages";
import { OWNER_BACKUP_PATH, ownerBackupResponse } from "./owner-backup";
import { OWNER_CLAIM_STATUS_PATH, ownerClaimStatus } from '../features/identity/owner-claim-status';
import { optOutResponse } from '../features/outreach/opt-out-public';
import {approvedEmails, orbitAgentDoor, orbitBusinessSettings} from '../features/agent-door';
import {installationTrust} from '../features/agent-door/installation-trust';
import {settleOpenFacts} from '../features/ingestion/sales-join';
const worker = {
  async scheduled(_event:ScheduledController,bindings:PlatformBindings,context:ExecutionContext) {
    bindings=runtimeBindings(bindings);
    context.waitUntil(expireReplayCalls({options:{db:bindings.DB},now:Date.now}));
    context.waitUntil(runHostedTimers(bindings.DB,mailboxTransportResolver(bindings.DB,createOutboundMail(bindings),{security:createSourceSecurity(bindings),origin:bindings.AUTH_ORIGIN}),()=>approvedEmails(bindings,true)));context.waitUntil(sweepArchiveTrash(bindings.DB));context.waitUntil(expireSignInRows(bindings.DB));context.waitUntil(dispatchSalesTaskReminders(bindings.DB));context.waitUntil(mailOwnerEnquiries(bindings.DB,bindings));context.waitUntil(processWorkflows(bindings.DB));const security=createSourceSecurity(bindings);context.waitUntil(processMailchimpDeletions(bindings.DB,{security,origin:bindings.AUTH_ORIGIN}));context.waitUntil(processSlack(bindings.DB,{security,origin:bindings.AUTH_ORIGIN}));context.waitUntil(pollProviders(bindings.DB,security));if(security)context.waitUntil(pollCalendarLinks(bindings.DB,security));context.waitUntil(settleOpenFacts(bindings.DB));
  },
  // Cloudflare Email Routing delivers mail for the Orbit address here.
  async email(message:ForwardableEmailMessage,bindings:PlatformBindings){bindings=runtimeBindings(bindings);try{await receiveRoutedEmail(message,bindings.DB,{security:createSourceSecurity(bindings),address:bindings.CAPTURE_MAIL_ADDRESS});}finally{await flushStops(bindings.DB,createCompanyRelay(bindings));}},
  async fetch(request: Request, bindings: PlatformBindings, executionContext: ExecutionContext) {const answer=await handle(request,runtimeBindings(bindings),executionContext);
    // Whatever door recorded a stop, the company's mail relay hears of it at once.
    const relay=request.method==='GET'||request.method==='HEAD'?undefined:createCompanyRelay(bindings);if(relay)executionContext.waitUntil(flushStops(bindings.DB,relay));
    return protectResponse(answer,editorOrigin(bindings),request.method==='GET'&&/^\/p\/[a-z0-9][a-z0-9-]{0,79}$/.test(new URL(request.url).pathname)?await embeddingOrigins(bindings.DB):undefined);}
};
const configuredWorker = withFirstRun(worker, {
  content: companyProfile,
  apply: async (bindings: PlatformBindings) => {
    if (companyProfile) await applyCompanyProfile(bindings.DB, companyProfile);
  },
});
export default withDemo({
  ...worker,
  async fetch(request: Request, bindings: PlatformBindings, execution: ExecutionContext) {
    // The installer's readiness probe precedes the native owner claim, which creates the workspace.
    const ready = companyProfile && bindings.RER_DEMO !== '1' && await claimed(bindings.DB);
    return (ready ? configuredWorker : worker).fetch(request, bindings, execution);
  },
}, { seed: seedDemo, owner: demoOwner });
// rer dev and preview may serve a requested loopback origin; the saved local origin is never rewritten.
export function runtimeBindings(bindings: PlatformBindings): PlatformBindings {
  return bindings.AUTH_LOCAL === "true" && bindings.RER_DEV_ORIGIN ? { ...bindings, AUTH_ORIGIN: bindings.RER_DEV_ORIGIN } : bindings;
}
async function handle(request: Request, bindings: PlatformBindings, executionContext: ExecutionContext) {
    const url = new URL(request.url);
    const path = url.pathname;
    // A link visit is read-only: no sign-in, setup redirect, rate-counter write
    // or request-driven scheduler. The capability checks its saved origin.
    if(path.startsWith('/unsubscribe/'))return optOutResponse(request,bindings.DB);
    // The signed grant is this path's authentication, so it stands in front of host, setup and session guards.
    if(path===OWNER_CLAIM_STATUS_PATH)return ownerClaimStatus(request,bindings);
    const expectedHost = bindings.AUTH_ORIGIN ? new URL(bindings.AUTH_ORIGIN).host : undefined;
    if (expectedHost && url.host !== expectedHost && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return new Response("Not found", { status: 404 });
    const asset = await staticAssetResponse(request, bindings);
    if (asset) return asset;
    if (isAgentDoorPath(path) || path === '/api/rer/business-settings' || path.startsWith('/rer-business')) {
      try {
        const response = await orbitBusinessSettings(bindings).handle(request) ?? await orbitAgentDoor(bindings).handle(request);
        if (response) return response;
      } catch {return Response.json({code:'agent_door_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
    }
    const publicBindings = { DB: bindings.DB, AUTH_ORIGIN: bindings.AUTH_ORIGIN ?? '' };
    const state = await setupStateResponse(request, publicBindings, claimed);
    if (state) return state;
    // The Lobby is the same page for every visitor; a signed-in operator goes straight to the app instead.
    if (path === "/" && (request.method === "GET" || request.method === "HEAD") && (request.headers.get("cookie") ?? "").includes(`${SESSION_COOKIE}=`) && await operatorFromRequest(request, bindings)) return new Response(null, { status: 302, headers: { Location: "/app", "cache-control": "no-store" } });
    const lobby = await lobbyResponse(request, publicBindings, editionIdentity, claimed);
    if (lobby) return companyProfile && bindings.RER_DEMO !== '1' ? companyLobby(lobby, companyProfile) : lobby;
    if (path === "/api/editor/config") return editorConfigurationResponse(request, bindings);
    // The checkout's dev key gates its key exchange; a deployment has no key.
    const gate = devGate({ key: bindings.RER_DEV_KEY, origin: bindings.AUTH_ORIGIN ?? '', local: bindings.AUTH_LOCAL === "true" });
    const exchange = await gate?.exchange(request,identityConfig(bindings)?.branding);
    if (exchange) return exchange;
    if ((path === "/auth/magic-link" || path === "/auth/confirm" || path === "/auth/owner-signin") && request.method === "POST" && await archiveImportActive(bindings.DB)) return new Response(JSON.stringify({ error: "Orbit is restoring an archive. Try again shortly." }), { status: 503, headers: { "Content-Type": "application/json", "Retry-After": "30" } });
    const identity = await identityResponse(request, bindings, { waitUntil: promise => executionContext.waitUntil(promise), ownerClaimed: async () => Boolean(await bindings.DB.prepare("SELECT 1 FROM operators WHERE setup_owner=1").first()) });
    if (identity) return identity;
    if ((path === "/demo" || path === "/demo/") && !publicDemoConfig.enabled) return new Response("Not found", { status: 404 });
    try { const limited=await publicRateLimit(bindings.DB,request);if(limited)return limited; } catch {return new Response(JSON.stringify({error:"Database unavailable."}),{status:503,headers:{"Content-Type":"application/json"}});}
    if (path.startsWith(OWNER_BACKUP_PATH)) return ownerBackupResponse(request, bindings);
    if (path.startsWith("/p/") || path.startsWith("/delegation/") || path === "/health" || path === "/api" || path.startsWith("/api/")) {
      return createApp({ agentDoor:bindings.AUTH_ORIGIN ? orbitAgentDoor(bindings) : undefined, assets: createAssetStore(bindings), database: bindings.DB, agentErasureSecret: bindings.SESSION_SECRET, authenticate: r => operatorFromRequest(r, bindings), stepUp: (r, action, returnTo) => requireStepUp(r, bindings, action, returnTo), outboundMail: createOutboundMail(bindings), mailSettings: customerMailStatus(bindings), hosted:bindings.AUTH_LOCAL!=="true", aiProvider: createAIProvider(bindings), sourceSecurity: createSourceSecurity(bindings), formAbuse:{secret:bindings.SESSION_SECRET,turnstileSecret:bindings.ORBIT_FORM_TURNSTILE_SECRET}, captureOrigin:bindings.AUTH_ORIGIN, importDoor:installationTrust(bindings)?{setting:bindings.RER_IMPORT_DOOR}:undefined, captureMailAddress:bindings.CAPTURE_MAIL_ADDRESS, publicDemoEnabled: publicDemoConfig.enabled,  mailEventKeys:{eventKey:bindings.SENDGRID_WEBHOOK_PUBLIC_KEY,parseKey:bindings.SENDGRID_PARSE_PUBLIC_KEY,relaySecret:bindings.RER_MAIL_RELAY_SECRET}, deployment:{sourceSha:bindings.RER_DEPLOY_SOURCE,fingerprint:bindings.RER_DEPLOY_FINGERPRINT,versionId:bindings.RER_VERSION?.id} }).fetch(request, bindings, executionContext);
    }
    const setupPath = path === "/setup" || path === "/setup/";
    if (setupPath || path === "/app" || path.startsWith("/app/")) {
      const operator = await operatorFromRequest(request, bindings);
      if (!operator && /^\/app\/dashboards\/[^/]+$/.test(path)) {
        const signInUrl=new URL('/signin',url);signInUrl.searchParams.set('returnTo',path);
        const signIn=await identityResponse(new Request(signInUrl,{method:request.method==='HEAD'?'HEAD':'GET'}),bindings,{waitUntil:promise=>executionContext.waitUntil(promise),ownerClaimed:async()=>true});
        return new Response(signIn?.body??null,{status:401,headers:signIn?.headers});
      }
      if (!operator) return await invitationLanding(bindings.DB, url, request.method, bindings.AUTH_LOCAL === "true") ?? new Response(null, { status: 302, headers: { Location: `/signin?returnTo=${encodeURIComponent(setupPath ? setupHref(setupReturnTo(url.searchParams.get("returnTo"))) : path + url.search)}` } });
      // Unfinished first-run setup lives at /setup; a finished one continues to the page the person was opening.
      const complete = await firstRunComplete(bindings.DB);
      if (setupPath && complete) return new Response(null, { status: 302, headers: { Location: setupReturnTo(url.searchParams.get("returnTo")) } });
      if (!setupPath && !complete) return new Response(null, { status: 302, headers: { Location: setupHref(setupReturnTo(path + url.search)) } });
      // A collaborator signing in again (sign-in returns to /app), following an old link or typing an owner
      // page lands on the pages their profile can use instead of an owner page that refuses them.
      if (!setupPath) { const landing = await collaboratorLanding(bindings.DB, operator.operatorId, path); if (landing) return new Response(null, { status: 302, headers: { Location: landing } }); }
      if (!setupPath && (request.method === "GET" || request.method === "HEAD")) { const moved = await movedPage(bindings.DB, url, operator.operatorId); if (moved) return moved; }
      // While an archive is restored every page waits on Settings › Data, which shows the restore's progress.
      if(path!=="/app/settings/data"&&await archiveImportActive(bindings.DB))return new Response(null,{status:302,headers:{Location:"/app/settings/data"}});
      if(bindings.AUTH_LOCAL!=="true"&&request.method==='GET')executionContext.waitUntil(runRequestTimers(bindings.DB,mailboxTransportResolver(bindings.DB,createOutboundMail(bindings),{security:createSourceSecurity(bindings),origin:bindings.AUTH_ORIGIN}),()=>approvedEmails(bindings,true)));
    }
    return start.fetch(request);
}
