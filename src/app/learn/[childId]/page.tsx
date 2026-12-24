import { notFound, redirect } from "next/navigation";
import { TutorRoom } from "@/components/TutorRoom";
import { getAuth } from "@/lib/auth";
import * as repo from "@/lib/repo";
import { closeStaleSessions, resumableSession } from "@/lib/tutor/sessions";
import { learnView } from "@/lib/views";

export default async function LearnPage({ params }: { params: Promise<{ childId: string }> }) {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  const child = repo.getChild(auth.family.id, (await params).childId);
  if (!child) notFound();

  const session = resumableSession(child);
  closeStaleSessions(auth.family, child, session?.id);
  return <TutorRoom key={session?.id ?? "new"} view={learnView(child, session)} />;
}
