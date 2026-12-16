import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  FileText,
  Film,
  FolderPlus,
  History,
  Image,
  LayoutGrid,
  ListChecks,
  Music,
  Play,
  Search,
  Send,
  Trash2,
  X,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatBytes, getFileBlob, resolveLocalFileForTransfer } from '../core/storage';
import type { FileEntry, TransferTask } from '../core/types';
import { FilePlayerModal, folderTypeIcon } from './FilePlayerModal';
import { PlatformIcon } from './PlatformIcon';

interface SendViewProps {
  localFiles: FileEntry[];
  transferHistory: TransferTask[];
  selectedIds: Set<string>;
  isConnected: boolean;
  onToggleSelect: (id: string) => void;
  onClearSelection: () => void;
  onAddFiles: (files: FileList) => void;
  onSendFiles: (files: FileEntry[]) => void;
  onRequireConnection: (files: FileEntry[]) => void;
  onDeleteLocalFile: (file: FileEntry) => void;
  onClearHistory: () => void;
}

const FOLDERS: {
  id: 'All' | 'Documents' | 'Pictures' | 'Videos' | 'Music';
  label: string;
  icon: typeof LayoutGrid;
}[] = [
  { id: 'All', label: 'All', icon: LayoutGrid },
  { id: 'Documents', label: 'Documents', icon: FileText },
  { id: 'Pictures', label: 'Pictures', icon: Image },
  { id: 'Videos', label: 'Videos', icon: Film },
  { id: 'Music', label: 'Music', icon: Music },
];

export function SendView({
  localFiles,
  transferHistory,
  selectedIds,
  isConnected,
  onToggleSelect,
  onClearSelection,
  onAddFiles,
  onSendFiles,
  onRequireConnection,
  onDeleteLocalFile,
  onClearHistory,
}: SendViewProps) {
  const [folderFilter, setFolderFilter] = useState<
    'All' | 'Documents' | 'Pictures' | 'Videos' | 'Music' | 'History'
  >('All');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'receive' | 'send'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openedFileId, setOpenedFileId] = useState<string | null>(null);
  const [swipeDir, setSwipeDir] = useState<1 | -1>(1);
  const [showSelectedModal, setShowSelectedModal] = useState(false);
  const [deleteConfirmFile, setDeleteConfirmFile] = useState<FileEntry | null>(null);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);

  const [cardThumbnails, setCardThumbnails] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return localFiles.filter((f) => {
      if (folderFilter !== 'All' && folderFilter !== 'History' && f.folder !== folderFilter) {
        return false;
      }
      if (q && !f.name.toLowerCase().includes(q) && !f.folder.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [folderFilter, localFiles, searchQuery]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transferHistory.filter((t) => {
      if (historyFilter !== 'all' && t.direction !== historyFilter) return false;
      if (
        q &&
        !t.fileName.toLowerCase().includes(q) &&
        !t.peerDeviceName.toLowerCase().includes(q) &&
        !t.destinationFolder.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [historyFilter, searchQuery, transferHistory]);

  const historyPlayableFiles = useMemo(() => {
    const seen = new Set<string>();
    const list: FileEntry[] = [];
    for (const item of filteredHistory) {
      const resolved = resolveLocalFileForTransfer(item, localFiles);
      if (resolved && !seen.has(resolved.id)) {
        seen.add(resolved.id);
        list.push(resolved);
      }
    }
    return list;
  }, [filteredHistory, localFiles]);

  const viewerFiles = folderFilter === 'History' ? historyPlayableFiles : filteredFiles;

  const openedIndex = useMemo(() => {
    if (!openedFileId) return -1;
    return viewerFiles.findIndex((f) => f.id === openedFileId);
  }, [openedFileId, viewerFiles]);

  const openedFile = useMemo(() => {
    if (!openedFileId) return null;
    if (openedIndex >= 0) return viewerFiles[openedIndex];
    return localFiles.find((f) => f.id === openedFileId) || null;
  }, [localFiles, openedFileId, openedIndex, viewerFiles]);

  const hasPrev = openedIndex > 0;
  const hasNext = openedIndex >= 0 && openedIndex < viewerFiles.length - 1;

  const goPrev = useCallback(() => {
    if (!hasPrev) return;
    setSwipeDir(-1);
    setOpenedFileId(viewerFiles[openedIndex - 1].id);
  }, [hasPrev, openedIndex, viewerFiles]);

  const goNext = useCallback(() => {
    if (!hasNext) return;
    setSwipeDir(1);
    setOpenedFileId(viewerFiles[openedIndex + 1].id);
  }, [hasNext, openedIndex, viewerFiles]);

  const selectedFiles = useMemo(
    () => localFiles.filter((f) => selectedIds.has(f.id)),
    [localFiles, selectedIds]
  );

  // Load lightweight image thumbnails for 9:16 image cards
  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    (async () => {
      const next: Record<string, string> = {};
      for (const file of localFiles) {
        if (file.mimeType.startsWith('image/') && file.blobKey) {
          const blob = await getFileBlob(file.blobKey);
          if (blob && active) {
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            next[file.id] = url;
          }
        }
      }
      if (active) setCardThumbnails(next);
    })();

    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [localFiles]);

  const triggerSend = (files: FileEntry[]) => {
    if (files.length === 0) return;
    if (isConnected) {
      onSendFiles(files);
      onClearSelection();
      setShowSelectedModal(false);
    } else {
      setShowSelectedModal(false);
      onRequireConnection(files);
    }
  };

  const confirmDeleteFile = () => {
    if (!deleteConfirmFile) return;
    const target = deleteConfirmFile;
    const remaining = filteredFiles.filter((f) => f.id !== target.id);
    if (remaining.length === 0) {
      setOpenedFileId(null);
    } else if (openedFileId === target.id) {
      const nextIdx = Math.min(openedIndex, remaining.length - 1);
      setOpenedFileId(remaining[Math.max(0, nextIdx)].id);
    }
    setDeleteConfirmFile(null);
    onDeleteLocalFile(target);
  };

  return (
    <div className="space-y-4">
      {/* Header: Title + Add Files / Folder on Right */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">Send</h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Add Files
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Folder
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) onAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory=""
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) onAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Category Icon Buttons Left + History Button Right Next to Music + Selected Icon Pinned to Right End */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            const active = folderFilter === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  setHistoryNotice(null);
                  setFolderFilter(folder.id);
                }}
                aria-label={folder.label}
                title={folder.label}
                aria-pressed={active}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          {/* History Icon Button right next to Music */}
          <button
            type="button"
            onClick={() => {
              setHistoryNotice(null);
              setFolderFilter((prev) => (prev === 'History' ? 'All' : 'History'));
            }}
            aria-label="History"
            title="Transfer History"
            aria-pressed={folderFilter === 'History'}
            className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              folderFilter === 'History'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <History className="w-4 h-4" />
            {transferHistory.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[10px] font-mono tabular-nums text-[var(--accent-text)] flex items-center justify-center">
                {transferHistory.length}
              </span>
            )}
          </button>
        </div>

        {/* Selected Icon Button at Right End Beneath Folder */}
        <button
          type="button"
          onClick={() => setShowSelectedModal(true)}
          aria-label={`Selected items (${selectedIds.size})`}
          title={`Selected (${selectedIds.size})`}
          className={`relative ml-auto w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
            selectedIds.size > 0
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          {selectedIds.size > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[10px] font-mono tabular-nums text-[var(--accent-text)] flex items-center justify-center">
              {selectedIds.size}
            </span>
          )}
        </button>
      </div>

      {/* Compact Search Bar */}
      <div className="relative w-full sm:w-64">
        <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={folderFilter === 'History' ? 'Search history or device...' : 'Search files...'}
          className="w-full rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] pl-9 pr-4 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Transfer History View OR Unobstructed Downward-Scrollable 9:16 Document Grid */}
      {folderFilter === 'History' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: 'all', label: `All (${transferHistory.length})` },
                  {
                    id: 'receive',
                    label: `Received (${transferHistory.filter((t) => t.direction === 'receive').length})`,
                  },
                  {
                    id: 'send',
                    label: `Sent (${transferHistory.filter((t) => t.direction === 'send').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                    historyFilter === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {transferHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear History
              </button>
            )}
          </div>

          {historyNotice && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
              <span>{historyNotice}</span>
              <button
                type="button"
                onClick={() => setHistoryNotice(null)}
                className="p-1 rounded-full hover:text-[var(--text-primary)]"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {filteredHistory.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-12 text-center space-y-3">
              <div className="mx-auto w-11 h-11 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center">
                <History className="w-4 h-4" />
              </div>
              <p className="text-sm font-medium text-[var(--text-primary)]">No transfer history yet</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Files you send and receive appear here with the connected device name and instant playback.
              </p>
            </div>
          ) : (
            <div
              role="list"
              aria-label="Sent and received transfer history"
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden"
            >
              {filteredHistory.map((item) => {
                const playableFile = resolveLocalFileForTransfer(item, localFiles);
                const isReceive = item.direction === 'receive';
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="listitem"
                    onClick={() => {
                      if (playableFile) {
                        setHistoryNotice(null);
                        setOpenedFileId(playableFile.id);
                      } else {
                        setHistoryNotice(
                          `"${item.fileName}" is no longer stored on this device.`
                        );
                      }
                    }}
                    className={`w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors ${
                      playableFile
                        ? 'hover:bg-[var(--bg-subtle)] cursor-pointer'
                        : 'opacity-70 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          isReceive
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        }`}
                      >
                        {isReceive ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {item.fileName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isReceive ? 'text-emerald-500' : 'text-[var(--accent-text)]'
                            }`}
                          >
                            <PlatformIcon platform={item.peerPlatform} className="w-3.5 h-3.5" />
                            {isReceive
                              ? `Received from ${item.peerDeviceName}`
                              : `Sent to ${item.peerDeviceName}`}
                          </span>
                          <span className="font-mono tabular-nums">
                            · {item.destinationFolder} · {formatBytes(item.fileSize)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        {new Date(item.updatedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors ${
                          playableFile
                            ? 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                        aria-hidden="true"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredFiles.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-12 text-center text-xs text-[var(--text-secondary)]">
          No files in {folderFilter}.
        </div>
      ) : (
        <div
          role="list"
          aria-label="Scrollable 9:16 document grid"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3"
        >
          {filteredFiles.map((file) => {
            const checked = selectedIds.has(file.id);
            const thumbUrl = cardThumbnails[file.id];
            return (
              <div
                key={file.id}
                role="listitem"
                className={`relative aspect-[9/16] rounded-2xl border overflow-hidden transition-colors ${
                  checked
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                {/* Tap-to-open 9:16 card */}
                <button
                  type="button"
                  onClick={() => setOpenedFileId(file.id)}
                  className="relative w-full h-full p-4 flex flex-col justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  {thumbUrl ? (
                    <div className="flex-1 w-full rounded-xl overflow-hidden bg-[var(--bg-canvas)] mb-3">
                      <img
                        src={thumbUrl}
                        alt={file.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center">
                      <div className="w-14 h-14 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-center">
                        {folderTypeIcon(file.folder, 'w-6 h-6')}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-[var(--text-primary)] line-clamp-2 break-all">
                        {file.name}
                      </span>
                      {file.executable && (
                        <AlertTriangle
                          aria-label="Executable file"
                          className="w-3.5 h-3.5 text-amber-500 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                      {file.folder} · {formatBytes(file.size)}
                    </p>
                  </div>
                </button>

                {/* Ticker button over the document on its individual right side */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(file.id);
                  }}
                  aria-label={checked ? `Deselect ${file.name}` : `Select ${file.name}`}
                  aria-pressed={checked}
                  className={`absolute right-3 top-3 w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                    checked
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                      : 'bg-[var(--bg-canvas)]/90 text-transparent border-[var(--border-strong)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Screen Swipeable Document & Media Player (covers entire screen & bottom nav buttons) */}
      {openedFile && (
        <FilePlayerModal
          file={openedFile}
          subtitleExtra={openedIndex >= 0 ? `${openedIndex + 1}/${viewerFiles.length}` : undefined}
          swipeDir={swipeDir}
          hasPrev={hasPrev}
          hasNext={hasNext}
          onPrev={goPrev}
          onNext={goNext}
          isSelected={selectedIds.has(openedFile.id)}
          onToggleSelect={() => onToggleSelect(openedFile.id)}
          onDelete={() => setDeleteConfirmFile(openedFile)}
          onSend={() => {
            const target = openedFile;
            setOpenedFileId(null);
            triggerSend([target]);
          }}
          onClose={() => setOpenedFileId(null)}
          disableEscapeClose={Boolean(deleteConfirmFile)}
        />
      )}

      {/* Delete Confirmation Modal (backdrop click closes) */}
      {deleteConfirmFile && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteConfirmFile(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2
                  id="delete-confirm-title"
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  Delete Document?
                </h2>
                <p className="text-xs text-[var(--text-secondary)] break-all">
                  Are you sure you want to delete <span className="font-medium text-[var(--text-primary)]">{deleteConfirmFile.name}</span>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmFile(null)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
                aria-label="Cancel delete"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteConfirmFile(null)}
                className="px-4 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteFile}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-full transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selected Items Modal (backdrop click closes) */}
      {showSelectedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="selected-items-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSelectedModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2
                  id="selected-items-title"
                  className="text-base font-semibold text-[var(--text-primary)] tabular-nums"
                >
                  {selectedFiles.length} Selected Item{selectedFiles.length === 1 ? '' : 's'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Tap the ticker on any document card to select or deselect items.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSelectedModal(false)}
                className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                aria-label="Close selected items"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedFiles.length === 0 ? (
              <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                No items selected yet.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                {selectedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {folderTypeIcon(file.folder, 'w-4 h-4')}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {file.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
                          {file.folder} · {formatBytes(file.size)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSelect(file.id)}
                      className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                      aria-label={`Remove ${file.name} from selection`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={selectedFiles.length === 0}
                onClick={onClearSelection}
                className="px-3.5 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                Clear All
              </button>

              {selectedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => triggerSend(selectedFiles)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send ({selectedFiles.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
