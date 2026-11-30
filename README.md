# Learnova

[![CI](https://github.com/PreetamReddy26/Learnova/actions/workflows/ci.yml/badge.svg)](https://github.com/PreetamReddy26/Learnova/actions/workflows/ci.yml)

An AI-assisted study platform for K-12 students in India, aligned to CBSE, ICSE,
ISC, Cambridge and the Telangana State Board. Students get a curriculum-aware
tutor, practice quizzes, a study planner and progress reports; parents and
teachers get read-only views of the students they are linked to.

## How this was built

The product idea and direction are the repository owner's. The code, tests and
documents were written by an AI coding agent (Claude Code) under that direction: the
owner set requirements, made the main product choices, tested builds and reported
problems.

## Features

| Role        | What they can do                                                                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Student** | Chat with an AI tutor tuned to their board, grade and learning style · generate multiple-choice or written practice quizzes · study planner and goals · XP, streaks and achievements · score trends by subject · Career Compass (Grade 11-12) |
| **Parent**  | Link a child with a single-use invite code · see their quizzes, scores and study activity (read-only)                                                                                                                                         |
| **Teacher** | Create classes with a join code · see class results · set assignments (students cannot see them yet)                                                                                                                                          |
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
server.** Access rules, admin status, invite codes and quiz marking are enforced in Postgres.
That protection is not complete yet: see [Known limitations](#known-limitations). See
[docs/engineering-decisions.md](docs/engineering-decisions.md) for the reasoning,
alternatives and trade-offs behind each decision.

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Base UI) ·
Supabase (Postgres, Auth, RLS) · Zod 4 · Gemini via the OpenAI SDK ·
Vitest · Playwright · axe-core · GitHub Actions

## Run it

```bash
npm install
cp .env.example .env.local     # first time only; add your Supabase URL, publishable key, Gemini key
npm run dev                    # http://localhost:3000
```

Database schema lives in [`supabase/migrations`](supabase/migrations) (see
[supabase/README.md](supabase/README.md)). Full setup, deployment and CI
secrets: [docs/setup-guide.md](docs/setup-guide.md).

## Testing

| Command                              | What it runs                                                                                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                           | 69 unit tests (scoring, gamification, AI-response parsing, validation)                                                                                                                                   |
| `npm run test:smoke`                 | the critical end-to-end checks, about 30 seconds                                                                                                                                                         |
| `npm run test:e2e`                   | the full Playwright run: 77 tests on desktop plus 12 repeated on a phone viewport. UI journeys, role access, accessibility (axe), plus API-level security tests against a real isolated Supabase project |
| `npm run evals`                      | 25 checks of AI output quality against the real model (answer-key correctness, grading, prompt-injection resistance)                                                                                     |
| `npm run lint` · `npm run typecheck` | static checks                                                                                                                                                                                            |

How the tests avoid the real AI (a local fake model server), why they use a
separate database, and how each fixed security hole was proven with a failing test are explained in the decisions doc.

## Security notes

- Row Level Security on every table; the anonymous role can read only the public subject catalogue.
- Column privileges and `SECURITY DEFINER` functions stop a student from reading the answer key of an app-generated quiz before submitting, or inserting attempts and XP rows directly. They do **not** make scores or XP trustworthy (see below).
- Users cannot change `role`, `is_admin` or invite codes on their own profile.
- Invite and class codes come from a CSPRNG and wrong guesses are rate limited (5 per 15 minutes). Parent invite codes expire and are single-use; class codes do not expire.
- AI calls are rate limited per user inside the database; model output is schema-validated; the tutor prompt is hardened against injection.

## Known limitations

Not yet fixed. Close the permission gaps before any real students use the app.
Causes and likely fixes are in the [decisions doc](docs/engineering-decisions.md#17-known-open-gaps).

**Permission gaps** (found 30 November 2026)

- A student can write their own quiz and answer key, score full marks on it and earn XP.
- A student can delete a quiz, which removes its result from parent and teacher reports.
- Assignments can be added to a class the writer does not own.
- Any account can create a class, and the teacher role is not verified.
- XP can be inflated with self-made study tasks.
- Written-answer scores come from the AI in the app server, so a student could submit their own grade.

**Product gaps**

- Students cannot see assignments yet.
- The tutor and quizzes are guided by instructions only; no syllabus material is retrieved.
- Several forms rely on database rules rather than schema validation.
- The phone number given at sign-up is not saved to the profile.

## Roadmap

Closing the permission gaps · Edge-Function grading for written answers · error monitoring (Sentry) ·
classroom analytics · parent notifications.
