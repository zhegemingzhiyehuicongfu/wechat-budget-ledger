/**
 * 首页 — 预算概览
 * 展示：当月可消费总额、已消费进度、每日建议上限、分类配额消耗、预警提示
 */
const cloud = require('../../utils/cloud.js');
const budgetUtil = require('../../utils/budget.js');
const util = require('../../utils/util.js');

Page({
  data: {
    // 预算核心数据
    month: '',
    totalBudget: 0,           // 月度总额度
    plannedSaving: 0,          // 月度计划储蓄
    availableBudget: 0,        // 当月可消费总额
    totalExpense: 0,           // 已消费总额
    remainingBudget: 0,        // 剩余可消费
    expensePercent: 0,         // 消费进度百分比

    // 每日建议
    dailyLimit: 0,             // 每日建议消费上限
    todayExpense: 0,           // 今日已消费
    remainingDays: 0,          // 剩余天数

    // 分类消耗（简略展示，最多5条）
    categoryList: [],

    // 四大统计卡片
    periodIncome: 0,            // 周期总收入（归入消费预算的收入）
    periodExpense: 0,           // 周期总消费
    totalSavings: 0,            // 周期累计储蓄（本期计划储蓄+划入储蓄）
    totalFunds: 0,              // 现有全部总资金（跨周期累积）

    // 预警
    showWarning: false,
    warningText: '',
    overQuotaCategories: [],   // 超配额分类
    dailyCompression: 0,       // 每日需压缩金额
    dailyAffordable: 0,        // 每日平均可支出金额（超支时使用）

    // 状态
    loading: true,
    hasBudget: false,          // 是否已设置预算

    // WXML 显示用（预计算，避免模板中调用 Math/toFixed）
    displayExpense: '0.00',
    displaySaving: '0.00',
    displayAvailable: '0.00',
    displayRemaining: '0.00',
    displayPercent: '0',
    displayDailyLimit: '0.00',
    displayTodayExpense: '0.00',
    displayOverDaily: '0.00',
    displayAbsRemaining: '0.00',
    displayCompression: '0.00',
    displayDailyAffordable: '0.00',
    displayRemainingDays: '0',
    displayPeriodIncome: '0.00',
    displayPeriodExpense: '0.00',
    displayTotalSavings: '0.00',
    displayTotalFunds: '0.00'
  },

  onLoad() {
    this.setData({ month: budgetUtil.getCurrentMonth() });
  },

  onShow() {
    this.loadOverviewData();
  },

  /**
   * 下拉刷新
   */
  onPullDownRefresh() {
    this.loadOverviewData().then(() => {
      wx.stopPullDownRefresh();
    });
  },

  /**
   * 加载概览数据
   */
  async loadOverviewData() {
    const month = this.data.month;
    util.showLoading('加载中...');

    try {
      // 并行获取预算配置和统计数据
      const [budgetRes, statsRes] = await Promise.all([
        cloud.getBudget(month).catch(() => ({ data: null })),
        cloud.getStats(month).catch(() => ({ data: null }))
      ]);

      const budgetConfig = budgetRes.data;
      const statsData = statsRes.data;

      if (!budgetConfig) {
        // 无预算配置，引导用户设置
        this.setData({
          loading: false,
          hasBudget: false,
          totalBudget: 0,
          plannedSaving: 0,
          availableBudget: 0
        });
        util.hideLoading();
        return;
      }

      // ===== 核心数据 =====
      const totalBudget = budgetConfig.totalBudget || 0;
      const plannedSaving = budgetConfig.plannedSaving || 0;
      const availableBudget = budgetConfig.availableBudget || 0;
      const totalExpense = statsData ? statsData.totalExpense : 0;
      const remainingBudget = availableBudget - totalExpense;
      const expensePercent = availableBudget > 0
        ? Math.min(100, Math.round((totalExpense / availableBudget) * 100))
        : 0;

      // ===== 每日建议 =====
      // 优先使用预算周期截止日计算剩余天数，否则按自然月计算
      const cycleEnd = budgetConfig.cycleEnd;
      const dailyInfo = cycleEnd
        ? budgetUtil.calcDailyLimitForCycle(availableBudget, totalExpense, cycleEnd)
        : budgetUtil.calcDailyLimit(availableBudget, totalExpense, month);
      const today = util.getToday();
      const todayStat = statsData && statsData.dailyStats
        ? statsData.dailyStats.find(d => d.date === today)
        : null;
      const todayExpense = todayStat ? todayStat.expense : 0;

      // ===== 四大统计卡片数据 =====
      const incomeKey = 'income_budget_' + month;
      const periodIncome = wx.getStorageSync(incomeKey) || 0;
      const periodExpense = totalExpense;
      // 本期储蓄 = 计划储蓄 + 本期归入储蓄的收入
      const periodSavings = (budgetConfig.plannedSaving || 0);

      // 现有全部总资金（跨周期累积；若未初始化则用历史储蓄汇总作为初始值）
      let totalFunds = wx.getStorageSync('total_funds');
      if (totalFunds === '' || totalFunds === undefined || totalFunds === null) {
        totalFunds = statsData ? (statsData.totalSavings || 0) : 0;
        wx.setStorageSync('total_funds', totalFunds);
      }

      // 超支自动扣减：若本月尚未处理过扣减，且剩余预算为负
      const deductedKey = 'overspend_deducted_' + month;
      if (remainingBudget < 0 && !wx.getStorageSync(deductedKey)) {
        const overspend = Math.abs(remainingBudget);
        const deduct = Math.min(overspend, totalFunds);
        totalFunds = Math.round((totalFunds - deduct) * 100) / 100;
        wx.setStorageSync('total_funds', Math.max(0, totalFunds));
        wx.setStorageSync(deductedKey, true);
      }

      // 跨周期结余归入：若周期已结束且有剩余，自动划入总资金
      const settledKey = 'cycle_settled_' + month;
      const ce = budgetConfig.cycleEnd;
      if (ce && remainingBudget > 0 && !wx.getStorageSync(settledKey)) {
        const today = util.getToday();
        if (cycleEnd < today) {
          totalFunds = Math.round((totalFunds + remainingBudget) * 100) / 100;
          wx.setStorageSync('total_funds', totalFunds);
          wx.setStorageSync(settledKey, true);
        }
      }

      // ===== 分类消耗 =====
      const categories = budgetConfig.categories || [];
      const categoryStats = statsData ? statsData.categoryStats : [];
      const categoryList = categories.map(cat => {
        const stat = categoryStats.find(s => s.name === cat.name) || { spent: 0 };
        const spent = stat.spent || 0;
        const quota = cat.quota || 0;
        return {
          name: cat.name,
          quota: quota,
          spent: spent,
          color: cat.color || '#0D9488',
          percent: quota > 0 ? Math.min(100, Math.round((spent / quota) * 100)) : 0,
          isOver: quota > 0 && spent > quota,
          displaySpent: spent.toFixed(2),
          displayQuota: quota.toFixed(2)
        };
      });

      // ===== 预警信息 =====
      const overQuotaCategories = categoryList.filter(c => c.isOver);
      const dailyCompression = budgetUtil.calcDailyCompression(remainingBudget, dailyInfo.remainingDays);
      // 超支时计算每日平均可支出金额（基于总额度，给用户一个可参考的日均花销建议）
      const dailyAffordable = remainingBudget < 0
        ? budgetUtil.calcDailyAffordable(totalBudget, totalExpense, dailyInfo.remainingDays)
        : dailyInfo.dailyLimit;

      let showWarning = false;
      let warningText = '';

      if (remainingBudget <= 0) {
        showWarning = true;
        warningText = '⚠️ 本周期可消费额度已用尽！剩余 ' + dailyInfo.remainingDays + ' 天，建议每日花销控制在 ' + dailyAffordable.toFixed(2) + ' 元左右';
      } else if (expensePercent >= 90) {
        showWarning = true;
        warningText = '⚠️ 本周期预算仅剩 ' + remainingBudget.toFixed(2) + ' 元（已用 ' + expensePercent + '%）';
      } else if (overQuotaCategories.length > 0) {
        showWarning = true;
        const names = overQuotaCategories.map(c => c.name).join('、');
        warningText = '⚠️ ' + names + ' 分类已超出月度配额';
      } else if (todayExpense > dailyInfo.dailyLimit && dailyInfo.dailyLimit > 0) {
        showWarning = true;
        warningText = '💡 今日消费已超过建议日均上限 ' + dailyInfo.dailyLimit.toFixed(2) + ' 元';
      }

      this.setData({
        loading: false,
        hasBudget: true,
        totalBudget,
        plannedSaving,
        availableBudget,
        totalExpense,
        remainingBudget,
        expensePercent,
        dailyLimit: dailyInfo.dailyLimit,
        todayExpense,
        remainingDays: dailyInfo.remainingDays,
        categoryList,
        overQuotaCategories,
        dailyCompression,
        dailyAffordable,
        showWarning,
        warningText,
        // WXML 显示用（预计算，避免模板中调用 Math/toFixed）
        displayExpense: totalExpense.toFixed(2),
        displaySaving: plannedSaving.toFixed(2),
        displayAvailable: availableBudget.toFixed(2),
        displayRemaining: remainingBudget.toFixed(2),
        displayPercent: String(expensePercent),
        displayDailyLimit: dailyInfo.dailyLimit.toFixed(2),
        displayTodayExpense: todayExpense.toFixed(2),
        displayOverDaily: (todayExpense - dailyInfo.dailyLimit).toFixed(2),
        displayAbsRemaining: Math.abs(remainingBudget).toFixed(2),
        displayCompression: dailyCompression.toFixed(2),
        displayDailyAffordable: dailyAffordable.toFixed(2),
        displayRemainingDays: String(dailyInfo.remainingDays),
        // 四大统计卡片
        periodIncome,
        periodExpense,
        totalSavings: periodSavings,
        totalFunds,
        displayPeriodIncome: periodIncome.toFixed(2),
        displayPeriodExpense: periodExpense.toFixed(2),
        displayTotalSavings: periodSavings.toFixed(2),
        displayTotalFunds: totalFunds.toFixed(2)
      });

      util.hideLoading();
    } catch (err) {
      console.error('加载概览数据失败:', err);
      util.hideLoading();
      util.showToast('加载失败，请下拉刷新重试');
      this.setData({ loading: false });
    }
  },

  /**
   * 跳转到记账页
   */
  goToRecord() {
    wx.switchTab({ url: '/pages/record/record' });
  },

  /**
   * 跳转到设置页
   */
  goToSettings() {
    wx.switchTab({ url: '/pages/settings/settings' });
  },

  /**
   * 跳转到账单列表
   */
  goToList() {
    wx.switchTab({ url: '/pages/list/list' });
  },

  /**
   * 跳转到统计页
   */
  goToStats() {
    wx.switchTab({ url: '/pages/stats/stats' });
  }
});
