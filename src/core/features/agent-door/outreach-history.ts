import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {revisionGuard} from '../access/mutations';
import {opportunityMailSql} from '../workbench/opportunity-mail';
import {domainEventStatements} from '../effects/event-statements';
import {GraphRecords} from '../graph/repository';
import {AgentAccess} from './native-access';
import {objectSchema,string} from './records';

const scope = {opportunity_id:string,contact_id:string};
const page = {after_message_id:string,limit:{type:'integer',minimum:1,maximum:50}};
export const draftReadInput = {
  ...objectSchema({id:string,...scope,...page,message_id:string},[]),
  oneOf:[
    objectSchema({id:string}),
    objectSchema({...scope,...page},['opportunity_id']),
    objectSchema({...scope,message_id:string},['opportunity_id','message_id']),
  ],
};

/** Only an explicit message read can retrieve correspondence. The same
 * full-seller admission as draft reads precedes this workspace-fenced read. */
export async function outreachHistory(bindings:PlatformBindings,ctx:ToolContext,args:Record<string,unknown>) {
  const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  const graph = new GraphRecords(bindings.DB,access,domainEventStatements);
  const id = String(args.opportunity_id), contact = args.contact_id??null, message = args.message_id??null;
  const deal = await graph.getRecord(actor,{...actor,type:'opportunity',id},['id']);
  access.addDependencyFences(actor,revisionGuard('graph_records',id,actor.workspaceId,deal.ref.revision,'opportunity'),'outreach-history');
  const limit = Number(args.limit??25);
  const {results} = await graph.read<{id:string;receipts:string}>(actor,opportunityMailSql(message===null ? 'metadata' : 'message'),
    [id,contact,message,args.after_message_id??'',limit+1]);
  const rows = results.slice(0,limit).map(row=>({...row,receipts:JSON.parse(row.receipts)}));
  if (message!==null) return {message:rows.length===1 ? rows[0] : null};
  return {opportunity_id:id,contact_id:contact,messages:rows,
    next_message_id:results.length>limit ? rows.at(-1)!.id : null};
}
