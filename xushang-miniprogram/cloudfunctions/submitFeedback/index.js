/**
 * submitFeedback
 *
 * 对应产品方案 6.7（结果反馈）+ 6.9（我的有效方法，数据来源）。
 *
 * 输入：
 * {
 *   recoveryActionId: string,
 *   completionStatus: 'completed_willing'|'completed_resistant'
 *                    |'not_completed_too_big'|'not_completed_bad_timing'|'not_completed_other_event'
 *                    |'paused'|'ended',
 *   helpfulnessScore?: 'clear_help'|'some_help'|'no_help'|'more_pressure'|'unsure',
 *   reassessAt?: string  // completionStatus='paused' 时，可选的重新评估日期
 * }
 *
 * 输出：{ responseText, planStatus, canRetrySmaller }
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const STRATEGY_LABELS = {
  tiny_action: '把任务缩小到 2 分钟以内',
  small_action: '把任务缩小到 8 分钟以内',
  flavor_swap: '换一个方式而不是原计划',
  timing_now: '中断后立刻执行，不等状态变好',
  timing_morning: '把执行时间放在早上',
  timing_evening: '把执行时间放在晚饭后/睡前',
  timing_tomorrow: '把执行时间放到第二天',
};

function deriveStrategyTags(action) {
  const tags = [];
  if (typeof action.estimated_minutes === 'number') {
    if (action.estimated_minutes <= 2) tags.push('tiny_action');
    else if (action.estimated_minutes <= 8) tags.push('small_action');
  }
  if (action.using_flavor) tags.push('flavor_swap');
  if (action.scheduled_at) {
    const d = new Date(action.scheduled_at);
    const hour = d.getHours();
    if (hour >= 5 && hour < 11) tags.push('timing_morning');
    else if (hour >= 18 && hour < 24) tags.push('timing_evening');
  }
  return tags;
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const _ = db.command;

  const doc = await db.collection('recovery_actions').doc(event.recoveryActionId).get().catch(() => null);
  if (!doc || !doc.data || doc.data._openid !== OPENID) {
    throw new Error('RECOVERY_ACTION_NOT_FOUND_OR_NOT_OWNED');
  }
  const action = doc.data;

  const completionStatus = event.completionStatus;
  const helpfulnessScore = event.helpfulnessScore || null;

  const isCompleted = completionStatus === 'completed_willing' || completionStatus === 'completed_resistant';
  const isNotCompleted = completionStatus.indexOf('not_completed') === 0;
  const isPaused = completionStatus === 'paused';
  const isEnded = completionStatus === 'ended';

  let actionStatus = 'not_completed';
  if (isCompleted) actionStatus = 'completed';
  else if (isPaused || isEnded) actionStatus = 'cancelled';

  await db.collection('recovery_actions').doc(event.recoveryActionId).update({
    data: { status: actionStatus, completed_at: isCompleted ? db.serverDate() : null },
  });

  await db.collection('recovery_feedback').add({
    data: {
      _openid: OPENID,
      recovery_action_id: event.recoveryActionId,
      completion_status: completionStatus,
      helpfulness_score: helpfulnessScore,
      created_at: db.serverDate(),
    },
  });

  // 更新计划状态
  const planUpdate = { last_action_at: db.serverDate(), updated_at: db.serverDate() };
  if (isPaused) {
    planUpdate.status = 'paused';
    planUpdate.paused_at = db.serverDate();
  } else if (isEnded) {
    planUpdate.status = 'ended';
    planUpdate.ended_at = db.serverDate();
  } else if (isCompleted) {
    planUpdate.status = 'active';
    planUpdate.recovery_count = _.inc(1);
  } else {
    planUpdate.status = 'interrupted';
  }
  await db.collection('plans').doc(action.plan_id).update({ data: planUpdate }).catch(() => {});

  // 更新个人策略统计（仅完成/未完成两类反馈才有学习信号）
  if (isCompleted || isNotCompleted) {
    const helpful = helpfulnessScore === 'clear_help' || helpfulnessScore === 'some_help';
    const harmful = helpfulnessScore === 'more_pressure';
    const tags = deriveStrategyTags(action);
    for (const tag of tags) {
      const docId = `${OPENID}_${tag}`;
      const strategyDoc = await db.collection('personal_strategies').doc(docId).get().catch(() => null);
      if (strategyDoc && strategyDoc.data) {
        await db.collection('personal_strategies').doc(docId).update({
          data: {
            usage_count: _.inc(1),
            completion_count: _.inc(isCompleted ? 1 : 0),
            helpful_count: _.inc(helpful ? 1 : 0),
            harmful_count: _.inc(harmful ? 1 : 0),
            last_used_at: db.serverDate(),
          },
        });
      } else {
        await db.collection('personal_strategies').doc(docId).set({
          data: {
            _openid: OPENID,
            strategy_type: tag,
            strategy_label: STRATEGY_LABELS[tag] || tag,
            applicable_category: action.category,
            usage_count: 1,
            completion_count: isCompleted ? 1 : 0,
            helpful_count: helpful ? 1 : 0,
            harmful_count: harmful ? 1 : 0,
            last_used_at: db.serverDate(),
          },
        });
      }
    }
  }

  // 文案（对应 6.7 反馈后的处理，四个分支 + 兜底）
  let responseText;
  let canRetrySmaller = false;
  if (isCompleted && (helpfulnessScore === 'clear_help' || helpfulnessScore === 'some_help')) {
    responseText = `这次有效的是："${action.action_title}"。我们会记住这个方法，下次遇到类似情况时优先使用。`;
  } else if (completionStatus === 'not_completed_too_big') {
    responseText = '这不代表恢复失败，说明动作还需要继续缩小。';
    canRetrySmaller = true;
  } else if (isPaused) {
    responseText = '暂停不等于失败。你可以设置一个重新评估日期，也可以暂时不设置。';
  } else if (isEnded) {
    responseText = '结束一个计划也是一种清醒的决定，不是失败。';
  } else if (isCompleted) {
    responseText = '这一步已经完成了，先到这里就够了，不用立刻做更多。';
  } else {
    responseText = '没关系，这次先记录下来。下次中断时，我们会参考这次的情况调整建议。';
  }

  return { responseText, planStatus: planUpdate.status, canRetrySmaller };
};
