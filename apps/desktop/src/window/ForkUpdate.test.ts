import { describe, expect, it } from "vite-plus/test";
import { checkFork } from "./ForkUpdate.ts";

const before = "a".repeat(40);
const after = "b".repeat(40);

function fixture() {
  const state = {
    origin: "https://github.com/iiConick/t3code.git",
    branch: "aimax",
    status: "",
    head: before,
    base: before,
    merges: [] as string[][],
    fetches: 0,
  };
  const git = async (...args: string[]) => {
    switch (args[0]) {
      case "rev-parse":
        return args[1] === "--show-prefix" ? "" : state.head;
      case "remote":
        return state.origin;
      case "symbolic-ref":
        return state.branch;
      case "ls-remote":
        return `${after}\trefs/heads/aimax`;
      case "status":
        return state.status;
      case "fetch":
        state.fetches++;
        return "";
      case "merge-base":
        return state.base;
      case "merge":
        state.merges.push(args);
        state.head = after;
        return "";
      default:
        throw new Error("Unexpected command");
    }
  };
  return { state, git };
}

describe("AIMAX source updates", () => {
  it("only advances the exact reviewed commit using a fast-forward", async () => {
    const { state, git } = fixture();
    const update = await checkFork(git, async () => true);
    expect(update.state).toBe("available");
    expect(state.fetches).toBe(0);
    expect((await checkFork(git, async () => true, update.target)).state).toBe("updated");
    expect(state.merges).toEqual([
      ["merge", "--ff-only", "--no-autostash", "--no-overwrite-ignore", after],
    ]);
    expect((await checkFork(git, async () => true)).state).toBe("current");
  });

  it("does not write after cancellation, a changed target or a different origin", async () => {
    const { state, git } = fixture();
    await checkFork(git, async () => false, after);
    await checkFork(git, async () => true, before);
    state.origin = "https://github.com/iiConick/t3code-other";
    await checkFork(git, async () => true, after);
    expect(state.fetches).toBe(0);
    expect(state.merges).toEqual([]);
  });

  it("preserves diverged histories and edits made during the update", async () => {
    const { state, git } = fixture();
    state.base = "c".repeat(40);
    expect((await checkFork(git, async () => true, after)).state).toBe("diverged");
    state.base = before;
    const result = await checkFork(
      git,
      async () => {
        state.status = "?? new-work.txt";
        return true;
      },
      after,
    );
    expect(result.state).toBe("dirty");
    expect(state.merges).toEqual([]);
  });

  it("stops before merging if work starts while fetching the update", async () => {
    const { state, git } = fixture();
    const result = await checkFork(git, async () => state.fetches === 0, after);
    expect(result.state).toBe("available");
    expect(state.fetches).toBe(1);
    expect(state.merges).toEqual([]);
  });

  it("does not signal a restart if Git reports success without the expected HEAD", async () => {
    const { git } = fixture();
    const result = await checkFork(
      async (...args) => (args[0] === "merge" ? "" : git(...args)),
      async () => true,
      after,
    );
    expect(result.state).toBe("unavailable");
  });

  it("checks the branch and HEAD a second time before touching files", async () => {
    const { state, git } = fixture();
    await checkFork(
      git,
      async () => {
        state.branch = "main";
        return true;
      },
      after,
    );
    expect(state.merges).toEqual([]);
  });
});
