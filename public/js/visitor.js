const visitorParams = new URLSearchParams(location.search);
const visitorRoom = visitorParams.get("room");
const visitorMessages = document.getElementById("visitor-messages");
let visitorConnection;
let visitorCall;
let joined = false;
let visitorToastTimer;

function visitorToast(message) {
  const toast = document.getElementById("visitor-toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(visitorToastTimer);
  visitorToastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function visitorStatus(text, online = false) {
  const status = document.getElementById("visitor-status");
  status.textContent = text;
  status.classList.toggle("online", online);
}

function appendVisitorMessage({ from, text, data, filename, kind }) {
  const item = document.createElement("div");
  const isVisitor = from === "visitor";
  item.className = `chat-message ${isVisitor ? "visitor-message" : "agent-message"}`;
  const sender = document.createElement("span");
  sender.className = "message-sender";
  sender.textContent = isVisitor ? (document.getElementById("visitor-name").value.trim() || "访客") : "御琳 · 客服专员";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (kind === "image" && typeof data === "string" && /^data:image\/(?:png|jpeg|gif|webp);base64,/.test(data)) {
    const image = document.createElement("img");
    image.src = data;
    image.alt = filename || "聊天图片";
    bubble.append(image);
  } else {
    bubble.textContent = text || "";
  }
  item.append(sender, bubble);
  visitorMessages.append(item);
  visitorMessages.scrollTop = visitorMessages.scrollHeight;
}

function handleVisitorSignal(event) {
  if (event.type === "peer-joined") {
    visitorStatus("客服已连接", true);
  } else if (event.type === "peer-left") {
    visitorStatus("客服暂时离线");
  } else {
    visitorCall.handle(event).catch((error) => visitorToast(error.message));
  }
}

if (!visitorRoom || !/^[\w-]{1,64}$/.test(visitorRoom)) {
  visitorStatus("邀请链接无效");
  document.getElementById("join-button").disabled = true;
} else {
  visitorConnection = new SupportRealtime.RoomConnection(visitorRoom, "visitor", {
    onReady: ({ peerOnline }) => visitorStatus(peerOnline ? "客服已连接" : "已连接，等待客服", peerOnline),
    onStatus: (status) => { if (status === "reconnecting") visitorStatus("正在重新连接…"); },
    onSignal: handleVisitorSignal,
    onChat: (event) => {
      const payload = event.payload || {};
      if (payload.kind === "text" && typeof payload.text === "string") {
        appendVisitorMessage({ from: "agent", text: payload.text });
      } else if (payload.kind === "image" && typeof payload.data === "string") {
        appendVisitorMessage({ from: "agent", kind: "image", data: payload.data, filename: payload.filename });
      }
    },
    onError: (error) => visitorToast(error.message)
  });

  visitorCall = new SupportRealtime.CallSession(visitorConnection, {
    onState: (state, mode) => {
      const panel = document.getElementById("visitor-call-panel");
      panel.hidden = state === "ended";
      if (state === "ended") {
        panel.classList.remove("audio-only");
        document.getElementById("visitor-remote-video").srcObject = null;
        document.getElementById("visitor-local-video").srcObject = null;
        document.getElementById("visitor-local-video").hidden = false;
        return;
      }
      panel.classList.toggle("audio-only", mode === "audio");
      document.getElementById("visitor-call-title").textContent =
        state === "calling" ? `正在呼叫客服 · ${mode === "video" ? "视频" : "语音"}` : `与客服通话中 · ${mode === "video" ? "视频" : "语音"}`;
      document.getElementById("visitor-call-placeholder").hidden = state === "connected" && mode !== "audio";
      document.getElementById("visitor-call-placeholder").textContent =
        state === "calling" ? "等待客服接听…" : mode === "audio" ? "语音通话中" : "已连接";
      document.getElementById("visitor-local-video").hidden = mode === "audio";
      document.getElementById("visitor-camera-button").hidden = mode !== "video";
    },
    onLocalStream: (stream) => { document.getElementById("visitor-local-video").srcObject = stream; },
    onRemoteStream: (stream) => { document.getElementById("visitor-remote-video").srcObject = stream; },
    onIncoming: (mode) => {
      document.getElementById("incoming-call-message").textContent =
        `客服邀请您进行${mode === "video" ? "视频" : "语音"}通话，是否接听？`;
      document.getElementById("incoming-call-dialog").showModal();
    },
    onError: (error) => visitorToast(error.message)
  });
}

async function sendVisitorText() {
  const input = document.getElementById("visitor-input");
  const text = input.value.trim();
  if (!text || !visitorConnection || !joined) return;
  try {
    const result = await visitorConnection.send({ type: "chat", payload: { kind: "text", text } });
    if (!result.delivered) return visitorToast("客服尚未连接，请稍后再试");
    appendVisitorMessage({ from: "visitor", text });
    input.value = "";
  } catch (error) {
    visitorToast(error.message);
  }
}

async function sendVisitorImage(file) {
  if (!file || !visitorConnection || !joined) return;
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 4 * 1024 * 1024) {
    visitorToast("请选择 PNG、JPEG、GIF 或 WebP 格式且小于 4 MB 的图片");
    return;
  }
  try {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("图片读取失败"));
      reader.readAsDataURL(file);
    });
    const result = await visitorConnection.send({ type: "chat", payload: { kind: "image", data, filename: file.name } });
    if (!result.delivered) return visitorToast("客服尚未连接，请稍后再试");
    appendVisitorMessage({ from: "visitor", kind: "image", data, filename: file.name });
  } catch (error) {
    visitorToast(error.message);
  }
}

async function startVisitorCall(mode) {
  if (!joined) return visitorToast("请先开始聊天");
  try {
    await visitorCall.start(mode);
  } catch (error) {
    visitorToast(`无法开始通话：${error.message}`);
  }
}

document.getElementById("join-button").addEventListener("click", () => {
  const name = document.getElementById("visitor-name").value.trim();
  if (!name) return visitorToast("请输入您的称呼");
  joined = true;
  document.getElementById("welcome-view").hidden = true;
  document.getElementById("chat-view").hidden = false;
  visitorStatus(visitorRoom ? "客服工作台已就绪" : "邀请链接无效", true);
  visitorConnection.send({ type: "visitor-info", name }).catch((error) => visitorToast(error.message));
});

document.getElementById("visitor-send-button").addEventListener("click", sendVisitorText);
document.getElementById("visitor-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendVisitorText();
  }
});
document.getElementById("visitor-image-button").addEventListener("click", () => document.getElementById("visitor-image-input").click());
document.getElementById("visitor-image-input").addEventListener("change", async (event) => {
  await sendVisitorImage(event.target.files[0]);
  event.target.value = "";
});
document.getElementById("visitor-audio-button").addEventListener("click", () => startVisitorCall("audio"));
document.getElementById("visitor-video-button").addEventListener("click", () => startVisitorCall("video"));
document.getElementById("visitor-hangup-button").addEventListener("click", () => visitorCall.finish());
document.getElementById("visitor-mute-button").addEventListener("click", (event) => {
  const enabled = visitorCall.toggleAudio();
  event.currentTarget.textContent = enabled ? "静音" : "取消静音";
});
document.getElementById("visitor-camera-button").addEventListener("click", (event) => {
  const enabled = visitorCall.toggleVideo();
  event.currentTarget.textContent = enabled ? "关闭摄像头" : "开启摄像头";
});
document.getElementById("decline-call-button").addEventListener("click", () => {
  document.getElementById("incoming-call-dialog").close();
  visitorConnection.send({ type: "call-ended" }).catch((error) => visitorToast(error.message));
});
document.getElementById("accept-call-button").addEventListener("click", async () => {
  document.getElementById("incoming-call-dialog").close();
  try {
    if (!joined) {
      joined = true;
      document.getElementById("welcome-view").hidden = true;
      document.getElementById("chat-view").hidden = false;
      visitorConnection.send({ type: "visitor-info", name: document.getElementById("visitor-name").value.trim() || "访客" })
        .catch((error) => visitorToast(error.message));
    }
    await visitorCall.acceptPending();
  } catch (error) {
    visitorToast(error.message);
  }
});
