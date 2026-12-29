import assert from 'node:assert/strict';
import {expect,type Browser} from '@playwright/test';
import {accessible,watchBrowser} from './browser-observations';

/** Public page interaction and owner spam decisions on the actual emitted Worker. */
export async function formAbuseBrowserJourney(browser:Browser,origin:string,directory:string,cookie:string){
 const owner=await browser.newContext({baseURL:origin,viewport:{width:1440,height:1000},ignoreHTTPSErrors:true,extraHTTPHeaders:{Cookie:cookie}}),visitor=await browser.newContext({baseURL:origin,viewport:{width:1440,height:1000},ignoreHTTPSErrors:true}),errors=watchBrowser(owner),visitorErrors=watchBrowser(visitor),page=await owner.newPage(),publicPage=await visitor.newPage(),base='/api/v2/workspaces/workspace/forms',requests:string[]=[];
 try{
  const native=async(path:string,data:unknown)=>{const response=await page.request.post(base+path,{headers:{Origin:origin},data});assert.equal(response.status(),200,await response.text());return response.json();};
  const saved=await native('',{form:{title:'Abuse qualification',createOpportunity:false,fields:[{id:'name',label:'Name',required:true},{id:'email',label:'Email',required:true}],consentWording:'Send the original product updates',turnstileSiteKey:'synthetic-orbit-site'},landing:{title:'Protected enquiry',heading:'Contact our team',paragraphs:['Ask us about your next project.']}}),compiled=await native('/compile',{formId:saved.id,revision:saved.revision,reviewedHash:saved.hash,slug:'abuse-browser-proof',maxRecords:10,expiresAt:new Date(Date.now()+86400000).toISOString()});
  await native(`/publications/${compiled.operationId}/approve`,{artifactHash:compiled.hash,formRevision:saved.revision});await native(`/publications/${compiled.operationId}/publish`,{});
  visitor.on('request',request=>requests.push(request.url()));
  await publicPage.route('https://challenges.cloudflare.com/turnstile/v0/api.js*',route=>route.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(element,options)=>{window.syntheticVerification=options;return 1;},reset:()=>{}};"}));
  await publicPage.goto('/p/abuse-browser-proof');await publicPage.waitForLoadState('networkidle');
  assert.ok(requests.every(url=>new URL(url).origin===origin),'the opted-in page contacts no third party before interaction');assert.ok(requests.every(url=>!url.endsWith('/challenge')));assert.deepEqual(await visitor.cookies(),[]);
  await publicPage.getByLabel('Name',{exact:true}).fill('Synthetic visitor');await expect.poll(()=>requests.filter(url=>new URL(url).hostname==='challenges.cloudflare.com').length).toBe(1);await expect.poll(()=>publicPage.evaluate(()=>Boolean((window as any).syntheticVerification))).toBe(true);
  assert.deepEqual(await publicPage.evaluate(()=>({sitekey:(window as any).syntheticVerification.sitekey,action:(window as any).syntheticVerification.action})),{sitekey:'synthetic-orbit-site',action:'orbit_form'});await expect(publicPage.getByRole('button',{name:'Submit enquiry',exact:true})).toBeDisabled();await publicPage.evaluate(()=>(window as any).syntheticVerification.callback('synthetic-orbit-verification'));await expect(publicPage.getByRole('button',{name:'Submit enquiry',exact:true})).toBeEnabled();assert.deepEqual(await visitor.cookies(),[]);
  const email=['synthetic-orbit-220','browser.test'].join('@'),value={operationId:compiled.operationId,revision:saved.revision,idempotencyKey:crypto.randomUUID(),values:{name:'Retained visitor',email},consent:false,honeypot:'synthetic-orbit-bot'},refused=await publicPage.request.post('/api/public/forms/abuse-browser-proof',{headers:{Origin:origin},data:value});assert.equal(refused.status(),400);
  await page.goto('/app/settings/forms');const form=page.locator('div.fold-row').filter({has:page.getByRole('heading',{name:'Abuse qualification',exact:true})});await form.getByRole('button',{name:'Read spam and refusals',exact:true}).click();
  const panel=page.getByRole('region',{name:'Spam and refusals for Abuse qualification',exact:true}),row=panel.getByRole('article');
  const spam=base+'/'+saved.id+'/spam',readRefusals=async()=>{
   const response=await page.request.get(spam);
   assert.equal(response.status(),200);
   return response.json();
  };
  await expect(row).toHaveCount(1);
  const pending=await readRefusals();
  assert.equal(pending.length,1);
  assert.equal(pending[0].state,'pending');
  assert.equal(pending[0].reason,'honeypot');
  assert.equal(JSON.parse(pending[0].values_json).email,email);
  await expect(row).toContainText(email);
  await expect(row).toContainText(pending[0].reason);
  await expect(row).toContainText(pending[0].state);
  const release=spam+'/'+pending[0].id+'/release',releaseButton=row.getByRole('button',{name:'Release enquiry',exact:true});
  await expect(releaseButton).toBeEnabled();
  await form.getByRole('button',{name:'Reopen latest publication'}).click();
  const unpublish=page.getByRole('button',{name:'Unpublish',exact:true});
  await expect(unpublish).toBeEnabled();
  const withdrawn=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===base+'/publications/'+compiled.operationId+'/withdraw');
  await unpublish.click();
  assert.equal((await withdrawn).status(),200);
  errors.allowDeniedResource(release,403);
  const denied=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===release);
  await releaseButton.click();
  assert.equal((await denied).status(),403);
  await expect(panel.getByRole('alert')).toBeVisible();
  assert.deepEqual(await readRefusals(),pending);
  await expect(row).toContainText(pending[0].state);
  await expect(row).toContainText(email);
  await expect(panel.getByRole('region',{name:'Released enquiry receipt'})).toHaveCount(0);
  assert.deepEqual(await(await page.request.get(`${base}/${saved.id}/submissions`)).json(),[]);
  await panel.scrollIntoViewIfNeeded();await accessible(page,'form-abuse-refused-1440',directory);await accessible(publicPage,'form-turnstile-interaction-1440',directory);await page.setViewportSize({width:390,height:1000});await publicPage.setViewportSize({width:390,height:1000});await accessible(page,'form-abuse-refused-390',directory);await accessible(publicPage,'form-turnstile-interaction-390',directory);
  await row.getByRole('button',{name:'Erase payload',exact:true}).click();await expect(releaseButton).toBeDisabled();await expect(panel.getByText(email,{exact:false})).toHaveCount(0);await expect(panel.getByRole('region',{name:'Released enquiry receipt'})).toHaveCount(0);
  const [erased]=await readRefusals();
  assert.equal(erased.id,pending[0].id);
  assert.equal(erased.state,'erased');
  await expect(row).toContainText(erased.state);
  assert.deepEqual(JSON.parse(erased.values_json),{});
  await errors.check(directory,'form-abuse-native');await visitorErrors.check(directory,'form-abuse-public');console.log('PROBE FORM-002 browser: no pre-interaction third-party request or cookie; optional verification follows interaction; withdrawn publication refuses UI release and retains pending payload; erasure disables release');
 }finally{await visitor.close();await owner.close();}
}
