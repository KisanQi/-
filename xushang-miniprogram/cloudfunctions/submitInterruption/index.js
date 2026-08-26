/**
 * submitInterruption
 *
 * 对应产品方案 6.2（中断信息输入）+ 6.3（原因初步判断）+ 12（安全机制）。
 *
 * 输入：
 * {
 *   planId?: string,              // 已有计划
 *   newPlan?: { title, category, original_target, minimum_version? }, // 新建计划
 *   description: string,          // 什么事情中断了
 *   duration: string,             // interruption_duration 枚举
 *   situation: string,            // 问题三的选项 key
 *   otherText?: string,           // situation='other' 时的补充说明
 *   availableMinutes?: number,
 *   energyLevel?: 'low'|'medium'|'high'
 * }
 *
 * 输出（正常路径）：
 * { riskFlagged:false, interruptionId, planId, planCategory, reasons }
 * 输出（命中安全关键词）：
 * { riskFlagged:true }
 */
const cloud = require('wx-server-sdk');
const ruleEngine = require('./ruleEngine');
const safety = require('./safety');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const VALID_CATEGORIES = ['study', 'exercise', 'creation', 'work', 'routine', 'other'];
const VALID_DURATIONS = ['today', '1_2_days', '3_7_days', '1_4_weeks', 'longer', 'unclear'];

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  const description = String(event.description || '').slice(0, 500);
  const otherText = String(event.otherText || '').slice(0, 200);
  const combinedText = `${description} ${otherText}`.trim();

  // 安全机制放在最前面：命中即中断普通流程，不做分类、不生成动作、不落库敏感文本。
  const { risk } = safety.screenText(combinedText);
  if (risk) {
    return { riskFlagged: true };
  }

  const duration = VALID_DURATIONS.includes(event.duration) ? event.duration : 'unclear';
  const situation = event.situation || 'other';

  // 1. 解析/创建计划
  let planId = event.planId;
  let planCategory;

  if (planId) {
    const planDoc = await db.collection('plans').doc(planId).get().catch(() => null);
    if (!planDoc || !planDoc.data || planDoc.data._openid !== OPENID) {
      throw new Error('PLAN_NOT_FOUND_OR_NOT_OWNED');
    }
    planCategory = planDoc.data.category;
    await db.collection('plans').doc(planId).update({
      data: {
        status: 'interrupted',
        interruption_count: db.command.inc(1),
        updated_at: db.serverDate(),
      },
    });
  } else if (event.newPlan && event.newPlan.title) {
    planCategory = VALID_CATEGORIES.includes(event.newPlan.category) ? event.newPlan.category : 'other';
    const addRes = await db.collection('plans').add({
      data: {
        _openid: OPENID,
        title: String(event.newPlan.title).slice(0, 100),
        category: planCategory,
        original_target: String(event.newPlan.original_target || '').slice(0, 200),
        minimum_version: '',
        status: 'interrupted',
        created_at: db.serverDate(),
        updated_at: db.serverDate(),
        paused_at: null,
        ended_at: null,
        interruption_count: 1,
        recovery_count: 0,
        last_action_at: db.serverDate(),
      },
    });
    planId = addRes._id;
  } else {
    throw new Error('MISSING_PLAN');
  }

  // 2. 规则分类（对应 6.3）
  const reasons = ruleEngine.classifyReasons({ situation, description: combinedText });

  // 3. 落库中断事件
  const interruptionRes = await db.collection('interruptions').add({
    data: {
      _openid: OPENID,
      plan_id: planId,
      description,
      interruption_duration: duration,
      situation,
      current_energy: event.energyLevel || null,
      available_minutes: typeof event.availableMinutes === 'number' ? event.availableMinutes : null,
      continue_intention: situation === 'unsure_continue' ? 'unsure' : 'yes',
      identified_reasons: reasons,
      user_confirmed_reasons: null,
      created_at: db.serverDate(),
    },
  });

  return {
    riskFlagged: false,
    interruptionId: interruptionRes._id,
    planId,
    planCategory,
    reasons,
  };
};
