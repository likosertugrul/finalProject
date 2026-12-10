"use client";
import { useEffect, useRef, useState } from "react";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Kamera görüntüsü yalnızca bu cihazda işlenir. Kod bulununca bir kez bildirir ve durur. */
export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode);
  const [note, setNote] = useState("");
  useEffect(() => {
    cb.current = onCode;
  });
  useEffect(() => {
    let on = true;
    let stream: MediaStream | undefined;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error("insecure");
        const { default: jsQR } = await import("jsqr");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const v = video.current;
        if (!on || !v) return stream.getTracks().forEach((t) => t.stop());
        v.srcObject = stream;
        await v.play();
        while (on) {
          if (v.videoWidth) {
            canvas.width = 480;
            canvas.height = Math.round((480 * v.videoHeight) / v.videoWidth);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
            if (hit && UUID.test(hit)) {
              on = false;
              cb.current(hit);
            } else if (hit) setNote("Bu bir ParkNet giriş kodu değil.");
          }
          await new Promise((r) => setTimeout(r, 120));
        }
      } catch {
        if (on) setNote("Kamera açılamadı. Tarayıcıda kamera iznini aç ya da plakayı yaz.");
      }
    })();
    return () => {
      on = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div>
      <video ref={video} muted playsInline className="aspect-4/3 w-full bg-black object-cover" aria-label="Kamera görüntüsü" />
      <p role="status" className="mt-2 text-sm">{note || "Sürücünün ekranındaki kodu kameraya göster."}</p>
    </div>
  );
}
