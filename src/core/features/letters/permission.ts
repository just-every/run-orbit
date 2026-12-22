import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {refuseStopped,refuseUnlinked} from '../agent-door/correspondence';
import {privacyMatcher,suppressionPredicate} from '../records/suppression';

export interface Hold {state:'refused'|'held';reason:string}

/** May this person be written to? The answer is the correspondence check every
 * agent email passes, with the contact's own permission and suppression. */
export async function mayWrite(db:D1Database,contactId:string):Promise<Hold|null> {
  const contact=await db.prepare('SELECT email,contactability FROM contacts WHERE id=?').bind(contactId).first<{email:string|null;contactability:string}>();
  if(!contact?.email)return {state:'held',reason:'This contact has no email address in Orbit.'};
  if(contact.contactability!=='contactable')return {state:'refused',reason:'This contact is set to Do not contact.'};
  const tokens=await (await privacyMatcher(db,[]))(contact.email);
  if(await db.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens)}`).first())return {state:'refused',reason:'This address is suppressed for email.'};
  for(const [state,check] of [['refused',refuseStopped],['held',refuseUnlinked]] as const) {
    try {await check(db,contactId);}
    catch(error) {
      if(!(error instanceof ToolRefusal))throw error;
      return {state,reason:String(error.details.reason)};
    }
  }
  return null;
}
