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
    next:`The owner can check Settings › Mail (${senderSettings(bindings)}). Leave drafts unsent. Do not retry even if a sender connects.`});
}
