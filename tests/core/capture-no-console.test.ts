import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {test} from 'node:test';
import {captureFixture,eml} from '../support/capture-fixture';
import {createApp} from '../support/app';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {receiveRoutedEmail} from '../../src/core/features/capture/forward/inbound';
import {MAX_FORWARDED_BYTES} from '../../src/core/features/capture/forward/receive';
import {capturedPdfName,replyWithPdf} from '../support/capture-mail';
import {createId} from '../../src/core/shared/ids';
import type {CapturedMailFile} from '../../src/core/features/capture/file-repository';

const security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:'5c'.repeat(32)})!;
const rfc=(minutes:number)=>new Date(Date.now()-minutes*60000).toUTCString().replace('GMT','+0000');
const stamp=(date:Date)=>date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');

test('CAPTURE-008 CAPTURE-009 RECORD-026 the Orbit address captures replies and their downloadable files, and a calendar link captures bookings',async()=>{
 const f=await captureFixture();
 try{
  // Only the network edges are fakes: SendGrid's signed parse post and the calendar's web server.
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),feed={status:200,body:''};
  const app=createApp({database:f.db,assets:{fetch:async()=>new Response('')},sourceSecurity:security,captureMailAddress:'orbit@capture.orbit.test',
   mailEventKeys:{parseKey:keys.publicKey.export({type:'spki',format:'der'}).toString('base64')},
   captureFetch:async()=>new Response(feed.body,{status:feed.status,headers:{'content-type':'text/calendar'}})});
  const api=(path:string,body?:unknown)=>app.request(`https://orbit.test/api/v1/capture${path}`,{method:body===undefined?'GET':'POST',headers:{cookie:f.cookie,origin:'https://orbit.test','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const parse=async(to:string[],raw:string|Buffer,signed=true)=>{
   const boundary='orbit-signed-mime-test';
   const body=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="email"\r\n\r\n`),Buffer.from(raw),
    Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="envelope"\r\n\r\n${JSON.stringify({to,from:'seller@orbit.test'})}\r\n--${boundary}--\r\n`)]);
   const timestamp=String(Math.floor(Date.now()/1000));
   return app.request('https://orbit.test/api/v1/mail/capture',{method:'POST',headers:{'Content-Type':`multipart/form-data; boundary=${boundary}`,'X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':signed?sign('sha256',Buffer.concat([Buffer.from(timestamp),body]),keys.privateKey).toString('base64'):'MEUCIQ'},body});
  };
  const routed=async(to:string,raw:string)=>{let rejected:string|null=null;await receiveRoutedEmail({from:'seller@orbit.test',to,raw:new Response(raw).body!,rawSize:raw.length,headers:new Headers(),setReject:(reason:string)=>{rejected=reason;}} as unknown as ForwardableEmailMessage,f.db,{security,address:'orbit@capture.orbit.test'});return rejected;};
  const forwardSignals=()=>f.db.prepare("SELECT type FROM signals WHERE source_id='capture-forward' ORDER BY occurred_at").all<{type:string}>().then(r=>r.results.map(row=>row.type));

  // The owner creates a private address; its tag is the only way in.
  assert.deepEqual(await (await api('/forward')).json(),{configured:true,available:true,address:null,confirmations:[],local:false});
  const created=await api('/forward',{});assert.equal(created.status,201);
  const address=(await created.json() as {address:string}).address;assert.match(address,/^orbit\+[a-z2-9]{16}@capture\.orbit\.test$/);

  // A BCC copy of Ana's reply arrives through SendGrid Inbound Parse: it never names the address in its headers.
  const pdf=replyWithPdf({From:'Ana Ruiz <ana@acme.example>',To:'Sam Seller <seller@orbit.test>',Date:rfc(20),'Message-ID':'<bcc-reply@acme.example>'},600*1024);
  const reply=pdf.raw;
  assert.equal((await parse([address],reply,false)).status,401);
  assert.deepEqual(await (await parse(['orbit@capture.orbit.test','orbit+guess@capture.orbit.test'],reply)).json(),{accepted:false});
  assert.deepEqual(await forwardSignals(),[]);
  assert.deepEqual(await (await parse(['seller@orbit.test',address.toUpperCase()],reply)).json(),{accepted:true});
  assert.deepEqual(await forwardSignals(),['email.replied']);
  // A reply stops scheduled outreach to that person at once (CAPTURE-003); every other change waits for review.
  assert.equal(await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(f.scheduled).first('state'),'cancelled');
  const records='/api/v1/records';
  const detail=async(path:string)=>{
   const response=await f.request(records+path);assert.equal(response.status,200);
   return await response.json() as {files:CapturedMailFile[];timeline:{id:string}[]};
  };
  assert.deepEqual((await detail(`/contact/${f.ana}`)).files,[],'held mail files do not appear on the customer record');
  const {proposals}=await (await api('/proposals')).json() as {proposals:{id:string;kind:string}[]};
  const link=proposals.find(proposal=>proposal.kind==='link_signal');
  assert.ok(link);assert.equal((await api(`/proposals/${link.id}/accept`,{})).status,200);
  const wrongCompany=(await (await f.request(records+'/company',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Unrelated company'})})).json() as {id:string}).id;
  const paths=[`/contact/${f.ana}`,`/company/${f.company}`,`/opportunity/${f.opportunity}`];
  let linkedFile:CapturedMailFile|undefined;
  for(const path of paths){
   const record=await detail(path);
   assert.equal(record.files.length,1,'only the PDF is listed');
   const file=record.files[0]!;
   assert.equal(file.name,capturedPdfName);assert.equal(file.mediaType,'application/pdf');assert.equal(file.sizeBytes,pdf.bytes.length);
   assert.ok(record.timeline.some(entry=>entry.id===file.entryId));
   if(linkedFile)assert.deepEqual(file,linkedFile,'all links refer to the same file');
   linkedFile=file;
   const url=`${records}${path}/files/${file.id}`,download=await f.request(url);
   assert.equal(download.status,200);
   assert.equal(download.headers.get('content-disposition'),"attachment; filename*=UTF-8''Signed%20proposal.pdf");
   assert.equal(download.headers.get('content-type'),'application/pdf');
   assert.equal(download.headers.get('content-security-policy'),"sandbox; default-src 'none'");
   assert.equal(download.headers.get('x-content-type-options'),'nosniff');
   assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf.bytes);
   assert.equal((await app.request('https://orbit.test'+url)).status,401);
  }
  assert.ok(linkedFile);
  assert.deepEqual((await detail(`/company/${wrongCompany}`)).files,[]);
  assert.equal((await f.request(`${records}/company/${wrongCompany}/files/${linkedFile.id}`)).status,404);
  const collaborator=createId();
  await f.db.prepare('INSERT INTO access_collaborators(operator_id,invited_at) VALUES(?,?)').bind(collaborator,new Date().toISOString()).run();
  await f.deps.auth.ensureOperator({id:collaborator,email:'guest@orbit.test',displayName:'Guest'});
  const guestSession=await f.deps.auth.createSession(collaborator);
  assert.equal((await f.request(`${records}${paths[0]}/files/${linkedFile.id}`,{headers:{cookie:`__Host-orbit_session=${guestSession.token}`}})).status,403);
  assert.deepEqual(await (await parse([address],reply)).json(),{accepted:true});
  assert.deepEqual((await detail(paths[0]!)).files,[linkedFile]);
  assert.equal(await f.db.prepare('SELECT count(*) AS n FROM captured_mail_files').first('n'),1);

  // Cloudflare Email Routing: a forwarded thread credits the original sender; a Gmail confirmation is shown, not stored.
  const forwarded=eml({From:'Sam Seller <seller@orbit.test>',To:address,Subject:'Fwd: Rollout plan',Date:rfc(10),'Message-ID':'<fwd-routed@orbit.test>'},'FYI\n\n---------- Forwarded message ---------\nFrom: Bob Stone <bob@acme.example>\nSubject: Rollout plan\n\nCan we start in May?');
  assert.equal(await routed(address,forwarded),null);
  const confirmation=eml({From:`Gmail Team <${['forwarding-noreply','google.com'].join('@')}>`,To:address,Subject:'(#481516234) Gmail Forwarding Confirmation - Receive Mail from sam@gmail.example',Date:rfc(5),'Message-ID':'<confirm@mail.example>'},'Confirmation code: 481516234\n\nTo allow sam@gmail.example to forward, click https://mail-settings.google.com/mail/vf-abc123-example');
  assert.equal(await routed(address,confirmation),null);
  assert.equal(await routed('orbit+guess@capture.orbit.test',forwarded),'Unknown address.');
  assert.deepEqual(await forwardSignals(),['email.replied','capture-forward:email.forwarded']);
  const status=await (await api('/forward')).json() as {confirmations:{code:string;account:string;link:string}[]};
  assert.deepEqual(status.confirmations.map(c=>[c.code,c.account,c.link]),[['481516234','sam@gmail.example','https://mail-settings.google.com/mail/vf-abc123-example']]);

  // Replacing the address cuts the old one off at once and keeps what was captured.
  const replaced=(await (await api('/forward',{})).json() as {address:string}).address;assert.notEqual(replaced,address);
  const late=eml({From:'Ana Ruiz <ana@acme.example>',To:address,Subject:'Late',Date:rfc(2),'Message-ID':'<late@acme.example>'},'Still there?');
  assert.equal(await routed(address,late),'Unknown address.');
  assert.equal((await forwardSignals()).length,2);

  // A calendar's private iCal link: refused when it is not a calendar, then read once per change.
  const start=new Date(Date.now()+3*86400000);
  feed.body='<html>Calendar web page</html>';
  const wrong=await api('/calendar-links',{url:'webcal://calendar.example/private/abc/basic.ics'});assert.equal(wrong.status,400);
  assert.match((await wrong.json() as {error:string}).error,/does not return a calendar/);
  feed.body=['BEGIN:VCALENDAR','VERSION:2.0','X-WR-CALNAME:Sam at work','BEGIN:VEVENT','UID:kickoff@calendar.example','SEQUENCE:0',`DTSTAMP:${stamp(new Date(Date.now()-86400000))}`,`DTSTART:${stamp(start)}`,`DTEND:${stamp(new Date(start.getTime()+3600000))}`,'SUMMARY:Acme kickoff','ORGANIZER:mailto:seller@orbit.test','ATTENDEE;CN="Bob Stone":mailto:bob@acme.example','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const linked=await api('/calendar-links',{url:'webcal://calendar.example/private/abc/basic.ics'});assert.equal(linked.status,201);
  const {id,summary}=await linked.json() as {id:string;summary:{captured:number}};assert.equal(summary.captured,1);
  const source=(await (await api('/sources')).json() as {sources:any[]}).sources.find(item=>item.id===id);
  assert.deepEqual([source.adapter,source.name,source.state,source.captured_count],['ical','Sam at work','connected',1]);
  assert.equal(await f.db.prepare("SELECT type FROM signals WHERE source_id=?").bind(id).first('type'),'meeting.booked');
  assert.deepEqual((await (await api(`/sources/${id}/sync`,{})).json() as {summary:{captured:number;replayed:number}}).summary.captured,0);
  // A link that stops working stops intake and says so until the calendar is added again.
  feed.status=404;
  assert.equal((await (await api(`/sources/${id}/sync`,{})).json() as {summary:{halted:string}}).summary.halted,'revoked');
  const stopped=(await (await api('/sources')).json() as {sources:any[]}).sources.find(item=>item.id===id);
  assert.equal(stopped.state,'error');assert.match(stopped.last_error,/calendar refused this link \(HTTP 404\)/);

  // SendGrid's raw MIME field can contain arbitrary octets even without a multipart filename.
  const binary=replyWithPdf({From:'Ana Ruiz <ana@acme.example>',To:'seller@orbit.test',Date:rfc(1),
   'Message-ID':'<binary-reply@acme.example>','In-Reply-To':f.anaThread});
  const encoded=binary.bytes.toString('base64').match(/.{1,76}/g)!.join('\r\n');
  const [beforePdf,afterPdf]=binary.raw.replace('Content-Transfer-Encoding: base64\r\n\r\n'+encoded,
   'Content-Transfer-Encoding: binary\r\n\r\n!pdf-bytes!').split('!pdf-bytes!');
  assert.ok(beforePdf&&afterPdf);
  const binaryMessage=(bytes:Buffer)=>Buffer.concat([Buffer.from(beforePdf),bytes,Buffer.from(afterPdf)]);
  assert.deepEqual(await (await parse([replaced],binaryMessage(binary.bytes))).json(),{accepted:true});
  const stored=(await detail(paths[2]!)).files.find(file=>file.id!==linkedFile.id)!;
  const binaryDownload=await f.request(`${records}${paths[2]}/files/${stored.id}`);
  assert.equal(binaryDownload.status,200);
  assert.deepEqual(Buffer.from(await binaryDownload.arrayBuffer()),binary.bytes);
  assert.deepEqual(await (await parse([replaced],binaryMessage(binary.bytes))).json(),{accepted:true});
  const changed=Buffer.concat([binary.bytes.subarray(0,8),Buffer.from(' '),binary.bytes.subarray(8)]);
  assert.deepEqual(await (await parse([replaced],binaryMessage(changed))).json(),{accepted:true});
  const captureStatus=()=>f.db.prepare("SELECT skipped_count,last_error FROM capture_sources WHERE id='capture-forward'").first<{skipped_count:number;last_error:string}>();
  const beforeOversize=(await captureStatus())!;
  assert.match(beforeOversize.last_error,/already carries different content/);
  const oversized=Buffer.concat([binary.bytes,Buffer.alloc(MAX_FORWARDED_BYTES,0x20)]);
  assert.deepEqual(await (await parse([replaced],binaryMessage(oversized))).json(),{accepted:true});
  const afterOversize=(await captureStatus())!;
  assert.equal(afterOversize.skipped_count,beforeOversize.skipped_count+1);
  assert.match(afterOversize.last_error,/larger than 10 MB/);
  assert.equal(await f.db.prepare('SELECT count(*) AS n FROM captured_mail_files').first('n'),2);

  const erased=await f.request(`${records}/contact/${f.ana}`,{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({confirmed:true})});
  assert.equal(erased.status,200);
  assert.deepEqual((await detail(`/company/${f.company}`)).files,[]);
  assert.equal((await f.request(`${records}/opportunity/${f.opportunity}/files/${linkedFile.id}`)).status,404);
  assert.equal(await f.db.prepare('SELECT count(*) AS n FROM captured_mail_file_chunks').first('n'),0,'erasure removes the stored bytes');
 }finally{await f.dispose();}
});
