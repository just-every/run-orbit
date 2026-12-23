import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readHubSpotExport} from '../../scripts/hubspot-export';
import {moveReceipt, prepareMove} from '../../scripts/move-hubspot';
import {launchFixture} from './launch-fixture';
import {json} from './crm-import-flow';

/** Two pipelines that share the label “Offer sent”, as two HubSpot pipelines usually do. */
export async function hubSpotTwoPipelines(){
 const dir = await mkdtemp(join(tmpdir(),'hubspot-pipelines-')), f = await launchFixture();
 try {
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  await f.db.prepare("DELETE FROM first_run_setup WHERE id='workspace'").run();
  await json(await f.request('setup','POST',{ownerName:'Ana Owner',name:'Two pipelines',timezone:'UTC',currency:'USD',stages:'Offer\nYearly'}));
  const {stages:[site,care]} = await json(await f.request('settings'));
  const to = (stage:{name:string;pipeline_name:string}) => ({pipeline:stage.pipeline_name,stage:stage.name});
  await writeFile(join(dir,'companies.csv'),'Record ID,Company name\n1,Studio');
  await writeFile(join(dir,'contacts.csv'),'Record ID,Email\n10,two@example.test');
  await writeFile(join(dir,'deals.csv'),['Record ID,Deal name,Deal stage,Pipeline,Amount,Deal Status,Associated Company IDs,Associated Contact IDs',
   '20,New site,Offer sent,Websites,100,Open,1,10','21,Yearly care,Offer sent,Care plans,45,Open,1,10','22,Old care,Stopped,Care plans,45,Lost,1,10'].join('\n'));
  const read = async (stages:object) => {
   await writeFile(join(dir,'manifest.json'),JSON.stringify({account:'Two pipelines',currency:'USD',files:{company:'companies.csv',contact:'contacts.csv',deal:'deals.csv'},stages}));
   return readHubSpotExport(join(dir,'manifest.json'));
  };
  await assert.rejects(read({'Offer sent':to(site),Stopped:to(care)}),/"Websites \/ Offer sent" and "Care plans \/ Offer sent"/);
  const source = await read({'Websites / Offer sent':to(site),'Care plans / Offer sent':to(care),Stopped:to(care)});
  await moveReceipt(f.request,source,await prepareMove(f.request,source,false),true);
  const deals = (await f.db.prepare("SELECT title,stage_id,lifecycle FROM opportunities WHERE title IN('New site','Yearly care','Old care') ORDER BY title").all()).results;
  assert.deepEqual(deals,[['New site',site.id,'open'],['Old care',care.id,'lost'],['Yearly care',care.id,'open']].map(([title,stage_id,lifecycle])=>({title,stage_id,lifecycle})));
 } finally {await f.dispose(); await rm(dir,{recursive:true,force:true});}
}
