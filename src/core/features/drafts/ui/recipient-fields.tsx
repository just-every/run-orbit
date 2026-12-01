import { recipientFields, recipientLabels, type RecipientField, type RecipientLists } from '../recipients';

export type RecipientInputs = Record<RecipientField, string>;
export const emptyRecipientInputs: RecipientInputs = { to: '', cc: '', bcc: '' };

export function recipientInputs(recipients: RecipientLists): RecipientInputs {
  return { to: recipients.to.slice(1).join('\n'), cc: recipients.cc.join('\n'), bcc: recipients.bcc.join('\n') };
}

export function parseRecipientInputs(inputs: RecipientInputs): RecipientLists {
  const split = (value: string) => value.split(/[,\n]/).map(address => address.trim()).filter(Boolean);
  return { to: split(inputs.to), cc: split(inputs.cc), bcc: split(inputs.bcc) };
}

export function readRecipientInputs(form: FormData): RecipientLists {
  return parseRecipientInputs({
    to: String(form.get('additional-to') ?? ''),
    cc: String(form.get('additional-cc') ?? ''),
    bcc: String(form.get('additional-bcc') ?? '')
  });
}

export function DraftRecipientFields({ values, onChange }: {
  values?: RecipientInputs;
  onChange?: (values: RecipientInputs) => void;
}) {
  return <fieldset id="additional-recipients" aria-describedby="recipient-format" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
    <legend>Additional recipients</legend>
    <p id="recipient-format">Enter one email address per line, in the order you want to review them.</p>
    {recipientFields.map(field => <label key={field}>
      {field === 'to' ? 'Additional To' : recipientLabels[field]}
      <textarea name={`additional-${field}`} rows={2} value={values?.[field]}
        onChange={values && onChange ? event => onChange({ ...values, [field]: event.target.value }) : undefined} />
    </label>)}
  </fieldset>;
}
