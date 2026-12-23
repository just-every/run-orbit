import {useCallback} from 'react';
import {OperatorState} from '../../operator/ui/operator-shell';
import {recordsRequest} from '../../operator/ui/records-api';
import {useOperatorResource} from '../../operator/ui/use-operator-resource';
import type {SwitchOnPlan} from '../model';
import {sourceWords,when} from './words';

/** Beside the approval button: this person already heard from the company outside Orbit. Silent when nothing says so. */
export function OutsideContactNote({email}:{email:string}) {
  const {data,error} = useOperatorResource(`outside-contact:${email}`,useCallback(()=>recordsRequest<SwitchOnPlan>(`switch-on?email=${encodeURIComponent(email)}`),[email]));
  if (error) return <OperatorState kind="error">Orbit could not check whether your old tool already wrote to this person. {error.message}</OperatorState>;
  const sends = data?.people[0]?.actual.filter(send=>send.source!=='orbit') ?? [];
  if (!sends.length) return null;
  const last = sends.at(-1)!;
  return <OperatorState>This person was already contacted outside Orbit{sends.length>1 ? ` ${sends.length} times, last` : ''}: {when(last)}, {sourceWords[last.source].toLowerCase()}{last.subject ? `, “${last.subject}”` : ''}. <a href="/app/settings/mail/switch-on">See what was sent</a></OperatorState>;
}
