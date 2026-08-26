const { callFunction } = require('../../utils/cloud.js');
const { TIMING_OPTIONS } = require('../../utils/constants.js');
const subscribeTemplates = require('../../utils/subscribeTemplates.js');

Page({
  data: {
    id: '',
    loading: true,
    notFound: false,
    status: '',
    planId: '',
    riskBehaviorText: '',
    actionTitle: '',
    actionDescription: '',
    estimatedMinutes: 0,
    completionRule: '',
    atFloor: false,
    floorMessage: '',
    adjusting: false,
    stage: 'card', // 'card' | 'timing' | 'scheduled' | 'readonly'
    timingOptions: TIMING_OPTIONS,
    selectedTiming: '',
    customDate: '',
    customTime: '',
    confirming: false,
    scheduledLabel: '',
  },

  onLoad(query) {
    this.setData({ id: query.id });
  },

  onShow() {
    if (this.data.id) this.loadAction();
  },

  async loadAction() {
    this.setData({ loading: true });
    try {
      const db = wx.cloud.database();
      const res = await db.collection('recovery_actions').doc(this.data.id).get();
      const a = res.data;
      const stage = a.status === 'pending' ? 'card' : a.status === 'scheduled' ? 'scheduled' : 'readonly';
      this.setData({
        loading: false,
        status: a.status,
        planId: a.plan_id,
        riskBehaviorText: a.risk_behavior_text,
        actionTitle: a.action_title,
        actionDescription: a.action_description,
        estimatedMinutes: a.estimated_minutes,
        completionRule: a.completion_rule,
        stage,
        scheduledLabel: a.scheduled_at ? this.formatScheduled(a.scheduled_at) : '',
      });
    } catch (e) {
      console.error('loadAction failed', e);
      this.setData({ loading: false, notFound: true });
    }
  },

  formatScheduled(value) {
    const d = new Date(value);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  async onShrink() {
    if (this.data.adjusting) return;
    this.setData({ adjusting: true });
    try {
      const res = await callFunction('adjustRecoveryAction', { recoveryActionId: this.data.id, op: 'shrink' }, { loading: false });
      this.setData({
        adjusting: false,
        actionTitle: res.action.title,
        actionDescription: res.action.description,
        estimatedMinutes: res.action.duration_minutes,
        completionRule: res.action.completion_rule,
        atFloor: res.atFloor,
        floorMessage: res.floorMessage || '',
      });
    } catch (e) {
      this.setData({ adjusting: false });
    }
  },

  async onSwap() {
    if (this.data.adjusting) return;
    this.setData({ adjusting: true });
    try {
      const res = await callFunction('adjustRecoveryAction', { recoveryActionId: this.data.id, op: 'swap' }, { loading: false });
      this.setData({
        adjusting: false,
        actionTitle: res.action.title,
        actionDescription: res.action.description,
        estimatedMinutes: res.action.duration_minutes,
        completionRule: res.action.completion_rule,
      });
    } catch (e) {
      this.setData({ adjusting: false });
    }
  },

  onGoToTiming() {
    this.setData({ stage: 'timing', selectedTiming: 'now' });
  },

  onBackToCard() {
    this.setData({ stage: 'card' });
  },

  onSelectTiming(e) {
    this.setData({ selectedTiming: e.currentTarget.dataset.value });
  },

  onCustomDateChange(e) {
    this.setData({ customDate: e.detail.value });
  },

  onCustomTimeChange(e) {
    this.setData({ customTime: e.detail.value });
  },

  computeScheduledDate() {
    const now = new Date();
    switch (this.data.selectedTiming) {
      case 'now':
        return now;
      case 'in_30_min':
        return new Date(now.getTime() + 30 * 60 * 1000);
      case 'tonight': {
        const d = new Date(now);
        d.setHours(20, 0, 0, 0);
        if (d < now) d.setDate(d.getDate() + 1);
        return d;
      }
      case 'tomorrow': {
        const d = new Date(now);
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        return d;
      }
      case 'custom': {
        if (!this.data.customDate || !this.data.customTime) return null;
        return new Date(`${this.data.customDate}T${this.data.customTime}:00`);
      }
      default:
        return null;
    }
  },

  async onConfirmTiming() {
    if (this.data.confirming) return;
    if (!this.data.selectedTiming) {
      wx.showToast({ title: '选一个执行时间吧', icon: 'none' });
      return;
    }
    const scheduledDate = this.computeScheduledDate();
    if (!scheduledDate) {
      wx.showToast({ title: '请选择完整的自定义时间', icon: 'none' });
      return;
    }

    this.setData({ confirming: true });

    let subscribeAccepted = false;
    if (subscribeTemplates.isConfigured()) {
      try {
        const subRes = await wx.requestSubscribeMessage({ tmplIds: [subscribeTemplates.EXECUTE_TEMPLATE_ID] });
        subscribeAccepted = subRes[subscribeTemplates.EXECUTE_TEMPLATE_ID] === 'accept';
      } catch (e) {
        subscribeAccepted = false;
      }
    }

    try {
      await callFunction('scheduleRecoveryAction', {
        recoveryActionId: this.data.id,
        scheduledAt: scheduledDate.toISOString(),
        subscribeAccepted,
      });
      this.setData({
        confirming: false,
        stage: 'scheduled',
        status: 'scheduled',
        scheduledLabel: this.formatScheduled(scheduledDate),
      });
    } catch (e) {
      this.setData({ confirming: false });
    }
  },

  onNotToday() {
    wx.showActionSheet({
      itemList: ['暂停这个计划', '结束这个计划', '我再想想'],
      success: async (res) => {
        if (res.tapIndex === 2) return;
        try {
          await callFunction('adjustRecoveryAction', { recoveryActionId: this.data.id, op: 'cancel' }, { loading: false });
          const db = wx.cloud.database();
          if (res.tapIndex === 0) {
            await db.collection('plans').doc(this.data.planId).update({
              data: { status: 'paused', paused_at: db.serverDate(), updated_at: db.serverDate() },
            });
            wx.showToast({ title: '暂停不等于失败', icon: 'none' });
          } else {
            await db.collection('plans').doc(this.data.planId).update({
              data: { status: 'ended', ended_at: db.serverDate(), updated_at: db.serverDate() },
            });
            wx.showToast({ title: '结束也是一种清醒的决定', icon: 'none' });
          }
          setTimeout(() => wx.navigateBack(), 800);
        } catch (e) {
          console.error('onNotToday failed', e);
        }
      },
    });
  },

  onGoFeedback() {
    wx.redirectTo({ url: `/pages/recovery-feedback/recovery-feedback?id=${this.data.id}` });
  },

  onGoPlan() {
    wx.redirectTo({ url: `/pages/plan-detail/plan-detail?id=${this.data.planId}` });
  },

  onGoHome() {
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
