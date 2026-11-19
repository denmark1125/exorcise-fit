---
inclusion: always
---

# Competition rules (Kiroween 2026)

Key points from the Kiroween 2026 rules, as summarised by the product owner.
Before submitting, check them against the official rules page; if they differ, the official page wins.

## Rules that affect how we work
- **Build in Kiro.** Development happens in Kiro. Use Kiro features for real work (specs, steering, hooks, MCP) and record how they helped in `docs/kiro-journal.md`.
- **Keep `/.kiro` in the repository.** The `/.kiro` directory stays at the repository root and is committed. Never add `.kiro` or any path inside it to `.gitignore`.
- **Public GitHub repository with an OSI-approved open source license.** The license file is in the repository root and the license is shown in the repository's About section.
- **No copyrighted music in any material.** This covers the app, the demo video, and screenshots. Use only our own recordings, CC0 sounds, or sources whose license allows commercial use and open-source redistribution. Record every audio file and its source (see `ux.md`).
- **Submission materials in English.** README, write-up, video narration or subtitles, and code comments are in English.

## Kiro journal
- After every completed batch of tasks, add one entry to `docs/kiro-journal.md` with two parts:
  - **My decisions** — what the product owner decided: the direction they set, what their hands-on tests found, what they rejected.
  - **What Kiro did** — what Kiro built, checked or caught.
- Keep it short and concrete (facts, numbers, file names). No promotional wording. Write it in English, and be honest about mistakes.

## Working rules (aim: win, without drowning in documents)
- Spec-driven: every task names the requirement numbers it covers.
- Key rules get fast-check property tests; important guards get a mutation check proving the test fails when the guard is removed.
- The agent hooks in `.kiro/hooks/` must actually fire during work, so edit app files with Kiro's file tools rather than shell redirection.
- Every batch passes `npm test` and `npx vite build --mode development` before it is committed.
- `tasks.md` entries list only: what to do, which requirements, how to verify. Do not copy the design into tasks.
- Do not rewrite `requirements.md` or `design.md` at length unless the owner asks. When a small contradiction turns up, note it in the task, fix it while working, then add one line to the spec.

## Git rules
- Commit with the system's default git identity. Never override it: no `git -c user.name=...`, no `git -c user.email=...`, no `--author`, and no edits to git config.
- If no default identity is set, stop and ask the product owner. Do not invent one.
- Never run `git checkout -- <file>`, `git restore`, `git reset --hard`, `git stash` or `git clean` on files that may hold uncommitted work. In this project a parallel `git checkout -- main.js` once silently discarded finished work.

## Before every commit
- `npm test` and `npx vite build --mode development` both pass.
- `.gitignore` does not exclude `.kiro`.
- No secrets or API keys are in the diff. MCP keys stay in the user-level config (`~/.kiro/settings/mcp.json`), never in the repository.
