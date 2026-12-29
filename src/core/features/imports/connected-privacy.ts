import {inputMailboxes,intakePrivacy} from '../records/intake-privacy';
import {markedSources} from './erased-rows';
import type {PageJob} from './hubspot/inventory';
import type {Snapshot} from './pipedrive/provider';

const kinds:Record<string,string>={contacts:'contact',persons:'contact',companies:'company',organizations:'company',deals:'deal',notes:'note',tasks:'task',meetings:'meeting',calls:'call'};
export type ConnectedPage={resource?:string;rows:Record<string,unknown>[];contactLinks?:boolean};

export function hubspotPage(job:PageJob,rows:ConnectedPage['rows']):ConnectedPage{
 return {resource:job.kind==='objects'?job.object:undefined,contactLinks:job.kind==='associations'&&job.target==='contacts',rows};
}

export function savedHubSpotPage(json:string){
 const {job,data}=JSON.parse(json);
 return hubspotPage(job,data.results);
}
export function pipedrivePages(json:string):ConnectedPage[]{
 const snapshot:Snapshot=JSON.parse(json);
 return Object.entries(snapshot).map(([resource,rows])=>({resource,rows}));
}

// Pipedrive can return either a numeric ID or a record with an ID.
const sourceId=(value:unknown)=>value&&typeof value==='object'?(value as {id?:unknown}).id:value;

/** Batch the checks across saved pages. Preserve provider values until after
 * screening: neither connector's contact CSV includes secondary addresses. */
export async function matchedRows(db:D1Database,namespace:string,pages:ConnectedPage[]){
 if(!pages.length)return 0;
 const privacy=await intakePrivacy(db);
 const hasSources=await db.prepare("SELECT 1 FROM ik_d1_erased_sources WHERE destination='workspace' LIMIT 1").first();
 if(!privacy.marked&&!hasSources)return 0;
 const candidates=pages.flatMap(({resource,rows,contactLinks})=>{
  const kind=resource&&Object.hasOwn(kinds,resource)?kinds[resource]:undefined;
  return rows.map(row=>{
   const sources:{kind:string;id:string}[]=[];
   const id=sourceId(row.id),person=sourceId(contactLinks?row.toObjectId:kind?row.person_id:null);
   if(kind&&id!=null)sources.push({kind,id:String(id)});
   if(person!=null)sources.push({kind:'contact',id:String(person)});
   return {sources,addresses:privacy.marked?inputMailboxes(row):[]};
  });
 });
 const blocked=await privacy.matches(candidates.flatMap(row=>row.addresses));
 const marked=new Set(hasSources?await markedSources(db,namespace,candidates.flatMap(row=>row.sources)):[]);
 return candidates.filter(row=>row.addresses.some(email=>blocked.has(email))||row.sources.some(source=>marked.has(source))).length;
}

/** Associations may arrive later. Never silently cut rows out of an exact
 * provider page, or leave their history detached. */
export async function refusedPage(db:D1Database,namespace:string,page:ConnectedPage){
 const count=await matchedRows(db,namespace,[page]);
 return count?`${count} source rows matched prior erasures. This page was not loaded. Use a screened CSV export for the remaining rows and their links.`:null;
}
