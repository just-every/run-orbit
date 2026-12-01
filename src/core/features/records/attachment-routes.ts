import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthenticatedOperator } from '../identity';
import { attachmentContentType, attachmentInput, attachmentLimit, tooLarge } from './attachment-upload';
import { DealAttachmentsRepository } from './attachments';
import { RecordError } from './shared';

const id = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);

export function dealAttachmentRoutes(db: D1Database, bucket: R2Bucket | undefined, full: boolean) {
  const app = new Hono<{ Variables: { operator: AuthenticatedOperator } }>();
  if (!full) return app.all('*', c => c.json({ error: 'Files require current full operator access.' }, 403));
  if (!bucket) return app.all('*', c => c.json({ error: 'File storage is unavailable on this installation.' }, 503));
  const repository = new DealAttachmentsRepository(db, bucket);
  app.get('/', async c => c.json({ files: await repository.list(c.req.param('id')!, c.get('operator')) }));
  app.post('/', async c => {
    const operator = c.get('operator'), dealId = c.req.param('id')!, callId = c.req.query('call');
    if (callId !== undefined && !id.safeParse(callId).success) throw new RecordError(400, 'Choose a valid logged call.');
    const input = attachmentInput(c.req.query('name'), c.req.query('size'));
    const length = c.req.header('Content-Length');
    if (length !== undefined && Number(length) > attachmentLimit) throw tooLarge();
    if (c.req.header('Content-Type') !== 'application/octet-stream' || !c.req.raw.body) {
      throw new RecordError(400, 'Send the selected file as the request body.');
    }
    if (length !== undefined && Number(length) !== input.size) throw new RecordError(400, 'The request length does not match the selected file size.');
    const fileId = await repository.upload(dealId, operator, callId, c.req.raw.body, input);
    return c.json({ id: fileId }, 201);
  });
  app.get('/:fileId', async c => {
    const parsed = id.safeParse(c.req.param('fileId'));
    if (!parsed.success) throw new RecordError(400, 'Invalid file ID.');
    const { object, name } = await repository.download(c.req.param('id')!, parsed.data, c.get('operator'));
    const encoded = encodeURIComponent(name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
    return new Response(object.body, {
      headers: {
        'Content-Type': attachmentContentType(name),
        'Content-Length': String(object.size),
        'Content-Disposition': `attachment; filename*=UTF-8''${encoded}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
  for (const scope of ['version', 'file'] as const) {
    app.delete(scope === 'file' ? '/:fileId/all' : '/:fileId', async c => {
      const parsed = id.safeParse(c.req.param('fileId'));
      if (!parsed.success) throw new RecordError(400, 'Invalid file ID.');
      const result = await repository.remove(c.req.param('id')!, parsed.data, c.get('operator'), scope);
      return c.json(result, result.fileCleanupPending ? 202 : 200);
    });
  }
  return app;
}
