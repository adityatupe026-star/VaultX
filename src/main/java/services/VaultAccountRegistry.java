package services;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Owns local account names, the account index, and per-account vault paths. */
final class VaultAccountRegistry {
    static final String LEGACY_ACCOUNT_ID = "legacy";
    static final int MAX_ACCOUNTS = 1_000;
    private static final String INDEX_FORMAT = "vaultx-accounts";
    private static final int INDEX_VERSION = 1;
    private static final String DELETE_PREFIX = ".vaultx-deleting-";

    private final ObjectMapper mapper;
    private final Path legacyVaultPath;
    private final Path vaultDirectory;
    private final Path accountIndexPath;
    private final VaultDocumentFiles files;

    VaultAccountRegistry(ObjectMapper mapper, Path legacyVaultPath, Path vaultDirectory, VaultDocumentFiles files) {
        this.mapper = mapper;
        this.legacyVaultPath = legacyVaultPath;
        this.vaultDirectory = vaultDirectory;
        this.accountIndexPath = vaultDirectory.resolve("accounts.json");
        this.files = files;
    }

    List<Map<String, Object>> currentAccounts() {
        List<Map<String, Object>> accounts = readAccountIndex();
        recoverPendingDeletes(accounts);
        return accounts;
    }

    Map<String, Object> findAccount(List<Map<String, Object>> accounts, String id) {
        if (id == null || id.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Account ID is required");
        }
        return accounts.stream().filter(entry -> id.equals(entry.get("id"))).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Local account not found"));
    }

    Map<String, Object> accountSummary(Map<String, Object> entry) {
        String id = VaultDocumentValidator.stringValue(entry.get("id"), "account ID");
        Path path = accountPath(id);
        return Map.of(
                "id", id,
                "name", VaultDocumentValidator.stringValue(entry.get("name"), "account name"),
                "createdAt", VaultDocumentValidator.stringValue(entry.get("createdAt"), "account creation date"),
                "fileName", path.getFileName().toString(),
                "path", path.toString()
        );
    }

    Map<String, Object> accountIndexEntry(String id, String name) {
        return accountIndexEntry(id, name, java.time.Instant.now().toString());
    }

    Path accountPath(String id) {
        if (LEGACY_ACCOUNT_ID.equals(id)) return legacyVaultPath;
        validateAccountId(id);
        return vaultDirectory.resolve(id + ".vaultx");
    }

    void writeAccountIndex(List<Map<String, Object>> accounts) {
        files.writeJsonAtomically(accountIndexPath, Map.of(
                "format", INDEX_FORMAT,
                "version", INDEX_VERSION,
                "accounts", accounts
        ));
    }

    static String requireAccountName(String name) {
        if (name == null || name.isBlank() || name.trim().length() > 60) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Account name must be between 1 and 60 characters");
        }
        return name.trim();
    }

    static void ensureUniqueName(List<Map<String, Object>> accounts, String name) {
        boolean exists = accounts.stream().anyMatch(entry -> name.equalsIgnoreCase(String.valueOf(entry.get("name"))));
        if (exists) throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that name already exists");
    }

    private List<Map<String, Object>> readAccountIndex() {
        if (!Files.isRegularFile(accountIndexPath)) {
            if (!Files.isRegularFile(legacyVaultPath)) return new ArrayList<>();
            Map<String, Object> existingVault = files.readVault(legacyVaultPath);
            Map<String, Object> legacyAccount = accountIndexEntry(LEGACY_ACCOUNT_ID, "My Vault");
            Object createdAt = existingVault.get("createdAt");
            if (createdAt instanceof String value && !value.isBlank()) legacyAccount.put("createdAt", value);
            List<Map<String, Object>> migrated = List.of(legacyAccount);
            writeAccountIndex(migrated);
            return new ArrayList<>(migrated);
        }

        try {
            Map<String, Object> index = mapper.readValue(accountIndexPath.toFile(), new TypeReference<>() { });
            Object entriesValue = index.get("accounts");
            if (!INDEX_FORMAT.equals(index.get("format"))
                    || !(index.get("version") instanceof Number version)
                    || version.intValue() != INDEX_VERSION
                    || !(entriesValue instanceof List<?> entries)
                    || entries.size() > MAX_ACCOUNTS) {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "The local account list is invalid");
            }
            List<Map<String, Object>> accounts = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            Set<String> names = new HashSet<>();
            for (Object entry : entries) {
                if (!(entry instanceof Map<?, ?> map)) {
                    throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "The local account list is invalid");
                }
                String id = VaultDocumentValidator.stringValue(map.get("id"), "account ID");
                validateAccountId(id);
                String name = requireAccountName(VaultDocumentValidator.stringValue(map.get("name"), "account name"));
                String createdAt = VaultDocumentValidator.stringValue(map.get("createdAt"), "account creation date");
                if (!ids.add(id) || !names.add(name.toLowerCase(Locale.ROOT))) {
                    throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "The local account list has duplicates");
                }
                accounts.add(accountIndexEntry(id, name, createdAt));
            }
            if (accounts.isEmpty() && Files.isRegularFile(legacyVaultPath)) {
                Map<String, Object> existingVault = files.readVault(legacyVaultPath);
                Map<String, Object> legacyAccount = accountIndexEntry(LEGACY_ACCOUNT_ID, "My Vault");
                Object createdAt = existingVault.get("createdAt");
                if (createdAt instanceof String value && !value.isBlank()) legacyAccount.put("createdAt", value);
                accounts.add(legacyAccount);
                writeAccountIndex(accounts);
            }
            return accounts;
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not read the local account list", exception);
        }
    }

    private void recoverPendingDeletes(List<Map<String, Object>> accounts) {
        if (!Files.isDirectory(vaultDirectory)) return;
        Set<String> activeIds = new HashSet<>();
        for (Map<String, Object> account : accounts) activeIds.add(String.valueOf(account.get("id")));
        try (DirectoryStream<Path> pending = Files.newDirectoryStream(vaultDirectory, DELETE_PREFIX + "*.tmp")) {
            for (Path tombstone : pending) {
                String fileName = tombstone.getFileName().toString();
                String id = fileName.substring(DELETE_PREFIX.length(), fileName.length() - ".tmp".length());
                Path original = accountPath(id);
                if (activeIds.contains(id) && !Files.exists(original)) files.move(tombstone, original, false);
                else Files.deleteIfExists(tombstone);
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not recover the local account files", exception);
        }
    }

    private Map<String, Object> accountIndexEntry(String id, String name, String createdAt) {
        return new java.util.LinkedHashMap<>(Map.of("id", id, "name", name, "createdAt", createdAt));
    }

    private static void validateAccountId(String id) {
        if (LEGACY_ACCOUNT_ID.equals(id)) return;
        try {
            UUID.fromString(id);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid local account ID");
        }
    }
}
