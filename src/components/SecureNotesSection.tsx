import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  ImagePlus,
  KeyRound,
  Landmark,
  Link2,
  Lock,
  Mail,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Video,
  X,
} from 'lucide-react';
import { AppSettings, SecureNote } from '../types/finance';
import { hashEditPin, verifyEditPin } from '../utils/editLock';
import { generateId } from '../db/repository';
import {
  VaultMediaKind,
  VaultMediaRecord,
  MAX_VAULT_FILE_BYTES,
  classifyMediaFile,
  deleteVaultMediaById,
  deleteVaultMediaByNoteId,
  exportVaultMediaToDevice,
  formatFileSize,
  getAllVaultMedia,
  saveVaultMedia,
} from '../utils/noteMediaStore';

interface PendingMediaFile {
  tempId: string;
  file: File;
  kind: VaultMediaKind;
  previewUrl: string;
}

interface SecureNotesSectionProps {
  settings: AppSettings;
  isBn: boolean;
  userEmail: string;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSendPasswordReset: () => void;
  onVerifyAccountPassword?: (password: string) => Promise<boolean>;
}

type NoteCategory = SecureNote['category'];

type VaultView = 'locked' | 'setup' | 'reset' | 'change_password' | 'unlocked';

function getSafeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const SecureNotesSection: React.FC<SecureNotesSectionProps> = ({
  settings,
  isBn,
  userEmail,
  onUpdateSettings,
  onSendPasswordReset,
  onVerifyAccountPassword,
}) => {
  const hasPassword = Boolean(settings.notesLockPinHash && settings.notesLockPinSalt);
  const notes = useMemo(() => settings.secureNotes ?? [], [settings.secureNotes]);

  const [vaultView, setVaultView] = useState<VaultView>('locked');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Password form states
  const [unlockInput, setUnlockInput] = useState('');
  const [currentPwdInput, setCurrentPwdInput] = useState('');
  const [newPwdInput, setNewPwdInput] = useState('');
  const [confirmPwdInput, setConfirmPwdInput] = useState('');
  const [recoveryEmailInput, setRecoveryEmailInput] = useState(
    settings.notesRecoveryEmail ?? userEmail ?? ''
  );
  const [resetEmailAccountPwd, setResetEmailAccountPwd] = useState('');
  const [resetOfflineEmailConfirm, setResetOfflineEmailConfirm] = useState('');
  const [resetVerified, setResetVerified] = useState(false);
  const [showPwdFields, setShowPwdFields] = useState(false);

  // Notes editor & viewing state (only active when unlocked)
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | NoteCategory>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteCategory>('password');
  const [noteUsername, setNoteUsername] = useState('');
  const [noteAccountNumber, setNoteAccountNumber] = useState('');
  const [noteRoutingInfo, setNoteRoutingInfo] = useState('');
  const [noteRecoveryInfo, setNoteRecoveryInfo] = useState('');
  const [noteSecret, setNoteSecret] = useState('');
  const [noteUrl, setNoteUrl] = useState('');
  const [noteDetails, setNoteDetails] = useState('');
  const [showFormSecret, setShowFormSecret] = useState(false);
  const [revealedSecretIds, setRevealedSecretIds] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Private in-app photo/video state (strictly loaded ONLY while unlocked)
  const [mediaRecords, setMediaRecords] = useState<VaultMediaRecord[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [pendingFiles, setPendingFiles] = useState<PendingMediaFile[]>([]);
  const [removeMediaIds, setRemoveMediaIds] = useState<string[]>([]);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [viewerMediaId, setViewerMediaId] = useState<string | null>(null);
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilesRef = useRef<PendingMediaFile[]>([]);
  const mediaUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    mediaUrlsRef.current = mediaUrls;
  }, [mediaUrls]);

  const clearPendingFiles = useCallback(() => {
    setPendingFiles((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
  }, []);

  const clearLoadedMedia = useCallback(() => {
    setMediaUrls((prev) => {
      for (const url of Object.values(prev)) {
        URL.revokeObjectURL(url);
      }
      return {};
    });
    setMediaRecords([]);
    setViewerMediaId(null);
    setConfirmDeleteMediaId(null);
  }, []);

  // Load media records only while unlocked; wipe & revoke URLs when locked
  useEffect(() => {
    if (vaultView !== 'unlocked') {
      clearLoadedMedia();
      clearPendingFiles();
      setRemoveMediaIds([]);
      return;
    }

    let cancelled = false;
    void getAllVaultMedia()
      .then((records) => {
        if (cancelled) return;
        const nextUrls: Record<string, string> = {};
        for (const rec of records) {
          nextUrls[rec.id] = URL.createObjectURL(rec.blob);
        }
        setMediaUrls((prev) => {
          for (const url of Object.values(prev)) {
            URL.revokeObjectURL(url);
          }
          return nextUrls;
        });
        setMediaRecords(records);
      })
      .catch(() => {
        // IndexedDB may be unavailable in restricted contexts
      });

    return () => {
      cancelled = true;
    };
  }, [vaultView, clearLoadedMedia, clearPendingFiles]);

  // Revoke any remaining blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of Object.values(mediaUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      for (const item of pendingFilesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Auto-lock vault when user backgrounds or closes the app
  useEffect(() => {
    const lockVault = () => {
      setVaultView('locked');
      setUnlockInput('');
      setCurrentPwdInput('');
      setNewPwdInput('');
      setConfirmPwdInput('');
      setResetEmailAccountPwd('');
      setResetVerified(false);
      setRevealedSecretIds([]);
      setShowFormSecret(false);
      setShowForm(false);
      setConfirmDeleteId(null);
      setRemoveMediaIds([]);
      clearLoadedMedia();
      clearPendingFiles();
      setError('');
    };
    const handleVisibility = () => {
      if (document.hidden) lockVault();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', lockVault);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', lockVault);
    };
  }, [clearLoadedMedia, clearPendingFiles]);

  const flashFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  const resetForm = (defaultCategory: NoteCategory = 'password') => {
    setEditingNoteId(null);
    setNoteTitle('');
    setNoteCategory(defaultCategory);
    setNoteUsername('');
    setNoteAccountNumber('');
    setNoteRoutingInfo('');
    setNoteRecoveryInfo('');
    setNoteSecret('');
    setNoteUrl('');
    setNoteDetails('');
    setShowFormSecret(false);
    setRemoveMediaIds([]);
    clearPendingFiles();
    if (fileInputRef.current) fileInputRef.current.value = '';
    setError('');
  };

  const reloadVaultMedia = async () => {
    const records = await getAllVaultMedia();
    const nextUrls: Record<string, string> = {};
    for (const rec of records) {
      nextUrls[rec.id] = URL.createObjectURL(rec.blob);
    }
    setMediaUrls((prev) => {
      for (const url of Object.values(prev)) {
        URL.revokeObjectURL(url);
      }
      return nextUrls;
    });
    setMediaRecords(records);
  };

  const handlePickMediaFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const added: PendingMediaFile[] = [];
    let skipped = 0;
    let oversized = 0;

    for (const file of fileList) {
      const kind = classifyMediaFile(file);
      if (!kind) {
        skipped += 1;
        continue;
      }
      if (file.size > MAX_VAULT_FILE_BYTES) {
        oversized += 1;
        continue;
      }
      added.push({
        tempId: generateId('tmp'),
        file,
        kind,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (added.length > 0) {
      setPendingFiles((prev) => [...prev, ...added]);
    }
    if (oversized > 0) {
      setError(
        isBn
          ? `${oversized}টি ফাইল ১০০ MB-এর বেশি হওয়ায় বাদ দেওয়া হয়েছে।`
          : `${oversized} file(s) exceeded the 100 MB limit and were skipped.`
      );
    } else if (skipped > 0) {
      setError(
        isBn
          ? 'শুধু ফটো বা ভিডিও ফাইল নির্বাচন করুন।'
          : 'Please select only photo or video files.'
      );
    } else {
      setError('');
    }
  };

  const handleRemovePendingFile = (tempId: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.tempId === tempId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.tempId !== tempId);
    });
  };

  const handleToggleRemoveExistingMedia = (mediaId: string) => {
    setRemoveMediaIds((prev) =>
      prev.includes(mediaId) ? prev.filter((id) => id !== mediaId) : [...prev, mediaId]
    );
  };

  const handleDeleteSingleMedia = async (mediaId: string) => {
    try {
      await deleteVaultMediaById(mediaId);
      setViewerMediaId((prev) => (prev === mediaId ? null : prev));
      setConfirmDeleteMediaId(null);
      await reloadVaultMedia();
      flashFeedback(isBn ? 'ফাইলটি মুছে ফেলা হয়েছে।' : 'Media removed from vault.');
    } catch {
      setError(isBn ? 'ফাইলটি মুছে ফেলা যায়নি।' : 'Could not delete media file.');
    }
  };

  const handleExportMedia = async (record: VaultMediaRecord) => {
    try {
      await exportVaultMediaToDevice(record);
      flashFeedback(isBn ? 'ফাইলটি ডিভাইসে সেভ হয়েছে।' : 'Saved back to device.');
    } catch {
      setError(isBn ? 'ফাইলটি এক্সপোর্ট করা যায়নি।' : 'Could not export media file.');
    }
  };

  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextPwd = newPwdInput.trim();
    if (nextPwd.length < 4) {
      setError(
        isBn ? 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'Password must be at least 4 characters.'
      );
      return;
    }
    if (nextPwd !== confirmPwdInput.trim()) {
      setError(isBn ? 'দুইবার দেওয়া পাসওয়ার্ড মেলেনি।' : 'Password confirmation does not match.');
      return;
    }
    setBusy(true);
    try {
      const { hash, salt } = await hashEditPin(nextPwd);
      const emailToSave = (recoveryEmailInput.trim() || userEmail || '').slice(0, 160);
      onUpdateSettings({
        notesLockPinHash: hash,
        notesLockPinSalt: salt,
        notesRecoveryEmail: emailToSave || undefined,
      });
      setNewPwdInput('');
      setConfirmPwdInput('');
      setVaultView('unlocked');
      flashFeedback(
        isBn ? 'নোট ভল্টের পাসওয়ার্ড সেট হয়েছে।' : 'Notes vault password has been set.'
      );
    } catch {
      setError(
        isBn
          ? 'নিরাপদ এনক্রিপশন পাওয়া যায়নি। HTTPS ব্রাউজার ব্যবহার করুন।'
          : 'Secure crypto is unavailable in this browser context.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!unlockInput.trim()) {
      setError(isBn ? 'পাসওয়ার্ড দিন।' : 'Enter your notes password.');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifyEditPin(
        unlockInput.trim(),
        settings.notesLockPinHash,
        settings.notesLockPinSalt
      );
      if (!ok) {
        setError(
          isBn
            ? 'ভুল পাসওয়ার্ড। ভুলে গেলে নিচে "মেইল দিয়ে রিসেট" চাপুন।'
            : 'Incorrect password. Use email reset below if forgotten.'
        );
        return;
      }
      setUnlockInput('');
      setVaultView('unlocked');
    } catch {
      setError(isBn ? 'পাসওয়ার্ড যাচাই করা যায়নি।' : 'Could not verify password.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const ok = await verifyEditPin(
        currentPwdInput.trim(),
        settings.notesLockPinHash,
        settings.notesLockPinSalt
      );
      if (!ok) {
        setError(isBn ? 'বর্তমান পাসওয়ার্ড সঠিক নয়।' : 'Current password is incorrect.');
        return;
      }
      const nextPwd = newPwdInput.trim();
      if (nextPwd.length < 4) {
        setError(
          isBn
            ? 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
            : 'New password must be at least 4 characters.'
        );
        return;
      }
      if (nextPwd !== confirmPwdInput.trim()) {
        setError(isBn ? 'নতুন পাসওয়ার্ড দুইবার মেলেনি।' : 'New password confirmation does not match.');
        return;
      }
      const { hash, salt } = await hashEditPin(nextPwd);
      const emailToSave = (recoveryEmailInput.trim() || settings.notesRecoveryEmail || userEmail || '').slice(
        0,
        160
      );
      onUpdateSettings({
        notesLockPinHash: hash,
        notesLockPinSalt: salt,
        notesRecoveryEmail: emailToSave || undefined,
      });
      setCurrentPwdInput('');
      setNewPwdInput('');
      setConfirmPwdInput('');
      setVaultView('unlocked');
      flashFeedback(isBn ? 'নোটের পাসওয়ার্ড পরিবর্তন হয়েছে।' : 'Notes password updated.');
    } catch {
      setError(isBn ? 'পাসওয়ার্ড পরিবর্তন করা যায়নি।' : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (!resetVerified) {
        if (onVerifyAccountPassword) {
          if (!resetEmailAccountPwd.trim()) {
            setError(
              isBn
                ? 'আপনার ইমেইল অ্যাকাউন্টের পাসওয়ার্ড দিন।'
                : 'Enter your email account password.'
            );
            return;
          }
          const ok = await onVerifyAccountPassword(resetEmailAccountPwd);
          if (!ok) {
            setError(
              isBn
                ? 'অ্যাকাউন্ট পাসওয়ার্ড মেলেনি। ভুলে গেলে নিচে "ইমেইলে রিসেট লিংক পাঠান" চাপুন।'
                : 'Account password did not match. Tap "Send Reset Email" below if needed.'
            );
            return;
          }
          setResetVerified(true);
          setResetEmailAccountPwd('');
          setNewPwdInput('');
          setConfirmPwdInput('');
          return;
        }

        // Offline fallback: verify recovery email if saved
        const savedEmail = (settings.notesRecoveryEmail || '').trim().toLowerCase();
        const enteredEmail = resetOfflineEmailConfirm.trim().toLowerCase();
        if (!savedEmail) {
          setError(
            isBn
              ? 'ইমেইল ভেরিফিকেশনের জন্য ক্লাউড অ্যাকাউন্টে লগইন করুন।'
              : 'Sign in to your Cloud account to verify and reset via email.'
          );
          return;
        }
        if (enteredEmail !== savedEmail) {
          setError(
            isBn
              ? 'সংরক্ষিত রিকভারি ইমেইলটির সাথে মেলেনি।'
              : 'Entered email does not match your saved recovery email.'
          );
          return;
        }
        setResetVerified(true);
        setResetOfflineEmailConfirm('');
        setNewPwdInput('');
        setConfirmPwdInput('');
        return;
      }

      const nextPwd = newPwdInput.trim();
      if (nextPwd.length < 4) {
        setError(
          isBn
            ? 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
            : 'New password must be at least 4 characters.'
        );
        return;
      }
      if (nextPwd !== confirmPwdInput.trim()) {
        setError(isBn ? 'নতুন পাসওয়ার্ড দুইবার মেলেনি।' : 'New password confirmation does not match.');
        return;
      }
      const { hash, salt } = await hashEditPin(nextPwd);
      onUpdateSettings({
        notesLockPinHash: hash,
        notesLockPinSalt: salt,
      });
      setResetVerified(false);
      setNewPwdInput('');
      setConfirmPwdInput('');
      setVaultView('unlocked');
      flashFeedback(isBn ? 'নোটের পাসওয়ার্ড রিসেট হয়েছে।' : 'Notes password has been reset.');
    } catch {
      setError(isBn ? 'রিসেট সম্পন্ন করা যায়নি।' : 'Could not complete reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const title = noteTitle.trim();
    if (!title) {
      setError(
        noteCategory === 'bank'
          ? isBn
            ? 'ব্যাংকের নাম লিখুন।'
            : 'Please enter the bank name.'
          : noteCategory === 'email'
            ? isBn
              ? 'ইমেইলের লেবেল/নাম লিখুন।'
              : 'Please enter a label for this email.'
            : noteCategory === 'link'
              ? isBn
                ? 'সাইটের নাম লিখুন।'
                : 'Please enter the site name.'
              : isBn
                ? 'শিরোনাম লিখুন।'
                : 'Please enter a title.'
      );
      return;
    }

    const cleanUrl = noteUrl.trim();
    if (noteCategory === 'link' && !cleanUrl) {
      setError(isBn ? 'ওয়েবসাইট লিংক দিন।' : 'Please enter a website URL.');
      return;
    }
    if ((noteCategory === 'password' || noteCategory === 'link') && cleanUrl && !getSafeExternalUrl(cleanUrl)) {
      setError(
        isBn
          ? 'সঠিক লিংক দিন (যেমন https://example.com)।'
          : 'Please enter a valid web link (e.g. https://example.com).'
      );
      return;
    }

    const cleanDetails = noteDetails.trim();
    if (noteCategory === 'note' && !cleanDetails) {
      setError(isBn ? 'নোটের লেখা লিখুন।' : 'Please write your note content.');
      return;
    }

    const keptExistingCount = editingNoteId
      ? mediaRecords.filter((m) => m.noteId === editingNoteId && !removeMediaIds.includes(m.id)).length
      : 0;
    if (noteCategory === 'media' && keptExistingCount === 0 && pendingFiles.length === 0) {
      setError(
        isBn
          ? 'অন্তত একটি ফটো বা ভিডিও নির্বাচন করুন।'
          : 'Please select at least one photo or video.'
      );
      return;
    }

    const now = new Date().toISOString();
    const noteId = editingNoteId || generateId('note');
    const base: SecureNote = {
      id: noteId,
      title: title.slice(0, 120),
      category: noteCategory,
      updatedAt: now,
    };

    const opt = (val: string, max: number) => (val.trim() ? val.trim().slice(0, max) : undefined);

    let entry: SecureNote = base;
    if (noteCategory === 'password') {
      entry = {
        ...base,
        username: opt(noteUsername, 200),
        secret: noteSecret ? noteSecret.slice(0, 300) : undefined,
        url: opt(cleanUrl, 500),
        details: opt(cleanDetails, 1200),
      };
    } else if (noteCategory === 'bank') {
      entry = {
        ...base,
        username: opt(noteUsername, 200),
        accountNumber: opt(noteAccountNumber, 200),
        routingInfo: opt(noteRoutingInfo, 300),
        secret: noteSecret ? noteSecret.slice(0, 300) : undefined,
        details: opt(cleanDetails, 1200),
      };
    } else if (noteCategory === 'email') {
      entry = {
        ...base,
        username: opt(noteUsername, 200),
        secret: noteSecret ? noteSecret.slice(0, 300) : undefined,
        recoveryInfo: opt(noteRecoveryInfo, 300),
        details: opt(cleanDetails, 1200),
      };
    } else if (noteCategory === 'link') {
      entry = {
        ...base,
        url: opt(cleanUrl, 500),
        details: opt(cleanDetails, 1200),
      };
    } else {
      entry = {
        ...base,
        details: opt(cleanDetails, 1200),
      };
    }

    setMediaBusy(true);
    try {
      const hasMediaOps = pendingFiles.length > 0 || removeMediaIds.length > 0;
      if (removeMediaIds.length > 0) {
        for (const mid of removeMediaIds) {
          await deleteVaultMediaById(mid);
        }
      }
      if (pendingFiles.length > 0) {
        for (const item of pendingFiles) {
          const mimeType =
            item.file.type || (item.kind === 'video' ? 'video/mp4' : 'image/jpeg');
          await saveVaultMedia({
            id: generateId('med'),
            noteId,
            kind: item.kind,
            mimeType,
            name: item.file.name || `${item.kind}_${Date.now()}`,
            size: item.file.size,
            createdAt: new Date().toISOString(),
            blob: item.file,
          });
        }
      }
      if (hasMediaOps) {
        await reloadVaultMedia();
      }

      const nextNotes = editingNoteId
        ? notes.map((n) => (n.id === editingNoteId ? entry : n))
        : [entry, ...notes];

      onUpdateSettings({ secureNotes: nextNotes.slice(0, 100) });
      const addedMediaCount = pendingFiles.length;
      resetForm();
      setShowForm(false);
      flashFeedback(
        addedMediaCount > 0
          ? isBn
            ? `সেভ হয়েছে (${addedMediaCount}টি ফাইল অ্যাপে জমা আছে—চাইলে গ্যালারি থেকে মূল ফাইল মুছে দিন)।`
            : `Saved (${addedMediaCount} file(s) stored in app—delete originals from gallery if desired).`
          : editingNoteId
            ? isBn
              ? 'নোট আপডেট হয়েছে।'
              : 'Note updated.'
            : isBn
              ? 'নতুন নোট সেভ হয়েছে।'
              : 'Note saved securely.'
      );
    } catch {
      setError(
        isBn
          ? 'ফটো/ভিডিও সেভ করা যায়নি। ফোনের স্টোরেজ জায়গা যাচাই করুন।'
          : 'Could not save photo/video. Please check available device storage.'
      );
    } finally {
      setMediaBusy(false);
    }
  };

  const handleEditNote = (note: SecureNote) => {
    setEditingNoteId(note.id);
    setNoteTitle(note.title);
    setNoteCategory(note.category);
    setNoteUsername(note.username ?? '');
    setNoteAccountNumber(note.accountNumber ?? '');
    setNoteRoutingInfo(note.routingInfo ?? '');
    setNoteRecoveryInfo(note.recoveryInfo ?? '');
    setNoteSecret(note.secret ?? '');
    setNoteUrl(note.url ?? '');
    setNoteDetails(note.details ?? '');
    setShowFormSecret(false);
    setRemoveMediaIds([]);
    clearPendingFiles();
    setError('');
    setShowForm(true);
  };

  const handleDeleteNote = (id: string) => {
    const nextNotes = notes.filter((n) => n.id !== id);
    onUpdateSettings({ secureNotes: nextNotes });
    void deleteVaultMediaByNoteId(id)
      .then(() => reloadVaultMedia())
      .catch(() => {
        // Ignore cleanup failure
      });
    setConfirmDeleteId(null);
    if (editingNoteId === id) {
      resetForm();
      setShowForm(false);
    }
    flashFeedback(isBn ? 'নোট মুছে ফেলা হয়েছে।' : 'Note deleted.');
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const mediaByNoteId = useMemo(() => {
    const map: Record<string, VaultMediaRecord[]> = {};
    for (const rec of mediaRecords) {
      if (!map[rec.noteId]) map[rec.noteId] = [];
      map[rec.noteId].push(rec);
    }
    return map;
  }, [mediaRecords]);

  const viewerRecord = useMemo(
    () => (viewerMediaId ? mediaRecords.find((m) => m.id === viewerMediaId) ?? null : null),
    [viewerMediaId, mediaRecords]
  );

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (filterCat !== 'all' && n.category !== filterCat) return false;
      if (!q) return true;
      const mediaNames = (mediaByNoteId[n.id] ?? []).map((m) => m.name).join(' ');
      return `${n.title} ${n.username ?? ''} ${n.accountNumber ?? ''} ${n.routingInfo ?? ''} ${n.recoveryInfo ?? ''} ${n.url ?? ''} ${n.details ?? ''} ${mediaNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [notes, search, filterCat, mediaByNoteId]);

  const categoryOrder: NoteCategory[] = ['password', 'bank', 'email', 'link', 'note', 'media'];

  const categoryMeta: Record<
    NoteCategory,
    { labelBn: string; labelEn: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    password: { labelBn: 'পাসওয়ার্ড', labelEn: 'Password', icon: KeyRound },
    bank: { labelBn: 'ব্যাংক তথ্য', labelEn: 'Bank', icon: Landmark },
    email: { labelBn: 'ইমেইল', labelEn: 'Email', icon: Mail },
    link: { labelBn: 'লিংক', labelEn: 'Link', icon: Link2 },
    note: { labelBn: 'নোট', labelEn: 'Note', icon: FileText },
    media: { labelBn: 'ফটো/ভিডিও', labelEn: 'Media', icon: ImagePlus },
  };

  const inputClass =
    'min-h-[40px] w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {vaultView === 'unlocked' ? (
            <Unlock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          )}
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            {isBn ? 'গোপন নোট (ভল্ট)' : 'Private Notes Vault'}
          </h2>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            ({notes.length})
          </span>
        </div>

        {vaultView === 'unlocked' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCurrentPwdInput('');
                setNewPwdInput('');
                setConfirmPwdInput('');
                setRecoveryEmailInput(settings.notesRecoveryEmail ?? userEmail ?? '');
                setError('');
                setVaultView('change_password');
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
            >
              <KeyRound className="h-3 w-3" />
              <span>{isBn ? 'পাসওয়ার্ড বদল' : 'Password'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setVaultView('locked');
                setRevealedSecretIds([]);
                setShowForm(false);
                setConfirmDeleteId(null);
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <Lock className="h-3 w-3" />
              <span>{isBn ? 'লক করুন' : 'Lock'}</span>
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* LOCKED VIEW — Zero note contents rendered */}
      {vaultView === 'locked' && (
        <div className="mt-4">
          {!hasPassword ? (
            <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/80 p-4 text-center dark:border-neutral-700 dark:bg-[#0D1612]">
              <Lock className="mx-auto h-6 w-6 text-emerald-700 dark:text-emerald-400" />
              <p className="mt-2 text-xs font-medium text-neutral-700 dark:text-neutral-200">
                {isBn
                  ? 'পাসওয়ার্ড, ইউজারনেম, ব্যাংক তথ্য ও গুরুত্বপূর্ণ লিংক নিরাপদে রাখতে পাসওয়ার্ড সেট করুন।'
                  : 'Set a password to securely store passwords, usernames, bank details, and links.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewPwdInput('');
                  setConfirmPwdInput('');
                  setRecoveryEmailInput(userEmail || '');
                  setError('');
                  setVaultView('setup');
                }}
                className="mt-3 min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
              >
                {isBn ? 'নোটের পাসওয়ার্ড সেট করুন' : 'Set Notes Password'}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3">
              <div className="relative">
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  value={unlockInput}
                  onChange={(e) => setUnlockInput(e.target.value)}
                  placeholder={isBn ? 'নোট দেখার পাসওয়ার্ড দিন' : 'Enter notes password'}
                  className={`${inputClass} pr-10`}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPwdFields((p) => !p)}
                  aria-label="Toggle password"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                >
                  {showPwdFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>{isBn ? 'খুলুন (Unlock)' : 'Unlock Notes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmailAccountPwd('');
                    setResetOfflineEmailConfirm('');
                    setResetVerified(false);
                    setNewPwdInput('');
                    setConfirmPwdInput('');
                    setError('');
                    setVaultView('reset');
                  }}
                  className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{isBn ? 'মেইল দিয়ে রিসেট' : 'Reset via Email'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* FIRST-TIME SETUP */}
      {vaultView === 'setup' && (
        <form onSubmit={(e) => void handleSetupPassword(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
              </label>
              <input
                type={showPwdFields ? 'text' : 'password'}
                value={newPwdInput}
                onChange={(e) => setNewPwdInput(e.target.value)}
                placeholder={isBn ? 'কমপক্ষে ৪ অক্ষর' : 'At least 4 characters'}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'পুনরায় পাসওয়ার্ড' : 'Confirm Password'}
              </label>
              <input
                type={showPwdFields ? 'text' : 'password'}
                value={confirmPwdInput}
                onChange={(e) => setConfirmPwdInput(e.target.value)}
                placeholder={isBn ? 'আবার লিখুন' : 'Repeat password'}
                className={inputClass}
                required
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              {isBn ? 'রিকভারি ইমেইল (পাসওয়ার্ড রিসেটের জন্য)' : 'Recovery Email (for password reset)'}
            </label>
            <input
              type="email"
              value={recoveryEmailInput}
              onChange={(e) => setRecoveryEmailInput(e.target.value)}
              placeholder="example@gmail.com"
              className={inputClass}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {isBn ? 'সেট ও আনলক করুন' : 'Set & Unlock'}
            </button>
            <button
              type="button"
              onClick={() => setShowPwdFields((p) => !p)}
              className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
            >
              {showPwdFields ? (isBn ? 'লুকান' : 'Hide') : isBn ? 'দেখুন' : 'Show'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setVaultView('locked');
              }}
              className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {/* CHANGE PASSWORD */}
      {vaultView === 'change_password' && (
        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              {isBn ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'}
            </label>
            <input
              type="password"
              value={currentPwdInput}
              onChange={(e) => setCurrentPwdInput(e.target.value)}
              className={inputClass}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
              </label>
              <input
                type="password"
                value={newPwdInput}
                onChange={(e) => setNewPwdInput(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'পুনরায় নতুন পাসওয়ার্ড' : 'Confirm New Password'}
              </label>
              <input
                type="password"
                value={confirmPwdInput}
                onChange={(e) => setConfirmPwdInput(e.target.value)}
                className={inputClass}
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {isBn ? 'পাসওয়ার্ড আপডেট' : 'Update Password'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setVaultView('unlocked');
              }}
              className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {/* RESET PASSWORD VIA EMAIL */}
      {vaultView === 'reset' && (
        <form onSubmit={(e) => void handleResetPassword(e)} className="mt-4 space-y-3">
          {!resetVerified ? (
            onVerifyAccountPassword ? (
              <>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {isBn
                    ? `ইমেইল (${userEmail}) অ্যাকাউন্টের পাসওয়ার্ড যাচাই করে নোটের নতুন পাসওয়ার্ড সেট করুন।`
                    : `Verify your email (${userEmail}) account password to reset your Notes password.`}
                </p>
                <input
                  type="password"
                  value={resetEmailAccountPwd}
                  onChange={(e) => setResetEmailAccountPwd(e.target.value)}
                  placeholder={isBn ? 'ইমেইল অ্যাকাউন্ট পাসওয়ার্ড' : 'Account login password'}
                  className={inputClass}
                  required
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                    >
                      {isBn ? 'যাচাই করুন' : 'Verify'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setVaultView('locked');
                      }}
                      className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
                    >
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={onSendPasswordReset}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>{isBn ? 'ইমেইলে রিসেট লিংক পাঠান' : 'Send Reset Email'}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {settings.notesRecoveryEmail
                    ? isBn
                      ? 'সংরক্ষিত রিকভারি ইমেইলটি লিখে নিশ্চিত করুন (অথবা পূর্ণ ইমেইল যাচাইয়ের জন্য ক্লাউড অ্যাকাউন্টে লগইন করুন)।'
                      : 'Enter your saved recovery email to confirm reset (or sign in to Cloud Mode for full email verification).'
                    : isBn
                      ? 'রিসেট করতে ক্লাউড অ্যাকাউন্টে লগইন করুন।'
                      : 'Sign in to your Cloud account to verify and reset via email.'}
                </p>
                {settings.notesRecoveryEmail && (
                  <input
                    type="email"
                    value={resetOfflineEmailConfirm}
                    onChange={(e) => setResetOfflineEmailConfirm(e.target.value)}
                    placeholder="example@gmail.com"
                    className={inputClass}
                    required
                  />
                )}
                <div className="flex items-center gap-2">
                  {settings.notesRecoveryEmail && (
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                    >
                      {isBn ? 'যাচাই করুন' : 'Confirm Email'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setVaultView('locked');
                    }}
                    className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
                  >
                    {isBn ? 'ফিরুন' : 'Back'}
                  </button>
                </div>
              </>
            )
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                    {isBn ? 'নতুন নোট পাসওয়ার্ড' : 'New Notes Password'}
                  </label>
                  <input
                    type="password"
                    value={newPwdInput}
                    onChange={(e) => setNewPwdInput(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                    {isBn ? 'পুনরায় দিন' : 'Confirm Password'}
                  </label>
                  <input
                    type="password"
                    value={confirmPwdInput}
                    onChange={(e) => setConfirmPwdInput(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                >
                  {isBn ? 'নতুন পাসওয়ার্ড সেভ' : 'Save New Password'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetVerified(false);
                    setError('');
                    setVaultView('locked');
                  }}
                  className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* UNLOCKED VIEW */}
      {vaultView === 'unlocked' && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isBn ? 'নোট খুঁজুন...' : 'Search notes...'}
                className={`${inputClass} pl-8`}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm(filterCat !== 'all' ? filterCat : 'password');
                setShowForm((p) => !p);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{showForm ? (isBn ? 'বন্ধ' : 'Close') : isBn ? 'নতুন নোট' : 'Add Note'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', ...categoryOrder] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  filterCat === cat
                    ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300'
                }`}
              >
                {cat === 'all'
                  ? isBn
                    ? 'সব'
                    : 'All'
                  : isBn
                    ? categoryMeta[cat].labelBn
                    : categoryMeta[cat].labelEn}
              </button>
            ))}
          </div>

          {showForm && (
            <form
              onSubmit={(e) => void handleSaveNote(e)}
              className="space-y-3 rounded-xl border border-emerald-200/70 bg-neutral-50 p-4 dark:border-emerald-900/60 dark:bg-[#0D1612]"
            >
              {/* 6-Type Picker */}
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                  {isBn ? 'কী ধরনের তথ্য রাখবেন?' : 'What are you saving?'}
                </p>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {categoryOrder.map((cat) => {
                    const meta = categoryMeta[cat];
                    const CatIcon = meta.icon;
                    const active = noteCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setNoteCategory(cat);
                          setError('');
                        }}
                        className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200'
                        }`}
                      >
                        <CatIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{isBn ? meta.labelBn : meta.labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* PASSWORD / LOGIN FORM */}
              {noteCategory === 'password' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'ওয়েবসাইট / অ্যাপের নাম *' : 'Website / App Name *'}
                    </label>
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={isBn ? 'যেমন: Facebook, bKash App' : 'e.g. Facebook, Portal'}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'ইউজারনেম / আইডি / মোবাইল' : 'Username / ID / Phone'}
                      </label>
                      <input
                        type="text"
                        value={noteUsername}
                        onChange={(e) => setNoteUsername(e.target.value)}
                        placeholder={isBn ? 'ইউজারনেম বা আইডি' : 'Enter username or ID'}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'পাসওয়ার্ড / পিন' : 'Password / PIN'}
                      </label>
                      <div className="relative">
                        <input
                          type={showFormSecret ? 'text' : 'password'}
                          value={noteSecret}
                          onChange={(e) => setNoteSecret(e.target.value)}
                          placeholder={isBn ? 'পাসওয়ার্ড লিখুন' : 'Enter password'}
                          className={`${inputClass} pr-9`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowFormSecret((p) => !p)}
                          aria-label="Toggle password"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                        >
                          {showFormSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'লগইন লিংক (ঐচ্ছিক)' : 'Website Link (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={noteUrl}
                      onChange={(e) => setNoteUrl(e.target.value)}
                      placeholder="https://example.com"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'অতিরিক্ত নোট (ঐচ্ছিক)' : 'Extra Note (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'সিকিউরিটি প্রশ্ন বা অন্য কিছু...' : 'Security questions, hints, etc.'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                    />
                  </div>
                </div>
              )}

              {/* BANK INFO FORM */}
              {noteCategory === 'bank' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'ব্যাংকের নাম *' : 'Bank Name *'}
                      </label>
                      <input
                        type="text"
                        value={noteTitle}
                        onChange={(e) => setNoteTitle(e.target.value)}
                        placeholder={isBn ? 'যেমন: সোনালী ব্যাংক / ইসলামী ব্যাংক' : 'e.g. City Bank / Al Rajhi'}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'একাউন্ট হোল্ডারের নাম' : 'Account Holder Name'}
                      </label>
                      <input
                        type="text"
                        value={noteUsername}
                        onChange={(e) => setNoteUsername(e.target.value)}
                        placeholder={isBn ? 'পূর্ণ নাম' : 'Full name on account'}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'একাউন্ট নম্বর' : 'Account Number'}
                      </label>
                      <input
                        type="text"
                        value={noteAccountNumber}
                        onChange={(e) => setNoteAccountNumber(e.target.value)}
                        placeholder={isBn ? 'যেমন: 1234567890' : 'e.g. 1234567890'}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'রাউটিং / শাখা / SWIFT / IBAN' : 'Routing / Branch / SWIFT / IBAN'}
                      </label>
                      <input
                        type="text"
                        value={noteRoutingInfo}
                        onChange={(e) => setNoteRoutingInfo(e.target.value)}
                        placeholder={isBn ? 'শাখা, রাউটিং বা IBAN' : 'Branch, Routing, SWIFT, IBAN'}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'কার্ড / ATM পিন বা নেট ব্যাংকিং পাসওয়ার্ড (ঐচ্ছিক)' : 'Card/ATM PIN or Net-Banking Password (Optional)'}
                    </label>
                    <div className="relative">
                      <input
                        type={showFormSecret ? 'text' : 'password'}
                        value={noteSecret}
                        onChange={(e) => setNoteSecret(e.target.value)}
                        placeholder={isBn ? 'পিন বা পাসওয়ার্ড' : 'PIN or password'}
                        className={`${inputClass} pr-9`}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormSecret((p) => !p)}
                        aria-label="Toggle secret"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                      >
                        {showFormSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'অতিরিক্ত ব্যাংক তথ্য (ঐচ্ছিক)' : 'Extra Bank Details (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'কার্ডের মেয়াদ, হেল্পলাইন বা অন্য নোট...' : 'Card info, helpline, or notes...'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                    />
                  </div>
                </div>
              )}

              {/* EMAIL FORM */}
              {noteCategory === 'email' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'ইমেইলের নাম / লেবেল *' : 'Email Label *'}
                      </label>
                      <input
                        type="text"
                        value={noteTitle}
                        onChange={(e) => setNoteTitle(e.target.value)}
                        placeholder={isBn ? 'যেমন: ব্যক্তিগত Gmail / অফিস মেইল' : 'e.g. Personal Gmail / Work Email'}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}
                      </label>
                      <input
                        type="email"
                        value={noteUsername}
                        onChange={(e) => setNoteUsername(e.target.value)}
                        placeholder="example@gmail.com"
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'ইমেইল পাসওয়ার্ড' : 'Email Password'}
                      </label>
                      <div className="relative">
                        <input
                          type={showFormSecret ? 'text' : 'password'}
                          value={noteSecret}
                          onChange={(e) => setNoteSecret(e.target.value)}
                          placeholder={isBn ? 'পাসওয়ার্ড লিখুন' : 'Enter password'}
                          className={`${inputClass} pr-9`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowFormSecret((p) => !p)}
                          aria-label="Toggle password"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                        >
                          {showFormSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'রিকভারি ফোন / ইমেইল' : 'Recovery Phone / Email'}
                      </label>
                      <input
                        type="text"
                        value={noteRecoveryInfo}
                        onChange={(e) => setNoteRecoveryInfo(e.target.value)}
                        placeholder={isBn ? 'রিকভারি নম্বর বা মেইল' : 'Phone number or backup email'}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'অতিরিক্ত নোট / 2FA ব্যাকআপ কোড (ঐচ্ছিক)' : 'Extra Note / 2FA Backup Codes (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'ব্যাকআপ কোড বা প্রয়োজনীয় তথ্য...' : 'Backup codes or notes...'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                    />
                  </div>
                </div>
              )}

              {/* LINK / URL FORM */}
              {noteCategory === 'link' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'সাইটের নাম *' : 'Site Name *'}
                    </label>
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={isBn ? 'যেমন: পাসপোর্ট পোর্টাল / অফিস সাইট' : 'e.g. Passport Portal / Work Site'}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'ওয়েবসাইট লিংক (URL) *' : 'Website URL *'}
                    </label>
                    <input
                      type="text"
                      value={noteUrl}
                      onChange={(e) => setNoteUrl(e.target.value)}
                      placeholder="https://example.com"
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)' : 'Short Description (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'এই লিংকটি কী কাজের...' : 'What this link is for...'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                    />
                  </div>
                </div>
              )}

              {/* GENERAL NOTE FORM */}
              {noteCategory === 'note' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'শিরোনাম *' : 'Title *'}
                    </label>
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={isBn ? 'নোটের শিরোনাম লিখুন' : 'Enter note title'}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'নোটের লেখা *' : 'Note Content *'}
                    </label>
                    <textarea
                      rows={5}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'আপনার গোপন নোট এখানে লিখুন...' : 'Write your private note here...'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs leading-relaxed text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                      required
                    />
                  </div>
                </div>
              )}

              {/* PHOTO / VIDEO FORM */}
              {noteCategory === 'media' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'শিরোনাম *' : 'Title *'}
                    </label>
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={
                        isBn
                          ? 'যেমন: পাসপোর্ট কপি, কার্ডের ছবি, গোপন ভিডিও'
                          : 'e.g. Passport copy, Card photo, Private video'
                      }
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'বিবরণ (ঐচ্ছিক)' : 'Description (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={noteDetails}
                      onChange={(e) => setNoteDetails(e.target.value)}
                      placeholder={isBn ? 'ছবি বা ভিডিও সম্পর্কে ছোট নোট...' : 'Optional short note...'}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
                    />
                  </div>
                </div>
              )}

              {/* PRIVATE PHOTO / VIDEO ATTACHMENT PICKER (dedicated for media, optional for other note types) */}
              <div className="rounded-xl border border-dashed border-emerald-300/80 bg-white p-3 dark:border-emerald-800/70 dark:bg-[#121D18]">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handlePickMediaFiles}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImagePlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                      {noteCategory === 'media'
                        ? isBn
                          ? 'ফটো বা ভিডিও নির্বাচন করুন *'
                          : 'Select Photos or Videos *'
                        : isBn
                          ? 'ফটো / ভিডিও সংযুক্ত করুন (ঐচ্ছিক)'
                          : 'Attach Photo / Video (Optional)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{isBn ? 'ফাইল যোগ করুন' : 'Add Files'}</span>
                  </button>
                </div>

                {/* Existing attachments while editing */}
                {editingNoteId && (mediaByNoteId[editingNoteId] ?? []).length > 0 && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {(mediaByNoteId[editingNoteId] ?? []).map((rec) => {
                      const markedRemove = removeMediaIds.includes(rec.id);
                      const url = mediaUrls[rec.id];
                      return (
                        <div
                          key={rec.id}
                          className={`relative overflow-hidden rounded-lg border ${
                            markedRemove
                              ? 'border-rose-400 opacity-45'
                              : 'border-neutral-200 dark:border-neutral-700'
                          }`}
                        >
                          <div className="aspect-square bg-neutral-100 dark:bg-neutral-900">
                            {url && rec.kind === 'image' ? (
                              <img src={url} alt={rec.name} className="h-full w-full object-cover" />
                            ) : url ? (
                              <div className="relative h-full w-full">
                                <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                                <Video className="absolute bottom-1 left-1 h-3.5 w-3.5 text-white drop-shadow" />
                              </div>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleRemoveExistingMedia(rec.id)}
                            aria-label="Toggle remove media"
                            className={`absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full text-white shadow ${
                              markedRemove ? 'bg-emerald-600' : 'bg-rose-600/90'
                            }`}
                          >
                            {markedRemove ? <RotateCcw className="h-3 w-3" /> : <X className="h-3 w-3" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Newly picked pending files */}
                {pendingFiles.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {pendingFiles.map((item) => (
                      <div
                        key={item.tempId}
                        className="relative overflow-hidden rounded-lg border border-emerald-400/70 dark:border-emerald-700"
                      >
                        <div className="aspect-square bg-neutral-100 dark:bg-neutral-900">
                          {item.kind === 'image' ? (
                            <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="relative h-full w-full">
                              <video
                                src={item.previewUrl}
                                muted
                                playsInline
                                preload="metadata"
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-medium text-white">
                                <Video className="h-2.5 w-2.5" />
                                {formatFileSize(item.file.size)}
                              </span>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemovePendingFile(item.tempId)}
                          aria-label="Remove file"
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <p className="mt-2 text-[10px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {isBn
                    ? 'ফাইলগুলো অ্যাপের ভেতরে এই ডিভাইসে গোপনে জমা থাকবে (গ্যালারিতে দেখাবে না)। নিরাপত্তার কারণে ফোন/ব্রাউজার গ্যালারি থেকে মূল ফাইল অটো-ডিলিট করতে দেয় না—ইমপোর্ট করার পর গ্যালারি থেকে নিজে মুছে দিন।'
                    : 'Stored privately inside this app on this device (hidden from gallery). Due to device/browser security, delete the original from your gallery after importing.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={mediaBusy}
                  className="min-h-[38px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                >
                  {mediaBusy
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : editingNoteId
                      ? isBn
                        ? 'আপডেট'
                        : 'Update'
                      : isBn
                        ? 'সেভ করুন'
                        : 'Save Note'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowForm(false);
                  }}
                  className="min-h-[38px] px-3 text-xs font-medium text-neutral-500"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            </form>
          )}

          {filteredNotes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-neutral-200 py-8 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
              {notes.length === 0
                ? isBn
                  ? 'এখনো কোনো নোট যোগ করা হয়নি।'
                  : 'No notes saved yet.'
                : isBn
                  ? 'খোঁজার সাথে মিলে এমন নোট নেই।'
                  : 'No matching notes found.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredNotes.map((note) => {
                const IconComp = categoryMeta[note.category]?.icon ?? FileText;
                const isSecretVisible = revealedSecretIds.includes(note.id);
                const safeHref = getSafeExternalUrl(note.url);

                return (
                  <div
                    key={note.id}
                    className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-[#0D1612]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <IconComp className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">
                            {note.title}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                            {isBn
                              ? categoryMeta[note.category].labelBn
                              : categoryMeta[note.category].labelEn}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditNote(note)}
                          aria-label="Edit"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-200/70 hover:text-emerald-700 dark:hover:bg-neutral-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === note.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(note.id)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700"
                            >
                              {isBn ? 'মুছুন' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-1.5 py-1 text-[10px] font-medium text-neutral-500"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(note.id)}
                            aria-label="Delete"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5 text-xs">
                      {note.username && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            <span className="text-[10px] text-neutral-400">
                              {note.category === 'bank'
                                ? isBn
                                  ? 'হোল্ডার: '
                                  : 'Holder: '
                                : note.category === 'email'
                                  ? isBn
                                    ? 'ইমেইল: '
                                    : 'Email: '
                                  : isBn
                                    ? 'আইডি: '
                                    : 'User: '}
                            </span>
                            <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200">
                              {note.username}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-u`, note.username!)}
                            aria-label="Copy username"
                            className="shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-u` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {note.accountNumber && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            <span className="text-[10px] text-neutral-400">
                              {isBn ? 'একাউন্ট নং: ' : 'Account No: '}
                            </span>
                            <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                              {note.accountNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-a`, note.accountNumber!)}
                            aria-label="Copy account number"
                            className="shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-a` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {note.routingInfo && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            <span className="text-[10px] text-neutral-400">
                              {isBn ? 'রাউটিং/শাখা/IBAN: ' : 'Routing/IBAN: '}
                            </span>
                            <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200">
                              {note.routingInfo}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-r`, note.routingInfo!)}
                            aria-label="Copy routing info"
                            className="shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-r` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {note.secret && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            <span className="text-[10px] text-neutral-400">
                              {note.category === 'bank'
                                ? isBn
                                  ? 'পিন/পাসওয়ার্ড: '
                                  : 'PIN/Pwd: '
                                : isBn
                                  ? 'পাসওয়ার্ড: '
                                  : 'Password: '}
                            </span>
                            <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                              {isSecretVisible ? note.secret : '••••••••'}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSecretIds((prev) =>
                                  prev.includes(note.id)
                                    ? prev.filter((x) => x !== note.id)
                                    : [...prev, note.id]
                                )
                              }
                              aria-label="Toggle secret"
                              className="text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                            >
                              {isSecretVisible ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`${note.id}-s`, note.secret!)}
                              aria-label="Copy secret"
                              className="text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                            >
                              {copiedKey === `${note.id}-s` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {note.recoveryInfo && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            <span className="text-[10px] text-neutral-400">
                              {isBn ? 'রিকভারি: ' : 'Recovery: '}
                            </span>
                            <span className="font-medium text-neutral-800 dark:text-neutral-200">
                              {note.recoveryInfo}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-rec`, note.recoveryInfo!)}
                            aria-label="Copy recovery info"
                            className="shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-rec` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {note.url && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <div className="min-w-0 truncate">
                            {safeHref ? (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-400"
                              >
                                <span className="truncate">{note.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-neutral-600 dark:text-neutral-300">{note.url}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-l`, note.url!)}
                            aria-label="Copy link"
                            className="shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-l` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {note.details && (
                        <div className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#121D18]">
                          <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                            {note.details}
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${note.id}-d`, note.details!)}
                            aria-label="Copy details"
                            className="mt-0.5 shrink-0 text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {copiedKey === `${note.id}-d` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {(mediaByNoteId[note.id] ?? []).length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1 sm:grid-cols-4">
                          {(mediaByNoteId[note.id] ?? []).map((rec) => {
                            const url = mediaUrls[rec.id];
                            if (!url) return null;
                            return (
                              <button
                                key={rec.id}
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteMediaId(null);
                                  setViewerMediaId(rec.id);
                                }}
                                className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                              >
                                {rec.kind === 'image' ? (
                                  <img
                                    src={url}
                                    alt={rec.name}
                                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                  />
                                ) : (
                                  <>
                                    <video
                                      src={url}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="h-full w-full object-cover"
                                    />
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white">
                                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                                      </span>
                                    </div>
                                    <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-medium text-white">
                                      {formatFileSize(rec.size)}
                                    </span>
                                  </>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* FULL-SCREEN PRIVATE MEDIA VIEWER */}
      {vaultView === 'unlocked' &&
        viewerRecord &&
        mediaUrls[viewerRecord.id] &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
            role="dialog"
            aria-modal="true"
            aria-label={viewerRecord.name}
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{viewerRecord.name}</p>
                <p className="text-[11px] text-white/60">
                  {viewerRecord.kind === 'video'
                    ? isBn
                      ? 'ভিডিও'
                      : 'Video'
                    : isBn
                      ? 'ফটো'
                      : 'Photo'}{' '}
                  · {formatFileSize(viewerRecord.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewerMediaId(null);
                  setConfirmDeleteMediaId(null);
                }}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto p-4">
              {viewerRecord.kind === 'image' ? (
                <img
                  src={mediaUrls[viewerRecord.id]}
                  alt={viewerRecord.name}
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              ) : (
                <video
                  src={mediaUrls[viewerRecord.id]}
                  controls
                  playsInline
                  autoPlay
                  className="max-h-full max-w-full rounded-lg"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
              <button
                type="button"
                onClick={() => void handleExportMedia(viewerRecord)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-4 w-4" />
                <span>{isBn ? 'ফোনে সেভ করুন' : 'Save to Device'}</span>
              </button>

              {confirmDeleteMediaId === viewerRecord.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleDeleteSingleMedia(viewerRecord.id)}
                    className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    {isBn ? 'হ্যাঁ, মুছুন' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMediaId(null)}
                    className="min-h-[40px] rounded-xl bg-white/10 px-3 text-xs font-medium text-white"
                  >
                    {isBn ? 'না' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMediaId(viewerRecord.id)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-4 text-xs font-semibold text-rose-300 hover:bg-rose-600/30"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{isBn ? 'মুছুন' : 'Delete'}</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
