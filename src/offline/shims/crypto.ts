/** 只用于课程内容指纹的轻量哈希，不用于安全用途。 */

function hashString(input: string): [number, number] {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ code, 0x85ebca6b) + i) >>> 0;
  }
  return [h1 >>> 0, h2 >>> 0];
}

export function createHash(_algorithm?: string) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let length = 0;
  return {
    update(chunk: string | Uint8Array) {
      const text = typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      const [a, b] = hashString(text);
      h1 = (h1 ^ a) >>> 0;
      h2 = (h2 ^ b) >>> 0;
      length += text.length;
      return this;
    },
    digest(_encoding?: string): string {
      const tail = hashString(`${h1}:${h2}:${length}`);
      return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${tail[0].toString(16).padStart(8, '0')}`;
    },
  };
}

export default { createHash };
