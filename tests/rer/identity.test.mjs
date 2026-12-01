import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { after, before, test } from 'node:test';
import { chromium } from '@playwright/test';
import { accessible } from './onboarding-journey.mjs';
import { browserAPI } from './browser-api.mjs';
import { freePort, freshCheckout } from './checkout.mjs';
import { devKey, openLink } from './sign-in.mjs';

// Base sign-in in a fresh checkout through the public rer commands: rer dev
// opens signed in, personas show Orbit's real role and field-access
// differences, an invitation is accepted through the email link, and a store
// from before the upgrade signs in. Screens at 1440 and 390, axe clean.
const evidence = process.env.ORBIT_EVIDENCE_DIR;
const widths = [1440, 390];
let checkout, browser;
before(async () => { checkout = await freshCheckout(); browser = await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']}); });
after(async () => { await browser?.close(); await checkout?.stop('dev'); await checkout?.close(); });
const exitOf = async (result, code, label) => { assert.equal(result.code, code, `${label}\n${result.output.slice(-1500)}`); return result.output; };
async function shot(page, name) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await accessible(page);
    if (evidence) { await mkdir(evidence, { recursive: true }); await page.screenshot({ path: join(evidence, `${name}-${width}.png`), fullPage: true }); }
  }
}
const enter = async (page, origin, as) => { await page.goto(`${origin}/signin?returnTo=${encodeURIComponent('/app/access')}`); await page.getByRole('link',{name:'Sign in as '+({owner:'Owner',seller:'Seller',collaborator:'Analyst collaborator'}[as]??as),exact:true}).click(); await page.waitForLoadState('networkidle'); };

test('AUTH-5 rer dev opens signed in, personas switch role and field access', { timeout: 30 * 60_000 }, async () => {
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  await exitOf(await checkout.rer(['setup', '--owner-email', 'owner@example.test', '--port', String(port), '--non-interactive']), 0, 'setup');
  const dev = await checkout.serve(['dev']), ready = await dev.ready, key = await devKey(checkout.root);
  try {
  assert.match(ready, /^RER_SIGNED_IN owner@example\.test$/m);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(openLink(ready));
  await page.waitForURL((url) => url.pathname === '/setup');
  await page.getByLabel('Your name').fill('Indra Identity');
  await page.getByLabel('Business name').fill('Identity journey');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await page.waitForURL(`${origin}/app`);
  await shot(page, 'owner-app');

  // Real records and personas: the seller is a full operator, the collaborator an invited analyst.
  const workbench = await browserAPI(page, '/api/v1/workbench');
  const created = await browserAPI(page, '/api/v1/workbench/opportunities', 'POST', { title: 'Persona renewal', companyName: 'Persona Co', contactName: 'Casey Persona', email: 'casey@persona.example', stageId: workbench.stages[0].id, valueCents: 900000 });
  const contact = (await browserAPI(page, `/api/v1/opportunities/${created.id}`)).opportunity.contacts[0];
  await browserAPI(page, `/api/v1/records/contact/${contact.id}`, 'PUT', { name: 'Casey Persona', email: 'casey@persona.example', phone: '+1 555 0199', job_title: 'Buyer' });
  const personas = await (await fetch(`${origin}/__dev/personas`, { headers: { 'x-rer-dev-key': key } })).json();
  assert.deepEqual(personas.map((persona) => [persona.as, persona.role ?? null]), [['owner', 'owner'], ['seller', 'admin'], ['collaborator', 'member'], ['signed-out', null]]);

  await enter(page, origin, 'seller');
  assert.deepEqual(await browserAPI(page, '/api/v2/access/class'), { access_class: 'native_full' });
  assert.deepEqual(await browserAPI(page, '/api/v2/access/pages'), { access_class: 'native_full', workspace: true, reports: true });
  assert.equal((await browserAPI(page, '/api/v2/workspaces/workspace/records/contact/' + contact.id)).fields.phone, '+1 555 0199', 'a full operator sees every field');
  await page.goto(`${origin}/app/contacts/${contact.id}`);
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some((input) => input.value === '+1 555 0199'));
  await shot(page, 'seller-contact');

  const note=await browserAPI(page,`/api/v1/records/opportunity/${created.id}/entries`,'POST',{kind:'note',text:'Internal account note',occurredAt:new Date().toISOString()});
  for(const type of ['form.submitted','meeting.booked'])await browserAPI(page, `/api/v1/workbench/opportunities/${created.id}/events`, 'POST', {type,subject:'Casey requested a renewal review',occurredAt:new Date().toISOString(),eventId:crypto.randomUUID(),contactId:contact.id});
  await enter(page, origin, 'collaborator');
  assert.deepEqual(await browserAPI(page, '/api/v2/access/class'), { access_class: 'collaborator' });
  assert.deepEqual(await browserAPI(page, '/api/v2/access/pages'), { access_class: 'collaborator', workspace: true, reports: true }, 'the Analyst profile reads the workspace and reports');
  assert.equal(await page.evaluate(async () => (await fetch('/api/v1/workbench')).status), 403, 'a collaborator has no native operator access');
  assert.equal(await page.evaluate(async () => (await fetch('/api/v1/contacts')).status), 404, 'a read no route serves is not found, as for a full operator');
  await page.setViewportSize({width:1440,height:900});
  // Analyst read views hydrate through the same scoped authority as their server documents.
  for(const path of ['/app','/app/opportunities',`/app/opportunities/${created.id}`,'/app/brief']){
    await page.goto(origin+path);
    await page.locator(path==='/app'?'[data-testid=now-queue]':path==='/app/brief'?'[data-testid=today-brief]':path.endsWith(created.id)?'[data-testid=record-details]':'.records-list h2').first().waitFor();
    assert.deepEqual(await page.getByRole('alert').allTextContents(),[]);
    await page.locator('nav.operator-nav').getByRole('link',{name:'Shared records',exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Tasks',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Write follow-up',exact:true}).count(),0);
    assert.equal(await page.getByRole('link',{name:'Plan this meeting',exact:true}).count(),0);
  }
  for(const [path,method,body] of [[`/api/v1/records/opportunity/${created.id}`,'PUT',{title:'Refused change'}],['/api/v1/today/seen','POST',{through:new Date().toISOString()}]]){
    const response=await page.context().request.fetch(origin+path,{method,headers:{Origin:origin},data:body});assert.equal(response.status(),403);
  }
  const analystDeal=(await browserAPI(page,`/api/v1/opportunities/${created.id}`)).opportunity;
  assert.equal(analystDeal.title,'Persona renewal');assert.equal(analystDeal.timeline.some(entry=>entry.id===note.id),false,'internal entries still require an explicit share');
  const collaboratorId = (await browserAPI(page, '/api/v2/access/workspaces/workspace/administration').catch(() => null))?.members;
  assert.equal(collaboratorId, undefined, 'a collaborator cannot administer access');

  // A fresh browser can accept only the person named by the local invitation, once.
  await enter(page,origin,'owner');
  await page.goto(origin+'/app/settings/team');
  const collaborators=page.getByRole('region',{name:'Collaborators',exact:true});
  const refresh=collaborators.getByRole('button',{name:'Refresh invitations and collaborators',exact:true});
  await refresh.waitFor();
  await collaborators.getByLabel('Collaborator email').fill('invited@persona.example');
  await collaborators.getByLabel('Starts as').selectOption('guest');
  await collaborators.getByRole('button',{name:'Create invitation',exact:true}).click();
  const invitationLink=await collaborators.getByRole('textbox',{name:'Invitation link',exact:true}).textContent();
  const visitor=await (await browser.newContext()).newPage();
  await visitor.goto(invitationLink);
  await visitor.getByRole('button',{name:'Accept invitation as invited@persona.example',exact:true}).click();
  await visitor.waitForURL(origin+'/app/shared-records');await visitor.getByText('No records match your current access.').waitFor();
  await page.route('**/api/v2/access/workspaces/workspace/administration',route=>route.fulfill({status:503,json:{error:'Collaborators temporarily unavailable.'}}),{times:1});
  await refresh.click();
  await collaborators.getByRole('alert').getByText('Collaborators temporarily unavailable.',{exact:true}).waitFor();
  assert.equal(await collaborators.getByText('Collaborator list refreshed.',{exact:true}).count(),0);
  await refresh.click();
  const grantee=collaborators.getByRole('combobox',{name:'Collaborator',exact:true});
  await grantee.getByRole('option',{name:'invited@persona.example',exact:true}).waitFor({state:'attached'});
  await collaborators.getByText('Collaborator list refreshed.',{exact:true}).waitFor();
  assert.equal((await browserAPI(visitor,'/auth/session')).operator.email,'invited@persona.example');
  assert.equal(await visitor.evaluate(async () => (await fetch('/api/v1/opportunities/now')).status),403,'a Guest gains no workspace read access');
  assert.equal((await visitor.request.get(origin+'/__dev/personas')).status(),404);
  assert.equal((await visitor.request.get(origin+'/auth/dev/enter?as=owner')).status(),404);
  assert.equal((await visitor.request.post(origin+'/auth/local/invitation',{headers:{Origin:origin},form:{invitation:new URL(invitationLink).searchParams.get('invitation')}})).status(),410);
  await shot(visitor, 'invitation-accepted');

  await grantee.selectOption({label:'invited@persona.example'});
  await collaborators.getByRole('combobox',{name:'Record type',exact:true}).selectOption('opportunity');
  await collaborators.getByLabel('Find by name').fill('Persona renewal');
  await collaborators.getByRole('combobox',{name:'Record',exact:true}).selectOption({label:'Persona renewal'});
  await collaborators.getByRole('checkbox',{name:'Title',exact:true}).check();
  await collaborators.getByRole('checkbox',{name:'Stage',exact:true}).check();
  await collaborators.getByRole('combobox',{name:'They may',exact:true}).selectOption('see');
  await collaborators.getByLabel('Why (kept with the grant)',{exact:true}).fill('Check the renewal handoff');
  await collaborators.getByRole('button',{name:'Share these fields',exact:true}).click();
  await collaborators.getByText(/Shared Persona renewal\./).waitFor();

  await visitor.getByLabel('Record type').selectOption('opportunity');
  await visitor.getByLabel('Search permitted fields').fill('Persona renewal');
  await visitor.getByRole('button',{name:'Persona renewal',exact:true}).click();
  await visitor.getByRole('region',{name:'Shared record details'}).getByText('Stage:',{exact:true}).waitFor();
  const sharedDealPath=`/api/v2/workspaces/workspace/records/opportunity/${created.id}`;
  assert.deepEqual(Object.keys((await browserAPI(visitor,sharedDealPath)).fields).sort(),['stage_id','title']);
  assert.equal(await visitor.evaluate(async path=>(await fetch(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Refused change'})})).status,sharedDealPath),403);
  await visitor.goto(origin+'/app/settings/data');
  await visitor.waitForURL(url=>url.pathname==='/app/shared-records');
  await visitor.context().close();

  // The checkout-authorized chooser still admits a pending Guest without an invitation link.
  await browserAPI(page,'/api/v2/access/workspaces/workspace/invitations','POST',{email:'pending@persona.example',role:'guest',expiresAt:new Date(Date.now()+86400000).toISOString()});
  await page.goto(`${origin}/signin?returnTo=${encodeURIComponent('/app/shared-records')}`);
  await page.getByRole('link',{name:'Sign in as pending@persona.example',exact:true}).click();
  await page.getByText('No records match your current access.').waitFor();
  assert.equal((await browserAPI(page,'/api/v2/access/workspaces')).length,1,'the pending Guest has accepted workspace membership');
  assert.equal(await page.evaluate(async () => (await fetch('/api/v1/opportunities/now')).status),403,'generic local admission preserves Guest restrictions');
  await shot(page, 'pending-guest-shared');
  // The Analyst's people are the owners of the deals it reads: never the accepted Guest's email, the dev seller or itself.
  await enter(page,origin,'collaborator');
  assert.deepEqual((await browserAPI(page,'/api/v1/settings')).operators.map(person=>person.display_name),[analystDeal.ownerName],'a collaborator sees only the owners of deals it reads');

  // The owner limits the analyst profile to two fields; the collaborator then sees only those.
  await enter(page, origin, 'owner');
  const members = (await browserAPI(page, '/api/v2/access/workspaces/workspace/administration')).members;
  assert.equal(members.find((member) => member.email === 'collaborator@dev.localhost').access_class, 'collaborator');
  await browserAPI(page, '/api/v2/access/workspaces/workspace/roles/analyst', 'PUT', { actions: ['graph.read', 'graph.search', 'analytics.read'], fields: ['name', 'email'] });
  await enter(page, origin, 'collaborator');
  const shared = await browserAPI(page, '/api/v2/workspaces/workspace/records/contact/' + contact.id);
  assert.deepEqual(Object.keys(shared.fields).sort(), ['email', 'name'], 'the collaborator sees only granted fields');
  await page.goto(`${origin}/app/shared-records?kind=contact&id=${contact.id}`);
  await page.getByRole('region', { name: 'Shared record details' }).waitFor();
  assert.equal(await page.getByText('+1 555 0199').count(), 0);
  await shot(page, 'collaborator-shared');

  // The person running Orbit switches this unlocked local browser to the full teammate.
  await enter(page,origin,'owner');
  await page.goto(origin+'/app/settings/team');
  const people=page.getByRole('region',{name:'People',exact:true});
  await people.getByLabel('Name',{exact:true}).fill('Morgan Local');
  await people.getByLabel('Email',{exact:true}).fill('morgan@persona.example');
  await people.getByRole('button',{name:'Invite',exact:true}).click();
  await people.getByRole('link',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Sign in as Morgan Local',exact:true}).click();
  await page.waitForURL(origin+'/app');
  assert.equal((await browserAPI(page,'/auth/session')).operator.email,'morgan@persona.example');
  assert.equal((await browserAPI(page,'/api/v2/access/class')).access_class,'native_full');
  assert.equal((await page.request.get(origin+'/__dev/personas')).status(),404,'the handed-over browser has only its teammate session');

  } finally { await checkout.stop('dev'); await dev.exited; }
});

test('AUTH-5 a store from before the upgrade keeps its people and signs in on Base', { timeout: 30 * 60_000 }, async () => {
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const capture = JSON.parse(await readFile(join(checkout.root, 'tests/fixtures/prior-auth/capture.json'), 'utf8'));
  await exitOf(await checkout.rer(['reset', '--yes']), 0, 'reset');
  // The captured pre-change store becomes this checkout's local database; setup applies only the new migrations.
  const d1 = join(checkout.root, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
  await mkdir(d1, { recursive: true });
  await writeFile(join(d1, '9ba2b04bf514d9facfd57ed57d849e77241a7adc99d1c1545d06688b43d84248.sqlite'), gunzipSync(await readFile(join(checkout.root, 'tests/fixtures/prior-auth/store.sqlite.gz'))));
  const setup = await exitOf(await checkout.rer(['setup', '--owner-email', capture.people.owner.email, '--port', String(port), '--non-interactive']), 0, 'setup over the prior store');
  assert.match(setup, /existing owner was kept/);
  const dev = await checkout.serve(['dev']), ready = await dev.ready, key = await devKey(checkout.root);
  try {
  assert.match(ready, new RegExp(`^RER_SIGNED_IN ${capture.people.owner.email}$`, 'm'));
  const owner = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await owner.goto(openLink(ready));
  await owner.waitForURL(`${origin}/app`);
  assert.equal((await browserAPI(owner, `/api/v1/opportunities/${capture.opportunityId}`)).opportunity.title, 'Prior renewal');
  await owner.goto(`${origin}/app/opportunities/${capture.opportunityId}`);
  await owner.getByText('Prior renewal').first().waitFor();
  await shot(owner, 'prior-owner');

  } finally { await checkout.stop('dev'); await dev.exited; }
});
