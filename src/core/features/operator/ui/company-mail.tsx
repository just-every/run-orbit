import {useCallback} from 'react';
import {useOperatorResource} from './use-operator-resource';
import {workbenchRequest} from './workbench-api';
import {formatDateTime} from './formatters';
import {CompanyStopList,effect} from './company-stop-list';

interface CompanyMailState{outside:'on'|'off';problem:string|null;pausedUntil:string|null;replyTo:string|null;stops:{waiting:number;unreadable:number;listPassed:boolean;failure:string|null};undecided:number;unsettled:number;held:number}
/** Mail to people outside the company, where its own relay carries it: whether it may go, and any stop the relay still has to hear of. */
export function CompanyMail(){
 const resource=useOperatorResource('company-mail',useCallback(async()=>(await workbenchRequest<{companyMail:CompanyMailState|null}>('/company-mail')).companyMail,[])),state=resource.data;
 if(!state)return null;
 const {stops}=state,lines=[
  state.problem??(state.outside==='on'?'Mail to customers and prospects is on. It goes out from the company’s own domain.':null),
  state.pausedUntil?`The relay’s limit is reached. Waiting email goes on from ${formatDateTime(state.pausedUntil)}.`:null,
  state.replyTo?`Replies go to ${state.replyTo}.`:'Orbit does not see replies to this email, not even a request to stop. No reply address is set, so they go to the company’s support email or its owner. Set MAIL_REPLY_TO to the address Orbit reads (Capture → Orbit address). It must be on the company’s domain or saved as its support email.',
  'Passing on a stop ends this company’s outreach, newsletters and list mail to that person, from every tool.',
  stops.waiting?`${stops.waiting} ${stops.waiting===1?'person who':'people who'} asked to stop could not be passed to the relay yet. Orbit tries each minute and does not write to them.${stops.failure?` ${stops.failure}`:''}`:null,
  stops.unreadable?`${stops.unreadable} do-not-contact ${stops.unreadable===1?'address':'addresses'} the relay cannot read. Orbit does not write to them.`:null,
  state.held?`${state.held} approved ${state.held===1?'email is':'emails are'} kept until this changes.`:null,
  state.unsettled?`${state.unsettled} ${state.unsettled===1?'email is':'emails are'} not confirmed as sent yet.`:null].filter(line=>line!==null);
 return <><ul data-testid="company-mail">{lines.map(line=><li key={line}>{line}</li>)}</ul>{state.undecided?<CompanyStopList count={state.undecided} onDecided={resource.reload}/>:null}</>;
}

const notes={
 stop:effect,
 list:`This covers everyone on your Do not contact list, and rows that say unsubscribed, opted out or do not contact. ${effect} Undoing the import does not take this back. People whose row says bounced, or gives no permission, are Do not contact in Orbit only. Where a reason does not say whether they asked, Settings → Mail lists them for you to decide.`,
 clear:'If they opted out of this company’s mail, the mail relay still refuses Orbit’s email to them, even if they have signed up to a list again. Orbit then marks them Do not contact again.',
};
/** Beside each place a person passes on a stop or clears one, where the company's relay carries mail. Reads what Orbit saved, not the relay. */
export function CompanyStopNote({about}:{about:keyof typeof notes}){
 const used=useOperatorResource('company-mail-used',useCallback(async()=>Boolean((await workbenchRequest<{companyMail:unknown}>('/company-mail?saved=1')).companyMail),[])).data;
 return used?<p data-testid="company-stop-note">{notes[about]}</p>:null;
}
