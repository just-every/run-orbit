import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {laterFiles,outcomes,ownHeaders,sellers} from '../support/pipedrive-files';

test('RECORD-008 MIGRATE-002 Pipedrive files keep their links, sellers and outcomes',async()=>{
 const f=await launchFixture();try{
  await laterFiles(f);
  await sellers(f);
  await outcomes(f);
  await ownHeaders(f);
 }finally{await f.dispose();}
});
