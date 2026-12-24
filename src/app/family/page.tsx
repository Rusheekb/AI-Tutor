import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { FamilyBoard } from "@/components/FamilyBoard";
import { getAuth } from "@/lib/auth";
import * as repo from "@/lib/repo";

export default async function FamilyPage() {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  const children = repo.listChildren(auth.family.id);

  return (
    <main className="page">
      <header className="topbar">
        <Brand href="/family" />
        <div className="topbar-actions">
          <Link href="/parent" className="btn secondary small">
            Parent page
          </Link>
        </div>
      </header>
      <FamilyBoard
        key={children.map((child) => child.id).join()}
        childProfiles={children.map(({ id, name, grade, avatar }) => ({ id, name, grade, avatar }))}
        parentUnlocked={auth.parentUnlocked}
      />
    </main>
  );
}
