import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Film,
  Image,
  Music,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { formatBytes, getFileBlob } from '../core/storage';
import type { FileEntry, NativeDestinationFolder } from '../core/types';

export function folderTypeIcon(folder: NativeDestinationFolder, sizeClass = 'w-6 h-6') {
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

interface FilePlayerModalProps {
  file: FileEntry;
  subtitleExtra?: string;
  swipeDir?: 1 | -1;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onDelete?: () => void;
  onSend?: () => void;
  onClose: () => void;
  autoPlayMedia?: boolean;
  disableEscapeClose?: boolean;
}

export function FilePlayerModal({
  file,
  subtitleExtra,
  swipeDir = 1,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  isSelected = false,
  onToggleSelect,
  onDelete,
  onSend,
  onClose,
  autoPlayMedia = true,
  disableEscapeClose = false,
}: FilePlayerModalProps) {
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disableEscapeClose) return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev && onPrev) {
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext && onNext) {
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disableEscapeClose, hasNext, hasPrev, onClose, onNext, onPrev]);

  // Load real blob preview / playable media stream
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setPreviewText(null);
    setPreviewImageUrl(null);
    setPreviewAudioUrl(null);
    setPreviewVideoUrl(null);

    if (!file.blobKey) {
      return;
    }

    (async () => {
      const blob = await getFileBlob(file.blobKey!);
      if (!active || !blob) return;

      if (
        file.mimeType.startsWith('text/') ||
        file.mimeType === 'application/json' ||
        /\.(txt|csv|md|json)$/i.test(file.name)
      ) {
        const text = await blob.slice(0, 8192).text();
        if (active) setPreviewText(text);
      } else if (file.mimeType.startsWith('image/')) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewImageUrl(objectUrl);
      } else if (
        file.mimeType.startsWith('audio/') ||
        /\.(wav|mp3|flac|ogg|m4a|aac|opus)$/i.test(file.name)
      ) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewAudioUrl(objectUrl);
      } else if (
        file.mimeType.startsWith('video/') ||
        /\.(webm|mp4|mov|mkv|m4v)$/i.test(file.name)
      ) {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewVideoUrl(objectUrl);
      }
    })();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const showNavArrows = Boolean(onPrev || onNext);

  return (
    <div
      className="fixed inset-0 z-[55] bg-[var(--bg-canvas)] flex flex-col"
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
          if (dx < 0 && hasNext && onNext) onNext();
          else if (dx > 0 && hasPrev && onPrev) onPrev();
        }
      }}
    >
      {/* Full-screen Top Bar */}
      <div className="px-5 sm:px-8 h-14 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
            {folderTypeIcon(file.folder, 'w-4 h-4')}
          </div>
          <div className="min-w-0">
            <h2
              id="doc-open-title"
              className="text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate"
            >
              {file.name}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
              {file.folder} · {formatBytes(file.size)}
              {subtitleExtra ? ` · ${subtitleExtra}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
          aria-label="Close document"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Center Frame: Stationary Prev/Next Buttons at Frame Edges with Document/Media Between */}
      <div
        className="flex-1 flex items-center justify-between gap-2 sm:gap-5 px-2 sm:px-6 py-4 overflow-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {showNavArrows && (
          <button
            type="button"
            disabled={!hasPrev}
            onClick={onPrev}
            aria-label="Previous document"
            title="Previous"
            className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-20 flex items-center justify-center shrink-0 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          className="flex-1 min-w-0 max-h-full overflow-y-auto flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <AnimatePresence mode="wait" custom={swipeDir}>
            <motion.div
              key={file.id}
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
                    alt={file.name}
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
                      <p className="font-medium truncate">{file.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">Audio Track</p>
                    </div>
                  </div>
                  <audio controls autoPlay={autoPlayMedia} src={previewAudioUrl} className="w-full" />
                </div>
              )}

              {previewVideoUrl && (
                <div className="rounded-2xl bg-black border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center">
                  <video
                    controls
                    autoPlay={autoPlayMedia}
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
                        {file.mimeType}
                      </span>
                    </div>
                    {file.sha256 && (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[var(--text-secondary)] shrink-0">SHA-256</span>
                        <span className="font-mono tabular-nums text-[var(--accent-text)] truncate">
                          {file.sha256}
                        </span>
                      </div>
                    )}
                  </div>
                )}

              {file.executable && (
                <p className="flex items-center gap-2 text-xs text-amber-500">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Executable file — BIFROST transfers files safely and never executes them.
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {showNavArrows && (
          <button
            type="button"
            disabled={!hasNext}
            onClick={onNext}
            aria-label="Next document"
            title="Next"
            className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-20 flex items-center justify-center shrink-0 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Full-Screen Bottom Icon Bar: Faint Back + Optional Actions */}
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md px-5 sm:px-8 py-4 shrink-0">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            title="Back"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--text-secondary)]/60 hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3">
            {onToggleSelect && (
              <button
                type="button"
                onClick={onToggleSelect}
                aria-label={isSelected ? 'Deselect' : 'Select'}
                title={isSelected ? 'Deselect' : 'Select'}
                aria-pressed={isSelected}
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                  isSelected
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Check className="w-4 h-4" strokeWidth={2.4} />
              </button>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                aria-label="Delete"
                title="Delete"
                className="w-11 h-11 rounded-full flex items-center justify-center text-red-500 bg-red-500/10 hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            {onSend && (
              <button
                type="button"
                onClick={onSend}
                aria-label="Send"
                title="Send"
                className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
