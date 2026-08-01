/**
 * 账单列表页 — 按时间倒序展示当月所有收支记录
 * 支持左滑删除、分页加载
 */
const cloud = require('../../utils/cloud.js');
const budgetUtil = require('../../utils/budget.js');
const util = require('../../utils/util.js');

Page({
  data: {
    month: '',
    currentMonth: '',      // 当前月份，用于禁用"下月"按钮
    records: [],
    page: 1,
    hasMore: true,
    loading: false,
    isFirstLoad: true,

    // 月份汇总
    totalIncome: 0,
    totalExpense: 0,
    displayBalance: '0.00',   // 预计算结余
    displayIncome: '0.00',
    displayExpense: '0.00',
    balanceClass: 'saving',   // 预计算结余 CSS 类

    // 删除确认
    deletingId: '',         // 正在删除的记录 ID
    showDeleteConfirm: false,

    // 编辑弹窗
    showEditModal: false,
    editingId: '',           // 正在编辑的记录 ID
    editingIndex: -1,
    editType: 'expense',
    editAmount: '',
    editCategory: '',
    editNote: '',
    categories: []           // 可选的支出分类
  },

  onLoad() {
    const currentMonth = budgetUtil.getCurrentMonth();
    this.setData({ month: currentMonth, currentMonth });
  },

  onShow() {
    this.loadRecords(true);
  },

  onPullDownRefresh() {
    this.loadRecords(true).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  /**
   * 触底加载更多
   */
  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadRecords(false);
    }
  },

  /**
   * 加载记录列表
   * @param {boolean} refresh - 是否刷新（重置到第一页）
   */
  async loadRecords(refresh = false) {
    if (this.data.loading) return;

    const page = refresh ? 1 : this.data.page;
    this.setData({ loading: true });

    try {
      const res = await cloud.getRecords(this.data.month, page, 30);

      let records = res.data || [];
      // 格式化时间显示
      records = records.map(r => ({
        ...r,
        displayDate: util.formatDateCN(r.recordDate),
        displayTime: r.createdAt ? util.formatTime(r.createdAt) : '',
        amountStr: budgetUtil.formatAmount(r.amount, r.type === 'income'),
        displayAmount: (r.amount || 0).toFixed(2)
      }));

      // 按日期分组
      const groupedRecords = refresh ? records : [...this.data.records, ...records];

      // 计算汇总
      const allRecords = refresh ? records : groupedRecords;
      let totalIncome = 0;
      let totalExpense = 0;
      allRecords.forEach(r => {
        if (r.type === 'income') totalIncome += r.amount;
        else totalExpense += r.amount;
      });

      const finalIncome = Math.round(totalIncome * 100) / 100;
      const finalExpense = Math.round(totalExpense * 100) / 100;
      const balance = finalIncome - finalExpense;
      this.setData({
        records: groupedRecords,
        page: refresh ? 2 : page + 1,
        hasMore: res.hasMore !== false,
        loading: false,
        isFirstLoad: false,
        totalIncome: finalIncome,
        totalExpense: finalExpense,
        displayIncome: finalIncome.toFixed(2),
        displayExpense: finalExpense.toFixed(2),
        displayBalance: balance.toFixed(2),
        balanceClass: balance >= 0 ? 'saving' : 'expense'
      });
    } catch (err) {
      console.error('加载账单失败:', err);
      util.showToast('加载失败');
      this.setData({ loading: false, isFirstLoad: false });
    }
  },

  /**
   * 点击删除按钮
   */
  onDeleteTap(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ deletingId: id, showDeleteConfirm: true });
  },

  /**
   * 确认删除 — 完整回退资金变动，重算全部账目
   */
  async confirmDelete() {
    const id = this.data.deletingId;
    if (!id) return;

    util.showLoading('删除中...');
    try {
      const record = this.data.records.find(r => r._id === id);
      if (!record) { util.showToast('记录不存在'); util.hideLoading(); return; }

      await cloud.deleteRecord(id);

      // ★ 完整回退资金变动
      if (record.type === 'income') {
        await this._reverseIncomeRecord(record);
      }

      const records = this.data.records.filter(r => r._id !== id);
      this._recalcSummary(records);
      this.setData({ records, showDeleteConfirm: false, deletingId: '' });
      util.showToast('已删除 ✓', 'success');
    } catch (err) {
      console.error('删除失败:', err);
      util.showToast('删除失败，请重试');
    }
    util.hideLoading();
  },

  // ==================== 编辑功能 ====================

  /** 点击编辑按钮 */
  onEditTap(e) {
    const index = e.currentTarget.dataset.index;
    const record = this.data.records[index];
    if (!record) return;

    // 加载分类列表
    const budgetRes = wx.getStorageSync('budget_ledger_budget_' + (record.month || this.data.month));
    let categories = [];
    if (budgetRes) {
      try { categories = JSON.parse(budgetRes).categories || []; } catch (e) {}
    }
    if (categories.length === 0) {
      categories = budgetUtil.DEFAULT_CATEGORIES.map(c => ({ ...c }));
    }

    this.setData({
      showEditModal: true,
      editingId: record._id,
      editingIndex: index,
      editType: record.type || 'expense',
      editAmount: String(record.amount || ''),
      editCategory: record.category || (categories.length > 0 ? categories[0].name : ''),
      editNote: record.note || '',
      categories
    });
  },

  /** 切换编辑类型 */
  switchEditType(e) {
    this.setData({ editType: e.currentTarget.dataset.type });
  },

  /** 编辑金额输入 */
  onEditAmountInput(e) {
    let v = e.detail.value.replace(/[^\d.]/g, '');
    const parts = v.split('.');
    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) v = parts[0] + '.' + parts[1].substring(0, 2);
    this.setData({ editAmount: v });
  },

  /** 编辑分类选择 */
  onEditCatTap(e) {
    this.setData({ editCategory: e.currentTarget.dataset.cat });
  },

  /** 编辑备注输入 */
  onEditNoteInput(e) {
    this.setData({ editNote: e.detail.value });
  },

  /** 关闭编辑弹窗 */
  closeEditModal() {
    this.setData({ showEditModal: false });
  },

  /** 确认编辑 — 完整回退旧记录 + 应用新记录，重算全部账目 */
  async confirmEdit() {
    const { editingId, editingIndex, editType, editAmount, editCategory, editNote } = this.data;
    const amountVal = parseFloat(editAmount);
    if (!amountVal || amountVal <= 0) { util.showToast('请输入有效金额'); return; }
    if (editType === 'expense' && !editCategory) { util.showToast('请选择分类'); return; }

    const oldRecord = this.data.records[editingIndex];
    if (!oldRecord || !editingId) return;

    util.showLoading('更新中...');
    try {
      // ★ Step 1: 完整回退旧记录的资金变动
      if (oldRecord.type === 'income') {
        await this._reverseIncomeRecord(oldRecord);
      }

      // ★ Step 2: 删除旧记录
      await cloud.deleteRecord(editingId);

      // ★ Step 3: 写入新记录
      const month = oldRecord.month || this.data.month;
      const newRecord = {
        type: editType,
        amount: Math.round(amountVal * 100) / 100,
        category: editType === 'expense' ? editCategory : '',
        note: editNote.trim(),
        recordDate: oldRecord.recordDate,
        month: month,
        createdAt: oldRecord.createdAt || new Date().toISOString()
      };
      const addRes = await cloud.addRecord(newRecord);
      const newId = (addRes && addRes.record && addRes.record._id) || (addRes && addRes._id) || editingId;

      // ★ Step 4: 若改为收入，应用新的资金变动（编辑场景默认 100% 归入消费预算）
      if (editType === 'income') {
        const splitBudget = amountVal;
        const splitSavings = 0;
        await this._applyIncomeRecord({
          _id: newId, amount: amountVal, month: month,
          splitBudget: splitBudget, splitSavings: splitSavings
        });
        // 回填拆分信息到本地记录
        this._updateLocalRecordSplit(newId, month, splitBudget, splitSavings);
      }

      // ★ Step 5: 更新列表显示
      const records = [...this.data.records];
      records[editingIndex] = {
        ...newRecord,
        _id: newId,
        displayDate: oldRecord.displayDate,
        displayAmount: newRecord.amount.toFixed(2)
      };

      this._recalcSummary(records);
      this.setData({ records, showEditModal: false, editingId: '', editingIndex: -1 });
      util.showToast('已更新 ✓', 'success');
    } catch (err) {
      console.error('编辑失败:', err);
      util.showToast('编辑失败，请重试');
    }
    util.hideLoading();
  },

  /**
   * ★ 回退一笔收入记录的全部资金影响
   * 包括：预算配置(totalBudget/plannedSaving/availableBudget)、income_budget 计数器、total_funds
   */
  async _reverseIncomeRecord(record) {
    const month = record.month || this.data.month;
    // 优先使用存储的拆分信息，兼容旧记录（无拆分信息时默认全部归入消费预算）
    const splitBudget = record.splitBudget !== undefined ? record.splitBudget : record.amount;
    const splitSavings = record.splitSavings !== undefined ? record.splitSavings : 0;

    try {
      const budgetKey = 'budget_ledger_budget_' + month;
      const raw = wx.getStorageSync(budgetKey);
      if (raw) {
        const config = JSON.parse(raw);
        config.totalBudget = Math.max(0, Math.round(((config.totalBudget || 0) - splitBudget) * 100) / 100);
        config.plannedSaving = Math.max(0, Math.round(((config.plannedSaving || 0) - splitSavings) * 100) / 100);
        config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
        const cd = config.cycleDays || 30;
        config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cd)) * 100) / 100;
        wx.setStorageSync(budgetKey, config);
        try { await cloud.saveBudget(config); } catch (e) {}
      }
    } catch (e) { /* 忽略 */ }

    // 回退 income_budget 计数器
    if (splitBudget > 0) {
      const incomeKey = 'income_budget_' + month;
      let cur = wx.getStorageSync(incomeKey) || 0;
      cur = Math.max(0, Math.round((cur - splitBudget) * 100) / 100);
      wx.setStorageSync(incomeKey, cur);
    }

    // 回退 total_funds
    if (splitSavings > 0) {
      let funds = wx.getStorageSync('total_funds') || 0;
      funds = Math.max(0, Math.round((funds - splitSavings) * 100) / 100);
      wx.setStorageSync('total_funds', funds);
    }
  },

  /**
   * ★ 应用一笔收入记录的全部资金影响（正向）
   */
  async _applyIncomeRecord(record) {
    const month = record.month || this.data.month;
    const splitBudget = record.splitBudget !== undefined ? record.splitBudget : record.amount;
    const splitSavings = record.splitSavings !== undefined ? record.splitSavings : 0;

    try {
      const budgetKey = 'budget_ledger_budget_' + month;
      const raw = wx.getStorageSync(budgetKey);
      if (raw) {
        const config = JSON.parse(raw);
        config.totalBudget = Math.round(((config.totalBudget || 0) + splitBudget) * 100) / 100;
        config.plannedSaving = Math.round(((config.plannedSaving || 0) + splitSavings) * 100) / 100;
        config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
        const cd = config.cycleDays || 30;
        config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cd)) * 100) / 100;
        wx.setStorageSync(budgetKey, config);
        try { await cloud.saveBudget(config); } catch (e) {}
      }
    } catch (e) { /* 忽略 */ }

    if (splitBudget > 0) {
      const incomeKey = 'income_budget_' + month;
      let cur = wx.getStorageSync(incomeKey) || 0;
      wx.setStorageSync(incomeKey, Math.round((cur + splitBudget) * 100) / 100);
    }

    if (splitSavings > 0) {
      let funds = wx.getStorageSync('total_funds') || 0;
      wx.setStorageSync('total_funds', Math.round((funds + splitSavings) * 100) / 100);
    }
  },

  /**
   * 更新本地记录中的拆分信息
   */
  _updateLocalRecordSplit(recordId, month, splitBudget, splitSavings) {
    try {
      const recKey = 'budget_ledger_records_' + month;
      const recs = wx.getStorageSync(recKey) || [];
      const idx = recs.findIndex(r => r._id === recordId);
      if (idx >= 0) {
        recs[idx].splitBudget = splitBudget;
        recs[idx].splitSavings = splitSavings;
        wx.setStorageSync(recKey, recs);
      }
    } catch (e) { /* 忽略 */ }
  },

  /**
   * 重新计算汇总数据
   */
  _recalcSummary(records) {
    let totalIncome = 0, totalExpense = 0;
    records.forEach(r => {
      if (r.type === 'income') totalIncome += r.amount;
      else totalExpense += r.amount;
    });
    const fi = Math.round(totalIncome * 100) / 100;
    const fe = Math.round(totalExpense * 100) / 100;
    const balance = fi - fe;
    this.setData({
      totalIncome: fi, totalExpense: fe,
      displayIncome: fi.toFixed(2), displayExpense: fe.toFixed(2),
      displayBalance: balance.toFixed(2),
      balanceClass: balance >= 0 ? 'saving' : 'expense'
    });
  },

  /**
   * 取消删除
   */
  cancelDelete() {
    this.setData({
      showDeleteConfirm: false,
      deletingId: ''
    });
  },

  /**
   * 月份切换（上/下月）
   */
  prevMonth() {
    const [year, mon] = this.data.month.split('-').map(Number);
    const newMonth = mon === 1
      ? `${year - 1}-12`
      : `${year}-${String(mon - 1).padStart(2, '0')}`;
    this.setData({ month: newMonth });
    this.loadRecords(true);
  },

  nextMonth() {
    const [year, mon] = this.data.month.split('-').map(Number);
    const newMonth = mon === 12
      ? `${year + 1}-01`
      : `${year}-${String(mon + 1).padStart(2, '0')}`;
    // 不能超过当前月份
    const current = budgetUtil.getCurrentMonth();
    if (newMonth <= current) {
      this.setData({ month: newMonth });
      this.loadRecords(true);
    }
  }
});
