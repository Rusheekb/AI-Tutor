"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { send } from "@/lib/client";
import type { TurnEvent } from "@/lib/tutor/tools";
import { avatarEmoji } from "@/lib/validation";
import type { LearnView, SkillProgress } from "@/lib/views";

type Phase = "choose" | "chat" | "recap";
type Mode = "practice" | "homework" | "explore";

interface Bubble {
  id: string;
  from: "child" | "tutor";
  text: string;
  hasPhoto?: boolean;
  photoUrl?: string;
  pending?: boolean;
}

interface Photo {
  dataUrl: string;
  base64: string;
}

const QUICK_REPLIES = [
  { label: "💡 Hint", text: "Can I have a hint?" },
  { label: "🔁 Another way", text: "Can you explain it another way?" },
  { label: "⬆️ Harder", text: "That was easy. Can I try a harder one?" },
  { label: "⬇️ Easier", text: "That's too hard for me. Can we try an easier one?" },
];

const STEP_LABELS = ["Just starting", "Warming up", "Getting it", "Almost there", "Mastered!"];
const LONGEST_PHOTO_SIDE = 1568;

function stepFor(p: number): number {
  if (p >= 0.92) return 5;
  if (p >= 0.7) return 4;
  if (p >= 0.5) return 3;
  if (p >= 0.3) return 2;
  return 1;
}

async function shrinkPhoto(file: File): Promise<Photo> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

function TutorText({ text }: { text: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={["img", "a"]} unwrapDisallowed>
      {text}
    </ReactMarkdown>
  );
}

export function TutorRoom({ view }: { view: LearnView }) {
  const router = useRouter();
  const { child, tutorName } = view;
  const [phase, setPhase] = useState<Phase>(view.session ? "chat" : "choose");
  const [sessionId, setSessionId] = useState<string | null>(view.session?.id ?? null);
  const [bubbles, setBubbles] = useState<Bubble[]>(view.session?.messages ?? []);
  const [progress, setProgress] = useState<SkillProgress[]>(view.session?.progress ?? []);
  const [focus, setFocus] = useState<string | null>(view.session?.focusSkillName ?? null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<Mode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(view.session?.awaitingReply ?? false);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Younger children may not read fluently yet, so replies are spoken unless turned off.
  const [readAloud, setReadAloud] = useState(child.grade <= 1);
  const readAloudRef = useRef(readAloud);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    readAloudRef.current = readAloud;
    if (!readAloud && typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, [readAloud]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [bubbles, notice]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  function speak(text: string) {
    if (!readAloudRef.current || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*_`#>]/g, ""));
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  }

  function handle(event: TurnEvent): boolean {
    switch (event.type) {
      case "progress":
        setProgress((items) => [
          ...items.filter((item) => item.skillId !== event.skillId),
          { skillId: event.skillId, name: event.skillName, p: event.after, mastered: event.after >= 0.92 },
        ]);
        if (event.newlyMastered) setToast(`⭐ You mastered ${event.skillName}!`);
        return false;
      case "focus":
        setFocus(event.skillName);
        return false;
      case "notice":
        setNotice(event.message);
        return event.kind === "error";
      default:
        return false;
    }
  }

  /** Ask for the tutor's next reply and render it as it arrives. */
  async function stream(id: string, body: unknown) {
    setBusy(true);
    setNotice(null);
    setCanRetry(false);
    const liveId = `live-${Date.now()}`;
    setBubbles((items) => [...items, { id: liveId, from: "tutor", text: "", pending: true }]);
    let text = "";
    let failed = false;

    try {
      const response = await fetch(`/api/sessions/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `${tutorName} couldn't answer just now. Try again.`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (!line.startsWith("data: ")) continue;
          const event = JSON.parse(line.slice(6)) as TurnEvent;
          if (event.type === "text") {
            text += event.delta;
            const shown = text;
            setBubbles((items) => items.map((item) => (item.id === liveId ? { ...item, text: shown } : item)));
          } else if (handle(event)) {
            failed = true;
          }
        }
      }
    } catch (error) {
      failed = true;
      setNotice(error instanceof Error && error.message ? error.message : `${tutorName} couldn't answer just now. Try again.`);
    }

    const final = text.trim();
    setBubbles((items) => items.flatMap((item) => (item.id !== liveId ? [item] : final ? [{ ...item, text: final, pending: false }] : [])));
    setBusy(false);
    setCanRetry(failed);
    if (final && !failed) speak(final);
  }

  async function start(mode: Mode) {
    setStarting(mode);
    setNotice(null);
    const result = await send<{ sessionId: string }>("/api/sessions", "POST", { childId: child.id, mode });
    setStarting(null);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setSessionId(result.data.sessionId);
    setBubbles([]);
    setProgress([]);
    setFocus(null);
    setPhase("chat");
    await stream(result.data.sessionId, { resume: true });
  }

  async function say(text: string) {
    if (!sessionId || busy) return;
    const trimmed = text.trim();
    if (!trimmed && !photo) return;
    window.speechSynthesis?.cancel();
    const sent = photo;
    setBubbles((items) => [...items, { id: `me-${Date.now()}`, from: "child", text: trimmed, hasPhoto: Boolean(sent), photoUrl: sent?.dataUrl }]);
    setDraft("");
    setPhoto(null);
    await stream(sessionId, { text: trimmed, image: sent ? { mediaType: "image/jpeg", base64: sent.base64 } : undefined });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void say(draft);
    }
  }

  async function onPhotoPicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
    } catch {
      setNotice("That photo couldn't be opened. Try taking it again.");
    }
  }

  function finish() {
    window.speechSynthesis?.cancel();
    if (sessionId) {
      // Writes the parent's report. The child does not need to wait for it.
      void fetch(`/api/sessions/${sessionId}/end`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true });
    }
    setPhase("recap");
  }

  const stars = progress.filter((item) => item.mastered).length;
  const face = avatarEmoji(child.avatar);

  const bar = (
    <header className="room-bar">
      <div className="room-who">
        <span className="avatar" aria-hidden>
          {face}
        </span>
        <span>{child.name}</span>
      </div>
      <div className="row">
        {phase === "chat" && (
          <>
            <button className="chip" aria-pressed={readAloud} onClick={() => setReadAloud((value) => !value)}>
              🔊 Read to me
            </button>
            <button className="btn small" onClick={finish} disabled={busy}>
              I&apos;m done
            </button>
          </>
        )}
        {phase === "choose" && (
          <button className="btn secondary small" onClick={() => router.push("/family")}>
            Switch learner
          </button>
        )}
      </div>
    </header>
  );

  const demoBanner = view.demo && (
    <p className="banner" role="note">
      <strong>Demo mode.</strong> No Claude API credentials are set, so a scripted stand-in is answering. It only asks number questions.
    </p>
  );

  if (phase === "choose") {
    return (
      <div className="page">
        {bar}
        {demoBanner}
        <section className="choose">
          <h1>Hi {child.name}! What shall we do?</h1>
          {notice && (
            <p className="error" role="alert" style={{ marginTop: "1rem" }}>
              {notice}
            </p>
          )}
          <div className="modes">
            <button className="mode" onClick={() => start("practice")} disabled={starting !== null}>
              <span className="icon" aria-hidden>
                🎯
              </span>
              <span className="title">{starting === "practice" ? "Getting ready…" : "Practice"}</span>
              <span className="muted">Questions picked just for you.</span>
              {view.nextUpName && <span className="small">Next up: {view.nextUpName}</span>}
            </button>
            <button className="mode" onClick={() => start("homework")} disabled={starting !== null}>
              <span className="icon" aria-hidden>
                📚
              </span>
              <span className="title">{starting === "homework" ? "Getting ready…" : "Homework help"}</span>
              <span className="muted">Type a problem or take a photo of it.</span>
            </button>
            <button className="mode" onClick={() => start("explore")} disabled={starting !== null}>
              <span className="icon" aria-hidden>
                🔭
              </span>
              <span className="title">{starting === "explore" ? "Getting ready…" : "I'm curious"}</span>
              <span className="muted">Ask about anything you&apos;re wondering.</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (phase === "recap") {
    return (
      <div className="page">
        {bar}
        <section className="card recap stack">
          <h1>Great work, {child.name}!</h1>
          {stars > 0 && (
            <p className="stars" aria-label={`${stars} skill${stars === 1 ? "" : "s"} mastered`}>
              {"⭐".repeat(stars)}
            </p>
          )}
          {progress.length > 0 ? (
            <>
              <p className="muted">Here&apos;s what you worked on today.</p>
              <TodayList progress={progress} />
            </>
          ) : (
            <p className="muted">Every bit of thinking counts. See you next time!</p>
          )}
          <div className="row" style={{ justifyContent: "center" }}>
            <button
              className="btn"
              onClick={() => {
                setSessionId(null);
                setPhase("choose");
                router.refresh();
              }}
            >
              Keep learning
            </button>
            <button className="btn secondary" onClick={() => router.push("/family")}>
              All done
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="room">
      {bar}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <div className="room-main">
        <section className="chat" aria-label={`Chat with ${tutorName}`}>
          <div className="log" ref={logRef} aria-live="polite">
            {demoBanner}
            {bubbles.map((bubble) =>
              bubble.from === "tutor" ? (
                <div key={bubble.id} className="msg tutor">
                  <span className="face" aria-hidden>
                    🌱
                  </span>
                  <div className="bubble">
                    {bubble.text ? (
                      <TutorText text={bubble.text} />
                    ) : (
                      <span className="typing" aria-label={`${tutorName} is thinking`}>
                        <span />
                        <span />
                        <span />
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div key={bubble.id} className="msg child">
                  <span className="face" aria-hidden>
                    {face}
                  </span>
                  <div className="bubble">
                    {bubble.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="photo-thumb" src={bubble.photoUrl} alt="The photo you sent" />
                    ) : (
                      bubble.hasPhoto && <span className="photo-chip">📷 Photo</span>
                    )}
                    {bubble.text}
                  </div>
                </div>
              ),
            )}
            {notice && (
              <div className="notice" role="status">
                <p>{notice}</p>
              </div>
            )}
            {canRetry && !busy && sessionId && (
              <button className="btn secondary small" style={{ alignSelf: "center" }} onClick={() => stream(sessionId, { resume: true })}>
                Try again
              </button>
            )}
          </div>

          <div className="composer">
            <div className="quick">
              {QUICK_REPLIES.map((reply) => (
                <button key={reply.label} className="chip" disabled={busy} onClick={() => say(reply.text)}>
                  {reply.label}
                </button>
              ))}
            </div>
            {photo && (
              <div className="attached">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.dataUrl} alt="" />
                Photo ready to send
                <button className="link-btn" onClick={() => setPhoto(null)}>
                  Remove
                </button>
              </div>
            )}
            <div className="entry">
              <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onPhotoPicked} />
              <button className="icon-btn" aria-label="Add a photo of your work" disabled={busy} onClick={() => fileRef.current?.click()}>
                📷
              </button>
              <textarea
                rows={1}
                value={draft}
                maxLength={2000}
                placeholder="Type your answer…"
                aria-label="Your message"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <button className="icon-btn send" aria-label="Send" disabled={busy || (!draft.trim() && !photo)} onClick={() => say(draft)}>
                ➤
              </button>
            </div>
          </div>
        </section>

        <aside className="side" aria-label="Your progress">
          <div className="card stack tight">
            <span className="muted small">Working on</span>
            <span className="focus-name">{focus ?? "Whatever you bring!"}</span>
          </div>
          <div className="card stack">
            <h3>Today</h3>
            {stars > 0 && (
              <span className="stars" aria-label={`${stars} skill${stars === 1 ? "" : "s"} mastered`}>
                {"⭐".repeat(stars)}
              </span>
            )}
            {progress.length > 0 ? <TodayList progress={progress} /> : <p className="muted small">Your progress will show up here as you go.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}

function TodayList({ progress }: { progress: SkillProgress[] }) {
  return (
    <ul className="today">
      {progress.map((item) => {
        const step = stepFor(item.p);
        return (
          <li key={item.skillId}>
            <strong>{item.name}</strong>
            <div className={`pips${step === 5 ? " full" : ""}`} role="img" aria-label={`${STEP_LABELS[step - 1]}: step ${step} of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={n <= step ? "on" : ""} />
              ))}
            </div>
            <span className="muted small">{STEP_LABELS[step - 1]}</span>
          </li>
        );
      })}
    </ul>
  );
}
