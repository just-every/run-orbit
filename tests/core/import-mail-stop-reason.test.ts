import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {launchFixture} from '../support/launch-fixture';
import {finish,json} from '../support/crm-import-flow';
import {DoNotContactReason} from '../../src/core/features/operator/ui/do-not-contact-reason';
import type {ImportInput} from '../../src/core/features/imports/contracts';

test('RECORD-008 an imported opt-out is told from a permission the file never gave',async()=>{
 const f=await launchFixture();
 try{
  const input:ImportInput={vendor:'csv',account:'Old CRM',files:[
   {kind:'contact',name:'contacts.csv',csv:'id,name,email,out,permission,bounce\nk1,Asked,asked@example.com,true,,\nk2,Bounced,bounced@example.com,,,550 mailbox unknown\nk3,Listed,listed@example.com,,,\nk4,Unknown,unknown@example.com,false,,\nk5,Agreed,agreed@example.com,,subscribed,\nk6,Asked without address,,true,,',mapping:{id:'id',name:'name',email:'email',dnc:'out',permission:'permission',bounce:'bounce'},separator:';'},
   {kind:'suppression',name:'list.csv',csv:'id,email,reason\ns1,listed@example.com,Bounced',mapping:{id:'id',email:'email',reason:'reason'},separator:';'}],
   stages:{},contactability:'mapped_permission'};
  await finish(f,await json(await f.request('imports/dry-run','POST',input)));
  const people=(await f.db.prepare('SELECT name,contactability,custom_fields_json FROM contacts ORDER BY name').all<{name:string;contactability:string;custom_fields_json:string}>()).results;
  assert.deepEqual(people.map(person=>[person.name,person.contactability,JSON.parse(JSON.parse(person.custom_fields_json).import_source).mailStop]),[
   ['Agreed','contactable',undefined],['Asked','do_not_contact','asked'],['Asked without address','do_not_contact','asked'],['Bounced','do_not_contact','held'],['Listed','do_not_contact','held'],['Unknown','do_not_contact','unknown']]);
  const says=(name:string)=>renderToStaticMarkup(createElement(DoNotContactReason,{record:people.find(person=>person.name===name)!}));
  assert.match(says('Asked'),/The file said they asked for no email\./);
  assert.match(says('Unknown'),/The file did not say whether they agreed to email\./);
 }finally{await f.dispose();}
});
