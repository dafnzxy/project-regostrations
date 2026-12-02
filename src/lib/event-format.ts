/**
 * Helper utilities for formatting and parsing event date/time in Asia/Jakarta (WIB).
 */

export function parseJakartaDateInput(value: string): Date {
  const trimmed = (value || "").trim();
  if (!trimmed) return new Date();
  // If value comes from <input type="datetime-local"> (no TZ suffix), explicitly treat as WIB (+07:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
    return new Date(`${withSeconds}+07:00`);
  }
  return new Date(trimmed);
}

export function toJakartaDatetimeLocal(date?: Date | string | null): string {
  if (!date) return "";
  try {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return "";
    // Format parts explicitly in Asia/Jakarta timezone
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(d);
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || "00";
    const hour = getPart("hour") === "24" ? "00" : getPart("hour");
    return `${getPart("year")}-${getPart("month")}-${getPart("day")}T${hour}:${getPart("minute")}`;
  } catch {
    return "";
  }
}

export function formatEventSchedule(
  startsAt?: Date | string | null,
  endsAt?: Date | string | null,
  timeLabel?: string | null
): { dateText: string; timeText: string } {
  if (!startsAt) {
    return {
      dateText: "Tanggal belum ditentukan",
      timeText: timeLabel?.trim() || "Waktu menyusul",
    };
  }

  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) {
    return {
      dateText: "Tanggal belum valid",
      timeText: timeLabel?.trim() || "-",
    };
  }

  const dateFormatter = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const shortDayFormatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Jakarta",
  });

  const timeFormatter = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });

  const startDateStr = dateFormatter.format(start);
  const startTimeStr = timeFormatter.format(start).replace(":", ".");

  let dateText = startDateStr;
  let autoTimeText = `${startTimeStr} WIB - Selesai`;

  if (endsAt) {
    const end = new Date(endsAt);
    if (!Number.isNaN(end.getTime())) {
      const endTimeStr = timeFormatter.format(end).replace(":", ".");
      const sameDay = shortDayFormatter.format(start) === shortDayFormatter.format(end);

      if (sameDay) {
        autoTimeText = `${startTimeStr} - ${endTimeStr} WIB`;
      } else {
        dateText = `${startDateStr} — ${dateFormatter.format(end)}`;
        autoTimeText = `${startTimeStr} - ${endTimeStr} WIB`;
      }
    }
  }

  return {
    dateText,
    timeText: timeLabel && timeLabel.trim() ? timeLabel.trim() : autoTimeText,
  };
}
