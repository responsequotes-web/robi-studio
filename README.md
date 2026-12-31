# Robi Studio

A lightweight, mobile-first Roblox Studio style editor. No build step.

## Run it
1. Upload all files to your repository, keeping the folders.
2. Repository Settings > Pages > Deploy from a branch > `main` / root.
3. Open `https://responsequotes-web.github.io/robi-studio/`.

## Android APK
Every push to `main` builds `RobiStudio.apk` (Actions tab) and attaches it to a Release. It is a debug build for Android 10+ and needs internet (Three.js loads from a CDN). Uninstall the old version before installing a new one.

## Publishing
1. Cloudflare > Workers > create a Worker, paste `worker/proxy.js`, deploy.
2. Create an Open Cloud API key with `universe-places:write` (publishing live may also need `universe:publish`).
3. FILE > Publish to Roblox. Try `Saved` on a test place first.

**Publishing replaces the whole place.**

## Toolbox
Searches Roblox's official Creator Store through your proxy. Your API key needs `creator-store-product:read`. Audio can be added as a `Sound`. Models, meshes and decals can't be inserted yet; use Copy ID or open them on Roblox.

## Limits
- Imported geometry is not uploaded. Upload the model to Roblox, then paste its asset ID into `MeshId`, or the MeshPart is invisible.
- Play is simple box gravity, not Roblox physics.
- Materials look the same in the editor except Neon.
- Nothing is saved locally. Download the `.rbxlx` to keep your work (it can't be loaded back into Robi Studio).
