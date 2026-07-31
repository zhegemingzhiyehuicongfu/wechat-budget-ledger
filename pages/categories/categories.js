/**
 * 分类管理页面 — 自定义支出分类、设置各分类月度配额
 */
const util = require('../../utils/util.js');

// 预设颜色方案 — 青碧色系为主，搭配暖色辅助
const COLOR_PRESETS = [
  '#0D9488', '#14B8A6', '#06B6D4', '#0EA5E9', '#3B82F6',
  '#F59E0B', '#F97316', '#EF4444', '#F43F5E', '#EAB308',
  '#8B5CF6', '#6366F1', '#10B981', '#22C55E', '#84CC16'
];

Page({
  data: {
    categories: [],
    showEditModal: false,
    showDeleteConfirm: false,

    // 编辑表单
    editing: false,           // true=编辑模式, false=新增模式
    editIndex: -1,            // 编辑模式下的分类索引
    editName: '',
    editQuota: '',
    editColor: '#0D9488',
    colorPresets: COLOR_PRESETS,

    // 删除确认
    deleteIndex: -1,
    deleteName: ''
  },

  onLoad() {
    // 从上一页（设置页）获取分类数据
    const pages = getCurrentPages();
    const prevPage = pages[pages.length - 2];
    let cats = [];
    if (prevPage && prevPage.data && prevPage.data.categories) {
      cats = JSON.parse(JSON.stringify(prevPage.data.categories));
    } else {
      // 降级：从本地存储或使用默认分类
      const saved = wx.getStorageSync('temp_categories');
      if (saved && saved.length > 0) {
        cats = saved;
      } else {
        const budgetUtil = require('../../utils/budget.js');
        cats = budgetUtil.DEFAULT_CATEGORIES.map(c => ({ ...c, spent: 0 }));
      }
    }
    // 添加 WXML 显示字段
    cats = cats.map(c => ({ ...c, displayQuota: (c.quota || 0).toFixed(2) }));
    this.setData({ categories: cats });
  },

  /**
   * 返回上一页并传递更新后的分类数据
   */
  saveToPrevPage() {
    const pages = getCurrentPages();
    const prevPage = pages[pages.length - 2];
    if (prevPage) {
      prevPage.setData({ categories: this.data.categories });
      if (typeof prevPage.recalculate === 'function') {
        prevPage.recalculate();
      }
    }
    // 同时保存到本地存储作为降级
    wx.setStorageSync('temp_categories', this.data.categories);
  },

  // ==================== 新增分类 ====================
  openAddModal() {
    this.setData({
      showEditModal: true,
      editing: false,
      editIndex: -1,
      editName: '',
      editQuota: '',
      editColor: COLOR_PRESETS[Math.floor(Math.random() * COLOR_PRESETS.length)]
    });
  },

  // ==================== 编辑分类 ====================
  openEditModal(e) {
    const index = e.currentTarget.dataset.index;
    const cat = this.data.categories[index];
    this.setData({
      showEditModal: true,
      editing: true,
      editIndex: index,
      editName: cat.name,
      editQuota: cat.quota > 0 ? String(cat.quota) : '',
      editColor: cat.color || '#0D9488'
    });
  },

  // ==================== 关闭弹窗 ====================
  closeEditModal() {
    this.setData({ showEditModal: false });
  },

  // ==================== 表单输入 ====================
  onNameInput(e) {
    this.setData({ editName: e.detail.value.trim() });
  },

  onQuotaInput(e) {
    let value = e.detail.value;
    value = value.replace(/[^\d.]/g, '');
    const parts = value.split('.');
    if (parts.length > 2) value = parts[0] + '.' + parts.slice(1).join('');
    if (parts.length === 2 && parts[1].length > 2) {
      value = parts[0] + '.' + parts[1].substring(0, 2);
    }
    this.setData({ editQuota: value });
  },

  // ==================== 颜色选择 ====================
  selectColor(e) {
    this.setData({ editColor: e.currentTarget.dataset.color });
  },

  // ==================== 保存分类 ====================
  saveCategory() {
    const { editName, editQuota, editColor, editing, editIndex, categories } = this.data;

    // 校验
    if (!editName) {
      util.showToast('请输入分类名称');
      return;
    }

    // 检查重名（排除自身）
    const duplicate = categories.some((cat, i) =>
      cat.name === editName && i !== editIndex
    );
    if (duplicate) {
      util.showToast('该分类名称已存在');
      return;
    }

    const quotaVal = parseFloat(editQuota) || 0;
    const newCategory = {
      name: editName,
      quota: quotaVal,
      spent: editing ? categories[editIndex].spent : 0,
      color: editColor,
      icon: '',
      displayQuota: quotaVal.toFixed(2)
    };

    let newCategories;
    if (editing) {
      // 编辑模式：替换
      newCategories = [...categories];
      newCategories[editIndex] = newCategory;
    } else {
      // 新增模式：追加
      newCategories = [...categories, newCategory];
    }

    this.setData({
      categories: newCategories,
      showEditModal: false
    });

    this.saveToPrevPage();
    util.showToast('保存成功 ✓', 'success');
  },

  // ==================== 删除分类 ====================
  openDeleteConfirm(e) {
    const index = e.currentTarget.dataset.index;
    const cat = this.data.categories[index];
    this.setData({
      showDeleteConfirm: true,
      deleteIndex: index,
      deleteName: cat.name
    });
  },

  confirmDelete() {
    const { deleteIndex, categories } = this.data;
    if (deleteIndex < 0) return;

    const newCategories = categories.filter((_, i) => i !== deleteIndex);
    this.setData({
      categories: newCategories,
      showDeleteConfirm: false,
      deleteIndex: -1,
      deleteName: ''
    });

    this.saveToPrevPage();
    util.showToast('已删除', 'success');
  },

  cancelDelete() {
    this.setData({
      showDeleteConfirm: false,
      deleteIndex: -1,
      deleteName: ''
    });
  },

  /**
   * 阻止冒泡
   */
  preventBubble() {},

  /**
   * 返回设置页
   */
  goBack() {
    wx.navigateBack();
  }
});
