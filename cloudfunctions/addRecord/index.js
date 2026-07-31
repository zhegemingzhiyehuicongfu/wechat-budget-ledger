/**
 * 云函数 addRecord — 新增一条收支记录
 * @param {string}  event.type        - 类型：'income' | 'expense'
 * @param {number}  event.amount      - 金额（元）
 * @param {string}  event.category    - 消费分类名称
 * @param {string}  event.note        - 文字备注
 * @param {string}  event.recordDate  - 记账日期 YYYY-MM-DD
 * @param {string}  event.month       - 所属月份 YYYY-MM
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const { type, amount, category, note, recordDate, month } = event;

  // ========== 参数校验 ==========
  if (!type || !['income', 'expense'].includes(type)) {
    return { errMsg: 'type 必须为 income 或 expense', code: -1 };
  }
  if (!amount || typeof amount !== 'number' || amount <= 0) {
    return { errMsg: '金额必须为正数', code: -1 };
  }
  if (!recordDate) {
    return { errMsg: '缺少记账日期', code: -1 };
  }
  if (!month) {
    return { errMsg: '缺少所属月份', code: -1 };
  }

  try {
    // 构建记录对象
    const record = {
      _openid: OPENID,
      type,           // 'income' 或 'expense'
      amount,         // 金额
      category: category || '',  // 消费分类（支出时必填）
      note: note || '',
      recordDate,     // YYYY-MM-DD
      month,          // YYYY-MM
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    };

    const res = await db.collection('records').add({ data: record });

    // 如果是支出，更新该分类的已用额度（在 budget_config 中维护）
    if (type === 'expense' && category) {
      await updateCategorySpent(OPENID, month, category, amount, db);
    }

    return {
      code: 0,
      msg: '记账成功',
      _id: res._id,
      record: { ...record, _id: res._id }
    };
  } catch (err) {
    console.error('添加记录失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};

/**
 * 更新分类已消费额度（原子操作）
 * 在 budget_config.categories 数组中找到对应分类，累加 spent 字段
 */
async function updateCategorySpent(openId, month, categoryName, amount, db) {
  try {
    const _ = db.command;
    // 使用数组更新操作符，精准更新指定分类的 spent
    const configRes = await db.collection('budget_config')
      .where({ _openid: openId, month })
      .limit(1)
      .get();

    if (configRes.data.length === 0) return; // 无预算配置则跳过

    const config = configRes.data[0];
    const categories = config.categories || [];

    const idx = categories.findIndex(c => c.name === categoryName);
    if (idx === -1) return; // 分类不存在则跳过

    // 构建更新路径：categories.[idx].spent
    const spentPath = `categories.${idx}.spent`;
    const updateObj = {};
    updateObj[spentPath] = _.inc(amount);

    await db.collection('budget_config')
      .doc(config._id)
      .update({ data: updateObj });
  } catch (err) {
    console.error('更新分类已消费额度失败:', err);
    // 不影响主流程，仅记录日志
  }
}
