import assert from 'node:assert/strict';
import {createServer, request} from 'node:https';
import {text} from 'node:stream/consumers';
import {closeServer, customCertificate, serverOrigin} from './http-listener-fixture';

/** Both ends of the test use a private, disposable CA on loopback. */
export function localFetch(ca: string, origin: string) {
  return async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(input);
    const body = init.body;
    assert.ok(body == null || typeof body === 'string');
    assert.ok(url.origin === origin && url.hostname === '127.0.0.1');
    return new Promise<Response>((resolve, reject) => {
      const req = request(url, {ca, method: init.method, headers: Object.fromEntries(new Headers(init.headers)),
        signal: init.signal ?? undefined}, async res => {
        try {
          const body = await text(res);
          resolve(new Response(body || null, {status: res.statusCode, headers: res.headers as Record<string,string>}));
        } catch (error) { reject(error); }
      });
      req.on('error', reject);
      req.end(body);
    });
  };
}

export async function ownerProofRecorder(directory: string) {
  const certificate = await customCertificate(directory);
  const credential = crypto.randomUUID();
  const messages: {to: string; subject: string; text: string; messageKey: string; messageId: string}[] = [];
  const path = '/api/managed-mail/send';
  const server = createServer(certificate, async (req, res) => {
    if (req.url !== path || req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + credential) {
      res.writeHead(403).end();
      return;
    }
    const messageId = `<${crypto.randomUUID()}@recorder.test>`;
    messages.push({...JSON.parse(await text(req)), messageId});
    res.writeHead(202, {'content-type': 'application/json'}).end(JSON.stringify({messageId}));
  });
  const {origin} = await serverOrigin(server, '127.0.0.1', true);
  const url = origin + path;
  return {certificate, credential, url, messages, close: () => closeServer(server),
    async forward(req: Request) {
      assert.equal(req.url, url);
      return localFetch(certificate.cert, origin)(url, {method: req.method, headers: req.headers, body: await req.text()});
    },
  };
}
