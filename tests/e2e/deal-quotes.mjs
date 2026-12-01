import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';

export async function dealQuoteJourney(page, { opportunity, company, recipient, otherOpportunity, otherContact, create }) {
  const path = `/api/v1/quotes/opportunities/${opportunity.id}`;
  const otherPath = `/api/v1/quotes/opportunities/${otherOpportunity.id}`;
  const preview = async (url = path) => {
    const response = await page.request.get(url);
    expect(response.status(), await response.text()).toBe(200);
    return response.json();
  };
  const origin = new URL(page.url()).origin;
  const approve = (id, recipientId) => page.request.post(`${path}/versions/${id}/approve`, {
    headers: { Origin: origin, Accept: 'application/json' }, form: { recipientId },
  });
  const pdf = id => `${path}/versions/${id}/pdf`;
  async function merge(kind, survivorId, retiredId, choices, status = 200) {
    const response = await page.request.get(`/api/v1/records/${kind}/duplicates`);
    expect(response.status()).toBe(200);
    const { groups } = await response.json();
    const matches = groups.find(group => [survivorId, retiredId].every(id => group.some(record => record.id === id)));
    const token = id => matches.find(record => record.id === id).mergeReviewToken;
    const merged = await page.request.post(`/api/v1/records/${kind}/merge`, {
      headers: { Origin: origin }, data: { survivorId, retiredId, choices, confirmed: true,
        reviewed: { survivor: token(survivorId), retired: token(retiredId) } },
    });
    expect(merged.status(), await merged.text()).toBe(status);
    return merged.json();
  }
  async function download(link) {
    const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(file.suggestedFilename()).toMatch(/^quote-[0-9A-Z]+-v1\.pdf$/);
    return readFile(await file.path());
  }

  await page.goto(`/app/opportunities/${opportunity.id}`);
  const panel = page.getByRole('region', { name: 'Quotes', exact: true });
  await panel.getByText('Company price book', { exact: true }).click();
  for (const [name, price] of [['Annual plan', '125.00'], ['Démarrage', '20.00']]) {
    await panel.getByLabel('Product name', { exact: true }).fill(name);
    await panel.getByLabel('Default unit price (USD)', { exact: true }).fill(price);
    await panel.getByRole('button', { name: 'Add product', exact: true }).click();
    await expect(panel.getByText(name, { exact: true })).toBeVisible();
  }
  expect((await preview(otherPath)).products).toEqual([]);
  await panel.getByText('Company price book', { exact: true }).click();

  const { today } = await preview();
  const expires = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  await panel.getByRole('button', { name: 'Create quote', exact: true }).click();
  const form = panel.getByRole('form', { name: 'Edit quote' });
  await expect(form.getByRole('combobox', { name: 'Quote recipient', exact: true }).locator('option')).toHaveCount(2);
  await form.getByRole('combobox', { name: 'Quote recipient', exact: true }).selectOption(recipient.id);
  await form.getByLabel('Expiry date').fill(expires);
  const first = form.getByRole('group', { name: 'Line 1', exact: true });
  await first.getByRole('combobox', { name: 'Product', exact: true }).selectOption({ label: 'Annual plan' });
  await expect(first.getByLabel('Unit price (USD)')).toHaveValue('125.00');
  await first.getByLabel('Quantity').fill('2');
  await first.getByLabel('Discount (%)').fill('10');
  await form.getByRole('button', { name: 'Add line', exact: true }).click();
  const second = form.getByRole('group', { name: 'Line 2', exact: true });
  await second.getByRole('combobox', { name: 'Product', exact: true }).selectOption({ label: 'Démarrage' });
  await second.getByLabel('Quantity').fill('3');
  await second.getByLabel('Unit price (USD)').fill('19.99');
  await form.getByRole('combobox', { name: 'US sales tax treatment', exact: true }).selectOption('collect');
  await form.getByLabel('US sales tax rate (%)').fill('8.25');
  await form.getByRole('button', { name: 'Save version for review' }).click();

  await expect(panel.getByRole('heading', { name: 'Version 1', exact: true })).toBeVisible();
  await expect(panel).toContainText(recipient.email);
  await expect(panel).toContainText('$308.48');
  const version1 = (await preview()).current;
  expect((await page.request.get(pdf(version1.id))).status()).toBe(409);
  expect((await approve(version1.id, otherContact.id)).status()).toBe(409);
  await panel.getByRole('button', { name: 'Approve version 1 for PDF export' }).click();
  const link = panel.getByRole('link', { name: 'Download version 1 PDF' });
  const approved = await download(link);
  const document = await getDocumentProxy(new Uint8Array(approved));
  try {
    const { totalPages, text } = await extractText(document, { mergePages: true });
    expect(totalPages).toBe(1);
    for (const value of [
      'Annual plan', 'Démarrage', recipient.name, recipient.email, expires,
      '$225.00', '$59.97', 'Subtotal $309.97', 'Discount $25.00', 'Sales tax $23.51',
      'Total USD $308.48', 'US sales tax 8.25% on the discounted subtotal',
    ]) expect(text.replace(/\s+/g, ' ')).toContain(value);
  } finally { await document.destroy(); }

  expect((await fetch(origin + pdf(version1.id))).status).toBe(401);
  expect((await page.request.get(`${otherPath}/versions/${version1.id}/pdf`)).status()).toBe(404);

  await page.setViewportSize({ width: 390, height: 900 });
  await panel.getByRole('button', { name: 'Edit as new version', exact: true }).click();
  await expect(second.getByLabel('Unit price (USD)')).toHaveValue('19.99');
  await first.getByLabel('Quantity').fill('4');
  await form.getByRole('combobox', { name: 'US sales tax treatment', exact: true }).selectOption('exempt');
  await form.getByLabel('Tax explanation').fill('Resale certificate on file');
  await form.getByRole('button', { name: 'Save version for review' }).click();
  await expect(panel.getByRole('heading', { name: 'Version 2', exact: true })).toBeVisible();
  await expect(panel.getByText('Approval required', { exact: true })).toBeVisible();
  await expect(panel).toContainText('$509.97');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const version2 = (await preview()).current;
  expect(version2.approvedAt).toBeNull();
  expect((await page.request.get(pdf(version2.id))).status()).toBe(409);
  expect((await approve(version1.id, recipient.id)).status()).toBe(409);
  await panel.getByText('Previous versions', { exact: true }).click();
  expect(await download(link)).toEqual(approved);

  await page.reload();
  await expect(panel.getByRole('button', { name: 'Approve version 2 for PDF export' })).toBeVisible();
  await expect(panel).toContainText('US sales tax exempt: Resale certificate on file');
  const record = await page.request.get(`/api/v1/records/opportunity/${opportunity.id}`);
  const after = (await record.json()).record;
  expect([after.value_cents, after.stage_id, after.lifecycle]).toEqual([opportunity.value_cents, opportunity.stage_id, opportunity.lifecycle]);

  await panel.getByRole('button', { name: 'Edit as new version', exact: true }).click();
  await form.getByLabel('Tax explanation').fill('Resale certificate on file 雪');
  await form.getByRole('button', { name: 'Save version for review' }).click();
  await panel.getByRole('button', { name: 'Approve version 3 for PDF export' }).click();
  await expect(panel.getByText(/PDF font cannot display/)).toBeVisible();
  const version3 = (await preview()).current;
  expect(version3.approvedAt).toBeNull();
  expect((await page.request.get(pdf(version3.id))).status()).toBe(409);

  const assignCompany = async companyId => {
    const path = `/api/v1/relationships/opportunity/${opportunity.id}`;
    const response = await page.request.get(path);
    expect(response.status(), await response.text()).toBe(200);
    const { revision, stakeholders, products, nextStep, mutualCommitments } = await response.json();
    const data = { revision, companyId, products, nextStep, mutualCommitments,
      primaryContactId: stakeholders.find(person => person.isPrimary)?.contactId ?? null,
      stakeholders: stakeholders.map(({ contactId, roles, verified }) => ({ contactId, roles, verified })) };
    const saved = await page.request.put(path, { headers: { Origin: origin }, data });
    expect(saved.status(), await saved.text()).toBe(200);
  };
  await assignCompany(otherOpportunity.company_id);
  expect(await preview()).toMatchObject({ products: [], current: null, history: [] });
  expect((await page.request.get(pdf(version1.id))).status()).toBe(404);
  await assignCompany(company.id);

  const buyer = await create('contact', { name: recipient.name, email: `merged-${recipient.email}`, company_id: company.id });
  await merge('contact', buyer.id, recipient.id, { email: 'survivor' });
  expect((await approve(version3.id, recipient.id)).status()).toBe(409);

  const collision = await create('company', { name: company.name });
  const collisionDeal = await create('opportunity', { title: 'Duplicate price book', company_id: collision.id, stage_id: opportunity.stage_id, value_cents: 0 });
  const duplicateProduct = await page.request.post(`/api/v1/quotes/opportunities/${collisionDeal.id}/products`, {
    headers: { Origin: origin, Accept: 'application/json' }, form: { companyId: collision.id, name: 'Annual plan', unitCents: '150' },
  });
  expect(duplicateProduct.status(), await duplicateProduct.text()).toBe(201);
  expect(await merge('company', collision.id, company.id, { primary_domain: 'retired' }, 409))
    .toMatchObject({ error: expect.stringContaining('same name') });
  expect((await preview()).companyId).toBe(company.id);
  expect(await (await page.request.get(pdf(version1.id))).body()).toEqual(approved);

  const mergedCompany = await create('company', { name: company.name });
  await merge('company', mergedCompany.id, company.id, { primary_domain: 'retired' });
  const merged = await preview();
  expect(merged.companyId).toBe(mergedCompany.id);
  expect(merged.products).toHaveLength(2);
  expect(merged.history.map(item => item.version)).toEqual([3, 2, 1]);
  expect(await (await page.request.get(pdf(version1.id))).body()).toEqual(approved);

  const erased = await page.request.delete(`/api/v1/records/contact/${buyer.id}`, {
    headers: { Origin: origin }, data: { confirmed: true },
  });
  expect(erased.status(), await erased.text()).toBe(200);
  expect((await page.request.get(pdf(version1.id))).status()).toBe(404);
  expect((await preview()).history).toEqual([]);
  expect((await preview()).products).toHaveLength(2);
}
