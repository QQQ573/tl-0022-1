import { describe, it, expect } from 'vitest';
import { DateTime } from 'luxon';
import {
  availabilityToUtcRange,
  generateTimeSlots,
  isDSTTransitionDay,
  sliceTimeToDays,
} from './timezone';

describe('availabilityToUtcRange', () => {
  it('上海与纽约同日标注应产生 UTC 交集', () => {
    const shanghai = availabilityToUtcRange(
      '2026-02-17', '09:00', '21:00', 'Asia/Shanghai'
    );
    const ny = availabilityToUtcRange(
      '2026-02-17', '20:00', '23:59', 'America/New_York'
    );

    expect(shanghai.startIso).toBeTruthy();
    expect(shanghai.endIso).toBeTruthy();
    expect(ny.startIso).toBeTruthy();
    expect(ny.endIso).toBeTruthy();

    const shStart = DateTime.fromISO(shanghai.startIso);
    const shEnd = DateTime.fromISO(shanghai.endIso);
    const nyStart = DateTime.fromISO(ny.startIso);
    const nyEnd = DateTime.fromISO(ny.endIso);

    const hasOverlap = shStart < nyEnd && nyStart < shEnd;
    expect(hasOverlap).toBe(true);
  });

  it('纽约晨间+上海晚间同日标注：UTC 交集应存在', () => {
    const ny = availabilityToUtcRange(
      '2026-02-17', '06:00', '09:00', 'America/New_York'
    );
    const sh = availabilityToUtcRange(
      '2026-02-17', '19:00', '22:00', 'Asia/Shanghai'
    );

    const nyStart = DateTime.fromISO(ny.startIso);
    const nyEnd = DateTime.fromISO(ny.endIso);
    const shStart = DateTime.fromISO(sh.startIso);
    const shEnd = DateTime.fromISO(sh.endIso);

    const hasOverlap = nyStart < shEnd && shStart < nyEnd;
    expect(hasOverlap).toBe(true);
  });

  it('endTime < startTime 跨午夜窗口应正确映射 UTC', () => {
    const result = availabilityToUtcRange(
      '2026-02-17', '22:00', '02:00', 'Europe/London'
    );

    expect(result.startIso).toBeTruthy();
    expect(result.endIso).toBeTruthy();

    const start = DateTime.fromISO(result.startIso);
    const end = DateTime.fromISO(result.endIso);

    expect(end > start).toBe(true);
    const durationMinutes = end.diff(start, 'minutes').minutes;
    expect(durationMinutes).toBeGreaterThanOrEqual(240);
  });

  it('上海时区同日正常窗口应精确映射 UTC（参考日 = 本地日）', () => {
    const result = availabilityToUtcRange(
      '2026-02-17', '09:00', '12:00', 'Asia/Shanghai'
    );

    const start = DateTime.fromISO(result.startIso).setZone('Asia/Shanghai');
    const end = DateTime.fromISO(result.endIso).setZone('Asia/Shanghai');

    expect(start.hour).toBe(9);
    expect(end.hour).toBe(12);
  });

  it('America/New_York 夏令时切换日当天：2026-03-08 (spring-forward)', () => {
    expect(isDSTTransitionDay('2026-03-08', 'America/New_York')).toBe(true);

    const result = availabilityToUtcRange(
      '2026-03-08', '09:00', '12:00', 'America/New_York'
    );

    expect(result.startIso).toBeTruthy();
    expect(result.endIso).toBeTruthy();

    const start = DateTime.fromISO(result.startIso).setZone('America/New_York');
    const end = DateTime.fromISO(result.endIso).setZone('America/New_York');

    expect(start.hour).toBeGreaterThanOrEqual(9);
    expect(end.hour).toBeLessThanOrEqual(12);
  });

  it('America/New_York 夏令时切换日前一天：2026-03-07', () => {
    expect(isDSTTransitionDay('2026-03-07', 'America/New_York')).toBe(false);

    const result = availabilityToUtcRange(
      '2026-03-07', '09:00', '12:00', 'America/New_York'
    );

    expect(result.startIso).toBeTruthy();
    expect(result.endIso).toBeTruthy();

    const startUtc = DateTime.fromISO(result.startIso);
    const endUtc = DateTime.fromISO(result.endIso);

    const durationMinutes = endUtc.diff(startUtc, 'minutes').minutes;
    expect(durationMinutes).toBeGreaterThanOrEqual(150);

    const startNy = startUtc.setZone('America/New_York');
    const endNy = endUtc.setZone('America/New_York');
    expect(startNy.hour).toBeGreaterThanOrEqual(9);
    expect(endNy.hour).toBeLessThanOrEqual(12);
  });

  it('Spring-forward 日 02:00-03:00 窗口（跳跃时段）应走 fallback 且不崩溃', () => {
    const result = availabilityToUtcRange(
      '2026-03-08', '02:00', '03:00', 'America/New_York'
    );

    expect(result.startIso).toBeTruthy();
    expect(result.endIso).toBeTruthy();

    const start = DateTime.fromISO(result.startIso);
    const end = DateTime.fromISO(result.endIso);
    expect(end > start).toBe(true);
  });

  it('Fall-back 日 2026-11-01 应被识别为 DST 切换日且可用性不崩溃', () => {
    expect(isDSTTransitionDay('2026-11-01', 'America/New_York')).toBe(true);

    const result = availabilityToUtcRange(
      '2026-11-01', '00:00', '06:00', 'America/New_York'
    );

    expect(result.startIso).toBeTruthy();
    expect(result.endIso).toBeTruthy();

    const duration = DateTime.fromISO(result.endIso).diff(
      DateTime.fromISO(result.startIso), 'minutes'
    ).minutes;
    expect(duration).toBeGreaterThan(0);
  });

  it('纽约晨间窗口在参考日扫描下可能包含前一天的相同时段（已知行为）', () => {
    const result = availabilityToUtcRange(
      '2026-02-17', '09:00', '11:00', 'America/New_York'
    );

    const start = DateTime.fromISO(result.startIso);
    const startNy = start.setZone('America/New_York');
    const startSh = start.setZone('Asia/Shanghai');

    expect(startSh.day).toBe(17);
    expect(startNy.hour).toBeGreaterThanOrEqual(9);
  });
});

describe('generateTimeSlots', () => {
  it('30 分钟步长应正确切分 2 小时区间', () => {
    const slots = generateTimeSlots(
      '2026-02-17T00:00:00.000Z',
      '2026-02-17T02:00:00.000Z',
      30
    );

    expect(slots.length).toBe(4);

    const firstStart = DateTime.fromISO(slots[0].startIso).toUTC();
    const firstEnd = DateTime.fromISO(slots[0].endIso).toUTC();
    expect(firstStart.hour).toBe(0);
    expect(firstStart.minute).toBe(0);
    expect(firstEnd.hour).toBe(0);
    expect(firstEnd.minute).toBe(30);

    const lastStart = DateTime.fromISO(slots[3].startIso).toUTC();
    const lastEnd = DateTime.fromISO(slots[3].endIso).toUTC();
    expect(lastStart.hour).toBe(1);
    expect(lastStart.minute).toBe(30);
    expect(lastEnd.hour).toBe(2);
    expect(lastEnd.minute).toBe(0);
  });

  it('步长边界：区间恰好等于步长应产生 1 个槽', () => {
    const slots = generateTimeSlots(
      '2026-02-17T10:00:00.000Z',
      '2026-02-17T10:30:00.000Z',
      30
    );

    expect(slots.length).toBe(1);
  });

  it('步长边界：区间小于步长应产生 0 个槽', () => {
    const slots = generateTimeSlots(
      '2026-02-17T10:00:00.000Z',
      '2026-02-17T10:15:00.000Z',
      30
    );

    expect(slots.length).toBe(0);
  });

  it('15 分钟步长应产生更多槽', () => {
    const slots30 = generateTimeSlots(
      '2026-02-17T00:00:00.000Z',
      '2026-02-17T01:00:00.000Z',
      30
    );
    const slots15 = generateTimeSlots(
      '2026-02-17T00:00:00.000Z',
      '2026-02-17T01:00:00.000Z',
      15
    );

    expect(slots30.length).toBe(2);
    expect(slots15.length).toBe(4);
  });
});

describe('sliceTimeToDays', () => {
  it('跨午夜时段应被切分为两天的切片', () => {
    const slices = sliceTimeToDays(
      '2026-02-17T22:00:00+08:00',
      '2026-02-18T02:00:00+08:00',
      'Asia/Shanghai'
    );

    expect(slices.length).toBe(2);
    expect(slices[0].date).toBe('2026-02-17');
    expect(slices[0].startTime).toBe('22:00');
    expect(slices[0].endTime).toBe('23:59');
    expect(slices[1].date).toBe('2026-02-18');
    expect(slices[1].startTime).toBe('00:00');
    expect(slices[1].endTime).toBe('02:00');
  });

  it('不跨午夜的单日时段应产生一个切片', () => {
    const slices = sliceTimeToDays(
      '2026-02-17T09:00:00+08:00',
      '2026-02-17T12:00:00+08:00',
      'Asia/Shanghai'
    );

    expect(slices.length).toBe(1);
    expect(slices[0].date).toBe('2026-02-17');
    expect(slices[0].startTime).toBe('09:00');
    expect(slices[0].endTime).toBe('12:00');
  });
});

describe('isDSTTransitionDay', () => {
  it('上海时区永远不应有 DST 切换', () => {
    expect(isDSTTransitionDay('2026-03-08', 'Asia/Shanghai')).toBe(false);
    expect(isDSTTransitionDay('2026-11-01', 'Asia/Shanghai')).toBe(false);
  });

  it('纽约 3 月第二个周日应为 DST 切换日', () => {
    expect(isDSTTransitionDay('2026-03-08', 'America/New_York')).toBe(true);
  });

  it('纽约 3 月第二个周日之前一天不是切换日', () => {
    expect(isDSTTransitionDay('2026-03-07', 'America/New_York')).toBe(false);
  });
});
