const { PLAN_STATUS_LABELS, PLAN_CATEGORIES } = require('../../utils/constants.js');
const { formatRelative } = require('../../utils/format.js');

Page({
  data: {
    loading: true,
    plans: [],
  },

  onShow() {
    this.loadPlans();
  },

  categoryLabel(value) {
    const found = PLAN_CATEGORIES.find((c) => c.value === value);
    return found ? found.label : '其他';
  },

  async loadPlans() {
    this.setData({ loading: true });
    try {
      const db = wx.cloud.database();
      const res = await db.collection('plans').orderBy('updated_at', 'desc').limit(50).get();
      const plans = res.data.map((p) => ({
        ...p,
        statusLabel: PLAN_STATUS_LABELS[p.status] || p.status,
        categoryLabel: this.categoryLabel(p.category),
        updatedLabel: formatRelative(p.updated_at),
        needsRecovery: p.status === 'interrupted' || p.status === 'recovering',
      }));
      this.setData({ loading: false, plans });
    } catch (e) {
      console.error('loadPlans failed', e);
      this.setData({ loading: false });
    }
  },

  onTapPlan(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/plan-detail/plan-detail?id=${id}` });
  },

  onStart() {
    wx.navigateTo({ url: '/pages/interruption-input/interruption-input' });
  },
});
