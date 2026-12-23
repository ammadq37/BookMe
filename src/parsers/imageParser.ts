import type { ParsedDocument } from '../types/document';
import { makeDocId, stripExtension } from '../utils/formatters';

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = url;
  });
}

export async function parseImageFile(file: File): Promise<ParsedDocument> {
  const url = URL.createObjectURL(file);
  const { width, height } = await readImageDimensions(url);
  const mime = file.type || `image/${file.name.split('.').pop()?.toLowerCase() || 'png'}`;
  const title = stripExtension(file.name);
  const resText = width && height ? `${width} × ${height} px` : 'High-resolution image';

  return {
    id: makeDocId('img', file.name, file.size),
    fileName: file.name,
    title,
    author: resText,
    format: 'image',
    coverUrl: url,
    imageUrl: url,
    imageWidth: width,
    imageHeight: height,
    imageMime: mime,
    description: `${mime.replace('image/', '').toUpperCase()} picture · ${resText}`,
    fileSizeBytes: file.size,
    wordCount: 0,
    toc: [],
    cleanup: () => {
      URL.revokeObjectURL(url);
    },
    openedAt: Date.now(),
  };
}
