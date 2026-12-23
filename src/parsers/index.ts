import type { ParsedDocument } from '../types/document';
import { detectFormat, getExtension } from '../utils/formatters';
import { parseEpubBuffer } from './epubParser';
import { parseImageFile } from './imageParser';
import { parsePdfBuffer } from './pdfParser';
import { parseTextLikeDocument } from './textParser';

export async function parseUploadedFile(file: File): Promise<ParsedDocument> {
  const ext = getExtension(file.name);

  if (ext === 'epub') {
    const buffer = await file.arrayBuffer();
    return parseEpubBuffer(buffer, file.name);
  }

  if (ext === 'pdf') {
    const buffer = await file.arrayBuffer();
    return parsePdfBuffer(buffer, file.name);
  }

  if (detectFormat(file.name) === 'image') {
    return parseImageFile(file);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect UTF-16 BOM gracefully
  let text: string;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(buffer);
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(buffer);
  } else {
    text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }

  return parseTextLikeDocument(file.name, text, file.size);
}
