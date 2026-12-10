import { Check, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import type {
  BifrostSettings,
  ColorPalette,
  NativeDestinationFolder,
  ThemeMode,
  UserProfile,
} from '../core/types';

interface SettingsViewProps {
  userProfile: UserProfile;
  deviceName: string;
  settings: BifrostSettings;
  onSaveProfile: (profile: UserProfile) => void;
  onRenameDevice: (name: string) => void;
  onUpdateSettings: (next: BifrostSettings) => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onSelectPalette: (palette: ColorPalette) => void;
}

const FOLDER_RULES: {
  folder: NativeDestinationFolder;
  extensions: string;
}[] = [
  { folder: 'Documents', extensions: 'PDF, DOCX, TXT' },
  { folder: 'Pictures', extensions: 'JPG, PNG, HEIC' },
  { folder: 'Videos', extensions: 'MP4, MOV, MKV' },
  { folder: 'Music', extensions: 'MP3, WAV, FLAC' },
  { folder: 'Downloads', extensions: 'ZIP, RAR, 7Z, APK, EXE, MSI, Other files' },
];

const PALETTE_OPTIONS: {
  id: ColorPalette;
  label: string;
  swatchClass: string;
  note: string;
}[] = [
  { id: 'red', label: 'Red', swatchClass: 'bg-red-600', note: 'Red accent' },
  { id: 'green', label: 'Green', swatchClass: 'bg-green-600', note: 'Green accent' },
  { id: 'white', label: 'White', swatchClass: 'bg-white border border-slate-300', note: 'Light mode' },
  { id: 'black', label: 'Black', swatchClass: 'bg-neutral-950 border border-white/25', note: 'Dark mode' },
];

export function SettingsView({
  userProfile,
  deviceName,
  settings,
  onSaveProfile,
  onRenameDevice,
  onUpdateSettings,
  onSelectTheme,
  onSelectPalette,
}: SettingsViewProps) {
  const [name, setName] = useState(userProfile.name);
  const [email, setEmail] = useState(userProfile.email);
  const [devName, setDevName] = useState(deviceName);
  const [savedNotice, setSavedNotice] = useState(false);

  const toggleFolderPerm = (
    folder: NativeDestinationFolder,
    kind: 'browse' | 'write'
  ) => {
    onUpdateSettings({
      ...settings,
      folderPermissions: {
        ...settings.folderPermissions,
        [folder]: {
          ...settings.folderPermissions[folder],
          [kind]: !settings.folderPermissions[folder][kind],
        },
      },
    });
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && email.trim()) {
      onSaveProfile({
        ...userProfile,
        name: name.trim(),
        email: email.trim(),
      });
    }
    if (devName.trim()) {
      onRenameDevice(devName.trim());
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-[var(--text-primary)]">Settings</h2>

      {/* Profile & Device Identity */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Profile & Device Name
          </h3>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors"
          >
            {savedNotice && <Check className="w-3.5 h-3.5" />}
            {savedNotice ? 'Saved' : 'Save'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-[var(--text-secondary)]">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-[var(--text-secondary)]">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-[var(--text-secondary)]">Device Name</label>
            <input
              type="text"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
              className="w-full rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </form>

      {/* Appearance: Light / Dark Theme + 4 Color Palettes */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Appearance & Color Palettes
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Choose Light or Dark theme and pick Red, Green, White, or Black palette.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => onSelectTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
                settings.theme === 'light'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onSelectTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
                settings.theme === 'dark'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {PALETTE_OPTIONS.map((p) => {
            const active = settings.palette === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPalette(p.id)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-3 border text-left transition-colors ${
                  active
                    ? 'bg-[var(--bg-canvas)] border-[var(--accent)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className={`w-5 h-5 rounded-full shrink-0 ${p.swatchClass}`} />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[var(--text-primary)]">
                    {p.label}
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)]">{p.note}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Folder Permissions */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Native Folder Permissions
          </h3>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Writes directly to OS folders without creating a mandatory transfer directory.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                <th className="py-2 pr-4">Folder</th>
                <th className="py-2 px-4">Types</th>
                <th className="py-2 px-4 text-center">Browse</th>
                <th className="py-2 pl-4 text-center">Write</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {FOLDER_RULES.map((rule) => {
                const cfg = settings.folderPermissions[rule.folder];
                return (
                  <tr key={rule.folder}>
                    <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                      {rule.folder}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[var(--text-secondary)]">
                      {rule.extensions}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.browse}
                        onChange={() => toggleFolderPerm(rule.folder, 'browse')}
                        aria-label={`Allow browse in ${rule.folder}`}
                        className="accent-[var(--accent)] rounded"
                      />
                    </td>
                    <td className="py-2.5 pl-4 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.write}
                        onChange={() => toggleFolderPerm(rule.folder, 'write')}
                        aria-label={`Allow write in ${rule.folder}`}
                        className="accent-[var(--accent)] rounded"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
