import {readableText} from '../src/core/features/imports/readable-text';

/** What HubSpot's activity API returns, in the words Orbit's importer reads. */
export interface ActivityItem {id:string; properties:Record<string,string|null>}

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
