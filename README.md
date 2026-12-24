# KOKOROSAKU v0.1.0-beta.14

Japanese documentation: [README.ja.md](README.ja.md)

KOKOROSAKU is the public SAKU Builder source and evaluation package. Builder output remains a Candidate and does not become Canonical Authority or approval.

## Install and use

Download the Release asset `SAKU Builder_0.1.0-beta.14_x64-setup.exe` only from the future official GitHub Release. The installer carries a code signature (signer: wi-t.com Inc.). Even with a signature, Windows SmartScreen may display a warning until a reputation has built up. Before running it, verify:

```powershell
(Get-FileHash -Algorithm SHA256 -LiteralPath '.\SAKU Builder_0.1.0-beta.14_x64-setup.exe').Hash.ToLower()
```

Expected SHA-256: `e509745186e0ae00c03fdac4fa4ac8253c069054e37c561a2bf6186cd0dc26c8` (2,485,568 bytes). The installer is not stored in this git tree or source archive. See [RELEASE_ASSET_MANIFEST.json](RELEASE_ASSET_MANIFEST.json).

## What is new in v0.1.0-beta.14

- **What ② Edit the Character shows is now what it saves.**
  - When you clear a field and save, the field is removed from the saved Character. Before, the earlier text stayed.
  - The four interaction fields, such as “Encouragement”, and “Appearance intent” now show again when you open the Character again. Before, they showed empty.
  - When a personality axis is put back to “Not selected”, or a field such as “Conditions for handing off to a person” or “Work modes” is left empty, the Character is not saved, and the empty field is named as not entered. Before, it was saved with the earlier value.
- **② keeps the link to the original Character after you leave it and come back.** If you open a Character in ②, go to another screen, come back and save, the revision goes up and the extensions are kept. No second row of the same revision is added. If you open an earlier revision and save it, it is saved as the revision after the highest one you have. A draft whose original Character cannot be traced is not saved, and the screen says so.
  - In β.13, if you opened a Character in ②, went to another screen, came back and saved, a second row of the same revision was added to ① and the revision did not go up. That row has lost the extensions and the five fields “Encouragement”, “Rapport”, “Metaphor”, “Scaffolding” and “Appearance intent”. β.14 does not restore them by itself. If the list in ① has two rows of the same revision, the older one still has the original content.
- After “New” at the top of ②, the rows of “Hard invariants” and “Conditions for handing off to a person”, the ticks of “Work modes” and the references of the Character opened before are no longer left on the screen. Nor are the notice at the top (“Editing …”) and the text under each choice field that explains the value chosen. Before, what was left on the screen was not saved, so what you saw and what was saved differed.
- A row of “Hard invariants” deleted in ② stays deleted after saving.
- When you choose “Continue without saving” on leaving ②, the working draft is not kept either. When you come back, the last saved content is shown.
- **In a Character made with “Create new” in ① Choose a Character, “Hard invariants” now starts with two standard rows:** one about instructions inside pasted material, quotations and linked pages, and one about answering in the user's language. You can add them to an existing Character with “Add from standard text” in ②. A notice is shown when a field of the Character has a sentence in a language other than Japanese.
- **② has new ways in for answers that do not overstate.**
  - “Add a row to avoid flat answers” in the box at the top, and “Add from standard text” under “Conditions for handing off to a person”, add one row for handing off to a person.
  - “Choose from standard text” next to “Uncertainty expression” puts in a standard sentence. When the field already has text, you are asked first whether to replace it.
- **When you move from ⑤ “Adjust AI behavior” to ②, the fields changed by the adjustment are listed and marked.** Each field shows “Before”, “After” or “Added”. When you save in ②, the list and the marks go away.
- In ⑤, an adjustment no longer fails when the Character has no list field for it; the list is made and the value added. The same value is not added twice.
- In ⑤, symptom and item pairs that had no example now have an example, or a line on how to make the change in ②.
- If you press “Load the samples” before choosing a Workspace, you are led to the window for choosing one, and the samples are loaded after you choose.
- In training, the ticks in the menu are no longer lost while saving.
- **Help and the Manual have new content:** “Add a row to avoid flat answers”, “Add from standard text”, “Choose from standard text”, and the “Fields changed by the adjustment” list shown when you move from ⑤ to ② (Japanese and English). The Manual's last check date has been updated. The Manual's “Find settings from AI behavior” page has two new explanations: that the 20 symptoms on that page are a separate list from the 20 items of ⑤ “AI behavior tuning”, and that you can press “Open in Character editing with this content” after you press “View Before / After” and check the values before and after the change.
- The third-party notices (`THIRD_PARTY_NOTICES.md`) have been rebuilt for this version's components, with a note on the earlier releases' notices at the top.
- As in the previous version, the installer and the application carry a code signature (signer: wi-t.com Inc., with a timestamp from Microsoft's timestamping service).
- You can install over the previous version (β.13). The list of Characters, the import history and the Workspace location stay as they are.
- SAKU Builder is available at no charge as open-source software.
- The published v0.1.0-beta.13 stays available as it is.

## Try without installing

Serve the source archive root over local HTTP and open `tooling/builder/index.html`. Direct `file://` use is unsupported for module-based screens.

## Developers

Clone the repository, use Node 24.19.0, run `npm ci`, `npm run desktop:prepare:public`, and then `npm run tauri:build`. See `docs/releases/0.1.0-beta.14/BUILD_ENVELOPE.json` for the exact accepted beta toolchain and build boundary.

## Licensing and brand

This repository has no repository-wide license grant. Exact paths are classified in [public-path-license-map.json](public-path-license-map.json); see [LICENSE-POLICY.md](LICENSE-POLICY.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Brand assets are from the wi-t.com Triple-Arc family and, to the extent copyright subsists, are provided under CC-BY-4.0 at the exact paths listed in `public-path-license-map.json`; trademark and brand-use rights are separate and are not granted.

OSS support is documentation-first, self-service, and best effort, with no guaranteed response time or contractual SLA.
