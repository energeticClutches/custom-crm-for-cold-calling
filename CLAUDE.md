# AI Lead Desk

Offline Windows desktop CRM for cold calling.

## Every new session
1. Read `docs/SESSION_LOG.md` before doing anything else.
2. Compare it with `git status` and `git log`: a session may have been cut off mid-step.
3. Continue from "Where we are". Do not rebuild finished work.

## While working
- Log each step in `docs/SESSION_LOG.md`: agent started, agent finished and its result, user decisions, commits, problems.
- Update "Where we are" and the checklist at the same time.
- Write the entry as soon as the step happens, not at the end of the session, because usage can run out at any moment.
- Builder and tester agents add their own log lines as they finish each part.

## Protect the user's files (all agents)
- Never open, read or print files outside this project and your own temporary folder.
- In app tests, import and export only synthetic files in a temporary folder. Replace the file dialogs in automated runs; do not drive the real Windows dialogs, which show the user's own files.
- Launch the app only with `AI_LEAD_DESK_DATA_DIR` set to a temporary folder, and make scripts fail if it is not set.

## Rules from the user
- When you change the app itself, commit and push it to GitHub (asked 2026-12-11). Do not push anything else unless asked.
- Every lead sheet has these columns, and must import without manual matching: First Name, Last Name, Title, Company Name, Email, Mobile Phone, Person Linkedin Url, Website, Remarks. The user's real sheets hold personal data: never commit them or quote their rows.
- Build by the plan in `docs/ARCHITECTURE.md` using the agents in `.claude/agents/`, one at a time. Ask only about major decisions that change the project.
- When their permission is needed, send a phone notification.
- No paid services and no AI features in version 1.0.
