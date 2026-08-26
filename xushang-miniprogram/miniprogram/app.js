const { CLOUD_ENV_ID } = require('./envList.js');

App({
  globalData: {
    userProfile: null,
    cloudReady: false,
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }
    wx.cloud.init({
      env: CLOUD_ENV_ID,
      traceUser: true,
    });
    this.globalData.cloudReady = true;

    // 首次启动建档（对应 11.1 用户表 + 8.1 首次使用引导）。
    // 不阻塞启动：失败也不影响首页展示，页面里各功能各自处理云调用失败。
    wx.cloud
      .callFunction({ name: 'ensureUser' })
      .then((res) => {
        this.globalData.userProfile = res.result && res.result.profile;
      })
      .catch((err) => {
        console.error('ensureUser failed', err);
      });
  },
});
