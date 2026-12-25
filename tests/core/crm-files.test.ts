import {test} from 'node:test';
import {launchFixture} from '../support/launch-fixture';
import {dateOrder,numericDates} from '../support/import-dates-proof';
import {laterFiles,outcomes,ownHeaders,sellers,wordsAndHours} from '../support/pipedrive-files';
import {activities,closedDeals,currencies,dealOwners,leadAndContact,mailStops,noteWords,websites} from '../support/spreadsheet-import';
import {staleDeal} from '../support/stale-deal-proof';
import {undoAfterTimer} from '../support/timer-undo-proof';

test('RECORD-008 RECORD-016 OPP-007 files from another CRM keep their links, sellers, outcomes, money, hours and stops, and what only the timer moved goes back with them',async()=>{
 await noteWords();numericDates();await dateOrder();
 const f=await launchFixture();try{
  for(const proof of [activities,closedDeals,websites,currencies,dealOwners,leadAndContact,mailStops])await proof(f);
  await undoAfterTimer(f);
  for(const proof of [laterFiles,sellers,outcomes,ownHeaders,wordsAndHours])await proof(f);
  await staleDeal(f);
 }finally{await f.dispose();}
});
