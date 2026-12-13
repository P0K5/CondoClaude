// Throwaway file to prove the #288 no-restricted-imports rule fires in CI.
// Deleted in the follow-up revert commit.
import Link from "next/link";

export function ThrowawayLintViolation() {
  return <Link href="/">throwaway</Link>;
}
