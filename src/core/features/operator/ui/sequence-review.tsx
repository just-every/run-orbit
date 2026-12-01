import {useState, type FormEvent} from 'react';
import {batchLimit, bodyLimit, stepLimit, subjectLimit,
  type Approval, type ApprovalInput, type ApprovalSummary, type EmailStep,
  type Review, type ReviewedEmail, type SequenceVersion} from '../../sequences/contracts';
import {OperatorState} from './operator-shell';
import {recordsRequest} from './records-api';
import './sequence-review.css';

type Library = {sequences: SequenceVersion[]; approvals: ApprovalSummary[]};
const blankStep = () => ({subject: '', body: ''});
const address = (message: ReviewedEmail) => `To ${message.to} · Opt-out ${message.optOut ? 'on' : 'off'}`;
const keyFor = (contactId: string, step: number) => `${contactId}:${step}`;

export function SequenceReview({contactIds}: {contactIds: string[]}) {
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<Library>({sequences: [], approvals: []});
  const [sequenceId, setSequenceId] = useState('');
  const [editor, setEditor] = useState<{name: string; steps: EmailStep[]; id?: string; version?: number}>();
  const [previewed, setPreviewed] = useState<{review: Review; selection: string}>();
  const [approval, setApproval] = useState<Approval>();
  const [removed, setRemoved] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, ApprovalInput['edits'][number]>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const selected = library.sequences.find(sequence => sequence.id === sequenceId);
  const selection = contactIds.join(',');
  const review = previewed?.selection === selection ? previewed.review : undefined;
  const canReview = contactIds.length > 0 && contactIds.length <= batchLimit;

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError('');
    try { await action(); }
    catch (cause) { setError((cause as Error).message); }
    finally { setPending(false); }
  }

  function clearReview() {
    setPreviewed(undefined);
    setEdits({});
    setRemoved([]);
    setApproval(undefined);
  }

  async function load() {
    setOpen(true);
    await run(async () => setLibrary(await recordsRequest<Library>('sequences')));
  }

  function changeStep(index: number, field: keyof EmailStep, value: string) {
    setEditor(current => current && {...current, steps: current.steps.map((step, i) => i === index ? {...step, [field]: value} : step)});
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const {id, version, name, steps} = editor;
    void run(async () => {
      const saved = await recordsRequest<SequenceVersion>(
        id ? `sequences/${id}` : 'sequences', id ? 'PUT' : 'POST', id ? {name, steps, version} : {name, steps},
      );
      setLibrary(current => ({...current, sequences: [...current.sequences.filter(sequence => sequence.id !== saved.id), saved]}));
      setSequenceId(saved.id);
      setEditor(undefined);
      clearReview();
    });
  }

  function preview() {
    if (!selected || !canReview) return;
    void run(async () => {
      clearReview();
      const review = await recordsRequest<Review>('sequences/reviews', 'POST', {sequenceId: selected.id, version: selected.version, contactIds});
      setPreviewed({review, selection});
    });
  }

  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review) return;
    const {id, hash, sequence} = review;
    void run(async () => {
      const saved = await recordsRequest<ApprovalSummary>('sequences/approvals', 'POST', {
        id, reviewHash: hash, sequenceId: sequence.id, version: sequence.version, contactIds, removed,
        edits: Object.values(edits).filter(edit => !removed.includes(edit.contactId)),
      } satisfies ApprovalInput);
      const snapshot = await recordsRequest<Approval>(`sequences/approvals/${saved.id}`);
      clearReview();
      setLibrary(current => ({...current, approvals: [saved, ...current.approvals.filter(item => item.id !== saved.id)]}));
      setApproval(snapshot);
    });
  }

  function changeMessage(contactId: string, message: ReviewedEmail, field: keyof EmailStep, value: string) {
    const key = keyFor(contactId, message.step);
    setEdits(current => ({
      ...current,
      [key]: {...(current[key] ?? {contactId, step: message.step, subject: message.subject, body: message.body}), [field]: value},
    }));
  }

  if (!open) return <button type="button" className="operator-button" onClick={() => void load()}>Sequence builder</button>;

  return <section className="operator-surface sequence-review" aria-label="Sequence builder" aria-busy={pending}>
    <div className="sequence-review-actions">
      <h2>Sequence builder</h2>
      <button type="button" disabled={pending} onClick={() => {setOpen(false); setEditor(undefined); clearReview();}}>Close builder</button>
    </div>
    {error && <OperatorState kind="error">{error}</OperatorState>}
    <p>{contactIds.length > batchLimit ? `Select up to ${batchLimit} contacts to review a sequence.` : `${contactIds.length} selected contacts`}</p>
    <fieldset disabled={pending}>
      <div className="sequence-review-actions">
        <label>Sequence <select value={sequenceId} onChange={event => {setSequenceId(event.target.value); setEditor(undefined); clearReview();}}>
          <option value="">Choose a sequence</option>
          {library.sequences.map(sequence => <option key={sequence.id} value={sequence.id}>{sequence.name} · version {sequence.version}</option>)}
        </select></label>
        <button type="button" onClick={() => {clearReview(); setEditor({name: '', steps: [blankStep()]});}}>New sequence</button>
        <button type="button" disabled={!selected} onClick={() => {clearReview(); setEditor(selected);}}>Edit sequence</button>
        <button type="button" className="operator-button" disabled={!selected || !canReview || Boolean(editor)} onClick={preview}>Review selected contacts</button>
      </div>
      {editor && <form className="sequence-review-fields" onSubmit={save}>
        <label>Sequence name <input required maxLength={120} value={editor.name} onChange={event => setEditor({...editor, name: event.target.value})}/></label>
        <p>Personalize steps with {'{{contact.name}}'}, {'{{contact.email}}'}, {'{{contact.job_title}}'}, {'{{company.name}}'}, {'{{owner.name}}'} or {'{{owner.email}}'}.</p>
        {editor.steps.map((step, index) => <fieldset className="sequence-review-fields" key={index}>
          <legend>Email step {index + 1}</legend>
          <label>Subject <input required maxLength={subjectLimit} value={step.subject} onChange={event => changeStep(index, 'subject', event.target.value)}/></label>
          <label>Body <textarea required rows={5} maxLength={bodyLimit} value={step.body} onChange={event => changeStep(index, 'body', event.target.value)}/></label>
          {editor.steps.length > 1 && <button type="button" onClick={() => setEditor({...editor, steps: editor.steps.filter((_, i) => i !== index)})}>Remove step {index + 1}</button>}
        </fieldset>)}
        <div className="sequence-review-actions">
          <button type="button" disabled={editor.steps.length >= stepLimit} onClick={() => setEditor({...editor, steps: [...editor.steps, blankStep()]})}>Add email step</button>
          <button type="submit" className="operator-button">Save sequence version</button>
          <button type="button" onClick={() => setEditor(undefined)}>Cancel edit</button>
        </div>
      </form>}
      {review && <form className="sequence-review-fields" onSubmit={approve} noValidate>
        <h3>Review {review.sequence.name} · version {review.sequence.version}</h3>
        <p>{review.recipients.length - removed.length} eligible · {review.excluded.length} excluded · {removed.length} removed</p>
        {review.excluded.length > 0 && <ul aria-label="Excluded contacts">{review.excluded.map(item => <li key={item.contactId}>{item.name} · {item.reason}</li>)}</ul>}
        <ol className="sequence-review-list">
          {review.recipients.map(recipient => {
            const hidden = removed.includes(recipient.contactId);
            return <li key={recipient.contactId}>
              <div className="sequence-review-actions">
                <strong>{recipient.name}</strong>
                <label><input type="checkbox" checked={!hidden} onChange={() => setRemoved(current => hidden ? current.filter(id => id !== recipient.contactId) : [...current, recipient.contactId])}/> Include {recipient.name}</label>
              </div>
              {!hidden && recipient.messages.map(message => {
                const edit = edits[keyFor(recipient.contactId, message.step)] ?? message;
                return <details key={message.step}>
                  <summary>Email {message.step} · {edit.subject}</summary>
                  <div className="sequence-review-fields">
                    <p>{address(message)}</p>
                    <label>Subject <input required maxLength={subjectLimit} value={edit.subject} onChange={event => changeMessage(recipient.contactId, message, 'subject', event.target.value)}/></label>
                    <label>Body <textarea required rows={5} maxLength={bodyLimit} value={edit.body} onChange={event => changeMessage(recipient.contactId, message, 'body', event.target.value)}/></label>
                  </div>
                </details>;
              })}
            </li>;
          })}
        </ol>
        <p>Approval saves these email messages for this version. Sequence sending is unavailable.</p>
        <button type="submit" className="operator-button" disabled={review.recipients.length === removed.length}>Save batch approval</button>
      </form>}
      {library.approvals.length > 0 && !review && !editor && <label>Saved approvals <select value={approval?.id ?? ''} onChange={event => {
        const id = event.target.value;
        setApproval(undefined);
        if (id) void run(async () => setApproval(await recordsRequest<Approval>(`sequences/approvals/${id}`)));
      }}>
        <option value="">Choose an approval</option>
        {library.approvals.map(item => <option key={item.id} value={item.id}>{item.sequence.name} · version {item.sequence.version} · {new Date(item.approvedAt).toLocaleString()}</option>)}
      </select></label>}
      {approval && <section aria-label="Saved sequence approval">
        <h3>Saved approval for {approval.sequence.name} · version {approval.sequence.version}</h3>
        <ol className="sequence-review-list">{approval.recipients.map(recipient => <li key={recipient.contactId}>
          <strong>{recipient.name}</strong>
          {recipient.messages.map(message => <details key={message.step}>
            <summary>Email {message.step} · {message.subject}</summary>
            <p>{address(message)}</p>
            <p className="sequence-review-body">{message.body}</p>
          </details>)}
        </li>)}</ol>
      </section>}
    </fieldset>
  </section>;
}
