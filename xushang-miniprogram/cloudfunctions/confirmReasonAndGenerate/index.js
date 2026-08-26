/**
 * confirmReasonAndGenerate
 *
 * 对应产品方案 6.3（用户确认/修改原因）+ 6.4（高风险行为阻断）+ 6.5（最小恢复动作生成）+ 9。
 *
 * 输入：
 * {
 *   interruptionId: string,
 *   confirmedReasons: Array<{type,label,confidence}>,  // 用户确认/修改后的原因，至少 1 条
 *   availableMinutes?: number,
 *   energyLevel?: 'low'|'medium'|'high'
 * }
 *
 * 输出：
 * {
 *   recoveryActionId, riskBehaviorText,
 *   action: { title, description, duration_minutes, completion_rule },
 *   alternatives: [{title,duration_minutes}],
 * }
 */
const cloud = require('wx-server-sdk');
const ruleEngine = require('./ruleEngine');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

function buildCompletionRule(actionTitle) {
  return `完成"${actionTitle}"即可停止，不要求补进度。`;
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  const interruptionId = event.interruptionId;
  const interruptionDoc = await db.collection('interruptions').doc(interruptionId).get().catch(() => null);
  if (!interruptionDoc || !interruptionDoc.data || interruptionDoc.data._openid !== OPENID) {
    throw new Error('INTERRUPTION_NOT_FOUND_OR_NOT_OWNED');
  }
  const interruption = interruptionDoc.data;

  const planDoc = await db.collection('plans').doc(interruption.plan_id).get().catch(() => null);
  if (!planDoc || !planDoc.data || planDoc.data._openid !== OPENID) {
    throw new Error('PLAN_NOT_FOUND_OR_NOT_OWNED');
  }
  const plan = planDoc.data;

  const confirmedReasons =
    Array.isArray(event.confirmedReasons) && event.confirmedReasons.length
      ? event.confirmedReasons
      : interruption.identified_reasons;

  await db.collection('interruptions').doc(interruptionId).update({
    data: { user_confirmed_reasons: confirmedReasons },
  });

  const topReason = confirmedReasons[0] || { type: 'E' };
  const energyLevel = event.energyLevel || interruption.current_energy || 'medium';
  const availableMinutes =
    typeof event.availableMinutes === 'number' ? event.availableMinutes : interruption.available_minutes;

  const riskBehaviorText = ruleEngine.riskBehaviorReminder(topReason.type, interruption.interruption_duration);

  const gen = ruleEngine.generateAction({
    planCategory: plan.category,
    reasonType: topReason.type,
    energyLevel,
    availableMinutes,
  });

  const check = ruleEngine.validateAction(gen.action);
  const finalGen = check.valid ? gen : ruleEngine.shrinkAction(gen); // 兜底：不合规就直接更保守一档

  const alternatives = ruleEngine.buildAlternatives(finalGen);
  const completionRule = buildCompletionRule(finalGen.action.title);

  const addRes = await db.collection('recovery_actions').add({
    data: {
      _openid: OPENID,
      plan_id: interruption.plan_id,
      interruption_id: interruptionId,
      category: finalGen.category,
      rung: finalGen.rung,
      using_flavor: finalGen.usingFlavor,
      action_title: finalGen.action.title,
      action_description: finalGen.action.description,
      estimated_minutes: finalGen.action.duration_minutes,
      completion_rule: completionRule,
      risk_behavior_text: riskBehaviorText,
      reason_type: topReason.type,
      source_type: 'rule_template',
      scheduled_at: null,
      subscribed: false,
      notify_execute_sent: false,
      notify_feedback_sent: false,
      status: 'pending',
      created_at: db.serverDate(),
      completed_at: null,
    },
  });

  return {
    recoveryActionId: addRes._id,
    riskBehaviorText,
    action: {
      title: finalGen.action.title,
      description: finalGen.action.description,
      duration_minutes: finalGen.action.duration_minutes,
      completion_rule: completionRule,
    },
    alternatives,
  };
};
