/**
 * 通用工具函数模块
 */

/**
 * 格式化日期为 YYYY-MM-DD
 * @param {Date|string} date
 * @returns {string}
 */
function formatDate(date) {
  if (typeof date === 'string') {
    date = new Date(date);
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 获取今天的日期字符串 YYYY-MM-DD
 * @returns {string}
 */
function getToday() {
  return formatDate(new Date());
}

/**
 * 格式化日期为友好的中文显示
 * @param {string} dateStr - YYYY-MM-DD
 * @returns {string} 如 "7月30日 周三"
 */
function formatDateCN(dateStr) {
  const parts = dateStr.split('-');
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const date = new Date(parseInt(parts[0]), month - 1, day);
  const weekDay = weekDays[date.getDay()];
  return `${month}月${day}日 ${weekDay}`;
}

/**
 * 格式化时间戳为简短时间
 * @param {Date|string} date
 * @returns {string} 如 "14:30"
 */
function formatTime(date) {
  if (typeof date === 'string') {
    date = new Date(date);
  }
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * 显示 Toast 提示
 * @param {string} title - 提示文字
 * @param {string} icon  - 'success' | 'error' | 'none'
 */
function showToast(title, icon = 'none') {
  wx.showToast({ title, icon, duration: 2000 });
}

/**
 * 显示加载中
 * @param {string} title
 */
function showLoading(title = '加载中...', mask = false) {
  wx.showLoading({ title, mask: mask });
}

/**
 * 隐藏加载中
 */
function hideLoading() {
  wx.hideLoading();
}

/**
 * 显示确认弹窗
 * @param {string} content - 弹窗内容
 * @param {string} title   - 弹窗标题
 * @returns {Promise<boolean>} 用户是否确认
 */
function showConfirm(content, title = '提示') {
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      confirmText: '确定',
      cancelText: '取消',
      success: res => resolve(res.confirm),
      fail: () => resolve(false)
    });
  });
}

/**
 * 简单的防抖函数
 * @param {Function} fn    - 目标函数
 * @param {number}   delay - 延迟毫秒数
 * @returns {Function}
 */
function debounce(fn, delay = 300) {
  let timer = null;
  return function (...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

/**
 * 生成唯一 ID（客户端临时用）
 * @returns {string}
 */
function generateId() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
}

/**
 * 数字转两位小数
 * @param {number} num
 * @returns {string}
 */
function toFixed2(num) {
  return Number(num || 0).toFixed(2);
}

module.exports = {
  formatDate,
  getToday,
  formatDateCN,
  formatTime,
  showToast,
  showLoading,
  hideLoading,
  showConfirm,
  debounce,
  generateId,
  toFixed2
};
