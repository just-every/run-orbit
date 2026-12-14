import {useState} from 'react';
import {formatDate} from '../operator/ui/formatters';
import type {ForecastDeal,ForecastPeriod,ForecastResult,ForecastValues,ForecastWarning} from './types';
import {categoryLabel} from './review-forms';

export const usd=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
export const percent=(value:number|null)=>value===null?'No quota amount':`${new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value)}%`;
const measures:[keyof ForecastValues,string][]=[['openUnweightedCents','Open unweighted value'],['weightedExpectedCents','Weighted expected value'],['committedCents','Committed'],['bestCaseCents','Best case'],['pipelineCents','Pipeline'],['omittedCents','Omitted'],['wonBookingsCents','Closed-won bookings'],['oneTimeScheduledCents','One-time scheduled revenue'],['recurringScheduledCents','Recurring scheduled revenue'],['mrrCents','MRR'],['arrCents','ARR'],['unweightedMissingProbabilityCents','Open value missing probability']];
const warnings:Record<ForecastWarning,string>={missing_close_date:'Missing close date',stale_close_date:'Close date is in the past',missing_probability:'Missing reviewed probability',stale_review:'Probability review is stale',unassigned_owner:'No assigned owner'};
export function ForecastMeasures({values}:{values:ForecastValues}){return <dl className="forecast-measures">{measures.map(([key,title])=><div key={key}><dt>{title}</dt><dd>{usd(values[key])}</dd></div>)}</dl>;}
/** The whole result by default, as the dashboard drawer and history draw it; `part` draws only the warnings (the first five, then
 * "Show all") or only the per-rep and per-deal detail, for the forecast page. */
export function ForecastResults(props:{result:ForecastResult;title:string;part?:'all'}|{result:ForecastResult;part:'warnings'|'detail'}){
 const {result}=props,flagged=result.deals.filter(row=>row.warnings.length);
 if(props.part==='warnings')return flagged.length>0?<Warnings flagged={flagged} limit={5}/>:null;
 if(props.part==='detail')return <Detail result={result} report/>;
 const title='title' in props?props.title:'';
 return <article className="analytics-console__result forecast-result"><h3>{title}</h3><p>As of {formatDate(result.asOf)} · {result.from} until {result.through} (excluded) · USD</p><p>{result.basis}</p><ForecastMeasures values={result.totals}/><p className="forecast-muted">Weighted expected value = open deal amount × reviewed probability. Engagement scores do not affect it. Sales forecast and scheduled revenue are not recognized accounting revenue.</p>{flagged.length>0&&<Warnings flagged={flagged}/>}<section><h4>Quota attainment</h4><p className="forecast-muted">Attainment compares closed-won bookings with the quota’s complete calendar period. Monthly and quarterly totals stay separate.</p><dl className="forecast-quota-totals">{(['monthly','quarterly'] as const).map(period=><div key={period}><dt>{period==='monthly'?'Monthly rep quotas':'Quarterly rep quotas'}</dt><dd>Quota {usd(result.quotaTotals[period].amountCents)} · Won {usd(result.quotaTotals[period].wonBookingsCents)} · {percent(result.quotaTotals[period].attainmentPercent)}</dd></div>)}</dl>{!result.quotaAttainment.length?<p>No reviewed quotas overlap this forecast period.</p>:result.quotaAttainment.map(row=><div className="fold-row" key={row.quota.id}><strong>{result.inputs.operators.find(rep=>rep.id===row.quota.operatorId)?.name??row.quota.operatorId}</strong><p>{categoryLabel(row.quota.period)} · {row.quota.startDate} until {row.through} (excluded)</p><p>Quota {usd(row.quota.amountCents)} · Closed-won {usd(row.wonBookingsCents)} · Attainment {percent(row.attainmentPercent)}</p></div>)}</section><Detail result={result}/></article>;
}

function Warnings({flagged,limit}:{flagged:ForecastDeal[];limit?:number}){
 const [all,setAll]=useState(false),shown=limit===undefined||all?flagged:flagged.slice(0,limit);
 return <aside className="analytics-console__message" aria-label="Forecast input warnings"><h4>Inputs need attention</h4><ul>{shown.map(row=><li key={row.deal.id}><a href={`/app/opportunities/${encodeURIComponent(row.deal.id)}`}>{row.deal.title}</a>: {row.warnings.map(value=>warnings[value]).join('; ')}.</li>)}</ul>{shown.length<flagged.length&&<button type="button" className="reports-text-button" onClick={()=>setAll(true)}>Show all {flagged.length}</button>}</aside>;
}
// The standalone report measures UTC days. Dashboard periods can use another timezone.
function ReportContribution({row,period}:{row:ForecastDeal;period:ForecastPeriod}){
 const {deal,closeDate,inPeriod,weightedCents}=row;
 const openWeight=deal.lifecycle==='open'&&inPeriod&&weightedCents!==null?weightedCents:0;
 const actual=deal.closed_at?.slice(0,10);
 const booked=actual&&actual>=period.from&&actual<period.through;
 return <>
  <div><dt>Expected close</dt><dd>{closeDate?<>{closeDate} · {inPeriod?'In period':'Outside period'}</>:'Missing'}</dd></div>
  <div><dt>Added to weighted total</dt><dd>{usd(openWeight)}</dd></div>
  {deal.lifecycle!=='open'&&<div><dt>Actual close</dt><dd>{actual??'Missing'}</dd></div>}
  {deal.lifecycle==='won'&&<div><dt>Closed-won bookings</dt><dd>{actual?usd(booked?deal.value_cents:0):'Unavailable'}</dd></div>}
 </>;
}

function Detail({result,report=false}:{result:ForecastResult;report?:boolean}){
 return <><section><h4>By rep</h4>{!result.reps.length?<p>No deal values in this period.</p>:result.reps.map(rep=><details className="fold-row" key={rep.operatorId??'unassigned'}><summary>{rep.name} · Open {usd(rep.totals.openUnweightedCents)} · Weighted {usd(rep.totals.weightedExpectedCents)}</summary><ForecastMeasures values={rep.totals}/></details>)}</section><section><h4>Deal forecast detail</h4>{!result.deals.length?<p>No current deals are available in this workspace.</p>:result.deals.map(row=><article className="fold-row" key={row.deal.id}><h4><a href={`/app/opportunities/${encodeURIComponent(row.deal.id)}`}>{row.deal.title}</a></h4><p>{categoryLabel(row.deal.lifecycle)} · {result.inputs.operators.find(rep=>rep.id===row.deal.owner_id)?.name??'Unassigned'} · {result.inputs.stages.find(stage=>stage.id===row.deal.stage_id)?.name??'Stage unavailable'}</p><dl className="forecast-detail">
  <div><dt>Amount</dt><dd>{usd(row.deal.value_cents)}</dd></div>
  <div><dt>Probability</dt><dd>{row.probability===null?'Missing':`${row.probability}%`} · {row.probabilitySource==='deal'?'Deal override':row.probabilitySource==='stage'?'Reviewed stage':'No review'}</dd></div>
  <div><dt>{report?'Amount × probability':'Weighted value'}</dt><dd>{row.weightedCents===null?'Unavailable':usd(row.weightedCents)}</dd></div>
  <div><dt>Category</dt><dd>{row.category?categoryLabel(row.category):'Missing'}</dd></div>
  {report?<ReportContribution row={row} period={result}/>:<>
  <div><dt>Close date</dt><dd>{row.closeDate??'Missing'}</dd></div>
  <div><dt>Expected close in period</dt><dd>{row.inPeriod?'Included':'Outside period or missing date'}</dd></div></>}
 </dl><ScheduleLines result={result} dealId={row.deal.id}/>{row.reviewedAt&&<p className="forecast-muted">Probability reviewed {formatDate(row.reviewedAt)}</p>}{row.warnings.length>0&&<p className="forecast-warning">{row.warnings.map(value=>warnings[value]).join(' · ')}</p>}</article>)}</section></>;
}

function ScheduleLines({result,dealId}:{result:ForecastResult;dealId:string}){const lines=result.inputs.dealInputs.find(input=>input.dealId===dealId)?.schedules??[];return <div><h4>Reviewed schedule lines</h4>{!lines.length?<p>No revenue schedule lines.</p>:<ul>{lines.map((line,index)=><li key={index}>{line.label} · {categoryLabel(line.kind.replace('_',' '))} · {usd(line.amountCents)} per occurrence · From {line.startDate}{line.endDate?` until ${line.endDate} (excluded)`:' · No end date'}</li>)}</ul>}</div>;}
