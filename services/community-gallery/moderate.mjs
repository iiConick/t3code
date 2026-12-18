import { store } from "./storage.mjs";
import { commit, moderate, snapshot } from "./registry.mjs";

const [action, id, confirm] = process.argv.slice(2);
try {
  if (action === "reports" || action === "list") {
    const { state } = await snapshot(store);
    console.table(
      state.rows
        .filter((r) => action === "list" || r.reports.length)
        .map((row) => ({
          number: row.source.number,
          publisher: row.source.publisher,
          name: row.addon.name,
          reports: row.reports.length,
        })),
    );
  } else if (
    ["remove", "ban"].includes(action) &&
    /^[1-9][0-9]*$/.test(id) &&
    confirm === "--confirm"
  ) {
    await commit(store, (state) => moderate(state, Number(id), action === "ban"));
    console.log("Moderated listing #" + id);
  } else {
    console.error("Choose reports, list, remove NUMBER --confirm, or ban NUMBER --confirm.");
    process.exitCode = 1;
  }
} catch {
  console.error(
    "Could not access the private registry or listing. Check your project and production store access.",
  );
  process.exitCode = 1;
}
