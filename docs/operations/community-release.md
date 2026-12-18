# Packaging iiConick Code

The [release workflow](../../.github/workflows/community-release.yml) runs on demand for `iiConick/t3code` on `main`. It stages a draft and has no automatic publishing step. Use a new stable version such as `1.0.1` with no prefix.

## Before packaging

1. Run the changed-file checks from the [development runbook](00_development.md) against the last upstream or release commit. Check the gallery with `npm ci --ignore-scripts` and `node --test test/registry.test.mjs` inside `services/community-gallery`.
2. Use a clean checkout. Keep local settings, API credentials, gallery storage and creator keys out of the repository. No production service secrets are needed to build a client.
3. Push the reviewed commit to the fork’s `main` branch. Open **Actions → iiConick Code desktop release → Run workflow**. Confirm the displayed source SHA before publishing.

## What runs

The shared build sets `IICONICK_RELEASE=1`, `VITE_CHATGPT_DOT_NAME=Dot` and the fork's update repository. It aligns versions in the disposable build environment, builds the web, server and desktop bundles, and checks the release identity and gallery integration. Keep server source maps until the packager has checked native dependencies. The installer excludes them.

The Windows installer includes the matching Linux runtime for WSL. Native runners build Windows x64, macOS Apple silicon and Intel, plus Linux x64 and ARM64. Only the draft job can write release assets. It consumes the seven installers from this run without executing them, computes SHA-256 hashes and opens a draft tagged `iiconick-v<version>`. No signing keys are configured.

## Before publishing

- Check the draft targets the reviewed SHA. Compare all file hashes against the manifest, verify the app identity, and open the app with a fresh profile.
- Use **Dashboard → Community** to review an item and save a local copy. Restart the app and confirm that the card persists. Do not publish test data to the public gallery.
- Add release notes with the supported platforms, limitations, and a link to the gallery. Publish the draft only after validation. Check the public release and download links while signed out.
- Leave prior releases available for users who need to roll back. Do not replace files under an already published version.
