const { callFunction } = require('../../utils/cloud.js');
const { COMPLETION_STATUS_OPTIONS, HELPFULNESS_OPTIONS } = require('../../utils/constants.js');

Page({
  data: {
    id: '',
    planId: '',
    actionTitle: '',
    loading: true,
    completionOptions: COMPLETION_STATUS_OPTIONS,
    selectedCompletion: '',
    needHelpfulness: false,
    helpfulnessOptions: HELPFULNESS_OPTIONS,
    selectedHelpfulness: '',
    submitting: false,
    stage: 'ask', // 'ask' | 'done'
    responseText: '',
    canRetrySmaller: false,
    retrying: false,
  },

  onLoad(query) {
    this.setData({ id: query.id });
    this.loadAction();
  },

  async loadAction() {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('recovery_actions').doc(this.data.id).get();
      this.setData({ loading: false, actionTitle: res.data.action_title, planId: res.data.plan_id });
    } catch (e) {
      console.error('loadAction failed', e);
      this.setData({ loading: false });
    }
  },

  onSelectCompletion(e) {
    const value = e.currentTarget.dataset.value;
    const needHelpfulness = value.indexOf('completed') === 0 || value.indexOf('not_completed') === 0;
    this.setData({ selectedCompletion: value, needHelpfulness, selectedHelpfulness: '' });
  },

  onSelectHelpfulness(e) {
    this.setData({ selectedHelpfulness: e.currentTarget.dataset.value });
  },

  canSubmit() {
    if (!this.data.selectedCompletion) return false;
    if (this.data.needHelpfulness && !this.data.selectedHelpfulness) return false;
    return true;
  },

  async onSubmit() {
    if (!this.canSubmit() || this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      const res = await callFunction('submitFeedback', {
        recoveryActionId: this.data.id,
        completionStatus: this.data.selectedCompletion,
        helpfulnessScore: this.data.needHelpfulness ? this.data.selectedHelpfulness : null,
      });
      this.setData({
        submitting: false,
        stage: 'done',
        responseText: res.responseText,
        canRetrySmaller: res.canRetrySmaller,
      });
    } catch (e) {
      this.setData({ submitting: false });
    }
  },

  async onRetrySmaller() {
    if (this.data.retrying) return;
    this.setData({ retrying: true });
    try {
      await callFunction('adjustRecoveryAction', { recoveryActionId: this.data.id, op: 'shrink' });
      wx.redirectTo({ url: `/pages/recovery-card/recovery-card?id=${this.data.id}` });
    } catch (e) {
      this.setData({ retrying: false });
    }
  },

  onGoPlan() {
    wx.redirectTo({ url: `/pages/plan-detail/plan-detail?id=${this.data.planId}` });
  },

  onGoHome() {
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
