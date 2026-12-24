import Link from "next/link";
import { config } from "@/lib/config";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand">
      <span className="brand-mark" aria-hidden>
        🌱
      </span>
      {config.productName}
    </Link>
  );
}
