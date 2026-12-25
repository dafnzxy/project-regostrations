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

// An edit form may have been opened before a registration or a second admin's edit.
export function reconcileCapacity(current, input, used) {
  const snapshot = input.capacitySnapshot;
  const patch = {};
  for (const key of ["quota", "vipQuota", "autoCapacity", "status"]) {
    if (input[key] === undefined || (snapshot && input[key] === snapshot[key])) continue;
    if (snapshot && current[key] !== snapshot[key] && current[key] !== input[key])
      return { issue: "Pengaturan berubah di tab lain. Periksa kembali kuota dan status terbaru sebelum menyimpan." };
    patch[key] = input[key];
  }
  const next = { ...current, ...patch };
  const explicit = patch.quota !== undefined || patch.vipQuota !== undefined;
  if (explicit && snapshot && (snapshot.quota !== current.quota || snapshot.vipQuota !== current.vipQuota))
    return { issue: "Kuota berubah sejak halaman dibuka. Periksa kuota terbaru lalu ulangi perubahan." };
  if (explicit && (next.vipQuota < used.vip || next.quota - next.vipQuota < used.regular))
    return { issue: "Peserta aktif saat ini " + used.regular + " reguler dan " + used.vip + " VIP. Kuota setiap kategori harus mencukupi." };
  if (!explicit && next.autoCapacity) Object.assign(next, grow(next, used.regular, used.vip));
  return { next, issue: null };
}
