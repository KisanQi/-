/**
 * 续上 - 规则引擎（唯一权威来源）
 *
 * 对应产品方案第 6.3 / 6.4 / 6.5 / 9 节。
 *
 * 设计原则："规则优先，AI 辅助"：本文件是纯规则实现，不依赖任何大模型 API，
 * 因此无需任何密钥即可运行。后续如果要接入大模型，只应该用于将
 * generateAction() 产出的模板文案"改写得更自然"，而不是替代分类和判断逻辑，
 * 且改写后必须重新过一遍 validateAction() 才能返回给用户。
 *
 * 注意：本文件在 cloudfunctions/submitInterruption、
 * cloudfunctions/confirmReasonAndGenerate、cloudfunctions/adjustRecoveryAction
 * 三个云函数目录下各有一份拷贝（微信云函数每个目录是独立部署单元，不能跨目录
 * require）。修改本文件后，请运行 scripts/sync-shared.sh 同步到三个目录，
 * 否则线上行为会不一致。
 */

// ---------------------------------------------------------------------------
// 1. 中断原因分类（对应 6.3）
// ---------------------------------------------------------------------------

// A 目标过大 / B 精力或现实资源不足 / C 缺少正反馈 / D 完美主义与补偿心理
// E 启动阻力 / F 目标价值变化 / G 外部事件
const REASON_LABELS = {
  A: '目标强度偏高',
  B: '精力或现实资源不足',
  C: '缺少正反馈',
  D: '想一次性补回落下的进度',
  E: '启动阻力，知道要做但开始不了',
  F: '目标的价值或优先级发生了变化',
  G: '出现了计划外的外部事件',
};

// 「你现在更接近哪种情况」选项 -> 主要原因的直接映射（见方案 6.2 问题三）
const SITUATION_TO_REASON = {
  cant_start: { type: 'E', confidence: 0.8 },
  want_catch_up: { type: 'D', confidence: 0.8 },
  too_hard: { type: 'A', confidence: 0.8 },
  low_energy: { type: 'B', confidence: 0.8 },
  no_feedback: { type: 'C', confidence: 0.8 },
  want_replan: { type: 'D', confidence: 0.7 },
  unsure_continue: { type: 'F', confidence: 0.85 },
  other: { type: 'E', confidence: 0.4 },
};

// 自由文本关键词 -> 候选原因加分项（用于补充/修正问题三给出的主判断）
const KEYWORD_RULES = [
  { type: 'G', confidence: 0.7, words: ['出差', '生病', '发烧', '住院', '加班', '搬家', '家里', '孩子', '突发'] },
  { type: 'C', confidence: 0.6, words: ['没意义', '没用', '看不到变化', '看不到效果', '没结果', '没效果'] },
  { type: 'D', confidence: 0.6, words: ['补回', '补上', '追回', '补进度', '补完', '一次性做完'] },
  { type: 'B', confidence: 0.6, words: ['太累', '没精力', '好困', '很忙', '睡不够', '身体不舒服'] },
  { type: 'F', confidence: 0.6, words: ['不想做了', '算了', '不重要了', '没必要', '没那么想要了'] },
  { type: 'E', confidence: 0.6, words: ['不知道从哪开始', '懒得动', '拖着', '一直没打开'] },
  { type: 'A', confidence: 0.6, words: ['太多', '太高', '一起做', '定太满', '强度太大'] },
];

function clamp01(n) {
  return Math.max(0, Math.min(0.95, n));
}

/**
 * @param {Object} input
 * @param {string} input.situation - SITUATION_TO_REASON 的 key
 * @param {string} [input.description] - 用户自由文本描述
 * @returns {Array<{type:string, label:string, confidence:number}>} 最多 2 条，按置信度降序
 */
function classifyReasons(input) {
  const description = input.description || '';
  const primary = SITUATION_TO_REASON[input.situation] || SITUATION_TO_REASON.other;

  const scores = new Map();
  scores.set(primary.type, primary.confidence);

  KEYWORD_RULES.forEach((rule) => {
    const hit = rule.words.some((w) => description.includes(w));
    if (!hit) return;
    const prev = scores.get(rule.type) || 0;
    // 关键词命中且已是主判断 -> 略微加强；否则作为次要候选
    scores.set(rule.type, clamp01(Math.max(prev, rule.confidence) + (prev ? 0.1 : 0)));
  });

  const ranked = Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([type, confidence]) => ({ type, label: REASON_LABELS[type], confidence: Math.round(confidence * 100) / 100 }));

  return ranked;
}

// ---------------------------------------------------------------------------
// 2. 高风险行为提醒（对应 6.4），按原因类型给一句话提醒
// ---------------------------------------------------------------------------

const DURATION_LABELS = {
  today: '今天',
  '1_2_days': '这一两天',
  '3_7_days': '这几天',
  '1_4_weeks': '这段时间',
  longer: '这段时间',
  unclear: '这段时间',
};

function riskBehaviorReminder(reasonType, durationKey) {
  const durationLabel = DURATION_LABELS[durationKey] || '这段时间';
  const map = {
    A: '这次不用把强度恢复到原来的水平，先完成一个更小的版本就够了。',
    B: '这次不用勉强找回全部精力，只做现在这个状态下能做到的部分。',
    C: '这次不用等到看到明显效果才开始，先完成一次低成本的尝试就够了。',
    D: `这次先不要补回${durationLabel}落下的进度，也不用重新规划整个计划。`,
    E: '这次不用想着"一旦开始就要做很久"，只完成第一个具体动作就可以停。',
    F: '如果这件事对你已经没那么重要了，缩小、暂停甚至结束它，都不是失败。',
    G: '这次先不用责怪自己，事情已经发生了，只做一个能重新连接上的小动作就够。',
  };
  return map[reasonType] || map.E;
}

// ---------------------------------------------------------------------------
// 3. 最小恢复动作生成（对应 6.5 / 9.3），规则模板 + 阶梯缩小 + 同尺寸换一换
// ---------------------------------------------------------------------------

// 计划类别 -> 4 级阶梯（rung 0 为常规起点，rung 3 为最小不可再分版本）
const LADDERS = {
  study: [
    { title: '学习 10 分钟', description: '打开学习材料，学习 10 分钟，不要求进度。', duration_minutes: 10 },
    { title: '学习 5 分钟', description: '打开材料，只学习 5 分钟。', duration_minutes: 5 },
    { title: '看一个知识点', description: '打开材料，只看一个知识点。', duration_minutes: 2 },
    { title: '标记学习起点', description: '把材料放到桌面，标记下次从哪里开始。', duration_minutes: 1 },
  ],
  exercise: [
    { title: '低强度活动 15 分钟', description: '换上运动服，完成 15 分钟低强度活动。', duration_minutes: 15 },
    { title: '低强度活动 8 分钟', description: '换上运动服，完成 8 分钟低强度活动。', duration_minutes: 8 },
    { title: '换上运动服', description: '只换上运动服，站起来活动 2 分钟。', duration_minutes: 2 },
    { title: '把装备拿出来', description: '把运动鞋或装备放在容易看到的地方。', duration_minutes: 1 },
  ],
  creation: [
    { title: '写 200 字', description: '打开上次的文档，写 200 个不要求质量的字。', duration_minutes: 10 },
    { title: '写 50 字', description: '打开上次的文档，写 50 个不要求质量的字。', duration_minutes: 5 },
    { title: '写一句话', description: '打开文档，写下接下来准备写的一句话。', duration_minutes: 2 },
    { title: '打开文档看一眼', description: '只打开文档，看一眼上次写到哪里。', duration_minutes: 1 },
  ],
  work: [
    { title: '专注推进 15 分钟', description: '打开项目文件，专注推进 15 分钟，不要求完成。', duration_minutes: 15 },
    { title: '列出三个步骤', description: '打开项目文件，只写出接下来三个具体步骤。', duration_minutes: 8 },
    { title: '写下第一步', description: '只写下接下来要做的第一个具体动作。', duration_minutes: 3 },
    { title: '打开项目文件', description: '只打开项目文件，不要求做任何修改。', duration_minutes: 1 },
  ],
  routine: [
    { title: '提前 30 分钟准备', description: '今晚提前 30 分钟放下手机，准备休息。', duration_minutes: 30 },
    { title: '提前 15 分钟准备', description: '今晚只提前 15 分钟放下手机，不要求立即入睡。', duration_minutes: 15 },
    { title: '做一个准备动作', description: '只完成一个准备动作，比如刷牙或调暗灯光。', duration_minutes: 5 },
    { title: '把手机放远一点', description: '只把手机放到床边够不到的地方。', duration_minutes: 1 },
  ],
  other: [
    { title: '做 10 分钟', description: '针对这件事，先做 10 分钟你能做到的部分，不要求完成。', duration_minutes: 10 },
    { title: '做 5 分钟', description: '只做 5 分钟你能做到的部分。', duration_minutes: 5 },
    { title: '开始第一步', description: '只完成能想到的第一个具体小动作。', duration_minutes: 2 },
    { title: '准备一下', description: '只为下一次开始做一个小准备，比如打开需要用到的东西。', duration_minutes: 1 },
  ],
};

// "换一个"使用的同尺寸候选，按 S(<=2min) / M(3-8min) / L(>8min) 分档
const FLAVORS = {
  study: {
    S: { title: '看一眼目录', description: '只打开学习软件或书本，看一眼目录。', duration_minutes: 1 },
    M: { title: '做一道最简单的题', description: '挑一道最简单的题，只做这一道。', duration_minutes: 5 },
    L: { title: '看一段相关视频', description: '看一个 10 分钟左右的相关视频或课程片段。', duration_minutes: 10 },
  },
  exercise: {
    S: { title: '做 10 个拉伸', description: '做 10 个任意动作的拉伸。', duration_minutes: 2 },
    M: { title: '走动 5 分钟', description: '下楼或在室内走动 5 分钟。', duration_minutes: 5 },
    L: { title: '跟练一个居家训练', description: '跟一个 15 分钟的居家训练视频。', duration_minutes: 15 },
  },
  creation: {
    S: { title: '想一个开头', description: '给上次的内容起一个标题，或想一个开头。', duration_minutes: 2 },
    M: { title: '列 3 个要点', description: '列出接下来想写的 3 个要点。', duration_minutes: 5 },
    L: { title: '润色已有内容', description: '整理并润色已经写好的部分，用 10 分钟。', duration_minutes: 10 },
  },
  work: {
    S: { title: '写一条待办', description: '把接下来要做的事写成一条待办。', duration_minutes: 2 },
    M: { title: '处理一条简单任务', description: '回复或处理一条最简单的相关消息或任务。', duration_minutes: 5 },
    L: { title: '专注推进一小块', description: '专注推进 15 分钟，只处理其中一小块。', duration_minutes: 15 },
  },
  routine: {
    S: { title: '提前放好明天的东西', description: '把明天要用到的东西提前放好。', duration_minutes: 2 },
    M: { title: '提前 10 分钟开始准备', description: '今晚提前 10 分钟开始准备。', duration_minutes: 10 },
    L: { title: '完整走一遍准备流程', description: '完整走一遍准备流程，但不要求提前多久。', duration_minutes: 15 },
  },
  other: {
    S: { title: '想清楚下一步', description: '只花 1 分钟想清楚下一步是什么。', duration_minutes: 1 },
    M: { title: '做最简单的一小部分', description: '做这件事里最简单的一小部分。', duration_minutes: 5 },
    L: { title: '专门预留一段时间', description: '预留 15 分钟专门处理它，不要求完成。', duration_minutes: 15 },
  },
};

function sizeTier(minutes) {
  if (minutes <= 2) return 'S';
  if (minutes <= 8) return 'M';
  return 'L';
}

function normalizeCategory(category) {
  return LADDERS[category] ? category : 'other';
}

/**
 * 决定起始阶梯档位：产品原则是"宁可太小，不要太大"。
 */
function pickStartRung({ reasonType, energyLevel, availableMinutes }) {
  let rung = 1; // 默认从第二档（较小）开始，而不是常规强度
  if (reasonType === 'D' || reasonType === 'E' || reasonType === 'C') {
    rung = Math.max(rung, 1);
  }
  if (energyLevel === 'low') {
    rung += 1;
  }
  if (typeof availableMinutes === 'number') {
    if (availableMinutes <= 2) rung = 3;
    else if (availableMinutes <= 5) rung = Math.max(rung, 2);
  }
  return Math.min(rung, 3);
}

/**
 * 生成一张恢复卡（不含风险提醒文案，风险提醒单独调用 riskBehaviorReminder）。
 * @returns {{category:string, rung:number, usingFlavor:boolean, action:Object}}
 */
function generateAction({ planCategory, reasonType, energyLevel, availableMinutes }) {
  const category = normalizeCategory(planCategory);
  const ladder = LADDERS[category];
  const rung = pickStartRung({ reasonType, energyLevel, availableMinutes });
  const action = { ...ladder[rung] };
  return { category, rung, usingFlavor: false, action };
}

/**
 * "再小一点"：阶梯下钻一档；已到底则返回同一档并给出提示。
 */
function shrinkAction({ category, rung, usingFlavor }) {
  const ladder = LADDERS[normalizeCategory(category)];
  if (rung >= ladder.length - 1) {
    return {
      category,
      rung,
      usingFlavor: false,
      action: { ...ladder[rung] },
      atFloor: true,
      floorMessage: '这已经是最小版本了，你可以直接把"准备下一步"当作这次的恢复动作。',
    };
  }
  const nextRung = rung + 1;
  return { category, rung: nextRung, usingFlavor: false, action: { ...ladder[nextRung] }, atFloor: false };
}

/**
 * "换一个"：在当前尺寸档位内切换 阶梯版本 <-> 同尺寸候选版本。
 */
function swapAction({ category, rung, usingFlavor }) {
  const cat = normalizeCategory(category);
  const ladder = LADDERS[cat];
  const current = ladder[rung];
  const tier = sizeTier(current.duration_minutes);
  const flavor = FLAVORS[cat][tier];
  const next = usingFlavor ? ladder[rung] : flavor;
  return { category: cat, rung, usingFlavor: !usingFlavor, action: { ...next } };
}

/**
 * 生成 2 条候选（供恢复卡展示"备选"，非必须，供前端可选使用）。
 */
function buildAlternatives({ category, rung }) {
  const cat = normalizeCategory(category);
  const ladder = LADDERS[cat];
  const alt1 = ladder[Math.min(rung + 1, ladder.length - 1)];
  const tier = sizeTier(ladder[rung].duration_minutes);
  const alt2 = FLAVORS[cat][tier];
  return [
    { title: alt1.title, duration_minutes: alt1.duration_minutes },
    { title: alt2.title, duration_minutes: alt2.duration_minutes },
  ];
}

/**
 * 规则检查（对应 9.2 最后一步"规则检查"）：确保生成的动作没有违反产品的硬约束。
 * 供 AI 改写文案后二次校验使用；纯规则模板天然满足，这里主要防御未来接入 AI 改写时跑偏。
 */
function validateAction(action) {
  const problems = [];
  if (!action || typeof action.title !== 'string' || !action.title.trim()) {
    problems.push('动作标题为空');
  }
  if (typeof action.duration_minutes !== 'number' || action.duration_minutes <= 0 || action.duration_minutes > 30) {
    problems.push('预计耗时超出 0-30 分钟范围');
  }
  const bigWords = ['补回', '补完', '追回', '全部完成', '必须', '一定要', '坚持到底'];
  if (bigWords.some((w) => (action.description || '').includes(w) || (action.title || '').includes(w))) {
    problems.push('文案中出现补进度/强迫式表达');
  }
  return { valid: problems.length === 0, problems };
}

module.exports = {
  REASON_LABELS,
  SITUATION_TO_REASON,
  DURATION_LABELS,
  classifyReasons,
  riskBehaviorReminder,
  generateAction,
  shrinkAction,
  swapAction,
  buildAlternatives,
  validateAction,
};
