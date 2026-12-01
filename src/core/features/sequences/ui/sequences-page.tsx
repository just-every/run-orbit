import { useCallback, useState } from 'react';
import { OperatorShell, OperatorState } from '../../operator/ui/operator-shell';
import { useOperatorResource } from '../../operator/ui/use-operator-resource';
import { sequenceLimits, stepLabels, type SavedSequence, type SequenceDetail,
  type SequenceStep, type SequenceSummary, type SequenceVisibility, type StepKind } from '../model';
import { sequenceRequest } from './sequence-api';
import { SequencePreview } from './sequence-preview';
import { blankStep, StepFields } from './step-fields';
import '../../drafts/ui/library.css';
import './sequences.css';

type EditableStep = { key: string; value: SequenceStep };
const visibilityLabels = { private: 'Private', workspace: 'Workspace' } as const;

export function SequencesPage() {
  const load = useCallback(() => sequenceRequest<{ sequences: SequenceSummary[] }>(), []);
  const library = useOperatorResource('sequences', load);
  const [selected, setSelected] = useState<SequenceDetail | null>(null);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<SequenceVisibility>('private');
  const [steps, setSteps] = useState<EditableStep[]>([]);
  const [nextKind, setNextKind] = useState<StepKind>('email');
  const [preview, setPreview] = useState(false);
  const [history, setHistory] = useState<SavedSequence | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const current = selected?.current;
  const editable = !current || current.owned;
  const values = steps.map(step => step.value);

  function show(detail: SequenceDetail | null) {
    setSelected(detail);
    setName(detail?.current.name ?? '');
    setVisibility(detail?.current.visibility ?? 'private');
    setSteps((detail?.current.steps ?? []).map(value => ({ key: crypto.randomUUID(), value })));
    setNextKind('email');
    setHistory(null);
    setPreview(detail?.current.owned === false);
    setError('');
    setNotice('');
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function open(id: string) {
    return run(async () => show(await sequenceRequest<SequenceDetail>(`/${id}`)));
  }

  function save() {
    return run(async () => {
      const input = { name, visibility, steps: values };
      const detail = current
        ? await sequenceRequest<SequenceDetail>(`/${current.id}`, 'PUT', { ...input, revision: current.revision })
        : await sequenceRequest<SequenceDetail>('', 'POST', input);
      show(detail);
      setNotice(`Saved revision ${detail.current.revision}.`);
      library.reload();
    });
  }

  function copy(sequence: SavedSequence) {
    return run(async () => {
      const detail = await sequenceRequest<SequenceDetail>(`/${sequence.id}/copy`, 'POST', { revision: sequence.revision });
      show(detail);
      setNotice('Private copy saved.');
      library.reload();
    });
  }

  function showHistory(sequence: SavedSequence, revision: number) {
    if (revision === sequence.revision) {
      setHistory(null);
      return;
    }
    return run(async () => setHistory(await sequenceRequest<SavedSequence>(`/${sequence.id}/revisions/${revision}`)));
  }

  function move(index: number, offset: number) {
    setSteps(previous => {
      const ordered = [...previous];
      const next = index + offset;
      [ordered[index], ordered[next]] = [ordered[next]!, ordered[index]!];
      return ordered;
    });
  }

  return <OperatorShell eyebrow="Settings · Mail" title="Sequences" pollNotifications={false}
    action={<a className="operator-back-link" href="/app/settings/mail/library">Message library</a>}>
    {library.loading && <OperatorState>Loading sequences…</OperatorState>}
    {library.error && <OperatorState kind="error">{library.error.message}</OperatorState>}
    {library.data && <div className="message-library-layout">
      <section className="operator-surface library-list" aria-label="Saved sequences">
        <div className="library-list-heading">
          <h2>Saved sequences</h2>
          <button type="button" disabled={busy} onClick={() => show(null)}>New sequence</button>
        </div>
        {library.data.sequences.length ? <ul>
          {library.data.sequences.map(sequence => <li key={sequence.id}>
            <button type="button" disabled={busy} aria-pressed={sequence.id === current?.id}
              onClick={() => void open(sequence.id)}>
              <strong>{sequence.name}</strong>
              <span>{visibilityLabels[sequence.visibility]} · Revision {sequence.revision}</span>
            </button>
          </li>)}
        </ul> : <p>No sequences saved yet.</p>}
      </section>
      <section className="operator-surface library-editor sequence-editor" aria-label="Sequence editor">
        <h2>{current?.name ?? 'New sequence'}</h2>
        {current && <p>Revision {current.revision} · {visibilityLabels[current.visibility]}</p>}
        {error && <OperatorState kind="error">{error}</OperatorState>}
        {notice && <OperatorState>{notice}</OperatorState>}
        <div className="sequence-editor-actions">
          {editable && <button type="button" className="operator-text-button" aria-expanded={preview}
            onClick={() => setPreview(open => !open)}>{preview ? 'Hide preview' : 'Preview sequence'}</button>}
          {current?.visibility === 'workspace' && <button type="button" className="operator-text-button" disabled={busy}
            onClick={() => void copy(current)}>Copy sequence</button>}
        </div>
        {current && selected && selected.revisions.length > 1 && <label>Saved revisions
          <select disabled={busy} value={history?.revision ?? current.revision}
            onChange={event => void showHistory(current, Number(event.target.value))}>
            {selected.revisions.map(revision => <option key={revision} value={revision}>
              Revision {revision}{revision === current.revision ? ' (current)' : ''}
            </option>)}
          </select>
        </label>}
        {history && <SequencePreview steps={history.steps} title={`Revision ${history.revision} · ${history.name}`} />}
        {preview && <SequencePreview steps={values} title="Sequence preview" />}
        {editable ? <form onSubmit={event => { event.preventDefault(); void save(); }}>
          <fieldset disabled={busy}>
            <div className="library-choices">
              <label>Sequence name
                <input required maxLength={sequenceLimits.name} value={name} onChange={event => setName(event.target.value)} />
              </label>
              <label>Visibility
                <select value={visibility} onChange={event => setVisibility(event.target.value as SequenceVisibility)}>
                  <option value="private">Private — only me</option>
                  <option value="workspace">Workspace — full operators</option>
                </select>
              </label>
            </div>
            <h3>Steps</h3>
            <p>Each delay starts after the previous step, or at the start for the first step.</p>
            {steps.length > 0 && <ol className="sequence-steps">
              {steps.map(({ key, value }, index) => <StepFields key={key} step={value} index={index} count={steps.length}
                onChange={step => setSteps(previous => previous.map(item => item.key === key ? { key, value: step } : item))}
                move={offset => move(index, offset)} remove={() => setSteps(previous => previous.filter(item => item.key !== key))} />)}
            </ol>}
            <div className="sequence-add">
              <label>Step type
                <select value={nextKind} onChange={event => setNextKind(event.target.value as StepKind)}>
                  {Object.entries(stepLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                </select>
              </label>
              <button type="button" disabled={steps.length >= sequenceLimits.steps} onClick={() => setSteps(previous => [
                ...previous, { key: crypto.randomUUID(), value: blankStep(nextKind) },
              ])}>Add step</button>
            </div>
            <button type="submit" className="operator-primary-button" disabled={!steps.length}>
              {busy ? 'Saving…' : current ? 'Save new revision' : 'Save sequence'}
            </button>
          </fieldset>
        </form> : <p>Copy this workspace sequence to make your own edits.</p>}
      </section>
    </div>}
  </OperatorShell>;
}
