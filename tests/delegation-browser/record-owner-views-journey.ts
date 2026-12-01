import {expect,type BrowserContext} from '@playwright/test';

type Seller={context:BrowserContext;id:string;name:string};

export async function recordOwnerViewsJourney([first,second]:[Seller,Seller],origin:string){
 const pages=await Promise.all([first.context.newPage(),second.context.newPage()]);
 const headers={Origin:origin};
 async function post(path:string,data:unknown,status:number){
  const response=await first.context.request.post(`/api/v1/records/${path}`,{headers,data});
  expect(response.status()).toBe(status);
  return response.json();
 }
 try{
  for(const [kind,plural] of [['contact','contacts'],['company','companies']] as const){
   const path=`/app/${plural}`,query='Orchard';
   const names=['Orchard East','Orchard West','Orchard Unassigned'];
   const [east,west,unassigned]=await Promise.all(names.map(name=>post(kind,{name},201)));
   const other=await post(kind,{name:'Warehouse North'},201);
   for(const [seller,ids] of [[first,[east.id,other.id]],[second,[west.id]]] as const){
    const review=await post('ownership/review',{kind,ids,ownerId:seller.id},200);
    const outcome=await post(`ownership/${review.id}/apply`,{},200);
    expect(outcome.items.every((item:{applied:boolean})=>item.applied)).toBe(true);
   }

   const rows=(page:(typeof pages)[number])=>page.locator('.records-list').getByRole('heading');
   for(const [page,mine] of [[pages[0],[names[0],'Warehouse North']],[pages[1],[names[1]]]] as const){
    await page.goto(path);
    await expect(page.getByRole('combobox',{name:'Owner',exact:true}).locator('option:checked')).toHaveText(`My ${plural}`);
    await expect.poll(async()=>(await rows(page).allTextContents()).sort()).toEqual(mine);
   }

   const page=pages[0],owner=page.getByRole('combobox',{name:'Owner',exact:true}),group=page.getByRole('combobox',{name:'Group by',exact:true});
   const search=page.getByRole('searchbox',{name:'Search records and timeline'});
   await search.fill(query);
   await expect(rows(page)).toHaveText([names[0]]);
   await owner.selectOption(second.id);
   await expect(rows(page)).toHaveText([names[1]]);
   await owner.selectOption({label:'Unassigned'});
   await expect(rows(page)).toHaveText([names[2]]);
   await owner.selectOption({label:'All'});
   await group.selectOption({label:'Owner'});
   const groupedRecords=async()=>{
    for(const [label,name] of [[first.name,names[0]],[second.name,names[1]],['Unassigned',names[2]]]){
     await expect(page.getByRole('region',{name:label,exact:true}).locator('.records-list').getByRole('heading')).toHaveText([name]);
    }
    await expect(rows(page)).toHaveCount(3);
   };
   await groupedRecords();

   const views=page.getByRole('region',{name:'Saved record views',exact:true});
   await views.locator('summary').click();
   await views.getByLabel('View name',{exact:true}).fill(`Orchard ${plural} by owner`);
   const saving=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/records/views'&&response.request().method()==='POST');
   await views.getByRole('button',{name:'Save new view',exact:true}).click();
   const response=await saving;
   expect(response.status()).toBe(201);
   const {view}=await response.json();
   expect(view).toMatchObject({kind,q:query,filters:{},groupBy:'owner'});
   // Open by saved ID alone so the view must restore its stored search, All scope and grouping.
   await page.goto(`${path}?saved=${view.id}`);
   await expect(search).toHaveValue(query);
   await expect(owner.locator('option:checked')).toHaveText('All');
   await expect(group).toHaveValue('owner');
   await groupedRecords();
   await page.reload();
   await groupedRecords();

   // Reopening the current view discards typing whose debounce has not reached the URL.
   await views.locator('summary').click();
   const reopen=views.getByRole('button',{name:'Reopen saved view',exact:true});
   await expect(reopen).toBeEnabled();
   const clockStart=new Date();
   await page.clock.install({time:clockStart});
   await page.clock.pauseAt(new Date(clockStart.getTime()+1000));
   try{
    await search.press('Control+a');
    await search.press('W');
    await expect(search).toHaveValue('W');
    expect(new URL(page.url()).searchParams.get('q')).toBe(query);
    await reopen.evaluate(button=>button.click());
    await expect(search).toHaveValue(query);
    await page.clock.runFor(500);
    expect(new URL(page.url()).searchParams.get('q')).toBe(query);
    await groupedRecords();
   }finally{await page.clock.resume();}

   const definition={kind,name:`My Orchard ${plural}`,visibility:'workspace',q:query,filters:{owner_id:'my'},columns:['name'],sort:{column:'name',direction:'asc'},groupBy:'owner'};
   const shared=await post('views',definition,201);
   for(const [seller,sellerPage,id,name] of [[first,pages[0],east.id,names[0]],[second,pages[1],west.id,names[1]]] as const){
    const read=await seller.context.request.get(`/api/v1/records/views/${shared.view.id}`);
    expect(read.status()).toBe(200);
    expect((await read.json()).records.map((record:{id:string})=>record.id)).toEqual([id]);
    await sellerPage.goto(`${path}?saved=${shared.view.id}`);
    await expect(sellerPage.getByRole('region',{name:seller.name,exact:true}).locator('.records-list').getByRole('heading')).toHaveText([name]);
    await expect(rows(sellerPage)).toHaveText([name]);
   }
   const legacy=await post('views',{...definition,name:`Legacy ${plural}`,filters:{},groupBy:undefined},201);
   await page.goto(`${path}?saved=${legacy.view.id}`);
   await page.waitForURL(url=>url.searchParams.get('owner')==='all',{waitUntil:'commit'});
   await expect(owner.locator('option:checked')).toHaveText('All');
   await expect(group).toHaveValue('');
   await expect.poll(async()=>(await rows(page).allTextContents()).sort()).toEqual([...names].sort());
   await owner.selectOption({label:'Unassigned'});
   await group.selectOption({label:'Owner'});
   await expect(page.getByRole('region',{name:'Unassigned',exact:true}).locator('.records-list').getByRole('heading')).toHaveText([names[2]]);
   const scoped=await first.context.request.get(`/api/v1/records/${kind}?q=${query}&owner_id=unassigned`);
   expect((await scoped.json()).records.map((record:{id:string})=>record.id)).toEqual([unassigned.id]);
  }
 }finally{
  await Promise.all(pages.map(page=>page.close()));
 }
}
