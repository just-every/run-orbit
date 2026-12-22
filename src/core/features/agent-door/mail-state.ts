import type {PlatformBindings} from '../../platform/assets';
import {companyMailState} from '../outreach/company-mail';
import {customerSender,senderSettings} from './mail-sender';

/** What Orbit knows about customer mail from its own saved state. It asks no mail service. */
export interface MailState {
  sender:'connected'|'missing';
  /** Whether mail to people outside the company goes out, as the mail service last answered. */
  outside:'on'|'off'|'not_known';
  /** False when something known holds all mail. Null when the company's mail service has not yet said whether it takes outside mail. */
  ready:boolean|null;
  says:string;
  checked_at:string|null;
  settings_url:string;
}

const accepted=`SELECT EXISTS(SELECT 1 FROM outbound_messages WHERE state IN('accepted','delivered'))
  OR EXISTS(SELECT 1 FROM record_mail_outbound_messages WHERE state IN('accepted','delivered')) AS sent`;

export async function mailState(bindings:PlatformBindings):Promise<MailState> {
  const settings_url=senderSettings(bindings),sender=customerSender(bindings);
  if(!sender)return {sender:'missing',outside:'off',ready:false,says:'No customer-mail sender is connected, so no email can be sent.',checked_at:null,settings_url};
  const company=sender.company?await companyMailState(bindings.DB,sender.company.replyTo):null;
  if(company)return {sender:'connected',outside:company.outside,ready:!company.problem,checked_at:company.checkedAt,settings_url,
    says:company.problem??'A sender is connected and the company’s mail service allows mail to customers and prospects.'};
  if(await bindings.DB.prepare(accepted).first<number>('sent'))return {sender:'connected',outside:'on',ready:true,checked_at:null,settings_url,
    says:'A sender is connected, and the mail service has accepted email to customers from Orbit.'};
  return {sender:'connected',outside:'not_known',ready:sender.company?null:true,checked_at:null,settings_url,
    says:'A sender is connected. Whether it takes mail to people outside the company is not known until the first try.'};
}
