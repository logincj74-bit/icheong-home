// Accept the browser's decoded, resized WebP output and strip optional metadata again.
export function cleanWebp(bytes, maximum) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (start, count) => String.fromCharCode(...bytes.slice(start, start + count));
  if (bytes.length < 30 || bytes.length > 10485760 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WEBP' || view.getUint32(4, true) + 8 !== bytes.length) throw new Error('올바른 WebP 이미지가 아닙니다.');
  const chunks = [];
  let width, height, frames = 0;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw new Error('이미지 구조를 확인하세요.');
    const tag = text(offset, 4), length = view.getUint32(offset + 4, true);
    const end = offset + 8 + length + (length % 2);
    if (end > bytes.length) throw new Error('이미지가 손상됐습니다.');
    const data = offset + 8;
    if (tag === 'VP8 ') {
      if (length < 10 || text(data + 3, 3) !== '\x9d\x01\x2a') throw new Error('WebP 사진 형식을 확인하세요.');
      width = view.getUint16(data + 6, true) & 16383;
      height = view.getUint16(data + 8, true) & 16383;
      frames++;
      chunks.push(bytes.slice(offset, end));
    } else if (tag === 'VP8L') {
      if (length < 5 || bytes[data] !== 47) throw new Error('WebP 사진 형식을 확인하세요.');
      const bits = view.getUint32(data + 1, true);
      width = (bits & 16383) + 1;
      height = ((bits >>> 14) & 16383) + 1;
      frames++;
      chunks.push(bytes.slice(offset, end));
    } else if (tag === 'ALPH' || tag === 'VP8X') {
      const chunk = bytes.slice(offset, end);
      if (tag === 'VP8X') {
        if (length !== 10 || (chunk[8] & 2)) throw new Error('움직이는 사진은 지원하지 않습니다.');
        chunk[8] &= ~0x2c; // Clear ICC, EXIF and XMP flags.
      }
      chunks.push(chunk);
    } else if (!['EXIF', 'XMP ', 'ICCP'].includes(tag)) {
      throw new Error('지원하지 않는 이미지 형식입니다.');
    }
    offset = end;
  }
  if (frames !== 1 || !width || !height || width > maximum || height > maximum) throw new Error('사진 크기를 확인하세요.');
  const result = new Uint8Array(12 + chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  result.set(bytes.slice(0, 12));
  new DataView(result.buffer).setUint32(4, result.length - 8, true);
  let position = 12;
  for (const chunk of chunks) {result.set(chunk, position); position += chunk.length;}
  return {bytes: result, width, height};
}
