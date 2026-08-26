const { callFunction } = require('../../utils/cloud.js');
const { PLAN_STATUS_LABELS, PLAN_CATEGORIES } = require('../../utils/constants.js');
const { formatRelative, formatDateTime } = require('../../utils/format.js');

Page({
  data: {
    id: '',
    loading: true,
    plan: null,
    timeline: [],
  },

  onLoad(query) {
    this.setData({ id: query.id });
  },

  onShow() {
    if (this.data.id) this.loadPlan();
  },

  categoryLabel(value) {
    const found = PLAN_CATEGORIES.find((c) => c.value === value);
    return found ? found.label : '其他';
  },

  async loadPlan() {
    this.setData({ loading: true });
    try {
      const db = wx.cloud.database();
      const [planRes, interruptionsRes, actionsRes] = await Promise.all([
        db.collection('plans').doc(this.data.id).get(),
        db.collection('interruptions').where({ plan_id: this.data.id }).orderBy('created_at', 'desc').limit(10).get(),
        db.collection('recovery_actions').where({ plan_id: this.data.id }).orderBy('created_at', 'desc').limit(10).get(),
      ]);

      const plan = planRes.data;
      const timeline = []
        .concat(
          interruptionsRes.data.map((i) => ({
            time: i.created_at,
            timeLabel: formatRelative(i.created_at),
            text: `中断：${i.description || '（未填写描述）'}`,
          })),
        )
        .concat(
          actionsRes.data.map((a) => ({
            time: a.created_at,
            timeLabel: formatRelative(a.created_at),
            text: `恢复动作：${a.action_title} · ${this.actionStatusLabel(a.status)}`,
          })),
        )
        .sort((a, b) => new Date(b.time) - new Date(a.time))
        .slice(0, 15);

      this.setData({
        loading: false,
        plan: {
          ...plan,
          statusLabel: PLAN_STATUS_LABELS[plan.status] || plan.status,
          categoryLabel: this.categoryLabel(plan.category),
          createdLabel: formatDateTime(plan.created_at),
        },
        timeline,
      });
    } catch (e) {
      console.error('loadPlan failed', e);
      this.setData({ loading: false });
    }
  },

  actionStatusLabel(status) {
    const map = {
      pending: '待安排时间',
      scheduled: '等待执行',
      completed: '已完成',
      not_completed: '未完成',
      cancelled: '已取消',
    };
    return map[status] || status;
  },

  onRecover() {
    wx.navigateTo({ url: `/pages/interruption-input/interruption-input?planId=${this.data.id}` });
  },

  async updatePlanStatus(fields, toast) {
    try {
      const db = wx.cloud.database();
      await db.collection('plans').doc(this.data.id).update({ data: { ...fields, updated_at: db.serverDate() } });
      if (toast) wx.showToast({ title: toast, icon: 'none' });
      this.loadPlan();
    } catch (e) {
      console.error('updatePlanStatus failed', e);
    }
  },

  onPause() {
    wx.showModal({
      title: '暂停这个计划？',
      content: '暂停不等于失败，之后随时可以重新开始。',
      confirmText: '暂停',
      success: (res) => {
        if (res.confirm) {
          this.updatePlanStatus({ status: 'paused', paused_at: wx.cloud.database().serverDate() }, '已暂停');
        }
      },
    });
  },

  onEnd() {
    wx.showModal({
      title: '结束这个计划？',
      content: '结束一个计划也是一种清醒的决定，不是失败。',
      confirmText: '结束',
      confirmColor: '#b5703b',
      success: (res) => {
        if (res.confirm) {
          this.updatePlanStatus({ status: 'ended', ended_at: wx.cloud.database().serverDate() }, '已结束');
        }
      },
    });
  },

  onResume() {
    this.updatePlanStatus({ status: 'active', paused_at: null }, '重新开始');
  },

  onDelete() {
    wx.showModal({
      title: '删除这条计划记录？',
      content: '这个计划相关的所有中断和恢复记录都会被永久删除，无法恢复。',
      confirmText: '删除',
      confirmColor: '#c0392b',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await callFunction('manageMyData', { action: 'deletePlan', targetId: this.data.id }, { loadingText: '正在删除…' });
          wx.showToast({ title: '已删除', icon: 'none' });
          setTimeout(() => wx.navigateBack(), 600);
        } catch (e) {
          console.error('delete plan failed', e);
        }
      },
    });
  },
});
