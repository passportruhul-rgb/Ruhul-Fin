export const EDIT_LOCK_WINDOW_MS = 2 * 24 * 60 * 60 * 1000; // 48 hours (2 days)

export function isEditLockedForRecord(
  createdAt: string | undefined,
  date: string | undefined,
  editLockEnabled: boolean | undefined
): boolean {
  if (!editLockEnabled) return false;
  let ts = NaN;
  if (createdAt) {
    ts = new Date(createdAt).getTime();
  }
  if (!Number.isFinite(ts) && date) {
    ts = new Date(`${date}T00:00:00`).getTime();
  }
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts > EDIT_LOCK_WINDOW_MS;
}

export function getEditLockMessage(isBn: boolean): string {
  return isBn
    ? '২ দিনের সময়সীমা শেষ হওয়ায় এটি এডিট বা ডিলিট করা যাবে না। পরিবর্তন করতে সেটিংস থেকে পিন দিয়ে "এডিট অনুমতি" চালু করুন।'
    : 'Locked after 2 days. Enable "Allow Edit Anytime" in Settings with your PIN to edit or delete.';
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

export async function hashEditPin(
  pin: string,
  existingSalt?: string
): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt || generateSaltHex(16);
  const input = `${salt}:${pin}`;
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure crypto is not available in this browser context.');
  }
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return { hash: bytesToHex(new Uint8Array(digest)), salt };
}

export async function verifyEditPin(
  pin: string,
  storedHash: string | undefined,
  storedSalt: string | undefined
): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashEditPin(pin, storedSalt);
  return hash === storedHash;
}
