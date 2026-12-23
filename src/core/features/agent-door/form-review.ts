import {fieldMapping} from '../forms/mappings';
import {formSchema,landingSchema,type CaptureTerms,type FormDefinition} from '../forms/definition';

type Field = FormDefinition['fields'][number];

function fieldLine(field:Field) {
  if (field.hidden) return `Hidden field “${field.label}”: ${'value' in field.hidden ? `always ${field.hidden.value}` : `taken from ?${field.hidden.parameter}= in the page address`}`;
  const saved = fieldMapping(field), choices = field.choices ? `, one of ${field.choices.join(', ')}` : '';
  return `Asks for “${field.label}”, ${field.required ? 'required' : 'optional'}${choices}${saved ? `, saved on the ${saved.recordType} as ${saved.field}` : ''}`;
}

/** Stages and people by id, so the review names them. */
async function names(db:D1Database, form:FormDefinition) {
  const ids = [...form.opportunity ? [form.opportunity.stageId] : [],...form.assignment?.operatorIds ?? []];
  const rows = (await db.prepare(`SELECT id,name FROM pipeline_stages WHERE id IN(SELECT value FROM json_each(?1))
    UNION ALL SELECT id,display_name FROM operators WHERE id IN(SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids)).all<{id:string;name:string}>()).results;
  return new Map(rows.map(row=>[row.id,row.name]));
}

/** What a person decides when an agent asks to publish a form: the page's own words, what it asks, what each answer
 * starts in Orbit and how long the form stays open. */
export async function publicationItems(db:D1Database, bodyJson:string, capture:CaptureTerms) {
  const body = JSON.parse(bodyJson), form = formSchema.parse(body.form), landing = landingSchema.parse(body.landing);
  const {assignment,opportunity} = form, known = await names(db,form), named = (id:string)=>known.get(id) ?? id;
  return [
    'Anyone can open this page and write to you.',
    `Page title: ${landing.title}`,`Heading: ${landing.heading}`,
    ...landing.paragraphs.map(paragraph=>`Text: ${paragraph}`),
    `Form: ${form.title}`,
    ...form.fields.map(fieldLine),
    form.consentWording === null ? 'No consent box. The page says you follow up one-to-one and nobody is subscribed to marketing.' : `Consent box: ${form.consentWording}`,
    form.createOpportunity ? `Each enquiry opens a deal${opportunity ? ` in stage ${named(opportunity.stageId)}` : ''}.` : 'An enquiry opens no deal.',
    ...form.companyByEmailDomain ? ['The sender’s company is found by their email domain.'] : [],
    ...!assignment ? [] : [assignment.mode === 'unassigned' ? 'New enquiries have no owner until someone takes them.'
      : `New enquiries go ${assignment.mode === 'fixed' ? '' : 'in turn '}to ${assignment.operatorIds.map(named).join(', ')}.`],
    ...form.turnstileSiteKey ? [`Spam check: Cloudflare Turnstile, site key ${form.turnstileSiteKey}`] : [],
    capture.maxRecords === null ? 'No limit on new contacts.' : `Closes after ${capture.maxRecords} new contact${capture.maxRecords === 1 ? '' : 's'}.`,
    capture.expiresAt === null ? 'No end date.' : `Closes on ${capture.expiresAt}.`,
  ];
}
