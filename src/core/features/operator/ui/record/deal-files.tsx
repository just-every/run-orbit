import { useCallback, useRef, useState, type FormEvent } from 'react';
import type { DealAttachment } from '../../../records/attachments';
import { attachmentAccept, attachmentLimit } from '../../../records/attachment-upload';
import { InlineConfirm } from '../autosave/inline-confirm';
import { formatDateTime } from '../formatters';
import { recordsRequest } from '../records-api';
import { useOperatorResource } from '../use-operator-resource';

const filesPath = (id: string) => `records/opportunity/${id}/files`;
const bytes = new Intl.NumberFormat(undefined, { unit: 'byte', style: 'unit' });

export function AttachmentPicker({ dealId, callId, onUploaded }: { dealId: string; callId?: string; onUploaded: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);

  async function upload(file?: File) {
    if (!file || pending.current) return;
    if (file.size > attachmentLimit) {
      setStatus({ text: 'The file exceeds the 100 MB upload limit.', error: true });
      return;
    }
    pending.current = true;
    setUploading(true);
    setStatus(null);
    try {
      const query = new URLSearchParams({ name: file.name, size: String(file.size) });
      if (callId) query.set('call', callId);
      const response = await fetch(`/api/v1/${filesPath(dealId)}?${query}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(result?.error ?? 'File upload failed.');
      }
      if (picker.current) picker.current.value = '';
      setStatus({ text: 'File uploaded.' });
      onUploaded();
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : 'File upload failed.', error: true });
    } finally {
      pending.current = false;
      setUploading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void upload(picker.current?.files?.[0]);
  }

  return <form className="r-file-picker" onSubmit={submit}
    onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      if (event.dataTransfer.files.length === 1) void upload(event.dataTransfer.files[0]);
      else setStatus({ text: 'Drop one file at a time.', error: true });
    }}>
    <label className="r-file-label">{callId ? 'Call attachment' : 'Deal attachment'}
      <input ref={picker} type="file" accept={attachmentAccept} disabled={uploading} required/>
    </label>
    <p className="r-muted">Choose or drop a file up to 100 MB.</p>
    <button className="operator-button" type="submit" disabled={uploading}>{uploading ? 'Uploading…' : 'Upload file'}</button>
    {status && <p role={status.error ? 'alert' : 'status'}>{status.text}</p>}
  </form>;
}

function DeleteAttachment({ dealId, file, version, onDeleted }: {
  dealId: string; file: DealAttachment; version?: number; onDeleted: (fileCleanupPending?: boolean) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const action = version === undefined ? 'Delete file' : `Delete version ${version}`;

  async function remove() {
    setBusy(true);
    setError('');
    try {
      const path = `${filesPath(dealId)}/${file.id}`;
      const result = await recordsRequest<{ fileCleanupPending: boolean }>(version === undefined ? `${path}/all` : path, 'DELETE');
      setAsking(false);
      onDeleted(result.fileCleanupPending);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return asking
    ? <InlineConfirm busy={busy} error={error} action={action} keep="Keep it"
      sentence={version === undefined ? `Delete all versions of ${file.name}?` : `Delete version ${version} of ${file.name}?`}
      onConfirm={() => void remove()} onKeep={() => {
        setAsking(false);
        setError('');
        requestAnimationFrame(() => trigger.current?.focus());
      }}/>
    : <button ref={trigger} type="button" className="operator-text-button" onClick={() => setAsking(true)}>{action}</button>;
}

export function DealFiles({ dealId, revision, onUploaded, onDeleted, cleanupQueued }: {
  dealId: string; revision: number; onUploaded: () => void; onDeleted: (fileCleanupPending?: boolean) => void; cleanupQueued: boolean;
}) {
  const load = useCallback(() => recordsRequest<{ files: DealAttachment[] }>(filesPath(dealId)), [dealId, revision]);
  const { data, error, loading, reload } = useOperatorResource(`deal-files:${dealId}`, load);
  const groups = new Map<string, DealAttachment[]>();
  const files = [...(data?.files ?? [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id.localeCompare(a.id));
  for (const file of files) {
    const key = JSON.stringify([file.call?.id ?? null, file.name]);
    const versions = groups.get(key) ?? [];
    versions.push(file);
    groups.set(key, versions);
  }

  return <section className="r-file-panel" aria-labelledby="deal-files-heading">
    <h2 id="deal-files-heading">Files</h2>
    {cleanupQueued && <p role="status">File removal from storage was queued. Orbit retries it automatically.</p>}
    {!error && <AttachmentPicker dealId={dealId} onUploaded={onUploaded}/>}
    {error ? <p role="alert">{error.message} <button className="operator-text-button" type="button" onClick={reload}>Retry</button></p>
      : loading ? <p role="status">Loading files…</p>
      : !groups.size ? <p className="r-empty">No files attached yet.</p>
      : <ul className="r-file-list">{[...groups].map(([key, versions]) => <li key={key}>
        <h3>{versions[0].name}</h3>
        <ol>{versions.map((file, index) => <li key={file.id}>
          <a href={`/api/v1/${filesPath(dealId)}/${file.id}`}>Download version {versions.length - index}</a>
          <div className="r-muted">{file.type} · {bytes.format(file.size)} · {file.uploader} · {formatDateTime(file.uploadedAt)}</div>
          <div className="r-file-version-actions">
            {file.call ? <a href={`#entry-${file.call.id}`}>Logged call · {formatDateTime(file.call.occurredAt)}</a> : <span>Deal attachment</span>}
            {versions.length > 1 && <DeleteAttachment dealId={dealId} file={file} version={versions.length - index} onDeleted={onDeleted}/>}
          </div>
        </li>)}</ol>
        <DeleteAttachment dealId={dealId} file={versions[0]} onDeleted={onDeleted}/>
      </li>)}</ul>}
  </section>;
}
