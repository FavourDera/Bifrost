import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PublicPeerData {
  deviceId: string;
  deviceName: string;
  platform: 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'web';
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey | null;
  localAddress: string;
  capabilities: string[];
  connectedAt: number;
}

interface PeerRegistration extends PublicPeerData {
  ws: WebSocket;
  lastSeen: number;
}

interface RecentPeerEntry {
  peer: PublicPeerData;
  seenAt: number;
}

interface QueuedPairInboxItem {
  payload: Record<string, unknown>;
  createdAt: number;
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
const RECENT_PEER_TTL_MS = 5 * 60 * 1000; // Keep mobile Safari/backgrounded peers reachable for 5m
const PAIR_QUEUE_TTL_MS = 2 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 30 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 16;

const peers = new Map<string, PeerRegistration>();
const recentPeers = new Map<string, RecentPeerEntry>();
const pendingPairRequests = new Map<string, QueuedPairInboxItem[]>();
const pendingPairResponses = new Map<string, QueuedPairInboxItem[]>();
const sessions = new Map<string, SessionRecord>();
const pairRateLimit = new Map<string, number[]>();

function normalizeFingerprint(fp: string): string {
  return fp.replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function normalizeHostComparable(host: string): string {
  return host
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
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

function serializePublicPeer(peer: PublicPeerData): PublicPeerData {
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

function getAllActiveAndRecentPeers(): PublicPeerData[] {
  const now = Date.now();
  const merged = new Map<string, PublicPeerData>();
  for (const [id, entry] of recentPeers.entries()) {
    if (now - entry.seenAt <= RECENT_PEER_TTL_MS) {
      merged.set(id, serializePublicPeer(entry.peer));
    } else {
      recentPeers.delete(id);
    }
  }
  for (const peer of peers.values()) {
    merged.set(peer.deviceId, serializePublicPeer(peer));
  }
  return Array.from(merged.values());
}

function broadcastPeerList() {
  const list = getAllActiveAndRecentPeers();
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

function queueForPeer(
  queueMap: Map<string, QueuedPairInboxItem[]>,
  targetDeviceId: string,
  payload: Record<string, unknown>
) {
  const now = Date.now();
  const existing = (queueMap.get(targetDeviceId) || []).filter(
    (item) => now - item.createdAt <= PAIR_QUEUE_TTL_MS
  );
  existing.push({ payload, createdAt: now });
  queueMap.set(targetDeviceId, existing);
}

function drainQueuedPayloads(
  queueMap: Map<string, QueuedPairInboxItem[]>,
  deviceId: string
): Record<string, unknown>[] {
  const now = Date.now();
  const items = (queueMap.get(deviceId) || []).filter(
    (item) => now - item.createdAt <= PAIR_QUEUE_TTL_MS
  );
  queueMap.delete(deviceId);
  return items.map((i) => i.payload);
}

function findTargetPeer(
  senderDeviceId: string,
  targetDeviceId?: string,
  targetFingerprint?: string,
  targetLocalAddress?: string
): { peer?: PublicPeerData; isLive?: boolean; mismatchError?: string } {
  const cleanId = (targetDeviceId || '').trim().toLowerCase();
  const normalizedFp = targetFingerprint ? normalizeFingerprint(targetFingerprint) : '';
  const cleanHost = targetLocalAddress ? normalizeHostComparable(targetLocalAddress) : '';

  const candidates = getAllActiveAndRecentPeers().filter(
    (p) => p.deviceId.toLowerCase() !== senderDeviceId.toLowerCase()
  );

  let matched: PublicPeerData | undefined;

  if (cleanId) {
    matched = candidates.find((c) => c.deviceId.toLowerCase() === cleanId);
  }

  if (!matched && normalizedFp) {
    matched = candidates.find((c) => {
      const candidateFp = normalizeFingerprint(c.publicKeyFingerprint);
      return (
        candidateFp === normalizedFp ||
        (normalizedFp.length >= 16 && candidateFp.startsWith(normalizedFp))
      );
    });
  }

  if (!matched && cleanHost && !cleanId && !normalizedFp) {
    // Only fall back to matching solely by local address if no specific ID/fingerprint failed
    matched = candidates.find((c) => normalizeHostComparable(c.localAddress) === cleanHost);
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

  const livePeer = peers.get(matched.deviceId);
  const isLive = Boolean(livePeer && livePeer.ws.readyState === WebSocket.OPEN);
  return { peer: matched, isLive };
}

function deliverPairRequest(
  sender: PublicPeerData,
  params: {
    targetDeviceId?: string;
    targetFingerprint?: string;
    targetLocalAddress?: string;
    challengeNonce?: string;
    signature?: string;
    requestedPermissions?: SessionRecord['permissions'];
    transportMode?: SessionRecord['transportMode'];
  }
): {
  ok: boolean;
  targetDevice?: PublicPeerData;
  queued?: boolean;
  reason?: string;
} {
  if (!checkRateLimit(sender.deviceId)) {
    return {
      ok: false,
      reason: 'Too many pairing requests. Wait a few seconds and try again.',
    };
  }

  const { peer: targetPeer, isLive, mismatchError } = findTargetPeer(
    sender.deviceId,
    params.targetDeviceId,
    params.targetFingerprint,
    params.targetLocalAddress
  );

  if (mismatchError) {
    return { ok: false, reason: mismatchError };
  }

  if (!targetPeer) {
    return {
      ok: false,
      reason:
        'Target device was not found on this host. Ensure BIFROST is open on the other device at the same app URL.',
    };
  }

  const incomingPayload: Record<string, unknown> = {
    type: 'pair:incoming',
    fromDevice: serializePublicPeer(sender),
    challengeNonce: params.challengeNonce || '',
    signature: params.signature || '',
    requestedPermissions: params.requestedPermissions,
    transportMode: params.transportMode || 'wifi-lan',
  };

  if (isLive && sendToPeer(targetPeer.deviceId, incomingPayload)) {
    return { ok: true, targetDevice: targetPeer, queued: false };
  }

  queueForPeer(pendingPairRequests, targetPeer.deviceId, incomingPayload);
  return { ok: true, targetDevice: targetPeer, queued: true };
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
      recentPeers: recentPeers.size,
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

  // HTTP heartbeat & inbox polling fallback (critical for mobile Safari / backgrounded tabs)
  app.post('/api/peers/heartbeat', (req, res) => {
    const body = req.body || {};
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!deviceId) {
      return res.status(400).json({ ok: false, reason: 'deviceId is required' });
    }

    const peerData: PublicPeerData = {
      deviceId,
      deviceName: String(body.deviceName || 'BIFROST Device').slice(0, 64),
      platform: body.platform || 'web',
      publicKeyFingerprint: String(body.publicKeyFingerprint || ''),
      publicKeyJwk: body.publicKeyJwk || null,
      localAddress:
        typeof body.localAddress === 'string' && body.localAddress.trim()
          ? body.localAddress.trim().replace(/\/+$/, '')
          : `http://localhost:${PORT}`,
      capabilities: Array.isArray(body.capabilities) ? body.capabilities : ['chunked-ws'],
      connectedAt: Date.now(),
    };

    recentPeers.set(deviceId, { peer: peerData, seenAt: Date.now() });
    const existingWs = peers.get(deviceId);
    if (existingWs) {
      existingWs.lastSeen = Date.now();
    }

    const inbox = [
      ...drainQueuedPayloads(pendingPairRequests, deviceId),
      ...drainQueuedPayloads(pendingPairResponses, deviceId),
    ];

    return res.json({
      ok: true,
      peers: getAllActiveAndRecentPeers(),
      inbox,
    });
  });

  // HTTP pair request fallback when WebSocket is reconnecting or across browser tabs
  app.post('/api/pair/request', (req, res) => {
    const body = req.body || {};
    const fromDevice = body.fromDevice;
    if (!fromDevice?.deviceId) {
      return res.status(400).json({ ok: false, reason: 'Sender identity is required.' });
    }

    const sender: PublicPeerData = {
      deviceId: String(fromDevice.deviceId),
      deviceName: String(fromDevice.deviceName || 'BIFROST Device').slice(0, 64),
      platform: fromDevice.platform || 'web',
      publicKeyFingerprint: String(fromDevice.publicKeyFingerprint || ''),
      publicKeyJwk: fromDevice.publicKeyJwk || null,
      localAddress: String(fromDevice.localAddress || `http://localhost:${PORT}`),
      capabilities: Array.isArray(fromDevice.capabilities) ? fromDevice.capabilities : ['chunked-ws'],
      connectedAt: Date.now(),
    };

    recentPeers.set(sender.deviceId, { peer: sender, seenAt: Date.now() });

    const result = deliverPairRequest(sender, {
      targetDeviceId: body.targetDeviceId,
      targetFingerprint: body.targetFingerprint,
      targetLocalAddress: body.targetLocalAddress,
      challengeNonce: body.challengeNonce,
      signature: body.signature,
      requestedPermissions: body.requestedPermissions,
      transportMode: body.transportMode,
    });

    if (!result.ok) {
      return res.status(404).json(result);
    }
    return res.json(result);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    let registeredDeviceId: string | null = null;
    const defaultLocalUrls = getLocalNetworkUrls(PORT);
    const fallbackLocal =
      defaultLocalUrls.find((u) => !u.includes('localhost')) ||
      (req.headers.host ? `http://${req.headers.host}` : `http://localhost:${PORT}`);

    const heartbeatTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }, 15000);

    ws.on('message', (raw) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        if (registeredDeviceId) {
          const cur = peers.get(registeredDeviceId);
          if (cur) {
            cur.lastSeen = Date.now();
            recentPeers.set(registeredDeviceId, { peer: serializePublicPeer(cur), seenAt: Date.now() });
          }
        }
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        }
        return;
      }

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

          const reg: PeerRegistration = {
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
          };
          peers.set(deviceId, reg);
          recentPeers.set(deviceId, { peer: serializePublicPeer(reg), seenAt: Date.now() });

          ws.send(
            JSON.stringify({
              type: 'peer:registered',
              deviceId,
              localAddresses: defaultLocalUrls,
              primaryLocalAddress: resolvedLocalAddress,
              serverTime: Date.now(),
            })
          );

          // Deliver any queued pair requests or responses from when this device briefly disconnected
          const queuedIncoming = drainQueuedPayloads(pendingPairRequests, deviceId);
          for (const item of queuedIncoming) {
            ws.send(JSON.stringify(item));
          }
          const queuedResponses = drainQueuedPayloads(pendingPairResponses, deviceId);
          for (const item of queuedResponses) {
            ws.send(JSON.stringify(item));
          }

          broadcastPeerList();
          break;
        }

        case 'pair:request': {
          if (!registeredDeviceId) return;
          const {
            requestId,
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

          const result = deliverPairRequest(sender, {
            targetDeviceId,
            targetFingerprint,
            targetLocalAddress,
            challengeNonce,
            signature,
            requestedPermissions,
            transportMode,
          });

          if (!result.ok) {
            ws.send(
              JSON.stringify({
                type: 'pair:error',
                requestId,
                targetDeviceId,
                reason: result.reason,
              })
            );
            return;
          }

          ws.send(
            JSON.stringify({
              type: 'pair:sent',
              requestId,
              targetDevice: result.targetDevice ? serializePublicPeer(result.targetDevice) : null,
              queued: Boolean(result.queued),
            })
          );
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
              upload: true,
              delete: false,
              modify: false,
            },
            transportMode: transportMode || 'wifi-lan',
            createdAt: Date.now(),
            lastActivityAt: Date.now(),
            activeTransfers: new Set(),
          };
          sessions.set(sessionId, session);

          const responder = peers.get(registeredDeviceId) || recentPeers.get(registeredDeviceId)?.peer;
          const approvedPayload: Record<string, unknown> = {
            type: 'pair:approved',
            sessionId,
            peerDevice: responder ? serializePublicPeer(responder) : null,
            challengeResponse,
            ephemeralPublicKey,
            grantedPermissions: session.permissions,
            transportMode: session.transportMode,
            expiresInMs: INACTIVITY_TIMEOUT_MS,
          };

          if (!sendToPeer(targetDeviceId, approvedPayload)) {
            queueForPeer(pendingPairResponses, targetDeviceId, approvedPayload);
          }
          break;
        }

        case 'pair:reject': {
          if (!registeredDeviceId) return;
          const rejectPayload: Record<string, unknown> = {
            type: 'pair:rejected',
            fromDeviceId: registeredDeviceId,
            reason: msg.reason || 'Connection declined by receiving device.',
          };
          if (!sendToPeer(msg.targetDeviceId, rejectPayload)) {
            queueForPeer(pendingPairResponses, msg.targetDeviceId, rejectPayload);
          }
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
      clearInterval(heartbeatTimer);
      if (registeredDeviceId) {
        const current = peers.get(registeredDeviceId);
        if (current && current.ws === ws) {
          recentPeers.set(registeredDeviceId, {
            peer: serializePublicPeer(current),
            seenAt: Date.now(),
          });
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
