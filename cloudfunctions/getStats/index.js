/**
 * 云函数 getStats — 获取月度统计数据
 * 返回：当月总收入、总支出、账面储蓄、分类支出明细、每日支出明细
 * @param {string} event.month - 月份 YYYY-MM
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
    // ========== 1. 获取预算配置 ==========
    const budgetRes = await db.collection('budget_config')
      .where({ _openid: OPENID, month })
      .limit(1)
      .get();

    const budgetConfig = budgetRes.data.length > 0 ? budgetRes.data[0] : null;

    // ========== 2. 获取该月所有记录 ==========
    const MAX_RECORDS = 500;
    const recordsRes = await db.collection('records')
      .where({ _openid: OPENID, month })
      .orderBy('createdAt', 'desc')
      .limit(MAX_RECORDS)
      .get();

    const records = recordsRes.data || [];

    // ========== 3. 分类汇总 ==========
    let totalIncome = 0;
    let totalExpense = 0;
    const categoryStats = {};   // { 分类名: { quota, spent, ... } }
    const dailyStats = {};      // { 日期: { income, expense } }

    records.forEach(record => {
      if (record.type === 'income') {
        totalIncome += record.amount;
      } else if (record.type === 'expense') {
        totalExpense += record.amount;

        // 分类统计
        const cat = record.category || '其他';
        if (!categoryStats[cat]) {
          categoryStats[cat] = { name: cat, spent: 0, quota: 0 };
        }
        categoryStats[cat].spent += record.amount;
      }

      // 每日统计
      const day = record.recordDate;
      if (!dailyStats[day]) {
        dailyStats[day] = { date: day, income: 0, expense: 0 };
      }
      if (record.type === 'income') {
        dailyStats[day].income += record.amount;
      } else {
        dailyStats[day].expense += record.amount;
      }
    });

    // 合并配额信息（从预算配置中读取）
    if (budgetConfig && budgetConfig.categories) {
      budgetConfig.categories.forEach(cat => {
        if (categoryStats[cat.name]) {
          categoryStats[cat.name].quota = cat.quota || 0;
          categoryStats[cat.name].color = cat.color || '#0D9488';
          categoryStats[cat.name].icon = cat.icon || '';
        } else {
          // 有配额但本月无支出的分类也展示
          categoryStats[cat.name] = {
            name: cat.name,
            spent: 0,
            quota: cat.quota || 0,
            color: cat.color || '#0D9488',
            icon: cat.icon || ''
          };
        }
      });
    }

    // ========== 4. 计算可用预算 ==========
    const plannedSaving = budgetConfig ? (budgetConfig.plannedSaving || 0) : 0;
    const totalBudget = budgetConfig ? (budgetConfig.totalBudget || 0) : 0;
    const availableBudget = budgetConfig ? (budgetConfig.availableBudget || 0) : 0;
    const remainingBudget = availableBudget - totalExpense;
    const dailyLimit = budgetConfig ? (budgetConfig.dailyLimit || 0) : 0;

    // 计算累计储蓄总额（所有月份计划储蓄之和）
    const allSavingsRes = await db.collection('budget_config')
      .where({ _openid: OPENID })
      .get();
    const totalSavings = (allSavingsRes.data || []).reduce(
      (sum, cfg) => sum + (cfg.plannedSaving || 0), 0
    );

    // ========== 5. 超支预警计算 ==========
    // 优先使用预算周期截止日计算剩余天数，否则按自然月计算
    const now = new Date();
    let remainingDays;
    if (budgetConfig && budgetConfig.cycleEnd) {
      // 基于预算周期截止日计算剩余天数（含今天）
      const endParts = budgetConfig.cycleEnd.split('-').map(Number);
      const endDate = new Date(endParts[0], endParts[1] - 1, endParts[2]);
      const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffMs = endDate.getTime() - todayDate.getTime();
      remainingDays = Math.max(1, Math.floor(diffMs / 86400000) + 1);
    } else {
      // 按自然月计算
      const [year, mon] = month.split('-').map(Number);
      const daysInMonth = new Date(year, mon, 0).getDate();
      const today = now.getDate();
      remainingDays = Math.max(1, daysInMonth - today);
    }

    // 若已超支，计算后续每日需压缩金额
    let dailyCompression = 0;
    if (remainingBudget < 0) {
      dailyCompression = Math.ceil(Math.abs(remainingBudget) / remainingDays);
    }

    // 超支时计算每日平均可支出金额（基于总额度，给用户一个可参考的日均花销建议）
    const dailyAffordable = remainingBudget < 0
      ? Math.max(0, Math.round(((totalBudget - totalExpense) / remainingDays) * 100) / 100)
      : 0;

    // 超过配额的分类
    const overQuotaCategories = Object.values(categoryStats)
      .filter(cat => cat.quota > 0 && cat.spent > cat.quota)
      .map(cat => ({
        ...cat,
        overAmount: cat.spent - cat.quota
      }));

    // 超支的日期（单日消费 > 每日建议上限）
    const overDailyLimitDates = Object.values(dailyStats)
      .filter(d => d.expense > dailyLimit && dailyLimit > 0)
      .map(d => ({
        ...d,
        overAmount: d.expense - dailyLimit
      }));

    return {
      code: 0,
      data: {
        month,
        // 金额汇总
        totalIncome: Math.round(totalIncome * 100) / 100,
        totalExpense: Math.round(totalExpense * 100) / 100,
        totalBudget,
        plannedSaving,
        availableBudget,
        remainingBudget: Math.round(remainingBudget * 100) / 100,
        dailyLimit,
        totalSavings: Math.round(totalSavings * 100) / 100,

        // 分类详情
        categoryStats: Object.values(categoryStats),

        // 每日详情
        dailyStats: Object.values(dailyStats).sort((a, b) => a.date.localeCompare(b.date)),

        // 预警数据
        overQuotaCategories,
        overDailyLimitDates,
        dailyCompression,
        dailyAffordable,
        remainingDays,

        // 预算配置
        budgetConfig
      }
    };
  } catch (err) {
    console.error('获取统计数据失败:', err);
    return { errMsg: err.message, code: -1 };
  }
};
