/**
 * 云函数 getRecords — 获取指定月份的账单记录列表
 * @param {string} event.month    - 月份 YYYY-MM
 * @param {number} event.pageSize - 每页条数，默认 50
 * @param {number} event.page     - 页码，从 1 开始，默认 1
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const { month, pageSize = 50, page = 1 } = event;

  if (!month) {
    return { errMsg: '缺少 month 参数', code: -1 };
  }

  const size = Math.min(pageSize, 100); // 单次最多 100 条
  const skip = (page - 1) * size;

  try {
    // 查询该用户该月份的记录，按创建时间倒序
    const res = await db.collection('records')
      .where({
        _openid: OPENID,
        month: month
      })
      .orderBy('createdAt', 'desc')
      .skip(skip)
      .limit(size)
      .get();

    // 获取总数
    const countRes = await db.collection('records')
      .where({
        _openid: OPENID,
        month: month
      })
      .count();

    return {
      code: 0,
      data: res.data,
      total: countRes.total,
      page,
      pageSize: size,
      hasMore: skip + size < countRes.total
    };
  } catch (err) {
    console.error('获取账单列表失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};
