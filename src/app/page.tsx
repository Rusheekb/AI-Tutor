import Link from "next/link";
import { redirect } from "next/navigation";
import { Landing } from "@/components/Landing";
import { getAuth } from "@/lib/auth";

export default async function Home() {
  if (await getAuth()) redirect("/family");

  return (
    <Landing
      topAction={
        <Link href="/login" className="btn secondary small">
          Sign in
        </Link>
      }
      actions={
        <>
          <Link href="/signup" className="btn">
            Get started
          </Link>
          <Link href="/login" className="btn secondary">
            I already have an account
          </Link>
        </>
      }
    />
  );
}
