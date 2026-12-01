import {logUnexpected} from '../../platform/unexpected-error';
import {clickPolicyAllows,defaultClickDisclosure,clickTrackingPolicy} from './click-tracking-settings';
import {clickPath} from './click-tracking';
import {messageMailDatabase} from './record-mail-storage';

const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
interface ClickLink {id:string;destination:string;message_id:string|null;accepted_at:string|null;contact_id:string|null}

export async function clickPrivacyResponse(request:Request,db:D1Database){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 const {enabled,disclosure}=await clickTrackingPolicy(db);
 const notice=`Email link privacy\n\n${enabled?disclosure:defaultClickDisclosure}\n\nOrbit records inferred visits for up to 90 days after mail acceptance while collection is enabled. It stores the reviewed destination, visit count and first and last visit times with the sender’s message. Automated visits may be reported separately. Orbit does not store IP addresses or user-agent strings for this feature or use cookies for it. A visit does not establish that anyone read or replied to the email. Links still work when collection stops.\n`;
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
 const scanner=/\b(proofpoint|mimecast|barracuda|urlscan|safelinks|googleimageproxy)\b/i.test(request.headers.get('User-Agent')??'')
   ||/\b(prefetch|prerender)\b/i.test(`${request.headers.get('Sec-Purpose')??''} ${request.headers.get('Purpose')??''}`);
 const classification=scanner?'automated':'unknown',entry=`mail-click:${linkId}:${classification}`;
 const statement=db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,source,payload_json)
  SELECT ?,'outreach.link_visit',?,?,'feature','outreach',json_object('messageId',m.id,'subject',m.subject,'destination',l.destination,'inferred',json('true'),'classification',?,'count',1,'firstAt',?,'lastAt',?)
  FROM outreach_click_links l JOIN outbound_messages m ON m.id=l.message_id AND m.contact_id=l.contact_id
  JOIN contacts c ON c.id=l.contact_id
  WHERE l.id=? AND m.id=? AND c.contactability_revision=l.contactability_revision AND l.accepted_at>? AND l.accepted_at<=?
    AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(m.recipient_email)) AND m.state IN('accepted','delivered')
    AND ${clickPolicyAllows('l.policy_version')}
    AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name='archive_import')
  ON CONFLICT(id) DO UPDATE SET recorded_at=MAX(timeline_entries.recorded_at,excluded.recorded_at),
   payload_json=json_set(timeline_entries.payload_json,'$.lastAt',MAX(json_extract(timeline_entries.payload_json,'$.lastAt'),excluded.recorded_at),
    '$.firstAt',MIN(json_extract(timeline_entries.payload_json,'$.firstAt'),excluded.recorded_at),'$.count',json_extract(timeline_entries.payload_json,'$.count')+1)`).bind(entry,at,at,classification,at,at,linkId,messageId,cutoff,at);
 // Resolve the same approved message for both native deal mail and deal-less record mail.
 await db.batch([statement,db.prepare(`INSERT OR IGNORE INTO timeline_entry_records
  SELECT ?,records.record_type,records.record_id FROM (
   SELECT 'contact' AS record_type,m.contact_id AS record_id FROM outbound_messages m WHERE m.id=?
   UNION SELECT 'company',c.company_id FROM outbound_messages m JOIN contacts c ON c.id=m.contact_id WHERE m.id=?
   UNION SELECT 'opportunity',m.opportunity_id FROM outbound_messages m WHERE m.id=?
   UNION SELECT 'company',o.company_id FROM outbound_messages m JOIN opportunities o ON o.id=m.opportunity_id WHERE m.id=?
   UNION SELECT x.origin_type,x.origin_id FROM record_mail_context x JOIN outbound_messages m ON m.draft_id=x.draft_id WHERE m.id=?
  ) records WHERE records.record_id IS NOT NULL AND EXISTS(SELECT 1 FROM timeline_entries WHERE id=?) AND changes()>0`).bind(entry,messageId,messageId,messageId,messageId,messageId,entry)]);
}
