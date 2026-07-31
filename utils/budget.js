/**
 * 预算计算工具模块 — 纯函数，不依赖任何外部状态
 * 实现核心预算规则、超支预警、每日建议额度等计算逻辑
 */

/**
 * 计算当月可消费总额
 * 公式：当月可消费总额 = 月度总额度 - 月度计划储蓄额
 * @param {number} totalBudget   - 月度总额度
 * @param {number} plannedSaving - 月度计划储蓄额
 * @returns {number} 当月可消费总额
 */
function calcAvailableBudget(totalBudget, plannedSaving) {
  return Math.max(0, (totalBudget || 0) - (plannedSaving || 0));
}

/**
 * 计算每日建议消费上限
 * 按当月剩余天数均分可消费余额
 * @param {number} availableBudget - 当月可消费总额
 * @param {number} spentSoFar       - 本月已消费总额
 * @param {string} month            - 月份 YYYY-MM
 * @returns {object} { dailyLimit, remainingDays, today }
 */
function calcDailyLimit(availableBudget, spentSoFar, month) {
  const now = new Date();
  const [year, mon] = month.split('-').map(Number);
  const daysInMonth = new Date(year, mon, 0).getDate(); // 当月总天数
  const today = now.getDate();
  const remainingDays = Math.max(1, daysInMonth - today + 1); // 含今天

  const remaining = Math.max(0, availableBudget - (spentSoFar || 0));
  const dailyLimit = Math.round((remaining / remainingDays) * 100) / 100;

  return {
    dailyLimit,
    remainingDays,
    today,
    daysInMonth
  };
}

/**
 * 计算超支后的每日压缩金额
 * @param {number} remainingBudget - 剩余可消费金额（可能为负）
 * @param {number} remainingDays   - 当月剩余天数
 * @returns {number} 每日需要压缩的金额（非负）
 */
function calcDailyCompression(remainingBudget, remainingDays) {
  if (remainingBudget >= 0) return 0;
  return Math.ceil(Math.abs(remainingBudget) / Math.max(1, remainingDays));
}

/**
 * 计算超支后剩余天数内每日平均可支出金额
 * 基于月度总额度（含计划储蓄）与已消费金额的差值均分
 * 让用户在超支时了解后续每日还能花多少来尽量平衡预算
 * @param {number} totalBudget   - 月度总额度（含计划储蓄）
 * @param {number} totalExpense  - 本月已消费总额
 * @param {number} remainingDays - 当月剩余天数
 * @returns {number} 每日平均可支出金额（非负，保留两位小数）
 */
function calcDailyAffordable(totalBudget, totalExpense, remainingDays) {
  const remaining = Math.max(0, (totalBudget || 0) - (totalExpense || 0));
  return Math.round((remaining / Math.max(1, remainingDays)) * 100) / 100;
}

/**
 * 检查分类是否超支
 * @param {Array}  categories - 分类列表 [{name, quota, spent}]
 * @returns {Array} 超支分类列表 [{name, quota, spent, overAmount}]
 */
function checkCategoryOverQuota(categories) {
  if (!categories || !categories.length) return [];
  return categories
    .filter(cat => cat.quota > 0 && cat.spent > cat.quota)
    .map(cat => ({
      ...cat,
      overAmount: Math.round((cat.spent - cat.quota) * 100) / 100
    }));
}

/**
 * 检查单日消费是否超建议额度
 * @param {Array}  dailyStats - 每日统计 [{date, expense}]
 * @param {number} dailyLimit  - 每日建议消费上限
 * @returns {Array} 超支日期列表
 */
function checkDailyOverLimit(dailyStats, dailyLimit) {
  if (!dailyLimit || dailyLimit <= 0 || !dailyStats || !dailyStats.length) return [];
  return dailyStats
    .filter(d => d.expense > dailyLimit)
    .map(d => ({
      ...d,
      overAmount: Math.round((d.expense - dailyLimit) * 100) / 100
    }));
}

/**
 * 格式化金额为显示字符串
 * @param {number} amount - 金额
 * @param {boolean} showSign - 是否显示正负号
 * @returns {string}
 */
function formatAmount(amount, showSign = false) {
  const fixed = Number(amount || 0).toFixed(2);
  if (showSign && Number(fixed) > 0) {
    return '+' + fixed;
  }
  return fixed;
}

/**
 * 获取当前月份标识 YYYY-MM
 * @returns {string}
 */
function getCurrentMonth() {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
}

/**
 * 获取当月总天数
 * @param {string} month - YYYY-MM
 * @returns {number}
 */
function getDaysInMonth(month) {
  const [year, mon] = month.split('-').map(Number);
  return new Date(year, mon, 0).getDate();
}

/**
 * 根据周期结束日期计算剩余天数（含今天，至少为 1）
 * @param {string} cycleEnd - 周期结束日期 YYYY-MM-DD
 * @returns {number}
 */
function calcCycleRemainingDays(cycleEnd) {
  const now = new Date();
  const endParts = cycleEnd.split('-').map(Number);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endDay = new Date(endParts[0], endParts[1] - 1, endParts[2]);
  const diffMs = endDay.getTime() - today.getTime();
  return Math.max(1, Math.floor(diffMs / 86400000) + 1);
}

/**
 * 根据周期计算每日建议消费上限（替代 calcDailyLimit 的周期版本）
 * @param {number} availableBudget - 可消费总额
 * @param {number} spentSoFar       - 已消费总额
 * @param {string} cycleEnd         - 周期结束日期 YYYY-MM-DD
 * @returns {object} { dailyLimit, remainingDays }
 */
function calcDailyLimitForCycle(availableBudget, spentSoFar, cycleEnd) {
  const remainingDays = calcCycleRemainingDays(cycleEnd);
  const remaining = Math.max(0, availableBudget - (spentSoFar || 0));
  const dailyLimit = Math.round((remaining / remainingDays) * 100) / 100;
  return { dailyLimit, remainingDays };
}

/**
 * 计算两个日期之间的总天数（含头尾）
 * @param {string} start - 起始日期 YYYY-MM-DD
 * @param {string} end   - 结束日期 YYYY-MM-DD
 * @returns {number}
 */
function calcDaysBetween(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  return Math.floor((e.getTime() - s.getTime()) / 86400000) + 1;
}

/**
 * 获取当月首日 YYYY-MM-DD
 * @returns {string}
 */
function getDefaultCycleStart() {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-01';
}

/**
 * 获取当月末日 YYYY-MM-DD
 * @returns {string}
 */
function getDefaultCycleEnd() {
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(daysInMonth).padStart(2, '0');
}

/**
 * 默认支出分类（首次使用时）
 */
const DEFAULT_CATEGORIES = [
  { name: '餐饮', quota: 0, spent: 0, color: '#0D9488', icon: 'food' },
  { name: '通勤', quota: 0, spent: 0, color: '#06B6D4', icon: 'transport' },
  { name: '刚需日用品', quota: 0, spent: 0, color: '#10B981', icon: 'daily' },
  { name: '娱乐消费', quota: 0, spent: 0, color: '#F59E0B', icon: 'entertain' },
  { name: '杂物采购', quota: 0, spent: 0, color: '#8B5CF6', icon: 'shopping' }
];

module.exports = {
  calcAvailableBudget,
  calcDailyLimit,
  calcDailyCompression,
  calcDailyAffordable,
  checkCategoryOverQuota,
  checkDailyOverLimit,
  formatAmount,
  getCurrentMonth,
  getDaysInMonth,
  calcCycleRemainingDays,
  calcDailyLimitForCycle,
  calcDaysBetween,
  getDefaultCycleStart,
  getDefaultCycleEnd,
  DEFAULT_CATEGORIES
};
