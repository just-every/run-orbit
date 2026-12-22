import type {SavedCompany} from './company-match';
import {foldedText} from './company-name';
import type {LeadInput,LeadOutcome} from './model';

export function bareDomain(value:string|undefined) {
  if (!value) return undefined;
  const host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//,'').split(/[/?#]/)[0]!.replace(/^www\./,'');
  return host || undefined;
}

interface Held {
  company:SavedCompany|null;
  dealTitle:string|null;
  /** The saved person, when Orbit knew them before this lead. */
  person?:{name:string|null;phone:string|null;job_title:string|null}|null;
  claims?:LeadOutcome['claims'];
}

/** What a lead gave that no record holds after it was taken in, and how to use it. */
export function leftOver(lead:LeadInput, held:Held):{answer:Pick<LeadOutcome,'notSaved'|'claimsNotRecorded'>;next:string} {
  const {person} = held, given:[string,string|undefined,string|null|undefined][] = [
    ...(person ? [['name',lead.person?.name,person.name],['phone',lead.person?.phone,person.phone],['job_title',lead.person?.jobTitle,person.job_title]] as [string,string|undefined,string|null][] : []),
    ['company_name',lead.company?.name,held.company?.name],
    ['company_domain',bareDomain(lead.company?.domain),held.company?.domain],
    ['deal_title',lead.dealTitle,held.dealTitle],
  ];
  const notSaved = Object.fromEntries(given.filter(([,value,saved])=>value && foldedText(value)!==foldedText(saved??'')).map(([field,value])=>[field,value!]));
  const claimsNotRecorded = {
    ...(lead.fit.value!=='unknown' && !held.claims?.fit ? {fit:{value:lead.fit.value,reason:lead.fit.reason}} : {}),
    ...(lead.eligibility && !held.claims?.email_eligibility ? {email_eligibility:{value:lead.eligibility.value,basis:lead.eligibility.basis}} : {}),
  };
  const fields = Object.keys(notSaved).length>0, claims = Object.keys(claimsNotRecorded).length>0;
  return {
    answer:{...(fields ? {notSaved} : {}),...(claims ? {claimsNotRecorded} : {})},
    next:(fields ? ' notSaved holds what this lead gave that differs from the saved records; save what is right with orbit.records.update.' : '')
      + (claims ? ' claimsNotRecorded was kept with the lead, but does not count as evidence for a first email: to use it, choose this person and their deal with orbit.prospects.select, then record each with orbit.prospects.record_claim.' : ''),
  };
}
