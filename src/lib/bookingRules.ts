export const BOOKING_TERMS_VERSION = 'dream-avenue-booking-v1';
export const BOOKING_MAX_GUESTS = 1_500;
export const BOOKING_MAX_NOTE_LENGTH = 1_000;
export const BOOKING_TIME_ZONE = 'Asia/Kolkata';

export type BookingRuleInput = {
  full_name?: unknown;
  mobile?: unknown;
  email?: unknown;
  booking_date?: unknown;
  start_time?: unknown;
  end_time?: unknown;
  guest_count?: unknown;
  package_id?: unknown;
  special_requests?: unknown;
  additional_notes?: unknown;
  terms_accepted?: unknown;
  terms_version?: unknown;
  event_type?: unknown;
  time_slot?: unknown;
  cooking_gas_qty?: unknown;
  garbage_bags?: unknown;
  plates_small?: unknown;
  plates_large?: unknown;
  admin_price_adjustment?: unknown;
};

function isBookingRuleInput(value: unknown): value is BookingRuleInput {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function venueDateTime(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOOKING_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
}

export function normalizeBookingMobile(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!/^[+()\-\s0-9]*$/u.test(raw)) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  return digits;
}

export function parseQuotedTotal(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const amount = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function isValidBookingMobile(value: unknown): boolean {
  return /^[6-9]\d{9}$/.test(normalizeBookingMobile(value));
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function timeMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]) + (Number(match[3] || 0) / 60);
}

const PUBLIC_BOOKING_WINDOWS = new Set(['600-840', '840-1080', '1080-1320', '600-1080', '600-900']);

export function bookingSlotsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function validateBookingInput(
  input: unknown,
  options: { now?: Date; requireFuture?: boolean; requireTerms?: boolean; publicSlotOnly?: boolean } = {},
): string | null {
  if (!isBookingRuleInput(input)) return 'Enter valid booking details.';

  const now = options.now || new Date();
  const requireFuture = options.requireFuture !== false;
  const requireTerms = options.requireTerms !== false;
  const publicSlotOnly = options.publicSlotOnly !== false;

  const name = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  if (name.length < 2 || name.length > 100 || !/\p{L}/u.test(name)) {
    return 'Enter a name between 2 and 100 characters that includes at least one letter.';
  }

  if (!isValidBookingMobile(input.mobile)) {
    return 'Enter a valid 10-digit Indian mobile number starting with 6–9.';
  }

  if (input.package_id != null && input.package_id !== '' && (typeof input.package_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(input.package_id))) {
    return 'Choose a valid package.';
  }

  if (input.email != null && typeof input.email !== 'string') return 'Enter a valid email address or leave it blank.';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const validEmail = /^[A-Z0-9_%+-]+(?:\.[A-Z0-9_%+-]+)*@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)*\.[A-Z]{2,63}$/iu.test(email);
  if (email && (email.length > 254 || !validEmail)) {
    return 'Enter a valid email address or leave it blank.';
  }

  if (!validDate(input.booking_date)) return 'Choose a valid booking date.';
  const start = timeMinutes(input.start_time);
  const end = timeMinutes(input.end_time);
  if (start === null || end === null || start >= end) return 'Choose a valid start and end time.';
  if (start < 600 || end > 1320) return 'Booking times must be within venue hours (10:00 to 22:00).';
  if (publicSlotOnly && !PUBLIC_BOOKING_WINDOWS.has(`${start}-${end}`)) return 'Choose one of the available venue time slots.';

  const guests = input.guest_count;
  if (typeof guests !== 'number' || !Number.isInteger(guests) || guests < 1 || guests > BOOKING_MAX_GUESTS) {
    return `Guest count must be a whole number from 1 to ${BOOKING_MAX_GUESTS}.`;
  }

  for (const [label, value] of [['Special requests', input.special_requests], ['Additional notes', input.additional_notes]] as const) {
    if (value != null && (typeof value !== 'string' || value.length > BOOKING_MAX_NOTE_LENGTH)) {
      return `${label} must be ${BOOKING_MAX_NOTE_LENGTH} characters or fewer.`;
    }
  }

  if (requireTerms && (input.terms_accepted !== true || typeof input.terms_version !== 'string' || !input.terms_version.trim() || input.terms_version.length > 100)) {
    return 'Accept the current venue terms before submitting.';
  }

  if (requireFuture) {
    const localNow = venueDateTime(now);
    if (input.booking_date < localNow.date) return 'Choose a future booking date.';
    if (input.booking_date === localNow.date && start <= localNow.minutes) {
      return 'Choose a time slot that has not started yet.';
    }
  }

  return null;
}

const MANUAL_EVENT_TYPES = new Set(['birthday', 'meeting_conference', 'get_together', 'awareness_class', 'normal']);
const MANUAL_SLOT_WINDOWS: Record<string, string> = {
  morning: '600-840',
  evening: '840-1080',
  night: '1080-1320',
  full_day: '600-1080',
};

export function validateManualBookingInput(input: unknown): string | null {
  if (!isBookingRuleInput(input)) return 'Enter valid booking details.';

  const commonError = validateBookingInput({
    ...input,
    terms_accepted: true,
    terms_version: BOOKING_TERMS_VERSION,
  }, { requireTerms: false, requireFuture: false, publicSlotOnly: false });
  if (commonError) return commonError;
  if (typeof input.event_type !== 'string' || !MANUAL_EVENT_TYPES.has(input.event_type)) return 'Choose a valid event type.';

  const start = timeMinutes(input.start_time)!;
  const end = timeMinutes(input.end_time)!;
  if (input.time_slot === 'short_duration') {
    if (end - start < 240 || end - start > 300) return 'Short-duration bookings must be 4 to 5 hours.';
  } else if (typeof input.time_slot !== 'string' || MANUAL_SLOT_WINDOWS[input.time_slot] !== `${start}-${end}`) {
    return 'The selected slot does not match its time window.';
  }

  for (const [label, value] of [
    ['Cooking gas quantity', input.cooking_gas_qty],
    ['Garbage bag quantity', input.garbage_bags],
    ['Small plate quantity', input.plates_small],
    ['Large plate quantity', input.plates_large],
  ] as const) {
    const quantity = value ?? 0;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0 || quantity > 5000) return `${label} must be a whole number from 0 to 5,000.`;
  }
  const adjustment = input.admin_price_adjustment ?? 0;
  if (typeof adjustment !== 'number' || !Number.isFinite(adjustment) || adjustment < -1_000_000 || adjustment > 1_000_000) {
    return 'Price adjustment must be between -₹1,000,000 and ₹1,000,000.';
  }
  return null;
}

export function normalizeTimes(slot: string): { start: string | null; end: string | null } {
  switch (slot) {
    case 'morning':
    case 'half_day_morning':
      return { start: '10:00', end: '14:00' };
    case 'evening':
    case 'half_day_evening':
      return { start: '14:00', end: '18:00' };
    case 'night':
      return { start: '18:00', end: '22:00' };
    case 'full_day':
      return { start: '10:00', end: '18:00' };
    case 'short_duration':
      return { start: '10:00', end: '15:00' };
    default:
      return { start: null, end: null };
  }
}
