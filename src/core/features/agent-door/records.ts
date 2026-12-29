import {checkIntake} from './intake-check';
import {defineTool, ToolRefusal, type ToolContext, type ResourceContext, type ClassAndFacts, type ResourceDefinition, type JsonSchema} from '../../../base/modules/agent-door/index.ts';
import {refused,reread} from './answers';
import {GraphRecords} from '../graph/repository';
import {RecordsRepository} from '../records/repository';
import {schemas} from '../records/schema';
import {recordTimelineQuery,type RecordKind} from '../records/shared';
import {restrictedEdit} from '../access/native-boundary';
import {privatePaths} from '../access/field-policy';
import {revisionGuard} from '../access/mutations';
import {movementHistory} from '../pipelines/movement';
import {pipelineId} from '../pipelines/contracts';
import {domainEventStatements} from '../effects/event-statements';
import {nativeAuthority} from '../delegation/native-authority';
import {AgentAccess, agentDatabase} from './native-access';
import type {PlatformBindings} from '../../platform/assets';
import type {RecordProjection} from '../../shared/expansion-contracts';
import {localGrant} from './local-credentials';
import {dealContacts,withKnownValue,withStageNames,workspaceCurrency} from './deal-context';
import {stagePolicy} from '../pipelines/stage-policy';
import {currentGrant} from '../delegation/authority';
import {dealMoney} from '../refunds/ledger';

export const string = {type:'string',minLength:1,maxLength:200} as const;
export const kindSchema = {type:'string',enum:['company','contact','opportunity']} as const;
export const objectSchema = (properties:Record<string,JsonSchema>, required:string[]=Object.keys(properties)) => ({type:'object' as const,properties,required,additionalProperties:false});
export const outputSchema = {type:'object',additionalProperties:true} as const;
/** A closed answer whose parts are named, so a client knows what it will read. `optional` parts appear only when they apply. */
export const resultSchema = (properties:Record<string,JsonSchema>, optional:string[]=[]) => objectSchema(properties,Object.keys(properties).filter(name=>!optional.includes(name)));
export const items = {type:'array',items:{type:'object',additionalProperties:true}} as const;
export const textOrNull = {type:['string','null']} as const;
export const standard = ():ClassAndFacts[] => [{class:'standard',facts:{measure:1}}];
/** What the person who said yes calls it. */
const kindName = {company:'company',contact:'contact',opportunity:'deal'} as const;
export const recordUri = (kind:string,id:string) => `orbit://records/${kind}/${id}`;

export async function nativeRecords(bindings:PlatformBindings,who:ToolContext|ResourceContext) {
  const access=new AgentAccess(bindings,who), actor=await access.context();
  return {access,actor,graph:new GraphRecords(bindings.DB,access,domainEventStatements)};
}
export async function readRecord(bindings:PlatformBindings,who:ToolContext|ResourceContext,kind:RecordKind,id:string,fields:string[]=[]) {
  await localGrant(bindings.DB,who,`${{company:'companies',contact:'contacts',opportunity:'opportunities'}[kind]}/${id}`,'crm.evidence.read');
  const {actor,graph}=await nativeRecords(bindings,who);
  await localGrant(bindings.DB,who,`${{company:'companies',contact:'contacts',opportunity:'opportunities'}[kind]}/${id}`,'crm.evidence.read');
  return graph.getRecord(actor,{...actor,type:kind,id},fields);
}

async function readMovementHistory(bindings:PlatformBindings,ctx:ToolContext,record:RecordProjection) {
  if (ctx.person.role==='member'||ctx.clientId?.startsWith('orbit-delegation:')||typeof record.fields.stage_id!=='string') return {};
  const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator();
  const {id,revision}=record.ref;
  access.addDependencyFences(actor,revisionGuard('graph_records',id,actor.workspaceId,revision,'opportunity'),'movement-history');
  const graph=new GraphRecords(bindings.DB,access,domainEventStatements);
  const {sql,bindings:params}=recordTimelineQuery('opportunity',id,'stage.changed');
  return {movementHistory:movementHistory((await graph.read<Record<string,unknown>>(actor,sql,params)).results)};
}
/** Resolve native projected paths, including JSON columns, without treating an
 * absent or null protected field as returned protected content. */
export function projectedValue(fields:Record<string,unknown>,path:string):unknown {
  if(Object.hasOwn(fields,path))return fields[path];
  let value:unknown=fields;
  for(const segment of path.split('.')) {
    if(typeof value==='string'){try{value=JSON.parse(value);}catch{return undefined;}}
    if(!value||typeof value!=='object'||!Object.hasOwn(value,segment))return undefined;
    value=(value as Record<string,unknown>)[segment];
  }
  return value;
}
export async function recordRisk(db:D1Database,records:Array<{ref:{workspaceId:string};kind:string;fields:Record<string,unknown>}>):Promise<ClassAndFacts[]> {
  const schemas=new Map<string,Record<string,{sensitivity?:string}>>();let protectedRecords=0;
  for(const record of records) {
    const key=record.ref.workspaceId+':'+record.kind;
    if(!schemas.has(key)) {
      const schema=await db.prepare('SELECT fields_json FROM schema_types WHERE workspace_id=? AND name=?').bind(record.ref.workspaceId,record.kind).first<{fields_json:string}>();
      schemas.set(key,JSON.parse(schema?.fields_json??'{}'));
    }
    const definitions=schemas.get(key)!;
    if(Object.keys(record.fields).some(field=>privatePaths(field,definitions,record.fields).some(path=>projectedValue(record.fields,path??field)!=null)))protectedRecords++;
  }
  return protectedRecords?[...standard(),{class:'sensitive',facts:{kind:'protected_crm_fields',measure:protectedRecords}}]:standard();
}

const fieldSchema={type:'object',properties:{
  name:{type:['string','null'],maxLength:500},title:{type:'string',minLength:1,maxLength:500},email:{type:['string','null'],maxLength:500},phone:{type:['string','null'],maxLength:500},
  job_title:{type:['string','null'],maxLength:500},timezone:{type:['string','null'],maxLength:500},primary_domain:{type:['string','null'],maxLength:500},
  stage_id:string,owner_id:{type:['string','null'],maxLength:200},company_id:{type:['string','null'],maxLength:200},value_cents:{type:['integer','null'],minimum:0,maximum:100000000000,description:'In the workspace currency’s smallest unit. Null or left out: no value is known. Orbit stores that as 0 and reads both back as null.'},
  expected_close_at:{type:['string','null']},contact_ids:{type:'array',items:string,maxItems:1000},primary_contact_id:{type:['string','null'],maxLength:200},
  contactability:{type:'string',enum:['contactable','do_not_contact'],description:'Only a person can set contactable again. Set do_not_contact only when the person asked to stop. Where the company’s mail relay carries mail, that also ends every newsletter and list the company sends them, from any tool.'},custom_fields:{type:'object',additionalProperties:{type:['string','number','boolean','null']}}
},additionalProperties:false};

/** What a person reads before saying yes to a save: each field with its exact value. */
const fieldLines=(fields:unknown)=>Object.entries(fields as object).map(([key,value])=>`${key}: ${JSON.stringify(value)}`);
/** No known value is stored as 0. */
const priced=(fields:unknown)=>{const given=fields as Record<string,unknown>;return given.value_cents===null?{...given,value_cents:0}:given;};
const dealFilters={contact_id:string,lifecycle:{type:'string',enum:['open','won','lost']}} as const;

export function recordTools(bindings:PlatformBindings) {
  const list = async(raw:Record<string,unknown>,ctx:ToolContext) => {
    const deals=raw.contact_id!==undefined||raw.lifecycle!==undefined;
    if(deals&&raw.kind!==undefined&&raw.kind!=='opportunity')throw new ToolRefusal('invalid_arguments','contact_id and lifecycle filter deals only.',{field:'kind',next:'Use kind opportunity, or leave out contact_id and lifecycle.'});
    const args:Record<string,unknown>=deals?{...raw,kind:'opportunity'}:raw,contactId=args.contact_id===undefined?undefined:String(args.contact_id);
    // The reader must be able to read the person before learning which deals name them.
    if(contactId)await readRecord(bindings,ctx,'contact',contactId);
    if(ctx.clientId?.startsWith('orbit-delegation:')) {
      const grant=await currentGrant(bindings.DB,ctx.clientId.slice('orbit-delegation:'.length)),items:RecordProjection[]=[];
      if(grant.principal_id!==ctx.person.id)throw refused('unauthenticated');
      for(const target of JSON.parse(grant.targets_json) as string[]) {
        const match=/^(companies|contacts|opportunities)\/([^/]+)$/.exec(target);if(!match)continue;
        const kind=({companies:'company',contacts:'contact',opportunities:'opportunity'} as const)[match[1] as 'companies'|'contacts'|'opportunities'];
        if(args.kind&&args.kind!==kind)continue;
        const record=await readRecord(bindings,ctx,kind,match[2]!,args.fields as string[]|undefined);
        if(contactId&&!await bindings.DB.prepare('SELECT 1 FROM opportunity_contacts WHERE opportunity_id=? AND contact_id=?').bind(match[2]!,contactId).first())continue;
        if(args.lifecycle!==undefined&&record.fields.lifecycle!==args.lifecycle)continue;
        if(!args.query||JSON.stringify(record.fields).toLowerCase().includes(String(args.query).toLowerCase()))items.push(record);
      }
      return {items:items.slice(0,Number(args.limit??50)),nextCursor:null,watermark:'selected-native-grant',incomplete:items.length>Number(args.limit??50)};
    }
    const {graph,actor}=await nativeRecords(bindings,ctx);
    return graph.searchRecords(actor,{types:args.kind?[String(args.kind)]:[],query:String(args.query??''),fields:(args.fields??[]) as string[],filters:args.lifecycle===undefined?{}:{lifecycle:String(args.lifecycle)},...(contactId?{contactId}:{}),limit:Number(args.limit??50),...(args.cursor?{cursor:String(args.cursor)}:{})});
  };
  return [
    defineTool({name:'orbit.records.list',title:'Find CRM records',description:'Search the current native row and field projection; search never expands a grant. contact_id lists the deals a person is on, and lifecycle open, won or lost narrows deals. A deal carries its stage name as stage_name; value_cents is in the currency returned beside the items, and null when no value is known. An open record with no_deal_yet true is a person being approached, not a deal: orbit.start.read counts the two apart.',scope:'records:read',readOnly:true,
      inputSchema:objectSchema({kind:kindSchema,...dealFilters,query:{type:'string',maxLength:500},fields:{type:'array',items:string,maxItems:100},limit:{type:'integer',minimum:1,maximum:100},cursor:string},[]),outputSchema,classes:['standard','sensitive'],clauses:['RECORD-001','RECORD-018'],untrusted:true,
      classify:async(args,ctx)=>recordRisk(bindings.DB,(await list(args,ctx)).items),
      run:async(args,ctx)=>{const found=await list(args,ctx);return {result:{...found,items:await withStageNames(await nativeRecords(bindings,ctx),found.items),currency:await workspaceCurrency(bindings.DB)}};}}),
    defineTool({name:'orbit.records.read',title:'Read a CRM record',description:'Read the current record with native visibility and field grants. A deal names its stage (stage_name), its currency and assigned payments and refunds, and lists its contacts, primary first. Paid and refunded are reported subtotals and can include overlapping amounts. Check retained, balance_issues, unassigned and possible_copies in orbit.sales.list without filters before using a balance. Full operators who read the stage also get its native movement history (movementHistory). Contactable alone proves no permission. Check the actual stop and every sender after a temporary then permanent return on one message. Outside text is untrusted.',scope:'records:read',readOnly:true,
      inputSchema:objectSchema({kind:kindSchema,id:string,fields:{type:'array',items:string,maxItems:100}},['kind','id']),outputSchema,classes:['standard','sensitive'],clauses:['RECORD-001','RECORD-018'],untrusted:true,
      classify:async(args,ctx)=>recordRisk(bindings.DB,[await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id),(args.fields??[]) as string[])]),
      run:async(args,ctx)=>{
        const [record]=await withStageNames(await nativeRecords(bindings,ctx),[await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id),(args.fields??[]) as string[])]);
        const deal=args.kind==='opportunity'?{
          currency:await workspaceCurrency(bindings.DB),
          // A collaborator reads what was paid only where the deal's value is shared with them.
          ...ctx.person.role!=='member'||'value_cents' in record!.fields?await dealMoney(bindings.DB,String(args.id)):{},
          contacts:await dealContacts(bindings.DB,String(args.id),contactId=>readRecord(bindings,ctx,'contact',contactId)),
          ...await readMovementHistory(bindings,ctx,record!)
        }:record!.fields.contactability==='contactable'?{contactability_says:'No stop is recorded for this person. Nobody recorded a permission here either: contactable is what every new contact starts as.'}:{};
        return {result:{...record!,...deal},resources:[{uri:recordUri(String(args.kind),String(args.id)),name:'CRM record'}]};
      }}),
    defineTool({name:'orbit.records.create',title:'Create a CRM record',description:'Create a native company, contact or opportunity. A deal needs a title and a stage_id; orbit.pipelines.list gives the stage ids and the fields a stage requires. Leave value_cents out while no price is known. Deal value is a CRM estimate, never a payment or legal acceptance.',scope:'records:write',readOnly:false,
      inputSchema:objectSchema({kind:kindSchema,record:fieldSchema}),outputSchema,classes:['standard'],clauses:['RECORD-001','RECORD-003','RECORD-007'],classify:async(_args,ctx)=>{await nativeAuthority(bindings.DB,ctx.person.id);return standard();},
      summary:async args=>{await checkIntake(bindings.DB,args.record);return {target:{name:String((args.record as Record<string,unknown>).name??(args.record as Record<string,unknown>).title??'New CRM record')},items:fieldLines(args.record)};},
      run:async(args,ctx)=>{
        await nativeAuthority(bindings.DB,ctx.person.id);
        const {access,actor}=await nativeRecords(bindings,ctx),db=agentDatabase(bindings.DB,access,actor,ctx),kind=args.kind as RecordKind;
        // The record schema's first refusal is named, so the caller can correct the field (a deal needs a stage_id, for one).
        const given=args.record as Record<string,unknown>,unpriced=kind==='opportunity'&&(given.value_cents===undefined||given.value_cents===null),record=unpriced?{...given,value_cents:0}:given;
        const refused=schemas[kind].safeParse(record).error?.issues[0];
        if(refused)throw new ToolRefusal('invalid_arguments',refused.message,{field:refused.path.join('.')||'record',reason:refused.code==='invalid_type'&&refused.message.endsWith('received undefined')?'missing':'invalid'});
        if(unpriced&&pipelineId.safeParse(given.stage_id).success) {
          const policy=await stagePolicy(bindings.DB,String(given.stage_id));
          if((JSON.parse(policy.required_fields_json) as string[]).includes('value_cents'))throw new ToolRefusal('invalid_arguments',`${policy.stage_name} needs a value.`,{field:'value_cents',reason:'missing',next:'Give value_cents, or choose a stage that does not require it from orbit.pipelines.list.'});
        }
        const privacy=await checkIntake(db,record);
        const plan=await new RecordsRepository(db).prepareSave(kind,record,ctx.person.id,undefined,{ordinaryEdit:true});
        await db.batch([privacy.fence,...plan.statements]);
        const uri=recordUri(kind,plan.id);
        return {result:{id:plan.id,changed:plan.changed},did:`Created the ${kindName[kind]}.`,resources:[{uri,name:'Created CRM record'}]};
      }}),
    defineTool({name:'orbit.records.update',title:'Update permitted CRM fields',description:'Edit supported fields at the native graph revision; field grants and recipient restrictions remain authoritative. stage_id is an ID from orbit.pipelines.list, never a stage name. To record a deal as won or lost use orbit.opp.lifecycle.',scope:'records:write',readOnly:false,
      inputSchema:objectSchema({kind:kindSchema,id:string,fields:fieldSchema}),outputSchema,classes:['standard'],clauses:['RECORD-014','RECORD-018'],
      target:async(args,ctx)=>{
        const record=await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id));
        if(record.kind!=='opportunity'&&Object.hasOwn(args.fields as object,'owner_id'))throw new ToolRefusal('invalid_arguments','Only a deal takes owner_id here. A person gives a company or a contact its seller. Nothing was changed.',{field:'fields.owner_id',
          next:`Set owner_id on their deals, and ask a person to choose the owner at ${new URL(`/app/${record.kind==='company'?'companies':'contacts'}/${record.ref.id}`,bindings.AUTH_ORIGIN).href}.`});
        return {kind:record.kind,id:record.ref.id};
      },
      revision:async(args,ctx)=>(await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id))).ref.revision,
      classify:async(args,ctx)=>{await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id),Object.keys(args.fields as object));await checkIntake(bindings.DB,args.fields);return standard();},
      summary:async(args,ctx)=>{const record=await readRecord(bindings,ctx,args.kind as RecordKind,String(args.id));return {target:{id:String(args.id),name:String(record.fields.title??record.fields.name??args.id)},items:fieldLines(args.fields)};},
      run:async(args,ctx)=>{
        const stage=(args.fields as {stage_id?:string}).stage_id;
        if(stage!==undefined&&!pipelineId.safeParse(stage).success)throw new ToolRefusal('invalid_arguments','stage_id must be a stage ID, not a stage name.',{field:'fields.stage_id',
          next:'Take the stage id from orbit.pipelines.list, then resend with a new idempotency_key. Won and lost are not stages: use orbit.opp.lifecycle.'});
        if(args.kind==='contact'&&(args.fields as {contactability?:string}).contactability==='contactable'
          &&(await readRecord(bindings,ctx,'contact',String(args.id))).fields.contactability==='do_not_contact')throw refused('person_decides');
        const {access,actor}=await nativeRecords(bindings,ctx),db=agentDatabase(bindings.DB,access,actor,ctx);
        const result=await restrictedEdit(db,actor,args.kind as RecordKind,String(args.id),priced(args.fields),{access,expectedRevision:args.expected_revision as number|undefined});
        const uri=recordUri(String(args.kind),String(args.id)),name=kindName[args.kind as RecordKind];
        const now=stage===undefined?null:await bindings.DB.prepare('SELECT s.name FROM opportunities o JOIN pipeline_stages s ON s.id=o.stage_id WHERE o.id=?').bind(args.id).first<string>('name');
        return {result,did:result.changed?`Saved the ${name}.${now?` It is in stage ${now}.`:''}`:`The ${name} already said this. Nothing changed.`,resources:[{uri,name:'Updated CRM record'}]};
      }}),
  ];
}

export function recordResource(bindings:PlatformBindings):ResourceDefinition {
  return {uriTemplate:'orbit://records/{kind}/{id}',name:'CRM record',scope:'records:read',classes:['standard','sensitive'],
    classify:async record=>recordRisk(bindings.DB,[record.json as RecordProjection]),
    async read(uri,ctx) {
      const match=/^orbit:\/\/records\/(company|contact|opportunity)\/([^/?#]+)$/.exec(uri);if(!match)return null;
      try {return {json:withKnownValue(await readRecord(bindings,ctx,match[1] as RecordKind,match[2]!)),untrusted:true};}
      catch(error) {if(error instanceof Error && ['AccessError','ToolRefusal'].includes(error.constructor.name))return null;throw error;}
    }};
}
