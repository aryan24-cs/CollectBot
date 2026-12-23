interface Preferences {
  scheduled_email_opt_in?: boolean
  email_enabled?: boolean
  auto_remind_on_due_date?: boolean
  auto_remind_overdue?: boolean
  overdue_frequency_days?: number
  max_reminders?: number
  before_due_days?: number[]
}

export function reminderSchedule(settings?: Preferences, count = 0) {
  if (!settings?.scheduled_email_opt_in || !settings.email_enabled) return []
  const maximum = Math.min(settings.max_reminders ?? 5, 100)
  const frequency = Math.max(settings.overdue_frequency_days ?? 3, 1)
  if (count >= maximum) return []
  const schedule = [7, 3, 1].filter(days => settings.before_due_days?.includes(days))
    .map(days => ({ type: days + "_before", offset: -days }))
  if (settings.auto_remind_on_due_date) schedule.push({ type: "due_day", offset: 0 })
  if (settings.auto_remind_overdue) {
    for (let n = 1; n <= maximum; n++) {
      const offset = n * frequency
      schedule.push({ type: offset + "_after", offset })
    }
  }
  return schedule
}
