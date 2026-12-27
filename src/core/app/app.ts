import {zoomSettingsRoutes,zoomMeetingRoutes} from '../features/zoom/routes';
import {zoomWebhookRoutes} from '../features/zoom/webhook';
import {createPipedriveRoutes} from '../features/imports/pipedrive/routes';
import {obligationRoutes} from '../features/obligations/routes';
import type {AgentDoor} from '../../base/modules/agent-door/index.ts';
import {workflowRoutes} from '../features/workflows/routes';
import {directNotificationAction,notificationDatabase} from '../features/notifications/direct-action';
import {repairImportedContacts} from '../features/imports/erasure';
import {retireMissingContacts} from '../features/workflows/contact-repair';
import {collectWorkflowRuns} from '../features/workflows/engine';
import {apiCredentialRoutes} from '../features/api/routes';
import {publicApiRoutes} from '../features/api/public-routes';
import {entryPrivacyRoutes} from '../features/records/entry-privacy';
import {callEventRoutes,callRoutes} from '../features/calls/routes';
import type {Clock} from '../platform/clock';
import {createSlackEventRoutes} from '../features/slack/events';
import {createSlackRoutes} from '../features/slack/routes';
import {createSlackActionRoutes} from '../features/slack/actions';
import {processSlack} from '../features/slack/delivery';
import {mailchimpHandoffRoutes,mailchimpSettingsRoutes} from '../features/marketing/routes';
import {mailchimpWebhookRoutes} from '../features/marketing/webhook';
import {mailchimpDeletionProcessing} from '../features/marketing/deletions';
import {createSwitchOnRoutes} from '../features/switch-on/routes';
import {createLibraryRoutes} from '../features/drafts/library-routes';
import {createSalesTaskRoutes} from '../features/tasks';
import {createRelationshipRoutes} from '../features/relationships';
import type {ProviderFetch} from '../features/capture/providers/config';
import { createImportRoutes } from '../features/imports/routes';
import { importGuard } from '../features/imports/closed';
import {createCaptureRoutes} from '../features/capture/routes';
import {createForwardInboundRoutes} from '../features/capture/forward/inbound';
import {AccessError} from '../features/access/errors';
import {createFoldRoutes} from './mounts/fold';
import {createPublicFormRoutes} from '../features/forms/public-routes';
import type {FormAbuseOptions} from '../features/forms/abuse';
import {FormService} from '../features/forms/service';
import {collaboratorNativeBoundary} from '../features/access/native-boundary';
import {delegationRoutes} from '../features/delegation/routes';
import {nativeDelegationRoutes} from '../features/delegation/native';
import { boundedRequestBody, RequestBodyTooLarge } from "../platform/bounded-request-body";
import {archiveImportActive,archiveMaintenanceMessage} from '../platform/archive-maintenance';
import {processEvaluationJobs} from "../features/workbench/evaluation-repository";
import {createMailEventRoutes} from "../features/outreach/provider-routes";
import {createRecordsRoutes} from "../features/records/routes";
import {createSettingsRoutes} from "../features/settings/routes";
import { createSetupRoutes } from "../features/setup/routes";
import {createSignalIngress,createSourceRoutes} from "../features/ingestion/routes";
import type {SourceSecurity} from "../platform/source-security";
import { readyToSend, type CustomerMailStatus, type OutboundMail } from "../platform/outbound-mail";
import {mailboxTransportResolver} from '../features/outreach/mailbox/transport';
import { createWorkbenchRoutes } from "../features/workbench/routes";
import { Hono, type MiddlewareHandler } from "hono";
import {runRequestTimers} from '../features/outreach/scheduler';
import {optOutResponse} from '../features/outreach/opt-out-public';

import { createDraftRoutes } from "../features/drafts";
import type { AuthenticatedOperator } from "../features/identity";
import type { StepUpAction } from "@runeditrun/rer/modules/operator-auth";
import type { AssetStore } from "../platform/assets";
import { createDependencies } from "./dependencies";

import { createNotificationRoutes } from "../features/notifications/routes";
import { createPublicDemoRoutes } from "../features/public/routes";
import { createAssistanceRoutes } from "../features/assistance/routes";
import { createTodayRoutes } from "../features/today/routes";
import { createReviewRoutes } from "../features/today/review-summary";
import { createRiskRoutes } from "../features/risks/routes";
import type { AIProvider } from "../features/assistance/provider";

type AppEnvironment = {
  Variables: { operator: AuthenticatedOperator };
};

// createApp is called per request. Keep the same wrapper for each binding
// so one Worker can recognise history it has already inspected. The actor
// is scoped to the current transaction by notificationDatabase.
const databases=new WeakMap<D1Database,D1Database>();

export function createApp(input: { agentDoor?:AgentDoor; clock?:Clock; assets: AssetStore; database: D1Database; authenticate: (request: Request) => Promise<AuthenticatedOperator | undefined>; stepUp: (request: Request, action: StepUpAction, returnTo?: string) => Promise<Response | null>; outboundMail?: OutboundMail; mailSettings?: CustomerMailStatus; hosted?:boolean; aiProvider?: AIProvider; sourceSecurity?: SourceSecurity; captureOrigin?:string; /** The owner's import switch, in an Orbit linked to a Business. */ importDoor?:{setting?:string}; captureFetch?:ProviderFetch; pipedriveFetch?:ProviderFetch; pipedriveNow?:()=>number; formAbuse?:FormAbuseOptions; captureMailAddress?:string; mailEventKeys?: {eventKey?:string;parseKey?:string;relaySecret?:string}; publicDemoEnabled?: boolean; agentErasureSecret?: string; deployment?: { sourceSha?: string; fingerprint?: string; versionId?: string } }) {
  const database=databases.get(input.database)??notificationDatabase(input.database);
  databases.set(input.database,database);
  input={...input,database};
  const mail=mailboxTransportResolver(input.database,input.outboundMail,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch});
  const app = new Hono<AppEnvironment>();
  const dependencies = createDependencies(input.database);
  app.all('/unsubscribe/:token',c=>optOutResponse(c.req.raw,input.database));
  const requireApiOperator: MiddlewareHandler<AppEnvironment> = async (context, next) => {
    const operator = await input.authenticate(context.req.raw);
    if (!operator) return context.json({ error: "Operator session required." }, 401);
    context.set("operator", operator);
    await next();
  };

  app.get("/health", async (context) => {
    try {
      const health = await dependencies.health.check();
      return context.json({ ok: true, service: "orbit", status: "ok", ...health, ...(input.deployment ? { deployment: input.deployment } : {}) });
    } catch {
      return context.json({ service: "orbit", status: "unavailable", database: "unavailable" }, 503);
    }
  });

  app.use('*',async(context,next)=>{
    const path=context.req.path;
    if((path.startsWith('/api/v1/calls/twilio/')||path.startsWith('/api/v1/slack/')||path.startsWith('/api/v1/signals/')||path.startsWith('/api/v1/mail/events/')||path==='/api/v1/mail/capture'||path.startsWith('/api/v1/public-demo')||path.startsWith('/api/public/forms/')||path.startsWith('/p/'))&&await archiveImportActive(input.database))return context.json({error:archiveMaintenanceMessage},503,{'Retry-After':'30'});
    await next();
  });
  app.get('/p/:slug',async c=>{try{return c.html(await new FormService(input.database).publicDocument(c.req.param('slug')),200,{'Cache-Control':'no-store'});}catch(error){return error instanceof AccessError&&error.code==='permission'?c.text('This page is not published.',404):c.text('This page could not be verified. Try again later.',503);}});
  app.route('/api/public/forms',createPublicFormRoutes(input.database,input.formAbuse));
  app.route("/api/v1/public-demo", createPublicDemoRoutes(input.publicDemoEnabled !== false));
  app.route("/api/v1/mail/events", createMailEventRoutes(input.database,input.mailEventKeys??{}));
  app.route('/api/v1/mail/capture',createForwardInboundRoutes(input.database,{security:input.sourceSecurity,address:input.captureMailAddress,parseKey:input.mailEventKeys?.parseKey}));
  app.route('/api/v1/signals/zoom',zoomWebhookRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch,now:input.clock?()=>input.clock!.now():undefined}));
  app.route('/api/v1/signals/mailchimp',mailchimpWebhookRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin}));
  app.route("/api/v1/signals", createSignalIngress(input.database,input.sourceSecurity,input.outboundMail?.company));
  app.route("/api/delegation/v1", delegationRoutes(input.database));
  app.route("/delegation", nativeDelegationRoutes(input.database,input.authenticate,input.stepUp));
  app.route('/api/v1/slack/events',createSlackEventRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin}));
  app.route('/api/v1/slack/actions',createSlackActionRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin}));
  app.route('/api/v1/calls/twilio/events',callEventRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.route('/api/rest/v1',publicApiRoutes(input.database,input.clock));
  app.use("/api/*", requireApiOperator);
  app.use('/api/*',async(c,next)=>{
    // Imports, capture intake and executing a saved workflow act automatically,
    // even when a person presses Process or accepts a held workflow change.
    const automatic=/^\/api\/(?:workflows(?:\/|$)|v1\/(?:imports|capture)(?:\/|$)|v1\/records\/archive(?:\/|$))/.test(c.req.path);
    if(automatic||['GET','HEAD','OPTIONS'].includes(c.req.method))return next();
    return directNotificationAction(c.get('operator').operatorId,next);
  });
  app.use('/api/*',async(context,next)=>{if(!context.req.path.startsWith('/api/v1/records/archive')&&await archiveImportActive(input.database))return context.json({error:archiveMaintenanceMessage},503,{'Retry-After':'30'});await next();});
  app.use("/api/*", async (context,next) => {
    context.header("Cache-Control", "no-store");
    if (!["GET","HEAD","OPTIONS"].includes(context.req.method) && context.req.header("Origin") !== new URL(context.req.url).origin) return context.json({error:"Request origin is not allowed."},403);
    await next();
  });
  app.use('/api/v1/*',async(context,next)=>{
    await next();
    if(input.hosted&&context.req.method==='GET'&&context.res.status<400)
      context.executionCtx.waitUntil(runRequestTimers(input.database,mail));
  });
  app.use("/api/*", async (context,next) => {
    if ((context.req.path.startsWith("/api/v1/records/archive/") || context.req.path.startsWith("/api/v1/imports/") || context.req.path.startsWith("/api/v1/capture/")) && !["GET","HEAD","OPTIONS"].includes(context.req.method)) {
      try {
        const body = await boundedRequestBody(context.req.raw, 16 * 1024 * 1024);
        context.req.raw = new Request(context.req.raw, { body });
      } catch (error) {
        if (error instanceof RequestBodyTooLarge) return context.json({error:context.req.path.startsWith("/api/v1/capture/")?"Captured files exceed 16 MiB; add fewer at a time.":"Archive request exceeds 16 MiB."},413);
        return context.json({error:"Archive request body could not be read."},400);
      }
    } else if (!["GET","HEAD","OPTIONS"].includes(context.req.method) && context.req.header("Content-Type")?.includes("application/json")) {
      // Read once and hand routes a fresh Request: under Node, collecting a clone cancels the original's body.
      const body = await context.req.raw.text();
      try { JSON.parse(body); } catch { return context.json({error:"Request body must be valid JSON."},400); }
      context.req.raw = new Request(context.req.raw, { body });
    }
    await next();
  });
  // Base step-up: exporting all data, replacing it from an archive and permanently erasing an operator need a fresh app-local email proof.
  const stepUps: [RegExp, StepUpAction, string][] = [[/^\/api\/v1\/records\/archive\/exports$/, 'export', '/app/settings/data'], [/^\/api\/v1\/records\/archive\/imports$/, 'delete', '/app/settings/data'], [/^\/api\/v1\/settings\/operators\/[^/]+\/erase$/, 'delete', '/app/settings/team']];
  app.use("/api/*", async (context, next) => {
    const guarded = context.req.method === "POST" ? stepUps.find(([path]) => path.test(context.req.path)) : undefined;
    if (guarded) { const refused = await input.stepUp(context.req.raw, guarded[1], guarded[2]); if (refused) return refused; }
    await next();
  });
  // Repair earlier erasures before returning a run, approval or its linked
  // record. Waiting until the first Process click can expose a stopped plan.
  app.use('/api/*',async(c,next)=>{
    if(/^\/api\/(?:workflows|v1\/(?:records|imports))(?:\/|$)/.test(c.req.path)&&!c.req.path.startsWith('/api/v1/records/archive')){
      const actor=c.get('operator');
      await repairImportedContacts(input.database,actor.operatorId,actor.sessionId);
      await retireMissingContacts(input.database);
    }
    await next();
  });
  app.route('/api/workflows',workflowRoutes(input.database,{fetcher:input.captureFetch,now:input.clock?()=>input.clock!.now():undefined}));
  app.use('/api/v1/*',async(c,next)=>{await next();if(!['GET','HEAD','OPTIONS'].includes(c.req.method)&&c.res.status<400&&!c.req.path.includes('/archive/'))await collectWorkflowRuns(input.database,input.clock?.now().toISOString());});
  app.route('/api/v2',createFoldRoutes(input.database,input.clock));
  app.use('/api/v1/*',collaboratorNativeBoundary(input.database));
  app.use("/api/v1/records/*", async (context,next) => {
    await next();
    if (!context.req.path.startsWith("/api/v1/records/archive") && !["GET","HEAD","OPTIONS"].includes(context.req.method) && context.res.status<400) {
      try { await processEvaluationJobs(input.database); } catch { context.header("X-Orbit-Evaluation","failed; inspect stale evaluation"); }
    }
  });
  app.use("/api/v1/capture/*", async (context,next) => {
    await next();
    if (!["GET","HEAD","OPTIONS"].includes(context.req.method) && context.res.status<400) {
      try { await processEvaluationJobs(input.database); } catch { context.header("X-Orbit-Evaluation","failed; inspect stale evaluation"); }
    }
  });
  app.use("/api/v1/settings/*", async (context,next) => {
    await next();
    if (!context.req.path.startsWith("/api/v1/records/archive") && !["GET","HEAD","OPTIONS"].includes(context.req.method) && context.res.status<400) {
      try { await processEvaluationJobs(input.database); } catch { context.header("X-Orbit-Evaluation","failed; inspect stale evaluation"); }
    }
  });
  app.route('/api/v1/settings/api-credentials',apiCredentialRoutes(input.database,input.clock));
  app.route('/api/v1/settings/zoom',zoomSettingsRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.route('/api/v1/zoom/meetings',zoomMeetingRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.route('/api/v1/settings/mailchimp',mailchimpSettingsRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.route('/api/v1/marketing/mailchimp',mailchimpHandoffRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.use('/api/v1/*',mailchimpDeletionProcessing(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  app.route('/api/v1/settings/slack',createSlackRoutes(input.database,{clock:input.clock,security:input.sourceSecurity,origin:input.captureOrigin}));
  app.use('/api/v1/*',async(c,next)=>{await next();if(!['GET','HEAD','OPTIONS'].includes(c.req.method)&&c.res.status<400&&!c.req.path.startsWith('/api/v1/settings/slack')&&!c.req.path.includes('/archive/')){try{await processSlack(input.database,{clock:input.clock,security:input.sourceSecurity,origin:input.captureOrigin});}catch{c.header('X-Orbit-Slack','Processing failed; inspect Slack setup');}};});
  app.route('/api/v1/entries/visibility',entryPrivacyRoutes(input.database));
  app.route('/api/v1/calls',callRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch}));
  if(input.importDoor){
    const door={setting:input.importDoor.setting,origin:input.captureOrigin},importsOpen=importGuard(input.database,door);
    app.use('/api/v1/imports/*',importsOpen);
    app.use('/api/v1/switch-on/logs',importsOpen);
    app.use('/api/v1/capture/imports',importGuard(input.database,{...door,page:'/app/settings/capture/connect/files'}));
  }
  app.route('/api/v1/imports/pipedrive',createPipedriveRoutes(input.database,{security:input.sourceSecurity,fetcher:input.pipedriveFetch,now:input.pipedriveNow}));
  app.route('/api/v1/imports',createImportRoutes(input.database,{security:input.sourceSecurity,fetcher:input.captureFetch}));
  app.route('/api/v1/capture',createCaptureRoutes(input.database,{security:input.sourceSecurity,origin:input.captureOrigin,fetcher:input.captureFetch,mailAddress:input.captureMailAddress,local:input.hosted===false}));
  app.route("/api/v1/records", createRecordsRoutes(input.database,{agentErasureSecret:input.agentErasureSecret}));
  app.route('/api/v1/obligations',obligationRoutes(input.database));
  app.route('/api/v1/tasks',createSalesTaskRoutes(input.database));
  app.route('/api/v1/relationships',createRelationshipRoutes(input.database));
  app.route("/api/v1/settings", createSettingsRoutes(input.database,request=>input.stepUp(request,'email:change','/app/settings/team'),input.agentErasureSecret,input.captureOrigin));
  app.route("/api/v1/setup", createSetupRoutes(input.database));
  app.route("/api/v1/sources", createSourceRoutes(input.database,input.sourceSecurity));
  app.route("/api/v1/notifications", createNotificationRoutes(input.database,{clock:input.clock,security:input.sourceSecurity,origin:input.captureOrigin}));
  app.route("/api/v1/assistance", createAssistanceRoutes(input.database,input.aiProvider));
  app.route("/api/v1/today", createTodayRoutes(input.database,input.aiProvider));
  app.route("/api/v1/review", createReviewRoutes(input.database));
  app.route("/api/v1/risks", createRiskRoutes(input.database,input.aiProvider,input.agentDoor));
  app.route("/api/v1/workbench", createWorkbenchRoutes(input.database, mail,Boolean(input.aiProvider),input.hosted,input.mailEventKeys??{},input.captureOrigin,input.mailSettings));
  app.route("/api/v1/opportunities", dependencies.opportunityRoutes);
  app.route('/api/v1/switch-on',createSwitchOnRoutes(input.database,Boolean(readyToSend(input.outboundMail))));
  app.route('/api/v1/library',createLibraryRoutes(input.database));
  app.route("/api/v1/drafts", createDraftRoutes(dependencies.drafts));
  app.route("/api/v1/workspace", dependencies.workspaceRoutes);

  app.all("*", (context) => context.notFound());

  return app;
}
