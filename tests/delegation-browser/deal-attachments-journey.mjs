import { expect } from '@playwright/test';

/** Native deal and call pickers, version links and deletion on the emitted Worker. */
export async function dealAttachmentsJourney(page, customFields) {
  const origin = new URL((await page.request.get('/health')).url()).origin;
  const settings = await (await page.request.get('/api/v1/settings')).json();
  const records = '/api/v1/records/opportunity';
  const deal = await page.request.post(records, {
    headers: { Origin: origin },
    data: { title: 'File versions browser proof', stage_id: settings.stages[0].id, value_cents: 0, custom_fields: customFields },
  });
  expect(deal.status(), await deal.text()).toBe(201);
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

  const originalLink = await terms.getByRole('link', { name: 'Download version 1' }).getAttribute('href');
  const revisedLink = await terms.getByRole('link', { name: 'Download version 2' }).getAttribute('href');
  const callLink = await panel.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Call summary.txt' }) })
    .getByRole('link', { name: 'Download version 1' }).getAttribute('href');
  const activity = page.getByTestId('record-activity');
  const confirm = page.getByRole('group', { name: 'Confirm change' });
  await terms.getByRole('button', { name: 'Delete version 2' }).click();
  await expect(confirm.getByText('Delete version 2 of Terms.pdf?')).toBeVisible();
  await confirm.getByRole('button', { name: 'Keep it' }).click();
  await expect(terms.getByRole('link', { name: 'Download version 2' })).toBeVisible();
  await terms.getByRole('button', { name: 'Delete version 2' }).click();
  await confirm.getByRole('button', { name: 'Delete version 2' }).click();
  const versionEntry = activity.getByRole('listitem').filter({ hasText: 'File version deleted' });
  await expect(versionEntry.getByText('Terms.pdf', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(versionEntry.getByText(/Recorded by /)).toBeVisible();
  expect((await page.request.get(revisedLink)).status()).toBe(404);
  expect(await (await page.request.get(originalLink)).body()).toEqual(Buffer.from(original));

  await terms.getByRole('button', { name: 'Delete file', exact: true }).click();
  await expect(confirm.getByText('Delete all versions of Terms.pdf?')).toBeVisible();
  await confirm.getByRole('button', { name: 'Delete file' }).click();
  await expect(terms).toHaveCount(0);
  expect((await page.request.get(originalLink)).status()).toBe(404);

  await callRow.getByRole('button', { name: 'Delete entry' }).click();
  await expect(confirm.getByText('Delete this call and all its attachments?')).toBeVisible();
  await confirm.getByRole('button', { name: 'Delete entry' }).click();
  await expect(callRow).toHaveCount(0);
  const callDeletion = activity.getByRole('listitem').filter({ hasText: 'Logged call deleted' });
  await expect(callDeletion.getByText('Call summary.txt', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(callDeletion.getByText(/Recorded by /)).toBeVisible();
  await expect(panel.getByText('No files attached yet.')).toBeVisible();
  expect((await page.request.get(callLink)).status()).toBe(404);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}
