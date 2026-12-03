package app.api;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import services.VaultFileStore;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class LocalVaultController {
    private final VaultFileStore vaultFileStore;

    public LocalVaultController(VaultFileStore vaultFileStore) {
        this.vaultFileStore = vaultFileStore;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "storage", "local-encrypted-file");
    }

    @GetMapping("/vault/accounts")
    public Map<String, Object> accounts() {
        return Map.of("accounts", vaultFileStore.accounts());
    }

    @PostMapping("/vault/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createAccount(@RequestBody Map<String, Object> request) {
        Object nameValue = request.get("name");
        Object vaultValue = request.get("vault");
        if (!(nameValue instanceof String name) || !(vaultValue instanceof Map<?, ?> inputVault)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Account name and encrypted vault are required");
        }
        Map<String, Object> vault = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : inputVault.entrySet()) {
            if (!(entry.getKey() instanceof String key)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid encrypted vault document");
            }
            vault.put(key, entry.getValue());
        }
        return Map.of("account", vaultFileStore.createAccount(name, vault));
    }

    @GetMapping("/vault/accounts/{accountId}")
    public Map<String, Object> readAccount(@PathVariable String accountId) {
        return vaultFileStore.read(accountId);
    }

    @PutMapping("/vault/accounts/{accountId}")
    public Map<String, Object> replaceAccount(
            @PathVariable String accountId,
            @RequestBody Map<String, Object> vault
    ) {
        return vaultFileStore.replace(accountId, vault);
    }

    @DeleteMapping("/vault/accounts/{accountId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAccount(@PathVariable String accountId) {
        vaultFileStore.deleteAccount(accountId);
    }
}
