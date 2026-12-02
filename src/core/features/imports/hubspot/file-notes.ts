import {z} from 'zod';
import type {Diagnostic} from '../../../../modules/import-kit/types';
import {HubSpotError} from './provider';

export const vendorId=/^\d{1,40}$/;
const listEnvelope=z.object({paging:z.object({next:z.unknown().optional()}).optional()});
const association=z.object({results:z.array(z.object({id:z.string().regex(vendorId)})),paging:z.object({next:z.unknown().optional()}).optional()});
const noteList=listEnvelope.extend({results:z.array(z.object({
 id:z.string().regex(vendorId),
 archived:z.boolean(),
 properties:z.record(z.string(),z.string().nullable()),
 associations:z.record(z.string(),association).optional(),
})).max(1000)});
const archiveList=listEnvelope.extend({results:z.array(z.object({id:z.string().regex(vendorId),archived:z.literal(true)})).max(1000)});
const noteFields={
 hs_note_body:'Note Body',hs_timestamp:'Activity date',hubspot_owner_id:'Activity assigned to',hs_attachment_ids:'Attachment IDs',
} as const;
const linkedObjects={contacts:'Contact',companies:'Company',deals:'Deal'} as const;
const quote=(value:string|null|undefined)=>'"'+(value??'').replaceAll('"','""')+'"';

function readJson(text:string,name:string){
 try{return JSON.parse(text.replace(/^\uFEFF/,'')) as unknown;}
 catch{throw new HubSpotError(400,`${name}: upload a HubSpot CRM API JSON list response.`);}
}

export function archivedIds(text:string,name:string){
 const parsed=archiveList.safeParse(readJson(text,name));
 if(!parsed.success||parsed.data.paging?.next!==undefined)
  throw new HubSpotError(400,`${name}: supply the complete list of archived HubSpot results with archived=true on every row.`);
 return parsed.data.results.map(item=>item.id);
}

// HubSpot's CRM notes list uses a string ID, properties and grouped associations.
// The native reviewed CSV planner handles the supported note fields and links.
export function notesCsv(text:string,name:string,diagnostics:Diagnostic[]){
 const parsed=noteList.safeParse(readJson(text,name));
 if(!parsed.success||parsed.data.paging?.next!==undefined)
  throw new HubSpotError(400,`${name}: supply a complete notes API result with properties, association IDs and no remaining page.`);
 const headers=['Record ID',...Object.values(noteFields),...Object.values(linkedObjects).map(kind=>`Associated ${kind} IDs`)];
 const rows=[headers.map(quote).join(',')],locations:{artifact:string;pointer:string}[]=[];
 for(const [index,note] of parsed.data.results.entries()){
  const location={artifact:`notesApi/${name}`,pointer:`/results/${index}`};
  const report=(kind:string,sourceId:string,message:string,code='HUBSPOT_NOT_CARRIED')=>
   diagnostics.push({severity:'warning',code,kind,sourceId,location,message});
  if(note.archived){
   report('archivedNote',note.id,'Archived in HubSpot. Orbit leaves it inactive and creates no timeline entry.');
   for(const id of (note.properties.hs_attachment_ids??'').split(';').filter(Boolean)){
    if(!vendorId.test(id))throw new HubSpotError(400,`${name}: invalid file ID in archived note ${note.id}.`);
    report('attachment',id,'File reference on an archived HubSpot note. Download the file separately to retain it.');
   }
   continue;
  }
  for(const [kind,links] of Object.entries(note.associations??{})){
   if(links.paging?.next!==undefined)throw new HubSpotError(400,`${name}: include all ${kind} associations for note ${note.id}.`);
   if(!Object.hasOwn(linkedObjects,kind))for(const {id} of links.results)
    report('association',id,`HubSpot note ${note.id} links to ${kind}, which this import cannot associate.`);
  }
  for(const [field,value] of Object.entries(note.properties))if(value&&!Object.hasOwn(noteFields,field)&&field!=='hs_object_id')
   report('note',note.id,`Property “${field}” is outside the native note mapping.`,'HUBSPOT_FIELD_NOT_CARRIED');
  locations.push(location);
  rows.push([
   note.id,...Object.keys(noteFields).map(key=>note.properties[key]),
   ...Object.keys(linkedObjects).map(kind=>(note.associations?.[kind]?.results??[]).map(link=>link.id).join(';')),
  ].map(quote).join(','));
 }
 return {csv:rows.join('\r\n'),locations};
}
