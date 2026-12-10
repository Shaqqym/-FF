/** Kelime bulmacası: yemek kelimeleri ve ipuçları (cevap yalnızca sunucuda). */
export const GAME_WORDS: { word: string; hint: string }[] = [
  { word: 'LAHMACUN', hint: 'İnce hamur, kıymalı harç, limon ve maydanoz' },
  { word: 'KEBAP', hint: 'Közde pişen et' },
  { word: 'PİDE', hint: 'Kayık biçimli, fırından' },
  { word: 'AYRAN', hint: 'Kebabın yanına serin içecek' },
  { word: 'MANTI', hint: 'Yoğurtlu, küçük hamur bohçaları' },
  { word: 'BAKLAVA', hint: 'Şerbetli, fıstıklı tatlı' },
  { word: 'KÜNEFE', hint: 'Peynirli, sıcak servis edilen tatlı' },
  { word: 'ÇORBA', hint: 'Yemeğe başlarken içilir' },
  { word: 'PİLAV', hint: 'Pirinçle yapılır, tereyağlı' },
  { word: 'DÖNER', hint: 'Dikey şişte döner döner pişer' },
  { word: 'KÖFTE', hint: 'Kıymadan yuvarlak ya da yassı' },
  { word: 'SALATA', hint: 'Yeşillikler, domates, salatalık' },
  { word: 'SÜTLAÇ', hint: 'Fırında üstü kızarır' },
  { word: 'BÖREK', hint: 'Yufka katları arasında peynir ya da kıyma' },
  { word: 'GÖZLEME', hint: 'Sacda pişen ince hamur' },
  { word: 'İSKENDER', hint: 'Döner, tereyağı, domates sosu, yoğurt' },
  { word: 'HAYDARİ', hint: 'Süzme yoğurtlu, naneli meze' },
  { word: 'ŞALGAM', hint: 'Mor renkli, acılı ya da acısız içecek' },
  { word: 'KARNIYARIK', hint: 'Patlıcanın ortası yarılır, kıyma konur' },
  { word: 'LOKUM', hint: 'Kahvenin yanında, pudra şekerli' },
  { word: 'SİMİT', hint: 'Susamlı, halka biçimli' },
  { word: 'HELVA', hint: 'Tahinli ya da irmikli tatlı' },
  { word: 'DOLMA', hint: 'Biber ya da yaprağın içi pirinçle doldurulur' },
  { word: 'ÇİĞKÖFTE', hint: 'Bulgurlu, acılı, marula sarılır' },
  { word: 'TANTUNİ', hint: 'Mersin usulü, ince doğranmış et dürüm' },
  { word: 'KUMPİR', hint: 'İçi doldurulan kocaman patates' },
];

/** Harfleri karıştırır; kelimenin kendisi çıkarsa tekrar dener. */
export function scramble(word: string, random: () => number = Math.random): string[] {
  const letters = word.split(''); // Türkçe harfler tek karakter
  for (let attempt = 0; attempt < 10; attempt++) {
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [letters[i], letters[j]] = [letters[j]!, letters[i]!];
    }
    if (letters.join('') !== word) break;
  }
  return letters;
}

export const normalizeGuess = (s: string) =>
  s.trim().toLocaleUpperCase('tr-TR').replace(/\s+/g, '');
