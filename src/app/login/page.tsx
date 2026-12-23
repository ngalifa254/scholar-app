import { Suspense } from "react";
import Image from "next/image";
import LoginForm from "@/components/auth/LoginForm";
import { withBasePath } from "@/lib/base-path";

export const metadata = { title: "Staff sign in, Student Center" };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen w-full md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col justify-between gap-10 bg-secondary p-8 lg:p-12">
        <Image src={withBasePath("/wahome-logo.png")} alt="Wahome Foundation" width={220} height={64} priority className="h-auto w-[220px]" />
        <div className="max-w-md">
          <p className="font-heading text-4xl font-bold leading-tight lg:text-5xl">Student Center</p>
          <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
            Applications, scholar records and report cards for foundation staff.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-center p-8">
        <Suspense fallback={<div className="text-sm text-muted-foreground">Loading sign in…</div>}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
