import type { Metadata } from "next";
import { Panel } from "@/components/panel";

export const metadata: Metadata = { title: "Otopark paneli | ParkNet" };
export default function Page() {
  return <Panel />;
}
