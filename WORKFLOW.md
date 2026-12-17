# Workflow

Every code change follows these six steps in order. Never edit directly on `main`.

1. **Isolate:** Create a worktree from `main` via `node scripts/wt-start.mjs <branch>`.
   - Verify: `git branch --show-current` matches `<branch>` inside `../worktrees/`.

2. **Implement:** Build the scoped change with TDD; update the owning doc in `docs/business/` or `docs/BACKLOG.md` if behavior changes.
   - Verify: `git diff --stat` covers only the intended scope and its owning doc.

3. **Verify locally:** Run `pnpm check:fast` and targeted `pnpm exec vitest run <files>` (plus `pnpm test:e2e <spec>` for UI changes).
   - Verify: all checks exit 0 with zero skipped tests or weakened assertions.

4. **High-risk review gate:** For changes touching money/cash/inventory/voucher logic, test assertions, or >300 LOC, run a fresh-subagent review across 5 lenses (_boundary inputs, security, backwards compatibility, test validity, concurrency_).
   - Verify: all P1/P2 findings are fixed and local checks still pass.

5. **PR & GitHub Auto-Merge:** Bundle cohesive changes into one PR (`gh pr create --draft --base main` while WIP; `gh pr ready` once local checks pass), then enable GitHub built-in auto-merge (`gh pr merge <num> --auto --squash`; or `pnpm pr:merge <num>` for manual merge). Do not poll CI — GitHub Actions (`check.yml`) gates merge and Cloudflare auto-deploys `main`.
   - Verify: `gh pr view <num> --json autoMergeRequest,isDraft` shows ready + auto-merge enabled.

6. **Cleanup:** After merge, remove the worktree with `node scripts/wt-start.mjs --cleanup <branch>`.
   - Verify: `git worktree list` no longer shows the branch worktree.
