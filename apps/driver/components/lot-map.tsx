"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibre, Marker, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { assess, confidenceLabel } from "@parknet/core";
import type { Lot, Place } from "@/lib/lots";

const TILES = process.env.NEXT_PUBLIC_MAP_STYLES ?? "https://tiles.openfreemap.org/styles";
const styleFor = (dark: boolean) => `${TILES}/${dark ? "dark" : "positron"}`;

export default function LotMap(props: {
  center: Place;
  me: Place | null;
  lots: Lot[];
  now: Date;
  selected: string | null;
  onSelect: (id: string) => void;
  onMove: (p: Place) => void;
}) {
  const { center, me, lots, now, selected } = props;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const cb = useRef(props);
  useEffect(() => {
    cb.current = props;
  });

  useEffect(() => {
    setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", location.href).href);
    const { center: c } = cb.current;
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const m = new MapLibre({ container: box.current!, style: styleFor(dark.matches), center: [c.lng, c.lat], zoom: 13.5, attributionControl: { compact: true }, dragRotate: false });
    m.touchZoomRotate.disableRotation();
    // Yalnızca kullanıcının kendi kaydırması yeni arama başlatır
    m.on("moveend", (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) {
        const p = m.getCenter();
        cb.current.onMove({ lat: p.lat, lng: p.lng });
      }
    });
    const restyle = () => m.setStyle(styleFor(dark.matches));
    dark.addEventListener("change", restyle);
    map.current = m;
    return () => {
      dark.removeEventListener("change", restyle);
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const p = m.getCenter();
    if (Math.abs(p.lat - center.lat) + Math.abs(p.lng - center.lng) > 1e-5) m.easeTo({ center: [center.lng, center.lat] });
  }, [center]);

  useEffect(() => {
    if (!me || !map.current) return;
    const el = document.createElement("div");
    el.style.cssText = "width:18px;height:18px;border-radius:50%;background:#1b2221;border:4px solid #fff;box-shadow:0 0 0 2px #1b2221";
    const k = new Marker({ element: el }).setLngLat([me.lng, me.lat]).addTo(map.current);
    return () => void k.remove();
  }, [me]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const marks = lots.map((l) => {
      const c = assess(l, now);
      const el = document.createElement("button");
      el.className = "marker";
      el.type = "button";
      el.dataset.level = c.level;
      el.setAttribute("aria-pressed", String(l.id === selected));
      el.setAttribute("aria-label", `${l.name}: ${c.free === null ? "" : `${c.free} boş yer, `}${confidenceLabel(c)}`);
      const bay = document.createElement("span");
      bay.className = "bay";
      bay.dataset.level = c.level;
      bay.dataset.full = String(c.free === 0);
      const paint = document.createElement("span");
      paint.className = "paint";
      paint.textContent = c.free === null ? "" : String(c.free);
      bay.append(paint);
      el.append(bay);
      el.onclick = () => cb.current.onSelect(l.id);
      return new Marker({ element: el, anchor: "bottom" }).setLngLat([l.lng, l.lat]).addTo(m);
    });
    return () => marks.forEach((k) => k.remove());
  }, [lots, now, selected]);

  return <div ref={box} className="h-full w-full" />;
}
