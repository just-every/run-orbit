import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, dirname, resolve} from 'node:path';
import {z} from 'zod';
import {defaultMapping, fields, importInput, kinds, type ImportFile, type ImportKind} from '../src/core/features/imports/contracts';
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
 /** The record's own place in the exported file, for every row that is sent. */
 rows:number[];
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
   column(name,headers,header);
  }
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
 const files = read.map(({kind,name,headers,rows,mapping,customFields,separator,parent}):SourceFile=>{
  const at = (field:string) => mapping[field]===undefined ? -1 : headers.indexOf(mapping[field]);
  const merged = kind==='company'||kind==='contact' ? manifest.same[kind] : {};
  const sent = rows.filter(({values})=>{
   const id = values[at('id')]?.trim(), kept = id===undefined ? undefined : merged[id];
   if(kept) copies.push({kind,id,reason:`A copy of ${kept}. What hangs on it goes to ${kept}; its own fields stay in the export.`});
   return !kept;
  }).map(({values,row})=>{
   const settled = values.slice();
   for(const target of ['company','contact'] as const){
    const index = at(linkField(target));
    if(index>=0 && settled[index]) settled[index] = settled[index].split(separator).map(id=>manifest.same[target][id.trim()]??id).join(separator);
   }
   return {values:settled,row};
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
  return {kind:kind as ImportKind,name,mapping,separator,...customFields.length?{customFields}:{},csv:written([headers,...sent.map(({values})=>values)]),rows:sent.map(({row})=>row)};
 });
 return {manifest,digest,files,copies};
}
