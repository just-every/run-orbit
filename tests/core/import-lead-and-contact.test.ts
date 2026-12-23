import assert from 'node:assert/strict';
import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import type {ImportInput} from '../../src/core/features/imports/contracts';

test('RECORD-008 a lead who is already an imported contact does not stop the import',async()=>{
 const f=await launchFixture();
 try{
  const file=(name:string,rows:string):ImportInput=>({vendor:'csv',account:'Old CRM',files:[{kind:'contact',name,csv:`id,name,email,owner\n${rows}`,mapping:{id:'id',name:'name',email:'email',owner:'owner'},separator:';'}],owners:{Ana:f.actor,Rui:null},stages:{},contactability:'confirmed_contactable'});
  const contacts=file('contacts.csv','c1,Niamh Kelleher,niamh@example.com,Ana'),leads=file('leads.csv','l1,Niamh Kelleher,niamh@example.com,Rui\nl2,Ines Falk,ines@example.com,Ana');
  await finish(f,await json(await f.request('imports/dry-run','POST',contacts)));
  const review=await json(await f.request('imports/dry-run','POST',leads));
  assert.equal((await finish(f,review)).job.state,'completed');
  const owners=async()=>(await f.db.prepare("SELECT c.name,x.owner_id FROM contacts c JOIN record_ownership x ON x.record_type='contact' AND x.record_id=c.id WHERE c.email IN('niamh@example.com','ines@example.com') ORDER BY c.name").all()).results.map(row=>Object.values(row));
  const expected=[['Ines Falk',f.actor],['Niamh Kelleher',f.actor]];
  assert.deepEqual(await owners(),expected,'The row that set the owner keeps its say');
  await finish(f,await json(await f.request('imports/dry-run','POST',contacts)));
  assert.deepEqual(await owners(),expected,'Importing the first file again changes nothing');
 }finally{await f.dispose();}
});
