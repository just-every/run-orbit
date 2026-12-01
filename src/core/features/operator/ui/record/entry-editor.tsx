import {useCallback,useEffect,useMemo,useRef} from 'react';
import {AutosaveField,textProps,useGrow} from '../autosave/field';
import {SavedLabel} from '../autosave/saved-label';
import {SaveFailure} from '../autosave/save-failure';
import {useAutosave,type AutosaveForm,type Values} from '../autosave/use-autosave';
import {workspaceInstant,workspaceLocalInput,zoneLabel} from '../formatters';
import type {RecordKind} from '../records-api';
import {saveRequest} from './record-api';

export interface ManualEntryRow{id:string;kind:string;occurredAt:string;text:string;durationMinutes?:number;contactIds?:string[]}
export interface EntryContact{id:string;name?:string|null;email?:string|null}

/** An existing manual entry, saved as its fields change. */
export function EntryEditor({kind,recordId,entry,contacts,onSaved}:{kind:RecordKind;recordId:string;entry:ManualEntryRow;contacts:EntryContact[];onSaved:()=>void}){
 const {id,kind:entryKind,text:entryText,occurredAt,durationMinutes,contactIds}=entry;
 const timed=entryKind==='manual.call'||entryKind==='manual.meeting';
 // Timeline renders reconstruct attendee arrays. Only changed values should replace the autosave copy.
 const attendeeIds=JSON.stringify(contactIds??[]);
 const copy=useMemo(()=>({text:entryText,occurredAt,durationMinutes:durationMinutes??0,contactIds:JSON.parse(attendeeIds) as string[]}),[entryText,occurredAt,durationMinutes,attendeeIds]);
 const send=useCallback(async(changes:Values,_base:Values,current:Values,init:{keepalive?:boolean})=>{
  const next={...current,...changes};
  await saveRequest(`records/${kind}/${recordId}/entries/${id}`,'PUT',{kind:entryKind.replace('manual.',''),...next},init);
  return {copy:next,changed:true};
 },[kind,recordId,id,entryKind]);
 const form=useAutosave<Values>({key:`entry.${id}`,copy,send,reread:async()=>copy,onSaved});
 const text=textProps(form,'text',{multiline:true}),grow=useGrow(String(text.value));
 return <div className="r-entry-editor">
  <AutosaveField form={form} field="text" label="Text" quiet><textarea ref={grow} rows={1} autoFocus maxLength={100000} {...text}/></AutosaveField>
  <AutosaveField form={form} field="occurredAt" label={`When (${zoneLabel()})`} labelText="When" quiet><input type="datetime-local" {...textProps(form,'occurredAt',{show:value=>value?workspaceLocalInput(String(value)):'',parse:local=>{try{return {value:workspaceInstant(local)};}catch{return {error:'Enter a date and time.'};}}})}/></AutosaveField>
  {timed&&<>
   <AutosaveField form={form} field="durationMinutes" label="Duration (minutes)" quiet>
    <input inputMode="numeric" {...textProps(form,'durationMinutes',{parse:value=>{
     const minutes=Number(value);
     return /^\d+$/.test(value.trim())&&Number.isSafeInteger(minutes)?{value:minutes}:{error:'Enter a whole number of minutes, zero or more.'};
    }})}/>
   </AutosaveField>
   <EntryAttendees form={form} contacts={contacts}/>
  </>}
 </div>;
}

function EntryAttendees({form,contacts}:{form:AutosaveForm;contacts:EntryContact[]}){
 const box=useRef<HTMLDivElement>(null),field='contactIds',label='Attending contacts';
 useEffect(()=>{form.describe(field,label,()=>box.current);});
 const selected:string[]=form.value(field);
 const options=new Map(contacts.map(contact=>[contact.id,contact.name??contact.email??'Contact']));
 // A previously saved attendee can still be removed after their record relationship changes.
 for(const id of (form.copy?.contactIds??[]) as string[]){if(!options.has(id))options.set(id,'Unlinked contact');}
 return <div ref={box} data-autosave="" className="r-entry-attendees">
  <fieldset>
   <legend className="r-label">{label}<SavedLabel show={form.saved(field)}/></legend>
   {[...options].map(([id,name])=><label key={id}>
    <input type="checkbox" checked={selected.includes(id)} onChange={event=>form.commit(field,event.target.checked?[...selected,id]:selected.filter(item=>item!==id))}/>{name}
   </label>)}
   {!options.size&&<p className="r-muted">No contacts linked to this record.</p>}
  </fieldset>
  <SaveFailure status={form.status(field)} onRetry={()=>form.retry(field)} onDiscard={()=>form.discard(field)} onUseMine={()=>form.useMine(field)}/>
 </div>;
}
