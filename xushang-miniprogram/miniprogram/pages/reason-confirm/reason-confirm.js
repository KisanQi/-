const { callFunction } = require('../../utils/cloud.js');
const { REASON_TYPES } = require('../../utils/constants.js');

Page({
  data: {
    interruptionId: '',
    planId: '',
    availableMinutes: null,
    originalReasons: [],
    reasons: [], // { type, label, confidence, checked }
    addableReasons: [],
    submitting: false,
  },

  onLoad(query) {
    this.setData({
      interruptionId: query.interruptionId,
      planId: query.planId,
      availableMinutes: query.availableMinutes ? Number(query.availableMinutes) : null,
    });

    const eventChannel = this.getOpenerEventChannel();
    if (eventChannel && eventChannel.on) {
      eventChannel.on('acceptReasons', (data) => {
        const reasons = (data.reasons || []).map((r) => ({ ...r, checked: true }));
        this.setData({ reasons, originalReasons: data.reasons || [] });
        this.refreshAddable();
      });
    }
  },

  refreshAddable() {
    const usedTypes = this.data.reasons.map((r) => r.type);
    this.setData({ addableReasons: REASON_TYPES.filter((r) => usedTypes.indexOf(r.type) === -1) });
  },

  onToggleReason(e) {
    const index = Number(e.currentTarget.dataset.index);
    const reasons = this.data.reasons.slice();
    reasons[index] = { ...reasons[index], checked: !reasons[index].checked };
    this.setData({ reasons });
  },

  onAddReason() {
    if (!this.data.addableReasons.length) {
      wx.showToast({ title: '已经没有更多可添加的原因了', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: this.data.addableReasons.map((r) => r.label),
      success: (res) => {
        const picked = this.data.addableReasons[res.tapIndex];
        const reasons = this.data.reasons.concat([{ type: picked.type, label: picked.label, confidence: null, checked: true }]);
        this.setData({ reasons });
        this.refreshAddable();
      },
    });
  },

  buildConfirmedReasons() {
    return this.data.reasons.filter((r) => r.checked).map((r) => ({ type: r.type, label: r.label, confidence: r.confidence }));
  },

  async proceedWithReasons(confirmedReasons) {
    if (this.data.submitting) return;
    if (!confirmedReasons.length) {
      wx.showToast({ title: '至少保留一个原因，或直接跳过', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const res = await callFunction('confirmReasonAndGenerate', {
        interruptionId: this.data.interruptionId,
        confirmedReasons,
        availableMinutes: this.data.availableMinutes,
      }, { loadingText: '正在生成恢复动作…' });
      this.setData({ submitting: false });
      wx.redirectTo({ url: `/pages/recovery-card/recovery-card?id=${res.recoveryActionId}` });
    } catch (e) {
      this.setData({ submitting: false });
    }
  },

  onConfirm() {
    this.proceedWithReasons(this.buildConfirmedReasons());
  },

  onSkip() {
    const original = this.data.originalReasons.map((r) => ({ type: r.type, label: r.label, confidence: r.confidence }));
    this.proceedWithReasons(original);
  },
});
