import {expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {authenticateOperator} from '../e2e/operator-session.mjs';

/** Prove the native Settings lifecycle and the standalone API it configures. */
export async function proveIntegrationsApiGuide(page,info){
 await authenticateOperator(page.context(),{owner:true});
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/app/settings/integrations',{waitUntil:'networkidle'});
 const response=await page.request.get('/api/v1/settings/products');
 expect(response.status()).toBe(200);
 const {products}=await response.json();
 for(const product of products){
  const connected=product.state==='connected'||product.state==='receiving';
  for(const name of product.products){
   const key=({'Slack':'slack','Calendly':'calendly','Cal.com':'calcom','Mailchimp':'mailchimp'})[name];
   if(!key)continue;
   const row=page.locator(`[data-product="${key}"]`);
   await expect(row).toBeVisible();
   await expect(row).toContainText(product.job);
   await expect(row.locator('xpath=ancestor::section[1]')).toHaveAttribute('aria-labelledby',connected?'integrations-connected':'integrations-not-connected');
   // Its existing setup action still opens the corresponding inline panel.
   const action=row.getByRole('button').first();await action.click();
   await expect(page.locator(`#integration-${key}`)).toBeVisible();await action.click();
  }
 }
 const calls=await page.request.get('/api/v1/calls/settings');
 const configured=calls.ok()?(await calls.json()).configured:null;
 await expect(page.locator('[data-product="twilio"]').locator('xpath=ancestor::section[1]')).toHaveAttribute('aria-labelledby',configured===null?'integrations-status-unavailable':configured?'integrations-connected':'integrations-not-connected');
 const access=page.getByRole('region',{name:'API access',exact:true});
 const name='Reporting lifecycle';
 const nativePath='/api/v1/settings/api-credentials';
 const {records}=await (await page.request.get('/api/v1/records/opportunity')).json();
 const deal=records.find(record=>record.title==='Ordering proof X');
 const outside=records.find(record=>record.title==='Ordering proof Y');
 expect(Boolean(deal&&outside),'The workspace has two distinct deals for the scope check').toBe(true);
 // The secure session cookie remains for native actions. Bearer requests explicitly omit it.
 await page.context().setExtraHTTPHeaders({});
 const bearerCookies=[];
 page.on('request',request=>{
  if(new URL(request.url()).pathname.startsWith('/api/rest/v1/deals'))bearerCookies.push(request.headerValue('cookie').then(Boolean));
 });
 await page.clock.setFixedTime(new Date(Date.now()+100*86_400_000));
 await access.getByRole('button',{name:'New API credential',exact:true}).click();
 const form=access.getByRole('form',{name:'Issue API credential'});
 await form.getByLabel('Credential name').fill(name);
 await form.getByLabel('Principal').selectOption({label:'API guide owner (synthetic-orbit-api-owner@example.test)'});
 await access.getByRole('searchbox',{name:'Find deals'}).fill(deal.title);
 await access.getByRole('button',{name:'Search deals',exact:true}).click();
 await expect(form.getByRole('checkbox',{name:outside.title,exact:true})).toHaveCount(0);
 await form.getByRole('checkbox',{name:deal.title,exact:true}).check();
 await form.getByRole('checkbox',{name:'Deal title',exact:true}).check();
 await expect(form.getByLabel('Expires in (days)')).toHaveValue('30');
 await form.getByLabel('Expires in (days)').fill('90');
 const issued=page.waitForResponse(response=>new URL(response.url()).pathname===nativePath&&response.request().method()==='POST');
 await form.getByRole('button',{name:'Issue credential',exact:true}).click();
 const issueResponse=await issued;
 expect(issueResponse.status()).toBe(201);
 expect(issueResponse.headers()['cache-control']).toContain('no-store');

 function secretVisible(){
  return access.getByRole('region',{name:'Secret for '+name}).getByLabel('API credential secret',{exact:true});
 }
 const captureSecret=async slot=>{
  await expect(secretVisible()).toBeVisible();
  // Keep secret values in the page, out of assertions, traces and retained artifacts.
  expect(await secretVisible().evaluate((input,key)=>{
   window[key]=input.value;
   return input.value.length>0;
  },slot)).toBe(true);
 };
 const bearerRead=(slot,id,fields='')=>page.evaluate(async({slot,id,fields})=>{
  const path='/api/rest/v1/deals'+(id?'/'+encodeURIComponent(id):'');
  const response=await fetch(path+fields,{credentials:'omit',headers:{Authorization:'Bearer '+window[slot]}});
  return {status:response.status,data:response.ok?await response.json():null};
 },{slot,id,fields});

 await captureSecret('originalCredentialSecret');
 await access.getByRole('button',{name:'Done',exact:true}).click();
 await expect(secretVisible()).toHaveCount(0);
 const row=access.getByRole('list',{name:'API credentials',exact:true}).getByRole('listitem').filter({has:page.getByText(name,{exact:true})});
 await expect(row).toContainText('Principal: API guide owner');
 expect(await bearerRead('originalCredentialSecret',deal.id)).toEqual({status:200,data:{deal:{id:deal.id,title:deal.title}}});
 expect((await bearerRead('originalCredentialSecret',deal.id,'?fields=value_cents')).status).toBe(403);
 expect((await bearerRead('originalCredentialSecret',outside.id)).status).toBe(403);
 const list=await bearerRead('originalCredentialSecret',null);
 expect(list.status).toBe(200);
 expect(list.data.deals).toEqual([{id:deal.id,title:deal.title}]);
 await row.getByText('Scope',{exact:true}).click();
 await expect(row.getByText('Fields: Deal title')).toBeVisible();
 await expect(row.getByRole('link',{name:deal.title})).toHaveAttribute('href','/app/opportunities/'+deal.id);

 const revoke=row.getByRole('button',{name:'Revoke '+name,exact:true});
 let releaseRefresh;
 const refreshHeld=new Promise(resolve=>{releaseRefresh=resolve;});
 const holdRefresh=async route=>{
  if(route.request().method()==='GET')await refreshHeld;
  await route.continue();
 };
 await page.route('**'+nativePath,holdRefresh);
 try{
  await row.getByRole('button',{name:'Rotate '+name,exact:true}).click();
  await row.getByRole('button',{name:'Confirm rotation',exact:true}).click();
  await captureSecret('replacementCredentialSecret');
  await access.getByRole('button',{name:'Done',exact:true}).click();
  await expect(secretVisible()).toHaveCount(0);
  await expect(revoke).toBeDisabled();
 }finally{
  releaseRefresh();
  await page.unroute('**'+nativePath,holdRefresh);
 }
 await expect(revoke).toBeEnabled();
 expect((await bearerRead('originalCredentialSecret',deal.id)).status).toBe(401);
 expect(await bearerRead('replacementCredentialSecret',deal.id)).toEqual({status:200,data:{deal:{id:deal.id,title:deal.title}}});

 const metadata=await page.evaluate(async name=>{
  const response=await fetch('/api/v1/settings/api-credentials');
  const text=await response.text();
  const credential=JSON.parse(text).credentials.find(row=>row.name===name);
  return {revision:credential.revision,days:(Date.parse(credential.expiresAt)-Date.parse(credential.createdAt))/86_400_000,
   withoutSecrets:!text.includes(window.originalCredentialSecret)&&!text.includes(window.replacementCredentialSecret)};
 },name);
 expect(metadata).toEqual({revision:2,days:90,withoutSecrets:true});
 await revoke.click();
 await row.getByRole('button',{name:'Confirm revocation',exact:true}).click();
 await expect(row).toContainText('Revoked');
 expect((await bearerRead('replacementCredentialSecret',deal.id)).status).toBe(401);
 expect(await Promise.all(bearerCookies)).toEqual(Array(7).fill(false));

 await page.reload();
 await expect(row).toContainText('Revoked');
 await expect(secretVisible()).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('integrations-1440.png'),fullPage:true});
 await access.getByRole('link',{name:'Create and use a read credential'}).click();
 await expect(page).toHaveURL(/\/docs\/api-credentials$/);
 await expect(page.getByRole('heading',{name:'Read deals with an API credential',exact:true})).toBeVisible();
 await page.screenshot({path:info.outputPath('api-guide-1440.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:info.outputPath('api-guide-390.png'),fullPage:true});
 await page.goto('/app/settings/integrations',{waitUntil:'networkidle'});
 await row.waitFor();
 await access.getByRole('button',{name:'New API credential',exact:true}).click();
 await expect(form).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('integrations-390.png'),fullPage:true});

 await page.context().clearCookies();
 await authenticateOperator(page.context(),{colleague:true});
 await page.reload();
 await expect(access.getByText('The installation owner manages API credentials.')).toBeVisible();
 await expect(access.getByRole('button',{name:'New API credential',exact:true})).toHaveCount(0);
 expect((await page.request.get(nativePath)).status()).toBe(403);
 const receipt=info.outputPath('api-guide-receipt.json');
 await writeFile(receipt,JSON.stringify({scopedRead:200,fieldAndRecordRefusal:403,oldAfterRotation:401,replacementAfterRevoke:401,ownerOnly:403,bearerRequestsCarryNativeCookie:false},null,2)+'\n');
 await info.attach('api-guide-receipt.json',{contentType:'application/json',path:receipt});
}
