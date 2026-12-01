import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthenticatedOperator } from '../identity';
import { createId } from '../../shared/ids';
import { attachmentInput, attachmentLimit, storeAttachment, tooLarge } from './attachment-upload';
import { DealAttachmentsRepository } from './attachments';
import { RecordError } from './shared';

const id = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);

export function dealAttachmentRoutes(db: D1Database, bucket: R2Bucket | undefined, full: boolean) {
  const app = new Hono<{ Variables: { operator: AuthenticatedOperator } }>();
  const repository = bucket && new DealAttachmentsRepository(db, bucket);
  app.use('*', async (c, next) => {
    if (!full) return c.json({ error: 'Files require current full operator access.' }, 403);
    if (!repository) return c.json({ error: 'File storage is unavailable on this installation.' }, 503);
    await next();
  });
  app.get('/', async c => c.json({ files: await repository!.list(c.req.param('id')!, c.get('operator')) }));
  app.post('/', async c => {
    const operator = c.get('operator'), dealId = c.req.param('id')!, callId = c.req.query('call');
    if (callId !== undefined && !id.safeParse(callId).success) throw new RecordError(400, 'Choose a valid logged call.');
    const prefix = await repository!.dealPrefix(dealId, operator, callId);
    const input = attachmentInput(c.req.query('name'), c.req.query('size'));
    const length = c.req.header('Content-Length');
    if (length !== undefined && Number(length) > attachmentLimit) throw tooLarge();
    if (c.req.header('Content-Type') !== 'application/octet-stream' || !c.req.raw.body) {
      throw new RecordError(400, 'Send the selected file as the request body.');
    }
    if (length !== undefined && Number(length) !== input.size) throw new RecordError(400, 'The request length does not match the selected file size.');
    const fileId = createId(), key = prefix + fileId;
    const checkTarget = () => repository!.dealPrefix(dealId, operator, callId);
    await storeAttachment(bucket!, key, c.req.raw.body, input, { name: input.name, actor: operator.operatorId, callId: callId ?? '' }, checkTarget);
    try {
      await checkTarget();
    } catch (error) {
      await bucket!.delete(key);
      throw error;
    }
    return c.json({ id: fileId }, 201);
  });
  app.get('/:fileId', async c => {
    const parsed = id.safeParse(c.req.param('fileId'));
    if (!parsed.success) throw new RecordError(400, 'Invalid file ID.');
    const { object, name } = await repository!.download(c.req.param('id')!, parsed.data, c.get('operator'));
    const encoded = encodeURIComponent(name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
    return new Response(c.req.method === 'HEAD' ? null : object.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(object.size),
        'Content-Disposition': `attachment; filename*=UTF-8''${encoded}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
  return app;
}
