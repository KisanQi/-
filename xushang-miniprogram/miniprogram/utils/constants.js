/**
 * 前端共用的枚举 / 文案表。修改选项时要同步检查云函数里的对应校验逻辑。
 */

const PLAN_CATEGORIES = [
  { value: 'study', label: '学习' },
  { value: 'exercise', label: '运动' },
  { value: 'creation', label: '创作' },
  { value: 'work', label: '工作/个人项目' },
  { value: 'routine', label: '作息与日常习惯' },
  { value: 'other', label: '其他' },
];

const DURATION_OPTIONS = [
  { value: 'today', label: '今天刚断' },
  { value: '1_2_days', label: '1～2 天' },
  { value: '3_7_days', label: '3～7 天' },
  { value: '1_4_weeks', label: '1～4 周' },
  { value: 'longer', label: '更久' },
  { value: 'unclear', label: '记不清' },
];

const SITUATION_OPTIONS = [
  { value: 'cant_start', label: '想继续，但启动不了' },
  { value: 'want_catch_up', label: '觉得落下太多，想补进度' },
  { value: 'too_hard', label: '觉得计划太难' },
  { value: 'low_energy', label: '最近精力不足' },
  { value: 'no_feedback', label: '看不到效果，不想做了' },
  { value: 'want_replan', label: '想重新制定一套计划' },
  { value: 'unsure_continue', label: '已经不确定是否还要继续' },
  { value: 'other', label: '其他' },
];

const AVAILABLE_MINUTES_OPTIONS = [
  { value: 5, label: '5 分钟左右' },
  { value: 10, label: '10 分钟左右' },
  { value: 30, label: '30 分钟左右' },
  { value: 60, label: '1 小时以上' },
  { value: null, label: '不确定' },
];

const ENERGY_OPTIONS = [
  { value: 'low', label: '偏低' },
  { value: 'medium', label: '一般' },
  { value: 'high', label: '还不错' },
];

const TIMING_OPTIONS = [
  { value: 'now', label: '现在' },
  { value: 'in_30_min', label: '30 分钟后' },
  { value: 'tonight', label: '今天晚上' },
  { value: 'tomorrow', label: '明天' },
  { value: 'custom', label: '自定义时间' },
];

const COMPLETION_STATUS_OPTIONS = [
  { value: 'completed_willing', label: '完成了，而且愿意继续' },
  { value: 'completed_resistant', label: '完成了，但仍然有阻力' },
  { value: 'not_completed_too_big', label: '没完成，动作还是太大' },
  { value: 'not_completed_bad_timing', label: '没完成，时间或场景不合适' },
  { value: 'not_completed_other_event', label: '没完成，出现了其他事情' },
  { value: 'paused', label: '我决定暂时暂停' },
  { value: 'ended', label: '我决定结束这个计划' },
];

const HELPFULNESS_OPTIONS = [
  { value: 'clear_help', label: '明显有帮助' },
  { value: 'some_help', label: '有一点帮助' },
  { value: 'no_help', label: '没有帮助' },
  { value: 'more_pressure', label: '反而增加了压力' },
  { value: 'unsure', label: '暂时无法判断' },
];

// 与云函数 ruleEngine.js 的 REASON_LABELS 保持一致，用于"添加一个原因"的选择列表。
const REASON_TYPES = [
  { type: 'A', label: '目标强度偏高' },
  { type: 'B', label: '精力或现实资源不足' },
  { type: 'C', label: '缺少正反馈' },
  { type: 'D', label: '想一次性补回落下的进度' },
  { type: 'E', label: '启动阻力，知道要做但开始不了' },
  { type: 'F', label: '目标的价值或优先级发生了变化' },
  { type: 'G', label: '出现了计划外的外部事件' },
];

const PLAN_STATUS_LABELS = {
  active: '进行中',
  interrupted: '已中断',
  recovering: '恢复中',
  paused: '暂停',
  ended: '已结束',
};

// 客户端预检关键词，仅用于提升交互体验（提前给出提示），不作为唯一防线。
// 权威判定始终在云函数 submitInterruption 内的 safety.js 完成。
const RISK_HINT_WORDS = ['自杀', '想死', '不想活', '自残', '自伤', '割腕', '跳楼', '结束生命'];

function labelOf(list, value) {
  const found = list.find((i) => i.value === value);
  return found ? found.label : '';
}

module.exports = {
  PLAN_CATEGORIES,
  DURATION_OPTIONS,
  SITUATION_OPTIONS,
  AVAILABLE_MINUTES_OPTIONS,
  ENERGY_OPTIONS,
  TIMING_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  HELPFULNESS_OPTIONS,
  PLAN_STATUS_LABELS,
  REASON_TYPES,
  RISK_HINT_WORDS,
  labelOf,
};
