const $ = (selector, root = document) => root.querySelector(selector);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const KDF_ITERATIONS = 600_000;
const VERIFY_TEXT = 'VaultX local vault verification v1';
const VERIFY_AAD = 'vaultx:verifier:v1';
const MAC_SALT_LABEL = 'vaultx:metadata-mac:v2';
const VAULT_VERSION = 2;
const DEFAULT_SETTINGS = Object.freeze({ autoLockMinutes: 10, lockOnHiddenSeconds: 30, clipboardClearSeconds: 30 });
const state = {
  mode: 'loading', accounts: [], account: null, accountId: null, vault: null, key: null, macKey: null, filePath: '', items: [],
  tab: 'all', selected: null, openSecrets: null, openSecretsId: null,
  loading: false, error: '', inactivityTimer: null, hiddenTimer: null,
  failedUnlocks: 0, unlockTimer: null, unlockBlockedUntil: 0,
  clipboardTimer: null, clipboardDigest: null, clipboardGeneration: 0,
};

const labels = { all: 'All items', fav: 'Favorites', password: 'Passwords', card: 'Cards', apiKey: 'API keys' };
const icons = {
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  shieldSmall: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>',
  all: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  heart: '<path d="M20.8 8.8c0 5.2-8.8 10.2-8.8 10.2S3.2 14 3.2 8.8A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.8 2.4Z"/>',
  password: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>',
  apiKey: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/>',
  lock: '<rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sync: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.7-2L20 12M4 12l2.7 5a7 7 0 0 0 11.7-2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="m3 3 18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.5 6.7C3.8 8.5 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.password}</svg>`;
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

function toBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}
function randomBytes(size) { return crypto.getRandomValues(new Uint8Array(size)); }

async function deriveKey(password, salt, iterations = KDF_ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
async function deriveMacKey(password, salt, iterations = KDF_ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  const label = encoder.encode(MAC_SALT_LABEL);
  const purposeSalt = new Uint8Array(salt.length + label.length);
  purposeSalt.set(salt);
  purposeSalt.set(label, salt.length);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: purposeSalt, iterations, hash: 'SHA-256' },
    material,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify'],
  );
}
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
async function calculateVaultMac(vault, macKey) {
  const unsigned = { ...vault };
  delete unsigned.mac;
  const signature = await crypto.subtle.sign('HMAC', macKey, encoder.encode(canonicalJson(unsigned)));
  return toBase64(new Uint8Array(signature));
}
async function verifyVaultMac(vault, macKey) {
  const unsigned = { ...vault };
  delete unsigned.mac;
  try {
    return await crypto.subtle.verify('HMAC', macKey, fromBase64(vault.mac), encoder.encode(canonicalJson(unsigned)));
  } catch { return false; }
}
async function encryptText(text, key, aad) {
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(aad), tagLength: 128 },
    key,
    encoder.encode(text),
  );
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) };
}
async function decryptText(envelope, key, aad) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: encoder.encode(aad), tagLength: 128 },
    key,
    fromBase64(envelope.ciphertext),
  );
  return decoder.decode(plaintext);
}
function recordAad(record) { return `vaultx:record:${record.id}:${record.type}:v1`; }
function notify(message) {
  const node = $('#toast'); node.textContent = message; node.hidden = false;
  clearTimeout(notify.timer); notify.timer = setTimeout(() => { node.hidden = true; }, 2400);
}
function showFeatureNotice(title, message) {
  $('#noticeRoot').innerHTML = `<div class="scrim notice-scrim" id="featureNoticeBackdrop"><section class="modal notice-modal" role="dialog" aria-modal="true" aria-labelledby="featureNoticeTitle"><div class="notice-icon">${icon('shield')}</div><div class="step">Coming soon</div><h2 id="featureNoticeTitle">${esc(title)}</h2><p>${esc(message)}</p><div class="modal-actions"><button class="primary" id="closeFeatureNotice" type="button">Got it</button></div></section></div>`;
  const overlay = $('#featureNoticeBackdrop');
  $('#closeFeatureNotice').addEventListener('click', () => { $('#noticeRoot').innerHTML = ''; });
  overlay.addEventListener('click', event => { if (event.target === overlay) $('#noticeRoot').innerHTML = ''; });
  $('#closeFeatureNotice').focus();
}
function setBusy(button, busy, label) {
  if (!button) return;
  button.disabled = busy;
  if (busy) { button.dataset.original = button.innerHTML; button.innerHTML = 'Please wait…'; }
  else if (button.dataset.original) { button.innerHTML = button.dataset.original; delete button.dataset.original; }
  if (label) button.innerHTML = label;
}
async function request(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('VaultX could not reach its local app. Make sure App is running in IntelliJ.');
  }
  if (!response.ok) {
    let detail = '';
    try { const data = await response.json(); detail = data.message || data.error || ''; } catch { /* use status text below */ }
    const error = new Error(detail || `Local vault request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

function setAuthMode(mode) {
  state.mode = mode;
  const creating = mode === 'create';
  for (const button of document.querySelectorAll('[data-password-toggle]')) {
    const input = $(`#${button.dataset.passwordToggle}`);
    input.type = 'password';
    button.setAttribute('aria-label', 'Show password');
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = icon('eye');
  }
  $('#authTabs').hidden = false;
  $('#loginTab').disabled = state.accounts.length === 0;
  $('#loginTab').setAttribute('aria-selected', String(!creating));
  $('#signupTab').setAttribute('aria-selected', String(creating));
  $('#authRetry').hidden = true;
  $('#authSubmit').disabled = false;
  $('#authTitle').textContent = creating ? 'Create your vault' : 'Welcome back';
  $('#authDescription').textContent = creating
    ? 'Create a local account with its own encrypted vault file on this device.'
    : 'Choose your local account and unlock it with your master password.';
  $('#accountSelectWrap').hidden = creating;
  $('#accountNameWrap').hidden = !creating;
  $('#accountSelect').required = !creating;
  $('#accountName').required = creating;
  $('#confirmWrap').hidden = !creating;
  $('#confirmMaster').required = creating;
  $('#passwordHint').hidden = !creating;
  $('#master').autocomplete = creating ? 'new-password' : 'current-password';
  $('#master').minLength = creating ? 12 : 1;
  $('#confirmMaster').autocomplete = creating ? 'new-password' : 'off';
  $('#authButtonLabel').textContent = creating ? 'Create local account' : 'Log in securely';
  const selectedId = $('#accountSelect').value;
  $('#accountSelect').innerHTML = state.accounts.map(account => `<option value="${esc(account.id)}">${esc(account.name)}</option>`).join('');
  if (state.accounts.some(account => account.id === selectedId)) $('#accountSelect').value = selectedId;
  $('#apiDot').classList.toggle('ok', true); $('#apiDot').classList.remove('bad');
  $('#apiStatus').textContent = `${state.accounts.length} local ${state.accounts.length === 1 ? 'account' : 'accounts'} · stored on this device only`;
  $('#loginError').textContent = '';
  if (!creating && Date.now() < state.unlockBlockedUntil) updateUnlockCooldown();
}
async function refreshVaultStatus() {
  try {
    const health = await request('GET', '/api/health');
    if (health?.storage !== 'local-encrypted-file') throw new Error('This app is not using local-file storage.');
    const response = await request('GET', '/api/vault/accounts');
    state.accounts = response.accounts || [];
    setAuthMode(state.accounts.length ? 'unlock' : 'create');
  } catch (error) {
    state.mode = 'error'; $('#authTitle').textContent = 'Local app unavailable';
    $('#authDescription').textContent = 'Start VaultX from IntelliJ, then reload this page.';
    $('#apiDot').classList.add('bad'); $('#apiStatus').textContent = error.message;
    $('#authTabs').hidden = true;
    $('#authSubmit').disabled = true;
    $('#authRetry').hidden = false;
  }
}

async function createVault(accountName, password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  const macKey = await deriveMacKey(password, salt);
  const verifier = await encryptText(VERIFY_TEXT, key, VERIFY_AAD);
  const vault = {
    format: 'vaultx-local', version: VAULT_VERSION,
    kdf: { algorithm: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: toBase64(salt) },
    verifier, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), records: [],
    settings: { ...DEFAULT_SETTINGS },
  };
  vault.mac = await calculateVaultMac(vault, macKey);
  const result = await request('POST', '/api/vault/accounts', { name: accountName, vault });
  state.account = result.account; state.accountId = result.account.id; state.filePath = result.account.path;
  state.accounts = [...state.accounts, result.account];
  state.key = key; state.macKey = macKey; state.vault = vault; state.items = vault.records;
  showVault();
}
async function unlockVault(accountId, password) {
  let vault = await request('GET', `/api/vault/accounts/${encodeURIComponent(accountId)}`);
  if (vault.format !== 'vaultx-local' || ![1, VAULT_VERSION].includes(vault.version)) throw new Error('This vault file uses an unsupported format.');
  const salt = fromBase64(vault.kdf.salt);
  const key = await deriveKey(password, salt, vault.kdf.iterations);
  const macKey = await deriveMacKey(password, salt, vault.kdf.iterations);
  let verifier;
  try {
    verifier = await decryptText(vault.verifier, key, VERIFY_AAD);
  } catch {
    const error = new Error('That master password did not unlock this vault.');
    error.invalidMasterPassword = true;
    throw error;
  }
  if (verifier !== VERIFY_TEXT) {
    const error = new Error('That master password did not unlock this vault.');
    error.invalidMasterPassword = true;
    throw error;
  }
  if (vault.version === VAULT_VERSION && !(await verifyVaultMac(vault, macKey))) {
    throw new Error('Vault integrity check failed. The file may have been changed or damaged.');
  }
  if (vault.version === 1) {
    const migrated = { ...vault, version: VAULT_VERSION, settings: { ...DEFAULT_SETTINGS } };
    delete migrated.mac;
    migrated.mac = await calculateVaultMac(migrated, macKey);
    try {
      await request('PUT', `/api/vault/accounts/${encodeURIComponent(accountId)}`, migrated);
    } catch (error) {
      throw new Error(`Your password was correct, but the safe vault upgrade could not be saved. The original file was kept. ${error.message}`);
    }
    vault = migrated;
  }
  state.account = state.accounts.find(account => account.id === accountId);
  state.accountId = accountId; state.filePath = state.account?.path || '';
  state.key = key; state.macKey = macKey; state.vault = vault; state.items = vault.records || [];
  showVault();
}
function showVault() {
  state.selected = null; state.openSecrets = null; state.openSecretsId = null; state.tab = 'all'; state.error = '';
  $('#auth').hidden = true; $('#app').hidden = false;
  $('#pageTitle').textContent = `${state.account?.name || 'Your vault'}, on this device.`;
  $('#sideAccountName').textContent = state.account?.name || 'Local account';
  $('#accountAvatar').textContent = (state.account?.name || 'V').slice(0, 1).toUpperCase();
  render(); resetInactivityTimer(); $('#search').focus();
}
$('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#authSubmit'), password = $('#master').value;
  $('#loginError').textContent = '';
  if (state.mode === 'unlock' && Date.now() < state.unlockBlockedUntil) { updateUnlockCooldown(); return; }
  if (state.mode === 'create') {
    const accountName = $('#accountName').value.trim();
    if (!accountName) { $('#loginError').textContent = 'Enter a name for this local account.'; return; }
    if (state.accounts.some(account => account.name.toLowerCase() === accountName.toLowerCase())) {
      $('#loginError').textContent = 'An account with that name already exists on this device.'; return;
    }
    if (password.length < 12) { $('#loginError').textContent = 'Use at least 12 characters for your master password.'; return; }
    if (password !== $('#confirmMaster').value) { $('#loginError').textContent = 'The passwords do not match.'; return; }
  }
  let wrongPassword = false;
  setBusy(button, true);
  try {
    if (state.mode === 'create') await createVault($('#accountName').value.trim(), password);
    else await unlockVault($('#accountSelect').value, password);
    if (state.mode === 'unlock') resetUnlockFailures();
    $('#master').value = ''; $('#confirmMaster').value = ''; $('#accountName').value = '';
  } catch (error) {
    $('#loginError').textContent = error.message;
    wrongPassword = Boolean(error.invalidMasterPassword);
  } finally {
    setBusy(button, false);
    if (wrongPassword) imposeUnlockDelay();
    else if (state.mode === 'unlock' && Date.now() >= state.unlockBlockedUntil) $('#authSubmit').disabled = false;
  }
});

function updateUnlockCooldown() {
  const remaining = Math.ceil((state.unlockBlockedUntil - Date.now()) / 1000);
  if (remaining <= 0) {
    clearInterval(state.unlockTimer);
    state.unlockTimer = null;
    state.unlockBlockedUntil = 0;
    if (state.mode === 'unlock') {
      $('#authSubmit').disabled = false;
      $('#authButtonLabel').textContent = 'Log in securely';
      $('#loginError').textContent = 'You can try again. This delay only slows casual guessing; someone with the vault file can try passwords offline.';
    }
    return;
  }
  if (state.mode !== 'unlock') return;
  $('#authSubmit').disabled = true;
  $('#authButtonLabel').textContent = `Wait ${remaining}s`;
  $('#loginError').textContent = `Incorrect master password. Try again in ${remaining}s. This delay only slows casual guessing; someone with the vault file can try passwords offline.`;
}
function imposeUnlockDelay() {
  state.failedUnlocks += 1;
  const seconds = Math.min(60, 2 ** Math.min(6, state.failedUnlocks - 1));
  state.unlockBlockedUntil = Date.now() + seconds * 1000;
  clearInterval(state.unlockTimer);
  updateUnlockCooldown();
  state.unlockTimer = setInterval(updateUnlockCooldown, 200);
}
function resetUnlockFailures() {
  state.failedUnlocks = 0;
  state.unlockBlockedUntil = 0;
  clearInterval(state.unlockTimer);
  state.unlockTimer = null;
}

$('#loginTab').addEventListener('click', () => {
  if (!state.accounts.length) return;
  $('#master').value = '';
  $('#loginError').textContent = '';
  setAuthMode('unlock');
  $('#accountSelect').focus();
});
$('#signupTab').addEventListener('click', () => {
  $('#master').value = '';
  $('#confirmMaster').value = '';
  $('#accountName').value = '';
  $('#loginError').textContent = '';
  setAuthMode('create');
  $('#accountName').focus();
});
$('#authRetry').addEventListener('click', async () => {
  $('#apiStatus').textContent = 'Checking the local app…';
  await refreshVaultStatus();
});
for (const button of document.querySelectorAll('[data-password-toggle]')) {
  button.addEventListener('click', () => {
    const input = $(`#${button.dataset.passwordToggle}`);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(show));
    button.innerHTML = icon(show ? 'eyeOff' : 'eye');
  });
}

function clearOpenSecrets() { state.openSecrets = null; state.openSecretsId = null; }
async function revealSecrets(item) {
  const plaintext = await decryptText(item.secret, state.key, recordAad(item));
  const secrets = JSON.parse(plaintext);
  state.openSecrets = secrets; state.openSecretsId = item.id;
  return secrets;
}
async function saveVault() {
  if (!state.macKey || state.vault?.version !== VAULT_VERSION) throw new Error('Vault integrity key is unavailable. Lock and unlock the vault again.');
  const nextVault = {
    ...state.vault,
    records: JSON.parse(JSON.stringify(state.items)),
    updatedAt: new Date().toISOString(),
  };
  nextVault.mac = await calculateVaultMac(nextVault, state.macKey);
  await request('PUT', `/api/vault/accounts/${encodeURIComponent(state.accountId)}`, nextVault);
  state.vault = nextVault;
}
function currentSettings() { return { ...DEFAULT_SETTINGS, ...(state.vault?.settings || {}) }; }
function equalBytes(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}
async function clearClipboardIfMatches(expectedDigest) {
  try {
    const current = await navigator.clipboard.readText();
    const currentDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(current)));
    if (equalBytes(expectedDigest, currentDigest)) await navigator.clipboard.writeText('');
  } catch { /* Clipboard access depends on browser permission and focus. */ }
}
function stopClipboardClear(clearIfUnchanged = false) {
  state.clipboardGeneration += 1;
  clearTimeout(state.clipboardTimer);
  state.clipboardTimer = null;
  const digest = state.clipboardDigest;
  state.clipboardDigest = null;
  if (clearIfUnchanged && digest) void clearClipboardIfMatches(digest);
}
async function scheduleClipboardClear(value) {
  stopClipboardClear(false);
  const seconds = Number(currentSettings().clipboardClearSeconds);
  if (!seconds || !value) return;
  const generation = state.clipboardGeneration;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  if (generation !== state.clipboardGeneration) return;
  state.clipboardDigest = digest;
  state.clipboardTimer = setTimeout(() => {
    if (generation !== state.clipboardGeneration) return;
    state.clipboardDigest = null;
    state.clipboardTimer = null;
    void clearClipboardIfMatches(digest);
  }, seconds * 1000);
}
function visibleItems() {
  const query = $('#search').value.trim().toLowerCase();
  return state.items.filter(item => {
    const metadata = item.metadata || {};
    const inTab = state.tab === 'all' || (state.tab === 'fav' ? item.favorite : item.type === state.tab);
    const searchable = `${item.name} ${metadata.website || ''} ${metadata.service || ''}`.toLowerCase();
    return inTab && (!query || searchable.includes(query));
  });
}
function renderNav() {
  const counts = {
    all: state.items.length,
    fav: state.items.filter(item => item.favorite).length,
    password: state.items.filter(item => item.type === 'password').length,
    card: state.items.filter(item => item.type === 'card').length,
    apiKey: state.items.filter(item => item.type === 'apiKey').length,
  };
  $('#nav').innerHTML = ['all', 'fav', 'password', 'card', 'apiKey'].map(tab =>
    `<button class="nav ${state.tab === tab ? 'active' : ''}" data-tab="${tab}">${icon(tab === 'all' ? 'all' : tab === 'fav' ? 'heart' : tab === 'card' ? 'card' : tab === 'apiKey' ? 'apiKey' : 'password')}${labels[tab]}<span class="count">${counts[tab]}</span></button>`).join('');
  $('#crumbLabel').textContent = labels[state.tab]; $('#listTitle').textContent = labels[state.tab];
  $('#addButton').innerHTML = `${icon('plus')}<span class="add-label">Add ${state.tab === 'card' ? 'card' : state.tab === 'apiKey' ? 'API key' : 'password'}</span>`;
}
function renderStats() {
  const count = type => state.items.filter(item => item.type === type).length;
  $('#stats').innerHTML = `<div class="stat"><span class="stat-icon">${icon('password')}</span><span>Passwords</span><strong>${count('password')}</strong></div><div class="stat"><span class="stat-icon">${icon('card')}</span><span>Cards</span><strong>${count('card')}</strong></div><div class="stat"><span class="stat-icon">${icon('apiKey')}</span><span>API keys</span><strong>${count('apiKey')}</strong></div>`;
}
function iconFor(type) { return type === 'card' ? 'card' : type === 'apiKey' ? 'apiKey' : 'password'; }
function labelFor(type) { return type === 'apiKey' ? 'API key' : type === 'card' ? 'Card' : 'Password'; }
function renderList() {
  const list = $('#list');
  if (state.loading) { list.innerHTML = '<div class="load-state">Saving your encrypted vault…</div>'; $('#listCount').textContent = ''; return; }
  if (state.error) { list.innerHTML = `<div class="empty-state"><div class="empty-icon">${icon('shieldSmall')}</div><strong>Vault file could not be saved</strong><p>${esc(state.error)}</p><button class="primary" data-retry>Try again</button></div>`; $('#listCount').textContent = ''; return; }
  const rows = visibleItems(); $('#listCount').textContent = `${rows.length} ${rows.length === 1 ? 'item' : 'items'}`;
  if (!rows.length) {
    const empty = $('#search').value.trim() ? ['No matches found', 'Try a different search.'] : state.tab === 'fav' ? ['No favorites yet', 'Star an item to keep it close at hand.'] : ['Your vault is ready', 'Add a password, card, or API key to get started.'];
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">${icon(iconFor(state.tab))}</div><strong>${empty[0]}</strong><p>${empty[1]}</p>${state.tab !== 'fav' && !$('#search').value.trim() ? '<button class="primary" data-add>+ Add an item</button>' : ''}</div>`;
    return;
  }
  list.innerHTML = rows.map(item => {
    const metadata = item.metadata || {};
    const subtitle = item.type === 'card' ? 'Payment card · private details encrypted'
      : item.type === 'apiKey' ? `${metadata.service ? `${esc(metadata.service)} · ` : ''}API key encrypted`
        : metadata.website ? esc(metadata.website) : 'Login details encrypted';
    return `<div class="vault-row" data-open="${esc(item.id)}"><div class="site-icon">${icon(iconFor(item.type))}</div><div class="row-details"><strong>${item.favorite ? '<span style="color:#d2a73f">★ </span>' : ''}${esc(item.name)}</strong><span>${subtitle}</span></div><div class="row-actions"><button class="icon-button favorite ${item.favorite ? 'on' : ''}" data-fav="${esc(item.id)}" title="Favorite" aria-label="Toggle favorite">${icon('star')}</button></div></div>`;
  }).join('');
}
function copyButton(text, label) {
  return `<button class="icon-button" data-copytext="${esc(text)}" aria-label="${esc(label)}" title="${esc(label)}">${icon('copy')}</button>`;
}
function secretCopyButton(item, field, label) {
  return `<button class="icon-button" data-copyfield="${esc(field)}" data-record-id="${esc(item.id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon('copy')}</button>`;
}
function renderDetail() {
  const root = $('#detail'), item = state.items.find(row => row.id === state.selected);
  if (!item) { root.hidden = true; root.innerHTML = ''; return; }
  root.hidden = false;
  const secrets = state.openSecretsId === item.id ? state.openSecrets : null;
  const locked = '<span style="color:#7e8984">Hidden until you choose to show</span>';
  const revealButton = `<button class="secondary" data-reveal>${secrets ? `${icon('eyeOff')} Hide private details` : `${icon('eye')} Show private details`}</button>`;
  const metadata = item.metadata || {};
  let details = '';
  if (item.type === 'card') {
    details = `<div class="detail-field"><label>CARDHOLDER</label><div class="detail-value"><span>${secrets ? esc(secrets.cardholder) : locked}</span>${secrets ? secretCopyButton(item, 'cardholder', 'Copy cardholder') : ''}</div></div>
      <div class="detail-field"><label>CARD NUMBER</label><div class="detail-value"><span>${secrets ? esc(secrets.number) : locked}</span>${secrets ? secretCopyButton(item, 'number', 'Copy card number') : ''}</div></div>
      <div class="detail-field"><label>EXPIRY</label><div class="detail-value"><span>${secrets ? `${String(secrets.month).padStart(2, '0')} / ${esc(secrets.year)}` : locked}</span></div></div>
      <div class="detail-field"><label>SECURITY CODE</label><div class="detail-value"><span>${secrets ? esc(secrets.cvv) : locked}</span>${secrets ? secretCopyButton(item, 'cvv', 'Copy security code') : ''}</div></div>`;
  } else if (item.type === 'apiKey') {
    details = `<div class="detail-field"><label>SERVICE</label><div class="detail-value"><span>${esc(metadata.service || '—')}</span></div></div>
      <div class="detail-field"><label>API KEY</label><div class="detail-value"><span>${secrets ? esc(secrets.key) : locked}</span>${secrets ? secretCopyButton(item, 'key', 'Copy API key') : ''}</div></div>`;
  } else {
    details = `<div class="detail-field"><label>USERNAME OR EMAIL</label><div class="detail-value"><span>${secrets ? esc(secrets.username || '—') : locked}</span>${secrets ? secretCopyButton(item, 'username', 'Copy username') : ''}</div></div>
      <div class="detail-field"><label>PASSWORD</label><div class="detail-value"><span>${secrets ? esc(secrets.password) : locked}</span>${secrets ? secretCopyButton(item, 'password', 'Copy password') : ''}</div></div>
      <div class="detail-field"><label>WEBSITE</label><div class="detail-value"><span>${esc(metadata.website || '—')}</span>${metadata.website ? copyButton(metadata.website, 'Copy website') : ''}</div></div>`;
  }
  root.innerHTML = `<button class="panel-back" data-close>${icon('back')} Back to vault</button><div class="detail-head"><div class="site-icon">${icon(iconFor(item.type))}</div><div><h2>${esc(item.name)}</h2><p>${labelFor(item.type)} · encrypted on this device</p></div><button class="icon-button favorite ${item.favorite ? 'on' : ''}" data-fav="${esc(item.id)}" aria-label="Toggle favorite">${icon('star')}</button></div><div class="detail-controls">${revealButton}<button class="secondary" data-edit="${esc(item.id)}">Edit</button><button class="danger-button" data-delete="${esc(item.id)}">Delete</button></div>${details}<p style="color:#7e8984;font-size:12px;margin-top:20px">Private fields are decrypted in this browser only when you show or copy them.</p>`;
}
function render() { renderNav(); renderStats(); renderList(); renderDetail(); }

async function openForm(item = null) {
  const type = item?.type || (['card', 'apiKey'].includes(state.tab) ? state.tab : 'password');
  let secrets = {};
  if (item) {
    try { secrets = await revealSecrets(item); }
    catch { notify('This record could not be decrypted.'); return; }
  }
  clearOpenSecrets(); renderDetail();
  const metadata = item?.metadata || {};
  const value = (field, fallback = '') => esc(item?.[field] ?? fallback);
  let fields;
  if (type === 'card') {
    fields = `<label class="form-label" for="entryUser">Cardholder</label><div class="input-wrap"><input id="entryUser" name="cardholder" autocomplete="cc-name" placeholder="Name on card" maxlength="200" value="${esc(secrets.cardholder)}" required></div>
      <label class="form-label" for="entryNumber">Card number</label><div class="input-wrap"><input id="entryNumber" name="number" inputmode="numeric" autocomplete="cc-number" placeholder="1234 5678 9012 3456" maxlength="23" value="${esc(secrets.number)}" required></div>
      <div class="form-grid"><div><label class="form-label" for="entryMonth">Expiry month</label><div class="input-wrap"><input id="entryMonth" name="month" type="number" min="1" max="12" placeholder="MM" value="${esc(secrets.month)}" required></div></div><div><label class="form-label" for="entryYear">Expiry year</label><div class="input-wrap"><input id="entryYear" name="year" type="number" min="2000" max="9999" placeholder="YYYY" value="${esc(secrets.year)}" required></div></div></div>
      <label class="form-label" for="entryCvv">Security code</label><div class="input-wrap"><input id="entryCvv" name="cvv" type="password" inputmode="numeric" autocomplete="cc-csc" placeholder="3 or 4 digits" maxlength="4" value="${esc(secrets.cvv)}" required></div>`;
  } else if (type === 'apiKey') {
    fields = `<label class="form-label" for="entryService">Service</label><div class="input-wrap"><input id="entryService" name="service" placeholder="e.g. Cloud provider" maxlength="200" value="${esc(metadata.service)}" required></div>
      <label class="form-label" for="entrySecret">API key</label><div class="input-wrap"><input id="entrySecret" name="key" type="password" autocomplete="off" placeholder="Paste API key" maxlength="10000" value="${esc(secrets.key)}" required></div>`;
  } else {
    fields = `<label class="form-label" for="entryUser">Username or email</label><div class="input-wrap"><input id="entryUser" name="username" autocomplete="username" placeholder="name@example.com" value="${esc(secrets.username)}"></div>
      <label class="form-label" for="entryPassword">Password</label><div class="input-wrap"><input id="entryPassword" name="password" type="password" autocomplete="new-password" placeholder="Enter password" value="${esc(secrets.password)}" required></div>
      <div class="generator-row"><button type="button" class="secondary" id="generatePassword">Generate strong password</button><select id="passwordLength" aria-label="Generated password length"><option value="16">16 characters</option><option value="20" selected>20 characters</option><option value="24">24 characters</option><option value="32">32 characters</option></select></div><div class="strength" id="passwordStrength">The password will be encrypted in your local vault file.</div>
      <label class="form-label" for="entryUrl">Website</label><div class="input-wrap"><input id="entryUrl" name="website" type="text" placeholder="https://example.com" value="${esc(metadata.website)}"></div>`;
  }
  const nameLabel = type === 'card' ? 'Card name' : 'Name';
  const action = item ? 'Edit' : 'Add';
  $('#modalRoot').innerHTML = `<div class="scrim" id="modalScrim"><form class="modal" id="addForm" data-type="${type}" data-record-id="${item ? esc(item.id) : ''}"><h2>${action} ${labelFor(type).toLowerCase()}</h2><p>Private fields are encrypted in your local file before they are saved.</p><label class="form-label" for="entryName">${nameLabel}</label><div class="input-wrap"><input id="entryName" name="name" placeholder="${type === 'card' ? 'e.g. Everyday card' : type === 'apiKey' ? 'e.g. Production token' : 'e.g. Personal email'}" maxlength="120" value="${value('name')}" required></div>${fields}<div class="form-error" id="addError" role="alert"></div><div class="modal-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">${item ? 'Save changes' : `Save ${labelFor(type).toLowerCase()}`}</button></div></form></div>`;
  $('#addForm').addEventListener('submit', saveEntry);
  $('#entryName').focus();
  const passwordInput = $('#entryPassword');
  if (passwordInput) {
    $('#generatePassword').addEventListener('click', () => {
      const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*_-+='];
      const pool = groups.join('');
      const randomIndex = max => {
        const limit = Math.floor(0x100000000 / max) * max;
        let value;
        do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= limit);
        return value % max;
      };
      const length = Number($('#passwordLength').value), chars = groups.map(group => group[randomIndex(group.length)]);
      while (chars.length < length) chars.push(pool[randomIndex(pool.length)]);
      for (let index = chars.length - 1; index > 0; index--) { const j = randomIndex(index + 1); [chars[index], chars[j]] = [chars[j], chars[index]]; }
      passwordInput.value = chars.join(''); passwordInput.type = 'text';
      $('#passwordStrength').textContent = 'Generated with the browser cryptographic random generator.';
      passwordInput.focus();
    });
    passwordInput.addEventListener('input', () => { $('#passwordStrength').textContent = passwordInput.value.length >= 16 ? 'Strong password length.' : 'Use at least 16 characters for a stronger password.'; });
  }
}

async function saveEntry(event) {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type=submit]');
  const values = Object.fromEntries(new FormData(form).entries()), type = form.dataset.type;
  const old = state.items.find(item => item.id === form.dataset.recordId);
  const id = old?.id || crypto.randomUUID();
  let metadata, secrets;
  if (type === 'card') {
    const number = values.number.replace(/[\s-]/g, '');
    if (!/^\d{12,19}$/.test(number) || !/^\d{3,4}$/.test(values.cvv)) { $('#addError').textContent = 'Check the card number and security code.'; return; }
    metadata = {}; secrets = { cardholder: values.cardholder.trim(), number, month: Number(values.month), year: Number(values.year), cvv: values.cvv };
  } else if (type === 'apiKey') {
    metadata = { service: values.service.trim() }; secrets = { key: values.key };
  } else {
    metadata = { website: values.website.trim() }; secrets = { username: values.username.trim(), password: values.password };
  }
  const previousItems = state.items;
  setBusy(button, true);
  try {
    const record = {
      id, type, name: values.name.trim(), favorite: old?.favorite || false,
      createdAt: old?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
      metadata, secret: await encryptText(JSON.stringify(secrets), state.key, recordAad({ id, type })),
    };
    if (old) state.items = state.items.map(item => item.id === id ? record : item);
    else state.items = [...state.items, record];
    await saveVault();
    $('#modalRoot').innerHTML = ''; state.selected = old ? id : null; clearOpenSecrets(); state.error = '';
    render(); notify(`${labelFor(type)} saved in the encrypted file`);
  } catch (error) {
    state.items = previousItems;
    $('#addError').textContent = error.message; setBusy(button, false);
  }
}
async function copySecret(item, field) {
  try {
    const secrets = await revealSecrets(item);
    const value = secrets[field];
    if (!value) throw new Error('There is nothing to copy.');
    const text = String(value);
    await navigator.clipboard.writeText(text);
    await scheduleClipboardClear(text);
    clearOpenSecrets(); renderDetail(); notify('Copied to clipboard');
  } catch (error) { clearOpenSecrets(); renderDetail(); notify(error.message || 'Clipboard access is unavailable'); }
}
async function toggleFavorite(id) {
  const old = state.items.find(item => item.id === id); if (!old) return;
  const previous = state.items;
  state.items = state.items.map(item => item.id === id ? { ...item, favorite: !item.favorite } : item);
  try { await saveVault(); render(); }
  catch (error) { state.items = previous; render(); notify(error.message); }
}
async function deleteItem(id) {
  const item = state.items.find(row => row.id === id);
  if (!item || !window.confirm(`Delete “${item.name}” from this device?`)) return;
  const previous = state.items; state.items = state.items.filter(row => row.id !== id);
  try { await saveVault(); state.selected = null; clearOpenSecrets(); render(); notify(`${labelFor(item.type)} deleted from the local file`); }
  catch (error) { state.items = previous; render(); notify(error.message); }
}

function lockVault() {
  clearTimeout(state.inactivityTimer);
  clearTimeout(state.hiddenTimer);
  stopClipboardClear(true);
  state.key = null; state.macKey = null; state.vault = null; state.account = null; state.accountId = null; state.filePath = '';
  state.items = []; state.selected = null; clearOpenSecrets(); state.tab = 'all'; state.error = '';
  document.querySelectorAll('#modalRoot input, #modalRoot textarea, #modalRoot select, #detail input, #detail textarea, #detail select').forEach(field => { field.value = ''; });
  $('#app').hidden = true; $('#auth').hidden = false; $('#modalRoot').innerHTML = ''; $('#detail').innerHTML = ''; $('#detail').hidden = true;
  $('#master').value = ''; $('#confirmMaster').value = ''; $('#accountName').value = ''; $('#loginError').textContent = '';
  refreshVaultStatus(); $('#master').focus();
}
function resetInactivityTimer() {
  clearTimeout(state.inactivityTimer);
  if (!state.key) return;
  state.inactivityTimer = setTimeout(lockVault, Number(currentSettings().autoLockMinutes) * 60 * 1000);
}
document.addEventListener('visibilitychange', () => {
  clearTimeout(state.hiddenTimer);
  state.hiddenTimer = null;
  if (!state.key) return;
  if (document.hidden) {
    const seconds = Number(currentSettings().lockOnHiddenSeconds);
    if (seconds > 0) state.hiddenTimer = setTimeout(() => { if (document.hidden && state.key) lockVault(); }, seconds * 1000);
  } else resetInactivityTimer();
});
async function exportBackup() {
  const blob = new Blob([JSON.stringify(state.vault, null, 2)], { type: 'application/json' });
  const link = document.createElement('a'), url = URL.createObjectURL(blob);
  const safeName = (state.account?.name || 'local-vault').replace(/[^a-z0-9._-]/gi, '_');
  link.href = url; link.download = `${safeName}-backup-${new Date().toISOString().slice(0, 10)}.vaultx`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Encrypted backup downloaded');
}
async function restoreBackup(file) {
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('That backup is larger than the 25 MB limit.');
    let imported = JSON.parse(await file.text());
    const iterations = Number(imported.kdf?.iterations);
    const salt = fromBase64(imported.kdf?.salt || '');
    if (imported.format !== 'vaultx-local' || ![1, VAULT_VERSION].includes(imported.version) || !Array.isArray(imported.records)
        || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 2_000_000 || salt.length !== 16) {
      throw new Error('That file is not a supported VaultX backup.');
    }
    const password = window.prompt('Enter the master password for this backup. It is checked in this browser only.');
    if (!password) return;
    const key = await deriveKey(password, salt, iterations);
    const macKey = await deriveMacKey(password, salt, iterations);
    let verifier;
    try { verifier = await decryptText(imported.verifier, key, VERIFY_AAD); }
    catch { throw new Error('That password did not unlock the selected backup.'); }
    if (verifier !== VERIFY_TEXT) throw new Error('That password did not unlock the selected backup.');
    if (imported.version === VAULT_VERSION && !(await verifyVaultMac(imported, macKey))) {
      throw new Error('The backup integrity check failed. It may have been changed or damaged.');
    }
    if (!window.confirm(`Replace the “${state.account?.name || 'current'}” account with this encrypted backup?`)) return;
    if (imported.version === 1) {
      imported = { ...imported, version: VAULT_VERSION, settings: { ...DEFAULT_SETTINGS } };
      delete imported.mac;
      imported.mac = await calculateVaultMac(imported, macKey);
    }
    await request('PUT', `/api/vault/accounts/${encodeURIComponent(state.accountId)}`, imported);
    state.key = key; state.macKey = macKey; state.vault = imported; state.items = imported.records; state.selected = null; clearOpenSecrets();
    $('#modalRoot').innerHTML = ''; render(); notify('Encrypted backup restored');
  } catch (error) { notify(error.message || 'Could not restore this backup.'); }
}
async function deleteCurrentAccount() {
  const accountName = state.account?.name;
  if (!accountName) return;
  if (!window.confirm(`Permanently delete “${accountName}” and its encrypted vault file from this device? Export a backup first if you may need these records.`)) return;
  const confirmation = window.prompt(`Type the account name exactly to confirm deletion:\n${accountName}`);
  if (confirmation !== accountName) { notify('Account name did not match; nothing was deleted.'); return; }
  try {
    await request('DELETE', `/api/vault/accounts/${encodeURIComponent(state.accountId)}`);
    const deletedName = accountName;
    lockVault(); notify(`Deleted local account “${deletedName}”`);
  } catch (error) { notify(error.message || 'Could not delete this account.'); }
}
function openSettings() {
  clearOpenSecrets(); renderDetail();
  const settings = currentSettings();
  $('#modalRoot').innerHTML = `<div class="scrim" id="modalScrim"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="settingsTitle"><h2 id="settingsTitle">Local account settings</h2><p>These preferences are readable in the local file and protected against changes by its integrity check.</p><div class="detail-field"><label>ACCOUNT</label><div>${esc(state.account?.name)}</div></div><div class="detail-field"><label>VAULT FILE</label><div style="overflow-wrap:anywhere">${esc(state.filePath)}</div></div><form id="settingsForm"><label class="form-label" for="autoLockMinutes">Auto-lock after inactivity (minutes)</label><div class="input-wrap"><input id="autoLockMinutes" name="autoLockMinutes" type="number" min="1" max="120" step="1" value="${settings.autoLockMinutes}" required></div><label class="form-label settings-label" for="lockOnHiddenSeconds">Lock when this tab is hidden (seconds)</label><div class="input-wrap"><input id="lockOnHiddenSeconds" name="lockOnHiddenSeconds" type="number" min="0" max="3600" step="1" value="${settings.lockOnHiddenSeconds}" required></div><p class="settings-help">Set to 0 to disable this timer.</p><label class="form-label" for="clipboardClearSeconds">Clear copied value after (seconds)</label><div class="input-wrap"><input id="clipboardClearSeconds" name="clipboardClearSeconds" type="number" min="0" max="3600" step="1" value="${settings.clipboardClearSeconds}" required></div><p class="settings-help">Set to 0 to disable. Clearing is best-effort and only happens if the clipboard still contains the value VaultX copied.</p><div class="form-error" id="settingsError" role="alert"></div><div class="modal-actions"><button class="primary" type="submit" id="saveSettings">Save preferences</button><button class="secondary" type="button" data-cancel>Close</button></div></form><div class="modal-actions settings-security-actions"><button class="secondary" type="button" id="twoFactorButton">Set up 2FA</button></div><div class="modal-actions"><button class="secondary" id="exportBackup">Export encrypted backup</button><button class="secondary" id="chooseBackup">Restore backup</button><input id="backupFile" type="file" accept=".vaultx,.json,application/json" hidden><button class="secondary" id="settingsLock">Lock and switch account</button></div><div class="modal-actions"><button class="danger-button" id="deleteAccount">Delete account and file</button></div></section></div>`;
  $('#settingsForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('#saveSettings');
    const values = Object.fromEntries(new FormData(form).entries());
    const nextSettings = {
      autoLockMinutes: Number(values.autoLockMinutes),
      lockOnHiddenSeconds: Number(values.lockOnHiddenSeconds),
      clipboardClearSeconds: Number(values.clipboardClearSeconds),
    };
    if (!Number.isInteger(nextSettings.autoLockMinutes) || nextSettings.autoLockMinutes < 1 || nextSettings.autoLockMinutes > 120
        || !Number.isInteger(nextSettings.lockOnHiddenSeconds) || nextSettings.lockOnHiddenSeconds < 0 || nextSettings.lockOnHiddenSeconds > 3600
        || !Number.isInteger(nextSettings.clipboardClearSeconds) || nextSettings.clipboardClearSeconds < 0 || nextSettings.clipboardClearSeconds > 3600) {
      $('#settingsError').textContent = 'Use whole numbers within the shown limits.';
      return;
    }
    const previousVault = state.vault;
    state.vault = { ...state.vault, settings: nextSettings };
    setBusy(button, true);
    try {
      await saveVault();
      if (nextSettings.clipboardClearSeconds === 0) stopClipboardClear(false);
      $('#modalRoot').innerHTML = '';
      resetInactivityTimer();
      notify('Security preferences saved');
    } catch (error) {
      state.vault = previousVault;
      $('#settingsError').textContent = error.message;
      setBusy(button, false);
    }
  });
  $('#settingsLock').addEventListener('click', lockVault);
  $('#twoFactorButton').addEventListener('click', () => showFeatureNotice(
    'Two-factor authentication',
    'Two-factor authentication is coming soon. VaultX unlocks with your master password on this device for now.',
  ));
  $('#deleteAccount').addEventListener('click', deleteCurrentAccount);
  $('#exportBackup').addEventListener('click', exportBackup);
  $('#chooseBackup').addEventListener('click', () => $('#backupFile').click());
  $('#backupFile').addEventListener('change', event => { if (event.target.files[0]) restoreBackup(event.target.files[0]); });
}

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-tab],[data-open],[data-copytext],[data-copyfield],[data-fav],[data-reveal],[data-retry],[data-add],[data-edit],[data-delete],[data-cancel],[data-close]');
  if (!target) return;
  const { tab, open, copytext, copyfield, fav, reveal, retry, add, edit, delete: deleteId, cancel, close } = target.dataset;
  if (state.key) resetInactivityTimer();
  if (tab) { state.tab = tab; state.selected = null; clearOpenSecrets(); render(); return; }
  if (open) { state.selected = open; clearOpenSecrets(); renderDetail(); return; }
  if (copytext !== undefined) { try { await navigator.clipboard.writeText(copytext); await scheduleClipboardClear(copytext); notify('Copied to clipboard'); } catch { notify('Clipboard access is unavailable'); } return; }
  if (copyfield) { const item = state.items.find(row => row.id === target.dataset.recordId); if (item) await copySecret(item, copyfield); return; }
  if (fav) { await toggleFavorite(fav); return; }
  if (reveal !== undefined) {
    const item = state.items.find(row => row.id === state.selected); if (!item) return;
    if (state.openSecretsId === item.id && state.openSecrets) { clearOpenSecrets(); renderDetail(); return; }
    try { await revealSecrets(item); renderDetail(); }
    catch { clearOpenSecrets(); notify('Could not decrypt this record. The file may have been changed or damaged.'); }
    return;
  }
  if (retry !== undefined) { try { state.vault = await request('GET', `/api/vault/accounts/${encodeURIComponent(state.accountId)}`); state.items = state.vault.records; state.error = ''; render(); } catch (error) { state.error = error.message; render(); } return; }
  if (add !== undefined) { await openForm(); return; }
  if (edit) { const item = state.items.find(row => row.id === edit); if (item) await openForm(item); return; }
  if (deleteId) { await deleteItem(deleteId); return; }
  if (cancel !== undefined || close !== undefined) {
    $('#modalRoot').innerHTML = '';
    clearOpenSecrets();
    if (close !== undefined) state.selected = null;
    renderDetail();
  }
});
document.addEventListener('click', event => { if (event.target.id === 'modalScrim') $('#modalRoot').innerHTML = ''; });
$('#search').addEventListener('input', renderList);
$('#addButton').addEventListener('click', () => openForm());
$('#lockButton').addEventListener('click', lockVault);
$('#syncButton').addEventListener('click', () => showFeatureNotice(
  'Vault sync',
  'Vault sync is coming soon. Your encrypted vault file stays on this device.',
));
$('#settingsButton').addEventListener('click', openSettings);
document.addEventListener('pointerdown', () => { if (state.key) resetInactivityTimer(); });
document.addEventListener('keydown', event => {
  if (state.key) resetInactivityTimer();
  if (event.key === 'Escape') {
    if ($('#noticeRoot').firstElementChild) { $('#noticeRoot').innerHTML = ''; return; }
    $('#modalRoot').innerHTML = ''; if (state.selected) { state.selected = null; clearOpenSecrets(); renderDetail(); } return;
  }
  if ($('#app').hidden || event.metaKey || event.ctrlKey || event.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (event.key === '/') { event.preventDefault(); $('#search').focus(); }
  if (event.key.toLowerCase() === 'n') openForm();
  if (event.key.toLowerCase() === 'l') lockVault();
});

refreshVaultStatus();
