/**
 * adjustRecoveryAction
 *
 * 对应产品方案 6.5"用户操作"（就做这个 / 再小一点 / 换一个 / 今天不适合）+ 9.3。
 *
 * 输入：{ recoveryActionId, op: 'shrink'|'swap'|'cancel' }
 *
 * 输出（shrink/swap）：
 * { action:{title,description,duration_minutes,completion_rule}, atFloor, floorMessage? }
 * 输出（cancel）：
 * { status: 'cancelled' }
 *
 * 说明：submitFeedback 在"没完成，动作还是太大"分支上，也会复用本函数的 shrink 逻辑
 * （见该函数注释），因此这里允许 status 处于 pending / scheduled / not_completed 时执行调整。
 */
const cloud = require('wx-server-sdk');
const ruleEngine = require('./ruleEngine');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const ADJUSTABLE_STATUS = ['pending', 'scheduled', 'not_completed'];

function buildCompletionRule(actionTitle) {
  return `完成"${actionTitle}"即可停止，不要求补进度。`;
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  const doc = await db.collection('recovery_actions').doc(event.recoveryActionId).get().catch(() => null);
  if (!doc || !doc.data || doc.data._openid !== OPENID) {
    throw new Error('RECOVERY_ACTION_NOT_FOUND_OR_NOT_OWNED');
  }
  const current = doc.data;

  if (event.op === 'cancel') {
    await db.collection('recovery_actions').doc(event.recoveryActionId).update({
      data: { status: 'cancelled' },
    });
    return { status: 'cancelled' };
  }

  if (!ADJUSTABLE_STATUS.includes(current.status)) {
    throw new Error('RECOVERY_ACTION_NOT_ADJUSTABLE');
  }

  const state = { category: current.category, rung: current.rung, usingFlavor: current.using_flavor };
  let result;
  if (event.op === 'shrink') {
    result = ruleEngine.shrinkAction(state);
  } else if (event.op === 'swap') {
    result = ruleEngine.swapAction(state);
  } else {
    throw new Error('UNKNOWN_OP');
  }

  const completionRule = buildCompletionRule(result.action.title);
  const wasNotCompleted = current.status === 'not_completed';

  await db.collection('recovery_actions').doc(event.recoveryActionId).update({
    data: {
      rung: result.rung,
      using_flavor: result.usingFlavor,
      action_title: result.action.title,
      action_description: result.action.description,
      estimated_minutes: result.action.duration_minutes,
      completion_rule: completionRule,
      // 从"没完成"重新缩小后，回到 pending，让用户重新走一次"选择执行时间"。
      status: wasNotCompleted ? 'pending' : current.status,
      scheduled_at: wasNotCompleted ? null : current.scheduled_at,
    },
  });

  return {
    action: {
      title: result.action.title,
      description: result.action.description,
      duration_minutes: result.action.duration_minutes,
      completion_rule: completionRule,
    },
    atFloor: !!result.atFloor,
    floorMessage: result.floorMessage,
  };
};
