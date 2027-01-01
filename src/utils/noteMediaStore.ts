import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

export type VaultMediaKind = 'image' | 'video';

export interface VaultMediaRecord {
  id: string;
  noteId: string;
  kind: VaultMediaKind;
  mimeType: string;
  name: string;
  size: number;
  createdAt: string;
  blob: Blob;
}

export type VaultMediaMeta = Omit<VaultMediaRecord, 'blob'>;

const DB_NAME = 'ruhul_finance_vault_media';
const DB_VERSION = 1;
const STORE_NAME = 'media';
export const MAX_VAULT_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per file

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('noteId', 'noteId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open vault media database'));
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function classifyMediaFile(file: File): VaultMediaKind | null {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'bmp'].includes(ext)) return 'image';
  if (['mp4', 'mov', 'webm', 'mkv', 'm4v', '3gp', 'avi'].includes(ext)) return 'video';
  return null;
}

export async function saveVaultMedia(item: VaultMediaRecord): Promise<void> {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save media'));
      tx.onabort = () => reject(tx.error || new Error('Save media aborted'));
    });
  } finally {
    db.close();
  }
}

export async function getAllVaultMedia(): Promise<VaultMediaRecord[]> {
  const db = await openMediaDb();
  try {
    return await new Promise<VaultMediaRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as VaultMediaRecord[]) || [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error || new Error('Failed to load media'));
    });
  } finally {
    db.close();
  }
}

export async function deleteVaultMediaById(id: string): Promise<void> {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete media'));
    });
  } finally {
    db.close();
  }
}

export async function deleteVaultMediaByNoteId(noteId: string): Promise<void> {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('noteId');
      const req = index.getAllKeys(noteId);
      req.onsuccess = () => {
        const keys = (req.result as IDBValidKey[]) || [];
        for (const key of keys) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete note media'));
    });
  } finally {
    db.close();
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'vault_media';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

export async function exportVaultMediaToDevice(record: VaultMediaRecord): Promise<string> {
  const filename = sanitizeFilename(record.name);
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(record.blob);
    const saved = await Filesystem.writeFile({
      path: `Download/${Date.now()}_${filename}`,
      data: base64,
      directory: Directory.ExternalStorage,
      recursive: true,
    }).catch(async () => {
      return Filesystem.writeFile({
        path: `${Date.now()}_${filename}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
    });
    return saved.uri || filename;
  }

  const url = URL.createObjectURL(record.blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  return filename;
}
