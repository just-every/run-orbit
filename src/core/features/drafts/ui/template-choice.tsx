import {useEffect,useState} from 'react';
import type {LibraryEntry} from '../library-repository';
import {libraryRequest,type LibraryState} from './library-api';

export type TemplatePick=Pick<LibraryEntry,'id'|'subject'|'body'>;

/** The saved templates offered where a follow-up is written: choosing one fills the subject and body, and saving
 * keeps it linked as the draft's template. Shown only to an operator who can use the message library. */
export function TemplateChoice({value,onPick,disabled}:{value:string;onPick:(entry:TemplatePick|null)=>void;disabled?:boolean}){
 const [templates,setTemplates]=useState<LibraryEntry[]>([]);
 useEffect(()=>{let live=true;void libraryRequest<LibraryState>().then(state=>{if(live)setTemplates(state.entries.filter(entry=>entry.kind==='template'));}).catch(()=>{});return()=>{live=false;};},[]);
 if(!templates.length)return null;
 return <label>Template<select aria-label="Template" value={value} disabled={disabled} onChange={e=>onPick(templates.find(entry=>entry.id===e.target.value)??null)}><option value="">Write my own</option>{templates.map(entry=><option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>;
}

/** After the draft is saved with the template's text unchanged, link it to that template revision so its merge
 * values are reviewed and a later template change is caught. Edited text stays the operator's own message. */
export async function linkTemplate(draftId:string,template:TemplatePick|null,subject:string,body:string){
 if(!template||template.subject!==subject||template.body!==body)return;
 await libraryRequest(`/drafts/${draftId}/apply`,'POST',{revision:1,templateId:template.id});
}
