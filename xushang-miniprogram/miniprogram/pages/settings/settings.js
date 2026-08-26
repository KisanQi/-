const { callFunction } = require('../../utils/cloud.js');

Page({
  data: {
    nickname: '',
    exporting: false,
    deleting: false,
  },

  onShow() {
    this.loadProfile();
  },

  async loadProfile() {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('users').limit(1).get();
      if (res.data.length) {
        this.setData({ nickname: res.data[0].nickname || '' });
      }
    } catch (e) {
      console.error('loadProfile failed', e);
    }
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value });
  },

  async onSaveNickname() {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('users').limit(1).get();
      if (res.data.length) {
        await db.collection('users').doc(res.data[0]._id).update({ data: { nickname: this.data.nickname } });
        wx.showToast({ title: '已保存', icon: 'none' });
      }
    } catch (e) {
      console.error('save nickname failed', e);
    }
  },

  async onExport() {
    if (this.data.exporting) return;
    this.setData({ exporting: true });
    try {
      const res = await callFunction('manageMyData', { action: 'exportAll' }, { loadingText: '正在整理数据…' });
      const json = JSON.stringify(res.data, null, 2);
      wx.setClipboardData({
        data: json,
        success: () => {
          wx.showModal({
            title: '已复制到剪贴板',
            content: '你的数据已经整理成 JSON 格式并复制到剪贴板，可以粘贴保存到任意笔记或文件里。',
            showCancel: false,
          });
        },
      });
    } catch (e) {
      console.error('export failed', e);
    } finally {
      this.setData({ exporting: false });
    }
  },

  onDeleteAll() {
    wx.showModal({
      title: '注销并删除全部数据？',
      content: '你的所有计划、中断记录、恢复动作和个人方法都会被永久删除，无法恢复。',
      confirmText: '确认删除',
      confirmColor: '#c0392b',
      success: (res) => {
        if (res.confirm) this.doDeleteAll();
      },
    });
  },

  async doDeleteAll() {
    if (this.data.deleting) return;
    this.setData({ deleting: true });
    try {
      await callFunction('manageMyData', { action: 'deleteAll' }, { loadingText: '正在删除…' });
      wx.removeStorageSync('onboarding_done');
      wx.showToast({ title: '已删除全部数据', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/onboarding/onboarding' }), 800);
    } catch (e) {
      console.error('delete all failed', e);
      this.setData({ deleting: false });
    }
  },
});
