import {defineTool,ToolRefusal,type ToolContext,type ResourceContext,type ResourceDefinition,type ClassAndFacts} from '../../../base/modules/agent-door/index.ts';
import {refused,reread} from './answers';
import {AnalyticsMetrics,metricDefinition} from '../analytics/metrics';
import {NativeAnalyticsSources} from '../analytics/native-sources';
import {OperationsStore} from '../operations/store';
import {domainEventStatements} from '../effects/event-statements';
import {ForecastRepository} from '../forecast/repository';
import {dealForecastSchema} from '../forecast/schema';
import {isSalesBody,salesDefinition,salesSuite} from '../analytics/sales-definition';
import {z} from 'zod';
import type {PlatformBindings} from '../../platform/assets';
import {nativeRecords,recordRisk,projectedValue,objectSchema,outputSchema,standard,string} from './records';
import {fullSeller} from './evidence';
import {agentDatabase} from './native-access';

async function nativeReports(bindings:PlatformBindings,ctx:ToolContext|ResourceContext) {
  await fullSeller(bindings,ctx);const {access,actor}=await nativeRecords(bindings,ctx),db='actor' in ctx?agentDatabase(bindings.DB,access,actor,ctx):bindings.DB;
  return {actor,metrics:new AnalyticsMetrics(new OperationsStore(db,access,domainEventStatements),new NativeAnalyticsSources(access)),forecast:new ForecastRepository(db,access)};
}
type NativeReports=Awaited<ReturnType<typeof nativeReports>>;
const month=/^\d{4}-(0[1-9]|1[0-2])$/;
const periodSchema={anyOf:[{type:'string',format:'date-time'},{type:'string',pattern:month.source}]};
const periodHelp='A sales report (kind sales) takes from and through as its first and last calendar month, YYYY-MM, both included. A metric takes UTC instants from (included) and through (excluded).';
/** A sales definition is measured by local calendar month and a metric between
 * two instants, as on the native report pages. Never convert one to the other. */
async function reportKind(bindings:PlatformBindings,actor:NativeReports['actor'],metrics:AnalyticsMetrics,args:Record<string,unknown>) {
  const id=String(args.id);
  await metrics.permit(actor,'analytics.read',id);await metrics.sales.shares.assertVisible(actor,id);
  const body=await bindings.DB.prepare('SELECT body_json FROM analytics_definitions WHERE workspace_id=? AND id=? AND version=?').bind(actor.workspaceId,id,Number(args.version)).first<string>('body_json');
  if(!body)throw new ToolRefusal('resource_unavailable','No saved report has this id and version.',{next:'Take the id and version from orbit.reports.list, or save a definition with orbit.reports.update.'});
  const sales=isSalesBody(JSON.parse(body)),wrong=(['from','through'] as const).find(field=>month.test(String(args[field]))!==sales);
  if(wrong)throw new ToolRefusal('invalid_arguments',sales?'A sales report is measured by calendar month.':'A metric is measured between two UTC instants.',{field:wrong,
    next:sales?'Resend with from and through as YYYY-MM, the first and last month to include.':'Resend with from and through as UTC instants such as 2026-12-01T00:00:00Z.'});
  return sales;
}
type ReportArguments=[string,number,string,string];
const reportArguments=(args:Record<string,unknown>):ReportArguments=>[String(args.id),Number(args.version),String(args.from),String(args.through)];
async function previewReport(bindings:PlatformBindings,actor:NativeReports['actor'],metrics:AnalyticsMetrics,args:Record<string,unknown>) {
  return await reportKind(bindings,actor,metrics,args)?metrics.sales.preview(actor,...reportArguments(args)):metrics.preview(actor,...reportArguments(args));
}
async function saveReport(bindings:PlatformBindings,actor:NativeReports['actor'],metrics:AnalyticsMetrics,args:Record<string,unknown>) {
  return await reportKind(bindings,actor,metrics,args)?metrics.sales.save(actor,...reportArguments(args),String(args.review_hash)):metrics.compute(actor,...reportArguments(args),undefined,String(args.review_hash));
}
/** The classification uses the exact native lineage/returned fields, never
 * an agent's sensitivity flag or unrelated private rows in the workspace. */
async function reportRisk(bindings:PlatformBindings,value:any,workspaceId:string) {
  const requested=new Map<string,{type:string;id:string;fields:Set<string>}>();
  const add=(type:string,id:string,fields:string[])=>{const key=type+':'+id,prior=requested.get(key)??{type,id,fields:new Set<string>()};fields.forEach(field=>prior.fields.add(field));requested.set(key,prior);};
  if(value.kind==='sales') {
    const sourceFields=(value.sources as string[]).flatMap(source=>{const [table,...path]=source.split('.');return [{type:({opportunities:'opportunity',contacts:'contact',companies:'company'} as Record<string,string>)[table!],field:path.join('.')}];});
    for(const row of [...Object.values(value.rows??{}),...Object.values(value.late?.rows??{})] as Array<{href:string|null}>) {
      if(!row.href)continue;const params=new URL(row.href,'https://orbit.invalid').searchParams,type=params.get('kind'),id=params.get('id');
      if(type&&id)add(type,id,[type==='opportunity'?'title':'name',...sourceFields.filter(item=>item.type===type).map(item=>item.field)]);
    }
  } else for(const ref of value.inputs??[])add(ref.type,ref.id,value.sourceFields??[]);
  const rows=(await bindings.DB.prepare(`SELECT g.kind,g.id AS record_id,g.fields_json FROM graph_records g WHERE g.workspace_id=? AND EXISTS(SELECT 1 FROM json_each(?) wanted WHERE json_extract(wanted.value,'$.type')=g.kind AND json_extract(wanted.value,'$.id')=g.id)`).bind(workspaceId,JSON.stringify([...requested.values()])).all<{kind:string;record_id:string;fields_json:string}>()).results;
  return recordRisk(bindings.DB,rows.map(row=>{const source=JSON.parse(row.fields_json),fields=requested.get(row.kind+':'+row.record_id)!.fields;return {ref:{workspaceId},kind:row.kind,fields:Object.fromEntries([...fields].map(field=>[field,projectedValue(source,field)]))};}));
}
async function readForecast(bindings:PlatformBindings,args:Record<string,unknown>,ctx:ToolContext|ResourceContext) {
  const {actor,forecast}=await nativeReports(bindings,ctx);
  if(args.id&&args.id!=='current') {
    if(args.opportunity_id)throw new ToolRefusal('invalid_arguments','A saved forecast snapshot covers every deal; opportunity_id applies only to the current forecast.',{field:'opportunity_id',next:'Leave opportunity_id out to read the snapshot, or pass id current with it.'});
    return forecast.snapshot(actor,String(args.id));
  }
  const state=await forecast.read(actor);
  return args.opportunity_id?{...state,deals:state.deals.filter(deal=>deal.id===args.opportunity_id),dealInputs:state.dealInputs.filter(input=>input.dealId===args.opportunity_id),reviewHistory:state.reviewHistory.filter(review=>review.kind!=='deal'||review.subjectId===args.opportunity_id)}
    :{...state,deals:state.deals.filter(deal=>!deal.no_deal_yet)};
}
async function forecastRisk(bindings:PlatformBindings,value:any,workspaceId:string) {
  const state=value.result?.inputs??value;
  return recordRisk(bindings.DB,(state.deals??[]).map((deal:Record<string,unknown>)=>({ref:{workspaceId},kind:'opportunity',fields:{...deal,custom_fields:deal.custom_fields_json}})));
}
export function reportTools(bindings:PlatformBindings) {
  const metricSchema=z.toJSONSchema(metricDefinition);
  // JSON object keys are already strings. Base's closed schema vocabulary does
  // not admit Zod's redundant propertyNames:{type:'string'} annotation.
  delete (metricSchema.properties!.filters as Record<string,unknown>).propertyNames;
  return [
    defineTool({name:'orbit.reports.list',title:'Find reports and built-in sales measures',description:'List the saved report definitions you may open, newest version first, and the built-in sales reports. To use a built-in one, pass its definition unchanged to orbit.reports.update, then call orbit.reports.preview with the returned id, version 1 and the first and last calendar month, such as 2026-11 and 2026-12. sales-reasons counts won and lost deals by reason; sales-monthly holds every measure.',scope:'reports:read',readOnly:true,
      inputSchema:objectSchema({}),outputSchema,classes:['standard'],clauses:['REPORT-001'],untrusted:true,classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      run:async(_args,ctx)=>{
        const {actor,metrics}=await nativeReports(bindings,ctx),rows=await metrics.list(actor) as Array<{id:string;version:number;body_json:string;created_at:string}>;
        return {result:{saved:rows.map(({id,version,body_json,created_at})=>{const {name,description,kind}=JSON.parse(body_json) as {name:string;description:string;kind?:string};return {id,version,name,description,kind:kind??'metric',created_at};}),built_in:salesSuite}};
      }}),
    defineTool({name:'orbit.reports.read',title:'Read native report evidence',description:'Read a saved native report snapshot with its exact source dependencies and measurement limits. It never delivers a report.',scope:'reports:read',readOnly:true,
      inputSchema:objectSchema({id:string}),outputSchema,classes:['standard','sensitive'],clauses:['REPORT-001'],untrusted:true,classify:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return reportRisk(bindings,await metrics.read(actor,String(args.id)),actor.workspaceId);},
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return {result:await metrics.read(actor,String(args.id))};}}),
    defineTool({name:'orbit.reports.update',title:'Save a native metric definition',description:'Save a versioned private metric definition using the native source validator. No provider or report-delivery schedule is created.',scope:'reports:write',readOnly:false,
      inputSchema:objectSchema({id:string,version:{type:'integer',minimum:1},definition:{anyOf:[metricSchema,z.toJSONSchema(salesDefinition)]}},['definition']),outputSchema,classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},summary:args=>({target:{id:String(args.id),name:String((args.definition as {name:string}).name)},items:[`Version: ${args.version}`,JSON.stringify(args.definition)]}),
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);const id=args.id?String(args.id):crypto.randomUUID(),version=Number(args.version??1);const result=await metrics.define(actor,id,version,args.definition);ctx.emit('report.updated',`orbit://reports/${id}/definition/${version}`);return {result,did:`Saved version ${version} of the report’s definition.`};}}),
    defineTool({name:'orbit.reports.preview',title:'Preview native report measurement',description:'Read the current native report measurement and its source-bound review hash without saving a snapshot. '+periodHelp,scope:'reports:read',readOnly:true,
      inputSchema:objectSchema({id:string,version:{type:'integer',minimum:1},from:periodSchema,through:periodSchema}),outputSchema,classes:['standard','sensitive'],clauses:['REPORT-001'],untrusted:true,
      classify:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return reportRisk(bindings,await previewReport(bindings,actor,metrics,args),actor.workspaceId);},
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return {result:await previewReport(bindings,actor,metrics,args)};}}),
    defineTool({name:'orbit.reports.compute',title:'Save a source-bound report snapshot',description:'Compute and save the native measurement only when its exact preview hash is still current. No external delivery is started. '+periodHelp,scope:'reports:write',readOnly:false,
      inputSchema:objectSchema({id:string,version:{type:'integer',minimum:1},from:periodSchema,through:periodSchema,review_hash:{type:'string',pattern:'^[a-f0-9]{64}$'}}),outputSchema,classes:['standard','sensitive'],clauses:['REPORT-001'],untrusted:true,
      classify:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return reportRisk(bindings,await previewReport(bindings,actor,metrics,args),actor.workspaceId);},summary:args=>({target:{id:String(args.id)},items:[`Version: ${args.version}`,`From: ${args.from}`,`Through: ${args.through}`,`Native review: ${args.review_hash}`]}),
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);const result=await saveReport(bindings,actor,metrics,args);const id=result.id;ctx.emit('report.computed',`orbit://reports/${id}`);return {result,did:'Saved the measured report. It was sent to nobody.',resources:[{uri:`orbit://reports/${id}`,name:'Native report snapshot'}]};}}),
    defineTool({name:'orbit.reports.deletion_preview',title:'Review saved report deletion',description:'Read the exact definition versions and snapshot identities that native report deletion would remove. Only a current report manager may inspect this scope.',scope:'reports:write',readOnly:true,
      inputSchema:objectSchema({id:{type:'string',pattern:'^[a-z0-9_-]{1,100}$'}}),outputSchema,classes:['standard'],clauses:['SURFACE-007'],
      classify:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);await metrics.sales.removalPreview(actor,String(args.id));return standard();},
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return {result:await metrics.sales.removalPreview(actor,String(args.id))};}}),
    defineTool({name:'orbit.reports.delete',title:'Delete an exact saved report',description:'Irreversibly delete one native report, all saved definition versions and its snapshots at the reviewed scope. The company policy decides whether a person must approve.',scope:'reports:write',readOnly:false,
      inputSchema:objectSchema({id:{type:'string',pattern:'^[a-z0-9_-]{1,100}$'},review_hash:{type:'string',pattern:'^[a-f0-9]{64}$'}}),outputSchema,classes:['destructive'],clauses:['SURFACE-007'],
      target:args=>({kind:'report',id:String(args.id)}),revisionType:'string',revision:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);return (await metrics.sales.removalPreview(actor,String(args.id))).revision;},
      classify:async(args,ctx,completed)=>{
        const {actor,metrics}=await nativeReports(bindings,ctx);
        if(completed){await metrics.sales.removalReplay(actor,String(args.id),String(args.review_hash));return completed.map(item=>({...item,facts:{...item.facts}}));}
        const scope=await metrics.sales.removalPreview(actor,String(args.id));
        if(scope.revision!==args.review_hash)throw new ToolRefusal('revision_conflict','The report changed after that review_hash. Nothing was deleted.',{current_revision:scope.revision,next:'Read the deletion preview again with orbit.reports.deletion_preview, then resend with its review_hash if it is still to go.'});
        return [{class:'destructive',facts:{measure:scope.affectedItemCount}}] satisfies ClassAndFacts[];
      },
      summary:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx),scope=await metrics.sales.removalPreview(actor,String(args.id));return {target:{id:scope.id},items:[`Reports: ${scope.reportCount}`,`Snapshots: ${scope.snapshotCount}`,`Affected items: ${scope.affectedItemCount}`,`Definition versions: ${scope.definitionVersions.join(', ')}`,`Snapshot identities: ${scope.snapshotIds.join(', ')}`,`Native review: ${scope.revision}`]};},
      run:async(args,ctx)=>{const {actor,metrics}=await nativeReports(bindings,ctx);const result=await metrics.sales.remove(actor,String(args.id),String(args.review_hash));ctx.emit('report.deleted',`orbit://reports/${args.id}`);return {result,did:'Deleted the report with its versions and saved results.'};}}),
    defineTool({name:'orbit.forecasts.read',title:'Read current forecast facts',description:'Read native CRM estimates, observed reviews and independent snapshot history. Estimates do not move money or bind a contract.',scope:'forecasts:read',readOnly:true,
      inputSchema:objectSchema({id:string,opportunity_id:string},[]),outputSchema,classes:['standard','sensitive'],clauses:['FORECAST-001'],untrusted:true,classify:async(args,ctx)=>{const {actor}=await nativeRecords(bindings,ctx);return forecastRisk(bindings,await readForecast(bindings,args,ctx),actor.workspaceId);},
      run:async(args,ctx)=>({result:await readForecast(bindings,args,ctx)})}),
    defineTool({name:'orbit.forecasts.update',title:'Record a reasoned deal forecast',description:'Save a native forecast override with its required reason. Current native owner authority remains required; a forecast is CRM data.',scope:'forecasts:write',readOnly:false,
      inputSchema:objectSchema({id:string,forecast:z.toJSONSchema(dealForecastSchema)}),outputSchema,classes:['standard'],clauses:['FORECAST-001'],
      revision:async(_args,ctx)=>{await fullSeller(bindings,ctx);return (await bindings.DB.prepare('SELECT revision FROM forecast_source_clock WHERE id=1').first<{revision:number}>())!.revision;},
      // That clock moves with every deal, person and stage. A waiting request rests on its own deal and the forecast it replaces.
      reads:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        return {'the deal':await bindings.DB.prepare('SELECT owner_id,lifecycle,stage_id,value_cents,expected_close_at FROM opportunities WHERE id=?').bind(args.id).first(),
          'the forecast it replaces':await bindings.DB.prepare("SELECT id FROM forecast_revisions WHERE kind='deal' AND target_key=? ORDER BY revision DESC LIMIT 1").bind(args.id).first<string>('id')};
      },
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},summary:args=>({target:{id:String(args.id)},items:[JSON.stringify(args.forecast)]}),
      run:async(args,ctx)=>{const {actor,forecast}=await nativeReports(bindings,ctx);const result=await forecast.setDeal(actor,String(args.id),dealForecastSchema.parse(args.forecast));ctx.emit('forecast.updated','orbit://forecasts/current');return {result,did:'Recorded the forecast for the deal. The deal itself is unchanged.'};}}),
  ];
}
export function reportResources(bindings:PlatformBindings):ResourceDefinition[] {
  return [
    {uriTemplate:'orbit://reports/{id}',name:'Native report snapshot',scope:'reports:read',tool:'orbit.reports.read'},
    {uriTemplate:'orbit://reports/{id}/definition/{version}',name:'Native report definition',scope:'reports:read',tool:'orbit.reports.read'},
    {uriTemplate:'orbit://forecasts/{id}',name:'Immutable forecast snapshot',scope:'forecasts:read',tool:'orbit.forecasts.read'},
  ].map(({uriTemplate,name,scope,tool})=>({uriTemplate,name,scope,classes:uriTemplate.includes('/definition/')?['standard']:['standard','sensitive'],classify:async(record,ctx)=>{if(uriTemplate.includes('/definition/'))return standard();const {actor}=await nativeRecords(bindings,ctx);return tool==='orbit.forecasts.read'?forecastRisk(bindings,record.json,actor.workspaceId):reportRisk(bindings,record.json,actor.workspaceId);},
    async read(uri,ctx) {try {await fullSeller(bindings,ctx);const id=uri.split('/').at(-1)!;
      const definitionUri=/^orbit:\/\/reports\/([^/?#]+)\/definition\/(\d+)$/.exec(uri);
      if(definitionUri) {
        const {actor,metrics}=await nativeReports(bindings,ctx);await metrics.permit(actor,'analytics.read',definitionUri[1]);await metrics.sales.shares.assertVisible(actor,definitionUri[1]!);
        const row=await bindings.DB.prepare('SELECT body_json FROM analytics_definitions WHERE workspace_id=? AND id=? AND version=?').bind(actor.workspaceId,definitionUri[1],Number(definitionUri[2])).first<{body_json:string}>();
        await metrics.checkSources(actor,[]);return row?{json:JSON.parse(row.body_json),untrusted:true}:null;
      }
      const {actor,metrics}=await nativeReports(bindings,ctx);
      const result=tool==='orbit.forecasts.read'?await readForecast(bindings,{id},ctx):await metrics.read(actor,id);
      return {json:result,untrusted:true};}catch{return null;}}}));
}
