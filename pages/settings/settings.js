/**
 * 设置页面 — 预算周期配置 + 区间日历选择
 * 支持自由任选发薪周期起止日期，系统自动基于周期计算每日参考预算
 */
const cloud = require('../../utils/cloud.js');
const budgetUtil = require('../../utils/budget.js');
const util = require('../../utils/util.js');

// 星期标签（周一开头）
const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

Page({
  data: {
    // 周期日期
    cycleStart: '',           // YYYY-MM-DD 起始日
    cycleEnd: '',             // YYYY-MM-DD 截止日
    cycleDays: 0,             // 周期总天数
    displayCycleStart: '',    // 如 "7月1日"
    displayCycleEnd: '',      // 如 "7月31日"

    // 表单字段
    totalBudget: '',          // 周期总额度（字符串，用于输入框绑定）
    plannedSaving: '',        // 周期计划储蓄额

    // 计算结果
    availableBudget: 0,       // 周期可消费总额（自动计算）
    dailyLimit: 0,            // 每日建议消费上限（自动计算）
    displayAvailable: '0.00',
    displayDaily: '0.00',

    // 分类配额列表
    categories: [],

    // 已有配置
    existingConfig: null,
    isEdit: false,
    month: '',                // 关联月份（保留兼容）

    // UI
    loading: false,
    saving: false,
    showResetModal: false,      // 清零确认弹窗

    // ===== 日历弹窗状态 =====
    showCalendar: false,
    calendarYear: 2026,
    calendarMonth: 7,
    calendarCells: [],         // [{day, date, empty, cls}]
    weekdayLabels: WEEKDAY_LABELS,
    previewCycleDays: 0        // 日历中预览的天数
  },

  onLoad() {
    const now = new Date();
    this.setData({
      calendarYear: now.getFullYear(),
      calendarMonth: now.getMonth() + 1,
      month: budgetUtil.getCurrentMonth()
    });
    // 默认周期：当月第一天 → 当月最后一天
    this.resetCycleToDefault();
  },

  onShow() {
    this.loadBudgetConfig();
  },

  /**
   * 重置周期为当月首日→末日
   */
  resetCycleToDefault() {
    const start = budgetUtil.getDefaultCycleStart();
    const end = budgetUtil.getDefaultCycleEnd();
    const days = budgetUtil.calcDaysBetween(start, end);
    this.setData({
      cycleStart: start,
      cycleEnd: end,
      cycleDays: days,
      displayCycleStart: this.formatDateDisplay(start),
      displayCycleEnd: this.formatDateDisplay(end)
    });
  },

  /**
   * 格式化日期为 "M月D日" 显示
   */
  formatDateDisplay(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    return parseInt(parts[1], 10) + '月' + parseInt(parts[2], 10) + '日';
  },

  // ==================== 加载已有配置 ====================
  async loadBudgetConfig() {
    this.setData({ loading: true });

    try {
      const res = await cloud.getBudget(this.data.month);
      const config = res.data;

      if (config) {
        // 编辑模式：回填已有数据
        const hasCycle = config.cycleStart && config.cycleEnd;
        const cycleStart = hasCycle ? config.cycleStart : budgetUtil.getDefaultCycleStart();
        const cycleEnd = hasCycle ? config.cycleEnd : budgetUtil.getDefaultCycleEnd();
        const cycleDays = budgetUtil.calcDaysBetween(cycleStart, cycleEnd);

        this.setData({
          existingConfig: config,
          isEdit: true,
          cycleStart,
          cycleEnd,
          cycleDays,
          displayCycleStart: this.formatDateDisplay(cycleStart),
          displayCycleEnd: this.formatDateDisplay(cycleEnd),
          totalBudget: String(config.totalBudget || ''),
          plannedSaving: String(config.plannedSaving || ''),
          categories: config.categories || [],
          loading: false
        });
        this.recalculate();
      } else {
        // 新建模式：使用默认分类和默认周期
        this.setData({
          existingConfig: null,
          isEdit: false,
          totalBudget: '',
          plannedSaving: '',
          categories: budgetUtil.DEFAULT_CATEGORIES.map(c => ({ ...c, spent: 0 })),
          availableBudget: 0,
          dailyLimit: 0,
          loading: false
        });
      }
    } catch (err) {
      console.error('加载预算配置失败:', err);
      this.setData({ loading: false });
    }
  },

  // ==================== 金额输入 ====================
  onTotalBudgetInput(e) {
    let value = e.detail.value;
    value = value.replace(/[^\d.]/g, '');
    const parts = value.split('.');
    if (parts.length > 2) value = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) {
      value = parts[0] + '.' + parts[1].substring(0, 2);
    }
    this.setData({ totalBudget: value });
    this.recalculate();
  },

  onSavingInput(e) {
    let value = e.detail.value;
    value = value.replace(/[^\d.]/g, '');
    const parts = value.split('.');
    if (parts.length > 2) value = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) {
      value = parts[0] + '.' + parts[1].substring(0, 2);
    }
    this.setData({ plannedSaving: value });
    this.recalculate();
  },

  /**
   * 实时重算可消费总额和每日建议上限（基于周期天数）
   */
  recalculate() {
    const totalBudget = parseFloat(this.data.totalBudget) || 0;
    const plannedSaving = parseFloat(this.data.plannedSaving) || 0;
    const cycleDays = this.data.cycleDays || 1;

    // 周期可消费总额 = 周期总额度 - 周期计划储蓄额
    const availableBudget = budgetUtil.calcAvailableBudget(totalBudget, plannedSaving);

    // 每日建议消费上限 = 可消费总额 / 周期天数
    const dailyLimit = Math.round((availableBudget / cycleDays) * 100) / 100;

    this.setData({
      availableBudget,
      dailyLimit,
      displayAvailable: availableBudget.toFixed(2),
      displayDaily: dailyLimit.toFixed(2)
    });
  },

  // ==================== 分类管理跳转 ====================
  goToCategories() {
    wx.navigateTo({ url: '/pages/categories/categories' });
  },

  // ==================== 日历弹窗 ====================

  /** 打开日历 */
  openCalendar() {
    // 如果有已选周期，日历定位到起始月
    if (this.data.cycleStart) {
      const parts = this.data.cycleStart.split('-');
      this.setData({
        showCalendar: true,
        calendarYear: parseInt(parts[0], 10),
        calendarMonth: parseInt(parts[1], 10),
        previewCycleDays: this.data.cycleDays
      });
    } else {
      this.setData({ showCalendar: true, previewCycleDays: 0 });
    }
    this.buildCalendarCells();
  },

  /** 关闭日历 */
  closeCalendar() {
    this.setData({ showCalendar: false });
  },

  /** 阻止冒泡 */
  preventBubble() {},

  /** 上个月 */
  calPrevMonth() {
    let { calendarYear, calendarMonth } = this.data;
    if (calendarMonth === 1) {
      this.setData({ calendarYear: calendarYear - 1, calendarMonth: 12 });
    } else {
      this.setData({ calendarMonth: calendarMonth - 1 });
    }
    this.buildCalendarCells();
  },

  /** 下个月 */
  calNextMonth() {
    let { calendarYear, calendarMonth } = this.data;
    if (calendarMonth === 12) {
      this.setData({ calendarYear: calendarYear + 1, calendarMonth: 1 });
    } else {
      this.setData({ calendarMonth: calendarMonth + 1 });
    }
    this.buildCalendarCells();
  },

  /**
   * 快捷操作：设置周期为本月
   */
  calSetThisMonth() {
    const start = budgetUtil.getDefaultCycleStart();
    const end = budgetUtil.getDefaultCycleEnd();
    const days = budgetUtil.calcDaysBetween(start, end);
    this.setData({ cycleStart: start, cycleEnd: end, previewCycleDays: days });
    this.buildCalendarCells();
  },

  /**
   * 快捷操作：清除已选范围
   */
  calClearRange() {
    this.setData({ cycleStart: '', cycleEnd: '', previewCycleDays: 0 });
    this.buildCalendarCells();
  },

  /**
   * 构建日历单元格数组（42个 = 6行 × 7列）
   */
  buildCalendarCells() {
    const { calendarYear, calendarMonth, cycleStart, cycleEnd } = this.data;
    const today = util.getToday();

    // 当月第一天是周几（周一=0, 周日=6）
    const firstDay = new Date(calendarYear, calendarMonth - 1, 1);
    let startCol = firstDay.getDay(); // 0=周日
    startCol = startCol === 0 ? 6 : startCol - 1;

    // 当月总天数
    const daysInMonth = new Date(calendarYear, calendarMonth, 0).getDate();

    const cells = [];

    // 前置空白格
    for (let i = 0; i < startCol; i++) {
      cells.push({ day: '', date: '', empty: true, cls: 'cal-empty' });
    }

    // 当月每一天
    for (let d = 1; d <= daysInMonth; d++) {
      const m = String(calendarMonth).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const date = `${calendarYear}-${m}-${dd}`;

      let cls = 'cal-day';
      if (date === today) cls += ' cal-today';
      if (date === cycleStart && date === cycleEnd) cls += ' cal-single';
      else if (date === cycleStart) cls += ' cal-start';
      else if (date === cycleEnd) cls += ' cal-end';
      else if (cycleStart && cycleEnd && date > cycleStart && date < cycleEnd) cls += ' cal-in-range';

      cells.push({ day: d, date, empty: false, cls });
    }

    // 尾部空白格（补齐到42）
    while (cells.length < 42) {
      cells.push({ day: '', date: '', empty: true, cls: 'cal-empty' });
    }

    this.setData({ calendarCells: cells });
  },

  /**
   * 点击日历中的某一天
   */
  onCalendarDayTap(e) {
    const { date, empty } = e.currentTarget.dataset;
    if (empty || !date) return;

    let { cycleStart, cycleEnd } = this.data;

    // 如果两个都已选 或 都没选 → 重置为新的起始日
    if ((cycleStart && cycleEnd) || (!cycleStart && !cycleEnd)) {
      cycleStart = date;
      cycleEnd = '';
    }
    // 只有起始日 → 选截止日
    else if (cycleStart && !cycleEnd) {
      if (date < cycleStart) {
        // 如果选的日期在起始日之前，交换
        cycleEnd = cycleStart;
        cycleStart = date;
      } else {
        cycleEnd = date;
      }
    }

    const previewDays = cycleStart && cycleEnd
      ? budgetUtil.calcDaysBetween(cycleStart, cycleEnd)
      : 0;

    this.setData({ cycleStart, cycleEnd, previewCycleDays: previewDays });
    this.buildCalendarCells();
  },

  /**
   * 确认选定周期
   */
  confirmCycle() {
    const { cycleStart, cycleEnd, previewCycleDays } = this.data;
    if (!cycleStart || !cycleEnd) {
      util.showToast('请选择起始和截止日期');
      return;
    }

    this.setData({
      showCalendar: false,
      cycleDays: previewCycleDays,
      displayCycleStart: this.formatDateDisplay(cycleStart),
      displayCycleEnd: this.formatDateDisplay(cycleEnd)
    });

    // 周期变化后重算每日预算
    this.recalculate();
    util.showToast('预算周期已更新 ✓', 'success');
  },

  // ==================== 保存配置 ====================
  async saveBudget() {
    if (this.data.saving) return;

    const {
      totalBudget, plannedSaving, categories, month,
      availableBudget, dailyLimit, cycleStart, cycleEnd, cycleDays
    } = this.data;

    // 校验
    const totalBudgetVal = parseFloat(totalBudget);
    const plannedSavingVal = parseFloat(plannedSaving) || 0;

    if (!totalBudget || isNaN(totalBudgetVal) || totalBudgetVal <= 0) {
      util.showToast('请输入有效的周期总额度');
      return;
    }

    if (plannedSavingVal > totalBudgetVal) {
      util.showToast('计划储蓄额不能超过周期总额度');
      return;
    }

    if (categories.length === 0) {
      util.showToast('请至少设置一个支出分类');
      return;
    }

    // 确认保存
    const confirm = await util.showConfirm(
      `预算周期: ${this.data.displayCycleStart} → ${this.data.displayCycleEnd} (${cycleDays}天)\n` +
      `周期总额度: ¥${totalBudgetVal.toFixed(2)}\n` +
      `计划储蓄: ¥${plannedSavingVal.toFixed(2)}\n` +
      `可消费总额: ¥${availableBudget.toFixed(2)}\n` +
      `每日建议上限: ¥${dailyLimit.toFixed(2)}\n\n` +
      '确认保存预算配置？',
      '确认预算'
    );

    if (!confirm) return;

    this.setData({ saving: true });
    util.showLoading('保存中...');

    try {
      await cloud.saveBudget({
        month,
        totalBudget: totalBudgetVal,
        plannedSaving: plannedSavingVal,
        dailyLimit,
        cycleStart,
        cycleEnd,
        cycleDays,
        categories: categories.map(c => ({
          name: c.name,
          quota: c.quota || 0,
          color: c.color || '#0D9488',
          icon: c.icon || '',
          spent: c.spent || 0
        }))
      });

      util.showToast('预算配置已保存 ✓', 'success');

      // 更新全局缓存
      const app = getApp();
      app.globalData.budgetConfig = {
        month,
        totalBudget: totalBudgetVal,
        plannedSaving: plannedSavingVal,
        availableBudget,
        dailyLimit,
        cycleStart,
        cycleEnd,
        cycleDays,
        categories
      };

      this.setData({ saving: false, isEdit: true });
    } catch (err) {
      console.error('保存失败:', err);
      util.showToast('保存失败，请重试');
      this.setData({ saving: false });
    }

    util.hideLoading();
  },

  // ==================== 全部数据清零 ====================

  /** 弹出清零确认弹窗 */
  showResetConfirm() {
    this.setData({ showResetModal: true });
  },

  /** 取消清零 */
  cancelReset() {
    this.setData({ showResetModal: false });
  },

  /** 确认清空全部数据 */
  confirmReset() {
    try {
      // 清空所有 localStorage 数据
      const info = wx.getStorageInfoSync();
      (info.keys || []).forEach(function (k) {
        if (k.indexOf('budget_ledger_') === 0 || k.indexOf('income_budget_') === 0 ||
            k === 'total_funds' || k === 'temp_categories' ||
            k.indexOf('overspend_deducted_') === 0 || k.indexOf('cycle_settled_') === 0) {
          wx.removeStorageSync(k);
        }
      });
      // 也清除全局变量
      const app = getApp();
      if (app && app.globalData) {
        app.globalData.budgetConfig = null;
      }
    } catch (e) {
      console.error('清空数据失败:', e);
    }

    this.setData({ showResetModal: false });
    util.showToast('数据已清空 ✓', 'success');

    // 重新加载页面
    var self = this;
    setTimeout(function () {
      self.setData({
        totalBudget: '', plannedSaving: '',
        availableBudget: 0, dailyLimit: 0,
        displayAvailable: '0.00', displayDaily: '0.00',
        categories: [],
        isEdit: false, existingConfig: null
      });
      self.resetCycleToDefault();
    }, 300);
  }
});
