import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface ImageBounds {
  maxBytes: number;
  maxWidth: number;
  maxHeight: number;
}

interface Dimensions {
  format: 'png' | 'jpeg';
  width: number;
  height: number;
}

const GATE_LIMITS: ImageBounds = {
  maxBytes: 1_048_576,
  maxWidth: 1024,
  maxHeight: 1024,
};

function parsePngDimensions(buf: Buffer): Dimensions | null {
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 24) return null;
  for (let i = 0; i < pngMagic.length; i += 1) {
    if (buf[i] !== pngMagic[i]) return null;
  }
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { format: 'png', width, height };
}

function parseJpegDimensions(buf: Buffer): Dimensions | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) break;
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;
    const marker = buf[offset]!;
    offset += 1;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (offset + 2 > buf.length) break;
    const segmentLen = buf.readUInt16BE(offset);
    if (segmentLen < 2 || offset + segmentLen > buf.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segmentLen >= 7) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { format: 'jpeg', width, height };
    }
    offset += segmentLen;
  }
  return null;
}

function inspectEntryImage(imagePath: URL, limits: ImageBounds): string[] {
  const stats = statSync(imagePath);
  const data = readFileSync(imagePath);
  const dims = parsePngDimensions(data) ?? parseJpegDimensions(data);
  const issues: string[] = [];

  if (stats.size <= 0) {
    issues.push('entry.png is empty (0 bytes)');
  } else if (stats.size > limits.maxBytes) {
    issues.push(`byte size ${stats.size} exceeds max ${limits.maxBytes}`);
  }
  if (!dims) {
    issues.push('file header is neither a valid PNG nor a valid JPEG');
  } else {
    if (dims.width < 1 || dims.height < 1) {
      issues.push(`invalid image dimensions ${dims.width}x${dims.height}`);
    }
    if (dims.width > limits.maxWidth || dims.height > limits.maxHeight) {
      issues.push(`dimensions ${dims.width}x${dims.height} exceed ${limits.maxWidth}x${limits.maxHeight}`);
    }
  }
  return issues;
}

function main(): void {
  const sourceUrl = new URL('./entry.png', import.meta.url);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const targetPath = join(outDir, 'entry.png');

  mkdirSync(dirname(targetPath), { recursive: true });
  copyFileSync(sourceUrl, targetPath);

  const issues = inspectEntryImage(sourceUrl, GATE_LIMITS);
  if (issues.length > 0) {
    for (const issue of issues) {
      console.error(`entry.png validation warning: ${issue}`);
    }
    process.exitCode = 1;
  }
}

main();
