import { ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { DevicePermissions, IncomingPairRequest } from '../core/types';
import { PlatformIcon, platformLabel } from './PlatformIcon';

interface ApprovalModalProps {
  request: IncomingPairRequest;
  onApprove: (permissions: DevicePermissions) => void;
  onReject: () => void;
}

export function ApprovalModal({ request, onApprove, onReject }: ApprovalModalProps) {
  const [perms, setPerms] = useState<DevicePermissions>({
    view: true,
    browse: true,
    download: true,
    upload: request.requestedPermissions.upload ?? true,
    delete: false,
    modify: false,
  });

  const togglePerm = (key: keyof DevicePermissions) => {
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-approval-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onReject();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <PlatformIcon platform={request.fromDevice.platform} className="w-5 h-5" />
            </div>
            <div>
              <h2 id="pair-approval-title" className="text-lg font-semibold text-[var(--text-primary)]">
                Approve Connection Request
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {request.fromDevice.deviceName} · {platformLabel(request.fromDevice.platform)} ·{' '}
                {request.transportMode.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onReject}
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            aria-label="Decline connection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Device ID</span>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {request.fromDevice.deviceId}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs gap-4">
            <span className="text-[var(--text-secondary)] shrink-0">Key Fingerprint</span>
            <span className="font-mono tabular-nums text-[var(--accent-text)] truncate">
              {request.fromDevice.publicKeyFingerprint || 'Challenge Verified'}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Challenge Nonce</span>
            <span className="font-mono tabular-nums text-[var(--text-secondary)]">
              {request.challengeNonce.slice(0, 16)}...
            </span>
          </div>
        </div>

        <div className="mt-5">
          <p className="text-xs font-medium text-[var(--text-primary)] mb-3">
            Session Permissions (10-minute inactivity lock)
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { key: 'view', label: 'View files', desc: 'See permitted items' },
                { key: 'browse', label: 'Browse folders', desc: 'Explore approved dirs' },
                { key: 'download', label: 'Download', desc: 'Copy files from here' },
                { key: 'upload', label: 'Upload', desc: 'Send into approved dirs' },
                { key: 'modify', label: 'Modify files', desc: 'Disabled by default' },
                { key: 'delete', label: 'Delete files', desc: 'Disabled by default' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
              >
                <input
                  type="checkbox"
                  checked={perms[item.key]}
                  onChange={() => togglePerm(item.key)}
                  className="mt-0.5 accent-[var(--accent)] rounded"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)]">
                    {item.desc}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onReject}
            className="px-4 py-2 text-xs font-medium text-[var(--text-secondary)] rounded-full border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => onApprove(perms)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-full hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            Approve Connection
          </button>
        </div>
      </div>
    </div>
  );
}
