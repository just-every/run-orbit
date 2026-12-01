import type { ArchivePart, ArchiveTable } from '../records/archive-schema';
import type { FoldArchiveTable } from '../records/archive-fold-catalog';

const draftTables = new Set(['drafts', 'record_mail_drafts']);
const column = 'additional_recipients_json';

export function preDraftRecipientsCatalog(catalog: ArchiveTable[]): ArchiveTable[] {
  return catalog.map(table => {
    if (!draftTables.has(table.name)) return table;
    const { objects } = table as FoldArchiveTable;
    return {
      ...table,
      columns: table.columns.filter(value => value.name !== column),
      ...(objects ? { objects: objects.map(object => object.type === 'table' && object.sql
        ? { ...object, sql: object.sql.replace(/, additional_recipients_json TEXT/i, '') }
        : object) } : {})
    };
  });
}

export function upgradeDraftRecipientsArchiveRecord(record: ArchivePart['records'][number]) {
  return draftTables.has(record.table) ? { ...record, row: { [column]: null, ...record.row } } : record;
}
