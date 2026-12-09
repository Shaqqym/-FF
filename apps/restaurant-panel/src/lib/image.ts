/**
 * Seçilen fotoğrafı yüklemeden önce tarayıcıda küçültür (uzun kenar en fazla
 * 1200 px, JPEG). Telefon fotoğrafları birkaç MB olabilir; bu hem yüklemeyi
 * hem de müşteri uygulamasında açılışı hızlandırır.
 */
export async function prepareImage(file: File, maxSide = 1200): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Lütfen bir fotoğraf dosyası seçin (JPEG ya da PNG)");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Bu fotoğraf açılamadı. JPEG ya da PNG biçiminde bir fotoğraf seçin.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tarayıcı fotoğrafı işleyemedi");
  // Saydam PNG'ler JPEG'de siyah olmasın
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Tarayıcı fotoğrafı işleyemedi");
  return blob;
}
