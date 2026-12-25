import type {SecondLoading} from '../src/core/features/imports/loaded-before';

const names = (values:string[], count=values.length) => `${values.map(value=>`“${value}”`).join(', ')}${count>values.length?` and ${count-values.length} more`:''}`;
const nouns:Record<string,string> = {company:'Company',contact:'Person',deal:'Deal',note:'Note',call:'Call',meeting:'Meeting',email:'Email',task:'Task'};
export type Changed = SecondLoading['changed'][number];
/** What the owner reads about each of these rows, with the place it has in the exported file. */
export const changedRow = ({kind,name,differences}:Changed, place:string) =>
 differences.map(({field,orbit,file})=>`${nouns[kind]} “${name}” (${place}). ${field}: Orbit holds ${orbit}, the file says ${file}.`);

/** What a newer export of the same old CRM meets in Orbit. Each part is there only when there is something to say. */
export function secondReport({changed,gone,otherImport,stopped}:{changed:string[]; gone:SecondLoading['gone']; otherImport?:{name:string; rows?:number}; stopped:string[]}){
 return {
  ...otherImport ? {otherImport:`${otherImport.rows ?? 'Some'} of these rows have the record IDs of rows already imported as “${otherImport.name}”. Under another name Orbit brings them a second time, and every total counts them twice. Unless this is another old CRM, write "account": "${otherImport.name}" and plan again.`} : {},
  ...changed.length ? {differentInOrbit:{
   meaning:'These rows came in with an earlier import, and the file or the record in Orbit has changed since. Orbit keeps what it holds and brings the other rows. If the file is right, a person or the agent must change it in Orbit.',
   rows:changed,
  }} : {},
  ...stopped.length ? {stoppedInOrbit:`${stopped.length===1?'1 person':`${stopped.length} people`} in Orbit will be marked Do not contact: ${names(stopped)}.`} : {},
  ...gone.length ? {goneFromTheFiles:gone.map(({kind,count,names:some})=>`${count} ${count===1?`${kind==='contact'?'person':kind} from an earlier import is`:`${{company:'companies',contact:'people'}[kind]??`${kind}s`} from an earlier import are`} no longer in these files. Orbit keeps ${count===1?'it':'them'}${some.length?`: ${names(some,count)}`:''}.`)} : {},
 };
}
