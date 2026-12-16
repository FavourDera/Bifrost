import {
  ArrowLeftRight,
  Laptop,
  QrCode,
  Send,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApprovalModal } from './components/ApprovalModal';
import { DevicesView } from './components/DevicesView';
import { FilePlayerModal } from './components/FilePlayerModal';
import { OnboardingScreen } from './components/OnboardingScreen';
import { QrIdentityModal } from './components/QrIdentityModal';
import { QrScannerModal } from './components/QrScannerModal';
import { SendView } from './components/SendView';
import { TransfersDrawer } from './components/TransfersDrawer';
import { UserView, type AccountSubPage } from './components/UserView';
import { useBifrostEngine } from './core/useBifrostEngine';
import type {
  ColorPalette,
  DevicePermissions,
  FileEntry,
  ThemeMode,
  TransferTask,
} from './core/types';

type NavTab = 'user' | 'send' | 'devices';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('user');
  const [showTransfersDrawer, setShowTransfersDrawer] = useState(false);
  const [accountSubPage, setAccountSubPage] = useState<AccountSubPage>('home');
  const [showQrModal, setShowQrModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [pendingSendFiles, setPendingSendFiles] = useState<FileEntry[]>([]);
  const [playingTransferItem, setPlayingTransferItem] = useState<{
    file: FileEntry;
    task: TransferTask;
  } | null>(null);
  const handledUrlPairRef = useRef(false);

  const engine = useBifrostEngine();

  // Sync Light/Dark theme class and 4-color palette attribute on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', engine.settings.theme === 'dark');
    root.setAttribute('data-palette', engine.settings.palette);
  }, [engine.settings.theme, engine.settings.palette]);

  // Auto-pair when opened via an external camera scanning a BIFROST QR URL (?pid=... or ?pair_id=...)
  useEffect(() => {
    if (handledUrlPairRef.current) return;
    if (!engine.identity || !engine.userProfile) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.get('pid') && !params.get('pair_id') && !params.get('pfp') && !params.get('pair_fp')) {
      return;
    }
    handledUrlPairRef.current = true;
    const currentUrl = window.location.href;
    window.history.replaceState({}, '', window.location.pathname);
    void engine.pairFromQrString(currentUrl).then((res) => {
      if (!res.ok && res.error) {
        engine.setSessionNotice(res.error);
      } else {
        setAccountSubPage('connect');
        setActiveTab('user');
      }
    });
  }, [engine.identity, engine.pairFromQrString, engine.setSessionNotice, engine.userProfile]);

  // Close scanner modal and flush queued files once peer connection is established
  useEffect(() => {
    if (!engine.activeSession) return;
    setShowScannerModal(false);
    if (pendingSendFiles.length === 0) return;
    const filesToSend = pendingSendFiles;
    setPendingSendFiles([]);
    setSelectedFileIds(new Set());
    setShowTransfersDrawer(true);
    void (async () => {
      for (const file of filesToSend) {
        await engine.sendFileToConnectedPeer(file);
      }
    })();
  }, [engine.activeSession, engine.sendFileToConnectedPeer, pendingSendFiles]);

  const handleSelectTheme = (theme: ThemeMode) => {
    let nextPalette = engine.settings.palette;
    if (theme === 'light' && nextPalette === 'black') {
      nextPalette = 'white';
    } else if (theme === 'dark' && nextPalette === 'white') {
      nextPalette = 'black';
    }
    engine.setSettings({
      ...engine.settings,
      theme,
      palette: nextPalette,
    });
  };

  const handleSelectPalette = (palette: ColorPalette) => {
    let nextTheme = engine.settings.theme;
    if (palette === 'white') {
      nextTheme = 'light';
    } else if (palette === 'black') {
      nextTheme = 'dark';
    }
    engine.setSettings({
      ...engine.settings,
      theme: nextTheme,
      palette,
    });
  };

  const activeTransfersCount = engine.transfers.filter(
    (t) =>
      t.status === 'transferring' ||
      t.status === 'queued' ||
      t.status === 'verifying' ||
      t.status === 'awaiting-conflict'
  ).length;

  const isConnected = Boolean(engine.activeSession);
  const hasSelectedInSend = activeTab === 'send' && selectedFileIds.size > 0;
  const canOpenTransfers = isConnected || activeTransfersCount > 0;
  const showTransfersDock = canOpenTransfers && !hasSelectedInSend;

  const handleToggleSelectFile = useCallback((id: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSendFiles = useCallback(
    async (files: FileEntry[]) => {
      if (files.length === 0) return;
      if (engine.activeSession) {
        setSelectedFileIds(new Set());
        setShowTransfersDrawer(true);
        for (const file of files) {
          await engine.sendFileToConnectedPeer(file);
        }
      } else {
        setPendingSendFiles(files);
        setShowScannerModal(true);
      }
    },
    [engine.activeSession, engine.sendFileToConnectedPeer]
  );

  const handleRequireConnection = useCallback((files: FileEntry[]) => {
    setPendingSendFiles(files);
    setShowScannerModal(true);
  }, []);

  const handleUpdatePairedPermissions = (
    deviceId: string,
    perms: DevicePermissions
  ) => {
    engine.updatePairedDevicePermissions(deviceId, perms);
  };

  const openConnectInUser = () => {
    setShowTransfersDrawer(false);
    setAccountSubPage('connect');
    setActiveTab('user');
  };

  const handleCenterDockClick = () => {
    // When items are selected on Send, Send button sends the selected items
    if (hasSelectedInSend) {
      const selected = engine.localFiles.filter((f) => selectedFileIds.has(f.id));
      if (selected.length > 0) {
        void handleSendFiles(selected);
        return;
      }
    }

    // When connected or transfer active and nothing is selected to send, pull up the Transfers menu
    if (canOpenTransfers) {
      setShowTransfersDrawer((prev) => !prev);
      return;
    }

    // Not connected yet: on Send tap opens QR scanner; from other tabs navigates to Send
    if (activeTab === 'send') {
      setShowScannerModal(true);
      return;
    }

    setActiveTab('send');
  };

  if (!engine.identity) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center">
        <p className="text-xs text-[var(--text-secondary)]">Initializing BIFROST...</p>
      </div>
    );
  }

  // First-use one-screen profile form
  if (!engine.userProfile) {
    return <OnboardingScreen onComplete={engine.saveUserProfile} />;
  }

  const centerActive = showTransfersDrawer || activeTab === 'send';
  const centerBadgeCount = showTransfersDock
    ? activeTransfersCount
    : hasSelectedInSend
      ? selectedFileIds.size
      : 0;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Minimal Top Bar: Brand + Icon-only QR Button */}
      <header className="sticky top-0 z-30 bg-[var(--bg-canvas)]/85 backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="max-w-[1160px] mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-8">
          <a
            href="#user"
            onClick={(e) => {
              e.preventDefault();
              setAccountSubPage('home');
              setActiveTab('user');
            }}
            className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[var(--accent-text)] shrink-0"
            >
              <path
                d="M3 16C5.5 9.5 10 6 12 6C14 6 18.5 9.5 21 16"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M6.5 16C8.2 12 10.2 10 12 10C13.8 10 15.8 12 17.5 16"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <circle cx="12" cy="17.5" r="1.5" fill="currentColor" />
            </svg>
            <span>BIFROST</span>
          </a>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              aria-label="My QR Identity"
              title="My QR Identity"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--accent-text)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] transition-colors shrink-0"
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content flowing freely past the floating dock with generous scroll clearance */}
      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 sm:px-8 pt-7 sm:pt-9 pb-36 space-y-6">
        {engine.sessionNotice && (
          <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
            <span>{engine.sessionNotice}</span>
            <button
              type="button"
              onClick={() => engine.setSessionNotice(null)}
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'user' && (
          <UserView
            subPage={accountSubPage}
            onChangeSubPage={setAccountSubPage}
            userProfile={engine.userProfile}
            onSaveUserProfile={engine.saveUserProfile}
            identity={engine.identity}
            localHostAddress={engine.localHostAddress}
            hardwareInfo={engine.hardwareInfo}
            qrPayload={engine.permanentQrPayload}
            discoveredPeers={engine.discoveredPeers}
            sandboxPeers={engine.sandboxPeers}
            pairedDevices={engine.pairedDevices}
            activeSession={engine.activeSession}
            secondsUntilTimeout={engine.secondsUntilTimeout}
            settings={engine.settings}
            onUpdateSettings={engine.setSettings}
            onRenameDevice={engine.renameMyDevice}
            onSelectTheme={handleSelectTheme}
            onSelectPalette={handleSelectPalette}
            onSelectTransport={(mode) =>
              engine.setSettings({ ...engine.settings, preferredTransport: mode })
            }
            onPairPeer={engine.initiatePair}
            onPairFromQr={engine.pairFromQrString}
            onPairWithCredentials={engine.pairWithCredentials}
            onDisconnect={() => engine.disconnectSession()}
            onTriggerTimeoutTest={() =>
              engine.disconnectSession(
                'Disconnected after 10 minutes of inactivity. Incomplete transfers remain recoverable.'
              )
            }
            onNavigateSend={() => setActiveTab('send')}
          />
        )}

        {activeTab === 'send' && (
          <SendView
            localFiles={engine.localFiles}
            transferHistory={engine.transferHistory}
            selectedIds={selectedFileIds}
            isConnected={isConnected}
            onToggleSelect={handleToggleSelectFile}
            onClearSelection={() => setSelectedFileIds(new Set())}
            onAddFiles={engine.addLocalFilesFromDisk}
            onSendFiles={handleSendFiles}
            onRequireConnection={handleRequireConnection}
            onDeleteLocalFile={engine.deleteLocalFile}
            onClearHistory={engine.clearTransferHistory}
          />
        )}

        {activeTab === 'devices' && (
          <DevicesView
            identity={engine.identity}
            localHostAddress={engine.localHostAddress}
            qrPayload={engine.permanentQrPayload}
            pairedDevices={engine.pairedDevices}
            onRenameDevice={engine.renameMyDevice}
            onUpdatePairedPermissions={handleUpdatePairedPermissions}
            onShowQrModal={() => setShowQrModal(true)}
            onNavigateConnect={openConnectInUser}
          />
        )}
      </main>

      {/* Bottom Navigation Dock (Always Visible & Usable, Zero Blockade Above Content) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-4 inset-x-0 z-30 flex justify-center px-4 pointer-events-none"
      >
        <div className="pointer-events-auto flex items-center gap-3 sm:gap-5 px-4 py-2.5 rounded-full bg-[var(--bg-dock)] backdrop-blur-xl border border-[var(--border-subtle)] shadow-2xl">
          {/* Left: User Account Icon */}
          <button
            type="button"
            onClick={() => {
              setShowTransfersDrawer(false);
              setAccountSubPage('home');
              setActiveTab('user');
            }}
            aria-label="Account"
            title="Account"
            aria-current={activeTab === 'user' && !showTransfersDrawer ? 'page' : undefined}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-full transition-transform active:scale-95 shrink-0"
          >
            <span
              className={`relative flex items-center justify-center w-12 h-9 rounded-full transition-colors duration-150 ${
                activeTab === 'user' && !showTransfersDrawer
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <User
                className="w-[18px] h-[18px]"
                strokeWidth={activeTab === 'user' && !showTransfersDrawer ? 2.2 : 1.75}
              />
            </span>
          </button>

          {/* Center: Send <-> Transfers (shows Send when items selected in Send; otherwise Transfers when connected) */}
          <button
            type="button"
            onClick={handleCenterDockClick}
            aria-label={
              showTransfersDock
                ? 'Transfers'
                : hasSelectedInSend
                  ? `Send ${selectedFileIds.size} selected`
                  : 'Send'
            }
            title={
              showTransfersDock
                ? 'Transfers'
                : hasSelectedInSend
                  ? `Send ${selectedFileIds.size} selected`
                  : 'Send'
            }
            aria-current={centerActive ? 'page' : undefined}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-full transition-transform active:scale-95 shrink-0"
          >
            <span
              className={`relative flex items-center justify-center w-12 h-9 rounded-full transition-colors duration-200 ${
                centerActive
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                {showTransfersDock ? (
                  <motion.span
                    key="transfers-icon"
                    initial={{ opacity: 0, scale: 0.72, rotate: -25 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.72, rotate: 25 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-center justify-center"
                  >
                    <ArrowLeftRight className="w-[18px] h-[18px]" strokeWidth={2.2} />
                  </motion.span>
                ) : (
                  <motion.span
                    key="send-icon"
                    initial={{ opacity: 0, scale: 0.72, rotate: 25 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.72, rotate: -25 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-center justify-center"
                  >
                    <Send
                      className="w-[18px] h-[18px]"
                      strokeWidth={centerActive || hasSelectedInSend ? 2.2 : 1.75}
                    />
                  </motion.span>
                )}
              </AnimatePresence>

              {centerBadgeCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[10px] font-mono tabular-nums text-[var(--accent-text)] flex items-center justify-center">
                  {centerBadgeCount}
                </span>
              )}
            </span>
          </button>

          {/* Right: Devices Icon */}
          <button
            type="button"
            onClick={() => {
              setShowTransfersDrawer(false);
              setActiveTab('devices');
            }}
            aria-label="Devices"
            title="Devices"
            aria-current={activeTab === 'devices' && !showTransfersDrawer ? 'page' : undefined}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-full transition-transform active:scale-95 shrink-0"
          >
            <span
              className={`relative flex items-center justify-center w-12 h-9 rounded-full transition-colors duration-150 ${
                activeTab === 'devices' && !showTransfersDrawer
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Laptop
                className="w-[18px] h-[18px]"
                strokeWidth={activeTab === 'devices' && !showTransfersDrawer ? 2.2 : 1.75}
              />
            </span>
          </button>
        </div>
      </nav>

      {/* Draggable Top-to-Bottom Transfers Menu */}
      <AnimatePresence>
        {showTransfersDrawer && (
          <TransfersDrawer
            transfers={engine.transfers}
            localFiles={engine.localFiles}
            onPlayFile={(file, task) => setPlayingTransferItem({ file, task })}
            onPause={engine.pauseTransfer}
            onResume={engine.resumeTransfer}
            onCancel={engine.cancelTransfer}
            onResolveConflict={engine.finalizeInboundTransfer}
            onClearHistory={engine.clearCompletedTransfers}
            onNavigateSend={() => {
              setShowTransfersDrawer(false);
              setActiveTab('send');
            }}
            onClose={() => setShowTransfersDrawer(false)}
          />
        )}
      </AnimatePresence>

      {/* Full-Screen Player for Tapped Transfer Items */}
      {playingTransferItem && (
        <FilePlayerModal
          file={playingTransferItem.file}
          subtitleExtra={
            playingTransferItem.task.direction === 'receive'
              ? `Received from ${playingTransferItem.task.peerDeviceName}`
              : `Sent to ${playingTransferItem.task.peerDeviceName}`
          }
          onSend={() => {
            const target = playingTransferItem.file;
            setPlayingTransferItem(null);
            void handleSendFiles([target]);
          }}
          onClose={() => setPlayingTransferItem(null)}
        />
      )}

      {/* Explicit Connection Approval Modal */}
      {engine.incomingPair && (
        <ApprovalModal
          request={engine.incomingPair}
          onApprove={engine.approveIncomingPair}
          onReject={engine.rejectIncomingPair}
        />
      )}

      {/* In-App Camera QR & Credentials Modal */}
      {showScannerModal && (
        <QrScannerModal
          sandboxPeers={engine.sandboxPeers}
          discoveredPeers={engine.discoveredPeers}
          onPairFromQr={engine.pairFromQrString}
          onPairWithCredentials={engine.pairWithCredentials}
          onPairPeer={engine.initiatePair}
          onClose={(paired) => {
            setShowScannerModal(false);
            if (!paired && !engine.activeSession) {
              setPendingSendFiles([]);
            }
          }}
        />
      )}

      {/* Permanent QR Identity Modal */}
      {showQrModal && (
        <QrIdentityModal
          identity={engine.identity}
          localHostAddress={engine.localHostAddress}
          qrPayload={engine.permanentQrPayload}
          onClose={() => setShowQrModal(false)}
        />
      )}
    </div>
  );
}
