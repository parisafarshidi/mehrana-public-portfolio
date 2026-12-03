import React, { useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown } from 'lucide-react';
import { formatPersianDate, jalaliMonthLength, jalaliMonthTitle, jalaliToISO, todayISO, toJalali } from './persianDate.js';

export default function PersianDateInput({ value, onChange, maxDate = todayISO() }) {
  const today = toJalali(maxDate);
  const selected = value ? toJalali(value) : null;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(selected || today);

  function show() {
    setView(selected || today);
    setOpen(current => !current);
  }

  function shift(amount) {
    let month = view.month + amount;
    let year = view.year;
    if (month < 1) { month = 12; year -= 1; }
    else if (month > 12) { month = 1; year += 1; }
    if (year > today.year || (year === today.year && month > today.month)) return;
    setView({ year, month, day: 1 });
  }

  const first = jalaliToISO(view.year, view.month, 1);
  const firstDayMs = first ? Date.parse(`${first}T12:00:00Z`) : 0;
  const offset = first ? (new Date(firstDayMs).getUTCDay() + 1) % 7 : 0;
  const length = jalaliMonthLength(view.year, view.month);
  const weekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

  return <div className="persian-date">
    <button type="button" className="date-trigger" aria-haspopup="dialog" aria-expanded={open} aria-label="انتخاب تاریخ شمسی" onClick={show}>
      <CalendarDays size={17}/><span>{value ? formatPersianDate(value) : 'انتخاب تاریخ شمسی'}</span><ChevronDown size={15}/>
    </button>
    {open && <div className="jalali-calendar" role="dialog" aria-label="تقویم شمسی">
      <div className="jalali-calendar-head">
        <button type="button" aria-label="ماه قبل" onClick={() => shift(-1)}><ArrowLeft size={17}/></button>
        <b>{jalaliMonthTitle(view.year, view.month)}</b>
        <button type="button" className="next-month" aria-label="ماه بعد" disabled={view.year >= today.year && view.month >= today.month} onClick={() => shift(1)}><ArrowLeft size={17}/></button>
      </div>
      <div className="jalali-days">
        {weekdays.map(day => <span className="weekday" key={day}>{day}</span>)}
        {Array.from({ length: offset }, (_, i) => <span className="day-space" key={`empty-${i}`}/>)}
        {Array.from({ length }, (_, i) => {
          const day = i + 1;
          const iso = first ? new Date(firstDayMs + i * 86_400_000).toISOString().slice(0, 10) : '';
          const disabled = !iso || iso > maxDate;
          return <button type="button" key={day} disabled={disabled} className={`jalali-day ${iso === value ? 'selected ' : ''}${iso === maxDate ? 'today' : ''}`} onClick={() => { if (!disabled) { onChange(iso); setOpen(false); } }}>
            {new Intl.NumberFormat('fa-IR').format(day)}
          </button>;
        })}
      </div>
      <div className="jalali-calendar-foot"><span>تقویم هجری شمسی</span><button type="button" onClick={() => setOpen(false)}>بستن</button></div>
    </div>}
  </div>;
}
