import Link from "next/link";
import { Landing } from "@/components/Landing";

export default function Home() {
  return (
    <Landing
      topAction={
        <Link href="/parent" className="btn secondary small">
          Parent page
        </Link>
      }
      actions={
        <Link href="/family" className="btn">
          Open the tutor
        </Link>
      }
      note={<p className="muted small">This version runs entirely in your browser. Learners and their progress are stored on this device only.</p>}
    />
  );
}
