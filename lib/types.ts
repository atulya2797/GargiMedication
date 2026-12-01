export type Medicine = {
  id: string;
  name: string;
  dosage: string;
  time: string;
  notes?: string;
  active: boolean;
};

export type MedicationLog = {
  id: string;
  medicineId: string;
  takenAt: string;
  date: string;
};


export type Streak = {
  id: string;
  shared_id: string;
  current_streak: number;
  longest_streak: number;
  total_completed_days: number;
  last_completed_date?: string | null;
  updated_at?: string;
  created_at?: string;
};

export type Garden = {
  id: string;
  shared_id: string;
  growth_points: number;
  current_level: number;
  flowers_count: number;
  updated_at?: string;
  created_at?: string;
};
