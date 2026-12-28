const visitors = [
  { id: 1, name: "林小夏", avatar: "林", preview: "想了解一下企业版的价格", time: "刚刚", open: true },
  { id: 2, name: "王浩", avatar: "王", preview: "我的工单状态更新了吗？", time: "3分钟前", open: true },
  { id: 3, name: "陈美", avatar: "陈", preview: "好的，谢谢你的帮助！", time: "12分钟前", open: true },
  { id: 4, name: "张明", avatar: "张", preview: "已收到，需要再确认一下", time: "昨天", open: false }
];

const messages = [
  { from: "visitor", text: "你好，我想了解一下企业版有什么功能？", time: "10:28" },
  { from: "agent", text: "您好！企业版包含高级权限管理、团队协作、数据报表和专属客服支持。您主要希望解决什么场景呢？", time: "10:29" },
  { from: "visitor", text: "我们团队有 20 人，希望能统一管理客户和内部沟通。", time: "10:31" },
  { from: "agent", text: "明白了。企业版支持最多 50 人的团队成员，并可以按部门、角色灵活配置权限。我可以帮您安排一次 15 分钟的产品演示。", time: "10:32" }
];

let activeVisitor = visitors[0];
let peerOnline = false;
let toastTimer;
const roomParams = new URLSearchParams(location.search);
const room = roomParams.get("room") || crypto.randomUUID();
if (!roomParams.has("room")) {
  roomParams.set("room", room);
  history.replaceState(null, "", `${location.pathname}?${roomParams}`);
}

function currentFilter() {
  return document.querySelector(".conversation-tabs button.active").dataset.filter;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function setPeerStatus(online) {
  peerOnline = online;
  const status = document.getElementById("connection-status");
  status.textContent = online ? "访客已连接" : "等待访客加入";
  status.classList.toggle("connected", online);
}

function renderConversations(filter = "open", query = "") {
  const list = document.getElementById("conversation-list");
  const filtered = visitors.filter((visitor) => {
    const matchesFilter = filter === "closed" ? !visitor.open : visitor.open;
    return matchesFilter && visitor.name.includes(query);
  });

  list.innerHTML = filtered.map((visitor) => `
    <button class="conversation ${visitor.id === activeVisitor.id ? "active" : ""}" data-id="${visitor.id}">
      <span class="conversation-avatar">${escapeHtml(visitor.avatar)}</span>
      <span>
        <strong class="conversation-name">${escapeHtml(visitor.name)}</strong>
        <small class="conversation-preview">${escapeHtml(visitor.preview)}</small>
      </span>
      <time class="conversation-time">${escapeHtml(visitor.time)}</time>
    </button>
  `).join("");
}

function renderMessages() {
  const list = document.getElementById("message-list");
  list.replaceChildren();
  for (const message of messages) {
    const item = document.createElement("div");
    item.className = `message ${message.from === "agent" ? "agent" : ""}`;
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = message.from === "agent" ? "YL" : activeVisitor.avatar;
    const wrap = document.createElement("div");
    wrap.className = "message-wrap";
    const meta = document.createElement("span");
    meta.className = "message-meta";
    meta.textContent = message.time;
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (message.kind === "image" && /^data:image\/(?:png|jpeg|gif|webp);base64,/.test(message.data)) {
      const image = document.createElement("img");
      image.src = message.data;
      image.alt = message.filename || "访客发送的图片";
      image.className = "chat-image";
      bubble.append(image);
    } else {
      bubble.textContent = message.text;
    }
    wrap.append(meta, bubble);
    item.append(avatar, wrap);
    list.append(item);
  }
  list.scrollTop = list.scrollHeight;
}

function escapeHtml(text) {
  const element = document.createElement("span");
  element.textContent = text;
  return element.innerHTML;
}

function selectVisitor(id) {
  const visitor = visitors.find((item) => item.id === id);
  if (!visitor) return;
  activeVisitor = visitor;
  document.getElementById("active-name").textContent = visitor.name;
  document.getElementById("detail-name").textContent = visitor.name;
  document.getElementById("active-avatar").textContent = visitor.avatar;
  closeMobileInbox();
  renderConversations(currentFilter(), document.getElementById("visitor-search").value);
  renderMessages();
}

function closeMobileInbox() {
  document.getElementById("inbox-panel").classList.remove("mobile-open");
  document.getElementById("mobile-overlay").hidden = true;
  document.getElementById("mobile-inbox-button").setAttribute("aria-expanded", "false");
}

async function sendTextMessage() {
  const input = document.getElementById("message-input");
  const text = input.value.trim();
  if (!text) return;
  try {
    const result = await connection.send({ type: "chat", payload: { kind: "text", text } });
    if (!result.delivered) return showToast("访客还未加入，请先复制邀请链接");
    messages.push({ from: "agent", text, time: getTime() });
    input.value = "";
    activeVisitor.preview = text;
    renderMessages();
    renderConversations(currentFilter(), document.getElementById("visitor-search").value);
  } catch (error) {
    showToast(error.message);
  }
}

function getTime() {
  return new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

async function sendImage(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 4 * 1024 * 1024) {
    showToast("请选择 PNG、JPEG、GIF 或 WebP 格式且小于 4 MB 的图片");
    return;
  }
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
  try {
    const result = await connection.send({ type: "chat", payload: { kind: "image", data, filename: file.name } });
    if (!result.delivered) return showToast("访客还未加入，请先复制邀请链接");
    messages.push({ from: "agent", kind: "image", data, filename: file.name, time: getTime() });
    renderMessages();
  } catch (error) {
    showToast(error.message);
  }
}

function setCallState(state, mode) {
  const panel = document.getElementById("call-panel");
  panel.hidden = state === "ended";
  if (state === "ended") {
    panel.classList.remove("audio-only");
    document.getElementById("call-title").textContent = "通话已结束";
    document.getElementById("remote-video").srcObject = null;
    document.getElementById("local-video").srcObject = null;
    document.getElementById("local-video").hidden = false;
    setTimeout(() => { if (!call.pc) panel.hidden = true; }, 800);
    return;
  }
  panel.classList.toggle("audio-only", mode === "audio");
  document.getElementById("call-title").textContent =
    state === "calling" ? `正在呼叫${mode === "video" ? " · 视频" : " · 语音"}` : `通话中${mode === "video" ? " · 视频" : " · 语音"}`;
  document.getElementById("call-placeholder").hidden = state === "connected" && mode !== "audio";
  document.getElementById("call-placeholder").textContent =
    state === "calling" ? "等待访客接听…" : mode === "audio" ? "语音通话中" : "已连接";
  document.getElementById("local-video").hidden = mode === "audio";
  document.getElementById("camera-button").hidden = mode !== "video";
}

const connection = new SupportRealtime.RoomConnection(room, "agent", {
  onReady: ({ peerOnline: online }) => setPeerStatus(online),
  onStatus: (status) => { if (status === "reconnecting") setPeerStatus(false); },
  onSignal: (event) => {
    if (event.type === "peer-joined") setPeerStatus(true);
    else if (event.type === "peer-left") setPeerStatus(false);
    else if (event.type === "visitor-info" && typeof event.name === "string") {
      activeVisitor.name = event.name;
      activeVisitor.avatar = [...event.name][0] || "访";
      document.getElementById("active-name").textContent = event.name;
      document.getElementById("detail-name").textContent = event.name;
      document.getElementById("active-avatar").textContent = activeVisitor.avatar;
      renderConversations(currentFilter(), document.getElementById("visitor-search").value);
      renderMessages();
    }
    else call.handle(event).catch((error) => showToast(error.message));
  },
  onChat: (event) => {
    const payload = event.payload || {};
    if (payload.kind === "text" && typeof payload.text === "string") {
      messages.push({ from: "visitor", text: payload.text, time: getTime() });
      activeVisitor.preview = payload.text;
    } else if (payload.kind === "image" && typeof payload.data === "string" &&
      /^data:image\/(?:png|jpeg|gif|webp);base64,/.test(payload.data)) {
      messages.push({ from: "visitor", kind: "image", data: payload.data, filename: payload.filename, time: getTime() });
      activeVisitor.preview = "发送了一张图片";
    } else return;
    renderMessages();
    renderConversations(currentFilter(), document.getElementById("visitor-search").value);
  },
  onError: (error) => showToast(error.message)
});

const call = new SupportRealtime.CallSession(connection, {
  onState: setCallState,
  onLocalStream: (stream) => { document.getElementById("local-video").srcObject = stream; },
  onRemoteStream: (stream) => { document.getElementById("remote-video").srcObject = stream; },
  onIncoming: async (mode) => {
    document.getElementById("incoming-call-message").textContent =
      `${activeVisitor.name}邀请您进行${mode === "video" ? "视频" : "语音"}通话，是否接听？`;
    document.getElementById("incoming-call-dialog").showModal();
  },
  onError: (error) => showToast(error.message)
});

async function startCall(mode) {
  if (!peerOnline) return showToast("访客尚未加入，请先发送邀请链接");
  try {
    await call.start(mode);
  } catch (error) {
    showToast(`无法开始通话：${error.message}`);
  }
}

document.getElementById("conversation-list").addEventListener("click", (event) => {
  const item = event.target.closest(".conversation");
  if (item) selectVisitor(Number(item.dataset.id));
});

document.getElementById("mobile-inbox-button").addEventListener("click", () => {
  const panel = document.getElementById("inbox-panel");
  const open = !panel.classList.contains("mobile-open");
  panel.classList.toggle("mobile-open", open);
  document.getElementById("mobile-overlay").hidden = !open;
  document.getElementById("mobile-inbox-button").setAttribute("aria-expanded", String(open));
});
document.getElementById("mobile-overlay").addEventListener("click", closeMobileInbox);

document.querySelectorAll(".conversation-tabs button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".conversation-tabs button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    renderConversations(button.dataset.filter, document.getElementById("visitor-search").value);
  });
});

document.getElementById("visitor-search").addEventListener("input", (event) => {
  renderConversations(currentFilter(), event.target.value);
});

document.getElementById("send-button").addEventListener("click", sendTextMessage);
document.getElementById("message-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendTextMessage();
  }
});
document.getElementById("image-button").addEventListener("click", () => document.getElementById("image-input").click());
document.getElementById("image-input").addEventListener("change", async (event) => {
  try { await sendImage(event.target.files[0]); } catch (error) { showToast(error.message); }
  event.target.value = "";
});
document.getElementById("audio-call-button").addEventListener("click", () => startCall("audio"));
document.getElementById("video-call-button").addEventListener("click", () => startCall("video"));
document.getElementById("invite-button").addEventListener("click", () => {
  document.getElementById("invite-link").value = `${location.origin}/visitor?room=${encodeURIComponent(room)}`;
  document.getElementById("invite-dialog").showModal();
});
document.getElementById("copy-invite").addEventListener("click", async (event) => {
  event.preventDefault();
  try {
    await navigator.clipboard.writeText(document.getElementById("invite-link").value);
    showToast("邀请链接已复制");
  } catch {
    document.getElementById("invite-link").select();
    showToast("请手动复制邀请链接");
  }
});
document.getElementById("hangup-button").addEventListener("click", () => call.finish());
document.getElementById("call-close").addEventListener("click", () => document.getElementById("call-panel").hidden = true);
document.getElementById("mute-button").addEventListener("click", (event) => {
  const enabled = call.toggleAudio();
  event.currentTarget.textContent = enabled ? "静音" : "取消静音";
});
document.getElementById("camera-button").addEventListener("click", (event) => {
  const enabled = call.toggleVideo();
  event.currentTarget.textContent = enabled ? "关闭摄像头" : "开启摄像头";
});
document.getElementById("decline-call-button").addEventListener("click", () => {
  document.getElementById("incoming-call-dialog").close();
  connection.send({ type: "call-ended" }).catch((error) => showToast(error.message));
});
document.getElementById("accept-call-button").addEventListener("click", async () => {
  document.getElementById("incoming-call-dialog").close();
  try { await call.acceptPending(); } catch (error) { showToast(error.message); }
});

renderConversations();
renderMessages();
