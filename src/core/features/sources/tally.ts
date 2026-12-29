import type {retainedByDeal} from '../ingestion/sales-view';
import type {Intake,SourcedDeal,Spend} from './evidence';

type Payments = Awaited<ReturnType<typeof retainedByDeal>>&{inCents:boolean};
export interface Retained {
  amountCents:number|null; netCents:number|null;
  missingReceipt:number; needsReview:number; incompatibleCurrency:number; more:boolean;
}

/** What one row reports. Null means unknown. It is never a zero. */
export interface Figures {
  currency:string;
  spendCents:number|null; spendEntries:number;
  leads:number; repeatEnquiries:number; leadsWithoutDeal:number;
  qualified:number|null; won:number; lost:number; open:number;
  openValueCents:number|null; openWithoutValue:number;
  wonValueCents:number|null; wonWithoutValue:number;
  jobCostCents:number|null; wonWithoutJobCost:number;
  contributionCents:number|null; contributionDeals:number;
  otherDealCostCents:number|null;
  netSoFarCents:number|null; retained?:Retained;
}
export interface CurrencySpend {currency:string;spendCents:number;spendEntries:number}

/** Adds up the evidence for one row: a source, one of its weeks, or a total. */
export class Tally {
  private leads = 0; private repeats = 0; private leadsWithoutDeal = 0;
  private qualified = 0; private won = 0; private lost = 0; private open = 0;
  private openValue = 0; private openWithoutValue = 0; private wonValue = 0; private wonWithoutValue = 0;
  private jobCost = 0; private wonWithoutJobCost = 0; private contribution = 0; private contributionDeals = 0;
  private otherDealCost:number|null = null;
  private readonly spend = new Map<string,{cents:number;entries:number}>();
  private kept = 0; private missingReceipt = 0; private needsReview = 0; private incompatibleCurrency = 0;
  constructor(private readonly currency:string, private readonly tracksQualified:boolean, private readonly payments?:Payments) {}

  /** The sales view has already assigned, deduplicated and netted the receipts.
   * Never count a partial balance, or interpret another minor unit as cents. */
  private payment(id:string) {
    if (!this.payments || this.payments.more) return;
    const deal = this.payments.deals.get(id);
    const balance = deal?.retained[0];
    if (deal?.review || balance?.amount_minor===null) {this.needsReview++;return;}
    if (!deal || !balance) {this.missingReceipt++;return;}
    if (deal.retained.length!==1 || balance.currency!==this.currency || !this.payments.inCents) {this.incompatibleCurrency++;return;}
    this.kept += balance.amount_minor;
  }

  intake(intake:Intake) {
    if (intake.repeat) { this.repeats++; return; }
    this.leads++;
    if (!intake.hasDeal) this.leadsWithoutDeal++;
  }
  deal(deal:SourcedDeal) {
    if (deal.qualified) this.qualified++;
    this[deal.state]++;
    if (deal.state!=='won' && deal.jobCostCents!==null) this.otherDealCost = (this.otherDealCost??0)+deal.jobCostCents;
    if (deal.state==='open') {
      if (deal.valueCents===null) this.openWithoutValue++; else this.openValue += deal.valueCents;
    }
    if (deal.state!=='won') return;
    this.payment(deal.id);
    if (deal.valueCents===null) this.wonWithoutValue++; else this.wonValue += deal.valueCents;
    if (deal.jobCostCents===null) this.wonWithoutJobCost++; else this.jobCost += deal.jobCostCents;
    if (deal.valueCents===null || deal.jobCostCents===null) return;
    this.contribution += deal.valueCents-deal.jobCostCents;
    this.contributionDeals++;
  }
  cost(spend:Spend) {
    const sum = this.spend.get(spend.currency)??{cents:0,entries:0};
    this.spend.set(spend.currency,{cents:sum.cents+spend.cents,entries:sum.entries+1});
  }

  figures(missingSpend=false):Figures {
    const own = this.spend.get(this.currency), {won} = this, some = (known:number, sum:number) => won>0 && known===0 ? null : sum;
    const spendKnown = !missingSpend && own && this.spend.size===1;
    const netSoFarCents = spendKnown && this.contributionDeals===won ? this.contribution-(this.otherDealCost??0)-own.cents : null;
    const {missingReceipt,needsReview,incompatibleCurrency} = this, more = this.payments?.more??false;
    const amountCents = won && !more && !missingReceipt && !needsReview && !incompatibleCurrency ? this.kept : null;
    const netCents = spendKnown && this.wonWithoutJobCost===0 && amountCents!==null
      ? amountCents-this.jobCost-(this.otherDealCost??0)-own.cents : null;
    return {
      currency:this.currency,spendCents:own?.cents??null,spendEntries:own?.entries??0,
      leads:this.leads,repeatEnquiries:this.repeats,leadsWithoutDeal:this.leadsWithoutDeal,
      qualified:this.tracksQualified ? this.qualified : null,won,lost:this.lost,open:this.open,
      openValueCents:this.open>0 && this.openWithoutValue===this.open ? null : this.openValue,openWithoutValue:this.openWithoutValue,
      wonValueCents:some(won-this.wonWithoutValue,this.wonValue),wonWithoutValue:this.wonWithoutValue,
      jobCostCents:some(won-this.wonWithoutJobCost,this.jobCost),wonWithoutJobCost:this.wonWithoutJobCost,
      contributionCents:some(this.contributionDeals,this.contribution),contributionDeals:this.contributionDeals,
      otherDealCostCents:this.otherDealCost,
      netSoFarCents,
      ...(this.payments ? {retained:{amountCents,netCents,missingReceipt,needsReview,incompatibleCurrency,more}} : {}),
    };
  }
  /** Spend in any other currency stands in its own row and is never converted or added. */
  otherSpend():CurrencySpend[] {
    return [...this.spend].filter(([currency]) => currency!==this.currency).sort(([a],[b]) => a.localeCompare(b))
      .map(([currency,sum]) => ({currency,spendCents:sum.cents,spendEntries:sum.entries}));
  }
}
