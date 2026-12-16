import type { FileEntry, NativeDestinationFolder, TransferTask } from './types';

const DB_NAME = 'bifrost_local_engine_v1';
const DB_VERSION = 1;
const STORE_CHUNKS = 'transfer_chunks';
const STORE_FILES = 'native_files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        db.createObjectStore(STORE_CHUNKS);
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveChunk(
  transferId: string,
  chunkIndex: number,
  data: ArrayBuffer
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    tx.objectStore(STORE_CHUNKS).put(data, `${transferId}:${chunkIndex}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getChunk(
  transferId: string,
  chunkIndex: number
): Promise<ArrayBuffer | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const req = tx.objectStore(STORE_CHUNKS).get(`${transferId}:${chunkIndex}`);
    req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function assembleChunksToBlob(
  transferId: string,
  totalChunks: number,
  mimeType: string
): Promise<Blob> {
  const parts: ArrayBuffer[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const chunk = await getChunk(transferId, i);
    if (!chunk) {
      throw new Error(`Missing chunk ${i + 1} of ${totalChunks}`);
    }
    parts.push(chunk);
  }
  return new Blob(parts, { type: mimeType || 'application/octet-stream' });
}

export async function clearTransferChunks(transferId: string, totalChunks: number): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    const store = tx.objectStore(STORE_CHUNKS);
    for (let i = 0; i < totalChunks; i++) {
      store.delete(`${transferId}:${i}`);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveFileBlob(blobKey: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).put(blob, blobKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getFileBlob(blobKey: string): Promise<Blob | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readonly');
    const req = tx.objectStore(STORE_FILES).get(blobKey);
    req.onsuccess = () => resolve(req.result as Blob | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteFileBlob(blobKey: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).delete(blobKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Sanitize filenames to prevent directory traversal (..), null bytes, or OS reserved separators.
 */
export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || 'unnamed_file';
  const cleaned = base
    .replace(/\0/g, '')
    .replace(/\.\.+/g, '.')
    .replace(/[<>:"|?*]/g, '_')
    .trim();
  return cleaned || 'unnamed_file';
}

export function identifyFileType(fileName: string, mimeType = ''): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const mime = mimeType.toLowerCase();

  if (['pdf', 'docx', 'doc', 'txt', 'md', 'rtf', 'odt', 'xlsx', 'csv', 'pptx'].includes(ext) || mime.startsWith('text/') || mime === 'application/pdf') {
    return ext ? `${ext.toUpperCase()} document` : 'Document';
  }
  if (['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'gif', 'svg', 'raw', 'dng'].includes(ext) || mime.startsWith('image/')) {
    return ext ? `${ext.toUpperCase()} image` : 'Image';
  }
  if (['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'].includes(ext) || mime.startsWith('video/')) {
    return ext ? `${ext.toUpperCase()} video` : 'Video';
  }
  if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus'].includes(ext) || mime.startsWith('audio/')) {
    return ext ? `${ext.toUpperCase()} audio` : 'Audio';
  }
  if (['zip', 'rar', '7z'].includes(ext)) {
    return `${ext.toUpperCase()} archive`;
  }
  if (ext === 'apk') {
    return 'APK package';
  }
  if (['exe', 'msi'].includes(ext)) {
    return `${ext.toUpperCase()} installer`;
  }
  return ext ? `${ext.toUpperCase()} file` : 'Other file';
}

export function mapFileToNativeDestination(
  fileName: string,
  mimeType = ''
): NativeDestinationFolder {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const mime = mimeType.toLowerCase();

  if (
    ['pdf', 'docx', 'doc', 'txt', 'md', 'rtf', 'odt', 'xlsx', 'csv', 'pptx'].includes(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/pdf'
  ) {
    return 'Documents';
  }

  if (
    ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'gif', 'svg', 'raw', 'dng'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'Pictures';
  }

  if (
    ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'].includes(ext) ||
    mime.startsWith('video/')
  ) {
    return 'Videos';
  }

  if (
    ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus'].includes(ext) ||
    mime.startsWith('audio/')
  ) {
    return 'Music';
  }

  // ZIP, RAR, 7Z, APK, EXE, MSI, and all other files go to Downloads
  return 'Downloads';
}

const EXECUTABLE_EXTENSIONS = new Set([
  'exe',
  'msi',
  'apk',
  'sh',
  'bat',
  'cmd',
  'ps1',
  'dmg',
  'pkg',
  'appimage',
  'deb',
  'rpm',
]);

export function isExecutableFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return EXECUTABLE_EXTENSIONS.has(ext);
}

export function getAdaptiveChunkSize(fileSize: number): number {
  if (fileSize <= 2 * 1024 * 1024) return 64 * 1024; // 64 KB
  if (fileSize <= 50 * 1024 * 1024) return 256 * 1024; // 256 KB
  if (fileSize <= 500 * 1024 * 1024) return 512 * 1024; // 512 KB
  return 1024 * 1024; // 1 MB for very large multi-GB files
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

/**
 * Resolve a sent or completed-received TransferTask back to its native local FileEntry for playback/viewing.
 */
export function resolveLocalFileForTransfer(
  task: TransferTask,
  localFiles: FileEntry[]
): FileEntry | null {
  // Inbound files are only present natively on this device once finalized/completed
  if (task.direction === 'receive') {
    if (task.status !== 'completed') return null;
    if (task.localFileId) {
      const byLocalId = localFiles.find((f) => f.id === task.localFileId);
      if (byLocalId) return byLocalId;
    }
    const byRxId = localFiles.find((f) => f.id === `rx_${task.id}`);
    if (byRxId) return byRxId;
    return (
      localFiles.find(
        (f) => f.folder === task.destinationFolder && f.name === task.fileName
      ) || null
    );
  }

  // Outbound ('send') files were already on this device
  if (task.localFileId) {
    const byLocalId = localFiles.find((f) => f.id === task.localFileId);
    if (byLocalId) return byLocalId;
  }
  const byFileId = localFiles.find((f) => f.id === task.fileId);
  if (byFileId) return byFileId;
  return (
    localFiles.find(
      (f) => f.folder === task.destinationFolder && f.name === task.fileName
    ) || null
  );
}

