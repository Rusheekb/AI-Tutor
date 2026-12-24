import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { Brand } from "@/components/Brand";
import { getAuth } from "@/lib/auth";

export default async function Page() {
  if (await getAuth()) redirect("/family");
  return (
    <main className="page">
      <header className="topbar">
        <Brand />
      </header>
      <AuthForm mode="signup" />
    </main>
  );
}
