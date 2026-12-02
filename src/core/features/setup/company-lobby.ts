import type { companyProfile } from './company-profile';

const escape = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

/** Add the company's public contact information to the claimed Base Lobby. */
export function companyLobby(response: Response, company: NonNullable<typeof companyProfile>) {
  if (!response.ok || !response.body) return response;
  const { name, about, offers, email, phone, address, website } = company;
  const telephone = phone?.replace(/[(). \-]/g, '');
  const links = [
    email && `<a href="mailto:${encodeURIComponent(email).replace('%40', '@')}">Email sales</a>`,
    phone && (telephone && /^\+?\d+$/.test(telephone)
      ? `<a href="tel:${telephone}">Call ${escape(phone)}</a>` : escape(phone)),
    website && /^https?:\/\//i.test(website) && `<a href="${escape(website)}">Visit website</a>`,
  ].filter(Boolean);
  const details = [
    about && `<p class="line">${escape(about)}</p>`,
    offers?.length && `<ul class="company-offers" aria-label="What we offer">${offers.map(offer => `<li>${escape(offer.name)}</li>`).join('')}</ul>`,
    links.length && `<p class="company-contact">${links.join(' · ')}</p>`,
    address && `<p>${escape(address)}</p>`,
  ].filter(Boolean).join('');
  const claimed = 'html[data-state="claimed"]';
  return new HTMLRewriter()
    .on(`${claimed} head`, { element(element) {
      element.append('<link rel="stylesheet" href="/company-lobby.css">', { html: true });
    } })
    .on(`${claimed} title`, { element(element) { element.setInnerContent(name); } })
    .on(`${claimed} .word`, { element(element) { element.setInnerContent(name); } })
    .on(`${claimed} .line`, { element(element) { element.replace(details, { html: true }); } })
    .transform(response);
}
