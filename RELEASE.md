# Releasing DunneLearn

Every release is a version tag on `main`. Its installers:

| System | File | Built by | Signed |
|---|---|---|---|
| macOS (Apple silicon + Intel) | `DunneLearn-<v>-macos-universal.dmg` | `tools/release/mac.sh`, on a Mac | Developer ID, notarised and stapled |
| Windows 10/11 (x64) | `DunneLearn_<v>_x64-setup.exe` | GitHub Actions (`release.yml`) | not yet (SmartScreen warns once) |
| Linux (x64) | `DunneLearn_<v>_amd64.AppImage`, `DunneLearn_<v>_amd64.deb` | GitHub Actions | no (Linux has no notarisation; check `SHA256SUMS`) |
| iPad, iPhone | TestFlight | `npm run ios:build`, on a Mac | App Store Connect |

There's no automatic updater: a new version is a new download.

## Nothing private in a release

- `tools/release/check-public.sh` reads the source (gitleaks can too: `.gitleaks.toml`), `tools/release/check-built.sh <file>` the
  built app: home folders, disks, home-network addresses, keys, and the publisher's own words
  (names, accounts, machines). Those words are in `~/.config/dunnelearn/private-words.txt`, never
  here: a public list of them would publish them. `--need-words` refuses to go on without it.
- Rust writes the path of every source file into the program. `tools/tauri.mjs` replaces them
  in release builds (`--remap-path-prefix`), so always build through `npm run`.
- The name on the Apple certificate shows in every signed app. That's how signing works.

## The checklist

1. **Version.** `node tools/release/version.mjs <x.y.z>` sets every copy; never reuse a released
   number. For each TestFlight upload, also raise the iOS build number:
   `node tools/release/version.mjs --build <n>`.
2. **Gates**, on the commit you'll tag: `npm test`, `npm run typecheck`, `npm run lint`,
   `npm run app:test`, `tools/release/check-public.sh --need-words`, and CI green on all three systems.
3. **Tag** and push: `git tag -a v<x.y.z> -m "DunneLearn <x.y.z>" && git push origin main v<x.y.z>`.
   **A tag is never moved or deleted.** A bad release is fixed by the next version.
4. **Windows and Linux:** the tag starts `release.yml`, which puts the installers and
   `SHA256SUMS` into a **draft** GitHub Release. Download them from the draft.
5. **Mac:** on a clean checkout of the tag, `tools/release/mac.sh`. It refuses an untagged or
   dirty tree, builds, looks for private details in the app, notarises, staples, checks Gatekeeper, and leaves the DMG with its
   SHA-256 and `BUILD.txt` in `~/DunneLearn-Releases/<x.y.z>/macos/`. Keep that folder: a
   notarised file can't be made again byte for byte.
6. **Try them:** open the DMG on a Mac (a downloaded, quarantined copy); run the Windows
   installer and the AppImage once. Read a pasted text with each.
7. **iPad and iPhone:** see [TestFlight](#testflight) below.
8. **Website:** in DunneCorp's site repository, `scripts/publish-release.mjs --product dunnelearn
   --version <x.y.z> --platform <platform> <file>` for each file (`macos-universal`,
   `windows-x64-setup`, `linux-appimage`, `linux-deb`), then commit and deploy.
9. **Publish the GitHub Release** (the draft), with what changed. Its notes point to the
   website for the signed Mac installer.

## A fix while `main` has unfinished work

Branch from the release tag (`git checkout -b fix/<x.y.z+1> v<x.y.z>`), fix with a test, set the
new version, and follow the checklist from step 2 on that branch. Merge it back into `main`.

## TestFlight

Once per app: an app record for `com.dunnecorp.dunnelearn` in App Store Connect. For uploads
from the terminal, also an App Store Connect API key (Users and Access → Integrations → App
Store Connect API → Team Keys); its `.p8` file goes in `~/.appstoreconnect/private_keys/` and is
never committed or shared.

For each upload:

```sh
node tools/release/version.mjs --build <n>       # higher than the last upload (the first is 1)
rm -rf src-tauri/gen/apple/assets                # stale bundled files from earlier builds
PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH" \
  npm run ios:build -- --target aarch64 --export-method app-store-connect --ci < /dev/null
```

The `PATH` matters: Xcode's packaging calls `rsync`, and Homebrew's rsync (if installed)
doesn't take Xcode's arguments ("exportArchive Copy failed"). The first export creates the
Apple Distribution certificate and the App Store profile by itself.

Before uploading, `tools/release/check-built.sh --need-words src-tauri/gen/apple/build/arm64/DunneLearn.ipa`.
Crash symbols aren't in it (`ExportOptions.plist`), because they hold the build folder's path;
they are in the `.xcarchive` beside it.

Then upload `src-tauri/gen/apple/build/arm64/DunneLearn.ipa`, either by dragging it into
Apple's **Transporter** app (signed in with the Apple ID; no keys needed), or with an App
Store Connect API key:

```sh
xcrun altool --upload-app --type ios \
  --file src-tauri/gen/apple/build/arm64/DunneLearn.ipa \
  --apiKey <key id> --apiIssuer <issuer id>
```

Apple processes the build for a few minutes; then it appears under TestFlight, where testers
are added. Testers outside the team need Beta App Review once per version.
