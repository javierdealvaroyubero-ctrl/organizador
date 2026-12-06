import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { countAuthAccounts } from "@/lib/data";
import { authEnabled } from "@/lib/supabase/config";
import { currentAuthUser } from "@/lib/supabase/server";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entrar · Organizador" };

export default async function LoginPage() {
  if (!authEnabled() || (await currentAuthUser())) redirect("/");
  return <LoginForm firstTime={(await countAuthAccounts()) === 0} />;
}
