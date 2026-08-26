# 数据库设计（微信云开发 · 云数据库）

对应产品方案第 11 节，并针对 MVP 做了一些简化（合并/去掉了 MVP 用不到的字段）。

在微信开发者工具的"云开发控制台 -> 数据库"里手动创建以下 6 个集合，
**权限都设置为"仅创建者可读写"**（除非特别说明）。这样客户端可以直接用
`wx.cloud.database()` 安全地读取"自己的"数据，写操作和跨集合的复杂逻辑
则统一走云函数（用管理员权限，并显式校验 `_openid` 归属）。

## users

| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 等于 openid，由 ensureUser 云函数写入 |
| wechat_openid | string | 冗余存一份，方便查询 |
| nickname | string | 用户自己填写，可为空 |
| timezone | string | 默认 `Asia/Shanghai` |
| created_at / last_active_at | date | |
| privacy_consent_version | string | 隐私条款版本号 |
| notification_permission | string | 预留，暂未强制使用 |
| onboarding_done | bool | 预留字段；MVP 实际用本地 storage 的 `onboarding_done` 判断首次使用，服务端字段暂未消费 |

## plans

| 字段 | 类型 | 说明 |
|---|---|---|
| _openid | string | 归属用户 |
| title | string | 计划名称（新建时默认取自中断描述前 20 字） |
| category | string | study / exercise / creation / work / routine / other |
| original_target | string | 原计划强度描述，MVP 允许为空 |
| minimum_version | string | 预留（P1：用户自定义最小版本），MVP 未在 UI 暴露编辑入口 |
| status | string | active / interrupted / recovering / paused / ended |
| created_at / updated_at / paused_at / ended_at | date | |
| interruption_count / recovery_count | int | |
| last_action_at | date | |

索引建议：`_openid + updated_at`（降序）。

## interruptions

| 字段 | 类型 | 说明 |
|---|---|---|
| _openid, plan_id | string | |
| description | string | 用户填写的中断描述 |
| interruption_duration | string | today / 1_2_days / 3_7_days / 1_4_weeks / longer / unclear |
| situation | string | 问题三的选项 key |
| current_energy | string\|null | low / medium / high，MVP 里不单独询问，通常为 null |
| available_minutes | number\|null | |
| continue_intention | string | yes / unsure |
| identified_reasons | array | 规则引擎给出的初步分类 `[{type,label,confidence}]` |
| user_confirmed_reasons | array\|null | 用户确认/修改后的原因 |
| created_at | date | |

**注意**：命中安全关键词（12.1）的中断不会落库到这张表，`submitInterruption`
云函数会在分类之前拦截并直接返回 `riskFlagged:true`。

## recovery_actions

| 字段 | 类型 | 说明 |
|---|---|---|
| _openid, plan_id, interruption_id | string | |
| category | string | 用于阶梯匹配的计划分类 |
| rung | number | 当前阶梯档位 0-3，对应 ruleEngine.js 的 LADDERS |
| using_flavor | bool | 是否处于"换一个"状态 |
| action_title / action_description | string | |
| estimated_minutes | number | |
| completion_rule | string | |
| risk_behavior_text | string | 6.4 高风险行为提醒 |
| reason_type | string | 生成动作时采用的主要原因（A-G） |
| source_type | string | 目前恒为 `rule_template`，为未来接入 AI 改写预留 |
| scheduled_at | date\|null | |
| subscribed | bool | 用户是否同意了订阅消息授权 |
| notify_execute_sent / notify_feedback_sent | bool | 定时触发器用的幂等标记 |
| status | string | pending / scheduled / completed / not_completed / cancelled |
| created_at / completed_at | date | |

索引建议：
- `_openid + created_at`（降序，首页"上次恢复"）
- `status + subscribed + notify_execute_sent + scheduled_at`（notifyDue 定时任务用，见下方说明）
- `status + subscribed + notify_feedback_sent + scheduled_at`

> `notifyDue` 云函数用管理员权限跨用户查询到期任务，因此它依赖的这两个复合索引
> 需要额外建立（不受"仅创建者可读写"限制，因为查询发生在云函数里）。

## recovery_feedback

| 字段 | 类型 | 说明 |
|---|---|---|
| _openid, recovery_action_id | string | |
| completion_status | string | 见 `utils/constants.js` 的 COMPLETION_STATUS_OPTIONS |
| helpfulness_score | string\|null | 见 HELPFULNESS_OPTIONS |
| created_at | date | |

## personal_strategies

| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | `${openid}_${strategy_type}`，用于幂等 upsert |
| _openid | string | |
| strategy_type | string | tiny_action / small_action / flavor_swap / timing_now / timing_morning / timing_evening / timing_tomorrow |
| strategy_label | string | 展示文案 |
| applicable_category | string | 记录时所属的计划分类（MVP 未按分类拆分统计，仅供参考） |
| usage_count / completion_count / helpful_count / harmful_count | number | |
| last_used_at | date | |

「我的有效方法」页面按 `usage_count >= 3` 门槛 + 完成率/有帮助率的简单阈值，
在前端把每条策略分到"有效 / 无效 / 尚未确定"三组，避免样本不足时给出武断结论。

---

## 云函数环境变量（可选）

`notifyDue` 云函数读取以下环境变量作为订阅消息模板 ID（不设置则使用占位符，
定时任务会自动跳过发送，不会报错）：

- `XUSHANG_EXECUTE_TEMPLATE_ID`
- `XUSHANG_FEEDBACK_TEMPLATE_ID`

对应的客户端模板 ID 在 `miniprogram/utils/subscribeTemplates.js` 里维护，
两边必须填一致的值。
