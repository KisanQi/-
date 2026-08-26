/**
 * notifyDue - 定时触发器（默认每 15 分钟跑一次，见 config.json）。
 *
 * 对应产品方案 6.6：小程序不能持续推送，只能在用户授权"订阅消息"后发一次。
 * 这里负责两类一次性提醒：
 *   1. 到点执行提醒：scheduled_at 已到、用户授权过、还没发过
 *   2. 结果反馈提醒：执行时间过去 >= FEEDBACK_DELAY_MS 之后，问一句"做得怎么样"
 *
 * 每类每条记录只发一次（notify_execute_sent / notify_feedback_sent 各自的幂等标记）。
 */
const cloud = require('wx-server-sdk');
const { EXECUTE_TEMPLATE_ID, FEEDBACK_TEMPLATE_ID } = require('./templates');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const FEEDBACK_DELAY_MS = 2 * 60 * 60 * 1000; // 执行时间过去 2 小时后再问反馈
const BATCH_LIMIT = 20;

function formatTime(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function sendExecuteReminders(db) {
  if (EXECUTE_TEMPLATE_ID.indexOf('REPLACE_WITH') === 0) return { sent: 0, skippedNoTemplate: true };
  const now = new Date();
  const due = await db
    .collection('recovery_actions')
    .where({
      status: 'scheduled',
      subscribed: true,
      notify_execute_sent: false,
      scheduled_at: db.command.lte(now),
    })
    .limit(BATCH_LIMIT)
    .get();

  let sent = 0;
  for (const action of due.data) {
    try {
      await cloud.openapi.subscribeMessage.send({
        touser: action._openid,
        templateId: EXECUTE_TEMPLATE_ID,
        page: `pages/recovery-card/recovery-card?id=${action._id}`,
        data: {
          thing1: { value: truncate(action.action_title, 20) },
          time2: { value: formatTime(action.scheduled_at) },
          thing3: { value: '不用补进度，完成这一小步就够了' },
        },
        miniprogramState: 'formal',
      });
    } catch (e) {
      // 用户拒绝/达到发送上限等情况忽略，避免整批任务因一条失败而中断
      console.error('sendExecuteReminders error', action._id, e.errMsg || e.message);
    }
    await db.collection('recovery_actions').doc(action._id).update({ data: { notify_execute_sent: true } });
    sent += 1;
  }
  return { sent };
}

async function sendFeedbackReminders(db) {
  if (FEEDBACK_TEMPLATE_ID.indexOf('REPLACE_WITH') === 0) return { sent: 0, skippedNoTemplate: true };
  const threshold = new Date(Date.now() - FEEDBACK_DELAY_MS);
  const due = await db
    .collection('recovery_actions')
    .where({
      status: 'scheduled',
      subscribed: true,
      notify_feedback_sent: false,
      scheduled_at: db.command.lte(threshold),
    })
    .limit(BATCH_LIMIT)
    .get();

  let sent = 0;
  for (const action of due.data) {
    try {
      await cloud.openapi.subscribeMessage.send({
        touser: action._openid,
        templateId: FEEDBACK_TEMPLATE_ID,
        page: `pages/recovery-feedback/recovery-feedback?id=${action._id}`,
        data: {
          thing1: { value: truncate(action.action_title, 20) },
          phrase2: { value: '想听听进行得怎么样' },
        },
        miniprogramState: 'formal',
      });
    } catch (e) {
      console.error('sendFeedbackReminders error', action._id, e.errMsg || e.message);
    }
    await db.collection('recovery_actions').doc(action._id).update({ data: { notify_feedback_sent: true } });
    sent += 1;
  }
  return { sent };
}

function truncate(str, max) {
  const s = String(str || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

exports.main = async () => {
  const db = cloud.database();
  const [execRes, feedbackRes] = await Promise.all([sendExecuteReminders(db), sendFeedbackReminders(db)]);
  return { execute: execRes, feedback: feedbackRes };
};
