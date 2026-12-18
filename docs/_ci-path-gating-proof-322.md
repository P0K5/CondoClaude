# Throwaway file — CI path-gating proof (#322)

This file exists only to prove, with a real PR, that a docs-only change
makes `Build`, `Smoke (next start)`, `Prisma schema drift` (`ci.yml`) and the
`E2E` shards (`e2e.yml`) report a fast no-op success instead of running their
real (expensive) steps.

It is never meant to be merged — the PR demonstrating this is closed without
merging, and this file is deleted with it.
