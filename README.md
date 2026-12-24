# Juniper

An AI math tutor for kindergarten to grade 8 that adapts to each child on every answer, with a dashboard for parents.

"Juniper" and the tutor's name "Juni" are placeholders. Change them in `src/lib/config.ts`.

## What it does

- **One-to-one tutoring.** A child picks practice, homework help (typed or from a photo), or a free question. The tutor asks one question at a time, gives hints in steps and does not hand over answers.
- **Adapts on every answer.** Each answer updates a per-child model of 83 math skills. Two misses in a row and the tutor steps back to the prerequisite skill. A streak and the questions get harder, then move to the next skill.
- **Remembers.** What a child mastered, their misconceptions and which explanations worked carry into the next session. Skills not practised for a while come back for review.
- **Parent dashboard.** Where the child is in each strand of math, a short report after every session with one thing to try at home, and notes the tutor leaves when a parent should know something.
- **Cost cap.** Every model call is priced and counted against a monthly budget per family, so a flat subscription price can hold.

## Run it

Requires Node 22 or newer.

```bash
npm install
```

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

```bash
npm run dev
```

Open http://localhost:3000, create a parent account, add a learner and start a session.

**Demo mode.** With no Claude credentials the app still runs: a scripted stand-in asks arithmetic questions so you can see the adaptive engine, progress tracking and dashboard work. It is labelled on screen and it is not a tutor.

### On GitHub Pages

GitHub Pages serves files only, so it cannot run the server, the database or keep an API key secret. `npm run build:pages` therefore builds a second, browser-only version of the same app into `out/`:

- There are no accounts. Learners, sessions and progress live in that browser (SQLite compiled to WebAssembly, saved in IndexedDB). They do not sync between devices, and clearing the browser's site data erases them.
- It starts in demo mode. To switch on the real tutor, a parent pastes a Claude API key on the parent page. The key is stored in that browser and the page calls the Claude API directly with it. Anyone who uses that browser can spend on the key, so give it a spend limit in the Claude Console.
- There is no parent password: the parent page is open to whoever holds the device.

`.github/workflows/pages.yml` builds and publishes it on every push to the default branch. Switch Pages on once under the repository's **Settings > Pages > Build and deployment > Source: GitHub Actions**. The site then appears at `https://<owner>.github.io/<repository>/`.

To try the static build locally:

```bash
PAGES_BASE_PATH= npm run build:pages
```

```bash
python3 -m http.server --directory out 3000
```

This version suits one family trying it out. For many families on one subscription, run the hosted app, which keeps the key and the budget on the server.

### Settings

For the hosted app, copy `.env.example` to `.env.local`. All settings are optional.

| Variable | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Claude API key. Not needed after `ant auth login`. |
| `TUTOR_MODEL` | `claude-opus-5-6` | Model that tutors. |
| `TUTOR_EFFORT` | `low` | Thinking effort for a tutoring turn. |
| `MONTHLY_BUDGET_USD` | `10` | Most a family may cost in model usage per calendar month. |
| `DATABASE_PATH` | `./data/tutor.db` | SQLite file. |
| `TUTOR_DEMO` | unset | `1` forces the scripted demo tutor. |

Claude Opus 5.6 needs an organization with 30-day data retention. Under zero data retention, set `TUTOR_MODEL=claude-opus-5-5`.

### Checks

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

## How adaptation works

1. **Skill graph** (`src/lib/curriculum`). 83 skills in 7 strands, each with a grade and prerequisites.
2. **Learner model** (`src/lib/learner`). For each skill the app keeps a probability that the child knows it, updated by Bayesian knowledge tracing. Skills below the child's grade start as "expected", skills at grade as unknown. Mastery of a skill raises belief in its prerequisites, and a miss lowers belief in prerequisites that were never checked. Knowledge decays toward a resting point with a 60-day half-life, which is what brings skills back for review.
3. **The tutor reports evidence.** After each answer the model calls `log_evidence` with the skill, the outcome (explained, correct, correct with help, incorrect, incorrect after help) and any misconception. The app updates the learner model and returns a recommendation: continue, raise difficulty, step back, reteach or advance. The tutor's next question follows it.
4. **Other tools.** `calculate` is an exact rational-number calculator so the tutor never does arithmetic in its head. `remember_about_learner` saves what works for this child. `flag_for_parent` leaves a note on the dashboard.

The tutor's instructions are in `src/lib/tutor/prompt.ts`, the turn loop in `src/lib/tutor/turn.ts`.

## Layout

```
src/app            pages and API routes (Next.js App Router); *.static.tsx are the browser-only pages
src/components     tutoring room, forms, parent actions
src/lib/curriculum skill graph
src/lib/learner    knowledge tracing, recommendations
src/lib/math       exact calculator
src/lib/tutor      prompt, tools, Claude client, turn loop, pricing, demo stand-in
src/lib/platform   what differs between server and browser: database, credentials, Claude client
src/lib/browser    the API routes' logic, run inside the page for the static build
src/lib            database schema, queries, accounts, HTTP helpers, view models
tests              engine and tutor loop tests
```

Conversations are stored as the raw API messages and replayed unchanged, so prompt caching holds across a session. The system prompt is cached in two parts: the instructions and skill catalog shared by every family, and the child's learner snapshot, fixed for the sitting.

## Children's safety and privacy

- Parents create the account and every child profile. A child's space is opened from the family screen, and that locks the parent pages until the password is entered again.
- The tutor is instructed to keep to learning, not to ask for personal details, and to leave a note for the parent when something needs an adult.
- Each family can delete a child's record or the whole account, which removes all of its data.

## Not built yet

- **Payments.** There is no billing. The landing page states a price, but nothing charges it.
- **Verified parental consent.** Services for children under 13 need it in the US (COPPA) and in many other places. Sign-up here is an email and a password.
- **Review of the safety policy.** The rules for what the tutor does when a child says something worrying are in `src/lib/tutor/prompt.ts`. Have someone qualified in child safeguarding review them before real children use this.
- **Subjects beyond math.** The tutor will answer other questions, but only math has a skill graph and progress tracking.
- **Running on more than one server.** SQLite needs one persistent disk, and the rate limiter and the one-turn-at-a-time lock live in process memory.
- Email reports, dark mode.
