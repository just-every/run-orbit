import {useCallback,useMemo} from 'react';
import {recordsRequest} from './records-api';
import {OperatorState} from './operator-shell';
import {useOperatorResource} from './use-operator-resource';
import {formatDateTime} from './formatters';
import {SavedLabel} from './autosave/saved-label';
import {SaveFailure} from './autosave/save-failure';
import {useAutosave,type Values} from './autosave/use-autosave';
import {saveRequest} from './record/record-api';

interface EnquiryMail {on:boolean;email:string|null;editable:boolean;unavailable:string|null;last:{at:string;state:string}|null}
const outcomes:Record<string,string>={accepted:'was handed to the mail provider',waiting:'waits, because the mail provider asked Orbit to try later',
 rejected:'was refused by the mail provider and is not tried again'};
const read=()=>recordsRequest<EnquiryMail>('settings/enquiry-mail');

/** FORM-004: whether the installation's owner gets one email for each accepted enquiry. Off until the owner turns it on. */
export function OwnerEnquiryMailSettings(){
 const resource=useOperatorResource('owner-enquiry-mail',useCallback(read,[])),data=resource.data;
 const copy=useMemo<Values|null>(()=>data?{on:data.on}:null,[data]);
 const send=useCallback(async(changes:Values,_base:Values,_current:Values,init:{keepalive?:boolean})=>{
  const saved=await saveRequest<EnquiryMail>('settings/enquiry-mail','PUT',{on:Boolean(changes.on)},init);
  return {copy:{on:saved.on} as Values,changed:true};
 },[]);
 const form=useAutosave<Values>({key:'settings.enquiry-mail',copy,send,reread:async()=>({on:(await read()).on}),onSaved:()=>resource.reload()});
 const status=form.status('on'),checked=Boolean(status.state==='failed'?form.copy?.on:form.value('on'));
 return <section id="enquiry-mail" className="operator-surface settings-card" aria-labelledby="enquiry-mail-title"><h2 id="enquiry-mail-title">Email me new enquiries</h2>
  <p className="settings-card__line">One email to the owner{data?.email?`, ${data.email},`:''} for each enquiry from your own forms or a connected website, within a minute or so. It holds a link to the record and none of the customer’s words. Nobody else gets it. Spam, imports and connection tests send none.</p>
  {resource.error?<OperatorState kind="error">{resource.error.message}</OperatorState>:data?<>
   {data.unavailable?<p role="note" data-testid="enquiry-mail-unavailable">{data.unavailable}</p>:null}
   <div data-autosave="" className="settings-check"><label><input type="checkbox" disabled={!data.editable} checked={checked} onChange={event=>form.commit('on',event.target.checked)}/> Email the owner about each new enquiry<SavedLabel show={form.saved('on')}/></label><SaveFailure status={status} onRetry={()=>form.retry('on')} onDiscard={()=>form.discard('on')} onUseMine={()=>form.useMine('on')} describe={value=>value?'on':'off'}/></div>
   {data.editable?null:<p>Only the installation owner can change this.</p>}
   {data.last?<p>The last one, {formatDateTime(data.last.at)}, {outcomes[data.last.state]??'could not be confirmed, so Orbit does not send it again'}.</p>:null}
  </>:<OperatorState>Loading…</OperatorState>}
 </section>;
}
