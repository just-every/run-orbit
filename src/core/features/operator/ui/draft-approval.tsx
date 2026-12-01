import type {ClickTrackingPreview} from '../../outreach/click-tracking';
import {RenderedMergeFields,useRenderedReview} from '../../drafts/ui/render-review';
import {ProviderFooter} from "./provider-footer";
import { useEffect, useState } from 'react';
import type { OperatorDraft } from './operator-api';
import { workbenchRequest } from './workbench-api';
import { OperatorState } from './operator-shell';
import { DraftOptOut, type OptOutState } from './draft-opt-out';
import { messageStatus } from './message-status';
import { dateInputPlaceholder, parseDateInput, formatDateTime, formatTime, workspaceInstant, workspaceTimeZone, zoneLabel } from './formatters';
interface Mailbox {sourceId:string;connectionId:string;address:string;provider:string;name:string}
interface AvailablePreview {available:true;clickTracking:ClickTrackingPreview;mailbox?:Mailbox;mailboxes?:Mailbox[];mailboxReviewHash?:string;timezone:string;localTime:string;quietHours:boolean;confirmationExpiresAt:string;requestedAt?:string;scheduledAt?:string;scheduledLocalTime?:string;scheduleReason?:string|null}
type ApprovalPreview=AvailablePreview|{available:false;clickTracking:ClickTrackingPreview;mailboxes?:Mailbox[];reason:string;settingsUrl:string};
export function DraftApproval({draft,dirty,recipientName,onSubmitted,mailProvider,onOptOutChanged}:{mailProvider?:string;onOptOutChanged?:()=>void;draft:OperatorDraft;dirty:boolean;recipientName?:string;onSubmitted?:(message:{state:string;scheduledAt:string|null})=>void}) {
 const rendered=useRenderedReview(draft),mergeBlocked=!rendered.review||rendered.review.missing.length>0||rendered.review.stale.length>0||!rendered.review.reviewed;
 const [busy,setBusy]=useState(false),[result,setResult]=useState<{state:string;scheduledAt?:string;scheduleReason?:string|null}|null>(null),[error,setError]=useState(''),[confirmationError,setConfirmationError]=useState(false),[scheduledAt,setScheduledAt]=useState(''),[preview,setPreview]=useState<AvailablePreview|null>(null),[optOut,setOptOut]=useState<OptOutState|null>(null),[availability,setAvailability]=useState<ApprovalPreview|null>(null);

 const [mailboxSourceId,setMailboxSourceId]=useState('');
 const [trackClicks,setTrackClicks]=useState(false);
 const [trackingBasis,setTrackingBasis]=useState('');
 const clickPreview=availability?.clickTracking;
 const clickBlocked=trackClicks&&(!trackingBasis.trim()||!clickPreview?.available||clickPreview.renderHash!==rendered.review?.reviewHash);
 useEffect(()=>{let active=true;setPreview(null);setAvailability(null);void workbenchRequest<ApprovalPreview>(`/drafts/${draft.id}/approval-preview${mailboxSourceId?'?mailboxSourceId='+encodeURIComponent(mailboxSourceId):''}`).then(value=>{if(active)setAvailability(value);},error=>{if(active)setError((error as Error).message);});return()=>{active=false;};},[draft.id,mailboxSourceId,draft.revision,rendered.review?.reviewHash]);
 const differentZones=Boolean(preview&&preview.timezone!==workspaceTimeZone());
 async function approve(confirmation?:AvailablePreview){if(!availability?.available||clickBlocked)return;setBusy(true);setError('');try{
  const requestedAt=scheduledAt?workspaceInstant(parseDateInput(scheduledAt,true)):undefined;
  const shown=confirmation??availability;
  if(!confirmation){
   const next=await workbenchRequest<ApprovalPreview>(`/drafts/${draft.id}/approval-preview?${new URLSearchParams({...requestedAt?{scheduledAt:requestedAt}:{},...mailboxSourceId?{mailboxSourceId}:{}})}`);
   setAvailability(next);if(!next.available)return;
   if(next.mailboxReviewHash!==shown.mailboxReviewHash)throw new Error('The sending mailbox or rendered content changed. Review the refreshed send-as message before approving.');
   if(trackClicks&&next.clickTracking.reviewHash!==shown.clickTracking.reviewHash)throw new Error('Click tracking settings or link destinations changed. Review the refreshed disclosure and links before approving.');
   if(requestedAt||next.quietHours){setPreview(next);return;}
  }
  const sent=await workbenchRequest<{state:string;scheduledAt?:string}>(`/drafts/${draft.id}/approve`,{revision:draft.revision,...(trackClicks?{clickTracking:true,clickTrackingBasis:trackingBasis.trim(),clickTrackingReviewHash:shown.clickTracking.reviewHash}:{}),...(mailboxSourceId?{mailboxSourceId,mailboxReviewHash:shown.mailboxReviewHash}:{}),...(requestedAt?{scheduledAt:requestedAt,scheduledAtConfirmation:confirmation?.scheduledAt}:confirmation?{quietHoursConfirmation:confirmation.localTime}:{})});
  setPreview(null);onSubmitted?.({state:sent.state,scheduledAt:sent.scheduledAt??null});setResult({...sent,scheduleReason:confirmation?.scheduleReason});
 }catch(error){setError((error as Error).message);setConfirmationError(!/mail|sender|provider/i.test((error as Error).message));setPreview(null);await rendered.load();onOptOutChanged?.();}finally{setBusy(false);}}
 return <section id="send-approval" className="operator-surface workbench-form"><h2>Approve and send</h2>
  {Boolean(availability?.mailboxes?.length)&&<label>Send using<select aria-label="Sending mailbox" disabled={busy||Boolean(result)} value={mailboxSourceId} onChange={event=>{setMailboxSourceId(event.target.value);setError('');setPreview(null);}}><option value="">Installation sender</option>{availability?.mailboxes?.map(mailbox=><option key={mailbox.sourceId} value={mailbox.sourceId}>{mailbox.address} · {mailbox.name}</option>)}</select></label>}
  {availability?.available&&availability.mailbox&&<p><strong>Sending mailbox:</strong> {availability.mailbox.address} · {availability.mailbox.provider==='google'?'Gmail':'Microsoft'}. This approval stays bound to this mailbox.</p>}<p><strong>To:</strong> {recipientName} &lt;{draft.recipientEmail}&gt;</p><RenderedMergeFields state={rendered} disabled={dirty||busy||draft.isStale}/><p><strong>Subject:</strong> {rendered.review?.subject??draft.subject}</p><p data-testid="rendered-body" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{rendered.review?.body??draft.body}</p><p>Approval uses the saved recipient, subject and body shown above, revision {draft.revision}. </p>
  <DraftOptOut mailboxSourceId={mailboxSourceId} draftId={draft.id} disabled={busy||Boolean(result)} onState={setOptOut} onChanged={()=>onOptOutChanged?.()}/>
  <div className="settings-check"><label><input type="checkbox" checked={trackClicks} disabled={(!trackClicks&&!clickPreview?.available)||dirty||busy||Boolean(result)} onChange={event=>{setTrackClicks(event.target.checked);setPreview(null);setError('');}}/> Track link clicks in this email</label></div>
  {trackClicks&&clickPreview?.available?<div>
   <label>Consent or qualified basis for this recipient<input maxLength={500} value={trackingBasis} disabled={busy} onChange={event=>{setTrackingBasis(event.target.value);setPreview(null);}}/></label>
   <p>Record how this recipient permitted link tracking or which qualified basis applies. Leave tracking off if you are unsure.</p>
   <p><strong>Disclosure in email:</strong> {clickPreview.disclosure}</p>
   <p>Privacy notice: {clickPreview.privacyUrl}</p>
   <p><strong>Exact destinations for tracked links</strong></p>
   <ul style={{overflowWrap:'anywhere'}}>{clickPreview.destinations?.map((link,index)=><li key={index}>{link}</li>)}</ul>
   <p>Visits are inferred and may come from automated scanners.</p>
  </div>:<p>{clickPreview?.reason??'Link clicks will be untracked.'}</p>}
  {(!mailboxSourceId&&(mailProvider==='rer'||optOut?.carries))&&<ProviderFooter provider={mailProvider}/>}
  {mailboxSourceId&&optOut?.carries&&<p>The exact approved message includes its opt-out link and one-click headers through this installation.</p>}
  {dirty&&<OperatorState>Save your changes before approving this revision.</OperatorState>}
  {availability?.available===false?<OperatorState>{availability.reason} <a className="operator-button" href={availability.settingsUrl}>Set up mail sender</a></OperatorState>:<>
  {!availability&&<OperatorState>Checking mail sender…</OperatorState>}
  <label>Schedule for later (leave empty to send now)<input type="text" placeholder={dateInputPlaceholder(true)} disabled={!availability?.available||busy||Boolean(result)} value={scheduledAt} onChange={e=>{setScheduledAt(e.target.value);setPreview(null);}}/></label>
  {!preview?<button type="button" className="operator-button" disabled={!availability?.available||busy||dirty||mergeBlocked||clickBlocked||draft.isStale||Boolean(result)||Boolean(optOut?.refusal)} onClick={()=>void approve()}>{busy?'Checking…':scheduledAt?'Review schedule for exact revision':'Approve and send exact revision'}</button>:<div role="alert" className="confirm-actions">
   {preview.scheduledAt?<><p>Requested: <time dateTime={preview.requestedAt!}>{formatDateTime(preview.requestedAt!)}</time>{differentZones?` (${zoneLabel()})`:''}.</p><p><strong>Scheduled send: <time dateTime={preview.scheduledAt}>{formatDateTime(preview.scheduledAt)}</time>{differentZones?` (${zoneLabel()})`:''}.</strong>{differentZones&&<> Recipient time: <time dateTime={preview.scheduledAt}>{formatDateTime(preview.scheduledAt,preview.timezone)}</time> ({zoneLabel(preview.timezone)}).</>}</p>{preview.scheduleReason&&<p>{preview.scheduleReason}</p>}</>:<p>Recipient time reviewed: {preview.localTime}{differentZones?` (${zoneLabel(preview.timezone)})`:''}, outside permitted hours. Send now when you confirm. You have ten minutes to decide, until <time dateTime={preview.confirmationExpiresAt}>{formatTime(preview.confirmationExpiresAt)}</time>{differentZones?` (${zoneLabel()})`:''}.</p>}
   <button type="button" className="operator-button" disabled={busy||dirty||mergeBlocked||clickBlocked||draft.isStale} onClick={()=>void approve(preview)}>{preview.scheduledAt?'Approve and schedule exact revision':'Confirm send now'}</button><button type="button" disabled={busy} onClick={()=>setPreview(null)}>Cancel</button></div>}</>}
  {result&&<OperatorState>{result.state==='scheduled'&&result.scheduledAt?<>This exact revision is scheduled for <time dateTime={result.scheduledAt}>{formatDateTime(result.scheduledAt)}</time>. {result.scheduleReason??''} Dispatch will re-check the recipient, evidence, limits and permitted hours.</>:<>{messageStatus(result.state)} Only a delivery event confirms delivery.</>}</OperatorState>}{error&&<OperatorState kind="error">{error} {confirmationError?<a href="#send-approval">Review this message and recipient time again</a>:<a href="/app/settings/mail">Settings › Mail</a>}</OperatorState>}
 </section>;
}
