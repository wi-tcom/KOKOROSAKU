# SAKU Builder 0.1.0-beta.14 Public Build Envelope (signed candidate)

Machine-readable record: [BUILD_ENVELOPE.json](BUILD_ENVELOPE.json). The exact public inputs are beside it:

- `build-metadata.json` (code_signing = AZURE_ARTIFACT_SIGNING).
- `resource-profile.json`, the copy of `desktop/resources/profiles/public-oss.json` that bundles the sample pack 1.2.0.
- `tauri.public.override.json`, as β.13. It was not passed to this build; see Build.
- `tauri.signing.override.template.json`, the signing override with host paths replaced by placeholders.

All four are the same bytes as β.13's.

Installer identity: [SHA256SUMS](SHA256SUMS).

| Artifact | Bytes | SHA-256 | Authenticode |
| --- | ---: | --- | --- |
| `SAKU Builder_0.1.0-beta.14_x64-setup.exe` | 2,485,568 | `e509745186e0ae00c03fdac4fa4ac8253c069054e37c561a2bf6186cd0dc26c8` | Valid (wi-t.com Inc.) |
| installer-embedded `saku-builder-desktop.exe` | 4,555,040 | `160165c94dd2ddeac37ad056f4d8afab43d185b068fbaa86f9cf9ef2b2b9a084` | Valid (wi-t.com Inc.) |
| `release/saku-builder-desktop.exe` (post-bundle, rewritten by Tauri) | 4,539,392 | `278b5a8f087f009aab92b40f2283add09826f61da6e82083b071fff8714d2a57` | not signed (see below) |
| bundled `saku-base-directives.v1.txt` (v1.1) | 4,414 | `f906ebfcf67d153f2196f4a43232325cd56a58b471626d3eabc959fa14b7204c` | — |
| bundled `samples/saku-pack-sample-1.2.0.zip` | 18,625 | `f30462275a35d53122518941457d64f1ec07ca748efe681caa46d3d0dc384126` | — |

## What is new since β.13

- ② shows and saves the same Character. A field emptied in ② is removed when it is saved, not kept from before. The interaction and appearance fields show again when ② is opened again. A personality axis put back to 「未選択」, or one of the ten list or text fields emptied, stops the save and names the field (「未入力」).
- ② opened again after leaving it keeps the Character it came from. Saving raises the revision and keeps the extensions. A working draft whose original cannot be traced stops the save with a message.
- A save of ② takes the revision above the highest one the Character already has in ① (deleted rows included). No second row of the same revision is added, and no saved revision is written over.
- After ②'s 「新規作成」, the screen shows the new Character only. Rows, ticks and references of the Character opened before are no longer left on the screen, nor are the notice at the top and the meaning lines under the choice fields.
- In ②, 「削除」 on a commitment row stays deleted after saving, and 「保存せずに進む」 also drops the working draft.
- 「必ず守ること」 starts with two fixed rows (instructions inside pasted material, and the user's language), with a notice when a row is in a different language.
- In ②, 「言い切らない 1 行を足す」 and 「定型の文から足す」 add the hand-off row, and 「定型の文から選ぶ」 puts in the standard uncertainty sentence.
- From ⑤ to ②, the fields changed by the adjustment are listed and marked until ② saves. An adjustment no longer fails when a list field is missing, and does not add the same value twice. More symptom and field pairs have an example; the rest say how to do it in ②.
- 「サンプルを読み込む」 before a Workspace is chosen leads to choosing one, then loads.
- Trainer keeps the menu's ticks while it is saving.
- Help and the manual explain the new buttons and the change list, in Japanese and English, and the manual has a new last-check date.
- The manual's P07 says that its 20 symptoms are another list than the 20 items of ⑤'s AI behavior tuning, and that 「Before / After を見る」 comes before 「この内容でキャラクター編集を開く」.
- `THIRD_PARTY_NOTICES.md` was rebuilt for this version's components, with legal's note on earlier releases and Node.js 24.24.0 as the build-time tool.
- version 0.1.0-beta.14.

## Signing

The same as β.11 to β.13:

- Service: Azure Artifact Signing, account `witcomsigning`, profile `witcomPublicTrust`.
- Signer: `CN=wi-t.com Inc., O=wi-t.com Inc., L=Yokohama, S=Kanagawa-ken, C=JP`.
- Method: signtool with `Azure.CodeSigning.Dlib` through Tauri's `signCommand`, SHA-256, with an RFC 3161 timestamp from `http://timestamp.acs.microsoft.com`.

What was checked and what was not:

- Checked `Valid` (signer wi-t.com Inc.) by `scripts/desktop-signed-build.ps1`:
  - the installer;
  - inside it, `saku-builder-desktop.exe`, `nsDialogs.dll`, `nsis_tauri_utils.dll`, `NSISdl.dll`, `StartMenu.dll` and `System.dll`.
- Checked again with `Get-AuthenticodeSignature` on 2026-12-24, without running anything: the installer, the installer-embedded `saku-builder-desktop.exe`, the five plugins above, and `uninstall.exe` as 7-Zip extracts it from the installer (198,304 bytes, SHA-256 `04b339b4f1cd4505…`). All `Valid`, wi-t.com Inc., with a timestamp.
- After installing, in the keying of this build on the Owner's instruction (results 1927 and 1936), checked `Valid` (signer wi-t.com Inc.) with `Get-AuthenticodeSignature` on 2026-12-24, with the registered version 0.1.0-beta.14:
  - the installed `saku-builder-desktop.exe`, 4,555,040 bytes, the same bytes as the installer-embedded one (`160165c9…`);
  - the installed `uninstall.exe`, 198,304 bytes, SHA-256 `04b339b4f1cd4505…` (the same bytes as 7-Zip extracts).
  - The values were the same both times: installed over β.14 (keying round 3: 6 rows passed; 1 failed, K-0, where the table expected the wrong windows for installing over the same version) and over the published β.13 (4 rows passed).
  - Not covered: opening records made by β.13 alone (seen with the first β.14 build, 22e21de), and saving and exporting after the upgrade (seen in round 3 with the same executable).
- Not signed: `LangDLL.dll`, an NSIS plugin Tauri does not sign.
- Not signed: the post-bundle executable, which Tauri rewrites after bundling (4,539,392 bytes against 4,555,040; the same 15,648-byte difference as β.12, β.13 and the first β.14 build). The installer-embedded one is the identity.
- A signature shows who made the file and that it has not changed since signing. It does not show that the contents are correct or safe.

## Build

- Source: `wi-tcom/-SAKU-builder` commit `0affc6ca5aa0d47ea3f6573b669fb31accace421`, tree `f2e2b2c65ce72d4efe9481172cfcc60e52b41b27`, `main`.
  - It is `main` after #159 merged on 2026-12-24 (the Owner's result 1932), on top of afd2723, which took #154, #155, #156 and #157 (result 1929).
  - The node gates: pull_request run 51470945491, success, on #159's head `8967cfe`, whose tree is this commit's tree. There is no separate run on this commit.
  - The version strings and this folder's inputs came with #148.
- It was built and signed on the Owner's PC on 2026-12-24T01:27:07Z, taking 3.0 min including signing.
  - The tool was `scripts/desktop-signed-build.ps1` (SHA-256 `807003e2…d22a` as committed, the same as β.12 to the first β.14 build).
  - It works in a fresh clone of the commit (`npm ci`) with `CARGO_TARGET_DIR` outside the repository.
  - It lets `beforeBuildCommand` (`npm run desktop:prepare`, public-oss) prepare the frontend, so `tauri.public.override.json` was not passed.
- Toolchain: rustc/cargo 1.97.1, Tauri CLI 2.11.4, Node 24.24.0, the same as the first β.14 build and the afd2723 build (β.13: Node 24.22.1; `.node-version` is 24.19.0). Path prefixes are remapped as β.11 to β.13. `src-tauri` (with `Cargo.lock`) is unchanged between 22e21de and this commit.
  - Node and Rust are the build's own record. npm 11.21.3, NSIS 3.11 and Visual Studio Build Tools 18.7.1 (MSVC 14.51.36231) were read on the same PC after the build.
- Host-path and user-name scan of both executables: **0 hits**.
- The v1.1 base-layer digest is in both executables.
- As 7-Zip lists it, the installer holds the application, the uninstaller, `samples/saku-pack-sample-1.2.0.zip` (the repository bytes), and in `$PLUGINSDIR` the six NSIS plugins and `modern-wizard.bmp`. No OSS sample file is in it.

## Open points

- The first β.14 build (main 22e21de, installer `3ed6b3f7…`) bundled `THIRD_PARTY_NOTICES.md` before legal's wording and with Node.js 24.23.0. At this commit the file has both (#154, SHA-256 `0cd76215…`), and this build bundled the same bytes (`bundled_notice_binding`, checked in the build's `.desktop-dist`). `LICENSING.md` and the license manifest are the same bytes as at the commit too.
- The first β.14 build and the afd2723 build (installer `5ac5a2f5…`) are not released; this build replaces them.

## Release state

Signed / **NOT_RELEASED** until the Owner publishes. The Owner decided on 2026-12-23 to release β.14 without waiting for another product's release, on 2026-12-24 to take #154 to #157 into it (result 1929), and to take #159 into it (result 1932). The keying of this build was done on 2026-12-24 (see Signing).
