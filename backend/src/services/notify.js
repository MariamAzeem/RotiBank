const Notification = require('../models/Notification');

// Notifications are a nice-to-have: a failure here must never break the real action
// (an order, a claim, a lifecycle tick), so errors are logged and swallowed.
async function notify(userId, { type, title, message, data }) {
  try {
    return await Notification.create({ user: userId, type, title, message, data });
  } catch (err) {
    console.error('notify failed:', err.message);
    return null;
  }
}

async function notifyMany(userIds, { type, title, message, data }) {
  if (!userIds || userIds.length === 0) return 0;
  try {
    const docs = userIds.map((user) => ({ user, type, title, message, data }));
    await Notification.insertMany(docs, { ordered: false });
    return docs.length;
  } catch (err) {
    console.error('notifyMany failed:', err.message);
    return 0;
  }
}

module.exports = { notify, notifyMany };
