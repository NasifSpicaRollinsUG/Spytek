// Curated fixed-date observances relevant to Uganda and a broad international audience.
// Movable religious dates are deliberately excluded: they must be supplied from a
// verified current-year calendar rather than guessed from a recurring month/day.
export const ANNUAL_STATUS_OBSERVANCES = Object.freeze([
  { date: '01-01', name: "New Year's Day", scope: 'International', context: 'A fresh-year reflection and hopeful beginning.' },
  { date: '01-26', name: 'Liberation Day', scope: 'Uganda', context: 'A national day in Uganda; keep the tone respectful and non-partisan.' },
  { date: '03-08', name: "International Women's Day", scope: 'International', context: 'Recognise women’s contributions, dignity, equality and opportunity.' },
  { date: '03-22', name: 'World Water Day', scope: 'International', context: 'Reflect on water access, conservation and responsible use.' },
  { date: '04-07', name: 'World Health Day', scope: 'International', context: 'A general wellbeing and public-health awareness day; do not give medical advice.' },
  { date: '04-22', name: 'Earth Day', scope: 'International', context: 'Encourage practical care for the environment.' },
  { date: '05-01', name: 'Labour Day', scope: 'International', context: 'Appreciate workers, skills and fair dignity of work.' },
  { date: '05-25', name: 'Africa Day', scope: 'Africa', context: 'Celebrate African identity, diversity, cooperation and possibility.' },
  { date: '06-03', name: 'Uganda Martyrs Day', scope: 'Uganda', context: 'A solemn day of remembrance; use a respectful, reflective tone.' },
  { date: '06-05', name: 'World Environment Day', scope: 'International', context: 'Highlight stewardship and practical environmental responsibility.' },
  { date: '06-09', name: 'National Heroes Day', scope: 'Uganda', context: 'Recognise service and sacrifice without inventing biographies or taking partisan positions.' },
  { date: '08-12', name: 'International Youth Day', scope: 'International', context: 'Recognise young people, their ideas and their contribution to society.' },
  { date: '09-21', name: 'International Day of Peace', scope: 'International', context: 'Promote reflection, empathy and peaceful coexistence.' },
  { date: '10-05', name: "World Teachers' Day", scope: 'International', context: 'Appreciate educators and the work of teaching.' },
  { date: '10-09', name: 'Uganda Independence Day', scope: 'Uganda', context: 'Celebrate Uganda’s independence, culture and shared future in an inclusive, non-partisan way.' },
  { date: '12-01', name: 'World AIDS Day', scope: 'International', context: 'Encourage compassion, awareness and the rejection of stigma; do not give medical advice.' },
  { date: '12-10', name: 'Human Rights Day', scope: 'International', context: 'Reflect on dignity, fairness and fundamental human rights.' },
  { date: '12-25', name: 'Christmas Day', scope: 'International', context: 'A warm seasonal greeting; do not assume every viewer celebrates.' },
  { date: '12-26', name: 'Boxing Day', scope: 'Uganda and other countries', context: 'A relaxed seasonal greeting, gratitude and generosity.' }
]);

export function getStatusCalendarContext(dateKey) {
  if (typeof dateKey !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(dateKey)) {
    throw new TypeError('A valid YYYY-MM-DD calendar date is required.');
  }
  const monthDay = dateKey.slice(5);
  const observances = ANNUAL_STATUS_OBSERVANCES
    .filter((item) => item.date === monthDay)
    .map(({ date, ...item }) => ({ date: dateKey, ...item }));
  return { date: dateKey, timezone: 'Africa/Kampala', observances };
}
