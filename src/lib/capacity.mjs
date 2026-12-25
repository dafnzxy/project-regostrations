// Only active registrations consume seats. Never convert unused VIP seats to regular.
export function seats(event, regular, vip) {
  return {
    regular: Math.max(0, event.quota - event.vipQuota - regular),
    vip: Math.max(0, event.vipQuota - vip),
  };
}

export function grow(event, regular, vip) {
  const vipQuota = Math.max(event.vipQuota, vip);
  const quota = Math.max(event.quota - event.vipQuota, regular) + vipQuota;
  return { quota, vipQuota };
}
