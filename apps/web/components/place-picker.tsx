"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibre, Marker, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef } from "react";

export type Place = { lat: number; lng: number };
export default function PlacePicker({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<{ map: MapLibre; pin: Marker } | null>(null);
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  useEffect(() => {
    setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", location.href).href);
    const at = latest.current.value;
    const styles = process.env.NEXT_PUBLIC_MAP_STYLES ?? "https://tiles.openfreemap.org/styles";
    const map = new MapLibre({ container: box.current!, style: `${styles}/positron`, center: [at.lng, at.lat], zoom: 14, dragRotate: false });
    const pin = new Marker({ color: "#0a6652", draggable: true }).setLngLat([at.lng, at.lat]).addTo(map);
    const tell = () => latest.current.onChange({ lat: pin.getLngLat().lat, lng: pin.getLngLat().lng });
    pin.on("dragend", tell);
    map.on("click", (e) => {
      pin.setLngLat(e.lngLat);
      tell();
    });
    ref.current = { map, pin };
    return () => map.remove();
  }, []);
  useEffect(() => {
    const r = ref.current;
    const p = r?.pin.getLngLat();
    if (!r || !p || (p.lat === value.lat && p.lng === value.lng)) return;
    r.pin.setLngLat([value.lng, value.lat]);
    r.map.jumpTo({ center: [value.lng, value.lat], zoom: 16 });
  }, [value]);
  return <div ref={box} className="h-72 w-full" />;
}
