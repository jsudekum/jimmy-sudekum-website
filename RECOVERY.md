# Website backup and recovery

This is the plain-language recovery guide for Jimmy Sudekum's portfolio site.

## What to back up

In the editor at `/admin`, choose **Download backup**.

The downloaded ZIP contains:

- `content.json` — the published site content and the previous published version.
- `uploads/` — files uploaded through the editor.
- `manifest.json` — a checklist with file sizes and SHA-256 fingerprints used to verify the backup during restore.

It does **not** contain:

- Admin password.
- Sign-in sessions.
- Traffic statistics or the traffic key.
- Railway settings or environment variables.
- Media hosted elsewhere, such as Cloudflare R2, YouTube, or Vimeo. Those links are in `content.json`, but the external files themselves are not copied into the ZIP.

Store backups somewhere private. The ZIP contains your email address, unpublished/hidden project information, and uploaded files.

## How often

Download a backup:

- After a major publish.
- Before replacing many covers or loops.
- Before changing hosting, domain, or Railway volume settings.
- At least monthly while the site is actively changing.

Keep at least two copies in different places, for example your Mac and an external drive or private cloud folder. Do not keep the only copy on Railway.

## Restore from the editor

1. Open `/admin` and sign in.
2. Choose **Restore backup…**.
3. Select the ZIP downloaded from this editor.
4. Confirm the restore.
5. Check the homepage, More Work, About, and a project page.
6. If something looks wrong, use **Restore previous version** in the editor. A backup restore makes the version that was live before restore into the previous version.

Restore replaces the live content and current draft. It does not delete uploaded files already on the server. That is intentional: extra files are harmless, and deleting files during recovery would be riskier.

Only use an unmodified ZIP downloaded from this editor. The restore checks file names, sizes, CRCs, and SHA-256 fingerprints before publishing. It rejects unexpected files, path traversal, duplicate entries, damaged data, and compressed ZIPs created by other tools.

## If the editor will not load

Do not delete the Railway volume or `DATA_DIR`.

1. Check whether the public site loads.
2. Check Railway deployment logs and whether the volume is attached.
3. Confirm `DATA_DIR` still points at the persistent volume.
4. Confirm `ADMIN_PASSWORD` is still set. Do not paste it into chat, email, or GitHub.
5. Redeploy the last known-good code version if a code deploy caused the failure.
6. Once the editor loads, restore the newest known-good backup.

## If Railway data is lost

1. Create or attach a new persistent volume.
2. Set `DATA_DIR` to that volume's mount path.
3. Set `ADMIN_PASSWORD` in Railway secrets.
4. Deploy the site code.
5. Open `/admin`, sign in, and restore the newest backup ZIP.
6. Verify homepage, More Work, About, project pages, uploaded covers, and loops.
7. Download a fresh backup after recovery.

## If a backup restore fails

The live site should remain on the version it had before the failed restore. Read the editor error first.

Common causes:

- The ZIP was rezipped or edited by another tool. Use the original downloaded file.
- The site changed in another tab. Reload the editor and try again.
- The backup is damaged or incomplete. Use an older backup.
- The backup references an uploaded file that is missing from both the ZIP and server. Restore an older complete backup or re-upload that file and publish again.

## Manual last resort

If a developer has direct access to the persistent disk, the important files are:

```text
DATA_DIR/
  content.json
  uploads/
```

Stop writes before copying those files manually. Do not copy `sessions.json` from an old machine, and do not restore `traffic.key` unless there is a specific reason. A fresh server can create new sessions and traffic files safely.
