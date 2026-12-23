---
name: Supabase access boundary
description: How to handle database schema work when the user lacks Supabase account access.
---

The user does not have access to the Supabase account. Do not ask them to open or log into it as a prerequisite for project work. Make needed table, schema, and policy changes in the repository's SQL or migration files.

**Why:** the user said they do not have access to that account.

**How to apply:** Keep schema work versioned in the repository and be clear about whether a change is only prepared in code or has actually been applied to the live Supabase project.
