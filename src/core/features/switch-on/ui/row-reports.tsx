import type {StoredReading} from '../model';
import {count} from './words';

const kinds:Record<string,string> = {refused:'Not loaded',partial:'Loaded, but',not_sent:'Not counted as sent',repeated:'Counted once'};

/** Every row that was not kept whole, grouped by reason, so a bad export can be fixed at its source. */
export function RowReports({reports}:{reports:StoredReading['reports']}) {
  if (!reports.length) return <p>Every row was read in full.</p>;
  return <ul className="switch-on-reports">{reports.map(report=><li key={report.kind+report.reason}>
    <strong>{count(report.rows.length,'row')}.</strong> {kinds[report.kind] ?? report.kind}: {report.reason}.{' '}
    {report.rows.length>12 ? <details><summary>Row numbers</summary><p>{report.rows.join(', ')}</p></details> : <span>Row{report.rows.length===1 ? '' : 's'} {report.rows.join(', ')}.</span>}
  </li>)}</ul>;
}
