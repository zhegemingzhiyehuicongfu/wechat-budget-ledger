/**
 * 记账页面 — 录入收入/支出
 * 支持选择类型、金额、分类、备注、日期
 */
const cloud = require('../../utils/cloud.js');
const budgetUtil = require('../../utils/budget.js');
const util = require('../../utils/util.js');

Page({
  data: {
    // 表单数据
    type: 'expense',        // 'income' | 'expense'
    amount: '',             // 金额（字符串，用于输入框绑定）
    category: '',           // 消费分类名称
    categoryIndex: -1,      // 分类选择索引
    note: '',               // 备注
    recordDate: '',         // 记账日期 YYYY-MM-DD

    // 预算配置（用于分类列表和超支检测）
    budgetConfig: null,
    categories: [],          // 可选的支出分类列表
    month: '',               // 所属月份

    // UI 状态
    submitting: false,
    showCategoryPicker: false,
    showDatePicker: false,
    showIncomeModal: false,      // 收入分流弹窗
    incomeAmount: 0,              // 待分配的收入金额（暂存）
    todayExpense: 0,         // 今日已消费金额
    dailyLimit: 0,           // 今日建议上限
    displayTodayExpense: '0.00',
    displayDailyLimit: '0.00'
  },

  onLoad() {
    const today = util.getToday();
    const month = budgetUtil.getCurrentMonth();

    // 预设默认分类，确保页面一打开就能正常使用（即使云函数延迟）
    const defaults = budgetUtil.DEFAULT_CATEGORIES.map(function (c) {
      return { name: c.name, color: c.color, quota: 0, icon: c.icon || '', spent: 0 };
    });

    this.setData({
      recordDate: today,
      month: month,
      categories: defaults,
      category: defaults[0].name,
      categoryIndex: 0
    });
  },

  onShow() {
    // 延迟加载数据，确保页面已完成首次渲染
    var self = this;
    setTimeout(function () {
      self.loadBudgetAndTodayData();
    }, 300);
  },

  /**
   * 加载预算配置和今日消费数据
   */
  async loadBudgetAndTodayData() {
    const month = this.data.month;

    try {
      const [budgetRes, statsRes] = await Promise.all([
        cloud.getBudget(month).catch(() => ({ data: null })),
        cloud.getStats(month).catch(() => ({ data: null }))
      ]);

      const budgetConfig = budgetRes.data;
      const categories = budgetConfig ? (budgetConfig.categories || []) : [];

      // 无预算配置时，使用默认分类（确保首次使用也能记账）
      if (categories.length === 0) {
        const defaults = budgetUtil.DEFAULT_CATEGORIES.map(function (c) {
          return { name: c.name, color: c.color, quota: 0, icon: c.icon || '', spent: 0 };
        });
        categories.push.apply(categories, defaults);
      }

      // 计算今日消费
      const statsData = statsRes.data;
      const today = this.data.recordDate;
      const dailyStats = statsData ? (statsData.dailyStats || []) : [];
      const todayStat = dailyStats.find(d => d.date === today);
      const todayExpense = todayStat ? todayStat.expense : 0;

      // 计算每日建议上限
      const availableBudget = budgetConfig ? (budgetConfig.availableBudget || 0) : 0;
      const totalExpense = statsData ? statsData.totalExpense : 0;
      const dailyInfo = budgetUtil.calcDailyLimit(availableBudget, totalExpense, month);

      this.setData({
        budgetConfig,
        categories,
        todayExpense,
        dailyLimit: dailyInfo.dailyLimit,
        displayTodayExpense: todayExpense.toFixed(2),
        displayDailyLimit: dailyInfo.dailyLimit.toFixed(2)
      });

      // 默认选中第一个分类
      if (categories.length > 0 && !this.data.category) {
        this.setData({
          category: categories[0].name,
          categoryIndex: 0
        });
      }
    } catch (err) {
      console.error('加载数据失败:', err);
    }
  },

  // ==================== 类型切换 ====================
  switchType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ type });
    // 切换为收入时清空分类选择
    if (type === 'income') {
      this.setData({ category: '', categoryIndex: -1 });
    } else if (this.data.categories.length > 0 && !this.data.category) {
      this.setData({
        category: this.data.categories[0].name,
        categoryIndex: 0
      });
    }
  },

  // ==================== 金额输入 ====================
  onAmountInput(e) {
    // 限制只能输入数字和小数点，最多两位小数
    let value = e.detail.value;
    value = value.replace(/[^\d.]/g, '');
    // 限制只有一个小数点
    const parts = value.split('.');
    if (parts.length > 2) {
      value = parts[0] + '.' + parts.slice(1).join('');
    }
    // 限制两位小数
    if (parts.length === 2 && parts[1].length > 2) {
      value = parts[0] + '.' + parts[1].substring(0, 2);
    }
    this.setData({ amount: value });
  },

  // 快捷金额（预设按钮）
  quickAmount(e) {
    const val = parseFloat(e.currentTarget.dataset.value);
    if (!isNaN(val)) {
      this.setData({ amount: String(val) });
    }
  },

  // ==================== 分类选择 ====================
  openCategoryPicker() {
    if (this.data.type === 'income') return; // 收入不需要分类
    if (this.data.categories.length === 0) {
      util.showToast('请先在设置中配置支出分类');
      return;
    }
    this.setData({ showCategoryPicker: true });
  },

  closeCategoryPicker() {
    this.setData({ showCategoryPicker: false });
  },

  selectCategory(e) {
    const index = e.currentTarget.dataset.index;
    const cat = this.data.categories[index];
    this.setData({
      category: cat.name,
      categoryIndex: index,
      showCategoryPicker: false
    });
  },

  // ==================== 日期选择 ====================
  onDateChange(e) {
    const newDate = e.detail.value;
    const month = newDate.substring(0, 7); // YYYY-MM
    this.setData({
      recordDate: newDate,
      month: month
    });
    // 日期变化后重新加载数据
    this.loadBudgetAndTodayData();
  },

  // ==================== 备注输入 ====================
  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  // ==================== 提交记账 ====================
  async submitRecord() {
    // 防重复提交
    if (this.data.submitting) return;

    const { type, amount, category, note, recordDate, month } = this.data;

    // ===== 表单校验 =====
    const amountVal = parseFloat(amount);
    if (!amount || isNaN(amountVal) || amountVal <= 0) {
      util.showToast('请输入有效金额');
      return;
    }

    if (type === 'expense' && !category) {
      util.showToast('请选择消费分类');
      return;
    }

    if (!recordDate) {
      util.showToast('请选择日期');
      return;
    }

    this.setData({ submitting: true });
    util.showLoading('保存中...');

    try {
      const res = await cloud.addRecord({
        type,
        amount: Math.round(amountVal * 100) / 100, // 保留两位小数
        category: type === 'expense' ? category : '',
        note: note.trim(),
        recordDate,
        month
      });

      if (res.code === 0) {
        // ===== 收入记账成功后弹窗选择资金归处 =====
        if (type === 'income') {
          this.setData({
            showIncomeModal: true,
            incomeAmount: amountVal,
            submitting: false
          });
          util.hideLoading();
          return;
        }

        // ===== 支出记账成功后的超支检查 =====
        await this.checkOverspendAfterRecord(type, amountVal);

        util.showToast('记账成功 ✓', 'success');

        // 清空表单
        this.setData({
          amount: '',
          note: '',
          submitting: false
        });

        // 刷新今日消费数据
        this.loadBudgetAndTodayData();
      }
    } catch (err) {
      console.error('记账失败:', err);
      util.showToast('记账失败，请重试');
      this.setData({ submitting: false });
    }

    util.hideLoading();
  },

  /**
   * 记账后检查是否触发超支预警
   */
  async checkOverspendAfterRecord(type, amountVal) {
    if (type !== 'expense') return;

    try {
      const month = this.data.month;
      const statsRes = await cloud.getStats(month);
      const statsData = statsRes.data;
      if (!statsData) return;

      // 1. 检查分类超支
      const selectedCat = this.data.category;
      if (selectedCat) {
        const catStat = statsData.categoryStats.find(s => s.name === selectedCat);
        const budgetCat = this.data.categories.find(c => c.name === selectedCat);
        if (catStat && budgetCat && budgetCat.quota > 0 && catStat.spent > budgetCat.quota) {
          wx.showModal({
            title: '分类超支提醒',
            content: `"${selectedCat}" 分类已超出月度配额 ${(catStat.spent - budgetCat.quota).toFixed(2)} 元。\n建议在其他分类中节省开支。`,
            showCancel: false,
            confirmText: '知道了'
          });
          return; // 只弹最严重的警告
        }
      }

      // 2. 检查单日超支
      const todayExpense = this.data.todayExpense + amountVal;
      if (this.data.dailyLimit > 0 && todayExpense > this.data.dailyLimit) {
        wx.showModal({
          title: '日消费超限提醒',
          content: `今日消费已达 ${todayExpense.toFixed(2)} 元，超过建议日均上限 ${this.data.dailyLimit.toFixed(2)} 元。`,
          showCancel: false,
          confirmText: '知道了'
        });
        return;
      }

      // 3. 检查周期预算
      const budgetConfig = this.data.budgetConfig || {};
      const availableBudget = budgetConfig.availableBudget || 0;
      const totalBudget = budgetConfig.totalBudget || 0;
      const remainingBudget = availableBudget - statsData.totalExpense;
      const expensePercent = availableBudget > 0
        ? Math.round((statsData.totalExpense / availableBudget) * 100)
        : 0;

      if (remainingBudget <= 0) {
        // 优先使用预算周期截止日计算剩余天数
        const cycleEnd = budgetConfig.cycleEnd;
        const dailyInfo = cycleEnd
          ? budgetUtil.calcDailyLimitForCycle(availableBudget, statsData.totalExpense, cycleEnd)
          : budgetUtil.calcDailyLimit(availableBudget, statsData.totalExpense, month);
        const dailyAffordable = budgetUtil.calcDailyAffordable(totalBudget, statsData.totalExpense, dailyInfo.remainingDays);
        wx.showModal({
          title: '周期预算用尽',
          content: `本周期可消费额度已用尽！\n剩余 ${dailyInfo.remainingDays} 天，想要平衡整体预算，后续每日花销建议控制在 ${dailyAffordable.toFixed(2)} 元左右。`,
          showCancel: false,
          confirmText: '知道了'
        });
      } else if (expensePercent >= 90) {
        wx.showModal({
          title: '预算即将用尽',
          content: `本月预算已使用 ${expensePercent}%，剩余 ${remainingBudget.toFixed(2)} 元。\n请谨慎消费。`,
          showCancel: false,
          confirmText: '知道了'
        });
      }
    } catch (err) {
      console.error('超支检查失败:', err);
    }
  },

  /**
   * 阻止分类选择器的事件冒泡
   */
  preventBubble() {
    // 空函数，仅用于 catchtap 阻止冒泡
  },

  // ==================== 收入分流弹窗 ====================

  /** 关闭收入分流弹窗（用户取消） */
  closeIncomeModal() {
    const amount = this.data.amount;
    const note = this.data.note;
    this.setData({ showIncomeModal: false, amount: '', note: '' });
    this.loadBudgetAndTodayData();
    util.showToast('记账成功 ✓', 'success');
  },

  /**
   * 收入归入消费预算 — 增加可消费总额，重算每日花销
   */
  async allocateToBudget() {
    await this._applyIncomeAllocation('budget');
  },

  /**
   * 收入归入计划储蓄 — 累加储蓄总额，不动消费预算
   */
  async allocateToSavings() {
    await this._applyIncomeAllocation('savings');
  },

  /**
   * 执行收入分配逻辑
   * @param {'budget'|'savings'} target
   */
  async _applyIncomeAllocation(target) {
    const { incomeAmount, budgetConfig } = this.data;
    if (!budgetConfig) {
      // 无预算配置时，仅关闭弹窗
      this.setData({ showIncomeModal: false, amount: '', note: '' });
      this.loadBudgetAndTodayData();
      util.showToast('记账成功 ✓', 'success');
      return;
    }

    util.showLoading('更新预算...');

    try {
      const config = JSON.parse(JSON.stringify(budgetConfig)); // 深拷贝
      const oldTotal = config.totalBudget || 0;
      const oldSaving = config.plannedSaving || 0;

      // 总额度始终增加（收入增加了总资金池）
      config.totalBudget = Math.round((oldTotal + incomeAmount) * 100) / 100;

      if (target === 'savings') {
        // 归入储蓄：计划储蓄同步增长
        config.plannedSaving = Math.round((oldSaving + incomeAmount) * 100) / 100;
      }
      // 归入消费预算：plannedSaving 不变，availableBudget 自动增大

      // 重算可消费总额
      config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));

      // 重算每日建议上限
      const cycleDays = config.cycleDays || 30;
      config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cycleDays)) * 100) / 100;

      // 保存到云端 + 本地
      await cloud.saveBudget(config);

      // 归入消费预算时，累加月度预算收入计数器（用于首页统计卡片）
      if (target === 'budget') {
        const incomeKey = 'income_budget_' + this.data.month;
        const current = wx.getStorageSync(incomeKey) || 0;
        wx.setStorageSync(incomeKey, Math.round((current + incomeAmount) * 100) / 100);
      }

      this.setData({ showIncomeModal: false, amount: '', note: '', budgetConfig: config });
      this.loadBudgetAndTodayData();

      const label = target === 'budget' ? '已归入消费预算 ✓' : '已归入计划储蓄 ✓';
      util.showToast(label, 'success');
    } catch (err) {
      console.error('收入分配失败:', err);
      util.showToast('分配失败，请重试');
    }

    util.hideLoading();
  }
});
