const { callFunction } = require('../../utils/cloud.js');
const {
  PLAN_CATEGORIES,
  DURATION_OPTIONS,
  SITUATION_OPTIONS,
  AVAILABLE_MINUTES_OPTIONS,
  RISK_HINT_WORDS,
} = require('../../utils/constants.js');

Page({
  data: {
    plans: [],
    selectedPlanId: '',
    isNewPlan: true,
    categories: PLAN_CATEGORIES,
    selectedCategory: '',
    description: '',
    durations: DURATION_OPTIONS,
    selectedDuration: '',
    situations: SITUATION_OPTIONS,
    selectedSituation: '',
    otherText: '',
    minutesOptions: AVAILABLE_MINUTES_OPTIONS,
    selectedMinutesIndex: -1,
    submitting: false,
    canSubmit: false,
  },

  onLoad(query) {
    if (query.planId) {
      this.setData({ selectedPlanId: query.planId, isNewPlan: false });
    }
    this.loadPlans();
  },

  async loadPlans() {
    if (!wx.cloud) return;
    try {
      const db = wx.cloud.database();
      const res = await db
        .collection('plans')
        .where({ status: db.command.neq('ended') })
        .orderBy('updated_at', 'desc')
        .limit(20)
        .get();
      this.setData({ plans: res.data });
    } catch (e) {
      console.error('loadPlans failed', e);
    }
  },

  onSelectPlan(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ selectedPlanId: id, isNewPlan: false });
    this.updateCanSubmit();
  },

  onSelectNewPlan() {
    this.setData({ selectedPlanId: '', isNewPlan: true });
    this.updateCanSubmit();
  },

  onSelectCategory(e) {
    this.setData({ selectedCategory: e.currentTarget.dataset.value });
    this.updateCanSubmit();
  },

  onDescriptionInput(e) {
    this.setData({ description: e.detail.value });
    this.updateCanSubmit();
  },

  onSelectDuration(e) {
    this.setData({ selectedDuration: e.currentTarget.dataset.value });
    this.updateCanSubmit();
  },

  onSelectSituation(e) {
    this.setData({ selectedSituation: e.currentTarget.dataset.value });
    this.updateCanSubmit();
  },

  onOtherTextInput(e) {
    this.setData({ otherText: e.detail.value });
  },

  onSelectMinutes(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({ selectedMinutesIndex: index });
  },

  updateCanSubmit() {
    const d = this.data;
    let ok = true;
    if (!d.description.trim()) ok = false;
    if (!d.selectedDuration) ok = false;
    if (!d.selectedSituation) ok = false;
    if (d.isNewPlan && !d.selectedCategory) ok = false;
    if (!d.isNewPlan && !d.selectedPlanId) ok = false;
    this.setData({ canSubmit: ok });
  },

  quickRiskCheck(text) {
    return RISK_HINT_WORDS.some((w) => text.includes(w));
  },

  async onSubmit() {
    if (!this.data.canSubmit || this.data.submitting) return;

    const combinedText = `${this.data.description} ${this.data.otherText}`;
    if (this.quickRiskCheck(combinedText)) {
      wx.redirectTo({ url: '/pages/safety/safety' });
      return;
    }

    this.setData({ submitting: true });

    const payload = {
      description: this.data.description.trim(),
      duration: this.data.selectedDuration,
      situation: this.data.selectedSituation,
      otherText: this.data.otherText.trim(),
      availableMinutes:
        this.data.selectedMinutesIndex >= 0
          ? this.data.minutesOptions[this.data.selectedMinutesIndex].value
          : null,
    };
    if (this.data.isNewPlan) {
      payload.newPlan = {
        title: this.data.description.trim().slice(0, 20),
        category: this.data.selectedCategory,
      };
    } else {
      payload.planId = this.data.selectedPlanId;
    }

    try {
      const res = await callFunction('submitInterruption', payload, { loadingText: '正在分析…' });
      this.setData({ submitting: false });

      if (res.riskFlagged) {
        wx.redirectTo({ url: '/pages/safety/safety' });
        return;
      }

      wx.navigateTo({
        url: `/pages/reason-confirm/reason-confirm?interruptionId=${res.interruptionId}&planId=${res.planId}&planCategory=${res.planCategory}&availableMinutes=${payload.availableMinutes || ''}`,
        success: (navRes) => {
          navRes.eventChannel.emit('acceptReasons', { reasons: res.reasons });
        },
      });
    } catch (e) {
      this.setData({ submitting: false });
    }
  },
});
