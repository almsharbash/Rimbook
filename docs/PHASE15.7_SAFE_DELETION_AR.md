# Rimbook Phase 15.7 — Safe Deletion & Attachment Cleanup

## Scope
This phase audits the shared deletion path for generic records and attachment removal. It intentionally does not change financial deletion policies or project/contact protections.

## Changes
- Generic record deletion shows an attachment-aware confirmation when attachments are present.
- After a record is successfully removed from the main data store, attachment cleanup runs against its captured attachment IDs.
- Stored attachment blobs are deleted only if no remaining record references the same ID.
- Shared attachment IDs are retained and reported rather than deleted.
- Storage deletion failures are reported; failed blobs are preserved for later integrity audit.
- Removing an attachment link from one record now preserves the blob if another record still references it.
- The read-only attachment integrity audit remains unchanged and never deletes data.
## Tests
- shared attachment reference prevents blob deletion
- unreferenced blob is cleaned up
- storage deletion failure is reported and file is preserved
- UI/source behavior confirms main record removal precedes attachment cleanup
- full suite: 55/55 passing
- JavaScript syntax checks: all top-level JS files
## Limitations
- Android live-device behavior is not tested in this phase.
- The main record store and IndexedDB attachment store are separate; deletion cannot be atomic across both. If blob cleanup fails, the main record deletion remains committed and the orphaned blob is left intact and detectable by the audit tool.
