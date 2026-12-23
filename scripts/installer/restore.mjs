import { RerError } from '@runeditrun/rer/errors';
import { PortabilityError } from '@runeditrun/rer/modules/portability';
import { fileRecords } from '@runeditrun/rer/modules/portability/files';
import { tombstone } from '@runeditrun/rer/modules/portability/journal';

// A stop or a withdrawal is a new audit entry. A person or a colleague is closed in the row itself.
const said = ['contact.suppressed', 'marketing.consent-withdrawn'];
const closed = { contacts: row => row.contactability === 'do_not_contact', operators: row => row.status === 'removed' };

async function read(path) {
 let manifest; const stops = new Set(), closedRows = new Set(), openRows = new Set();
 for await (const record of fileRecords(path)) {
  if (record.kind === 'manifest') manifest = record;
  if (record.kind === 'part') for (const { kind, table, row } of record.items) if (kind === 'row') {
   if (table === 'audit_entries' && said.includes(row.action)) stops.add(row.id);
   if (Object.hasOwn(closed, table)) (closed[table](row) ? closedRows : openRows).add(`${table} ${row.id}`);
  }
 }
 return { ...manifest, stops, closedRows, openRows };
}

const refuse = (code, reason) => new RerError('restore_refused', `Restore refused (${code}): ${reason} Nothing was changed. Restore the latest backup alone, the one you gave with --journal: rer import --input FILE.`, 4);

/** A later backup given with --journal says what happened after the older one. Stop where the older one would undo it. */
export async function refuseUndoing({ path, journal }) {
 if (!journal) return;
 let older, later;
 try { older = await read(path); later = await read(journal); }
 // The restore itself checks both files whole and names what is wrong with one.
 catch (error) { if (error instanceof PortabilityError || error.message === 'archive_json') return; throw error; }
 if (older.sourceIdentity !== later.sourceIdentity || older.epoch > later.epoch) return;
 // An erased contact's row is gone from the later backup; its journal need not say so. A colleague's row stays, without its values.
 const gone = [...older.openRows, ...older.closedRows].some(key => !later.openRows.has(key) && !later.closedRows.has(key));
 // Drop the journal part once `rer import --journal` itself stops at the redaction checkpoint again (rer 0.2.282 does not).
 if (gone || older.epoch < later.epoch && later.journal.includes(await tombstone(later.sourceIdentity, 'rer_portability_state', { id: 1 })))
  throw refuse('erasure_epoch', 'somebody was erased after the --input backup was made, and it would bring them back.');
 if ([...later.stops].some(id => !older.stops.has(id)) || [...later.closedRows].some(key => older.openRows.has(key)))
  throw refuse('later_stop', 'after the --input backup was made, somebody was marked Do not contact, withdrew their consent or lost their access, and it would undo that.');
}
