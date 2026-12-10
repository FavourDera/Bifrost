import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Film,
  FolderPlus,
  Image,
  LayoutGrid,
  ListChecks,
  Music,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatBytes, getFileBlob } from '../core/storage';
import type { FileEntry, NativeDestinationFolder } from '../core/types';

interface SendViewProps {
  localFiles: FileEntry[];
  selectedIds: Set<string>;
  isConnected: boolean;
  onToggleSelect: (id: string) => void;
  onClearSelection: () => void;
  onAddFiles: (files: FileList) => void;
  onSendFiles: (files: FileEntry[]) => void;
  onRequireConnection: (files: FileEntry[]) => void;
  onDeleteLocalFile: (file: FileEntry) => void;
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

function folderIcon(folder: NativeDestinationFolder, sizeClass = 'w-6 h-6') {
  switch (folder) {
    case 'Documents':
      return <FileText className={`${sizeClass} text-sky-500`} />;
    case 'Pictures':
      return <Image className={`${sizeClass} text-emerald-500`} />;
    case 'Videos':
      return <Film className={`${sizeClass} text-violet-500`} />;
    case 'Music':
      return <Music className={`${sizeClass} text-amber-500`} />;
    default:
      return <Download className={`${sizeClass} text-[var(--accent-text)]`} />;
  }
}

export function SendView({
  localFiles,
  selectedIds,
  isConnected,
  onToggleSelect,
  onClearSelection,
  onAddFiles,
  onSendFiles,
  onRequireConnection,
  onDeleteLocalFile,
}: SendViewProps) {
  const [folderFilter, setFolderFilter] = useState<
    'All' | 'Documents' | 'Pictures' | 'Videos' | 'Music'
  >('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [openedFileId, setOpenedFileId] = useState<string | null>(null);
  const [swipeDir, setSwipeDir] = useState<1 | -1>(1);
  const [showSelectedModal, setShowSelectedModal] = useState(false);
  const [deleteConfirmFile, setDeleteConfirmFile] = useState<FileEntry | null>(null);

  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);

  const [cardThumbnails, setCardThumbnails] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return localFiles.filter((f) => {
      if (folderFilter !== 'All' && f.folder !== folderFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.folder.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [folderFilter, localFiles, searchQuery]);

  const openedIndex = useMemo(() => {
    if (!openedFileId) return -1;
    return filteredFiles.findIndex((f) => f.id === openedFileId);
  }, [filteredFiles, openedFileId]);

  const openedFile = useMemo(() => {
    if (!openedFileId) return null;
    if (openedIndex >= 0) return filteredFiles[openedIndex];
    return localFiles.find((f) => f.id === openedFileId) || null;
  }, [filteredFiles, localFiles, openedFileId, openedIndex]);

  const hasPrev = openedIndex > 0;
  const hasNext = openedIndex >= 0 && openedIndex < filteredFiles.length - 1;

  const goPrev = useCallback(() => {
    if (!hasPrev) return;
    setSwipeDir(-1);
    setOpenedFileId(filteredFiles[openedIndex - 1].id);
  }, [filteredFiles, hasPrev, openedIndex]);

  const goNext = useCallback(() => {
    if (!hasNext) return;
    setSwipeDir(1);
    setOpenedFileId(filteredFiles[openedIndex + 1].id);
  }, [filteredFiles, hasNext, openedIndex]);

  const selectedFiles = useMemo(
    () => localFiles.filter((f) => selectedIds.has(f.id)),
    [localFiles, selectedIds]
  );

  // Keyboard navigation when full-screen document viewer is open
  useEffect(() => {
    if (!openedFile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteConfirmFile) {
          setDeleteConfirmFile(null);
        } else {
          setOpenedFileId(null);
        }
      } else if (!deleteConfirmFile && e.key === 'ArrowLeft') {
        goPrev();
      } else if (!deleteConfirmFile && e.key === 'ArrowRight') {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteConfirmFile, goNext, goPrev, openedFile]);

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

  // Load real blob preview / media stream when a document is tapped to open
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setPreviewText(null);
    setPreviewImageUrl(null);
    setPreviewAudioUrl(null);
    setPreviewVideoUrl(null);

    if (!openedFile || !openedFile.blobKey) {
      return;
    }

    (async () => {
      const blob = await getFileBlob(openedFile.blobKey!);
      if (!active || !blob) return;

      if (
        openedFile.mimeType.startsWith('text/') ||
        openedFile.mimeType === 'application/json' ||
        /\.(txt|csv|md|json)$/i.test(openedFile.name)
      ) {
        const text = await blob.slice(0, 8192).text();
        if (active) setPreviewText(text);
      } else if (openedFile.mimeType.startsWith('image/')) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewImageUrl(objectUrl);
      } else if (
        openedFile.mimeType.startsWith('audio/') ||
        /\.(wav|mp3|flac|ogg)$/i.test(openedFile.name)
      ) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewAudioUrl(objectUrl);
      } else if (
        openedFile.mimeType.startsWith('video/') ||
        /\.(webm|mp4|mov)$/i.test(openedFile.name)
      ) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewVideoUrl(objectUrl);
      }
    })();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [openedFile]);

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

      {/* Category Icon Buttons Left + Selected Icon Pinned to Right End Beneath Folder Button */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            const active = folderFilter === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setFolderFilter(folder.id)}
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
          placeholder="Search files..."
          className="w-full rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] pl-9 pr-4 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Unobstructed Downward-Scrollable 9:16 TikTok-Style Document Grid */}
      {filteredFiles.length === 0 ? (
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
                        {folderIcon(file.folder, 'w-6 h-6')}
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

      {/* Full-Screen Swipeable Document Viewer (covers entire screen & bottom nav buttons) */}
      {openedFile && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-canvas)] flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-labelledby="doc-open-title"
          onTouchStart={(e) => {
            const t = e.changedTouches[0];
            if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            const t = e.changedTouches[0];
            touchStartRef.current = null;
            if (!start || !t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.15) {
              if (dx < 0) goNext();
              else goPrev();
            }
          }}
        >
          {/* Full-screen Top Bar */}
          <div className="px-5 sm:px-8 h-14 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                {folderIcon(openedFile.folder, 'w-4 h-4')}
              </div>
              <div className="min-w-0">
                <h2
                  id="doc-open-title"
                  className="text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate"
                >
                  {openedFile.name}
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                  {openedFile.folder} · {formatBytes(openedFile.size)}
                  {openedIndex >= 0 ? ` · ${openedIndex + 1}/${filteredFiles.length}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpenedFileId(null)}
              className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
              aria-label="Close document"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Center Frame: Stationary Prev/Next Buttons at Frame Edges with Document Centered Between Them */}
          <div
            className="flex-1 flex items-center justify-between gap-2 sm:gap-5 px-2 sm:px-6 py-4 overflow-hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpenedFileId(null);
            }}
          >
            <button
              type="button"
              disabled={!hasPrev}
              onClick={goPrev}
              aria-label="Previous document"
              title="Previous"
              className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-20 flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div
              className="flex-1 min-w-0 max-h-full overflow-y-auto flex items-center justify-center"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpenedFileId(null);
              }}
            >
              <AnimatePresence mode="wait" custom={swipeDir}>
                <motion.div
                  key={openedFile.id}
                  custom={swipeDir}
                  initial={{ opacity: 0, x: swipeDir * 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: swipeDir * -40 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full max-w-2xl space-y-4"
                >
                  {previewText !== null && (
                    <pre className="max-h-[64vh] overflow-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 text-xs sm:text-sm font-mono text-[var(--text-primary)] whitespace-pre-wrap">
                      {previewText}
                    </pre>
                  )}

                  {previewImageUrl && (
                    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex items-center justify-center">
                      <img
                        src={previewImageUrl}
                        alt={openedFile.name}
                        referrerPolicy="no-referrer"
                        className="max-h-[65vh] rounded-xl object-contain"
                      />
                    </div>
                  )}

                  {previewAudioUrl && (
                    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
                      <div className="flex items-center gap-3 text-sm text-[var(--text-primary)]">
                        <span className="w-11 h-11 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center">
                          <Music className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium truncate">{openedFile.name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">Audio Track</p>
                        </div>
                      </div>
                      <audio controls src={previewAudioUrl} className="w-full" />
                    </div>
                  )}

                  {previewVideoUrl && (
                    <div className="rounded-2xl bg-black border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center">
                      <video
                        controls
                        playsInline
                        loop
                        src={previewVideoUrl}
                        className="w-full max-h-[65vh] object-contain"
                      />
                    </div>
                  )}

                  {previewText === null &&
                    !previewImageUrl &&
                    !previewAudioUrl &&
                    !previewVideoUrl && (
                      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-[var(--text-secondary)]">Type</span>
                          <span className="font-mono text-[var(--text-primary)] truncate">
                            {openedFile.mimeType}
                          </span>
                        </div>
                        {openedFile.sha256 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[var(--text-secondary)] shrink-0">SHA-256</span>
                            <span className="font-mono tabular-nums text-[var(--accent-text)] truncate">
                              {openedFile.sha256}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                  {openedFile.executable && (
                    <p className="flex items-center gap-2 text-xs text-amber-500">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Executable file — BIFROST transfers files safely and never executes them.
                    </p>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            <button
              type="button"
              disabled={!hasNext}
              onClick={goNext}
              aria-label="Next document"
              title="Next"
              className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-20 flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Full-Screen Bottom Icon Bar (covering main navigation dock): Faint Back, Select, Delete, Send */}
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md px-5 sm:px-8 py-4 shrink-0">
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setOpenedFileId(null)}
                aria-label="Back"
                title="Back"
                className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--text-secondary)]/60 hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleSelect(openedFile.id)}
                  aria-label={selectedIds.has(openedFile.id) ? 'Deselect' : 'Select'}
                  title={selectedIds.has(openedFile.id) ? 'Deselect' : 'Select'}
                  aria-pressed={selectedIds.has(openedFile.id)}
                  className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                    selectedIds.has(openedFile.id)
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <Check className="w-4 h-4" strokeWidth={2.4} />
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteConfirmFile(openedFile)}
                  aria-label="Delete"
                  title="Delete"
                  className="w-11 h-11 rounded-full flex items-center justify-center text-red-500 bg-red-500/10 hover:bg-red-500/20 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = openedFile;
                    setOpenedFileId(null);
                    triggerSend([target]);
                  }}
                  aria-label="Send"
                  title="Send"
                  className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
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
                      {folderIcon(file.folder, 'w-4 h-4')}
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
