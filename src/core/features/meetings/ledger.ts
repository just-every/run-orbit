import {z} from 'zod';
import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {AgentAccess,agentDatabase} from '../agent-door/native-access';
import {attendanceCorrection} from '../ingestion/attendance-correction';
import type {SignalTarget} from '../ingestion/linking-repository';
import {IngestionRepository} from '../ingestion/repository';
import {meetingSourceId} from '../ingestion/source-authority';
import {contactEmailKey} from '../records/identity';
import {reconcileBookingQueue} from './queue';

const statuses=['booked','rescheduled','cancelled','completed','no_show'] as const;
const text=(max:number)=>z.string().trim().min(1).max(max);
const instant=z.iso.datetime({offset:true});
export const meetingInput=z.strictObject({
  opportunity_id:text(200).describe('The deal the meeting is about.'),
  source:text(100).describe('The booking tool’s name. Use the same name every time.'),
  event_id:text(200).describe('That tool’s id for this one change, so a repeat is saved once.'),
  booking_id:text(200).describe('That tool’s id for the booking, the same through every move.'),
  status:z.enum(statuses).describe('booked, rescheduled to starts_at, cancelled, completed when the person came, no_show when they did not.'),
  occurred_at:instant.describe('When that tool says this change was made, not when the meeting is.'),
  starts_at:instant.describe('When the meeting starts after this change. For a cancelled one, when it would have started.'),
  title:text(200),
  invitee_email:z.email().max(320).describe('The address the meeting was booked with. It must be a contact on this deal; it is checked and not stored with the record.'),
});
type Meeting=Omit<z.infer<typeof meetingInput>,'opportunity_id'|'invitee_email'>;
interface Row {id:string;source_event_id:string;type:string;received_at:string;payload_json:string;opportunity_id:string|null}

const said={booked:'booked',rescheduled:'moved',cancelled:'cancelled',completed:'held',no_show:'missed by the customer'};
const marks:readonly string[]=['completed','no_show'];
const facts=(row:Row)=>JSON.parse(row.payload_json).meeting as Meeting;
const refuse=(message:string,field:string,next:string)=>new ToolRefusal('invalid_arguments',message,{field,next});

function read(raw:unknown) {
  const parsed=meetingInput.safeParse(Object.fromEntries(Object.entries(raw as object).filter(([key])=>key in meetingInput.shape)));
  if(!parsed.success)throw new ToolRefusal('invalid_arguments',parsed.error.issues[0]!.message,{field:parsed.error.issues[0]!.path.join('.')});
  const {occurred_at,starts_at,...rest}=parsed.data;
  return {...rest,occurred_at:new Date(occurred_at).toISOString(),starts_at:new Date(starts_at).toISOString()};
}

/** What a booking tool says about one meeting, kept as evidence on the deal the agent names.
 * A booking stops the person's scheduled follow-ups, as one from a connected booking source does. */
export async function recordMeeting(bindings:PlatformBindings,ctx:ToolContext,raw:unknown) {
  const {opportunity_id:dealId,invitee_email:invitee,...meeting}=read(raw),db=bindings.DB,at=new Date(ctx.now()).toISOString();
  if(meeting.occurred_at>at)throw refuse('occurred_at is in the future. Nothing was saved.','occurred_at','Resend with the time the booking tool gives for the change. starts_at holds the time of the meeting.');
  const tool=meeting.source.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),key=async(kind:string,id:string)=>`${kind}:${(await payloadHash(`${tool}|${id}`)).slice(0,32)}`;
  const booking=await key('booking',meeting.booking_id),eventId=`${booking}:${await key('event',meeting.event_id)}`;
  const answer=(row:Row,recorded:boolean)=>({recorded,signal_id:row.id,recorded_at:row.received_at,meeting:facts(row)});
  const sameBooking='s.source_id=? AND substr(s.source_event_id,1,?)=?';
  const bookingArgs=[meetingSourceId,booking.length+1,booking+':'];
  const saved=async()=>(await db.prepare(`SELECT s.id,s.source_event_id,s.type,s.received_at,s.payload_json,l.record_id AS opportunity_id FROM signals s
    LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' WHERE ${sameBooking}`)
    .bind(...bookingArgs).all<Row>()).results;
  const prior=(rows:Row[])=>{
    const elsewhere=rows.find(row=>row.opportunity_id&&row.opportunity_id!==dealId);
    if(elsewhere)throw refuse(`This booking is already recorded on another deal (${elsewhere.opportunity_id}). Nothing was saved.`,'opportunity_id',
      'Resend with that deal’s id. If the first record was on the wrong deal, tell the person you work for.');
    const row=rows.find(one=>one.source_event_id===eventId);
    if(!row)return null;
    const before=facts(row),different=(['status','occurred_at','starts_at'] as const).filter(name=>before[name]!==meeting[name]);
    if(different.length)throw refuse(`This change is already recorded with ${different.map(name=>`${name} ${before[name]}`).join(', ')}. The saved record was kept.`,different[0]!,
      'Read the change again in the booking tool. A later change has its own event_id.');
    return row;
  };
  const rows=await saved(),known=prior(rows);
  if(known)return answer(known,false);

  const address=contactEmailKey(invitee);
  const contact=await db.prepare(`SELECT c.id FROM contacts c JOIN opportunity_contacts oc ON oc.contact_id=c.id WHERE oc.opportunity_id=?
    AND c.id IN(SELECT id FROM contacts WHERE email_key=? UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?)`).bind(dealId,address,address).first<{id:string}>();
  if(!contact)throw refuse('That person is not a contact on this deal. Nothing was saved.','invitee_email',
    'Check you have the right deal: orbit.records.list with the person’s address finds the contact. If the deal is right and the person is new to it, create the contact if needed, set the deal’s contact_ids with orbit.records.update (keep the ones already there), then resend with a new idempotency_key.');

  const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),guarded=agentDatabase(db,access,actor,ctx),id=createId(Date.parse(at));
  const type=`meeting.${meeting.status}`,subject=`Meeting ${said[meeting.status]}: ${meeting.title}`,basis='Person is a contact on this deal';
  const payload=JSON.stringify({meeting,data:{start:meeting.starts_at}}),targets:SignalTarget[]=[{type:'opportunity',id:dealId,basis},{type:'contact',id:contact.id,basis}];
  const event={eventId,type,subject,occurredAt:meeting.occurred_at,record:{type:'opportunity' as const,id:dealId}};
  // Keep an older cancellation as evidence without undoing a newer change to this booking.
  const isLateCancellation=(changes:Row[])=>meeting.status==='cancelled'&&changes.some(row=>facts(row).occurred_at>meeting.occurred_at);
  // The booking tool changed its mind about who came to the same meeting: the earlier mark no longer counts.
  const mark=marks.includes(meeting.status)?rows.find(row=>marks.some(one=>row.type===`meeting.${one}`)&&facts(row).starts_at===meeting.starts_at):undefined;
  const write=async(late:boolean):Promise<ReturnType<typeof answer>>=>{
    try {
      await guarded.batch([
        // A newer move can commit between saved() and this batch. In that case
        // retry as history only, before cancellation attention clears a dated plan.
        ...(meeting.status==='cancelled'&&!late?[guarded.prepare(`INSERT INTO runtime_controls(name,value)
          SELECT 'meeting_order',NULL WHERE EXISTS(SELECT 1 FROM signals s WHERE ${sameBooking} AND s.occurred_at>?)`)
          .bind(...bookingArgs,meeting.occurred_at)]:[]),
        guarded.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Meetings','meeting_record',1,?,?)").bind(meetingSourceId,at,at),
        // The agent reports what it read in the booking tool; Orbit did not observe it.
        guarded.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id,meetingSourceId,eventId,type,subject,meeting.occurred_at,at,await payloadHash(payload),'inferred',basis,at,payload),
        guarded.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,meetingSourceId),
        ...mark?await attendanceCorrection(guarded,meetingSourceId,{...event,corrects:mark.source_event_id},at):[],
        ...await new IngestionRepository(guarded).linkStatements(id,event,targets,ctx.person.id,at,'operator',meeting.source,late?{lateCancellation:true}:undefined),
        ...(meeting.status==='rescheduled'||meeting.status==='booked'?[reconcileBookingQueue(guarded,dealId,id,at)]:[]),
      ]);
    } catch(error) {
      // Another call saved the same change first.
      const current=await saved(),first=prior(current);
      if(first)return answer(first,false);
      if(!late&&isLateCancellation(current))return write(true);
      throw error;
    }
    return {recorded:true,signal_id:id,recorded_at:at,meeting};
  };
  return write(isLateCancellation(rows));
}
