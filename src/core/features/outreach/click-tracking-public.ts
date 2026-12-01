import {logUnexpected} from '../../platform/unexpected-error';
import {clickPolicyAllows,clickTrackingPolicy} from './click-tracking-settings';
import {clickPath} from './click-tracking';
import {messageMailDatabase} from './record-mail-storage';

const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
interface ClickLink {id:string;destination:string;message_id:string|null;accepted_at:string|null;contact_id:string|null}

export async function clickPrivacyResponse(request:Request,db:D1Database){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 const {enabled,disclosure}=await clickTrackingPolicy(db);
 const notice=`Email link privacy\n\n${disclosure}\n\nWorkspace collection is currently ${enabled?'enabled':'off'}.\n\nOrbit records inferred visits for up to 90 days after mail acceptance while collection is enabled. It stores the reviewed destination, visit count and first and last visit times with the sender’s message. Automated visits may be reported separately. Orbit does not store IP addresses or user-agent strings for this feature or use cookies for it. A visit does not establish that anyone read or replied to the email. Links still work when collection stops.\n`;
 return new Response(request.method==='HEAD'?null:notice,{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
}

export async function clickRedirectResponse(request:Request,db:D1Database){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 const url=new URL(request.url),token=url.pathname.slice(clickPath.length);
 if(!/^[a-f0-9]{64}$/.test(token))return new Response(null,{status:404,headers});
 const link=await db.prepare('SELECT id,destination,message_id,accepted_at,contact_id FROM outreach_click_links WHERE token=? AND origin=?').bind(token,url.origin).first<ClickLink>();
 if(!link)return new Response(null,{status:404,headers});
 if(request.method==='GET'&&link.message_id&&link.accepted_at&&link.contact_id){
  try{await recordClick(await messageMailDatabase(db,link.message_id),link.id,link.message_id,request);}catch(error){logUnexpected('outreach click collection',error);}
 }
 return new Response(null,{status:302,headers:{...headers,Location:link.destination}});
}

async function recordClick(db:D1Database,linkId:string,messageId:string,request:Request){
 const now=Date.now(),at=new Date(now).toISOString(),cutoff=new Date(now-90*86400000).toISOString();
 const agent=request.headers.get('User-Agent')??'';
 const proxy=/\bgoogleimageproxy\b/i.test(agent);
 const scanner=/\b(proofpoint|mimecast|barracuda|urlscan|safelinks)\b/i.test(agent)
   ||/\b(prefetch|prerender)\b/i.test(`${request.headers.get('Sec-Purpose')??''} ${request.headers.get('Purpose')??''}`);
 const classification=proxy?'proxy':scanner?'automated':'unknown',entry=`mail-click:${linkId}:${classification}`;
 const statement=db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,source,payload_json)
  SELECT ?,'outreach.link_visit',?,?,'feature','outreach',json_object('messageId',m.id,'subject',m.subject,'destination',l.destination,'inferred',json('true'),'classification',?,'count',1,'firstAt',?,'lastAt',?)
  FROM outreach_click_links l JOIN outbound_messages m ON m.id=l.message_id AND m.contact_id=l.contact_id
  JOIN contacts c ON c.id=l.contact_id
  WHERE l.id=? AND m.id=? AND c.contactability_revision=l.contactability_revision AND l.accepted_at>? AND l.accepted_at<=?
    AND length(trim(json_extract(m.render_snapshot_json,'$.clickTracking.basis')))>0
    AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(m.recipient_email)) AND m.state IN('accepted','delivered')
    AND ${clickPolicyAllows('l.policy_version')}
    AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name='archive_import')
  ON CONFLICT(id) DO UPDATE SET recorded_at=MAX(timeline_entries.recorded_at,excluded.recorded_at),
   payload_json=json_set(timeline_entries.payload_json,'$.lastAt',MAX(json_extract(timeline_entries.payload_json,'$.lastAt'),excluded.recorded_at),
    '$.firstAt',MIN(json_extract(timeline_entries.payload_json,'$.firstAt'),excluded.recorded_at),'$.count',json_extract(timeline_entries.payload_json,'$.count')+1)`).bind(entry,at,at,classification,at,at,linkId,messageId,cutoff,at);
 // Use the audience of the accepted message. A subsequent move to a new company
 // must never give that company the subject or destination of an earlier email.
 await db.batch([statement,db.prepare(`INSERT OR IGNORE INTO timeline_entry_records
  SELECT ?,audience.record_type,audience.record_id
  FROM timeline_entry_records recipient
  JOIN timeline_entries receipt ON receipt.id=recipient.timeline_entry_id
  JOIN timeline_entry_records audience ON audience.timeline_entry_id=receipt.id
  WHERE recipient.record_type='contact' AND recipient.record_id=(SELECT contact_id FROM outreach_click_links WHERE id=?)
    AND receipt.kind='message.accepted' AND json_extract(receipt.payload_json,'$.messageId')=?
    AND changes()>0`).bind(entry,linkId,messageId)]);
}
