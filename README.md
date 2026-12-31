# Document Vault

An installable web app for keeping a family's documents in the family's own Google Drive, at no cost.
This repository holds only the app. No family names, documents, numbers or keys belong here.

- `docs/` is the built app that GitHub Pages serves (Settings > Pages > branch `main`, folder `/docs`).
- `server/` is the small Google Apps Script that runs inside the vault owner's Google account.
- `src/` is the app's source. `npm install`, `npm run build`, `npm test`, `npm run test:app`.
- `config.json` sets the app's name. `APP_URL` and `VAULT_FOLDER` are at the top of `server/Code.gs`.

## Setting up a vault (once per family)

Every family uses its own Google account; the same hosted app serves them all and never mixes them.

1. Sign in to the vault's Google account on a computer and open https://script.google.com > New project.
2. Project Settings > tick "Show appsscript.json manifest file in editor".
3. Replace `Code.gs` and `appsscript.json` with the files in `server/`. Save.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy, then authorise.
5. Open the web app address it shows and tap "Continue in the app" (on the phone: send yourself that link).
6. Tap "Send me the code", read it in the vault's Gmail, choose a PIN, and enter the family's names.
7. In the app: Access > Settings > "Check that everything works".

To update the server later: paste the new `Code.gs`, then Deploy > Manage deployments > Edit > New version. The address stays the same. The app itself updates on its own.
