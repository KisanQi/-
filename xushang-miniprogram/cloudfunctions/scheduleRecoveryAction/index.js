/**
 * scheduleRecoveryAction
 *
 * 对应产品方案 6.6（执行时间和提醒）。
 *
 * 微信小程序不能持续推送消息，只能在用户主动授权"订阅消息"后一次性发送。
 * 因此这里只记录用户的授权结果（accept/reject），真正的发送由 notifyDue
 * 定时触发器在到点后完成，本函数不直接发消息。
 *
 * 输入：
 * {
 *   recoveryActionId: string,
 *   scheduledAt?: string,       // ISO 时间字符串；不传表示"现在"
 *   subscribeAccepted?: boolean // wx.requestSubscribeMessage 是否拿到 accept
 * }
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  const doc = await db.collection('recovery_actions').doc(event.recoveryActionId).get().catch(() => null);
  if (!doc || !doc.data || doc.data._openid !== OPENID) {
    throw new Error('RECOVERY_ACTION_NOT_FOUND_OR_NOT_OWNED');
  }

  const scheduledAt = event.scheduledAt ? new Date(event.scheduledAt) : new Date();
  if (Number.isNaN(scheduledAt.getTime())) {
    throw new Error('INVALID_SCHEDULED_AT');
  }

  await db.collection('recovery_actions').doc(event.recoveryActionId).update({
    data: {
      status: 'scheduled',
      scheduled_at: scheduledAt,
      subscribed: !!event.subscribeAccepted,
      notify_execute_sent: false,
      notify_feedback_sent: false,
    },
  });

  await db.collection('plans').doc(doc.data.plan_id).update({
    data: { status: 'recovering', last_action_at: db.serverDate(), updated_at: db.serverDate() },
  }).catch(() => {});

  return { ok: true, scheduledAt: scheduledAt.toISOString() };
};
