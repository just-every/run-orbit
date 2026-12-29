import type {ActorContext} from '../../shared/expansion-contracts';
import {payloadHash} from '../../platform/source-security';
import {AccessError,check} from '../access/errors';
import {ScopedMutations} from '../access/mutations';
import {retainedByDeal} from '../ingestion/sales-view';
import {noDealYetMeaning} from '../opportunities/no-deal-yet';
import {admitFullOperator,workspaceMoney} from './costs';
import {readEvidence,type Evidence,type Intake,type SourceBasis,type SourcedDeal} from './evidence';
import {parse,readDeals,readResults,sourceKey} from './model';
import {Tally,type CurrencySpend,type Figures} from './tally';
import {localDay,reportWeeks,type Week} from './weeks';

export interface SourceWeek extends Figures {week:string;otherSpend:CurrencySpend[]}
export interface SourceRow extends Figures {
  source:string; alsoRecordedAs:string[]; recordedBy:SourceBasis[];
  firstSpendOn:string|null; firstLeadAt:string|null; lastLeadAt:string|null;
  otherSpend:CurrencySpend[]; weeks:SourceWeek[];
}
export type DealFigures = Omit<Figures,'spendCents'|'spendEntries'|'leads'|'repeatEnquiries'|'leadsWithoutDeal'|'netSoFarCents'>;
export interface SourceResults {
  from:string; through:string; timezone:string; currency:string; asOf:string; currentWeek:string;
  qualifiedStages:{id:string;name:string}[];
  sources:SourceRow[]; sourceCount:number; next:string|null;
  totals:Figures&{otherSpend:CurrencySpend[];sourcesWithoutSpend:number};
  noRecordedSource:DealFigures&{deals:number;weeks:(DealFigures&{week:string;deals:number})[]};
  meaning:typeof resultsMeaning;
}
export interface SourceDeal {
  id:string; title:string; company:string|null; source:string|null; recordedBy:SourceBasis|null; week:string; arrivedAt:string;
  state:'open'|'won'|'lost'; closedAt:string|null; qualified:boolean|null; currency:string;
  valueCents:number|null; jobCostCents:number|null; contributionCents:number|null;
}

export const resultsMeaning = {
  source:'The source recorded when the lead arrived. It says where a lead was recorded as coming from. It does not say what caused the sale.',
  week:'Weeks run Monday to Sunday on the workspace clock. Each lead and its deal count once, in the week the lead arrived, whenever the deal is won or lost. Spend counts in the week of its own date. A week with nothing recorded is left out.',
  unknown:'null means unknown. A recorded zero is different. Spend is 0 only when someone recorded 0. Value and job cost subtotals can cover only some deals. Check the missing counts.',
  open:'Deals still being worked. A young source has most of its leads here or in leadsWithoutDeal, so read both beside won before judging it.',
  leadsWithoutDeal:`Leads with no deal, or none yet. ${noDealYetMeaning}`,
  qualified:'Deals recorded in the Qualified stage at any time. null means the pipeline has no such stage. Pass qualifiedStageId to use another.',
  wonValue:'The value saved on won deals. It is not proof of payment. A saved value of 0 counts as not recorded.',
  contribution:'Won value less recorded job cost, over the won deals that have both (contributionDeals).',
  netSoFar:'Booked net uses won value less recorded job costs on all deals and spend. Payments and refunds never change it. Missing spend, won value or won job cost, or spend in another currency leaves it unknown.',
  retained:'Before repeating spend, request includeRetained:true with signals:read. For the same wins, amountCents is current assigned receipts less returns, including later reports. No wins, missing receipts, unresolved reviews, incompatible payment currencies or incomplete sales evidence (more) leave both amounts unknown. netCents deducts spend and recorded job costs on all deals, even without booked values. It requires spend solely in the workspace currency and a job cost for every win.',
  paymentCheck:'Page orbit.sources.deals with the same from, through and state won. Pass the source or use unattributed:true for noRecordedSource. Match each id to retained in a fresh orbit.sales.list without filters (signals:read, limit 100). Check issuer, payment ID, explicit deal, returns, balance_issues, possible_copies and unassigned with the owner. Never use business-wide came_in or add successive reads. Leave gaps open.',
  noRecordedSource:'Deals without a recorded source count in the week they were created, separately from source totals. No source is credited. With includeRetained:true, this row and its weeks show retained.amountCents for their wins. No spend is attributed to these deals, so retained.netCents stays null.',
};

type Input = {from?:string;through?:string;qualifiedStageId?:string};
interface Setting {weeks:Week[];timezone:string;currency:string;stages:{id:string;name:string}[];evidence:Evidence;asOf:string;currentWeek:string}

const dealOnly = ({spendCents:_s,spendEntries:_e,leads:_l,repeatEnquiries:_r,leadsWithoutDeal:_w,netSoFarCents:_n,...rest}:Figures):DealFigures => rest;

function weekOf(weeks:Week[]) {
  return {
    at:(instant:string) => weeks.findLast(week => week.from<=instant)!.start,
    on:(day:string) => weeks.findLast(week => week.start<=day)!.start,
  };
}

/** Rows for one set of evidence, split by a label and by week. */
class Group {
  readonly all:Tally; readonly byWeek = new Map<string,Tally>();
  readonly names = new Map<string,number>(); readonly bases = new Set<SourceBasis>();
  firstSpendOn:string|null = null; firstLeadAt:string|null = null; lastLeadAt:string|null = null;
  constructor(private readonly tally:() => Tally) {this.all = tally();}
  week(start:string) {
    const found = this.byWeek.get(start)??this.tally();
    this.byWeek.set(start,found);return found;
  }
  name(value:string) {this.names.set(value,(this.names.get(value)??0)+1);}
  add(week:string, change:(tally:Tally) => void) {change(this.all);change(this.week(week));}
}

export class SourceResultsReader extends ScopedMutations {
  async results(actor:ActorContext, raw:unknown, now=Date.now()):Promise<SourceResults> {
    const input = parse(readResults,raw), setting = await this.setting(actor,input,now), {evidence,weeks,currency} = setting;
    const payments = input.includeRetained ? {...await retainedByDeal(this.db,setting.asOf),
      inCents:new Intl.NumberFormat('en-US',{style:'currency',currency}).resolvedOptions().maximumFractionDigits===2} : undefined;
    const tally = () => new Tally(currency,setting.stages.length>0,payments), place = weekOf(weeks), totals = tally();
    const groups = new Map<string,Group>(), none = new Group(tally), noneCount = new Map<string,number>();
    const group = (key:string) => {const found = groups.get(key)??new Group(tally);groups.set(key,found);return found;};
    for (const intake of evidence.intakes) this.addIntake(group(intake.key),intake,place.at(intake.at),totals);
    for (const deal of evidence.deals) {
      const week = place.at(deal.at);
      if (deal.key===null) {none.add(week,row => row.deal(deal));noneCount.set(week,(noneCount.get(week)??0)+1);continue;}
      group(deal.key).add(week,row => row.deal(deal));totals.deal(deal);
    }
    for (const spend of evidence.spend) {
      const row = group(spend.key);row.name(spend.source);row.add(place.on(spend.day),part => part.cost(spend));totals.cost(spend);
      if (!row.firstSpendOn || spend.day<row.firstSpendOn) row.firstSpendOn = spend.day;
    }
    const rows = [...groups].map(([,row]) => sourceRow(row)).sort((a,b) => Number(b.spendEntries>0||b.otherSpend.length>0)-Number(a.spendEntries>0||a.otherSpend.length>0)
      || (b.spendCents??0)-(a.spendCents??0) || b.leads-a.leads || (a.source<b.source ? -1 : 1));
    const withoutSpend = rows.filter(row => row.spendEntries===0 && !row.otherSpend.length).length;
    const whole = {
      from:weeks[0]!.start,through:weeks.at(-1)!.end,timezone:setting.timezone,currency,qualifiedStages:setting.stages,
      totals:{...totals.figures(withoutSpend>0),otherSpend:totals.otherSpend(),sourcesWithoutSpend:withoutSpend},
      noRecordedSource:{...dealOnly(none.all.figures()),deals:[...noneCount.values()].reduce((a,b) => a+b,0),
        weeks:byWeek(none).map(([week,row]) => ({week,deals:noneCount.get(week)!,...dealOnly(row.figures())}))},
    };
    // One page must never mix with another reading of the evidence.
    const version = (await payloadHash(JSON.stringify([whole,rows]))).slice(0,24), start = this.offset(input.cursor,version,rows.length), limit = input.limit??25;
    return {...whole,asOf:setting.asOf,currentWeek:setting.currentWeek,sources:rows.slice(start,start+limit),sourceCount:rows.length,
      next:start+limit<rows.length ? `${start+limit}.${version}` : null,meaning:resultsMeaning};
  }

  /** The deals behind the figures, including the ones whose job cost is still to be recorded. */
  async deals(actor:ActorContext, raw:unknown, now=Date.now()) {
    const input = parse(readDeals,raw), setting = await this.setting(actor,input,now), {evidence,currency,stages,weeks} = setting;
    const key = input.source ? sourceKey(input.source) : null, place = weekOf(weeks), limit = input.limit??50;
    const rows = evidence.deals.filter(deal => (key===null || deal.key===key) && (!input.unattributed || deal.key===null)
      && (!input.state || deal.state===input.state) && (!input.missingJobCost || deal.state==='won' && deal.jobCostCents===null));
    const start = input.after ? rows.findIndex(deal => deal.id===input.after)+1 : 0;
    if (input.after && !start) throw new AccessError('conflict','That page has moved. Read the deals again from the first page.');
    const page = rows.slice(start,start+limit);
    return {from:weeks[0]!.start,through:weeks.at(-1)!.end,timezone:setting.timezone,currency,asOf:setting.asOf,dealCount:rows.length,
      deals:page.map((deal):SourceDeal => ({id:deal.id,title:deal.title,company:deal.company,source:deal.source,recordedBy:deal.basis,
        week:place.at(deal.at),arrivedAt:deal.at,state:deal.state,closedAt:deal.closedAt,qualified:stages.length ? deal.qualified : null,currency,
        valueCents:deal.valueCents,jobCostCents:deal.jobCostCents,contributionCents:contribution(deal)})),
      next:start+limit<rows.length ? page.at(-1)!.id : null,
      meaning:{source:resultsMeaning.source,unknown:resultsMeaning.unknown}};
  }

  private addIntake(group:Group, intake:Intake, week:string, totals:Tally) {
    group.name(intake.source);group.bases.add(intake.basis);group.add(week,row => row.intake(intake));totals.intake(intake);
    group.firstLeadAt ??= intake.at;group.lastLeadAt = intake.at;
  }

  private async setting(actor:ActorContext, input:Input, now:number):Promise<Setting> {
    const {context} = await admitFullOperator(this,actor), {timezone,currency} = await workspaceMoney(this.db);
    const weeks = reportWeeks(timezone,now,input.from,input.through), first = weeks[0]!, last = weeks.at(-1)!;
    const stages = (await this.db.prepare("SELECT id,name FROM pipeline_stages WHERE CASE WHEN ?1 IS NULL THEN lower(trim(name))='qualified' ELSE id=?1 END ORDER BY id")
      .bind(input.qualifiedStageId??null).all<{id:string;name:string}>()).results;
    check(!input.qualifiedStageId || stages.length,'No stage has that qualifiedStageId. orbit.pipelines.list gives the stage IDs.');
    const fence = this.access.fence(context,'read').map(statement => this.db.prepare(statement.sql).bind(...statement.bindings));
    try {
      const evidence = await readEvidence(this.db,fence,{from:first.from,to:last.to,firstDay:first.start,lastDay:last.end},stages.map(stage => stage.id),currency);
      const [current] = reportWeeks(timezone,now,localDay(now,timezone));
      return {weeks,timezone,currency,stages,evidence,asOf:new Date(now).toISOString(),currentWeek:current!.start};
    } catch (error) {
      if (/CHECK constraint failed/.test(String(error))) throw new AccessError('permission','Authority changed before the read.');
      throw error;
    }
  }

  private offset(cursor:string|undefined, version:string, count:number) {
    if (!cursor) return 0;
    const [offset,read] = cursor.split('.'), start = Number(offset);
    check(/^\d{1,6}$/.test(offset!) && /^[a-f0-9]{24}$/.test(read??''),'Use the next value from the page before.');
    if (read!==version || start>=count) throw new AccessError('conflict','The figures changed since the first page, or the dates differ. Read again from the first page.');
    return start;
  }
}

const contribution = (deal:SourcedDeal) => deal.state==='won' && deal.valueCents!==null && deal.jobCostCents!==null ? deal.valueCents-deal.jobCostCents : null;
const byWeek = (group:Group) => [...group.byWeek].sort(([a],[b]) => a<b ? -1 : 1);

function sourceRow(group:Group):SourceRow {
  const [name,...others] = [...group.names].sort(([a,x],[b,y]) => y-x || (a<b ? -1 : 1)).map(([value]) => value);
  return {source:name!,alsoRecordedAs:others.slice(0,10),recordedBy:[...group.bases].sort(),
    firstSpendOn:group.firstSpendOn,firstLeadAt:group.firstLeadAt,lastLeadAt:group.lastLeadAt,
    ...group.all.figures(),otherSpend:group.all.otherSpend(),
    weeks:byWeek(group).map(([week,row]) => ({week,...row.figures(),otherSpend:row.otherSpend()}))};
}
