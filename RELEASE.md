# Orbit 0.4.34

Date: 2026-12-13

Previous version: 0.4.33

Orbit’s ordinary hosted uploader now records the acknowledged previous Worker and the settings it inherited. A supported rer launcher can request a put-back to that recorded adjacent version. Missing or stale evidence, changed settings and changed resources still stop recovery.

No schema change or new setting. Use the normal signed update. Orbit uses the released rer 0.2.247 owner deployment kit for uploads and guarded put-back. Preserve the deployment record. Existing settings evidence cannot be reconstructed from an older upload.
