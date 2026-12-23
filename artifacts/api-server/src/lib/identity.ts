import { githubIdFromAvatar, type GitHubUserData } from "./github";

export interface StoredIdentity {
  username: string;
  githubId: number | null;
  avatarUrl: string | null;
}

export type IdentityResult =
  /** The username still belongs to the same account (or there is no id to compare). */
  | { kind: "same"; user: GitHubUserData }
  /** The account now has a different username. */
  | { kind: "renamed"; user: GitHubUserData; from: string; to: string }
  /** Nothing usable found; `reason` is shown in sync results. */
  | { kind: "missing"; reason: string };

/**
 * Work out which GitHub account a stored student is, using GitHub's
 * permanent account id (stored, or read from their saved avatar URL):
 *  - username found and same id            → same
 *  - username gone, id resolves            → renamed
 *  - username now owned by another account → follow the id (renamed), or
 *    report it if the original account was deleted
 */
export async function resolveGitHubIdentity(
  stored: StoredIdentity,
  byName: GitHubUserData | null,
  fetchById: (id: number) => Promise<GitHubUserData | null>,
): Promise<IdentityResult> {
  const knownId = stored.githubId ?? githubIdFromAvatar(stored.avatarUrl);

  if (byName && (knownId === null || byName.id === knownId)) return { kind: "same", user: byName };

  if (knownId === null) {
    return { kind: "missing", reason: "GitHub user not found: renamed or deleted, and no account id is on record to follow it" };
  }

  const byId = await fetchById(knownId);
  if (byId && byId.login.toLowerCase() !== stored.username.toLowerCase()) {
    return { kind: "renamed", user: byId, from: stored.username, to: byId.login };
  }
  if (byId) return { kind: "same", user: byId };

  return {
    kind: "missing",
    reason: byName
      ? `@${stored.username} now belongs to a different GitHub account and the original account was deleted`
      : "GitHub account was deleted",
  };
}
