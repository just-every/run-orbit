import { useRef, useState, type FormEventHandler } from 'react';
import { maxQuantity, maxQuoteLines, maxUnitCents, taxChoices, type QuoteWorkspace } from '../../../quotes/model';

type EditorLine = { key: number; productId: string; unitPrice: string; quantity: number; discount: number };
const moneyInput = { type: 'number', min: 0, max: maxUnitCents / 100, step: '0.01', required: true } as const;

export function QuoteForm({ data, action, onSubmit, onCancel, busy }: {
  data: QuoteWorkspace;
  action: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onCancel: () => void;
  busy: boolean;
}) {
  const snapshot = data.current?.snapshot;
  const [lines, setLines] = useState<EditorLine[]>(() => snapshot?.lines.map((line, key) => ({
    key, productId: line.productId, unitPrice: (line.unitCents / 100).toFixed(2), quantity: line.quantity, discount: line.discountBps / 100,
  })) ?? [{ key: 0, productId: '', unitPrice: '', quantity: 1, discount: 0 }]);
  const nextKey = useRef(lines.length);
  const [taxKind, setTaxKind] = useState<string>(snapshot?.tax.kind ?? '');
  const update = (key: number, patch: Partial<EditorLine>) =>
    setLines(current => current.map(line => line.key === key ? { ...line, ...patch } : line));
  const add = () => {
    const key = nextKey.current++;
    setLines(current => [...current, { key, productId: '', unitPrice: '', quantity: 1, discount: 0 }]);
  };
  return <form method="post" action={action} onSubmit={onSubmit} className="deal-quote-form" aria-label="Edit quote">
    <input type="hidden" name="companyId" value={data.companyId ?? ''}/>
    <input type="hidden" name="previousVersion" value={data.currentVersion}/>
    <label>Quote recipient
      <select name="recipientId" required defaultValue={snapshot?.recipient.id ?? ''}>
        <option value="">Choose a recipient</option>
        {data.recipients.map(person => <option key={person.id} value={person.id}>
          {person.name ? `${person.name} (${person.email})` : person.email}
        </option>)}
      </select>
    </label>
    <label>Expiry date
      <input type="date" name="expiresOn" required min={data.today} defaultValue={snapshot?.expiresOn}/>
    </label>
    {lines.map((line, index) => <fieldset key={line.key} className="deal-quote-line">
      <legend>Line {index + 1}</legend>
      <label>Product
        <select name="productId" required value={line.productId} onChange={event => {
          const product = data.products.find(item => item.id === event.target.value);
          update(line.key, { productId: event.target.value, unitPrice: product ? (product.unitCents / 100).toFixed(2) : '' });
        }}>
          <option value="">Choose a product</option>
          {data.products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
        </select>
      </label>
      <label>Quantity
        <input type="number" name="quantity" min="1" max={maxQuantity} step="1" required defaultValue={line.quantity}/>
      </label>
      <label>Unit price (USD)
        <input name="unitCents" {...moneyInput} value={line.unitPrice} onChange={event => update(line.key, { unitPrice: event.target.value })}/>
      </label>
      <label>Discount (%)
        <input type="number" name="discountBps" min="0" max="100" step="0.01" required defaultValue={line.discount}/>
      </label>
      {lines.length > 1 && <button type="button" className="operator-text-button" onClick={() => setLines(current => current.filter(item => item.key !== line.key))}>
        Remove line {index + 1}
      </button>}
    </fieldset>)}
    {lines.length < maxQuoteLines && <button type="button" className="operator-text-button" onClick={add}>Add line</button>}
    <label>US sales tax treatment
      <select name="taxKind" required value={taxKind} onChange={event => setTaxKind(event.target.value)}>
        <option value="">Choose tax treatment</option>
        {Object.entries(taxChoices).map(([kind, label]) => <option value={kind} key={kind}>{label}</option>)}
      </select>
    </label>
    {taxKind === 'collect' && <label>US sales tax rate (%)
      <input name="taxRate" type="number" min="0.01" max="100" step="0.01" required
        defaultValue={snapshot?.tax.kind === 'collect' ? snapshot.tax.rateBps / 100 : ''}/>
    </label>}
    {taxKind && taxKind !== 'collect' && <label>Tax explanation
      <input key={taxKind} name="taxReason" required maxLength={200}
        defaultValue={snapshot?.tax.kind === taxKind && snapshot.tax.kind !== 'collect' ? snapshot.tax.reason : ''}/>
    </label>}
    <div className="deal-quote-actions">
      <button className="operator-button" disabled={busy}>Save version for review</button>
      <button className="operator-text-button" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>;
}
