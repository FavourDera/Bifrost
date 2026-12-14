import QRCode from 'qrcode';
import { Check, Copy, Download, FileDown, Share2 } from 'lucide-react';
import { useState } from 'react';
import type { DeviceIdentity } from '../core/types';

interface DeviceCredentialsPanelProps {
  identity: DeviceIdentity;
  localHostAddress: string;
  qrPayload: string;
  compact?: boolean;
}

export function DeviceCredentialsPanel({
  identity,
  localHostAddress,
  qrPayload,
  compact = false,
}: DeviceCredentialsPanelProps) {
  const [copiedKey, setCopiedKey] = useState<'all' | 'share' | string | null>(null);

  const formattedCredentials = [
    `BIFROST Device Credentials (${identity.deviceName})`,
    `Local Host Address: ${localHostAddress}`,
    `Device ID: ${identity.deviceId}`,
    `Key Fingerprint: ${identity.publicKeyFingerprint}`,
    `Unique Code: ${qrPayload}`,
  ].join('\n');

  const copyField = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleCopyAll = async () => {
    await navigator.clipboard.writeText(formattedCredentials);
    setCopiedKey('all');
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `BIFROST · ${identity.deviceName}`,
          text: formattedCredentials,
          url: qrPayload,
        });
        setCopiedKey('share');
        window.setTimeout(() => setCopiedKey(null), 1800);
        return;
      } catch {
        // User cancelled or share unsupported for payload; fall back to copy
      }
    }
    await navigator.clipboard.writeText(formattedCredentials);
    setCopiedKey('share');
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSaveQrPng = async () => {
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, qrPayload, {
      width: 360,
      margin: 3,
      errorCorrectionLevel: 'L',
      color: { dark: '#0B1215', light: '#FFFFFF' },
    });

    const card = document.createElement('canvas');
    card.width = 480;
    card.height = 610;
    const ctx = card.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, card.width, card.height);

    ctx.fillStyle = '#0B1215';
    ctx.font = '600 20px sans-serif';
    ctx.fillText(`BIFROST · ${identity.deviceName}`, 32, 46);

    ctx.drawImage(qrCanvas, 60, 72, 360, 360);

    ctx.fillStyle = '#475569';
    ctx.font = '12px monospace';
    ctx.fillText(`Host: ${localHostAddress}`, 32, 468);
    ctx.fillText(`ID: ${identity.deviceId}`, 32, 494);
    ctx.fillText(`Key: ${identity.publicKeyFingerprint}`, 32, 520);

    ctx.fillStyle = '#64748B';
    ctx.font = '11px monospace';
    const shortUri = qrPayload.length > 56 ? `${qrPayload.slice(0, 56)}...` : qrPayload;
    ctx.fillText(shortUri, 32, 556);

    const a = document.createElement('a');
    a.href = card.toDataURL('image/png');
    a.download = `BIFROST_QR_${identity.deviceId}.png`;
    a.click();
  };

  const handleSaveCredentialsFile = () => {
    const bundle = JSON.stringify(
      {
        deviceName: identity.deviceName,
        platform: identity.platform,
        localAddress: localHostAddress,
        deviceId: identity.deviceId,
        publicKeyFingerprint: identity.publicKeyFingerprint,
        uniqueCode: qrPayload,
      },
      null,
      2
    );
    const blob = new Blob([bundle], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BIFROST_Credentials_${identity.deviceId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const rows: {
    key: string;
    label: string;
    value: string;
    accent?: boolean;
    divider?: boolean;
  }[] = [
    { key: 'host', label: 'Local Host', value: localHostAddress },
    { key: 'id', label: 'Device ID', value: identity.deviceId },
    { key: 'fp', label: 'Key Fingerprint', value: identity.publicKeyFingerprint, accent: true },
    ...(!compact
      ? [{ key: 'code', label: 'Unique Code', value: qrPayload, divider: true }]
      : []),
  ];

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-2.5 text-xs min-w-0 overflow-hidden">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`flex items-center gap-2.5 min-w-0 ${
              row.divider ? 'pt-2 border-t border-[var(--border-subtle)]' : ''
            }`}
          >
            <span className="text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
              {row.label}
            </span>
            <div className="flex-1 min-w-0 overflow-x-auto">
              <span
                className={`inline-block font-mono tabular-nums whitespace-nowrap select-all ${
                  row.accent
                    ? 'text-[var(--accent-text)]'
                    : row.key === 'code'
                      ? 'text-[11px] text-[var(--text-secondary)]'
                      : 'text-[var(--text-primary)]'
                }`}
              >
                {row.value}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyField(row.key, row.value)}
              aria-label={`Copy ${row.label}`}
              title={`Copy ${row.label}`}
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded shrink-0"
            >
              {copiedKey === row.key ? (
                <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCopyAll}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
        >
          {copiedKey === 'all' ? (
            <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          {copiedKey === 'all' ? 'Copied' : 'Copy'}
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
        >
          {copiedKey === 'share' ? (
            <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          {copiedKey === 'share' ? 'Shared' : 'Share'}
        </button>

        <button
          type="button"
          onClick={handleSaveCredentialsFile}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
        >
          <FileDown className="w-3.5 h-3.5" />
          Save File
        </button>

        <button
          type="button"
          onClick={handleSaveQrPng}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap sm:ml-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Save QR
        </button>
      </div>
    </div>
  );
}
