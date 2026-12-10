import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PeerRegistration {
  deviceId: string;
  deviceName: string;
  platform: 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'web';
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey | null;
  localAddress: string;
  capabilities: string[];
  ws: WebSocket;
  connectedAt: number;
  lastSeen: number;
}

interface SessionRecord {
  sessionId: string;
  initiatorId: string;
  responderId: string;
  permissions: {
    view: boolean;
    browse: boolean;
    download: boolean;
    upload: boolean;
    delete: boolean;
    modify: boolean;
  };
  transportMode: 'wifi-direct' | 'wifi-lan' | 'hotspot' | 'relay';
  createdAt: number;
  lastActivityAt: number;
  activeTransfers: Set<string>;
}

const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_WINDOW_MS = 30 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;

const peers = new Map<string, PeerRegistration>();
const sessions = new Map<string, SessionRecord>();
const pairRateLimit = new Map<string, number[]>();

function normalizeFingerprint(fp: string): string {
  return fp.replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function getLocalNetworkUrls(port: number): string[] {
  const urls: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  urls.push(`http://localhost:${port}`);
  return Array.from(new Set(urls));
}

function serializePublicPeer(peer: PeerRegistration) {
  return {
    deviceId: peer.deviceId,
    deviceName: peer.deviceName,
    platform: peer.platform,
    publicKeyFingerprint: peer.publicKeyFingerprint,
    publicKeyJwk: peer.publicKeyJwk,
    localAddress: peer.localAddress,
    capabilities: peer.capabilities,
    connectedAt: peer.connectedAt,
  };
}

function broadcastPeerList() {
  const list = Array.from(peers.values()).map(serializePublicPeer);
  const payload = JSON.stringify({ type: 'peers:list', peers: list });
  for (const peer of peers.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(payload);
    }
  }
}

function sendToPeer(deviceId: string, message: Record<string, unknown>) {
  const target = peers.get(deviceId);
  if (!target || target.ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  target.ws.send(JSON.stringify(message));
  return true;
}

function findTargetPeer(
  targetDeviceId?: string,
  targetFingerprint?: string,
  targetLocalAddress?: string
): { peer?: PeerRegistration; mismatchError?: string } {
  const normalizedFp = targetFingerprint ? normalizeFingerprint(targetFingerprint) : '';
  const cleanHost = targetLocalAddress ? targetLocalAddress.trim().replace(/\/+$/, '').toLowerCase() : '';

  let matched: PeerRegistration | undefined;

  if (targetDeviceId && peers.has(targetDeviceId)) {
    matched = peers.get(targetDeviceId);
  } else if (normalizedFp) {
    for (const candidate of peers.values()) {
      if (normalizeFingerprint(candidate.publicKeyFingerprint) === normalizedFp) {
        matched = candidate;
        break;
      }
    }
  } else if (cleanHost) {
    for (const candidate of peers.values()) {
      if (candidate.localAddress.toLowerCase() === cleanHost) {
        matched = candidate;
        break;
      }
    }
  }

  if (!matched) {
    return {};
  }

  if (
    normalizedFp &&
    matched.publicKeyFingerprint &&
    normalizeFingerprint(matched.publicKeyFingerprint) !== normalizedFp
  ) {
    return { mismatchError: 'Key fingerprint does not match the target device.' };
  }

  return { peer: matched };
}

function touchSession(sessionId: string) {
  const session = sessions.get(sessionId);
  if (session) {
    session.lastActivityAt = Date.now();
  }
}

function checkRateLimit(deviceId: string): boolean {
  const now = Date.now();
  const history = (pairRateLimit.get(deviceId) || []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (history.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    pairRateLimit.set(deviceId, history);
    return false;
  }
  history.push(now);
  pairRateLimit.set(deviceId, history);
  return true;
}

async function startServer() {
  const PORT = 3000;
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      activePeers: peers.size,
      activeSessions: sessions.size,
    });
  });

  app.get('/api/network-info', (req, res) => {
    const localAddresses = getLocalNetworkUrls(PORT);
    const forwardedProto = req.headers['x-forwarded-proto'];
    const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0] : req.protocol;
    const hostHeader = req.headers.host;
    const requestOrigin = hostHeader ? `${proto}://${hostHeader}` : localAddresses[0];

    const lanAddress =
      localAddresses.find((addr) => !addr.includes('localhost') && !addr.includes('127.0.0.1')) ||
      localAddresses[0];

    res.json({
      localAddresses,
      primaryLocalAddress: lanAddress,
      requestOrigin,
      port: PORT,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    let registeredDeviceId: string | null = null;
    const defaultLocalUrls = getLocalNetworkUrls(PORT);
    const fallbackLocal =
      defaultLocalUrls.find((u) => !u.includes('localhost')) ||
      (req.headers.host ? `http://${req.headers.host}` : `http://localhost:${PORT}`);

    ws.on('message', (raw) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'peer:register': {
          const {
            deviceId,
            deviceName,
            platform,
            publicKeyFingerprint,
            publicKeyJwk,
            localAddress,
            capabilities,
          } = msg;
          if (!deviceId || typeof deviceId !== 'string') return;

          registeredDeviceId = deviceId;
          const resolvedLocalAddress =
            typeof localAddress === 'string' && localAddress.trim()
              ? localAddress.trim().replace(/\/+$/, '')
              : fallbackLocal;

          peers.set(deviceId, {
            deviceId,
            deviceName: String(deviceName || 'BIFROST Device').slice(0, 64),
            platform: platform || 'web',
            publicKeyFingerprint: String(publicKeyFingerprint || ''),
            publicKeyJwk: publicKeyJwk || null,
            localAddress: resolvedLocalAddress,
            capabilities: Array.isArray(capabilities) ? capabilities : ['chunked-ws', 'webrtc'],
            ws,
            connectedAt: Date.now(),
            lastSeen: Date.now(),
          });

          ws.send(
            JSON.stringify({
              type: 'peer:registered',
              deviceId,
              localAddresses: defaultLocalUrls,
              primaryLocalAddress: resolvedLocalAddress,
              serverTime: Date.now(),
            })
          );
          broadcastPeerList();
          break;
        }

        case 'pair:request': {
          if (!registeredDeviceId) return;
          if (!checkRateLimit(registeredDeviceId)) {
            ws.send(
              JSON.stringify({
                type: 'pair:error',
                reason: 'Rate limit exceeded. Wait 30 seconds before retrying.',
              })
            );
            return;
          }
          const {
            targetDeviceId,
            targetFingerprint,
            targetLocalAddress,
            challengeNonce,
            signature,
            requestedPermissions,
            transportMode,
          } = msg;
          const sender = peers.get(registeredDeviceId);
          if (!sender) return;

          const { peer: targetPeer, mismatchError } = findTargetPeer(
            targetDeviceId,
            targetFingerprint,
            targetLocalAddress
          );

          if (mismatchError) {
            ws.send(
              JSON.stringify({
                type: 'pair:error',
                targetDeviceId,
                reason: mismatchError,
              })
            );
            return;
          }

          if (!targetPeer || targetPeer.deviceId === registeredDeviceId) {
            ws.send(
              JSON.stringify({
                type: 'pair:error',
                targetDeviceId,
                reason: 'Target device is not currently online at this host address.',
              })
            );
            return;
          }

          const delivered = sendToPeer(targetPeer.deviceId, {
            type: 'pair:incoming',
            fromDevice: serializePublicPeer(sender),
            challengeNonce,
            signature,
            requestedPermissions,
            transportMode: transportMode || 'wifi-lan',
          });

          if (!delivered) {
            ws.send(
              JSON.stringify({
                type: 'pair:error',
                targetDeviceId: targetPeer.deviceId,
                reason: 'Target device is not reachable on this signaling bridge.',
              })
            );
          }
          break;
        }

        case 'pair:approve': {
          if (!registeredDeviceId) return;
          const {
            targetDeviceId,
            sessionId,
            challengeResponse,
            ephemeralPublicKey,
            grantedPermissions,
            transportMode,
          } = msg;

          const session: SessionRecord = {
            sessionId,
            initiatorId: targetDeviceId,
            responderId: registeredDeviceId,
            permissions: grantedPermissions || {
              view: true,
              browse: true,
              download: true,
              upload: false,
              delete: false,
              modify: false,
            },
            transportMode: transportMode || 'wifi-lan',
            createdAt: Date.now(),
            lastActivityAt: Date.now(),
            activeTransfers: new Set(),
          };
          sessions.set(sessionId, session);

          const responder = peers.get(registeredDeviceId);
          sendToPeer(targetDeviceId, {
            type: 'pair:approved',
            sessionId,
            peerDevice: responder ? serializePublicPeer(responder) : null,
            challengeResponse,
            ephemeralPublicKey,
            grantedPermissions: session.permissions,
            transportMode: session.transportMode,
            expiresInMs: INACTIVITY_TIMEOUT_MS,
          });
          break;
        }

        case 'pair:reject': {
          if (!registeredDeviceId) return;
          sendToPeer(msg.targetDeviceId, {
            type: 'pair:rejected',
            fromDeviceId: registeredDeviceId,
            reason: msg.reason || 'Connection declined by receiving device.',
          });
          break;
        }

        case 'session:activity': {
          if (msg.sessionId) {
            touchSession(msg.sessionId);
          }
          break;
        }

        case 'session:permissions-update': {
          if (!registeredDeviceId || !msg.sessionId) return;
          const session = sessions.get(msg.sessionId);
          if (!session) return;
          session.permissions = msg.permissions;
          touchSession(msg.sessionId);
          const otherId =
            session.initiatorId === registeredDeviceId ? session.responderId : session.initiatorId;
          sendToPeer(otherId, {
            type: 'session:permissions-updated',
            sessionId: msg.sessionId,
            permissions: session.permissions,
          });
          break;
        }

        case 'session:disconnect': {
          if (!registeredDeviceId || !msg.sessionId) return;
          const session = sessions.get(msg.sessionId);
          if (!session) return;
          const otherId =
            session.initiatorId === registeredDeviceId ? session.responderId : session.initiatorId;
          sessions.delete(msg.sessionId);
          sendToPeer(otherId, {
            type: 'session:closed',
            sessionId: msg.sessionId,
            reason: msg.reason || 'Session terminated by peer.',
          });
          break;
        }

        case 'rtc:offer':
        case 'rtc:answer':
        case 'rtc:ice':
        case 'browse:request':
        case 'browse:response':
        case 'transfer:offer':
        case 'transfer:accept':
        case 'transfer:conflict-choice':
        case 'transfer:chunk':
        case 'transfer:ack':
        case 'transfer:pause':
        case 'transfer:resume':
        case 'transfer:cancel':
        case 'transfer:complete': {
          if (!registeredDeviceId || !msg.targetDeviceId) return;
          if (msg.sessionId) {
            const session = sessions.get(msg.sessionId);
            if (!session) {
              ws.send(
                JSON.stringify({
                  type: 'session:expired',
                  sessionId: msg.sessionId,
                  reason: 'Session is no longer active.',
                })
              );
              return;
            }
            if (msg.type === 'transfer:chunk' || msg.type === 'transfer:offer') {
              if (msg.transferId) {
                session.activeTransfers.add(msg.transferId);
              }
            } else if (
              msg.type === 'transfer:pause' ||
              msg.type === 'transfer:cancel' ||
              msg.type === 'transfer:complete'
            ) {
              if (msg.transferId) {
                session.activeTransfers.delete(msg.transferId);
              }
              touchSession(msg.sessionId);
            } else {
              touchSession(msg.sessionId);
            }
          }
          sendToPeer(msg.targetDeviceId, {
            ...msg,
            fromDeviceId: registeredDeviceId,
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (registeredDeviceId) {
        const current = peers.get(registeredDeviceId);
        if (current && current.ws === ws) {
          peers.delete(registeredDeviceId);
          broadcastPeerList();
        }
      }
    });
  });

  // 10-minute inactivity session reaper (exempts sessions with active transfers)
  setInterval(() => {
    const now = Date.now();
    for (const [sessionId, session] of sessions.entries()) {
      if (session.activeTransfers.size > 0) {
        continue; // Active transfer never interrupted by inactivity timeout
      }
      if (now - session.lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
        sessions.delete(sessionId);
        const expiredPayload = {
          type: 'session:expired',
          sessionId,
          reason: 'Disconnected after 10 minutes of inactivity. Incomplete transfers remain recoverable.',
        };
        sendToPeer(session.initiatorId, expiredPayload);
        sendToPeer(session.responderId, expiredPayload);
      }
    }
  }, 5000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BIFROST server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
