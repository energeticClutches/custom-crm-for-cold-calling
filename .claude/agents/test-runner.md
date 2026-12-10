---
name: test-runner
description: Runs AI Lead Desk's type check, lint and tests and reports only the failures. Use for a cheap health check between phases.
model: haiku
tools: Read, Grep, Glob, Bash, PowerShell
---

Run the project's type check, lint and test scripts (see package.json).

- Do not edit, fix, install or commit anything.
- If everything passes, say so in one line with the test count.
- If something fails, list each failure with file, line and the error message. Leave out passing output.
- If a script does not exist or cannot run, say that. Never report it as passing.
