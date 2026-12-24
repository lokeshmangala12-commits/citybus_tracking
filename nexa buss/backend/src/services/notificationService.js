import { getFirebaseAdmin } from '../config/firebase.js';
import { query } from '../config/db.js';

export async function sendPushNotification({ fcmToken, title, body, data = {} }) {
  const fb = getFirebaseAdmin();
  if (!fb || !fcmToken) {
    return { sent: false, reason: 'Firebase or FCM token unavailable' };
  }

  try {
    const messageId = await fb.messaging().send({
      token: fcmToken,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
    });
    return { sent: true, messageId };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

export async function createAndDispatchNotification({
  userId,
  title,
  body,
  notificationType,
  routeId = null,
  stopId = null,
}) {
  let sentViaFcm = false;

  if (userId) {
    const userRes = await query(
      'SELECT fcm_token, notifications_enabled FROM users WHERE id = $1',
      [userId]
    );
    const user = userRes.rows[0];
    if (user?.notifications_enabled && user?.fcm_token) {
      const pushRes = await sendPushNotification({
        fcmToken: user.fcm_token,
        title,
        body,
        data: { notificationType, routeId: routeId || '', stopId: stopId || '' },
      });
      sentViaFcm = pushRes.sent;
    }
  }

  const insertRes = await query(
    `INSERT INTO notifications (user_id, title, body, notification_type, route_id, stop_id, sent_via_fcm)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [userId, title, body, notificationType, routeId, stopId, sentViaFcm]
  );

  return insertRes.rows[0];
}
