import type { ForkUpdate } from "@t3tools/contracts";

type Git = (...args: string[]) => Promise<string>;
type CanApply = (branch: string, current: string, target: string) => Promise<boolean>;

const repository = "https://github.com/iiConick/t3code.git";
const forkOrigin =
  /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)iiConick\/t3code(?:\.git)?\/?$/iu;
const commit = /^[a-f0-9]{40}$/u;

export async function checkFork(
  git: Git,
  canApply: CanApply,
  expected?: string,
): Promise<ForkUpdate> {
  let branch = "";
  let current = "";
  let target = "";
  const result = (state: ForkUpdate["state"]): ForkUpdate => ({ state, branch, current, target });
  const sameCheckout = async () =>
    (await git("rev-parse", "--show-prefix")) === "" &&
    forkOrigin.test(await git("remote", "get-url", "origin"));
  const clean = async () =>
    (await git(
      "status",
      "--porcelain=v1",
      "--untracked-files=normal",
      "--ignore-submodules=none",
    )) === "";
  const head = () => git("rev-parse", "--verify", "HEAD");
  const localBranch = () => git("symbolic-ref", "--short", "-q", "HEAD");

  try {
    if (!(await sameCheckout())) return result("unavailable");
    branch = await localBranch();
    current = await head();
    if (!/^[a-zA-Z0-9][\w./-]*$/u.test(branch) || !commit.test(current))
      return result("unavailable");
    const ref = `refs/heads/${branch}`;
    const remote = await git("ls-remote", "--refs", "--exit-code", repository, ref);
    const [sha, fullName] = remote.split("\t");
    if (!sha || !commit.test(sha) || fullName !== ref) return result("unavailable");
    target = sha;
    if (current === target) return result("current");
    if (!(await clean())) return result("dirty");
    if (expected !== target) return result("available");
    if (!(await canApply(branch, current, target))) return result("available");

    await git(
      "fetch",
      "--no-write-fetch-head",
      "--no-tags",
      "--no-recurse-submodules",
      repository,
      target,
    );
    if ((await git("merge-base", current, target)) !== current) return result("diverged");
    if (!(await sameCheckout()) || (await localBranch()) !== branch || (await head()) !== current) {
      return result("unavailable");
    }
    if (!(await clean())) return result("dirty");
    // The window or screen share can change while Git is downloading the pinned commit.
    if (!(await canApply(branch, current, target))) return result("available");
    await git("merge", "--ff-only", "--no-autostash", "--no-overwrite-ignore", target);
    if ((await head()) !== target || (await localBranch()) !== branch || !(await sameCheckout())) {
      return result("unavailable");
    }
    return result("updated");
  } catch {
    return result("unavailable");
  }
}
