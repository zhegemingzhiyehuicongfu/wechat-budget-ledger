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
    showDeleteConfirm: false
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
    this.setData({
      deletingId: id,
      showDeleteConfirm: true
    });
  },

  /**
   * 确认删除
   */
  async confirmDelete() {
    const id = this.data.deletingId;
    if (!id) return;

    util.showLoading('删除中...');
    try {
      await cloud.deleteRecord(id);
      util.showToast('已删除', 'success');

      // 从列表中移除
      const records = this.data.records.filter(r => r._id !== id);
      this.setData({
        records,
        showDeleteConfirm: false,
        deletingId: ''
      });

      // 重新计算汇总
      let totalIncome = 0, totalExpense = 0;
      records.forEach(r => {
        if (r.type === 'income') totalIncome += r.amount;
        else totalExpense += r.amount;
      });
      const finalIncome = Math.round(totalIncome * 100) / 100;
      const finalExpense = Math.round(totalExpense * 100) / 100;
      const balance = finalIncome - finalExpense;
      this.setData({
        totalIncome: finalIncome,
        totalExpense: finalExpense,
        displayIncome: finalIncome.toFixed(2),
        displayExpense: finalExpense.toFixed(2),
        displayBalance: balance.toFixed(2),
        balanceClass: balance >= 0 ? 'saving' : 'expense'
      });
    } catch (err) {
      console.error('删除失败:', err);
      util.showToast('删除失败，请重试');
    }
    util.hideLoading();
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
