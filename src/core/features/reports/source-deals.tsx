import {useEffect,useState} from 'react';
import {api} from '../fold-ui/workspace';
import type {SourceDeal} from '../sources/results';
import {failure} from './advanced';
import {CostForm} from './source-costs';
import {money} from './source-format';
import type {DealScope} from './source-table';

const states = {open:'Open',won:'Won',lost:'Lost'};

function Deal({deal,base,today,onSaved}:{deal:SourceDeal;base:string;today:string;onSaved:() => void}) {
  const [open,setOpen] = useState(false), amount = (cents:number|null) => cents===null ? 'not recorded' : money(cents,deal.currency);
  return <li><p><a href={`/app/opportunities/${encodeURIComponent(deal.id)}`}>{deal.title}</a>{deal.company && deal.company!==deal.title ? `, ${deal.company}` : ''}</p>
    <p className="reports-quiet">{states[deal.state]}. Value {amount(deal.valueCents)}. Job cost {amount(deal.jobCostCents)}.</p>
    <div className="sales-actions"><button type="button" className="reports-text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Add a job cost'}</button></div>
    {open && <CostForm base={base} today={today} currency={deal.currency} opportunityId={deal.id} onSaved={onSaved}/>}
  </li>;
}

export function SourceDeals({base,scope,from,through,today,version,onSaved}:{base:string;scope:DealScope;from:string;through:string;today:string;version:number;onSaved:() => void}) {
  const [deals,setDeals] = useState<SourceDeal[]|null>(null), [next,setNext] = useState<string|null>(null), [error,setError] = useState('');
  const page = (after?:string) => api<{deals:SourceDeal[];next:string|null}>(`${base}/deals?${new URLSearchParams({from,through,limit:'25',
    ...('source' in scope ? {source:scope.source} : {unattributed:'true'}),...(after ? {after} : {})})}`);
  useEffect(() => {
    let active = true;
    page().then(result => {if (active) {setDeals(result.deals);setNext(result.next);setError('');}}).catch(cause => {if (active) setError(failure(cause));});
    return () => {active = false;};
  },[base,from,through,version]);
  const more = () => void page(next!).then(result => {setDeals(current => [...current??[],...result.deals]);setNext(result.next);}).catch(cause => setError(failure(cause)));
  return <>{error && <p className="reports-refusal" role="alert">{error}</p>}
    {!deals ? !error && <p role="status">Loading deals…</p> : <ol className="sources-entries">{deals.map(deal => <Deal key={deal.id} {...{deal,base,today,onSaved}}/>)}</ol>}
    {next && <button type="button" className="reports-outline" onClick={more}>Show more deals</button>}</>;
}
