package services;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermission;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Handles safe JSON reads, atomic writes, backups, and filesystem permissions. */
final class VaultDocumentFiles {
    private final ObjectMapper mapper;
    private final Path vaultDirectory;
    private final VaultDocumentValidator validator;

    VaultDocumentFiles(ObjectMapper mapper, Path vaultDirectory, VaultDocumentValidator validator) {
        this.mapper = mapper;
        this.vaultDirectory = vaultDirectory;
        this.validator = validator;
    }

    Map<String, Object> readVault(Path path) {
        if (!Files.isRegularFile(path)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The local vault file does not exist");
        }
        try {
            if (Files.size(path) > VaultDocumentValidator.MAX_FILE_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Vault file is too large");
            }
            Map<String, Object> vault = mapper.readValue(path.toFile(), new TypeReference<>() { });
            validator.validate(vault);
            return vault;
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not read the local vault file", exception);
        }
    }

    void writeJsonAtomically(Path path, Object document) {
        try {
            byte[] bytes = mapper.writeValueAsBytes(document);
            if (bytes.length > VaultDocumentValidator.MAX_FILE_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Vault file is too large");
            }
            Files.createDirectories(vaultDirectory);
            restrictToOwner(vaultDirectory, true);
            Path temporary = Files.createTempFile(vaultDirectory, ".vaultx-", ".tmp");
            try {
                Files.write(temporary, bytes, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING);
                restrictToOwner(temporary, false);
                move(temporary, path, true);
                restrictToOwner(path, false);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not save the local vault file", exception);
        }
    }

    void backupBeforeUpgrade(Path path) {
        Path temporary = null;
        try {
            String backupName = path.getFileName() + ".v1-" + UUID.randomUUID() + ".bak";
            Path backup = vaultDirectory.resolve(backupName);
            temporary = Files.createTempFile(vaultDirectory, ".vaultx-backup-", ".tmp");
            Files.copy(path, temporary, StandardCopyOption.REPLACE_EXISTING);
            restrictToOwner(temporary, false);
            move(temporary, backup, false);
            restrictToOwner(backup, false);
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Could not back up the existing vault before its safe upgrade", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); }
                catch (IOException ignored) { /* The original vault remains untouched if backup creation fails. */ }
            }
        }
    }

    void move(Path source, Path destination, boolean replace) throws IOException {
        try {
            if (replace) Files.move(source, destination, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            else Files.move(source, destination, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException exception) {
            if (replace) Files.move(source, destination, StandardCopyOption.REPLACE_EXISTING);
            else Files.move(source, destination);
        }
    }

    private static void restrictToOwner(Path path, boolean directory) throws IOException {
        try {
            Set<PosixFilePermission> permissions = directory
                    ? Set.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE,
                    PosixFilePermission.OWNER_EXECUTE)
                    : Set.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE);
            Files.setPosixFilePermissions(path, permissions);
        } catch (UnsupportedOperationException ignored) {
            // Windows uses the user's home-directory ACLs instead of POSIX permissions.
        }
    }
}
