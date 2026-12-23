/** Queue a stop for the company's mail relay in the same transaction as the stop itself; features/outreach/company-mail.ts passes it on.
 * Nothing is written unless this installation sends through such a relay.
 *
 * An opt-out ends all outreach and every list for that person there and cannot be taken back, so only a person's own stop is queued:
 * their unsubscribe, complaint or refusal, or somebody at the company recording one. Somebody who is only not cleared for mail (no
 * permission given, a bounce) is Do not contact in Orbit and is never queued. Every caller has to say so: the default is to queue nobody.
 * `asked`: somebody said stop just now, and the relay is given that time. `known`: a stop from before, at a time nobody kept: the relay is
 * given it only if it does not have the person, with the time Orbit recorded it. */
export type CompanyStop='asked'|'known';
export function companyStopStatements(db:D1Database,emails:readonly string[],stop:CompanyStop|undefined,at?:string){
 return stop?[db.prepare(companyStopSql).bind(...companyStopBindings(emails,stop,at))]:[];
}
const keys=(emails:readonly string[])=>JSON.stringify([...new Set(emails.map(email=>email.trim().toLowerCase()).filter(Boolean))]);
export const companyStopBindings=(emails:readonly string[],stop:CompanyStop,at=new Date().toISOString())=>{return [at,stop==='asked'?at:null,keys(emails)];};
export const companyStopSql=`INSERT INTO company_mail_stops(email_key,recorded_at,said_at) SELECT value,?,? FROM json_each(?)
 WHERE EXISTS(SELECT 1 FROM company_mail_connection)
 ON CONFLICT(email_key) DO UPDATE SET recorded_at=CASE WHEN excluded.said_at IS NULL THEN recorded_at ELSE excluded.recorded_at END,claimed_until=CASE WHEN excluded.said_at IS NULL THEN claimed_until END,said_at=COALESCE(excluded.said_at,said_at),unreadable=0`;

/** Stops that come with their own time: said elsewhere, or by somebody Orbit has no record of, whose address is kept nowhere else. They wait for a
 * relay that is set up but has not answered yet. `again`: Orbit had the stop before, so the relay is given it only if it does not have the person. */
export function carriedStopStatement(db:D1Database,stops:readonly {email:string;at:string;again?:boolean}[]){
 return db.prepare(`INSERT INTO company_mail_stops(email_key,recorded_at,said_at) SELECT json_extract(value,'$.email'),json_extract(value,'$.at'),CASE WHEN json_extract(value,'$.again') THEN NULL ELSE json_extract(value,'$.at') END FROM json_each(?)
  WHERE true ON CONFLICT(email_key) DO UPDATE SET recorded_at=max(recorded_at,excluded.recorded_at),said_at=CASE WHEN excluded.said_at IS NULL THEN said_at ELSE max(COALESCE(said_at,''),excluded.said_at) END,claimed_until=NULL,unreadable=0`)
  .bind(JSON.stringify(stops));
}

/** A stop follows the person to another address of theirs: a new email on the contact, or a merge. `tokens` are the keyed tokens of `from`. */
export function companyStopFollows(db:D1Database,from:readonly string[],tokens:readonly string[],to:readonly string[]){
 return db.prepare(`INSERT INTO company_mail_stops(email_key,recorded_at,said_at) SELECT value,?1,(SELECT max(said_at) FROM (SELECT said_at FROM company_mail_stops WHERE email_key IN(SELECT value FROM json_each(?3))
   UNION ALL SELECT said_at FROM company_mail_told WHERE person IN(SELECT value FROM json_each(?4)))) FROM json_each(?2)
  WHERE EXISTS(SELECT 1 FROM company_mail_connection) AND (EXISTS(SELECT 1 FROM company_mail_stops WHERE email_key IN(SELECT value FROM json_each(?3)))
   OR EXISTS(SELECT 1 FROM company_mail_told WHERE person IN(SELECT value FROM json_each(?4)))) ON CONFLICT(email_key) DO NOTHING`)
  .bind(new Date().toISOString(),keys(to),keys(from),JSON.stringify(tokens));
}
