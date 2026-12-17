# Hotel Desk Offline update channel

Publish this folder as the root of the update repository. The installed app expects:

- `manifest.json`
- `bundles/hotel-desk-<version>.json`

Default embedded endpoint:

`https://raw.githubusercontent.com/nmnachman-lab/hotel-desk-offline-updates/main/manifest.json`

Build a future signed update from the app source with:

```bash
node tools/update-bundle.js build \
  --source ../1.20.0/content \
  --version 1.20.1 \
  --min-embedded 1.20.0 \
  --private ../private/update-signing-key.json \
  --out . \
  --notes "תיקוני באגים"
```

Never commit or upload `private/update-signing-key.json`. Back it up securely; installed apps trust only the matching public key embedded in the APK. The sample 1.20.0 bundle has the same version as the embedded app, so installed 1.20.0 correctly treats it as already up to date. Publish a higher version to deliver an update.
