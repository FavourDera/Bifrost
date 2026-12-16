import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes, formatDuration, resolveLocalFileForTransfer } from '../core/storage';
import type { ConflictAction, FileEntry, TransferTask } from '../core/types';

interface TransfersViewProps {
  transfers: TransferTask[];
  localFiles?: FileEntry[];
  onPlayFile?: (file: FileEntry, task: TransferTask) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onResolveConflict: (id: string, action: ConflictAction) => void;
  onClearHistory: () => void;
  onNavigateSend?: () => void;
}

type TransferFilter = 'all' | 'active' | 'recoverable' | 'completed';

function statusLabel(status: TransferTask['status']): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'awaiting-conflict':
      return 'Name conflict';
    case 'transferring':
      return 'Transferring';
    case 'paused':
      return 'Paused';
    case 'verifying':
      return 'Verifying';
    case 'completed':
      return 'Completed';
    case 'interrupted':
      return 'Recoverable';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Failed';
  }
}

export function TransfersView({
  transfers,
  localFiles = [],
  onPlayFile,
  onPause,
  onResume,
  onCancel,
  onResolveConflict,
  onClearHistory,
  onNavigateSend,
}: TransfersViewProps) {
  const [filter, setFilter] = useState<TransferFilter>('all');

  const counts = useMemo(() => {
    return {
      all: transfers.length,
      active: transfers.filter(
        (t) =>
          t.status === 'transferring' ||
          t.status === 'queued' ||
          t.status === 'verifying' ||
          t.status === 'awaiting-conflict'
      ).length,
      recoverable: transfers.filter(
        (t) => t.status === 'paused' || t.status === 'interrupted'
      ).length,
      completed: transfers.filter((t) => t.status === 'completed').length,
    };
  }, [transfers]);

  const visibleTransfers = useMemo(() => {
    return transfers.filter((t) => {
      if (filter === 'active') {
        return (
          t.status === 'transferring' ||
          t.status === 'queued' ||
          t.status === 'verifying' ||
          t.status === 'awaiting-conflict'
        );
      }
      if (filter === 'recoverable') {
        return t.status === 'paused' || t.status === 'interrupted';
      }
      if (filter === 'completed') {
        return t.status === 'completed';
      }
      return true;
    });
  }, [filter, transfers]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">Transfers</h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'recoverable', label: `Paused (${counts.recoverable})` },
                { id: 'completed', label: `Done (${counts.completed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {transfers.some(
            (t) => t.status === 'completed' || t.status === 'cancelled' || t.status === 'failed'
          ) && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          {onNavigateSend && (
            <button
              type="button"
              onClick={onNavigateSend}
              aria-label="Select files to send"
              title="Select files to send"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Send Files
            </button>
          )}
        </div>
      </div>

      {visibleTransfers.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-12 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">No transfers</p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Select files to stream directly with SHA-256 verification.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {visibleTransfers.map((task) => {
            const pct =
              task.fileSize > 0
                ? Math.min(100, Math.round((task.bytesTransferred / task.fileSize) * 100))
                : 100;
            const isCompleted = task.status === 'completed';
            const isInterrupted = task.status === 'interrupted' || task.status === 'paused';
            const isConflict = task.status === 'awaiting-conflict';
            const playableFile = resolveLocalFileForTransfer(task, localFiles);
            const canPlay = Boolean(playableFile && onPlayFile);

            return (
              <div
                key={task.id}
                role={canPlay ? 'button' : undefined}
                tabIndex={canPlay ? 0 : undefined}
                onClick={
                  canPlay
                    ? () => onPlayFile!(playableFile!, task)
                    : undefined
                }
                onKeyDown={
                  canPlay
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onPlayFile!(playableFile!, task);
                        }
                      }
                    : undefined
                }
                className={`p-5 space-y-3 transition-colors ${
                  canPlay
                    ? 'cursor-pointer hover:bg-[var(--bg-subtle)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        isCompleted
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : isConflict || isInterrupted
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : task.direction === 'send' ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate max-w-md">
                        {task.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
                        {statusLabel(task.status)} · {formatBytes(task.bytesTransferred)} /{' '}
                        {formatBytes(task.fileSize)} · {task.destinationFolder} ·{' '}
                        {task.direction === 'receive'
                          ? `From ${task.peerDeviceName}`
                          : `To ${task.peerDeviceName}`}
                        {task.status === 'transferring' && task.speedBps > 0
                          ? ` · ${formatBytes(task.speedBps)}/s · ${formatDuration(task.etaSeconds)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canPlay && (
                      <button
                        type="button"
                        onClick={() => onPlayFile!(playableFile!, task)}
                        aria-label={`Play ${task.fileName}`}
                        title="Play / Open"
                        className="w-8 h-8 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--accent-text)] hover:bg-[var(--bg-subtle)] flex items-center justify-center transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                    )}

                    {task.status === 'transferring' && (
                      <button
                        type="button"
                        onClick={() => onPause(task.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        Pause
                      </button>
                    )}

                    {(task.status === 'paused' || task.status === 'interrupted') && (
                      <button
                        type="button"
                        onClick={() => onResume(task.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors"
                      >
                        {task.status === 'interrupted' ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        Resume
                      </button>
                    )}

                    {(task.status === 'transferring' ||
                      task.status === 'paused' ||
                      task.status === 'interrupted' ||
                      task.status === 'queued') && (
                      <button
                        type="button"
                        onClick={() => onCancel(task.id)}
                        className="p-2 text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-500/10 rounded-full transition-colors"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        isCompleted
                          ? 'bg-emerald-500'
                          : task.status === 'cancelled' || task.status === 'failed'
                          ? 'bg-red-500'
                          : isInterrupted || isConflict
                          ? 'bg-amber-500'
                          : 'bg-[var(--accent)]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] w-9 text-right">
                    {pct}%
                  </span>
                </div>

                {task.executableWarning && (
                  <p className="flex items-center gap-1.5 text-[11px] text-amber-500">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Executable file — transferred safely and never executed automatically.
                  </p>
                )}

                {isConflict && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--bg-canvas)] border border-amber-500/40 p-3">
                    <span className="text-xs text-[var(--text-primary)]">
                      Duplicate file in {task.destinationFolder}.
                    </span>
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onResolveConflict(task.id, 'replace')}
                        className="px-3 py-1 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] rounded-full border border-[var(--border-subtle)]"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveConflict(task.id, 'rename')}
                        className="px-3 py-1 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveConflict(task.id, 'skip')}
                        className="px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-red-500"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                )}

                {task.errorReason && <p className="text-xs text-red-500">{task.errorReason}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
