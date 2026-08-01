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
   * 确认删除 — 删除后重算预算
   */
  async confirmDelete() {
    const id = this.data.deletingId;
    if (!id) return;

    util.showLoading('删除中...');
    try {
      // 找到待删记录（用于预算回退）
      const record = this.data.records.find(r => r._id === id);

      await cloud.deleteRecord(id);
      util.showToast('已删除', 'success');

      const records = this.data.records.filter(r => r._id !== id);

      // 若删除的是收入记录，回退预算
      if (record && record.type === 'income') {
        await this._recalcBudgetAfterIncomeChange(-record.amount, record.month || this.data.month);
      }

      this._recalcSummary(records);
      this.setData({ records, showDeleteConfirm: false, deletingId: '' });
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

  /** 确认编辑 */
  async confirmEdit() {
    const { editingId, editingIndex, editType, editAmount, editCategory, editNote } = this.data;
    const amountVal = parseFloat(editAmount);
    if (!amountVal || amountVal <= 0) { util.showToast('请输入有效金额'); return; }
    if (editType === 'expense' && !editCategory) { util.showToast('请选择分类'); return; }

    const oldRecord = this.data.records[editingIndex];
    if (!oldRecord) return;

    util.showLoading('更新中...');
    try {
      // 删除旧记录
      await cloud.deleteRecord(editingId);

      // 写入新记录
      const month = oldRecord.month || this.data.month;
      const newRecord = {
        _id: editingId,
        type: editType,
        amount: Math.round(amountVal * 100) / 100,
        category: editType === 'expense' ? editCategory : '',
        note: editNote.trim(),
        recordDate: oldRecord.recordDate,
        month: month,
        createdAt: oldRecord.createdAt || new Date().toISOString()
      };
      await cloud.addRecord(newRecord);

      // 更新列表
      const records = [...this.data.records];
      records[editingIndex] = {
        ...newRecord,
        displayDate: oldRecord.displayDate,
        displayAmount: newRecord.amount.toFixed(2)
      };

      // 预算重算：旧收入回退 + 新收入应用
      if (oldRecord.type === 'income') {
        await this._recalcBudgetAfterIncomeChange(-oldRecord.amount, month);
      }
      if (editType === 'income') {
        await this._recalcBudgetAfterIncomeChange(amountVal, month);
      }

      this._recalcSummary(records);
      this.setData({ records, showEditModal: false });
      util.showToast('已更新 ✓', 'success');
    } catch (err) {
      console.error('编辑失败:', err);
      util.showToast('编辑失败，请重试');
    }
    util.hideLoading();
  },

  /**
   * 收入变更后重算预算（delta 为正=新增收入，负=移除收入）
   * 简化处理：回退预算到基础值后全部重算
   */
  async _recalcBudgetAfterIncomeChange(delta, month) {
    try {
      const budgetKey = 'budget_ledger_budget_' + month;
      const raw = wx.getStorageSync(budgetKey);
      if (!raw) return;
      const config = JSON.parse(raw);

      // 回退收入计数器（如果是归入消费的部分）
      // 简化：直接让首页 onShow 时重新拉取云端数据重算
      // 这里只做本地计数器的粗略调整
      if (delta < 0) {
        // 删除/减少收入 → 从计数器扣除（保守处理）
        const incomeKey = 'income_budget_' + month;
        let cur = wx.getStorageSync(incomeKey) || 0;
        cur = Math.max(0, cur + delta); // delta 为负
        wx.setStorageSync(incomeKey, Math.round(cur * 100) / 100);
      }
      // delta > 0 的情况由收入弹窗分流处理，这里不重复计数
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
