# VaultX Local

VaultX Local is a desktop-style password vault that runs on your own computer. It stores passwords, payment-card details, and API keys in encrypted files in a local folder. A browser frontend provides the interface; a Java 21 / Spring Boot application serves that frontend and reads or writes the encrypted files.

**Your master password and decrypted private values stay in the browser.** The browser encrypts private fields before sending a vault document to the local Java app. The app binds to `127.0.0.1` and stores the document on this device.

## Contents

- [What VaultX does](#what-vaultx-does)
- [Requirements](#requirements)
- [Start VaultX in IntelliJ](#start-vaultx-in-intellij)
- [Run and package with Maven](#run-and-package-with-maven)
- [First use](#first-use)
- [Features and workflows](#features-and-workflows)
- [Architecture](#architecture)
- [Local data and file formats](#local-data-and-file-formats)
- [Encryption and security](#encryption-and-security)
- [Backups and restore](#backups-and-restore)
- [Configuration](#configuration)
- [Local API reference](#local-api-reference)
- [Validation and storage behavior](#validation-and-storage-behavior)
- [Troubleshooting](#troubleshooting)
- [Developer notes](#developer-notes)
- [Project documentation](#project-documentation)

## What VaultX does

VaultX keeps related credentials in one searchable local vault. You can create multiple named vault accounts on one computer. Each account has its own master password, encryption salt, settings, and `.vaultx` file.

| Information | Examples | Stored as |
| --- | --- | --- |
| Password record | Personal email, website login | Username and password encrypted; item name and website searchable |
| Payment card | Everyday card | Cardholder, number, expiry, and security code encrypted; card name visible |
| API key | Production token | Key encrypted; item name and service label visible |

The frontend and backend are served together by the Java application. There is no separate frontend server to start.

### Current feature set

- Local account creation, account selection, unlock, lock, account switching, and account deletion.
- Add, edit, search, favorite, reveal, copy, and delete password, card, and API-key records.
- Strong password generation using the browser's cryptographic random number generator. Available lengths are 16, 20, 24, and 32 characters.
- Browser-side AES-256-GCM encryption and version 2 HMAC-SHA-256 integrity checks.
- Adjustable idle locking, hidden-tab locking, and best-effort clipboard clearing.
- Encrypted backup export and password-checked backup restore.
- Local file validation and atomic file replacement.
- **Sync** and **Set up 2FA** controls that open compact “Coming soon” notices. These controls are placeholders; current vault data stays on this device.

### Technology summary

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend | HTML, CSS, browser JavaScript modules | Screens, forms, record list/detail, local API calls |
| Browser security | Web Crypto API | PBKDF2 key derivation, AES-GCM encryption, HMAC verification, secure random values |
| Backend | Java 21, Spring Boot 3.4.4, Spring Web | Serves the frontend and exposes the local JSON API |
| Embedded web server | Spring Boot's embedded Tomcat | Hosts the app at `127.0.0.1:8080` by default |
| Persistence | JSON files in the local user-selected folder | Account index and encrypted vault documents |
| Build | Maven, configured by `pom.xml` | Resolves Java dependencies, compiles Java, copies frontend assets |

## Requirements

- **Java 21 or newer JDK**. The project compiles against Java 21; a newer JDK can run it as long as IntelliJ/Maven uses Java 21 compatibility.
- **IntelliJ IDEA** for the simplest setup when Maven is not installed separately.
- A modern browser with Web Crypto support, such as a current version of Chrome, Edge, or Firefox.
- Internet access may be needed the first time IntelliJ resolves Maven dependencies. Once dependencies are cached, the app itself runs locally.

The source is a Maven project described by `pom.xml`. IntelliJ includes Maven integration, so you can import and run this project without installing a system-wide `mvn` command. The repository does not require a separate frontend package manager.

## Start VaultX in IntelliJ

These steps start both the frontend and backend from the same Java process.

1. Start IntelliJ IDEA.
2. Select **File → Open** and choose the project folder:

   ```text
   D:\VaultX 2
   ```

3. If IntelliJ asks how to open the project, open it as a project and trust the project files.
4. Open **File → Project Structure → Project** and set **Project SDK** to Java 21 or newer. Java 21 is the project language/API target. If your JDK does not appear, add the folder containing it.
5. IntelliJ should detect `pom.xml` and import the Maven project. Accept the import and wait for dependency resolution and indexing to finish. You can use the Maven tool window's reload action if the project has not imported.
6. Open this source file:

   ```text
   src/main/java/app/App.java
   ```

7. Click the green run icon next to `main`, or right-click the file and choose **Run 'App.main()'**. If IntelliJ asks for a run configuration, use `app.App` and the VaultX Local module classpath.
8. Wait for the run console to show that Spring Boot started and Tomcat is listening on port `8080`.
9. Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/) in your browser.
10. To check the backend independently, open [http://127.0.0.1:8080/api/health](http://127.0.0.1:8080/api/health). It should return `status: ok` and `storage: local-encrypted-file`.
11. On the app page, choose **Create account**, enter a local account name, and set a master password of at least 12 characters. Later, use **Log in** to select and unlock the account.

When frontend files change, stop and restart the application if needed, then hard-refresh the browser with **Ctrl+F5** so it loads the updated static files.

### Stop VaultX

Click IntelliJ's red **Stop** square in the Run window. The application stops; your encrypted vault files remain in their local data folder.

## Run and package with Maven

These optional command-line commands require Maven to be available on `PATH`. If you do not have Maven installed, use the IntelliJ steps above; IntelliJ can import and run the Maven project with its bundled Maven integration.

Start the development server:

```powershell
mvn spring-boot:run
```

Compile and package a runnable JAR:

```powershell
mvn clean package
```

Run the packaged application:

```powershell
java -jar target/vaultx-local-1.0.0.jar
```

The Maven build compiles the Java sources and copies `Frontend/vaultx` into the application classpath under `static/`. The JAR serves the frontend and the API from the same address.

## First use

### Create your first local account

1. On the access screen, choose **Create account**.
2. Enter a name for this local vault, such as `Personal`.
3. Enter a master password with at least 12 characters and enter it again to confirm.
4. Choose **Create local account**.

The master password is not stored in the account index or sent to the Java backend. It derives the browser encryption keys needed to unlock the account later.

### Log in later

1. Choose **Log in**.
2. Select the local account name.
3. Enter that vault's master password and choose **Log in securely**.

The password unlocks only the selected local account. A forgotten master password cannot be reset to recover its encrypted values; keep a safe copy of the password and an encrypted backup.

### Create another account

Use **Create account** on the access screen to create another named vault. Each account is separate and has its own master password and encrypted vault document.

## Features and workflows

### Passwords

A password record has a readable name, optional website, optional username or email, and password. The username/email and password are encrypted together as private data. The record name and website are visible in the locked list and searchable.

When adding or editing a password, use **Generate strong password** to create a value with the browser's cryptographic random number generator. Choose 16, 20, 24, or 32 characters. Generated values are shown in the form so you can review them before saving.

### Payment cards

A card record has a readable card name. The encrypted private fields are cardholder name, card number, expiry month, expiry year, and security code. The form requires each field, constrains the expiry month to 1–12 and year to 2000–9999, and checks that the normalized card number contains 12–19 digits and the security code contains 3–4 digits before saving. These details remain hidden in the record panel until you choose to reveal or copy them.

### API keys

An API-key record has a readable name, a required service label, and an encrypted API-key value. The name and service label can be searched while the vault is locked; the key value stays encrypted.

### Search, filters, and favorites

- Use the search box to match item names, website labels, and API service labels. Search works on readable metadata and does not decrypt private fields.
- Use the sidebar filters for all items, favorites, passwords, cards, or API keys.
- Select the star on a record to add or remove it from Favorites.
- Select a record row to open its detail panel.

### Keyboard shortcuts

When the app is open and focus is not inside a text field:

| Key | Action |
| --- | --- |
| `/` | Focus the search box |
| `N` | Open the new-item form |
| `L` | Lock the vault |
| `Esc` | Close a notice or modal, or close the selected detail panel |

### Reveal and copy

Private values appear as hidden placeholders in a record detail panel. Choose **Show private details** to decrypt and display that record in the current browser session. Choose **Hide private details** when finished. Copy controls decrypt the requested field, copy it through the browser clipboard API, then clear it from the visible details.

Clipboard clearing is best-effort. When its timer runs, VaultX first checks whether the clipboard still contains the value VaultX copied; if the user has copied something else since then, VaultX leaves the newer clipboard value alone. Browser permission and focus rules can affect clipboard access.

### Settings and locking

Settings are stored with the selected encrypted vault document, and the version 2 integrity check covers them.

| Setting | Default | Allowed range | Behavior |
| --- | ---: | ---: | --- |
| Auto-lock after inactivity | 10 minutes | 1–120 minutes | Locks after a period without activity |
| Lock when the tab is hidden | 30 seconds | 0–3600 seconds | Locks after the browser tab stays hidden; 0 disables this timer |
| Clear copied value after | 30 seconds | 0–3600 seconds | Tries to clear the copied value if it is still in the clipboard; 0 disables this timer |

Use **Lock vault** to clear the unlocked session and return to the local account screen. Locking clears the in-memory key references and displayed decrypted values. Settings also provides **Lock and switch account**.

Deleting a record asks for confirmation. Deleting an account removes that account's local vault file; the UI asks for confirmation and requires you to type the account name. Export an encrypted backup before deleting an account if you may need its contents later.

### Sync and two-factor authentication

The **Sync** control and **Set up 2FA** button currently open a small notice explaining that the feature is coming soon. The app does not currently synchronize vault data or configure a second authentication factor. Vault files remain on the configured local device path.

## Architecture

VaultX has two main runtime parts: browser-side encryption and a Java local-file API.

```text
Browser UI (Frontend/vaultx)
   ├── derives keys with Web Crypto
   ├── encrypts private record fields
   ├── verifies the vault integrity MAC on unlock
   └── sends/receives encrypted vault documents
                    │
                    ▼
Spring Boot app (127.0.0.1:8080)
   ├── serves index.html and App.js from /static
   ├── exposes /api routes
   ├── validates vault document structure
   └── writes account index and vault documents to disk
```

The Spring application does not receive the master password or plaintext private record values. The browser does not need an account on a remote service; the account picker reads local account summaries from the Java API.

### Java packages and services

| File | Responsibility |
| --- | --- |
| `src/main/java/app/App.java` | Spring Boot entry point; scans the `app` and `services` packages |
| `src/main/java/app/api/LocalVaultController.java` | HTTP controller for health, account list, create/read/update/delete |
| `src/main/java/services/VaultFileStore.java` | Coordinates account and vault file operations |
| `src/main/java/services/VaultAccountRegistry.java` | Validates names and IDs; reads/writes `accounts.json`; resolves account paths |
| `src/main/java/services/VaultDocumentFiles.java` | Reads JSON, writes atomically, creates migration backups, applies supported file permissions |
| `src/main/java/services/VaultDocumentValidator.java` | Checks supported vault versions, records, settings, KDF values, encrypted envelopes, and MAC shape |

### Frontend files

- `Frontend/vaultx/index.html` contains the page structure, app shell, dialogs, and responsive CSS.
- `Frontend/vaultx/App.js` contains browser UI behavior, Web Crypto operations, record workflows, account API calls, lock timers, backup flows, and the password generator.
- `Frontend/vaultx/assets/logo.png` is the app logo asset.

The `pom.xml` resource configuration copies `Frontend/vaultx` to `static/` during the Maven build. `target/` is generated output; edit the files under `Frontend/vaultx` and `src/` as the source of truth.

## Local data and file formats

### Default local folder

VaultX uses the Java user home directory by default. On Windows, the default is normally:

```text
%USERPROFILE%\.vaultx\
```

Files in that folder:

| File | Contents |
| --- | --- |
| `vaultx.vaultx` | The first local account's encrypted vault document |
| `<account-uuid>.vaultx` | One encrypted vault document for each additional account |
| `accounts.json` | Local account names, IDs, and creation times for the account picker |
| `*.v1-<uuid>.bak` | Original vault bytes preserved before a version 1 to version 2 migration |
| `.vaultx-*.tmp` | Temporary file used while saving atomically; normally removed after the save |
| `.vaultx-deleting-<account-id>.tmp` | Temporary marker used while an account is removed from the index and its file |

The first account uses the configured `vaultx.file` path. If it is the default path, the ID is `legacy` and the file is `vaultx.vaultx`. Further accounts use UUID IDs and separate `.vaultx` files in the same directory. Account deletion uses a temporary tombstone name while updating the account index so an interrupted delete can be recovered.

The account index is for local account discovery only. It contains account labels and IDs, not master passwords or decrypted records. It is version 1 JSON and is separate from the vault document format version.

If the configured base vault file already exists before `accounts.json` is created, VaultX registers that file in the account index under the name `My Vault` and keeps using the same file path. On a successful unlock, a supported version 1 vault document is upgraded using the backup procedure described below.

### Vault document fields

A vault document has this general structure (the cryptographic values are shortened placeholders):

```json
{
  "format": "vaultx-local",
  "version": 2,
  "kdf": {
    "algorithm": "PBKDF2-SHA256",
    "iterations": 600000,
    "salt": "base64-encoded 16-byte random salt"
  },
  "verifier": { "iv": "base64", "ciphertext": "base64" },
  "settings": {
    "autoLockMinutes": 10,
    "lockOnHiddenSeconds": 30,
    "clipboardClearSeconds": 30
  },
  "createdAt": "ISO-8601 timestamp",
  "updatedAt": "ISO-8601 timestamp",
  "records": [
    {
      "id": "UUID",
      "type": "password",
      "name": "Personal email",
      "favorite": false,
      "createdAt": "ISO-8601 timestamp",
      "updatedAt": "ISO-8601 timestamp",
      "metadata": { "website": "example.com" },
      "secret": { "iv": "base64", "ciphertext": "base64" }
    }
  ],
  "mac": "base64 HMAC-SHA-256"
}
```

`records[].secret` contains encrypted JSON for that record's private fields. `metadata` contains only information the UI needs to list and search while locked. The browser adds a new random AES-GCM nonce when it encrypts a private record payload.

## Encryption and security

### Key creation and unlock

1. On account creation, the browser uses the cryptographic random number generator to create a 16-byte per-vault salt.
2. It derives a 256-bit AES key from the master password with PBKDF2-HMAC-SHA-256 and 600,000 iterations.
3. It derives a separate 256-bit HMAC key from the same password using the salt plus the purpose label `vaultx:metadata-mac:v2`.
4. It encrypts the verifier text `VaultX local vault verification v1` with AES-GCM and AAD `vaultx:verifier:v1`, then stores only the verifier's nonce and ciphertext.
5. During unlock, the browser derives the keys again and decrypts the verifier. Version 2 vaults then have their HMAC checked before records are displayed.

The AES key and HMAC key are non-extractable Web Crypto keys held in browser memory while the vault is unlocked. They are not written to browser local storage.

### Record encryption

- Private payloads use AES-256-GCM with a fresh 12-byte random nonce for each encryption.
- The encrypted data includes the authentication tag provided by GCM.
- Additional authenticated data (AAD) is `vaultx:record:<record UUID>:<record type>:v1`. It binds ciphertext to its record ID and type, so moving ciphertext to a different record will fail authentication.
- For version 2, HMAC-SHA-256 covers canonical JSON of all vault fields except `mac`. Object keys are recursively sorted and arrays preserve their order.
- The HMAC detects edits to both encrypted document contents and readable metadata/settings. It does not encrypt metadata.

### What is private and what is visible

The following record values are encrypted: usernames and passwords, cardholder and card details, and API-key values. The following fields are readable in the local file: account names, item names, item types, favorite flags, dates, selected nonsecret labels such as website/service, security settings, encrypted payload length, and file structure. This lets the locked UI show and search record labels without decrypting secrets.

The Java app validates the file's structure, but it does not know the master password or derived keys, so HMAC value verification happens in the browser. The server accepts only local connections by binding to `127.0.0.1`.

### Current security behavior and limits

- New master passwords must be at least 12 characters. Choose a strong, unique password.
- Wrong-password attempts trigger increasing delays in browser memory: 1, 2, 4, 8, 16, 32, then up to 60 seconds. The delay resets after successful unlock and is not an offline defense if someone has a copy of the vault file.
- VaultX cannot recover a forgotten master password because it does not store a password reset secret.
- Clipboard clearing depends on browser clipboard permissions and is best-effort.
- Local encryption protects private file contents, while readable metadata remains available to anyone who can read the files on disk.
- The master password protects encryption in the browser; it is not an API account login. The loopback JSON API does not require an application token and exposes operations on encrypted vault files to clients that can reach the local port. Keep the operating-system account and vault folder protected.
- Sync and 2FA are displayed as coming soon and are not part of the current encryption or login flow.

## Backups and restore

### Export an encrypted backup

1. Unlock the account.
2. Open **Settings → Export encrypted backup**.
3. Save the downloaded `<account-name>-backup-YYYY-MM-DD.vaultx` file somewhere separate from the live vault folder.

The backup contains the full vault document, including encrypted private payloads and readable metadata. It does not contain a plaintext export of passwords or card details.

### Restore a backup

1. Unlock the account that will receive the backup.
2. Open **Settings → Restore backup** and choose a `.vaultx` or JSON file.
3. Enter the master password associated with the selected backup. The browser verifies the backup's password verifier and integrity MAC locally.
4. Confirm replacement of the current account.

Restoring replaces the active account's vault document with the selected backup. The restored vault's master password is the password associated with that backup. Make an encrypted backup of the active account first if you may need its current contents.

### Version 1 file migration

VaultX can read supported version 1 vault files. After a successful password check, the browser adds the current default settings and version 2 integrity MAC. Before the Java app saves the upgraded document, it writes an unchanged copy of the original bytes to a unique `.v1-<uuid>.bak` file. If the backup cannot be created, the upgrade write does not proceed. Version 2 vault documents are not downgraded through the update API. Version 1 files have no metadata MAC, so migration signs the contents as they exist at unlock time; it cannot detect edits to readable version 1 metadata made before that migration.

## Configuration

Configuration is in `src/main/resources/application.properties`:

| Property | Default | Purpose |
| --- | --- | --- |
| `server.address` | `127.0.0.1` | Local-only bind address |
| `server.port` | `8080` | Browser/API port |
| `server.error.include-message` | `never` | Default error response does not include exception messages |
| `server.error.include-stacktrace` | `never` | Default error response does not include stack traces |
| `vaultx.file` | `${user.home}/.vaultx/vaultx.vaultx` | First-account vault file and base folder for account files |
| `spring.servlet.multipart.max-file-size` | `25MB` | Spring multipart upload cap |
| `spring.servlet.multipart.max-request-size` | `25MB` | Spring multipart request cap |

The current frontend sends JSON vault documents. `VaultDocumentFiles` separately enforces the 25 MiB serialized vault-file limit when it reads or writes an account file.

Set the environment variable `VAULTX_FILE` to change the base vault path. For example, in PowerShell before starting from that terminal:

```powershell
$env:VAULTX_FILE = 'D:\VaultXData\vaultx.vaultx'
mvn spring-boot:run
```

For IntelliJ, set the variable in **Run → Edit Configurations → Environment variables**, then restart the application. The value is a file path, not a directory path; VaultX places `accounts.json` and additional account files beside it.

To change the web port, edit `server.port` and open `http://127.0.0.1:<port>/`. Keep `server.address` on `127.0.0.1` for local-only use.

## Local API reference

The frontend calls the same-origin API at `http://127.0.0.1:8080/api`. Request and response bodies are JSON. Account read/write routes handle encrypted vault documents.

| Method | Route | Success | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | `200` | Returns local app status and storage type |
| `GET` | `/api/vault/accounts` | `200` | Returns `{ "accounts": [...] }` summaries |
| `POST` | `/api/vault/accounts` | `201` | Creates an account from `{ "name": "...", "vault": { ... } }` |
| `GET` | `/api/vault/accounts/{accountId}` | `200` | Returns the selected encrypted vault document |
| `PUT` | `/api/vault/accounts/{accountId}` | `200` | Validates and replaces the selected vault document |
| `DELETE` | `/api/vault/accounts/{accountId}` | `204` | Removes the selected account and file |

An account summary contains `id`, `name`, `createdAt`, `fileName`, and the local `path`. The API never returns decrypted private values.

Example health response:

```json
{
  "status": "ok",
  "storage": "local-encrypted-file"
}
```

Example account-list response:

```json
{
  "accounts": [
    {
      "id": "legacy",
      "name": "Personal",
      "createdAt": "2026-12-03T10:00:00Z",
      "fileName": "vaultx.vaultx",
      "path": "C:\\Users\\YourName\\.vaultx\\vaultx.vaultx"
    }
  ]
}
```

`POST` requires an encrypted version 2 vault for a new account. `PUT` takes a complete replacement document; it is used for item changes, settings changes, restore, and the supported migration. `DELETE` is normally called after the UI's account-name confirmation.

### Common API errors

| Status | Typical reason |
| ---: | --- |
| `400` | Malformed request, unsupported format, invalid record, or out-of-range setting |
| `404` | The requested local account or vault file does not exist |
| `409` | Duplicate account name, account/file conflict, account limit reached, or a version downgrade request |
| `413` | Vault document exceeds the file-size limit |
| `500` | The local account index or file operation could not be completed |

## Validation and storage behavior

The backend checks the document format before writing it. Current limits include:

| Check | Limit or accepted value |
| --- | --- |
| Accounts in `accounts.json` | Up to 1,000 |
| Records in one vault | Up to 10,000 |
| Vault file read/write size | Up to 25 MiB |
| Vault formats | Version 1 and version 2 |
| New account format | Version 2 |
| KDF | `PBKDF2-SHA256`, 100,000–2,000,000 accepted iterations |
| KDF salt | Exactly 16 decoded bytes |
| AES-GCM nonce | Exactly 12 decoded bytes |
| Encrypted payload | 16 bytes–1,000,000 bytes per envelope |
| Record ID | UUID, unique within the vault |
| Record type | `password`, `card`, or `apiKey` |
| Account name | 1–60 characters, unique without case sensitivity |
| Record name | 1–120 characters |

For version 2, all three settings must be present and within their documented ranges. The MAC field must be valid base64 containing 32 bytes. The Java app validates the MAC's structure; the browser validates its cryptographic value on unlock.

Vault documents are written to a temporary file in the same directory and moved into place atomically when the filesystem supports atomic moves. A fallback move is used when atomic moves are unavailable. The document file and parent folder receive owner-only POSIX permissions where supported; on Windows, access is governed by the containing folder's Windows ACLs.

Account names are unique case-insensitively. Account file IDs are either `legacy` for the first/default file or UUIDs. The Java app limits account count, validates account IDs, and rolls back account create/delete index updates when a file operation fails.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| “Local app unavailable” on the access screen | Start `app.App` in IntelliJ, wait for the Spring Boot startup message, then reload `http://127.0.0.1:8080/`. |
| Browser cannot open the page | Confirm the Run console shows port `8080`; if another program uses it, stop that program or change `server.port`. |
| Port 8080 is already in use | Change `server.port` in `application.properties`, restart, and open the new localhost port. |
| Updated frontend is not visible | Stop and restart the app so updated static resources are served, then press **Ctrl+F5** in the browser. |
| IntelliJ shows red imports or cannot find Spring classes | Verify the Project SDK is Java 21, reload Maven from the Maven tool window, and wait for dependency resolution. |
| Sign-up or saving reports a file error | Check that the configured vault folder is writable and that `VAULTX_FILE` points to a file path. Java creates the parent folder when it saves. |
| An account list looks different from expected | Check **Settings → Vault file** and `VAULTX_FILE`; a different base file selects a different local data folder. |
| A master password does not unlock a vault | Check the selected account, exact password, keyboard layout, and Caps Lock. VaultX has no master-password reset that can decrypt existing data. |
| A backup is rejected | Confirm the file is a VaultX `.vaultx`/JSON backup and enter the master password used for that backup. |
| Copy does not work | Use a supported browser on the local `127.0.0.1` origin and allow clipboard access when prompted. |

The account file path is shown in Settings. `accounts.json` and all account vault files are stored beside that configured path.

## Developer notes

- Main application: `src/main/java/app/App.java`.
- API routes: `src/main/java/app/api/LocalVaultController.java`.
- Frontend sources: `Frontend/vaultx/index.html` and `Frontend/vaultx/App.js`.
- Maven and static-resource setup: `pom.xml`.
- Runtime configuration: `src/main/resources/application.properties`.
- Generated classes and copied static files: `target/`.
- Storage records are JavaScript objects serialized as JSON; private fields must stay in each record's encrypted `secret` payload.
- If a future change adds a private field, put it in the encrypted payload and update the browser form/encryption flow. Keep only searchable, explicitly nonsecret fields in `metadata`.
- If changing the vault document structure, update the browser validator, Java validator, integrity canonicalization assumptions, version migration, backup/restore validation, and this documentation together.
- Keep the backend bound to loopback and keep frontend assets local. Do not log master passwords, decrypted values, or complete secret payloads.

## Project documentation

- [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) maps the folders and explains how the Java services and browser frontend fit together.
- [context.md](context.md) is a concise technical handoff for future coding work and AI assistants.
#   V a u l t X  
 