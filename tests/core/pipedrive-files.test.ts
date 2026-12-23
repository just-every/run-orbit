import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {laterFiles,sellers} from '../support/pipedrive-files';

test('RECORD-008 MIGRATE-002 Pipedrive files keep their links and sellers',async()=>{
 const f=await launchFixture();try{
  await laterFiles(f);
  await sellers(f);
 }finally{await f.dispose();}
});
