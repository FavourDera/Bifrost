export type PlatformType = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'web';

export type TransportMode = 'wifi-direct' | 'wifi-lan' | 'hotspot' | 'relay';

export type NativeDestinationFolder =
  | 'Documents'
  | 'Pictures'
  | 'Videos'
  | 'Music'
  | 'Downloads';

export interface DevicePermissions {
  view: boolean;
  browse: boolean;
  download: boolean;
  upload: boolean;
  delete: boolean;
  modify: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  avatarDataUrl?: string;
  createdAt: number;
}

export interface DeviceHardwareInfo {
  ramLabel: string;
  romLabel: string;
  capturedAt: number;
}

export interface DeviceIdentity {
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  localAddress?: string;
  capabilities: string[];
  createdAt: number;
}

export interface PublicPeer {
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  publicKeyFingerprint: string;
  publicKeyJwk?: JsonWebKey | null;
  localAddress?: string;
  capabilities: string[];
  connectedAt?: number;
  isSimulatedLocal?: boolean;
}

export interface FileEntry {
  id: string;
  name: string;
  path: string;
  folder: NativeDestinationFolder;
  size: number;
  mimeType: string;
  modifiedAt: number;
  isFolder: boolean;
  sha256?: string;
  source: 'native' | 'received' | 'remote';
  permitted: boolean;
  executable?: boolean;
  blobKey?: string;
}

export type TransferStatus =
  | 'queued'
  | 'awaiting-conflict'
  | 'transferring'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'interrupted'
  | 'cancelled'
  | 'failed';

export type ConflictAction = 'replace' | 'rename' | 'skip';

export interface TransferTask {
  id: string;
  direction: 'send' | 'receive';
  fileId: string;
  localFileId?: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  destinationFolder: NativeDestinationFolder;
  peerDeviceId: string;
  peerDeviceName: string;
  peerPlatform: PlatformType;
  transportMode: TransportMode;
  chunkSize: number;
  totalChunks: number;
  completedChunks: number;
  bytesTransferred: number;
  speedBps: number;
  etaSeconds: number;
  sha256Expected?: string;
  sha256Actual?: string;
  status: TransferStatus;
  conflictAction?: ConflictAction;
  executableWarning?: boolean;
  recoverable: boolean;
  errorReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ActiveSession {
  sessionId: string;
  peer: PublicPeer;
  transportMode: TransportMode;
  permissions: DevicePermissions;
  peerGrantedToUs: DevicePermissions;
  ephemeralSessionKey: string;
  challengeVerified: boolean;
  connectedAt: number;
  lastActivityAt: number;
  expiresInMs: number;
}

export interface IncomingPairRequest {
  fromDevice: PublicPeer;
  challengeNonce: string;
  signature: string;
  requestedPermissions: DevicePermissions;
  transportMode: TransportMode;
  receivedAt: number;
}

export interface PairedDeviceRecord {
  deviceId: string;
  deviceName: string;
  platform: PlatformType;
  publicKeyFingerprint: string;
  permissions: DevicePermissions;
  lastConnectedAt: number;
  totalTransfers: number;
}

export interface FolderPermissionConfig {
  Documents: { browse: boolean; write: boolean };
  Pictures: { browse: boolean; write: boolean };
  Videos: { browse: boolean; write: boolean };
  Music: { browse: boolean; write: boolean };
  Downloads: { browse: boolean; write: boolean };
}

export type ThemeMode = 'light' | 'dark';
export type ColorPalette = 'red' | 'green' | 'white' | 'black';

export interface BifrostSettings {
  theme: ThemeMode;
  palette: ColorPalette;
  preferredTransport: 'auto' | TransportMode;
  enableWifiDirect: boolean;
  enableHotspotAssist: boolean;
  enableInternetRelay: boolean;
  inactivityTimeoutMinutes: number;
  requireReauthForSensitivePerms: boolean;
  warnOnExecutableFiles: boolean;
  folderPermissions: FolderPermissionConfig;
}

export const DEFAULT_PERMISSIONS: DevicePermissions = {
  view: true,
  browse: true,
  download: true,
  upload: true,
  delete: false,
  modify: false,
};

export const DEFAULT_SETTINGS: BifrostSettings = {
  theme: 'dark',
  palette: 'green',
  preferredTransport: 'auto',
  enableWifiDirect: true,
  enableHotspotAssist: true,
  enableInternetRelay: true,
  inactivityTimeoutMinutes: 10,
  requireReauthForSensitivePerms: true,
  warnOnExecutableFiles: true,
  folderPermissions: {
    Documents: { browse: true, write: true },
    Pictures: { browse: true, write: true },
    Videos: { browse: true, write: true },
    Music: { browse: true, write: true },
    Downloads: { browse: true, write: true },
  },
};
