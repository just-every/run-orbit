import { RecordError } from './shared';

export const attachmentLimit = 100_000_000;
const partSize = 8 * 1024 * 1024;
const zip = 'application/zip';
const office = 'application/vnd.openxmlformats-officedocument';
const odf = 'application/vnd.oasis.opendocument';
const formats: Record<string, [string, string]> = {
  pdf: ['application/pdf', 'pdf'],
  doc: ['application/msword', 'ole'],
  xls: ['application/vnd.ms-excel', 'ole'],
  ppt: ['application/vnd.ms-powerpoint', 'ole'],
  docx: [office + '.wordprocessingml.document', 'zip'],
  xlsx: [office + '.spreadsheetml.sheet', 'zip'],
  pptx: [office + '.presentationml.presentation', 'zip'],
  odt: [odf + '.text', 'zip'],
  ods: [odf + '.spreadsheet', 'zip'],
  odp: [odf + '.presentation', 'zip'],
  rtf: ['application/rtf', 'rtf'],
  txt: ['text/plain', 'text'],
  csv: ['text/csv', 'text'],
  png: ['image/png', 'png'],
  jpg: ['image/jpeg', 'jpg'],
  jpeg: ['image/jpeg', 'jpg'],
  gif: ['image/gif', 'gif'],
  webp: ['image/webp', 'webp'],
  bmp: ['image/bmp', 'bmp'],
  tif: ['image/tiff', 'tiff'],
  tiff: ['image/tiff', 'tiff'],
  heic: ['image/heic', 'heic'],
  heif: ['image/heif', 'heic'],
  avif: ['image/avif', 'avif'],
  zip: [zip, 'zip'],
};

function fileFormat(name: string) {
  const dot = name.lastIndexOf('.');
  const extension = name.slice(dot + 1).toLowerCase();
  return dot >= 0 && Object.hasOwn(formats, extension) ? formats[extension] : undefined;
}

export function attachmentContentType(name: string) {
  return fileFormat(name)?.[0] ?? 'application/octet-stream';
}

export function attachmentInput(name: string | undefined, size: string | undefined) {
  const filename = name?.normalize('NFC');
  if (!filename || filename !== filename.trim() || /[\p{Cc}\p{Cf}\\/]/u.test(filename) ||
      new TextEncoder().encode(filename).byteLength > 255) {
    throw new RecordError(400, 'Choose a file with a valid name of up to 255 bytes.');
  }
  const format = fileFormat(filename);
  if (!format) throw new RecordError(400, 'This file type is not allowed. Choose a document, image or ZIP archive.');
  if (!size || !/^\d+$/.test(size) || Number(size) < 1) throw new RecordError(400, 'Choose a non-empty file.');
  if (Number(size) > attachmentLimit) throw tooLarge();
  return { name: filename, size: Number(size), type: format[0], signature: format[1] };
}

export const attachmentAccept = Object.keys(formats).map(extension => '.' + extension).join(',');
export const tooLarge = () => new RecordError(413, 'The file exceeds the 100 MB upload limit.');

function matchesSignature(bytes: Uint8Array, format: string) {
  const starts = (...prefix: number[]) => prefix.every((value, index) => bytes[index] === value);
  const sample = bytes.subarray(0, 512);
  const text = new TextDecoder().decode(sample);
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  switch (format) {
    case 'pdf': return text.startsWith('%PDF-');
    case 'ole': return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
    case 'zip': return starts(80, 75, 3, 4) || starts(80, 75, 5, 6);
    case 'rtf': return text.startsWith('{\\rtf');
    case 'png': return starts(137, 80, 78, 71, 13, 10, 26, 10);
    case 'jpg': return starts(255, 216, 255);
    case 'gif': return /^GIF8[79]a/.test(text);
    case 'webp': return text.startsWith('RIFF') && ascii(8, 12) === 'WEBP';
    case 'bmp': return text.startsWith('BM');
    case 'tiff': return starts(73, 73, 42, 0) || starts(77, 77, 0, 42);
    case 'heic': return ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(ascii(8, 12));
    case 'avif': return ascii(4, 8) === 'ftyp' && /^(avif|avis)$/.test(ascii(8, 12));
    case 'text': return !/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(text) &&
      !/^\s*(?:#!|<\?xml|<!doctype\s+html|<(?:html|script|svg)\b)/i.test(text);
    default: return false;
  }
}

/** R2 commits small objects in one put and only publishes large objects after all parts succeed. */
export async function storeAttachment(
  bucket: R2Bucket, key: string, body: ReadableStream<Uint8Array>, input: ReturnType<typeof attachmentInput>,
  customMetadata: Record<string, string>, beforeComplete: () => Promise<unknown>,
) {
  const options = { httpMetadata: { contentType: input.type }, customMetadata };
  const reader = body.getReader();
  const buffer = new Uint8Array(Math.min(input.size, partSize));
  const parts: R2UploadedPart[] = [];
  let multipart: R2MultipartUpload | undefined;
  let received = 0;
  let buffered = 0;
  const checkType = () => {
    if (!matchesSignature(buffer.subarray(0, buffered), input.signature)) {
      throw new RecordError(400, 'The file contents do not match the selected file type.');
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > attachmentLimit) throw tooLarge();
      if (received > input.size) throw new RecordError(400, 'Received more bytes than the selected file size.');
      for (let offset = 0; offset < value.byteLength;) {
        const count = Math.min(buffer.byteLength - buffered, value.byteLength - offset);
        buffer.set(value.subarray(offset, offset + count), buffered);
        offset += count;
        buffered += count;
        if (input.size > partSize && buffered === partSize) {
          if (!multipart) {
            checkType();
            multipart = await bucket.createMultipartUpload(key, options);
          }
          parts.push(await multipart.uploadPart(parts.length + 1, buffer));
          buffered = 0;
        }
      }
    }
    if (received !== input.size) throw new RecordError(400, 'The file upload ended before all bytes arrived.');
    if (multipart) {
      if (buffered) parts.push(await multipart.uploadPart(parts.length + 1, buffer.subarray(0, buffered)));
      await beforeComplete();
      return await multipart.complete(parts);
    }
    checkType();
    await beforeComplete();
    return await bucket.put(key, buffer, options);
  } catch (error) {
    await Promise.allSettled([reader.cancel(), multipart?.abort()]);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
