(function () {
  class RoomConnection {
    constructor(room, role, handlers = {}) {
      this.room = room;
      this.role = role;
      this.clientId = crypto.randomUUID();
      this.handlers = handlers;
      const query = new URLSearchParams({ role, clientId: this.clientId });
      this.source = new EventSource(`/api/rooms/${encodeURIComponent(room)}/events?${query}`);
      this.source.onopen = () => handlers.onStatus?.("connected");
      this.source.onerror = () => handlers.onStatus?.("reconnecting");
      this.source.onmessage = ({ data }) => {
        try {
          const event = JSON.parse(data);
          if (event.type === "ready") handlers.onReady?.(event);
          else if (event.type === "chat") handlers.onChat?.(event);
          else handlers.onSignal?.(event);
        } catch (error) {
          handlers.onError?.(error);
        }
      };
    }

    async send(event) {
      const response = await fetch(`/api/rooms/${encodeURIComponent(this.room)}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: this.clientId, role: this.role, event })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "发送失败");
      return result;
    }

    close() {
      this.source.close();
    }
  }

  class CallSession {
    constructor(connection, handlers = {}) {
      this.connection = connection;
      this.handlers = handlers;
      this.pc = null;
      this.localStream = null;
      this.remoteStream = null;
      this.mode = null;
      this.queuedCandidates = [];
      this.finished = false;
    }

    async start(mode) {
      if (this.pc) throw new Error("当前通话尚未结束");
      this.finished = false;
      this.mode = mode;
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video"
        });
        this.makePeerConnection();
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        await this.connection.send({ type: "offer", mode, description: this.pc.localDescription });
        this.handlers.onState?.("calling", mode);
      } catch (error) {
        this.finish(false);
        throw error;
      }
    }

    async accept(mode, description) {
      if (this.pc) this.finish(false);
      this.finished = false;
      this.mode = mode;
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video"
        });
        this.makePeerConnection();
        await this.pc.setRemoteDescription(description);
        await this.flushCandidates();
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        await this.connection.send({ type: "answer", description: this.pc.localDescription });
        this.handlers.onState?.("connected", mode);
      } catch (error) {
        this.finish(false);
        throw error;
      }
    }

    async handle(event) {
      if (event.type === "offer") {
        this.pendingOffer = event;
        this.handlers.onIncoming?.(event.mode || "audio");
      } else if (event.type === "answer" && this.pc) {
        await this.pc.setRemoteDescription(event.description);
        await this.flushCandidates();
        this.handlers.onState?.("connected", this.mode);
      } else if (event.type === "ice" && event.candidate) {
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(event.candidate);
        else this.queuedCandidates.push(event.candidate);
      } else if (event.type === "call-ended") {
        this.finish(false);
      }
    }

    async acceptPending() {
      const offer = this.pendingOffer;
      this.pendingOffer = null;
      if (!offer) throw new Error("通话邀请已失效");
      await this.accept(offer.mode || "audio", offer.description);
    }

    makePeerConnection() {
      this.pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
      });
      this.remoteStream = new MediaStream();
      this.pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (stream) {
          this.remoteStream = stream;
        } else {
          this.remoteStream.addTrack(event.track);
        }
        this.handlers.onRemoteStream?.(this.remoteStream);
      };
      this.pc.onicecandidate = ({ candidate }) => {
        if (candidate) this.connection.send({ type: "ice", candidate }).catch((error) => this.handlers.onError?.(error));
      };
      this.pc.onconnectionstatechange = () => {
        const state = this.pc?.connectionState;
        if (state === "connected") this.handlers.onState?.("connected", this.mode);
        if (state === "failed" || state === "disconnected") this.handlers.onError?.(new Error("通话连接中断，请检查网络后重试"));
      };
      this.localStream.getTracks().forEach((track) => this.pc.addTrack(track, this.localStream));
      this.handlers.onLocalStream?.(this.localStream);
    }

    async flushCandidates() {
      for (const candidate of this.queuedCandidates.splice(0)) {
        await this.pc.addIceCandidate(candidate);
      }
    }

    toggleAudio() {
      const track = this.localStream?.getAudioTracks()[0];
      if (!track) return null;
      track.enabled = !track.enabled;
      return track.enabled;
    }

    toggleVideo() {
      const track = this.localStream?.getVideoTracks()[0];
      if (!track) return null;
      track.enabled = !track.enabled;
      return track.enabled;
    }

    finish(notifyPeer = true) {
      if (notifyPeer && this.pc) this.connection.send({ type: "call-ended" }).catch((error) => this.handlers.onError?.(error));
      this.finished = true;
      this.pc?.close();
      this.pc = null;
      this.localStream?.getTracks().forEach((track) => track.stop());
      this.localStream = null;
      this.remoteStream = null;
      this.mode = null;
      this.queuedCandidates = [];
      this.pendingOffer = null;
      this.handlers.onState?.("ended");
    }
  }

  window.SupportRealtime = { RoomConnection, CallSession };
})();
