/**
 * manageMyData
 *
 * 对应产品方案第 13 节（隐私与数据原则）：删除单条记录、导出个人记录、注销并删除全部数据。
 *
 * 输入：
 * { action: 'deletePlan' | 'deleteInterruption' | 'exportAll' | 'deleteAll', targetId?: string }
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const CHUNK = 90;

async function removeAllWhere(db, collection, field, value, openid) {
  // 云函数端用管理员权限操作，但仍然显式带上 _openid 过滤，防止越权删除他人数据。
  let removedTotal = 0;
  for (;;) {
    const res = await db
      .collection(collection)
      .where({ _openid: openid, [field]: value })
      .limit(CHUNK)
      .field({ _id: true })
      .get();
    if (!res.data.length) break;
    await Promise.all(res.data.map((d) => db.collection(collection).doc(d._id).remove()));
    removedTotal += res.data.length;
    if (res.data.length < CHUNK) break;
  }
  return removedTotal;
}

async function removeAllOfUser(db, collection, openid) {
  let removedTotal = 0;
  for (;;) {
    const res = await db
      .collection(collection)
      .where({ _openid: openid })
      .limit(CHUNK)
      .field({ _id: true })
      .get();
    if (!res.data.length) break;
    await Promise.all(res.data.map((d) => db.collection(collection).doc(d._id).remove()));
    removedTotal += res.data.length;
    if (res.data.length < CHUNK) break;
  }
  return removedTotal;
}

async function fetchAllOfUser(db, collection, openid) {
  const all = [];
  let skip = 0;
  for (;;) {
    const res = await db.collection(collection).where({ _openid: openid }).skip(skip).limit(CHUNK).get();
    all.push(...res.data);
    if (res.data.length < CHUNK) break;
    skip += CHUNK;
  }
  return all;
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  if (event.action === 'deletePlan') {
    const planDoc = await db.collection('plans').doc(event.targetId).get().catch(() => null);
    if (!planDoc || !planDoc.data || planDoc.data._openid !== OPENID) {
      throw new Error('PLAN_NOT_FOUND_OR_NOT_OWNED');
    }
    await removeAllWhere(db, 'recovery_actions', 'plan_id', event.targetId, OPENID);
    await removeAllWhere(db, 'interruptions', 'plan_id', event.targetId, OPENID);
    await db.collection('plans').doc(event.targetId).remove();
    return { ok: true };
  }

  if (event.action === 'deleteInterruption') {
    const iDoc = await db.collection('interruptions').doc(event.targetId).get().catch(() => null);
    if (!iDoc || !iDoc.data || iDoc.data._openid !== OPENID) {
      throw new Error('INTERRUPTION_NOT_FOUND_OR_NOT_OWNED');
    }
    await removeAllWhere(db, 'recovery_actions', 'interruption_id', event.targetId, OPENID);
    await db.collection('interruptions').doc(event.targetId).remove();
    return { ok: true };
  }

  if (event.action === 'exportAll') {
    const [user, plans, interruptions, recoveryActions, feedback, strategies] = await Promise.all([
      db.collection('users').doc(OPENID).get().then((r) => r.data).catch(() => null),
      fetchAllOfUser(db, 'plans', OPENID),
      fetchAllOfUser(db, 'interruptions', OPENID),
      fetchAllOfUser(db, 'recovery_actions', OPENID),
      fetchAllOfUser(db, 'recovery_feedback', OPENID),
      fetchAllOfUser(db, 'personal_strategies', OPENID),
    ]);
    return {
      ok: true,
      exportedAt: new Date().toISOString(),
      data: { user, plans, interruptions, recovery_actions: recoveryActions, recovery_feedback: feedback, personal_strategies: strategies },
    };
  }

  if (event.action === 'deleteAll') {
    await removeAllOfUser(db, 'recovery_feedback', OPENID);
    await removeAllOfUser(db, 'recovery_actions', OPENID);
    await removeAllOfUser(db, 'interruptions', OPENID);
    await removeAllOfUser(db, 'personal_strategies', OPENID);
    await removeAllOfUser(db, 'plans', OPENID);
    await db.collection('users').doc(OPENID).remove().catch(() => {});
    return { ok: true };
  }

  throw new Error('UNKNOWN_ACTION');
};
