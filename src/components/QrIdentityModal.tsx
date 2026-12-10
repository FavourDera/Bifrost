import { X } from 'lucide-react';
import type { DeviceIdentity } from '../core/types';
import { DeviceCredentialsPanel } from './DeviceCredentialsPanel';
import { PlatformIcon, platformLabel } from './PlatformIcon';
import { QrCodeGraphic } from './QrCodeGraphic';

interface QrIdentityModalProps {
  identity: DeviceIdentity;
  localHostAddress: string;
  qrPayload: string;
  onClose: () => void;
}

export function QrIdentityModal({
  identity,
  localHostAddress,
  qrPayload,
  onClose,
}: QrIdentityModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-2xl space-y-5 overflow-hidden">
        <div className="flex items-start justify-between gap-4 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <PlatformIcon platform={identity.platform} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="qr-modal-title" className="text-base font-semibold text-[var(--text-primary)] truncate">
                {identity.deviceName}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {platformLabel(identity.platform)} · Local Network QR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            aria-label="Close QR identity modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col items-center">
          <QrCodeGraphic value={qrPayload} size={208} />
        </div>

        <DeviceCredentialsPanel
          identity={identity}
          localHostAddress={localHostAddress}
          qrPayload={qrPayload}
        />
      </div>
    </div>
  );
}
