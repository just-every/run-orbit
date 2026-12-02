import {z} from 'zod';
import {parseJson} from '../../../../modules/import-kit/readers/json';
import {RecordError} from '../../records/shared';
import {sha256} from '../../../../modules/import-kit/d1/index';

export const endpoints = {
 users:'/api/v1/users', pipelines:'/api/v2/pipelines', stages:'/api/v2/stages',
 organizations:'/api/v2/organizations', persons:'/api/v2/persons',
 deals:'/api/v2/deals', archivedDeals:'/api/v2/deals/archived',
 notes:'/api/v1/notes', activities:'/api/v2/activities', files:'/api/v1/files',
 leads:'/api/v1/leads', products:'/api/v2/products', projects:'/api/v2/projects',
 activityFields:'/api/v2/activityFields', organizationFields:'/api/v2/organizationFields', personFields:'/api/v2/personFields', dealFields:'/api/v2/dealFields',
} as const;
export type Entity = keyof typeof endpoints;
export type ExportRow = {entity:Entity; id:string; pointer:string; data:Record<string,unknown>; duplicate:boolean};
export type ExportFile = ReturnType<typeof parseExport>;

const row = z.record(z.string(),z.unknown());
const page = z.object({success:z.literal(true),data:z.array(row).nullable(),additional_data:row.optional()}).loose();
const envelope = z.object({
 account:z.string().regex(/^[1-9]\d{0,19}$/),
 requestCursors:z.record(z.string(),z.array(z.string().min(1).nullable()).max(101)).optional(),
 pages:z.record(z.string(),z.array(page).min(1).max(101)),
}).strict();

export function exportId(value:unknown):string {
 if (typeof value==='number' && Number.isSafeInteger(value) && value>0) return String(value);
 if (typeof value==='string' && (/^[1-9]\d{0,19}$/.test(value) || /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value) || /^[a-f\d]{40}$/i.test(value))) return value;
 return '';
}

const escapePointer = (part:string) => part.replaceAll('~','~0').replaceAll('/','~1');
const required:Entity[] = ['users','pipelines','stages','organizations','persons','deals','archivedDeals','notes','activities','files'];

// Node and the Worker expose the original numeric token to JSON revivers.
// Inspect it before binary floating point can round a fractional cent away.
function readDealValue(this:Record<string,unknown>,key:string,value:unknown,context?:{source?:string}){
 if(key!=='value'||typeof value!=='number'||!Object.hasOwn(this,'currency')||!Object.hasOwn(this,'pipeline_id'))return value;
 if(!context?.source)throw new Error('Exact numeric input is unavailable.');
 const [coefficient,exponent='0']=context.source.toLowerCase().split('e');
 const fractionLength=coefficient!.split('.')[1]?.length??0;
 const excessPlaces=fractionLength-Number(exponent)-2;
 const digits=coefficient!.replace(/[-.]/g,'');
 return excessPlaces>0&&/[1-9]/.test(digits.slice(-excessPlaces))?null:value;
}

export function parseExport(raw:string) {
 if (Buffer.byteLength(raw)>2_000_000) throw new RecordError(413,'The Pipedrive export exceeds 2 MB of UTF-8 data.');
 const json=raw.replace(/^\uFEFF/,'');
 let input:unknown;
 try {
  // The shared reader rejects duplicate keys, including escaped aliases.
  // The reviver then reads exact deal prices from the original decimal text.
  parseJson(json,{artifact:'pipedrive-api-export.json'});
  input=JSON.parse(json,readDealValue);
 } catch { throw new RecordError(400,'Provide a valid Pipedrive JSON export file with unique keys.'); }
 const result=envelope.safeParse(input);
 if (!result.success) throw new RecordError(400,'Group successful Pipedrive GET response pages by endpoint in the export file.');
 const {account,pages,requestCursors}=result.data;
 if (Object.keys(pages).some(path=>!Object.values<string>(endpoints).includes(path))) throw new RecordError(400,'The export contains an unrecognized endpoint. Check the documented endpoint list.');
 const missing=required.filter(entity=>!Object.hasOwn(pages,endpoints[entity]));
 if (missing.length) throw new RecordError(400,`Include all response pages for ${missing.map(entity=>endpoints[entity]).join(', ')}. Use the actual empty response when an endpoint returns zero rows.`);

 const seen=new Set<string>();
 const rows:ExportRow[]=[];
 const counts:Partial<Record<Entity,number>>={};
 for (const [entity,path] of Object.entries(endpoints) as [Entity,string][]) {
  const source=pages[path];
  if (!source) continue;
  if (entity==='users' && source.length!==1) throw new RecordError(400,'Include the single GET /api/v1/users response.');
  const cursorPage=path.startsWith('/api/v2/');
  const requests=requestCursors?.[path];
  if (cursorPage&&(!requests||requests.length!==source.length||requests[0]!==null))
   throw new RecordError(400,`Incomplete request cursor pagination for ${path}. Include one requestCursors entry per response, starting with null.`);
  counts[entity]=0;
  let nextStart=0;
  const cursors=new Set<string>();
  for (const [index,response] of source.entries()) {
   const more=index<source.length-1;
   const extra=response.additional_data;
   const cursor=extra?.next_cursor;
   const pagination=(extra?.pagination??extra) as Record<string,unknown>|undefined;
   if (cursorPage && (more ? typeof cursor!=='string'||!cursor||cursors.has(cursor)||requests![index+1]!==cursor : cursor!==null)) {
    throw new RecordError(400,`Incomplete or repeated cursor pagination for ${path} at page ${index+1}.`);
   }
   if (typeof cursor==='string') cursors.add(cursor);
   const sourceHasMore=pagination?.more_items_in_collection===true;
   if (path.startsWith('/api/v1/') && entity!=='users' &&
     (typeof pagination?.more_items_in_collection!=='boolean'||sourceHasMore!==more || pagination.start!==nextStart ||
      (more&&(!Number.isSafeInteger(pagination?.next_start)||Number(pagination?.next_start)<=nextStart)))) {
    throw new RecordError(400,`Incomplete or out-of-order offset pagination for ${path} at page ${index+1}.`);
   }
   nextStart=Number(pagination?.next_start);
   if (more&&!response.data?.length) throw new RecordError(400,`Empty continuation page for ${path} at page ${index+1}.`);
   for (const [offset,data] of (response.data??[]).entries()) {
    const fieldCode=entity.endsWith('Fields')&&typeof data.field_code==='string'&&/^[a-zA-Z0-9_]{1,100}$/.test(data.field_code)?data.field_code:'';
    const id=fieldCode||exportId(data.id);
    const key=`${entity==='archivedDeals'?'deals':entity}:${id}`;
    rows.push({entity,id,pointer:`/pages/${escapePointer(path)}/${index}/data/${offset}`,data,duplicate:!!id&&seen.has(key)});
    if (id) seen.add(key);
    counts[entity]!++;
   }
  }
 }
 if (Object.values(counts).some(count=>count>1000)) throw new RecordError(413,'Each Pipedrive endpoint supports up to 1,000 export rows per review.');
 // Reject every occurrence when an ID is ambiguous, including across active/archived deals.
 const duplicates=new Set(rows.filter(item=>item.duplicate).map(({entity,id})=>`${entity==='archivedDeals'?'deals':entity}:${id}`));
 for (const item of rows) item.duplicate=duplicates.has(`${item.entity==='archivedDeals'?'deals':item.entity}:${item.id}`);
 return {account,rows,counts,raw,digest:sha256(raw)};
}

export const stringValue=(value:unknown)=>typeof value==='string'?value:typeof value==='number'&&Number.isFinite(value)?String(value):'';
export const sourceDeleted=(data:ExportRow['data'])=>data.is_deleted===true||data.active_flag===false;
export const badIdentity=(item:ExportRow)=>!item.id?'Source ID is missing or invalid.':item.duplicate?'Duplicate source ID. Export one authoritative row for this ID.':null;
export type Disposition = {entity:Entity;sourceId:string;pointer:string;status:'ready'|'carried'|'not_carried';reason?:string;recordId?:string};
export const disposition=(item:ExportRow,status:Disposition['status'],reason?:string,recordId?:string):Disposition=>
 ({entity:item.entity,sourceId:item.id,pointer:item.pointer,status,...reason?{reason}:{},...recordId?{recordId}:{}});
