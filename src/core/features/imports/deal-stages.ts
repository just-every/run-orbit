import {parseCsv} from '../../shared/csv';
import type {ImportInput} from './contracts';

export type DealOutcome='open'|'won'|'lost';

/** The stages a deals file uses, in the order they first appear. */
export function sourceStages(files:ImportInput['files']){
 const deals=files.find(file=>file.kind==='deal');if(!deals?.mapping.stage)return [];
 const [headers=[],...rows]=parseCsv(deals.csv.replace(/^\uFEFF/,'')),column=headers.indexOf(deals.mapping.stage);
 return column<0?[]:[...new Set(rows.map(row=>row[column]))];
}

/** Many systems have no status column: a deal is closed because of the stage it is in, such as “Closed Won”. */
export const suggestedOutcome=(stage:string):DealOutcome=>/\bwon\b/i.test(stage)?'won':/\blost\b/i.test(stage)?'lost':'open';

/** What the person importing sees and confirms: their own choice, or the suggestion shown to them. */
export const stageOutcomes=(files:ImportInput['files'],chosen:Record<string,DealOutcome>):Record<string,DealOutcome>=>
 files.find(file=>file.kind==='deal')?.mapping.status?{}:Object.fromEntries(sourceStages(files).map(stage=>[stage,chosen[stage]??suggestedOutcome(stage)]));
