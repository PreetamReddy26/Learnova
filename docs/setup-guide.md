# Setup guide: the steps only you can do

Everything that could be automated is done. These steps need your accounts or
your judgement. Do them in this order; each takes a few minutes.

## 1. Run it locally

```bash
npm install
cp .env.example .env.local       # fill in the Supabase URL + publishable key + Gemini key
npm run dev
```

The Supabase values are in **Project Settings → API** for your real project
(`vritrbnqzkarcmgohbyh`). The Gemini key comes from Google AI Studio.

## 2. Run the tests locally

```bash
cp .env.test.example .env.test.local   # already filled in on this machine
npm run seed:test                      # creates the 4 known test accounts (safe to re-run)
npm test                               # 69 unit tests, instant
npx playwright install chromium        # first time only
npm run test:e2e                       # full browser + database suite (~3 min)
npm run test:smoke                     # the 12 critical checks only (~30 s)
```

`npm run evals` runs the AI quality checks against real Gemini (needs
`GEMINI_API_KEY` in `.env.local`).

The test project is **learnova-test** (Supabase). It is a separate project from
production. The runner refuses to start if the URL is the production one.

## 3. Add the GitHub secrets (so CI can run the browser tests)

GitHub → repository **Settings → Secrets and variables → Actions → New repository secret**:

| Name                           | Value                                                          |
| ------------------------------ | -------------------------------------------------------------- |
| `E2E_SUPABASE_URL`             | the `E2E_SUPABASE_URL` line from `.env.test.local`             |
| `E2E_SUPABASE_PUBLISHABLE_KEY` | the `E2E_SUPABASE_PUBLISHABLE_KEY` line from `.env.test.local` |
| `GEMINI_API_KEY`               | your Gemini key (only the nightly AI evals use it)             |

Never put these in a file that is committed. Without them CI still runs lint,
types, unit tests and the build; the browser job prints a warning and skips.

## 4. Protect `main`

**Settings → Branches → Add branch ruleset** for `main`:

- Require a pull request before merging.
- Require status checks to pass: select **Lint, types, unit tests, build** and **End-to-end tests**.
- Block force pushes.

(The status checks only appear in the list after the workflow has run once.)

## 5. Deploy to Vercel

1. vercel.com → **Add New → Project** → import `PreetamReddy26/Learnova`.
2. Add environment variables (Production and Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `GEMINI_API_KEY`
3. Deploy. Check `https://<your-app>.vercel.app/api/health`: it should return `{"status":"ok","db":"up",...}`.
4. In Supabase (production project) → **Authentication → URL Configuration**:
   - **Site URL**: your Vercel URL.
   - **Redirect URLs**: add `https://<your-app>.vercel.app/update-password` (password reset links go there).
5. Leave **Confirm email ON** for the production project. It is OFF only in the
   test project, where the tests create throwaway users.

Deploy only code from this branch (or `main` after merging it). The production
database already has the security migrations, and older code that reads quiz
answers directly can no longer do so.

## 6. Optional security setting

Supabase production → **Authentication → Providers → Email → Leaked password
protection**. It needs the Pro plan; skip if you are on Free.

## 7. Resume and demo (do not claim more than is true)

Safe, defensible resume bullets (each is backed by something in the repo):

- Hardened a Next.js + Supabase app after a self-audit: found and fixed privilege escalation (`is_admin`), answer-key exposure and score forgery by moving trusted writes into Postgres `SECURITY DEFINER` functions and column-level privileges.
- Built an automated test suite: 69 unit tests, 77 Playwright API/end-to-end tests (desktop and mobile viewport), axe accessibility checks and AI output evals, run in GitHub Actions against an isolated Supabase project.
- Made AI features reliable: schema-validated model output, timeouts and retries, DB-backed rate limiting, prompt-injection hardening, and a fake-model test server for deterministic failure testing.

Record a 2-minute screen capture: sign up as a student → generate a quiz →
answer → results → ask the tutor a question → show the parent linking with an
invite code. Add it to the README once it exists.

## 8. Rehearsal (the day before)

Be ready to explain, in your own words, each of these (full reasoning is in
[engineering-decisions.md](engineering-decisions.md), section 7):

1. Why the database, not the server, is the security boundary.
2. The `is_admin` bug: how it happened and how the test proves the fix.
3. Trigger vs RLS `with check`, and `current_user` vs `auth.role()`.
4. Why there is no service-role key, and the written-grading residual risk.
5. How you test code that calls an AI model.
6. Why the e2e suite runs against a separate database with one worker.

Open the app, run `npm run test:smoke`, and have the CI page open on the green run.
