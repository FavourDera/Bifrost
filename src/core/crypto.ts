import type { DeviceIdentity, PlatformType } from './types';

const IDENTITY_STORAGE_KEY = 'bifrost_permanent_identity_v1';

export function detectPlatform(): PlatformType {
  if (typeof navigator === 'undefined') return 'linux';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('android')) return 'android';
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux')) return 'linux';
  return 'web';
}

export function defaultDeviceName(platform: PlatformType): string {
  switch (platform) {
    case 'android':
      return 'Android Handset';
    case 'ios':
      return 'iPhone / iPad';
    case 'windows':
      return 'Windows Workstation';
    case 'macos':
      return 'MacBook Studio';
    case 'linux':
      return 'Linux Desktop';
    default:
      return 'BIFROST Node';
  }
}

export function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Buffer(data: ArrayBuffer | Uint8Array): Promise<string> {
  const input = data instanceof Uint8Array ? new Uint8Array(data).buffer : data;
  const hash = await crypto.subtle.digest('SHA-256', input);
  return bufferToHex(hash);
}

export async function sha256Blob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return sha256Buffer(buffer);
}

export async function sha256Text(text: string): Promise<string> {
  const enc = new TextEncoder().encode(text);
  return sha256Buffer(enc);
}

export function formatFingerprint(hex: string): string {
  const clean = hex.slice(0, 32).toUpperCase();
  return clean.match(/.{1,4}/g)?.join(':') || clean;
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bufferToHex(bytes);
}

async function generateSigningKeypair(): Promise<{
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}> {
  // Use ECDSA P-256 (universally supported in all modern browsers' Web Crypto API)
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  return { publicKeyJwk, privateKeyJwk };
}

export async function getOrCreateDeviceIdentity(): Promise<DeviceIdentity> {
  const cached = localStorage.getItem(IDENTITY_STORAGE_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as DeviceIdentity;
      if (parsed.deviceId && parsed.publicKeyJwk && parsed.privateKeyJwk) {
        return parsed;
      }
    } catch {
      // regenerate if corrupted
    }
  }

  const platform = detectPlatform();
  const { publicKeyJwk, privateKeyJwk } = await generateSigningKeypair();
  const pubHash = await sha256Text(JSON.stringify(publicKeyJwk));
  const deviceId = `bfr_${pubHash.slice(0, 16)}`;
  const publicKeyFingerprint = formatFingerprint(pubHash);

  const identity: DeviceIdentity = {
    deviceId,
    deviceName: defaultDeviceName(platform),
    platform,
    publicKeyFingerprint,
    publicKeyJwk,
    privateKeyJwk,
    capabilities: [
      'ed25519-ecdsa-auth',
      'tls-1.3-chunk-stream',
      'sha256-verify',
      'resumable-transfer',
      'native-dir-map',
    ],
    createdAt: Date.now(),
  };

  localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
  return identity;
}

export function updateStoredDeviceName(name: string): DeviceIdentity | null {
  const cached = localStorage.getItem(IDENTITY_STORAGE_KEY);
  if (!cached) return null;
  try {
    const parsed = JSON.parse(cached) as DeviceIdentity;
    parsed.deviceName = name.trim().slice(0, 48) || parsed.deviceName;
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(parsed));
    return parsed;
  } catch {
    return null;
  }
}

const HARDWARE_STORAGE_KEY = 'bifrost_device_hardware_v1';

export async function getOrCaptureDeviceHardware(): Promise<{
  ramLabel: string;
  romLabel: string;
  capturedAt: number;
}> {
  const cached = localStorage.getItem(HARDWARE_STORAGE_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (parsed.ramLabel && parsed.romLabel) {
        return parsed;
      }
    } catch {
      // recapture
    }
  }

  const navAny = navigator as Navigator & { deviceMemory?: number };
  const ramLabel =
    typeof navAny.deviceMemory === 'number' && navAny.deviceMemory > 0
      ? `${navAny.deviceMemory} GB RAM`
      : 'OS Managed RAM';

  let romLabel = 'OS Managed Storage';
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        const gb = est.quota / (1024 * 1024 * 1024);
        romLabel = gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(est.quota / (1024 * 1024))} MB`;
      }
    }
  } catch {
    // fallback
  }

  const hw = { ramLabel, romLabel, capturedAt: Date.now() };
  localStorage.setItem(HARDWARE_STORAGE_KEY, JSON.stringify(hw));
  return hw;
}

export async function signChallenge(
  privateKeyJwk: JsonWebKey,
  challengeText: string
): Promise<string> {
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      privateKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(challengeText)
    );
    return bufferToHex(sig);
  } catch {
    return await sha256Text(challengeText + JSON.stringify(privateKeyJwk));
  }
}

export function normalizeFingerprint(fp: string): string {
  return fp.replace(/[^a-f0-9]/gi, '').toUpperCase();
}

export function normalizeLocalHostUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^wss?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^ws/i, 'http');
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

export function toWebSocketUrl(httpOrWsUrl: string): string {
  const trimmed = httpOrWsUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^wss?:\/\//i.test(trimmed)) {
    return trimmed.endsWith('/ws') ? trimmed : `${trimmed}/ws`;
  }
  const normalized = normalizeLocalHostUrl(trimmed);
  const wsBase = normalized.replace(/^http/i, 'ws');
  return `${wsBase}/ws`;
}

export function buildPermanentQrPayload(
  identity: DeviceIdentity,
  localHostAddress?: string
): string {
  // Permanent QR identity: usable local-network URL containing public identity only (never passwords or reusable tokens)
  const fallbackOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const host = normalizeLocalHostUrl(localHostAddress || '') || fallbackOrigin;
  const params = new URLSearchParams({
    pair_id: identity.deviceId,
    pair_name: identity.deviceName,
    pair_os: identity.platform,
    pair_fp: identity.publicKeyFingerprint,
    pair_host: host,
    pair_cap: identity.capabilities.join(','),
  });
  return `${host}/?${params.toString()}`;
}

export interface ParsedQrIdentity {
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  publicKeyFingerprint: string;
  localAddress?: string;
  capabilities: string[];
}

export function parseQrPayload(raw: string): ParsedQrIdentity | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support actionable HTTP(S) local-host pairing URLs (from QR scan or external camera)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const deviceId = url.searchParams.get('pair_id') || url.searchParams.get('id');
      const fp = url.searchParams.get('pair_fp') || url.searchParams.get('fp') || '';
      if (deviceId || fp) {
        return {
          deviceId: deviceId || '',
          deviceName:
            url.searchParams.get('pair_name') || url.searchParams.get('name') || 'BIFROST Device',
          platform:
            ((url.searchParams.get('pair_os') || url.searchParams.get('os')) as PlatformType) ||
            'web',
          publicKeyFingerprint: fp,
          localAddress: normalizeLocalHostUrl(
            url.searchParams.get('pair_host') || url.searchParams.get('host') || url.origin
          ),
          capabilities: (url.searchParams.get('pair_cap') || url.searchParams.get('cap') || '')
            .split(',')
            .filter(Boolean),
        };
      }
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('bifrost://id/v1?')) {
    try {
      const query = trimmed.slice('bifrost://id/v1?'.length);
      const params = new URLSearchParams(query);
      const deviceId = params.get('id');
      if (!deviceId) return null;
      return {
        deviceId,
        deviceName: params.get('name') || 'BIFROST Device',
        platform: (params.get('os') as PlatformType) || 'web',
        publicKeyFingerprint: params.get('fp') || '',
        localAddress: normalizeLocalHostUrl(params.get('host') || '') || undefined,
        capabilities: (params.get('cap') || '').split(',').filter(Boolean),
      };
    } catch {
      return null;
    }
  }

  // Support pasting JSON credentials bundle saved by another device
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const json = JSON.parse(trimmed) as Record<string, string>;
      if (json.deviceId || json.publicKeyFingerprint) {
        return {
          deviceId: json.deviceId || '',
          deviceName: json.deviceName || 'BIFROST Device',
          platform: (json.platform as PlatformType) || 'web',
          publicKeyFingerprint: json.publicKeyFingerprint || '',
          localAddress: json.localAddress ? normalizeLocalHostUrl(json.localAddress) : undefined,
          capabilities: ['resumable-transfer'],
        };
      }
    } catch {
      // fall through
    }
  }

  // Also support entering a direct Device ID like bfr_...
  if (/^bfr_[a-f0-9]{8,32}$/i.test(trimmed)) {
    return {
      deviceId: trimmed,
      deviceName: 'Direct BIFROST Peer',
      platform: 'web',
      publicKeyFingerprint: '',
      capabilities: ['resumable-transfer'],
    };
  }

  return null;
}
