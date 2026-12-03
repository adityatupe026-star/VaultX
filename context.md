# VaultX Local — Project Context

## Product goal

VaultX is a personal password, payment-card, and API-key vault. It supports multiple named local accounts, each with an independent master password and `.vaultx` file. Account names and IDs live in a small local `accounts.json` index.

Keep the existing VaultX visual style and core tasks: create, search, favorite, view, copy, edit, and delete passwords, cards, and API keys. The first run creates a named local account; later runs let the user unlock an account or create another one.

## Architecture

- Java 21 / Spring Boot serves the frontend and local file API together as one application.
- The application binds to `127.0.0.1:8080` and stores account files in the local vault directory.
- `Frontend/vaultx/index.html` and `App.js` are copied to the static web root by Maven.
- The browser owns key derivation and field encryption through Web Crypto. The master password and cleartext secrets must never be sent to Java or written to local storage.
- The backend stores and returns vault documents containing ciphertext for private values and readable metadata; it never receives cleartext secrets. Default account file: `${user.home}/.vaultx/vaultx.vaultx`; additional UUID-named files, version 1 migration backups, and `accounts.json` live beside it. `VAULTX_FILE` overrides the default/legacy file path and therefore the local storage directory.
- The frontend loads from local static resources and uses no remote fonts, scripts, or CDNs.

## User flows and record fields

On launch, the access screen clearly offers **Log in** and **Create account** tabs. If no accounts exist, **Create account** is selected and **Log in** is disabled. Signup asks for an account name, a master password, and confirmation; creation requires at least 12 characters. The user can reveal or hide either password field. With existing accounts, **Log in** lets the user select a local account and enter its master password, while **Create account** creates another independent vault. A retry action appears if the local app API is unavailable. Unlock verifies the password by decrypting a known marker. Each account's non-extractable AES `CryptoKey` stays in browser memory only and unlock loads record metadata and ciphertext.

The UI supports account selection/creation/deletion, switching accounts by locking, listing, type filters, favorites, metadata search, add/edit/delete, secure password generation, copy, on-demand reveal, backup export, and confirmed backup restore. Account deletion requires a confirmation and typing the account name. Secrets are decrypted only when the user selects **Show private details**, **Edit**, or **Copy**. Settings default to idle auto-lock after 10 minutes, lock after the tab is hidden for 30 seconds, and best-effort clipboard clearing after 30 seconds. Auto-lock accepts 1–120 minutes; hidden-tab and clipboard timers accept 0–3600 seconds, where 0 disables that timer. Wrong-password attempts are delayed exponentially (1, 2, 4, 8, 16, 32, then 60 seconds) in browser memory only and reset after a successful unlock. This only slows casual guessing: anyone with the vault file can attempt offline guesses. Locking drops both CryptoKey references, clears decrypted state and account forms, empties the revealed-detail and modal DOM, and best-effort clears a copied value only when its current clipboard digest still matches the value VaultX copied. Search uses readable metadata only; it does not decrypt the vault.

| Record type | Readable metadata | Encrypted private payload |
| --- | --- | --- |
| Password | Name/alias, website, favorite, dates | Username or email and password |
| Card | Name/alias, favorite, dates | Cardholder, card number, expiry month/year, CVV |
| API key | Name/alias, service, favorite, dates | API key value |

Do not add secret values or PII to metadata. If a field should stay private, put it in that record's encrypted payload.

## Encryption and file format

The JSON document shape is:

```json
{
  "format": "vaultx-local",
  "version": 2,
  "kdf": { "algorithm": "PBKDF2-SHA256", "iterations": 600000, "salt": "base64" },
  "verifier": { "iv": "base64", "ciphertext": "base64" },
  "settings": { "autoLockMinutes": 10, "lockOnHiddenSeconds": 30, "clipboardClearSeconds": 30 },
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "records": [{
    "id": "UUID",
    "type": "password | card | apiKey",
    "name": "Readable alias",
    "favorite": false,
    "createdAt": "ISO-8601",
    "updatedAt": "ISO-8601",
    "metadata": {},
    "secret": { "iv": "base64", "ciphertext": "base64" }
  }],
  "mac": "base64 HMAC-SHA-256"
}
```

Use a random 16-byte KDF salt, PBKDF2-HMAC-SHA-256 with 600,000 iterations, and a 256-bit AES-GCM key. The verifier is the text `VaultX local vault verification v1`, encrypted with AAD `vaultx:verifier:v1`. Each record's private payload is JSON encrypted with a fresh 12-byte nonce and AAD `vaultx:record:<record UUID>:<record type>:v1`. AES-GCM authentication rejects a wrong password, altered ciphertext, or ciphertext moved to another record. The separate 256-bit HMAC key is derived in the browser with PBKDF2-HMAC-SHA-256 from the same master password and the vault salt concatenated with `vaultx:metadata-mac:v2`; the AES key derivation is unchanged. `mac` is HMAC-SHA-256 over UTF-8 canonical JSON of every vault property except `mac`, with object keys sorted recursively and array order preserved. This authenticates metadata and settings but does not encrypt them. The Java server validates the MAC's shape; the browser verifies its value after password verification and before displaying vault data.

Version 1 files remain readable. After a correct master password decrypts the verifier, the browser adds default settings, changes the document version to 2, signs it, and sends the new document. Before replacing a version 1 file with version 2, the Java store creates a unique sibling `<vault-name>.v1-<UUID>.bak` from the original bytes. If backup creation fails, the replacement is aborted. Version 2 files cannot be downgraded through the replace API. A v1 file had no metadata MAC, so this migration can authenticate its metadata only as it exists at migration time; it cannot detect older edits to v1 metadata.

The separate `accounts.json` index remains at version 1; only vault documents use version 2.

Record labels, record type, favorite state, dates, and explicitly nonsecret metadata remain readable in the file to support listing and search while locked. Password usernames/passwords, cardholder/number/expiry/CVV, and API key values belong in the encrypted payload. Never add secret values to metadata, logs, error messages, analytics, URLs, or browser local storage.

The master key stays in JavaScript memory only while unlocked. Reveal decrypts the selected record on demand. Hide, lock, and successful copy should clear cleartext from UI state as soon as practical. Clipboard clearing is best-effort and must not overwrite clipboard content the user has since changed.

## API contract

- `GET /api/health`: local app liveness and storage kind, not a database health check.
- `GET /api/vault/accounts`: list local account names and IDs; auto-register a preexisting single vault file as `My Vault` without changing that file.
- `POST /api/vault/accounts`: create a named local account and its encrypted vault file.
- `GET /api/vault/accounts/{id}`: read that account's encrypted vault document for browser unlock.
- `PUT /api/vault/accounts/{id}`: atomically replace that account's encrypted document after a client-side edit/import. It validates version 1 or 2 structure, validates version 2 settings and MAC shape, creates a `.bak` before a version 1→2 migration, and rejects version downgrades. The browser verifies the HMAC because the server never receives the master password or derived keys.
- `DELETE /api/vault/accounts/{id}`: remove that local account and its vault file after explicit UI confirmation.

`POST` takes `{name, vault}` and creates an account; it refuses duplicate names and never replaces an existing vault file. `PUT` takes a complete replacement document and is used for edits/restores. `GET` returns ciphertext and metadata, never cleartext. `VaultFileStore` validates account IDs and the document format, rejects malformed/duplicate record IDs, unknown types, invalid ciphertext envelopes, more than 10,000 records, and files larger than 25 MB. It writes via a temporary file and atomic replacement when supported. Existing single-file installs are registered in `accounts.json` as `My Vault`; the legacy file remains at its original path. Do not add CORS or a non-loopback bind.

## Data safety

- Never delete an existing vault as part of startup or schema/file migration.
- New account creation must fail if its target file already exists; it must not silently reset a vault.
- Backup export preserves encrypted secret payloads, but includes readable metadata; describe it accurately.
- Restore/import requires confirmation because it replaces the active file.
- A master-password reset cannot recover existing ciphertext. Explain this before creation.
- Metadata is not encrypted; do not place personal secrets there.
- A legacy `vaultx.vaultx` file is auto-listed as `My Vault` when the account index is first initialized; do not move, rewrite, or delete it during index migration.

## Build and run

Open `D:\VaultX 2` as a Maven project in IntelliJ, select a Java 21 SDK, allow the IDE to resolve `pom.xml`, run `app.App`, then visit `http://127.0.0.1:8080/`. Maven need not be installed separately for the IntelliJ workflow. `mvn spring-boot:run` is an optional command-line path when Maven is installed. Static assets are copied from `Frontend/vaultx` to `static` by the Maven resource configuration in `pom.xml`.

## Project map

- `src/main/java/app/App.java` — Spring Boot entry point.
- `src/main/java/app/api/LocalVaultController.java` — local health and file API routes.
- `src/main/java/services/VaultFileStore.java` — coordinates account operations across the storage helpers.
- `src/main/java/services/VaultAccountRegistry.java` — local account index, names, paths, and interrupted-delete recovery.
- `src/main/java/services/VaultDocumentFiles.java` — JSON file reads, atomic writes, backups, and filesystem permissions.
- `src/main/java/services/VaultDocumentValidator.java` — vault format and encrypted-envelope validation.
- `src/main/resources/application.properties` — loopback bind, port, and default file path.
- `Frontend/vaultx/index.html` — page layout/styles; no remote stylesheets or scripts.
- `Frontend/vaultx/App.js` — Web Crypto, forms, reveal/copy, local API calls, backup, and auto-lock.

## Maintenance notes

When changing the document schema, increment its `version` and add a non-destructive migration path. Do not make network calls for fonts, scripts, storage, telemetry, or sync. Keep secrets encrypted at rest and decrypted only in the browser on explicit user action.

## Current implementation

VaultX Local includes version 2 integrity checks, unlock throttling, per-vault lock preferences, hidden-tab locking, best-effort clipboard clearing, encrypted backup export and restore, and non-destructive version 1 migration. The local sidebar includes a Sync notice and Settings includes a two-factor authentication notice; both display “Coming soon” while data remains on this device.

The current Java storage layer is divided by responsibility across the account coordinator, account registry, document file operations, and document validator. See `PROJECT_STRUCTURE.md` for the file map and data flow.
