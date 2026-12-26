# Protected workshop source and private theme service

This service retains the independently deployed `tingyu-workshop-private-beta` D1/R2 bindings and protected APK/source receipt protocol. The four preferred ESM source modules were recovered without semantic changes from the live service's source map before this release. Existing 1.2.26–1.2.31 versions and authentication remain intact; the release patch admits only the exact 1.2.33 build `tingyu-theme-1.2.33-31bd5ac620f6-maml` at host 610 and its matching package route.

No migration or secret rotation is required. Deploy from this canonical repository with `node node_modules/wrangler/bin/wrangler.js deploy --config protected-workshop/wrangler.jsonc --keep-vars` after release authorization. Use the existing protected artifact upload/activation API and immutable release/APK/theme/source hashes. Never publish a private APK to a public asset host.

Run `node --test protected-workshop/*.test.mjs`. The historical four-package integration requires the optional `packages/package-records.json` fixture and is skipped when it is absent. Protected theme authentication, source-only receipts, revocation, integrity, old finite versions and exact 610 binding tests run without that fixture.
