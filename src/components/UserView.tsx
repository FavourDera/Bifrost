import {
  ArrowLeft,
  Camera,
  Cpu,
  FolderOpen,
  HardDrive,
  History,
  Radio,
  Settings as SettingsIcon,
  Sliders,
  User,
} from 'lucide-react';
import { useRef } from 'react';
import type {
  ActiveSession,
  BifrostSettings,
  ColorPalette,
  DeviceHardwareInfo,
  DeviceIdentity,
  NativeDestinationFolder,
  PairedDeviceRecord,
  PublicPeer,
  ThemeMode,
  TransportMode,
  UserProfile,
} from '../core/types';
import { ConnectView } from './ConnectView';
import { PlatformIcon, platformLabel } from './PlatformIcon';
import { SettingsView } from './SettingsView';

export type AccountSubPage = 'home' | 'connect' | 'settings' | 'advanced' | 'history';

interface UserViewProps {
  subPage: AccountSubPage;
  onChangeSubPage: (sub: AccountSubPage) => void;
  userProfile: UserProfile;
  onSaveUserProfile: (profile: UserProfile) => void;
  identity: DeviceIdentity;
  localHostAddress: string;
  hardwareInfo: DeviceHardwareInfo;
  qrPayload: string;
  discoveredPeers: PublicPeer[];
  sandboxPeers: PublicPeer[];
  pairedDevices: PairedDeviceRecord[];
  activeSession: ActiveSession | null;
  secondsUntilTimeout: number;
  settings: BifrostSettings;
  onUpdateSettings: (next: BifrostSettings) => void;
  onRenameDevice: (name: string) => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onSelectPalette: (palette: ColorPalette) => void;
  onSelectTransport: (mode: 'auto' | TransportMode) => void;
  onPairPeer: (peer: PublicPeer) => void;
  onPairFromQr: (raw: string) => Promise<{ ok: boolean; error?: string }>;
  onPairWithCredentials: (creds: {
    localAddress?: string;
    deviceId?: string;
    publicKeyFingerprint?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDisconnect: () => void;
  onTriggerTimeoutTest: () => void;
  onNavigateSend: () => void;
}

const FOLDERS: NativeDestinationFolder[] = [
  'Documents',
  'Pictures',
  'Videos',
  'Music',
  'Downloads',
];

const TECH_STACK_SPEC: { component: string; technology: string }[] = [
  { component: 'Shared core', technology: 'Rust' },
  { component: 'Native Android', technology: 'Kotlin' },
  { component: 'Native iOS', technology: 'Swift' },
  { component: 'Windows', technology: 'Tauri + Rust' },
  { component: 'macOS', technology: 'Tauri + Rust' },
  { component: 'Linux', technology: 'Tauri + Rust' },
  { component: 'Desktop UI', technology: 'React + TypeScript' },
  { component: 'Mobile UI', technology: 'Native platform UI' },
  { component: 'Transfer protocol', technology: 'QUIC / TLS' },
  { component: 'Local discovery', technology: 'mDNS + QR' },
  { component: 'Device identity', technology: 'Ed25519' },
  { component: 'File integrity', technology: 'SHA-256' },
  { component: 'Metadata database', technology: 'SQLite' },
  { component: 'Large-file streaming', technology: 'Chunked binary streaming' },
];

const NATIVE_DESTINATION_MAPPING: { fileType: string; destination: NativeDestinationFolder }[] = [
  { fileType: 'PDF, DOCX, TXT', destination: 'Documents' },
  { fileType: 'JPG, PNG, HEIC', destination: 'Pictures' },
  { fileType: 'MP4, MOV, MKV', destination: 'Videos' },
  { fileType: 'MP3, WAV, FLAC', destination: 'Music' },
  { fileType: 'ZIP, RAR, 7Z', destination: 'Downloads' },
  { fileType: 'APK', destination: 'Downloads' },
  { fileType: 'EXE, MSI', destination: 'Downloads' },
  { fileType: 'Other files', destination: 'Downloads' },
];

const RECEIVING_STEPS: string[] = [
  'Identify the file type.',
  'Determine its native destination.',
  'Check whether the user has granted write permission.',
  'Check for an existing file with the same name.',
  'Ask the user whether to replace, rename or skip.',
  'Write the file.',
  'Verify its integrity.',
  'Report completion.',
];

const OS_PERMISSION_DIFFERENCES: { platform: string; implementation: string }[] = [
  {
    platform: 'Android',
    implementation: 'MediaStore, Storage Access Framework and appropriate media permissions',
  },
  {
    platform: 'iOS',
    implementation: 'Files document picker, security-scoped access and Photos permissions',
  },
  {
    platform: 'Windows',
    implementation: 'Native filesystem permissions and folder selection',
  },
  {
    platform: 'macOS',
    implementation: 'User-granted file access and security-scoped bookmarks',
  },
  {
    platform: 'Linux',
    implementation: 'Standard filesystem permissions and user-selected directories',
  },
];

export function UserView({
  subPage,
  onChangeSubPage,
  userProfile,
  onSaveUserProfile,
  identity,
  localHostAddress,
  hardwareInfo,
  qrPayload,
  discoveredPeers,
  sandboxPeers,
  pairedDevices,
  activeSession,
  secondsUntilTimeout,
  settings,
  onUpdateSettings,
  onRenameDevice,
  onSelectTheme,
  onSelectPalette,
  onSelectTransport,
  onPairPeer,
  onPairFromQr,
  onPairWithCredentials,
  onDisconnect,
  onTriggerTimeoutTest,
  onNavigateSend,
}: UserViewProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const permittedDirectories = FOLDERS.filter(
    (f) => settings.folderPermissions[f].browse || settings.folderPermissions[f].write
  );

  const handleAvatarSelected = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSaveUserProfile({
          ...userProfile,
          avatarDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Account Main Overview Page
  if (subPage === 'home') {
    const menuItems: {
      id: Exclude<AccountSubPage, 'home'>;
      label: string;
      icon: typeof Radio;
    }[] = [
      { id: 'connect', label: 'Connect', icon: Radio },
      { id: 'settings', label: 'Settings', icon: SettingsIcon },
      { id: 'advanced', label: 'Advanced', icon: Sliders },
      { id: 'history', label: 'Device History', icon: History },
    ];

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Profile Bar: Image + Upload Button on Left, Name & Email on Right */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-5 py-4 flex items-center justify-between gap-4 overflow-hidden">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-14 h-14 rounded-full overflow-hidden bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center border border-[var(--border-subtle)] shrink-0">
              {userProfile.avatarDataUrl ? (
                <img
                  src={userProfile.avatarDataUrl}
                  alt={userProfile.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-6 h-6" />
              )}
            </div>

            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Upload profile image"
              title="Upload profile image"
              className="w-9 h-9 rounded-full bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors shrink-0"
            >
              <Camera className="w-4 h-4" />
            </button>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleAvatarSelected(file);
                e.target.value = '';
              }}
            />
          </div>

          <div className="min-w-0 text-right space-y-0.5">
            <h1 className="text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
              {userProfile.name}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] truncate">{userProfile.email}</p>
          </div>
        </section>

        {/* Single Unified Device Info Bar with Hairline Dividers */}
        <section
          aria-label="Device information"
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)] text-xs">
            <div className="px-4 py-3.5 space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <PlatformIcon
                  platform={identity.platform}
                  className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                />
                Device
              </span>
              <p className="font-medium text-[var(--text-primary)] truncate">
                {identity.deviceName}
              </p>
            </div>

            <div className="px-4 py-3.5 space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <Cpu className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                RAM
              </span>
              <p className="font-medium font-mono tabular-nums text-[var(--text-primary)] truncate">
                {hardwareInfo.ramLabel}
              </p>
            </div>

            <div className="px-4 py-3.5 space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <HardDrive className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                ROM
              </span>
              <p className="font-medium font-mono tabular-nums text-[var(--text-primary)] truncate">
                {hardwareInfo.romLabel}
              </p>
            </div>

            <div className="px-4 py-3.5 space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                Directories
              </span>
              <p
                className="font-medium text-[var(--text-primary)] truncate"
                title={
                  permittedDirectories.length > 0
                    ? permittedDirectories.join(', ')
                    : 'None permitted'
                }
              >
                {permittedDirectories.length > 0 ? permittedDirectories.join(', ') : 'None'}
              </p>
            </div>
          </div>
        </section>

        {/* Four Section Buttons matching Save QR button style */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" aria-label="Account sections">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSubPage(item.id)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Faint Left Back Arrow keeping Bottom Navigation Always Visible */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => onChangeSubPage('home')}
          aria-label="Back to Account"
          title="Back to Account"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)]/65 hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
      </div>

      {/* Sub-page 1: Connect */}
      {subPage === 'connect' && (
        <ConnectView
          identity={identity}
          localHostAddress={localHostAddress}
          qrPayload={qrPayload}
          activeSession={activeSession}
          secondsUntilTimeout={secondsUntilTimeout}
          preferredTransport={settings.preferredTransport}
          onSelectTransport={onSelectTransport}
          onPairFromQr={onPairFromQr}
          onPairWithCredentials={onPairWithCredentials}
          onDisconnect={onDisconnect}
          onNavigateSend={onNavigateSend}
        />
      )}

      {/* Sub-page 2: Settings */}
      {subPage === 'settings' && (
        <SettingsView
          userProfile={userProfile}
          deviceName={identity.deviceName}
          settings={settings}
          onSaveProfile={onSaveUserProfile}
          onRenameDevice={onRenameDevice}
          onUpdateSettings={onUpdateSettings}
          onSelectTheme={onSelectTheme}
          onSelectPalette={onSelectPalette}
        />
      )}

      {/* Sub-page 3: Advanced */}
      {subPage === 'advanced' && (
        <div className="space-y-6">
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">Advanced</h2>

          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Connectivity</h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              {(
                [
                  {
                    key: 'enableWifiDirect',
                    title: 'Wi-Fi Direct',
                    desc: 'Direct wireless link without a router',
                  },
                  {
                    key: 'enableHotspotAssist',
                    title: 'Hotspot Bridge',
                    desc: 'Automatic local hotspot pairing',
                  },
                  {
                    key: 'enableInternetRelay',
                    title: 'Encrypted Relay',
                    desc: 'Fallback when on separate networks',
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.key}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <span className="block text-xs font-medium text-[var(--text-primary)]">
                      {opt.title}
                    </span>
                    <span className="block text-[11px] text-[var(--text-secondary)]">{opt.desc}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings[opt.key]}
                    onChange={() =>
                      onUpdateSettings({ ...settings, [opt.key]: !settings[opt.key] })
                    }
                    className="accent-[var(--accent)] rounded"
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Session & Security</h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
                <div>
                  <span className="block text-xs font-medium text-[var(--text-primary)]">
                    Inactivity Timeout
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)]">
                    Active transfers never interrupt
                  </span>
                </div>
                <select
                  value={settings.inactivityTimeoutMinutes}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      inactivityTimeoutMinutes: Number(e.target.value),
                    })
                  }
                  className="rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value={5}>5 min</option>
                  <option value={10}>10 min</option>
                  <option value={15}>15 min</option>
                </select>
              </div>

              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <span className="block text-xs font-medium text-[var(--text-primary)]">
                    Executable Safety Warnings
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)]">
                    Never auto-run transferred executables
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.warnOnExecutableFiles}
                  onChange={() =>
                    onUpdateSettings({
                      ...settings,
                      warnOnExecutableFiles: !settings.warnOnExecutableFiles,
                    })
                  }
                  className="accent-[var(--accent)] rounded"
                />
              </label>

              <div className="py-3 space-y-1 text-xs">
                <span className="text-[var(--text-secondary)] block">
                  Cryptographic Key Fingerprint
                </span>
                <span className="font-mono tabular-nums text-[var(--accent-text)] break-all">
                  {identity.publicKeyFingerprint}
                </span>
              </div>

              {activeSession && (
                <div className="pt-3 flex items-center justify-between gap-4">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Test session expiry recovery
                  </span>
                  <button
                    type="button"
                    onClick={onTriggerTimeoutTest}
                    className="px-3.5 py-1.5 text-xs font-medium text-amber-500 bg-amber-500/10 hover:bg-amber-500/20 rounded-full whitespace-nowrap"
                  >
                    Simulate Expiry
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Proposed Technology Stack */}
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3 overflow-hidden">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Proposed technology stack
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                    <th className="py-2 pr-4 font-medium">Component</th>
                    <th className="py-2 pl-4 font-medium">Technology</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {TECH_STACK_SPEC.map((row) => (
                    <tr key={row.component}>
                      <td className="py-2.5 pr-4 text-[var(--text-primary)] font-medium">
                        {row.component}
                      </td>
                      <td className="py-2.5 pl-4 font-mono text-[11px] text-[var(--accent-text)]">
                        {row.technology}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Native Destination Mapping */}
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3 overflow-hidden">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Native destination mapping
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                    <th className="py-2 pr-4 font-medium">File type</th>
                    <th className="py-2 pl-4 font-medium">Preferred destination</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {NATIVE_DESTINATION_MAPPING.map((row) => (
                    <tr key={row.fileType}>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[var(--text-primary)]">
                        {row.fileType}
                      </td>
                      <td className="py-2.5 pl-4 text-[var(--accent-text)] font-medium">
                        {row.destination}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Receiving Device Workflow */}
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3 overflow-hidden">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Receiving device sequence
            </h3>
            <ol className="space-y-2 text-xs text-[var(--text-primary)] list-decimal list-inside">
              {RECEIVING_STEPS.map((step) => (
                <li key={step} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </section>

          {/* Critical Operating-System Differences */}
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3 overflow-hidden">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Critical operating-system differences
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                We cannot promise unrestricted access to every directory on every platform.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                    <th className="py-2 pr-4 font-medium">Platform</th>
                    <th className="py-2 pl-4 font-medium">Implementation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {OS_PERMISSION_DIFFERENCES.map((row) => (
                    <tr key={row.platform}>
                      <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)] whitespace-nowrap align-top">
                        {row.platform}
                      </td>
                      <td className="py-2.5 pl-4 text-[var(--text-secondary)] leading-relaxed">
                        {row.implementation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Sub-page 4: Device History */}
      {subPage === 'history' && (
        <div className="space-y-6">
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">Device History</h2>

          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Previously Connected
              </h3>
              <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                {pairedDevices.length}
              </span>
            </div>

            {pairedDevices.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] py-4 text-center">
                No device connection history yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {pairedDevices.map((dev) => {
                  const isConnected = activeSession?.peer.deviceId === dev.deviceId;
                  return (
                    <div
                      key={dev.deviceId}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                          <PlatformIcon platform={dev.platform} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {dev.deviceName}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                            {platformLabel(dev.platform)} · {dev.totalTransfers} transfers ·{' '}
                            {new Date(dev.lastConnectedAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-medium px-3 py-1 rounded-full ${
                          isConnected
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {isConnected ? 'Active' : 'Paired'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Available & Test Devices
              </h3>
              <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                {discoveredPeers.length} live
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {[...discoveredPeers, ...sandboxPeers].map((peer) => {
                const isConnected = activeSession?.peer.deviceId === peer.deviceId;
                return (
                  <div
                    key={peer.deviceId}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                        <PlatformIcon platform={peer.platform} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {peer.deviceName}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {platformLabel(peer.platform)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isConnected}
                      onClick={() => onPairPeer(peer)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                        isConnected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                      }`}
                    >
                      {isConnected ? 'Connected' : 'Connect'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
