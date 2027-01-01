// Helpers for browser Web Push (exam notifications only).
//
// The browser must support service workers + PushManager, and the page
// must run in a secure context (localhost or HTTPS). Plain HTTP over a
// LAN IP is not a secure context, so push will not work there.

export function isPushSupported() {
  return (
    typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
  );
}

// Convert a base64url VAPID public key (as served by the backend) into
// the Uint8Array that PushManager.subscribe() expects.
export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
