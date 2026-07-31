/**
 * 云函数 saveBudget — 保存/更新月度预算配置
 * @param {string}  event.month            - 月份标识 YYYY-MM
 * @param {number}  event.totalBudget       - 月度总额度
 * @param {number}  event.plannedSaving     - 月度计划储蓄额
 * @param {number}  event.dailyLimit        - 每日建议消费上限
 * @param {Array}   event.categories        - 支出分类配额数组 [{name, quota, icon, color}]
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const { month, totalBudget, plannedSaving, dailyLimit, categories } = event;

  if (!month) {
    return { errMsg: '缺少 month 参数', code: -1 };
  }

  // 数据校验
  if (totalBudget !== undefined && (typeof totalBudget !== 'number' || totalBudget < 0)) {
    return { errMsg: '月度总额度须为非负数字', code: -1 };
  }
  if (plannedSaving !== undefined && (typeof plannedSaving !== 'number' || plannedSaving < 0)) {
    return { errMsg: '计划储蓄额须为非负数字', code: -1 };
  }
  if (plannedSaving > totalBudget) {
    return { errMsg: '计划储蓄额不能超过月度总额度', code: -1 };
  }

  // 计算当月可消费总额 = 月度总额度 - 月度计划储蓄额
  const availableBudget = (totalBudget || 0) - (plannedSaving || 0);

  const updateData = {
    month,
    totalBudget: totalBudget || 0,
    plannedSaving: plannedSaving || 0,
    availableBudget: Math.max(0, availableBudget),
    dailyLimit: dailyLimit || 0,
    categories: categories || [],
    updatedAt: db.serverDate()
  };

  try {
    // 查询是否已有该月份的配置
    const existing = await db.collection('budget_config')
      .where({ _openid: OPENID, month })
      .limit(1)
      .get();

    if (existing.data.length > 0) {
      // 更新已有配置
      await db.collection('budget_config')
        .doc(existing.data[0]._id)
        .update({ data: updateData });
      return { code: 0, msg: 'updated', _id: existing.data[0]._id };
    } else {
      // 新增配置
      updateData._openid = OPENID;
      updateData.createdAt = db.serverDate();
      const res = await db.collection('budget_config').add({ data: updateData });
      return { code: 0, msg: 'created', _id: res._id };
    }
  } catch (err) {
    console.error('保存预算配置失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};
