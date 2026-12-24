import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getAuth } from "@/lib/auth";
import { config } from "@/lib/config";

export default async function Home() {
  if (await getAuth()) redirect("/family");
  const tutor = config.tutorName;

  return (
    <main className="page">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <Link href="/login" className="btn secondary small">
            Sign in
          </Link>
        </div>
      </header>

      <section className="hero">
        <span className="eyebrow">Kindergarten to grade 8</span>
        <h1>A private tutor for every child.</h1>
        <p className="lede">
          {tutor} works with your child one to one, finds exactly where their understanding breaks, and meets them there. The kind of attention that
          costs $200 an hour, for $20 a month.
        </p>
        <div className="row">
          <Link href="/signup" className="btn">
            Get started
          </Link>
          <Link href="/login" className="btn secondary">
            I already have an account
          </Link>
        </div>
      </section>

      <section className="grid-3">
        <article className="card feature stack tight">
          <span className="icon" aria-hidden>
            🎯
          </span>
          <h3>Adapts with every answer</h3>
          <p className="muted">
            Each answer updates a picture of what your child knows. Two misses in a row and {tutor} steps back to the skill underneath. A streak, and the
            questions get harder.
          </p>
        </article>
        <article className="card feature stack tight">
          <span className="icon" aria-hidden>
            💡
          </span>
          <h3>Teaches, never just tells</h3>
          <p className="muted">
            {tutor} asks, nudges and gives hints in steps, so the answer your child reaches is their own. Homework gets understood, not copied.
          </p>
        </article>
        <article className="card feature stack tight">
          <span className="icon" aria-hidden>
            👀
          </span>
          <h3>You see everything that matters</h3>
          <p className="muted">
            After every session you get a short, plain report: what they worked on, what clicked, what was hard, and one thing to try at home.
          </p>
        </article>
      </section>

      <section className="section">
        <h2>How a session goes</h2>
        <div className="grid-3">
          <ol className="steps card">
            <li>
              <div>
                <strong>Your child picks what to do.</strong>
                <p className="muted">Practise at their level, get help with tonight&apos;s homework from a photo, or follow a question they are curious about.</p>
              </div>
            </li>
            <li>
              <div>
                <strong>{tutor} finds their level fast.</strong>
                <p className="muted">It starts at their grade, then moves down to fill a gap or up to stretch them, one question at a time.</p>
              </div>
            </li>
            <li>
              <div>
                <strong>It remembers next time.</strong>
                <p className="muted">What they mastered, what tripped them up, and which explanations worked all carry over.</p>
              </div>
            </li>
          </ol>
          <div className="card sample" aria-label="An example exchange">
            <div className="msg tutor">
              <span className="face" aria-hidden>
                🌱
              </span>
              <div className="bubble">What is 1/2 + 1/3?</div>
            </div>
            <div className="msg child">
              <div className="bubble">2/5</div>
            </div>
            <div className="msg tutor">
              <span className="face" aria-hidden>
                🌱
              </span>
              <div className="bubble">I can see how you got that: you added the tops and the bottoms. Let&apos;s test it. Is 2/5 bigger or smaller than 1/2?</div>
            </div>
          </div>
          <div className="card stack tight">
            <h3>Built for children</h3>
            <ul className="plain-list muted">
              <li>You create the account and each child&apos;s profile. Children never sign up.</li>
              <li>{tutor} does not ask for personal details and steers off-topic chat back to learning.</li>
              <li>When {tutor} notices something a parent should know, it leaves you a note.</li>
              <li>You can delete a child&apos;s record, or the whole account, at any time.</li>
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
