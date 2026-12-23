import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {laterFiles} from '../support/pipedrive-files';

test('RECORD-008 MIGRATE-002 a later Pipedrive file reaches the records an earlier one brought',async()=>{
 const f=await launchFixture();try{await laterFiles(f);}finally{await f.dispose();}
});
