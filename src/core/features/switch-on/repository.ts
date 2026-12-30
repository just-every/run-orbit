import {createId} from '../../shared/ids';
import {payloadHash} from '../../platform/source-security';
import {contactEmailKey} from '../records/identity';
import {audit,RecordError} from '../records/shared';
import {inputMailboxes,intakePrivacy} from '../records/intake-privacy';
import {loggedStops} from './logged-stops';
import {firstEmailsChoice,proposalInput,sendLogInput,type Actor,type LoadedLog,type StoredReading} from './model';
import {dayOn,heldUntilSql,lookAgain,readOldTool} from './old-tool';
import {fingerprints,readSendLog,recordedSend,reportsOutcome,SendLogError,type LoggedSend,type RowAddress} from './send-log';
import type {NotedStop} from './stop-notes';
import {logHistory} from './log-history';
import type {z} from 'zod';

const chunk = 250;

export function parsed<T>(schema:z.ZodType<T>, raw:unknown):T {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  throw new RecordError(400,`${issue.path.join('.')||'Request'}: ${issue.message}`);
}

/** Rows of this file whose reply, stop or bounce fits more than one of its sends. They are counted as rows, and prove no email of their own. */
const unresolved = (sends:LoggedSend[], prints:string[]) => logHistory(sends.map((send,index)=>({id:String(index),contact_id:null,email:send.email,name:send.name,at:send.sentAt,day_only:send.dayOnly ? 1 : 0,
  subject:send.subject,body:send.body,step:send.step,campaign:send.campaign,status:send.status,log:'',log_id:'',fingerprint:prints[index]!,zone:null,time_column:null})))
  .reduce((sum,entry)=>sum+(entry.unsettled && entry.rows.some(row=>reportsOutcome(row.status)) ? entry.rows.length : 0),0);

/** Past sends and proposals never authorize mail. Stops also hold back work already prepared. */
export class SwitchOnRepository {
  constructor(private readonly db:D1Database, private readonly now:()=>Date = ()=>new Date()) {}

  async loadLog(raw:unknown, actor:Actor) {
    const input = parsed(sendLogInput,raw), now = this.now(), at = now.toISOString();
    const zone = await this.db.prepare("SELECT timezone FROM workspace_settings WHERE id='workspace'").first<string>('timezone') ?? 'UTC', timezone = input.timezone ?? zone;
    if (input.coveredTo && input.coveredTo>at) throw new RecordError(400,'The export cannot cover time that has not happened yet.');
    if (input.sendsUntil && Date.parse(input.sendsUntil)>now.getTime()+2*366*86_400_000)
      throw new RecordError(400,'sendsUntil can be at most two years ahead. If nobody knows the last day yet, give the day on which you will ask again.');
    const contentHash = await payloadHash(JSON.stringify([input.csv,timezone,input.dateOrder??null,input.coveredTo??null,...(input.sendsUntil || input.coveredFrom ? [input.sendsUntil??null,input.coveredFrom??null] : [])]));
    const known = await this.db.prepare("SELECT id,json_type(reading_json,'$.mayAskToStop') IS NOT NULL AND json_type(reading_json,'$.rowAddresses') IS NOT NULL AS noted FROM outside_send_logs WHERE content_hash=?").bind(contentHash).first<{id:string;noted:number}>();
    // A file whose dropped columns were never read, or whose rows have no address beside them, can be loaded again for that alone.
    const prior = known?.id, addsWarnings = Boolean(known && !known.noted);
    if (prior && !addsWarnings && !input.preview) {
      // The owner's choice is not part of what the file said; the old tool beside this answer tells it.
      const {firstEmailsWait:_,...reading} = (await this.logs()).find(log=>log.id===prior)!.reading;
      return {id:prior,alreadyLoaded:true,...reading};
    }

    // An earlier last day would end what the owner chose, so an agent cannot name one while that holds.
    const held = actor.agent && input.sendsUntil && !prior ? await readOldTool(this.db,now) : null;
    if (held?.firstEmailsHeld && input.sendsUntil!<held.sendsUntil)
      throw new RecordError(400,`${held.firstEmailsHeld} An earlier last day would let them go sooner, which only the owner decides. Ask them to take the choice back under Settings, Mail, Before you switch on, then load this file again. With sendsUntil ${held.sendsUntil} it can be loaded now.`);

    let reading;
    try { reading = readSendLog(input.csv,{timezone,dateOrder:input.dateOrder,now,complete:Boolean(input.coveredTo)}); }
    catch (error) { if (error instanceof SendLogError) throw new RecordError(400,error.message); throw error; }
    const privacy=await intakePrivacy(this.db);
    const labels=[input.name,reading.ignored,reading.guessed,reading.columns];
    const erased=await privacy.matches([...reading.sends.map(send=>send.email),...reading.stopped.keys(),...reading.mayAskToStop.flatMap(({email})=>email ?? []),...reading.rowAddresses.map(({email})=>email),...inputMailboxes(labels),...inputMailboxes(reading.sends)]);
    if(inputMailboxes(labels).some(value=>erased.has(value)))throw new RecordError(409,'Remove erased addresses from the file name and headings before loading.');
    const omitted=(send:LoggedSend)=>erased.has(send.email)||erased.size>0&&inputMailboxes(send).some(value=>erased.has(value));
    const sends = reading.sends.filter(send=>!omitted(send));
    const stops = [...reading.stopped.keys()].filter(email=>!erased.has(email));
    const mayAskToStop = reading.mayAskToStop.filter(({email})=>!email || !erased.has(email));
    const left = new Set(erased.size ? reading.sends.filter(omitted).map(send=>send.row) : []);
    const rowAddresses = reading.rowAddresses.filter(({row,email})=>!erased.has(email) && !left.has(row));
    if (prior && !input.preview) return this.addWarnings(prior,mayAskToStop,rowAddresses,privacy.fence,actor);
    const stopRows = [...new Set(stops.flatMap(email=>reading.stopped.get(email)!))].sort((a,b)=>a-b);
    const reports = [...reading.reports];
    if (erased.size) {
      const rows = [...reading.sends.filter(omitted).map(send=>send.row),...[...erased].flatMap(email=>reading.stopped.get(email) ?? []),...reading.mayAskToStop.flatMap(({email,row})=>email && erased.has(email) ? [row] : [])];
      reports.push({kind:'refused',reason:'this person was erased from Orbit',rows:[...new Set(rows)].sort((a,b)=>a-b)});
    }
    const stored:StoredReading = {rows:reading.rows,reports,columns:reading.columns as Record<string,string>,guessed:reading.guessed,ignored:reading.ignored,mayAskToStop,rowAddresses,dateOrder:reading.dateOrder,timezone,
      stopped:stops.length,stopRows,undeliveredRows:reading.undeliveredRows.filter(row=>stopRows.includes(row)),replied:reading.replied.filter(email=>!erased.has(email)).length,...(input.sendsUntil ? {sendsUntil:input.sendsUntil} : {})};
    const times = sends.flatMap(send=>send.sentAt ? [send.sentAt] : []).sort();
    const coveredFrom = [times[0],input.coveredFrom].filter(Boolean).sort()[0] ?? null, coveredTo = [times.at(-1),input.coveredTo].filter(Boolean).sort().at(-1) ?? null;
    // Two rows can be kept for one send. Count the send once.
    const prints = await fingerprints(sends), distinct = sends.filter((_,index)=>prints[index]===recordedSend(prints[index]!));
    const earlier = prints.length ? await this.db.prepare('SELECT count(DISTINCT fingerprint) AS n FROM outside_sends WHERE fingerprint IN(SELECT value FROM json_each(?))').bind(JSON.stringify(prints.map(recordedSend))).first<number>('n') : 0;
    const result = {
      ...stored,sends:distinct.length,people:new Set(sends.map(send=>send.email)).size,untimed:distinct.filter(send=>!send.sentAt).length,
      inEarlierLogs:earlier ?? 0,unresolved:unresolved(sends,prints),coveredFrom,coveredTo,
    };
    if (input.preview) return {preview:true,alreadyLoaded:Boolean(prior),...(addsWarnings ? {addsWarnings} : {}),...result,sample:distinct.slice(0,5).map(({row,email,sentAt,dayOnly,subject})=>({row,email,sentAt,dayOnly,subject}))};
    if (!sends.length && !stops.length && reading.rows) throw new RecordError(400,`No sends could be read from this file. ${reports.map(item=>`${item.rows.length} row${item.rows.length===1 ? '' : 's'}: ${item.reason}`).join('; ')}. Nothing was loaded.`);

    const id = createId(now.getTime());
    await this.db.batch([
      privacy.fence,
      // While the owner's choice holds, it goes along with the last day that a new file names.
      this.db.prepare(`INSERT INTO outside_send_logs(id,name,content_hash,loaded_by,loaded_at,covered_from,covered_to,reading_json) VALUES(?1,?2,?3,?4,?5,?6,?7,
        CASE WHEN json_extract(?8,'$.sendsUntil') IS NOT NULL AND ${heldUntilSql}>=?9 THEN json_set(?8,'$.firstEmailsWait',json('true')) ELSE ?8 END)`)
        .bind(id,input.name,contentHash,actor.agent,at,coveredFrom,coveredTo,JSON.stringify(stored),dayOn(now,zone)),
      ...(input.sendsUntil ? lookAgain(this.db,at) : []),
      ...await loggedStops(this.db,stops,reading.undelivered,at),
      ...this.insertSends(id,sends,prints),
      audit(this.db,actor.operatorId,'switch_on.log_loaded','outside_send_log',id,{sends:distinct.length,rows:reading.rows,stopped:stops.length}),
    ]);
    return {id,...result};
  }

  /** The same file again. Its sends, its stops and everything else it was read as stay as they were. */
  private async addWarnings(id:string, mayAskToStop:NotedStop[], rowAddresses:RowAddress[], fence:D1PreparedStatement, actor:Actor) {
    await this.db.batch([fence,
      this.db.prepare("UPDATE outside_send_logs SET reading_json=json_insert(reading_json,'$.mayAskToStop',json(?),'$.rowAddresses',json(?)) WHERE id=?").bind(JSON.stringify(mayAskToStop),JSON.stringify(rowAddresses),id),
      audit(this.db,actor.operatorId,'switch_on.log_warnings_added','outside_send_log',id,{rows:new Set(mayAskToStop.map(({row})=>row)).size}),
    ]);
    const {firstEmailsWait:_,...reading} = (await this.logs()).find(log=>log.id===id)!.reading;
    return {id,alreadyLoaded:true,addsWarnings:true,...reading};
  }

  private insertSends(log:string, sends:LoggedSend[], prints:string[]) {
    const statements:D1PreparedStatement[] = [];
    let rows:unknown[] = [], size = 0;
    const flush = () => {
      if (!rows.length) return;
      statements.push(this.db.prepare(`INSERT INTO outside_sends(id,log_id,row_number,email_key,name,sent_at,day_only,subject,body,step,campaign,status,fingerprint,contact_id)
        SELECT json_extract(value,'$[0]'),?,json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),
          json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]'),json_extract(value,'$[9]'),json_extract(value,'$[10]'),json_extract(value,'$[11]'),
          (SELECT known.contact_id FROM outside_sends known WHERE known.email_key=json_extract(value,'$[2]') AND known.contact_id IS NOT NULL LIMIT 1)
        FROM json_each(?)`).bind(log,JSON.stringify(rows)));
      rows = []; size = 0;
    };
    sends.forEach((send,index)=>{
      rows.push([createId(),send.row,send.email,send.name,send.sentAt,send.dayOnly ? 1 : 0,send.subject,send.body,send.step,send.campaign,send.status,prints[index]]);
      size += (send.body?.length ?? 0)+(send.subject?.length ?? 0);
      if (rows.length>=chunk || size>250_000) flush();
    });
    flush();
    return statements;
  }

  async logs():Promise<LoadedLog[]> {
    return (await this.db.prepare(`SELECT l.id,l.name,l.loaded_by,l.loaded_at,l.covered_from,l.covered_to,l.reading_json,
        count(s.id) FILTER(WHERE instr(s.fingerprint,'~')=0) AS sends,count(DISTINCT s.email_key) AS people,count(s.id) FILTER(WHERE instr(s.fingerprint,'~')=0 AND s.sent_at IS NULL) AS untimed
      FROM outside_send_logs l LEFT JOIN outside_sends s ON s.log_id=l.id GROUP BY l.id ORDER BY l.loaded_at DESC,l.id DESC`)
      .all<{id:string;name:string;loaded_by:string|null;loaded_at:string;covered_from:string|null;covered_to:string|null;reading_json:string;sends:number;people:number;untimed:number}>()).results
      .map(row=>({id:row.id,name:row.name,loadedBy:row.loaded_by,loadedAt:row.loaded_at,coveredFrom:row.covered_from,coveredTo:row.covered_to,
        sends:row.sends,people:row.people,untimed:row.untimed,reading:JSON.parse(row.reading_json) as StoredReading}));
  }

  /** Removing a log forgets only that file. A send another log also holds stays known. */
  async removeLog(id:string, actor:Actor) {
    if (!await this.db.prepare('SELECT 1 FROM outside_send_logs WHERE id=?').bind(id).first()) throw new RecordError(404,'That log is no longer loaded.');
    await this.db.batch([
      this.db.prepare('DELETE FROM outside_send_logs WHERE id=?').bind(id),
      ...lookAgain(this.db,this.now().toISOString()),
      audit(this.db,actor.operatorId,'switch_on.log_removed','outside_send_log',id),
    ]);
    return {id,removed:true};
  }

  /** The owner's choice beside the old tool's last day. No agent tool leads here. */
  async holdFirstEmails(raw:unknown, actor:Actor) {
    const {wait} = parsed(firstEmailsChoice,raw), now = this.now(), at = now.toISOString(), tool = await readOldTool(this.db,now);
    if (wait && !(tool && at<tool.stoppedFrom)) throw new RecordError(409,'No last day of an old tool that still sends is known, so there is nothing to wait for.');
    await this.db.batch([
      this.db.prepare(`UPDATE outside_send_logs SET reading_json=${wait ? "json_set(reading_json,'$.firstEmailsWait',json('true'))" : "json_remove(reading_json,'$.firstEmailsWait')"}
        WHERE json_extract(reading_json,'$.sendsUntil') IS NOT NULL`),
      ...lookAgain(this.db,at,!wait),
      audit(this.db,actor.operatorId,'switch_on.first_emails_wait','outside_send_log','old-tool',{wait}),
    ]);
    return {wait};
  }

  /** The last eligible proposal for an address and step replaces the earlier version. */
  async propose(raw:unknown, actor:Actor) {
    const input = parsed(proposalInput,raw), at = this.now().toISOString();
    if (!input.proposals.length && !input.replace && !input.summary && !input.needs) throw new RecordError(400,'Give at least one proposed send, a summary or what you need from the owner.');
    const rows = input.proposals.map((item,index)=>({...item,index,email:contactEmailKey(item.email)!}));
    const privacy=await intakePrivacy(this.db),erased=await privacy.matches([...rows.map(row=>row.email),...inputMailboxes(input)]);
    if(inputMailboxes([input.summary,input.needs]).some(value=>erased.has(value)))throw new RecordError(409,'Remove erased addresses from the proposal notes.');
    const refused:{index:number;reason:string}[]=[];
    const eligible=rows.filter(row=>{
      if(!erased.has(row.email)&&!inputMailboxes(row).some(value=>erased.has(value)))return true;
      refused.push({index:row.index,reason:'Left out after erasure.'});
      return false;
    });
    // Use original input positions, even across refusals. Point every displaced row at the final winner.
    const superseded:{index:number;byIndex:number}[] = [];
    const kept = eligible.filter(row=>{
      const last = eligible.findLast(other=>other.email===row.email && other.step===row.step)!;
      if (last===row) return true;
      superseded.push({index:row.index,byIndex:last.index});
      return false;
    });
    await this.db.batch([
      privacy.fence,
      ...(input.replace ? [this.db.prepare('DELETE FROM send_proposals')] : []),
      ...kept.map(row=>this.db.prepare(`INSERT INTO send_proposals(id,email_key,name,step,send_at,subject,body,reason,proposed_by,proposed_at) VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(email_key,step) DO UPDATE SET id=excluded.id,name=excluded.name,send_at=excluded.send_at,subject=excluded.subject,body=excluded.body,
          reason=excluded.reason,proposed_by=excluded.proposed_by,proposed_at=excluded.proposed_at`)
        .bind(createId(),row.email,row.name??null,row.step,row.sendAt??null,row.subject,row.body,row.reason??null,actor.agent,at)),
      ...(input.summary!==undefined || input.needs || input.replace ? [this.db.prepare(`INSERT INTO send_proposal_notes(singleton,summary,needs_json,noted_by,noted_at) VALUES(1,?1,COALESCE(?2,'[]'),?3,?4)
        ON CONFLICT(singleton) DO UPDATE SET summary=${input.replace ? '?1' : 'COALESCE(?1,summary)'},needs_json=${input.replace ? "COALESCE(?2,'[]')" : 'COALESCE(?2,needs_json)'},noted_by=?3,noted_at=?4`)
        .bind(input.summary??null,input.needs ? JSON.stringify(input.needs) : null,actor.agent,at)] : []),
      audit(this.db,actor.operatorId,'switch_on.proposed','send_proposal','plan',{proposals:kept.length,superseded:superseded.length,replaced:Boolean(input.replace)}),
    ]);
    return {saved:kept.map(row=>row.email),refused,superseded};
  }
}
