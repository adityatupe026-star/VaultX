package services;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Validates the shape and supported versions of encrypted vault documents. */
final class VaultDocumentValidator {
    static final int CURRENT_VERSION = 2;
    static final long MAX_FILE_BYTES = 25L * 1024 * 1024;
    private static final int MAX_RECORDS = 10_000;
    private static final Set<String> RECORD_TYPES = Set.of("password", "card", "apiKey");

    void validate(Map<String, Object> vault) {
        if (vault == null || !"vaultx-local".equals(vault.get("format"))
                || !(vault.get("version") instanceof Number version)
                || !isSupportedVersion(version)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported vault file format");
        }

        Map<?, ?> kdf = asMap(vault.get("kdf"), "KDF settings");
        if (!"PBKDF2-SHA256".equals(kdf.get("algorithm"))
                || !(kdf.get("iterations") instanceof Number iterations)
                || iterations.intValue() < 100_000 || iterations.intValue() > 2_000_000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid key derivation settings");
        }
        decodeBase64(kdf.get("salt"), 16, "vault salt");
        validateEnvelope(asMap(vault.get("verifier"), "vault verifier"), "vault verifier");
        if (version.intValue() == CURRENT_VERSION) {
            validateSettings(asMap(vault.get("settings"), "vault settings"));
            decodeBase64(vault.get("mac"), 32, "vault integrity check");
        }

        Object recordsValue = vault.get("records");
        if (!(recordsValue instanceof List<?> records) || records.size() > MAX_RECORDS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid vault records");
        }
        Set<String> recordIds = new HashSet<>();
        for (Object value : records) validateRecord(value, recordIds);
    }

    static String stringValue(Object value, String label) {
        if (value instanceof String string) return string;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
    }

    static Map<?, ?> asMap(Object value, String label) {
        if (value instanceof Map<?, ?> map) return map;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
    }

    private static void validateRecord(Object value, Set<String> recordIds) {
        Map<?, ?> record = asMap(value, "vault record");
        String id = stringValue(record.get("id"), "record ID");
        try {
            UUID.fromString(id);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid vault record ID");
        }
        if (!recordIds.add(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate vault record ID");
        }
        if (!RECORD_TYPES.contains(record.get("type"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid vault record type");
        }
        String name = stringValue(record.get("name"), "record name");
        if (name.isBlank() || name.length() > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid vault record name");
        }
        if (!(record.get("favorite") instanceof Boolean)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid favorite value");
        }
        asMap(record.get("metadata"), "record metadata");
        validateEnvelope(asMap(record.get("secret"), "encrypted record data"), "encrypted record data");
    }

    private static boolean isSupportedVersion(Number version) {
        double value = version.doubleValue();
        return Double.isFinite(value) && value == Math.rint(value) && (value == 1 || value == CURRENT_VERSION);
    }

    private static void validateSettings(Map<?, ?> settings) {
        validateSetting(settings.get("autoLockMinutes"), 1, 120, "auto-lock setting");
        validateSetting(settings.get("lockOnHiddenSeconds"), 0, 3600, "hidden-tab lock setting");
        validateSetting(settings.get("clipboardClearSeconds"), 0, 3600, "clipboard-clear setting");
    }

    private static void validateSetting(Object value, int minimum, int maximum, String label) {
        if (!(value instanceof Number number)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
        }
        double numericValue = number.doubleValue();
        if (!Double.isFinite(numericValue) || numericValue != Math.rint(numericValue)
                || numericValue < minimum || numericValue > maximum) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
        }
    }

    private static void validateEnvelope(Map<?, ?> envelope, String label) {
        decodeBase64(envelope.get("iv"), 12, label + " nonce");
        byte[] ciphertext = decodeBase64(envelope.get("ciphertext"), -1, label + " ciphertext");
        if (ciphertext.length < 16 || ciphertext.length > 1_000_000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
        }
    }

    private static byte[] decodeBase64(Object value, int exactLength, String label) {
        if (!(value instanceof String encoded)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
        }
        try {
            byte[] decoded = Base64.getDecoder().decode(encoded);
            if (exactLength >= 0 && decoded.length != exactLength) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label);
            }
            return decoded;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid " + label, exception);
        }
    }
}
