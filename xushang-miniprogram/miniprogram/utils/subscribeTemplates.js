/**
 * 订阅消息模板 ID（客户端）。必须和 cloudfunctions/notifyDue/templates.js 里的
 * 值保持完全一致 —— 一个用于发起订阅授权（这里），一个用于实际发送（云函数）。
 *
 * 没有配置真实模板 ID 之前，"开启到点提醒"功能会自动跳过订阅授权弹窗，
 * 恢复卡本身仍然可以正常使用（只是不会有微信提醒）。
 */
module.exports = {
  EXECUTE_TEMPLATE_ID: 'REPLACE_WITH_EXECUTE_TEMPLATE_ID',
};

module.exports.isConfigured = function isConfigured() {
  return module.exports.EXECUTE_TEMPLATE_ID.indexOf('REPLACE_WITH') !== 0;
};
