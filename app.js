const express = require("express");
const path = require("path");

const app = express();
const port = process.env.PORT || 8888;
const rooms = new Map();

app.use(express.json({ limit: "8mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/status", (_req, res) => {
  res.json({ status: "online", agents: 3, waiting: 1 });
});

app.get("/api/rooms/:room/events", (req, res) => {
  const { room } = req.params;
  const { role, clientId } = req.query;
  if (!/^[\w-]{1,64}$/.test(room) || !["agent", "visitor"].includes(role) || typeof clientId !== "string") {
    return res.status(400).end("Invalid room, role, or client ID");
  }

  const session = getRoom(room);
  if (session.cleanupTimer) clearTimeout(session.cleanupTimer);
  session.cleanupTimer = null;
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  const client = { id: clientId, role, res };
  const previous = session.clients.get(clientId);
  if (previous) previous.res.end();
  session.clients.set(clientId, client);
  writeEvent(res, { type: "ready", peerOnline: [...session.clients.values()].some((peer) => peer.role !== role) });
  for (const peer of session.clients.values()) {
    if (peer !== client && peer.role !== role) writeEvent(peer.res, { type: "peer-joined", role });
  }
  for (const item of session.pending) {
    if (item.to === role) writeEvent(res, item.event);
  }
  session.pending = session.pending.filter((item) => item.to !== role);

  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 20000);
  req.on("close", () => {
    clearInterval(heartbeat);
    if (session.clients.get(clientId) === client) {
      session.clients.delete(clientId);
      for (const peer of session.clients.values()) {
        if (peer.role !== role) writeEvent(peer.res, { type: "peer-left", role });
      }
      if (session.clients.size === 0) {
        session.cleanupTimer = setTimeout(() => {
          if (session.clients.size === 0) rooms.delete(room);
        }, 60 * 60 * 1000);
        session.cleanupTimer.unref();
      }
    }
  });
});

app.post("/api/rooms/:room/events", (req, res) => {
  const { room } = req.params;
  const { clientId, role, event } = req.body || {};
  const allowedTypes = new Set(["offer", "answer", "ice", "call-ended", "chat", "visitor-info"]);
  if (!/^[\w-]{1,64}$/.test(room) || !["agent", "visitor"].includes(role) ||
      typeof clientId !== "string" || !event || !allowedTypes.has(event.type)) {
    return res.status(400).json({ error: "Invalid signaling event" });
  }
  if (event.type === "chat" && event.payload?.kind === "image" &&
      (typeof event.payload.data !== "string" || event.payload.data.length > 6_000_000 ||
       !/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(event.payload.data))) {
    return res.status(400).json({ error: "Image must be a PNG, JPEG, GIF, or WebP under 4.5 MB" });
  }
  if (event.type === "chat" && event.payload?.kind === "text" &&
      (typeof event.payload.text !== "string" || event.payload.text.length > 4000)) {
    return res.status(400).json({ error: "Message is too long or invalid" });
  }
  if (event.type === "visitor-info" &&
      (role !== "visitor" || typeof event.name !== "string" || event.name.trim().length > 40)) {
    return res.status(400).json({ error: "Invalid visitor name" });
  }

  const session = rooms.get(room);
  if (!session || session.clients.get(clientId)?.role !== role) {
    return res.status(409).json({ error: "Signaling connection is not ready" });
  }
  const targetRole = role === "agent" ? "visitor" : "agent";
  const peers = [...session.clients.values()].filter((peer) => peer.role === targetRole);
  if (!peers.length && event.type === "offer") {
    session.pending = [{ to: targetRole, event }];
  }
  for (const peer of peers) writeEvent(peer.res, { ...event, from: role });
  res.status(202).json({ delivered: peers.length > 0 });
});

app.get("/visitor", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "visitor.html"));
});

function getRoom(id) {
  if (!rooms.has(id)) rooms.set(id, { clients: new Map(), pending: [], cleanupTimer: null });
  return rooms.get(id);
}

function writeEvent(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

app.listen(port, () => {
  console.log(`客服站点已启动：http://localhost:${port}`);
});

