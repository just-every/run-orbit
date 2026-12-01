import {z} from 'zod';
import {collaboratorWorkspaceReads,workspaceReadPath} from './workspace-reads';
import type {MiddlewareHandler} from 'hono';
import {matchedRoutes} from 'hono/route';
import type {AuthenticatedOperator} from '../identity';
import {AccessService} from './service';
import {isFullOperator} from './identity-class';
import {isAssignedSeller,sellerEditableFields} from './seller-policy';
import {RecordError} from '../records/shared';
import {legacyDatabase} from './legacy-database';
import {RecordsRepository} from '../records/repository';
import {AccessError,deny,check} from './errors';
import {revisionGuard} from './mutations';
import {createRecordsRoutes} from '../records/routes';
import type {ActorContext} from '../../shared/expansion-contracts';
import {collaboratorMentions,createCollaboratorNotificationRoutes} from '../notifications/collaborator';
export const nativeEditableFields={contact:['name','email','phone','job_title','timezone','company_id','contactability','custom_fields'],company:['name','primary_domain','custom_fields'],opportunity:['title','stage_id','owner_id','company_id','value_cents','expected_close_at','contact_ids','primary_contact_id','custom_fields']} as const;
export async function restrictedEdit(db:D1Database,c:ActorContext,kind:keyof typeof nativeEditableFields,id:string,raw:unknown,options:{access?:AccessService;expectedRevision?:number;base?:Record<string,unknown>}={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))deny('Provide a record field object.');const patch=raw as Record<string,unknown>;if(Object.keys(patch).some(key=>!(nativeEditableFields[kind] as readonly string[]).includes(key)))deny('This record field cannot be edited.');if(patch.contactability!==undefined&&patch.contactability!=='do_not_contact')deny('Collaborators cannot clear do-not-contact.');
 if(patch.custom_fields&&typeof patch.custom_fields==='object'&&Object.hasOwn(patch.custom_fields,'import_source'))deny('The import record cannot be edited here.');
 if(patch.custom_fields!==undefined&&(!patch.custom_fields||typeof patch.custom_fields!=='object'||Array.isArray(patch.custom_fields)||Object.values(patch.custom_fields).some(value=>value!==null&&typeof value==='object')))deny('Custom fields must be flat scalar values.');
 const fields=Object.keys(patch).flatMap(key=>key==='custom_fields'?Object.keys(patch[key] as object).map(field=>`custom_fields_json.${field}`):[key]);
 const access=options.access??new AccessService(db);await access.authorize(c,'graph.update',{...c,type:kind,id},fields);const row=await db.prepare('SELECT revision FROM graph_records WHERE id=? AND workspace_id=? AND kind=?').bind(id,c.workspaceId,kind).first<{revision:number}>();if(!row)deny('Record is unavailable.');if(options.expectedRevision!==undefined&&row.revision!==options.expectedRevision)throw new AccessError('conflict','Record revision changed.');
 const related: {kind:'company'|'contact';id:string}[]=[];
 if(typeof patch.company_id==='string')related.push({kind:'company',id:patch.company_id});
 if(patch.contact_ids!==undefined){check(Array.isArray(patch.contact_ids)&&patch.contact_ids.every(id=>typeof id==='string'),'Choose related contact identities.');for(const id of patch.contact_ids as string[])related.push({kind:'contact',id});}
 if(typeof patch.primary_contact_id==='string')related.push({kind:'contact',id:patch.primary_contact_id});
 const relatedFences=[];for(const ref of related){await access.authorize(c,'graph.read',{...c,type:ref.kind,id:ref.id},[]);const current=await db.prepare('SELECT revision FROM graph_records WHERE workspace_id=? AND kind=? AND id=? AND retired_into_id IS NULL').bind(c.workspaceId,ref.kind,ref.id).first<{revision:number}>();if(!current)deny('Related record is unavailable.');relatedFences.push(...revisionGuard('graph_records',ref.id,c.workspaceId,current.revision,ref.kind));}
 const table={contact:'contacts',company:'companies',opportunity:'opportunities'}[kind],current=await db.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first<Record<string,any>>();if(!current)deny('Record is unavailable.');if(options.base&&Object.entries(options.base).some(([field,value])=>current[field]!==value&&current[field]!==patch[field]))throw new AccessError('conflict','This deal changed while you were editing.');
 const merged:Record<string,unknown>={...Object.fromEntries(nativeEditableFields[kind].filter(key=>key in current).map(key=>[key,current[key]])),...patch,custom_fields:{...JSON.parse(current.custom_fields_json),...(patch.custom_fields??{}) as object}};
 if(kind==='opportunity'){const related=(await db.prepare('SELECT contact_id,is_primary FROM opportunity_contacts WHERE opportunity_id=?').bind(id).all<{contact_id:string;is_primary:number}>()).results;merged.contact_ids??=related.map(r=>r.contact_id);merged.primary_contact_id??=related.find(r=>r.is_primary)?.contact_id??null;}
 const plan=await new RecordsRepository(db).prepareSave(kind,merged,c.principal.kind==='operator'?c.principal.operatorId:'',id,{ordinaryEdit:true});
 await db.batch([...access.fence(c),...revisionGuard('graph_records',id,c.workspaceId,row.revision,kind),...relatedFences].map(s=>db.prepare(s.sql).bind(...s.bindings)).concat(plan.statements));return{id:plan.id,changed:plan.changed};
}
/** Every native API has a class boundary. Restricted reads use the same fenced native repositories. */
export function collaboratorNativeBoundary(db:D1Database):MiddlewareHandler<{Variables:{operator:AuthenticatedOperator}}>{return async(c,next)=>{
 const operator=c.get('operator');if(await isFullOperator(db,operator.operatorId)){await next();return;}
 const seller=await isAssignedSeller(db,operator.operatorId);
 try{const path=c.req.path;
  const reading=['GET','HEAD'].includes(c.req.method);
  if(seller){
   const deal=/^\/api\/v1\/records\/opportunity\/([0-9A-HJKMNP-TV-Z]{26})$/.exec(path);
   const list=path==='/api/v1/records/opportunity';
   if(c.req.method==='PATCH'&&deal){
    const input=z.object({changes:z.record(z.string(),z.unknown()),base:z.record(z.string(),z.unknown()).default({})}).strict().safeParse(await c.req.json());
    check(input.success,'Send the changed values and the values they replace.');
    const {changes,base}=input.data;
    const fields=Object.keys(changes);
    check(fields.length&&fields.every(key=>sellerEditableFields.includes(key))&&Object.keys(base).every(key=>fields.includes(key)),'Change the deal title, value or expected close date.');
    const access=new AccessService(db),actor=await access.authorizeLegacy(operator,crypto.randomUUID(),'legacy.write');
    const result=await restrictedEdit(db,actor,'opportunity',deal[1],changes,{access,base});
    const record=await legacyDatabase(db,actor).prepare('SELECT * FROM opportunities WHERE id=?').bind(deal[1]).first();
    if(!record)return c.json({error:'Record does not exist.'},404);
    return c.json({...result,record});
   }
   if(!reading||!(deal||list||workspaceReadPath(path)&&!path.startsWith('/api/v1/today')))deny('Assigned-only sellers can work with their own and shared deals.');
  }
  // RECORD-023: a collaborator reads only their own mention notifications about records shared with them with entries now.
  // The scoped reads require an active membership and a live grant, so someone who has not accepted an invitation reads none.
  if(path==='/api/v1/notifications'||path.startsWith('/api/v1/notifications/')||(path==='/api/v1/records/mentions'&&c.req.method==='GET')){
   if(path==='/api/v1/records/mentions')return c.json({mentions:await collaboratorMentions(db,operator.operatorId)});
   const {Hono}=await import('hono');const scoped=new Hono<{Variables:{operator:AuthenticatedOperator}}>(),url=new URL(c.req.url);url.pathname=url.pathname.slice('/api/v1/notifications'.length)||'/';scoped.use('*',async(ctx,next)=>{ctx.set('operator',operator);await next();});scoped.route('/',createCollaboratorNotificationRoutes(db));return scoped.fetch(new Request(url,c.req.raw));
  }
  const access=new AccessService(db);
  const actor=await access.authorizeLegacy(operator,crypto.randomUUID(),reading?'legacy.read':'legacy.write').catch(error=>{if(!reading&&error instanceof AccessError&&error.status===403)deny('Your collaborator access does not allow this change. Ask a full operator to make it.');throw error;});
  if(['GET','HEAD'].includes(c.req.method)&&workspaceReadPath(path)){
   const url=new URL(c.req.url);url.pathname=url.pathname.slice('/api/v1'.length);return await collaboratorWorkspaceReads(db,actor,operator.operatorId).fetch(new Request(url,c.req.raw));
  }
  if(!path.startsWith('/api/v1/records/')||path.includes('/archive')||path.startsWith('/api/v1/records/mention')){
   // A read no Orbit route serves (GET /api/v1/contacts never existed; contacts are /api/v1/records/contact) is not
   // found, exactly as for a full operator. The boundary refuses only doors that exist.
   if(reading&&!matchedRoutes(c).some(route=>route.method==='GET'))return c.notFound();
   deny('This native operation requires a full operator.');
  }
  const edit=/^\/api\/v1\/records\/(contact|company|opportunity)\/([0-9A-HJKMNP-TV-Z]{26})$/.exec(path);
  if(c.req.method==='PUT'&&edit)return c.json(await restrictedEdit(db,actor,edit[1] as keyof typeof nativeEditableFields,edit[2],await c.req.json()));
  if(!['GET','HEAD'].includes(c.req.method))deny('Only explicitly permitted record edits are available to collaborators.');
  const child=createRecordsRoutes(legacyDatabase(db,actor),{ownership:false}),url=new URL(c.req.url);url.pathname=url.pathname.slice('/api/v1/records'.length)||'/';
  const {Hono}=await import('hono');const scoped=new Hono<{Variables:{operator:AuthenticatedOperator}}>();scoped.use('*',async(ctx,next)=>{ctx.set('operator',operator);await next();});scoped.route('/',child);return scoped.fetch(new Request(url,c.req.raw));
 }catch(error){
  if(error instanceof AccessError||error instanceof RecordError)return c.json({error:error.message},error.status);
  if(seller&&/access_write_guards/.test(String(error)))return c.json({error:'Deal access changed. Reload the record.'},409);
  throw error;
 }
};}
