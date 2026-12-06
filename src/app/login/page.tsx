import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { countAuthAccounts } from "@/lib/data";
import { authEnabled, isOwner } from "@/lib/supabase/config";
import { currentAuthUser } from "@/lib/supabase/server";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entrar · Organizador" };

export default async function LoginPage() {
  if (!authEnabled()) redirect("/");
  const user = await currentAuthUser();
  if (isOwner(user)) redirect("/");
  return <LoginForm firstTime={(await countAuthAccounts()) === 0} noAccess={!!user} />;
}
