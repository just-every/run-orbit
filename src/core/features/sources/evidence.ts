import {leadSignalType} from '../prospecting/leads/supply';
import {leadSupplySourceId,websiteEnquiryBasis} from '../ingestion/source-authority';
import {noDealYet} from '../opportunities/no-deal-yet';
import {customerSignalSql} from '../signals/test-events';
import {currentCosts,sourceKey,sourceLabel} from './model';

/** How the source was recorded: named by whoever added the lead, carried by a tag
 * on the enquiry, or only the form or website tool the enquiry came through. */
export type SourceBasis = 'lead' | 'form_tag' | 'form';

const isWebsite = `s.linking_basis='${websiteEnquiryBasis}'`;
const isIntake = `((s.source_id='${leadSupplySourceId}' AND s.type='${leadSignalType}')
  OR ((s.source_id LIKE 'form:%' OR ${isWebsite}) AND s.type='form.submitted')) AND ${customerSignalSql('s')}`;

// A form names its source through a field called lead_source or utm_source, or a
// hidden field its reviewed definition fills from utm_source in the page address.
const formTag = `NULLIF(trim(COALESCE(json_extract(s.payload_json,'$.values.lead_source'),json_extract(s.payload_json,'$.values.utm_source'),
  (SELECT json_extract(s.payload_json,'$.values."'||json_extract(field.value,'$.id')||'"')
    FROM publication_operations p JOIN content_revisions f ON f.id=p.form_id AND f.revision=p.form_revision AND f.kind='form'
    JOIN json_each(f.body_json,'$.form.fields') field
    WHERE p.id=json_extract(s.payload_json,'$.operationId') AND json_extract(field.value,'$.hidden.parameter')='utm_source' LIMIT 1))),'')`;

// Another website tool names the source itself. Its enquiry's subject can hold a person's name, so the tool's own name stands in.
const named = `SELECT s.id,s.received_at,s.type,CASE WHEN ${isWebsite} THEN (SELECT name FROM signal_sources WHERE id=s.source_id) ELSE s.subject END AS subject,
  CASE WHEN ${isWebsite} THEN NULLIF(trim(json_extract(s.payload_json,'$.data.source')),'') WHEN s.type='form.submitted' THEN ${formTag}
  ELSE COALESCE(json_extract(s.payload_json,'$.source.name'),'(unnamed)') END AS tag FROM signals s WHERE ${isIntake}`;
const nameColumns = `COALESCE(tag,subject) AS name,CASE WHEN type<>'form.submitted' THEN 'lead' WHEN tag IS NOT NULL THEN 'form_tag' ELSE 'form' END AS basis`;

// Only the intake that created a deal is evidence of where the deal came from. A later
// enquiry also links to the person's existing deals, and is never credited with them.
const createdDeal = "l.record_type='opportunity' AND l.linking_basis IN('Added from lead source','Created from this enquiry')";

const intakeSql = `WITH intake AS (${named} AND s.received_at<?2)
SELECT id,received_at,${nameColumns},COALESCE(
  (SELECT min(l.record_id) FROM signal_links l JOIN contacts c ON c.id=l.record_id WHERE l.signal_id=intake.id AND l.record_type='contact'),
  (SELECT min(l.record_id) FROM signal_links l WHERE l.signal_id=intake.id AND l.record_type='company'),id) AS person,
  received_at>=?1 AS in_window,
  EXISTS(SELECT 1 FROM signal_links l JOIN opportunities o ON o.id=l.record_id WHERE l.signal_id=intake.id AND ${createdDeal} AND NOT ${noDealYet()}) AS has_deal
FROM intake ORDER BY received_at,id`;

const dealSql = `WITH deals AS (
  SELECT o.*,(SELECT s.id FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE l.record_id=o.id AND ${createdDeal} AND ${isIntake}
    ORDER BY s.received_at,s.id LIMIT 1) AS intake_id FROM opportunities o),
arrived AS (SELECT deals.*,COALESCE((SELECT received_at FROM signals WHERE id=deals.intake_id),deals.created_at) AS arrived_at FROM deals)
SELECT a.id,a.title,a.lifecycle,a.value_cents,a.closed_at,a.intake_id,a.arrived_at,
  (SELECT name FROM companies WHERE id=a.company_id) AS company,
  a.stage_id IN(SELECT value FROM json_each(?3)) OR EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
    WHERE r.record_type='opportunity' AND r.record_id=a.id AND t.kind='stage.changed'
      AND (json_extract(t.payload_json,'$.current') IN(SELECT value FROM json_each(?3))
        OR json_extract(t.payload_json,'$.previous') IN(SELECT value FROM json_each(?3)))) AS qualified
FROM arrived a WHERE a.arrived_at>=?1 AND a.arrived_at<?2 AND NOT ${noDealYet('a')} ORDER BY a.arrived_at DESC,a.id DESC`;

const spendSql = `SELECT source,source_key,incurred_on,amount_cents,currency FROM (${currentCosts})
  WHERE kind='spend' AND removed=0 AND incurred_on>=? AND incurred_on<=?`;
const jobSql = `SELECT opportunity_id,currency,sum(amount_cents) AS cents FROM (${currentCosts})
  WHERE kind='job' AND removed=0 GROUP BY opportunity_id,currency`;

interface IntakeRow {id:string;received_at:string;name:string|null;basis:SourceBasis;person:string;in_window:number;has_deal:number}
interface DealRow {id:string;title:string;lifecycle:'open'|'won'|'lost';value_cents:number;closed_at:string|null;intake_id:string|null;arrived_at:string;company:string|null;qualified:number}
interface SpendRow {source:string;source_key:string;incurred_on:string;amount_cents:number;currency:string}
interface JobRow {opportunity_id:string;currency:string;cents:number}

export interface Intake {id:string;at:string;source:string;key:string;basis:SourceBasis;repeat:boolean;hasDeal:boolean}
export interface SourcedDeal {id:string;title:string;company:string|null;state:'open'|'won'|'lost';closedAt:string|null;
  /** A deal value of zero is Orbit's default for "nobody entered one". */
  valueCents:number|null;qualified:boolean;at:string;source:string|null;key:string|null;basis:SourceBasis|null;jobCostCents:number|null}
export interface Spend {source:string;key:string;day:string;cents:number;currency:string}
export interface Evidence {intakes:Intake[];deals:SourcedDeal[];spend:Spend[]}

/** Everything the comparison needs, read at one instant with the caller's authority. */
export async function readEvidence(db:D1Database, fence:D1PreparedStatement[],
  window:{from:string;to:string;firstDay:string;lastDay:string}, stages:string[], currency:string):Promise<Evidence> {
  const [intakes,deals,spend,jobs] = (await db.batch<unknown>([...fence,
    db.prepare(intakeSql).bind(window.from,window.to),
    db.prepare(dealSql).bind(window.from,window.to,JSON.stringify(stages)),
    db.prepare(spendSql).bind(window.firstDay,window.lastDay),
    db.prepare(jobSql),
  ])).slice(-4).map(result => result.results) as [IntakeRow[],DealRow[],SpendRow[],JobRow[]];
  const labels = new Map<string,string>(), seen = new Set<string>(), bySignal = new Map<string,Intake>(), inWindow:Intake[] = [];
  for (const row of intakes) {
    const raw = row.name??'';
    if (!labels.has(raw)) labels.set(raw,await sourceLabel(raw));
    const source = labels.get(raw)!, key = sourceKey(source), person = key+'\n'+row.person;
    const intake = {id:row.id,at:row.received_at,source,key,basis:row.basis,repeat:seen.has(person),hasDeal:row.has_deal===1};
    seen.add(person);bySignal.set(row.id,intake);
    if (row.in_window) inWindow.push(intake);
  }
  // Deal values are held in the workspace currency, so only a job cost in it can be taken off them.
  const jobCost = new Map(jobs.filter(row => row.currency===currency).map(row => [row.opportunity_id,row.cents]));
  return {
    intakes:inWindow,
    deals:deals.map(row => {
      const intake = row.intake_id ? bySignal.get(row.intake_id) : undefined;
      return {id:row.id,title:row.title,company:row.company,state:row.lifecycle,closedAt:row.closed_at,valueCents:row.value_cents||null,
        qualified:row.qualified===1,at:row.arrived_at,source:intake?.source??null,key:intake?.key??null,basis:intake?.basis??null,
        jobCostCents:jobCost.get(row.id)??null};
    }),
    spend:spend.map(row => ({source:row.source,key:row.source_key,day:row.incurred_on,cents:row.amount_cents,currency:row.currency})),
  };
}

/** Source names any lead or enquiry has ever carried, most used first. */
export async function recordedSources(db:D1Database) {
  const rows = (await db.prepare(`WITH intake AS (${named}) SELECT name,count(*) AS n FROM (SELECT ${nameColumns} FROM intake)
    GROUP BY name ORDER BY n DESC,name`).all<{name:string|null}>()).results;
  return [...new Set(await Promise.all(rows.map(row => sourceLabel(row.name))))];
}
