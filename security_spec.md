# Security Specification — ArayeshgahYar Admin Auth

## 1. Data Invariants
1. `admin_credentials` documents are keyed strictly by a 64-character lowercase hex SHA-256 digest (`^[a-f0-9]{64}$`) and can NEVER be listed (`allow list: if false`).
2. Every `admin_credentials` document must map to an existing `admin_accounts/{accountId}` document, and login succeeds only if `active == true`, `role == 'admin'`, and `credVersion` matches `admin_accounts/{accountId}.credVersion`.
3. `admin_accounts` stores zero secrets, zero password hashes, and zero PII.
4. Initial bootstrap (`admin` and `iliyakhalili`) can execute at most once via atomic batch creation of `system_meta/admin_seed_v1`, enforcing exact expected credential digests and `createdAt == request.time`.
5. All subsequent `admin_accounts` or `admin_credentials` mutations require either verified Google Owner auth (`arayeshgahyar@gmail.com`) or an atomic `admin_audit_proofs/{proofId}` write created in the same batch using a valid, active, version-matched `actorCredKey` with `createdAt == request.time`.
6. `admin_audit_proofs` is strictly write-once (`allow read, update, delete: if false`).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **List Credentials Scrape**: `getDocs(collection(db, 'admin_credentials'))` -> Denied (`allow list: if false`).
2. **Read Audit Proofs**: `getDoc(doc(db, 'admin_audit_proofs', 'proof-1'))` -> Denied (`allow read: if false`).
3. **Direct Admin Creation Without Proof**: `setDoc(doc(db, 'admin_accounts', 'attacker'), { ... })` -> Denied (`existsAfter` proof check fails).
4. **Re-Bootstrap Overwrite Attack**: Second batch attempting `setDoc(doc(db, 'system_meta', 'admin_seed_v1'), { seeded: true })` -> Denied (`!exists(admin_seed_v1)` fails).
5. **Bootstrap Hijack With Wrong Hash**: Bootstrap batch attempting `admin_credentials/deadbeef...` -> Denied (digest allowlist fails).
6. **Privilege Escalation / Shadow Field**: `setDoc` including extra field `superSecret: true` -> Denied (`hasOnly` check fails).
7. **Revoked Admin Proof Attack**: Batch using `actorCredKey` whose `admin_accounts` record has `active: false` -> Denied (`isValidActorProof` fails).
8. **Stale Password Version Proof**: Batch using old `actorCredKey` whose `credVersion` != `admin_accounts.credVersion` -> Denied (`isValidActorProof` fails).
9. **Replay Attack With Existing Proof ID**: Update using a previously created `lastProofId` -> Denied (`createdAt == request.time` fails).
10. **Forged Client Timestamp**: `create` passing past ISO/Date timestamp instead of `serverTimestamp()` -> Denied (`incoming().createdAt == request.time` fails).
11. **Malformed Document ID Poisoning**: `getDoc(doc(db, 'admin_credentials', 'not-64-hex'))` or `1.5KB` ID -> Denied (`isValidHex64` / `isValidId` fails).
12. **Credential Version Downgrade**: Updating `admin_accounts/{id}` with lower `credVersion` or mutated `createdAt` -> Denied (immutability & monotonic `credVersion >= existing().credVersion` checks fail).
