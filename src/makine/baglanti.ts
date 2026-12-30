/** Gerçek (Web Serial) ve sanal bağlantının ortak yüzü. */
export interface Baglanti {
  sanal: boolean
  yaz(s: string): void
  veri: (s: string) => void
  kapandi: (neden: string) => void
  ac(): void
  kapat(): unknown
}
export const ALARMLAR: Record<number, string> = {
  1: 'Sınır anahtarı beklenmedik anda tetiklendi. Konum güvenilmez.', 2: 'Hedef çalışma alanının dışında.', 3: 'Hareket sırasında durduruldu. Konum güvenilmez.',
  4: 'Ölçüm başlamadan devre kapalıydı. Uç bakıra değiyor olabilir.', 5: 'Uç sonuna kadar indi ama bakıra değmedi. Kabloları kontrol et.', 6: 'Yer bulma yarıda kesildi.', 7: 'Yer bulurken bilgisayardan veri kesildi.',
  8: 'Yer bulurken sınır anahtarı bırakılmadı.', 9: 'Sınır anahtarı bulunamadı. Anahtarın kablosunu kontrol et.' }
export const HATALAR: Record<number, string> = {
  1: 'Satır harfle başlamıyor.', 2: 'Sayı okunamadı.', 3: '$ komutu tanınmadı.', 4: 'Eksi değer verilemez.', 5: 'Yer bulma ayarlarda kapalı.', 8: 'Bu komut yalnızca makine boştayken çalışır.', 9: 'Makine kilitli. Önce makine yerini bulsun.',
  10: 'Yazılımsal sınır için önce yer bulma açılmalı.', 11: 'Satır çok uzun.', 14: 'Satır çok uzun.', 15: 'Bu hareket makinenin sınırının dışına çıkar.', 16: 'Elle hareket komutu hatalı.', 17: 'Lazer kipi bu motorla kullanılamaz.', 20: 'Desteklenmeyen G-code.', 22: 'İlerleme hızı verilmemiş.', 26: 'Eksen verilmemiş.', 28: 'Eksik değer.', 33: 'Yay hedefi geçersiz.', 34: 'Yay yarıçapı geçersiz.', 35: 'Yayın merkezi verilmemiş.' }
