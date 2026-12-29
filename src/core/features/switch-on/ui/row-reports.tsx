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

/** The columns Orbit dropped, and the rows where one of them may hold a request to stop. */
export function DroppedColumns({reading:{ignored,mayAskToStop}}:{reading:Pick<StoredReading,'ignored'|'mayAskToStop'>}) {
  if (!ignored.length && !mayAskToStop?.length) return null;
  const columns = [...new Set((mayAskToStop ?? []).map(({column})=>column))];
  return <>
    {ignored.length>0 && <p><strong>Not kept: {ignored.join(', ')}.</strong>{' '}
      {!mayAskToStop ? 'This file was loaded before Orbit looked there for requests to stop. Read the original file. If you load the same file again, Orbit adds any warning and counts no send twice.'
        : !columns.length && 'Orbit found no plain request to stop there. That is no clearance to send. Read the original file.'}</p>}
    {columns.map(column=>{
      const rows = mayAskToStop!.filter(mark=>mark.column===column), list = rows.map(({row,email})=>`${row} (${email ?? 'no address'})`).join(', ');
      return <div key={column} className="switch-on-may-ask"><p><strong>May ask us to stop, in {column}.</strong> {rows.length>12 ? count(rows.length,'entry','entries') : `Row${rows.length===1 ? '' : 's'} ${list}`}</p>
        {rows.length>12 && <details><summary>Rows and addresses</summary><p>{list}</p></details>}</div>;
    })}
    {columns.length>0 && <p>These are warnings. Orbit has not recorded a stop for them. Read those rows in the original file before anyone writes, and mark whoever did ask as <strong>Do not contact</strong>.</p>}
  </>;
}

/** Which rows stop somebody, and which of them say only that the mail failed. */
export function StopRows({reading:{stopRows=[],undeliveredRows}}:{reading:Pick<StoredReading,'stopRows'|'undeliveredRows'>}) {
  if (!stopRows.length) return null;
  if (!undeliveredRows) return <details><summary>Rows with stops</summary><p>{stopRows.join(', ')}</p></details>;
  const others = stopRows.filter(row=>!undeliveredRows.includes(row));
  return <details><summary>Rows with stops</summary>
    {others.length>0 && <p>Wants no more email, or no reason given: {others.join(', ')}</p>}
    {undeliveredRows.length>0 && <p>Mail could not be delivered: {undeliveredRows.join(', ')}</p>}
  </details>;
}
