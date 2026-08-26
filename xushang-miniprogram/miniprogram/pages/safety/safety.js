Page({
  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' }),
    });
  },

  onCallHotline() {
    wx.makePhoneCall({ phoneNumber: '12356' }).catch(() => {});
  },
});
