import type {ImportInput,ImportKind} from './contracts';

type Aliases=Partial<Record<ImportKind,Record<string,string[]>>>;
/** Other names one exporter uses for the same column, the preferred one first. */
export const exporterAliases:Partial<Record<ImportInput['vendor'],Aliases>>={
 // Notes exported with display labels and older prepared/API-style files both retain their meaning.
 // Prefer the occurrence time when present; creation time is the fallback for notes exports without it.
 hubspot:{note:{id:['Note ID','hs_object_id'],text:['hs_note_body'],occurred_at:['hs_timestamp','Create date'],owner:['hubspot_owner_id']}},
 // Pipedrive writes the record type before each column name. An address or phone can carry its label after it.
 pipedrive:{
  company:{domain:['Organization - Website','Website'],owner:['Organization - Owner']},
  contact:{email:['Person - Email','Person - Email - Work'],phone:['Person - Phone','Person - Phone - Work'],job_title:['Person - Job title'],owner:['Person - Owner'],permission:['Person - Marketing status']},
  deal:{status:['Deal - Status'],currency:['Deal - Currency of Value','Deal - Currency'],created_at:['Deal - Deal created'],closed_at:['Deal - Deal closed on'],close_date:['Deal - Expected close date']},
  note:{id:['Note - ID'],text:['Note - Content'],occurred_at:['Note - Add time'],owner:['Note - User']},
 },
};
export const normalizedHeader=(header:string)=>header.trim().toLowerCase().replace(/[\s_-]+/g,' ');
