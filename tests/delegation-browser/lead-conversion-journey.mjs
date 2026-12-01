import { expect } from '@playwright/test';

export async function leadConversionJourney(page, origin) {
  const create = async (kind, data) => {
    const response = await page.request.post('/api/v1/records/' + kind, { data, headers: { Origin: origin } });
    expect(response.status()).toBe(201);
    return response.json();
  };
  const company = await create('company', { name: 'Browser Leads Company', primary_domain: 'leads.example.test' });
  const contact = await create('contact', {
    name: 'Browser Blocked Contact', email: 'blocked@leads.example.test', company_id: company.id, contactability: 'do_not_contact',
  });

  // The lead workflow uses ordinary links and forms in the initial HTML.
  await page.route('**/*', route => route.request().resourceType() === 'script' ? route.abort() : route.continue());
  try {
    await page.goto('/app/opportunities');
    await page.getByRole('link', { name: 'Leads', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Leads inbox' })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Browser synthetic lead');
    await page.getByLabel('Email', { exact: true }).fill('BLOCKED@leads.example.test');
    await page.getByLabel('Company', { exact: true }).fill('Browser Leads Company');
    await page.getByLabel('Company domain (optional)').fill('leads.example.test');
    await page.getByLabel('Source', { exact: true }).fill('Browser event');
    await page.getByLabel('Email consent', { exact: true }).selectOption('contactable');
    await page.getByRole('button', { name: 'Add lead', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Browser synthetic lead' })).toBeVisible();
    await page.getByLabel('Activity type').selectOption('meeting');
    await page.getByLabel('Details', { exact: true }).fill('Original meeting notes from the browser');
    await page.getByRole('button', { name: 'Save activity' }).click();
    await expect(page.getByText('Original meeting notes from the browser')).toBeVisible();
    await page.getByRole('button', { name: 'Qualify lead' }).click();
    const conversion = page.getByRole('heading', { name: 'Convert to contact, company and deal' });
    await expect(conversion).toBeVisible();
    await expect(page.getByText('Use company Browser Leads Company.', { exact: true })).toBeVisible();
    await page.getByLabel('Deal title').fill('Browser lead deal');
    const stage = page.getByLabel('Stage', { exact: true });
    await stage.selectOption({ index: 1 });
    const stageId = await stage.inputValue();
    await page.getByRole('button', { name: 'Convert lead' }).click();

    const details = page.getByRole('region', { name: 'Lead details' });
    await expect(details.getByText('Do not contact', { exact: true })).toBeVisible();
    await expect(details.getByText('Browser event', { exact: true })).toBeVisible();
    await expect(details.getByText('Contactable', { exact: true })).toBeVisible();
    await expect(details.getByRole('link', { name: 'Open contact' })).toHaveAttribute('href', '/app/contacts/' + contact.id);
    await expect(details.getByRole('link', { name: 'Open company' })).toHaveAttribute('href', '/app/companies/' + company.id);
    const deal = await details.getByRole('link', { name: 'Open deal' }).getAttribute('href');
    expect(deal).toMatch(/^\/app\/opportunities\/[0-9A-Z]{26}$/);
    await expect(page.getByText('Original meeting notes from the browser')).toBeVisible();

    const response = await page.request.post(page.url().replace('/app/leads/', '/api/v1/records/lead/') + '/convert', {
      headers: { Origin: origin }, form: { title: 'Ignored replay', stageId },
      // Playwright's form option sends application/x-www-form-urlencoded, as the document does.
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers().location).toBe(new URL(page.url()).pathname);
    await page.reload();
    await expect(details.getByRole('link', { name: 'Open contact' })).toHaveAttribute('href', '/app/contacts/' + contact.id);
    await expect(details.getByRole('link', { name: 'Open company' })).toHaveAttribute('href', '/app/companies/' + company.id);
    await expect(details.getByRole('link', { name: 'Open deal' })).toHaveAttribute('href', deal);
    await expect(details.getByText('Do not contact', { exact: true })).toBeVisible();
    await expect(page.getByText('Original meeting notes from the browser')).toHaveCount(1);
  } finally {
    await page.unroute('**/*');
  }
}
