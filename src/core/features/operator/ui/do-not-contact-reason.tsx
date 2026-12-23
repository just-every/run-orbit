import {importProvenance} from './import-provenance';
/** Says why a contact is Do not contact, so an imported list does not look broken. */
export function DoNotContactReason({record}:{record:{contactability?:string;contactability_reason?:string;custom_fields_json?:string}}){
 if(record.contactability!=='do_not_contact')return null;
 let source:ReturnType<typeof importProvenance>=null;
 try{source=importProvenance('import_source',JSON.parse(record.custom_fields_json??'{}').import_source);}catch{source=null;}
 return <p className="records-contactability-note">Orbit will not email this contact. {record.contactability_reason==='erased_address'?<>This email address was previously erased from Orbit. New contacts using it start Do not contact; no details from the erased contact are kept here. </>:record.contactability_reason==='captured_evidence'?<>This contact was created from captured evidence. A message is not permission to email them. </>:source?<>They came in with the import “{String(source.imported_from)}”. {source.email_permission?`${source.email_permission} Orbit marks imported contacts Do not contact unless the file said they agreed to email, or when it says they unsubscribed or bounced. `:'The import is not known to be the reason. They may have unsubscribed, bounced or asked somebody here for no email since, so look at their timeline first. '}</>:<>Contacts get this mark when they unsubscribe, bounce or are on your Do not contact list, or when someone sets it. </>}If you know they agreed to hear from you, set Email permission to Contactable.</p>;
}
