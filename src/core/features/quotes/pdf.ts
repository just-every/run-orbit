import { Buffer } from 'node:buffer';
import pdfMake from 'pdfmake/build/pdfmake.min.js';
import fonts from 'pdfmake/build/vfs_fonts.js';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { RecordError } from '../records/shared';
import { quoteMoney, quotePercent, taxDisclosure, type QuoteVersion } from './model';

type EmbeddedFont = { font: { hasGlyphForCodePoint: (codePoint: number) => boolean } };

export function renderQuotePdf({ version, snapshot }: QuoteVersion): Promise<string> {
  const { company, opportunity, recipient, lines, tax } = snapshot;
  const preparedFor = recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email;
  const disclosure = taxDisclosure(tax);
  const doc: TDocumentDefinitions = {
    pageSize: 'LETTER',
    pageMargins: [42, 42, 42, 42],
    defaultStyle: { fontSize: 10, lineHeight: 1.15 },
    info: { title: `Quote version ${version}` },
    content: [
      { text: `Quote · Version ${version}`, fontSize: 22, bold: true, margin: [0, 0, 0, 8] },
      { text: opportunity, fontSize: 14, bold: true },
      { text: `Company: ${company}` },
      { text: `Prepared for: ${preparedFor}` },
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
      { text: disclosure, margin: [0, 16, 0, 0] },
    ],
  };
  // pdfmake's synchronous stream creation surfaces layout errors and exposes the
  // embedded PDFKit fonts. Missing glyphs otherwise disappear from the export.
  const pdf = pdfMake.createPdf(doc, undefined, undefined, fonts as unknown as Record<string, string>).getStream();
  const { _fontFamilies } = pdf as unknown as { _fontFamilies: Record<string, EmbeddedFont> };
  const textByFont: Record<string, string[]> = {
    'Roboto-Regular.ttf': [company, preparedFor, snapshot.timezone, disclosure, ...lines.map(line => line.product)],
    'Roboto-Medium.ttf': [opportunity],
  };
  for (const [name, texts] of Object.entries(textByFont)) {
    const { font } = _fontFamilies[name];
    for (const text of texts) {
      if ([...text].some(char => char !== '\n' && !font.hasGlyphForCodePoint(char.codePointAt(0)!))) {
        throw new RecordError(400, 'The PDF font cannot display some quote text. Update the affected record or quote text and review a new version.');
      }
    }
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on('data', chunk => chunks.push(chunk));
    pdf.once('error', reject);
    pdf.once('end', () => resolve(Buffer.concat(chunks).toString('base64')));
    pdf.end();
  });
}
