import {isRecordMailDatabase} from '../outreach/record-mail-storage';
import {LibraryRepository,type LibraryKind} from './library-repository';
import {WorkbenchError} from '../workbench/repository';
import {mergeFieldLabel} from './merge-field-labels';
import {payloadHash} from '../../platform/source-security';
export type LibrarySelection=Partial<Record<LibraryKind,{id:string;revision:number}>>;
interface RenderDraft {id:string;revision:number;subject:string;body:string;recipient_email:string;library_selection_json:string;merge_review_json:string|null}
export interface RenderReview {revision:number;sourceSubject:string;sourceBody:string;subject:string;body:string;recipientEmail:string;fields:{name:string;value:string|null}[];missing:string[];stale:string[];reviewHash:string;required:boolean;reviewed:boolean}
const nativeContextSql=`SELECT json_object('contact.name',c.name,'contact.first_name',CASE WHEN instr(trim(c.name),' ')>0 THEN substr(trim(c.name),1,instr(trim(c.name),' ')-1) ELSE trim(c.name) END,'contact.email',c.email,'contact.job_title',c.job_title,'company.name',co.name,'deal.title',o.title,'owner.name',a.display_name,'owner.email',a.email) AS value FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN companies co ON co.id=COALESCE(c.company_id,o.company_id) LEFT JOIN operators a ON a.id=o.owner_id WHERE d.id=?`;
const recordContextSql=`SELECT json_object('contact.name',c.name,'contact.first_name',CASE WHEN instr(trim(c.name),' ')>0 THEN substr(trim(c.name),1,instr(trim(c.name),' ')-1) ELSE trim(c.name) END,'contact.email',c.email,'contact.job_title',c.job_title,'company.name',co.name,'deal.title',o.title,'owner.name',a.display_name,'owner.email',a.email) AS value FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id LEFT JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN companies co ON co.id=c.company_id LEFT JOIN record_ownership ro ON ro.record_type='contact' AND ro.record_id=c.id LEFT JOIN operators a ON a.id=CASE WHEN d.opportunity_id IS NOT NULL THEN o.owner_id ELSE ro.owner_id END WHERE d.id=?`;
const contextSql=(db:D1Database)=>isRecordMailDatabase(db)?recordContextSql:nativeContextSql;
const mergeText=(source:string,values:Record<string,string|null>,field:(name:string,value:string|null)=>void=()=>{})=>source.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(_,name:string)=>{const value=values[name]??null;field(name,value);return value??`{{${name}}}`;});

/** A merged line that only repeats the line next to it is dropped, so a sign-off of {{owner.name}} over the company's
 * name reads once when the owner's name is the company's name. Lines the author wrote twice stay as written. */
const mergeBody=(source:string,values:Record<string,string|null>,field?:(name:string,value:string|null)=>void)=>{
 const lines=source.split('\n'),merged=lines.map(line=>/\{\{[^{}]+\}\}/.test(line)),out=lines.map(line=>mergeText(line,values,field));
 const same=(i:number,j:number)=>j>=0&&j<out.length&&out[i]!.trim()!==''&&out[i]!.trim()===out[j]!.trim();
 return out.filter((_,i)=>!(merged[i]&&(same(i,i-1)||(same(i,i+1)&&!merged[i+1])))).join('\n');
};

/** A list or citation reads the same current merge values as exact-content review. */
export async function draftDisplaySubject(db:D1Database,id:string):Promise<string>{
 const subject=await db.prepare('SELECT subject FROM drafts WHERE id=?').bind(id).first<string>('subject');
 if(subject===null)return 'Saved draft unavailable';
 if(!subject.includes('{{')&&!subject.includes('}}'))return subject;
 const context=await db.prepare(contextSql(db)).bind(id).first<{value:string}>();
 if(!context)return 'Draft needs a linked recipient';
 const rendered=mergeText(subject,JSON.parse(context.value));
 return rendered.includes('{{')||rendered.includes('}}')?'Draft needs merge values':rendered;
}

export async function renderDraft(db:D1Database,id:string,actor:string){
 const library=new LibraryRepository(db);await library.access(actor);
 const draft=await db.prepare('SELECT id,revision,subject,body,recipient_email,library_selection_json,merge_review_json FROM drafts WHERE id=?').bind(id).first<RenderDraft>();
 if(!draft)throw new WorkbenchError(404,'Draft not found.');
 const context=await db.prepare(contextSql(db)).bind(id).first<{value:string}>();if(!context)throw new WorkbenchError(409,'Choose a current linked recipient before rendering.');
 const values=JSON.parse(context.value) as Record<string,string|null>,fields=new Map<string,string|null>(),missing:string[]=[],stale:string[]=[];
 const expand=(source:string)=>{const rendered=mergeBody(source,values,(name,value)=>{fields.set(name,value);if(!value?.trim())missing.push(name);});if(rendered.includes('{{')||rendered.includes('}}'))missing.push('Unresolved merge field');return rendered;};
 const selection=JSON.parse(draft.library_selection_json) as LibrarySelection,selectionGuards:D1PreparedStatement[]=[];
 for(const [kind,selected]of Object.entries(selection)){
  const entry=await db.prepare("SELECT id,revision,kind FROM message_library WHERE id=? AND (visibility='shared' OR owner_id=?)").bind(selected.id,actor).first<{id:string;revision:number;kind:string}>();
  if(!entry||entry.kind!==kind||entry.revision!==selected.revision)stale.push(`${kind} changed or is no longer available; apply its current revision again`);
  selectionGuards.push(db.prepare("INSERT INTO runtime_controls(name,value) SELECT 'merge_review_changed',NULL WHERE NOT EXISTS(SELECT 1 FROM message_library WHERE id=? AND revision=? AND kind=? AND (visibility='shared' OR owner_id=?))").bind(selected.id,selected.revision,kind,actor));
 }
 const subject=expand(draft.subject),body=expand(draft.body);
 if(subject.length>998||body.length>100000)missing.push('Rendered message exceeds the subject or body limit');
 const required=fields.size>0||Object.keys(selection).length>0;
 const snapshot={revision:draft.revision,sourceSubject:draft.subject,sourceBody:draft.body,subject,body,recipientEmail:draft.recipient_email,fields:[...fields].map(([name,value])=>({name,value})),selection,context:context.value};
 const reviewHash=await payloadHash(JSON.stringify(snapshot));
 const review:RenderReview={...snapshot,missing:[...new Set(missing)],stale,reviewHash,required,reviewed:!required||Boolean(draft.merge_review_json&&JSON.parse(draft.merge_review_json).reviewHash===reviewHash)};
 const guards=[library.permissionFence(actor),db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'merge_review_changed',NULL WHERE COALESCE((${contextSql(db)}),'')<>? OR NOT EXISTS(SELECT 1 FROM drafts WHERE id=? AND revision=? AND subject=? AND body=? AND recipient_email=? AND library_selection_json=?)`).bind(id,context.value,id,draft.revision,draft.subject,draft.body,draft.recipient_email,draft.library_selection_json),...selectionGuards];
 return {draft,review,guards};
}
export function requireRendered(review:RenderReview){if(review.missing.length||review.stale.length)throw new WorkbenchError(409,`Resolve merge fields before approval: ${[...review.missing.map(mergeFieldLabel),...review.stale].join('; ')}`);if(!review.reviewed)throw new WorkbenchError(409,'Merge variables changed or have not been reviewed. Review the exact rendered message again.');}
