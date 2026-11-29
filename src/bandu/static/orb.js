// 呼吸球 + 麦克风音量环动画（Canvas 2D），视觉移植自 docs/ui-demo.html。
// 不持有任何音频上下文：状态与音量由调用方（app.js）通过回调每帧喂进来。

const N = 16; // 球面顶点数
// 减动效偏好：动画振幅归零，只保留状态色（无障碍 R10）
const CALM =
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const CYAN = [77, 225, 255];
const PINK = [255, 96, 168];

const lerp = (a, b, t) => a + (b - a) * t;
const mixColor = (m) => [
  Math.round(lerp(CYAN[0], PINK[0], m)),
  Math.round(lerp(CYAN[1], PINK[1], m)),
  Math.round(lerp(CYAN[2], PINK[2], m)),
];

/**
 * 启动动画循环（页面级单例，永不停）。
 *
 * @param canvas 呼吸球画布
 * @param ring 音量环元素（index.html 的 #micLevel）
 * @param callbacks getState 返回 idle/listening/thinking/speaking；
 *                  getLevel 返回 0..1 的当前麦克风音量
 */
export function startOrb(canvas, ring, { getState, getLevel }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  // 音量环周长从 SVG 实际半径读，尺寸变化不用改代码
  const ringC = 2 * Math.PI * (ring.r?.baseVal?.value ?? 40);
  ring.style.strokeDasharray = String(ringC);
  const W = canvas.width;
  const H = canvas.height;
  const CX = W / 2;
  const CY = H / 2;
  const BASE_R = W * 0.3;

  const jitter = new Float32Array(N); // 顶点扰动（平滑后）
  const jitterTgt = new Float32Array(N);
  const wobPhase = new Float32Array(N);
  for (let i = 0; i < N; i += 1) wobPhase[i] = Math.random() * Math.PI * 2;

  let scaleS = 1; // 平滑缩放
  let energyS = 0.25; // 平滑能量
  let colorMix = 0.12; // 青 → 品红
  let rot = 0;
  let ringSmooth = 0;
  let lastT = performance.now();

  // 合成语音包络：说话/思考时没有可分析的频谱（或外放音量太弱），用包络顶上
  const synth = { low: 0, high: 0 };

  function synthAudio(state, t, level) {
    if (state === "speaking") {
      const phraseGate = 0.55 + 0.45 * Math.sin(t * 0.9);
      const syll = Math.pow(Math.abs(Math.sin(t * 5.1)), 0.55);
      synth.low = Math.min(1, phraseGate * syll * (0.75 + 0.25 * Math.sin(t * 11.3)));
      synth.high = synth.low * (0.5 + 0.5 * Math.sin(t * 17.7 + Math.sin(t * 23) * 2));
      synth.low = Math.max(synth.low, level * 0.6); // 外放时真实音量也推一把
    } else if (state === "thinking") {
      synth.low = 0.35 + 0.2 * Math.sin(t * 6.5);
      synth.high = 0.3 + 0.25 * Math.sin(t * 13.1);
    } else if (state === "listening") {
      synth.low = 0.15 + level * 0.45;
      synth.high = level * 0.35;
    } else {
      synth.low = 0;
      synth.high = 0;
    }
  }

  function updateOrb(state, level, t, dt) {
    let scaleT;
    let energyT;
    let jitterAmp;
    let rotSpeed;
    let mixT;
    switch (state) {
      case "listening":
        scaleT = 0.97 + level * 0.16;
        energyT = 0.32 + level * 0.45;
        jitterAmp = 0.02 + level * 0.05;
        rotSpeed = 0.12;
        mixT = 0.2 + level * 0.35;
        break;
      case "thinking":
        scaleT = 0.78 + 0.035 * Math.sin(t * 6.2);
        energyT = 0.45 + 0.15 * Math.sin(t * 8);
        jitterAmp = 0.05;
        rotSpeed = 1.1; // 快速旋转
        mixT = 0.45 + 0.15 * Math.sin(t * 4);
        break;
      case "speaking":
        scaleT = 0.94 + synth.low * 0.24;
        energyT = 0.5 + synth.low * 0.5;
        jitterAmp = 0.03 + synth.high * 0.16; // 高频 → 毛刺感
        rotSpeed = 0.35 + synth.low * 0.4;
        mixT = 0.55 + synth.low * 0.45;
        break;
      default: // idle
        scaleT = 1 + 0.055 * Math.sin(t * 1.05);
        energyT = 0.28 + 0.1 * Math.sin(t * 1.05 + 0.5);
        jitterAmp = 0.018;
        rotSpeed = 0.05;
        mixT = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(t * 0.5));
    }

    if (CALM) {
      // 减动效：冻结缩放/扰动/旋转，只留状态色差
      scaleT = 1;
      energyT = 0.32;
      jitterAmp = 0;
      rotSpeed = 0;
    }

    const k = 1 - Math.pow(0.001, dt); // 帧率无关平滑
    scaleS = lerp(scaleS, scaleT, Math.min(1, k * (state === "speaking" ? 1.6 : 1)));
    energyS = lerp(energyS, energyT, Math.min(1, k * 1.4));
    colorMix = lerp(colorMix, mixT, Math.min(1, k * 1.4));
    rot += rotSpeed * dt;

    for (let i = 0; i < N; i += 1) {
      const wob =
        Math.sin(t * (2.2 + (i % 5) * 0.7) + wobPhase[i]) +
        0.55 * Math.sin(t * (4.1 + (i % 3) * 1.3) + wobPhase[i] * 1.7);
      jitterTgt[i] = wob * jitterAmp;
      jitter[i] = lerp(jitter[i], jitterTgt[i], Math.min(1, k * 1.8));
    }
  }

  function drawOrb() {
    ctx.clearRect(0, 0, W, H);
    const [cr, cg, cb] = mixColor(Math.max(0, Math.min(1, colorMix)));
    const e = energyS;
    const glow = 14 + e * 46;

    // 外层柔光
    const halo = ctx.createRadialGradient(
      CX,
      CY,
      BASE_R * 0.2,
      CX,
      CY,
      BASE_R * (1.55 + e * 0.35),
    );
    halo.addColorStop(0, `rgba(${cr},${cg},${cb},${0.16 + e * 0.14})`);
    halo.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // 顶点：极坐标 + 扰动
    const pts = [];
    for (let i = 0; i < N; i += 1) {
      const a = (i / N) * Math.PI * 2 + rot;
      const r = BASE_R * scaleS * (1 + jitter[i]);
      pts.push({ x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r });
    }

    // 中点二次贝塞尔闭合成平滑曲线
    ctx.save();
    ctx.shadowColor = `rgba(${cr},${cg},${cb},${0.55 + e * 0.4})`;
    ctx.shadowBlur = glow;

    const grad = ctx.createRadialGradient(
      CX - BASE_R * 0.25,
      CY - BASE_R * 0.3,
      BASE_R * 0.1,
      CX,
      CY,
      BASE_R * scaleS * 1.25,
    );
    grad.addColorStop(0, `rgba(${Math.min(255, cr + 50)},${Math.min(255, cg + 30)},255,0.95)`);
    grad.addColorStop(0.55, `rgba(${cr},${cg},${cb},0.88)`);
    grad.addColorStop(1, `rgba(${Math.round(cr * 0.35)},${Math.round(cg * 0.3)},${Math.round(cb * 0.6)},0.9)`);

    ctx.beginPath();
    let mx = (pts[N - 1].x + pts[0].x) / 2;
    let my = (pts[N - 1].y + pts[0].y) / 2;
    ctx.moveTo(mx, my);
    for (let i = 0; i < N; i += 1) {
      const p = pts[i];
      const nx = pts[(i + 1) % N];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + nx.x) / 2, (p.y + nx.y) / 2);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 内芯高光（不带 shadow，避免糊）
    ctx.shadowBlur = 0;
    const core = ctx.createRadialGradient(
      CX - BASE_R * 0.2,
      CY - BASE_R * 0.28,
      0,
      CX,
      CY,
      BASE_R * scaleS * 0.7,
    );
    core.addColorStop(0, `rgba(255,255,255,${0.35 + e * 0.25})`);
    core.addColorStop(0.45, "rgba(255,255,255,0.05)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = core;
    ctx.fill();

    // 细描边：能量壳
    ctx.strokeStyle = `rgba(${cr},${cg},${cb},${0.35 + e * 0.4})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function updateMicRing(level, state, t) {
    ringSmooth += (level - ringSmooth) * 0.22;
    const shown =
      state === "listening" || state === "idle"
        ? state === "idle"
          ? CALM
            ? 0.04
            : 0.04 + 0.02 * Math.sin(t * 2.4) // 待机：微弱底噪波动
          : Math.max(0.03, ringSmooth)
        : 0; // 思考/播放：环归零
    ring.style.strokeDashoffset = String(ringC * (1 - Math.min(1, shown)));
    const hue = 220 - Math.min(1, shown) * 220; // 蓝 → 红
    ring.style.stroke = `hsl(${hue}, ${85 + shown * 10}%, ${52 + shown * 8}%)`;
    ring.style.filter = `drop-shadow(0 0 ${4 + shown * 10}px hsla(${hue}, 90%, 60%, ${0.35 + shown * 0.45}))`;
  }

  function frame(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    const state = getState();
    const level = getLevel();
    synthAudio(state, t, level);
    updateOrb(state, level, t, dt);
    drawOrb();
    updateMicRing(level, state, t);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
