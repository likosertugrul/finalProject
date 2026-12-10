"use client";
import { useCallback, useEffect, useState } from "react";
import { VEHICLE_LABELS } from "@parknet/core";
import { explain, formatDay, review, reviewList, type Lot } from "@/lib/db";
import { h2, Note, primary, quiet } from "./ui";

const GROUPS = [["pending", "Onay bekleyenler"], ["approved", "Yayında"], ["rejected", "Onaylanmayanlar"]] as const;

export function Review({ onChange }: { onChange: () => void }) {
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(() => reviewList().then(setLots, (e) => setNote(explain(e))), []);
  useEffect(() => {
    void load();
  }, [load]);
  const decide = async (id: string, approve: boolean) => {
    setNote("");
    try {
      await review(id, approve);
      await load();
      onChange();
    } catch (e) {
      setNote(explain(e));
    }
  };
  return (
    <div className="max-w-3xl">
      <Note>{note}</Note>
      {lots && GROUPS.map(([status, title]) => {
        const rows = lots.filter((l) => l.status === status);
        if (!rows.length && status !== "pending") return null;
        return (
          <section key={status} className="mb-10">
            <h2 className={h2}>{title}</h2>
            {!rows.length && <p className="mt-2 text-soluk">Bekleyen otopark yok.</p>}
            <ul className="mt-2 divide-y divide-cizgi border-y border-cizgi empty:hidden">
              {rows.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1 basis-72">
                    <b className="text-lg">{l.name}</b>
                    <p className="text-sm text-soluk">{l.address}. Eklenme: {formatDay(l.created_at).toLocaleLowerCase("tr")}. <a className="underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=18/${l.lat}/${l.lng}`}>Haritada gör</a></p>
                    <p className="text-sm">{l.lot_capacities.filter((c) => c.capacity > 0).map((c) => `${c.capacity} ${VEHICLE_LABELS[c.type].toLocaleLowerCase("tr")}`).join(", ") || "Kapasite girilmemiş"}</p>
                  </div>
                  <div className="flex gap-2">
                    {status !== "rejected" && <button type="button" className={quiet} onClick={() => decide(l.id, false)}>{status === "approved" ? "Yayından kaldır" : "Reddet"}</button>}
                    {status !== "approved" && <button type="button" className={primary} onClick={() => decide(l.id, true)}>Onayla</button>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
