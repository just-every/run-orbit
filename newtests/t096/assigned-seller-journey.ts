import assert from 'node:assert/strict';
import {chromium,expect,type BrowserContext,type Page} from '@playwright/test';
import {isolateBrowserTemp} from '../../tests/support/browser-temp.mjs';
import {emittedWorker} from './emitted-fixture';
import {signIn} from './fixture';
import {accessPath,nativePath,sharedPath,teamEmail,teamOperatorFixture} from './team-operator-fixture';

const sellersPath=`${accessPath}/sellers`;
const dealsPath=`${nativePath}/opportunity`;
const nowPath='/api/v1/opportunities/now';
const dealPage='/app/opportunities';
type Deal={id:string;title:string};

export async function assignedSellerJourney() {
  isolateBrowserTemp();
  const t=await teamOperatorFixture();
  let worker:Awaited<ReturnType<typeof emittedWorker>>|undefined;
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  try {
    const {f,peer,call}=t;
    const repEmail=teamEmail('assigned-seller');
    await call(f.cookie,'/api/v1/settings/operators','POST',{email:repEmail,displayName:'Casey Lane'},201);
    const rep=await signIn(f.db,repEmail);
    const company=await call(f.cookie,`${nativePath}/company`,'POST',{name:'Independent company'},201);
    async function seedDeal(title:string,owner_id:string|null,company_id?:string):Promise<Deal>{
      const {id}=await call(f.cookie,dealsPath,'POST',{title,stage_id:f.stage,owner_id,company_id,value_cents:12000},201);
      await f.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Customer reply' WHERE id=?").bind(id).run();
      return {id,title};
    }
    const west=await seedDeal('West renewal',peer.operator.operatorId,company.id);
    const east=await seedDeal('East expansion',rep.operator.operatorId);
    const shared=await seedDeal('Shared pilot',f.operator.operatorId);
    const unassigned=await seedDeal('Unassigned contract',null);

    worker=await emittedWorker(f.target);
    const origin=worker.origin;
    browser=await chromium.launch({headless:true,executablePath:process.env.ORBIT_CHROMIUM_EXECUTABLE,
      args:['--no-sandbox','--use-mock-keychain','--password-store=basic','--disable-gpu',...worker.browserArgs]});
    const signed=async(cookie:string,width:number)=>{
      const context=await browser!.newContext({baseURL:origin,viewport:{width,height:900},ignoreHTTPSErrors:true});
      const split=cookie.indexOf('=');
      await context.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
      return context;
    };
    const owner=await signed(f.cookie,1440),first=await signed(peer.cookie,1440),second=await signed(rep.cookie,390);
    const settings=await owner.newPage(),westPage=await first.newPage(),eastPage=await second.newPage();
    async function json(context:BrowserContext,path:string,status=200,method='GET',data?:unknown) {
      const response=await context.request.fetch(path,{method,data,headers:{Origin:origin}});
      assert.equal(response.status(),status,`${method} ${path}: ${await response.text()}`);
      return await response.json();
    }
    async function checkReads(context:BrowserContext,visible:Deal[],hidden:Deal[]) {
      const ids=visible.map(deal=>deal.id).sort();
      const queue=await json(context,nowPath);
      assert.deepEqual(queue.opportunities.map((deal:Deal)=>deal.id).sort(),ids);
      assert.ok(queue.facets.owners.every((owner:{id:string|null})=>owner.id!==null));
      assert.deepEqual((await json(context,dealsPath)).records.map((deal:Deal)=>deal.id).sort(),ids);
      assert.deepEqual((await json(context,`${sharedPath}?kind=opportunity`)).items.map((deal:{ref:Deal})=>deal.ref.id).sort(),ids);
      for(const deal of visible){
        assert.equal((await json(context,`${dealsPath}/${deal.id}`)).record.title,deal.title);
        assert.equal((await json(context,`/api/v1/opportunities/${deal.id}`)).opportunity.title,deal.title);
      }
      for(const deal of hidden){
        await json(context,`${dealsPath}/${deal.id}`,404);
        await json(context,`/api/v1/opportunities/${deal.id}`,404);
        await json(context,`${sharedPath}/opportunity/${deal.id}`,403);
        assert.deepEqual((await json(context,`${dealsPath}?q=${encodeURIComponent(deal.title)}`)).records,[]);
      }
    }
    async function checkPages(page:Page,visible:Deal[],hidden:Deal[]) {
      const document=await page.goto('/app');
      const html=await document!.text();
      const queue=page.getByRole('region',{name:'NOW',exact:true});
      await expect(queue.getByRole('link',{name:/^Open /})).toHaveCount(visible.length);
      for(const deal of visible) {
        await expect(queue.getByRole('link',{name:`Open ${deal.title}`,exact:true})).toBeVisible();
        assert.ok(html.includes(deal.title),'Server-rendered NOW contains the visible deal');
      }
      for(const deal of hidden)assert.ok(!html.includes(deal.title),'Server-rendered NOW omits the hidden deal');
      await page.goto(dealPage);
      await expect(page.getByRole('heading',{name:'Records',exact:true})).toBeVisible();
      for(const deal of visible)await expect(page.locator(`a[href="${dealPage}/${deal.id}"]`)).toBeVisible();
      for(const deal of hidden)await expect(page.locator(`a[href="${dealPage}/${deal.id}"]`)).toHaveCount(0);
    }

    assert.equal((await json(first,'/api/v2/access/class')).access_class,'native_full');
    await json(first,`${sellersPath}/${peer.operator.operatorId}/profile`,403,'PUT',{role:'assigned_seller'});
    await json(owner,`${sellersPath}/${f.operator.operatorId}/profile`,400,'PUT',{role:'assigned_seller'});
    await settings.goto('/app/settings/team');
    const access=settings.getByRole('region',{name:'Deal access',exact:true});
    for(const email of [peer.operator.email,repEmail]){
      await access.getByRole('combobox',{name:`Deal access for ${email}`,exact:true}).selectOption('assigned_seller');
      await expect(access.getByRole('status')).toHaveText('Deal access updated.');
      await expect(access.getByRole('combobox',{name:`Deal access for ${email}`,exact:true})).toBeEnabled();
    }

    assert.equal((await json(first,'/auth/session')).operator.role,'member');
    assert.equal((await json(owner,'/auth/session')).operator.role,'owner');
    await checkReads(first,[west],[east,shared,unassigned]);
    await checkReads(second,[east],[west,shared,unassigned]);
    await checkPages(westPage,[west],[east,shared,unassigned]);
    await checkPages(eastPage,[east],[west,shared,unassigned]);
    const detail=await json(first,`${dealsPath}/${west.id}`);
    assert.equal(detail.company,null,'Deal assignment confers no access to the linked company');
    assert.equal(detail.record.company_id,null);
    await json(first,`${nativePath}/company/${company.id}`,403);
    await json(first,`${dealsPath}/${east.id}`,403,'PATCH',{changes:{title:'Forbidden edit'}});
    await json(first,`${dealsPath}/${west.id}`,400,'PATCH',{changes:{owner_id:rep.operator.operatorId}});
    await json(second,`${sellersPath}/shares`,403,'POST',{operatorId:rep.operator.operatorId,dealId:west.id,purpose:'Self escalation'});

    await westPage.goto(`${dealPage}/${east.id}`);
    await expect(westPage.getByRole('alert')).toContainText('This opportunity does not exist.');
    await westPage.goto(`${dealPage}/${west.id}`);
    const title=westPage.getByLabel('Opportunity title',{exact:true});
    await expect(title).toHaveValue(west.title);
    const saved=westPage.waitForResponse(response=>new URL(response.url()).pathname===`${dealsPath}/${west.id}`&&response.request().method()==='PATCH'&&response.ok());
    const newTitle='West renewal reviewed';
    await title.fill(newTitle);
    await title.press('Tab');
    await saved;
    assert.equal((await json(owner,`${dealsPath}/${west.id}`)).record.title,newTitle);
    west.title=newTitle;

    await access.getByLabel('Seller',{exact:true}).selectOption(peer.operator.operatorId);
    await access.getByLabel('Find a deal',{exact:true}).fill(shared.title);
    await access.getByLabel('Deal to share',{exact:true}).selectOption(shared.id);
    await access.getByLabel('Reason for sharing',{exact:true}).fill('Help with the pilot');
    await access.getByRole('button',{name:'Share deal',exact:true}).click();
    await expect(access.getByRole('status')).toHaveText('Deal shared.');
    await checkReads(first,[west,shared],[east,unassigned]);
    await checkPages(westPage,[west,shared],[east,unassigned]);
    await checkReads(second,[east],[west,shared,unassigned]);

    await json(owner,`${dealsPath}/${west.id}`,200,'PATCH',{changes:{owner_id:rep.operator.operatorId},base:{owner_id:peer.operator.operatorId}});
    await checkReads(first,[shared],[west,east,unassigned]);
    await checkReads(second,[west,east],[shared,unassigned]);
    await checkPages(westPage,[shared],[west,east,unassigned]);
    await checkPages(eastPage,[west,east],[shared,unassigned]);
    await westPage.goto(`${dealPage}/${west.id}`);
    await expect(westPage.getByRole('alert')).toContainText('This opportunity does not exist.');
    await eastPage.goto(`${dealPage}/${west.id}`);
    await expect(eastPage.getByLabel('Opportunity title',{exact:true})).toHaveValue(west.title);
    assert.equal((await json(owner,dealsPath)).records.length,4);

    await access.getByRole('button',{name:'Revoke deal share',exact:true}).click();
    await expect(access.getByRole('status')).toHaveText('Deal share revoked.');
    await checkReads(first,[],[west,east,shared,unassigned]);
    console.log('PROBE TEAM-005: two signed-in sellers, assigned and shared deals, scoped browser and API reads, and next-request loss of access after reassignment or revocation.');
  } finally {
    await browser?.close();
    await worker?.dispose();
    await t.close();
  }
}
