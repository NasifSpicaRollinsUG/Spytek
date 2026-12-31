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

// One-off 2027 dates for Uganda's variable and nationally significant observances.
// Eid dates are tentative lunar-calendar estimates and must be verified before use.
export const STATUS_OBSERVANCES_2027 = Object.freeze([
  { date: '2027-02-06', name: 'Tarehe Sita', scope: 'Uganda', context: 'A day marking the founding of the Uganda Peoples’ Defence Forces; keep the message factual and non-partisan.' },
  { date: '2027-02-16', name: 'Archbishop Janani Luwum Day', scope: 'Uganda', context: 'A national day of remembrance; use a respectful and reflective tone.' },
  { date: '2027-03-10', name: 'Eid al-Fitr', scope: 'Uganda and Muslim communities worldwide', tentative: true, context: 'Tentative lunar-calendar date. Do not publish an Eid greeting unless this date has been officially confirmed for Uganda.' },
  { date: '2027-03-26', name: 'Good Friday', scope: 'Uganda and Christian communities worldwide', context: 'A solemn Christian observance; use a respectful tone.' },
  { date: '2027-03-28', name: 'Easter Sunday', scope: 'International', context: 'A Christian celebration; keep greetings warm and do not assume every viewer celebrates.' },
  { date: '2027-03-29', name: 'Easter Monday', scope: 'Uganda', context: 'A public holiday following Easter; a gentle seasonal greeting is appropriate.' },
  { date: '2027-05-09', name: "Mother's Day", scope: 'International', context: 'Appreciate mothers and caregivers while recognising that the day can be sensitive for some people.' },
  { date: '2027-05-17', name: 'Eid al-Adha', scope: 'Uganda and Muslim communities worldwide', tentative: true, context: 'Tentative lunar-calendar date. Do not publish an Eid greeting unless this date has been officially confirmed for Uganda.' },
  { date: '2027-06-21', name: "Father's Day", scope: 'International', context: 'Appreciate fathers and caregivers while recognising that the day can be sensitive for some people.' }
]);

export function getStatusCalendarContext(dateKey, ownerBirthdayMonthDay = process.env.SPYTEK_OWNER_BIRTHDAY_MMDD) {
  if (typeof dateKey !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(dateKey)) {
    throw new TypeError('A valid YYYY-MM-DD calendar date is required.');
  }
  const monthDay = dateKey.slice(5);
  const recurring = ANNUAL_STATUS_OBSERVANCES
    .filter((item) => item.date === monthDay)
    .map(({ date, ...item }) => ({ date: dateKey, ...item }));
  const yearSpecific = STATUS_OBSERVANCES_2027
    .filter((item) => item.date === dateKey)
    .map((item) => ({ ...item }));
  const birthdayConfigured = typeof ownerBirthdayMonthDay === 'string'
    && /^\\d{2}-\\d{2}$/.test(ownerBirthdayMonthDay)
    && ownerBirthdayMonthDay === monthDay;
  const ownerBirthday = birthdayConfigured
    ? [{
        date: dateKey,
        name: "Owner's birthday",
        scope: 'Owner birthday',
        ownerOnly: true,
        context: 'It is the owner’s birthday. Consider a warm, creative birthday Status for the owner. The owner has allowed this occasion to be celebrated on Status; do not invent their name, age, life details or personal stories.'
      }]
    : [];
  const observances = [...recurring, ...yearSpecific, ...ownerBirthday];
  return { date: dateKey, timezone: 'Africa/Kampala', observances };
}
