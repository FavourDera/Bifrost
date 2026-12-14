import jsQR from 'jsqr';
import {
  Camera,
  ExternalLink,
  FolderOpen,
  ImageUp,
  KeyRound,
  QrCode,
  ScanLine,
  Unplug,
  Wifi,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ActiveSession,
  DeviceIdentity,
  TransportMode,
} from '../core/types';
import { DeviceCredentialsPanel } from './DeviceCredentialsPanel';
import { PlatformIcon, platformLabel } from './PlatformIcon';
import { QrCodeGraphic } from './QrCodeGraphic';

interface ConnectViewProps {
  identity: DeviceIdentity;
  localHostAddress: string;
  qrPayload: string;
  activeSession: ActiveSession | null;
  secondsUntilTimeout: number;
  preferredTransport: 'auto' | TransportMode;
  onSelectTransport: (mode: 'auto' | TransportMode) => void;
  onPairFromQr: (raw: string) => Promise<{ ok: boolean; error?: string }>;
  onPairWithCredentials: (creds: {
    localAddress?: string;
    deviceId?: string;
    publicKeyFingerprint?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDisconnect: () => void;
  onNavigateSend: () => void;
}

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function ConnectView({
  identity,
  localHostAddress,
  qrPayload,
  activeSession,
  secondsUntilTimeout,
  preferredTransport,
  onSelectTransport,
  onPairFromQr,
  onPairWithCredentials,
  onDisconnect,
  onNavigateSend,
}: ConnectViewProps) {
  const [qrMode, setQrMode] = useState<'scan' | 'show' | 'credentials'>('show');
  const [manualUri, setManualUri] = useState('');
  const [hostInput, setHostInput] = useState('');
  const [deviceIdInput, setDeviceIdInput] = useState('');
  const [fingerprintInput, setFingerprintInput] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSuccess, setScanSuccess] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanLockedRef = useRef(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!cameraActive) return;
    let animId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && !scanLockedRef.current) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(img.data, img.width, img.height, {
            inversionAttempts: 'attemptBoth',
          });
          if (code && code.data) {
            scanLockedRef.current = true;
            setSending(true);
            setScanError(null);
            onPairFromQr(code.data).then((res) => {
              setSending(false);
              if (res.ok) {
                setScanSuccess('Pair request sent! Tap Approve on the other device.');
                setScanError(null);
                stopCamera();
              } else {
                scanLockedRef.current = false;
                setScanError(res.error || 'Invalid QR code.');
              }
            });
            return;
          }
        }
      }
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(animId);
    };
  }, [cameraActive, onPairFromQr]);

  const startCamera = async () => {
    setScanError(null);
    setScanSuccess(null);
    scanLockedRef.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera unavailable. Upload a QR image or use Credentials.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setScanError('Camera permission denied. Upload a QR image or use Credentials.');
    }
  };

  const handleQrImageUpload = async (file: File) => {
    setScanError(null);
    setScanSuccess(null);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          setSending(true);
          const res = await onPairFromQr(decoded.data);
          setSending(false);
          if (res.ok) {
            setScanSuccess('Pair request sent! Tap Approve on the other device.');
          } else {
            setScanError(res.error || 'Unrecognized QR identity.');
          }
        } else {
          setScanError('No valid BIFROST QR code found in that image.');
        }
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleManualPairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    setScanSuccess(null);
    setSending(true);
    const res = await onPairFromQr(manualUri);
    setSending(false);
    if (res.ok) {
      setScanSuccess('Pair request sent! Tap Approve on the other device.');
      setManualUri('');
    } else {
      setScanError(res.error || 'Invalid BIFROST QR identity.');
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    setScanSuccess(null);
    setSending(true);
    const res = await onPairWithCredentials({
      localAddress: hostInput,
      deviceId: deviceIdInput,
      publicKeyFingerprint: fingerprintInput,
    });
    setSending(false);
    if (res.ok) {
      setScanSuccess('Pair request sent! Tap Approve on the other device.');
    } else {
      setScanError(res.error || 'Failed to signal device with these credentials.');
    }
  };

  return (
    <div className="space-y-6">
      {activeSession && (
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent)] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <PlatformIcon platform={activeSession.peer.platform} className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {activeSession.peer.deviceName}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {platformLabel(activeSession.peer.platform)} · {activeSession.transportMode} ·{' '}
                <span className="font-mono tabular-nums">
                  {formatCountdown(secondsUntilTimeout)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onNavigateSend}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Send Files
            </button>
            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-500 bg-red-500/10 hover:bg-red-500/20 rounded-full transition-colors whitespace-nowrap shrink-0"
            >
              <Unplug className="w-3.5 h-3.5" />
              Disconnect
            </button>
          </div>
        </section>
      )}

      {/* QR Identity, Scanner & Credentials Console */}
      <section className="relative overflow-hidden rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-8 flex flex-col justify-between">
        <div
          className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--glow-color) 0%, transparent 70%)' }}
        />

        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Connect
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {identity.deviceName} · {platformLabel(identity.platform)}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] shrink-0">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setScanError(null);
                setScanSuccess(null);
                setQrMode('show');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                qrMode === 'show'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              My QR
            </button>
            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setScanSuccess(null);
                setQrMode('scan');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                qrMode === 'scan'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ScanLine className="w-3.5 h-3.5" />
              Scan
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setScanError(null);
                setScanSuccess(null);
                setQrMode('credentials');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                qrMode === 'credentials'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Credentials
            </button>
          </div>
        </div>

        {qrMode === 'show' && (
          <div className="relative my-7 flex flex-col items-center space-y-5 max-w-md mx-auto w-full min-w-0">
            <QrCodeGraphic value={qrPayload} size={196} />

            <DeviceCredentialsPanel
              identity={identity}
              localHostAddress={localHostAddress}
              qrPayload={qrPayload}
            />

            <a
              href={typeof window !== 'undefined' ? window.location.href : '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Companion Tab
            </a>
          </div>
        )}

        {qrMode === 'scan' && (
          <div className="relative my-7 space-y-4">
            <div className="relative rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] overflow-hidden min-h-[220px] flex flex-col items-center justify-center p-6">
              {cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full max-h-[240px] object-cover rounded-lg"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-40 h-40 border-2 border-[var(--accent)] rounded-2xl" />
                  </div>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="mt-3 px-4 py-1.5 text-xs font-medium text-white bg-black/75 border border-white/20 rounded-full hover:bg-black/90 transition-colors"
                  >
                    Stop Camera
                  </button>
                </>
              ) : (
                <div className="text-center space-y-4">
                  <div className="mx-auto w-12 h-12 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center">
                    <ScanLine className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Scan another device QR via camera, image file, or unique code.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Camera Scan
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] rounded-full border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
                    >
                      <ImageUp className="w-3.5 h-3.5" />
                      Upload QR
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleQrImageUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleManualPairSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={manualUri}
                onChange={(e) => setManualUri(e.target.value)}
                placeholder="Paste unique code, Device ID, Fingerprint, or copied text..."
                className="flex-1 min-w-0 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-4 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                {sending ? 'Sending...' : 'Connect'}
              </button>
            </form>

            {scanError && <p className="text-xs text-red-500">{scanError}</p>}
            {scanSuccess && <p className="text-xs text-[var(--accent-text)]">{scanSuccess}</p>}
          </div>
        )}

        {qrMode === 'credentials' && (
          <form onSubmit={handleCredentialsSubmit} className="relative my-7 max-w-md mx-auto w-full space-y-3.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Local Host Address
              </span>
              <input
                type="text"
                value={hostInput}
                onChange={(e) => setHostInput(e.target.value)}
                placeholder="http://192.168.1.24:3000 or http://localhost:3000"
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Device ID</span>
              <input
                type="text"
                value={deviceIdInput}
                onChange={(e) => setDeviceIdInput(e.target.value)}
                placeholder="bfr_..."
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Key Fingerprint
              </span>
              <input
                type="text"
                value={fingerprintInput}
                onChange={(e) => setFingerprintInput(e.target.value)}
                placeholder="A49C:3E12:9F04:..."
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            {scanError && <p className="text-xs text-red-500">{scanError}</p>}
            {scanSuccess && <p className="text-xs text-[var(--accent-text)]">{scanSuccess}</p>}

            <button
              type="submit"
              disabled={sending}
              className="w-full py-2.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 rounded-full transition-colors"
            >
              {sending ? 'Sending...' : 'Send Pair Signal'}
            </button>
          </form>
        )}

        {/* Quiet Transport Mode Bar */}
        <div className="relative pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <Wifi className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            Transport
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'wifi-direct', label: 'Wi-Fi Direct' },
                { id: 'wifi-lan', label: 'LAN' },
                { id: 'hotspot', label: 'Hotspot' },
                { id: 'relay', label: 'Relay' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectTransport(m.id)}
                className={`px-2.5 py-1 text-xs rounded-full transition-colors whitespace-nowrap ${
                  preferredTransport === m.id
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
