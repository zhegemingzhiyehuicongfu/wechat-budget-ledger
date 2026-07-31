/**
 * 云函数 login — 获取用户 openId
 * 无需任何参数，云函数自动从调用上下文获取用户身份
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();

  return {
    openid: OPENID,
    errMsg: 'ok'
  };
};
