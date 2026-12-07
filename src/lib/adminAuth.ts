import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface AdminSession {
  accountId: string;
  username: string;
  displayName: string;
  role: 'admin';
  credKey: string;
}

export interface AdminAccountRecord {
  accountId: string;
  username: string;
  displayName: string;
  role: 'admin';
  active: boolean;
  credVersion: number;
}

const INITIAL_ADMIN_CRED_HASHES = {
  admin: '1071e6ea2c05425086d15db806bd21f2d49f91d816242200ef5421b303cf0bdc',
  iliyakhalili: '4c268859aee2ddd513e3ac630cab65be4cb94c76d6f644a038e521abc5629144',
} as const;

let seedInFlight: Promise<void> | null = null;

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidAdminUsername(username: string): boolean {
  return /^[a-zA-Z0-9_-]{3,40}$/.test(username.trim());
}

export async function computeCredentialKey(username: string, password: string): Promise<string> {
  const normalized = normalizeUsername(username);
  const encoded = new TextEncoder().encode(`ay-admin-v1:${normalized}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function makeProofId(): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `proof_${Date.now()}_${randomSuffix}`;
}

export async function ensureInitialAdminsSeeded(): Promise<void> {
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    const sentinelRef = doc(db, 'system_meta', 'admin_seed_v1');
    let sentinelSnap;
    try {
      sentinelSnap = await getDoc(sentinelRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'system_meta/admin_seed_v1');
    }

    if (sentinelSnap.exists()) {
      return;
    }

    const batch = writeBatch(db);
    const ts = serverTimestamp();

    batch.set(doc(db, 'admin_accounts', 'admin'), {
      username: 'admin',
      displayName: 'مدیر اصلی سامانه',
      role: 'admin',
      active: true,
      credVersion: 1,
      lastProofId: 'bootstrap_seed_v1',
      createdAt: ts,
      updatedAt: ts,
    });

    batch.set(doc(db, 'admin_accounts', 'iliyakhalili'), {
      username: 'IliyaKhalili',
      displayName: 'ایلیا خلیلی',
      role: 'admin',
      active: true,
      credVersion: 1,
      lastProofId: 'bootstrap_seed_v1',
      createdAt: ts,
      updatedAt: ts,
    });

    batch.set(doc(db, 'admin_credentials', INITIAL_ADMIN_CRED_HASHES.admin), {
      accountId: 'admin',
      credVersion: 1,
      role: 'admin',
      proofId: 'bootstrap_seed_v1',
      createdAt: ts,
    });

    batch.set(doc(db, 'admin_credentials', INITIAL_ADMIN_CRED_HASHES.iliyakhalili), {
      accountId: 'iliyakhalili',
      credVersion: 1,
      role: 'admin',
      proofId: 'bootstrap_seed_v1',
      createdAt: ts,
    });

    batch.set(sentinelRef, {
      seeded: true,
      createdAt: ts,
    });

    try {
      await batch.commit();
    } catch (error) {
      // Another session may have seeded atomically right before commit; verify sentinel before throwing
      try {
        const recheck = await getDoc(sentinelRef);
        if (recheck.exists()) return;
      } catch {
        // Ignore recheck error and surface primary Firestore error
      }
      handleFirestoreError(error, OperationType.WRITE, 'system_meta/admin_seed_v1');
    }
  })().finally(() => {
    seedInFlight = null;
  });

  return seedInFlight;
}

export async function verifyAdminCredentials(
  username: string,
  password: string
): Promise<AdminSession | null> {
  const cleanUser = username.trim();
  if (!isValidAdminUsername(cleanUser) || !password) {
    return null;
  }

  await ensureInitialAdminsSeeded();

  const credKey = await computeCredentialKey(cleanUser, password);
  const credPath = `admin_credentials/${credKey}`;

  let credSnap;
  try {
    credSnap = await getDoc(doc(db, 'admin_credentials', credKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, credPath);
  }

  if (!credSnap.exists()) {
    return null;
  }

  const credData = credSnap.data() as {
    accountId?: string;
    credVersion?: number;
    role?: string;
  };

  if (!credData.accountId || credData.role !== 'admin') {
    return null;
  }

  const accountPath = `admin_accounts/${credData.accountId}`;
  let accountSnap;
  try {
    accountSnap = await getDoc(doc(db, 'admin_accounts', credData.accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, accountPath);
  }

  if (!accountSnap.exists()) {
    return null;
  }

  const accountData = accountSnap.data() as {
    username?: string;
    displayName?: string;
    role?: string;
    active?: boolean;
    credVersion?: number;
  };

  if (
    accountData.active !== true ||
    accountData.role !== 'admin' ||
    accountData.credVersion !== credData.credVersion
  ) {
    return null;
  }

  return {
    accountId: accountSnap.id,
    username: accountData.username || cleanUser,
    displayName: accountData.displayName || cleanUser,
    role: 'admin',
    credKey,
  };
}

export async function fetchAdminAccounts(): Promise<AdminAccountRecord[]> {
  await ensureInitialAdminsSeeded();

  const path = 'admin_accounts';
  try {
    const q = query(collection(db, path), where('role', '==', 'admin'), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data() as {
        username: string;
        displayName: string;
        role: 'admin';
        active: boolean;
        credVersion: number;
      };
      return {
        accountId: d.id,
        username: data.username,
        displayName: data.displayName,
        role: data.role,
        active: data.active,
        credVersion: data.credVersion,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAdminAccount(
  session: AdminSession,
  payload: { username: string; displayName: string; password: string }
): Promise<AdminAccountRecord> {
  const cleanUser = payload.username.trim();
  const cleanDisplay = payload.displayName.trim();
  const accountId = normalizeUsername(cleanUser);

  if (!isValidAdminUsername(cleanUser)) {
    throw new Error('نام کاربری باید بین ۳ تا ۴۰ کاراکتر انگلیسی، عدد، خط تیره یا زیرخط باشد.');
  }
  if (cleanDisplay.length < 2 || cleanDisplay.length > 80) {
    throw new Error('نام نمایشی مدیر باید بین ۲ تا ۸۰ کاراکتر باشد.');
  }
  if (payload.password.length < 4) {
    throw new Error('رمز عبور باید حداقل ۴ کاراکتر باشد.');
  }

  const existingRef = doc(db, 'admin_accounts', accountId);
  let existingSnap;
  try {
    existingSnap = await getDoc(existingRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admin_accounts/${accountId}`);
  }

  if (existingSnap.exists()) {
    throw new Error('این نام کاربری قبلاً در پایگاه داده ثبت شده است.');
  }

  const newCredKey = await computeCredentialKey(cleanUser, payload.password);
  const proofId = makeProofId();
  const ts = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'admin_audit_proofs', proofId), {
    actorCredKey: session.credKey,
    targetAccountId: accountId,
    action: 'create_admin',
    createdAt: ts,
  });

  batch.set(existingRef, {
    username: cleanUser,
    displayName: cleanDisplay,
    role: 'admin',
    active: true,
    credVersion: 1,
    lastProofId: proofId,
    createdAt: ts,
    updatedAt: ts,
  });

  batch.set(doc(db, 'admin_credentials', newCredKey), {
    accountId,
    credVersion: 1,
    role: 'admin',
    proofId,
    createdAt: ts,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admin_accounts/${accountId}`);
  }

  return {
    accountId,
    username: cleanUser,
    displayName: cleanDisplay,
    role: 'admin',
    active: true,
    credVersion: 1,
  };
}

export async function toggleAdminAccountActive(
  session: AdminSession,
  target: AdminAccountRecord
): Promise<boolean> {
  if (target.accountId === session.accountId) {
    throw new Error('امکان غیرفعال کردن حساب کاربری که هم‌اکنون با آن وارد شده‌اید وجود ندارد.');
  }

  const nextActive = !target.active;
  const proofId = makeProofId();
  const ts = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'admin_audit_proofs', proofId), {
    actorCredKey: session.credKey,
    targetAccountId: target.accountId,
    action: 'toggle_admin',
    createdAt: ts,
  });

  batch.update(doc(db, 'admin_accounts', target.accountId), {
    active: nextActive,
    lastProofId: proofId,
    updatedAt: ts,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admin_accounts/${target.accountId}`);
  }

  return nextActive;
}

export async function resetAdminAccountPassword(
  session: AdminSession,
  target: AdminAccountRecord,
  newPassword: string
): Promise<{ nextVersion: number; newCredKey: string }> {
  if (newPassword.length < 4) {
    throw new Error('رمز عبور جدید باید حداقل ۴ کاراکتر باشد.');
  }

  const nextVersion = target.credVersion + 1;
  const newCredKey = await computeCredentialKey(target.username, newPassword);
  const proofId = makeProofId();
  const ts = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'admin_audit_proofs', proofId), {
    actorCredKey: session.credKey,
    targetAccountId: target.accountId,
    action: 'reset_password',
    createdAt: ts,
  });

  batch.update(doc(db, 'admin_accounts', target.accountId), {
    credVersion: nextVersion,
    lastProofId: proofId,
    updatedAt: ts,
  });

  batch.set(doc(db, 'admin_credentials', newCredKey), {
    accountId: target.accountId,
    credVersion: nextVersion,
    role: 'admin',
    proofId,
    createdAt: ts,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admin_accounts/${target.accountId}`);
  }

  return { nextVersion, newCredKey };
}
