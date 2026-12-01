import assert from 'node:assert/strict';

export const quoteTables = ['quote_products', 'deal_quotes', 'quote_versions'];

async function json(response, status) {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}

async function pdfBytes(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'application/pdf');
  return Buffer.from(await response.arrayBuffer());
}

/** Save an approved PDF and a newer draft through the authenticated quote routes. */
export async function createQuoteArchiveFixture(request) {
  function post(path, data, status, asForm = false) {
    return request(path, { method: 'POST', headers: {
      Accept: 'application/json',
      'Content-Type': asForm ? 'application/x-www-form-urlencoded' : 'application/json',
    }, body: asForm ? new URLSearchParams(data).toString() : JSON.stringify(data) }).then(response => json(response, status));
  }

  const settings = await json(await request('/api/v1/settings'), 200);
  const company = await post('/api/v1/records/company', { name: 'Quote archive customer' }, 201);
  const buyer = await post('/api/v1/records/contact', {
    name: 'Quote archive buyer', email: 'quote-buyer@example.test', company_id: company.id, contactability: 'contactable',
  }, 201);
  const deal = await post('/api/v1/records/opportunity', {
    title: 'Quote archive deal', stage_id: settings.stages[0].id, company_id: company.id, contact_ids: [buyer.id], primary_contact_id: buyer.id, value_cents: 45000,
  }, 201);
  const path = `/api/v1/quotes/opportunities/${deal.id}`;
  const product = await post(`${path}/products`, { companyId: company.id, name: 'Annual plan', unitCents: '125.00' }, 201, true);
  const { today } = await json(await request(path), 200);
  const expiresOn = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  const fields = {
    companyId: company.id, recipientId: buyer.id, expiresOn, productId: product.id,
    quantity: '2', unitCents: '99.99', discountBps: '12.50', taxKind: 'collect', taxRate: '6.25',
  };
  const saved = await post(`${path}/versions`, { ...fields, previousVersion: '0' }, 201, true);
  const version1 = `${path}/versions/${saved.id}`;
  await post(`${version1}/approve`, { recipientId: buyer.id }, 200, true);
  const approvedPdfPath = `${version1}/pdf`;
  const pdf = await pdfBytes(await request(approvedPdfPath));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const version2 = await post(`${path}/versions`, { ...fields, previousVersion: '1', quantity: '3' }, 201, true);
  const { products, history, current } = await json(await request(path), 200);
  return { path, approvedPdfPath, draftPdfPath: `${path}/versions/${version2.id}/pdf`, pdf, products, history, current };
}

export async function assertRestoredQuote(request, saved) {
  const { products, history, current } = await json(await request(saved.path), 200);
  assert.deepEqual({ products, history, current }, { products: saved.products, history: saved.history, current: saved.current });
  assert.deepEqual(await pdfBytes(await request(saved.approvedPdfPath)), saved.pdf);
  assert.equal((await request(saved.draftPdfPath)).status, 409);
}
