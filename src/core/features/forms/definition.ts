import {z} from 'zod';
import {fieldMapping,mappedValue,mappingSchema} from './mappings';
export const fixedField=z.string().regex(/^[a-z][a-z0-9_]{0,63}$/).refine(value=>!['capture','result','consent','honeypot','fillToken','turnstileToken','__proto__','constructor','prototype'].includes(value),'Choose a different field identifier.');
/** Hidden values come from the reviewed definition or one declared query parameter of the embedding page. */
const hiddenSource=z.union([z.object({value:z.string().trim().min(1).max(500)}).strict(),z.object({parameter:z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/)}).strict()]);
const fieldSchema=z.object({id:fixedField,label:z.string().trim().min(1).max(80),required:z.boolean(),mapping:mappingSchema.optional(),type:z.enum(['text','picklist','hidden']).optional(),choices:z.array(z.string().trim().min(1).max(200)).min(1).max(50).optional(),hidden:hiddenSource.optional()}).strict().superRefine((field,context)=>{
 const issue=(message:string)=>context.addIssue({code:'custom',message});
 if((field.type==='picklist')!==Boolean(field.choices))issue('Give each picklist its choices, and only picklists.');
 if((field.type==='hidden')!==Boolean(field.hidden))issue('Give each hidden field one fixed value or query parameter.');
 if(field.choices&&new Set(field.choices).size!==field.choices.length)issue('Picklist choices must be unique.');
 if(field.hidden&&(field.required||['contact:email','company:primary_domain'].includes(`${fieldMapping(field)?.recordType}:${fieldMapping(field)?.field}`)))issue('Hidden fields are optional and cannot set an email or company domain.');
 const mapping=fieldMapping(field);if(mapping)for(const value of [...field.choices??[],...(field.hidden&&'value' in field.hidden?[field.hidden.value]:[])])try{mappedValue(mapping,value);}catch(error){issue(error instanceof Error?error.message:'Choose a value this property accepts.');}
});
export const formSchema=z.object({title:z.string().trim().min(1).max(120),fields:z.array(fieldSchema).min(1).max(30),consentWording:z.string().trim().min(1).max(2000).nullable(),createOpportunity:z.boolean().optional(),companyByEmailDomain:z.boolean().optional(),opportunity:z.object({stageId:z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/),pipelineId:z.string().max(100).optional()}).strict().optional(),assignment:z.object({mode:z.enum(['unassigned','fixed','round_robin']),operatorIds:z.array(z.string().min(1).max(100)).max(25)}).strict().refine(value=>new Set(value.operatorIds).size===value.operatorIds.length&&(value.mode==='fixed'?value.operatorIds.length===1:value.mode==='round_robin'?value.operatorIds.length>0:value.operatorIds.length===0),'Choose one fixed owner or an explicit rotation list.').optional(),turnstileSiteKey:z.string().trim().min(1).max(200).optional()}).strict().refine(value=>value.fields.some(f=>f.id==='email'&&f.required&&(f.type??'text')==='text'&&(!f.mapping||(f.mapping.recordType==='contact'&&f.mapping.field==='email')))&&new Set(value.fields.map(f=>f.id)).size===value.fields.length&&new Set(value.fields.map(f=>f.mapping?`${f.mapping.recordType}:${f.mapping.field}`:['name','email','phone','job_title'].includes(f.id)?`contact:${f.id}`:`unmapped:${f.id}`)).size===value.fields.length,'Include one required email field; fields must be unique.').refine(value=>{const parameters=value.fields.flatMap(f=>f.hidden&&'parameter' in f.hidden?[f.hidden.parameter]:[]);return new Set(parameters).size===parameters.length;},'Each query parameter can fill one hidden field.');
export type FormDefinition=z.infer<typeof formSchema>;
/** Hidden fields never appear on the page, so publication review lists them beside it. */
export function hiddenValues(form:FormDefinition){return form.fields.flatMap(field=>field.hidden?[{label:field.label,...field.hidden}]:[]);}
/** The page's own tags on one submission, such as a campaign: hidden values, by field.
 * Nothing the visitor typed, and nothing that fills in the person. */
export function submissionTags(form:FormDefinition,values:Record<string,string>){
 return Object.fromEntries(form.fields.flatMap(field=>field.hidden&&fieldMapping(field)?.recordType!=='contact'&&values[field.id]?[[field.id,values[field.id]!]]:[]));
}
export const landingSchema=z.object({title:z.string().trim().min(1).max(160),heading:z.string().trim().min(1).max(200),paragraphs:z.array(z.string().trim().min(1).max(2000)).min(1).max(12)}).strict();
export type LandingDefinition=z.infer<typeof landingSchema>;
export const intakeSchema=z.object({revision:z.number().int().positive(),operationId:z.string().uuid(),idempotencyKey:z.string().uuid(),values:z.record(fixedField,z.string().max(4000)),consent:z.boolean().optional(),honeypot:z.string().max(4000).optional(),fillToken:z.string().max(2000).optional(),turnstileToken:z.string().max(4000).optional()}).strict();
export type FormIntake=z.infer<typeof intakeSchema>;
// Both choices are required. Only explicit null means open.
export const captureAuthorizationSchema=z.object({maxRecords:z.number().int().positive().nullable(),expiresAt:z.iso.datetime().nullable()}).strict();
export type CaptureTerms=z.infer<typeof captureAuthorizationSchema>;
export const compileSchema=captureAuthorizationSchema.extend({
 formId:z.string().uuid(),revision:z.number().int().positive(),reviewedHash:z.string().regex(/^[a-f0-9]{64}$/),
 slug:z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/)
});
export type CompileInput=z.infer<typeof compileSchema>;
export const publicationApprovalSchema=z.object({artifactHash:z.string().regex(/^[a-f0-9]{64}$/),formRevision:z.number().int().positive(),capture:captureAuthorizationSchema.optional()}).strict();
export type PublicationApproval=z.infer<typeof publicationApprovalSchema>;
