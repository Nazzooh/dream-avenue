import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_TERMS_VERSION,
  bookingSlotsOverlap,
  isValidBookingMobile,
  normalizeBookingMobile,
  parseQuotedTotal,
  normalizeTimes,
  validateBookingInput,
  validateManualBookingInput,
} from '../src/lib/bookingRules.ts';
import { getBookingRequestToken, releaseBookingRequestToken } from '../src/lib/bookingRequestToken.ts';

const now = new Date('2026-12-10T14:15:00.000Z'); // 19:45 at the venue
const valid = {
  full_name: 'Zoë O’Neil',
  mobile: '9876543210',
  email: 'zoe@example.com',
  booking_date: '2026-12-11',
  start_time: '10:00',
  end_time: '15:00',
  guest_count: 100,
  special_requests: '',
  additional_notes: '',
  terms_accepted: true,
  terms_version: BOOKING_TERMS_VERSION,
};

test('accepts a valid future booking with a Unicode name', () => {
  assert.equal(validateBookingInput(valid, { now }), null);
});

test('rejects null and non-object booking payloads without throwing', () => {
  for (const input of [null, undefined, [], 'not a booking', 0]) {
    assert.equal(validateBookingInput(input, { now }), 'Enter valid booking details.');
    assert.equal(validateManualBookingInput(input), 'Enter valid booking details.');
  }
});

test('rejects blank and symbol-only names but accepts names with letters', () => {
  assert.match(validateBookingInput({ ...valid, full_name: '   ' }, { now }), /name/i);
  assert.match(validateBookingInput({ ...valid, full_name: '!!!' }, { now }), /letter/i);
});

test('normalizes a country-prefixed phone and requires a 10-digit Indian mobile number', () => {
  assert.equal(normalizeBookingMobile('+91 98765-43210'), '9876543210');
  assert.equal(isValidBookingMobile('+91 98765-43210'), true);
  for (const mobile of ['1234567890', '5123456789', '0000000000', '999999999', 'abc9876543210']) {
    assert.equal(isValidBookingMobile(mobile), false, mobile);
    assert.match(validateBookingInput({ ...valid, mobile }, { now }), /Indian mobile number/i, mobile);
  }
  assert.match(validateBookingInput({ ...valid, mobile: '12345' }, { now }), /Indian mobile number/i);
  assert.match(validateBookingInput({ ...valid, mobile: 'abcdefghij' }, { now }), /mobile/i);
  assert.match(validateBookingInput({ ...valid, mobile: 'abc9876543210' }, { now }), /mobile/i);
});

test('rejects malformed optional email and allows blank email', () => {
  assert.match(validateBookingInput({ ...valid, email: 'not-an-email' }, { now }), /email/i);
  assert.match(validateBookingInput({ ...valid, email: 123 }, { now }), /email/i);
  for (const email of ['x@.com', 'x@foo..com', 'x@foo-.com', 'x@-foo.com', 'x@foo.c', 'x..y@example.com']) {
    assert.match(validateBookingInput({ ...valid, email }, { now }), /email/i, email);
  }
  assert.equal(validateBookingInput({ ...valid, email: 'zoe+party@example.co.uk' }, { now }), null);
  assert.equal(validateBookingInput({ ...valid, email: '' }, { now }), null);
});

test('rejects malformed public package IDs before the booking RPC', () => {
  assert.equal(validateBookingInput({ ...valid, package_id: null }, { now }), null);
  assert.equal(validateBookingInput({ ...valid, package_id: '' }, { now }), null);
  assert.equal(validateBookingInput({ ...valid, package_id: 'f5dd5a93-7e4e-475d-8b4e-1d5b4174a2c8' }, { now }), null);
  for (const package_id of [' ', 'not-a-uuid', 12, {}]) {
    assert.match(validateBookingInput({ ...valid, package_id }, { now }), /package/i);
  }
});

test('confirmation quotes must be finite and non-negative, with zero allowed', () => {
  for (const value of [null, undefined, '', '   ', -1, '-0.01', NaN, Infinity, 'Infinity', 'not-a-number', {}, true]) {
    assert.equal(parseQuotedTotal(value), null, String(value));
  }
  for (const [value, expected] of [['0', 0], [0, 0], ['125000', 125000], [42.5, 42.5]]) {
    assert.equal(parseQuotedTotal(value), expected, String(value));
  }
});

test('rejects invalid dates, past dates, and same-day slots already started in venue time', () => {
  assert.match(validateBookingInput({ ...valid, booking_date: '0000-00-00' }, { now }), /date/i);
  assert.match(validateBookingInput({ ...valid, booking_date: '2026-12-09' }, { now }), /future/i);
  assert.match(validateBookingInput({ ...valid, booking_date: '2026-12-10', start_time: '10:00', end_time: '14:00' }, { now }), /started/i);
  assert.equal(validateBookingInput({ ...valid, booking_date: '2026-12-10', start_time: '20:00', end_time: '22:00' }, { now }), 'Choose one of the available venue time slots.');
  const morningNow = new Date('2026-12-10T01:00:00.000Z'); // 06:30 at the venue
  assert.equal(validateBookingInput({ ...valid, booking_date: '2026-12-10', start_time: '10:00', end_time: '14:00' }, { now: morningNow }), null);
});

test('requires both valid ordered times', () => {
  assert.match(validateBookingInput({ ...valid, start_time: null }, { now }), /time/i);
  assert.match(validateBookingInput({ ...valid, start_time: '18:00', end_time: '14:00' }, { now }), /time/i);
  assert.match(validateBookingInput({ ...valid, end_time: '18:01' }, { now }), /available venue time slots/i);
  assert.match(validateBookingInput({ ...valid, start_time: '25:00' }, { now }), /time/i);
});

test('accepts every public slot and rejects arbitrary or oversized windows', () => {
  for (const [start_time, end_time] of [
    ['10:00', '14:00'],
    ['14:00', '18:00'],
    ['18:00', '22:00'],
    ['10:00', '18:00'],
    ['10:00', '15:00'],
  ]) {
    assert.equal(validateBookingInput({ ...valid, start_time, end_time }, { now }), null, `${start_time}-${end_time}`);
  }
  for (const [start_time, end_time] of [['10:01', '14:00'], ['10:00', '22:00'], ['09:00', '13:00'], ['21:00', '23:00']]) {
    assert.match(validateBookingInput({ ...valid, start_time, end_time }, { now }), /time|slot/i, `${start_time}-${end_time}`);
  }
});

test('requires an integer guest count from 1 through 1,500', () => {
  for (const guest_count of [null, 0, -1, 1.5, 1_501]) {
    assert.match(validateBookingInput({ ...valid, guest_count }, { now }), /Guest count/);
  }
  assert.equal(validateBookingInput({ ...valid, guest_count: 1_500 }, { now }), null);
  assert.equal(validateBookingInput({ ...valid, special_requests: 'x'.repeat(1_000) }, { now }), null);
  assert.match(validateBookingInput({ ...valid, terms_version: 'v'.repeat(101) }, { now }), /terms/i);
});

test('requires explicit current terms acceptance and a version', () => {
  assert.match(validateBookingInput({ ...valid, terms_accepted: false }, { now }), /terms/i);
  assert.match(validateBookingInput({ ...valid, terms_version: '' }, { now }), /terms/i);
  assert.equal(validateBookingInput({ ...valid, terms_version: 'published-policy-uuid' }, { now }), null);
});

test('blocks interval overlaps but permits adjacent slots', () => {
  assert.equal(bookingSlotsOverlap(10, 18, 10, 14), true);
  assert.equal(bookingSlotsOverlap(10, 14, 14, 18), false);
});

test('short duration maps to five hours rather than a full day', () => {
  assert.deepEqual(normalizeTimes('short_duration'), { start: '10:00', end: '15:00' });
  assert.deepEqual(normalizeTimes('unknown'), { start: null, end: null });
});

test('manual admin booking accepts valid historical bookings without terms', () => {
  const manual = {
    ...valid,
    booking_date: '2020-01-01',
    terms_accepted: false,
    terms_version: '',
    event_type: 'birthday',
    time_slot: 'short_duration',
    start_time: '10:00',
    end_time: '15:00',
    cooking_gas_qty: 0,
    garbage_bags: 0,
    plates_small: 0,
    plates_large: 0,
    admin_price_adjustment: 0,
  };
  assert.equal(validateManualBookingInput(manual), null);
});

test('manual admin bookings reject malformed slots, event types, quantities, and adjustments', () => {
  const manual = {
    ...valid,
    event_type: 'birthday',
    time_slot: 'short_duration',
    start_time: '10:00',
    end_time: '15:00',
    cooking_gas_qty: 0,
    garbage_bags: 0,
    plates_small: 0,
    plates_large: 0,
    admin_price_adjustment: 0,
  };
  assert.match(validateManualBookingInput({ ...manual, full_name: '!!!' }), /name/i);
  assert.match(validateManualBookingInput({ ...manual, time_slot: 'morning', end_time: '15:00' }), /slot/i);
  assert.match(validateManualBookingInput({ ...manual, start_time: '11:00', end_time: '14:59' }), /4 to 5 hours/i);
  assert.match(validateManualBookingInput({ ...manual, event_type: 'unknown' }), /event type/i);
  assert.match(validateManualBookingInput({ ...manual, package_id: 'not-a-uuid' }), /package/i);
  assert.match(validateManualBookingInput({ ...manual, garbage_bags: 1.5 }), /whole number/i);
  assert.match(validateManualBookingInput({ ...manual, plates_large: 5_001 }), /5,000/i);
  assert.match(validateManualBookingInput({ ...manual, admin_price_adjustment: Number.POSITIVE_INFINITY }), /price adjustment/i);
  assert.match(validateManualBookingInput({ ...manual, special_requests: 'x'.repeat(1_001) }), /1,?000/i);
});

test('request retries reuse the same token until a successful submission releases it', () => {
  let created = 0;
  const make = () => `token-${++created}`;
  assert.equal(getBookingRequestToken('same-payload', undefined, make), 'token-1');
  assert.equal(getBookingRequestToken('same-payload', undefined, make), 'token-1');
  assert.equal(getBookingRequestToken('changed-payload', undefined, make), 'token-2');
  releaseBookingRequestToken('same-payload');
  assert.equal(getBookingRequestToken('same-payload', undefined, make), 'token-3');
  assert.equal(getBookingRequestToken('provided', 'explicit-token', make), 'explicit-token');
});

test('interval overlap follows half-open boundaries across 5,000 generated interval pairs', () => {
  let seed = 0x51a7;
  const next = (limit) => { seed = (seed * 48271) % 0x7fffffff; return seed % limit; };
  for (let i = 0; i < 5000; i += 1) {
    const aStart = next(1439);
    const aEnd = aStart + next(1440 - aStart) + 1;
    const bStart = next(1439);
    const bEnd = bStart + next(1440 - bStart) + 1;
    const expected = Array.from({ length: 1440 }, (_, minute) => minute)
      .some((minute) => minute >= aStart && minute < aEnd && minute >= bStart && minute < bEnd);
    assert.equal(bookingSlotsOverlap(aStart, aEnd, bStart, bEnd), expected, `pair ${i}`);
  }
});
