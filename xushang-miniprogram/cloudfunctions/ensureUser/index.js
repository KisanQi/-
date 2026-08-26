/**
 * ensureUser - 小程序启动时调用一次。
 *
 * 微信云开发下不需要独立的"登录"云函数：小程序端调用 wx.cloud.callFunction 时，
 * 云端会自动带上已登录用户的 OPENID（无需 code2session 换取，云开发已内置托管）。
 * 这里只做"首次访问时建档"的事情，对应产品方案 11.1 用户表 + 8.1 首次使用引导判断。
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const PRIVACY_CONSENT_VERSION = '1.0';

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const users = db.collection('users');

  const existing = await users.doc(OPENID).get().catch((e) => {
    if (e && (e.errCode === -1 || /not exist|DATABASE_RECORD_NOT_EXIST/i.test(e.errMsg || ''))) return null;
    throw e;
  });

  if (existing && existing.data) {
    await users.doc(OPENID).update({
      data: { last_active_at: db.serverDate() },
    });
    return { openid: OPENID, isNewUser: false, profile: existing.data };
  }

  const profile = {
    _id: OPENID,
    _openid: OPENID,
    wechat_openid: OPENID,
    nickname: '',
    timezone: 'Asia/Shanghai',
    created_at: db.serverDate(),
    last_active_at: db.serverDate(),
    privacy_consent_version: PRIVACY_CONSENT_VERSION,
    notification_permission: 'unknown',
    onboarding_done: false,
  };
  await users.doc(OPENID).set({ data: profile });
  return { openid: OPENID, isNewUser: true, profile };
};
