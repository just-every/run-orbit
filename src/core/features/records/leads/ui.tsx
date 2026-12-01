import { Link } from '@tanstack/react-router';
import type { loadLead, loadLeads } from './loaders';
import type { TypedField } from '../typed-fields';
import { OperatorShell, OperatorState } from '../../operator/ui/operator-shell';
import { formatDateTime } from '../../operator/ui/formatters';
import '../../operator/ui/records.css';

const api = '/api/v1/records/lead';
const statuses = { new: 'New', qualified: 'Qualified', converted: 'Converted' } as const;
const consentLabels = { not_recorded: 'No consent recorded', contactable: 'Contactable', do_not_contact: 'Do not contact' };
const activityLabels: Record<string, string> = {
  'lead.created': 'Added', 'lead.note': 'Note', 'lead.call': 'Call', 'lead.meeting': 'Meeting',
  'lead.qualified': 'Qualified', 'lead.converted': 'Converted',
};

type Inbox = Awaited<ReturnType<typeof loadLeads>>;
type Detail = Awaited<ReturnType<typeof loadLead>>;

export function LeadsInbox({ leads, nextBefore, status, error }: Inbox & { status?: keyof typeof statuses; error?: string }) {
  return <OperatorShell title="Leads inbox">
    <div className="records-workspace">
      <nav className="records-tabs" aria-label="Record types">
        <Link to="/app/opportunities">Opportunities</Link>
        <Link to="/app/contacts">Contacts</Link>
        <Link to="/app/companies">Companies</Link>
        <Link to="/app/leads" search={{}} aria-current="page">Leads</Link>
      </nav>
      <nav className="records-tabs" aria-label="Lead status">
        <Link to="/app/leads" search={{}} aria-current={!status ? 'page' : undefined}>All</Link>
        {(Object.keys(statuses) as (keyof typeof statuses)[]).map(value =>
          <Link key={value} to="/app/leads" search={{ status: value }} aria-current={status === value ? 'page' : undefined}>{statuses[value]}</Link>)}
      </nav>
      {leads.length ? <ul className="operator-surface fold-panel">
        {leads.map(lead => <li key={lead.id} className="fold-row">
          <h2><Link to="/app/leads/$id" params={{ id: lead.id }}>{lead.name}</Link></h2>
          <p>{lead.company_name} · {lead.source} · {statuses[lead.status]}</p>
        </li>)}
      </ul> : <OperatorState>{status ? `No ${statuses[status].toLowerCase()} leads.` : 'No leads yet.'}</OperatorState>}
      {nextBefore ? <Link to="/app/leads" search={{ status, before: nextBefore }}>Older leads</Link> : null}
      <form action={api} method="post" className="operator-surface workbench-form record-create">
        <h2>Add a lead</h2>
        <label>Name<input name="name" maxLength={500} required /></label>
        <label>Email<input name="email" type="email" maxLength={500} required /></label>
        <label>Company<input name="companyName" maxLength={500} required /></label>
        <label>Company domain (optional)<input name="companyDomain" maxLength={500} /></label>
        <label>Source<input name="source" maxLength={500} required /></label>
        <label>Email consent<select aria-label="Email consent" name="consent" defaultValue="not_recorded">
          {Object.entries(consentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {error ? <OperatorState kind="error">{error}</OperatorState> : null}
        <button className="operator-button">Add lead</button>
      </form>
    </div>
  </OperatorShell>;
}

export function LeadPage({ lead, history, contactability, options, error }: Detail & { error?: string }) {
  const action = api + '/' + lead.id;
  const leadStatus = statuses[lead.status];
  return <OperatorShell title={lead.name} action={<Link className="operator-back-link" to="/app/leads" search={{}}>← Leads inbox</Link>}>
    <div className="records-workspace">
      {error ? <OperatorState kind="error">{error}</OperatorState> : null}
      <section className="operator-surface fold-panel" aria-label="Lead details">
        <p>{lead.email_key} · {lead.company_name}{lead.company_domain ? ` (${lead.company_domain})` : ''}</p>
        <dl>
          <dt>Status</dt><dd>{leadStatus}</dd>
          <dt>Source</dt><dd>{lead.source}</dd>
          <dt>Email consent on lead</dt><dd>{consentLabels[lead.consent]}</dd>
          {contactability ? <><dt>Linked contact email permission</dt><dd>{consentLabels[contactability]}</dd></> : null}
        </dl>
        {lead.status === 'new' ? <form action={action + '/qualify'} method="post">
          <button className="operator-button">Qualify lead</button>
        </form> : null}
        {lead.status === 'converted' ? <ul>
          <li>{lead.contact_id ? <Link to="/app/contacts/$id" params={{ id: lead.contact_id }}>Open contact</Link> : 'Contact removed'}</li>
          <li>{lead.company_id ? <Link to="/app/companies/$id" params={{ id: lead.company_id }}>Open company</Link> : 'Company removed'}</li>
          <li>{lead.opportunity_id ? <Link to="/app/opportunities/$id" params={{ id: lead.opportunity_id }}>Open deal</Link> : 'Deal removed'}</li>
        </ul> : null}
      </section>
      {options ? <ConversionForm action={action} lead={lead} options={options} /> : null}
      {lead.status !== 'converted' ? <form action={action + '/activities'} method="post" className="operator-surface workbench-form record-create">
        <h2>Log activity</h2>
        <label>Activity type<select aria-label="Activity type" name="kind"><option value="note">Note</option><option value="call">Call</option><option value="meeting">Meeting</option></select></label>
        <label>Details<textarea name="text" maxLength={10000} required /></label>
        <button className="operator-button">Save activity</button>
      </form> : null}
      <section className="operator-surface fold-panel">
        <h2>Lead history</h2>
        <ul>{history.map(entry => <li className="fold-row" key={entry.id}>
          <strong>{activityLabels[entry.kind]}</strong>
          <p className="r-muted">{formatDateTime(entry.occurred_at)}{entry.actor_name ? ` · ${entry.actor_name}` : ''}</p>
          <p className="lead-activity-text">{JSON.parse(entry.payload_json).text}</p>
        </li>)}</ul>
      </section>
      {lead.status !== 'converted' ? <details className="operator-surface fold-panel">
        <summary>Erase lead</summary>
        <form action={action + '/erase'} method="post" className="workbench-form">
          <p>Erase this lead and its activity history.</p>
          <button className="operator-button" name="confirmed" value="true">Confirm erasure</button>
        </form>
      </details> : null}
    </div>
  </OperatorShell>;
}

type ConversionOptions = NonNullable<Detail['options']>;

function ConversionForm({ action, lead, options }: { action: string; lead: Detail['lead']; options: ConversionOptions }) {
  return <form action={action + '/convert'} method="post" className="operator-surface workbench-form record-create">
    <h2>Convert to contact, company and deal</h2>
    <p>{options.contact ? `Reuse contact ${options.contact.name || lead.email_key}.` : `Create contact ${lead.name}.`} Existing do-not-contact settings stay in effect.</p>
    <p>{options.company ? `Use company ${options.company.name}.` : `Create company ${lead.company_name}.`}</p>
    <input type="hidden" name="expectedContactId" value={options.contact?.id ?? ''} />
    <input type="hidden" name="expectedCompanyId" value={options.company?.id ?? ''} />
    <label>Deal title<input name="title" defaultValue={`${lead.company_name} opportunity`.slice(0, 500)} maxLength={500} required /></label>
    <label>Stage<select aria-label="Stage" name="stageId" required><option value="">Choose a stage</option>
      {options.stages.map(stage => <option key={stage.id} value={stage.id}>{stage.pipeline} · {stage.name}</option>)}
    </select></label>
    <label>Deal value (in minor currency units)<input name="valueCents" type="number" min="0" max="100000000000" defaultValue="0" /></label>
    <label>Expected close date<input name="expectedCloseAt" type="date" /></label>
    <label>Deal owner<select aria-label="Deal owner" name="ownerId"><option value="">Unassigned</option>
      {options.operators.map(person => <option key={person.id} value={person.id}>{person.display_name}</option>)}
    </select></label>
    <ConversionFields label="New contact fields" prefix="contactFields" fields={options.contactFields} people={options.operators} />
    <ConversionFields label="New company fields" prefix="companyFields" fields={options.companyFields} people={options.operators} />
    <ConversionFields label="Deal fields" prefix="dealFields" fields={options.dealFields} people={options.operators} />
    <button className="operator-button">Convert lead</button>
  </form>;
}

function ConversionFields({ label, prefix, fields, people }: { label: string; prefix: string; fields: TypedField[]; people: ConversionOptions['operators'] }) {
  const active = fields.filter(field => !field.archived);
  if (!active.length) return null;
  return <fieldset><legend>{label}</legend>{active.map(field => {
    const props = { name: prefix + '.' + field.field_key, required: Boolean(field.required) };
    const choices: [string, string][] | undefined = field.value_type === 'boolean' ? [['true', 'Yes'], ['false', 'No']]
      : field.value_type === 'user' ? people.map(person => [person.id, person.display_name])
      : field.value_type === 'picklist' ? (JSON.parse(field.options_json) as string[]).map(value => [value, value]) : undefined;
    const inputType = field.value_type === 'datetime' ? 'datetime-local' : ['date', 'number'].includes(field.value_type) ? field.value_type : 'text';
    return <label key={field.field_key}>{field.label}{field.value_type === 'datetime' ? ' (UTC)' : ''}
      {choices ? <select {...props}><option value="">Choose</option>{choices.map(([value, text]) =>
        <option key={value} value={value}>{text}</option>)}</select>
        : <input {...props} type={inputType} step={inputType === 'number' ? 'any' : undefined} />}
    </label>;
  })}</fieldset>;
}
