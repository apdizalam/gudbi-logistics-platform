# 13 · Development Phases

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20: roadmap after the business-model update

Phases 02–06 are complete except task 86. New tasks keep the phase they belong to (mobile → 04, web → 05, delivery rules → 06, maps → 07, AI → 08, hosting → 10) and run in Order after the current work, so completed phases are not reopened. No new task starts until the owner approves task 134.

| Order | Task                                                           | Phase | Depends on   |
| ----- | -------------------------------------------------------------- | ----- | ------------ |
| 73    | 93 Company live map (In Review: browser check)                 | 07    | 88, 86       |
| 76.5  | 133 Motion kit (In Review, PR #54)                             | 07    | —            |
| 76.58 | 135 Mapping services and routing provider                      | 07    | 133          |
| 76.6  | 136 Business model migration (backend)                         | 06    | 76, 86       |
| 76.62 | 139 Mobile migration: remove customer creation, new onboarding | 04    | 136, 133     |
| 76.64 | 140 Delivery PIN and recipient confirmation                    | 06    | 136          |
| 76.66 | 16 Proof of delivery                                           | 06    | 140          |
| 76.68 | 141 Incoming deliveries and track by code                      | 04    | 136, 135     |
| 68    | 86 Company dashboard operations (create, assign, reassign)     | 06    | 72, 79       |
| 76.7  | 137 Unified Next.js web app                                    | 05    | 86, 65, 66   |
| 76.72 | 142 Staff permissions and customer management                  | 05    | 137          |
| 76.74 | 143 Live monitoring, ETA, delays, confirmation, proof          | 05    | 137, 93, 135 |
| 76.76 | 144 Reports page with PDF and Excel                            | 05    | 80, 137      |
| 77    | 83 In-app notifications                                        | 08    | 78           |
| 77.2  | 145 Messaging and call driver                                  | 04    | 83           |
| 77.3  | 146 Customer profile and saved addresses                       | 04    | 135          |
| 77.4  | 147 Driver navigation, online/offline, proof                   | 04    | 135, 140, 16 |
| 78    | 84 AI service: provider, evaluation, fallback                  | 08    | 137, 86      |
| 79.5  | 91 AI 01 Smart Address Assistant                               | 08    | 84, 135      |
| 80    | 90 AI 02 Delivery Creation Agent (text)                        | 08    | 84, 91       |
| 81.5  | 148 AI 02 voice and images                                     | 08    | 90           |
| 82    | 94 AI safety suite                                             | 08    | 90, 91, 148  |
| 83–89 | Phase 09 testing and stabilization                             | 09    | —            |
| 90    | 105 Landing and download page (in the unified app)             | 10    | 104, 137     |
| 91.6  | 138 Supabase database                                          | 10    | 104          |
| 92    | 107 Render backend and Vercel web                              | 10    | 138, 105     |
| 92.5  | 149 APK, Firebase App Distribution, demo accounts              | 10    | 107          |

Phase 08 exit criteria change: "AI answers only from tools" becomes "both AI features require human confirmation, never invent coordinates or values, and every flow works with AI off"; "push received on device" becomes "in-app notifications received on device" (FCM stays Backlog).

> Phases run in order. A phase starts only when the previous phase's exit criteria are met. Within a phase, tasks run one at a time in the **Order** shown in GAARSI Tasks, respecting **Dependencies**.

## Task workflow (every task)

1. Understand the requirements and linked docs.
2. Check that all Dependencies are Done.
3. Confirm the acceptance criteria on the task.
4. Implement on the task's branch.
5. Run the tests.
6. Inspect the test output.
7. Fix errors.
8. Review the code (self-review checklist + PR).
9. Verify the functionality manually where relevant.
10. Update documentation.
11. Update Notion: status, Test Evidence (actual commands and results), Completion Date.
12. Commit with a conventional commit message.

**Status rules:** Backlog → Ready (dependencies done) → In Progress → In Review → Testing → Done. A failing test keeps a task in Testing; an external blocker moves it to Blocked with the reason in Test Evidence. Nothing is marked Done without recorded test evidence.

## Branching and commits

- `main`: released, always green. `develop`: integration branch.
- Feature branches from `develop`: `feature/authentication`, `feature/mobile-app`, `feature/company-dashboard`, `feature/super-admin-dashboard`, `feature/delivery-management`, `feature/live-tracking`, `feature/ai-assistant`, `feature/notifications`, `docs/project-documentation`, `test/integration-tests`; more as needed.
- Conventional commits: `feat(auth): ...`, `fix(security): ...`, `test(delivery): ...`, `docs(architecture): ...`, `chore(ci): ...`.
- Commits use your real, verified GitHub identity. No commits are made under any other identity.

## Phases

| Phase                                 | Goal                                    | Exit criteria                                                                                                                                                 |
| ------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **01 Planning & Documentation**       | All planning docs and the task database | 16 docs reviewed and approved by you; tasks ordered with dependencies                                                                                         |
| **02 Project Foundation**             | Repo, monorepo, app skeletons, DB, CI   | Repo exists; local PostgreSQL + PostGIS service runs and migrations apply; health endpoint (with DB check) test passes in CI; Flutter and both web apps build |
| **03 Authentication & Authorization** | Identity, roles, tenant isolation       | Auth tests pass; tenant isolation suite (REST) passes with 2 seeded companies                                                                                 |
| **04 Mobile Application**             | Design system and app shells            | Customer and driver shells with role routing; widget tests pass; Somali/English strings                                                                       |
| **05 Web Dashboards**                 | Company and Super Admin apps            | Both apps with protected navigation and core pages; Playwright smoke tests pass                                                                               |
| **06 Delivery Management**            | End-to-end delivery lifecycle           | State machine 100% transition coverage; assignment rules tested; full lifecycle works across app and dashboard                                                |
| **07 Real-Time Tracking**             | Live GPS                                | Socket authorization tests pass; location appears within 3 s; GPS stops at final status (verified on device)                                                  |
| **08 AI & Notifications**             | Assistant and push                      | AI answers only from tools; fallback tested with AI disabled; push received on device                                                                         |
| **09 Testing & Stabilization**        | Quality gate                            | All test suites green; security checklist complete; no open Critical/High bugs                                                                                |
| **10 Landing Page & Release**         | Public presentation                     | Landing page live (if a free option exists), README with screenshots and demo guide, tagged v1.0.0                                                            |

## Phase detail

### Phase 01 — Planning and Documentation

Project overview · problem statement · proposed solution · PRD · MVP definition · modules and features · technology stack · architecture · user flows · database planning · Notion task setup · **planning review with you**.

### Phase 02 — Project Foundation

GitHub repository · monorepo setup · Flutter initialization · backend initialization · web dashboards initialization · database configuration · environment configuration · CI foundation.

### Phase 03 — Authentication and Authorization

Customer registration/login · driver authentication · company authentication · Super Admin authentication · role-based navigation · backend authorization · multi-company data isolation.

### Phase 04 — Mobile Application

Shared design system · customer dashboard · driver dashboard · delivery forms · profile · delivery history.

### Phase 05 — Web Dashboards

Company Management Dashboard · separate Super Admin Dashboard · role-protected navigation · responsive layouts · tables, forms, reports.

### Phase 06 — Delivery Management

Delivery creation · driver assignment · status lifecycle · delivery history · company operations.

### Phase 07 — Real-Time Tracking

GPS permissions · location updates · Socket.IO · live map · tracking authorization · connection recovery.

### Phase 08 — AI and Notifications

AI delivery assistant · Somali address assistant · push notifications · AI fallback behavior.

### Phase 09 — Testing and Stabilization

Unit · integration · end-to-end · security · tenant isolation · manual device testing · bug fixing.

### Phase 10 — Landing Page and Portfolio Release

Public landing page · README · screenshots · demo documentation · deployment where free options are available · final release.
