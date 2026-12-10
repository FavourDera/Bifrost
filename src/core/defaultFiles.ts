import { sha256Blob } from './crypto';
import { saveFileBlob } from './storage';
import type { FileEntry, NativeDestinationFolder } from './types';

interface SeedDescriptor {
  id: string;
  name: string;
  folder: NativeDestinationFolder;
  mimeType: string;
  contentFactory: () => Promise<Blob> | Blob;
}

function makeTextBlob(text: string, mime = 'text/plain'): Blob {
  return new Blob([text], { type: mime });
}

function makeBinarySeedBlob(sizeBytes: number, mime = 'application/octet-stream'): Blob {
  const buf = new Uint8Array(sizeBytes);
  for (let i = 0; i < sizeBytes; i++) {
    buf[i] = (i * 31 + 17) & 0xff;
  }
  return new Blob([buf], { type: mime });
}

function makeSvgImageBlob(title: string, subtitle: string, c1: string, c2: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="900" height="1200" fill="url(#bg)"/>
    <circle cx="450" cy="520" r="220" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="3"/>
    <circle cx="450" cy="520" r="145" fill="none" stroke="#ffffff" stroke-opacity="0.32" stroke-width="2"/>
    <circle cx="450" cy="520" r="16" fill="#ffffff" fill-opacity="0.8"/>
    <text x="450" y="840" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="36" font-weight="600">${title}</text>
    <text x="450" y="892" text-anchor="middle" fill="#ffffff" fill-opacity="0.65" font-family="monospace" font-size="22">${subtitle}</text>
  </svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

async function makeCanvasPngBlob(
  title: string,
  subtitle: string,
  c1: string,
  c2: string
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return makeSvgImageBlob(title, subtitle, c1, c2);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return makeSvgImageBlob(title, subtitle, c1, c2);

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  for (let r = 80; r <= 240; r += 80) {
    ctx.beginPath();
    ctx.arc(360, 420, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = '600 30px sans-serif';
  ctx.fillText(title, 360, 740);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '18px monospace';
  ctx.fillText(subtitle, 360, 782);

  return await new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob || makeSvgImageBlob(title, subtitle, c1, c2));
    }, 'image/png');
  });
}

// Synthesizes a real playable 16-bit PCM WAV track
function makePlayableWavBlob(notesHz: number[], durationSec = 2.8, pulseHz = 2): Blob {
  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const segSamples = Math.floor(totalSamples / notesHz.length);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const noteIdx = Math.min(notesHz.length - 1, Math.floor(i / segSamples));
    const freq = notesHz[noteIdx];
    const localT = (i % segSamples) / sampleRate;
    const env = Math.min(1, localT * 18) * Math.exp(-localT * 2.2);
    const lfo = 0.75 + 0.25 * Math.sin(2 * Math.PI * pulseHz * t);
    const wave =
      0.55 * Math.sin(2 * Math.PI * freq * t) +
      0.28 * Math.sin(2 * Math.PI * freq * 1.5 * t) +
      0.17 * Math.sin(2 * Math.PI * freq * 2 * t);
    const sample = Math.max(-1, Math.min(1, wave * env * lfo * 0.65));
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

// Captures a genuine short playable WebM video clip using offscreen Canvas + MediaRecorder
async function makePlayableVideoBlob(
  title: string,
  accentColor: string,
  bgColor: string
): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    !HTMLCanvasElement.prototype.captureStream
  ) {
    return makeBinarySeedBlob(360 * 1024, 'video/webm');
  }

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
    ? 'video/webm;codecs=vp8'
    : MediaRecorder.isTypeSupported('video/webm')
    ? 'video/webm'
    : '';
  if (!mime) {
    return makeBinarySeedBlob(360 * 1024, 'video/webm');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return makeBinarySeedBlob(360 * 1024, 'video/webm');

  return await new Promise<Blob>((resolve) => {
    try {
      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const out = new Blob(chunks, { type: 'video/webm' });
        resolve(out.size > 0 ? out : makeBinarySeedBlob(360 * 1024, 'video/webm'));
      };

      recorder.start();
      const start = performance.now();
      const durationMs = 1400;

      const draw = () => {
        const elapsed = performance.now() - start;
        const p = Math.min(1, elapsed / durationMs);

        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Orbiting transfer wave rings
        for (let r = 0; r < 3; r++) {
          const radius = 50 + r * 48 + Math.sin(p * Math.PI * 2 + r) * 14;
          ctx.beginPath();
          ctx.arc(240, 290, radius, 0, Math.PI * 2);
          ctx.strokeStyle = accentColor;
          ctx.globalAlpha = 0.7 - r * 0.2;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.font = '600 22px sans-serif';
        ctx.fillText(title, 240, 500);
        ctx.fillStyle = accentColor;
        ctx.font = '14px monospace';
        ctx.fillText(`BIFROST STREAM · ${Math.round(p * 100)}%`, 240, 535);

        if (elapsed < durationMs) {
          requestAnimationFrame(draw);
        } else if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      requestAnimationFrame(draw);
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, durationMs + 300);
    } catch {
      resolve(makeBinarySeedBlob(360 * 1024, 'video/webm'));
    }
  });
}

const SEED_FILES: SeedDescriptor[] = [
  // Documents
  {
    id: 'seed_doc_spec',
    name: 'BIFROST_Architecture_Brief.txt',
    folder: 'Documents',
    mimeType: 'text/plain',
    contentFactory: () =>
      makeTextBlob(
        'BIFROST Cross-Platform Peer Transfer Brief\n\nIdentity: ECDSA P-256 / Ed25519\nTransport: Wi-Fi Direct, LAN Socket & Encrypted Relay\nIntegrity: Chunked SHA-256 Verification\nTimeout: 10-Minute Inactivity Auto-Disconnect\n'
      ),
  },
  {
    id: 'seed_doc_q4',
    name: 'Q4_Infrastructure_Ledger.csv',
    folder: 'Documents',
    mimeType: 'text/csv',
    contentFactory: () =>
      makeTextBlob(
        'Link,Protocol,Throughput_Mbps,Loss\nWi-Fi Direct,QUIC/TLS,840,0.00%\nLocal LAN,WS-Chunked,1120,0.00%\nHotspot Bridge,TLS 1.3,460,0.02%\nEncrypted Relay,TLS 1.3,185,0.04%\n',
        'text/csv'
      ),
  },
  {
    id: 'seed_doc_checklist',
    name: 'Field_Deployment_Checklist.md',
    folder: 'Documents',
    mimeType: 'text/markdown',
    contentFactory: () =>
      makeTextBlob(
        '# Field Deployment Checklist\n\n1. Verify permanent device ID & fingerprint match.\n2. Confirm permitted destination folders (Documents, Pictures, Videos, Music).\n3. Scan device QR or enter local host credentials.\n4. Monitor live SHA-256 verification inside Transfers.\n',
        'text/markdown'
      ),
  },
  {
    id: 'seed_doc_handshake',
    name: 'Protocol_Handshake_Spec.json',
    folder: 'Documents',
    mimeType: 'application/json',
    contentFactory: () =>
      makeTextBlob(
        JSON.stringify(
          {
            protocol: 'BIFROST/1.0',
            pairing: ['qr-scan', 'local-host-credentials'],
            integrity: 'SHA-256',
            inactivityTimeoutMinutes: 10,
            resumable: true,
          },
          null,
          2
        ),
        'application/json'
      ),
  },

  // Pictures
  {
    id: 'seed_pic_blueprint',
    name: 'Nordic_Bridge_Diagram.svg',
    folder: 'Pictures',
    mimeType: 'image/svg+xml',
    contentFactory: () =>
      makeSvgImageBlob('Nordic Bridge', 'P2P LOCAL MESH', '#09181D', '#10B981'),
  },
  {
    id: 'seed_pic_aurora',
    name: 'Aurora_Horizon_Artwork.svg',
    folder: 'Pictures',
    mimeType: 'image/svg+xml',
    contentFactory: () =>
      makeSvgImageBlob('Aurora Horizon', 'ENCRYPTED LINK', '#1E0B18', '#EF4444'),
  },
  {
    id: 'seed_pic_field',
    name: 'Studio_Hardware_Capture.png',
    folder: 'Pictures',
    mimeType: 'image/png',
    contentFactory: () =>
      makeCanvasPngBlob('Studio Hardware', '720x960 · PNG', '#0F172A', '#134E4A'),
  },
  {
    id: 'seed_pic_mesh',
    name: 'Mesh_Topology_Render.png',
    folder: 'Pictures',
    mimeType: 'image/png',
    contentFactory: () =>
      makeCanvasPngBlob('Mesh Topology', 'LOCAL LAN NODE', '#18181B', '#047857'),
  },

  // Videos
  {
    id: 'seed_vid_demo',
    name: 'Cross_Device_Sync_Clip.webm',
    folder: 'Videos',
    mimeType: 'video/webm',
    contentFactory: () => makePlayableVideoBlob('Cross-Device Sync', '#10B981', '#071114'),
  },
  {
    id: 'seed_vid_telemetry',
    name: 'Mesh_Wave_Visualizer.webm',
    folder: 'Videos',
    mimeType: 'video/webm',
    contentFactory: () => makePlayableVideoBlob('Mesh Wave Stream', '#34D399', '#0B1316'),
  },
  {
    id: 'seed_vid_tunnel',
    name: 'Encrypted_Tunnel_Loop.webm',
    folder: 'Videos',
    mimeType: 'video/webm',
    contentFactory: () => makePlayableVideoBlob('Encrypted Tunnel', '#EF4444', '#160A0C'),
  },

  // Music
  {
    id: 'seed_mus_aurora',
    name: 'Aurora_Acoustic_Loop.wav',
    folder: 'Music',
    mimeType: 'audio/wav',
    contentFactory: () => makePlayableWavBlob([261.63, 329.63, 392.0, 523.25], 2.8, 2),
  },
  {
    id: 'seed_mus_midnight',
    name: 'Midnight_Synth_Drift.wav',
    folder: 'Music',
    mimeType: 'audio/wav',
    contentFactory: () => makePlayableWavBlob([220.0, 261.63, 329.63, 440.0], 3.0, 3),
  },
  {
    id: 'seed_mus_chime',
    name: 'Nordic_Bell_Chime.wav',
    folder: 'Music',
    mimeType: 'audio/wav',
    contentFactory: () => makePlayableWavBlob([523.25, 659.25, 783.99, 659.25], 2.6, 1.5),
  },
  {
    id: 'seed_mus_pulse',
    name: 'Pulse_Rhythm_Session.wav',
    folder: 'Music',
    mimeType: 'audio/wav',
    contentFactory: () => makePlayableWavBlob([196.0, 246.94, 293.66, 392.0], 2.8, 4),
  },

  // Downloads
  {
    id: 'seed_dl_archive',
    name: 'Design_Assets_Bundle.zip',
    folder: 'Downloads',
    mimeType: 'application/zip',
    contentFactory: () => makeBinarySeedBlob(1280 * 1024, 'application/zip'),
  },
  {
    id: 'seed_dl_installer',
    name: 'BIFROST_Desktop_Setup.exe',
    folder: 'Downloads',
    mimeType: 'application/octet-stream',
    contentFactory: () => makeBinarySeedBlob(640 * 1024, 'application/octet-stream'),
  },
];

const LOCAL_FILES_META_KEY = 'bifrost_local_files_v1';
const LOCAL_FILES_SCHEMA_KEY = 'bifrost_local_files_schema_v2';

export async function loadOrSeedLocalFiles(): Promise<FileEntry[]> {
  const schemaDone = localStorage.getItem(LOCAL_FILES_SCHEMA_KEY) === 'true';
  const existingRaw = localStorage.getItem(LOCAL_FILES_META_KEY);
  let preservedUserFiles: FileEntry[] = [];

  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw) as FileEntry[];
      if (Array.isArray(parsed)) {
        if (schemaDone && parsed.length > 0) {
          return parsed;
        }
        // Preserve any user-uploaded or received files when upgrading seed media
        preservedUserFiles = parsed.filter((f) => !f.id.startsWith('seed_'));
      }
    } catch {
      // re-seed
    }
  }

  const now = Date.now();
  const seeded = await Promise.all(
    SEED_FILES.map(async (desc, idx): Promise<FileEntry> => {
      const blob = await desc.contentFactory();
      const sha256 = await sha256Blob(blob);
      const blobKey = `blob_${desc.id}`;
      await saveFileBlob(blobKey, blob);

      return {
        id: desc.id,
        name: desc.name,
        path: `${desc.folder}/${desc.name}`,
        folder: desc.folder,
        size: blob.size,
        mimeType: desc.mimeType,
        modifiedAt: now - (idx + 1) * 3600 * 1000,
        isFolder: false,
        sha256,
        source: 'native',
        permitted: true,
        executable: desc.name.endsWith('.exe'),
        blobKey,
      };
    })
  );

  const combined = [...preservedUserFiles, ...seeded];
  localStorage.setItem(LOCAL_FILES_META_KEY, JSON.stringify(combined));
  localStorage.setItem(LOCAL_FILES_SCHEMA_KEY, 'true');
  return combined;
}

export function persistLocalFilesMetadata(files: FileEntry[]) {
  localStorage.setItem(LOCAL_FILES_META_KEY, JSON.stringify(files));
}
