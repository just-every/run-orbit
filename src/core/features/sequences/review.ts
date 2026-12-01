import {mergeText} from '../drafts/merge-text';
import {mergeFieldLabel} from '../drafts/merge-field-labels';
import {bodyLimit, subjectLimit, type EmailStep, type SequenceVersion} from './contracts';

export interface ContactContext {
  id: string;
  available: number;
  name: string | null;
  email: string | null;
  jobTitle: string | null;
  companyName: string | null;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  contactability: string | null;
  approved: number;
}

export function validEmailContent({subject, body}: EmailStep) {
  return Boolean(subject.trim() && body.trim() && subject.length <= subjectLimit &&
    body.length <= bodyLimit && !/[\r\n]/.test(subject) && !subject.includes('\0') && !body.includes('\0'));
}

export function renderContact(contact: ContactContext, sequence: SequenceVersion, actor: string, suppressed: boolean, optOut: boolean) {
  const name = contact.available ? contact.name ?? contact.email ?? 'Unnamed contact' : 'Unavailable contact';
  const exclude = (reason: string) => ({excluded: {contactId: contact.id, name, reason}});
  if (!contact.available) return exclude('No permission or contact unavailable');
  if (contact.contactability !== 'contactable' || suppressed) return exclude('Do not contact');
  if (!contact.email) return exclude('Missing email');
  if (contact.ownerId && contact.ownerId !== actor) return exclude('Assigned to another rep');
  if (contact.approved) return exclude('Already approved for this version');

  const values = {
    'contact.name': contact.name,
    'contact.email': contact.email,
    'contact.job_title': contact.jobTitle,
    'company.name': contact.companyName,
    'owner.name': contact.ownerName,
    'owner.email': contact.ownerEmail,
  };
  const missing = new Set<string>();
  function expand(source: string) {
    return mergeText(source, values, (field, value) => {
      if (!value?.trim()) missing.add(mergeFieldLabel(field));
    });
  }
  const messages = sequence.steps.map((step, index) => ({
    step: index + 1, to: contact.email!, subject: expand(step.subject), body: expand(step.body), optOut,
  }));
  if (missing.size) return exclude(`Missing merge values: ${[...missing].join(', ')}`);
  if (messages.some(message => !validEmailContent(message))) return exclude('Rendered email exceeds the content limits or has an invalid subject');
  return {recipient: {contactId: contact.id, name, messages}};
}
