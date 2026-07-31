/**
 * 统计页面 — 月度收支统计、分类占比图表、累计储蓄
 */
const cloud = require('../../utils/cloud.js');
const budgetUtil = require('../../utils/budget.js');
const util = require('../../utils/util.js');

Page({
  data: {
    month: '',
    currentMonth: '',         // 当前月份，用于禁用"下月"按钮
    loading: true,

    // 核心数据
    totalIncome: 0,
    totalExpense: 0,
    totalSavings: 0,           // 累计储蓄总额
    availableBudget: 0,
    remainingBudget: 0,

    // 分类占比数据
    categoryStats: [],         // [{name, spent, quota, color, percent}]
    hasCategoryData: false,

    // 每日消费趋势
    dailyStats: [],            // [{date, expense}]
    maxDailyExpense: 0,

    // 超支信息
    overQuotaCategories: [],
    dailyCompression: 0,
    dailyAffordable: 0,
    remainingDays: 0,
    budgetUsedPercent: 0,

    // WXML 显示用（预计算）
    displayIncome: '0.00',
    displayExpense: '0.00',
    displaySavings: '0.00',
    displayRemaining: '0.00',
    displayCompression: '0.00',
    displayDailyAffordable: '0.00',
    displayAbsRemaining: '0.00',
    displayRemainingDays: '0',
    displayBudgetPercent: '0'
  },

  onLoad() {
    const currentMonth = budgetUtil.getCurrentMonth();
    this.setData({ month: currentMonth, currentMonth });
  },

  onShow() {
    this.loadStats();
  },

  /**
   * 加载统计数据
   */
  async loadStats() {
    this.setData({ loading: true });

    try {
      const res = await cloud.getStats(this.data.month);
      const data = res.data;

      if (!data) {
        this.setData({ loading: false });
        return;
      }

      // ===== 分类占比计算 =====
      const categoryStats = (data.categoryStats || []).map(cat => {
        const spent = Math.round(cat.spent * 100) / 100;
        const percent = data.totalExpense > 0
          ? Math.round((cat.spent / data.totalExpense) * 1000) / 10
          : 0;
        const quota = cat.quota || 0;
        return {
          ...cat,
          spent,
          percent,
          displaySpent: spent.toFixed(2),
          displayQuota: quota.toFixed(2),
          displayOver: (spent > quota ? (spent - quota) : (quota - spent)).toFixed(2)
        };
      }).sort((a, b) => b.spent - a.spent);

      const hasCategoryData = categoryStats.some(c => c.spent > 0);

      // ===== 每日消费趋势 =====
      // 先算最大值（用原始数据），再映射（预计算 WXML 需要的 barHeight/barColor）
      const rawDaily = data.dailyStats || [];
      const maxDailyExpense = rawDaily.length > 0
        ? Math.max(...rawDaily.map(d => d.expense), 1)
        : 0;
      // 日均预算阈值：用于柱状图颜色判断
      const dailyThreshold = data.availableBudget > 0 ? data.availableBudget / 30 : 0;

      const dailyStats = rawDaily.map(d => {
        const expense = Math.round(d.expense * 100) / 100;
        return {
          ...d,
          expense,
          day: d.date ? d.date.substring(8) : '',
          // 预计算柱状图样式（WXML 不支持 / * 运算符）
          barHeight: maxDailyExpense > 0 ? (expense / maxDailyExpense * 100) : 0,
          barColor: expense > dailyThreshold ? 'var(--color-danger)' : 'var(--color-primary)'
        };
      });

      // ===== 预算使用百分比 =====
      const budgetUsedPercent = data.availableBudget > 0
        ? Math.min(100, Math.round((data.totalExpense / data.availableBudget) * 100))
        : 0;

      this.setData({
        loading: false,
        totalIncome: data.totalIncome,
        totalExpense: data.totalExpense,
        totalSavings: data.totalSavings,
        availableBudget: data.availableBudget,
        remainingBudget: data.remainingBudget,
        categoryStats,
        hasCategoryData,
        dailyStats,
        maxDailyExpense,
        overQuotaCategories: data.overQuotaCategories || [],
        dailyCompression: data.dailyCompression || 0,
        dailyAffordable: data.dailyAffordable || 0,
        remainingDays: data.remainingDays || 0,
        budgetUsedPercent,
        // WXML 显示用
        displayIncome: data.totalIncome.toFixed(2),
        displayExpense: data.totalExpense.toFixed(2),
        displaySavings: data.totalSavings.toFixed(2),
        displayRemaining: data.remainingBudget.toFixed(2),
        displayCompression: (data.dailyCompression || 0).toFixed(2),
        displayDailyAffordable: (data.dailyAffordable || 0).toFixed(2),
        displayAbsRemaining: Math.abs(data.remainingBudget).toFixed(2),
        displayRemainingDays: String(data.remainingDays || 0),
        displayBudgetPercent: String(budgetUsedPercent)
      });
    } catch (err) {
      console.error('加载统计失败:', err);
      util.showToast('加载失败');
      this.setData({ loading: false });
    }
  },

  /**
   * 月份切换
   */
  prevMonth() {
    const [year, mon] = this.data.month.split('-').map(Number);
    const newMonth = mon === 1
      ? `${year - 1}-12`
      : `${year}-${String(mon - 1).padStart(2, '0')}`;
    this.setData({ month: newMonth });
    this.loadStats();
  },

  nextMonth() {
    const [year, mon] = this.data.month.split('-').map(Number);
    const newMonth = mon === 12
      ? `${year + 1}-01`
      : `${year}-${String(mon + 1).padStart(2, '0')}`;
    const current = budgetUtil.getCurrentMonth();
    if (newMonth <= current) {
      this.setData({ month: newMonth });
      this.loadStats();
    }
  },

  /**
   * 分类进度条宽度计算（用于 WXML 内联样式）
   */
  getBarWidth(percent) {
    return Math.max(2, percent || 0);
  }
});
