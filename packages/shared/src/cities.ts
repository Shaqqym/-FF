/**
 * ÜFF Türkiye geneline yayılacak; veri modeli baştan çok şehirli.
 * Açılış şehri Isparta.
 */
export interface City {
  /** Plaka kodu, ör. 32 = Isparta */
  plateCode: number;
  slug: string;
  name: string;
  active: boolean;
}

export const LAUNCH_CITY: City = {
  plateCode: 32,
  slug: 'isparta',
  name: 'Isparta',
  active: true,
};
