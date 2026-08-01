/**
 * 预算记账本 — Web 版 (SPA)
 * 所有功能从微信小程序移植，使用 localStorage 持久化
 * 青碧色蓝绿主题，移动端自适应
 */
(function () {
  'use strict';

  // ======================== 常量 ========================
  const LS_PREFIX = 'budget_ledger_';
  const COLOR_PRESETS = [
    '#0D9488', '#14B8A6', '#06B6D4', '#0EA5E9', '#3B82F6',
    '#F59E0B', '#F97316', '#EF4444', '#F43F5E', '#EAB308',
    '#8B5CF6', '#6366F1', '#10B981', '#22C55E', '#84CC16'
  ];
  const DEFAULT_CATEGORIES = [
    { name: '餐饮', quota: 0, spent: 0, color: '#0D9488', icon: 'food' },
    { name: '通勤', quota: 0, spent: 0, color: '#06B6D4', icon: 'transport' },
    { name: '刚需日用品', quota: 0, spent: 0, color: '#10B981', icon: 'daily' },
    { name: '娱乐消费', quota: 0, spent: 0, color: '#F59E0B', icon: 'entertain' },
    { name: '杂物采购', quota: 0, spent: 0, color: '#8B5CF6', icon: 'shopping' }
  ];

  // ======================== 工具函数 ========================
  /** 获取今天 YYYY-MM-DD */
  function getToday() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** 获取当前月份 YYYY-MM */
  function getCurrentMonth() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  /** 获取当月天数 */
  function getDaysInMonth(month) {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }

  /** 当月首日 */
  function getDefaultCycleStart() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
  }

  /** 当月末日 */
  function getDefaultCycleEnd() {
    const d = new Date();
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(dim).padStart(2, '0');
  }

  /** 日期格式化 "M月D日" */
  function fmtDateDisplay(dateStr) {
    if (!dateStr) return '';
    const p = dateStr.split('-');
    return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日';
  }

  /** 格式化金额 */
  function fmtMoney(n) { return Number(n || 0).toFixed(2); }

  /** 生成唯一 ID */
  function genId() { return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9); }

  // ======================== 预算计算（移植自 budget.js）========================
  const BudgetCalc = {
    calcAvailableBudget(totalBudget, plannedSaving) {
      return Math.max(0, (totalBudget || 0) - (plannedSaving || 0));
    },

    calcDaysBetween(start, end) {
      return Math.floor((new Date(end) - new Date(start)) / 86400000) + 1;
    },

    calcCycleRemainingDays(cycleEnd) {
      const now = new Date();
      const ep = cycleEnd.split('-').map(Number);
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endDay = new Date(ep[0], ep[1] - 1, ep[2]);
      return Math.max(1, Math.floor((endDay - today) / 86400000) + 1);
    },

    calcDailyLimit(availableBudget, spentSoFar, month) {
      const now = new Date();
      const [y, m] = month.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      const today = now.getDate();
      const remainingDays = Math.max(1, daysInMonth - today + 1);
      const remaining = Math.max(0, availableBudget - (spentSoFar || 0));
      const dailyLimit = Math.round((remaining / remainingDays) * 100) / 100;
      return { dailyLimit, remainingDays, today, daysInMonth };
    },

    calcDailyLimitForCycle(availableBudget, spentSoFar, cycleEnd) {
      const remainingDays = this.calcCycleRemainingDays(cycleEnd);
      const remaining = Math.max(0, availableBudget - (spentSoFar || 0));
      const dailyLimit = Math.round((remaining / remainingDays) * 100) / 100;
      return { dailyLimit, remainingDays };
    },

    calcDailyAffordable(totalBudget, totalExpense, remainingDays) {
      const remaining = Math.max(0, (totalBudget || 0) - (totalExpense || 0));
      return Math.round((remaining / Math.max(1, remainingDays)) * 100) / 100;
    }
  };

  // ======================== 本地存储层 ========================
  const Storage = {
    getBudget(month) {
      try {
        const raw = localStorage.getItem(LS_PREFIX + 'budget_' + month);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    },

    saveBudget(config) {
      try {
        localStorage.setItem(LS_PREFIX + 'budget_' + config.month, JSON.stringify(config));
        // 记录月份列表
        const months = this.getAllMonths();
        if (!months.includes(config.month)) {
          months.push(config.month);
          months.sort();
          localStorage.setItem(LS_PREFIX + 'all_months', JSON.stringify(months));
        }
      } catch (e) { console.error('保存预算失败:', e); }
    },

    getAllMonths() {
      try {
        return JSON.parse(localStorage.getItem(LS_PREFIX + 'all_months') || '[]');
      } catch (e) { return []; }
    },

    getRecords(month) {
      try {
        return JSON.parse(localStorage.getItem(LS_PREFIX + 'records_' + month) || '[]');
      } catch (e) { return []; }
    },

    saveRecords(month, records) {
      try {
        localStorage.setItem(LS_PREFIX + 'records_' + month, JSON.stringify(records.slice(0, 500)));
      } catch (e) { console.error('保存记录失败:', e); }
    },

    addRecord(record) {
      const records = this.getRecords(record.month);
      records.unshift(record);
      this.saveRecords(record.month, records);
      return record;
    },

    deleteRecord(recordId) {
      // 尝试在所有月份中查找并删除
      const months = this.getAllMonths();
      for (const m of months) {
        const records = this.getRecords(m);
        const idx = records.findIndex(r => r._id === recordId || r.id === recordId);
        if (idx >= 0) {
          records.splice(idx, 1);
          this.saveRecords(m, records);
          return true;
        }
      }
      // 也检查当前月
      const cm = getCurrentMonth();
      if (!months.includes(cm)) {
        const records = this.getRecords(cm);
        const idx = records.findIndex(r => r._id === recordId || r.id === recordId);
        if (idx >= 0) {
          records.splice(idx, 1);
          this.saveRecords(cm, records);
          return true;
        }
      }
      return false;
    },

    /** 按日期范围获取记录 */
    getRecordsByDateRange(startDate, endDate) {
      const months = this.getAllMonths();
      const cm = getCurrentMonth();
      if (!months.includes(cm)) months.push(cm);
      const all = [];
      for (const m of months) {
        const records = this.getRecords(m);
        for (const r of records) {
          if (r.recordDate >= startDate && r.recordDate <= endDate) {
            all.push(r);
          }
        }
      }
      all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return all;
    },

    /** 获取总储蓄 */
    getTotalSavings() {
      let total = 0;
      const months = this.getAllMonths();
      for (const m of months) {
        const cfg = this.getBudget(m);
        if (cfg && cfg.plannedSaving) total += cfg.plannedSaving;
      }
      return total;
    }
  };

  // ======================== 主应用 ========================
  class BudgetApp {
    constructor() {
      this.state = {
        currentTab: 'index',
        month: getCurrentMonth(),
        totalBudget: 0,
        plannedSaving: 0,
        availableBudget: 0,
        totalExpense: 0,
        remainingBudget: 0,
        expensePercent: 0,
        dailyLimit: 0,
        todayExpense: 0,
        remainingDays: 0,
        categories: [],
        categoryList: [],
        records: [],
        totalIncome: 0,
        budgetUsedPercent: 0,
        hasBudget: false,
        showWarning: false,
        warningText: '',
        dailyAffordable: 0,
        dailyCompression: 0,
        overQuotaCategories: [],
        // 周期
        cycleStart: getDefaultCycleStart(),
        cycleEnd: getDefaultCycleEnd(),
        cycleDays: BudgetCalc.calcDaysBetween(getDefaultCycleStart(), getDefaultCycleEnd()),
        // 日历
        calendarYear: new Date().getFullYear(),
        calendarMonth: new Date().getMonth() + 1,
        // 编辑
        editingCategory: null,
        editName: '',
        editQuota: '',
        editColor: '#0D9488',
        // 记录表单
        recordType: 'expense',
        recordAmount: '',
        recordCategory: '',
        recordNote: '',
        recordDate: getToday(),
        // 统计
        statsMonth: getCurrentMonth(),
        statsCurrentMonth: getCurrentMonth(),
        categoryStats: [],
        dailyStats: [],
        maxDailyExpense: 0,
        // 列表
        listPage: 1,
        listMonth: getCurrentMonth(),
        // 月份列表
        allMonths: []
      };
    }

    init() {
      this.loadState();
      this.bindEvents();
      this.switchTab('index');
    }

    /** 从 localStorage 加载状态 */
    loadState() {
      const month = this.state.month;
      const config = Storage.getBudget(month);
      if (config) {
        this.state.totalBudget = config.totalBudget || 0;
        this.state.plannedSaving = config.plannedSaving || 0;
        this.state.availableBudget = config.availableBudget || 0;
        this.state.categories = config.categories || [];
        this.state.hasBudget = true;
        if (config.cycleStart) this.state.cycleStart = config.cycleStart;
        if (config.cycleEnd) this.state.cycleEnd = config.cycleEnd;
        if (config.cycleDays) this.state.cycleDays = config.cycleDays;
        else if (config.cycleStart && config.cycleEnd) {
          this.state.cycleDays = BudgetCalc.calcDaysBetween(config.cycleStart, config.cycleEnd);
        }
      } else {
        this.state.categories = DEFAULT_CATEGORIES.map(c => ({ ...c, spent: 0 }));
        this.state.hasBudget = false;
      }
      this.state.records = Storage.getRecords(month);
      this.state.allMonths = Storage.getAllMonths();
      this.recalcStats();
    }

    /** 重算统计数据 */
    recalcStats() {
      const records = this.state.records;
      let totalIncome = 0, totalExpense = 0;
      const catMap = {};
      const dayMap = {};

      records.forEach(r => {
        if (r.type === 'income') totalIncome += r.amount;
        else {
          totalExpense += r.amount;
          const cat = r.category || '其他';
          if (!catMap[cat]) catMap[cat] = { name: cat, spent: 0, quota: 0, color: '#0D9488' };
          catMap[cat].spent += r.amount;
        }
        const day = r.recordDate;
        if (!dayMap[day]) dayMap[day] = { date: day, income: 0, expense: 0 };
        if (r.type === 'income') dayMap[day].income += r.amount;
        else dayMap[day].expense += r.amount;
      });

      this.state.totalIncome = Math.round(totalIncome * 100) / 100;
      this.state.totalExpense = Math.round(totalExpense * 100) / 100;

      // 合并配额
      const cats = this.state.categories || [];
      const catStatsArr = Object.values(catMap);
      cats.forEach(c => {
        if (!catMap[c.name]) {
          catStatsArr.push({ name: c.name, spent: 0, quota: c.quota || 0, color: c.color || '#0D9488' });
        } else {
          catMap[c.name].quota = c.quota || 0;
          catMap[c.name].color = c.color || '#0D9488';
        }
      });
      this.state.categoryStats = catStatsArr;

      // 每日统计
      this.state.dailyStats = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));
      this.state.maxDailyExpense = this.state.dailyStats.length > 0
        ? Math.max(...this.state.dailyStats.map(d => d.expense), 1) : 0;

      // 预算计算
      const availableBudget = this.state.availableBudget;
      const totalBudget = this.state.totalBudget;
      const remainingBudget = availableBudget - totalExpense;
      const expensePercent = availableBudget > 0 ? Math.min(100, Math.round((totalExpense / availableBudget) * 100)) : 0;
      const budgetUsedPercent = availableBudget > 0 ? Math.min(100, Math.round((totalExpense / availableBudget) * 100)) : 0;

      this.state.totalExpense = Math.round(totalExpense * 100) / 100;
      this.state.remainingBudget = Math.round(remainingBudget * 100) / 100;
      this.state.expensePercent = expensePercent;
      this.state.budgetUsedPercent = budgetUsedPercent;

      // 每日建议
      const cycleEnd = this.state.cycleEnd;
      const dailyInfo = cycleEnd
        ? BudgetCalc.calcDailyLimitForCycle(availableBudget, totalExpense, cycleEnd)
        : BudgetCalc.calcDailyLimit(availableBudget, totalExpense, this.state.month);
      this.state.dailyLimit = dailyInfo.dailyLimit;
      this.state.remainingDays = dailyInfo.remainingDays;

      // 超支预警
      this.state.dailyCompression = remainingBudget < 0
        ? Math.ceil(Math.abs(remainingBudget) / Math.max(1, dailyInfo.remainingDays)) : 0;
      this.state.dailyAffordable = remainingBudget < 0
        ? BudgetCalc.calcDailyAffordable(totalBudget, totalExpense, dailyInfo.remainingDays)
        : dailyInfo.dailyLimit;

      // 今日消费
      const today = getToday();
      const todayStat = this.state.dailyStats.find(d => d.date === today);
      this.state.todayExpense = todayStat ? todayStat.expense : 0;

      // 分类超支
      this.state.overQuotaCategories = cats
        .filter(c => c.quota > 0)
        .map(c => {
          const stat = catMap[c.name] || { spent: 0 };
          return { ...c, spent: stat.spent || 0, isOver: (stat.spent || 0) > c.quota };
        })
        .filter(c => c.isOver);

      // 预警文字
      let showWarning = false, warningText = '';
      if (remainingBudget <= 0) {
        showWarning = true;
        warningText = '⚠️ 本周期可消费额度已用尽！剩余 ' + dailyInfo.remainingDays + ' 天，建议每日花销控制在 ' + this.state.dailyAffordable.toFixed(2) + ' 元左右';
      } else if (expensePercent >= 90) {
        showWarning = true;
        warningText = '⚠️ 本周期预算仅剩 ' + remainingBudget.toFixed(2) + ' 元（已用 ' + expensePercent + '%）';
      } else if (this.state.overQuotaCategories.length > 0) {
        showWarning = true;
        warningText = '⚠️ ' + this.state.overQuotaCategories.map(c => c.name).join('、') + ' 分类已超出月度配额';
      }
      this.state.showWarning = showWarning;
      this.state.warningText = warningText;
    }

    /** 绑定全局事件 */
    bindEvents() {
      // 底部 Tab 切换
      document.querySelectorAll('.tab-item').forEach(el => {
        el.addEventListener('click', () => this.switchTab(el.dataset.tab));
      });

      // 记录页 - 类型切换
      document.getElementById('btn-expense')?.addEventListener('click', () => this.setRecordType('expense'));
      document.getElementById('btn-income')?.addEventListener('click', () => this.setRecordType('income'));
      // 金额输入
      document.getElementById('input-amount')?.addEventListener('input', e => {
        e.target.value = e.target.value.replace(/[^\d.]/g, '');
      });
      // 保存记录
      document.getElementById('btn-save-record')?.addEventListener('click', () => this.saveRecord());
      // 记录日期
      document.getElementById('input-date')?.addEventListener('change', e => {
        this.state.recordDate = e.target.value;
      });

      // 设置页 - 打开日历
      document.getElementById('cycle-display')?.addEventListener('click', () => this.openCalendar());
      // 日历导航/操作
      document.getElementById('cal-btn-prev')?.addEventListener('click', () => this.calPrevMonth());
      document.getElementById('cal-btn-next')?.addEventListener('click', () => this.calNextMonth());
      document.getElementById('cal-btn-this-month')?.addEventListener('click', () => this.calSetThisMonth());
      document.getElementById('cal-btn-clear')?.addEventListener('click', () => this.calClearRange());
      document.getElementById('cal-btn-confirm')?.addEventListener('click', () => this.confirmCycle());
      document.getElementById('cal-btn-close')?.addEventListener('click', () => this.closeCalendar());
      // 金额输入
      document.getElementById('input-total-budget')?.addEventListener('input', e => {
        e.target.value = e.target.value.replace(/[^\d.]/g, '');
        this.state.totalBudget = parseFloat(e.target.value) || 0;
        this.renderSettingsCalc();
      });
      document.getElementById('input-planned-saving')?.addEventListener('input', e => {
        e.target.value = e.target.value.replace(/[^\d.]/g, '');
        this.state.plannedSaving = parseFloat(e.target.value) || 0;
        this.renderSettingsCalc();
      });
      // 保存预算
      document.getElementById('btn-save-budget')?.addEventListener('click', () => this.saveBudget());
      // 编辑弹窗
      document.getElementById('btn-edit-cancel')?.addEventListener('click', () => this.closeEditModal());
      document.getElementById('btn-edit-confirm')?.addEventListener('click', () => this.confirmEdit());
      document.getElementById('modal-edit-record')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeEditModal();
      });
      // 数据清零
      const btnReset = document.getElementById('btn-reset-data');
      if (btnReset) btnReset.addEventListener('click', () => this.showResetConfirm());
      const btnResetCancel = document.getElementById('btn-reset-cancel');
      if (btnResetCancel) btnResetCancel.addEventListener('click', () => this.closeResetModal());
      const btnResetOk = document.getElementById('btn-reset-ok');
      if (btnResetOk) btnResetOk.addEventListener('click', () => this.confirmReset());
      const modalReset = document.getElementById('modal-reset');
      if (modalReset) modalReset.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeResetModal();
      });
      // 分类管理
      document.getElementById('btn-categories')?.addEventListener('click', () => this.openCategoryModal());
      // 分类弹窗
      document.getElementById('cat-modal-close')?.addEventListener('click', () => this.closeCategoryModal());
      document.getElementById('cat-btn-save')?.addEventListener('click', () => this.saveCategory());
      document.getElementById('cat-input-name')?.addEventListener('input', e => {
        this.state.editName = e.target.value.trim();
      });
      document.getElementById('cat-input-quota')?.addEventListener('input', e => {
        e.target.value = e.target.value.replace(/[^\d.]/g, '');
        this.state.editQuota = e.target.value;
      });

      // 统计页 - 月份切换
      document.getElementById('stats-btn-prev')?.addEventListener('click', () => this.statsPrevMonth());
      document.getElementById('stats-btn-next')?.addEventListener('click', () => this.statsNextMonth());

      // 列表页 - 月份切换
      document.getElementById('list-btn-prev')?.addEventListener('click', () => this.listPrevMonth());
      document.getElementById('list-btn-next')?.addEventListener('click', () => this.listNextMonth());

      // 日历遮罩关闭
      document.getElementById('modal-calendar')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeCalendar();
      });
      document.getElementById('modal-category')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeCategoryModal();
      });
      document.getElementById('modal-confirm')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeConfirmModal();
      });
      // 收入拆分弹窗
      document.getElementById('input-split-budget')?.addEventListener('input', e => this.onSplitInput('budget', e));
      document.getElementById('input-split-savings')?.addEventListener('input', e => this.onSplitInput('savings', e));
      document.getElementById('btn-alloc-confirm')?.addEventListener('click', () => this.confirmIncomeSplit());
      document.getElementById('btn-alloc-later')?.addEventListener('click', () => this.closeIncomeModal());
      document.getElementById('modal-income')?.addEventListener('click', e => {
        if (e.target === e.currentTarget) this.closeIncomeModal();
      });

      // 全局弹窗关闭按钮
      document.querySelectorAll('.modal-close').forEach(el => {
        el.addEventListener('click', () => {
          el.closest('.modal-overlay').classList.remove('active');
        });
      });
    }

    // ======================== Tab 切换 ========================
    switchTab(tab) {
      this.state.currentTab = tab;
      // 更新 Tab 栏激活态
      document.querySelectorAll('.tab-item').forEach(el => {
        el.classList.toggle('active', el.dataset.tab === tab);
      });
      // 切换页面
      document.querySelectorAll('.page').forEach(el => {
        el.classList.toggle('active', el.id === 'page-' + tab);
      });
      // 渲染对应页面
      this.loadState();
      if (tab === 'index') this.renderIndex();
      else if (tab === 'record') this.renderRecord();
      else if (tab === 'list') this.renderList();
      else if (tab === 'stats') this.renderStats();
      else if (tab === 'settings') this.renderSettings();
      window.scrollTo(0, 0);
    }

    // ======================== 概览页 ========================
    renderIndex() {
      const s = this.state;
      document.getElementById('idx-month-label').textContent = s.month;
      document.getElementById('idx-cycle-range').textContent =
        fmtDateDisplay(s.cycleStart) + ' → ' + fmtDateDisplay(s.cycleEnd);
      document.getElementById('idx-cycle-days').textContent = s.remainingDays + '天';

      if (!s.hasBudget) {
        document.getElementById('idx-no-budget').classList.remove('hidden');
        document.getElementById('idx-has-budget').classList.add('hidden');
        return;
      }
      document.getElementById('idx-no-budget').classList.add('hidden');
      document.getElementById('idx-has-budget').classList.remove('hidden');

      // 概览卡片
      document.getElementById('idx-available').textContent = fmtMoney(s.availableBudget);
      document.getElementById('idx-expense').textContent = fmtMoney(s.totalExpense);
      document.getElementById('idx-remaining').textContent = fmtMoney(Math.abs(s.remainingBudget));
      document.getElementById('idx-remaining-label').textContent = s.remainingBudget >= 0 ? '剩余可消费' : '已超支';
      document.getElementById('idx-remaining').className = 'overview-number ' + (s.remainingBudget >= 0 ? 'text-primary' : 'text-danger');
      document.getElementById('idx-daily-limit').textContent = fmtMoney(s.dailyLimit);
      document.getElementById('idx-today-expense').textContent = fmtMoney(s.todayExpense);

      // 四大统计卡片
      const incomeKey = LS_PREFIX + 'income_budget_' + s.month;
      const periodIncome = parseFloat(localStorage.getItem(incomeKey) || '0');
      const periodSavings = s.plannedSaving || 0;
      document.getElementById('idx-period-income').textContent = fmtMoney(periodIncome);
      document.getElementById('idx-period-expense').textContent = fmtMoney(s.totalExpense);
      document.getElementById('idx-total-savings').textContent = fmtMoney(periodSavings);

      // 现有全部总资金（total_funds）
      let totalFunds = parseFloat(localStorage.getItem(LS_PREFIX + 'total_funds') || '0');
      if (!localStorage.getItem(LS_PREFIX + 'total_funds')) {
        totalFunds = Storage.getTotalSavings();
        localStorage.setItem(LS_PREFIX + 'total_funds', String(totalFunds));
      }
      // 超支自动扣减（每个周期仅一次）
      const deductedKey = LS_PREFIX + 'overspend_deducted_' + s.month;
      if (s.remainingBudget < 0 && !localStorage.getItem(deductedKey)) {
        const deduct = Math.min(Math.abs(s.remainingBudget), totalFunds);
        totalFunds = Math.round((totalFunds - deduct) * 100) / 100;
        localStorage.setItem(LS_PREFIX + 'total_funds', String(Math.max(0, totalFunds)));
        localStorage.setItem(deductedKey, '1');
      }
      // 跨周期结余归入
      const settledKey = LS_PREFIX + 'cycle_settled_' + s.month;
      if (s.cycleEnd && s.remainingBudget > 0 && !localStorage.getItem(settledKey)) {
        if (s.cycleEnd < getToday()) {
          totalFunds = Math.round((totalFunds + s.remainingBudget) * 100) / 100;
          localStorage.setItem(LS_PREFIX + 'total_funds', String(totalFunds));
          localStorage.setItem(settledKey, '1');
        }
      }
      document.getElementById('idx-total-funds').textContent = fmtMoney(totalFunds);

      // 0储蓄超支风险
      const riskBanner = document.getElementById('idx-risk-banner');
      if (s.remainingBudget < 0 && totalFunds <= 0) {
        riskBanner.classList.remove('hidden');
      } else {
        riskBanner.classList.add('hidden');
      }

      // 进度环
      const pct = Math.min(100, s.expensePercent);
      document.getElementById('idx-ring-pct').textContent = pct + '%';
      const ring = document.getElementById('idx-ring-circle');
      const circumference = 2 * Math.PI * 90;
      ring.setAttribute('stroke-dasharray', circumference);
      ring.setAttribute('stroke-dashoffset', circumference * (1 - pct / 100));
      ring.setAttribute('stroke', pct >= 90 ? 'var(--color-danger)' : 'var(--color-primary)');
      document.getElementById('idx-progress-text').textContent = '已消费 ' + fmtMoney(s.totalExpense) + ' / ' + fmtMoney(s.availableBudget);

      // 分类列表
      const catList = document.getElementById('idx-cat-list');
      const cats = s.categories || [];
      const catStats = s.categoryStats || [];
      catList.innerHTML = cats.slice(0, 6).map(c => {
        const stat = catStats.find(s => s.name === c.name) || { spent: 0 };
        const spent = stat.spent || 0;
        const quota = c.quota || 0;
        const pct2 = quota > 0 ? Math.min(100, Math.round((spent / quota) * 100)) : 0;
        const isOver = quota > 0 && spent > quota;
        return `<div class="cat-row">
          <div class="cat-row-header">
            <span class="cat-dot" style="background:${c.color || '#0D9488'}"></span>
            <span class="cat-name">${c.name}</span>
            ${isOver ? '<span class="tag tag-danger">超支</span>' : ''}
            <span class="cat-amount">${fmtMoney(spent)} / ${fmtMoney(quota)}</span>
          </div>
          <div class="cat-bar-wrap">
            <div class="cat-bar ${isOver ? 'bar-danger' : ''}" style="width:${pct2}%;background:${isOver ? 'var(--color-danger)' : c.color || '#0D9488'}"></div>
          </div>
        </div>`;
      }).join('');

      // 预警
      const warningBox = document.getElementById('idx-warning');
      if (s.showWarning) {
        warningBox.classList.remove('hidden');
        document.getElementById('idx-warning-text').textContent = s.warningText;
      } else {
        warningBox.classList.add('hidden');
      }

      // 超支建议卡片
      const compressionCard = document.getElementById('idx-compression');
      if (s.remainingBudget < 0) {
        compressionCard.classList.remove('hidden');
        document.getElementById('idx-abs-remaining').textContent = fmtMoney(Math.abs(s.remainingBudget));
        document.getElementById('idx-remaining-days').textContent = s.remainingDays;
        document.getElementById('idx-daily-affordable').textContent = fmtMoney(s.dailyAffordable);
      } else {
        compressionCard.classList.add('hidden');
      }
    }

    // ======================== 记账页 ========================
    renderRecord() {
      this.state.recordDate = getToday();
      this.state.recordCategory = '';
      document.getElementById('input-date').value = getToday();
      document.getElementById('input-amount').value = '';
      document.getElementById('input-note').value = '';
      this.state.recordAmount = '';
      this.state.recordNote = '';
      this.setRecordType('expense');
      // 默认选中第一个分类
      const cats = this.state.categories || [];
      if (cats.length > 0) this.state.recordCategory = cats[0].name;
      this.renderCategoryPicker();
    }

    setRecordType(type) {
      this.state.recordType = type;
      document.getElementById('btn-expense').classList.toggle('type-active', type === 'expense');
      document.getElementById('btn-income').classList.toggle('type-active', type === 'income');
      if (type === 'income') {
        document.getElementById('record-cat-picker').classList.add('hidden');
        document.getElementById('record-cat-label').classList.add('hidden');
      } else {
        document.getElementById('record-cat-picker').classList.remove('hidden');
        document.getElementById('record-cat-label').classList.remove('hidden');
      }
    }

    renderCategoryPicker() {
      const cats = this.state.categories || [];
      const sel = this.state.recordCategory;
      const html = cats.map(c =>
        `<span class="cat-chip ${sel === c.name ? 'cat-chip-sel' : ''}" data-cat="${c.name}" style="--cat-color:${c.color || '#0D9488'}">${c.name}</span>`
      ).join('');
      document.getElementById('record-cat-picker').innerHTML = html;

      // 绑定点击
      document.querySelectorAll('#record-cat-picker .cat-chip').forEach(el => {
        el.addEventListener('click', () => {
          this.state.recordCategory = el.dataset.cat;
          this.renderCategoryPicker();
        });
      });
    }

    saveRecord() {
      const type = this.state.recordType;
      const amountVal = parseFloat(document.getElementById('input-amount').value);
      const category = this.state.recordCategory;
      const note = (document.getElementById('input-note')?.value || '').trim();
      const recordDate = document.getElementById('input-date').value || getToday();

      if (!amountVal || amountVal <= 0) { this.showToast('请输入金额'); return; }
      if (type === 'expense' && !category) {
        // 默认选第一个分类
        const cats = this.state.categories;
        if (cats && cats.length > 0) this.state.recordCategory = cats[0].name;
        else { this.showToast('请先设置支出分类'); return; }
      }

      const month = recordDate.substring(0, 7);
      const record = {
        _id: genId(),
        id: genId(),
        type: type,
        amount: amountVal,
        category: type === 'expense' ? (this.state.recordCategory || '其他') : '',
        note: note,
        recordDate: recordDate,
        month: month,
        createdAt: new Date().toISOString()
      };

      Storage.addRecord(record);

      // 清空表单
      document.getElementById('input-amount').value = '';
      document.getElementById('input-note').value = '';
      this.state.recordAmount = '';
      this.state.recordNote = '';
      if (this.state.categories && this.state.categories.length > 0) {
        this.state.recordCategory = this.state.categories[0].name;
      }

      // 收入记账：弹出分流选择弹窗
      if (type === 'income') {
        this.state._pendingIncomeAmount = amountVal;
        this.state._pendingIncomeMonth = month;
        this.state._pendingIncomeId = record._id;  // 用于后续回填拆分信息
        this.showIncomeModal(amountVal);
        return;
      }

      this.showToast('记账成功 ✓');
      // 检查超支
      this.checkOverspend(type, amountVal, month);
    }

    checkOverspend(type, amountVal, month) {
      if (type !== 'expense') return;
      this.loadState();
      const s = this.state;

      // 分类超支
      const cat = s.categories.find(c => c.name === s.recordCategory);
      if (cat && cat.quota > 0) {
        const stat = s.categoryStats.find(cs => cs.name === cat.name);
        if (stat && stat.spent > cat.quota) {
          this.showModal('分类超支提醒',
            `"${cat.name}" 分类已超出周期配额 ${fmtMoney(stat.spent - cat.quota)} 元。\n建议在其他分类中节省开支。`);
          return;
        }
      }

      // 月度超支
      if (s.remainingBudget <= 0) {
        this.showModal('周期预算用尽',
          `本周期可消费额度已用尽！\n剩余 ${s.remainingDays} 天，想要平衡整体预算，后续每日花销建议控制在 ${fmtMoney(s.dailyAffordable)} 元左右。`);
      } else if (s.expensePercent >= 90) {
        this.showModal('预算即将用尽',
          `本周期预算已使用 ${s.expensePercent}%，剩余 ${fmtMoney(s.remainingBudget)} 元。\n请谨慎消费。`);
      }
    }

    // ======================== 账单列表页 ========================
    renderList() {
      const month = this.state.listMonth;
      document.getElementById('list-month').textContent = month;
      // 更新箭头禁用态
      const nextBtn = document.getElementById('list-btn-next');
      if (month >= getCurrentMonth()) {
        nextBtn.classList.add('disabled');
      } else {
        nextBtn.classList.remove('disabled');
      }
      const records = Storage.getRecords(month);
      this.state.records = records;
      document.getElementById('list-count').textContent = records.length + ' 条';

      const listEl = document.getElementById('list-items');
      if (records.length === 0) {
        listEl.innerHTML = '<div class="empty-state"><div class="empty-icon">📭</div><p>暂无记录</p></div>';
        return;
      }

      listEl.innerHTML = records.map((r, i) => {
        const isIncome = r.type === 'income';
        const sign = isIncome ? '+' : '-';
        const cls = isIncome ? 'income' : 'expense';
        return `<div class="list-item" data-id="${r._id || r.id}">
          <div class="list-item-left">
            <span class="list-cat-icon" style="background:${isIncome ? 'var(--color-success)' : (this.getCatColor(r.category) || '#0D9488')}">${isIncome ? '💰' : '💳'}</span>
            <div>
              <div class="list-item-cat">${isIncome ? '收入' : (r.category || '其他')}</div>
              <div class="list-item-date">${r.recordDate} ${r.note ? '· ' + r.note : ''}</div>
            </div>
          </div>
          <div class="list-item-right">
            <span class="list-item-amount amount-${cls}">${sign}${fmtMoney(r.amount)}</span>
            <span class="list-item-edit" data-idx="${i}" title="修改">✏️</span>
            <span class="list-item-del" data-id="${r._id || r.id}" title="删除">🗑</span>
          </div>
        </div>`;
      }).join('');

      // 绑定编辑
      listEl.querySelectorAll('.list-item-edit').forEach(el => {
        el.addEventListener('click', e => {
          e.stopPropagation();
          this.openEditModal(parseInt(el.dataset.idx));
        });
      });
      // 绑定删除
      listEl.querySelectorAll('.list-item-del').forEach(el => {
        el.addEventListener('click', e => {
          e.stopPropagation();
          this.confirmDeleteRecord(el.dataset.id);
        });
      });
    }

    getCatColor(name) {
      const cats = this.state.categories || [];
      const c = cats.find(c => c.name === name);
      return c ? c.color : '#0D9488';
    }

    confirmDeleteRecord(id) {
      this._deleteRecordId = id;
      document.getElementById('confirm-title').textContent = '删除确认';
      document.getElementById('confirm-msg').textContent = '确定要删除这条记录吗？删除后无法恢复。';
      document.getElementById('btn-confirm-ok').onclick = () => {
        const record = this.state.records.find(r => (r._id || r.id) === id);
        Storage.deleteRecord(id);

        // ★ 完整回退收入记录的全部资金影响
        if (record && record.type === 'income') {
          this._reverseIncomeRecord(record);
        }

        this.closeConfirmModal();
        this.showToast('已删除 ✓');
        this.loadState();
        this.renderList();
        // 同步刷新首页统计
        if (this.state.currentTab === 'index') this.renderIndex();
      };
      document.getElementById('modal-confirm').classList.add('active');
    }

    // ==================== 编辑功能 ====================

    openEditModal(index) {
      const record = this.state.records[index];
      if (!record) return;
      this.state._editingIndex = index;
      this.state._editingId = record._id || record.id;
      this.state._editingOldType = record.type;
      this.state._editingOldAmount = record.amount;
      this.state._editingOldMonth = record.month || this.state.month;

      document.getElementById('edit-record-type').value = record.type || 'expense';
      document.getElementById('edit-record-amount').value = record.amount || '';
      document.getElementById('edit-record-cat-wrap').style.display = (record.type === 'income') ? 'none' : 'block';
      document.getElementById('edit-record-note').value = record.note || '';

      // 分类chips
      const cats = this.state.categories || [];
      this.state._editCategory = record.category || (cats.length > 0 ? cats[0].name : '');
      document.getElementById('edit-cat-chips').innerHTML = cats.map(c =>
        `<span class="cat-chip ${this.state._editCategory === c.name ? 'cat-chip-sel' : ''}" data-cat="${c.name}" style="--cat-color:${c.color || '#0D9488'}">${c.name}</span>`
      ).join('');
      document.querySelectorAll('#edit-cat-chips .cat-chip').forEach(el => {
        el.addEventListener('click', () => {
          this.state._editCategory = el.dataset.cat;
          document.querySelectorAll('#edit-cat-chips .cat-chip').forEach(e => e.classList.remove('cat-chip-sel'));
          el.classList.add('cat-chip-sel');
        });
      });

      document.getElementById('edit-record-type').onchange = function () {
        document.getElementById('edit-record-cat-wrap').style.display = this.value === 'income' ? 'none' : 'block';
      };

      document.getElementById('modal-edit-record').classList.add('active');
    }

    closeEditModal() {
      document.getElementById('modal-edit-record').classList.remove('active');
    }

    confirmEdit() {
      const index = this.state._editingIndex;
      const oldRecord = this.state.records[index];
      if (!oldRecord) return;

      const newType = document.getElementById('edit-record-type').value;
      const newAmount = parseFloat(document.getElementById('edit-record-amount').value) || 0;
      const newNote = document.getElementById('edit-record-note').value.trim();
      const newCategory = newType === 'expense' ? this.state._editCategory : '';

      if (!newAmount || newAmount <= 0) { this.showToast('请输入有效金额'); return; }
      if (newType === 'expense' && !newCategory) { this.showToast('请选择分类'); return; }

      const month = oldRecord.month || this.state.month;

      // ★ Step 1: 完整回退旧记录的资金影响
      if (oldRecord.type === 'income') {
        this._reverseIncomeRecord(oldRecord);
      }

      // ★ Step 2: 更新 localStorage 中的记录
      const updatedRecord = {
        ...oldRecord,
        type: newType,
        amount: Math.round(newAmount * 100) / 100,
        category: newCategory,
        note: newNote,
        month: month
      };
      // 清除旧的拆分信息（类型可能已变）
      delete updatedRecord.splitBudget;
      delete updatedRecord.splitSavings;

      const records = Storage.getRecords(month);
      const ri = records.findIndex(r => (r._id || r.id) === (oldRecord._id || oldRecord.id));
      if (ri >= 0) {
        records[ri] = updatedRecord;
        Storage.saveRecords(month, records);
      }

      // ★ Step 3: 若改为收入，应用新的资金变动（编辑场景默认 100% 归入消费预算）
      if (newType === 'income') {
        const splitBudget = newAmount;
        const splitSavings = 0;
        this._applyIncomeRecord({
          _id: (oldRecord._id || oldRecord.id),
          amount: newAmount,
          month: month,
          splitBudget: splitBudget,
          splitSavings: splitSavings
        });
        // 回填拆分信息到记录
        const recs2 = Storage.getRecords(month);
        const ri2 = recs2.findIndex(r => (r._id || r.id) === (oldRecord._id || oldRecord.id));
        if (ri2 >= 0) {
          recs2[ri2].splitBudget = splitBudget;
          recs2[ri2].splitSavings = splitSavings;
          Storage.saveRecords(month, recs2);
        }
      }

      document.getElementById('modal-edit-record').classList.remove('active');
      this.showToast('已更新 ✓');
      this.loadState();
      this.renderList();
      // 同步刷新首页统计
      if (this.state.currentTab === 'index') this.renderIndex();
    }

    /**
     * ★ 回退一笔收入记录的全部资金影响
     * 包括：预算配置(totalBudget/plannedSaving/availableBudget)、income_budget 计数器、total_funds
     */
    _reverseIncomeRecord(record) {
      const month = record.month || this.state.month;
      const splitBudget = record.splitBudget !== undefined ? record.splitBudget : record.amount;
      const splitSavings = record.splitSavings !== undefined ? record.splitSavings : 0;

      // 回退预算配置
      const config = Storage.getBudget(month);
      if (config) {
        config.totalBudget = Math.max(0, Math.round(((config.totalBudget || 0) - splitBudget) * 100) / 100);
        config.plannedSaving = Math.max(0, Math.round(((config.plannedSaving || 0) - splitSavings) * 100) / 100);
        config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
        const cd = config.cycleDays || 30;
        config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cd)) * 100) / 100;
        Storage.saveBudget(config);
      }

      // 回退 income_budget 计数器
      if (splitBudget > 0) {
        const ik = LS_PREFIX + 'income_budget_' + month;
        let cur = parseFloat(localStorage.getItem(ik) || '0');
        cur = Math.max(0, Math.round((cur - splitBudget) * 100) / 100);
        localStorage.setItem(ik, cur.toFixed(2));
      }

      // 回退 total_funds
      if (splitSavings > 0) {
        let funds = parseFloat(localStorage.getItem(LS_PREFIX + 'total_funds') || '0');
        funds = Math.max(0, Math.round((funds - splitSavings) * 100) / 100);
        localStorage.setItem(LS_PREFIX + 'total_funds', funds.toFixed(2));
      }
    }

    /**
     * ★ 应用一笔收入记录的全部资金影响（正向）
     */
    _applyIncomeRecord(record) {
      const month = record.month || this.state.month;
      const splitBudget = record.splitBudget !== undefined ? record.splitBudget : record.amount;
      const splitSavings = record.splitSavings !== undefined ? record.splitSavings : 0;

      const config = Storage.getBudget(month);
      if (config) {
        config.totalBudget = Math.round(((config.totalBudget || 0) + splitBudget) * 100) / 100;
        config.plannedSaving = Math.round(((config.plannedSaving || 0) + splitSavings) * 100) / 100;
        config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
        const cd = config.cycleDays || 30;
        config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cd)) * 100) / 100;
        Storage.saveBudget(config);
      }

      if (splitBudget > 0) {
        const ik = LS_PREFIX + 'income_budget_' + month;
        let cur = parseFloat(localStorage.getItem(ik) || '0');
        localStorage.setItem(ik, (cur + splitBudget).toFixed(2));
      }

      if (splitSavings > 0) {
        let funds = parseFloat(localStorage.getItem(LS_PREFIX + 'total_funds') || '0');
        localStorage.setItem(LS_PREFIX + 'total_funds', (funds + splitSavings).toFixed(2));
      }
    }

    listPrevMonth() {
      const [y, m] = this.state.listMonth.split('-').map(Number);
      this.state.listMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
      this.renderList();
    }

    listNextMonth() {
      const [y, m] = this.state.listMonth.split('-').map(Number);
      const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
      if (next <= getCurrentMonth()) {
        this.state.listMonth = next;
        this.renderList();
      }
    }

    // ======================== 统计页 ========================
    renderStats() {
      const month = this.state.statsMonth;
      document.getElementById('stats-month').textContent = month;
      // 更新箭头禁用态
      const nextBtn = document.getElementById('stats-btn-next');
      if (month >= this.state.statsCurrentMonth) {
        nextBtn.classList.add('disabled');
      } else {
        nextBtn.classList.remove('disabled');
      }
      this.loadState();

      // 切换到统计月份的数据
      const config = Storage.getBudget(month);
      const records = Storage.getRecords(month);
      let totalIncome = 0, totalExpense = 0;
      const catMap = {};
      const dayMap = {};

      records.forEach(r => {
        if (r.type === 'income') totalIncome += r.amount;
        else {
          totalExpense += r.amount;
          const cat = r.category || '其他';
          if (!catMap[cat]) catMap[cat] = { name: cat, spent: 0, quota: 0, color: '#0D9488' };
          catMap[cat].spent += r.amount;
        }
        const day = r.recordDate;
        if (!dayMap[day]) dayMap[day] = { date: day, income: 0, expense: 0 };
        if (r.type === 'income') dayMap[day].income += r.amount;
        else dayMap[day].expense += r.amount;
      });

      // 合并配额
      const budgetCats = config ? (config.categories || []) : [];
      budgetCats.forEach(c => {
        if (catMap[c.name]) {
          catMap[c.name].quota = c.quota || 0;
          catMap[c.name].color = c.color || '#0D9488';
        } else {
          catMap[c.name] = { name: c.name, spent: 0, quota: c.quota || 0, color: c.color || '#0D9488' };
        }
      });

      const availableBudget = config ? (config.availableBudget || 0) : 0;
      const remainingBudget = availableBudget - totalExpense;
      const totalSavings = Storage.getTotalSavings();
      const budgetUsedPercent = availableBudget > 0
        ? Math.min(100, Math.round((totalExpense / availableBudget) * 100)) : 0;

      document.getElementById('stats-income').textContent = fmtMoney(totalIncome);
      document.getElementById('stats-expense').textContent = fmtMoney(totalExpense);
      document.getElementById('stats-savings').textContent = fmtMoney(totalSavings);
      document.getElementById('stats-remaining').textContent = fmtMoney(remainingBudget);
      document.getElementById('stats-remaining').className = remainingBudget < 0 ? 'stat-value text-danger' : 'stat-value text-primary';

      // 进度条
      if (availableBudget > 0) {
        document.getElementById('stats-budget-bar-wrap').classList.remove('hidden');
        document.getElementById('stats-budget-pct').textContent = budgetUsedPercent + '%';
        document.getElementById('stats-budget-bar').style.width = budgetUsedPercent + '%';
        document.getElementById('stats-budget-bar').className = 'usage-bar-fill ' + (budgetUsedPercent >= 90 ? 'bar-danger' : '');
      } else {
        document.getElementById('stats-budget-bar-wrap').classList.add('hidden');
      }

      // 分类占比
      const catStatsArr = Object.values(catMap);
      const hasCatData = catStatsArr.some(c => c.spent > 0);
      if (hasCatData) {
        document.getElementById('stats-cat-section').classList.remove('hidden');
        document.getElementById('stats-cat-list').innerHTML = catStatsArr
          .filter(c => c.spent > 0)
          .sort((a, b) => b.spent - a.spent)
          .map(c => {
            const pct = totalExpense > 0 ? Math.round((c.spent / totalExpense) * 1000) / 10 : 0;
            const quota = c.quota || 0;
            const isOver = quota > 0 && c.spent > quota;
            return `<div class="stat-cat-row">
              <div class="stat-cat-header">
                <span class="cat-dot" style="background:${c.color || '#0D9488'}"></span>
                <span class="cat-name">${c.name}</span>
                <span class="cat-pct">${fmtMoney(c.spent)} (${pct}%)</span>
              </div>
              <div class="cat-bar-wrap">
                <div class="cat-bar" style="width:${pct}%;background:${c.color || '#0D9488'}"></div>
              </div>
              ${quota > 0 ? `<div class="stat-cat-quota">
                <span class="text-xs text-light">配额 ${fmtMoney(quota)}</span>
                <span class="text-xs ${isOver ? 'text-danger' : 'text-secondary'}">${isOver ? '超支 ' + fmtMoney(c.spent - quota) : '剩余 ' + fmtMoney(quota - c.spent)}</span>
              </div>` : ''}
            </div>`;
          }).join('');
      } else {
        document.getElementById('stats-cat-section').classList.add('hidden');
      }

      // 每日趋势
      const dailyArr = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));
      if (dailyArr.length > 0) {
        document.getElementById('stats-daily-section').classList.remove('hidden');
        const maxExp = Math.max(...dailyArr.map(d => d.expense), 1);
        const threshold = availableBudget > 0 ? availableBudget / 30 : 0;
        document.getElementById('stats-daily-chart').innerHTML = dailyArr.map(d => {
          const h = (d.expense / maxExp * 100);
          const barColor = d.expense > threshold ? 'var(--color-danger)' : 'var(--color-primary)';
          return `<div class="daily-bar-col">
            <div class="daily-bar-fill-wrap"><div class="daily-bar-fill" style="height:${h}%;background:${barColor}"></div></div>
            <span class="daily-bar-label">${d.date.substring(8)}</span>
          </div>`;
        }).join('');
      } else {
        document.getElementById('stats-daily-section').classList.add('hidden');
      }

      // 超支建议（仅当前月份显示）
      if (remainingBudget < 0 && month === getCurrentMonth()) {
        const cycleEnd = config ? config.cycleEnd : null;
        const remDays = cycleEnd
          ? BudgetCalc.calcCycleRemainingDays(cycleEnd)
          : (getDaysInMonth(month) - new Date().getDate());
        const dailyAff = remainingBudget < 0
          ? BudgetCalc.calcDailyAffordable((config ? config.totalBudget : 0) || 0, totalExpense, Math.max(1, remDays))
          : 0;
        document.getElementById('stats-compression').classList.remove('hidden');
        document.getElementById('stats-abs-remaining').textContent = fmtMoney(Math.abs(remainingBudget));
        document.getElementById('stats-remaining-days').textContent = Math.max(1, remDays);
        document.getElementById('stats-daily-affordable').textContent = fmtMoney(dailyAff);
      } else {
        document.getElementById('stats-compression').classList.add('hidden');
      }
    }

    statsPrevMonth() {
      const [y, m] = this.state.statsMonth.split('-').map(Number);
      this.state.statsMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
      this.renderStats();
    }

    statsNextMonth() {
      const [y, m] = this.state.statsMonth.split('-').map(Number);
      const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
      if (next <= this.state.statsCurrentMonth) {
        this.state.statsMonth = next;
        this.renderStats();
      }
    }

    // ======================== 设置页 ========================
    renderSettings() {
      const s = this.state;
      // 周期显示
      document.getElementById('settings-cycle-start').textContent = fmtDateDisplay(s.cycleStart);
      document.getElementById('settings-cycle-end').textContent = fmtDateDisplay(s.cycleEnd);
      document.getElementById('settings-cycle-days').textContent = s.cycleDays + '天';

      // 表单
      document.getElementById('input-total-budget').value = s.totalBudget > 0 ? s.totalBudget : '';
      document.getElementById('input-planned-saving').value = s.plannedSaving > 0 ? s.plannedSaving : '';

      // 分类标签
      const cats = s.categories || [];
      const tagsHtml = cats.map(c =>
        `<span class="cat-tag" style="background:${c.color || '#0D9488'}15;color:${c.color || '#0D9488'}">${c.name}${c.quota > 0 ? ' ¥' + c.quota : ''}</span>`
      ).join('');
      document.getElementById('settings-cat-tags').innerHTML = tagsHtml;
      document.getElementById('settings-cat-count').textContent = cats.length;

      this.renderSettingsCalc();
    }

    renderSettingsCalc() {
      const totalBudget = parseFloat(document.getElementById('input-total-budget')?.value) || 0;
      const plannedSaving = parseFloat(document.getElementById('input-planned-saving')?.value) || 0;
      const cycleDays = this.state.cycleDays || 1;
      const available = BudgetCalc.calcAvailableBudget(totalBudget, plannedSaving);
      const daily = Math.round((available / cycleDays) * 100) / 100;
      document.getElementById('settings-available').textContent = fmtMoney(available);
      document.getElementById('settings-daily').textContent = fmtMoney(daily);
      document.getElementById('settings-formula-desc').textContent =
        '将 ' + fmtMoney(available) + ' 元均分到 ' + cycleDays + ' 天，建议每日消费不超过 ' + fmtMoney(daily) + ' 元';
    }

    saveBudget() {
      const totalBudgetVal = parseFloat(document.getElementById('input-total-budget')?.value) || 0;
      const plannedSavingVal = parseFloat(document.getElementById('input-planned-saving')?.value) || 0;
      const categories = this.state.categories || [];

      if (!totalBudgetVal || totalBudgetVal <= 0) { this.showToast('请输入有效的周期总额度'); return; }
      if (plannedSavingVal > totalBudgetVal) { this.showToast('计划储蓄额不能超过周期总额度'); return; }
      if (categories.length === 0) { this.showToast('请至少设置一个支出分类'); return; }

      const availableBudget = BudgetCalc.calcAvailableBudget(totalBudgetVal, plannedSavingVal);
      const dailyLimit = Math.round((availableBudget / (this.state.cycleDays || 1)) * 100) / 100;

      const config = {
        month: this.state.month,
        totalBudget: totalBudgetVal,
        plannedSaving: plannedSavingVal,
        availableBudget,
        dailyLimit,
        cycleStart: this.state.cycleStart,
        cycleEnd: this.state.cycleEnd,
        cycleDays: this.state.cycleDays,
        categories: categories.map(c => ({
          name: c.name,
          quota: c.quota || 0,
          color: c.color || '#0D9488',
          icon: c.icon || '',
          spent: c.spent || 0
        }))
      };

      Storage.saveBudget(config);
      this.state.totalBudget = totalBudgetVal;
      this.state.plannedSaving = plannedSavingVal;
      this.state.availableBudget = availableBudget;
      this.state.hasBudget = true;
      this.showToast('预算配置已保存 ✓');
    }

    // ======================== 分类管理弹窗 ========================
    openCategoryModal(catIndex) {
      const modal = document.getElementById('modal-category');
      const cats = this.state.categories || [];
      // 渲染分类列表
      document.getElementById('cat-list-in-modal').innerHTML = cats.map((c, i) =>
        `<div class="cat-edit-row">
          <span class="cat-dot" style="background:${c.color || '#0D9488'}"></span>
          <span class="flex-1">${c.name} ${c.quota > 0 ? '· ¥' + c.quota : ''}</span>
          <button class="btn-sm btn-outline" data-edit="${i}">编辑</button>
          <button class="btn-sm btn-danger" data-del="${i}">删除</button>
        </div>`
      ).join('') + '<div class="cat-edit-row" style="justify-content:center"><button class="btn-sm btn-primary" id="cat-btn-add-new">+ 新增分类</button></div>';

      document.getElementById('cat-edit-form').classList.add('hidden');
      modal.classList.add('active');

      // 绑定编辑
      modal.querySelectorAll('[data-edit]').forEach(btn => {
        btn.addEventListener('click', () => this.editCategory(parseInt(btn.dataset.edit)));
      });
      // 绑定删除
      modal.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', () => this.deleteCategory(parseInt(btn.dataset.del)));
      });
      // 新增按钮
      document.getElementById('cat-btn-add-new')?.addEventListener('click', () => this.addNewCategory());
    }

    closeCategoryModal() {
      document.getElementById('modal-category').classList.remove('active');
    }

    addNewCategory() {
      this.state.editingCategory = -1;
      this.state.editName = '';
      this.state.editQuota = '';
      this.state.editColor = COLOR_PRESETS[Math.floor(Math.random() * COLOR_PRESETS.length)];
      this.showCategoryForm();
    }

    editCategory(index) {
      const cat = this.state.categories[index];
      this.state.editingCategory = index;
      this.state.editName = cat.name;
      this.state.editQuota = cat.quota > 0 ? String(cat.quota) : '';
      this.state.editColor = cat.color || '#0D9488';
      this.showCategoryForm();
    }

    showCategoryForm() {
      document.getElementById('cat-edit-form').classList.remove('hidden');
      document.getElementById('cat-input-name').value = this.state.editName;
      document.getElementById('cat-input-quota').value = this.state.editQuota;
      this.renderColorPicker();
    }

    renderColorPicker() {
      const html = COLOR_PRESETS.map(c =>
        `<span class="color-dot ${this.state.editColor === c ? 'color-dot-sel' : ''}" style="background:${c}" data-color="${c}"></span>`
      ).join('');
      document.getElementById('cat-color-picker').innerHTML = html;
      document.querySelectorAll('#cat-color-picker .color-dot').forEach(el => {
        el.addEventListener('click', () => {
          this.state.editColor = el.dataset.color;
          this.renderColorPicker();
        });
      });
    }

    saveCategory() {
      const name = (document.getElementById('cat-input-name')?.value || '').trim();
      if (!name) { this.showToast('请输入分类名称'); return; }

      const quota = parseFloat(document.getElementById('cat-input-quota')?.value) || 0;
      const cats = [...(this.state.categories || [])];

      // 重名检查
      const dup = cats.some((c, i) => c.name === name && i !== this.state.editingCategory);
      if (dup) { this.showToast('该分类名称已存在'); return; }

      const newCat = {
        name, quota, spent: 0,
        color: this.state.editColor,
        icon: '',
        displayQuota: quota.toFixed(2)
      };

      if (this.state.editingCategory >= 0 && this.state.editingCategory < cats.length) {
        newCat.spent = cats[this.state.editingCategory].spent || 0;
        cats[this.state.editingCategory] = newCat;
      } else {
        cats.push(newCat);
      }

      this.state.categories = cats;
      this.closeCategoryModal();
      this.renderSettings();
      this.showToast('分类已保存 ✓');
    }

    deleteCategory(index) {
      const cat = this.state.categories[index];
      this.state._pendingDeleteCat = index;
      document.getElementById('confirm-title').textContent = '删除分类';
      document.getElementById('confirm-msg').textContent = '确定删除分类「' + cat.name + '」吗？';
      document.getElementById('btn-confirm-ok').onclick = () => {
        const cats = [...this.state.categories];
        cats.splice(index, 1);
        this.state.categories = cats;
        this.closeConfirmModal();
        this.closeCategoryModal();
        this.renderSettings();
        this.showToast('已删除');
      };
      document.getElementById('modal-confirm').classList.add('active');
    }

    // ======================== 日历弹窗 ========================
    openCalendar() {
      // 定位到起始月
      if (this.state.cycleStart) {
        const p = this.state.cycleStart.split('-');
        this.state.calendarYear = parseInt(p[0], 10);
        this.state.calendarMonth = parseInt(p[1], 10);
      }
      document.getElementById('modal-calendar').classList.add('active');
      this.buildCalendar();
    }

    closeCalendar() {
      document.getElementById('modal-calendar').classList.remove('active');
    }

    calPrevMonth() {
      if (this.state.calendarMonth === 1) {
        this.state.calendarMonth = 12;
        this.state.calendarYear--;
      } else {
        this.state.calendarMonth--;
      }
      this.buildCalendar();
    }

    calNextMonth() {
      if (this.state.calendarMonth === 12) {
        this.state.calendarMonth = 1;
        this.state.calendarYear++;
      } else {
        this.state.calendarMonth++;
      }
      this.buildCalendar();
    }

    calSetThisMonth() {
      this.state.cycleStart = getDefaultCycleStart();
      this.state.cycleEnd = getDefaultCycleEnd();
      this.state.cycleDays = BudgetCalc.calcDaysBetween(this.state.cycleStart, this.state.cycleEnd);
      this.buildCalendar();
      this.updateCalRangeBar();
    }

    calClearRange() {
      this.state.cycleStart = '';
      this.state.cycleEnd = '';
      this.state.cycleDays = 0;
      this.buildCalendar();
      this.updateCalRangeBar();
    }

    updateCalRangeBar() {
      document.getElementById('cal-range-start').textContent = this.state.cycleStart || '—';
      document.getElementById('cal-range-end').textContent = this.state.cycleEnd || '—';
      const days = this.state.cycleStart && this.state.cycleEnd
        ? BudgetCalc.calcDaysBetween(this.state.cycleStart, this.state.cycleEnd) : 0;
      document.getElementById('cal-preview-days').textContent = days > 0 ? days + '天' : '';
      document.getElementById('cal-btn-confirm').disabled = !(this.state.cycleStart && this.state.cycleEnd);
      document.getElementById('cal-hint').textContent = !this.state.cycleStart ? '请点击起始日期'
        : !this.state.cycleEnd ? '请点击截止日期' : '已选定周期，可重新选择';
    }

    buildCalendar() {
      const { calendarYear, calendarMonth, cycleStart, cycleEnd } = this.state;
      const today = getToday();

      document.getElementById('cal-month-label').textContent = calendarYear + '年 ' + calendarMonth + '月';

      // 当月第一天周几（周一=0...周日=6）
      const firstDay = new Date(calendarYear, calendarMonth - 1, 1);
      let startCol = firstDay.getDay();
      startCol = startCol === 0 ? 6 : startCol - 1;
      const daysInMonth = new Date(calendarYear, calendarMonth, 0).getDate();

      const cells = [];
      for (let i = 0; i < startCol; i++) cells.push({ day: '', date: '', empty: true });
      for (let d = 1; d <= daysInMonth; d++) {
        const mm = String(calendarMonth).padStart(2, '0');
        const dd = String(d).padStart(2, '0');
        const date = `${calendarYear}-${mm}-${dd}`;
        let cls = 'cal-cell cal-day';
        if (date === today) cls += ' cal-today';
        if (date === cycleStart && date === cycleEnd) cls += ' cal-single';
        else if (date === cycleStart) cls += ' cal-start';
        else if (date === cycleEnd) cls += ' cal-end';
        else if (cycleStart && cycleEnd && date > cycleStart && date < cycleEnd) cls += ' cal-in-range';
        cells.push({ day: d, date, empty: false, cls });
      }
      while (cells.length < 42) cells.push({ day: '', date: '', empty: true });

      const grid = document.getElementById('cal-day-grid');
      grid.innerHTML = cells.map(c =>
        `<div class="${c.cls || 'cal-cell cal-empty'}" data-date="${c.date}" data-empty="${c.empty ? '1' : '0'}">${c.empty ? '' : '<span class="cal-day-num">' + c.day + '</span>'}</div>`
      ).join('');

      // 绑定点击
      grid.querySelectorAll('.cal-day').forEach(el => {
        el.addEventListener('click', () => {
          if (el.dataset.empty === '1') return;
          this.onCalendarDayTap(el.dataset.date);
        });
      });

      this.updateCalRangeBar();
    }

    onCalendarDayTap(date) {
      let { cycleStart, cycleEnd } = this.state;
      if ((cycleStart && cycleEnd) || (!cycleStart && !cycleEnd)) {
        cycleStart = date;
        cycleEnd = '';
      } else if (cycleStart && !cycleEnd) {
        if (date < cycleStart) {
          cycleEnd = cycleStart;
          cycleStart = date;
        } else {
          cycleEnd = date;
        }
      }
      this.state.cycleStart = cycleStart;
      this.state.cycleEnd = cycleEnd;
      if (cycleStart && cycleEnd) {
        this.state.cycleDays = BudgetCalc.calcDaysBetween(cycleStart, cycleEnd);
      }
      this.buildCalendar();
    }

    confirmCycle() {
      if (!this.state.cycleStart || !this.state.cycleEnd) {
        this.showToast('请选择起始和截止日期');
        return;
      }
      this.closeCalendar();
      document.getElementById('settings-cycle-start').textContent = fmtDateDisplay(this.state.cycleStart);
      document.getElementById('settings-cycle-end').textContent = fmtDateDisplay(this.state.cycleEnd);
      document.getElementById('settings-cycle-days').textContent = this.state.cycleDays + '天';
      this.renderSettingsCalc();
      this.showToast('预算周期已更新 ✓');
    }

    // ======================== 通用弹窗/Toast ========================
    showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
    }

    showModal(title, content) {
      document.getElementById('modal-alert-title').textContent = title;
      document.getElementById('modal-alert-msg').textContent = content;
      document.getElementById('modal-alert').classList.add('active');
      document.getElementById('btn-alert-ok').onclick = () => {
        document.getElementById('modal-alert').classList.remove('active');
      };
    }

    closeConfirmModal() {
      document.getElementById('modal-confirm').classList.remove('active');
    }

    // ======================== 全部数据清零 ========================

    showResetConfirm() {
      document.getElementById('modal-reset').classList.add('active');
    }

    closeResetModal() {
      document.getElementById('modal-reset').classList.remove('active');
    }

    confirmReset() {
      try {
        // 清空所有该应用的 localStorage 数据
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.indexOf(LS_PREFIX) === 0 ||
              key === 'total_funds' ||
              key.indexOf('income_budget_') === 0 ||
              key.indexOf('overspend_deducted_') === 0 ||
              key.indexOf('cycle_settled_') === 0)) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
      } catch (e) {
        console.error('清空数据失败:', e);
      }

      document.getElementById('modal-reset').classList.remove('active');
      this.showToast('数据已清空 ✓');

      // 重置状态
      this.state = {
        currentTab: 'settings',
        month: getCurrentMonth(),
        totalBudget: 0, plannedSaving: 0, availableBudget: 0,
        totalExpense: 0, remainingBudget: 0, expensePercent: 0,
        dailyLimit: 0, todayExpense: 0, remainingDays: 0,
        categories: DEFAULT_CATEGORIES.map(c => ({ ...c, spent: 0 })),
        categoryList: [], records: [], totalIncome: 0,
        budgetUsedPercent: 0, hasBudget: false,
        showWarning: false, warningText: '',
        dailyAffordable: 0, dailyCompression: 0,
        overQuotaCategories: [],
        cycleStart: getDefaultCycleStart(), cycleEnd: getDefaultCycleEnd(),
        cycleDays: BudgetCalc.calcDaysBetween(getDefaultCycleStart(), getDefaultCycleEnd()),
        calendarYear: new Date().getFullYear(), calendarMonth: new Date().getMonth() + 1,
        editingCategory: null, editName: '', editQuota: '', editColor: '#0D9488',
        recordType: 'expense', recordAmount: '', recordCategory: '', recordNote: '',
        recordDate: getToday(),
        statsMonth: getCurrentMonth(), statsCurrentMonth: getCurrentMonth(),
        categoryStats: [], dailyStats: [], maxDailyExpense: 0,
        listPage: 1, listMonth: getCurrentMonth(),
        allMonths: []
      };
      this.renderSettings();
    }

    // ======================== 收入拆分弹窗 ========================

    showIncomeModal(amount) {
      document.getElementById('income-alloc-amount').textContent = '+ ¥' + fmtMoney(amount);
      document.getElementById('input-split-budget').value = '';
      document.getElementById('input-split-savings').value = '';
      document.getElementById('split-remaining-val').textContent = fmtMoney(amount);
      document.getElementById('split-remainder').className = 'split-remainder remainder-pending';
      document.getElementById('btn-alloc-confirm').disabled = true;
      document.getElementById('modal-income').classList.add('active');
    }

    closeIncomeModal() {
      document.getElementById('modal-income').classList.remove('active');
      this.showToast('记账成功 ✓');
      this.loadState();
      if (this.state.currentTab === 'index') this.renderIndex();
    }

    onSplitInput(field, e) {
      let v = e.target.value.replace(/[^\d.]/g, '');
      const parts = v.split('.');
      if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
      if (parts.length === 2 && parts[1].length > 2) v = parts[0] + '.' + parts[1].substring(0, 2);
      const val = parseFloat(v) || 0;
      const total = this.state._pendingIncomeAmount || 0;

      let budget, savings;
      if (field === 'budget') {
        budget = val;
        savings = Math.max(0, Math.round((total - val) * 100) / 100);
        document.getElementById('input-split-savings').value = savings > 0 ? String(savings) : '';
      } else {
        savings = val;
        budget = Math.max(0, Math.round((total - val) * 100) / 100);
        document.getElementById('input-split-budget').value = budget > 0 ? String(budget) : '';
      }

      const remaining = Math.max(0, Math.round((total - budget - savings) * 100) / 100);
      document.getElementById('split-remaining-val').textContent = fmtMoney(remaining);
      const ok = Math.abs(budget + savings - total) < 0.01;
      const remEl = document.getElementById('split-remainder');
      remEl.className = 'split-remainder ' + (ok ? 'remainder-ok' : 'remainder-pending');
      remEl.innerHTML = ok ? '<span class="text-sm text-success text-bold">✓ 已全额分配</span>' : '<span class="text-sm">未分配：¥<b>' + fmtMoney(remaining) + '</b></span>';
      document.getElementById('btn-alloc-confirm').disabled = !ok;
    }

    confirmIncomeSplit() {
      const amount = this.state._pendingIncomeAmount;
      if (!amount) { this.closeIncomeModal(); return; }
      const budgetVal = parseFloat(document.getElementById('input-split-budget').value) || 0;
      const savingsVal = parseFloat(document.getElementById('input-split-savings').value) || 0;

      if (Math.abs(budgetVal + savingsVal - amount) > 0.01) {
        this.showToast('分配金额合计必须等于收入总额');
        return;
      }

      const month = this.state._pendingIncomeMonth || this.state.month;
      const config = Storage.getBudget(month);
      if (!config) { this.closeIncomeModal(); return; }

      config.totalBudget = Math.round(((config.totalBudget || 0) + budgetVal) * 100) / 100;
      config.plannedSaving = Math.round(((config.plannedSaving || 0) + savingsVal) * 100) / 100;
      config.availableBudget = Math.max(0, (config.totalBudget || 0) - (config.plannedSaving || 0));
      const cd = config.cycleDays || 30;
      config.dailyLimit = Math.round((config.availableBudget / Math.max(1, cd)) * 100) / 100;
      Storage.saveBudget(config);

      if (budgetVal > 0) {
        const ik = LS_PREFIX + 'income_budget_' + month;
        const cur = parseFloat(localStorage.getItem(ik) || '0');
        localStorage.setItem(ik, (cur + budgetVal).toFixed(2));
      }
      if (savingsVal > 0) {
        const tf = parseFloat(localStorage.getItem(LS_PREFIX + 'total_funds') || '0');
        localStorage.setItem(LS_PREFIX + 'total_funds', (tf + savingsVal).toFixed(2));
      }

      // ★ 回填拆分信息到记录（供后续删除/编辑时完整回退资金）
      const pendingId = this.state._pendingIncomeId;
      if (pendingId && month) {
        const recs = Storage.getRecords(month);
        const idx = recs.findIndex(r => (r._id || r.id) === pendingId);
        if (idx >= 0) {
          recs[idx].splitBudget = budgetVal;
          recs[idx].splitSavings = savingsVal;
          Storage.saveRecords(month, recs);
        }
      }

      document.getElementById('modal-income').classList.remove('active');
      this.state._pendingIncomeAmount = 0;
      this.state._pendingIncomeMonth = '';
      this.state._pendingIncomeId = '';
      this.showToast('已分配 ✓');
      this.loadState();
      if (this.state.currentTab === 'index') this.renderIndex();
    }
  }

  // ======================== 启动 ========================
  document.addEventListener('DOMContentLoaded', () => {
    window.app = new BudgetApp();
    window.app.init();
  });
})();
