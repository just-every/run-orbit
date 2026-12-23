import type {ResourceDefinition} from '../../../base/modules/agent-door/index.ts';
import {messageMailDatabase} from '../outreach/record-mail-storage';
import {approvedWaits,shownState} from '../outreach/approved-wait';
import {companyMailState} from '../outreach/company-mail';
import {relayReceipt} from '../outreach/company-mail-sends';
import {fullSeller} from './evidence';
import {standard} from './records';
import type {PlatformBindings} from '../../platform/assets';

export function outreachResource(bindings:PlatformBindings):ResourceDefinition {
  return {uriTemplate:'orbit://outreach/{id}',name:'Native delivery receipt',scope:'drafts:read',classes:['standard'],classify:standard,
    async read(uri,ctx) {
      try {await fullSeller(bindings,ctx);const id=/^orbit:\/\/outreach\/([^/?#]+)$/.exec(uri)?.[1];if(!id)return null;
        // How the company's own mail stands, read by the agent that sells with it.
        if(id==='company-mail'){const state=await companyMailState(bindings.DB,bindings.MAIL_REPLY_TO);return state?{json:state}:null;}
        const db=await messageMailDatabase(bindings.DB,id);
        // Receipt metadata never substitutes for an authorized saved-content read.
        const message=await db.prepare('SELECT id,opportunity_id,contact_id,draft_id,revision,recipient_email,'+shownState('outbound_messages')+' AS state,provider_message_id,created_at,approved_at,scheduled_at,CASE WHEN '+approvedWaits('outbound_messages')+' THEN next_attempt_at END AS leaves_at,failure,first_attempt_at,updated_at FROM outbound_messages WHERE id=?').bind(id).first();
        const relay=message&&await relayReceipt(db,id);
        return message?{json:relay?{...message,mail_relay:relay}:message,untrusted:true}:null;
      }catch{return null;}
    }};
}
