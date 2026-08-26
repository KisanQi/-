/**
 * 订阅消息模板配置。
 *
 * 这两个模板 ID 必须由你在"微信公众平台 -> 小程序 -> 订阅消息 -> 公共模板库"
 * 里选用/申请后手动填入，本项目无法帮你自动申请（这是微信平台侧的人工/审核流程）。
 *
 * 建议搜索的模板类别关键词：
 *   EXECUTE_TEMPLATE_ID  -> "任务提醒" / "计划开始提醒" 类模板，字段建议映射：
 *       thing1 = 恢复动作标题, time2 = 执行时间, thing3 (可选) = 提示语
 *   FEEDBACK_TEMPLATE_ID -> "完成情况通知" / "打卡结果通知" 类模板，字段建议映射：
 *       thing1 = 恢复动作标题, phrase2 (可选) = 状态提示
 *
 * 也可以直接用环境变量覆盖（云函数 -> 环境变量），避免把模板 ID 硬编码进代码仓库。
 */
module.exports = {
  EXECUTE_TEMPLATE_ID: process.env.XUSHANG_EXECUTE_TEMPLATE_ID || 'REPLACE_WITH_EXECUTE_TEMPLATE_ID',
  FEEDBACK_TEMPLATE_ID: process.env.XUSHANG_FEEDBACK_TEMPLATE_ID || 'REPLACE_WITH_FEEDBACK_TEMPLATE_ID',
};
