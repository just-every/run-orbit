import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, dirname, resolve} from 'node:path';
import {z} from 'zod';
import {defaultMapping, fields, importInput, kinds, type ImportFile, type ImportKind} from '../src/core/features/imports/contracts';
import {numericDate} from '../src/core/features/imports/source-time';
import {sendTimes, type DateOrder} from '../src/core/features/switch-on/send-times';
import {parseCsv} from '../src/core/shared/csv';

const linkable = ['company','contact','deal'] as const;
type Linkable = typeof linkable[number];
const same = z.record(z.string().min(1),z.string().min(1));

/** What an agent writes beside the files another CRM exported. Column names are that CRM's own. */
const manifestSchema = z.object({
 account:importInput.shape.account,
 files:z.array(z.object({
  kind:z.enum(kinds), path:z.string().min(1),
  /** Orbit field to column. `null` leaves out a column Orbit would have recognised. */
  mapping:z.record(z.string(),z.string().nullable()).default({}),
  customFields:z.array(z.string()).default([]),
  /** One column that names a record of any type, as many CRMs write it on notes and tasks. */
  parent:z.string().min(1).optional(),
  /** Which way round this file writes dates such as 05/01/2027. */
  dates:z.enum(['day-first','month-first']).optional(),
  separator:z.enum([';',',','|']).default(';'),
 }).strict()).min(1),
 stages:z.record(z.string(),z.object({pipeline:z.string().min(1),stage:z.string().min(1),outcome:z.enum(['open','won','lost']).optional()}).strict()).default({}),
 owners:z.record(z.string(),z.email().nullable()).default({}),
 rates:importInput.shape.rates,
 same:z.object({company:same.default({}),contact:same.default({})}).strict().default({company:{},contact:{}}),
 contactability:importInput.shape.contactability,
}).strict();
export type Manifest = z.infer<typeof manifestSchema>;
export interface SourceFile extends ImportFile {
 /** The record's own place in the exported files, for every row that is sent. */
 rows:{file:string;row:number}[];
}
interface Settled {
 kind:ImportKind; name:string; headers:string[]; mapping:Record<string,string>; customFields:string[]; separator:ImportFile['separator'];
 rows:{values:string[];row:number}[];
}

const cell = (value:string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"','""')}"` : value;
const written = (rows:string[][]) => rows.map(row=>row.map(cell).join(',')).join('\r\n');
const linkField = (kind:Linkable) => `${kind}_ids`;

function table(name:string, csv:string){
 const [headers,...rows] = parseCsv(csv.replace(/^\uFEFF/,''));
 if(!headers) throw new Error(`${name} is empty.`);
 return {headers,rows};
}
function column(name:string, headers:string[], header:string){
 const index = headers.indexOf(header);
 if(index<0) throw new Error(`${name} has no column “${header}”. Its columns are: ${headers.join(', ')}.`);
 return index;
}

const dateFields = ['close_date','created_at','closed_at','occurred_at','due_at'];
/** Old tools write 05/01/2027 the way the exporting person's country does, so each file says which way that is. Such dates then travel as
 * 2027-01-05, with their time still on the workspace clock. */
function datesInOrder(name:string, headers:string[], rows:string[][], mapping:Record<string,string>, order?:DateOrder){
 const found = dateFields.flatMap(field=>{
  const at = mapping[field]===undefined ? -1 : headers.indexOf(mapping[field]);
  return at<0 ? [] : rows.flatMap((values,index)=>numericDate.test(values[at]??'') ? [{values,at,row:index+2,text:values[at].trim()}] : []);
 });
 if(!found.length) return;
 const texts = found.map(({text})=>text), looks = sendTimes(texts,'UTC').order;
 if(!order){
  const {text,at} = found[0], day = (chosen:DateOrder) => {const time = sendTimes([text],'UTC',chosen).read(text); return 'at' in time ? new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'long'}).format(new Date(time.at)) : '';};
  const readings = [...new Set([day('day-first'),day('month-first')])].filter(Boolean);
  throw new Error(`${name}: the column “${headers[at]}” holds dates like ${text}${readings.length>1 ? `, which is ${readings.join(' or ')}` : ''}. Add "dates": "day-first" or "dates": "month-first" to this file in the manifest.${looks==='day-first' || looks==='month-first' ? ` Its own dates look ${looks}.` : ''}`);
 }
 const wall = sendTimes(texts,'UTC',order), elsewhere = sendTimes(texts,'Asia/Tokyo',order);
 for(const {values,at,row,text} of found){
  if(Number(/(\d{1,2})[-/.](\d{1,2})[-/.]/.exec(text)![order==='day-first' ? 2 : 1])>12) throw new Error(`${name} row ${row}: ${text} in “${headers[at]}” cannot be ${order}. Correct the date, or the "dates" of this file in the manifest.`);
  const time = wall.read(text), other = elsewhere.read(text);
  // A date nobody can read stays as it is, and the plan lists its row. A time with an offset of its own is the same moment on every clock.
  if('at' in time && 'at' in other) values[at] = time.at===other.at ? time.at : time.dayOnly ? time.at.slice(0,10) : time.at.slice(0,19).replace('T',' ');
 }
}

/** Orbit takes one file of each kind. Leads and contacts are both people, so their files travel as one, joined by what each column means. */
function joined(files:Settled[]):SourceFile{
 const [first] = files, custom = [...new Set(files.flatMap(file=>file.customFields))];
 if(new Set(files.map(file=>file.separator)).size>1) throw new Error(`${files.map(file=>file.name).join(' and ')} need the same separator.`);
 if(files.length===1){
  const {kind,name,mapping,separator,headers,rows} = first;
  return {kind,name,mapping,separator,...custom.length?{customFields:custom}:{},csv:written([headers,...rows.map(({values})=>values)]),rows:rows.map(({row})=>({file:name,row}))};
 }
 const mapping = Object.fromEntries([...new Set(files.flatMap(file=>Object.keys(file.mapping)))].map(field=>[field,`Orbit: ${field}`]));
 const columns = files.map(file=>new Map(file.headers.map((header,index)=>[file.customFields.includes(header) ? header : `${file.name}: ${header}`,index])));
 // A mapped column travels under Orbit's own field name; the others keep their file's name, so the plan can list them.
 const others = [...new Set(files.flatMap((file,index)=>[...columns[index]].filter(([,at])=>!Object.values(file.mapping).includes(file.headers[at])).map(([header])=>header)))];
 const table = files.flatMap((file,index)=>file.rows.map(({values,row})=>({place:{file:file.name,row},values:[
  ...Object.keys(mapping).map(field=>file.mapping[field]===undefined ? '' : values[file.headers.indexOf(file.mapping[field])]??''),
  ...others.map(header=>values[columns[index].get(header)??-1]??''),
 ]})));
 return {kind:first.kind,name:files.map(file=>file.name).join(' + '),mapping,separator:first.separator,...custom.length?{customFields:custom}:{},
  csv:written([[...Object.values(mapping),...others],...table.map(({values})=>values)]),rows:table.map(({place})=>place)};
}

/** Read the manifest and its files, and settle what one file alone cannot say: copies of a record, and which type a parent is. */
export async function readCsvExport(path:string){
 const text = await readFile(path,'utf8'), manifest = manifestSchema.parse(JSON.parse(text));
 const texts = await Promise.all(manifest.files.map(file=>readFile(resolve(dirname(path),file.path),'utf8')));
 const digest = createHash('sha256').update(JSON.stringify([text,...texts])).digest('hex');
 const read = manifest.files.map((file,index)=>{
  const name = basename(file.path), {headers,rows} = table(name,texts[index]);
  // The manifest wins; a header Orbit already recognises needs no line in it.
  const chosen = {...defaultMapping('csv',file.kind,headers),...file.mapping};
  const mapping = Object.fromEntries(Object.entries(chosen).filter((entry):entry is [string,string]=>entry[1]!==null));
  for(const [field,header] of Object.entries(mapping)){
   if(!fields[file.kind].includes(field)) throw new Error(`${name}: “${field}” is not a ${file.kind} field. Use ${fields[file.kind].join(', ')}.`);
   // Some CRMs write a deal's rate the other way round: what one unit of the home currency buys.
   const inverse = field==='currency_rate' && !headers.includes(header) ? header.match(/^1 \/ (.+)$/)?.[1] : undefined;
   if(!inverse){column(name,headers,header);continue;}
   const at = column(name,headers,inverse);
   for(const row of rows) row.push(Number(row[at])>0 ? String(Number((1/Number(row[at])).toFixed(12))) : row[at]);
   headers.push(header);
  }
  datesInOrder(name,headers,rows,mapping,file.dates);
  return {...file,name,headers,rows:rows.map((values,row)=>({values,row:row+2})),mapping};
 });
 const known = new Map<string,Set<Linkable>>();
 for(const file of read){
  const kind = linkable.find(kind=>kind===file.kind), id = file.mapping.id && file.headers.indexOf(file.mapping.id);
  if(kind && typeof id==='number') for(const {values} of file.rows) known.set(values[id]?.trim(),new Set([...known.get(values[id]?.trim())??[],kind]));
 }
 const copies:{kind:string;id:string;reason:string}[] = [];
 for(const kind of ['company','contact'] as const) for(const [copy,kept] of Object.entries(manifest.same[kind])){
  if(![copy,kept].every(id=>known.get(id)?.has(kind)) || kept in manifest.same[kind]) throw new Error(`same.${kind}: “${copy}” and “${kept}” must both be in the ${kind} file, and the kept one cannot be a copy itself.`);
 }
 const settled = read.map(({kind,name,headers,rows,mapping,customFields,separator,parent}):Settled=>{
  const at = (field:string) => mapping[field]===undefined ? -1 : headers.indexOf(mapping[field]);
  const merged = kind==='company'||kind==='contact' ? manifest.same[kind] : {};
  const sent = rows.filter(({values})=>{
   const id = values[at('id')]?.trim(), kept = id===undefined ? undefined : merged[id];
   if(kept) copies.push({kind,id,reason:`A copy of ${kept}. What hangs on it goes to ${kept}; its own fields stay in the export.`});
   return !kept;
  }).map(({values,row})=>{
   const linked = values.slice();
   for(const target of ['company','contact'] as const){
    const index = at(linkField(target));
    if(index>=0 && linked[index]) linked[index] = linked[index].split(separator).map(id=>manifest.same[target][id.trim()]??id).join(separator);
   }
   return {values:linked,row};
  });
  if(parent){
   const index = column(name,headers,parent), taken = linkable.filter(target=>mapping[linkField(target)]);
   const targets = linkable.filter(target=>fields[kind].includes(linkField(target)));
   if(!targets.length) throw new Error(`${name}: a ${kind} has no parent record.`);
   // A column of the export that already names one type keeps its say; the parent joins it.
   const columns = Object.fromEntries(targets.map(target=>[target,taken.includes(target) ? at(linkField(target)) : headers.push(`Orbit: ${target}`)-1]));
   for(const {values,row} of sent){
    const id = values[index]?.trim();
    while(values.length<headers.length) values.push('');
    if(!id) continue;
    const types = [...known.get(id)??[]];
    if(types.length!==1) throw new Error(`${name} row ${row} belongs to ${id}, which is ${types.length ? `in the ${types.join(' and the ')} files` : 'in none of the company, contact and deal files'}. Add that record, or leave the row out.`);
    const target = types[0], own = target==='deal' ? id : manifest.same[target][id]??id, existing = values[columns[target]].split(separator).map(value=>value.trim()).filter(Boolean);
    values[columns[target]] = [...new Set([...existing,own])].join(separator);
   }
   for(const target of targets) mapping[linkField(target)] = headers[columns[target]];
  }
  return {kind,name,headers,mapping,customFields,separator,rows:sent};
 });
 const files = [...new Set(settled.map(file=>file.kind))].map(kind=>joined(settled.filter(file=>file.kind===kind)));
 return {manifest,digest,files,copies};
}
