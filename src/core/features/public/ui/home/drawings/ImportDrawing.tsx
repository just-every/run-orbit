const LABEL = "Drawing of Orbit's contact import: the CSV's Email and Full name columns mapped to contact email and contact name, then the dry run, 221 rows to check and 0 that will not import, and the button Apply reviewed import.";

const mapping = [["Contact email", "Email"], ["Contact name", "Full name"]];

/** The contact import (Settings › Data › Move in) after its dry run, ready to apply. */
export function ImportDrawing() {
  return (
    <figure className="ob-figure ob-figure--import" role="img" aria-label={LABEL}>
      <span className="ob-disc" aria-hidden="true" />
      <div className="ob-card ob-sheet ob-import">
        <p className="ob-sheet-title">Import contacts</p>
        <p className="ob-sheet-eyebrow">Map CSV columns</p>
        <ul className="ob-import-map">
          {mapping.map(([field, column]) => <li key={field}><span>{field}</span><span aria-hidden="true">←</span><span className="ob-chip">{column}</span></li>)}
        </ul>
        <p className="ob-import-report"><b>221</b> rows to check · <b>0</b> will not import</p>
        <span className="ob-fake-button">Apply reviewed import</span>
      </div>
    </figure>
  );
}
