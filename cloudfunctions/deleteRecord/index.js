/**
 * 云函数 deleteRecord — 删除一条收支记录
 * 删除时同步回退该分类的已消费额度
 * @param {string} event.recordId - 要删除的记录 _id
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const { recordId } = event;

  if (!recordId) {
    return { errMsg: '缺少 recordId 参数', code: -1 };
  }

  try {
    // 先查出该记录，用于回退分类已消费额度
    const recordRes = await db.collection('records').doc(recordId).get();
    const record = recordRes.data;

    // 校验：只能删除自己的记录
    if (!record || record._openid !== OPENID) {
      return { errMsg: '记录不存在或无权操作', code: -1 };
    }

    // 删除记录
    await db.collection('records').doc(recordId).remove();

    // 如果是支出类型，回退该分类的已消费额度
    if (record.type === 'expense' && record.category && record.month) {
      await rollbackCategorySpent(OPENID, record.month, record.category, record.amount, db);
    }

    return { code: 0, msg: '删除成功' };
  } catch (err) {
    console.error('删除记录失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};

/**
 * 回退分类已消费额度
 */
async function rollbackCategorySpent(openId, month, categoryName, amount, db) {
  try {
    const _ = db.command;
    const configRes = await db.collection('budget_config')
      .where({ _openid: openId, month })
      .limit(1)
      .get();

    if (configRes.data.length === 0) return;

    const config = configRes.data[0];
    const categories = config.categories || [];
    const idx = categories.findIndex(c => c.name === categoryName);
    if (idx === -1) return;

    const spentPath = `categories.${idx}.spent`;
    const updateObj = {};
    updateObj[spentPath] = _.inc(-amount);

    await db.collection('budget_config')
      .doc(config._id)
      .update({ data: updateObj });
  } catch (err) {
    console.error('回退分类额度失败:', err);
  }
}
