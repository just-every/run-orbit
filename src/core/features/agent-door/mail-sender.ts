import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createOutboundMail,type OutboundMail} from '../../platform/outbound-mail';

/** The installation's customer-mail sender. A demo's local sink never counts. */
export function customerSender(bindings:PlatformBindings):OutboundMail|null {
  const mail=createOutboundMail(bindings);
  return mail&&mail.provider!=='development'?mail:null;
}

/** Where a person connects it. Provider sign-in and credentials stay with them. */
export const senderSettings=(bindings:PlatformBindings)=>new URL('/app/settings/mail',bindings.AUTH_ORIGIN!).href;

export function senderMissing(bindings:PlatformBindings) {
  return new ToolRefusal('native_unavailable','There is no authorized installation customer-mail sender. Nothing was sent.',{
    reason:'There is no authorized installation customer-mail sender.',
    next:`Ask the owner to connect the sender in Settings › Mail (${senderSettings(bindings)}). Your saved draft stays ready: when orbit.start.read shows mail.ready, resend with a new idempotency_key.`});
}
