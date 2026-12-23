import { describe, it, expect, vi } from "vitest";
import { resolveGitHubIdentity } from "./identity";
import { githubIdFromAvatar, type GitHubUserData } from "./github";

const user = (id: number, login: string): GitHubUserData => ({ id, login, name: null, avatar_url: "", bio: null, public_repos: 0 });
const avatar = (id: number) => `https://avatars.githubusercontent.com/u/${id}?v=4`;

describe("githubIdFromAvatar", () => {
  it("reads the account id from GitHub avatar URLs only", () => {
    expect(githubIdFromAvatar(avatar(186046580))).toBe(186046580);
    expect(githubIdFromAvatar("https://github.com/someone.png")).toBeNull();
    expect(githubIdFromAvatar(null)).toBeNull();
  });
});

describe("resolveGitHubIdentity", () => {
  it("keeps the student when the username still belongs to the same account", async () => {
    const fetchById = vi.fn();
    const r = await resolveGitHubIdentity({ username: "asha", githubId: 7, avatarUrl: null }, user(7, "asha"), fetchById);
    expect(r.kind).toBe("same");
    expect(fetchById).not.toHaveBeenCalled();
  });

  it("trusts the username when no account id is known yet", async () => {
    const r = await resolveGitHubIdentity({ username: "asha", githubId: null, avatarUrl: null }, user(9, "asha"), vi.fn());
    expect(r).toMatchObject({ kind: "same", user: { id: 9 } });
  });

  it("follows a rename using the stored id", async () => {
    const r = await resolveGitHubIdentity({ username: "old-name", githubId: 7, avatarUrl: null }, null, async () => user(7, "new-name"));
    expect(r).toMatchObject({ kind: "renamed", from: "old-name", to: "new-name" });
  });

  it("follows a rename using the id in the saved avatar URL", async () => {
    const fetchById = vi.fn(async () => user(186046580, "thisharshit"));
    const r = await resolveGitHubIdentity({ username: "Harshu-vijay", githubId: null, avatarUrl: avatar(186046580) }, null, fetchById);
    expect(fetchById).toHaveBeenCalledWith(186046580);
    expect(r).toMatchObject({ kind: "renamed", to: "thisharshit" });
  });

  it("follows the original account when someone else took the old username", async () => {
    const r = await resolveGitHubIdentity({ username: "taken", githubId: 7, avatarUrl: null }, user(99, "taken"), async () => user(7, "moved"));
    expect(r).toMatchObject({ kind: "renamed", user: { id: 7 }, to: "moved" });
  });

  it("explains when the username was taken over and the original account is gone", async () => {
    const r = await resolveGitHubIdentity({ username: "taken", githubId: 7, avatarUrl: null }, user(99, "taken"), async () => null);
    expect(r.kind).toBe("missing");
    expect(r.kind === "missing" && r.reason).toMatch(/different GitHub account/);
  });

  it("reports deleted accounts and accounts with nothing to follow", async () => {
    const deleted = await resolveGitHubIdentity({ username: "gone", githubId: 7, avatarUrl: null }, null, async () => null);
    expect(deleted).toMatchObject({ kind: "missing", reason: "GitHub account was deleted" });
    const unknown = await resolveGitHubIdentity({ username: "gone", githubId: null, avatarUrl: "https://github.com/gone.png" }, null, vi.fn());
    expect(unknown.kind === "missing" && unknown.reason).toMatch(/no account id/);
  });

  it("treats a case-only difference as the same account", async () => {
    const r = await resolveGitHubIdentity({ username: "Asha", githubId: 7, avatarUrl: null }, null, async () => user(7, "asha"));
    expect(r.kind).toBe("same");
  });
});
