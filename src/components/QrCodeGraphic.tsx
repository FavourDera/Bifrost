import QRCode from 'qrcode';
import { useEffect, useRef } from 'react';

interface QrCodeGraphicProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeGraphic({ value, size = 200, className = '' }: QrCodeGraphicProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(
      canvasRef.current,
      value,
      {
        width: size,
        margin: 3,
        color: {
          dark: '#09090B',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'L',
      },
      () => {
        // Rendered cleanly
      }
    );
  }, [value, size]);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl bg-white p-2.5 border border-[var(--border-subtle)] shadow-sm ${className}`}
    >
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        aria-label="Permanent BIFROST device QR identity"
        style={{ imageRendering: 'pixelated' }}
        className="block rounded-md"
      />
    </div>
  );
}
