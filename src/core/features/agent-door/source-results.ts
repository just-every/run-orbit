import {z} from 'zod';
import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {AccessError} from '../access/errors';
import {domainEventStatements} from '../effects/event-statements';
import {CostLedger} from '../sources/costs';
import {correctCost,listCosts,readDeals,readResults,recordCost} from '../sources/model';
import {SourceResultsReader} from '../sources/results';
import {refused,reread} from './answers';
import {fullSeller} from './evidence';
import {AgentAccess,agentDatabase} from './native-access';
import {items,objectSchema,resultSchema,standard,textOrNull} from './records';

const input = (schema:z.ZodObject) => {
  const {properties,required} = z.toJSONSchema(schema,{io:'input'});
  return objectSchema(properties as Parameters<typeof objectSchema>[0],required??[]);
};
const text = {type:'string'} as const, whole = {type:'integer'} as const, part = {type:'object',additionalProperties:true} as const;
const span = {from:text,through:text,timezone:text,currency:text,asOf:text,next:textOrNull,meaning:part};
const cents = {type:['integer','null']} as const;
const retained = objectSchema({amountCents:cents,netCents:cents,missingReceipt:whole,needsReview:whole,incompatibleCurrency:whole,more:{type:'boolean'}});
// The booked report omits retained. When requested, every row uses the same comparison.
const figures = {...part,properties:{retained}};
const weeklyFigures = {...part,properties:{retained,weeks:{type:'array',items:figures}}};
/** What Orbit found under the source's name, so spend on a name no lead carries is noticed at once. */
const matched = {leadsRecorded:{type:'boolean'},otherEntriesSameDay:whole,sourcesWithLeads:{type:'array',items:text}} as const;
const uri = (id:unknown) => `orbit://costs/${id}`;

async function admitted(bindings:PlatformBindings, ctx:ToolContext) {
  const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  return {actor,results:new SourceResultsReader(bindings.DB,access,domainEventStatements),
    costs:new CostLedger(agentDatabase(bindings.DB,access,actor,ctx),access,domainEventStatements)};
}

/** The caller can correct an input only if the refusal carries the reason, not just its code. */
async function explained<T>(work:() => Promise<T>):Promise<T> {
  try {return await work();} catch (error) {
    if (error instanceof AccessError && error.code==='validation') throw new ToolRefusal('invalid_arguments',error.message,{reason:error.message});
    if (error instanceof AccessError && error.code==='conflict') throw new ToolRefusal('revision_conflict',error.message,{reason:error.message,next:reread});
    throw error;
  }
}

export function sourceResultTools(bindings:PlatformBindings) {
  const risk = async (_args:unknown, ctx:ToolContext) => {await admitted(bindings,ctx);return standard();};
  const paymentAccess = async (args:Record<string,unknown>,ctx:ToolContext) => {
    if (!args.includeRetained) return;
    if (!ctx.scopes.includes('signals:read')) throw refused('insufficient_scope',{scope:'signals:read'});
    await fullSeller(bindings,ctx);
  };
  const lines = (args:Record<string,unknown>) => Object.entries(args).filter(([key]) => !['idempotency_key','expected_revision','id'].includes(key))
    .map(([key,value]) => `${key}: ${JSON.stringify(value)}`);
  return [
    defineTool({name:'orbit.sources.results',title:'Compare lead sources by week',
      description:'Weekly spend, leads, qualified, won, lost, open, deal values, job cost and contribution by lead arrival. netSoFarCents uses booked wins and ignores payments and refunds. '
        +'Add includeRetained:true with signals:read for current receipts after refunds (retained.amountCents) and the balance after job costs and spend (retained.netCents), even without a booked value. '
        +'noRecordedSource and its weeks show the amount kept separately from source totals, by week of deal creation. No source is credited and retained.netCents stays null. '
        +'Check won IDs in orbit.sources.deals (unattributed:true for noRecordedSource) against a fresh orbit.sales.list without filters. '
        +'Defaults to the last 8 weeks. null means unknown. Read open beside won before you judge a young source. A source records where the lead came from. It cannot establish what caused a sale. '
        +'Amounts are in cents, each row in one currency. Pass next as cursor for more sources.',
      scope:'reports:read',readOnly:true,inputSchema:input(readResults),outputSchema:resultSchema({...span,currentWeek:text,qualifiedStages:items,
        sources:{type:'array',items:weeklyFigures},sourceCount:whole,totals:figures,noRecordedSource:weeklyFigures}),classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      classify:async (args,ctx) => {await paymentAccess(args,ctx);return risk(args,ctx);},
      run:async (args,ctx) => explained(async () => {
        await paymentAccess(args,ctx);
        const {results,actor} = await admitted(bindings,ctx);
        return {result:await results.results(actor,args)};
      })}),
    defineTool({name:'orbit.sources.deals',title:'List the deals behind source results',
      description:'The deals orbit.sources.results counts, with each one’s recorded source, week, state, value, job cost and booked contribution. For payments match won deal IDs to retained in orbit.sales.list without filters (signals:read). Filter by source, unattributed, state, or missingJobCost for won deals whose job cost is still to be recorded. Pass next as after for more.',
      scope:'reports:read',readOnly:true,inputSchema:input(readDeals),outputSchema:resultSchema({...span,dealCount:whole,deals:items}),classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      classify:risk,
      run:async (args,ctx) => explained(async () => {const {results,actor} = await admitted(bindings,ctx);return {result:await results.deals(actor,args)};})}),
    defineTool({name:'orbit.costs.list',title:'List recorded spend and job costs',
      description:'Recorded spend by source and job costs by deal, newest entry first, with who recorded each. Give an id for that entry’s full correction history. Pass next as before for more.',
      scope:'reports:read',readOnly:true,inputSchema:input(listCosts),outputSchema:resultSchema({items,next:textOrNull,history:items},['history']),classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      classify:risk,
      run:async (args,ctx) => explained(async () => {const {costs,actor} = await admitted(bindings,ctx);return {result:await costs.list(actor,args)};})}),
    defineTool({name:'orbit.costs.record',title:'Record spend or a job cost',
      description:'Record money already spent. kind spend takes the source, using the same name its leads carry. kind job takes the opportunityId of the deal it was spent delivering. Give the date and the amount in cents. '
        +'currency defaults to the workspace currency. The answer says whether any lead carries that source name (leadsRecorded) and whether the source already has an entry that day (otherEntriesSameDay). '
        +'This records a figure. It pays nothing and changes no ad account. Keep personal details out of the note.',
      scope:'costs:write',readOnly:false,inputSchema:input(recordCost),outputSchema:resultSchema({entry:part,...matched},Object.keys(matched)),classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      classify:risk,
      summary:args => ({target:{name:args.kind==='job' ? 'Job cost' : `Spend on ${args.source}`},items:lines(args)}),
      run:async (args,ctx) => explained(async () => {
        const {costs,actor} = await admitted(bindings,ctx), result = await costs.record(actor,args);
        ctx.emit('cost.recorded',uri(result.entry.id));
        return {result,did:'Recorded the cost. Orbit paid nothing.'};
      })}),
    defineTool({name:'orbit.costs.correct',title:'Correct a recorded cost',
      description:'Change a recorded amount, date, source, currency or note, or set removed to true for an entry that should not exist. Say why. The earlier figure stays in the entry’s history and stops counting. Setting removed to false restores it.',
      scope:'costs:write',readOnly:false,inputSchema:input(correctCost),outputSchema:resultSchema({entry:part,previous:part,...matched},Object.keys(matched)),classes:['standard'],clauses:['REPORT-001'],untrusted:true,
      target:args => ({kind:'cost_entry',id:String(args.id)}),
      revision:async (args,ctx) => {const {costs,actor} = await admitted(bindings,ctx);return costs.revision(actor,String(args.id));},
      classify:risk,
      summary:args => ({target:{id:String(args.id)},items:lines(args)}),
      run:async (args,ctx) => explained(async () => {
        const {expected_revision,...change} = args, {costs,actor} = await admitted(bindings,ctx);
        const result = await costs.correct(actor,change,expected_revision as number|undefined);
        ctx.emit('cost.corrected',uri(result.entry.id));
        return {result,did:'Corrected the recorded cost. Orbit moved no money.'};
      })}),
  ];
}
