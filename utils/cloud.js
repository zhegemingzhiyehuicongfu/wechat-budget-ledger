/**
 * 数据工具模块 — 优先云函数，失败自动降级本地存储
 * 确保无云环境时 App 仍可正常使用
 */

// 本地存储 key 前缀
const LS_PREFIX = 'budget_ledger_';

/**
 * 创建一个超时 Promise
 * @param {number} ms - 超时毫秒数
 */
function timeoutPromise(ms) {
  return new Promise(function (resolve, reject) {
    setTimeout(function () {
      reject(new Error('云函数调用超时（' + ms + 'ms）'));
    }, ms);
  });
}

/**
 * 调用云函数，失败时降级到本地存储
 * 加 5 秒超时，防止 touristappid 下云函数调用永久挂起
 */
function callFunction(name, data = {}) {
  // 检查云开发是否可用
  if (!wx.cloud) {
    return Promise.reject(new Error('云开发不可用'));
  }

  return Promise.race([
    wx.cloud.callFunction({ name, data }),
    timeoutPromise(5000)
  ])
    .then(res => {
      if (res.result && res.result.code === -1) {
        return Promise.reject(new Error(res.result.errMsg || '操作失败'));
      }
      return res.result;
    });
}

// ==================== 预算配置 ====================

function getBudget(month) {
  return callFunction('getBudget', { month })
    .catch(() => {
      // 降级：从本地存储读取
      const key = LS_PREFIX + 'budget_' + month;
      const saved = wx.getStorageSync(key);
      return saved ? { data: saved, code: 0 } : { data: null, code: 0 };
    });
}

function saveBudget(config) {
  // 先存本地（确保离线可用）
  const key = LS_PREFIX + 'budget_' + config.month;
  wx.setStorageSync(key, config);

  // 尝试云存储
  return callFunction('saveBudget', config)
    .catch(() => ({ code: 0, msg: 'local_saved' }));
}

// ==================== 记账记录 ====================

function addRecord(record) {
  // 先生成本地 ID
  const localId = 'local_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6);
  const fullRecord = {
    ...record,
    _id: localId,
    createdAt: new Date().toISOString()
  };

  // 先存本地
  const records = getLocalRecords(record.month);
  records.unshift(fullRecord);
  saveLocalRecords(record.month, records);

  // 尝试云存储
  return callFunction('addRecord', record)
    .catch(() => ({ code: 0, msg: 'local_saved', _id: localId, record: fullRecord }));
}

function deleteRecord(recordId) {
  // 尝试删除本地记录
  try {
    const allKeys = ['records_'];
    // 遍历所有月份的本地记录
    const info = wx.getStorageInfoSync();
    (info.keys || []).forEach(k => {
      if (k.startsWith(LS_PREFIX + 'records_')) {
        const records = wx.getStorageSync(k) || [];
        const filtered = records.filter(r => r._id !== recordId);
        if (filtered.length < records.length) {
          wx.setStorageSync(k, filtered);
        }
      }
    });
  } catch (e) { /* 忽略 */ }

  return callFunction('deleteRecord', { recordId })
    .catch(() => ({ code: 0, msg: 'local_deleted' }));
}

function getRecords(month, page = 1, pageSize = 50) {
  return callFunction('getRecords', { month, page, pageSize })
    .catch(() => {
      // 降级：从本地存储读取
      const all = getLocalRecords(month);
      const start = (page - 1) * pageSize;
      const data = all.slice(start, start + pageSize);
      return {
        code: 0,
        data: data,
        total: all.length,
        page,
        pageSize,
        hasMore: start + pageSize < all.length
      };
    });
}

// ==================== 统计 ====================

function getStats(month) {
  return callFunction('getStats', { month })
    .catch(() => {
      // 降级：基于本地数据计算统计
      const records = getLocalRecords(month);
      const savings = getTotalLocalSavings();

      let totalIncome = 0, totalExpense = 0;
      const catMap = {};
      const dayMap = {};

      records.forEach(r => {
        if (r.type === 'income') {
          totalIncome += r.amount;
        } else {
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

      return {
        code: 0,
        data: {
          month,
          totalIncome: Math.round(totalIncome * 100) / 100,
          totalExpense: Math.round(totalExpense * 100) / 100,
          totalBudget: 0, plannedSaving: 0, availableBudget: 0,
          remainingBudget: 0 - totalExpense,
          dailyLimit: 0, totalSavings: savings,
          categoryStats: Object.values(catMap),
          dailyStats: Object.values(dayMap),
          overQuotaCategories: [],
          overDailyLimitDates: [],
          dailyCompression: 0,
          dailyAffordable: 0,
          remainingDays: 1,
          budgetConfig: null
        }
      };
    });
}

// ==================== 本地存储辅助函数 ====================

function getLocalRecords(month) {
  const key = LS_PREFIX + 'records_' + month;
  try {
    return wx.getStorageSync(key) || [];
  } catch (e) {
    return [];
  }
}

function saveLocalRecords(month, records) {
  const key = LS_PREFIX + 'records_' + month;
  try {
    // 最多保存 200 条
    wx.setStorageSync(key, records.slice(0, 200));
  } catch (e) {
    console.error('本地存储空间不足:', e);
  }
}

function getTotalLocalSavings() {
  let total = 0;
  try {
    const info = wx.getStorageInfoSync();
    (info.keys || []).forEach(k => {
      if (k.startsWith(LS_PREFIX + 'budget_')) {
        const cfg = wx.getStorageSync(k);
        if (cfg && cfg.plannedSaving) {
          total += cfg.plannedSaving;
        }
      }
    });
  } catch (e) { /* 忽略 */ }
  return total;
}

module.exports = {
  callFunction,
  getBudget,
  saveBudget,
  addRecord,
  deleteRecord,
  getRecords,
  getStats
};
