import {useEffect,useState,type FormEvent} from 'react';
import {api} from '../fold-ui/workspace';
import type {CostEntry} from '../sources/costs';
import {failure} from './advanced';
import {centsFrom,dayLabel,money} from './source-format';

interface Saved {entry:CostEntry;leadsRecorded?:boolean;otherEntriesSameDay?:number}
const amountText = (cents:number) => (cents/100).toFixed(2);

/** The fields a new entry and a correction share. */
function CostFields({entry,today,currency,sources}:{entry?:CostEntry;today:string;currency:string;sources?:string[]}) {
  return <>
    {sources && <label>Source<input name="source" required maxLength={160} list="cost-sources" defaultValue={entry?.source??''} autoComplete="off"/>
      <datalist id="cost-sources">{sources.map(name => <option key={name} value={name}/>)}</datalist></label>}
    <div className="sources-fields">
      <label>Date<input type="date" name="incurredOn" required max={today} defaultValue={entry?.incurredOn??today}/></label>
      <label>Amount<input name="amount" required inputMode="decimal" defaultValue={entry ? amountText(entry.amountCents) : ''}/></label>
      {sources && <label>Currency<input name="currency" required pattern="[A-Z]{3}" maxLength={3} defaultValue={entry?.currency??currency} title="Three capital letters, such as USD"/></label>}
    </div>
    <label>Note (optional)<input name="note" maxLength={500} defaultValue={entry?.note??''}/></label>
  </>;
}

function read(form:HTMLFormElement) {
  const data = new FormData(form), text = (name:string) => String(data.get(name)??'').trim();
  const amountCents = centsFrom(text('amount'));
  if (amountCents===null) throw new Error('Enter an amount such as 1250 or 1250.50.');
  return {incurredOn:text('incurredOn'),amountCents,...(data.has('source') ? {source:text('source'),currency:text('currency')} : {}),note:text('note')};
}

/** Send one write at a time, and keep the server's reason beside the form. */
function useSave(onSaved:() => void) {
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const save = async (work:() => Promise<string>) => {
    setBusy(true);setError('');
    try {const message = await work();onSaved();return message;} catch (cause) {setError(failure(cause));return null;} finally {setBusy(false);}
  };
  return {busy,error,save};
}

export function CostForm({base,today,currency,sources,opportunityId,onSaved}:{base:string;today:string;currency:string;sources?:string[];opportunityId?:string;onSaved:() => void}) {
  const {busy,error,save} = useSave(onSaved), [message,setMessage] = useState(''), [version,setVersion] = useState(0);
  const submit = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();const form = event.currentTarget;setMessage('');
    const said = await save(async () => {
      const {note,...fields} = read(form);
      const saved = await api<Saved>(`${base}/costs`,{kind:opportunityId ? 'job' : 'spend',...fields,...(note ? {note} : {}),...(opportunityId ? {opportunityId} : {})});
      return [`Saved ${money(saved.entry.amountCents,saved.entry.currency)}.`,
        saved.leadsRecorded===false ? `No lead carries the name ${saved.entry.source} yet. Check the spelling if you expected some.` : '',
        saved.otherEntriesSameDay ? 'This source already has an entry on that date. Remove one if it is a repeat.' : ''].filter(Boolean).join(' ');
    });
    if (said!==null) {setMessage(said);setVersion(value => value+1);}
  };
  return <form key={version} onSubmit={event => void submit(event)}>
    <CostFields today={today} currency={currency} sources={sources}/>
    {error && <p className="reports-refusal" role="alert">{error}</p>}{message && <p className="reports-quiet" role="status">{message}</p>}
    <button type="submit" className="reports-pill" disabled={busy}>{opportunityId ? 'Record job cost' : 'Record spend'}</button>
  </form>;
}

function Entry({base,today,currency,sources,entry,onSaved}:{base:string;today:string;currency:string;sources:string[];entry:CostEntry;onSaved:() => void}) {
  const [open,setOpen] = useState(false), {busy,error,save} = useSave(onSaved);
  const change = (reason:string, body:object) => save(async () => {
    await api(`${base}/costs/${entry.id}`,{revision:entry.revision,reason,...body});setOpen(false);return '';
  });
  const submit = (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();const form = event.currentTarget, reason = String(new FormData(form).get('reason')??'').trim();
    let body:ReturnType<typeof read>;
    try {body = read(form);} catch (cause) {void save(async () => {throw cause;});return;}
    void change(reason,{...body,note:body.note || null});
  };
  const name = entry.kind==='spend' ? entry.source : `Job cost: ${entry.dealTitle}`;
  return <li><p className={entry.removed ? 'sources-removed' : undefined}><strong>{money(entry.amountCents,entry.currency)}</strong> {name}</p>
    <p className="reports-quiet">{dayLabel(entry.incurredOn)}{entry.recordedBy ? `, recorded by ${entry.recordedBy}` : ''}{entry.note ? `. ${entry.note}` : ''}</p>
    {entry.reason && <p className="reports-quiet">{entry.removed ? 'Removed' : 'Corrected'}: {entry.reason}</p>}
    {!open && error && <p className="reports-refusal" role="alert">{error}</p>}
    <div className="sales-actions">{entry.removed ? <button type="button" className="reports-text-button" disabled={busy} onClick={() => void change('Restored',{removed:false})}>Restore</button>
      : <button type="button" className="reports-text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Correct'}</button>}</div>
    {open && <form onSubmit={submit}><CostFields entry={entry} today={today} currency={currency} sources={entry.kind==='spend' ? sources : undefined}/>
      <label>Reason<input name="reason" required maxLength={500}/></label>
      {error && <p className="reports-refusal" role="alert">{error}</p>}
      <div className="sales-actions"><button type="submit" className="reports-pill" disabled={busy}>Save correction</button>
        <button type="button" className="reports-text-button" disabled={busy} onClick={event => {
          const field = event.currentTarget.form!.elements.namedItem('reason') as HTMLInputElement;
          if (field.reportValidity()) void change(field.value.trim(),{removed:true});
        }}>Remove entry</button></div></form>}
  </li>;
}

/** Everything recorded, newest first. A correction keeps the earlier figure in the entry's history. */
export function CostEntries({base,today,currency,sources,version,onSaved}:{base:string;today:string;currency:string;sources:string[];version:number;onSaved:() => void}) {
  const [items,setItems] = useState<CostEntry[]|null>(null), [next,setNext] = useState<string|null>(null), [error,setError] = useState(''), [removed,setRemoved] = useState(false);
  const page = (before?:string) => api<{items:CostEntry[];next:string|null}>(`${base}/costs?limit=25&includeRemoved=${removed}${before ? '&before='+before : ''}`);
  useEffect(() => {
    let active = true;
    page().then(result => {if (active) {setItems(result.items);setNext(result.next);setError('');}}).catch(cause => {if (active) setError(failure(cause));});
    return () => {active = false;};
  },[base,version,removed]);
  const more = () => void page(next!).then(result => {setItems(current => [...current??[],...result.items]);setNext(result.next);}).catch(cause => setError(failure(cause)));
  return <><label className="sales-check"><input type="checkbox" checked={removed} onChange={event => setRemoved(event.target.checked)}/>Show removed entries</label>
    {error && <p className="reports-refusal" role="alert">{error}</p>}
    {!items ? !error && <p role="status">Loading entries…</p> : !items.length ? <p>Nothing is recorded yet.</p>
      : <ol className="sources-entries">{items.map(entry => <Entry key={entry.id+':'+entry.revision} {...{base,today,currency,sources,entry,onSaved}}/>)}</ol>}
    {next && <button type="button" className="reports-outline" onClick={more}>Show more entries</button>}</>;
}
