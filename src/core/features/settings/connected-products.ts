import {connection as zoomConnection,} from '../zoom/connection';
import {ownership as zoomOwnership} from '../zoom/contracts';
import type {SlackDeclaration} from '../slack/declaration';
import {slackStatus} from '../slack/installation';
import {connection as mailchimpConnection,ownership as mailchimpOwnership} from '../marketing/connection';
/** BOUNDARY-001: the products Orbit connects to, each with its real state. Products Orbit does not connect to are named
 * in the docs, never listed here as a connection or a substitute. */
export type ProductState='receiving'|'awaiting-delivery'|'connected'|'unresolved-setup';
export interface ConnectedProduct {job:string;products:string[];owns:string;clause:string;state:ProductState;lastDeliveryAt:string|null;inOrbit:string;link?:{href:string;label:string};declaration?:SlackDeclaration}

/** Real connector state only; unresolved setup never masquerades as connected. */
export async function connectedProducts(db:D1Database,origin:string,mailchimpOrigin?:string):Promise<ConnectedProduct[]>{
 const latest=async(vendor:string)=>(await db.prepare('SELECT max(received_at) AS at FROM signals WHERE source_event_id LIKE ?').bind(`${vendor}:%`).first<{at:string|null}>())?.at??null;
 const host=new URL(origin).hostname,hosted=origin.startsWith('https:')&&!/^(localhost|127\.|\[::1\]$)/.test(host)&&!host.endsWith('.localhost')&&!host.endsWith('.local'),sourceCount=(await db.prepare("SELECT count(*) AS n FROM signal_sources WHERE type IN('signed_webhook','website_enquiries') AND enabled=1").first<{n:number}>())?.n??0;
 // A booking tool can only deliver to a public HTTPS address with a signing source, so a row never waits for a first booking before both exist.
 const bookingBlocker=!hosted?'This copy of Orbit runs on your computer, so booking tools cannot reach it. Deploy Orbit to a public HTTPS address, then connect the booking tool.':!sourceCount?'No website and app source exists to sign bookings yet. Add one under Settings › Capture, then connect the booking tool.':null;
 const booking=await Promise.all([['Calendly','calendly'],['Cal.com','calcom']].map(async([name,vendor])=>{const at=await latest(vendor!);return {job:'Booking',products:[name!],owns:'Availability, routing and booking pages',clause:'INTEGRATE-001',state:(at?'receiving':bookingBlocker?'unresolved-setup':'awaiting-delivery') as ProductState,lastDeliveryAt:at,inOrbit:at?'Signed bookings and cancellations reach the matched contact’s timeline.':bookingBlocker??'No signed booking has arrived yet.'};}));
 const slack=await slackStatus(db,origin),configured=slack.installation?.state==='connected';
 const notices={declaration:slack.declaration,job:'Team notifications',products:['Slack'],owns:'Team channels and messages',clause:'INTEGRATE-005',state:(configured?'connected':'unresolved-setup') as ProductState,lastDeliveryAt:slack.notices.find((n:any)=>n.state==='sent')?.updated_at as string??null,inOrbit:configured?'Allowed-field sales notices and mapped internal actions. Configure channels and inspect notice status below.':`Notices paused. ${slack.installation?.error??'Connect the bot and app signing secret below.'}`};
 const mailchimp=await mailchimpConnection(db,mailchimpOrigin),audience=mailchimp.settings?.audience;
 const marketing:ConnectedProduct={job:'Marketing audiences',products:['Mailchimp'],owns:'Bulk campaigns and marketing automation',clause:'INTEGRATE-007',state:mailchimp.state,lastDeliveryAt:mailchimp.lastEventAt,inOrbit:mailchimp.state==='connected'?`${mailchimpOwnership} Orbit hands only contacts with recorded consent to the audience “${audience!.name}” and receives its unsubscribes.`:`Handoff paused. ${mailchimp.reason}`,...(mailchimp.state==='connected'&&mailchimp.link?{link:{href:mailchimp.link,label:'Open the audience in Mailchimp'}}:{})};
 const zoom=await zoomConnection(db);
 const meetings:ConnectedProduct={job:'Meetings',products:['Zoom'],owns:'Meeting service',clause:'INTEGRATE-002',state:zoom.state,lastDeliveryAt:zoom.lastEventAt,inOrbit:zoom.state==='connected'?zoomOwnership:zoom.reason!};
 return [notices,...booking,marketing,meetings];
}
