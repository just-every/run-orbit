import {useCallback,useState} from 'react';
import {OperatorShell,OperatorState} from '../../operator/ui/operator-shell';
import {recordsRequest} from '../../operator/ui/records-api';
import {useOperatorResource} from '../../operator/ui/use-operator-resource';
import type {LoadedLog,PlannedPerson,SwitchOnPlan} from '../model';
import {PlannedPersonCard} from './planned-person';
import {RowReports} from './row-reports';
import {SendLogLoader} from './send-log-loader';
import {count,day} from './words';
import '../../operator/ui/settings/settings.css';
import './switch-on.css';

const groups:[PlannedPerson['standing'],string][] = [['contacted','Already contacted'],['unknown','Collision unknown'],['not_in_log','No send in your log']];

/** What would go out if outbound were on, beside what already went out. This page has no way to send. */
export function SwitchOnPage() {
  // A link from an agent's comparison names a period and shows everyone in it.
  const search = typeof window==='undefined' ? '' : window.location.search, query = new URLSearchParams(search), from = query.get('from'), to = query.get('to');
  const resource = useOperatorResource(`switch-on${search}`,useCallback(()=>recordsRequest<SwitchOnPlan>(`switch-on${search}`),[search])), plan = resource.data;
  return <OperatorShell eyebrow={<a href="/app/settings/mail">Mail</a>} title="Before you switch on">
    <div className="switch-on">
      {resource.loading && <OperatorState>Loading the plan…</OperatorState>}
      {resource.error && <OperatorState kind="error">{resource.error.message}</OperatorState>}
      {plan && <>
        {from && to && <p>Everyone your old tool wrote to, or the plan would have, from {day(from)} to {day(to)}. <a href="/app/settings/mail/switch-on">Show the whole plan</a></p>}
        <Summary plan={plan}/>
        <Needs plan={plan}/>
        {plan.oldTool && plan.asOf<plan.oldTool.stoppedFrom && <OldToolChoice sendsUntil={plan.oldTool.sendsUntil} waits={Boolean(plan.oldTool.firstEmailsHeld)} onChanged={resource.reload}/>}
        <section id="send-logs" className="operator-surface settings-card" aria-labelledby="send-logs-title">
          <h2 id="send-logs-title">What your old tool already sent</h2>
          {plan.logs.length>0 && <ul className="switch-on-logs">{plan.logs.map(log=><Log key={log.id} log={log} onRemoved={resource.reload}/>)}</ul>}
          <SendLogLoader onLoaded={resource.reload}/>
        </section>
        <section className="switch-on-people" aria-labelledby="switch-on-people-title">
          <h2 id="switch-on-people-title">What would be sent, person by person</h2>
          {!plan.people.length && <p>No proposals, drafts or scheduled messages yet. Ask your sales manager to show you what it would send, or save a draft on a deal.</p>}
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
    <h2 id="switch-on-summary">{count(counts.sends,'email')} planned{counts.shown<counts.sends ? '' : ` for ${count(plan.people.filter(person=>person.planned.length).length,'person','people')}`}</h2>
    {counts.shown<counts.sends && <p className="settings-card__line">This page and its counts cover {count(counts.shown,'email')} to {count(counts.people,'person','people')}, those in your files first. The other {count(counts.sends-counts.shown,'email')} {counts.sends-counts.shown===1 ? 'is' : 'are'} not checked here.</p>}
    <dl className="switch-on-counts">
      <div className={counts.contacted ? 'is-hit' : undefined}><dt>Already contacted</dt><dd>{logs.length ? counts.contacted : counts.contacted ? `${counts.contacted} known` : 'Unknown'}</dd></div>
      <div><dt>No send in your log</dt><dd>{logs.length ? counts.notInLog : 'Unknown'}</dd></div>
      <div><dt>Orbit would not send</dt><dd>{counts.blocked}</dd></div>
    </dl>
    <p className="settings-card__line">{!logs.length ? 'No send log is loaded, so Orbit cannot tell who your old tool has already written to.'
      : coverage?.from && coverage.to ? <>Your loaded files run from {day(coverage.from)} to {day(coverage.to)}. Sends outside those dates{logs.length>1 && ', or in a gap between files,'} are unknown.</> : 'Your loaded files have no readable times, so their dates are unknown.'}
      {counts.logOnly>0 && ` ${count(counts.logOnly,'other person','other people')} in your files ${counts.logOnly===1 ? 'is' : 'are'} not in this plan.`}</p>
    {notes?.summary && <p className="switch-on-note">{notes.by ?? 'Your manager'}: {notes.summary}</p>}
    <p className="settings-card__line">This page sends nothing and enrols nobody.</p>
  </section>;
}

function Needs({plan}:{plan:SwitchOnPlan}) {
  const {logs,counts,coverage,oldTool,senderReady,notes} = plan, untimed = logs.reduce((sum,log)=>sum+log.untimed,0);
  const needs = [
    !logs.length && <><a href="#send-logs">Load an export</a> of what your old tool has sent.</>,
    counts.contacted>0 && <>Decide what happens to the {count(counts.contacted,'person','people')} already contacted. An agent needs your approval for another first email. It can still answer later enquiries and replies unless a stop applies.</>,
    oldTool?.outOfDate && <>Your old tool still sends until {day(oldTool.sendsUntil)}. Export what it sent and load the file: until Orbit knows its sends up to today, no agent starts an email.</>,
    logs.length>0 && !oldTool && <>Stop your old tool, then load one last export before switching on.{coverage?.to && <> Your latest file ends {day(coverage.to)}.</>}</>,
    untimed>0 && <>{count(untimed,'loaded send')} {untimed===1 ? 'has' : 'have'} no readable time. {untimed===1 ? 'That person counts' : 'Those people count'} as contacted. Load and check a corrected file before removing the old one.</>,
    !senderReady && <>Set up the <a href="/app/settings/mail#mail-sender">mail sender</a>. Orbit cannot send yet.</>,
    ...(notes?.needs ?? []).map(need=><>{notes?.by ?? 'Your manager'} asks: {need}</>),
  ].filter(Boolean);
  return needs.length ? <section className="operator-surface settings-card" aria-labelledby="switch-on-needs"><h2 id="switch-on-needs">What is needed from you</h2>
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
    <h2 id="old-tool-title">Your old tool sends until {day(sendsUntil)}</h2>
    <p className="settings-card__line">Orbit learns whom it wrote to only when you load its next file. Until then both can write to the same person on the same day.</p>
    <label><input type="checkbox" checked={waits} disabled={busy} onChange={event=>void choose(event.target.checked)}/> No first emails until it has stopped</label>
    <p className="switch-on-quiet">Orbit then sends nobody a first email until that day has passed, whether you, a schedule or an agent sends it. Answers to people who wrote to you and follow-ups in a conversation still go.</p>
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
      <p>{count(log.sends,'send')} to {count(log.people,'person','people')}{log.coveredFrom && log.coveredTo ? `, ${day(log.coveredFrom)} to ${day(log.coveredTo)}` : ''}. Loaded {day(log.loadedAt)}{log.loadedBy ? ` by ${log.loadedBy}` : ''}.</p>
      {log.reading.stopped===undefined && <p>Loaded before Orbit checked for stops. This file still has its old counts. Keep sending off. Preview the original, check old and current addresses, then load and check a corrected file before removing this one.</p>}
      {log.reading.stopped!==undefined && <p>At load time, {count(log.reading.stopped,'address','addresses')} marked to stop and {count(log.reading.replied ?? 0,'address','addresses')} with a reported reply.</p>}
      {!!log.reading.stopRows?.length && <details><summary>Rows with stops</summary><p>{log.reading.stopRows.join(', ')}</p></details>}
      {log.reading.reports.length>0 && <details><summary>{count(new Set(log.reading.reports.flatMap(item=>item.rows)).size,'row')} to check</summary><RowReports reports={log.reading.reports}/></details>}
      {error && <OperatorState kind="error">{error}</OperatorState>}
    </div>
    {confirming ? <div className="switch-on-confirm"><p>Remove it? Orbit forgets sends held only here. Check missing stops and moved contacts first. Recorded stops stay in place.{log.reading.firstEmailsWait && ' If no other file names your old tool’s last day, first emails no longer wait for it.'}</p><button type="button" disabled={busy} onClick={()=>void remove()}>Remove file</button><button type="button" className="operator-text-button" disabled={busy} onClick={()=>setConfirming(false)}>Keep it</button></div>
      : <button type="button" className="operator-text-button" aria-label={`Remove ${log.name}`} onClick={()=>setConfirming(true)}>Remove</button>}
  </li>;
}
