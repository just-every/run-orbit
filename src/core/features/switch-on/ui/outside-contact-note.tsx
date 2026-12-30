import {useCallback} from 'react';
import {OperatorState} from '../../operator/ui/operator-shell';
import {recordsRequest} from '../../operator/ui/records-api';
import {useOperatorResource} from '../../operator/ui/use-operator-resource';
import type {SwitchOnPlan} from '../model';
import {mayAsk,sourceWords,when} from './words';

/** Beside the approval button: this person already heard from the company outside Orbit, or may have asked it to stop. Silent when nothing says so. */
export function OutsideContactNote({email}:{email:string}) {
  const {data,error} = useOperatorResource(`outside-contact:${email}`,useCallback(()=>recordsRequest<SwitchOnPlan>(`switch-on?email=${encodeURIComponent(email)}`),[email]));
  if (error) return <OperatorState kind="error">Orbit could not check whether your old tool already wrote to this person. {error.message}</OperatorState>;
  const sends = data?.people[0]?.actual.filter(send=>send.source!=='orbit') ?? [];
  const marks = data?.people[0]?.mayAskToStop ?? [], asks = marks.length>0 && mayAsk(marks), last = sends.at(-1), {known,possible} = data?.people[0]?.sentOutside ?? {known:0,possible:0};
  if (!last && !asks) return null;
  return <OperatorState>{asks && <><strong>{asks.where}</strong> Read {asks.rows} in the original file before you approve. Orbit has recorded no stop. </>}{last && <>This person was already contacted outside Orbit{known+possible>1 ? ` ${possible ? 'at least ' : ''}${known===1 ? 'once' : `${known} times`}, last` : ''}: {when(last)}, {sourceWords[last.source].toLowerCase()}{last.subject ? `, “${last.subject}”` : ''}. </>}<a href="/app/settings/mail/switch-on">See the send log</a></OperatorState>;
}
