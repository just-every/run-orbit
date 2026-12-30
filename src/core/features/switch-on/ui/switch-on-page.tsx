import {useCallback,useState} from 'react';
import {MoveHold} from '../../operator/ui/move-hold';
import {OperatorShell,OperatorState} from '../../operator/ui/operator-shell';
import {recordsRequest} from '../../operator/ui/records-api';
import {useOperatorResource} from '../../operator/ui/use-operator-resource';
import type {LoadedLog,PlannedPerson,SwitchOnPlan} from '../model';
import {PlannedPersonCard} from './planned-person';
import {DroppedColumns,RowReports,StopRows} from './row-reports';
import {SendLogLoader} from './send-log-loader';
import {count,day} from './words';
import '../../operator/ui/settings/settings.css';
import './switch-on.css';

const groups:[PlannedPerson['standing'],string][] = [['contacted','Already contacted'],['unknown','Collision unknown'],['not_in_log','No send in your log']];

function recipients(entries:PlannedPerson[]) {
  const contacts = entries.filter(entry=>entry.contactId).length, mailboxes = entries.length-contacts;
  if (!contacts) return count(mailboxes,'mailbox','mailboxes');
  return count(contacts,'contact')+(mailboxes ? ` and ${count(mailboxes,'mailbox','mailboxes')}` : '');
}

/** What would go out if outbound were on, beside what already went out. This page has no way to send. */
export function SwitchOnPage() {
  // A link from an agent's comparison names a period and shows everyone in it.
  const search = typeof window==='undefined' ? '' : window.location.search, query = new URLSearchParams(search), from = query.get('from'), to = query.get('to');
  const resource = useOperatorResource(`switch-on${search}`,useCallback(()=>recordsRequest<SwitchOnPlan>(`switch-on${search}`),[search])), plan = resource.data;
  return <OperatorShell eyebrow={<a href="/app/settings/mail">Mail</a>} title="Before you switch on">
    <div className="switch-on">
      <MoveHold/>
      {resource.loading && <OperatorState>Loading the plan…</OperatorState>}
      {resource.error && <OperatorState kind="error">{resource.error.message}</OperatorState>}
      {plan && <>
        {from && to && <p>Recorded sends and planned mail from {day(from)} to {day(to)}. <a href="/app/settings/mail/switch-on">Show the whole plan</a></p>}
        <Summary plan={plan}/>
        <Needs plan={plan}/>
        {plan.oldTool && plan.asOf<plan.oldTool.stoppedFrom && <OldToolChoice sendsUntil={plan.oldTool.sendsUntil} waits={Boolean(plan.oldTool.firstEmailsHeld)} onChanged={resource.reload}/>}
        <section id="send-logs" className="operator-surface settings-card" aria-labelledby="send-logs-title">
          <h2 id="send-logs-title">What your old tool already sent</h2>
          <p><strong>Preserve earlier evidence.</strong> A saved send may be the only link to a former address. Check stops in every sender and the relay, including failed sends and extra addresses.</p>
          {plan.logs.length>0 && <ul className="switch-on-logs">{plan.logs.map(log=><Log key={log.id} log={log} onRemoved={resource.reload}/>)}</ul>}
          <SendLogLoader onLoaded={resource.reload}/>
        </section>
        <section className="switch-on-people" aria-labelledby="switch-on-people-title">
          <h2 id="switch-on-people-title">Plans and history by mailbox</h2>
          <p>Proposals are for review only. Saving one does not schedule mail. A send log cannot confirm delivery or tell you who read an email.</p>
          <p>Orbit does not continue a sequence that another tool began. Finish it in the old tool, and start Orbit with people that tool never wrote to.</p>
          {!plan.people.length && <p>No proposals, drafts or scheduled messages here.</p>}
          {groups.map(([standing,title])=>{
            const people = plan.people.filter(person=>person.standing===standing);
            return people.length ? <section key={standing} className="switch-on-group" aria-label={title}><h3 className="switch-on-group__title">{title} <span>{people.length}</span></h3>
              {people.map(person=><PlannedPersonCard key={person.key} person={person} logged={plan.logs.length>0} logEnds={plan.coverage?.to ?? null}/>)}</section> : null;
          })}
        </section>
      </>}
    </div>
  </OperatorShell>;
}

function Summary({plan}:{plan:SwitchOnPlan}) {
  const {counts,coverage,logs,notes} = plan;
  return <section className="operator-surface settings-card" aria-labelledby="switch-on-summary">
    <h2 id="switch-on-summary">{count(counts.sends,'email')} planned{counts.shown<counts.sends ? '' : ` for ${recipients(plan.people.filter(person=>person.planned.length))}`}</h2>
    {counts.shown<counts.sends && <p className="settings-card__line">This page and its counts cover {count(counts.shown,'email')} to {recipients(plan.people)}, those in your files first. The other {count(counts.sends-counts.shown,'email')} {counts.sends-counts.shown===1 ? 'is' : 'are'} not checked here.</p>}
    <p className="settings-card__line">The plan covers all dates, including mail to blocked addresses. For tomorrow’s count, check each planned time separately.</p>
    <dl className="switch-on-counts">
      <div className={counts.contacted ? 'is-hit' : undefined}><dt>Already contacted</dt><dd>{logs.length ? counts.contacted : counts.contacted ? `${counts.contacted} known` : 'Unknown'}</dd></div>
      <div className={counts.replied ? 'is-hit' : undefined}><dt>Replied</dt><dd>{logs.length ? counts.replied : counts.replied ? `${counts.replied} known` : 'Unknown'}</dd></div>
      <div><dt>No send in your log</dt><dd>{logs.length ? counts.notInLog : 'Unknown'}</dd></div>
      <div><dt>Orbit would not send</dt><dd>{counts.blocked}</dd></div>
    </dl>
    <p className="settings-card__line">{!logs.length ? 'No send log is loaded, so Orbit cannot tell who your old tool has already written to.'
      : coverage?.from && coverage.to ? <>Your loaded files run from {day(coverage.from)} to {day(coverage.to)}. Sends outside those dates{logs.length>1 && ', or in a gap between files,'} are unknown.</> : 'Your loaded files have no readable times, so their dates are unknown.'}
      {counts.logOnly>0 && ` ${count(counts.logOnly,'other address','other addresses')} in your files ${counts.logOnly===1 ? 'is' : 'are'} not in this plan.`}</p>
    {notes?.summary && <p className="switch-on-note">{notes.by ?? 'Your manager'}: {notes.summary}</p>}
    <p className="settings-card__line">Even with no send in the log, check the old tool’s queue with the owner. Review drafts, approvals, scheduled mail and in-flight outcomes. Submitted mail can still arrive.</p>
  </section>;
}

function Needs({plan}:{plan:SwitchOnPlan}) {
  const {logs,counts,coverage,oldTool,senderReady,notes} = plan, asking = plan.people.filter(person=>person.mayAskToStop.length && !person.blocked), answers = plan.people.filter(person=>person.replied && !person.blocked), untimed = logs.reduce((sum,log)=>sum+log.untimed,0);
  const needs = [
    !logs.length && <>Check the old tool’s own history with the owner. Preview a screened export below.</>,
    asking.length>0 && <><strong>{recipients(asking)} may ask us to stop</strong>, in a column Orbit did not keep. Read the original rows before anyone writes.</>,
    answers.length>0 && <><strong>{recipients(answers)} replied</strong>, by a file you loaded or linked mail. Read each answer before anyone writes again.</>,
    counts.contacted>0 && <>Check prior sends for {recipients(plan.people.filter(person=>person.standing==='contacted'))} already contacted. Avoid duplicate mail.</>,
    oldTool?.outOfDate && <>The log is out of date. Check coverage through the old tool’s last day, {day(oldTool.sendsUntil)}. Keep affected mail paused.</>,
    logs.length>0 && !oldTool && <>Check the old tool’s final export.{coverage?.to && <> Your latest file ends {day(coverage.to)}.</>}</>,
    untimed>0 && <>{count(untimed,'loaded send')} {untimed===1 ? 'has' : 'have'} no readable time. {untimed===1 ? 'That address counts' : 'Those addresses count'} as contacted. Check independently.</>,
    !senderReady && <>Check the <a href="/app/settings/mail#mail-sender">mail sender</a> with the owner.</>,
    ...(notes?.needs ?? []).map(need=><>Saved request from {notes?.by ?? 'your manager'}: {need}</>),
  ].filter(Boolean);
  return needs.length ? <section className="operator-surface settings-card" aria-labelledby="switch-on-needs"><h2 id="switch-on-needs">What to check before sending</h2>
    <ul className="switch-on-needs">{needs.map((need,index)=><li key={index}>{need}</li>)}</ul></section> : null;
}

/** The owner's choice beside the old tool's last day. */
function OldToolChoice({sendsUntil,waits,onChanged}:{sendsUntil:string;waits:boolean;onChanged:()=>void}) {
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  async function choose(wait:boolean) {
    setBusy(true); setError('');
    try { await recordsRequest('switch-on/first-emails','PUT',{wait}); onChanged(); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="operator-surface settings-card" aria-labelledby="old-tool-title">
    <h2 id="old-tool-title">Last day on file for the old tool · {day(sendsUntil)}</h2>
    <p className="settings-card__line">Stop scheduled mail in the old tool itself. Removing a seller’s access can leave it running.</p>
    <label><input type="checkbox" checked={waits} disabled={busy} onChange={event=>void choose(event.target.checked)}/> No first emails until it has stopped</label>
    <p className="switch-on-quiet">This first-email hold can expire. It does not cover replies or all follow-ups. Check those separately.</p>
    {error && <OperatorState kind="error">{error}</OperatorState>}
  </section>;
}

function Log({log,onRemoved}:{log:LoadedLog;onRemoved:()=>void}) {
  const [confirming,setConfirming] = useState(false), [busy,setBusy] = useState(false), [error,setError] = useState('');
  async function remove() {
    setBusy(true); setError('');
    try { await recordsRequest(`switch-on/logs/${log.id}`,'DELETE'); onRemoved(); }
    catch (problem) { setError((problem as Error).message); setBusy(false); }
  }
  return <li>
    <div><strong>{log.name}</strong>
      <p>{count(log.sends,'send')} to {count(log.people,'address','addresses')}{log.coveredFrom && log.coveredTo ? `, ${day(log.coveredFrom)} to ${day(log.coveredTo)}` : ''}. Loaded {day(log.loadedAt)}{log.loadedBy ? ` by ${log.loadedBy}` : ''}.</p>
      {log.reading.stopped===undefined && <p>Loaded before Orbit checked for stops. Missing counts mean unknown. Compare old and current addresses with the owner.</p>}
      {log.reading.stopped!==undefined && <p>At load time, {count(log.reading.stopped,'address','addresses')} marked to stop and {count(log.reading.replied ?? 0,'address','addresses')} with a reported reply.</p>}
      <StopRows reading={log.reading}/>
      <DroppedColumns reading={log.reading}/>
      {log.reading.reports.length>0 && <details><summary>{count(new Set(log.reading.reports.flatMap(item=>item.rows)).size,'row')} to check</summary><RowReports reading={log.reading}/></details>}
      {error && <OperatorState kind="error">{error}</OperatorState>}
    </div>
    {confirming ? <div className="switch-on-confirm"><p>Removing this log loses sends held only here and can hide a former address. Preserve every stop.{log.reading.firstEmailsWait && ' If no other file names your old tool’s last day, first emails no longer wait for it.'}</p><button type="button" disabled={busy} onClick={()=>void remove()}>Remove file</button><button type="button" className="operator-text-button" disabled={busy} onClick={()=>setConfirming(false)}>Keep it</button></div>
      : <button type="button" className="operator-text-button" aria-label={`Remove ${log.name}`} onClick={()=>setConfirming(true)}>Remove</button>}
  </li>;
}
