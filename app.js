/**
 * 月度预算规划记账本 — 小程序入口文件
 * 负责：云开发初始化、全局状态管理、登录状态维护
 */
App({
  /**
   * 小程序启动时触发
   */
  onLaunch: function () {
    // 初始化微信云开发环境
    if (!wx.cloud) {
      console.error('当前微信版本过低，请升级至最新版本以使用云开发能力');
      return;
    }

    wx.cloud.init({
      // env 参数说明：
      // 如不填则使用云开发控制台中第一个创建的默认环境
      // 如需指定环境，请将下方字符串替换为云开发控制台中的 环境ID
      // env: 'your-cloud-env-id',
      traceUser: true // 在云开发控制台「用户管理」中追踪用户访问
    });

    // 全局数据：用于跨页面共享状态
    this.globalData = {
      // 用户 openId，登录后获取
      openId: '',
      // 用户信息
      userInfo: null,
      // 当月预算配置（从云数据库加载）
      budgetConfig: null,
      // 自定义支出分类列表
      categories: [],
      // 当月账单记录缓存
      records: [],
      // 本月月份标识 (YYYY-MM)，用于判断是否需要刷新预算
      currentMonth: ''
    };

    // 从本地缓存恢复用户登录态
    this.restoreLoginState();

    // 注册云函数调用时的鉴权获取
    this.getOpenId();
  },

  /**
   * 从本地缓存恢复登录态
   */
  restoreLoginState: function () {
    const openId = wx.getStorageSync('openId');
    if (openId) {
      this.globalData.openId = openId;
    }
  },

  /**
   * 调用云函数获取 openId 并缓存
   */
  getOpenId: function () {
    // 已有缓存则跳过
    if (this.globalData.openId) {
      console.log('已有 openId 缓存:', this.globalData.openId);
      return;
    }

    wx.cloud.callFunction({
      name: 'login',
      data: {},
      success: res => {
        console.log('云函数 login 调用成功, openId:', res.result.openid);
        this.globalData.openId = res.result.openid;
        wx.setStorageSync('openId', res.result.openid);
      },
      fail: err => {
        console.error('云函数 login 调用失败:', err);
        // 云函数调用失败时的降级处理：使用设备标识
        this.globalData.openId = 'offline_' + Date.now();
      }
    });
  },

  /**
   * 检查并刷新当月预算数据
   * @returns {Promise<object>} 预算配置对象
   */
  refreshBudgetIfNeeded: function () {
    const now = new Date();
    const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    // 月份未变且已有缓存，直接返回
    if (this.globalData.currentMonth === currentMonth && this.globalData.budgetConfig) {
      return Promise.resolve(this.globalData.budgetConfig);
    }

    this.globalData.currentMonth = currentMonth;

    return wx.cloud.callFunction({
      name: 'getBudget',
      data: { month: currentMonth }
    }).then(res => {
      if (res.result && res.result.data) {
        this.globalData.budgetConfig = res.result.data;
        this.globalData.categories = res.result.data.categories || [];
      }
      return this.globalData.budgetConfig;
    }).catch(err => {
      console.error('获取预算配置失败:', err);
      return null;
    });
  }
});
