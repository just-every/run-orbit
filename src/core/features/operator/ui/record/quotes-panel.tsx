import { useCallback, useState, type FormEvent } from 'react';
import { maxUnitCents, quoteMoney, quotePercent, taxDisclosure, type QuoteVersion, type QuoteWorkspace } from '../../../quotes/model';
import { OperatorState } from '../operator-shell';
import { useOperatorResource } from '../use-operator-resource';
import { QuoteForm } from './quote-form';
import { useRefresh } from './use-refresh';
import './quotes.css';

async function quoteRequest<T>(url: string, body?: FormData): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    ...(body ? { method: 'POST', body: new URLSearchParams(Array.from(body, ([name, value]) => [name, String(value)])) } : {}),
  });
  const value = await response.json() as { error?: string };
  if (!response.ok) throw new Error(value.error ?? 'The quote operation could not be confirmed.');
  return value as T;
}

function QuoteReview({ quote }: { quote: QuoteVersion }) {
  const { snapshot } = quote;
  const { recipient, lines } = snapshot;
  return <div className="deal-quote-review">
    <h3>Version {quote.version}</h3>
    <p>{quote.approvedAt ? 'Approved for PDF export' : 'Approval required'}</p>
    <p>{snapshot.opportunity} · {snapshot.company}</p>
    <p>Prepared for {recipient.name ? `${recipient.name} (${recipient.email})` : recipient.email}</p>
    <p>Valid through {snapshot.expiresOn} ({snapshot.timezone}) · USD</p>
    <ul className="deal-quote-lines">
      {lines.map((line, index) => <li key={index}>
        <strong>{line.product}</strong>
        <span>{line.quantity} × {quoteMoney(line.unitCents)} · {quotePercent(line.discountBps)} discount ({quoteMoney(line.discountCents)})</span>
        <strong>{quoteMoney(line.netCents)}</strong>
      </li>)}
    </ul>
    <dl className="deal-quote-totals">
      <div><dt>Subtotal</dt><dd>{quoteMoney(snapshot.subtotalCents)}</dd></div>
      <div><dt>Discount</dt><dd>{quoteMoney(snapshot.discountCents)}</dd></div>
      <div><dt>Sales tax</dt><dd>{quoteMoney(snapshot.taxCents)}</dd></div>
      <div><dt>Total USD</dt><dd>{quoteMoney(snapshot.totalCents)}</dd></div>
    </dl>
    <p>{taxDisclosure(snapshot.tax)}</p>
  </div>;
}

function QuoteControls({ data, path, reload }: { data: QuoteWorkspace; path: string; reload: () => void }) {
  const [editing, setEditing] = useState<QuoteWorkspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = data.current;
  const recipient = current && data.recipients.find(person => person.id === current.snapshot.recipient.id);
  const recipientIsCurrent = recipient && recipient.name === current?.snapshot.recipient.name && recipient.email === current?.snapshot.recipient.email;
  const expired = current && current.snapshot.expiresOn < data.today;

  async function submit(event: FormEvent<HTMLFormElement>, saved?: () => void) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await quoteRequest(form.action, body);
      saved?.();
      reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <details className="deal-quote-book">
      <summary>Company price book</summary>
      {data.products.length > 0 && <ul className="deal-quote-lines">
        {data.products.map(product => <li key={product.id}><span>{product.name}</span><strong>{quoteMoney(product.unitCents)}</strong></li>)}
      </ul>}
      <form method="post" action={path + '/products'} aria-label="Add a price book product"
        className="deal-quote-form" onSubmit={event => {
          const form = event.currentTarget;
          void submit(event, () => form.reset());
        }}>
        <input type="hidden" name="companyId" value={data.companyId ?? ''}/>
        <label>Product name<input name="name" required maxLength={100}/></label>
        <label>Default unit price (USD)<input name="unitCents" type="number" min="0" max={maxUnitCents / 100} step="0.01" required/></label>
        <button className="operator-button" disabled={busy}>Add product</button>
      </form>
    </details>
    {editing ? <QuoteForm data={editing} action={path + '/versions'} busy={busy}
      onSubmit={event => void submit(event, () => setEditing(null))}
      onCancel={() => { setEditing(null); setError(''); }}/> : <>
      {current && <QuoteReview quote={current}/>}
      <div className="deal-quote-actions">
        {current && !current.approvedAt && !expired && recipientIsCurrent && <form method="post"
          action={path + `/versions/${current.id}/approve`} onSubmit={event => void submit(event)}>
          <input type="hidden" name="recipientId" value={current.snapshot.recipient.id}/>
          <button className="operator-button" disabled={busy}>Approve version {current.version} for PDF export</button>
        </form>}
        {current?.approvedAt && <a className="operator-button" href={path + `/versions/${current.id}/pdf`}>Download version {current.version} PDF</a>}
        {data.products.length > 0 && data.recipients.length > 0 &&
          <button type="button" className={current ? 'operator-text-button' : 'operator-button'} disabled={busy}
            onClick={() => { setEditing(data); setError(''); }}>{current ? 'Edit as new version' : 'Create quote'}</button>}
      </div>
      {current && !current.approvedAt && (expired
        ? <p>This version has expired. Save a new version with a later expiry.</p>
        : !recipientIsCurrent && <p>The saved recipient has changed or is unavailable. Review a new version with a current recipient.</p>)}
      {!data.products.length && <p>Add a product to the company price book to start a quote.</p>}
      {!data.recipients.length && <p>Link a contactable person with an email address from this company to choose a quote recipient.</p>}
    </>}
    {error && <OperatorState kind="error">{error}</OperatorState>}
    {data.history.some(item => item.id !== current?.id) && <details className="deal-quote-book">
      <summary>Previous versions</summary>
      <ul className="deal-quote-lines">
        {data.history.filter(item => item.id !== current?.id).map(item => <li key={item.id}>
          {item.approvedAt
            ? <a href={path + `/versions/${item.id}/pdf`}>Download version {item.version} PDF</a>
            : <span>Version {item.version} · Superseded draft</span>}
        </li>)}
      </ul>
    </details>}
  </>;
}

export function QuotesPanel({ opportunityId }: { opportunityId: string }) {
  const path = `/api/v1/quotes/opportunities/${opportunityId}`;
  const load = useCallback(() => quoteRequest<QuoteWorkspace>(path), [path]);
  const resource = useOperatorResource(path, load);
  useRefresh(resource.reload);
  const { data, error } = resource;
  return <section id="deal-quotes" className="operator-surface deal-quotes" aria-labelledby="deal-quotes-title">
    <h2 id="deal-quotes-title">Quotes</h2>
    {error ? <OperatorState kind="error">{error.message}</OperatorState>
      : !data ? <OperatorState>Loading quotes…</OperatorState>
      : !data.companyId ? <p>Link a company to this opportunity to use its price book and create a quote.</p>
      : <QuoteControls key={data.companyId} data={data} path={path} reload={resource.reload}/>}
  </section>;
}
