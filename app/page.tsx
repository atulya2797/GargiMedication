'use client';

import { useEffect, useMemo, useState } from 'react';
import { dateKey } from '../lib/storage';
import {
  fetchCloudMedicines,
  fetchCloudLogs,
  fetchCloudMood,
  fetchCloudStreak,
  fetchCloudGarden,
  syncCloudProgress,
  saveCloudMood,
  markMedicineTaken,
  markMedicineNotTaken,
  subscribeToMedicationLogs,
} from '../lib/cloud';
import { Medicine, MedicationLog } from '../lib/types';
import { quotes } from '../lib/quotes';


function todayLabel() {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());
}

function formatTakenTime(iso?: string) {
  if (!iso) return '';

  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

function getGardenStage(growthPoints: number) {
  const stage = growthPoints === 0 ? 0 : ((growthPoints - 1) % 7) + 1;
  const stages = [
    { emoji: '🌱', label: 'Seed planted', message: 'A new little beginning.' },
    { emoji: '🌱', label: 'Sprout', message: 'Your care is helping it grow.' },
    { emoji: '🌿', label: 'Growing', message: 'Another day of taking care of yourself.' },
    { emoji: '🪴', label: 'Getting stronger', message: 'Look how much it has grown.' },
    { emoji: '🌿', label: 'Healthy plant', message: 'Keep going — you are doing beautifully.' },
    { emoji: '🌼', label: 'Bud forming', message: 'Something beautiful is almost here.' },
    { emoji: '🌸', label: 'Ready to bloom', message: 'One more completed day brings a new flower.' },
  ];

  return stages[stage === 0 ? 0 : stage - 1];
}

function getGardenMilestones(totalDays: number) {
  return [
    { days: 7, emoji: '🌸', label: 'First bloom' },
    { days: 14, emoji: '🌷', label: 'Growing garden' },
    { days: 21, emoji: '🌺', label: 'Three-week bloom' },
    { days: 30, emoji: '🌹', label: '30-day special' },
    { days: 50, emoji: '✨', label: '50-day sparkle' },
    { days: 100, emoji: '💐', label: '100-day garden' },
  ].filter(milestone => totalDays >= milestone.days);
}

const moods = [
  { id: 'great', emoji: '😊', label: 'Great' },
  { id: 'okay', emoji: '🙂', label: 'Okay' },
  { id: 'low', emoji: '😔', label: 'Low' },
  { id: 'tired', emoji: '🥱', label: 'Tired' },
  { id: 'loved', emoji: '❤️', label: 'Loved' },
];

const needMeNotes: Record<string, string[]> = {
  sad: [
    'You don’t have to fix everything today. Just breathe. I’m with you. ❤️',
    'If I could, I’d be giving you the biggest hug right now. Until then, keep this little one from me. 🤗',
  ],
  tired: [
    'You’ve done enough for today. Be gentle with yourself and get some rest. 🌙',
    'No need to be strong every minute. Rest, recharge, and remember I’m always rooting for you. ❤️',
  ],
  miss: [
    'Distance can never make you less loved. You are always close to my heart. 💕',
    'I may not be beside you right now, but there is always a little piece of me with you. ❤️',
  ],
  hug: [
    'Emergency virtual hug incoming… 🤗❤️ Hold on to it for as long as you need.',
    'Here is your reminder that you are loved, missed, and very, very precious to me. 🫶',
  ],
};

export default function Home() {
  const [meds, setMeds] = useState<Medicine[]>([]);
  const [logs, setLogs] = useState<MedicationLog[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [checkedAt, setCheckedAt] = useState<Record<string, string>>({});
  const [showWelcome, setShowWelcome] = useState(true);
  const [result, setResult] = useState<'complete' | 'partial' | null>(null);
  const [quote, setQuote] = useState('');
  const [saved, setSaved] = useState(false);
  const [mood, setMood] = useState<string | null>(null);
  const [streakData, setStreakData] = useState({ currentStreak: 0, longestStreak: 0, totalCompletedDays: 0 });
  const [gardenData, setGardenData] = useState({ growthPoints: 0, currentLevel: 1, flowersCount: 0 });
  const [needMeOpen, setNeedMeOpen] = useState(false);
  const [needMeCategory, setNeedMeCategory] = useState<string | null>(null);
  const [needMeMessage, setNeedMeMessage] = useState('');

  useEffect(() => {
    let mounted = true;

    async function loadCloudData() {
      try {
        const [medicines, existingLogs] = await Promise.all([
          fetchCloudMedicines(),
          fetchCloudLogs(),
        ]);

        if (!mounted) return;

        setMeds(medicines);
        setLogs(existingLogs);

        const currentDate = dateKey();
        const todayLogs = existingLogs.filter(
          l => l.date === currentDate
        );

        setSelected(new Set(todayLogs.map(l => l.medicineId)));
        setCheckedAt(
          Object.fromEntries(
            todayLogs.map(l => [l.medicineId, l.takenAt])
          )
        );

        const [cloudMood, cloudStreak, cloudGarden] = await Promise.all([
          fetchCloudMood(currentDate),
          fetchCloudStreak(),
          fetchCloudGarden(),
        ]);

        if (cloudMood) setMood(cloudMood);
        if (cloudStreak) {
          setStreakData({
            currentStreak: cloudStreak.current_streak,
            longestStreak: cloudStreak.longest_streak,
            totalCompletedDays: cloudStreak.total_completed_days,
          });
        }
        if (cloudGarden) {
          setGardenData({
            growthPoints: cloudGarden.growth_points,
            currentLevel: cloudGarden.current_level,
            flowersCount: cloudGarden.flowers_count,
          });
        }

      }catch (error: any) {
        console.error('Failed to load medication data:', {
          message: error?.message,
          details: error?.details,
          hint: error?.hint,
          code: error?.code,
        });
      }
    }

    loadCloudData();

    const unsubscribe = subscribeToMedicationLogs(payload => {
      if (!mounted) return;

      const record = payload?.new ?? payload?.old;
      if (!record) return;

      const currentDate = dateKey();
      if (record.date !== currentDate) return;

      setLogs(prev => {
        const withoutMedicine = prev.filter(
          log =>
            !(
              log.date === record.date &&
              log.medicineId === record.medicine_id
            )
        );

        if (payload.eventType === 'DELETE') {
          return withoutMedicine;
        }

        const updatedLog: MedicationLog = {
          id: record.id,
          medicineId: record.medicine_id,
          takenAt: record.taken_at,
          date: record.date,
        };

        return [...withoutMedicine, updatedLog];
      });

      if (payload.eventType === 'DELETE') {
        setSelected(prev => {
          const next = new Set(prev);
          next.delete(record.medicine_id);
          return next;
        });

        setCheckedAt(prev => {
          const next = { ...prev };
          delete next[record.medicine_id];
          return next;
        });
      } else {
        setSelected(prev => {
          const next = new Set(prev);
          next.add(record.medicine_id);
          return next;
        });

        setCheckedAt(prev => ({
          ...prev,
          [record.medicine_id]: record.taken_at,
        }));
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const today = dateKey();
  const active = meds.filter(m => m.active);
  const completedCount = selected.size;
  const remaining = active.filter(m => !selected.has(m.id));
  const progress = active.length
    ? Math.round((completedCount / active.length) * 100)
    : 0;

  const currentQuote = useMemo(() => {
    const index =
      (new Date().getDate() + new Date().getMonth() * 7) % quotes.length;

    return quotes[index];
  }, []);

  const completedDays = useMemo(() => {
    const completeDates = new Set<string>();
    const grouped = new Map<string, Set<string>>();

    logs.forEach(log => {
      if (!grouped.has(log.date)) {
        grouped.set(log.date, new Set());
      }

      grouped.get(log.date)!.add(log.medicineId);
    });

    grouped.forEach((medicineIds, date) => {
      if (
        active.length > 0 &&
        active.every(m => medicineIds.has(m.id))
      ) {
        completeDates.add(date);
      }
    });

    return completeDates;
  }, [logs, active]);

  const streak = streakData.currentStreak;
  const gardenFlowers = gardenData.flowersCount;
  const gardenStage = getGardenStage(gardenData.growthPoints);
  const gardenDayInCycle = gardenData.growthPoints === 0 ? 0 : ((gardenData.growthPoints - 1) % 7) + 1;
  const gardenDaysToFlower = gardenData.growthPoints === 0 ? 7 : 7 - gardenDayInCycle;
  const gardenMilestones = getGardenMilestones(
    streakData.totalCompletedDays
  );
  async function chooseMood(id: string) {
    setMood(id);

    try {
      await saveCloudMood(today, id);
    } catch (error) {
      console.error('Failed to save mood:', error);
    }
  }

  async function toggleMedicine(id: string) {
    setSaved(false);
    setResult(null);

    const wasSelected = selected.has(id);

    try {
      if (wasSelected) {
        await markMedicineNotTaken(id, today);

        setSelected(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });

        setCheckedAt(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });

        setLogs(prev =>
          prev.filter(
            log => !(log.date === today && log.medicineId === id)
          )
        );
      } else {
        const takenAt = new Date().toISOString();
        const log = await markMedicineTaken(id, today, takenAt);

        setSelected(prev => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });

        setCheckedAt(prev => ({
          ...prev,
          [id]: takenAt,
        }));

        setLogs(prev => [
          ...prev.filter(
            item =>
              !(item.date === today && item.medicineId === id)
          ),
          log,
        ]);
      }

      const progress = await syncCloudProgress(active);
      setStreakData({
        currentStreak: progress.currentStreak,
        longestStreak: progress.longestStreak,
        totalCompletedDays: progress.totalCompletedDays,
      });
      setGardenData({
        growthPoints: progress.growthPoints,
        currentLevel: progress.currentLevel,
        flowersCount: progress.flowersCount,
      });
    } catch (error) {
      console.error('Failed to update medication:', error);
    }
  }

  async function saveToday() {
    try {
      const currentSelected = new Set(selected);

      await Promise.all(
        active.map(async medicine => {
          if (currentSelected.has(medicine.id)) {
            const takenAt =
              checkedAt[medicine.id] ?? new Date().toISOString();

            await markMedicineTaken(
              medicine.id,
              today,
              takenAt
            );
          } else {
            await markMedicineNotTaken(medicine.id, today);
          }
        })
      );

      const refreshedLogs = await fetchCloudLogs();
      setLogs(refreshedLogs);

      const progress = await syncCloudProgress(active);
      setStreakData({
        currentStreak: progress.currentStreak,
        longestStreak: progress.longestStreak,
        totalCompletedDays: progress.totalCompletedDays,
      });
      setGardenData({
        growthPoints: progress.growthPoints,
        currentLevel: progress.currentLevel,
        flowersCount: progress.flowersCount,
      });

      setSaved(true);

      const completed = active.length > 0 &&
        active.every(medicine => currentSelected.has(medicine.id));

      if (completed) {
        const randomQuote =
          quotes[Math.floor(Math.random() * quotes.length)];

        setQuote(randomQuote);
        setResult('complete');
      } else {
        setResult('partial');
      }
    } catch (error) {
      console.error('Failed to save medication:', error);
      setSaved(false);
    }
  }

  function openNeedMe(category: string) {
    setNeedMeCategory(category);

    const messages = needMeNotes[category];

    setNeedMeMessage(
      messages[Math.floor(Math.random() * messages.length)]
    );
  }

  function closeResult() {
    setResult(null);
  }

  return (
    <main className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-lg">

        <header className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white text-2xl shadow-sm">
            ❤️
          </div>

          <p className="text-xs font-bold tracking-[0.25em] text-rose-400">
            FOR HER
          </p>

          <p className="mt-2 text-sm text-gray-500">
            {todayLabel()}
          </p>
        </header>

        <section className="card rounded-[2rem] p-6 text-center">
          <p className="text-2xl font-semibold">
            Today’s medication
          </p>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            Select every medicine you have taken today, then save your update.
          </p>

          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-rose-50">
            <div
              className="h-full rounded-full bg-rose-400 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>

          <p className="mt-2 text-xs font-semibold text-rose-500">
            {completedCount} of {active.length} selected
          </p>
        </section>

        {/* MOOD CHECK-IN */}

        <section className="card mt-5 rounded-3xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold">
                How are you feeling today?
              </p>

              <p className="mt-1 text-xs text-gray-500">
                A little check-in, just for me. ❤️
              </p>
            </div>

            {mood && (
              <span className="text-xs font-bold text-rose-400">
                Saved ✓
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-5 gap-2">
            {moods.map(item => (
              <button
                key={item.id}
                onClick={() => chooseMood(item.id)}
                className={`mood-button rounded-2xl border px-2 py-3 text-center transition-all ${
                  mood === item.id
                    ? 'selected-mood'
                    : 'border-gray-100 bg-white hover:-translate-y-0.5 hover:border-rose-200'
                }`}
              >
                <span className="block text-2xl">
                  {item.emoji}
                </span>

                <span className="mt-1 block text-[10px] font-bold text-gray-500">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* STREAK + GARDEN SUMMARY */}

        <section className="mt-5 grid grid-cols-2 gap-3">
          <div className="card rounded-3xl p-5">
            <div className="text-2xl">🔥</div>

            <p className="mt-2 text-2xl font-black text-gray-900">
              {streak}
            </p>

            <p className="text-xs font-bold uppercase tracking-wider text-rose-400">
              day streak
            </p>

            <p className="mt-2 text-xs leading-5 text-gray-500">
              {streak
                ? 'Keep taking care of yourself. ❤️'
                : 'Complete a full day to start your streak.'}
            </p>
          </div>

          <div className="card rounded-3xl p-5">
            <div className="text-2xl">🌷</div>

            <p className="mt-2 text-2xl font-black text-gray-900">
              {gardenFlowers}
            </p>

            <p className="text-xs font-bold uppercase tracking-wider text-rose-400">
              flowers grown
            </p>

            <p className="mt-2 text-xs leading-5 text-gray-500">
              {gardenData.totalCompletedDays ?? gardenData.growthPoints} complete days · Level {gardenData.currentLevel}
            </p>
          </div>
        </section>

        {/* CARE GARDEN */}

        <section className="card mt-5 rounded-3xl p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold">🌱 Your care garden</p>
              <p className="mt-1 text-xs text-gray-500">
                Every completed day makes the garden grow. Every 7 days, a new flower blooms.
              </p>
            </div>

            <span className="whitespace-nowrap text-xs font-bold text-rose-400">
              {gardenFlowers} flower{gardenFlowers === 1 ? '' : 's'}
            </span>
          </div>

          <div className="garden mt-5 rounded-2xl bg-gradient-to-b from-pink-50 to-rose-100/70 px-4 py-5">
            <div className="text-center">
              <div className="garden-stage-emoji text-6xl" title={gardenStage.message}>
                {gardenStage.emoji}
              </div>
              <p className="mt-2 text-sm font-black text-gray-800">
                {gardenStage.label}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {gardenStage.message}
              </p>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-gray-500">
                <span>Daily garden growth</span>
                <span>{gardenData.growthPoints === 0 ? '0/7' : `${gardenDayInCycle}/7`}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/80">
                <div
                  className="h-full rounded-full bg-rose-300 transition-all duration-700"
                  style={{ width: `${gardenData.growthPoints === 0 ? 0 : (gardenDayInCycle / 7) * 100}%` }}
                />
              </div>
              <p className="mt-2 text-center text-[11px] font-semibold text-rose-400">
                {gardenData.growthPoints === 0
                  ? 'Complete today to plant the first seed 🌱'
                  : gardenDaysToFlower === 0
                    ? 'A flower has bloomed! 🌸'
                    : `${gardenDaysToFlower} more completed day${gardenDaysToFlower === 1 ? '' : 's'} to the next flower 🌸`}
              </p>
            </div>

            {gardenFlowers > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {Array.from({ length: gardenFlowers }).map((_, index) => (
                  <span
                    key={index}
                    className="garden-flower grown"
                    title={`Flower ${index + 1} — earned after ${((index + 1) * 7)} completed days`}
                  >
                    {['🌷', '🌸', '🌼', '🌹'][index % 4]}
                  </span>
                ))}
              </div>
            )}

            {gardenMilestones.length > 0 && (
              <div className="mt-5 border-t border-rose-100 pt-4">
                <p className="text-center text-[11px] font-black uppercase tracking-wider text-rose-400">
                  Garden milestones
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {gardenMilestones.map(milestone => (
                    <span
                      key={milestone.days}
                      className="rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-bold text-gray-600"
                    >
                      {milestone.emoji} {milestone.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* MEDICINES */}

        <section className="mt-5 space-y-3">
          {active.map(m => {
            const checked = selected.has(m.id);

            return (
              <button
                key={m.id}
                onClick={() => toggleMedicine(m.id)}
                className={`card flex w-full items-center gap-4 rounded-2xl p-4 text-left transition-all ${
                  checked
                    ? 'border-rose-300 bg-rose-50/70'
                    : ''
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-sm font-bold transition-all ${
                    checked
                      ? 'border-rose-400 bg-rose-400 text-white'
                      : 'border-gray-200 bg-white text-transparent'
                  }`}
                >
                  ✓
                </span>

                <span className="flex-1">
                  <span className="block font-semibold">
                    {m.name}
                  </span>

                  {checked && checkedAt[m.id] ? (
                    <span className="mt-0.5 block text-xs font-medium text-rose-500">
                      Taken at {formatTakenTime(checkedAt[m.id])}
                    </span>
                  ) : null}
                </span>

                {checked && (
                  <span className="text-sm font-semibold text-rose-500">
                    Taken
                  </span>
                )}
              </button>
            );
          })}
        </section>

        <button
          onClick={saveToday}
          disabled={saved || selected.size === 0}
          className="mt-6 w-full rounded-2xl bg-rose-500 py-4 text-sm font-bold text-white shadow-lg shadow-rose-200 transition hover:bg-rose-600 disabled:cursor-default disabled:opacity-90"
        >
          {saved
            ? 'Saved for today ❤️'
            : 'Save today’s medication ❤️'}
        </button>

        {/* DAILY QUOTE */}

        <section className="card mt-6 rounded-3xl p-5">

          <p className="mt-2 text-sm font-bold text-center">
            A little reminder from me 💌
          </p>

          <p className="mt-2 text-center text-sm leading-6 text-gray-600">
            “{currentQuote}”
          </p>
        </section>

        {/* OPEN WHEN YOU NEED ME */}

        <section className="card mt-5 rounded-3xl p-5 text-center">
          <div className="text-2xl">💗</div>

          <p className="mt-2 text-sm font-bold">
            Open when you need me
          </p>

          <p className="mt-1 text-xs leading-5 text-gray-500">
            A few little messages from me, whenever you need one.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              onClick={() => openNeedMe('sad')}
              className="need-me-button"
            >
              🥺 When I’m sad
            </button>

            <button
              onClick={() => openNeedMe('tired')}
              className="need-me-button"
            >
              😴 When I’m tired
            </button>

            <button
              onClick={() => openNeedMe('miss')}
              className="need-me-button"
            >
              💕 When I miss you
            </button>

            <button
              onClick={() => openNeedMe('hug')}
              className="need-me-button"
            >
              🤗 I need a hug
            </button>
          </div>
        </section>

        <footer className="py-7 text-center text-xs text-gray-400">
          Made with love, especially for Shona❤️
        </footer>
      </div>

      {/* WELCOME MODAL */}

      {showWelcome && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#3d2632]/25 p-5 backdrop-blur-sm">
          <div className="welcome-card relative w-full max-w-sm rounded-[2rem] bg-white p-7 text-center shadow-2xl">

            {/* CLOSE BUTTON */}
            <button
              onClick={() => setShowWelcome(false)}
              aria-label="Close"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-xl text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              ×
            </button>

            <div className="heart-pop mx-auto mb-4 text-5xl">
              ❤️
            </div>

            <p className="text-2xl font-bold text-gray-900">
              Hey Shona,
            </p>

            <p className="mt-1 text-xl font-medium text-gray-700">
              How are you today?
            </p>

            <p className="mx-auto mt-5 max-w-xs text-sm leading-6 text-gray-500">
              Let’s log your medication for today, together. 🌷
            </p>

            <p className="mt-3 text-xs font-semibold text-rose-400">
              {todayLabel()}
            </p>

            <button
              onClick={() => setShowWelcome(false)}
              className="mt-6 w-full rounded-2xl bg-rose-500 py-3.5 text-sm font-bold text-white"
            >
              Let’s do it ❤️
            </button>
          </div>
        </div>
      )}

      {/* OPEN WHEN YOU NEED ME MODAL */}

      {needMeCategory && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3d2632]/30 p-5 backdrop-blur-sm">
          <div className="result-card relative w-full max-w-sm rounded-[2rem] bg-white p-7 text-center shadow-2xl">

            {/* Close button */}
            <button
              type="button"
              onClick={() => setNeedMeCategory(null)}
              aria-label="Close"
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-2xl leading-none text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              ×
            </button>

            <div className="mb-4 text-5xl">💌</div>

            <p className="text-2xl font-bold">
              A little message for you
            </p>

            <p className="mt-4 text-sm leading-7 text-gray-600">
              {needMeMessage}
            </p>

            <button
              onClick={() => setNeedMeCategory(null)}
              className="mt-6 w-full rounded-2xl bg-gray-900 py-3.5 text-sm font-bold text-white"
            >
              Keep this with you ❤️
            </button>

            <button
              onClick={() => openNeedMe(needMeCategory)}
              className="mt-2 w-full rounded-2xl bg-rose-50 py-3 text-xs font-bold text-rose-500"
            >
              Another one 💕
            </button>

          </div>
        </div>
      )}

      {/* RESULT MODAL */}

      {result && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3d2632]/30 p-5 backdrop-blur-sm">
          <div className="result-card relative w-full max-w-sm rounded-[2rem] bg-white p-7 text-center shadow-2xl">

            {/* EXISTING CLOSE BUTTON */}
            <button
              onClick={closeResult}
              aria-label="Close"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-xl text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              ×
            </button>

            <div className="mb-4 text-5xl">
              {result === 'complete' ? '🎉' : '🌷'}
            </div>

            {result === 'complete' ? (
              <>
                <p className="text-2xl font-bold">
                  All done, Shona! ❤️
                </p>

                <p className="mt-3 text-sm leading-6 text-gray-600">
                  {quote}
                </p>

                <p className="mt-4 rounded-2xl bg-green-50 px-4 py-3 text-sm font-bold text-green-700">
                  {active.length} / {active.length} medicines completed ✓
                </p>

                <p className="mt-3 text-sm font-bold text-rose-500">
                  🔥 Your care streak is now {streak} day
                  {streak === 1 ? '' : 's'}!
                </p>
              </>
            ) : (
              <>
                <p className="text-2xl font-bold">
                  Almost there ❤️
                </p>

                <p className="mt-3 text-sm leading-6 text-gray-600">
                  Don’t forget to complete all your medicines today.
                </p>

                <div className="mt-4 rounded-2xl bg-rose-50 p-4 text-left">
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-400">
                    Still remaining
                  </p>

                  <div className="mt-2 space-y-1 text-sm font-semibold text-gray-700">
                    {remaining.map(m => (
                      <div key={m.id}>
                        • {m.name}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              onClick={closeResult}
              className="mt-6 w-full rounded-2xl bg-gray-900 py-3.5 text-sm font-bold text-white"
            >
              Okay ❤️
            </button>
          </div>
        </div>
      )}
    </main>
  );
}