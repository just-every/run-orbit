import type {ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {revisionGuard} from '../access/mutations';
import {opportunityMailSql} from '../workbench/opportunity-mail';
import {domainEventStatements} from '../effects/event-statements';
import {GraphRecords} from '../graph/repository';
import {AgentAccess} from './native-access';
import {objectSchema,string} from './records';
import {asOfInput,cutoff,observation} from './evidence-cutoff';
import {historicalMailSql,mailEvidence} from './mail-evidence';

const scope = {opportunity_id:string,contact_id:string,asOf:asOfInput};
const page = {after_message_id:string,limit:{type:'integer',minimum:1,maximum:50}};
export const draftReadInput = {
  ...objectSchema({id:string,thread:{type:'boolean',description:'With id: also every letter to and from the draft’s reader.'},...scope,...page,message_id:string},[]),
  oneOf:[
    objectSchema({id:string,thread:{type:'boolean'}},['id']),
    objectSchema({...scope,...page},['opportunity_id']),
    objectSchema({...scope,message_id:string},['opportunity_id','message_id']),
    objectSchema({contact_id:string,...page,message_id:string},['contact_id']),
  ],
};

/** Only an explicit message read can retrieve correspondence. The same
 * full-seller admission as draft reads precedes this workspace-fenced read. */
export async function outreachHistory(bindings:PlatformBindings,ctx:ToolContext,args:Record<string,unknown>) {
  const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
  const graph = new GraphRecords(bindings.DB,access,domainEventStatements);
  const id = args.opportunity_id??null, contact = args.contact_id??null, message = args.message_id??null;
  const about = id===null ? {type:'contact' as const,id:String(contact)} : {type:'opportunity' as const,id:String(id)};
  const record = await graph.getRecord(actor,{...actor,...about},['id']);
  access.addDependencyFences(actor,revisionGuard('graph_records',about.id,actor.workspaceId,record.ref.revision,about.type),'outreach-history');
  const limit = Number(args.limit??25);
  const asOf = cutoff(args.asOf,ctx), projection = message===null ? 'metadata' : 'message';
  const sql = asOf ? historicalMailSql(projection) : opportunityMailSql(projection);
  const params = [id,contact,message,args.after_message_id??'',limit+1];
  if (asOf) params.push(asOf,actor.tenantId,actor.workspaceId);
  const {results} = await graph.read<{id:string;receipts:string}>(actor,sql,params);
  const rows = results.slice(0,limit).map(row=>asOf ? mailEvidence(row) : {...row,receipts:JSON.parse(row.receipts)});
  const window = asOf ? observation(asOf) : {};
  if (message!==null) return {...window,message:rows.length===1 ? rows[0] : null};
  return {...window,opportunity_id:id,contact_id:contact,messages:rows,
    next_message_id:results.length>limit ? rows.at(-1)!.id : null};
}
