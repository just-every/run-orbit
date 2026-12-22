/** What HubSpot's activity API returns, in the words Orbit's importer reads. */
export interface ActivityItem {id:string; properties:Record<string,string|null>}

const named:Record<string,string> = {amp:'&',lt:'<',gt:'>',quot:'"',apos:'’',nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—',hellip:'…',euro:'€',bull:'•'};
const entity = (whole:string,code:string) => {
 if(code[0]!=='#') return named[code.toLowerCase()] ?? whole;
 const point = /^#x/i.test(code) ? parseInt(code.slice(2),16) : Number(code.slice(1));
 return Number.isInteger(point) && point>0 && point<=0x10ffff ? String.fromCodePoint(point) : whole;
};
/** HubSpot keeps rich text as HTML. People read the words; text without markup passes unchanged. */
export function readableText(value:string){
 if(!/<\/?(?:p|div|br|span|a|ul|ol|li|strong|b|em|i|u|h[1-6]|table|tr|td|img|blockquote)\b[^>]*>/i.test(value)) return value;
 return value.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .replace(/<a\b[^>]*?href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,(_,href:string,text:string)=>text.includes(href) ? text : `${text} (${href})`)
  .replace(/<li\b[^>]*>/gi,'- ').replace(/<br\b[^>]*>|<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi,'\n').replace(/<[^>]+>/g,'')
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi,entity).replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}

/** Mail HubSpot has not sent, or could not send, is not history. */
export function unsentMail(item:ActivityItem){
 const status = item.properties.hs_email_status?.toUpperCase();
 if(status==='SCHEDULED' || status==='SENDING') return 'HubSpot still has this email waiting to go out. Cancel it there, or HubSpot sends it after the move.';
 if(status==='FAILED') return 'HubSpot recorded that this email was not sent.';
 return null;
}
export const mailDirection = (item:ActivityItem) => item.properties.hs_email_direction==='INCOMING_EMAIL' ? 'received' :
 item.properties.hs_email_direction ? 'sent' : 'unknown';

/** A visit still to come is work, not history: it becomes a task due when the visit starts. */
export function bookedMeeting(item:ActivityItem, now:number){
 const start = item.properties.hs_meeting_start_time ?? item.properties.hs_timestamp ?? '', end = item.properties.hs_meeting_end_time;
 if(!(Date.parse(start)>now)) return null;
 return {title:item.properties.hs_meeting_title?.trim() || 'Meeting booked in HubSpot',due_at:start,status:'NOT_STARTED',priority:'HIGH',task_type:'MEETING',
  text:[readableText(item.properties.hs_meeting_body ?? ''),`Booked in HubSpot. Starts ${start}${end ? `, ends ${end}` : ''}.`].filter(Boolean).join('\n\n')};
}
export const cancelledMeeting = (item:ActivityItem) => /^CANCEL+ED$/i.test(item.properties.hs_meeting_outcome ?? '');
