import { supabase } from './supabase';
import { Garden, Medicine, MedicationLog, Streak } from './types';

const SHARED_ID = 'for-her-shona-2026';

export async function fetchCloudMedicines(): Promise<Medicine[]> {
  const { data, error } = await supabase
    .from('medicines')
    .select('*')
    .eq('shared_id', SHARED_ID)
    .eq('active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []).map(item => ({
    id: item.id,
    name: item.name,
    dosage: item.dosage ?? '',
    time: item.time ?? '',
    notes: item.notes ?? '',
    active: item.active,
  }));
}

export async function seedCloudMedicines(
  medicines: Medicine[]
) {
  if (!medicines.length) return;

  const rows = medicines.map((medicine, index) => ({
    id: medicine.id,
    shared_id: SHARED_ID,
    name: medicine.name,
    dosage: medicine.dosage,
    time: medicine.time,
    notes: medicine.notes ?? '',
    active: medicine.active,
    sort_order: index,
  }));

  const { error } = await supabase
    .from('medicines')
    .upsert(rows, {
      onConflict: 'id',
    });

  if (error) {
    throw error;
  }
}

export async function fetchCloudLogs(): Promise<MedicationLog[]> {
  const { data, error } = await supabase
    .from('medication_logs')
    .select('*')
    .eq('shared_id', SHARED_ID)
    .order('date', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []).map(item => ({
    id: item.id,
    medicineId: item.medicine_id,
    takenAt: item.taken_at,
    date: item.date,
  }));
}

export async function markMedicineTaken(
  medicineId: string,
  date: string,
  takenAt: string
) {
  // medication_logs.id is a UUID in Supabase. Do not build a custom text ID
  // such as `${SHARED_ID}-${date}-${medicineId}` because Postgres will reject
  // it when the column type is uuid. The unique business key is
  // (shared_id, medicine_id, date), so let Postgres generate the UUID.
  const { data, error } = await supabase
    .from('medication_logs')
    .upsert(
      {
        shared_id: SHARED_ID,
        medicine_id: medicineId,
        date,
        taken_at: takenAt,
      },
      {
        onConflict: 'shared_id,medicine_id,date',
      }
    )
    .select('id, medicine_id, taken_at, date')
    .single();

  if (error) {
    throw error;
  }

  return {
    id: data.id,
    medicineId: data.medicine_id,
    takenAt: data.taken_at,
    date: data.date,
  } as MedicationLog;
}

export async function markMedicineNotTaken(
  medicineId: string,
  date: string
) {
  const { error } = await supabase
    .from('medication_logs')
    .delete()
    .eq('shared_id', SHARED_ID)
    .eq('medicine_id', medicineId)
    .eq('date', date);

  if (error) {
    throw error;
  }
}

export function subscribeToMedicationLogs(
  callback: (payload: any) => void
) {
  const channel = supabase
    .channel('medication-logs-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'medication_logs',
        filter: `shared_id=eq.${SHARED_ID}`,
      },
      callback
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function fetchCloudMood(date: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('daily_moods')
    .select('mood')
    .eq('shared_id', SHARED_ID)
    .eq('date', date)
    .maybeSingle();

  if (error) throw error;
  return data?.mood ?? null;
}

export async function saveCloudMood(date: string, mood: string) {
  const { error } = await supabase
    .from('daily_moods')
    .upsert(
      { shared_id: SHARED_ID, date, mood, updated_at: new Date().toISOString() },
      { onConflict: 'shared_id,date' }
    );

  if (error) throw error;
}

export async function fetchCloudStreak(): Promise<Streak | null> {
  const { data, error } = await supabase
    .from('streaks')
    .select('*')
    .eq('shared_id', SHARED_ID)
    .maybeSingle();

  if (error) throw error;
  return data as Streak | null;
}

export async function fetchCloudGarden(): Promise<Garden | null> {
  const { data, error } = await supabase
    .from('garden')
    .select('*')
    .eq('shared_id', SHARED_ID)
    .maybeSingle();

  if (error) throw error;
  return data as Garden | null;
}

/**
 * Update the persisted streak/garden state after today's medication changes.
 *
 * medication_logs remains the detailed source of truth for what was taken.
 * streaks and garden are persisted summary/progress state and are NOT rebuilt
 * from the entire log history on every page load.
 */
export async function syncCloudProgress(activeMedicines: Medicine[]) {
  if (activeMedicines.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalCompletedDays: 0,
      growthPoints: 0,
      currentLevel: 1,
      flowersCount: 0,
    };
  }

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const { data: todayLogs, error: logsError } = await supabase
    .from('medication_logs')
    .select('medicine_id,date')
    .eq('shared_id', SHARED_ID)
    .eq('date', today);

  if (logsError) throw logsError;

  const todayMedicineIds = new Set(
    (todayLogs ?? []).map(log => log.medicine_id)
  );

  const todayComplete = activeMedicines.every(medicine =>
    todayMedicineIds.has(medicine.id)
  );

  const [streak, garden] = await Promise.all([
    fetchCloudStreak(),
    fetchCloudGarden(),
  ]);

  const now = new Date().toISOString();
  const previousStreak = streak?.current_streak ?? 0;
  const previousLongest = streak?.longest_streak ?? 0;
  const previousTotalCompletedDays = streak?.total_completed_days ?? 0;
  const previousLastCompletedDate = streak?.last_completed_date ?? null;

  const previousGardenPoints = garden?.growth_points ?? 0;

  // If the last completed day is older than yesterday, the active streak has
  // expired. Garden progress and the all-time longest streak are preserved.
  let currentStreak = previousStreak;
  if (previousLastCompletedDate) {
    const last = new Date(`${previousLastCompletedDate}T12:00:00+05:30`);
    const current = new Date(`${today}T12:00:00+05:30`);
    const daysSinceLast = Math.round(
      (current.getTime() - last.getTime()) / 86400000
    );

    if (daysSinceLast > 1) {
      currentStreak = 0;
    }
  }

  let totalCompletedDays = previousTotalCompletedDays;
  let growthPoints = previousGardenPoints;
  let lastCompletedDate = previousLastCompletedDate;

  // Only award today's completion once. Saving/toggling the same completed
  // day again must not create extra flowers or inflate the streak.
  if (todayComplete && previousLastCompletedDate !== today) {
    const yesterday = new Date(`${today}T12:00:00+05:30`);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(yesterday);

    currentStreak = previousLastCompletedDate === yesterdayKey
      ? previousStreak + 1
      : 1;

    totalCompletedDays += 1;
    growthPoints += 1;
    lastCompletedDate = today;
  }

  const longestStreak = Math.max(previousLongest, currentStreak);
  const currentLevel = Math.floor(growthPoints / 7) + 1;
  // Every completed day advances the garden. Every 7 completed days blooms a flower.
  const flowersCount = Math.floor(growthPoints / 7);

  const { error: streakError } = await supabase
    .from('streaks')
    .upsert(
      {
        shared_id: SHARED_ID,
        current_streak: currentStreak,
        longest_streak: longestStreak,
        total_completed_days: totalCompletedDays,
        last_completed_date: lastCompletedDate,
        updated_at: now,
      },
      { onConflict: 'shared_id' }
    );
  if (streakError) throw streakError;

  const { error: gardenError } = await supabase
    .from('garden')
    .upsert(
      {
        shared_id: SHARED_ID,
        growth_points: growthPoints,
        current_level: currentLevel,
        flowers_count: flowersCount,
        updated_at: now,
      },
      { onConflict: 'shared_id' }
    );
  if (gardenError) throw gardenError;

  return {
    currentStreak,
    longestStreak,
    totalCompletedDays,
    growthPoints,
    currentLevel,
    flowersCount,
  };
}
