import { sequenceLimits, stepLabels, type SequenceStep, type StepKind } from '../model';

export function blankStep(kind: StepKind): SequenceStep {
  switch (kind) {
    case 'email': return { kind, delayBusinessDays: 0, subject: '', body: '' };
    case 'wait': return { kind, delayBusinessDays: 1 };
    default: return { kind, delayBusinessDays: 0, instructions: '' };
  }
}

export function StepFields({ step, index, count, onChange, move, remove }: {
  step: SequenceStep;
  index: number;
  count: number;
  onChange: (step: SequenceStep) => void;
  move: (offset: number) => void;
  remove: () => void;
}) {
  const position = index + 1;
  return <li className="sequence-step">
    <fieldset>
      <legend>Step {position} · {stepLabels[step.kind]}</legend>
      <div className="sequence-step-actions">
        <button type="button" className="operator-text-button" disabled={index === 0}
          aria-label={`Move step ${position} up`} onClick={() => move(-1)}>Move up</button>
        <button type="button" className="operator-text-button" disabled={position === count}
          aria-label={`Move step ${position} down`} onClick={() => move(1)}>Move down</button>
        <button type="button" className="operator-text-button"
          aria-label={`Remove step ${position}`} onClick={remove}>Remove</button>
      </div>
      <label>Business-day delay
        <input type="number" required min={step.kind === 'wait' ? 1 : 0} max={sequenceLimits.delay} step={1}
          value={Number.isNaN(step.delayBusinessDays) ? '' : step.delayBusinessDays}
          onChange={event => onChange({ ...step, delayBusinessDays: event.target.valueAsNumber })} />
      </label>
      {step.kind === 'email' && <>
        <label>Email subject
          <input required maxLength={sequenceLimits.subject} value={step.subject}
            onChange={event => onChange({ ...step, subject: event.target.value })} />
        </label>
        <label>Email body
          <textarea required rows={4} maxLength={sequenceLimits.body} value={step.body}
            onChange={event => onChange({ ...step, body: event.target.value })} />
        </label>
      </>}
      {'instructions' in step && <label>Instructions
        <textarea required rows={3} maxLength={sequenceLimits.instructions} value={step.instructions}
          onChange={event => onChange({ ...step, instructions: event.target.value })} />
      </label>}
    </fieldset>
  </li>;
}
