Page({
  onStart() {
    wx.setStorageSync('onboarding_done', true);
    wx.redirectTo({ url: '/pages/index/index' });
  },
});
