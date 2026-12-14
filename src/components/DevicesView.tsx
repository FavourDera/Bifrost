import { Check, Edit3, QrCode, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type {
  DeviceIdentity,
  DevicePermissions,
  PairedDeviceRecord,
} from '../core/types';
import { DeviceCredentialsPanel } from './DeviceCredentialsPanel';
import { PlatformIcon, platformLabel } from './PlatformIcon';
import { QrCodeGraphic } from './QrCodeGraphic';

interface DevicesViewProps {
  identity: DeviceIdentity;
  localHostAddress: string;
  qrPayload: string;
  pairedDevices: PairedDeviceRecord[];
  onRenameDevice: (name: string) => void;
  onUpdatePairedPermissions: (deviceId: string, perms: DevicePermissions) => void;
  onShowQrModal: () => void;
  onNavigateConnect: () => void;
}

export function DevicesView({
  identity,
  localHostAddress,
  qrPayload,
  pairedDevices,
  onRenameDevice,
  onUpdatePairedPermissions,
  onShowQrModal,
  onNavigateConnect,
}: DevicesViewProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(identity.deviceName);
  const [confirmSensitive, setConfirmSensitive] = useState<{
    deviceId: string;
    key: 'delete' | 'modify';
  } | null>(null);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim()) {
      onRenameDevice(nameDraft.trim());
    }
    setEditingName(false);
  };

  const handleTogglePerm = (
    device: PairedDeviceRecord,
    key: keyof DevicePermissions
  ) => {
    const nextVal = !device.permissions[key];
    if ((key === 'delete' || key === 'modify') && nextVal) {
      setConfirmSensitive({ deviceId: device.deviceId, key });
      return;
    }
    onUpdatePairedPermissions(device.deviceId, {
      ...device.permissions,
      [key]: nextVal,
    });
  };

  const confirmSensitiveGrant = () => {
    if (!confirmSensitive) return;
    const device = pairedDevices.find((d) => d.deviceId === confirmSensitive.deviceId);
    if (device) {
      onUpdatePairedPermissions(device.deviceId, {
        ...device.permissions,
        [confirmSensitive.key]: true,
      });
    }
    setConfirmSensitive(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">Devices</h1>
        <button
          type="button"
          onClick={onNavigateConnect}
          className="px-4 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap"
        >
          Pair New Device
        </button>
      </div>

      {/* Permanent Device Identity */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 flex flex-col md:flex-row items-center gap-6 overflow-hidden">
        <QrCodeGraphic value={qrPayload} size={164} className="shrink-0" />

        <div className="flex-1 min-w-0 w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-2 min-w-0 max-w-full">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="min-w-0 rounded-full bg-[var(--bg-canvas)] border border-[var(--accent)] px-3.5 py-1.5 text-sm text-[var(--text-primary)] focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-full shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h2 className="text-lg font-semibold text-[var(--text-primary)] whitespace-nowrap">
                  {identity.deviceName}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(identity.deviceName);
                    setEditingName(true);
                  }}
                  className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-full transition-colors shrink-0"
                  title="Rename device"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                  · {platformLabel(identity.platform)}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onShowQrModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              Expand QR
            </button>
          </div>

          <DeviceCredentialsPanel
            identity={identity}
            localHostAddress={localHostAddress}
            qrPayload={qrPayload}
          />
        </div>
      </section>

      {confirmSensitive && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] min-w-0">
            <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              Confirm enabling <strong>{confirmSensitive.key}</strong> access for this paired device.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmSensitive(null)}
              className="px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmSensitiveGrant}
              className="px-3.5 py-1 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-full"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* Paired Devices */}
      <section className="space-y-3">
        <h2 className="text-xs font-medium text-[var(--text-secondary)]">
          Paired Devices ({pairedDevices.length})
        </h2>

        {pairedDevices.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center text-xs text-[var(--text-secondary)]">
            No paired devices yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
            {pairedDevices.map((dev) => (
              <div key={dev.deviceId} className="p-5 space-y-3.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                      <PlatformIcon platform={dev.platform} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {dev.deviceName}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                        {platformLabel(dev.platform)} · {dev.totalTransfers} transfers
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: 'view', label: 'View' },
                      { key: 'browse', label: 'Browse' },
                      { key: 'download', label: 'Download' },
                      { key: 'upload', label: 'Upload' },
                      { key: 'modify', label: 'Modify' },
                      { key: 'delete', label: 'Delete' },
                    ] as const
                  ).map((perm) => (
                    <label
                      key={perm.key}
                      className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 py-1.5 cursor-pointer hover:border-[var(--border-strong)]"
                    >
                      <input
                        type="checkbox"
                        checked={dev.permissions[perm.key]}
                        onChange={() => handleTogglePerm(dev, perm.key)}
                        className="accent-[var(--accent)] rounded"
                      />
                      <span className="text-xs text-[var(--text-primary)]">{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
