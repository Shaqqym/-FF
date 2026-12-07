import { slugify } from './slug.js';

describe('slugify', () => {
  it('Türkçe karakterleri sadeleştirir', () => {
    expect(slugify('Gül Kebap & Pide Salonu')).toBe('gul-kebap-pide-salonu');
    expect(slugify('ÇİĞ KÖFTECİ Şükrü')).toBe('cig-kofteci-sukru');
  });

  it('boş kalırsa varsayılan döner', () => {
    expect(slugify('!!!')).toBe('restoran');
  });
});
