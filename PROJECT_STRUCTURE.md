# VaultX Local project structure

This guide maps the source code and explains how a user action moves through VaultX. For setup, features, storage, and security details, see [README.md](README.md).

## Folder map

```text
VaultX 2/
├── Frontend/
│   └── vaultx/
│       ├── index.html                 App shell, page structure, and styles
│       ├── App.js                     Browser UI, vault logic, and local API client
│       └── assets/
│           └── logo.png               VaultX visual asset
├── src/
│   └── main/
│       ├── java/
│       │   ├── app/
│       │   │   ├── App.java           Spring Boot application entry point
│       │   │   └── api/
│       │   │       └── LocalVaultController.java  HTTP routes for local accounts
│       │   └── services/
│       │       ├── VaultFileStore.java          Account-operation coordinator
│       │       ├── VaultAccountRegistry.java    Account index and file paths
│       │       ├── VaultDocumentFiles.java      JSON reads, atomic writes, and backups
│       │       └── VaultDocumentValidator.java  Vault document format validation
│       └── resources/
│           └── application.properties  Local server and vault-file configuration
├── target/                              Generated build output
├── pom.xml                              Java dependencies, build, and static assets
├── README.md                            Main setup and product guide
├── PROJECT_STRUCTURE.md                 This architecture and source map
└── context.md                            Contributor and AI assistant handoff notes
```

`target/` is created by Maven or IntelliJ during compilation. It contains compiled classes and the static frontend copied for the runnable application; it is build output, not the source of truth.

## Java responsibilities

### `app.App`

Starts Spring Boot and scans the `app` and `services` packages for the controller and storage service.

### `app.api.LocalVaultController`

Defines the local HTTP API under `/api`. It validates the basic request shape and delegates account work to `VaultFileStore`. The API handles encrypted vault documents and does not derive keys or decrypt record values.

### `services.VaultFileStore`

Provides the public storage operations called by the controller: list, create, read, replace, and delete local accounts. It coordinates validation, file operations, and account-index updates, including rollback steps for multi-file operations.

### `services.VaultAccountRegistry`

Reads and writes `accounts.json`, validates account IDs and names, resolves each account to its vault file, creates account summaries, and recovers account files if an interrupted deletion left a temporary file.

### `services.VaultDocumentFiles`

Reads JSON vault documents, performs atomic file replacement, preserves a backup before a version 1 to version 2 upgrade, and applies owner-only POSIX file permissions where the filesystem supports them. Windows relies on the user's home-folder access controls.

### `services.VaultDocumentValidator`

Checks supported vault versions, key derivation settings, AES-GCM envelope shapes, record IDs and types, record counts, version 2 settings, and the integrity-check field's encoding and length.

## Frontend responsibilities

### `Frontend/vaultx/index.html`

Contains the authentication screen, app shell, sidebar, vault list, detail panel, modal containers, and responsive CSS. Spring serves it as `/`.

### `Frontend/vaultx/App.js`

Runs in the browser and provides:

- Local account selection, sign-up, login, and lock behavior.
- Web Crypto key derivation, AES-GCM encryption/decryption, and vault integrity checks.
- Create, edit, favorite, search, reveal, and copy interactions for passwords, cards, and API keys.
- Password generation, security preferences, encrypted backup export, and restore.
- Calls to the account API through the shared `request()` helper.
- Sync and two-factor “Coming soon” notices.

### `Frontend/vaultx/assets/logo.png`

Image asset available to the frontend.

## Data flow

```text
Browser user action
        │
        ├── Web Crypto encrypts private record fields in App.js
        │
        ▼
LocalVaultController (/api)
        │
        ▼
VaultFileStore
   ├── VaultDocumentValidator
   ├── VaultAccountRegistry ─── accounts.json
   └── VaultDocumentFiles ───── <account-id>.vaultx
```

Unlocking reverses the private-field path inside the browser: the browser derives keys from the master password, verifies the version 2 integrity value, and decrypts values only when requested. Spring serves the files and validates the document structure; it does not receive the master password or plaintext private fields.

## Configuration and storage

`src/main/resources/application.properties` binds Spring to `127.0.0.1:8080` and sets the default vault path to `${user.home}/.vaultx/vaultx.vaultx`. Set `VAULTX_FILE` to select another base vault file; all account files and `accounts.json` use that file's parent directory. See [README.md](README.md#data-location-and-backups) for Windows examples and backup steps.

`pom.xml` imports the Spring Boot 3.4.4 parent, targets Java 21, declares the Spring Web dependency, and copies `Frontend/vaultx` to the application classpath under `static/`.
