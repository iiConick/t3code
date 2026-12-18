# Packaging iiConick Code

Use the [release workflow](../../.github/workflows/community-release.yml) in `iiConick/t3code`. Pick a new stable version with three numeric components. The workflow builds Windows x64 and Linux x64 and ARM64 packages.

## Review the source

1. Run `vp run check:changed` against the previous release or merge base. Run `npm ci --ignore-scripts` and `node --test test/registry.test.mjs` in `services/community-gallery`.
2. Review the staged diff and confirm there are no local settings, credentials, creator keys, snapshots or other personal data. The build needs no production service secrets.
3. Push the reviewed commit to the fork's `main` branch. Verify the remote commit before tagging. Update the README download links and the workflow release notes for the new version.

## Choose a publication method

- **Publish on success.** Push a tag in the form `iiconick-v2.0.0` pointing at the current main commit. The workflow checks that main still points at this commit. After packaging, launch checks and checksum verification it publishes the release as latest. Use an increasing version.
- **Draft only.** Run **Actions → iiConick Code desktop release → Run workflow** on main with a version such as `2.0.1`. Inspect the resulting draft and publish it manually when ready. Reserve a unique version for each release.

## Check the packages and feed

The workflow sets `IICONICK_RELEASE=1`, builds with the public gallery, and aligns package versions in a disposable checkout. It includes the matching WSL runtime on Windows. Native runners launch the app in a fresh profile, open a saved chat, then check Agent Studio and Community. Only the release job can write assets. It checks all five package sizes, generates three SHA-512 update manifests and a SHA-256 checksum list, and verifies GitHub's uploaded digests before publishing. The packages are unsigned.

The Electron updater reads `stable.yml`, `stable-linux.yml` or `stable-linux-arm64.yml` from the latest release download URL. Each points to a versioned asset on this fork. Leave the release and filenames intact. Debian packages and unsupported installations use manual downloads.

After publication, check the public release and download links, compare manifest URLs with the exact release assets, and test updates from an older supported build when available. Keep older versions available for rollback. If an upload check fails, inspect the draft and its assets before publishing.
