import { detectImageType, imageIdOf, imageUrlOf } from './images.js';

describe('fotoğraf yardımcıları', () => {
  it('dosya türünü ilk baytlardan bulur', () => {
    const pad = (b: number[]) => Uint8Array.from([...b, ...Array(12).fill(0)]);
    expect(detectImageType(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageType(pad([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(
      detectImageType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')),
    ).toBe('image/webp');
    expect(detectImageType(new TextEncoder().encode('<svg onload=x>...'))).toBe(
      null,
    );
  });

  it('adres ile id arasında çevirir', () => {
    expect(imageIdOf(imageUrlOf('abc123'))).toBe('abc123');
    expect(imageIdOf('https://ornek.com/a.jpg')).toBe(null);
    expect(imageIdOf('/api/images/../x')).toBe(null);
    expect(imageIdOf(null)).toBe(null);
  });
});
