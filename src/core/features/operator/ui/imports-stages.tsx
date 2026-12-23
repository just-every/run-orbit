import type {ImportInput} from '../../imports/contracts';
import {sourceStages,stageOutcomes,type DealOutcome} from '../../imports/deal-stages';

/** Where each source stage goes, and whether its deals are still open. */
export function ImportStages({files,stages,setStages,outcomes,setOutcomes,nativeStages}:{files:ImportInput['files'];stages:Record<string,string>;setStages:(stages:Record<string,string>)=>void;outcomes:Record<string,DealOutcome>;setOutcomes:(outcomes:Record<string,DealOutcome>)=>void;nativeStages:any[]}){
 const source=sourceStages(files),shown=stageOutcomes(files,outcomes);
 if(!source.length)return null;
 return <fieldset><legend>Destination stages</legend><p>Choose the Orbit stage for each stage in your deals file.{Object.keys(shown).length?' Your file has no Status column, so also say which stages hold deals that are already won or lost.':''}</p>{source.map(stage=>{const name=stage||'(empty stage)';return <div className="crm-field-grid" key={stage}>
  <label>{name}<select aria-label={name} required value={stages[stage]??''} onChange={e=>setStages({...stages,[stage]:e.target.value})}><option value="">Choose an Orbit stage</option>{nativeStages.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  {shown[stage]?<label>Deals in {name} are<select value={shown[stage]} onChange={e=>setOutcomes({...outcomes,[stage]:e.target.value as DealOutcome})}><option value="open">Still open</option><option value="won">Won</option><option value="lost">Lost</option></select></label>:null}
 </div>;})}</fieldset>;
}
