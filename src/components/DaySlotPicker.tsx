import {useEffect, useMemo, useState} from 'react';
import {clinicDateKey, dayTabLabel, formatLocalTime} from '../lib/datetime';
import {SlotItem} from '../types/api';

type PickerSlot = Pick<SlotItem, 'id' | 'startTime' | 'endTime'>;

interface DaySlotPickerProps {
  slots: PickerSlot[];
  /** Called when a time is clicked. Leave out for a read-only view (staff, doctors). */
  onPick?: (slot: PickerSlot) => void;
  /** Highlights the chosen slot (used in the reschedule dialog). */
  selectedId?: string | null;
  /** Used to give each picker unique test ids, e.g. the doctor's id. */
  idPrefix?: string;
}

/**
 * Shows a doctor's open slots one day at a time: a row of day tabs
 * (Today, Tomorrow, Wed 25 Nov…) and, under it, that day's times split into
 * Morning and Afternoon. Replaces the old wall of 15+ identical slot cards.
 */
export function DaySlotPicker({slots, onPick, selectedId, idPrefix = 'slots'}: DaySlotPickerProps) {
  const days = useMemo(() => {
    const map = new Map<string, PickerSlot[]>();
    for (const slot of slots) {
      const key = clinicDateKey(slot.startTime);
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [slots]);

  const [activeDay, setActiveDay] = useState<string | null>(days[0]?.[0] ?? null);

  // Keep a valid day selected when the slot list changes (e.g. after booking).
  useEffect(() => {
    if (!activeDay || !days.some(([key]) => key === activeDay)) {
      setActiveDay(days[0]?.[0] ?? null);
    }
  }, [days, activeDay]);

  if (days.length === 0) {
    return <p className="text-sm text-slate-500">No upcoming open slots.</p>;
  }

  const daySlots = days.find(([key]) => key === activeDay)?.[1] ?? [];
  const morning = daySlots.filter((s) => clinicHour(s.startTime) < 12);
  const afternoon = daySlots.filter((s) => clinicHour(s.startTime) >= 12);

  return (
    <div data-testid={`${idPrefix}-picker`}>
      <div role="tablist" aria-label="Choose a day" className="flex gap-2.5 overflow-x-auto pb-2 -mx-1 px-1">
        {days.map(([key, list]) => {
          const label = dayTabLabel(key);
          const active = key === activeDay;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveDay(key)}
              data-testid={`${idPrefix}-day-${key}`}
              style={{borderRadius: '16px 18px 15px 17px'}}
              className={`shrink-0 min-w-[92px] border-[1.5px] px-3.5 py-2.5 text-center transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-300 focus:ring-offset-1 ${
                active
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-slate-200 bg-transparent text-slate-800 hover:border-teal-300'
              }`}
            >
              <span className={`block text-xs ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                {label.main}
              </span>
              <span className="block font-serif text-[17px] leading-snug">
                {label.sub} <span className="font-sans text-xs opacity-75">· {list.length}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="mt-4 space-y-4">
        {[
          {name: 'morning', list: morning},
          {name: 'afternoon', list: afternoon},
        ]
          .filter((part) => part.list.length > 0)
          .map(({name, list}) => (
            <div key={name}>
              <p className="hand-note mb-2 text-xl text-teal-500">{name}</p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {list.map((slot) => {
                  const selected = selectedId === slot.id;
                  const text = formatLocalTime(slot.startTime).replace(/^0/, '');
                  return onPick ? (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => onPick(slot)}
                      aria-pressed={selected}
                      data-testid="slot-button"
                      data-slot-id={slot.id}
                      className={`relative h-11 rounded-[14px] text-[15px] tabular-nums transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                        selected
                          ? 'bg-[#E6D5C0] font-semibold text-teal-800'
                          : 'bg-slate-100 text-slate-800 hover:bg-[#E6D5C0]/70'
                      }`}
                    >
                      {text}
                      {selected && <HandCircle />}
                    </button>
                  ) : (
                    <span
                      key={slot.id}
                      className="flex h-11 items-center justify-center rounded-[14px] border border-dashed border-slate-300 text-[15px] tabular-nums text-slate-700"
                    >
                      {text}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

/** A loose pen circle drawn around the chosen time. */
function HandCircle() {
  return (
    <svg
      viewBox="0 0 104 58"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-2 -inset-y-1.5 h-[calc(100%+12px)] w-[calc(100%+16px)] text-teal-700"
    >
      <path
        d="M14 10C34 2 78 3 94 12s8 32-14 38-58 4-70-6S0 18 18 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function clinicHour(iso: string): number {
  // "09:30 AM" -> 9, "02:00 PM" -> 14
  const [hm, ampm] = formatLocalTime(iso).split(' ');
  const h = Number(hm.split(':')[0]) % 12;
  return ampm === 'PM' ? h + 12 : h;
}
