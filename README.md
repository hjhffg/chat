# Bright Support

一个现代化的在线客服工作台，支持实时文字/图片聊天和 WebRTC 语音、视频通话。

## 本地运行

```bash
npm install
npm start
```

打开 `http://localhost:8888`。

客服打开工作台后点击“邀请访客”，把专属链接发给访客。访客进入链接并开始聊天后，双方可以互发文字/图片，或发起语音、视频通话。

客服工作台和访客聊天页均适配手机屏幕，访客列表可从顶部按钮展开。

音视频需要在 HTTPS 或 localhost 下使用，并允许浏览器访问麦克风/摄像头。当前信令通过 Express 的 Server-Sent Events 提供；WebRTC 使用公共 STUN 服务。生产环境建议配置 TURN 服务，提升不同网络/NAT 环境下的接通率。房间和聊天仅保存在运行中的服务器内存中，重启后不会保留。

## 发布到 Render

登录 Render 后打开[一键部署](https://render.com/deploy?repo=https://github.com/hjhffg/chat)，授权 GitHub 并创建 Blueprint。`render.yaml` 会配置 Node 服务和健康检查；部署完成后，Render 会提供一个可公开访问的 HTTPS `onrender.com` 网址。

免费实例在空闲后可能休眠，首次访问需要等待启动。通话需要双方允许浏览器访问麦克风/摄像头；不同网络环境下建议再配置 TURN 服务。
