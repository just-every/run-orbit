import {useId,useState,type FormEvent} from 'react';
import {OperatorState} from '../../operator/ui/operator-shell';
import {recordsRequest} from '../../operator/ui/records-api';
import {RowReports} from './row-reports';
import {count,when} from './words';
import type {StoredReading} from '../model';

interface Preview extends StoredReading {
  alreadyLoaded?:boolean;
  sends:number;people:number;untimed:number;inEarlierLogs:number;coveredFrom:string|null;coveredTo:string|null;
  sample:{row:number;email:string;sentAt:string|null;dayOnly:boolean;subject:string|null}[];
}
const fieldWords:Record<string,string> = {recipient:'recipient',copied:'people copied in',time:'time',clock:'time of day',name:'name',subject:'subject',body:'message',step:'step',campaign:'campaign',status:'status'};
const summary = ({sends,stopped}:{sends:number;stopped?:number}) => count(sends,'send')+(stopped ? ' and '+count(stopped,'stop') : '');

/** Choose an export, see how it was read, then load it. Nothing is stored until the second step. */
export function SendLogLoader({onLoaded}:{onLoaded:()=>void}) {
  const id = useId();
  const [file,setFile] = useState<{name:string;csv:string}|null>(null), [preview,setPreview] = useState<Preview|null>(null);
  const [dateOrder,setDateOrder] = useState(''), [busy,setBusy] = useState(false), [error,setError] = useState(''), [notice,setNotice] = useState('');

  async function check(next:{name:string;csv:string}, order:string) {
    setBusy(true); setError(''); setNotice(''); setPreview(null);
    try { setPreview(await recordsRequest<Preview>('switch-on/logs','POST',{...next,...(order ? {dateOrder:order} : {}),preview:true})); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  async function choose(chosen:File|undefined) {
    setFile(null); setPreview(null); setError(''); setNotice(''); setDateOrder('');
    if (!chosen) return;
    // Excel's Unicode Text and Windows PowerShell write UTF-16, which starts with one of these marks.
    const bytes = new Uint8Array(await chosen.arrayBuffer()), mark = bytes[0]===0xff && bytes[1]===0xfe ? 'utf-16le' : bytes[0]===0xfe && bytes[1]===0xff ? 'utf-16be' : 'utf-8';
    const next = {name:chosen.name,csv:new TextDecoder(mark).decode(bytes)};
    setFile(next);
    await check(next,'');
  }
  async function load(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !preview) return;
    const form = event.currentTarget;
    setBusy(true); setError('');
    try {
      const saved = await recordsRequest<{sends:number;stopped?:number;alreadyLoaded?:boolean}>('switch-on/logs','POST',{...file,...(dateOrder ? {dateOrder} : {})});
      setNotice(saved.alreadyLoaded ? 'This file was already loaded. Nothing changed.' : `Loaded ${summary(saved)} from ${file.name}.`);
      setFile(null); setPreview(null); form.reset(); onLoaded();
    } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }

  return <form className="switch-on-loader" onSubmit={event=>void load(event)}>
    <label htmlFor={id}>Export from your old tool (CSV)</label>
    <input id={id} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" disabled={busy} onChange={event=>void choose(event.target.files?.[0])}/>
    <p className="switch-on-quiet">Include a recipient and check the status of each send. Use one recipient per row if a stop applies to only one person. Preview changes nothing. Loading creates no contacts and sends nothing.</p>
    {busy && !preview && <OperatorState>Reading the file…</OperatorState>}
    {error && <OperatorState kind="error">{error}</OperatorState>}
    {notice && <OperatorState>{notice}</OperatorState>}
    {file && preview && <section className="switch-on-preview" aria-label="How the file was read">
      <h3>{count(preview.sends,'send')} to {count(preview.people,'person','people')}, from {count(preview.rows,'row')}</h3>
      {preview.alreadyLoaded && <p>This file is already loaded. This preview shows how Orbit reads it today. Loading it again, even under a new name, changes nothing. Check for missed stops.</p>}
      {!!preview.stopped && <p>{count(preview.stopped,'address','addresses')} marked to stop. A new file sets <strong>Do not contact</strong> even on unsent rows. Check waiting drafts and queued follow-ups. Mail already in progress may still arrive. Removing the file keeps these stops.</p>}
      {!!preview.stopRows?.length && <details><summary>Rows with stops</summary><p>{preview.stopRows.join(', ')}</p></details>}
      <p>The file reports replies from {count(preview.replied ?? 0,'address','addresses')}. A reported reply gives no permission to email.</p>
      <p>Read {Object.entries(preview.columns).map(([field,column])=>`${fieldWords[field]} from “${column}”${preview.guessed.includes(field) ? ' (guessed from its contents)' : ''}`).join(', ')}.
        {preview.ignored.length>0 && ` Not kept: ${preview.ignored.join(', ')}.`} Times without a zone are read as {preview.timezone.replaceAll('_',' ')} time.</p>
      {preview.inEarlierLogs>0 && <p>{count(preview.inEarlierLogs,'send')} {preview.inEarlierLogs===1 ? 'is' : 'are'} already in an earlier file and will show once.</p>}
      {(preview.dateOrder==='unclear' || dateOrder) && <label className="switch-on-order">Dates such as 03/04/2026 are
        <select value={dateOrder} disabled={busy} onChange={event=>{setDateOrder(event.target.value); void check(file,event.target.value);}}>
          <option value="">not decided, so left without a time</option><option value="day-first">day first (3 April)</option><option value="month-first">month first (March 4)</option>
        </select></label>}
      <RowReports reports={preview.reports}/>
      {preview.sample.length>0 && <div className="switch-on-sample" tabIndex={0} role="region" aria-label="First sends in the file"><table><thead><tr><th>Row</th><th>Recipient</th><th>Sent</th><th>Subject</th></tr></thead>
        <tbody>{preview.sample.map((send,index)=><tr key={index}><td>{send.row}</td><td>{send.email}</td><td>{when({at:send.sentAt,dayOnly:send.dayOnly})}</td><td>{send.subject ?? '—'}</td></tr>)}</tbody></table></div>}
      <button type="submit" className="operator-primary-button" disabled={busy || preview.alreadyLoaded || (!preview.sends && !preview.stopped)}>{busy ? 'Loading…' : preview.alreadyLoaded ? 'Already loaded' : `Load ${summary(preview)}`}</button>
    </section>}
  </form>;
}
