import { useState } from 'react'

const guides = [
  [
    'Appearance and navigation',
    'Settings',
    [
      'Choose Dark, Light or System and a Gold or Copper accent. Preferences apply to this account on this browser. Restore defaults brings back the original dark and gold appearance.',
      'Hide optional Overview sections or skip setup. Select a greeting time zone for travel. Save the training time zone in Workout reminders. Email is off until you turn it on. Existing records keep their dates.',
      'Drag the desktop sidebar edge or focus it and use the arrow keys. Double-click the edge or select Reset sidebar width in Settings to return to the original size.',
      'Activity filters saved journal entries. Personal records shows your highest values in the selected range. Use your browser’s Back button to return to the previous section.',
    ],
  ],
  [
    'Getting started',
    'Overview',
    [
      'Open Profile → Edit assessment & goals. Choose a level, equipment and available time. Continue to add a goal with a priority, current ability and target. Save on the last step. Leave unknown measurements blank.',
      'Overview shows active plans, scheduled work, your latest measurements and recent activity. Weekly completion counts finished scheduled sessions. Lifetime hours add recorded durations. A streak counts completed days across recovery days. A personal record is your highest logged value for that variation.',
      'Start with Programs → Workout → Analytics. For independent practice open Skills. Use the sidebar on desktop or the bottom bar and More on mobile. Save an open form or cancel to return.',
    ],
  ],
  [
    'Programs',
    'Programs',
    [
      'Choose Customize under a library program or Build custom program. Give it a name and start date. Pick a duration or set an inclusive end date. A 15-day plan includes the starting day.',
      'Select each weekday in turn. Add exercises by typing or using Exercise suggestions. Enter sets and reps per set, seconds for a hold, rest in seconds and any alternative. Use Move up or Move down to order them. Empty days are rest days. Make rest day clears only that weekday in the draft.',
      'Open View details → Rest schedule to mark a date, the rest of that week or a weekly rest day. Restore training returns to the template. Skill schedules work independently and never send email.',
      'The week repeats by weekday. Use Edit, extend or pause to change the end date or status. Paused days are excluded. Resume with Active and extend separately if needed. Mark a finished plan Completed or Archived. Duplicate starts a new draft without copying workout logs.',
    ],
  ],
  [
    'Workout tracking',
    'Workout',
    [
      'Pick a training date up to today. Each scheduled program shows the prescribed work. Start workout to record what happened. Use Update workout to correct that day. For an unscheduled session use Custom workout, name the movement and add exercises as needed.',
      'Enter sets and repetitions per set or a hold in seconds. For example, three sets of five equal 15 reps. Mark Completed, Partial or Skipped for each movement. For an alternative select Replaced and name what you performed. Add total minutes and save.',
      'Completed and replaced movements count toward completion. All skipped means skipped. Mixed outcomes count as partial once work is logged. Use Rest instead on a scheduled session to record recovery without marking it missed. Rest day adds an independent entry.',
    ],
  ],
  [
    'Skill tracking',
    'Skills',
    [
      'Track a library skill or create a custom one. Write each progression on a separate line, choose the current variation and set a target. Choose Static or Balance for holds and Dynamic for repetitions.',
      'Log practice with a date and form quality. Record sets, attempts and successful attempts. Best hold is your longest effort. Total hold is the sum of all efforts. Log separate sessions even on the same day.',
      'Compare this week so far with the previous Monday–Sunday week. Inspect Daily practice and Past year for details. Only change levels manually under Update progression after repeated controlled sessions. Stop painful movements and seek qualified guidance.',
    ],
  ],
  [
    'Reading your progress',
    'Analytics',
    [
      'Choose a preset or open More dates to set From and Through for up to a year. The calendar opens that date in Workout. The ring counts logged outcomes. Bars compare sessions or interval totals. The line connects measurements. Shaded intake charts show estimates. Missing days do not imply zero.',
      'Select Performance metric, move the slider or inspect View data. Compare reps at similar load and technique. Added kg × reps only measures added resistance. Compare holds within a single variation. Body charts show logged measurements, with weight in kg, lengths in cm and body fat in percent.',
      'Open Workout consistency for the calendar. Exercise frequency counts each performed movement once per session. Compare with preceding period uses an equal number of days immediately before your range.',
      'Program comparison counts linked sessions in range. Completion divides finished scheduled sessions by scheduled sessions. Duration shows the full calendar span. Body and skill changes can overlap plans. Changes compare first and last observations. Peak means highest recorded value.',
    ],
  ],
  [
    'Recommendations',
    'Recommendations',
    [
      'These cards use your profile, goals, selected training logs, missed days, technique, recovery and meals. They update after changes to those records or dates. Compare one suggestion at a time with the same exercise or variation.',
      'Insufficient records may hide a comparison. A missed day can reflect needed rest. Check your schedule and recovery before changing volume. These are training suggestions, never a diagnosis.',
    ],
  ],
  [
    'Nutrition',
    'Nutrition',
    [
      'Use Add meal and enter a name, date, time, foods and portions. Add grams from the food library or enter totals manually. Each addition increases meal totals. Account separately for cooking oil and other ingredients. Open an earlier entry and choose Use for today to reuse a meal.',
      'Calories measure energy in kcal. Protein, carbohydrate and fat are grams. Log water in ml. Save personal daily targets in the last profile step. Through selects the daily comparison. Weekly charts sum recorded amounts only. Review complete days before interpreting recommendations.',
    ],
  ],
  [
    'AI Coach',
    'Profile',
    [
      'Enable sharing in the final profile step. Open the circular robot button. Choose a prompt to send immediately or type and press Enter. Shift + Enter adds a line. Use Compact, Large, Maximize or Default, or drag the top left corner on desktop. Minimize and reopen to continue. Plus starts a chat and the bin deletes the selected conversation.',
      'Try “How do I correct my tuck lever?” or “Build a three-day routine using my equipment.” For a diet plan include preferences, restrictions and budget. The coach focuses on fitness, sports nutrition and recovery. It redirects unrelated questions.',
      'Questions, limited recent chat and relevant training summaries go to Groq with your permission. Avoid private medical details. Responses can be wrong. Review advice with a qualified professional when needed. If unavailable, your journal still works.',
    ],
  ],
  [
    'Account and privacy',
    'Profile',
    [
      'Use Account settings & trusted sessions to edit personal details or change your password. Update training goals in Edit assessment & goals. Add dated weight, height and measurements in Body. Use the private download to keep a copy of your journal.',
      'A first sign-in requires a password and email code. Remember this device only on a private browser. Sign out ends the session. Remembered devices can sign in by password for up to 90 days. Forget device ends its linked sessions. Revoke all sessions if a device is lost.',
      'Do not share passwords or email codes. Clearing cookies removes access from this browser. Review your data before using the permanent erasure or account deletion options.',
    ],
  ],
] as const

export function Help({ go }: { go: (x: string) => void }) {
  const [search, set] = useState('')
  const matches = guides.filter((g) =>
    g.flat(2).join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <section>
      <h2>Help center</h2>
      <label>
        Search guides
        <input
          type="search"
          placeholder="Try sets, meal or device"
          value={search}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {!matches.length && <p role="status">No matching guide. Try a shorter phrase.</p>}
      {matches.map(([title, link, steps]) => (
        <details key={title}>
          <summary>{title}</summary>
          <ol>
            {steps.map((s) => (
              <li key={s}>
                <p>{s}</p>
              </li>
            ))}
          </ol>
          <button onClick={() => go(link)}>Open {link}</button>
        </details>
      ))}
    </section>
  )
}
