import { stepLabels, type SequenceStep } from '../model';

export function SequencePreview({ steps, title }: { steps: SequenceStep[]; title: string }) {
  let day = 0;
  return <section className="sequence-preview" aria-label={title}>
    <h3>{title}</h3>
    <p>Timing is relative to the start. Day 0 is the starting business day.</p>
    {steps.length ? <ol>
      {steps.map((step, index) => {
        const delay = step.delayBusinessDays;
        day += Number.isInteger(delay) && delay >= 0 ? delay : NaN;
        return <li key={index}>
          <strong>{stepLabels[step.kind]}</strong>
          <span>{Number.isFinite(day) ? `Business day ${day}` : 'Timing incomplete'}{Number.isFinite(delay) ? ` · ${delay}-day delay` : ''}</span>
          {step.kind === 'email' && <><p><b>{step.subject || 'Email subject'}</b></p><p>{step.body}</p></>}
          {'instructions' in step && <p>{step.instructions}</p>}
        </li>;
      })}
    </ol> : <p>Add a step to see it here.</p>}
  </section>;
}
