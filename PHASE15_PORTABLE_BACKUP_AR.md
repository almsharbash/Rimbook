# Rimbook Phase 15 — Portable Backup & User-Controlled Storage

## Scope
- No Rimbook server, subscription, billing, API key, or direct cloud-provider integration required.
- User chooses where to save or send the backup from the Android system share sheet (e.g. Drive or another storage app).
- Full JSON backup contains records, modules and attachments and is integrity-checked during restore.
- Plain full backup warns user before sharing because it is not encrypted.
- Encrypted backup remains available as the privacy-preserving option.
- Readable Excel table export now offers the Android share sheet; if unsupported, it downloads locally.
- ZIP and encrypted backups also use Android sharing where available, with a local-download fallback when sharing is unavailable or fails. Canceling the share sheet is treated as cancellation, not a backup error.
- Restore remains user-initiated, validates backup before changing data, and preserves rollback logic.

## Manual cloud workflow
1. Choose Full Backup or Encrypted Backup in Rimbook.
2. In Android share sheet, choose a cloud-storage app and save the file.
3. On a new device, download/select the file and use Restore.
4. Prefer encrypted backups for financial or sensitive data. Keep the password separately; it cannot be recovered by Rimbook.

## Limitations
- Android/system share targets vary by device and installed apps.
- Web/PWA fallback is a local download; the user must upload it manually to a cloud provider.
- Excel exports are readable and intentionally not encrypted; full backup restore is through Rimbook backup files.

## Phase 15.1 — ZIP restore hardening
- ZIP restore now requires local-header filenames to match central-directory filenames byte-for-byte.
- Local ZIP flags and compression method must match the central index exactly.
- ZIP entry data must end before the central directory, preventing entries from consuming index bytes.
- These checks are enforced before accepting ZIP contents; the existing CRC, size, checksum, manifest, and restore validation remain in place.
- Validation: the full Node test suite passes (53/53); ZIP compatibility tests include stored ZIP round-trip and standard DEFLATE/data-descriptor handling. Android share/restore still requires a device-level test.
