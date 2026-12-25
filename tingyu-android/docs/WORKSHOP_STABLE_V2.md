# Stage Workshop stable-v2 — host 608+

The old stable catalogue and its existing package path remain unchanged for host 599 and earlier. Host 608+ reads the signed `/api/stage-workshop/stable-v2/catalog`; older private preview clients retain their pre-existing respective catalogue. The v2 sequence begins above 2,000,000,000 to exceed both earlier sequence namespaces. The first four still use legacy stable download URLs and ticket endpoint; the second batch and future reviewed scenes use stable-v2. Both public hosts advertise the canonical primary URL, with the existing allowlisted backup transport. Both nodes use the same ECDSA signing key. No external mirror or anonymous protected package delivery is introduced.

## Release and rollback

1. Keep a signed read-only baseline of all existing legacy and private catalogues. Apply only additive SQL migration `0023_stage_workshop_stable_v2.sql` to the existing feedback D1 database before deploying this Worker with its original bindings/configuration. Do not change pricing, cards, authorization logic, private preview inventory, Drive service, or existing package objects.
2. Before activation the v2 directory contains inherited legacy resources only. Verify both production hosts, signature, sequence and anonymous package refusal.
3. Administrator POST `/api/admin/stage-workshop/stable-v2/activate` with `{"confirm":true,"versionCode":2}`, authenticated admin and explicit `X-Tingyu-Product: android`. It reads all four immutable source-v2 records and objects, verifies exact approved ZIP/preview hashes, lengths, schema and manifest, copies to separate stable-v2 object keys, then activates the entire set using one guarded D1 transaction. No visible partial promotion. The source records and objects remain unchanged.
4. Recheck both public catalogues and all old routes; the four new package hashes must exactly equal `STABLE_V2_APPROVED`. Verify an existing legitimate paid Pro device through the client entry point; free, missing credentials and nonqualifying grants must not obtain protected ZIP bytes. The local integration fixture verifies actual Pro card/PoP and rejection paths; it does not constitute physical-device/mainland authorization/download testing.
5. In case of necessary withdrawal, POST `/api/admin/stage-workshop/stable-v2/deactivate` with `{"confirm":true,"reason":"..."}`. It permanently retires the four approved versionCode=2 entries as a set with signed revocations. It does not change legacy catalogues, private preview, or future separately published scene rows. Restore via new reviewed version rather than manually resetting the revocation state.

Protected stable-v2 tickets require the existing signed Pro-device request and paid unified Pro ledger. Their short expiry is bounded by entitlement expiry. The package download also verifies matching scope/ID/version/hash, current device binding and paid grant before and after reading validated bytes. No beta credentials are needed on the formal path. Entitlement checks remain distinct from catalogue visibility, and the app continues to enforce entitlement when using local resources.

## Future data-only scene operation (no APK update for supported schema)

Existing native/compiled renderers remain unchanged. New scenes use a nonreserved unique extension ID, schemaVersion 1, hostApi 1, entryType declarative-v1, renderer lyrics-scene-v1, access pro, minAppVersionCode >=608. Actual ZIP contents and all finite layer data are strictly validated by the server and clients; remote scripts, binaries, shader source, arbitrary assets/URLs, excess layers and object counts are not supported. New rendering capabilities outside this schema still require an APK update. No demo scenes are published as part of this release.

For a new scene, author its reviewed manifest, bounded scene JSON, and a real opaque 320×200 WebP preview. The local deterministic packer creates only `manifest.json` and `stage.json` in the ZIP, verifies the server's strict validator and preview constraints, and produces a hash receipt. It never uses credentials, publishes, or downloads executable code:

```bash
node dev/build/buildWorkshopScene.mjs --manifest <reviewed-manifest.json> --stage <scene.json> --preview <320x200.webp> --out <new-directory>
```

Keep a real immutable source commit and source URL, license/attribution, the exact authoring files and preview. Omit the template `files` array (the packer binds the exact stage bytes). `--fixture` marks local synthetic artifacts as non-publishable; all-zero or fixture source provenance cannot be used for a publishable receipt. Test two new IDs in `test/fixtures/workshop-scenes/` using the reviewed declarative schema. A new approved scene within this runtime can be distributed as resources without incrementing the APK version. The administrator separately reviews, stages, and activates the package using the routes below; do not upload test fixtures to production.

All operations require admin authentication and explicit Android product scope under `/api/admin/stage-workshop/stable-v2`:

- GET `/scene/state`: staged/live/retired records and actual manifest/receipt.
- PUT `/scene/package`: upload a strictly validated ZIP, with immutable version/digest. No mirror. A staged package is not downloadable.
- PUT `/scene/preview`: `Content-Type: image/webp`, `X-Stage-ID`, `X-Stage-Version`, validated 320×200 image (24 KiB maximum).
- POST `/scene/activate`: `{"confirm":true,"id":"ext:publisher.scene","versionCode":1,"sha256":"<64 hex>","licenseReviewed":true,"compatibilityReviewed":true,"securityReviewed":true}`. Revalidates the stored bytes, manifest and preview; publishes one project and increments signed sequence. Every newer version must exceed the previous published/retired version, and prior immutable live versions remain downloadable subject to real Pro for already signed old catalogues. Catalog/preview payload and inventory are bounded.
- POST `/scene/retire`: `{"confirm":true,"id":"ext:publisher.scene","versionCode":1,"sha256":"<64 hex>"}`. Revokes exact version, not other projects.

Third-party source and licensing must be reviewed before publication. Refer to the pinned upstream provenance and modifications in `third_party/workshop/{hz52,iron-time,word-tide-v2,vinyl-disc}` and notices under `public/licenses/workshop`. 52Hz and Word Tide AGPL corresponding source must accompany the release; IronTime and Vinyl retain MIT notices. The initial fixed set uses the exact already reviewed 1.0.1 resource bytes from source commit 23ca3ceff1e9bb253904e0bfb65b8bf74a8f4ef5, not a rebuilt approximation. The signed APK and matching theme package must each have corresponding source available through their release's permitted source-distribution mechanism.

## Tests

`node --test feedback-server/test/stage-workshop-stable.test.mjs` verifies new IDs, rejection, legacy isolation, immutable versions and revocation. Set `WORKSHOP_FIDELITY_PACK_DIR` to the original exact four resource receipt directory for an additional integration which consumes those real ZIP/WebP files, promotes them through actual server entry points, generates/validates genuine fixture Pro-device PoP and verifies downloaded bytes on both configured hostnames. No production writes occur in the test.
