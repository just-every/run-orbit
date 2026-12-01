import pdfMake from 'pdfmake/build/pdfmake.min.js';
import fonts from 'pdfmake/build/vfs_fonts.js';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { quoteMoney, quotePercent, taxDisclosure, type QuoteVersion } from './model';

export function renderQuotePdf({ version, snapshot }: QuoteVersion): Promise<string> {
  const { company, opportunity, recipient, lines, tax } = snapshot;
  const doc: TDocumentDefinitions = {
    pageSize: 'LETTER',
    pageMargins: [42, 42, 42, 42],
    defaultStyle: { fontSize: 10, lineHeight: 1.15 },
    info: { title: `Quote version ${version}` },
    content: [
      { text: `Quote · Version ${version}`, fontSize: 22, bold: true, margin: [0, 0, 0, 8] },
      { text: opportunity, fontSize: 14, bold: true },
      { text: `Company: ${company}` },
      { text: `Prepared for: ${recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email}` },
      { text: `Valid through ${snapshot.expiresOn} (${snapshot.timezone}) · USD`, margin: [0, 0, 0, 18] },
      {
        layout: 'lightHorizontalLines',
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 42, 82, 125, 82],
          body: [
            ['Product', 'Qty', 'Unit price', 'Discount', 'Line total'].map(text => ({ text, bold: true })),
            ...lines.map(line => [
              line.product, String(line.quantity), quoteMoney(line.unitCents),
              `${quotePercent(line.discountBps)} (${quoteMoney(line.discountCents)})`, quoteMoney(line.netCents),
            ]),
          ],
        },
      },
      { text: `Subtotal ${quoteMoney(snapshot.subtotalCents)}\nDiscount ${quoteMoney(snapshot.discountCents)}\nSales tax ${quoteMoney(snapshot.taxCents)}`, alignment: 'right', margin: [0, 14, 0, 5] },
      { text: `Total USD ${quoteMoney(snapshot.totalCents)}`, fontSize: 14, bold: true, alignment: 'right' },
      { text: taxDisclosure(tax), margin: [0, 16, 0, 0] },
    ],
  };
  // Save the rendered bytes at approval so later versions and renderer changes cannot alter this download.
  return new Promise(resolve => pdfMake.createPdf(doc, undefined, undefined, fonts as unknown as Record<string, string>).getBase64(resolve));
}
