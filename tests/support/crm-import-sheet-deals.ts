import assert from 'node:assert/strict';
import {json,finish} from './crm-import-flow';
import {defaultMapping,type ImportInput} from '../../src/core/features/imports/contracts';

/** A firm's own sheet holds years of won and lost work. Its past keeps its outcome and its date, and no date is guessed. */
export async function sheetDealsFlow(f:any){
 const file=(kind:'company'|'deal',rows:string[]):ImportInput['files'][number]=>({kind,name:`sheet-${kind}.csv`,csv:rows.join('\r\n'),mapping:defaultMapping('csv',kind,rows[0].split(',')),separator:';'});
 const deals=['id,title,company_ids,stage,amount,close date,status,created',
  'd1,Books 2024,c1,Any,1200,2024-04-03,Won,2024-03-20','d2,Payroll 2024,c1,Any,720,2024-05-09,lost,','d3,VAT now,c1,Any,960,,open,',
  'd4,Slash date,c1,Any,300,03/04/2024,won,','d5,Won with no date,c1,Any,300,,won,','d6,Written month,c1,Any,650,3 Apr 23,won,'];
 const source:ImportInput={vendor:'csv',account:'Sheet of deals',files:[file('company',['id,name','c1,Sheet Firm']),file('deal',deals)],stages:{Any:f.stage},contactability:'mapped_permission'};
 assert.equal(source.files[1].mapping.status,'status');assert.equal(source.files[1].mapping.created_at,'created');
 const dry=await json(await f.request('imports/dry-run','POST',source));
 const row=(title:string)=>dry.rows.find((item:any)=>item.displayName===title);
 assert.equal(dry.counts.rejected,1);assert.match(dry.rows.find((item:any)=>item.kind==='deal'&&item.location.row===5).reason,/03\/04\/2024.*YYYY-MM-DD/);
 assert.match(JSON.stringify(row('Won with no date')),/no close date/i);
 await finish(f,dry);
 const saved=async(title:string)=>await f.db.prepare('SELECT lifecycle,closed_at,created_at,expected_close_at FROM opportunities WHERE title=?').bind(title).first();
 const won=await saved('Books 2024');assert.equal(won.lifecycle,'won');assert.equal(won.closed_at.slice(0,10),'2024-04-03');assert.equal(won.created_at.slice(0,10),'2024-03-20');
 const lost=await saved('Payroll 2024');assert.equal(lost.lifecycle,'lost');assert.equal(lost.closed_at.slice(0,10),'2024-05-09');
 const open=await saved('VAT now');assert.equal(open.lifecycle,'open');assert.equal(open.closed_at,null);
 assert.equal((await saved('Won with no date')).closed_at,null,'An unknown close date stays unknown');
 assert.equal((await saved('Written month')).closed_at.slice(0,10),'2023-04-03');
 await finish(f,dry,'undo');assert.equal(await saved('Books 2024'),null);
}
