/** Önizleme içindir; kesin tutarı create_reservation hesaplar. Başlayan saat tam sayılır. */
export const priceKurus = (from: Date, to: Date, hourlyKurus: number) =>
  Math.ceil((to.getTime() - from.getTime()) / 3_600_000) * hourlyKurus;

export const formatKurus = (kurus: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: kurus % 100 ? 2 : 0 }).format(kurus / 100);
