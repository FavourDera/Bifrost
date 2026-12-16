import { ChevronDown, X } from 'lucide-react';
import { motion, useDragControls, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { ConflictAction, FileEntry, TransferTask } from '../core/types';
import { TransfersView } from './TransfersView';

interface TransfersDrawerProps {
  transfers: TransferTask[];
  localFiles: FileEntry[];
  onPlayFile: (file: FileEntry, task: TransferTask) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onResolveConflict: (id: string, action: ConflictAction) => void;
  onClearHistory: () => void;
  onNavigateSend: () => void;
  onClose: () => void;
}

export function TransfersDrawer({
  transfers,
  localFiles,
  onPlayFile,
  onPause,
  onResume,
  onCancel,
  onResolveConflict,
  onClearHistory,
  onNavigateSend,
  onClose,
}: TransfersDrawerProps) {
  const dragControls = useDragControls();
  const y = useMotionValue(0);
  const backdropOpacity = useTransform(y, [0, 420], [1, 0.15]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pullStartRef = useRef<{ y: number; active: boolean } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end pointer-events-auto">
      {/* Backdrop fades as menu is dragged down toward bottom; click outside closes */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        style={{ opacity: backdropOpacity }}
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        aria-hidden="true"
      />

      {/* Draggable Menu Sheet rising to top of screen and dragging down to bottom to close */}
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label="Transfers menu"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 32, stiffness: 320, mass: 0.9 }}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0 }}
        dragElastic={{ top: 0.03, bottom: 0.45 }}
        style={{ y }}
        onDragEnd={(_, info) => {
          const threshold = Math.min(180, window.innerHeight * 0.24);
          if (info.offset.y > threshold || info.velocity.y > 420) {
            onClose();
          }
        }}
        className="relative z-10 w-full max-w-[1160px] mx-auto h-[calc(100dvh-0.75rem)] sm:h-[calc(100dvh-1.5rem)] rounded-t-3xl bg-[var(--bg-canvas)] border-t border-x border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Drag Bar: drag from top of screen down to bottom of screen to close */}
        <div
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            dragControls.start(e);
          }}
          className="touch-none select-none cursor-grab active:cursor-grabbing px-5 sm:px-8 pt-3 pb-3 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 shrink-0"
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
            <ChevronDown className="w-3.5 h-3.5" />
            Drag down
          </span>

          <div
            className="w-12 h-1.5 rounded-full bg-[var(--border-strong)]"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close transfers menu"
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Transfers Content (pulling down at scroll top also drags the menu) */}
        <div
          ref={scrollRef}
          onPointerDown={(e) => {
            if (scrollRef.current && scrollRef.current.scrollTop <= 0) {
              pullStartRef.current = { y: e.clientY, active: true };
            } else {
              pullStartRef.current = null;
            }
          }}
          onPointerMove={(e) => {
            const st = pullStartRef.current;
            if (!st || !st.active) return;
            if (scrollRef.current && scrollRef.current.scrollTop <= 0 && e.clientY - st.y > 10) {
              st.active = false;
              dragControls.start(e);
            }
          }}
          onPointerUp={() => {
            pullStartRef.current = null;
          }}
          className="flex-1 overflow-y-auto px-5 sm:px-8 pt-5 pb-12"
        >
          <TransfersView
            transfers={transfers}
            localFiles={localFiles}
            onPlayFile={onPlayFile}
            onPause={onPause}
            onResume={onResume}
            onCancel={onCancel}
            onResolveConflict={onResolveConflict}
            onClearHistory={onClearHistory}
            onNavigateSend={onNavigateSend}
          />
        </div>
      </motion.section>
    </div>
  );
}
