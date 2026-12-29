# iPhone and iPad (WIP)

This build is for personal sideloading on iOS or iPadOS 17 or later. It uses
the Android launcher’s disc shelf, game pictures and navigation rail. Each
platform keeps its own file picker and controller support.

The iOS target uses the same native C/C++ game engine, SDL UIKit/audio/input,
and Vulkan through MoltenVK. Gameplay needs no JIT. The launcher uses the
existing Svelte interface and shared Rust core through a small iOS adapter.

## Ownership

| Location | Responsibility |
| --- | --- |
| `launcher/src` | Shared UI and optional host capability checks |
| `launcher/core` | Platform-independent catalogue, settings, controls, saves and reports |
| `launcher/ios` | Rust C ABI adapter; the only launcher crate producing an iOS static library |
| `port/ios` | UIKit lifecycle, Files access/save sharing, signed importer runtime and native engine handover |
| `port/cmake/IosApp.cmake` | iOS bundle and framework assembly |
| `tools/build_ios.py` | Reproducible frontend, Rust and CMake build entry point |

Desktop builds do not depend on `launcher/ios`.

## Build

Use macOS, Xcode, CMake, Ninja, Python 3.10+, Rust and the Yarn version named in
`launcher/package.json`. Install the frontend dependencies with `yarn install
--immutable` in `launcher`, and add the Rust target with `rustup target add
aarch64-apple-ios`.

Obtain the official MoltenVK 1.4.2 iOS distribution and Python Apple Support
3.14-b14 iOS XCFramework. Preserve their supplied licenses. The Python archive
used by the public bridge check has SHA-256
`703ff822529f46edcbcd8b88096b2544f6990f3109ad38b4b4b61bb489a7c1ee`.
These frameworks are build inputs outside the checkout, never source commits.

```sh
git submodule update --init --depth 1 games/rac1/ntsc-decomp
python3 tools/sources.py apply rac1/ntsc
python3 tools/build_ios.py --build-dir /private/path/build-ios \
  --moltenvk /private/path/MoltenVK.xcframework/ios-arm64/MoltenVK.framework \
  --python-xcframework /private/path/Python.xcframework \
  --team YOUR_TEAM \
  --bundle-id your.reverse.domain.openrac
```

The command builds the shared frontend, `openrac-launcher-ios` for
`aarch64-apple-ios`, and the native application. To use already-built launcher
artifacts, pass `--skip-launcher-build --launcher-library /private/path/libopenrac_launcher_ios.a`.
Use a clean checkout and a fresh build folder. No game image is needed on the Mac.
The outputs are `OpenRAC.app` and `OpenRAC-unsigned.ipa`. The IPA contains
`Payload/OpenRAC.app` and no development profile. The default identifier is
`dev.openrac.launcher.ios`. Use your own registered identifier when signing.

## Install a development build

1. Configure an explicit App ID with Extended Virtual Addressing. The engine reserves
   a 4 GB address range. Create a development profile for that ID, certificate
   and device. Signing tools must preserve this entitlement. Free-team signing
   and third-party signing services have not been validated.
2. For an IPA, use a signer that signs every embedded framework and the app with
   the matching profile. For a local build on a Mac, work on a copy of the app
   outside the build folder. Set `APP`, `PROFILE` and `IDENTITY` to that copy,
   your development profile and your Apple Development identity respectively.
   Set `ENTITLEMENTS` to a private plist containing the entitlement from
   `port/ios/OpenRAC.entitlements`, the profile’s application-identifier and
   com.apple.developer.team-identifier. Keep those values outside Git.

   ```sh
   cp "$PROFILE" "$APP/embedded.mobileprovision"
   for framework in "$APP"/Frameworks/*.framework; do
     codesign --force --sign "$IDENTITY" "$framework" || exit 1
   done
   codesign --force --sign "$IDENTITY" --entitlements "$ENTITLEMENTS" "$APP"
   codesign --verify --deep --strict "$APP"
   xcrun devicectl device install app --device "$DEVICE" "$APP"
   ```

3. Enable Developer Mode on the paired device if prompted. To update, keep the
   same signing team and identifier. Export saves first and keep the existing
   installation in place.
4. Put your own US Ratchet & Clank ISO in Files, for example via AirDrop or iCloud
   Drive. Download the file locally and allow about 10 GiB of additional free space.
   Select Ratchet & Clank on the disc shelf, tap **Setup from your disc**,
   choose the ISO and keep OpenRAC open until **Play** is available. Cancelling
   the picker leaves the previous installation alone.

### Updating a previous installation

When levels exist but the installed disc has no sector map, the current engine
cannot read the old setup directly. **Prepare existing ISO** reuses the image in
OpenRAC’s own game folder. This follows the same staged preparation as Files.
The old folder is retained if preparation succeeds. If the image is missing,
use **Setup from your disc** and choose it in Files again.

## Engines and game data

`port/ios/engines.json` registers supported engine/importer pairs. The bundle
configuration generator reads disc sizes, boot checksums and serials from the
shared game catalogue; UIKit and the Rust adapter consume this generated file.
A new engine needs its native port and signed importer, not just a catalogue
entry. The current registered engine is `rac1-ntsc`; its specific export steps
live in `port/ios/importers/rac1.py`.

The app
copies it into `Documents/OpenRAC/active/rac1/data`, validates it and prepares
the levels locally with the existing exporter. CPython runs bundled preparation
code only; no code from the disc is executed or downloaded. A failed or
cancelled import remains separate from the last working copy. Previous imports
are retained, and existing saves are preserved. Keep the app open during import.

Legacy `Documents/data` installations are moved into the active game folder
when it has no existing installation. Prepared desktop data is accepted by the
import backend as well. The public bundle contains code, libraries, notices and
the catalogue illustrations selected for the build. Retail discs and extracted gameplay
data must remain outside the application bundle and Git.

The current iOS host supports native play, local disc preparation, game fixes,
control settings, save inspection/backups, save transfer and reports. Mod loading, save editing,
desktop folder opening/scanning and self-updating are not enabled.
The host reports these limits to the shared UI. Unsupported commands fail
explicitly rather than simulating successful operations.

During gameplay, the on-screen options button opens the same touch drawer as
Android. Under Touch controls, change action/classic buttons, button size and
camera speed, or choose Edit the on-screen buttons to drag the controls. The
game pauses during editing; Done saves the layout and returns to the game.

## Portable saves

Export in the Saves panel can carry all slots or a single slot. Share opens the
iOS share sheet for AirDrop, Save to Files, or another installed destination.
Cancelling the share sheet keeps the export dialog open. This is the desktop
launcher's existing OpenRAC saves ZIP format, not a separate mobile format.

On PC/Mac, use Import in the Saves panel to open that ZIP. In the other direction,
export from the desktop launcher, put the ZIP in Files on the iPhone/iPad, then
choose Import. Files materializes a copy and the host retains a private snapshot
so preview and confirmation read the same bytes. The preview names each incoming
slot and any save it replaces. Import selected slots or replace the card; the
shared core creates a backup before writing. Backups can be restored from the
same panel. No import is applied just by choosing a file.

The game's disc serial must match (for example NTSC-U to NTSC-U). Another game's
or region's saves, damaged data and unsafe archive paths are refused by the same
core checks used on desktop. Local handoff paths are confined to the app's own
save-transfer area. The archive contains saves and their companion card files,
not the game disc or touch-control layout. Transfer while the launcher is open;
the game is not running against its memory card at that point.

## Controller navigation

The launcher reads connected extended gamepads through Apple's GameController
framework, including DualSense and Xbox controllers, and forwards the same
button events as Android to the shared `launcher/src/lib/pad.ts` navigation.
The UIKit root is a `GCEventViewController` with controller UI interaction
disabled, so inputs reach the profiles instead of WebKit's responder chain.
It does not require a touch to activate WebKit's Gamepad API.

| Control | Launcher action |
| --- | --- |
| D-pad or left stick | Move focus |
| Cross / A, or Menu | Activate the focused control |
| Circle / B | Close a menu/dialog, then return to the library |
| L1/R1 / LB/RB | Previous/next tab |
| Triangle / Y | Open available context actions |

A white outline with a dark border marks the controller target independently
of the opened game. This target remains visible and actionable if WebKit
declines programmatic DOM focus; touching the interface clears it.

Select fields cycle through choices with Cross/A or left/right; they do not
open a system picker that cannot receive these navigation events. Files and
confirmation dialogs retain their native interface and may require touch.
Native navigation pauses while these dialogs are open or the app is inactive.
Held buttons must be released before they act again after a dialog or app
transition. Controller polling stops before handing the engine to SDL, so
launcher navigation cannot consume gameplay input.

## Checks

The inactive workflow template in `docs/port/ios-sideload.yml.example` builds without a disc or signing account. To enable it, copy it into `.github/workflows/ios-sideload.yml` in a repository with Actions enabled.
A push to the WIP branch checks the build only. Manual dispatch, when enabled
on the default branch, also keeps the unsigned IPA as a short-lived artifact.
Use the local build above when the workflow is available only on a branch.

Run `python3 -m unittest discover -s port/ios` and
`python3 -m unittest discover -s tools -p test_build_ios.py` at the root.
In `launcher`, run `yarn test`, `yarn test:android e2e/ios.test.ts` with
Playwright Chromium installed, and `cargo test --locked -p openrac-launcher-ios`.
The browser test simulates Files on phone and tablet layouts. Check a real
signed build on both devices for first import, cancellation, launch,
controller navigation, touch controls and save transfer before release.
