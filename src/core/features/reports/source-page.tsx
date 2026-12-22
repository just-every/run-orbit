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
import {cells,count,rangeLabel} from './source-format';
import {SourceTable,type DealScope} from './source-table';
import {ReadFailure,ReportsTitle} from './title';
import './source-results.css';

export interface SourceSearch {from?:string;through?:string}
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
  const [data,setData] = useState<SourceResults|null>(null), [sources,setSources] = useState<SourceRow[]>([]), [next,setNext] = useState<string|null>(null);
  const [error,setError] = useState(''), [busy,setBusy] = useState(true), [version,setVersion] = useState(0), [drawer,setDrawer] = useState<Drawer|null>(null);
  const trigger = useRef<HTMLElement|null>(null);
  const read = (cursor?:string) => api<SourceResults>(`${base}/results?${new URLSearchParams({...(search.from ? {from:search.from} : {}),
    ...(search.through ? {through:search.through} : {}),...(cursor ? {cursor} : {})})}`);
  useEffect(() => {
    let active = true;setBusy(true);
    read().then(result => {if (active) {setData(result);setSources(result.sources);setNext(result.next);setError('');}})
      .catch(cause => {if (active) {setData(null);setError(failure(cause));}}).finally(() => {if (active) setBusy(false);});
    return () => {active = false;};
  },[base,search.from,search.through,version]);
  const more = () => void read(next!).then(result => {setSources(current => [...current,...result.sources]);setNext(result.next);}).catch(cause => setError(failure(cause)));
  const reload = () => setVersion(value => value+1);
  const show = (kind:Drawer, from:HTMLElement|null) => {trigger.current = from;setDrawer(kind);};
  const apply = (from:string, through:string) => void navigate({to:'/app/reports/sources',search:{from,through},replace:true,resetScroll:false});
  const today = data ? localDay(Date.now(),data.timezone) : '';
  return <section className="reports-page sources-page" aria-label="Lead sources">
    <ReportsTitle title="Lead sources" line="Each lead and its deal count in the week the lead arrived."
      period={data && <PeriodControl kind={period} text={rangeLabel(data.from,data.through)} from={data.from} through={data.through<today ? data.through : today} onApply={apply}/>}
      actions={data && <button ref={costs} type="button" className="reports-pill" onClick={event => show({kind:'costs'},event.currentTarget)}>Record spend</button>}/>
    {error ? <ReadFailure error={error} retry={reload}/> : !data ? <p className="reports-status" role="status">Loading lead sources…</p>
      : <div aria-busy={busy}><Totals data={data}/>
        {sources.length || data.noRecordedSource.deals ? <SourceTable data={data} sources={sources} onDeals={(scope,name,from) => show({kind:'deals',scope,name},from)}/>
          : <p className="reports-status">No leads arrived and no spend is recorded for these weeks. Leads added from a source and enquiries from your forms appear here.</p>}
        {next && <button type="button" className="reports-outline sources-next" onClick={more}>Show {count(data.sourceCount-sources.length,'more source','more sources')}</button>}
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
  'So far':'After job cost, less spend and job costs on deals not won. It is not known until the spend and every won deal’s value and job cost are recorded.',
};

function Totals({data}:{data:SourceResults}) {
  const {totals} = data, shown = cells(totals,totals.otherSpend);
  const figures = [
    {title:'Spend',shown:{...shown.spend,note:[('note' in shown.spend ? shown.spend.note : ''),totals.sourcesWithoutSpend ? `${count(totals.sourcesWithoutSpend,'source')} not recorded` : ''].filter(Boolean).join(', ')}},
    {title:'Leads',shown:{text:String(totals.leads),note:''}},{title:'Won',shown:shown.won},{title:'Still open',shown:shown.open},{title:'So far',shown:shown.net},
  ];
  return <section className="reports-band sources-band" aria-label="All recorded sources"><dl>{figures.map(({title,shown}) =>
    <div key={title}><dt>{title}</dt><dd>{shown.text}{'note' in shown && shown.note && <small>{shown.note}</small>}</dd></div>)}</dl></section>;
}
