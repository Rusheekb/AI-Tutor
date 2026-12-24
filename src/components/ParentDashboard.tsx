import Link from "next/link";
import type { ReactNode } from "react";
import { AcknowledgeFlag, ManageChild } from "@/components/ParentActions";
import { gradeLabel } from "@/lib/curriculum";
import type { Status } from "@/lib/learner/model";
import type { Child, SessionMode } from "@/lib/repo";
import { avatarEmoji } from "@/lib/validation";
import type { ChildDashboard, StrandView } from "@/lib/views";

const STATES: Record<Status, { icon: string; label: string; color: string }> = {
  mastered: { icon: "✓", label: "Mastered", color: "var(--state-mastered)" },
  review: { icon: "↻", label: "Mastered, due a review", color: "var(--state-mastered)" },
  learning: { icon: "◐", label: "In progress", color: "var(--state-learning)" },
  shaky: { icon: "!", label: "Finding it hard", color: "var(--state-shaky)" },
  assumed: { icon: "○", label: "Expected, not yet checked", color: "var(--state-assumed)" },
  new: { icon: "·", label: "Not yet", color: "var(--state-not-yet)" },
};

const SEGMENTS: { key: keyof StrandView["counts"]; label: string; color: string }[] = [
  { key: "mastered", label: "Mastered", color: "var(--state-mastered)" },
  { key: "learning", label: "In progress", color: "var(--state-learning)" },
  { key: "shaky", label: "Finding it hard", color: "var(--state-shaky)" },
  { key: "assumed", label: "Expected at this grade, not yet checked", color: "var(--state-assumed)" },
  { key: "notYet", label: "Not yet", color: "var(--state-not-yet)" },
];

const MODE_LABELS: Record<SessionMode, string> = { practice: "Practice", homework: "Homework help", explore: "Exploring" };

function day(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function StrandRow({ strand }: { strand: StrandView }) {
  const described = SEGMENTS.filter((segment) => strand.counts[segment.key] > 0)
    .map((segment) => `${strand.counts[segment.key]} ${segment.label.toLowerCase()}`)
    .join(", ");
  return (
    <div className="strand">
      <div className="strand-head">
        <strong>{strand.label}</strong>
        <span className="muted">
          {strand.counts.mastered} of {strand.total} mastered
          {strand.counts.learning > 0 && ` · ${strand.counts.learning} in progress`}
        </span>
      </div>
      <div className="segbar" role="img" aria-label={`${strand.label}: ${described}`}>
        {SEGMENTS.map(
          (segment) =>
            strand.counts[segment.key] > 0 && (
              <span key={segment.key} title={`${segment.label}: ${strand.counts[segment.key]}`} style={{ flexGrow: strand.counts[segment.key], background: segment.color }} />
            ),
        )}
      </div>
      {strand.next && (
        <p className="small muted">
          Next: {strand.next.name} ({strand.next.grade})
        </p>
      )}
      <details>
        <summary>All {strand.total} skills</summary>
        <table className="skills">
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col">Level</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {strand.skills.map((skill) => (
              <tr key={skill.id}>
                <td>{skill.name}</td>
                <td className="muted">{skill.grade}</td>
                <td>
                  <span className="state">
                    <span className="swatch" style={{ background: STATES[skill.status].color }} aria-hidden />
                    <span aria-hidden>{STATES[skill.status].icon}</span>
                    {STATES[skill.status].label}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

interface Props {
  header: ReactNode;
  learners: Child[];
  selected: Child;
  view: ChildDashboard;
  /** Share of the month's tutoring allowance used, 0 to 1. */
  used: number;
  tutor: string;
  /** Shown under the learner's name, for example the demo-mode banner. */
  notice?: ReactNode;
  /** Extra cards at the top of the side column. */
  aside?: ReactNode;
  /** The account controls at the foot of the Manage card. */
  account: ReactNode;
}

/** One learner's progress, reports and settings, as a parent sees them. */
export function ParentDashboard({ header, learners, selected, view, used, tutor, notice, aside, account }: Props) {
  const { stats } = view;

  return (
    <main className="page stack">
      {header}

      {learners.length > 1 && (
        <nav className="tabs" aria-label="Learners">
          {learners.map((child) => (
            <Link key={child.id} href={`/parent?child=${child.id}`} className="tab" aria-current={child.id === selected.id ? "page" : undefined}>
              <span aria-hidden>{avatarEmoji(child.avatar)}</span>
              {child.name}
            </Link>
          ))}
        </nav>
      )}

      <div>
        <h1 style={{ fontSize: "2rem" }}>
          {avatarEmoji(selected.avatar)} {selected.name}
        </h1>
        <p className="muted">{gradeLabel(selected.grade)}</p>
      </div>

      {notice}

      {view.flags.map((flag) => (
        <div key={flag.id} className={`flag${flag.severity === "urgent" ? " urgent" : ""}`} role={flag.severity === "urgent" ? "alert" : "note"}>
          <div>
            <strong>{flag.severity === "urgent" ? "⚠ Please check in with your child" : flag.severity === "concern" ? `${tutor} noticed something` : `A note from ${tutor}`}</strong>
            <p>{flag.reason}</p>
            <p className="small muted">{day(flag.createdAt)}</p>
          </div>
          <AcknowledgeFlag flagId={flag.id} childId={selected.id} />
        </div>
      ))}

      <section className="kpis" aria-label="This week">
        <div className="card kpi">
          <div className="label">Sessions this week</div>
          <div className="value">{stats.sessions}</div>
        </div>
        <div className="card kpi">
          <div className="label">Minutes learning this week</div>
          <div className="value">{stats.minutes}</div>
        </div>
        <div className="card kpi">
          <div className="label">Questions answered this week</div>
          <div className="value">{stats.answered}</div>
          {stats.correctRate !== null && <div className="delta">{Math.round(stats.correctRate * 100)}% right, with or without a hint</div>}
        </div>
        <div className="card kpi">
          <div className="label">Skills mastered so far</div>
          <div className="value">{stats.mastered}</div>
          {stats.newlyMasteredThisWeek > 0 && <div className="delta">+{stats.newlyMasteredThisWeek} this week</div>}
        </div>
      </section>

      <div className="dash">
        <div className="stack">
          <section className="card stack tight">
            <h2>Where {selected.name} is in math</h2>
            <p className="muted small">
              Based on what {selected.name} has shown in sessions. Skills from earlier grades are expected to be known until a session shows otherwise.
            </p>
            <div className="legend" aria-hidden>
              {SEGMENTS.map((segment) => (
                <span key={segment.key}>
                  <span className="swatch" style={{ background: segment.color }} />
                  {segment.label}
                </span>
              ))}
            </div>
            <div>
              {view.strands.map((strand) => (
                <StrandRow key={strand.strand} strand={strand} />
              ))}
            </div>
          </section>

          <section className="card">
            <h2 style={{ marginBottom: "0.75rem" }}>Recent sessions</h2>
            {view.sessions.length === 0 && <p className="muted">No sessions yet. Reports appear here after each one.</p>}
            {view.sessions.map((session) => (
              <article key={session.id} className="session">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{day(session.startedAt)}</strong>
                  <span className="muted small">
                    <span className="pill">{MODE_LABELS[session.mode]}</span> {session.minutes} min
                    {session.answered > 0 && ` · ${session.correct} of ${session.answered} right`}
                  </span>
                </div>
                {session.summary ? (
                  <>
                    <p>{session.summary.headline}</p>
                    {session.summary.wins.length > 0 && (
                      <ul className="small">
                        {session.summary.wins.map((win) => (
                          <li key={win}>
                            <strong>Went well:</strong> {win}
                          </li>
                        ))}
                      </ul>
                    )}
                    {session.summary.struggles.length > 0 && (
                      <ul className="small">
                        {session.summary.struggles.map((struggle) => (
                          <li key={struggle}>
                            <strong>Found hard:</strong> {struggle}
                          </li>
                        ))}
                      </ul>
                    )}
                    {session.summary.try_at_home && (
                      <p className="small" style={{ marginTop: "0.3rem" }}>
                        <strong>Try at home:</strong> {session.summary.try_at_home}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="muted small">{session.open ? "In progress, or not finished yet. The report is written when the session ends." : "No report was written for this session."}</p>
                )}
              </article>
            ))}
          </section>
        </div>

        <div className="stack">
          {aside}
          <section className="card stack tight">
            <h2>Worth knowing</h2>
            {view.attention.length === 0 ? (
              <p className="muted">Nothing is standing out as a problem right now.</p>
            ) : (
              <ul className="plain-list">
                {view.attention.map((item, index) => (
                  <li key={index}>
                    <strong>{item.skill}:</strong> {item.detail}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card stack tight">
            <h2>Coming up next</h2>
            {view.nextUp.length === 0 ? (
              <p className="muted">Everything in the catalog is mastered.</p>
            ) : (
              <ul className="plain-list">
                {view.nextUp.map((item) => (
                  <li key={item.name}>
                    <strong>{item.name}</strong> <span className="muted small">({item.grade})</span>
                    <div className="small muted">{item.why}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {view.notes.length > 0 && (
            <section className="card stack tight">
              <h2>What {tutor} has noticed</h2>
              <p className="muted small">Notes {tutor} keeps to teach {selected.name} better next time.</p>
              <ul className="plain-list">
                {view.notes.slice(0, 8).map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="card stack tight">
            <h2>This month</h2>
            <div className={`meter${used >= 0.8 ? " high" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used * 100)} aria-label="Share of this month's tutoring allowance used">
              <span style={{ width: `${Math.max(2, used * 100)}%` }} />
            </div>
            <p className="small muted">
              {Math.round(used * 100)}% of this month&apos;s tutoring allowance used, across all learners. It resets on the 1st.
            </p>
          </section>

          <section className="card stack tight">
            <h2>Manage</h2>
            <ManageChild key={selected.id} child={{ id: selected.id, name: selected.name, grade: selected.grade, interests: selected.interests, avatar: selected.avatar }} />
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", width: "100%" }} />
            {account}
          </section>
        </div>
      </div>
    </main>
  );
}
