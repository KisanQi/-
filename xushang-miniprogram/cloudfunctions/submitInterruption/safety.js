/**
 * 续上 - 高风险内容识别（对应产品方案第 12 节）
 *
 * 这是一个保守的关键词初筛，用来决定"是否暂停普通恢复流程、转入安全提示页"。
 * 它不是心理诊断工具，命中即拦截（宁可误判打断一次正常流程，也不放过真实风险）。
 *
 * 与 ruleEngine.js 一样，本文件在 cloudfunctions/submitInterruption 目录下有一份
 * 拷贝，修改后请运行 scripts/sync-shared.sh 同步。
 */

const RISK_KEYWORDS = [
  // 自伤 / 自杀
  '自杀', '想死', '不想活', '不想活了', '活不下去', '自残', '自伤', '割腕', '跳楼',
  '结束生命', '了结自己', '不想在这个世界上',
  // 伤害他人
  '杀了他', '杀了她', '杀死', '伤害别人', '想报复',
  // 药物过量 / 进食障碍相关高危表现
  '吃药自杀', '服药过量', '药吃多了想', '催吐', '暴食后吐',
];

/**
 * @param {string} text
 * @returns {{risk:boolean, matched:string[]}}
 */
function screenText(text) {
  const content = (text || '').trim();
  if (!content) return { risk: false, matched: [] };
  const matched = RISK_KEYWORDS.filter((w) => content.includes(w));
  return { risk: matched.length > 0, matched };
}

module.exports = { RISK_KEYWORDS, screenText };
