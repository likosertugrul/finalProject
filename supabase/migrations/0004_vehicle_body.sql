-- Sürücünün seçtiği gövde tipi. Kapasite ve fiyat yine dört ana tipe göre tutulur.
alter table public.vehicles add column body text;
alter table public.vehicles add constraint vehicles_body check (body is null or case type
  when 'motorcycle' then body = 'motorcycle'
  when 'car' then body in ('sedan', 'hatchback', 'station', 'suv')
  when 'van' then body in ('pickup', 'panelvan')
  when 'truck' then body = 'truck' end);
-- Yükseklik sınırı kontrolü boş yükseklikte atlanır: yüksek araçlarda bu alan zorunludur
alter table public.vehicles add constraint vehicles_height check (type not in ('van', 'truck') or height_cm is not null);
