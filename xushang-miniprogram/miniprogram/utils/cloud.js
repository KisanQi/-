/**
 * 云函数调用的统一封装：可选 loading、统一错误提示。
 */
function callFunction(name, data = {}, opts = {}) {
  const { loading = true, loadingText = '处理中…', toastOnError = true } = opts;
  if (loading) {
    wx.showLoading({ title: loadingText, mask: true });
  }
  return wx.cloud
    .callFunction({ name, data })
    .then((res) => {
      if (loading) wx.hideLoading();
      return res.result;
    })
    .catch((err) => {
      if (loading) wx.hideLoading();
      console.error(`cloud function [${name}] failed`, err);
      if (toastOnError) {
        wx.showToast({ title: '网络似乎有点问题，请稍后重试', icon: 'none' });
      }
      throw err;
    });
}

module.exports = { callFunction };
