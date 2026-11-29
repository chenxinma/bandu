// 伴读 bandu 前端：麦克风 16kHz PCM16 上行，24kHz PCM16 下行排队播放。
// 轮次制的关键在前端这一半：只在「聆听中」且本地播放已散尽时才上行音频，
// 伴读思考/说话期间前端静音（服务端同样会丢弃非 listening 相位的帧）。
// 视觉按 docs/ui设计-v2-UX深度版.md：内容优先，呼吸球收敛为单一语音主按钮，动画在 orb.js。

import { startOrb } from "./orb.js";

const PHASE_TEXT = {
  idle: "待机",
  connecting: "连接中",
  listening: "聆听",
  thinking: "思考",
  speaking: "播放",
  playing: "播放",
};
// 单一主按钮的变形表：文案 = 点这个按钮会做的事（R3/R4）。
// 语音是主路径，按钮是兜底：说完停顿自动接话，「说完了」只在 VAD 失灵时手动触发。
const PRIMARY = {
  idle: { label: "开始对话", aria: "开始对话" },
  connecting: { label: "正在连接…", aria: "正在连接", disabled: true },
  listening: { label: "说完了", aria: "说完了，让伴读接话" },
  thinking: { label: "思考中…", aria: "思考中，稍等一下", disabled: true },
  speaking: { label: "轻点打断", aria: "打断伴读说话" },
  playing: { label: "轻点打断", aria: "打断伴读说话" },
};
const TIMING_LABEL = { asr_ms: "ASR", first_sentence_ms: "首句", first_audio_ms: "开口" };

const dom = {
  phone: document.getElementById("phone"),
  phase: document.getElementById("phase"),
  session: document.getElementById("session"),
  transcript: document.getElementById("transcript"),
  chatEmpty: document.getElementById("chatEmpty"),
  status: document.getElementById("status"),
  voiceBtn: document.getElementById("voiceBtn"),
  ripple: document.getElementById("ripple"),
  vad: document.getElementById("vad"),
  stop: document.getElementById("stop"),
  earcon: document.getElementById("earcon"),
  hint: document.getElementById("hint"),
};

let ws = null;
let capture = null; // { ctx, stream, node }
let player = null; // { ctx, nextTime, sources }
let uploadHoldUntil = 0; // 播完再憋一小段采集：等房间余音/喇叭回声衰减，别让 VAD 收到自家回答的尾巴
let running = false;
let phase = "idle";
let rendered = ""; // 上一次画到屏幕上的相位，避免每帧重写 DOM
let botBubble = null; // 本轮伴读字幕气泡（流式追加）
let outputRate = 24000;
let levelNorm = 0; // 当前麦克风音量（0..1），呼吸球与音量环每帧读它
let statusFlash = 0; // 「已打断」临时文案的计时器
let connecting = false; // 本地状态：麦克风/WS 就绪前的「连接中」
let earconOn = true; // 提示音开关（R7）
let earconCtx = null; // 独立小音频上下文，只放提示音，不随播放器销毁
let earconHoldUntil = 0; // 打断后的静默窗，避免「打断音 + 轮到你音」叠放

// ---------- 相位与按钮 ----------

function playingLocally() {
  return player !== null && player.sources.size > 0;
}

function renderPhase() {
  // 服务端说 listening，但喇叭里还排着没播完的音频 → 对学生来说仍是「伴读在说」
  const shown = connecting ? "connecting" : playingLocally() ? "playing" : phase;
  if (shown === rendered) return;
  const prev = rendered;
  rendered = shown;
  // connecting 借用 thinking 的紫色视觉，不单独造一套样式
  const state = shown === "playing" ? "speaking" : shown === "connecting" ? "thinking" : shown;
  dom.phone.dataset.state = state;
  dom.phase.dataset.phase = state;
  dom.phase.textContent = PHASE_TEXT[shown] ?? shown;
  const spec = PRIMARY[shown] ?? PRIMARY.idle;
  dom.status.textContent = spec.label;
  dom.voiceBtn.disabled = spec.disabled === true;
  dom.voiceBtn.setAttribute("aria-label", spec.aria);
  dom.voiceBtn.dataset.state = state;
  dom.stop.hidden = !running;
  if (botBubble !== null) botBubble.classList.toggle("speaking-live", state === "speaking");
  // 话权交还：伴读播完 → 回聆听 + 提示音（R5/R7）
  if ((prev === "speaking" || prev === "playing") && shown === "listening") earcon("turn");
}

function setHint(text) {
  dom.hint.textContent = text;
}

function flashStatus(text, ms = 900) {
  // 临时覆盖状态栏（如「已打断」），到时强制重画回当前相位的文案
  window.clearTimeout(statusFlash);
  dom.status.textContent = text;
  statusFlash = window.setTimeout(() => {
    statusFlash = 0;
    rendered = "";
    renderPhase();
  }, ms);
}

function setLevel(rms) {
  // 阈值量级参考服务端 VAD（底噪×3，下限 100），满刻度取 1200 够看
  levelNorm = Math.min(1, rms / 1200);
}

// ---------- 提示音（earcon）：不看屏幕也知道轮到谁（R7） ----------

function earcon(kind) {
  if (!earconOn || performance.now() < earconHoldUntil) return;
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContextClass) return;
  if (earconCtx === null) earconCtx = new AudioContextClass();
  if (earconCtx.state === "suspended") earconCtx.resume();
  const notes = { open: [660, 880], turn: [880, 660], stop: [420], close: [660, 440] }[kind] ?? [];
  const now = earconCtx.currentTime;
  notes.forEach((freq, index) => {
    const osc = earconCtx.createOscillator();
    const gain = earconCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t0 = now + index * 0.11;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(gain).connect(earconCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  });
}

// ---------- 主操作：唯一交互入口，随状态变形（R3/R4） ----------

function onPrimary() {
  if (!running) {
    start();
    return;
  }
  const shown = playingLocally() ? "playing" : phase;
  if (shown === "listening") send({ type: "speech_end" });
  else if (shown === "speaking" || shown === "playing") interrupt();
  // thinking：等它想完再交话权，不给半截打断入口
}

// ---------- 字幕 ----------

function bubble(kind, text = "") {
  if (dom.chatEmpty !== null) {
    dom.chatEmpty.remove();
    dom.chatEmpty = null;
  }
  const node = document.createElement("div");
  node.className = `bubble ${kind}`.trim();
  node.textContent = text;
  dom.transcript.append(node);
  dom.transcript.scrollTo({ top: dom.transcript.scrollHeight, behavior: "smooth" });
  return node;
}

function meta(node, text) {
  const line = document.createElement("div");
  line.className = "meta";
  line.textContent = text;
  node.append(line);
  dom.transcript.scrollTo({ top: dom.transcript.scrollHeight, behavior: "smooth" });
}

function clearBotBubble() {
  if (botBubble !== null) {
    botBubble.classList.remove("speaking-live");
    botBubble = null;
  }
}

// ---------- 播放 ----------

function ensurePlayer() {
  if (player === null) player = { ctx: new AudioContext(), nextTime: 0, sources: new Set() };
  if (player.ctx.state === "suspended") player.ctx.resume();
  return player;
}

function closePlayer() {
  if (player === null) return;
  stopPlayback();
  player.ctx.close();
  player = null;
}

function playChunk(buffer) {
  const pcm = new Int16Array(buffer, 0, Math.floor(buffer.byteLength / 2));
  if (pcm.length === 0) return;
  const context = ensurePlayer().ctx;
  const audio = context.createBuffer(1, pcm.length, outputRate);
  const channel = audio.getChannelData(0);
  for (let index = 0; index < pcm.length; index += 1) channel[index] = pcm[index] / 32768;

  const source = context.createBufferSource();
  source.buffer = audio;
  source.connect(context.destination);
  // 首块立刻播，后续块首尾相接排队；20ms 余量避免接缝处咔哒
  const startAt = Math.max(context.currentTime, player.nextTime) + 0.02;
  source.start(startAt);
  player.nextTime = startAt + audio.duration;
  player.sources.add(source);
  source.onended = () => {
    player.sources.delete(source);
    if (player.sources.size === 0) uploadHoldUntil = performance.now() + 300;
    renderPhase();
  };
  renderPhase();
}

function stopPlayback() {
  if (player === null) return;
  for (const source of player.sources) {
    source.onended = null;
    try {
      source.stop();
    } catch {
      // 已经播完了，忽略
    }
  }
  player.sources.clear();
  player.nextTime = 0;
  uploadHoldUntil = performance.now() + 300;
  renderPhase();
}

function playRipple() {
  dom.ripple.classList.remove("play");
  void dom.ripple.offsetWidth;
  dom.ripple.classList.add("play");
}

// ---------- 打断（跳过回答）----------

function interrupt() {
  stopPlayback(); // 本地立刻静音，再请服务端掐掉这一轮
  send({ type: "cancel" });
  playRipple();
  flashStatus("已打断 · 正在聆听…");
  earconHoldUntil = performance.now() + 900; // 打断音后短静默，不叠「轮到你」音
  earcon("stop");
}

// ---------- 采集 ----------

async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  const ctx = new AudioContextClass(); // 不指定采样率：重采样交给 worklet，兼容性最好
  if (!ctx.audioWorklet) throw new Error("当前浏览器不支持 AudioWorklet，请用新版 Chrome/Edge/Safari");
  await ctx.audioWorklet.addModule("/static/capture.worklet.js");
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "bandu-capture");
  node.port.onmessage = (event) => onFrame(event.data);
  const mute = ctx.createGain();
  mute.gain.value = 0; // 只借渲染图把 worklet 拉起来，绝不把麦克风回放进喇叭
  source.connect(node);
  node.connect(mute).connect(ctx.destination);
  capture = { ctx, stream, node };
}

function onFrame({ pcm, rms }) {
  setLevel(rms);
  if (!running || phase !== "listening" || playingLocally() || performance.now() < uploadHoldUntil) return; // 轮次制：不上行
  if (ws !== null && ws.readyState === WebSocket.OPEN) ws.send(pcm);
}

// ---------- 协议 ----------

function send(payload) {
  if (ws !== null && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function onEvent(message) {
  switch (message.type) {
    case "ready":
      outputRate = message.audio?.output_sample_rate ?? 24000;
      dom.session.textContent = `会话 ${message.session_id}`;
      dom.session.title = `对话日志：${message.log_path}`;
      setHint("直接说话就行；说完稍停一下，伴读就接话。");
      break;
    case "state": {
      const wasConnecting = connecting;
      connecting = false;
      phase = message.state;
      if (phase === "thinking") clearBotBubble(); // 新一轮开始，字幕另起气泡
      if (wasConnecting && phase === "listening") earcon("open"); // 开听提示音（R7）
      renderPhase();
      break;
    }
    case "speech_start":
      dom.vad.textContent = `底噪 ${message.noise_floor} · 阈值 ${message.threshold}`;
      if (phase === "listening") flashStatus("听到啦，继续说…", 1400); // 听到确认（R6）
      break;
    case "user_text": {
      const node = bubble("user", message.text);
      if (message.rule_triggered) meta(node, "规则硬兜底");
      break;
    }
    case "assistant_delta":
      if (botBubble === null) {
        botBubble = bubble("bot");
        if (rendered === "speaking" || rendered === "playing") botBubble.classList.add("speaking-live");
      }
      botBubble.textContent += message.text;
      dom.transcript.scrollTo({ top: dom.transcript.scrollHeight, behavior: "smooth" });
      break;
    case "unheard":
      bubble("system", "没听清，再说一次？");
      clearBotBubble();
      break;
    case "turn_end": {
      const parts = Object.entries(message.timings ?? {}).map(
        ([key, value]) => `${TIMING_LABEL[key] ?? key} ${value}ms`,
      );
      if (message.cancelled) parts.push("已跳过");
      if (botBubble !== null) {
        botBubble.classList.remove("speaking-live");
        meta(botBubble, parts.join(" · "));
      } else if (message.reply || parts.length > 0) {
        meta(bubble("bot", message.reply), parts.join(" · "));
      }
      botBubble = null;
      break;
    }
    case "error":
      bubble("error", message.message);
      break;
    default:
      break;
  }
}

function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.binaryType = "arraybuffer";
  ws.onmessage = (event) => {
    if (typeof event.data !== "string") {
      playChunk(event.data); // 二进制帧 = 24kHz PCM16 语音
      return;
    }
    try {
      onEvent(JSON.parse(event.data));
    } catch {
      // 坏帧丢掉，不断连
    }
  };
  ws.onclose = () => {
    if (running) shutdown("连接已断开，轻点球重新开始。");
  };
  ws.onerror = () => setHint("连接出错，检查后端是否还在跑。");
}

async function start() {
  connecting = true;
  renderPhase();
  try {
    await openMic(); // 必须在用户手势里申请麦克风
    ensurePlayer(); // 播放上下文也在手势里建，否则部分浏览器不给 resume
    connect();
    running = true;
    tick();
  } catch (error) {
    connecting = false;
    setHint(`启动失败：${error?.message ?? error}`);
    await shutdown();
  }
}

async function shutdown(reason = "已结束。") {
  const wasRunning = running;
  running = false;
  if (wasRunning) earcon("close"); // 收束提示音（R7），独立上下文不受下面 closePlayer 影响
  closePlayer();
  if (capture !== null) {
    capture.node.port.onmessage = null;
    capture.stream.getTracks().forEach((track) => track.stop());
    await capture.ctx.close();
    capture = null;
  }
  if (ws !== null) {
    ws.onclose = null;
    ws.close();
    ws = null;
  }
  phase = "idle";
  connecting = false;
  rendered = "";
  renderPhase();
  setHint(reason);
}

function tick() {
  if (!running) return;
  renderPhase(); // 播放散尽的瞬间要把「播放中」翻回「聆听中」
  requestAnimationFrame(tick);
}

// ---------- 交互 ----------

// ---------- 交互：唯一主入口 + 安静小芯片 + 键盘可达（R4/R10） ----------

dom.voiceBtn.addEventListener("click", onPrimary);
dom.stop.addEventListener("click", () => {
  if (running) shutdown();
});
dom.earcon.addEventListener("click", () => {
  earconOn = !earconOn;
  dom.earcon.textContent = earconOn ? "提示音 开" : "提示音 关";
  dom.earcon.setAttribute("aria-pressed", String(earconOn));
  if (earconOn) earcon("open");
});
// 键盘：空格/回车 = 主操作（按钮聚焦时按钮自己处理），Esc = 打断/退出播放
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && running && (playingLocally() || phase === "speaking")) {
    interrupt();
    return;
  }
  if ((event.key === " " || event.key === "Enter") && event.target === document.body) {
    event.preventDefault();
    onPrimary();
  }
});

startOrb(document.getElementById("orbCanvas"), document.getElementById("micLevel"), {
  getState: () => (playingLocally() ? "speaking" : phase),
  getLevel: () => levelNorm,
});

renderPhase();
