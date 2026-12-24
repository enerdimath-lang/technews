import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/modules/shared/components/LoginForm";
import { hasSession } from "@/modules/shared/api";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await hasSession()) redirect("/");
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <div className="card w-full max-w-sm p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="size-11" />
        <h1 className="mt-5 text-2xl font-bold tracking-tight">Command Center</h1>
        <p className="mt-1 text-muted">Sign in to see today&apos;s brief, opportunities and practice.</p>
        <LoginForm />
      </div>
    </main>
  );
}
