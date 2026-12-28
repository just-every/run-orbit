import {Fragment,useId,useState} from 'react';
import {DashboardIcon} from '../dashboards/icons';
import type {SourceResults,SourceRow} from '../sources/results';
import {cells,count,dayLabel,type RowFigures,type Shown} from './source-format';

const columns = ['Spend','Leads','Qualified','Won','Lost','Open','After job cost','Booked net'] as const;
const Cell = ({title,shown}:{title:string;shown:Shown}) => <td data-title={title} className={shown.unknown ? 'sources-unknown' : undefined}>
  <span className={shown.loss ? 'sources-loss' : undefined}>{shown.text}</span>{shown.note && <small>{shown.note}</small>}</td>;

function Cells({row,other,compare}:{row:RowFigures;compare:boolean;other?:SourceRow['otherSpend']}) {
  const shown = cells(row,other), leads:Shown = row.leads===undefined ? {text:'',unknown:true}
    : {text:String(row.leads),note:row.repeatEnquiries ? count(row.repeatEnquiries,'repeat enquiry','repeat enquiries') : undefined};
  // Deals nobody recorded a source for have no spend or leads of their own to show.
  const own = row.leads!==undefined, blank:Shown = {text:'—'};
  return <><Cell title="Spend" shown={own ? shown.spend : blank}/><Cell title="Leads" shown={own ? leads : blank}/>
    <Cell title="Qualified" shown={shown.qualified}/><Cell title="Won" shown={shown.won}/><Cell title="Lost" shown={shown.lost}/>
    <Cell title="Open" shown={shown.open}/><Cell title="After job cost" shown={shown.contribution}/><Cell title="Booked net" shown={own ? shown.net : blank}/>
    {compare && <Cell title="Payment net" shown={shown.payment}/>}</>;
}

type Abroad = {otherSpend?:SourceRow['otherSpend']};
function Source({row,name,line,currentWeek,onDeals,compare}:{row:RowFigures&Abroad&{weeks:(RowFigures&Abroad&{week:string})[]};
  name:string;line?:string;currentWeek:string;compare:boolean;onDeals:(trigger:HTMLElement) => void}) {
  const [open,setOpen] = useState(false), id = useId(), deals = row.won+row.lost+row.open;
  return <tbody id={id} className="sources-group">
    <tr className="sources-row"><th scope="row">
      <button type="button" className="sources-name" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><span>{name}</span><DashboardIcon kind="chevron"/></button>
      {line && <small>{line}</small>}
    </th><Cells compare={compare} row={row} other={row.otherSpend}/></tr>
    {open && <>{row.weeks.map(week => <tr key={week.week} className="sources-week"><th scope="row">Week of {dayLabel(week.week)}{week.week===currentWeek ? ' (this week)' : ''}</th>
      <Cells compare={compare} row={week} other={week.otherSpend}/></tr>)}
      {deals>0 && <tr className="sources-more"><td colSpan={columns.length+(compare ? 2 : 1)}><button type="button" className="reports-text-button" onClick={event => onDeals(event.currentTarget)}>
        See {count(deals,'deal')}</button></td></tr>}</>}
  </tbody>;
}

export type DealScope = {source:string}|{unattributed:true};
/** Every source beside its spend, with its weeks one press away. It stacks into cards on a phone. */
export function SourceTable({data,sources,onDeals}:{data:SourceResults;sources:SourceRow[];onDeals:(scope:DealScope, name:string, trigger:HTMLElement) => void}) {
  const none = data.noRecordedSource, compare = Boolean(data.totals.retained);
  return <div className="sources-table"><table>
    <caption className="sr-only">Lead sources, {data.from} to {data.through}</caption>
    <thead><tr><th scope="col">Source</th>{columns.map(title => <th key={title} scope="col">{title}</th>)}{compare && <th scope="col">Payment net</th>}</tr></thead>
    {sources.map(row => <Fragment key={row.source}><Source compare={compare} row={row} name={row.source} currentWeek={data.currentWeek}
      line={row.alsoRecordedAs.length ? `Also recorded as ${row.alsoRecordedAs.join(', ')}` : undefined}
      onDeals={trigger => onDeals({source:row.source},row.source,trigger)}/></Fragment>)}
    {none.deals>0 && <Source compare={compare} row={none} name="No recorded source" line="No source is credited with these deals" currentWeek={data.currentWeek}
      onDeals={trigger => onDeals({unattributed:true},'No recorded source',trigger)}/>}
  </table></div>;
}
