import { redirect } from "next/navigation";
import { loadServerProfile } from "@/lib/auth/server";
import DriverApp from "./driver-app";

export const dynamic = "force-dynamic";
export default async function DriverPage() {
  const session = await loadServerProfile();
  if (!session) redirect("/login?authError=profile");
  const { profile } = session;
  if (!["motorista", "inspetora"].includes(profile.papel)) redirect("/dashboard");
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return <DriverApp userId={profile.id} name={profile.nome} date={date} isInspector={profile.papel === "inspetora"} />;
}
