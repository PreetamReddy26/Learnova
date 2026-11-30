# Setup guide

Running, testing and deploying Learnova. Steps 3 to 6 need access to the owner's
accounts.

## 1. Run it locally

```bash
npm install
cp .env.example .env.local       # first time only (overwrites the file): fill in the Supabase URL + publishable key + Gemini key
npm run dev
```

The Supabase values are in **Project Settings → API** for your real project
(`vritrbnqzkarcmgohbyh`). The Gemini key comes from Google AI Studio.

## 2. Run the tests locally

```bash
cp .env.test.example .env.test.local   # first time only (overwrites the file): use a TEST project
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
types, unit tests and the build; the browser job prints a warning and skips. The nightly
browser job fails without them.

## 4. Protect `main`

**Settings → Branches → Add branch ruleset** for `main`:

- Require a pull request before merging.
- Require status checks to pass: select **Lint, types, unit tests, build** and **End-to-end tests (smoke)**.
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
5. Turn **Confirm email ON** for the production project, and check it: it may have
   been switched off during development. It should be off only in the test project,
   where the tests create throwaway users.
6. Before inviting real users, close the
   [known gaps](engineering-decisions.md#17-known-open-gaps).

Deploy only code from this branch (or `main` after merging it). The production
database already has the security migrations, and older code that reads quiz
answers directly can no longer do so.

## 6. Optional security setting

Supabase production → **Authentication → Providers → Email → Leaked password
protection**. It needs the Pro plan; skip if you are on Free.
