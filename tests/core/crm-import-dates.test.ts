import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {readCsvExport} from '../../scripts/csv-manifest';
import {sourceMoment} from '../../src/core/features/imports/source-time';
import {parseCsv} from '../../src/core/shared/csv';

test('RECORD-008 a date written in numbers alone is never guessed',()=>{
 for(const value of ['05/01/2027','05.01.2027','5-1-2027','05/01/27','12/01/2027 10:30','Tue 05/01/2027','10:30 05/01/2027'])assert.throws(()=>sourceMoment(value,'Europe/Berlin'),/does not say which number is the day/,value);
 assert.equal(sourceMoment('2027-01-05','Europe/Berlin'),'2027-01-04T23:00:00.000Z');
 assert.equal(sourceMoment('2027-01-05 10:30','Europe/Berlin'),'2027-01-05T09:30:00.000Z');
 assert.ok(sourceMoment('5 Jan 2027','UTC'));
});

test('RECORD-008 the manifest says which way round a file writes its dates',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'orbit-dates-'));
 try{
  await writeFile(join(folder,'Deals.csv'),'Record Id,Deal Name,Stage,Closing Date,Closed Time\n1,One,Open,05/01/2027,\n2,Two,Open,2027-02-03,"12/01/2027 10:30"\n3,Three,Open,,12.01.2027 10:30 +02:00\n4,Four,Open,13/01/2027,');
  const read=async(dates?:string)=>{
   await writeFile(join(folder,'manifest.json'),JSON.stringify({account:'Old CRM',files:[{kind:'deal',path:'Deals.csv',mapping:{title:'Deal Name',close_date:'Closing Date',closed_at:'Closed Time'},...dates?{dates}:{}}]}));
   return parseCsv((await readCsvExport(join(folder,'manifest.json'))).files[0].csv).slice(1).map(row=>row.slice(3));
  };
  await assert.rejects(read(),/^Error: Deals\.csv: the column “Closing Date” holds dates like 05\/01\/2027, which is 5 January or 1 May\. Add "dates": "day-first" or "dates": "month-first" to this file in the manifest\. Its own dates look day-first\.$/);
  assert.deepEqual(await read('day-first'),[['2027-01-05',''],['2027-02-03','2027-01-12 10:30:00'],['','2027-01-12T08:30:00.000Z'],['2027-01-13','']]);
  await assert.rejects(read('month-first'),/Deals\.csv row 5: 13\/01\/2027 in “Closing Date” cannot be month-first/);
 }finally{await rm(folder,{recursive:true,force:true});}
});
