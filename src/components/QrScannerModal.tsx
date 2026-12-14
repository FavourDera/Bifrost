import jsQR from 'jsqr';
import { Camera, ImageUp, KeyRound, ScanLine, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PublicPeer } from '../core/types';
import { PlatformIcon, platformLabel } from './PlatformIcon';

interface QrScannerModalProps {
  sandboxPeers: PublicPeer[];
  discoveredPeers: PublicPeer[];
  onPairFromQr: (raw: string) => Promise<{ ok: boolean; error?: string }>;
  onPairWithCredentials: (creds: {
    localAddress?: string;
    deviceId?: string;
    publicKeyFingerprint?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onPairPeer: (peer: PublicPeer) => void;
  onClose: (paired?: boolean) => void;
}

export function QrScannerModal({
  sandboxPeers,
  discoveredPeers,
  onPairFromQr,
  onPairWithCredentials,
  onPairPeer,
  onClose,
}: QrScannerModalProps) {
  const [mode, setMode] = useState<'scan' | 'credentials'>('scan');
  const [cameraActive, setCameraActive] = useState(false);
  const [manualUri, setManualUri] = useState('');
  const [hostInput, setHostInput] = useState('');
  const [deviceIdInput, setDeviceIdInput] = useState('');
  const [fingerprintInput, setFingerprintInput] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const startCamera = async () => {
    setError(null);
    setStatusMessage(null);
    scanLockedRef.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera unavailable here. Upload a QR image, enter credentials, or pick a peer below.');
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
      setError('Camera permission denied. Upload a QR image, enter credentials, or pick a peer below.');
    }
  };

  useEffect(() => {
    if (mode === 'scan') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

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
          if (code?.data) {
            scanLockedRef.current = true;
            setSending(true);
            setError(null);
            onPairFromQr(code.data).then((res) => {
              setSending(false);
              if (res.ok) {
                stopCamera();
                setStatusMessage('Pair request sent! Tap Approve on the other device.');
              } else {
                scanLockedRef.current = false;
                setError(res.error || 'Unrecognized BIFROST QR code.');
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

  const handleQrImageUpload = async (file: File) => {
    setError(null);
    setStatusMessage(null);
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
            stopCamera();
            setStatusMessage('Pair request sent! Tap Approve on the other device.');
          } else {
            setError(res.error || 'Unrecognized QR identity.');
          }
        } else {
          setError('No valid BIFROST QR code found in that image.');
        }
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSending(true);
    const res = await onPairFromQr(manualUri);
    setSending(false);
    if (res.ok) {
      stopCamera();
      setStatusMessage('Pair request sent! Tap Approve on the other device.');
    } else {
      setError(res.error || 'Invalid BIFROST QR link or code.');
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSending(true);
    const res = await onPairWithCredentials({
      localAddress: hostInput,
      deviceId: deviceIdInput,
      publicKeyFingerprint: fingerprintInput,
    });
    setSending(false);
    if (res.ok) {
      stopCamera();
      setStatusMessage('Pair request sent! Tap Approve on the other device.');
    } else {
      setError(res.error || 'Unable to reach device with those credentials.');
    }
  };

  const quickPeers = [...discoveredPeers, ...sandboxPeers];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose(false);
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="scanner-modal-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Pair Device
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Scan QR or enter host credentials
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose(false);
            }}
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMode('scan');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
              mode === 'scan'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            Scan QR
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMode('credentials');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
              mode === 'credentials'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Credentials
          </button>
        </div>

        {mode === 'scan' ? (
          <>
            <div className="relative rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] overflow-hidden min-h-[200px] flex flex-col items-center justify-center p-4">
              {cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full max-h-[210px] object-cover rounded-lg"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-40 h-40 border-2 border-[var(--accent)] rounded-2xl" />
                  </div>
                </>
              ) : (
                <div className="text-center space-y-3 py-4">
                  <Camera className="w-7 h-7 text-[var(--accent-text)] mx-auto" />
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Retry Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] rounded-full border border-[var(--border-subtle)] transition-colors"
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

            <form onSubmit={handleManualSubmit} className="flex gap-2">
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
                className="px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 rounded-full transition-colors shrink-0"
              >
                {sending ? 'Sending...' : 'Pair'}
              </button>
            </form>
          </>
        ) : (
          <form onSubmit={handleCredentialsSubmit} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Local Host Address
              </span>
              <input
                type="text"
                value={hostInput}
                onChange={(e) => setHostInput(e.target.value)}
                placeholder="http://192.168.1.24:3000"
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Device ID
              </span>
              <input
                type="text"
                value={deviceIdInput}
                onChange={(e) => setDeviceIdInput(e.target.value)}
                placeholder="bfr_..."
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Key Fingerprint
              </span>
              <input
                type="text"
                value={fingerprintInput}
                onChange={(e) => setFingerprintInput(e.target.value)}
                placeholder="A49C:3E12:..."
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <button
              type="submit"
              disabled={sending}
              className="w-full py-2.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 rounded-full transition-colors"
            >
              {sending ? 'Sending...' : 'Send Pair Request'}
            </button>
          </form>
        )}

        {error && <p className="text-xs text-red-500">{error}</p>}
        {statusMessage && <p className="text-xs text-[var(--accent-text)] font-medium">{statusMessage}</p>}

        {quickPeers.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <p className="text-[11px] text-[var(--text-secondary)]">Nearby & available devices</p>
            <div className="flex flex-wrap gap-2">
              {quickPeers.map((peer) => (
                <button
                  key={peer.deviceId}
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onPairPeer(peer);
                    onClose(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[var(--text-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] rounded-full border border-[var(--border-subtle)] transition-colors"
                >
                  <PlatformIcon platform={peer.platform} className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>{peer.deviceName}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    · {platformLabel(peer.platform)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
