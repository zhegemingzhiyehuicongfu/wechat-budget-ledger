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
    showIncomeModal: false,      // 收入拆分弹窗
    incomeAmount: 0,              // 待分配的收入金额
    splitBudget: '',              // 拆分：划入消费金额
    splitSavings: '',             // 拆分：划入储蓄金额
    splitRemaining: 0,            // 拆分：剩余未分配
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

      if (res.code === 0 || res.code === undefined) {
        // ===== 收入记账成功后弹窗拆分分配 =====
        if (type === 'income') {
          // 保存记录 ID，后续拆分确认时回填 split 信息
          const recordId = (res.record && res.record._id) || res._id || '';
          this._pendingIncomeRecord = { _id: recordId, month: month };
          this.setData({
            showIncomeModal: true,
            incomeAmount: amountVal,
            splitBudget: '',
            splitSavings: '',
            splitRemaining: amountVal,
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

  // ==================== 收入拆分弹窗 ====================

  /** 关闭收入拆分弹窗（取消） */
  closeIncomeModal() {
    this.setData({ showIncomeModal: false, amount: '', note: '' });
    this.loadBudgetAndTodayData();
    util.showToast('记账成功 ✓', 'success');
  },

  /** 拆分：消费金额输入 */
  onSplitBudgetInput(e) {
    let v = e.detail.value.replace(/[^\d.]/g, '');
    const parts = v.split('.');
    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) v = parts[0] + '.' + parts[1].substring(0, 2);
    const budget = parseFloat(v) || 0;
    const savings = Math.round((this.data.incomeAmount - budget) * 100) / 100;
    const remaining = Math.round((this.data.incomeAmount - budget - Math.max(0, savings)) * 100) / 100;
    this.setData({
      splitBudget: v,
      splitSavings: savings > 0 ? String(savings) : '',
      splitRemaining: Math.max(0, remaining)
    });
  },

  /** 拆分：储蓄金额输入 */
  onSplitSavingsInput(e) {
    let v = e.detail.value.replace(/[^\d.]/g, '');
    const parts = v.split('.');
    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) v = parts[0] + '.' + parts[1].substring(0, 2);
    const savings = parseFloat(v) || 0;
    const budget = Math.round((this.data.incomeAmount - savings) * 100) / 100;
    const remaining = Math.round((this.data.incomeAmount - Math.max(0, budget) - savings) * 100) / 100;
    this.setData({
      splitSavings: v,
      splitBudget: budget > 0 ? String(budget) : '',
      splitRemaining: Math.max(0, remaining)
    });
  },

  /** 确认拆分分配 */
  async confirmIncomeSplit() {
    const { incomeAmount, splitBudget, splitSavings, budgetConfig } = this.data;
    const budgetVal = parseFloat(splitBudget) || 0;
    const savingsVal = parseFloat(splitSavings) || 0;

    if (Math.abs(budgetVal + savingsVal - incomeAmount) > 0.01) {
      util.showToast('分配金额合计必须等于收入总额');
      return;
    }

    if (!budgetConfig) {
      this.setData({ showIncomeModal: false, amount: '', note: '' });
      this.loadBudgetAndTodayData();
      util.showToast('记账成功 ✓', 'success');
      return;
    }

    util.showLoading('更新预算...');

    try {
      const config = JSON.parse(JSON.stringify(budgetConfig));
      const oldSaving = config.plannedSaving || 0;

      // 总额度增加消费分配部分；储蓄部分不进入消费池
      config.totalBudget = Math.round(((config.totalBudget || 0) + budgetVal) * 100) / 100;
      config.plannedSaving = Math.round((oldSaving + savingsVal) * 100) / 100;
      config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
      const cycleDays = config.cycleDays || 30;
      config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cycleDays)) * 100) / 100;

      await cloud.saveBudget(config);

      // 计数器：归入消费的收入
      if (budgetVal > 0) {
        const incomeKey = 'income_budget_' + this.data.month;
        const cur = wx.getStorageSync(incomeKey) || 0;
        wx.setStorageSync(incomeKey, Math.round((cur + budgetVal) * 100) / 100);
      }

      // 归入储蓄 → 累加 total_funds（现有全部总资金）
      if (savingsVal > 0) {
        const funds = wx.getStorageSync('total_funds') || 0;
        wx.setStorageSync('total_funds', Math.round((funds + savingsVal) * 100) / 100);
      }

      // ★ 回填拆分信息到本地记录（供后续删除/编辑时完整回退资金）
      if (this._pendingIncomeRecord) {
        const { _id, month: recMonth } = this._pendingIncomeRecord;
        const recKey = 'budget_ledger_records_' + recMonth;
        try {
          const recs = wx.getStorageSync(recKey) || [];
          const idx = recs.findIndex(r => r._id === _id);
          if (idx >= 0) {
            recs[idx].splitBudget = budgetVal;
            recs[idx].splitSavings = savingsVal;
            wx.setStorageSync(recKey, recs);
          }
        } catch (e) { /* 忽略 */ }
        this._pendingIncomeRecord = null;
      }

      this.setData({ showIncomeModal: false, amount: '', note: '', budgetConfig: config });
      this.loadBudgetAndTodayData();
      util.showToast('已分配 ✓', 'success');
    } catch (err) {
      console.error('收入分配失败:', err);
      util.showToast('分配失败，请重试');
    }
    util.hideLoading();
  }
});
