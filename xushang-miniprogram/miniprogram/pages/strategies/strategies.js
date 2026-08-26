const MIN_SAMPLES = 3;

function classify(s) {
  if (s.usage_count < MIN_SAMPLES) return 'unclear';
  const completionRate = s.completion_count / s.usage_count;
  if (s.harmful_count > s.helpful_count || completionRate < 0.34) return 'ineffective';
  if (completionRate >= 0.6 && s.helpful_count >= s.harmful_count * 2) return 'effective';
  return 'unclear';
}

Page({
  data: {
    loading: true,
    hasEnoughData: false,
    effective: [],
    ineffective: [],
    unclear: [],
  },

  onShow() {
    this.loadStrategies();
  },

  async loadStrategies() {
    this.setData({ loading: true });
    try {
      const db = wx.cloud.database();
      const res = await db.collection('personal_strategies').orderBy('usage_count', 'desc').limit(50).get();
      const list = res.data.map((s) => ({
        ...s,
        group: classify(s),
        completionText: `使用 ${s.usage_count} 次，完成 ${s.completion_count} 次`,
      }));
      this.setData({
        loading: false,
        hasEnoughData: list.some((s) => s.usage_count >= MIN_SAMPLES),
        effective: list.filter((s) => s.group === 'effective'),
        ineffective: list.filter((s) => s.group === 'ineffective'),
        unclear: list.filter((s) => s.group === 'unclear'),
      });
    } catch (e) {
      console.error('loadStrategies failed', e);
      this.setData({ loading: false });
    }
  },
});
