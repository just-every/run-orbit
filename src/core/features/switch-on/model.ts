import {z} from 'zod';
import type {OldTool} from './old-tool';
import type {NotedStop} from './stop-notes';
import type {RowAddress} from './send-log';
import {validZone} from './send-times';

const text = (max:number) => z.string().trim().min(1).max(max);
const instant = z.iso.datetime({offset:true}).transform(value=>new Date(value).toISOString());

export const sendLogInput = z.strictObject({
  name:text(160),
  csv:z.string().min(1).max(2_000_000),
  /** The clock the file's times were written on, when they carry no zone. The workspace's own by default. */
  timezone:text(80).refine(validZone,'Use a timezone name such as Australia/Sydney.').optional(),
  dateOrder:z.enum(['day-first','month-first']).optional(),
  /** The time from which the export is complete, if that is earlier than its first send. */
  coveredFrom:instant.optional(),
  /** When the export was taken, if it is complete later than its last send. */
  coveredTo:instant.optional(),
  /** The last day on which the tool this file comes from still sends by itself. */
  sendsUntil:z.iso.date().optional(),
  preview:z.boolean().optional(),
});
export const firstEmailsChoice = z.strictObject({wait:z.boolean()});
export const proposedSend = z.strictObject({
  email:z.email().max(320),
  name:text(200).optional(),
  step:text(80).default('First email'),
  sendAt:instant.optional(),
  subject:text(998),
  body:text(20_000),
  reason:text(1000).optional(),
});
export const proposalInput = z.strictObject({
  proposals:z.array(proposedSend).max(50).default([]),
  summary:text(2000).optional(),
  needs:z.array(text(500)).max(20).optional(),
  replace:z.boolean().optional(),
});
export const planQuery = z.strictObject({emails:z.array(z.email().max(320)).min(1).max(100).optional()});
/** A past period, from its start up to but not including its end. */
export const periodQuery = z.strictObject({from:instant,to:instant}).refine(({from,to})=>from<to,'The period must end after it starts.');
/** Everyone in the plan, the people at these addresses, or everyone written to or planned for in a period. */
export const planScope = planQuery.extend({period:periodQuery.optional()});

/** Who is acting. An agent's name is kept as a label; a person is named only in the audit trail. */
export interface Actor {operatorId:string;agent:string|null}

export type Standing = 'contacted'|'unknown'|'not_in_log';
export interface PlannedSend {
  kind:'proposal'|'draft'|'scheduled'; id:string; name:string|null; step:string; sendAt:string|null;
  subject:string; body:string; reason:string|null; by:string|null; draftId:string|null; needsReview:string|null; savedAt:string;
  /** The send falls after the last thing any loaded log covers. */
  afterLog:boolean;
}
export interface ActualSend {
  source:'log'|'mailbox'|'old_crm'|'by_hand'|'orbit'; id:string; at:string|null; dayOnly:boolean;
  subject:string|null; body:string|null; step:string|null; campaign:string|null; status:string|null; log:string|null;
  /** Recipient label in the file, for the owner's comparison only. */
  name:string|null;
  /** The labels, when the files name different people for this one send. `name` is then null. */
  names?:string[];
  /** A partial report could describe more than one of the other sends. */
  possibleOverlap?:boolean;
}
/** A row of a loaded file that stops this person or could not be read in full, and what it says. */
export interface FileRow {log:string;row:number;stops:boolean;why:string}
/** A row whose dropped column may hold this person's request to stop. A reason to read the original, not a recorded stop. */
export interface StopMark {log:string;row:number;column:string}
export interface PlannedPerson {
  key:string; email:string; name:string|null; company:string|null; contactId:string|null;
  /** A mailbox or a name in a file does not identify who received the mail. */
  identity:'contact'|'mailbox'|'ambiguous';
  standing:Standing; blocked:string|null;
  /** When Orbit recorded the stop, which can be later than when they said it. Null when it holds no date. */
  blockedSince:string|null;
  /** When this person or their company first had a won deal. */
  customerSince:string|null;
  planned:PlannedSend[]; actual:ActualSend[]; replies:string[];
  /** Emails sent outside Orbit. `known` counts what the records show to be separate emails, `possible` what may be one of those once more.
   * `unresolved`: a reported reply, stop or bounce fits more than one of them, and is not counted as an email. */
  sentOutside:{known:number;possible:number;unresolved:boolean};
  /** Where names differ for this mailbox: who was written to, and is named by no planned email. */
  notPlanned:string[];
  /** A loaded file or linked mail reports an answer from this mailbox. It does not say what the answer was. */
  replied:boolean;
  mayAskToStop:StopMark[]; fileRows:FileRow[];
}
export interface LoadedLog {
  id:string; name:string; loadedBy:string|null; loadedAt:string; coveredFrom:string|null; coveredTo:string|null;
  sends:number; people:number; untimed:number; reading:StoredReading;
}
export interface StoredReading {
  /** Older files predate stop and reply recognition. Apart from `mayAskToStop` and `rowAddresses`, which erasure reaches, only counts and file row numbers belong here. */
  stopped?:number; stopRows?:number[]; replied?:number;
  /** Of the rows with stops, those that say only that mail could not be delivered. Absent on files loaded before this was kept. */
  undeliveredRows?:number[];
  /** Rows whose dropped columns may hold a request to stop. Absent on files whose dropped columns were never read. */
  mayAskToStop?:NotedStop[];
  /** Who the rows named here are about, for the owner's page. Absent on files loaded before this was kept. */
  rowAddresses?:RowAddress[];
  rows:number; reports:{kind:string;reason:string;rows:number[]}[]; columns:Record<string,string>;
  guessed:string[]; ignored:string[]; dateOrder:string|null; timezone:string; sendsUntil?:string;
  /** The owner's choice beside the last day: no first emails until the old tool has stopped. */
  firstEmailsWait?:boolean;
}
export interface SwitchOnPlan {
  asOf:string; senderReady:boolean; logs:LoadedLog[]; people:PlannedPerson[];
  counts:{people:number;sends:number;contacted:number;unknown:number;notInLog:number;blocked:number;replied:number;shown:number;logOnly:number};
  coverage:{from:string|null;to:string|null}|null; oldTool:OldTool|null;
  notes:{summary:string|null;needs:string[];by:string|null;at:string}|null;
}
