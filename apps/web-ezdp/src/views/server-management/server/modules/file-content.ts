export const maxPreview = 8 * 1024 * 1024;
export const maxText = 2 * 1024 * 1024;

export interface TextFile {
  bom: boolean;
  eol: 'CR' | 'CRLF' | 'LF' | 'mixed';
  text: string;
}

export function imageType(bytes: Uint8Array) {
  const starts = (...prefix: number[]) =>
    prefix.every((n, i) => bytes[i] === n);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'image/png';
  if (starts(255, 216, 255)) return 'image/jpeg';
  if (starts(71, 73, 70, 56)) return 'image/gif';
  if (
    starts(82, 73, 70, 70) &&
    String.fromCodePoint(...bytes.slice(8, 12)) === 'WEBP'
  )
    return 'image/webp';
  return '';
}

// 编辑器内部使用 LF。记录原始换行和 BOM，避免保存时顺带改写整份文件。
export function decodeText(bytes: Uint8Array): TextFile {
  if (bytes.length > maxText)
    throw new Error('文本预览与编辑最多支持 2 MB，请下载后查看。');
  let raw: string;
  try {
    raw = new TextDecoder('utf8', { fatal: true }).decode(bytes);
    if (
      bytes.some((b) => b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 27)
    ) {
      throw new Error('包含二进制控制字符');
    }
  } catch {
    throw new Error('无法识别为 UTF-8 文本或支持的图片，请下载后查看。');
  }
  const first = raw.match(/\r\n?|\n/)?.[0] ?? '\n';
  const mixed = /[\r\n]/.test(raw.replaceAll(first, ''));
  let eol: TextFile['eol'] = 'LF';
  if (mixed) eol = 'mixed';
  else if (first === '\r\n') eol = 'CRLF';
  else if (first === '\r') eol = 'CR';
  return {
    bom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191,
    eol,
    text: raw.replaceAll(/\r\n?/g, '\n'),
  };
}

export function encodeText(name: string, original: TextFile, draft: string) {
  if (original.eol === 'mixed') throw new Error('混合换行的文件仅支持预览。');
  const eol = { CR: '\r', CRLF: '\r\n', LF: '\n' }[original.eol];
  const file = new File(
    [original.bom ? '\uFEFF' : '', draft.replaceAll('\n', eol)],
    name,
    { type: 'text/plain;charset=utf-8' },
  );
  if (file.size > maxText)
    throw new Error('修改后的文件超过 2 MB，请缩小后再保存。');
  return file;
}
