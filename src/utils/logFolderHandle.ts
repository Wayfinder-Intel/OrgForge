// Persist and reuse a FileSystemDirectoryHandle (Chromium File System Access API)
// in IndexedDB so returning crafters can 1-click re-scan their Star Citizen logbackups folder.

interface DirectoryHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

export interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: DirectoryHandlePermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: DirectoryHandlePermissionDescriptor) => Promise<PermissionState>;
  values?: () => AsyncIterableIterator<FileSystemHandle>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<ExtendedDirectoryHandle>;
}

const DB_NAME = 'orgforge_fs_handles_v1';
const STORE_NAME = 'handles';
const LOG_FOLDER_KEY = 'logbackups';
const SUPPORTED_EXT = ['.log', '.txt', '.json', '.csv'];

export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function' &&
    typeof indexedDB !== 'undefined'
  );
}

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB.'));
  });
}

export async function loadSavedLogFolderHandle(): Promise<ExtendedDirectoryHandle | null> {
  if (!isDirectoryPickerSupported()) return null;
  try {
    const db = await openHandlesDb();
    return await new Promise<ExtendedDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(LOG_FOLDER_KEY);
      req.onsuccess = () => resolve((req.result as ExtendedDirectoryHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveLogFolderHandle(handle: ExtendedDirectoryHandle): Promise<void> {
  if (!isDirectoryPickerSupported()) return;
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, LOG_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal: scanning still works for the current session
  }
}

export async function clearSavedLogFolderHandle(): Promise<void> {
  if (!isDirectoryPickerSupported()) return;
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(LOG_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function pickAndSaveLogFolderHandle(): Promise<ExtendedDirectoryHandle | null> {
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
  if (!picker) return null;
  try {
    const handle = await picker({ id: 'orgforge-logbackups', mode: 'read' });
    await saveLogFolderHandle(handle);
    return handle;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

async function collectFilesRecursive(
  dir: ExtendedDirectoryHandle,
  out: File[],
  depth = 0,
): Promise<void> {
  if (depth > 4 || !dir.values) return;
  for await (const entry of dir.values()) {
    if (entry.kind === 'file') {
      const lower = entry.name.toLowerCase();
      if (SUPPORTED_EXT.some((ext) => lower.endsWith(ext))) {
        const file = await (entry as FileSystemFileHandle).getFile();
        out.push(file);
      }
    } else if (entry.kind === 'directory') {
      await collectFilesRecursive(entry as ExtendedDirectoryHandle, out, depth + 1);
    }
  }
}

export async function readFilesFromDirectoryHandle(
  handle: ExtendedDirectoryHandle,
): Promise<File[]> {
  if (handle.queryPermission) {
    let state = await handle.queryPermission({ mode: 'read' });
    if (state !== 'granted' && handle.requestPermission) {
      state = await handle.requestPermission({ mode: 'read' });
    }
    if (state !== 'granted') {
      throw new Error('Folder read permission was not granted.');
    }
  }

  const files: File[] = [];
  await collectFilesRecursive(handle, files);
  return files;
}
