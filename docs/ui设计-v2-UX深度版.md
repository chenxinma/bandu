# 伴读 DEMO 前端 UX 深度改版（v2）——四步专家法修正需求

> 触发问题（用户原话）：①画面里的语音呼吸球太大，和对话内容的呈现有冲突；②三个按钮的交互冗余。
> 本文按「找专家 → 看素材 → 拆方法 → 修正需求+验收」四步重做需求，最终需求见 §4，是本次改版的唯一执行依据。

---

## 0. 问题诊断（为什么会出现这两个问题）

| 现象 | 根因 | 专家视角的定性 |
|------|------|----------------|
| 呼吸球占上部 34%、画布 240px，和字幕抢视觉焦点 | 把「状态装饰」当成了「内容」；同一信息（对话进行到哪一步）用大视觉+文字双通道冗余呈现 | 违反多模态注意力原则：**同一信息不要在两个模态同时抢占注意**（Reeves/Lai/Larson, CACM 2004）；状态应是**环境级（ambient）反馈**，内容才是焦点 |
| 三个按钮（开始/结束、说完了、跳过回答）+ 呼吸球点击，4 个入口 3 种语义 | 按「服务端协议消息」切按钮（speech_end / cancel / 开关会话），而不是按「用户意图」切 | 违反 Nielsen「灵活性与效率」与移动端单主操作惯例；儿童产品额外增加**外在认知负荷**（Sweller；儿童-语音智能体综述） |

一句话：**把协议翻译成了按钮，把装饰放大成了主角**。v2 反过来：对话内容是主角，状态是环境反馈，操作收敛为一个随状态变形的主按钮。

---

## 1. 第一步：领域顶级专家 & 他们会做、而原需求没提的行业标准

### 1.1 专家阵容（本任务所属领域：语音对话 UX / 多模态 / 儿童 EdTech）

| 专家 / 机构 | 代表作 | 对本任务的核心主张 |
|-------------|--------|--------------------|
| **Cathy Pearl**（VUI 设计教科书作者，Google/Nuance） | 《Designing Voice User Interfaces》(O'Reilly) | 错误恢复是一等公民；别指责用户；给等待以反馈；打断（barge-in）要支持 |
| **Google Conversation Design**（Jessica Dene Earley-Cha 等） | design.google《Speaking the same language》、Conversation Design 文档 | 轮次礼仪：问完就停、把话权交出去；提示语为「听」而写；延迟要被承认 |
| **Amazon Alexa Haus 设计体系** | Alexa Design Principles / Natural Speech / Multimodal Introduction | voice-first，屏幕只补充不替代；**每个触控目标都应有语音等价命令**；多模态必须与语音同步 |
| **W3C MMI 工作组** |《Common Sense Suggestions for Developing Multimodal UI》| **模态同步**：视觉与语音应在同一时刻呈现同一信息；信息密度低的走语音，密集的走屏幕 |
| **Reeves / Lai / Larson 等** |《Guidelines for Multimodal UI Design》(CACM 2004) | 避免同一信息双模态冗余（分裂注意）；每种模态只承担它擅长的 |
| **Nielsen Norman Group**（Whitenton；儿童 UX 报告第 4 版） | 语音交互启发式；《UX Design for Children (3–12)》156 条指南 | 系统状态可见性、错误预防、识别而非回忆；儿童：目标要大、词汇要小、反馈要即时 |
| **BBC GEL** |《How to design a voice experience》（儿童语音） | **儿童不会等轮次**：提问句末立刻开听；用对话设计引导孩子在正确的时刻开口 |
| **延迟实证研究**（Sogemeier AutomotiveUI'20；Peng CHI EA'20；Wang IEEE Access'23） | 车载/机器人/语音助手延迟实验 | 可接受响应延迟 ≤5s、**~1.5s 体感最佳**；超过 ~2s 必须给「正在想」反馈，否则满意度陡降 |
| **NordiCHI'22 VUI 指南元分析**（Carbajal-Pérez 等） |《What's the Talk on VUI Guidelines?》| 反馈要清晰、及时；**非语音反馈（提示音/耳标）能显著补足状态感知** |
| **ISO 9241-11 / Voice UX 量化测评**（Ibrahim Dutsinma'22；CHI'21 rapid review） | 语音助手可用性系统综述 | 有效性/效率/满意度三维度量；语音 UX 要测轮次错误、打断成功率、任务完成率，而不只测满意度 |

### 1.2 「专家会默认做、但原需求没写」的行业标准清单（本次新增）

1. **状态反馈环境化**（ambient）：状态用小体量、低对比的持续反馈（呼吸微动、颜色、状态胶囊），不与内容抢焦点。
2. **模态分工矩阵**：内容（字幕/识别文本）→ 视觉主通道；语气、节奏、确认 → 听觉通道；操作 → 触控。同一信息**不在两个模态同时大声呈现**。
3. **单主操作 + 状态变形**：界面只有 1 个主操作入口，其文案/形态随状态机变形（开始→说完了→打断）；其余操作降级为安静的小芯片。
4. **非语音耳标（earcon）**：开听、轮到你、打断、结束各有一个 200ms 级提示音，且可关闭——孩子不看屏幕也知道轮到谁。
5. **延迟承认**：>500ms 的思考要有可见+可听的进行态（思考动画/呼吸球收缩），禁止「静默等待」。
6. **错误恢复一等公民**：没听清/没听到/网络断 三类错误各有明确文案 + 自动回到聆听，绝不指责用户（不用「你没说清」，用「我没听清」）。
7. **端点检测兜底而非主路径**：说完停顿自动接话（VAD 端点）是主路径；「说完了」只是 VAD 失灵时的手动兜底，不应是三个并列按钮之一。
8. **交还话权的显式提示**：伴读说完要有「该你了」的视听信号（提示音 + 文案变化），提示语以问题结尾（BBC GEL 儿童准则）。
9. **儿童尺度**：触控目标 ≥44pt（Apple HIG）/48dp（Material）；文案短句、口语；等待容忍低，反馈即时。
10. **无障碍底线**：状态不能只靠颜色区分（状态胶囊有文字）；`prefers-reduced-motion` 降级动画；键盘可达（Space=主操作、Esc=打断）；aria-label 随状态更新。
11. **可评测埋点**：每轮延迟（asr/首句/开口）已在 `turn_end` 落点——扩展为 UX 指标而非仅日志。
12. **会话礼仪**：开场即开听（有引导语）、结尾有收束（结束按钮 + 提示音），打断后 1s 内回到聆听（项目 KPI：≤1s）。

---

## 2. 第二步：专家从哪些原始素材入手（而不是从需求点入手）

专家不从「按钮怎么摆」出发，而从以下一手素材反推设计。**本仓库已有的素材全部可以直接用**：

| 原始素材 | 专家用途 | 本仓库对应物 |
|----------|----------|--------------|
| 真实对话语料 / 会话转写 | 找轮次断裂、孩子插话、长停顿的真实模式；写提示语 | `session_log.py` 落盘的对话日志、`.bandu-logs/sess_*.jsonl` |
| 每轮延迟埋点（ASR / 首句 / 开口） | 定延迟预算与「思考中」反馈阈值 | `turn_end.timings`（asr_ms / first_sentence_ms / first_audio_ms） |
| VAD 日志（底噪、阈值、误触发） | 调端点检测；决定「说完了」兜底按钮的存在必要 | `speech_start` 事件（noise_floor / threshold）、`vad.py`、`docs/伴读WS轮次架构.md` 的外放回声问题 |
| 错误样本（ASR 空体 400、没听清、断连） | 设计错误恢复路径与文案 | `rules.py` 规则硬兜底、`unheard` / `error` 事件 |
| 儿童语音语料（停顿、拖音、自言自语） | 端点阈值与「听到啦」确认反馈 | 现场观察 + DEMO 试用记录（S1 阶段补充） |
| 竞品体验转写（豆包/Siri/ABCmouse/小度） | 对照轮次礼仪、打断体感、字幕节奏 | 手工走查（本次以专家准则替代） |
| 标准与规范文本 | 约束尺寸、对比度、术语 | WCAG 2.2、Apple HIG、Material、ISO 9241-11 |
| 状态机与协议事件表 | 保证 UI 状态 = 服务端状态，不出现「按钮亮但后端没准备好」 | `docs/伴读WS轮次架构.md` 事件表（ready/state/speech_start/user_text/assistant_delta/unheard/turn_end/error） |

> 关键洞察：**「说完了/跳过回答」两个按钮的存在，本身就是 VAD 端点与打断链路不完备的症状**。专家会先看 VAD/延迟日志再决定按钮数量，而不是先画按钮。

---

## 3. 第三步：专家的具体方法、工具与执行过程

### 3.1 方法矩阵（按序执行）

| 步骤 | 方法 | 产出 |
|------|------|------|
| M1 素材盘点 | 会话日志/埋点/协议事件表走读 | §2 素材清单、状态机事件表 |
| M2 模态分配 | **模态分工矩阵**（信息 × 通道：听/看/触） | 每类信息只保留一个主通道 |
| M3 状态机设计 | 语音 UI 状态机（idle/starting/listening/thinking/speaking/ended/error），每状态定义：主文案、可用操作、字幕行为、下一步预期 | 状态-操作映射表（单一主按钮变形方案） |
| M4 启发式评估 | Nielsen 十条（语音版，NNG Whitenton）+ 严重度评级 | 旧版 4 处 P1/P2 缺陷清单（§0 诊断） |
| M5 认知走查 | 以「8 岁孩子第一次用」走 3 个关键任务：开始对话 / 问一道题 / 打断 | 发现按钮语义歧义、目标过小 |
| M6 低保真原型 | 直接改 HTML 原型（`docs/ui-demo.html` 传统） | v2 布局与状态变形方案 |
| M7 专家评审对照 | 对照 Alexa/Google/W3C 准则逐条勾稽 | §1.2 的 12 条标准落到需求 |
| M8 可用性验证 | RITE 快速迭代 + 出声思维；儿童样本 S1 阶段补 | §4 验收标准 V 组 |
| M9 埋点回归 | 用既有 timings 埋点验证延迟 KPI | V5 延迟验收 |

### 3.2 工具

- **原型/走查**：HTML 原型（本仓库 `docs/ui-demo.html`）、Figma（正式阶段）、状态机画图（mermaid）。
- **音频/耳标**：Web Audio API（OscillatorNode + 增益包络合成 earcon，无需音频素材）。
- **无障碍检查**：axe-core / Lighthouse、对比度检查、`prefers-reduced-motion`。
- **度量**：ISO 9241-11 三维（有效性/效率/满意度）+ UMUX-Lite/SUS；语音专项：轮次错误率、打断成功率、开口延迟、没听清率。
- **回归**：pytest（后端协议不变）、`node --check`（前端语法）。

### 3.3 本次实际执行过程

M1 素材走读 → M2 模态分工（球=状态降级为按钮本体、字幕=内容独占中屏、耳标=听觉反馈）→ M3 状态机（单主按钮变形：开始/说完了/打断）→ M4/M5 发现旧版缺陷（§0）→ M6 改造原型与前端 → M7 准则勾稽 → M9 语法+测试回归；M8 留待 S1 真人验证。

---

## 4. 第四步：修正后的需求（用户诉求 × 专家新增 × 可验证）与验收标准

### 4.1 需求条目（R = 需求；来源标注 [用户]/[专家]）

| 编号 | 需求 | 来源 | 验证 |
|------|------|------|------|
| R1 | **内容优先布局**：对话字幕区为视觉主体（高度占比 ≥55%），呼吸球不得压盖、挤占或与字幕同屏竞争焦点 | [用户] 球太大与内容冲突 + [专家] 模态分工 | V1 |
| R2 | **呼吸球收敛**：呼吸球降级为「语音主按钮」本体（外径 ≤140px），同时承担状态动画、麦克风音量环、点击操作三职；原独立音量环/麦克风图标合并入内 | [用户] + [专家] 单主操作 | V2 |
| R3 | **操作收敛**：主操作有且仅有一个，随状态变形：待机=「开始对话」→ 聆听=「说完了」（VAD 兜底）→ 播放=「轻点打断」；思考中禁用并明示。「结束对话」「提示音」降级为安静小芯片；删除原「跳过回答」（与打断同义合并） | [用户] 三按钮冗余 + [专家] | V3 |
| R4 | **交互入口唯一化**：任何操作只有一个触发入口（主按钮）；呼吸球不再另绑一套点击语义 | [用户] 冗余 + [专家] 错误预防 | V3 |
| R5 | **轮次话权提示**：伴读说完 → 提示音 + 状态回到聆听 + 文案「该你了」；提示语口语化、短句 | [专家] BBC GEL/轮次礼仪 | V4 |
| R6 | **听到确认**：VAD 检出语音（speech_start）→ 即时反馈「听到啦…」；解决孩子「它听见了吗」的不确定 | [专家] 反馈可见性 + 项目 P3 | V4 |
| R7 | **耳标系统**：开听/轮到你/打断/结束 4 个合成提示音，音量克制，可一键关闭；不依赖外部音频素材 | [专家] NordiCHI 元分析 | V4 |
| R8 | **延迟承认**：思考中持续显示进行态动画与文案；禁用静默等待 | [专家] 延迟研究（~1.5s 佳、>2s 需反馈） | V5 |
| R9 | **错误恢复**：没听清/断连/启动失败均有非指责文案 + 明确下一步；打断后 ≤1s 回到聆听（项目 KPI） | [专家] Cathy Pearl + 项目 KPI | V5 |
| R10 | **儿童与无障碍**：可点目标 ≥44px；键盘 Space=主操作、Esc=打断；aria-label 随状态更新；状态不只靠颜色；`prefers-reduced-motion` 动画降级 | [专家] HIG/WCAG/NNG 儿童 | V6 |
| R11 | **埋点保留**：每轮 timings（ASR/首句/开口）继续在气泡 meta 展示并落日志，作为延迟验收依据 | [专家] 可评测性 | V5 |
| R12 | **协议零破坏**：前端改造不改 WS 协议与后端；现有 pytest 全绿 | [工程] | V7 |

### 4.2 验收标准（V = 可证明执行结果正确）

| 编号 | 验收项 | 判定方法（客观可查） |
|------|--------|----------------------|
| V1 | 布局占比 | 9:16 视口下字幕区 flex 高度 ≥55%，呼吸球不再位于字幕上方独立占区（DOM 结构核查：无 `.orb-zone` 独立区） |
| V2 | 球收敛 | 语音主按钮外径 ≤140px（CSS 核查）；音量环与球同位合并（一个容器内 canvas+ring） |
| V3 | 操作收敛 | 全局仅 1 个主操作按钮 + 2 个安静芯片；主按钮四态文案 = 开始对话/说完了/思考中…/轻点打断（代码状态表核查 + 人工点检） |
| V4 | 反馈闭环 | 播放结束自动回聆听并出提示音；speech_start 有「听到啦」文案；提示音可关闭（人工点检） |
| V5 | 延迟与打断 | 打断后 1s 内回聆听；思考中有进行态；timings meta 仍展示（人工 + 埋点日志） |
| V6 | 无障碍 | 主按钮 ≥44px；Space/Esc 可用；`prefers-reduced-motion` 生效时动画振幅为 0（代码核查）；状态胶囊含文字 |
| V7 | 回归 | `node --check` 通过；`pytest` 全绿；WS 事件集不变 |
| V8 | 主观验证（S1） | 5 名目标用户（含 2 名学生）完成 3 任务走查：无「不知道按哪」时刻；UMUX-Lite ≥70 |

---

## 5. 本次实施映射（改动清单）

| 文件 | 改动 |
|------|------|
| `src/bandu/static/index.html` | 删 `.orb-zone` 独立区；新控制区 = 语音主按钮（球+音量环合并）+ 状态文案 + 小芯片行（结束/提示音）+ 调试 meta；聊天区扩高；新增耳标开关、reduced-motion、键盘提示样式 |
| `src/bandu/static/app.js` | 主按钮状态变形表（单入口）；删除三按钮/球点击双入口；earcon 合成与开关；speech_start「听到啦」；Esc/Space 键盘；starting 态 |
| `src/bandu/static/orb.js` | 球随容器缩小自适应；音量环半径从 SVG 实读；`prefers-reduced-motion` 振幅归零 |
| 后端 | 零改动（R12） |

## 6. 参考

- Pearl, C.《Designing Voice User Interfaces》, O'Reilly（含 Latency / Error Recovery 章节）
- Google Design《Speaking the Same Language: UI & UX Principles for Voice Assistants》
- Amazon Alexa Haus：Design Principles / Natural Speech / Multimodal Introduction
- W3C MMI《Common Sense Suggestions for Developing Multimodal User Interfaces》
- Reeves, Lai, Larson 等《Guidelines for Multimodal User Interface Design》, CACM 2004
- Nielsen Norman Group：Voice Interaction 启发式（Whitenton）；《UX Design for Children (3–12)》4th Ed.
- BBC GEL《How to design a voice experience》
- Sogemeier 等《The Importance of Timing—An Expert Evaluation on Latencies for Voice Assistants》AutomotiveUI 2020（≈1.5s 最佳，≤5s 可接受）
- Carbajal-Pérez 等《What's the Talk on VUI Guidelines?》NordiCHI 2022（含 non-verbal feedback 条目）
- Ibrahim Dutsinma 等《A Systematic Review of Voice Assistant Usability: An ISO 9241-11 Approach》2022
- Apple HIG（44pt 触控目标）、Material Design（48dp）、WCAG 2.2
