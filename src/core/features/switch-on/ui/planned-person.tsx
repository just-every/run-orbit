import type {ActualSend,PlannedPerson,PlannedSend} from '../model';
import {answered,collision,day,mayAsk,plannedWhen,rowSays,sentOutside,sourceWords,when} from './words';

const kindWords:Record<PlannedSend['kind'],string> = {proposal:'Proposed',draft:'Saved draft',scheduled:'Scheduled in Orbit'};

function Mark({person,send,logEnds}:{person:PlannedPerson;send:PlannedSend;logEnds:string|null}) {
  const reply = answered(person);
  if (person.standing==='contacted') return <span className="switch-on-mark switch-on-mark--hit">{reply || (person.identity!=='contact' && 'Mailbox · ')}{collision(person,send)}</span>;
  if (person.standing==='unknown') return <span className={`switch-on-mark switch-on-mark--${reply ? 'hit' : 'unknown'}`}>{reply}Collision unknown</span>;
  return <span className={`switch-on-mark${reply ? ' switch-on-mark--hit' : ''}`}>{reply}{send.afterLog ? `No send in your log${logEnds ? `, which ends ${day(logEnds)}` : ''}` : 'No send in your log'}</span>;
}

function Planned({person,send,logEnds}:{person:PlannedPerson;send:PlannedSend;logEnds:string|null}) {
  return <li>
    <p className="switch-on-line"><strong>{send.step}</strong><span>{person.blocked && !send.sendAt ? 'Blocked' : plannedWhen(send)}</span></p>
    {send.kind==='proposal' && <p>{send.name ? `Proposed for ${send.name}` : 'No name on the proposal'}</p>}
    <Mark person={person} send={send} logEnds={logEnds}/>
    <details><summary>{send.subject || 'No subject'}</summary><p className="switch-on-body">{send.body}</p></details>
    {send.reason && <p>Why: {send.reason}</p>}
    {send.needsReview && <p>Needs review first: {send.needsReview}</p>}
    <p className="switch-on-quiet">{kindWords[send.kind]}{send.by ? ` by ${send.by}` : ''}{send.draftId && <> · <a href={`/app/drafts/${send.draftId}`}>Open draft</a></>}</p>
  </li>;
}

const status = (send:ActualSend) => send.source!=='log' ? send.status?.replaceAll('-',' ') : send.status && !/^(sent|ok|yes|true|1)$/i.test(send.status) ? `file says “${send.status}”` : null;

function Actual({send}:{send:ActualSend}) {
  const detail = [sourceWords[send.source],send.step,send.campaign,status(send)].filter(Boolean).join(' · ');
  return <li>
    <p className="switch-on-line"><strong>{when(send)}</strong><span>{detail}</span></p>
    {send.source==='log' && <p>{send.names ? `Names differ in the files · ${send.names.join(' / ')}` : send.name ? `Name in file · ${send.name}` : 'Recipient name unknown'}</p>}
    {send.possibleOverlap && <p className="switch-on-mark switch-on-mark--unknown">Possible overlap with other reports. Check the original files.</p>}
    {send.body ? <details><summary>{send.subject || 'No subject'}</summary><p className="switch-on-body">{send.body}</p></details> : <p>{send.subject || 'Subject not in the file'}</p>}
  </li>;
}

/** A linked contact or mailbox with the names supplied for individual entries. */
export function PlannedPersonCard({person,logged,logEnds}:{person:PlannedPerson;logged:boolean;logEnds:string|null}) {
  const named = person.identity==='contact' && person.name, asks = person.mayAskToStop.length>0 && mayAsk(person.mayAskToStop);
  return <article className={`operator-surface switch-on-person switch-on-person--${person.standing}`}>
    <header>
      <h3>{named ? <a href={`/app/contacts/${person.contactId}`}>{named}</a> : person.email}</h3>
      {!named && person.contactId && <a href={`/app/contacts/${person.contactId}`}>Open linked contact</a>}
      {(named || person.company) && <p>{[named ? person.email : null,person.company].filter(Boolean).join(' · ')}</p>}
      {person.customerSince && <p>Customer since {day(person.customerSince)}</p>}
      {person.identity==='ambiguous' && <p><strong>Names differ for this mailbox.</strong> Check who each entry refers to before following up.{person.notPlanned.length>0 && ` No planned email names ${person.notPlanned.join(' or ')}.`}</p>}
      {person.blocked && <p className="switch-on-blocked">{person.blocked}{person.blockedSince && `, recorded ${day(person.blockedSince)}`}. Orbit would not send to this address.</p>}
      {person.fileRows.map(row=><p key={row.log+row.row+row.why} className={row.stops ? 'switch-on-blocked' : undefined}>{rowSays(row)}</p>)}
      {asks && <p className="switch-on-may-ask"><strong>{asks.where}</strong> Read {asks.rows} in the original file before anyone writes.{!person.blocked && ' Orbit has recorded no stop.'}</p>}
    </header>
    <section><h4>Planned mail</h4>{person.planned.length ? <ol>{person.planned.map(send=><Planned key={send.kind+send.id} person={person} send={send} logEnds={logEnds}/>)}</ol> : <p>Nothing planned.</p>}</section>
    <section><h4>Recorded history</h4>
      {sentOutside(person) && <p>{sentOutside(person)}</p>}
      {person.actual.length ? <ol>{person.actual.map(send=><Actual key={send.source+send.id} send={send}/>)}</ol>
        : <p>{logged ? 'No send in the files you loaded.' : 'Unknown. Check the original sender’s history.'}</p>}
      {person.replies.length>0 && <p>Reply received {person.replies.map(at=>day(at)).join(', ')}.</p>}
    </section>
  </article>;
}
