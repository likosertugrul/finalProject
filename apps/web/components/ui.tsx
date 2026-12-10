export const primary = "flex h-12 items-center justify-center gap-2 bg-epoksi px-5 font-bold text-epoksi-ustu disabled:opacity-60";
export const quiet = "flex h-12 items-center justify-center gap-2 border border-cizgi bg-yuzey px-4 font-semibold disabled:opacity-50";
export const field = "mt-1 block h-12 w-full border border-cizgi bg-yuzey px-3 text-base font-semibold";
export const h2 = "text-lg font-extrabold";

export function Note({ children, good }: { children: React.ReactNode; good?: boolean }) {
  return <p role="status" className={`font-semibold empty:hidden ${good ? "text-epoksi" : "text-dolu"}`}>{children}</p>;
}
