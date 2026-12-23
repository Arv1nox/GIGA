---
name: Render npm lockfile URLs
description: Prevent npm install failures when deploying this Expo app to Render.
---

For Render deploys, `package-lock.json` must use publicly reachable npm tarball URLs. Replit-generated `package-firewall.replit.internal` URLs are workspace-internal and cannot resolve in Render builds.

**Why:** A Render build failed with `ENOTFOUND`, and npm's `--replace-registry-host=always` left this non-default host unchanged.

**How to apply:** Before publishing from Render, search the lockfile for `package-firewall.replit.internal`. If found, update the affected tarball URL to its npmjs.org URL, retain the integrity hash, and verify with `npm ci`.
