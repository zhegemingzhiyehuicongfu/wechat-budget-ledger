/**
 * 云函数 getBudget — 获取指定月份的预算配置
 * @param {string} event.month - 月份标识，格式 YYYY-MM
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const { month } = event;

  if (!month) {
    return { errMsg: '缺少 month 参数', code: -1 };
  }

  try {
    // 从 budget_config 集合中查询该用户该月份的预算配置
    const res = await db.collection('budget_config')
      .where({
        _openid: OPENID,
        month: month
      })
      .limit(1)
      .get();

    if (res.data.length > 0) {
      return { data: res.data[0], code: 0 };
    }

    // 未找到预算配置时，返回 null 让前端使用默认值
    return { data: null, code: 0 };
  } catch (err) {
    console.error('获取预算配置失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};
