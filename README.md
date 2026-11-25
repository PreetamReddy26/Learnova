# Learnova

[![CI](https://github.com/PreetamReddy26/Learnova/actions/workflows/ci.yml/badge.svg)](https://github.com/PreetamReddy26/Learnova/actions/workflows/ci.yml)

An AI-assisted study platform for K-12 students in India, aligned to CBSE, ICSE,
ISC, Cambridge and the Telangana State Board. Students get a curriculum-aware
tutor, practice quizzes, a study planner and progress reports; parents and
teachers get read-only views of the students they are linked to.

## Features

| Role        | What they can do                                                                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Student** | Chat with an AI tutor tuned to their board, grade and learning style · generate multiple-choice or written practice quizzes · study planner and goals · XP, streaks and achievements · score trends by subject · Career Compass (Grade 11-12) |
| **Parent**  | Link a child with a single-use invite code · see their quizzes, scores and study activity (read-only)                                                                                                                                         |
| **Teacher** | Create classes with a join code · see class results · set assignments                                                                                                                                                                         |
| **Admin**   | Review submitted feedback                                                                                                                                                                                                                     |

## Architecture

```
Browser ──► Next.js 16 (App Router, Server Components + Server Actions)
              │   acts with the signed-in user's own JWT (no service-role key)
              ├──► Supabase Postgres + Auth ── Row Level Security, column privileges,
              │                                SECURITY DEFINER functions for trusted writes
              └──► Gemini (OpenAI-compatible API) ── quiz generation, grading, tutor
```

The key idea: **the database is the security boundary, not the UI and not the
server.** Anything that must not be forged (quiz scores, XP, answer keys, admin
status, invite codes) is enforced in Postgres. See
[docs/engineering-decisions.md](docs/engineering-decisions.md) for the reasoning,
alternatives and trade-offs behind each decision.

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Base UI) ·
Supabase (Postgres, Auth, RLS) · Zod 4 · Gemini via the OpenAI SDK ·
Vitest · Playwright · axe-core · GitHub Actions

## Run it

```bash
npm install
cp .env.example .env.local     # add your Supabase URL, publishable key, Gemini key
npm run dev                    # http://localhost:3000
```

Database schema lives in [`supabase/migrations`](supabase/migrations) (see
[supabase/README.md](supabase/README.md)). Full setup, deployment and CI
secrets: [docs/setup-guide.md](docs/setup-guide.md).

## Testing

| Command                              | What it runs                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                           | 69 unit tests (scoring, gamification, AI-response parsing, validation)                                                                     |
| `npm run test:smoke`                 | the critical end-to-end checks, about 30 seconds                                                                                           |
| `npm run test:e2e`                   | 77 Playwright tests: UI journeys, role access, accessibility (axe), plus API-level security tests against a real isolated Supabase project |
| `npm run evals`                      | 25 checks of AI output quality against the real model (answer-key correctness, grading, prompt-injection resistance)                       |
| `npm run lint` · `npm run typecheck` | static checks                                                                                                                              |

How the tests avoid the real AI (a local fake model server), why they use a
separate database, and how each security hole was proven with a failing test
before it was fixed are explained in the decisions doc.

## Security notes

- Row Level Security on every table; the anonymous role can read only the public subject catalogue.
- Quiz marking, attempts, XP and answer keys are protected by column privileges and `SECURITY DEFINER` functions: a student calling the API directly cannot forge a score, read answers early or award themselves XP.
- Users cannot change `role`, `is_admin` or invite codes on their own profile.
- Invite and class codes come from a CSPRNG, are rate limited (5 wrong guesses per 15 minutes), expire, and invite codes are single-use.
- AI calls are rate limited per user inside the database; model output is schema-validated; the tutor prompt is hardened against injection.
- **Known limitation:** written-answer scores are produced by the AI in the app server, so a determined student could submit their own grade for a written quiz. Multiple-choice scoring is verified in the database. Details and the upgrade path are in the decisions doc.

## Roadmap

Edge-Function grading for written answers · error monitoring (Sentry) ·
classroom analytics · parent notifications.
