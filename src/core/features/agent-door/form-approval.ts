import {fieldMapping} from '../forms/mappings';
import {inquiryDisclosure} from '../forms/contact-basis';
import type {CaptureTerms,FormDefinition,LandingDefinition} from '../forms/definition';

/** What a person puts in public by saying yes: the page’s own words, what it asks, and what becomes of an answer. Nothing in the definition is left out. */
export async function publicPageWords(db:D1Database,body:{form:FormDefinition;landing:LandingDefinition},capture:CaptureTerms){
 const {form,landing}=body,assignment=form.assignment,ids=assignment?.operatorIds??[];
 const names=new Map((await db.prepare('SELECT id,display_name FROM operators WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all<{id:string;display_name:string}>()).results.map(row=>[row.id,row.display_name]));
 const stage=form.opportunity?await db.prepare('SELECT name FROM pipeline_stages WHERE id=?').bind(form.opportunity.stageId).first<string>('name'):null;
 const people=ids.map(id=>names.get(id)??id).join(', ');
 const asks=form.fields.map(field=>{
  const mapping=fieldMapping(field),saved=mapping?`, saved as the ${mapping.recordType==='opportunity'?'deal':mapping.recordType}’s ${mapping.field.replaceAll('_',' ')}`:'';
  if(field.hidden)return `Hidden on the page: ${field.label}, ${'value' in field.hidden?`always “${field.hidden.value}”`:`taken from “${field.hidden.parameter}” in the page address`}${saved}`;
  return `Asks for: ${field.label}${field.required?'':' (may be left empty)'}${field.choices?`, one of ${field.choices.join(', ')}`:''}${saved}`;
 });
 return [
  'This page goes public at the address above. Anyone can fill it in.',
  `Title: ${landing.title}`,`Heading: ${landing.heading}`,...landing.paragraphs.map(text=>`Text: ${text}`),`Form title: ${form.title}`,...asks,
  form.consentWording===null?`Shown above the button: ${inquiryDisclosure}`:`Box to tick, their consent to hear from you: ${form.consentWording}`,
  form.createOpportunity?`Each enquiry becomes a deal${stage?` in the stage ${stage}`:''}`:'An enquiry adds the person and does not open a deal',
  ...(form.companyByEmailDomain?['The company is matched by the website domain of their email address']:[]),
  !assignment||assignment.mode==='unassigned'?'Nobody is put in charge of an enquiry':assignment.mode==='fixed'?`In charge of every enquiry: ${people}`:`Enquiries go in turn to: ${people}`,
  ...(form.turnstileSiteKey?['Checks that a visitor is a person with Cloudflare Turnstile']:[]),
  `Takes ${capture.maxRecords===null?'any number of enquiries':`at most ${capture.maxRecords} ${capture.maxRecords===1?'enquiry':'enquiries'}`}, ${capture.expiresAt===null?'until you take it down':`until ${capture.expiresAt}`}`,
 ];
}
