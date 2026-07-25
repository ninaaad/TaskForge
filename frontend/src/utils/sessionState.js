export const SESSION_KEYS = {
  notification: 'taskforge_session_notification',
  report: 'taskforge_session_report',
  webhook: 'taskforge_session_webhook',
};

export function clearSessionJobState() {
  Object.values(SESSION_KEYS).forEach((key) => sessionStorage.removeItem(key));
}
