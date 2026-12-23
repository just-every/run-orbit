/** Why an imported person is Do not contact, as far as their file said. */
export type MailStop='asked'|'held'|'unknown';
export const mailStopReasons:Record<MailStop,string>={
 asked:'The file said they asked for no email.',
 held:'The file said their address bounced or was held back.',
 unknown:'The file did not say whether they agreed to email.',
};
export const mailStopReason=(value:unknown)=>Object.hasOwn(mailStopReasons,String(value))?mailStopReasons[value as MailStop]:null;
