export const VEHICLE_TYPES = ["motorcycle", "car", "van", "truck"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export type OccupancySource = "automatic" | "camera" | "manual" | "ispark";
export const VEHICLE_LABELS: Record<VehicleType, string> = {
  motorcycle: "Motosiklet",
  car: "Otomobil",
  van: "Kamyonet",
  truck: "Kamyon",
};

/** Sürücünün seçtiği gövde tipi → kapasite ve fiyatın tutulduğu ana tip */
export const BODIES = {
  sedan: { label: "Sedan", type: "car" },
  hatchback: { label: "Hatchback", type: "car" },
  station: { label: "Station wagon", type: "car" },
  suv: { label: "SUV", type: "car" },
  motorcycle: { label: "Motosiklet", type: "motorcycle" },
  pickup: { label: "Kamyonet", type: "van" },
  panelvan: { label: "Panelvan", type: "van" },
  truck: { label: "Kamyon", type: "truck" },
} as const satisfies Record<string, { label: string; type: VehicleType }>;
export type Body = keyof typeof BODIES;
export const bodiesOf = (type?: VehicleType) => (Object.keys(BODIES) as Body[]).filter((b) => !type || BODIES[b].type === type);
/** Yükseklik sınırı yalnızca bu tiplerde sorun olur; veritabanı da zorunlu tutar */
export const needsHeight = (type: VehicleType) => type === "van" || type === "truck";
