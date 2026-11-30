# Database

Learnova runs on Supabase (Postgres, Auth, Row-Level Security). `migrations/` holds
every schema change in the order it was applied to the live project, exported
from `supabase_migrations.schema_migrations`.

## Layout

| Migration                                                        | What it adds                                                                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `learnova_foundation_schema`                                     | `profiles`, `curricula`, `subjects`, signup trigger, own-profile RLS                                                                                                           |
| `lock_profile_role_from_self_update`                             | trigger so users cannot promote their own role                                                                                                                                 |
| `learnova_student_core_loop`                                     | conversations, messages, quizzes, questions, attempts                                                                                                                          |
| `learnova_planner_gamification`                                  | study plan, goals, append-only XP ledger                                                                                                                                       |
| `learnova_parent_teacher_dashboards`                             | parent-child links, classes, assignments, invite-code RPCs, parent/teacher read policies                                                                                       |
| `fix_ambiguous_column_refs_in_link_functions_v2`                 | renames RPC output columns that collided with real columns                                                                                                                     |
| `add_parent_profile_fields`                                      | parent profession / relationship / contact preference                                                                                                                          |
| `add_written_quiz_support`                                       | `quiz_type` and `model_answer` for written-answer quizzes                                                                                                                      |
| `expand_curriculum_specific_subjects`                            | per-board, per-grade subject catalogue                                                                                                                                         |
| `add_admin_flag_and_feedback`                                    | `is_admin` flag and the `feedback` table                                                                                                                                       |
| `admins_can_view_all_profiles` then `fix_admin_policy_recursion` | the first version recursed; the fix uses a `SECURITY DEFINER` helper                                                                                                           |
| `harden_invite_and_class_codes`                                  | CSPRNG 10-char invite codes that expire and rotate, `code_attempts` rate limiter, role checks on linking/joining                                                               |
| `lock_privileged_profile_columns`                                | trigger that stops users changing `role`, `is_admin`, `invite_code` on themselves (replaces `prevent_role_change`)                                                             |
| `server_side_quiz_integrity`                                     | answer keys hidden by column privileges; `submit_mcq_attempt`, `begin/finalize_written_attempt`, `get_quiz_review`, `complete_plan_item`; direct writes to attempts/XP revoked |
| `ai_quota_and_indexes`                                           | `ai_usage` + `consume_ai_quota` (per-user hourly caps), feedback length constraint, 22 indexes                                                                                 |
| `admin_policies_authenticated_only`                              | admin policies and `is_admin_user()` no longer reachable by anonymous visitors                                                                                                 |

## Access model

- Every table has RLS enabled. The anonymous role can read only `curricula` and `subjects`.
- Cross-user reads (parent to child, teacher to class students) are explicit
  `select` policies. Known exception to the write rules: the `assignments` policy does
  not check that the class belongs to the writer. This and other open gaps are in
  [engineering-decisions 1.7](../docs/engineering-decisions.md#17-known-open-gaps).
- Linking by invite or class code goes through `SECURITY DEFINER` functions so
  no table needs broad read access to find a code match.

## Notes

- The first sixteen files were exported from the live database, not generated by
  the Supabase CLI. They were replayed in order onto a fresh project (`learnova-test`,
  used by the end-to-end suite) and then the five hardening migrations on top, and
  the full test suite passes against the result. The hardening migrations were
  applied to the production project on 2026-11-25.
- Reasoning for each hardening step: [docs/engineering-decisions.md](../docs/engineering-decisions.md).
- `expand_curriculum_specific_subjects` was rewritten to match rows by name
  instead of the original generated ids so it is reproducible.
