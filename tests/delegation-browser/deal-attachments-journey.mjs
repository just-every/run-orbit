import { expect } from '@playwright/test';

/** Native deal and call pickers, metadata and version links on the emitted Worker. */
export async function dealAttachmentsJourney(page) {
  const origin = new URL((await page.request.get('/health')).url()).origin;
  const settings = await (await page.request.get('/api/v1/settings')).json();
  const records = '/api/v1/records/opportunity';
  const deal = await page.request.post(records, {
    headers: { Origin: origin },
    data: { title: 'File versions browser proof', stage_id: settings.stages[0].id, value_cents: 0 },
  });
  expect(deal.status()).toBe(201);
  const { id } = await deal.json();
  const call = await page.request.post(`${records}/${id}/entries`, {
    headers: { Origin: origin },
    data: { kind: 'call', text: 'Discussed the terms', occurredAt: new Date(Date.now() - 1000).toISOString(), durationMinutes: 5 },
  });
  expect(call.ok()).toBeTruthy();
  const { id: callId } = await call.json();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app/opportunities/' + id);
  const panel = page.getByRole('region', { name: 'Files', exact: true });
  const upload = async (container, label, name, mimeType, bytes) => {
    await container.getByLabel(label).setInputFiles({ name, mimeType, buffer: Buffer.from(bytes) });
    await container.getByRole('button', { name: 'Upload file' }).click();
    await expect(container.getByRole('status', { name: '' }).filter({ hasText: 'File uploaded.' })).toBeVisible();
  };
  const original = '%PDF-1.7\nOriginal terms\n%%EOF';
  const revised = '%PDF-1.7\nRevised terms\n%%EOF';
  await upload(panel, 'Deal attachment', 'Terms.pdf', 'application/pdf', original);

  await page.setViewportSize({ width: 390, height: 844 });
  const callRow = page.locator('#entry-' + callId);
  await callRow.getByText('Attach file', { exact: true }).click();
  await upload(callRow, 'Call attachment', 'Call summary.txt', 'text/plain', 'Follow up next week.');
  await expect(panel.getByRole('link', { name: /Logged call/ })).toHaveAttribute('href', '#entry-' + callId);
  await page.setViewportSize({ width: 1440, height: 900 });
  const dropped = await page.evaluateHandle(bytes => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], 'Terms.pdf', { type: 'application/pdf' }));
    return dataTransfer;
  }, revised);
  await panel.locator('form').dispatchEvent('drop', { dataTransfer: dropped });
  await dropped.dispose();
  const terms = panel.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Terms.pdf' }) });
  await expect(terms.getByText(/application\/pdf/)).toHaveCount(2);
  for (const [version, body] of [[1, original], [2, revised]]) {
    const link = terms.getByRole('link', { name: 'Download version ' + version });
    const downloaded = await page.request.get(await link.getAttribute('href'));
    expect(await downloaded.body()).toEqual(Buffer.from(body));
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await panel.getByLabel('Deal attachment').setInputFiles({ name: 'program.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await panel.getByRole('button', { name: 'Upload file' }).click();
  await expect(panel.getByRole('alert')).toHaveText(/file type is not allowed/i);
  const oversized = await page.evaluateHandle(() => {
    const dataTransfer = new DataTransfer();
    const megabyte = new Blob([new Uint8Array(1_000_000)]);
    dataTransfer.items.add(new File(Array(150).fill(megabyte), 'Oversized.pdf', { type: 'application/pdf' }));
    return dataTransfer;
  });
  await panel.locator('form').dispatchEvent('drop', { dataTransfer: oversized });
  await oversized.dispose();
  await expect(panel.getByRole('alert')).toHaveText(/100 MB upload limit/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}
