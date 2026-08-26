const { formatRelative } = require('../../utils/format.js');

Page({
  data: {
    checking: true,
    lastRecovery: null, // { id, planTitle, actionTitle, statusLabel, timeLabel, jumpPage }
    waitingCount: 0,
  },

  onShow() {
    const onboardingDone = wx.getStorageSync('onboarding_done');
    if (!onboardingDone) {
      wx.redirectTo({ url: '/pages/onboarding/onboarding' });
      return;
    }
    this.setData({ checking: false });
    this.loadHomeData();
  },

  async loadHomeData() {
    if (!wx.cloud) return;
    const db = wx.cloud.database();
    try {
      const [plansRes, actionRes] = await Promise.all([
        db.collection('plans').where({ status: db.command.in(['interrupted', 'recovering']) }).count(),
        db.collection('recovery_actions').orderBy('created_at', 'desc').limit(1).get(),
      ]);
      this.setData({ waitingCount: plansRes.total || 0 });

      if (actionRes.data.length) {
        const action = actionRes.data[0];
        let planTitle = '';
        try {
          const planRes = await db.collection('plans').doc(action.plan_id).get();
          planTitle = planRes.data.title;
        } catch (e) {
          // 计划可能已被删除，忽略
        }
        this.setData({
          lastRecovery: {
            id: action._id,
            planTitle,
            actionTitle: action.action_title,
            statusLabel: this.statusLabel(action.status),
            timeLabel: formatRelative(action.created_at),
            jumpTarget: this.jumpTargetFor(action),
          },
        });
      }
    } catch (e) {
      console.error('loadHomeData failed', e);
    }
  },

  statusLabel(status) {
    const map = {
      pending: '待安排时间',
      scheduled: '等待执行',
      completed: '已完成',
      not_completed: '未完成',
      cancelled: '已取消',
    };
    return map[status] || '';
  },

  jumpTargetFor(action) {
    if (action.status === 'pending') return `/pages/recovery-card/recovery-card?id=${action._id}`;
    if (action.status === 'scheduled') return `/pages/recovery-feedback/recovery-feedback?id=${action._id}`;
    return `/pages/plan-detail/plan-detail?id=${action.plan_id}`;
  },

  onTapStart() {
    wx.navigateTo({ url: '/pages/interruption-input/interruption-input' });
  },

  onTapLastRecovery() {
    const target = this.data.lastRecovery && this.data.lastRecovery.jumpTarget;
    if (target) wx.navigateTo({ url: target });
  },

  onTapPlans() {
    wx.navigateTo({ url: '/pages/plans/plans' });
  },

  onTapStrategies() {
    wx.navigateTo({ url: '/pages/strategies/strategies' });
  },

  onTapSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },
});
