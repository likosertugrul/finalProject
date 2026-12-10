/** İBB Açık Veri: https://data.ibb.gov.tr/dataset/ispark-otopark-listesi-web-servisi */
export const ISPARK_ATTRIBUTION = {
  text: "İSPARK verisi: İBB Açık Veri Portalı. Atıf 4.0 Uluslararası (CC BY 4.0) kapsamında lisanslanan kamu sektörü bilgilerini içerir.",
  url: "https://data.ibb.gov.tr/license",
};

/** "10.12.2026 01:00:02" (İstanbul, UTC+3) → ISO; boş ya da bozuksa null */
export function parseIsparkDate(s: string | null | undefined) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const d = new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6]}+03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Servis araç tipi vermiyor; adı açıkça otomobil dışı olanlar otomobil aramasında gösterilmez. */
export const isCarLot = (name: string) => !/servis|turizm|tır|kamyon|otobüs|minibüs/.test(name.toLocaleLowerCase("tr"));
