import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,expect} from '@playwright/test';
import {isolateBrowserTemp} from '../support/browser-temp.mjs';
import {isolatedDatabase} from '../support/isolated-database';
import {emittedMailWorker} from '../support/emitted-mail-worker';
import {authorityFixture} from '../delegation/authority-fixture';
import {hash,random} from '../../src/core/features/delegation/protocol';
import {challenge} from '../../src/core/features/delegation/token';

isolateBrowserTemp();
const day=86400000;
const prefix='/api/delegation/v1/';
const target=(i:number)=>'contacts/selected-'+String(i).padStart(3,'0');

test('DELEGATE-001 native selection across five pages, independent lifetimes and current evidence after Worker restart',async()=>{
 const fixture=await isolatedDatabase(),worker=await emittedMailWorker(fixture.directory,{}),{origin}=worker;
 let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
 try{
  const {cookie,auth}=await authorityFixture(fixture.db);
  const peer=await auth.createSession('peer');
  await fixture.db.prepare(`WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM n WHERE i<103)
    INSERT INTO contacts(id,name,contactability,created_at,updated_at)
    SELECT printf('selected-%03d',i),printf('Example %03d',i),'do_not_contact',datetime('now'),datetime('now') FROM n`).run();
  // A retained pre-upgrade grant, never minted through a new approval.
  const legacy=random();
  await fixture.db.prepare(`INSERT INTO delegation_grants(id,client_id,principal_id,account_id,scopes_json,targets_json,expires_at,token_hash)
    VALUES(?,'slate','owner','workspace','["crm.evidence.read"]','["opportunities/opp"]',?,?)`)
   .bind(random(),new Date(Date.now()+30*day).toISOString(),await hash(legacy)).run();
  await fixture.close();
  await worker.start();
  const form=(path:string,values:Record<string,string>,session=cookie)=>fetch(origin+path,{
   method:'POST',headers:{Cookie:session,Origin:origin},body:new URLSearchParams(values),redirect:'manual',
  });
  const request=(token:string,path:string,method='GET')=>fetch(origin+prefix+path,{method,headers:{Authorization:'Bearer '+token}});
  const read=async(token:string,path:string)=>{
   const response=await request(token,path);
   assert.equal(response.status,200,path);
   assert.equal(response.headers.get('cache-control'),'no-store');
   return response.json();
  };
  const connect=async(client:string,targets:string[],duration:'30-days'|'until-revoked',scope='crm.evidence.read',session=cookie)=>{
   const verifier=crypto.randomUUID()+crypto.randomUUID(),callback=`https://${client}.test/callback`;
   const fields={client_id:client,redirect_uri:callback,response_type:'code',state:crypto.randomUUID(),
    code_challenge:await challenge(verifier),code_challenge_method:'S256',account_id:'workspace',
    scope,targets:JSON.stringify(targets)};
   const path='/delegation/authorize';
   const review=async(params:Record<string,string>)=>fetch(origin+path+'?'+new URLSearchParams(params),{headers:{Cookie:session}});
   const page=await review(fields);
   assert.equal(page.status,200);
   const proof=(await page.text()).match(/name="review" value="([a-f0-9]+)"/)?.[1];
   assert.ok(proof);
   const approval={...fields,duration,review:proof};
   if(duration==='until-revoked'&&client==='other'&&targets[0]===target(103)){
    assert.equal((await review({...fields,duration})).status,400,'an app cannot set the duration');
    for(const targets of [[],['contacts/*'],['contacts/missing'],['opportunities/opp/handoffs/future'],[target(0),target(0)]]){
     assert.equal((await review({...fields,targets:JSON.stringify(targets)})).status,targets[0]?.match(/missing|future/)?404:400);
    }
    for(const incomplete of [fields,{...fields,review:proof},{...fields,duration},{...fields,duration:'30-days'},
     {...fields,targets:JSON.stringify(['opportunities/opp'])}]){
     assert.equal((await form(path,incomplete)).status,400,'every approval needs both duration and current review');
    }
    assert.equal((await form(path,{...approval,targets:JSON.stringify([target(0)])})).status,400);
    assert.equal((await form(path,{...approval,scope:'crm.evidence.read crm.handoff.write'})).status,400);
    assert.equal((await form(path,{...approval,client_id:'slate',redirect_uri:'https://slate.test/callback'})).status,400);
    assert.equal((await form(path,approval,'__Host-orbit_session='+peer.token)).status,400,'review belongs to one session');
   }
   const consent=await form(path,approval,session);
   assert.equal(consent.status,303);
   const redirect=new URL(consent.headers.get('location')!);
   assert.equal(redirect.searchParams.get('state'),fields.state);
   const exchange={grant_type:'authorization_code',client_id:client,redirect_uri:callback,
    code:redirect.searchParams.get('code')!,code_verifier:verifier};
   if(client==='other'){
    assert.equal((await form(prefix+'token',{...exchange,client_id:'slate',redirect_uri:'https://slate.test/callback'},'')).status,401);
    assert.equal((await form(prefix+'token',{...exchange,code_verifier:verifier.split('').reverse().join('')},'')).status,401);
   }
   const token=await form(prefix+'token',exchange,'');
   assert.equal(token.status,200);
   assert.equal((await form(prefix+'token',exchange,'')).status,401);
   const {access_token,expires_in}=await token.json();
   if(duration==='until-revoked')assert.equal(expires_in,null);
   else assert.ok(expires_in>30*86400-60&&expires_in<=30*86400);
   return access_token as string;
  };

  const before=await read(legacy,'identity');
  assert.ok(Date.parse(before.expiresAt)>Date.now()+29*day);
  assert.equal((await form('/delegation/clients',{id:'reader',redirect_uri:origin+'/delegation/callback'})).status,303);
  browser=await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']});
  const context=await browser.newContext({baseURL:origin,viewport:{width:390,height:844}});
  const [name,value]=cookie.split('=');
  await context.addCookies([{name,value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true}]);
  const page=await context.newPage();
  await page.goto('/delegation/settings');
  await page.getByRole('link',{name:'Connect reader'}).click();
  await page.getByLabel('Record type').selectOption('contacts');
  await page.getByLabel('Name contains').fill('Example');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Search').click();
  for(let i=0;i<5;i++){
   const matches=page.getByRole('group',{name:/Contacts matching/}).getByRole('checkbox');
   await expect(matches).toHaveCount(i===4?4:25);
   for(let j=0;j<(i===4?3:25);j++)await matches.nth(j).check();
   if(i<4)await button('Next page').click();
  }
  await page.getByRole('checkbox',{name:/Example 001/}).uncheck();
  await button('Continue to consent').click();
  await expect(page.getByRole('heading',{name:'Chosen records (102)'})).toBeVisible();
  await expect(page.getByText(/Example 001|Example 103/)).toHaveCount(0);
  await expect(page.getByLabel('How long')).toHaveValue('30-days');
  await page.getByLabel('How long').selectOption({label:'Until revoked'});
  await button('Allow selected access').click();
  await expect(page.getByRole('status')).toContainText('reader can read 102 records as Owner, until revoked');
  const lasting=await page.getByLabel('Access key',{exact:true}).inputValue();
  const identity=await read(lasting,'identity');
  const selected=Array.from({length:103},(_,i)=>target(i)).filter(t=>t!==target(1));
  assert.deepEqual(identity.targets.sort(),selected);
  assert.deepEqual(identity.scopes,['crm.evidence.read']);
  assert.equal(identity.expiresAt,null);
  assert.equal((await request(lasting,'records?limit=101')).status,400);
  const first=await read(lasting,'records?limit=100');
  assert.equal(first.items.length,100);
  const last=await read(lasting,'records?limit=100&cursor='+first.nextCursor);
  assert.equal(last.items.length,2);
  assert.equal(last.nextCursor,null);
  assert.deepEqual([...first.items,...last.items].map(row=>row.target).sort(),selected);
  const beyond=last.items[1].target;
  const evidence=await read(lasting,'evidence?target='+beyond);
  assert.equal(JSON.parse(evidence.text).id,beyond.split('/')[1]);
  assert.equal(evidence.title,last.items[1].name);
  await page.getByRole('link',{name:'Back to Connected applications'}).click();
  const grant=page.locator('article').filter({hasText:'active until revoked'});
  await grant.getByText('Check this connection').click();
  await expect(page.getByRole('status')).toContainText('102 records as Owner, until revoked');

  const timed=await connect('slate',[target(1),'opportunities/opp'],'30-days');
  const timedId=(await read(timed,'identity')).grantId;
  assert.equal((await form('/delegation/clients',{id:'other',redirect_uri:'https://other.test/callback'})).status,303);
  const independent=await connect('other',[target(103)],'until-revoked');
  const peerGrant=await connect('other',[target(2)],'until-revoked','crm.evidence.read','__Host-orbit_session='+peer.token);
  const peerId=(await read(peerGrant,'identity')).grantId;
  assert.equal((await read(peerGrant,'evidence?target='+target(2))).title,'Example 002');
  const deal=await connect('slate',['opportunities/opp','contacts/contact'],'until-revoked','crm.evidence.read crm.handoff.write');
  const handoff='opportunities/opp/handoffs/new-task';
  const check=await read(deal,'check?target='+handoff);
  const audience=await read(deal,'audience?operation=orbit.handoff.upsert&target='+handoff);
  const proposal=await fetch(origin+prefix+'effects',{method:'POST',
   headers:{Authorization:'Bearer '+deal,'Content-Type':'application/json'},
   body:JSON.stringify({operationKey:'internal',operation:'orbit.handoff.upsert',target:handoff,
    expectedRevision:check.revision,expectedAudienceRevision:audience.audienceRevision,
    content:{title:'Internal proposal',description:'For review',assigneeId:null,dueAt:null,status:'open'}})});
  assert.equal(proposal.status,200);
  assert.equal((await read(deal,'effects/internal')).receipt.target,handoff);
  assert.equal((await request(deal,'evidence?target='+handoff)).status,404,'proposal authority is separate from evidence');
  assert.deepEqual((await read(deal,'records')).items.map(row=>row.target),['opportunities/opp','contacts/contact']);
  assert.equal((await read(deal,'brief')).brief.counts.proposals,0);
  assert.equal((await request(timed,'evidence?target='+handoff)).status,404);
  assert.deepEqual(JSON.parse((await read(timed,'evidence?target=opportunities/opp')).text).contacts,[]);
  const explicit=await connect('slate',[handoff],'until-revoked');
  assert.equal((await read(explicit,'evidence?target='+handoff)).title,'Internal proposal');
  assert.equal((await request(explicit,'evidence?target=opportunities/opp')).status,404);
  assert.deepEqual(await read(legacy,'identity'),before,'fresh consent cannot lengthen or rescope a previous grant');
  for(const id of [1,103])assert.equal((await request(lasting,'evidence?target='+target(id))).status,404);
  assert.equal((await request(independent,'evidence?target='+beyond)).status,404);
  assert.equal((await read(timed,'evidence?target='+target(1))).title,'Example 001');

  async function restart(change:(db:D1Database)=>Promise<void>){
   await worker.stop();
   await fixture.reopen();
   try{await change(fixture.db);}finally{await fixture.close();}
   await worker.start();
  }
  await restart(async db=>{
   // Reproduce a retained operator whose class changed in a restore. The
   // grant itself is neither revoked nor expired when admission is retried.
   await db.batch([
    db.prepare("INSERT INTO runtime_controls VALUES('restore','class-fixture')"),
    db.prepare("INSERT INTO access_collaborators VALUES('peer',datetime('now'))"),
    db.prepare("DELETE FROM runtime_controls WHERE name='restore'"),
   ]);
   assert.equal(await db.prepare("SELECT count(*) n FROM delegation_grants WHERE id=? AND revoked_at IS NULL AND expires_at='until-revoked'").bind(peerId).first('n'),1);
   assert.equal(await db.prepare("SELECT count(*) n FROM delegation_codes WHERE grant_id=? AND julianday(expires_at)-julianday(consumed_at) BETWEEN 0 AND 600.01/86400").bind(identity.grantId).first('n'),1);
   // Age the synthetic issuance timestamps by 31 days, including the timed
   // deadline. Leave the lasting grant itself byte-for-byte untouched.
   const aged=await db.prepare(`UPDATE delegation_codes SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ',consumed_at,'-31 days'),
    expires_at=strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,'-31 days') WHERE grant_id IN (?,?)`).bind(identity.grantId,timedId).run();
   assert.equal(aged.meta.changes,2);
   assert.equal(await db.prepare("SELECT count(*) n FROM delegation_codes WHERE grant_id=? AND julianday('now')-julianday(consumed_at)>30").bind(identity.grantId).first('n'),1);
   await db.prepare("UPDATE delegation_grants SET expires_at=strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,'-31 days') WHERE id=?").bind(timedId).run();
   await db.prepare("INSERT INTO contacts(id,name,contactability,created_at,updated_at) VALUES('later','Example 104','do_not_contact',datetime('now'),datetime('now'))").run();
   await db.prepare("INSERT INTO opportunity_contacts(opportunity_id,contact_id,is_primary,created_at) VALUES('opp','later',0,datetime('now'))").run();
   assert.equal(await db.prepare("SELECT count(*) n FROM timeline_entries WHERE source='orbit-handoff' AND actor_id='owner'").first('n'),1);
   assert.equal(await db.prepare("SELECT count(*) n FROM outbound_messages").first('n'),0);
   await db.prepare("UPDATE contacts SET name='Updated after approval' WHERE id=?").bind(beyond.split('/')[1]).run();
  });
  for(const path of ['identity','records','evidence?target='+target(1)])assert.equal((await request(timed,path)).status,401);
  for(const path of ['identity','records','evidence?target='+target(2)])assert.equal((await request(peerGrant,path)).status,401);
  assert.equal((await read(lasting,'evidence?target='+beyond)).title,'Updated after approval');
  const after=await read(lasting,'records?limit=100&cursor='+first.nextCursor);
  assert.equal(after.items[1].target,beyond);
  assert.equal(after.items[1].name,'Updated after approval');
  assert.equal((await request(lasting,'evidence?target=contacts/later')).status,404);
  assert.deepEqual((await read(lasting,'records?q=Example+104')).items,[]);
  const current=JSON.parse((await read(deal,'evidence?target=opportunities/opp')).text);
  assert.deepEqual(current.contacts.map(row=>row.id),['contact'],'a later link does not extend the selection');
  assert.equal((await request(deal,'evidence?target=contacts/later')).status,404);
  assert.equal(JSON.parse((await read(legacy,'evidence?target=opportunities/opp')).text).contacts.length,2,'legacy source context is unchanged');
  await page.goto('/delegation/settings');
  await expect(page.getByText(/Acts as Peer .* granting person no longer has access/)).toBeVisible();
  await page.goto('/delegation/grants/'+peerId+'/check');
  await expect(page.getByRole('alert')).toContainText('granting person no longer has access');
  await page.goto('/delegation/settings');
  await grant.getByRole('heading',{name:'reader',exact:true}).locator('..').getByRole('button',{name:'Revoke'}).click();
  for(const path of ['identity','records','evidence?target='+beyond])assert.equal((await request(lasting,path)).status,401);
  assert.equal((await read(independent,'evidence?target='+target(103))).title,'Example 103');
  const replacement=await connect('other',[target(1)],'until-revoked');
  assert.equal((await read(replacement,'evidence?target='+target(1))).title,'Example 001');
  assert.equal((await request(independent,'evidence?target='+target(1))).status,404);
  assert.equal((await request(replacement,'evidence?target='+target(103))).status,404);
  assert.equal((await request(replacement,'revoke','POST')).status,200);
  assert.equal((await request(replacement,'records')).status,401);
  assert.equal((await form('/delegation/clients/slate/disable',{})).status,303);
  assert.equal((await request(deal,'records')).status,401);
  assert.equal((await request(explicit,'evidence?target='+handoff)).status,401);
  assert.equal((await request(independent,'records')).status,200);
  await restart(async db=>{await db.prepare("UPDATE operators SET status='removed' WHERE id='owner'").run();});
  for(const path of ['identity','records','evidence?target='+target(103)])assert.equal((await request(independent,path)).status,401);
 }finally{
  await browser?.close();
  await worker.stop();
  await fixture.dispose();
 }
});
