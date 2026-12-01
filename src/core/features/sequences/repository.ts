import { archiveImportActive, archiveMaintenanceMessage } from '../../platform/archive-maintenance';
import { createId } from '../../shared/ids';
import { isFullOperator } from '../access/identity-class';
import { audit } from '../records/shared';
import { sequenceLimits } from './model';
import type { SequenceDetail, SequenceInput, SequenceStep, SequenceSummary, SequenceVisibility, SavedSequence } from './model';

interface SequenceRow {
  sequence_id: string;
  revision: number;
  owner_id: string;
  name: string;
  visibility: SequenceVisibility;
  steps_json: string;
}

type SummaryRow = Omit<SequenceRow, 'steps_json'>;
const latest = 'NOT EXISTS (SELECT 1 FROM sales_sequence_versions newer WHERE newer.sequence_id=v.sequence_id AND newer.revision>v.revision)';
const visible = "(v.owner_id=? OR v.visibility='workspace')";

export class SequenceError extends Error {
  constructor(readonly status: 403 | 404 | 409 | 503, message: string) { super(message); }
}

function summarize(row: SummaryRow, actor: string): SequenceSummary {
  return { id: row.sequence_id, revision: row.revision, name: row.name, visibility: row.visibility, owned: row.owner_id === actor };
}

function expand(row: SequenceRow, actor: string): SavedSequence {
  return { ...summarize(row, actor), steps: JSON.parse(row.steps_json) as SequenceStep[] };
}

function unavailable(): never { throw new SequenceError(404, 'Sequence is unavailable.'); }
function changed(): never { throw new SequenceError(409, 'The sequence changed. Reopen it and try again.'); }

export class SequenceRepository {
  constructor(private readonly db: D1Database) {}

  private async requireAuthor(actor: string) {
    if (!await isFullOperator(this.db, actor)) throw new SequenceError(403, 'Sequences require a full operator.');
  }

  private async current(actor: string, id: string): Promise<SequenceRow> {
    const row = await this.db.prepare(`SELECT v.* FROM sales_sequence_versions v WHERE v.sequence_id=? AND ${latest} AND ${visible}`)
      .bind(id, actor).first<SequenceRow>();
    if (!row) return unavailable();
    return row;
  }

  async list(actor: string): Promise<SequenceSummary[]> {
    await this.requireAuthor(actor);
    const rows = await this.db.prepare(`SELECT v.sequence_id,v.revision,v.owner_id,v.name,v.visibility
      FROM sales_sequence_versions v WHERE ${latest} AND ${visible} ORDER BY v.name COLLATE NOCASE,v.sequence_id`)
      .bind(actor).all<SummaryRow>();
    return rows.results.map(row => summarize(row, actor));
  }

  async detail(actor: string, id: string): Promise<SequenceDetail> {
    await this.requireAuthor(actor);
    const current = expand(await this.current(actor, id), actor);
    return { current, revisions: await this.revisions(actor, id, current.revision) };
  }

  private async revisions(actor: string, id: string, through: number) {
    const rows = await this.db.prepare(`SELECT v.revision FROM sales_sequence_versions v
      WHERE v.sequence_id=? AND v.revision<=? AND ${visible} ORDER BY v.revision DESC`)
      .bind(id, through, actor).all<{ revision: number }>();
    return rows.results.map(row => row.revision);
  }

  async readRevision(actor: string, id: string, revision: number): Promise<SavedSequence> {
    await this.requireAuthor(actor);
    const row = await this.db.prepare(`SELECT v.* FROM sales_sequence_versions v
      WHERE v.sequence_id=? AND v.revision=? AND ${visible}
      AND EXISTS (SELECT 1 FROM sales_sequence_versions current
        WHERE current.sequence_id=v.sequence_id AND (current.owner_id=? OR current.visibility='workspace')
        AND current.revision=(SELECT MAX(revision) FROM sales_sequence_versions WHERE sequence_id=v.sequence_id))`)
      .bind(id, revision, actor, actor).first<SequenceRow>();
    if (!row) return unavailable();
    return expand(row, actor);
  }

  async create(actor: string, input: SequenceInput) {
    await this.requireAuthor(actor);
    return this.insert(actor, createId(), 1, input);
  }

  async revise(actor: string, id: string, revision: number, input: SequenceInput) {
    await this.requireAuthor(actor);
    const source = await this.current(actor, id);
    if (source.owner_id !== actor) throw new SequenceError(403, 'Copy this shared sequence to edit it.');
    if (source.revision !== revision) return changed();
    return this.insert(actor, id, revision + 1, input, source);
  }

  async copy(actor: string, id: string, revision: number) {
    await this.requireAuthor(actor);
    const source = await this.current(actor, id);
    if (source.visibility !== 'workspace') return unavailable();
    if (source.revision !== revision) return changed();
    return this.insert(actor, createId(), 1, {
      name: `${source.name.slice(0, sequenceLimits.name - ' (copy)'.length).trimEnd()} (copy)`,
      visibility: 'private',
      steps: expand(source, actor).steps,
    }, source);
  }

  private async insert(actor: string, id: string, revision: number, input: SequenceInput, source?: SequenceRow): Promise<SequenceDetail> {
    const at = new Date().toISOString();
    const statements = [this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'sequence_permission_changed',NULL
      WHERE EXISTS (SELECT 1 FROM runtime_controls WHERE name='archive_import')
      OR NOT EXISTS (SELECT 1 FROM operators o WHERE o.id=? AND o.status='active'
        AND NOT EXISTS (SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id))`).bind(actor)];
    const copied = source && source.sequence_id !== id;
    if (source) {
      const access = copied ? "v.visibility='workspace' AND v.name=? AND v.steps_json=?" : 'v.owner_id=?';
      statements.push(this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'sequence_revision_changed',NULL
        WHERE NOT EXISTS (SELECT 1 FROM sales_sequence_versions v
          WHERE v.sequence_id=? AND v.revision=? AND ${latest} AND ${access})`)
        .bind(source.sequence_id, source.revision, ...(copied ? [source.name, source.steps_json] : [actor])));
    }
    statements.push(
      this.db.prepare('INSERT INTO sales_sequence_versions(sequence_id,revision,owner_id,name,visibility,steps_json,saved_at) VALUES(?,?,?,?,?,?,?)')
        .bind(id, revision, actor, input.name, input.visibility, JSON.stringify(input.steps), at),
      audit(this.db, actor, copied ? 'sequence.copied' : 'sequence.saved', 'sales_sequence', id, {
        revision, visibility: input.visibility,
      }, at),
    );
    try {
      await this.db.batch(statements);
    } catch (error) {
      if (!String(error).includes('runtime_controls.value')) throw error;
      if (await archiveImportActive(this.db)) throw new SequenceError(503, archiveMaintenanceMessage);
      await this.requireAuthor(actor);
      return changed();
    }
    return {
      current: { id, revision, owned: true, name: input.name, visibility: input.visibility, steps: input.steps },
      revisions: await this.revisions(actor, id, revision),
    };
  }
}
