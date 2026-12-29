import {useEffect,useRef,useState} from 'react';
import {useNavigate} from '@tanstack/react-router';
import {api,useAccessPages} from '../fold-ui/workspace';
import type {SourceResults,SourceRow} from '../sources/results';
import {localDay} from '../sources/weeks';
import {OptionsDrawer,OptionsSection,failure} from './advanced';
import {NotFound} from './not-found';
import {PeriodControl,type PeriodKind} from './period';
import {CostEntries,CostForm} from './source-costs';
import {SourceDeals} from './source-deals';
import {cells,count,rangeLabel,type Shown} from './source-format';
import {SourceTable,type DealScope} from './source-table';
import {ReadFailure,ReportsTitle} from './title';
import './source-results.css';

export interface SourceSearch {from?:string;through?:string;payments?:true}
const period:PeriodKind = {type:'date',start:'From the week of',end:'Through the week of',exclusive:false};
type Drawer = {kind:'costs'}|{kind:'deals';scope:DealScope;name:string};

/** REPORT-001: what each recorded source cost and what came back, by the week its leads arrived. */
export function SourcePage({workspace,search}:{workspace:string;search:SourceSearch}) {
  const {accessClass,restricted} = useAccessPages();
  if (accessClass==='pending') return <div className="reports-page"><p className="reports-status" role="status">Loading reports…</p></div>;
  return restricted ? <NotFound/> : <Sources workspace={workspace} search={search}/>;
}

function Sources({workspace,search}:{workspace:string;search:SourceSearch}) {
  const base = `/api/v2/workspaces/${encodeURIComponent(workspace)}/sources`, navigate = useNavigate(), costs = useRef<HTMLButtonElement>(null);
  const compare = search.payments===true;
  const [data,setData] = useState<SourceResults|null>(null), [sources,setSources] = useState<SourceRow[]>([]), [next,setNext] = useState<string|null>(null);
  const [error,setError] = useState(''), [busy,setBusy] = useState(true), [version,setVersion] = useState(0), [drawer,setDrawer] = useState<Drawer|null>(null);
  const trigger = useRef<HTMLElement|null>(null);
  const read = (cursor?:string) => api<SourceResults>(`${base}/results?${new URLSearchParams({...(search.from ? {from:search.from} : {}),
    ...(search.through ? {through:search.through} : {}),...(compare ? {includeRetained:'true'} : {}),...(cursor ? {cursor} : {})})}`);
  useEffect(() => {
    let active = true;setBusy(true);
    read().then(result => {if (active) {setData(result);setSources(result.sources);setNext(result.next);setError('');}})
      .catch(cause => {if (active) {setData(null);setError(failure(cause));}}).finally(() => {if (active) setBusy(false);});
    return () => {active = false;};
  },[base,search.from,search.through,version,compare]);
  const more = () => {
    setBusy(true);
    void read(next!).then(result => {setSources(current => [...current,...result.sources]);setNext(result.next);})
      .catch(cause => setError(failure(cause))).finally(() => setBusy(false));
  };
  const reload = () => setVersion(value => value+1);
  const show = (kind:Drawer, from:HTMLElement|null) => {trigger.current = from;setDrawer(kind);};
  const update = (next:SourceSearch) => void navigate({to:'/app/reports/sources',search:next,replace:true,resetScroll:false});
  const apply = (from:string, through:string) => update({...search,from,through});
  const today = data ? localDay(Date.now(),data.timezone) : '';
  return <section className="reports-page sources-page" aria-label="Lead sources">
    <ReportsTitle title="Lead sources" line="Each deal counts in the week its lead arrived. Booked net uses won value and excludes payments and refunds."
      period={data && <PeriodControl kind={period} text={rangeLabel(data.from,data.through)} from={data.from} through={data.through<today ? data.through : today} onApply={apply}/>}
      actions={<><button type="button" className="reports-outline" aria-pressed={compare} disabled={busy} onClick={() => update({...search,payments:compare ? undefined : true})}>
        {compare ? 'Hide payments' : 'Compare payments'}</button>
        {data && <button ref={costs} type="button" className="reports-pill" onClick={event => show({kind:'costs'},event.currentTarget)}>Record spend</button>}</>}/>
    {error ? <ReadFailure error={error} retry={reload}/> : !data ? <p className="reports-status" role="status">Loading lead sources…</p>
      : <div aria-busy={busy}><Totals data={data}/>
        {data.totals.retained && <p className="reports-quiet">Retained shows payments on these wins after returns, including later reports. Payment net deducts job costs and spend even when a win has no booked value. Verify receipts before spending again. The source alone cannot explain why a deal closed.</p>}
        {sources.length || data.noRecordedSource.deals ? <SourceTable data={data} sources={sources} onDeals={(scope,name,from) => show({kind:'deals',scope,name},from)}/>
          : <p className="reports-status">No leads arrived and no spend is recorded for these weeks. Leads added from a source and enquiries from your forms appear here.</p>}
        {next && <button type="button" className="reports-outline sources-next" disabled={busy} onClick={more}>Show {count(data.sourceCount-sources.length,'more source','more sources')}</button>}
        <details className="reports-basis"><summary>How these figures are counted</summary>
          {Object.entries(basis).map(([title,text]) => <p key={title}><strong>{title}.</strong> {text}</p>)}</details></div>}
    {drawer && data && <OptionsDrawer title={drawer.kind==='costs' ? 'Spend and job costs' : drawer.name} returnFocus={trigger.current} onClose={() => setDrawer(null)}>
      {drawer.kind==='costs' ? <><OptionsSection title="Record spend"><CostForm base={base} today={today} currency={data.currency} sources={sources.map(row => row.source)} onSaved={reload}/></OptionsSection>
        <OptionsSection title="Recorded entries"><CostEntries {...{base,today,version}} currency={data.currency} sources={sources.map(row => row.source)} onSaved={reload}/></OptionsSection></>
        : <OptionsSection title="Deals"><SourceDeals {...{base,today,version}} scope={drawer.scope} from={data.from} through={data.through<today ? data.through : today} onSaved={reload}/></OptionsSection>}
    </OptionsDrawer>}
  </section>;
}

const basis = {
  'Source':'Where the lead was recorded as coming from. It does not say what caused the sale.',
  'Not recorded':'Nobody has entered the figure. It is not zero.',
  'Open':'Deals still being worked. A new source has most of its leads here.',
  'After job cost':'The value of won deals less the job costs recorded on them.',
  'Booked net':'After job cost, less spend and recorded job costs on deals not won. It needs spend and every won deal’s value and job cost in the workspace currency.',
  'Payment net':'Retained payments less spend and recorded job costs on all deals. It needs spend and a job cost for every win. A missing receipt, a payment under review, incompatible currencies or an incomplete sales list leaves the balance unknown. Verify the original payment and refund IDs for each deal.',
};

function Totals({data}:{data:SourceResults}) {
  const {totals} = data, shown = cells(totals,totals.otherSpend);
  const figures:{title:string;shown:Shown}[] = [
    {title:'Spend',shown:{...shown.spend,note:[('note' in shown.spend ? shown.spend.note : ''),totals.sourcesWithoutSpend ? `${count(totals.sourcesWithoutSpend,'source')} not recorded` : ''].filter(Boolean).join(', ')}},
    {title:'Leads',shown:{text:String(totals.leads),note:''}},{title:'Won',shown:shown.won},{title:'Still open',shown:shown.open},{title:'Booked net',shown:shown.net},
  ];
  if (totals.retained) figures.push({title:'Payment net',shown:shown.payment});
  return <section className="reports-band sources-band" aria-label="All recorded sources"><dl>{figures.map(({title,shown}) =>
    <div key={title}><dt>{title}</dt><dd className={shown.loss ? 'sources-loss' : undefined}>{shown.text}{shown.note && <small>{shown.note}</small>}</dd></div>)}</dl></section>;
}
