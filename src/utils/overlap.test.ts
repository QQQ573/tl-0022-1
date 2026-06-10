import { describe, it, expect } from 'vitest';
import { DateTime } from 'luxon';
import {
  findOverlappingSlots,
  recommendTopSlots,
  formatSlotDisplay,
  getSlotsForDate,
  mergeConsecutiveSlots,
} from './overlap';
import type { FamilyMember, AvailabilityWindow, OverlapSlot } from '../types';

function makeMember(overrides: Partial<FamilyMember> & { id: string }): FamilyMember {
  return {
    name: overrides.id,
    role: 'adult',
    timezone: 'Asia/Shanghai',
    isAdmin: false,
    canViewPrivateNotes: false,
    ...overrides,
  };
}

function makeAvailability(overrides: Partial<AvailabilityWindow> & { memberId: string; date: string }): AvailabilityWindow {
  return {
    id: `a_${overrides.memberId}_${overrides.date}`,
    startTime: '09:00',
    endTime: '21:00',
    timezone: 'Asia/Shanghai',
    ...overrides,
  };
}

const shanghaiElder = makeMember({ id: 'm1', name: '爷爷', role: 'elder', timezone: 'Asia/Shanghai' });
const shanghaiAdult = makeMember({ id: 'm2', name: '大伯', role: 'adult', timezone: 'Asia/Shanghai' });
const nyAdult = makeMember({ id: 'm3', name: '叔叔', role: 'adult', timezone: 'America/New_York' });
const laAdult = makeMember({ id: 'm4', name: '爸爸', role: 'adult', timezone: 'America/Los_Angeles' });
const child = makeMember({ id: 'm5', name: '小明', role: 'child', timezone: 'America/Los_Angeles' });

describe('findOverlappingSlots', () => {
  it('两个上海成员同日同窗口应产生完整重叠', () => {
    const members = [shanghaiElder, shanghaiAdult];
    const availabilities = [
      makeAvailability({ memberId: 'm1', date: '2026-02-17', startTime: '09:00', endTime: '21:00', timezone: 'Asia/Shanghai' }),
      makeAvailability({ memberId: 'm2', date: '2026-02-17', startTime: '09:00', endTime: '21:00', timezone: 'Asia/Shanghai' }),
    ];

    const result = findOverlappingSlots(members, availabilities, {
      minDurationMinutes: 30,
      slotIntervalMinutes: 30,
    });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0].availableMemberIds).toContain('m1');
    expect(result[0].availableMemberIds).toContain('m2');
  });

  it('上海与纽约同日标注应产生 UTC 交集（纽约晚间 = 上海上午）', () => {
    const members = [shanghaiElder, nyAdult];
    const availabilities = [
      makeAvailability({ memberId: 'm1', date: '2026-02-17', startTime: '08:00', endTime: '12:00', timezone: 'Asia/Shanghai' }),
      makeAvailability({ memberId: 'm3', date: '2026-02-17', startTime: '19:00', endTime: '23:59', timezone: 'America/New_York' }),
    ];

    const result = findOverlappingSlots(members, availabilities, {
      minDurationMinutes: 30,
      slotIntervalMinutes: 30,
    });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0].availableMemberIds).toContain('m1');
    expect(result[0].availableMemberIds).toContain('m3');
  });

  it('只有一人有空不应产生重叠', () => {
    const members = [shanghaiElder, nyAdult];
    const availabilities = [
      makeAvailability({ memberId: 'm1', date: '2026-02-17', startTime: '09:00', endTime: '21:00', timezone: 'Asia/Shanghai' }),
    ];

    const result = findOverlappingSlots(members, availabilities, {
      minDurationMinutes: 30,
      slotIntervalMinutes: 30,
    });

    expect(result.length).toBe(0);
  });

  it('child 角色参与重叠计算（函数本身不过滤 child，过滤由调用方负责）', () => {
    const members = [shanghaiElder, child];
    const availabilities = [
      makeAvailability({ memberId: 'm1', date: '2026-02-17', startTime: '09:00', endTime: '21:00', timezone: 'Asia/Shanghai' }),
      makeAvailability({ memberId: 'm5', date: '2026-02-17', startTime: '09:00', endTime: '21:00', timezone: 'America/Los_Angeles' }),
    ];

    const result = findOverlappingSlots(members, availabilities, {
      minDurationMinutes: 30,
      slotIntervalMinutes: 30,
    });

    expect(result.length).toBeGreaterThan(0);
  });

  it('完全无交集的两个窗口不应产生重叠', () => {
    const members = [shanghaiElder, nyAdult];
    const availabilities = [
      makeAvailability({ memberId: 'm1', date: '2026-02-17', startTime: '09:00', endTime: '10:00', timezone: 'Asia/Shanghai' }),
      makeAvailability({ memberId: 'm3', date: '2026-02-17', startTime: '06:00', endTime: '08:00', timezone: 'America/New_York' }),
    ];

    const result = findOverlappingSlots(members, availabilities, {
      minDurationMinutes: 30,
      slotIntervalMinutes: 30,
    });

    expect(result.length).toBe(0);
  });

  it('空成员或空可用性应返回空数组', () => {
    expect(findOverlappingSlots([], [], { minDurationMinutes: 30, slotIntervalMinutes: 30 })).toEqual([]);
    expect(findOverlappingSlots([shanghaiElder], [], { minDurationMinutes: 30, slotIntervalMinutes: 30 })).toEqual([]);
  });
});

describe('mergeConsecutiveSlots', () => {
  it('成员集合变化处不应合并', () => {
    const slotAB: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T01:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };
    const slotA: OverlapSlot = {
      startIso: '2026-02-17T01:30:00.000Z',
      endIso: '2026-02-17T02:00:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1'],
      score: 200,
    };

    const merged = mergeConsecutiveSlots([slotAB, slotA]);

    expect(merged.length).toBe(2);
    expect(merged[0].availableMemberIds).toEqual(['m1', 'm2']);
    expect(merged[1].availableMemberIds).toEqual(['m1']);
  });

  it('连续相同成员的槽应被合并', () => {
    const slot1: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T01:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };
    const slot2: OverlapSlot = {
      startIso: '2026-02-17T01:30:00.000Z',
      endIso: '2026-02-17T02:00:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };

    const merged = mergeConsecutiveSlots([slot1, slot2]);

    expect(merged.length).toBe(1);
    expect(merged[0].startIso).toBe('2026-02-17T01:00:00.000Z');
    expect(merged[0].endIso).toBe('2026-02-17T02:00:00.000Z');
    expect(merged[0].durationMinutes).toBe(60);
  });

  it('空数组或单元素应原样返回', () => {
    expect(mergeConsecutiveSlots([])).toEqual([]);
    const single: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T01:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1'],
      score: 100,
    };
    expect(mergeConsecutiveSlots([single]).length).toBe(1);
  });

  it('score 沿用首段值不重算（已知行为，记录为预期）', () => {
    const slot1: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T01:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };
    const slot2: OverlapSlot = {
      startIso: '2026-02-17T01:30:00.000Z',
      endIso: '2026-02-17T02:00:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 350,
    };

    const merged = mergeConsecutiveSlots([slot1, slot2]);

    expect(merged.length).toBe(1);
    expect(merged[0].score).toBe(300);
  });

  it('非连续槽（时间间隔）不应合并', () => {
    const slot1: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T01:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };
    const slot2: OverlapSlot = {
      startIso: '2026-02-17T03:00:00.000Z',
      endIso: '2026-02-17T03:30:00.000Z',
      durationMinutes: 30,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };

    const merged = mergeConsecutiveSlots([slot1, slot2]);

    expect(merged.length).toBe(2);
  });
});

describe('recommendTopSlots', () => {
  it('应返回 score 降序的 Top N 槽', () => {
    const slots: OverlapSlot[] = [
      { startIso: '2026-02-17T01:00:00.000Z', endIso: '2026-02-17T02:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1'], score: 200 },
      { startIso: '2026-02-17T03:00:00.000Z', endIso: '2026-02-17T04:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1', 'm2'], score: 400 },
      { startIso: '2026-02-17T05:00:00.000Z', endIso: '2026-02-17T06:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1', 'm2', 'm3'], score: 600 },
      { startIso: '2026-02-17T07:00:00.000Z', endIso: '2026-02-17T08:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1'], score: 100 },
    ];

    const top2 = recommendTopSlots(slots, 2);
    expect(top2.length).toBe(2);
    expect(top2[0].score).toBe(600);
    expect(top2[1].score).toBe(400);
  });

  it('不足 N 个时应返回全部', () => {
    const slots: OverlapSlot[] = [
      { startIso: '2026-02-17T01:00:00.000Z', endIso: '2026-02-17T02:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1'], score: 200 },
    ];

    const top3 = recommendTopSlots(slots, 3);
    expect(top3.length).toBe(1);
  });

  it('空输入应返回空数组', () => {
    expect(recommendTopSlots([], 3)).toEqual([]);
  });
});

describe('formatSlotDisplay', () => {
  it('应在指定时区正确格式化时间', () => {
    const slot: OverlapSlot = {
      startIso: '2026-02-17T01:00:00.000Z',
      endIso: '2026-02-17T02:00:00.000Z',
      durationMinutes: 60,
      availableMemberIds: ['m1', 'm2'],
      score: 300,
    };

    const display = formatSlotDisplay(slot, 'Asia/Shanghai', [shanghaiElder, shanghaiAdult]);

    expect(display.time).toContain('09:00');
    expect(display.memberNames).toContain('爷爷');
    expect(display.memberNames).toContain('大伯');
    expect(display.duration).toBe('1小时');
  });
});

describe('getSlotsForDate', () => {
  it('应返回指定日期的重叠槽', () => {
    const slots: OverlapSlot[] = [
      { startIso: '2026-02-17T01:00:00.000Z', endIso: '2026-02-17T02:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1'], score: 200 },
      { startIso: '2026-02-18T01:00:00.000Z', endIso: '2026-02-18T02:00:00.000Z', durationMinutes: 60, availableMemberIds: ['m1'], score: 200 },
    ];

    const result = getSlotsForDate(slots, '2026-02-17', 'Asia/Shanghai');
    expect(result.length).toBe(1);
  });
});
