import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import type {ImportInput} from '../../src/core/features/imports/contracts';

const companies='id,name,website\n1,Plain,plain.example.test\n2,Home page,https://www.home.example.test/\n3,Deep page,http://deep.example.test/trade?ref=fair\n4,None,\n5,Not an address,ask Maria\n6,Twice,https://twice.example.test\n7,Twice again,www.twice.example.test';
const contacts='id,email,company_id\n10,ana@home.example.test,2';

test('RECORD-008 a company comes in by the website address another system exported',async()=>{
 const f=await launchFixture();
 try{
  const source:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'company',name:'companies.csv',csv:companies,mapping:{id:'id',name:'name',domain:'website'},separator:';'},
   {kind:'contact',name:'contacts.csv',csv:contacts,mapping:{id:'id',email:'email',company_ids:'company_id'},separator:';'},
  ],stages:{},contactability:'mapped_permission'};
  const review=await json(await f.request('imports/dry-run','POST',source));
  // An address nobody can read and one firm entered twice still wait for a person.
  assert.deepEqual(review.rows.filter((row:any)=>row.status==='rejected').map((row:any)=>row.location.row),[6,7,8]);
  await finish(f,review);
  assert.deepEqual((await f.db.prepare('SELECT name,primary_domain FROM companies ORDER BY name').all()).results.map(row=>({...row})),[
   {name:'Deep page',primary_domain:'deep.example.test'},{name:'Home page',primary_domain:'home.example.test'},
   {name:'None',primary_domain:null},{name:'Plain',primary_domain:'plain.example.test'}]);
  assert.equal(await f.db.prepare("SELECT c.name FROM contacts p JOIN companies c ON c.id=p.company_id WHERE p.email='ana@home.example.test'").first('name'),'Home page');
 }finally{await f.dispose();}
});
