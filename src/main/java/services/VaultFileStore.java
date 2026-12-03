package services;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Coordinates account operations across the focused local storage services. */
@Component
public class VaultFileStore {
    private static final String DELETE_PREFIX = ".vaultx-deleting-";

    private final Path legacyVaultPath;
    private final VaultDocumentValidator validator;
    private final VaultDocumentFiles files;
    private final VaultAccountRegistry accounts;

    public VaultFileStore(ObjectMapper mapper, @Value("${vaultx.file}") String configuredPath) {
        this.legacyVaultPath = Path.of(configuredPath).toAbsolutePath().normalize();
        Path vaultDirectory = legacyVaultPath.getParent();
        if (vaultDirectory == null) throw new IllegalArgumentException("Vault file needs a parent directory");
        this.validator = new VaultDocumentValidator();
        this.files = new VaultDocumentFiles(mapper, vaultDirectory, validator);
        this.accounts = new VaultAccountRegistry(mapper, legacyVaultPath, vaultDirectory, files);
    }

    public synchronized List<Map<String, Object>> accounts() {
        return accounts.currentAccounts().stream().map(accounts::accountSummary).toList();
    }

    public synchronized Map<String, Object> createAccount(String name, Map<String, Object> vault) {
        String cleanName = VaultAccountRegistry.requireAccountName(name);
        List<Map<String, Object>> knownAccounts = accounts.currentAccounts();
        if (knownAccounts.size() >= VaultAccountRegistry.MAX_ACCOUNTS) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The local account limit has been reached");
        }
        VaultAccountRegistry.ensureUniqueName(knownAccounts, cleanName);
        validator.validate(vault);
        if (((Number) vault.get("version")).intValue() != VaultDocumentValidator.CURRENT_VERSION) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "New vaults must use the current format");
        }

        String id = knownAccounts.isEmpty() && !Files.exists(legacyVaultPath)
                ? VaultAccountRegistry.LEGACY_ACCOUNT_ID : UUID.randomUUID().toString();
        Path path = accounts.accountPath(id);
        if (Files.exists(path)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A vault file already exists for this account");
        }

        files.writeJsonAtomically(path, vault);
        List<Map<String, Object>> updatedAccounts = new ArrayList<>(knownAccounts);
        updatedAccounts.add(accounts.accountIndexEntry(id, cleanName));
        try {
            accounts.writeAccountIndex(updatedAccounts);
        } catch (RuntimeException exception) {
            try { Files.deleteIfExists(path); }
            catch (IOException cleanup) { exception.addSuppressed(cleanup); }
            throw exception;
        }
        return accounts.accountSummary(updatedAccounts.get(updatedAccounts.size() - 1));
    }

    public synchronized Map<String, Object> read(String accountId) {
        Map<String, Object> account = accounts.findAccount(accounts.currentAccounts(), accountId);
        return files.readVault(accounts.accountPath(VaultDocumentValidator.stringValue(account.get("id"), "account ID")));
    }

    public synchronized Map<String, Object> replace(String accountId, Map<String, Object> vault) {
        Map<String, Object> account = accounts.findAccount(accounts.currentAccounts(), accountId);
        Path path = accounts.accountPath(VaultDocumentValidator.stringValue(account.get("id"), "account ID"));
        if (!Files.isRegularFile(path)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The local vault file is missing");
        }
        validator.validate(vault);
        Map<String, Object> current = files.readVault(path);
        int currentVersion = ((Number) current.get("version")).intValue();
        int incomingVersion = ((Number) vault.get("version")).intValue();
        if (currentVersion == VaultDocumentValidator.CURRENT_VERSION && incomingVersion == 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vault format downgrade is not allowed");
        }
        if (currentVersion == 1 && incomingVersion == VaultDocumentValidator.CURRENT_VERSION) {
            files.backupBeforeUpgrade(path);
        }
        files.writeJsonAtomically(path, vault);
        return accounts.accountSummary(account);
    }

    public synchronized void deleteAccount(String accountId) {
        List<Map<String, Object>> knownAccounts = accounts.currentAccounts();
        Map<String, Object> account = accounts.findAccount(knownAccounts, accountId);
        String id = VaultDocumentValidator.stringValue(account.get("id"), "account ID");
        Path file = accounts.accountPath(id);
        Path vaultDirectory = legacyVaultPath.getParent();
        Path tombstone = vaultDirectory.resolve(DELETE_PREFIX + id + ".tmp");
        if (!Files.isRegularFile(file)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The local vault file is missing");
        }
        try {
            files.move(file, tombstone, false);
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not remove this local account", exception);
        }

        List<Map<String, Object>> updatedAccounts = knownAccounts.stream()
                .filter(entry -> !id.equals(entry.get("id")))
                .toList();
        try {
            accounts.writeAccountIndex(updatedAccounts);
        } catch (RuntimeException exception) {
            try { files.move(tombstone, file, false); }
            catch (IOException rollback) { exception.addSuppressed(rollback); }
            throw exception;
        }
        try {
            Files.deleteIfExists(tombstone);
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "The account was removed from the list, but its encrypted file could not be deleted", exception);
        }
    }
}
