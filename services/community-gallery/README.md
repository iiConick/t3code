# Operate the community gallery

The [live gallery](https://t3-community-gallery.vercel.app) is a separate Vercel project for iiConick’s unofficial fork. [User guide](../../docs/user/community-gallery.md) · [GitHub listing board](https://github.com/iiConick/t3-community-gallery)

## Try a change locally

Run these commands in `services/community-gallery` with Node 22.14 or newer and npm. This service has a separate lockfile.

```sh
npm ci --workspaces=false --ignore-scripts
npm test --workspaces=false
npm start --workspaces=false
```

Open [the local gallery](http://127.0.0.1:4429). Its in-memory store resets on restart, even if production credentials exist on your machine. To test withdrawal, publish a fictitious listing, open its link in another browser profile and use **Mine** in the original profile. Check the link again in the other profile.

## Review reports

Use a signed-in Vercel CLI with access to the project. From this directory, use the project’s own environment for each command so credentials stay out of files and shell history. Check the team and project before making changes.

```sh
vercel env run --environment production --scope iiconicks-projects --project t3-community-gallery -- node moderate.mjs reports
vercel env run --environment production --scope iiconicks-projects --project t3-community-gallery -- node moderate.mjs list
```

Reports are private. Open the reported number at `https://t3-community-gallery.vercel.app/add-ons/NUMBER` and read it as untrusted text. Confirm its publisher and the exact listing before acting. The public endpoint has no administrator operation. Use the same command prefix with the following arguments in place of `reports`.

- `remove NUMBER --confirm` withdraws that entry and blocks identical packages.
- `ban NUMBER --confirm` also removes all listings from that creator key and blocks future posts under that key. A person can create a new key. Use the narrowest action that addresses the problem.

These operations affect other users immediately. They cannot recall downloaded or installed copies. A report records the listing and a deduplication tag. It does not automatically hide content or contact its creator. Review GitHub issues separately in the repository.

## Deploy safely

Run the service as a standalone project with a **private** Vercel Blob store attached to production. Keep the function and store in the same region. Use a separate store for previews to keep test submissions out of production. The server needs its store binding only at runtime. Never put a storage credential in a client build, a public repository or the website.

Use `.vercelignore` to limit uploads to the service. Review the file list from this directory before running `vercel deploy --prod` with the intended project and team selected. Never publish the T3 checkout as the gallery. Preserve the production origin to keep links and browser ownership working. Deleting or replacing the private catalog would lose listings, reports and the ability to check creator keys.

Verify that the public homepage and a known review link open without authentication. Check `/api/gallery?index=1` for summaries and `/api/gallery?number=1` for the actual listing if the first starter is still active. Neither response should include private storage, ownership or moderation data. Check `reports` after deployment. Keep generated test content out of the public feed.

## Storage and limits

The private catalog stores plain-text packages, keyed owner checks, moderation data and per-day contribution counters. The function verifies the creator key from the write request. It stores a keyed digest, never the key. Browsing and searching require no creator key. Network counters use a keyed daily digest. The catalog omits raw IP addresses. The hosting provider processes incoming requests separately.

The service is sized for a small community. Limits on contributions and total catalog size protect the store. They do not cap bandwidth or all hosting costs. Monitor [usage](https://vercel.com/docs/vercel-blob/usage-and-pricing) and the project’s traffic. If write conflicts or capacity warnings become frequent, migrate the catalog to an indexed database with transactions before raising the limits. Preserve listing numbers, creator checks, hashes and the next unused number. Never disable the conditional-write check to force through a change.
