import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createOutboundMail,readyToSend,type OutboundMail} from '../../platform/outbound-mail';

/** The installation's customer-mail sender, when it is ready to send. */
export function customerSender(bindings:PlatformBindings):OutboundMail|null {
  return readyToSend(createOutboundMail(bindings));
}

/** Where a person connects it. Provider sign-in and credentials stay with them. */
export const senderSettings=(bindings:PlatformBindings)=>new URL('/app/settings/mail',bindings.AUTH_ORIGIN!).href;

export function senderMissing(bindings:PlatformBindings) {
  return new ToolRefusal('native_unavailable','There is no authorized installation customer-mail sender. Nothing was sent.',{
    reason:'There is no authorized installation customer-mail sender.',
    next:`Ask the owner to connect the sender in Settings › Mail (${senderSettings(bindings)}). Your saved draft stays ready: when orbit.start.read shows mail.sender connected, resend with a new idempotency_key.`});
}
